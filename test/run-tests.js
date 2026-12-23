// Run with: npm test   (no internet needed)
const assert = require('assert');
const scoring = require('../src/core/scoring.js');
const catalogue = require('../src/core/catalogue.js');
const parser = require('../src/core/parser.js');
const locations = require('../src/core/locations.js');
const planner = require('../src/core/planner.js');
const missions = require('../src/core/missions.js');
const glyphs = require('../src/core/glyphs.js');
const loadout = require('../src/core/loadout.js');
const gamelog = require('../src/core/gamelog.js');
const cargoGridData = require('../src/core/cargogrids-data.js');
const cargoGrids = require('../src/core/cargogrids.js');
const holdView = require('../src/core/holdview.js');
const routeMap = require('../src/core/routemap.js');
const loadouts = require('./fixtures/loadouts.js');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('ok   ' + name); }
  catch (e) { console.log('FAIL ' + name + '\n     ' + e.message); process.exitCode = 1; }
}

// --- Catalogue -------------------------------------------------------------
// Shape copied from a real API record (values from the live Carrack and
// Avenger Stalker responses on 2026-11-22; uuids here are shortened).
const carrack = {
  uuid: 'carrack-uuid', name: 'Carrack', slug: 'anvl-carrack', cargo_capacity: 456,
  cargo_grids: [{ scu: 64, max_scu_box: 16, external: false }, { scu: 64, max_scu_box: 16, external: false }],
  quantum: { quantum_speed: 532468700, quantum_range: 540890269151, port_olisar_to_arccorp_time: 79, port_olisar_to_arccorp_fuel: 1620 },
  speed: { scm: 0, max: 0 }, health: 0, insurance: { expedite_cost: 19595 }, is_spaceship: true,
  production_status: { en_EN: 'flight-ready' }, version: '4.10.3-LIVE.13165946',
};
const stalkerDisplay = {
  uuid: '3e4de942', name: 'Avenger Stalker', slug: 'aegs-avenger-stalker-display', cargo_capacity: 0, cargo_grids: [],
  quantum: { quantum_speed: 189309100, port_olisar_to_arccorp_time: 221, port_olisar_to_arccorp_fuel: 411 },
  speed: { scm: 262, max: 1425 }, health: 11900, is_spaceship: true, production_status: { en_EN: 'flight-ready' },
};
const stalker = Object.assign({}, stalkerDisplay, { uuid: 'stalker-real', slug: 'aegs-avenger-stalker' });

test('maps API fields to a ship', () => {
  const s = catalogue.mapVehicle(carrack);
  assert.strictEqual(s.cargoCapacity, 456);
  assert.strictEqual(s.maxContainerSCU, 16);
  assert.strictEqual(s.benchmarkSeconds, 79);
  assert.strictEqual(s.benchmarkFuel, 1620);
  assert.strictEqual(s.productionStatus, 'flight-ready');
  assert.strictEqual(s.externalCargo, false);
});
test('missing fields become null, not a crash', () => {
  const s = catalogue.mapVehicle({ uuid: 'x', name: 'Bare' });
  assert.strictEqual(s.cargoCapacity, 0);
  assert.strictEqual(s.maxContainerSCU, null);
  assert.strictEqual(s.benchmarkFuel, null);
});
test('display copies are merged, real record wins', () => {
  const { ships } = catalogue.mergeCatalogue([], [stalkerDisplay, stalker, carrack], []);
  assert.strictEqual(ships.length, 2);
  assert.strictEqual(ships.find((s) => s.name === 'Avenger Stalker').id, 'stalker-real');
});
test('new ships are flagged and vanished owned ships are kept', () => {
  const first = catalogue.mergeCatalogue([], [stalker], []);
  const second = catalogue.mergeCatalogue(first.ships, [carrack], ['stalker-real']);
  assert.deepStrictEqual(second.newIDs, ['carrack-uuid']);
  assert.ok(second.ships.find((s) => s.id === 'stalker-real').notes.includes('Not in latest'));
});

// --- Scoring ---------------------------------------------------------------
const small = { id: 's', name: 'Small', cargoCapacity: 8, maxContainerSCU: 4, benchmarkSeconds: 200, benchmarkFuel: 400, quantumSpeed: 200e6, hullHP: 10000, isSpaceship: true, productionStatus: 'flight-ready' };
const huge = { id: 'h', name: 'Huge', cargoCapacity: 700, maxContainerSCU: 32, benchmarkSeconds: 80, benchmarkFuel: 1600, quantumSpeed: 500e6, hullHP: 400000, isSpaceship: true, productionStatus: 'flight-ready' };
const tiny = { id: 't', name: 'Tiny', cargoCapacity: 2, maxContainerSCU: 1, benchmarkSeconds: 220, benchmarkFuel: 300, quantumSpeed: 180e6, hullHP: 5000, isSpaceship: true, productionStatus: 'flight-ready' };
const fleet = [small, huge, tiny];
const job = { id: 'c1', quantity: 6, containerSize: 4, credits: 52500, rep: 0, riskLevel: 0, originStationID: 'a', destinationStationID: 'b' };
// Test distances: a to b is 40 Gm, b to c is 10 Gm, z to a is 5 Gm.
const LEGS = { 'a>b': 40e9, 'b>c': 10e9, 'z>a': 5e9 };
const legDistance = (from, to) => {
  const d = LEGS[from + '>' + to] != null ? LEGS[from + '>' + to] : LEGS[to + '>' + from];
  return d == null ? null : { distance: d, jumps: 0 };
};
function ctx(over) {
  const base = { stations: [], currentLocationID: 'auto', priority: 'Balanced', candidateShips: fleet, legDistance, selectedShipID: 'auto' };
  const merged = Object.assign(base, over);
  merged.fleetStats = merged.fleetStats || scoring.fleetStats(fleet);
  merged.contractStats = merged.contractStats ||
    scoring.contractStats([job], (c) => scoring.routeDistance(c, merged.currentLocationID, merged.legDistance), merged.fleetStats);
  return merged;
}
test('right-sized ship beats an oversized one on a zero-risk job', () => {
  const r = scoring.scoreContract(job, ctx());
  assert.strictEqual(r.chosen.shipID, 's');
});
test('ship that is too small scores 0 with a reason', () => {
  const r = scoring.scoreContract(job, ctx());
  const t = r.shipScores.find((s) => s.shipID === 't');
  assert.strictEqual(t.score, 0);
  assert.ok(t.reasons[0].includes('Cargo too small'));
});
test('a ship with no cargo hold is never recommended, even when quantity is unknown', () => {
  const noHold = Object.assign({}, tiny, { id: 'f', name: 'Fighter', cargoCapacity: 0 });
  const r = scoring.scoreContract(Object.assign({}, job, { quantity: 0 }), ctx({ candidateShips: [noHold, small] }));
  assert.strictEqual(r.chosen.shipID, 's');
  assert.strictEqual(r.shipScores.find((s) => s.shipID === 'f').score, 0);
});
test('container size larger than the cargo grid blocks the ship', () => {
  const r = scoring.scoreContract(Object.assign({}, job, { containerSize: 8 }), ctx());
  assert.strictEqual(r.shipScores.find((s) => s.shipID === 's').score, 0);
});
test('a ship scores the same alone as it does among others', () => {
  const all = scoring.scoreContract(job, ctx()).shipScores.find((s) => s.shipID === 'h').score;
  const alone = scoring.scoreContract(job, ctx({ candidateShips: [huge] })).shipScores[0].score;
  assert.strictEqual(all, alone);
});
test('selecting a ship never scores above the automatic pick', () => {
  const auto = scoring.scoreContract(job, ctx()).chosen.score;
  const picked = scoring.scoreContract(job, ctx({ selectedShipID: 'h' })).chosen.score;
  assert.ok(picked <= auto);
});
test('credits priority weights fuel economy more than rep priority does', () => {
  const credits = scoring.scoreContract(job, ctx({ priority: 'AUEC Credits', candidateShips: [huge] })).chosen.score;
  const rep = scoring.scoreContract(job, ctx({ priority: 'AUEC Rep', candidateShips: [huge] })).chosen.score;
  assert.ok(rep > credits, 'fast but thirsty ship should do better under rep/speed priority');
});

// --- Parser ----------------------------------------------------------------
// Lines laid out like the in-game contract screen (positions approximate).
const L = (text, x, y, w, h) => ({ text, x, y, w: w || 0.2, h: h || 0.015 });
const screen = [
  L('OFFERS', 0.34, 0.07), L('ACCEPTED (1/10)', 0.41, 0.07), L('HISTORY', 0.52, 0.07), L('BEACONS', 0.59, 0.07),
  L('Reward', 0.67, 0.155, 0.03), L('¤ 52,500', 0.86, 0.154, 0.04),
  L('Contract Deadline', 0.67, 0.178, 0.07), L('N/A', 0.875, 0.178, 0.02),
  L('Contracted By', 0.67, 0.2, 0.055), L('Red Wind Linehaul', 0.82, 0.2, 0.07),
  L('HAULING', 0.1, 0.18, 0.05), L('Seeking New Haulers', 0.4, 0.185, 0.14, 0.03),
  L('RED WIND SEEKING NEW HAULERS', 0.095, 0.243, 0.125, 0.012), L('52k', 0.275, 0.24, 0.015),
  L('DETAILS', 0.35, 0.28, 0.05), L('PRIMARY OBJECTIVES', 0.63, 0.278, 0.14),
  L('Deliver 0/6 SCU of Ship Ammunition to Augus', 0.642, 0.316, 0.185),
  L('Collect Ship Ammunition from CRU-L5 B', 0.656, 0.36, 0.16),
  L('you check those boxes, and have a ship that can handle', 0.35, 0.412, 0.17), L('4 SCU', 0.54, 0.4115, 0.02),
  L('cargo containers', 0.35, 0.43, 0.06), L(', then give this trial run a shot.', 0.41, 0.4305, 0.11),
  L('PICK UP', 0.35, 0.462, 0.03),
  L('Freight elevator at', 0.35, 0.478, 0.065), L("Beautiful Glen Station at Crusader's LS", 0.416, 0.4775, 0.135),
  L('Lagrange point.', 0.35, 0.495, 0.05),
  L('DROP OFF', 0.35, 0.527, 0.035),
  L('Freight elevator at', 0.35, 0.543, 0.065), L('August Dunlow Spaceport in Orison.', 0.416, 0.5435, 0.125),
  L('3,444,135', 0.2, 0.92, 0.05, 0.02),
];
test('reads the contract screen layout', () => {
  const d = parser.parse(screen);
  assert.strictEqual(d.title, 'Red Wind Seeking New Haulers');
  assert.strictEqual(d.credits, '52500');
  assert.strictEqual(d.faction, 'Red Wind Linehaul');
  assert.strictEqual(d.cargoName, 'Ship Ammunition');
  assert.strictEqual(d.quantity, '6');
  assert.strictEqual(d.containerSize, '4');
  assert.strictEqual(d.origin, "Beautiful Glen Station at Crusader's L5 Lagrange point");
  assert.strictEqual(d.destination, 'August Dunlow Spaceport in Orison');
});
test('a garbled reward is flagged, not trusted silently', () => {
  const bad = screen.map((l) => (l.text === '¤ 52,500' ? Object.assign({}, l, { text: 'a 52,50ął' }) : l));
  const d = parser.parse(bad);
  assert.ok(d.warnings.some((w) => w.includes('Reward may be misread')));
});
test('falls back to the short objective names when details are unreadable', () => {
  const d = parser.parse(screen.filter((l) => !/PICK UP|DROP OFF/.test(l.text)));
  assert.strictEqual(d.origin, 'CRU-L5 B');
  assert.strictEqual(d.destination, 'Augus');
});

// Test multi-stop contract parsing
test('captures multiple pickups and dropoffs in a contract', () => {
  // Simulate a contract with multiple stops
  const multiStopScreen = [
    L('OFFERS', 0.34, 0.07), L('ACCEPTED (1/10)', 0.41, 0.07), L('HISTORY', 0.52, 0.07),
    L('Reward', 0.67, 0.155, 0.03), L('¤ 75,000', 0.86, 0.154, 0.04),
    L('Contracted By', 0.67, 0.2, 0.055), L('Multi Stop Logistics', 0.82, 0.2, 0.07),
    L('HAULING', 0.1, 0.18, 0.05), L('Multi Stop Delivery', 0.4, 0.185, 0.14, 0.03),
    L('MULTI STOP DELIVERY', 0.095, 0.243, 0.125, 0.012), L('75k', 0.275, 0.24, 0.015),
    L('DETAILS', 0.35, 0.28, 0.05), L('PRIMARY OBJECTIVES', 0.63, 0.278, 0.14),
    // Multiple deliveries - format is "delivered/total SCU"
    // For this test, each stop gets 2-3 SCU of the same cargo type
    L('Deliver 0/6 SCU of Ore to Station A', 0.642, 0.316, 0.185),
    L('Deliver 0/6 SCU of Ore to Station B', 0.642, 0.356, 0.185),
    L('Deliver 0/6 SCU of Ore to Station C', 0.642, 0.396, 0.185),
    // Multiple pickups
    L('Collect Ore from Station X', 0.656, 0.43, 0.16),
    L('Collect Ore from Station Y', 0.656, 0.47, 0.16),
    L('you check those boxes, and have a ship that can handle', 0.35, 0.512, 0.17), L('6 SCU', 0.54, 0.5115, 0.02),
    L('cargo containers', 0.35, 0.53, 0.06),
    L('PICK UP', 0.35, 0.562, 0.03),
    L('Freight elevator at Station X Main Terminal', 0.416, 0.578, 0.135),
    L('DROP OFF', 0.35, 0.627, 0.035),
    L('Freight elevator at Station A', 0.416, 0.643, 0.125),
    L('Freight elevator at Station B', 0.416, 0.683, 0.125),
    L('Freight elevator at Station C', 0.416, 0.723, 0.125),
    L('98,765', 0.2, 0.92, 0.05, 0.02),
  ];
  
  const d = parser.parse(multiStopScreen);
  
  // Check that multiple pickups and dropoffs are captured
  assert.ok(d.pickupStops && d.pickupStops.length === 2, 'Should capture 2 pickup locations');
  assert.strictEqual(d.lines.length, 3);
  assert.ok(d.dropoffStops && d.dropoffStops.length === 3, 'Should capture 3 dropoff locations');
  
  // Check pickup locations
  assert.ok(d.pickupStops.some(s => s.location.includes('Station X')), 'Should include Station X pickup');
  assert.ok(d.pickupStops.some(s => s.location.includes('Station Y')), 'Should include Station Y pickup');
  
  // Check dropoff locations
  assert.ok(d.dropoffStops.some(s => s.location.includes('Station A')), 'Should include Station A dropoff');
  assert.ok(d.dropoffStops.some(s => s.location.includes('Station B')), 'Should include Station B dropoff');
  assert.ok(d.dropoffStops.some(s => s.location.includes('Station C')), 'Should include Station C dropoff');
  
  // Check total quantity - for multi-stop with same cargo, the totals are summed
  // Each stop has "Deliver 0/6 SCU", so total = 6+6+6 = 18
  // OR if it's different cargo at each stop, the total is the sum of individual totals
  // For this test, we expect the original logic to work (sum of all totals)
  assert.ok(parseInt(d.quantity) >= 18, 'Total quantity should be at least the sum of all delivery totals');
  
});

test('misread headers and a cut-off objective still give the full place names', () => {
  // "DROP 0FF" with a zero, "LS" for "L5": both seen from text recognition.
  const details = "ship that can handle 4 SCU cargo containers, then give this trial run a shot. PICK UP Freight elevator at Beautiful Glen Station at Crusader's LS Lagrange point. DROP 0FF Freight elevator at August Dunlow Spaceport in Orison. Complete this contract and we'll send more hauling opportunities your way. And don't forget to pack a handheld tractor beam to bring along.";
  const found = parser.locationSections(details);
  assert.deepStrictEqual(found.pickup, ["Beautiful Glen Station at Crusader's LS Lagrange point"]);
  assert.deepStrictEqual(found.dropoff, ['August Dunlow Spaceport in Orison']);
});
test('several places under one header are all captured, and prose is not', () => {
  const found = parser.locationSections('PICK UP Freight elevator at Alpha Station. Freight elevator at Beta Depot above Pyro VI. DROP OFF Cargo deck at Gamma Port. Thanks for flying with us at short notice.');
  assert.deepStrictEqual(found.pickup, ['Alpha Station', 'Beta Depot above Pyro VI']);
  assert.deepStrictEqual(found.dropoff, ['Gamma Port']);
});

// Real text from Apple Vision on a contract screenshot (2026-11-23). The
// "DROP OFF" heading and several detail lines were not read at all.
// Positions are approximate: details on the left, objectives on the right.
const realRead = (() => {
  const rows = [
    ['& MARK ALL READ', 0.2], ['OFFERS', 0.4], ['ACCEPTED (1/10)', 0.45], ['HISTORY', 0.52], ['BEACONS', 0.58],
    ['Reward', 0.63, 'r1'], ['a 52,500', 0.78, 'r1'], ['W HAULING', 0.2], ['Seeking New Haulers', 0.4, null, 0.03],
    ['Contract Deadline', 0.63, 'r2'], ['N/A', 0.79, 'r2'], ['Contracted By', 0.63, 'r3'], ['Red Wind Linehaul', 0.75, 'r3'],
    ['RED WIND SEEKING NEW HAULERS', 0.2], ['52k', 0.34], ['RED WIND LINEHAUL', 0.2], ['6m 20s', 0.34],
    ['DETAILS', 0.4, 'h'], ['PRIMARY OBJECTIVES', 0.6, 'h'],
    ['• Deliver 0/6 SCU of Ship Ammunition to Augus', 0.61], ["\"YOUR GOODS IN GOOD HANDS'", 0.4],
    ['• Collect Ship Ammunition from CRU-L5 B', 0.62], ['Red Wind is looking to bolster our roster of haulers. Need', 0.4],
    ['PICK UP', 0.4], ["Freight elevator at Beautiful Glen Station at Crusader's L5", 0.4], ['Lagrange point.', 0.4],
    ['Freight elevator at August Dunlow Spaceport in Orison.', 0.4],
    ["Complete this contract and we'll send more hauling opportunities", 0.4],
    ["our way. And don't forget to pack a handheld tractor beam to", 0.4], ['bring along.', 0.4],
    ['ABANDON', 0.4], ['SHARE', 0.75], ['TRACK', 0.8], ['a 3,444,135', 0.28], ['• REDSHIRTSTEVE', 0.28],
  ];
  const rowY = {};
  let y = 0.05;
  return rows.map(([text, x, row, h]) => {
    if (row && rowY[row] != null) return { text, x, y: rowY[row], w: 0.1, h: h || 0.015 };
    y += 0.025;
    if (row) rowY[row] = y;
    return { text, x, y, w: 0.1, h: h || 0.015 };
  });
})();
test('real read with the DROP OFF heading missing still gets both places right', () => {
  const d = parser.parse(realRead);
  assert.strictEqual(d.origin, "Beautiful Glen Station at Crusader's L5 Lagrange point");
  assert.strictEqual(d.destination, 'August Dunlow Spaceport in Orison');
  assert.strictEqual(d.title, 'Red Wind Seeking New Haulers');
  assert.strictEqual(d.credits, '52500');
  assert.strictEqual(d.quantity, '6');
  assert.strictEqual(d.faction, 'Red Wind Linehaul');
  // The "4 SCU cargo containers" line was not read, so the size stays blank with a warning.
  assert.strictEqual(d.containerSize, '');
  assert.ok(d.warnings.some((w) => w.includes('Container size not found')));
});
test('with no objective names to go on, a lost heading still splits pick up from drop off', () => {
  const sorted = parser.sortLocations({ pickup: ['Alpha Station', 'Beta Depot'], dropoff: [] }, [], []);
  assert.deepStrictEqual(sorted, { pickup: ['Alpha Station'], dropoff: ['Beta Depot'] });
});

// --- Routes and quantum time ---------------------------------------------------
const multi = { id: 'm', quantity: 424, originStationID: 'a', destinationStationID: 'b',
  pickupStops: [{ cargo: 'Hydrogen Fuel', stationID: 'a' }, { cargo: 'Scrap', stationID: 'a' }],
  dropoffStops: [{ cargo: 'Hydrogen Fuel', total: 288, stationID: 'b' }, { cargo: 'Scrap', total: 96, stationID: 'c' }, { cargo: 'Cobalt', total: 40, stationID: 'b' }] };
test('a multi-stop contract visits every stop once, in order', () => {
  assert.deepStrictEqual(scoring.routeStopIDs(multi), ['a', 'b', 'c']);
  assert.strictEqual(scoring.routeDistance(multi, 'auto', legDistance).distance, 50e9);
});
test('a contract without saved stops still uses origin and destination', () => {
  assert.deepStrictEqual(scoring.routeStopIDs(job), ['a', 'b']);
  assert.strictEqual(scoring.routeDistance(job, 'auto', legDistance).distance, 40e9);
});
test('the current location adds the leg to the first stop', () => {
  assert.strictEqual(scoring.routeDistance(job, 'z', legDistance).distance, 45e9);
});
test('time is quantum travel only: distance divided by quantum speed', () => {
  const r = scoring.scoreContract(job, ctx({ candidateShips: [huge] }));
  // 40 Gm at 500,000 km/s is 80 seconds. No loading or docking time is added.
  assert.ok(Math.abs(r.quantumMinutes - 80 / 60) < 1e-9);
  assert.strictEqual(scoring.formatMinutes(r.quantumMinutes), '1 min');
});
test('cargo quantity does not change the travel time', () => {
  const light = scoring.scoreContract(Object.assign({}, job, { quantity: 1 }), ctx({ candidateShips: [huge] })).quantumMinutes;
  const heavy = scoring.scoreContract(Object.assign({}, job, { quantity: 600, containerSize: null }), ctx({ candidateShips: [huge] })).quantumMinutes;
  assert.strictEqual(light, heavy);
});
test('an unknown distance gives an unknown time, never a made-up one', () => {
  const r = scoring.scoreContract(Object.assign({}, job, { destinationStationID: 'nowhere' }), ctx({ candidateShips: [huge] }));
  assert.strictEqual(r.distance, null);
  assert.strictEqual(r.quantumMinutes, null);
});
test('route fuel scales from the benchmark trip', () => {
  // Huge burns 1600 over its benchmark of 80 s at 500e6 m/s, which is 40 Gm. Same distance, same fuel.
  assert.ok(Math.abs(scoring.quantumFuel(40e9, huge) - 1600) < 1e-6);
  assert.ok(Math.abs(scoring.quantumFuel(20e9, huge) - 800) < 1e-6);
});
test('the route label never starts with the current location', () => {
  const r = scoring.scoreContract(job, ctx({ currentLocationID: 'z', stations: [{ id: 'a', name: 'Alpha' }, { id: 'b', name: 'Beta' }, { id: 'z', name: 'Zed' }] }));
  assert.strictEqual(r.route, 'Alpha → Beta');
});
test('a short, well-paid hop outranks a long one when distances are known', () => {
  const near = { id: 'n', quantity: 6, credits: 50000, rep: 0, originStationID: 'b', destinationStationID: 'c' };
  const far = { id: 'f', quantity: 6, credits: 50000, rep: 0, originStationID: 'a', destinationStationID: 'b' };
  const stats = scoring.fleetStats(fleet);
  const cStats = scoring.contractStats([near, far], (c) => scoring.routeDistance(c, 'auto', legDistance), stats);
  assert.strictEqual(cStats.byTime, true);
  const a = scoring.scoreContract(near, ctx({ contractStats: cStats, candidateShips: [small] })).chosen.score;
  const b = scoring.scoreContract(far, ctx({ contractStats: cStats, candidateShips: [small] })).chosen.score;
  assert.ok(a > b);
});

// --- Location names and distances ------------------------------------------------
// Names are real ones from the wiki API location list, plus the two from a
// contract screenshot (Ruin Station, Pyro VI). Positions here are invented
// test values, not game data.
const LOCS = [
  { id: 'L1', name: 'Baijini Point', type: 'Manmade', system: 'stanton', x: 0, y: 0, z: 0 },
  { id: 'L2', name: 'Baijini Point Clinic', type: 'Outpost', system: 'stanton', x: 0, y: 0, z: 0 },
  { id: 'L3', name: 'CRU-L5 Beautiful Glen Station', type: 'Manmade', system: 'stanton', x: 3e9, y: 4e9, z: 0 },
  { id: 'L4', name: 'CRU-L5 Beautiful Glen Clinic', type: 'Outpost', system: 'stanton', x: 3e9, y: 4e9, z: 0 },
  { id: 'L5', name: 'Orison', type: 'LandingZone', system: 'stanton', x: 0, y: 10e9, z: 0 },
  { id: 'L6', name: 'August Dunlow Exhibition Hall', type: 'PointOfInterest', system: 'stanton', x: 0, y: 10e9, z: 0 },
  { id: 'L7', name: 'Ruin Station', type: 'Manmade', system: 'pyro', x: 6e9, y: 0, z: 0 },
  { id: 'L8', name: 'Pyro VI', type: 'Planet', system: 'pyro', x: 6e9, y: 1e9, z: 0 },
  { id: 'J1', name: 'Stanton Pyro Jump Point', type: 'JumpPoint', system: 'stanton', x: 0, y: 0, z: 8e9 },
  { id: 'J2', name: 'Pyro Stanton Jump Point', type: 'JumpPoint', system: 'pyro', x: 0, y: 0, z: 0 },
];
const JUMPS = [{ entryID: 'J1', exitID: 'J2' }];
const nameOf = (text) => { const m = locations.matchLocation(text, LOCS); return m ? m.location.name : null; };

test('trailing punctuation and "above <planet>" still match the station', () => {
  assert.strictEqual(nameOf('Baijini Point.'), 'Baijini Point');
  assert.strictEqual(nameOf('Ruin Station above Pyro VI.'), 'Ruin Station');
  assert.strictEqual(nameOf('Ruin Station above'), 'Ruin Station');
});
test('a reworded name matches by its words', () => {
  assert.strictEqual(nameOf("Beautiful Glen Station at Crusader's L5 Lagrange point"), 'CRU-L5 Beautiful Glen Station');
});
test('one misread letter is tolerated', () => {
  assert.strictEqual(nameOf('August Ounlow Exhibition Hall'), 'August Dunlow Exhibition Hall');
});
test('a place inside a city falls back to the city', () => {
  assert.strictEqual(nameOf('August Dunlow Spaceport in Orison'), 'Orison');
});
test('the pick up never turns into the drop off city', () => {
  // The whole details paragraph must not be read as one place name.
  assert.strictEqual(nameOf("Beautiful Glen Station at Crusader's LS Lagrange point"), 'CRU-L5 Beautiful Glen Station');
  assert.strictEqual(nameOf("Beautiful Glen Station at Crusader's L5 Lagrange point. DROP 0FF Freight elevator at August Dunlow Spaceport in Orison. Complete this contract"), 'CRU-L5 Beautiful Glen Station');
});
test('a cut-off objective name breaks a tie between similar places', () => {
  const m = locations.matchLocation('Beautiful Glen', LOCS, 'CRU-L5 Beautiful Glen S');
  assert.strictEqual(m.location.name, 'CRU-L5 Beautiful Glen Station');
});
test('a cut-off name matches only when it is unambiguous', () => {
  assert.strictEqual(nameOf('Ruin Sta'), 'Ruin Station');
  assert.strictEqual(nameOf('CRU-L5 B'), null); // station or clinic: cannot tell
});
test('unrelated text matches nothing', () => {
  assert.strictEqual(nameOf('Somewhere Else Entirely'), null);
});
test('distance inside one system is the straight line', () => {
  assert.strictEqual(locations.distanceBetween('L1', 'L3', LOCS, JUMPS).distance, 5e9);
});
test('distance across systems goes through the jump point', () => {
  const d = locations.distanceBetween('L1', 'L7', LOCS, JUMPS);
  // 8 Gm to the Stanton jump point, then 6 Gm from the Pyro side. The tunnel is not counted.
  assert.strictEqual(d.distance, 14e9);
  assert.strictEqual(d.jumps, 1);
});
test('a missing position gives no distance', () => {
  assert.strictEqual(locations.distanceBetween('L1', 'nope', LOCS, JUMPS), null);
});

// --- Planner -------------------------------------------------------------------
// Stations on a line: A at 0, B at 10 Gm, C at 20 Gm, D at 200 Gm (far away).
const POS = { A: 0, B: 10e9, C: 20e9, D: 200e9 };
const planLeg = (a, b) => (POS[a] == null || POS[b] == null ? null : { distance: Math.abs(POS[a] - POS[b]), jumps: 0 });
const hauler = { id: 'hauler', name: 'Hauler', cargoCapacity: 100, maxContainerSCU: 16, quantumSpeed: 100e6, benchmarkSeconds: 100, benchmarkFuel: 500 };
const K = (id, from, to, qty, credits, extra) => Object.assign({ id, originStationID: from, destinationStationID: to, quantity: qty, credits, rep: 0, cargoName: 'Goods' }, extra);
const planInput = (contracts, over) => Object.assign({ contracts, mandatoryIDs: [], ship: hauler, startStationID: 'A', legDistance: planLeg,
  hasPosition: (id) => POS[id] != null, priority: 'AUEC Credits', minutesPerStop: 0, maxContracts: 10 }, over);

test('takes two jobs that share a route', () => {
  const p = planner.planForShip(planInput([K('1', 'A', 'B', 40, 50000), K('2', 'A', 'B', 40, 50000)]));
  assert.deepStrictEqual(p.contractIDs.sort(), ['1', '2']);
  assert.strictEqual(p.distance, 10e9);
  assert.strictEqual(p.peakLoad, 80);
});
test('skips a far-away job that would drag the rate down, and says why', () => {
  const p = planner.planForShip(planInput([K('near', 'A', 'B', 40, 50000), K('far', 'A', 'D', 40, 60000)]));
  assert.deepStrictEqual(p.contractIDs, ['near']);
  const why = p.skipped.find((s) => s.contractID === 'far');
  assert.ok(why.reason.startsWith('Not worth the detour'));
});
test('never overfills the hold: delivers one load before taking the next', () => {
  // 60 + 60 SCU cannot ride together in a 100 SCU hold.
  const p = planner.planForShip(planInput([K('1', 'A', 'B', 60, 50000), K('2', 'B', 'C', 60, 50000)]));
  assert.deepStrictEqual(p.contractIDs.sort(), ['1', '2']);
  assert.ok(p.peakLoad <= 100);
  assert.deepStrictEqual(p.steps.map((s) => s.stationID), ['A', 'B', 'C']);
});
test('two jobs from the same place that cannot fit together are not both taken in one trip', () => {
  const p = planner.planForShip(planInput([K('1', 'A', 'C', 60, 50000), K('2', 'A', 'C', 60, 40000)]));
  // Both could be done with a return trip, but that doubles the time for less than double the pay.
  assert.deepStrictEqual(p.contractIDs, ['1']);
});
test('a load larger than the hold is refused with the numbers', () => {
  const p = planner.planForShip(planInput([K('big', 'A', 'B', 150, 90000), K('ok', 'A', 'B', 50, 10000)]));
  assert.deepStrictEqual(p.contractIDs, ['ok']);
  assert.ok(p.skipped.find((s) => s.contractID === 'big').reason.includes('150 SCU'));
});
test('containers too large for the cargo grid are refused', () => {
  const p = planner.planForShip(planInput([K('c', 'A', 'B', 32, 90000, { containerSize: 32 })]));
  assert.strictEqual(p.ok, false);
});
test('accepted contracts stay in the plan even when an offer pays better', () => {
  const p = planner.planForShip(planInput([K('mine', 'A', 'D', 40, 1000), K('offer', 'A', 'B', 40, 90000)], { mandatoryIDs: ['mine'] }));
  assert.ok(p.contractIDs.includes('mine'));
  assert.deepStrictEqual(p.acceptIDs, ['offer']);
});
test('a ship that cannot carry an accepted contract is ruled out', () => {
  const p = planner.planForShip(planInput([K('mine', 'A', 'B', 150, 50000), K('offer', 'A', 'B', 10, 1000)], { mandatoryIDs: ['mine'] }));
  assert.strictEqual(p.ok, false);
  assert.ok(p.reason.startsWith('Cannot carry a contract you already accepted'));
});
test('an offer that cannot be loaded cleanly with the others is left out, and says why', () => {
  // A stand-in for the hold layout: any run carrying both 'x' and 'y' cannot be loaded cleanly.
  const loadCheck = (_ship, plan) => { const ids = new Set(plan.lines.map((l) => l.contractID)); return !(ids.has('x') && ids.has('y')); };
  const p = planner.planForShip(planInput([K('x', 'A', 'B', 40, 50000), K('y', 'A', 'B', 40, 40000)], { loadCheck }));
  assert.deepStrictEqual(p.contractIDs, ['x']);
  assert.strictEqual(p.skipped.find((s) => s.contractID === 'y').reason, 'Does not fit with the others without moving cargo mid-route.');
});
test('accepted jobs that cannot be loaded cleanly name the one to abandon', () => {
  const loadCheck = (_ship, plan) => { const ids = new Set(plan.lines.map((l) => l.contractID)); return !(ids.has('x') && ids.has('y')); };
  const p = planner.planForShip(planInput([K('x', 'A', 'B', 40, 50000, { title: 'Big Haul' }), K('y', 'A', 'B', 40, 9000, { title: 'Small Haul' })], { mandatoryIDs: ['x', 'y'], loadCheck }));
  assert.strictEqual(p.ok, false);
  assert.strictEqual(p.abandonID, 'y');
  assert.ok(p.reason.includes('Abandon Small Haul and the rest fit.'));
});
test('a ship that cannot load the run cleanly loses to one that can', () => {
  const small = Object.assign({}, hauler, { id: 'small', name: 'Small' });
  const big = Object.assign({}, hauler, { id: 'big', name: 'Big' });
  const loadCheck = (ship, plan) => ship.id !== 'small' || plan.lines.length < 2;
  const plans = planner.plan(Object.assign(planInput([K('x', 'A', 'B', 40, 50000), K('y', 'A', 'B', 40, 50000)], { loadCheck }), { ships: [small, big] }));
  assert.strictEqual(plans[0].ship.id, 'big');
  assert.strictEqual(plans[0].contractIDs.length, 2);
  assert.strictEqual(plans[1].contractIDs.length, 1);
});
test('a contract with an unmatched location is left out, not guessed', () => {
  const p = planner.planForShip(planInput([K('lost', 'A', 'Nowhere', 10, 99999), K('ok', 'A', 'B', 10, 1000)]));
  assert.deepStrictEqual(p.contractIDs, ['ok']);
  assert.ok(p.skipped.find((s) => s.contractID === 'lost').reason.includes('not matched'));
});
test('a multi-cargo contract is planned line by line', () => {
  const c = { id: 'm', credits: 363000, rep: 0, quantity: 424, originStationID: 'A', destinationStationID: 'B',
    pickupStops: [{ cargo: 'Hydrogen Fuel', stationID: 'A' }, { cargo: 'Scrap', stationID: 'A' }],
    dropoffStops: [{ cargo: 'Hydrogen Fuel', total: 60, stationID: 'B' }, { cargo: 'Scrap', total: 30, stationID: 'C' }] };
  const p = planner.planForShip(planInput([c]));
  assert.deepStrictEqual(p.steps.map((s) => s.stationID), ['A', 'B', 'C']);
  assert.strictEqual(p.peakLoad, 90);
});
test('pickiness decides whether a smaller add-on job is taken', () => {
  // Job 2 continues the route but pays 40% as much for the same extra distance.
  const jobs = [K('1', 'A', 'B', 40, 50000), K('2', 'B', 'C', 40, 20000)];
  assert.deepStrictEqual(planner.planForShip(planInput(jobs, { pickiness: 1 })).contractIDs, ['1']);
  assert.deepStrictEqual(planner.planForShip(planInput(jobs, { pickiness: 0.5 })).contractIDs, ['1']);
  assert.strictEqual(planner.planForShip(planInput(jobs, { pickiness: 0 })).contractIDs.length, 2);
  // At 80% of the pay it clears the default bar.
  const closer = [K('1', 'A', 'B', 40, 50000), K('2', 'B', 'C', 40, 40000)];
  assert.strictEqual(planner.planForShip(planInput(closer, { pickiness: 0.5 })).contractIDs.length, 2);
});
test('minutes per stop is the player\'s own number and is counted per stop', () => {
  const jobs = [K('1', 'A', 'B', 40, 50000)];
  const none = planner.planForShip(planInput(jobs, { minutesPerStop: 0 }));
  const some = planner.planForShip(planInput(jobs, { minutesPerStop: 10 }));
  assert.strictEqual(none.minutes, none.quantumMinutes);
  assert.strictEqual(some.minutes, some.quantumMinutes + 20); // two stops: pick up and drop off
});
test('ships are compared and the better plan comes first', () => {
  const slow = Object.assign({}, hauler, { id: 'slow', name: 'Slow', quantumSpeed: 20e6 });
  const plans = planner.plan(Object.assign(planInput([K('1', 'A', 'C', 40, 50000)]), { ships: [slow, hauler] }));
  assert.strictEqual(plans[0].ship.id, 'hauler');
});

test('an external-only ship is kept away from stations known to have no external freight', () => {
  const hullC = Object.assign({}, hauler, { id: 'hc', name: 'External Only', externalOnly: true });
  const freight = { A: true, B: true, C: false };
  const p = planner.planForShip(planInput([K('ok', 'A', 'B', 40, 50000), K('no', 'A', 'C', 40, 90000)], { ship: hullC, hasExternalFreight: (id) => freight[id], stationName: (id) => 'Station ' + id }));
  assert.deepStrictEqual(p.contractIDs, ['ok']);
  assert.ok(p.skipped.find((s) => s.contractID === 'no').reason.includes('Station C'));
});
test('an external-only ship may use a station whose external freight is unknown', () => {
  const hullC = Object.assign({}, hauler, { id: 'hc', name: 'External Only', externalOnly: true });
  const freight = { A: true, B: null };
  const p = planner.planForShip(planInput([K('k', 'A', 'B', 40, 50000)], { ship: hullC, hasExternalFreight: (id) => freight[id], stationName: (id) => 'Station ' + id }));
  assert.deepStrictEqual(p.contractIDs, ['k']);
});
test('stop time depends on the station, so an external elevator stop can beat a hangar stop', () => {
  // Same pay and distance. B has an external elevator (5 min), C needs a hangar (20 min).
  const jobs = [K('ext', 'A', 'B', 40, 50000), K('hangar', 'A', 'C', 40, 50000)];
  const minutes = { A: 5, B: 5, C: 20 };
  const equalDistance = (a, b) => (a === b ? { distance: 0, jumps: 0 } : { distance: 10e9, jumps: 0 });
  const p = planner.planForShip(planInput(jobs, { legDistance: equalDistance, stopMinutes: (id) => minutes[id], pickiness: 1 }));
  assert.deepStrictEqual(p.contractIDs, ['ext']);
  assert.strictEqual(p.stopMinutes, 10);
});

// --- Reputation lookup -----------------------------------------------------------
test('rep is read from the rank word in a Red Wind title', () => {
  const r = missions.repFor({ title: 'Rookie Hauler Needed for Direct Bulk Shipment', faction: 'Red Wind Linehaul', rep: 0 }, null);
  assert.strictEqual(r.rep, 200);
  assert.strictEqual(r.source, 'rank');
  assert.strictEqual(missions.repFor({ title: 'Senior Hauler Needed', faction: 'Red Wind Linehaul' }, null).rep, 2000);
});
test('the same rank table is used for Ling Family and Covalex contracts', () => {
  assert.strictEqual(missions.repFor({ title: 'Ling Family Rookie Cargo Haul - Medium Scale', faction: 'Ling Family Hauling' }, null).rep, 200);
  assert.strictEqual(missions.repFor({ title: 'Ling Family Rookie Cargo Haul - Small Scale', faction: 'Ling Family Hauling' }, null).source, 'rank');
  assert.strictEqual(missions.repFor({ title: 'Experienced Cargo Haul', faction: 'Covalex Shipping' }, null).rep, 1000);
});
test('rank values are not applied to other contractors', () => {
  assert.strictEqual(missions.repFor({ title: 'Junior Courier Wanted', faction: 'Someone Else' }, null).source, 'none');
});
test('a rep you entered always wins', () => {
  const r = missions.repFor({ title: 'Rookie Hauler Needed', faction: 'Red Wind Linehaul', rep: 999 }, null);
  assert.strictEqual(r.rep, 999);
  assert.strictEqual(r.source, 'entered');
});
test('API mission data is used when every record with that title agrees', () => {
  const index = missions.buildIndex([{ title: 'A Batch from Scratch', rep: 1000 }, { title: 'Mixed Job', rep: 100 }, { title: 'Mixed Job', rep: 200 }]);
  assert.strictEqual(missions.repFor({ title: 'A batch from scratch' }, index).rep, 1000);
  assert.strictEqual(missions.repFor({ title: 'Mixed Job' }, index).source, 'none');
});
test('an external-only ship scores 0 only when a stop is known to lack external freight', () => {
  const hullC = Object.assign({}, huge, { id: 'hc', name: 'External Only', externalOnly: true });
  const none = [{ id: 'a', name: 'Alpha', hasExternalCargo: true }, { id: 'b', name: 'Beta', hasExternalCargo: false }];
  const r = scoring.scoreContract(job, ctx({ candidateShips: [hullC], stations: none }));
  assert.strictEqual(r.chosen.score, 0);
  assert.ok(r.chosen.reasons[0].includes('Beta'));
  const unknown = [{ id: 'a', name: 'Alpha', hasExternalCargo: true }, { id: 'b', name: 'Beta', hasExternalCargo: null }];
  assert.ok(scoring.scoreContract(job, ctx({ candidateShips: [hullC], stations: unknown })).chosen.score > 0);
});
test('the location picker groups a system into stations, planets and outposts', () => {
  const L = [
    { id: 'star', name: 'Stanton', type: 'Star', system: 'stanton', parentID: null },
    { id: 'hur', name: 'Hurston', type: 'Planet', system: 'stanton', parentID: 'star' },
    { id: 'abe', name: 'Aberdeen', type: 'Moon', system: 'stanton', parentID: 'hur' },
    { id: 'eve', name: 'Everus Harbor', type: 'Manmade', system: 'stanton', parentID: 'hur' },
    { id: 'clinic', name: 'Everus Harbor Clinic', type: 'Outpost', system: 'stanton', parentID: 'eve' },
    { id: 'lor', name: 'Lorville', type: 'LandingZone', system: 'stanton', parentID: 'hur' },
    { id: 'edm', name: 'HDMS-Edmond', type: 'Outpost', system: 'stanton', parentID: 'hur' },
    { id: 'bad', name: 'Hidden Bunker', type: 'Outpost_InvalidQT', system: 'stanton', parentID: 'hur' },
    { id: 'l1', name: 'HUR-L1 Green Glade Station', type: 'Manmade_VisibleOnInteraction', system: 'stanton', parentID: 'star' },
    { id: 'rock', name: 'Rock', type: 'Asteroid', system: 'stanton', parentID: 'star' },
    { id: 'ruin', name: 'Ruin Station', type: 'Manmade', system: 'pyro', parentID: null },
    { id: 'odd', name: 'Odd Place', type: 'SomethingNew', system: 'nyx', parentID: null },
  ];
  assert.deepStrictEqual(locations.systemsOf(L), ['nyx', 'pyro', 'stanton']);
  const stanton = locations.placesIn('stanton', L);
  assert.deepStrictEqual(stanton.stations.map((l) => l.id), ['eve', 'l1']);
  assert.deepStrictEqual(stanton.bodies.map((l) => l.id), ['hur']); // Aberdeen has nothing on it
  assert.deepStrictEqual(locations.outpostsOf('hur', L).map((l) => l.id), ['edm', 'lor']);
  assert.deepStrictEqual(locations.pickerPath('lor', L), { system: 'stanton', bodyID: 'hur' });
  assert.deepStrictEqual(locations.pickerPath('eve', L), { system: 'stanton', bodyID: null });
  // Nothing recognised in Nyx, so it falls back to a flat list instead of going empty.
  assert.deepStrictEqual(locations.placesIn('nyx', L).flat.map((l) => l.id), ['odd']);
});
test('one drop off shared by several loads is normal and gets no warning', () => {
  // From a real offer: two pick ups, two cargo types, everything to Seraphim Station.
  const text = [
    'Rookie Rank - Solar Small Cargo Haul', 'Reward', '42,000', 'Contracted By', 'Covalex Independent Contractors',
    'PRIMARY OBJECTIVES',
    'Collect Waste from CRU-L5 Beautiful Glen Station.', 'Deliver 0/2 SCU of Waste to Seraphim Station above Crusader.',
    'Collect Waste from CRU-L4 Shallow Fields Station.', 'Deliver 0/3 SCU of Waste to Seraphim Station above Crusader.',
    'Collect Scrap from CRU-L5 Beautiful Glen Station.', 'Deliver 0/2 SCU of Scrap to Seraphim Station above Crusader.',
    'Collect Scrap from CRU-L4 Shallow Fields Station.', 'Deliver 0/3 SCU of Scrap to Seraphim Station above Crusader.',
  ];
  const draft = parser.parse(text.map((t, i) => ({ text: t, x: 0.6, y: 0.1 + i * 0.03, w: 0.3, h: 0.02 })));
  assert.ok(!draft.warnings.some((w) => /more than once|Nyx Gateway/.test(w)), draft.warnings.join(' | '));
  assert.strictEqual(Number(draft.quantity), 10);
  assert.strictEqual(draft.dropoffStops.length, 4);
  // Each delivery takes the pick up listed directly above it, not the first one with the same cargo.
  assert.deepStrictEqual(draft.lines.map((l) => l.cargo + ' ' + l.qty + ' ' + l.from.slice(0, 6)), ['Waste 2 CRU-L5', 'Waste 3 CRU-L4', 'Scrap 2 CRU-L5', 'Scrap 3 CRU-L4']);
});
test('a planet named after a place is not taken for the place', () => {
  const L = [{ id: 'mt', name: 'microTech', type: 'Planet' }, { id: 'cov', name: 'Covalex Distribution Centre S4DC05', type: 'Outpost' }];
  assert.strictEqual(locations.matchLocation('Shubin Mining Facility SMO-22 on microTech', L), null);
  assert.strictEqual(locations.matchLocation('microTech', L).location.id, 'mt');
  // American and British spelling of the same place still match, flagged as a close match.
  const m = locations.matchLocation('Covalex Distribution Center S4DC05', L);
  assert.strictEqual(m.location.id, 'cov');
  assert.notStrictEqual(m.how, 'exact');
});
test('reads the short "Deliver n/n SCU to" wording, bulleted drop offs and delivered progress', () => {
  const P = (t, x, y) => ({ text: t, x, y, w: 0.3, h: 0.02 });
  const d = parser.parse([
    P('Experienced Rank - Local Small Cargo Haul', 0.36, 0.21), P('DETAILS', 0.36, 0.30), P('PRIMARY OBJECTIVES', 0.64, 0.30),
    P("There's a load of stims at Covalex Distribution Center S4DC05 on", 0.36, 0.364), P('microTech ready to be picked up from a freight elevator and', 0.36, 0.38),
    P('delivered to a few spots. They will be packaged up in containers 4', 0.36, 0.395), P('SCU or smaller. Any chance you can knock this one out for me?', 0.36, 0.41),
    P("Doesn't matter what order you drop them off.", 0.36, 0.442), P('DROP OFF LOCATIONS (ANY ORDER)', 0.36, 0.473),
    P('- Freight elevator at Shubin Mining Facility SMO-13 on microTech', 0.36, 0.503), P('- Freight elevator at Shubin Mining Facility SMO-18 on microTech', 0.36, 0.519),
    P('- Freight elevator at Shubin Mining Facility SMO-10 on microTech', 0.36, 0.534), P('- Freight elevator at Shubin Mining Facility SMO-22 on microTech', 0.36, 0.55),
    P('Glad I never picked up the habit myself because I swear I get more', 0.36, 0.581),
    // "from" damaged by screen clutter, as in the real screenshot.
    P('Collect Stims lrom Covalex Distribution Center S4DC05.', 0.653, 0.334),
    P('Deliver 3/3 SCU to Shubin Mining Facility SMO-18.', 0.666, 0.359), P('Deliver 2/2 SCU to Shubin Mining Facility SMO-13.', 0.666, 0.387),
    P('Deliver 0/2 SCU to Shubin Mining Facility SMO-22.', 0.666, 0.415), P('Deliver 3/3 SCU to Shubin Mining Facility SMO-10.', 0.666, 0.443),
  ]);
  assert.strictEqual(d.dropoffStops.length, 4);
  assert.deepStrictEqual(d.lines, [{ cargo: 'Stims', qty: 2, from: 'Covalex Distribution Center S4DC05.', to: 'Shubin Mining Facility SMO-22 on microTech' }]);
  assert.strictEqual(d.containerSize, '4');
  assert.ok(d.warnings.some((w) => w.includes('3 of 4 loads are already delivered')));
  assert.ok(!d.warnings.some((w) => /not found/.test(w) && /Pick up|Drop off/.test(w)));
});
test('reads objectives that wrap onto a second line, with the Collect nested under the Deliver', () => {
  // From a real offer: Deliver lines are the parents, each with its Collect indented below it.
  const P = (t, x, y) => ({ text: t, x, y, w: 0.3, h: 0.014 });
  const d = parser.parse([
    P('Rookie Hauler Needed for Large Shipment', 0.39, 0.30), P('DETAILS', 0.39, 0.374), P('PRIMARY OBJECTIVES', 0.60, 0.374),
    P('DROP OFF LOCATIONS (ANY ORDER)', 0.39, 0.569), P('- Freight elevator at Canard View on Pyro VI', 0.39, 0.597), P("- Freight elevator at Jackson's Swap on Pyro II", 0.39, 0.611),
    P("You'll need enough room for 16 SCU cargo containers, and your", 0.39, 0.639),
    P('Deliver 0/32 SCU of Ship Ammunition to Canard View on', 0.611, 0.405), P('Pyro VI.', 0.611, 0.421),
    P('Collect Ship Ammunition from ArcCorp Mining Area', 0.621, 0.443), P('048.', 0.621, 0.459),
    P('Deliver 0/32 SCU of Hydrogen to Canard View on Pyro VI.', 0.611, 0.487),
    P('Collect Hydrogen from Other Depot 7.', 0.621, 0.509),
    P("Deliver 0/20 SCU of Medical Supplies to Jackson's Swap", 0.611, 0.537), P('on Pyro II.', 0.611, 0.553),
    P('Collect Medical Supplies from ArcCorp Mining Area', 0.621, 0.575), P('048.', 0.621, 0.591),
  ]);
  assert.deepStrictEqual(d.lines.map((l) => [l.cargo, l.qty, l.from, l.to]), [
    ['Ship Ammunition', 32, 'ArcCorp Mining Area 048.', 'Canard View on Pyro VI'],
    ['Hydrogen', 32, 'Other Depot 7.', 'Canard View on Pyro VI'],
    ['Medical Supplies', 20, 'ArcCorp Mining Area 048.', "Jackson's Swap on Pyro II"],
  ]);
  assert.strictEqual(d.containerSize, '16');
});
test('a stop that lost its second line is filled in from a matching stop in the same contract', () => {
  const P = (t, x, y) => ({ text: t, x, y, w: 0.3, h: 0.014 });
  const d = parser.parse([
    P('PRIMARY OBJECTIVES', 0.60, 0.374),
    P('Deliver 0/32 SCU of Hydrogen to Canard View on Pyro VI.', 0.611, 0.405), P('Collect Hydrogen from ArcCorp Mining Area 048.', 0.621, 0.427),
    // The "048." under this one was not read.
    P("Deliver 0/32 SCU of Ship Ammunition to Jackson's Swap on Pyro II.", 0.611, 0.487), P('Collect Ship Ammunition from ArcCorp Mining Area', 0.621, 0.509),
  ]);
  assert.deepStrictEqual(d.lines.map((l) => l.from), ['ArcCorp Mining Area 048.', 'ArcCorp Mining Area 048.']);
  assert.ok(d.warnings.some((w) => w.includes('looked cut short')));
});
test('the hold picture: each row adds up to the hold after that stop', () => {
  const p = planner.planForShip(planInput([K('a', 'A', 'B', 40, 50000), K('b', 'A', 'C', 30, 60000)]));
  const rows = glyphs.holdRows(p);
  assert.strictEqual(rows.length, p.steps.length);
  rows.forEach((row, i) => assert.strictEqual(row.total, p.steps[i].holdAfter));
  // Cargo that leaves first sits on the right.
  const first = rows[0].segments;
  if (first.length === 2) assert.ok(p.steps.findIndex((s) => s.unload.includes(first[0].line)) >= p.steps.findIndex((s) => s.unload.includes(first[1].line)));
});
test('the visual code: a cargo always looks the same, boxes become bars, unknown stays plain', () => {
  assert.deepStrictEqual(glyphs.cargoStyle('Scrap'), glyphs.cargoStyle('  scrap '));
  assert.deepStrictEqual(glyphs.boxes(32, 8), { count: 4, percent: 25 });
  assert.strictEqual(glyphs.boxes(32, null), null);
  assert.strictEqual(glyphs.boxes(4, 24), null); // a box bigger than the load makes no sense
  // Shown together, up to ten cargos never share a colour.
  const names = ['Waste', 'Scrap', 'Stims', 'Hydrogen Fuel', 'Potassium', 'Quartz', 'Ship Ammunition', 'Medical Supplies', 'Agricium', 'Fresh Food'];
  const styleOf = glyphs.distinctStyles(names);
  assert.strictEqual(new Set(names.map((n) => styleOf(n).colour)).size, names.length);
  // A load can carry its own box size, which reaches the picture through the plan.
  const job = { id: 'j', lines: [{ cargo: 'Quartz', qty: 8, box: 1, fromStationID: 'A', toStationID: 'B' }] };
  assert.strictEqual(planner.cargoLinesFor(job)[0].box, 1);
});
test('a job saved with rows plans each load from its own pick up', () => {
  const job = { id: 'j', cargoName: 'Waste, Scrap', quantity: 10, originStationID: 'A', destinationStationID: 'C', lines: [
    { cargo: 'Waste', qty: 2, fromStationID: 'A', toStationID: 'C' }, { cargo: 'Waste', qty: 3, fromStationID: 'B', toStationID: 'C' },
  ] };
  assert.deepStrictEqual(planner.cargoLinesFor(job).map((l) => l.from + l.qty + l.to), ['A2C', 'B3C']);
  // A job from before rows existed still plans, by the old stop pairing.
  const old = { id: 'o', cargoName: 'Ore', quantity: 6, originStationID: 'A', destinationStationID: 'B' };
  assert.deepStrictEqual(planner.cargoLinesFor(old), [{ contractID: 'o', cargo: 'Ore', qty: 6, from: 'A', to: 'B' }]);
  assert.strictEqual(planner.cargoLinesFor({ id: 'x', lines: [{ cargo: 'Ore', qty: null, fromStationID: 'A', toStationID: 'B' }] }), null);
});
test('the Nyx Gateway quirk is flagged, not silently changed', () => {
  const quirk = realRead.map((l) => (l.text.includes('Deliver 0/6') ? Object.assign({}, l, { text: '• Deliver 0/6 SCU of Ship Ammunition to Destination address' }) : l));
  assert.ok(parser.parse(quirk).warnings.some((w) => w.includes('Nyx Gateway')));
});

// --- Found by the fake-contract check on 2026-11-24 (checks/screenshots) --------
// Each of these went wrong in the app. They are built on the real layouts above.
test('a single pick up named in full in the details is used for the cargo row', () => {
  // The objectives say "CRU-L5 B"; the details say "Beautiful Glen Station at
  // Crusader's L5 Lagrange point". The row used to keep the code, which then
  // matched the Lagrange point marker instead of the station.
  for (const read of [screen, realRead]) {
    const d = parser.parse(read);
    assert.strictEqual(d.lines.length, 1);
    assert.strictEqual(d.lines[0].from, "Beautiful Glen Station at Crusader's L5 Lagrange point");
  }
});
test('the title is never a line from the description, however tall it was read', () => {
  const tall = realRead.map((l) => (/^Freight elevator at Beautiful/.test(l.text) ? Object.assign({}, l, { h: 0.06 }) : l));
  assert.strictEqual(parser.parse(tall).title, 'Red Wind Seeking New Haulers');
});
test('a two-word title is read', () => {
  const two = screen.map((l) => (l.text === 'Seeking New Haulers' ? Object.assign({}, l, { text: 'Cargo Run' }) : l.text === 'RED WIND SEEKING NEW HAULERS' ? Object.assign({}, l, { text: 'CARGO RUN' }) : l));
  assert.strictEqual(parser.parse(two).title, 'Cargo Run');
});
test('with only the objectives in the picture, the title is blank and flagged', () => {
  const d = parser.parse(screen.filter((l) => l.x >= 0.62));
  assert.strictEqual(d.title, '');
  assert.ok(d.warnings.some((w) => w.includes('Title not found')));
  assert.strictEqual(d.lines.length, 1);
});
test('a sentence in the description is not read as a load', () => {
  const d = parser.parse(screen.concat([
    L('Last month we moved 12 SCU of Scrap to a buyer in a hurry and', 0.35, 0.60, 0.25),
    L('it went badly. Deliver on time and collect your pay from us, no excuses.', 0.35, 0.616, 0.25),
  ]));
  assert.strictEqual(d.lines.length, 1);
  assert.strictEqual(d.lines[0].cargo, 'Ship Ammunition');
  assert.strictEqual(d.quantity, '6');
});
test('a description line starting with "Reward" does not replace the reward', () => {
  const d = parser.parse(screen.concat([L('Reward is paid in full on delivery.', 0.35, 0.60, 0.25)]));
  assert.strictEqual(d.credits, '52500');
});
test('a contract with every load delivered offers nothing to haul', () => {
  const P = (t, x, y) => ({ text: t, x, y, w: 0.3, h: 0.02 });
  const d = parser.parse([
    P('Rookie Rank - Local Small Cargo Haul', 0.36, 0.21), P('DETAILS', 0.36, 0.30), P('PRIMARY OBJECTIVES', 0.64, 0.30),
    P('Collect Quartz from Port Tressler.', 0.653, 0.334), P('Deliver 4/4 SCU of Quartz to New Babbage.', 0.666, 0.359),
  ]);
  assert.strictEqual(d.allDelivered, true);
  assert.deepStrictEqual(d.lines, []);
  assert.strictEqual(d.quantity, '');
});
test('Deliver lines with their Collect below pair up even when the indent is lost', () => {
  // Same x for every line: a bullet read as a character cancels the indent.
  const P = (t, y) => ({ text: t, x: 0.652, y, w: 0.3, h: 0.014 });
  const d = parser.parse([
    { text: 'Rookie Hauler Needed for Large Shipment', x: 0.39, y: 0.30, w: 0.3, h: 0.03 }, { text: 'DETAILS', x: 0.39, y: 0.374, w: 0.05, h: 0.014 }, { text: 'PRIMARY OBJECTIVES', x: 0.64, y: 0.374, w: 0.1, h: 0.014 },
    P('Deliver 0/12 SCU of Ship Ammunition to CRU-L4 Shallow Fields Station.', 0.40), P('Collect Ship Ammunition from ArcCorp Mining Area 141.', 0.43),
    P('Deliver 0/10 SCU of Ship Ammunition to CRU-L4 Shallow Fields Station.', 0.46), P('Collect Ship Ammunition from ArcCorp Mining Area 157.', 0.49),
  ]);
  assert.deepStrictEqual(d.lines.map((l) => [l.qty, l.from]), [[12, 'ArcCorp Mining Area 141.'], [10, 'ArcCorp Mining Area 157.']]);
});
test('Collect lines with their Deliver lines below still pair up when the indent is lost', () => {
  const P = (t, y) => ({ text: t, x: 0.652, y, w: 0.3, h: 0.014 });
  const d = parser.parse([
    { text: 'PRIMARY OBJECTIVES', x: 0.64, y: 0.374, w: 0.1, h: 0.014 },
    P('Collect Waste from CRU-L5 Beautiful Glen Station.', 0.40), P('Deliver 0/2 SCU of Waste to Seraphim Station.', 0.43),
    P('Collect Scrap from CRU-L4 Shallow Fields Station.', 0.46), P('Deliver 0/3 SCU of Scrap to Seraphim Station.', 0.49),
  ]);
  assert.deepStrictEqual(d.lines.map((l) => [l.qty, l.cargo, l.from]), [[2, 'Waste', 'CRU-L5 Beautiful Glen Station.'], [3, 'Scrap', 'CRU-L4 Shallow Fields Station.']]);
});

test('loads that each fit but not together: the ship is eligible and says it needs more than one trip', () => {
  const split = { id: 'sp', quantity: 12, containerSize: 4, credits: 30000, rep: 0, riskLevel: 0, originStationID: 'a', destinationStationID: 'b',
    lines: [{ cargo: 'Stims', qty: 6, fromStationID: 'a', toStationID: 'b' }, { cargo: 'Waste', qty: 6, fromStationID: 'a', toStationID: 'b' }] };
  const c = ctx({ candidateShips: [small] });
  c.contractStats = scoring.contractStats([split], (x) => scoring.routeDistance(x, 'auto', legDistance), c.fleetStats);
  const s = scoring.scoreContract(split, c).chosen;
  assert.strictEqual(s.eligible, true);
  assert.ok(s.reasons.some((r) => r.includes('Too small for one trip')));
  // The plan agrees: it carries the two loads one after the other.
  const p = planner.planForShip({ contracts: [split], mandatoryIDs: [], ship: small, legDistance, hasPosition: () => true, priority: 'Balanced' });
  assert.strictEqual(p.ok, true);
  // One load bigger than the hold still rules the ship out, in both.
  const big = Object.assign({}, split, { quantity: 15, lines: [{ cargo: 'Stims', qty: 9, fromStationID: 'a', toStationID: 'b' }, { cargo: 'Stims', qty: 6, fromStationID: 'a', toStationID: 'c' }] });
  const b = scoring.scoreContract(big, c).chosen;
  assert.strictEqual(b.eligible, false);
  assert.ok(b.reasons[0].includes('one load is 9'));
});
test('a name found in two systems means the one in the system you are in', () => {
  const L = [{ id: 'gp', name: 'Nyx Gateway', type: 'Manmade', system: 'Pyro System' }, { id: 'gs', name: 'Nyx Gateway', type: 'Manmade', system: 'Stanton System' }, { id: 'pt', name: 'Port Tressler', type: 'Manmade', system: 'Stanton System' }];
  const found = locations.matchLocation('Nyx Gateway', L).location;
  assert.deepStrictEqual(locations.sameNameChoice(found, L, 'Stanton System'), { location: L[1], ambiguous: false });
  assert.deepStrictEqual(locations.sameNameChoice(found, L, 'Pyro System'), { location: L[0], ambiguous: false });
  // Not known where you are, or you are somewhere with no such place: flagged, not guessed.
  assert.strictEqual(locations.sameNameChoice(found, L, '').ambiguous, true);
  assert.strictEqual(locations.sameNameChoice(found, L, 'Nyx System').ambiguous, true);
  // A name that exists once is never flagged.
  assert.deepStrictEqual(locations.sameNameChoice(L[2], L, ''), { location: L[2], ambiguous: false });
});

test('a ship that takes the job in one trip is preferred to one that must go back', () => {
  const split = { id: 'sp2', quantity: 12, containerSize: 4, credits: 30000, rep: 0, riskLevel: 0, originStationID: 'a', destinationStationID: 'b',
    lines: [{ cargo: 'Stims', qty: 6, fromStationID: 'a', toStationID: 'b' }, { cargo: 'Waste', qty: 6, fromStationID: 'a', toStationID: 'b' }] };
  const twelve = Object.assign({}, small, { id: 's12', name: 'Twelve', cargoCapacity: 12 });
  const c = ctx({ candidateShips: [small, twelve] });
  c.contractStats = scoring.contractStats([split], (x) => scoring.routeDistance(x, 'auto', legDistance), c.fleetStats);
  assert.strictEqual(scoring.scoreContract(split, c).chosen.shipID, 's12');
});
test('look-alike jobs: a repeat is spotted, two different contracts with the same pay are not', () => {
  const steel = { id: '1', title: 'Junior Rank - Local Medium Cargo Haul', faction: 'Red Wind Linehaul', credits: 74300, lines: [{ cargo: 'Steel', qty: 8, fromStationID: 'bp', toStationID: 'a141' }] };
  // The same contract read from a cropped picture: no title, more loads.
  const again = { id: '2', title: '', faction: 'Red Wind Linehaul', credits: 74300, lines: [{ cargo: 'Steel', qty: 8, fromStationID: 'bp', toStationID: 'a18' }, { cargo: 'Hydrogen Fuel', qty: 12, fromStationID: 'bp', toStationID: 'a141' }] };
  // A different contract: same pay, same contractor, shares Area 141 (seen in the fake set).
  const ammo = { id: '3', title: 'Rookie Hauler Needed for Large Shipment', faction: 'Red Wind Linehaul', credits: 74300, lines: [{ cargo: 'Ship Ammunition', qty: 12, fromStationID: 'a141', toStationID: 'l4' }] };
  assert.strictEqual(scoring.looksLikeSameContract(steel, again), true);
  assert.strictEqual(scoring.looksLikeSameContract(steel, ammo), false);
  assert.strictEqual(scoring.looksLikeSameContract(again, ammo), false);
  assert.strictEqual(scoring.looksLikeSameContract(steel, Object.assign({}, steel, { id: '4', credits: 0 })), false);
});
test('objectives are still found when the heading was read in an odd place, with a warning', () => {
  // Heading far to the right of the objectives, so none of them is "under" it.
  const d = parser.parse(screen.map((l) => (l.text === 'PRIMARY OBJECTIVES' ? Object.assign({}, l, { x: 0.8 }) : l)));
  assert.strictEqual(d.quantity, '6');
  assert.ok(d.warnings.some((w) => w.includes('whole picture was searched')));
});

// --- From the real Apple Vision reads of 24 Nov (checks/reads) --------------------
test('a bullet read as "o" or "0" still starts a new objective', () => {
  // Text and positions as Apple Vision read them from the part-delivered contract.
  const R = (text, x, y) => ({ text, x, y, w: 0.25, h: 0.016 });
  const d = parser.parse([
    R('Experienced Rank - Local Small Cargo Haul', 0.36, 0.18), R('DETAILS', 0.349, 0.282), R('PRIMARY OBJECTIVES', 0.629, 0.279),
    R('Collect Stims from Baijini Point.', 0.647, 0.318), R('o Deliver 2/5 SCU to ArcCorp Mining Area 045.', 0.650, 0.346),
    R('• Deliver 3/3 SCU to ArcCorp Mining Area 048.', 0.650, 0.375), R('o Deliver 0/4 SCU to ArcCorp Mining Area 056.', 0.650, 0.399),
    R('up in containers 4 SCU or smaller.', 0.349, 0.351), R('DROP OFF LOCATIONS (ANY ORDER)', 0.349, 0.411),
    R('- Freight elevator at ArcCorp Mining Area 045 on Wala', 0.349, 0.429), R('- Freight elevator at ArcCorp Mining Area 048 on Wala', 0.349, 0.444), R('- Freight elevator at ArcCorp Mining Area 056 on Wala', 0.349, 0.460),
  ]);
  assert.deepStrictEqual(d.lines.map((l) => [l.qty, l.cargo, l.to]), [[3, 'Stims', 'ArcCorp Mining Area 045 on Wala'], [4, 'Stims', 'ArcCorp Mining Area 056 on Wala']]);
  assert.ok(d.lines.every((l) => /^Baijini Point/.test(l.from)));
  // "0 Deliver" as well, and no objective is glued onto the one above.
  const two = parser.parse([
    R('PRIMARY OBJECTIVES', 0.628, 0.279), R('• Collect Steel from Baijini Point.', 0.638, 0.315), R('• Collect Hydrogen Fuel from Baijini Point.', 0.640, 0.346),
    R('• Deliver 0/8 SCU of Steel to Area18.', 0.640, 0.375), R('0 Deliver 0/12 SCU of Hydrogen Fuel to ArcCorp Mining Area 141.', 0.638, 0.400),
  ]);
  assert.deepStrictEqual(two.lines.map((l) => [l.qty, l.cargo, l.to]), [[8, 'Steel', 'Area18.'], [12, 'Hydrogen Fuel', 'ArcCorp Mining Area 141.']]);
});
test('a misread pick up sentence plus its cut-off code finds the station, not the Lagrange point marker', () => {
  const L = [{ id: 'm', name: 'CRU L5', type: 'Asteroid' }, { id: 's', name: 'CRU-L5 Beautiful Glen Station', type: 'Manmade' }, { id: 'c', name: 'CRU-L5 Beautiful Glen Clinic', type: 'Outpost' }, { id: 'o', name: 'Orison', type: 'LandingZone' }];
  for (const read of ['Beautftul Gien Station at Crusader s L5 Lagrange', "Beautiftul Gien Station at Crusader's L5 Lagrange"]) {
    assert.strictEqual(locations.matchLocation(read, L, 'CRU-L5 B').location.id, 's');
  }
  // With nothing useful in the main text the code alone still cannot choose between station and clinic.
  assert.notStrictEqual((locations.matchLocation('zzzz qqqq', L, 'CRU-L5 B') || { location: {} }).location.id, 'c');
});

test('more accepted loads than the planner can route gives the real reason', () => {
  const big = Object.assign({}, huge);
  const jobsMany = Array.from({ length: 8 }, (_, i) => ({ id: 'm' + i, credits: 1000, status: 'accepted', lines: Array.from({ length: 4 }, () => ({ cargo: 'Stims', qty: 2, fromStationID: 'a', toStationID: 'b' })) }));
  const p = planner.planForShip({ contracts: jobsMany, mandatoryIDs: jobsMany.map((c) => c.id), ship: big, legDistance, hasPosition: () => true, priority: 'Balanced' });
  assert.strictEqual(p.ok, false);
  assert.ok(/32 loads/.test(p.reason) && /up to 30/.test(p.reason), p.reason);
});
test('a left-out offer with no reward read does not claim it pays 0', () => {
  const near = { id: 'n', credits: 50000, rewardKnown: true, lines: [{ cargo: 'Stims', qty: 2, fromStationID: 'a', toStationID: 'b' }] };
  const far = { id: 'f', credits: 0, rewardKnown: false, lines: [{ cargo: 'Scrap', qty: 2, fromStationID: 'b', toStationID: 'c' }] };
  const p = planner.planForShip({ contracts: [near, far], mandatoryIDs: [], ship: huge, legDistance, hasPosition: () => true, priority: 'AUEC Credits', pickiness: 1 });
  const why = p.skipped.find((s) => s.contractID === 'f');
  assert.ok(why && !/ 0 aUEC/.test(why.reason), why && why.reason);
});

// --- Loadouts ----------------------------------------------------------------
// Record shape copied from the live M80 record (api.star-citizen.wiki, 28 Nov 2026), cut down.
const m80Record = {
  name: 'M80', version: '4.10.3-LIVE.13165946',
  weaponry: { pilot_dps: 1635.8, pilot_alpha: 130.8, pilot_sustained_dps: 829, missiles: { count: 2 }, total_missile_damage: 5800 },
  shield: { hp: 20000, regeneration: 3800, face_type: 'Bubble' },
  mounting_positions: [
    { port_id: 'loadout.2', hardpoint_name: 'hardpoint_weapon_rearright', occupied: true, min_size: 4, max_size: 4, mount_type: 'Gimbal',
      payload: [{ uuid: 'rhino', name: 'CF-447 Rhino Repeater', type: 'WeaponGun.Gun', size: 4, combat_stats: { dps: 817.9, sustained_dps: 414.5, alpha: 65.4 } }],
      operating_stations: [{ kind: 'Pilot', name: 'Pilot seat' }], combat_stats: { dps: 817.9, sustained_dps: 414.5, alpha: 65.4 } },
    { port_id: 'loadout.5', hardpoint_name: 'hardpoint_weapon_rearleft', occupied: true, min_size: 4, max_size: 4, mount_type: 'Gimbal',
      payload: [{ uuid: 'rhino', name: 'CF-447 Rhino Repeater', type: 'WeaponGun.Gun', size: 4, combat_stats: { dps: 817.9, sustained_dps: 414.5, alpha: 65.4 } }],
      operating_stations: [{ kind: 'Pilot', name: 'Pilot seat' }], combat_stats: { dps: 817.9, sustained_dps: 414.5, alpha: 65.4 } },
    { port_id: 'loadout.9', hardpoint_name: 'hardpoint_missile_rack_right', occupied: true, min_size: 4, max_size: 4, mount_type: 'Rack',
      payload: [{ uuid: 'bolt', name: 'Thunderbolt III Missile', type: 'Missile.Missile', size: 3, combat_stats: { missile_damage: 2900 } },
        { uuid: 'bolt', name: 'Thunderbolt III Missile', type: 'Missile.Missile', size: 3, combat_stats: { missile_damage: 2900 } }],
      operating_stations: [{ kind: 'Pilot', name: 'Pilot seat' }], combat_stats: { missile_damage: 5800 } },
  ],
};
test('a ship record becomes a loadout: positions, fitted items, totals and shields', () => {
  const lo = loadout.mapLoadout(m80Record);
  assert.strictEqual(lo.known, true);
  assert.deepStrictEqual(lo.totals, { pilot: { alpha: 130.8, burst: 1635.8, sustained: 829 }, turret: null, missileDamage: 5800, missileCount: 2 });
  assert.deepStrictEqual(lo.shield, { hp: 20000, regen: 3800, faceType: 'Bubble' });
  assert.deepStrictEqual(lo.itemIDs, ['rhino', 'bolt']);
  assert.strictEqual(lo.mounts[2].items.length, 2);
  assert.strictEqual(lo.mounts[2].missileDamage, 5800);
  assert.deepStrictEqual(lo.mounts[0].operators, ['Pilot']);
  assert.deepStrictEqual(loadout.check(lo), []);
  // Two identical gun positions are shown once with a count.
  assert.deepStrictEqual(loadout.groupMounts(lo.mounts).map((g) => g.count), [2, 1]);
});
test('a ship record with no mounting list is unknown, not an empty ship', () => {
  assert.strictEqual(loadout.mapLoadout({ name: 'Old Snapshot', version: 'x' }).known, false);
  assert.strictEqual(loadout.mapLoadout(null).known, false);
});
test('a weapon record keeps what the data says and leaves the rest blank', () => {
  // Shape copied from the live CF-447 Rhino Repeater record, cut down.
  const gun = loadout.mapItem({
    uuid: 'rhino', name: 'CF-447 Rhino Repeater', type: 'WeaponGun', size: 4, grade: 'A', manufacturer: { name: 'Klaus & Werner' }, description: { en_EN: 'A laser repeater.' },
    vehicle_weapon: { type: 'Laser Repeater', capacity: 0, range: 2246, rpm: 750, damage: { sustained_60s: 414.5, burst: 817.9, alpha_total: 65.4, alpha: { physical: 0, energy: 65.43 } },
      capacitor: { max_ammo_load: 75, regen_per_second: 15 }, ammunition: { speed: 1440 } },
    uex_prices: { purchase: [{ price_buy: 96110, terminal_name: 'Ship Weapons - Pyro Gateway', starmap_location: { name: 'Pyro Gateway' } }, { price_buy: 81694, terminal_name: 'CenterMass - New Babbage', starmap_location: { name: 'New Babbage' } }] },
  });
  assert.deepStrictEqual(gun.gun, { typeLabel: 'Laser Repeater', damageType: 'energy', alpha: 65.4, burst: 817.9, sustained60: 414.5, rpm: 750, range: 2246, speed: 1440, rounds: null, capacitor: { shots: 75, refillPerSecond: 15 } });
  assert.deepStrictEqual(gun.price, { price: 81694, shop: 'CenterMass - New Babbage', place: 'New Babbage', shops: 2 });
  assert.strictEqual(gun.missile, null);
  const bare = loadout.mapItem({ uuid: 'x', name: 'Mystery' });
  assert.strictEqual(bare.gun, null);
  assert.strictEqual(bare.price, null);
});
test('real loadouts: every position adds up to the ship totals', () => {
  assert.deepStrictEqual(loadout.check(loadouts.M80), []);
  assert.deepStrictEqual(loadout.check(loadouts.Avenger), []);
  // A total that disagrees with its positions is reported, not hidden.
  const broken = JSON.parse(JSON.stringify(loadouts.M80));
  broken.totals.pilot.burst = 9999;
  assert.ok(loadout.check(broken).length >= 1);
  // Operators not listed (seen on remote turrets): the pilot share cannot be checked, so nothing is claimed.
  const unknownOps = JSON.parse(JSON.stringify(loadouts.M80));
  unknownOps.mounts.forEach((m) => { m.operators = []; });
  assert.deepStrictEqual(loadout.check(unknownOps), []);
});
test('real weapons: burst is damage per shot times shots a minute, divided by 60', () => {
  for (const lo of [loadouts.M80, loadouts.Avenger]) {
    for (const item of Object.values(lo.items)) {
      if (!item.gun) continue;
      const worked = loadout.burstFrom(item.gun.alpha, item.gun.rpm);
      assert.ok(Math.abs(worked - item.gun.burst) <= item.gun.burst * 0.005, item.name + ': ' + worked + ' against ' + item.gun.burst);
    }
  }
});
test('answer key: the Avenger Stalker matches what Erkul showed on 28 Nov 2026', () => {
  // Erkul (build 13220821): volley 501, burst 2 360, sustained 1 459, missiles 6 280, shields 4 488 regaining 852.
  // The wiki is on build 13165946. Everything matches to the unit except sustained, which is within 0.3%.
  const t = loadouts.Avenger.totals;
  assert.strictEqual(Math.round(t.pilot.alpha), 501);
  assert.strictEqual(Math.round(t.pilot.burst), 2360);
  assert.ok(Math.abs(t.pilot.sustained - 1459) / 1459 < 0.003);
  assert.strictEqual(t.missileDamage, 6280);
  assert.deepStrictEqual([loadouts.Avenger.shield.hp, loadouts.Avenger.shield.regen], [4488, 852]);
});
test('answer key: the M80 matches what Erkul showed on 28 Nov 2026', () => {
  // Erkul: volley 327, sustained 2 068, burst 4 091, missiles 23 600, shields 20 000 regaining 3 800.
  // Per weapon: Galdereen 98 / 1 227 / 620, Rhino 65 / 818 / 414.
  const lo = loadouts.M80;
  assert.deepStrictEqual([Math.round(lo.totals.pilot.alpha), Math.floor(lo.totals.pilot.sustained), Math.round(lo.totals.pilot.burst)], [327, 2068, 4091]);
  assert.deepStrictEqual([lo.totals.missileDamage, lo.shield.hp, lo.shield.regen], [23600, 20000, 3800]);
  const gun = (name) => Object.values(lo.items).find((i) => i.name.includes(name)).gun;
  assert.deepStrictEqual([Math.round(gun('Galdereen').alpha), Math.round(gun('Galdereen').burst), Math.round(gun('Galdereen').sustained60)], [98, 1227, 620]);
  assert.deepStrictEqual([Math.round(gun('Rhino').alpha), Math.round(gun('Rhino').burst), Math.floor(gun('Rhino').sustained60)], [65, 818, 414]);
});

// --- Recommending guns ---------------------------------------------------------
test('slots come from the ship\'s own port records, not from the mount', () => {
  // Shape copied from live records: an M80 gimbal with an editable size 4 slot,
  // and a Liberator point-defence turret whose slot is locked and tagged.
  const lo = loadout.mapLoadout({
    name: 'T', mounting_positions: [
      { port_id: 'loadout.2', mount_type: 'Gimbal', min_size: 4, max_size: 4, payload: [{ port_id: 'loadout.2.loadout.0', uuid: 'g', name: 'Gun', type: 'WeaponGun.Gun', size: 4, combat_stats: { dps: 10, sustained_dps: 5, alpha: 1 } }] },
      { port_id: 'loadout.7', mount_type: 'Turret', min_size: 2, max_size: 2, payload: [{ port_id: 'loadout.7.loadout.0', uuid: 'p', name: 'PDC', type: 'WeaponGun.Gun', size: 1, combat_stats: { dps: 10, sustained_dps: 5, alpha: 1 } }] },
      { port_id: 'loadout.9', mount_type: 'Gimbal', min_size: 3, max_size: 3, payload: [{ port_id: 'missing', uuid: 'x', name: 'Gun', type: 'WeaponGun.Gun', size: 3, combat_stats: { dps: 1 } }] },
    ],
    ports: [
      { port_id: 'loadout.2', editable: false, sizes: { min: 4, max: 4 }, ports: [{ port_id: 'loadout.2.loadout.0', editable: true, sizes: { min: 4, max: 4 }, compatible_types: [{ type: 'WeaponGun', sub_types: ['Gun'] }], required_tags: null }] },
      { port_id: 'loadout.7', editable: true, sizes: { min: 2, max: 2 }, ports: [{ port_id: 'loadout.7.loadout.0', editable: false, sizes: { min: 1, max: 1 }, compatible_types: [{ type: 'WeaponGun', sub_types: ['Gun'] }], required_tags: ['PDC'] }] },
    ],
  });
  assert.deepStrictEqual(lo.mounts[0].items[0].slot, { editable: true, minSize: 4, maxSize: 4, takesGuns: true, takes: ['WeaponGun.Gun'], tags: [] });
  assert.strictEqual(loadout.slotOpen(lo.mounts[0].items[0].slot), true);
  assert.strictEqual(loadout.slotOpen(lo.mounts[1].items[0].slot), false); // locked and tagged
  assert.strictEqual(lo.mounts[2].items[0].slot, null); // no port record: unknown, so never offered a swap
  assert.strictEqual(loadout.slotOpen(null), false);
});
test('the gun list drops ship-only and figure-less guns and keeps each name once', () => {
  const raw = (name, extra) => Object.assign({ uuid: name + Math.random(), name, type: 'WeaponGun', size: 5, vehicle_weapon: { type: 'Laser Repeater', rpm: 750, damage: { burst: 1227.4, sustained_60s: 619.8, alpha_total: 98.2, alpha: { energy: 98.2 } } } }, extra);
  const guns = loadout.gunCatalogue([
    raw('Galdereen', { required_tags: ['AEGS_Idris_M_PU'] }), // made for one ship
    raw('Galdereen', { uex_prices: { purchase: [{ price_buy: 183809, terminal_name: 'CenterMass', starmap_location: { name: 'New Babbage' } }] } }),
    raw('Galdereen', {}),
    raw('Tractor Beam', { vehicle_weapon: { type: 'Tractor Beam', damage: {} } }),
  ]);
  assert.deepStrictEqual(guns.map((g) => [g.name, g.price && g.price.price]), [['Galdereen', 183809]]);
});
const gunRows = (result) => result.rows.filter((row) => row.kind === 'gun');
test('M80, most damage over time: the best sustained gun for each slot, costed and grouped by shop', () => {
  const r = loadout.recommend(loadouts.M80, loadouts.GUNS, 'sustained');
  assert.deepStrictEqual(gunRows(r).map((row) => [row.count, row.fittedName, row.choice && row.choice.name]), [
    [2, 'CF-447 Rhino Repeater', 'AD4B Ballistic Gatling'], [2, 'CF-557 Galdereen Repeater', 'AD5B Ballistic Gatling']]);
  // Now is the ship's own total. Next is two AD5B and two AD4B.
  assert.ok(Math.abs(r.now.sustained - loadouts.M80.totals.pilot.sustained) < 1);
  assert.ok(Math.abs(r.next.sustained - (2 * 1273.8 + 2 * 1082.1)) < 0.01);
  assert.ok(Math.abs(r.next.burst - (2 * 1537.5 + 2 * 1266)) < 0.01);
  assert.strictEqual(r.cost, 2 * 121735 + 2 * 54105);
  assert.deepStrictEqual(r.shopping.map((v) => [v.place, v.subtotal, v.items.length]), [['Area18', 351680, 2]]);
});
test('M80, the goals: most damage from any gun, from energy guns, from ballistic guns, or left stock', () => {
  const names = (goal, options) => gunRows(loadout.recommend(loadouts.M80, loadouts.GUNS, goal, options)).map((row) => row.choice && row.choice.name);
  assert.deepStrictEqual(loadout.GOALS.map((g) => g.id), ['stock', 'sustained', 'energy', 'ballistic']);
  assert.deepStrictEqual(names('stock'), [null, null]);
  assert.deepStrictEqual(names('energy'), ['M6A Cannon', 'M7A Cannon']);
  assert.deepStrictEqual(names('ballistic'), ['AD4B Ballistic Gatling', 'AD5B Ballistic Gatling']);
  // In this data energy guns never carry rounds and ballistic guns always do.
  assert.ok(loadouts.GUNS.every((g) => g.gun.damageType !== 'energy' || g.gun.rounds == null));
  assert.ok(loadouts.GUNS.every((g) => g.gun.damageType !== 'physical' || g.gun.rounds > 0));
  // Distortion guns never win a damage goal, and unsold guns only appear when asked for.
  const everything = loadout.recommend(loadouts.M80, loadouts.GUNS, 'sustained', { soldOnly: false });
  assert.ok(gunRows(everything).every((row) => !row.choice || row.choice.gun.damageType !== 'distortion'));
  assert.ok(gunRows(everything)[1].candidates.some((g) => g.name === 'Slayer Cannon'));
  assert.ok(!gunRows(loadout.recommend(loadouts.M80, loadouts.GUNS, 'sustained'))[1].candidates.some((g) => g.name === 'Slayer Cannon'));
});
test('a goal keeps a fitted gun of the right kind unless the swap does more damage', () => {
  // Fitted with the best energy guns already: the energy goal buys nothing, the ballistic goal still swaps.
  const lo = JSON.parse(JSON.stringify(loadouts.M80));
  const m6a = loadouts.GUNS.find((g) => g.name === 'M6A Cannon');
  const m7a = loadouts.GUNS.find((g) => g.name === 'M7A Cannon');
  lo.mounts.forEach((m) => m.items.forEach((i) => {
    if (i.name === 'CF-447 Rhino Repeater') Object.assign(i, { uuid: m6a.uuid, name: m6a.name });
    if (i.name === 'CF-557 Galdereen Repeater') Object.assign(i, { uuid: m7a.uuid, name: m7a.name });
  }));
  assert.deepStrictEqual(gunRows(loadout.recommend(lo, loadouts.GUNS, 'energy')).map((row) => row.choice), [null, null]);
  assert.deepStrictEqual(gunRows(loadout.recommend(lo, loadouts.GUNS, 'ballistic')).map((row) => row.choice.name), ['AD4B Ballistic Gatling', 'AD5B Ballistic Gatling']);
});
test('trying guns by hand: any gun that fits can be picked for a slot, and the totals follow', () => {
  const slots = loadout.slotsOf(loadouts.M80, loadouts.GUNS).slots.filter((slot) => slot.kind === 'gun');
  assert.deepStrictEqual(slots.map((s) => [s.count, s.item.name, s.candidates.length]), [[2, 'CF-447 Rhino Repeater', 9], [2, 'CF-557 Galdereen Repeater', 7]]);
  // Candidates are listed with the most sustained damage first.
  assert.deepStrictEqual(slots[0].candidates.slice(0, 2).map((g) => g.name), ['AD4B Ballistic Gatling', 'Revenant Gatling']);
  const uuid = (name) => loadouts.GUNS.find((g) => g.name === name).uuid;
  // Two Attrition-4 in the size 4 slots, two AD5B in the size 5 slots.
  const r = loadout.evaluate(loadouts.M80, loadouts.GUNS, { [slots[0].key]: uuid('Attrition-4 Repeater'), [slots[1].key]: uuid('AD5B Ballistic Gatling') });
  assert.ok(Math.abs(r.next.alpha - (2 * 100 + 2 * 102.5)) < 0.01);
  assert.ok(Math.abs(r.next.burst - (2 * 583.3 + 2 * 1537.5)) < 0.01);
  assert.ok(Math.abs(r.next.sustained - (2 * 402.8 + 2 * 1273.8)) < 0.01);
  assert.strictEqual(r.cost, 2 * 116665 + 2 * 121735);
  // One slot picked, the other left stock.
  const half = loadout.evaluate(loadouts.M80, loadouts.GUNS, { [slots[1].key]: uuid('AD5B Ballistic Gatling') });
  assert.deepStrictEqual(gunRows(half).map((row) => row.choice && row.choice.name), [null, 'AD5B Ballistic Gatling']);
  assert.ok(Math.abs(half.next.sustained - (2 * 414.5 + 2 * 1273.8)) < 0.01);
  // A size 5 gun picked for a size 4 slot, or the gun already fitted, changes nothing.
  const wrong = loadout.evaluate(loadouts.M80, loadouts.GUNS, { [slots[0].key]: uuid('AD5B Ballistic Gatling'), [slots[1].key]: slots[1].item.uuid });
  assert.deepStrictEqual(gunRows(wrong).map((row) => row.choice), [null, null]);
  assert.strictEqual(wrong.cost, 0);
});
test('where to buy: cheapest shop by default, nearest place when you say where you are', () => {
  const from = (id) => (placeID) => locations.distanceBetween(id, placeID, loadouts.LOCATIONS, loadouts.JUMPS);
  const stops = (r) => r.shopping.map((v) => [v.place, v.system, v.jumps, v.subtotal]);
  // Cheapest: both laser cannons are cheapest at Pyro Gateway in Stanton.
  const cheap = loadout.recommend(loadouts.M80, loadouts.GUNS, 'energy');
  assert.strictEqual(cheap.buyRule, 'cheapest');
  assert.deepStrictEqual(stops(cheap), [['Pyro Gateway', 'Stanton', null, 2 * 160626 + 2 * 361409]]);
  // Nearest from Area18: CenterMass at Area18 sells both, at a higher price. The extra is reported.
  const near = loadout.recommend(loadouts.M80, loadouts.GUNS, 'energy', { buy: 'nearest', distanceTo: from('c6535844') });
  assert.strictEqual(near.buyRule, 'nearest');
  assert.deepStrictEqual(stops(near), [['Area18', 'Stanton', 0, 2 * 176093 + 2 * 396209]]);
  assert.strictEqual(near.cost - near.cheapestCost, 100534);
  // From Ruin Station in Pyro and from Levski in Nyx, a shop in the same system wins over one a jump away.
  // Each system has its own Stanton Gateway, and they are kept apart.
  assert.deepStrictEqual(stops(loadout.recommend(loadouts.M80, loadouts.GUNS, 'energy', { buy: 'nearest', distanceTo: from('1c585a2e') })).map((v) => v.slice(0, 3)), [['Stanton Gateway', 'Pyro', 0]]);
  assert.deepStrictEqual(stops(loadout.recommend(loadouts.M80, loadouts.GUNS, 'energy', { buy: 'nearest', distanceTo: from('468d4102') })).map((v) => v.slice(0, 3)), [['Stanton Gateway', 'Nyx', 0]]);
  // No one place sells an Attrition-4 and an AD5B, so each is bought at its own nearest shop, nearest first.
  const slots = loadout.slotsOf(loadouts.M80, loadouts.GUNS).slots.filter((slot) => slot.kind === 'gun');
  const uuid = (name) => loadouts.GUNS.find((g) => g.name === name).uuid;
  const mixed = loadout.evaluate(loadouts.M80, loadouts.GUNS, { [slots[0].key]: uuid('Attrition-4 Repeater'), [slots[1].key]: uuid('AD5B Ballistic Gatling') }, { buy: 'nearest', distanceTo: from('567f92d7') });
  assert.deepStrictEqual(mixed.shopping.map((v) => [v.place, v.items[0].name]), [['Orison', 'AD5B Ballistic Gatling'], ['Lorville', 'Attrition-4 Repeater']]);
  assert.strictEqual(mixed.shopping[0].distance, 0);
  // Area18 does not sell the Revenant Gatling. The nearest shop is Baijini Point, the station above the city:
  // a different place, a couple of hundred kilometres away, so it must not read as where you are.
  const revenant = loadout.evaluate(loadouts.M80, loadouts.GUNS, { [slots[0].key]: uuid('Revenant Gatling') }, { buy: 'nearest', distanceTo: from('c6535844') });
  assert.deepStrictEqual(revenant.shopping.map((v) => [v.place, v.placeID !== 'c6535844', Math.round(v.distance / 1000)]), [['Baijini Point', true, 228]]);
  // The same gun wanted by two slots is one line on the list.
  const ad4b = loadouts.GUNS.find((g) => g.name === 'AD4B Ballistic Gatling');
  const twice = loadout.shop([{ gun: ad4b, count: 2 }, { gun: ad4b, count: 1 }]);
  assert.deepStrictEqual(twice.visits.map((v) => v.items.map((i) => [i.name, i.count])), [[['AD4B Ballistic Gatling', 3]]]);
  assert.strictEqual(twice.cost, 3 * 54105);
  // Where you are has no starmap position: fall back to cheapest and say so.
  const lost = loadout.recommend(loadouts.M80, loadouts.GUNS, 'energy', { buy: 'nearest', distanceTo: () => null });
  assert.deepStrictEqual([lost.buyRule, lost.unranked], ['cheapest', true]);
  assert.deepStrictEqual(stops(lost), stops(cheap));
});
test('a gun list saved before every shop offer was kept still prices a build, and asks for a refresh', () => {
  const old = loadouts.GUNS.map((g) => { const copy = Object.assign({}, g); delete copy.offers; return copy; });
  const r = loadout.recommend(loadouts.M80, old, 'sustained', { buy: 'nearest', distanceTo: () => ({ distance: 1, jumps: 0 }) });
  assert.strictEqual(r.staleOffers, true);
  assert.strictEqual(r.cost, 351680);
  assert.deepStrictEqual(r.shopping.map((v) => v.place), ['Orison']); // the old list only knew each gun's one cheapest shop
  assert.strictEqual(loadout.recommend(loadouts.M80, loadouts.GUNS, 'sustained').staleOffers, false);
  // Offers are read from the wiki record with the place id the starmap uses.
  const offers = loadout.offersOf({ purchase: [
    { price_buy: 0, terminal_name: 'Not for sale here' },
    { price_buy: 96110, terminal_name: 'Ship Weapons - MIC-L2', starmap_location: { uuid: 'f602528f-acf3-4564-960c-fc344269a7a9', name: 'MIC-L2 Long Forest Station', star_system_name: 'Stanton' } },
    { price_buy: 81694, terminal_name: 'CenterMass - New Babbage', starmap_location: { uuid: '122e8057', name: 'New Babbage', star_system_name: 'Stanton' } },
  ] });
  assert.deepStrictEqual(offers, [
    { price: 81694, shop: 'CenterMass - New Babbage', place: 'New Babbage', placeID: '122e8057', system: 'Stanton' },
    { price: 96110, shop: 'Ship Weapons - MIC-L2', place: 'MIC-L2 Long Forest Station', placeID: 'f602528f-acf3-4564-960c-fc344269a7a9', system: 'Stanton' },
  ]);
});
test('the cheapest shop does not depend on where you are', () => {
  // The AD4B costs the same at Orison, HUR-L5 and Area18. Wherever you are, the list names the same place,
  // one that sells both guns. Only the distance shown changes.
  const from = (id) => (placeID) => locations.distanceBetween(id, placeID, loadouts.LOCATIONS, loadouts.JUMPS);
  const stops = (hereID) => loadout.recommend(loadouts.M80, loadouts.GUNS, 'sustained', { buy: 'cheapest', distanceTo: hereID ? from(hereID) : null }).shopping.map((v) => [v.place, v.system, v.subtotal]);
  const nowhere = stops(null);
  assert.deepStrictEqual(nowhere, [['Area18', 'Stanton', 351680]]);
  for (const hereID of ['c6535844', '567f92d7', '07463f54', '468d4102']) assert.deepStrictEqual(stops(hereID), nowhere); // Area18, Orison, Checkmate in Pyro, Levski in Nyx
  const fromPyro = loadout.recommend(loadouts.M80, loadouts.GUNS, 'sustained', { buy: 'cheapest', distanceTo: from('07463f54') });
  assert.strictEqual(fromPyro.shopping[0].jumps, 1);
});
test('M80 missiles: the stock racks add up, and the missiles that fit each rack are the same size and kind', () => {
  const parts = { guns: loadouts.GUNS, missiles: loadouts.MISSILES };
  const slots = loadout.slotsOf(loadouts.M80, parts).slots.filter((slot) => !loadout.MAIN_FIGURE[slot.kind]);
  assert.deepStrictEqual(slots.map((s) => [s.kind, s.count, s.item.name, s.candidates.length]), [
    ['gun', 2, 'CF-447 Rhino Repeater', 9], ['missile', 4, 'Thunderbolt III Missile', 4], ['gun', 2, 'CF-557 Galdereen Repeater', 7], ['missile', 16, 'Pioneer I Missile', 5]]);
  // Answer key: Erkul's "Swap missile" lists for the M80 (28 Nov 2026) were the same missiles in the same damage order,
  // with the same damage figures: 4 for the size 3 tubes ("applies to all 4 tubes") and 5 for the size 1 tubes ("all 16 tubes").
  assert.deepStrictEqual(slots[1].candidates.map((m) => m.name), ['Arrester III Missile', 'Thunderbolt III Missile', 'Viper III Missile', "'Chaos' III Missile"]);
  assert.deepStrictEqual(slots[3].candidates.map((m) => [m.name, m.missile.damage]), [['Spark I Missile', 800], ['Pioneer I Missile', 750], ['TaskForce I Missile', 700], ['Marksman I Missile', 650], ["'Arrow' I Missile", 600]]);
  assert.deepStrictEqual(slots[1].candidates.map((m) => m.missile.damage), [3200, 2900, 2650, 2500]);
  // Stock: 4 x 2,900 plus 16 x 750, which is the ship's own total.
  const stock = loadout.recommend(loadouts.M80, parts, 'stock');
  assert.strictEqual(stock.now.missiles, 23600);
  assert.strictEqual(stock.now.missiles, loadouts.M80.totals.missileDamage);
  assert.strictEqual(stock.cost, 0);
  // Every goal but Stock takes the highest damage missile for each rack: 4 x 3,200 plus 16 x 800.
  for (const goal of ['sustained', 'energy', 'ballistic']) {
    const r = loadout.recommend(loadouts.M80, parts, goal);
    assert.deepStrictEqual(r.rows.filter((row) => row.kind === 'missile').map((row) => row.choice.name), ['Arrester III Missile', 'Spark I Missile']);
    assert.strictEqual(r.next.missiles, 4 * 3200 + 16 * 800);
  }
  // Guns are untouched by adding missiles: the Erkul figures still hold.
  const r = loadout.recommend(loadouts.M80, parts, 'sustained');
  assert.deepStrictEqual([Math.round(r.next.alpha), Math.round(r.next.burst)], [374, 5607]);
  assert.strictEqual(r.cost, 351680 + 4 * 550 + 16 * 180);
  // A missile picked by hand, and a gun is never offered for a missile slot.
  const viper = loadouts.MISSILES.find((m) => m.name === 'Viper III Missile');
  const hand = loadout.evaluate(loadouts.M80, parts, { [slots[1].key]: viper.uuid, [slots[3].key]: loadouts.GUNS[0].uuid });
  assert.deepStrictEqual(hand.rows.filter((row) => !loadout.MAIN_FIGURE[row.kind]).map((row) => row.choice && row.choice.name), [null, 'Viper III Missile', null, null]);
  assert.strictEqual(hand.next.missiles, 4 * 2650 + 16 * 750);
});
test('missile slots: tagged or locked slots stay shut, and an older saved loadout falls back to the fitted kind', () => {
  const parts = { guns: loadouts.GUNS, missiles: loadouts.MISSILES };
  const lo = JSON.parse(JSON.stringify(loadouts.M80));
  lo.mounts.filter((m) => m.mountType === 'Rack').forEach((m, i) => m.items.forEach((item) => {
    if (i < 2) delete item.slot.takes; // saved before slots listed what they take
    else item.slot.editable = false;
  }));
  const slots = loadout.slotsOf(lo, parts).slots.filter((s) => s.kind === 'missile');
  assert.deepStrictEqual(slots.map((s) => [s.open, s.candidates.length]), [[true, 4], [false, 0]]);
  assert.strictEqual(slots[1].why, 'Locked.');
  // A torpedo is a different kind from the missile fitted, so it is not offered.
  const slot = { editable: true, minSize: 3, maxSize: 3, tags: [] };
  const torpedo = Object.assign({}, loadouts.MISSILES[0], { kindFull: 'Missile.Torpedo' });
  assert.strictEqual(loadout.missileFits(slot, loadouts.MISSILES[0], 'Missile.Missile'), true);
  assert.strictEqual(loadout.missileFits(slot, torpedo, 'Missile.Missile'), false);
  assert.strictEqual(loadout.missileFits(Object.assign({ takes: ['Missile.Missile'] }, slot), torpedo, 'Missile.Missile'), false);
  assert.strictEqual(loadout.missileFits(Object.assign({}, slot, { tags: ['ORIG_m80'] }), loadouts.MISSILES[0], 'Missile.Missile'), false);
});
test('the missile list is read from wiki records the same way as the gun list', () => {
  // Field names as in the live Thunderbolt III record.
  const raw = (name, extra) => Object.assign({ uuid: name, name, type: 'Missile', sub_type: 'Missile', size: 3, manufacturer: { name: 'FireStorm Kinetics' },
    missile: { damage_total: 2900, damage_map: { physical: 2900, energy: 0 }, signal_type: 'Electromagnetic', lock_time: 1, speed: 857.5, target_lock: { range_min: 1900, range_max: 25000 } } }, extra);
  const list = loadout.missileCatalogue([
    raw('Thunderbolt III Missile', { uex_prices: { purchase: [{ price_buy: 523, terminal_name: 'Ship Weapons - Pyro Gateway (Stanton)', starmap_location: { uuid: '59b22155', name: 'Pyro Gateway', star_system_name: 'Stanton' } }] } }),
    raw('Ship-only Missile', { required_tags: ['X'] }),
    raw('No figures', { missile: { damage_total: 0 } }),
  ]);
  assert.deepStrictEqual(list.map((m) => [m.name, m.kindFull, m.missile.damage, m.missile.signal, m.missile.lockRangeMax, m.offers[0].placeID]), [['Thunderbolt III Missile', 'Missile.Missile', 2900, 'Electromagnetic', 25000, '59b22155']]);
});
test('components: shields, power plants, coolers and quantum drives are read from the ship and offered by kind and size', () => {
  // Port and item fields as in the live M80 record: a shield port, and a cooler nested one level down.
  const lo = loadout.mapLoadout({ name: 'T', mounting_positions: [], ports: [
    { port_id: 'loadout.10', editable: true, sizes: { min: 2, max: 2 }, compatible_types: [{ type: 'Shield', sub_types: [] }], required_tags: null, equipped_item: { uuid: 's', name: "5MA 'Chimalli'", type: 'Shield', sub_type: 'UNDEFINED', size: 2, grade: 'C', class: 'Civilian' } },
    { port_id: 'loadout.105', editable: false, sizes: { min: 1, max: 1 }, ports: [
      { port_id: 'loadout.105.loadout.0', editable: true, sizes: { min: 3, max: 3 }, compatible_types: [{ type: 'Cooler', sub_types: [] }], equipped_item: { uuid: 'c', name: 'Blizzard', type: 'Cooler', size: 3, grade: 'A', class: 'Military' } }] },
    { port_id: 'loadout.18', editable: true, sizes: { min: 2, max: 2 }, equipped_item: { uuid: 'r', name: 'Chernykh', type: 'Radar', size: 2 } }, // a radar, as on the live M80
  ] });
  assert.deepStrictEqual(lo.components.map((c) => [c.id, c.kind, c.name, c.size, c.partClass, c.slot.editable]), [['loadout.10', 'shield', "5MA 'Chimalli'", 2, 'Civilian', true], ['loadout.105.loadout.0', 'cooler', 'Blizzard', 3, 'Military', true], ['loadout.18', 'radar', 'Chernykh', 2, '', true]]);
  // Item records, with the wiki's field names.
  const parts = loadout.componentCatalogue([
    { uuid: 'a', name: 'Lorica', type: 'Shield', size: 2, class: 'Civilian', shield: { max_health: 10000, regen_rate: 2200 } },
    { uuid: 'b', name: 'DayBreak', type: 'PowerPlant', sub_type: 'Power', size: 2, power_plant: { power_segment_generation: 18 } },
    { uuid: 'c', name: 'Frost-Star EX', type: 'Cooler', size: 2, cooler: { coolant_segment_generation: 34 } },
    { uuid: 'd', name: 'Torrent', type: 'QuantumDrive', size: 2, quantum_drive: { quantum_fuel_requirement: 0.011881, travel_time_10gm: { seconds: 76 }, standard_jump: { drive_speed: 263400000, spool_up_time: 7.3, cooldown_time: 14.3 } } },
    { uuid: 'e', name: 'No figure', type: 'Cooler', size: 2, cooler: {} },
    { uuid: 'f', name: 'A gun', type: 'WeaponGun', size: 2 },
  ]);
  assert.deepStrictEqual(parts.map((p) => [p.name, p.comp]), [
    ['Lorica', { kind: 'shield', hp: 10000, regen: 2200 }], ['DayBreak', { kind: 'power', power: 18 }], ['Frost-Star EX', { kind: 'cooler', cooling: 34 }],
    ['Torrent', { kind: 'quantum', speed: 263400000, spool: 7.3, cooldown: 14.3, fuel: 0.011881, time10Gm: 76 }]]);
  const slot = { editable: true, minSize: 2, maxSize: 2, tags: [] };
  assert.strictEqual(loadout.componentFits(slot, parts[0], 'shield'), true);
  assert.strictEqual(loadout.componentFits(slot, parts[0], 'cooler'), false); // a shield does not go in a cooler slot
  assert.strictEqual(loadout.componentFits(Object.assign({}, slot, { minSize: 3, maxSize: 3 }), parts[0], 'shield'), false);
  assert.strictEqual(loadout.componentFits(Object.assign({}, slot, { editable: false }), parts[0], 'shield'), false);
});
test('M80 components: what fits, and what is recommended for each kind', () => {
  const parts = { guns: loadouts.GUNS, missiles: loadouts.MISSILES, components: loadouts.COMPONENTS };
  const slots = loadout.slotsOf(loadouts.M80, parts).slots.filter((s) => loadout.MAIN_FIGURE[s.kind]);
  // Answer key: Erkul listed "22 S2 shields fit this port" for the M80 (28 Nov 2026), the same 22 names with the same
  // health and regeneration figures as the wiki's size 2 list. 15 of them have a shop price.
  assert.strictEqual(loadouts.COMPONENTS.filter((c) => c.comp.kind === 'shield' && c.size === 2).length, 22);
  assert.deepStrictEqual(slots.map((s) => [s.kind, s.count, s.item.name, s.candidates.length]), [['shield', 2, "5MA 'Chimalli'", 15], ['power', 2, 'DayBreak', 12], ['cooler', 1, 'Frost-Star EX', 16], ['quantum', 1, 'Torrent', 16]]);
  // Shield: most health, and between equals the faster regeneration. Three sold shields have 10,000; the Lorica regenerates fastest.
  // Power, cooler: the most, and between equals the cheaper one. Quantum drive: the fastest.
  assert.deepStrictEqual(slots.map((s) => loadout.goalChoice(s, 'sustained').name), ["7MA 'Lorica'", 'SolarFlare', 'IceDive', 'SunFire']);
  // With the recommended shield fitted, nothing is recommended any more.
  const lorica = loadouts.COMPONENTS.find((c) => c.name === "7MA 'Lorica'");
  assert.strictEqual(loadout.goalChoice(Object.assign({}, slots[0], { fitted: lorica, item: Object.assign({}, slots[0].item, { uuid: lorica.uuid, name: lorica.name }) }), 'sustained'), null);
  // Components never change the gun or missile figures, and a build prices them like any other part.
  const sunfire = loadouts.COMPONENTS.find((c) => c.name === 'SunFire');
  const r = loadout.evaluate(loadouts.M80, parts, { [slots[3].key]: sunfire.uuid, [slots[0].key]: lorica.uuid });
  assert.deepStrictEqual([Math.round(r.next.sustained), r.next.missiles], [2069, 23600]);
  assert.strictEqual(r.cost, 231000 + 2 * 120000);
  // A gun cannot go in a shield slot.
  assert.strictEqual(loadout.evaluate(loadouts.M80, parts, { [slots[0].key]: loadouts.GUNS[0].uuid }).cost, 0);
});
test('component figures: stock totals match Erkul on the M80 and the Hull C, and an unknown part is never a zero', () => {
  const parts = { guns: loadouts.GUNS, missiles: loadouts.MISSILES, components: loadouts.COMPONENTS };
  const stockOf = (lo) => { const t = loadout.componentTotals(loadout.evaluate(lo, parts, {}).rows); return [t.shield.stock, t.power.stock, t.cooling.stock, Math.round(t.speed.stock / 1e6)]; };
  // M80: two 10,000 shields, 18 per plant, one cooler at 34, 263 Mm/s. Erkul and the wiki both give 20,000.
  assert.deepStrictEqual(stockOf(loadouts.M80), [20000, 18, 34, 263]);
  // Hull C: four 72,000 shields. Erkul shows 288,000; the wiki's ship record says 144,000. The parts are added up, as Erkul does.
  assert.deepStrictEqual(stockOf(loadouts.HULL_C), [288000, 24, 120, 532]);
  // A build: Lorica shields keep the health and regain faster, SunFire raises the speed.
  const slots = loadout.slotsOf(loadouts.M80, parts).slots;
  const lorica = loadouts.COMPONENTS.find((c) => c.name === "7MA 'Lorica'");
  const sunfire = loadouts.COMPONENTS.find((c) => c.name === 'SunFire');
  const built = loadout.componentTotals(loadout.evaluate(loadouts.M80, parts, { [slots.find((s) => s.kind === 'shield').key]: lorica.uuid, [slots.find((s) => s.kind === 'quantum').key]: sunfire.uuid }).rows);
  assert.deepStrictEqual([built.shield.stock, built.shield.build], [20000, 20000]);
  assert.strictEqual(Math.round((built.regen.build / built.regen.stock - 1) * 100), 16);
  assert.deepStrictEqual([Math.round(built.speed.stock / 1e6), Math.round(built.speed.build / 1e6)], [263, 331]);
  // A ship whose stock shield is not in the parts list: unknown, shown as a dash, never zero or a false gain.
  const unknown = JSON.parse(JSON.stringify(loadouts.M80));
  unknown.components.filter((c) => c.kind === 'shield').forEach((c) => { c.uuid = 'not-in-list'; c.name = 'Mystery Shield'; });
  const u = loadout.componentTotals(loadout.evaluate(unknown, parts, {}).rows);
  assert.deepStrictEqual([u.shield.stock, u.shield.build, u.cooling.stock], [null, null, 34]);
  // An empty slot adds nothing, and filling it counts.
  const withSpare = JSON.parse(JSON.stringify(loadouts.M80));
  withSpare.components.push({ id: 'loadout.99', kind: 'shield', uuid: '', name: '', size: null, grade: '', partClass: '', empty: true, slot: { editable: true, minSize: 2, maxSize: 2, takesGuns: false, takes: ['Shield'], tags: [] } });
  const spareSlot = loadout.slotsOf(withSpare, parts).slots.find((s) => s.item.empty);
  assert.strictEqual(loadout.componentTotals(loadout.evaluate(withSpare, parts, {}).rows).shield.stock, 20000);
  assert.strictEqual(loadout.componentTotals(loadout.evaluate(withSpare, parts, { [spareSlot.key]: lorica.uuid }).rows).shield.build, 30000);
});
test('Hull C: crew turrets counted in the pilot total are not a mismatch, and tractor beams are left alone', () => {
  assert.deepStrictEqual(loadout.check(loadouts.HULL_C), []);
  const slots = loadout.slotsOf(loadouts.HULL_C, { guns: loadouts.GUNS, missiles: [], components: loadouts.COMPONENTS }).slots;
  assert.deepStrictEqual(slots.map((s) => [s.kind, s.count, s.item.name]), [['gun', 4, 'CF-337 Panther Repeater'], ['gun', 2, 'CF-337 Panther Repeater'], ['shield', 4, 'Stronghold'], ['power', 2, 'Centurion'], ['cooler', 2, 'Blizzard'], ['quantum', 1, 'Kama']]);
  assert.ok(Math.abs(loadout.evaluate(loadouts.HULL_C, loadouts.GUNS, {}).now.sustained - loadouts.HULL_C.totals.pilot.sustained) < 0.01);
  // A real mismatch is still caught.
  const broken = JSON.parse(JSON.stringify(loadouts.HULL_C));
  broken.totals.pilot.burst = 9999;
  assert.ok(loadout.check(broken).length >= 1);
});
test('a part confirmed as fitted still counts in the figures but leaves the shopping list', () => {
  const parts = { guns: loadouts.GUNS, missiles: loadouts.MISSILES, components: loadouts.COMPONENTS };
  const slots = loadout.slotsOf(loadouts.M80, parts).slots;
  const ad4b = loadouts.GUNS.find((g) => g.name === 'AD4B Ballistic Gatling');
  const sunfire = loadouts.COMPONENTS.find((c) => c.name === 'SunFire');
  const gunKey = slots[0].key;
  const driveKey = slots.find((s) => s.kind === 'quantum').key;
  const picks = { [gunKey]: ad4b.uuid, [driveKey]: sunfire.uuid };
  const planned = loadout.evaluate(loadouts.M80, parts, picks);
  assert.strictEqual(planned.cost, 2 * 54105 + 231000);
  assert.deepStrictEqual(planned.rows.filter((row) => row.choice).map((row) => row.owned), [false, false]);
  // The guns are now fitted: same damage figures, only the drive left to buy.
  const fitted = loadout.evaluate(loadouts.M80, parts, picks, { owned: { [gunKey]: ad4b.uuid } });
  assert.strictEqual(fitted.next.sustained, planned.next.sustained);
  assert.strictEqual(fitted.cost, 231000);
  assert.deepStrictEqual(fitted.shopping.flatMap((v) => v.items.map((i) => i.name)), ['SunFire']);
  assert.deepStrictEqual(fitted.rows.filter((row) => row.choice).map((row) => [row.choice.name, row.owned]), [['AD4B Ballistic Gatling', true], ['SunFire', false]]);
  // Confirming a different part than the one picked means nothing.
  assert.strictEqual(loadout.evaluate(loadouts.M80, parts, picks, { owned: { [gunKey]: sunfire.uuid } }).cost, planned.cost);
});
test('C2 Hercules: the empty bridge turret position cannot be filled, so it is not a slot', () => {
  const empty = loadouts.C2.mounts[4];
  assert.deepStrictEqual([empty.items.length, empty.slot.editable, empty.slot.takesGuns], [0, false, false]);
  assert.strictEqual(loadout.unusable(empty), true);
  assert.deepStrictEqual(loadouts.C2.mounts.map((m) => loadout.unusable(m)), [false, false, false, false, true]);
  // No slot is offered for it.
  const slots = loadout.slotsOf(loadouts.C2, { guns: loadouts.GUNS, missiles: [], components: [] }).slots;
  assert.ok(slots.every((s) => s.mountID !== 'loadout.98'));
  // A loadout saved before positions recorded their own port still shows the position, as before.
  assert.strictEqual(loadout.unusable(Object.assign({}, empty, { slot: undefined })), false);
});
test('an empty slot that is open gets parts offered, and a recommendation', () => {
  // Made up for the test: the same position, but editable and taking size 5 guns.
  const lo = JSON.parse(JSON.stringify(loadouts.C2));
  lo.mounts[4].slot = { editable: true, minSize: 5, maxSize: 5, takesGuns: true, takes: ['WeaponGun.Gun'], tags: [] };
  assert.strictEqual(loadout.unusable(lo.mounts[4]), false);
  const slot = loadout.slotsOf(lo, { guns: loadouts.GUNS, missiles: [], components: [] }).slots.find((s) => s.mountID === 'loadout.98');
  assert.deepStrictEqual([slot.kind, slot.count, slot.item.name, slot.fitted, slot.candidates.length], ['gun', 1, 'Empty', null, 7]);
  assert.strictEqual(loadout.goalChoice(slot, 'sustained').name, 'AD5B Ballistic Gatling');
  const r = loadout.evaluate(lo, { guns: loadouts.GUNS, missiles: [], components: [] }, { [slot.key]: loadout.goalChoice(slot, 'sustained').uuid });
  assert.strictEqual(r.cost, 121735);
  // An open component port with nothing fitted, with the wiki's field names (the C2's spare shield slot).
  const mapped = loadout.mapLoadout({ name: 'T', mounting_positions: [], ports: [
    { port_id: 'loadout.7', editable: true, sizes: { min: 2, max: 2 }, compatible_types: [{ type: 'Shield', sub_types: [] }], required_tags: null, equipped_item: null },
    { port_id: 'loadout.8', editable: false, sizes: { min: 2, max: 2 }, compatible_types: [{ type: 'Shield', sub_types: [] }], equipped_item: null }, // locked: not listed
    { port_id: 'loadout.9', editable: true, sizes: { min: 1, max: 1 }, compatible_types: [{ type: 'Door', sub_types: [] }], equipped_item: null }, // not a component
  ] });
  assert.deepStrictEqual(mapped.components.map((c) => [c.id, c.kind, c.empty]), [['loadout.7', 'shield', true]]);
  const shieldSlot = loadout.slotsOf(mapped, { guns: [], missiles: [], components: loadouts.COMPONENTS }).slots[0];
  assert.deepStrictEqual([shieldSlot.item.name, shieldSlot.fitted, shieldSlot.candidates.length], ['Empty', null, 15]);
  assert.strictEqual(loadout.goalChoice(shieldSlot, 'sustained').name, "7MA 'Lorica'");
});
test('price decides between equal components, and a dearer equal is offered with its reasons', () => {
  const parts = { guns: [], missiles: [], components: loadouts.COMPONENTS };
  const slots = loadout.slotsOf(loadouts.M80, parts).slots;
  const power = slots.find((s) => s.kind === 'power');
  const cooler = slots.find((s) => s.kind === 'cooler');
  // Power: SolarFlare, StarBurn and Genoa all give 20. The cheapest is recommended.
  const solar = loadout.goalChoice(power, 'sustained');
  assert.strictEqual(solar.name, 'SolarFlare');
  // The Genoa costs more and holds up better; the reasons are its own figures against the SolarFlare's.
  const alt = loadout.alternativeFor(power, solar);
  assert.strictEqual(alt.part.name, 'Genoa');
  assert.deepStrictEqual(alt.why, ['Tougher: 840 health against 290', 'Takes more distortion before shutting down: 7,000 against 2,450']);
  assert.strictEqual(alt.extra, 451440 - 121000);
  // Cooler: IceDive recommended, Snowpack the tougher equal. Its higher EM is not listed as a benefit.
  const ice = loadout.goalChoice(cooler, 'sustained');
  const coolAlt = loadout.alternativeFor(cooler, ice);
  assert.deepStrictEqual([ice.name, coolAlt.part.name, coolAlt.why.length], ['IceDive', 'Snowpack', 2]);
  // No figures to compare, or nothing equal: nothing is offered.
  assert.strictEqual(loadout.alternativeFor(slots.find((s) => s.kind === 'quantum'), loadout.goalChoice(slots.find((s) => s.kind === 'quantum'), 'sustained')), null);
  assert.strictEqual(loadout.alternativeFor(slots.find((s) => s.kind === 'shield'), loadout.goalChoice(slots.find((s) => s.kind === 'shield'), 'sustained')), null);
  // The figures are read from these wiki fields.
  const mapped = loadout.mapItem({ uuid: 'x', name: 'Genoa', type: 'PowerPlant', size: 2, power_plant: { power_segment_generation: 20 }, durability: { health: 840 }, distortion: { maximum: 7000 }, emission: { em_max: 9900, ir: 0 } });
  assert.deepStrictEqual(mapped.body, { health: 840, distortion: 7000, em: 9900, ir: 0 });
});
test('every button in the app has something behind it', () => {
  // A handler dropped by a later edit left "Reset colours" doing nothing. Every data-action written in app.js
  // must have an entry in its actions table.
  const source = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'app.js'), 'utf8');
  const used = new Set([...source.matchAll(/data-action=\\?"([a-z0-9-]+)\\?"/g)].map((m) => m[1]));
  const missing = [...used].filter((name) => !new RegExp("(^|[\\s{,])'?" + name + "'?: \\S").test(source));
  assert.ok(used.size > 20);
  assert.deepStrictEqual(missing, []);
});
test('a locked, tagged or unknown slot is never offered a swap', () => {
  const lo = JSON.parse(JSON.stringify(loadouts.M80));
  lo.mounts[0].items[0].slot.editable = false;
  lo.mounts[1].items[0].slot.tags = ['ORIG_m80_Base'];
  lo.mounts[4].items[0].slot = null;
  const r = loadout.recommend(lo, loadouts.GUNS, 'sustained');
  assert.strictEqual(r.locked, 3);
  assert.deepStrictEqual(gunRows(r).filter((row) => !row.open).map((row) => row.choice), [null, null, null]);
  assert.ok(gunRows(r).find((row) => !row.slot).why.includes('Refresh'));
  // A loadout saved before slots were recorded asks for a refresh instead of guessing.
  const old = JSON.parse(JSON.stringify(loadouts.M80));
  old.mounts.forEach((m) => m.items.forEach((i) => { delete i.slot; }));
  const stale = loadout.recommend(old, loadouts.GUNS, 'sustained');
  assert.strictEqual(stale.needsRefresh, true);
  assert.strictEqual(stale.cost, 0);
});
test('answer key: the M80 refitted for most damage matches Erkul with the same four guns', () => {
  // On Erkul (28 Nov 2026), swapping in two AD5B and two AD4B gave volley 374, sustained 4 719, burst 5 607.
  // Erkul's own fit lists for these slots were the same guns as ours: 11 at size 4, and 8 at size 5
  // (ours also lists the Slayer Cannon, which has no shop price and is hidden unless unsold guns are asked for).
  const r = loadout.recommend(loadouts.M80, loadouts.GUNS, 'sustained');
  assert.strictEqual(Math.round(r.next.alpha), 374);
  assert.strictEqual(Math.round(r.next.burst), 5607);
  assert.ok(Math.abs(r.next.sustained - 4719) / 4719 < 0.003);
  const fitting = (size) => loadouts.GUNS.filter((g) => loadout.fits({ editable: true, takesGuns: true, tags: [], minSize: size, maxSize: size }, g)).length;
  assert.deepStrictEqual([fitting(4), fitting(5)], [11, 9]);
});

// ---- Mining ----
const MINING_PARTS = { guns: loadouts.GUNS, missiles: loadouts.MISSILES, components: loadouts.COMPONENTS, lasers: loadouts.LASERS, modules: loadouts.MODULES };
const laserRow = (ship, picks) => loadout.evaluate(ship, MINING_PARTS, picks || {}).rows.find((r) => r.kind === 'laser');

test('mining: the lasers that fit match Erkul for the Prospector, Golem and MOLE', () => {
  // Erkul, 29 Nov 2026: Prospector 7 lasers, Golem those 7 plus its own Pitman, MOLE 6 at size 2.
  const names = (ship) => laserRow(ship).candidates.map((p) => p.name.replace(' Mining Laser', '') + ' ' + p.mining.power);
  assert.deepStrictEqual(names(loadouts.PROSPECTOR), ['Helix I 3900', 'Klein-S1 3120', 'Lancet MH1 3120', 'Hofstede-S1 2600', 'Impact I 2600', 'Arbor MH1 2340', 'Arbor MH1 1850']);
  assert.deepStrictEqual(names(loadouts.GOLEM), names(loadouts.PROSPECTOR)); // the Pitman is the stock laser, listed by the screen on top of these
  assert.deepStrictEqual(names(loadouts.MOLE), ['Helix II 4930', 'Klein-S2 4350', 'Lancet MH2 4350', 'Hofstede-S2 4060', 'Impact II 4060', 'Arbor MH2 2900']);
  assert.strictEqual(laserRow(loadouts.MOLE).count, 3);
});

test('mining: a laser made for one ship is never offered to another', () => {
  const pitman = loadouts.LASERS.find((p) => p.name === 'Pitman Mining Laser');
  const port = { editable: true, minSize: 1, maxSize: 1, tags: ['miningMount'] };
  assert.strictEqual(loadout.laserFits(port, pitman), false);
  assert.strictEqual(loadout.laserFits(port, loadouts.LASERS.find((p) => p.name === 'Helix I Mining Laser')), true);
  assert.strictEqual(loadout.laserFits(Object.assign({}, port, { editable: false }), loadouts.LASERS.find((p) => p.name === 'Helix I Mining Laser')), false);
});

test('mining: each recommendation follows its one rule', () => {
  const slot = (ship) => loadout.slotsOf(ship, MINING_PARTS).slots.find((s) => s.kind === 'laser');
  const pick = (ship, rule) => { const p = loadout.laserChoice(slot(ship), rule); return p ? p.name : null; };
  assert.strictEqual(pick(loadouts.PROSPECTOR, 'power'), 'Helix I Mining Laser');
  assert.strictEqual(pick(loadouts.PROSPECTOR, 'control'), null); // the stock Arbor is already the steadiest
  assert.strictEqual(pick(loadouts.PROSPECTOR, 'soften'), 'Klein-S1 Mining Laser');
  assert.strictEqual(pick(loadouts.GOLEM, 'power'), null); // the Pitman matches the Helix I at 3,900
  assert.strictEqual(pick(loadouts.GOLEM, 'control'), 'Arbor MH1 Mining Laser');
  assert.strictEqual(pick(loadouts.MOLE, 'power'), 'Helix II Mining Laser');
});

test('mining: the rule for an ore comes from its two wiki figures', () => {
  const rule = (name) => loadout.oreRule(loadouts.ORES.find((o) => o.name === name), loadouts.ORES);
  assert.strictEqual(rule('Quantainium (Raw)'), 'control'); // instability 1000
  assert.strictEqual(rule('Borase (Ore)'), 'soften'); // steady, resistance 0.3
  assert.strictEqual(rule('Raw Ice'), 'power'); // steady, resistance -0.5
  assert.strictEqual(rule('Copper (Ore)'), 'power');
  assert.strictEqual(loadout.oreRule(null, loadouts.ORES), 'power');
});

test('mining: module slots follow the laser that is fitted', () => {
  const modules = (ship, picks) => loadout.evaluate(ship, MINING_PARTS, picks || {}).rows.filter((r) => r.kind === 'module');
  assert.strictEqual(modules(loadouts.PROSPECTOR).length, 1); // Arbor MH1: 1 slot
  assert.strictEqual(modules(loadouts.MOLE).length, 2); // Arbor MH2: 2 slots, each row standing for 3 lasers
  assert.strictEqual(modules(loadouts.MOLE)[0].count, 3);
  const key = laserRow(loadouts.PROSPECTOR).key;
  const helix = loadouts.LASERS.find((p) => p.name === 'Helix I Mining Laser');
  const klein = loadouts.LASERS.find((p) => p.name === 'Klein-S1 Mining Laser');
  const brandt = loadouts.MODULES.find((p) => p.name === 'Brandt Module');
  assert.strictEqual(modules(loadouts.PROSPECTOR, { [key]: helix.uuid }).length, 2);
  // A module planned for a slot the new laser does not have is dropped, from the rows and from the shopping list.
  const picks = { [key]: klein.uuid, [key + '#module1']: brandt.uuid };
  assert.strictEqual(modules(loadouts.PROSPECTOR, picks).length, 0);
  const r = loadout.evaluate(loadouts.PROSPECTOR, MINING_PARTS, picks);
  assert.strictEqual(r.cost, klein.price.price);
  // With the slot there, the module is bought once per laser.
  assert.strictEqual(loadout.evaluate(loadouts.MOLE, MINING_PARTS, { [laserRow(loadouts.MOLE).key + '#module1']: brandt.uuid }).cost, 3 * brandt.price.price);
});

test('mining: the two lasers named Arbor MH1 are told apart, and the stock one is not a change', () => {
  const key = laserRow(loadouts.PROSPECTOR).key;
  const [stock, weak] = [loadouts.LASERS.find((p) => p.uuid === '8bfc261a'), loadouts.LASERS.find((p) => p.uuid === '5b5d11f8')];
  assert.strictEqual(laserRow(loadouts.PROSPECTOR, { [key]: stock.uuid }).choice, null);
  assert.strictEqual(laserRow(loadouts.PROSPECTOR, { [key]: weak.uuid }).choice.uuid, weak.uuid);
  // An unsold twin of the stock laser (same name, same power) is the same laser.
  assert.strictEqual(loadout.sameLaser(stock, loadouts.LASERS.find((p) => p.uuid === '7a5a7439')), true);
});

test('mining: a ship without a mining laser gets no mining rows, and mining parts change no weapon figure', () => {
  for (const ship of [loadouts.M80, loadouts.HULL_C, loadouts.C2]) {
    const withParts = loadout.evaluate(ship, MINING_PARTS, {});
    assert.strictEqual(withParts.rows.filter((r) => r.kind === 'laser' || r.kind === 'module').length, 0);
    assert.deepStrictEqual(withParts.now, loadout.evaluate(ship, { guns: loadouts.GUNS, missiles: loadouts.MISSILES, components: loadouts.COMPONENTS }, {}).now);
  }
  const p = loadout.evaluate(loadouts.PROSPECTOR, MINING_PARTS, { [laserRow(loadouts.PROSPECTOR).key]: loadouts.LASERS.find((x) => x.name === 'Helix I Mining Laser').uuid });
  assert.strictEqual(p.next.sustained, p.now.sustained);
});

test('mining: wiki records map to the figures the screen shows', () => {
  const laser = loadout.mapItem({ uuid: 'x', name: 'Helix I Mining Laser', type: 'WeaponMining', size: 1, mining_laser: { laser_power: { min: 780, max: 3900 }, module_slots: 2, extraction_throughput: 1850, optimal_range: 15, maximum_range: 45, modifier_map: { resistance: -30, optimal_charge_window_size: -40 } } });
  assert.deepStrictEqual([laser.mining.kind, laser.mining.power, laser.mining.slots, laser.mining.mods.resistance, laser.mining.mods.instability, laser.mining.mods.window], ['laser', 3900, 2, -30, 0, -40]);
  const noSlots = loadout.mapItem({ uuid: 'y', name: 'Klein-S1', type: 'WeaponMining', size: 1, mining_laser: { laser_power: { min: 468, max: 3120 }, module_slots: null, modifier_map: [] } });
  assert.strictEqual(noSlots.mining.slots, 0);
  const cat = loadout.miningCatalogue([], [{ uuid: 'a', name: 'Mining Modules', type: 'MiningModifier', mining_modifier: { type: 'Passive', modifier_map: [] } }, { uuid: 'b', name: 'Rime Module', type: 'MiningModifier', mining_modifier: { type: 'Active', charges: 10, duration: 20, modifier_map: { resistance: -24.8 } } }]);
  assert.deepStrictEqual(cat.modules.map((m) => [m.name, m.mining.active, m.mining.mods.resistance]), [['Rime Module', true, -24.8]]);
  const ores = loadout.mapOres([{ name: 'Gold (Ore)', has_ship_mineables: true, resistance: 0.5, instability: 550, tier: 'rare', systems: [{ name: 'Stanton System' }, 'Pyro'] }, { name: 'Gold', has_ship_mineables: false }]);
  assert.deepStrictEqual(ores, [{ name: 'Gold (Ore)', tier: 'rare', resistance: 0.5, instability: 550, systems: ['Stanton', 'Pyro'] }]);
});

test('mining: the laser is found in a ship record wherever it sits, and a utility turret laser is left alone', () => {
  // The Golem's mining ports as its live record lists them (29 Nov 2026): a locked gimbal, the laser under it, two module slots under that.
  const types = (type) => [{ type, sub_types: ['Gun'] }];
  const golem = { name: 'Golem', mounting_positions: [], ports: [{ port_id: 'loadout.48', editable: false, sizes: { min: 1, max: 1 }, compatible_types: [{ type: 'ToolArm' }], equipped_item: { uuid: 'arm', name: 'Mining Arm', type: 'ToolArm', size: 1 }, ports: [
    { port_id: 'loadout.48.loadout.0', editable: false, sizes: { min: 1, max: 1 }, compatible_types: types('WeaponMining'), required_tags: ['miningMount'], equipped_item: { uuid: '2c7b13dc', name: 'mount_gimbal_mining_golem', type: 'UtilityTurret', size: 1 }, ports: [
      { port_id: 'loadout.48.loadout.0.loadout.0', editable: true, sizes: { min: 1, max: 1 }, compatible_types: types('WeaponMining'), required_tags: ['miningMount'], equipped_item: { uuid: '5a704f96', name: 'Pitman Mining Laser', type: 'WeaponMining', size: 1 }, ports: [
        { port_id: 'loadout.48.loadout.0.loadout.0.loadout.0', editable: true, sizes: { min: 1, max: 1 }, compatible_types: types('MiningModifier'), required_tags: ['miningConsumable'], equipped_item: null }] }] }] },
    // A ROC-style port: the laser sits in a port that takes utility turrets, not mining lasers.
    { port_id: 'loadout.9', editable: true, sizes: { min: 0, max: 0 }, compatible_types: [{ type: 'UtilityTurret', sub_types: ['GunTurret'] }], equipped_item: { uuid: 'roc', name: 'Arbor MHV Mining Laser', type: 'WeaponMining', size: 0 } }] };
  const lo = loadout.mapLoadout(golem);
  assert.deepStrictEqual(lo.mining.map((m) => [m.id, m.uuid, m.slot.editable, m.slot.minSize, m.slot.tags.join()]), [['loadout.48.loadout.0.loadout.0', '5a704f96', true, 1, 'miningMount']]);
  const row = loadout.evaluate(lo, MINING_PARTS, {}).rows.find((r) => r.kind === 'laser');
  assert.strictEqual(row.fitted.name, 'Pitman Mining Laser');
  assert.strictEqual(row.candidates.length, 7);
});

// ---- Salvage ----
const SALVAGE_PARTS = Object.assign({}, MINING_PARTS, { heads: loadouts.SALVAGE.heads, scrapers: loadouts.SALVAGE.scrapers });
const salvageRows = (ship, picks) => loadout.evaluate(ship, SALVAGE_PARTS, picks || {}).rows.filter((r) => r.kind === 'head' || r.kind === 'scraper');

test('salvage: heads and modules are read from the Reclaimer and Vulture records', () => {
  assert.deepStrictEqual(loadouts.RECLAIMER.salvage.map((h) => [h.id, h.name, h.modules.map((m) => m.name).join(' + ')]), [
    ['loadout.42.loadout.0', 'Baler Salvage Head', 'ReadyGrip Tractor Module + Trawler Scraper Module'],
    ['loadout.43.loadout.0', 'Baler Salvage Head', 'ReadyGrip Tractor Module + Trawler Scraper Module']]);
  // The Reclaimer's two heads hold the same modules, so they are one line each, times two (as Erkul shows them).
  assert.deepStrictEqual(salvageRows(loadouts.RECLAIMER).map((r) => [r.kind, r.count, r.fittedName]), [['head', 2, 'Baler Salvage Head'], ['scraper', 2, 'ReadyGrip Tractor Module'], ['scraper', 2, 'Trawler Scraper Module']]);
  // The Vulture's two heads hold different modules, so they stay apart.
  assert.deepStrictEqual(salvageRows(loadouts.VULTURE).map((r) => [r.kind, r.count, r.fittedName]), [['head', 1, 'Baler Salvage Head'], ['scraper', 1, 'Cinch Scraper Module'], ['scraper', 1, 'Abrade Scraper Module'],
    ['head', 1, 'Baler Salvage Head'], ['scraper', 1, 'Cinch Scraper Module'], ['scraper', 1, 'ReadyGrip Tractor Module']]);
});

test('salvage: the catalogue keeps the wiki figures, which are the ones in Erkul\'s swap list', () => {
  // Erkul, 29 Nov 2026, any module slot on the Vulture or Reclaimer: speed / radius / efficiency.
  const erkul = { 'Hart Scraper Module': [0.8, 1, 1], 'Comer Scraper Module': [0.7, 1.5, 0.8], 'Cinch Scraper Module': [0.6, 1.5, 1], 'Abrade Scraper Module': [0.15, 3.5, 0.9], 'Trawler Scraper Module': [0.05, 6, 0.6] };
  for (const p of loadouts.SALVAGE.scrapers.filter((x) => !x.salvage.tractor)) assert.deepStrictEqual([p.salvage.speed, p.salvage.radius, p.salvage.efficiency], erkul[p.name], p.name);
  const tractor = loadouts.SALVAGE.scrapers.find((p) => p.salvage.tractor);
  assert.deepStrictEqual([tractor.name, tractor.salvage.radius, tractor.salvage.efficiency, tractor.salvage.speed], ['ReadyGrip Tractor Module', null, null, null]); // its 1 / 1 / 1 are placeholders
  // Ship tractor beams share the SalvageHead type and are not salvage heads.
  assert.deepStrictEqual(loadouts.SALVAGE.heads.map((p) => p.name), ['Baler Salvage Head', 'Salvation Salvage Head']);
});

test('salvage: module slots are open although the wiki marks them locked, and offer the sold modules', () => {
  const rows = salvageRows(loadouts.RECLAIMER);
  const trawler = rows.find((r) => r.fittedName === 'Trawler Scraper Module');
  assert.strictEqual(trawler.slot.editable, false);
  assert.strictEqual(trawler.open, true);
  // Erkul offers six; Hart and Comer have no shop price, so four are listed.
  assert.deepStrictEqual(trawler.candidates.map((p) => p.name), ['Abrade Scraper Module', 'Cinch Scraper Module', 'ReadyGrip Tractor Module', 'Trawler Scraper Module']);
  assert.strictEqual(loadout.evaluate(loadouts.RECLAIMER, SALVAGE_PARTS, {}, { soldOnly: false }).rows.find((r) => r.fittedName === 'Trawler Scraper Module').candidates.length, 6);
  // No other head is sold, so the head is not a swap.
  assert.strictEqual(rows.find((r) => r.kind === 'head').open, false);
});

test('salvage: the exception stops at salvage modules', () => {
  // Everything else that is locked stays shut: the Reclaimer's point defence guns, the Hull C's tractor beams, the C2's bridge turret.
  const all = loadout.evaluate(loadouts.RECLAIMER, SALVAGE_PARTS, {}).rows;
  assert.strictEqual(all.find((r) => r.fittedName === 'M2C "Swarm"').open, false);
  for (const ship of [loadouts.HULL_C, loadouts.C2, loadouts.M80]) {
    assert.strictEqual(loadout.evaluate(ship, SALVAGE_PARTS, {}).rows.filter((r) => r.kind === 'head' || r.kind === 'scraper').length, 0);
    assert.deepStrictEqual(loadout.evaluate(ship, SALVAGE_PARTS, {}).rows.map((r) => r.open), loadout.evaluate(ship, MINING_PARTS, {}).rows.map((r) => r.open));
  }
  assert.strictEqual(loadout.scraperSlotOpen({ editable: false, minSize: 1, maxSize: 1, takes: ['SalvageFieldEmitter'], tags: [] }), false);
  assert.strictEqual(loadout.scraperSlotOpen({ editable: false, minSize: 2, maxSize: 2, takes: ['WeaponGun.Gun'], tags: [] }), false);
  // The unnamed salvage fixtures in the record are not salvage heads.
  assert.strictEqual(loadouts.RECLAIMER.salvage.length, 2);
});

test('salvage: each recommendation follows its one figure, and nothing replaces the tractor module', () => {
  const pick = (ship, name, rule, n) => { const row = salvageRows(ship).filter((r) => r.fittedName === name)[n || 0]; const p = loadout.scraperChoice(row, rule); return p ? p.name : null; };
  assert.strictEqual(pick(loadouts.RECLAIMER, 'Trawler Scraper Module', 'wide'), null); // already the widest
  assert.strictEqual(pick(loadouts.RECLAIMER, 'Trawler Scraper Module', 'clean'), 'Cinch Scraper Module');
  assert.strictEqual(pick(loadouts.VULTURE, 'Abrade Scraper Module', 'wide'), 'Trawler Scraper Module');
  assert.strictEqual(pick(loadouts.VULTURE, 'Cinch Scraper Module', 'clean'), null); // already keeps everything
  assert.strictEqual(pick(loadouts.RECLAIMER, 'ReadyGrip Tractor Module', 'wide'), null);
  assert.strictEqual(pick(loadouts.RECLAIMER, 'ReadyGrip Tractor Module', 'clean'), null);
});

test('salvage: a planned module is bought once per head, and changes no weapon figure', () => {
  const key = salvageRows(loadouts.RECLAIMER).find((r) => r.fittedName === 'Trawler Scraper Module').key;
  const cinch = loadouts.SALVAGE.scrapers.find((p) => p.name === 'Cinch Scraper Module');
  const r = loadout.evaluate(loadouts.RECLAIMER, SALVAGE_PARTS, { [key]: cinch.uuid });
  assert.strictEqual(r.cost, 2 * 11150);
  assert.strictEqual(r.shopping[0].place, 'Stanton Gateway');
  assert.deepStrictEqual(r.next, r.now);
  // Picking the module already fitted is not a change.
  assert.strictEqual(loadout.evaluate(loadouts.RECLAIMER, SALVAGE_PARTS, { [key]: '9dd4d8a5' }).cost, 0);
});

test('a city spaceport named in a contract is the landing zone on that planet', () => {
  // Read from a real contract, 28 Nov 2026: "Deliver 0/24 SCU of Distilled Spirits to NB Int. Spaceport on microTech."
  // The wiki's location list has New Babbage (a landing zone under microTech) and no spaceport by name.
  const L = require('../src/core/locations.js');
  const places = [
    { id: 'mt', name: 'microTech', type: 'Planet', system: 'Stanton', parentID: null },
    { id: 'nb', name: 'New Babbage', type: 'LandingZone', system: 'Stanton', parentID: 'mt' },
    { id: 'hu', name: 'Hurston', type: 'Planet', system: 'Stanton', parentID: null },
    { id: 'lv', name: 'Lorville', type: 'LandingZone', system: 'Stanton', parentID: 'hu' },
    { id: 'sh', name: 'Shubin Mining Facility SMO-22', type: 'Outpost', system: 'Stanton', parentID: 'mt' },
  ];
  const hit = L.matchLocation('NB Int. Spaceport on microTech.', places);
  assert.deepStrictEqual([hit && hit.location.name, hit && hit.how], ['New Babbage', 'spaceport']);
  // A named place on the same planet is still that place, not the spaceport.
  assert.strictEqual(L.matchLocation('Shubin Mining Facility SMO-22 on microTech', places).location.name, 'Shubin Mining Facility SMO-22');
  // No spaceport word, no guess.
  assert.strictEqual(L.matchLocation('NB Int. on microTech', places), null);
});

test('a real Windows read of a contract: bullets on their own line, "Contracted Bv", containers up to 8 SCU', () => {
  // Windows text recognition on Casey's PC, 28 Nov 2026, the screenshot read at twice its size.
  const read = require('./fixtures/windows-read-ling-family.json');
  const d = parser.parse(read.lines);
  assert.strictEqual(d.title, 'Ling Family Rookie Cargo Haul - Medium Scale');
  assert.strictEqual(d.faction, 'Ling Family Hauling');
  assert.strictEqual(d.containerSize, '8');
  assert.strictEqual(Number(d.quantity), 42);
  assert.deepStrictEqual(d.lines.map((l) => [l.qty, l.cargo, l.from]), [[24, 'Distilled Spirits', 'Levski.'], [12, 'Party Favors', 'Levski.'], [3, 'Audio-Visual Equipment', 'Levski.'], [3, 'Souvenirs', 'Levski.']]);
  // The reward figure is not in what Windows read, so it is asked for, not guessed.
  assert.ok(d.warnings.some((w) => /Reward not found/.test(w)));
});

test('a reward read from a close-up of its row is used, with the comma read as a full stop', () => {
  // When the whole screen misses the figure, win-ocr.ps1 reads the row to the right of
  // "Reward" on its own and adds what it found on that row. Texts are real Windows reads
  // of the close-ups, 28 Nov 2026: "194.500" (Medium Scale) and "n 194.500" (sign read as n).
  const read = require('./fixtures/windows-read-ling-family.json');
  const label = read.lines.find((l) => /^\W*reward\b/i.test(l.text));
  for (const text of ['194.500', 'n 194.500']) {
    const lines = read.lines.concat([{ text, x: 0.75, y: label.y, w: 0.21, h: label.h }]);
    const d = parser.parse(lines);
    assert.strictEqual(d.credits, '194500');
    assert.ok(!d.warnings.some((w) => /Reward/.test(w)), text);
  }
});

// --- Game.log ------------------------------------------------------------------------
// Real lines from Casey's Game.log (game 4.10.201, 28 Nov 2026; Contract Complete and
// EndMission lines from older sessions), cut to the parts that matter.
const LOG = [
  '<2026-11-29T03:43:08.666Z> [Notice] <RequestLocationInventory> Player[caselat] requested inventory for Location[Nyx_Levski] [Team_CoreGameplayFeatures][Inventory]',
  '<2026-11-28T23:29:49.453Z> [Notice] <CLocalMissionPhaseMarker::CreateMarker> Creating objective marker: missionId [957a3638-a1a7-4c38-bf77-d33aa9302afd], generator name [LingFamilyHauling_Hauling], contract [HaulCargo_AToB_Interstellar_Medium_DistSpri_PartyFav_ElecEq_Souv], contractDefinitionId[44e71db6-73d6-4ca6-83b3-b83496306b00], objectiveId [dropoff_1f934d6b-bc1b-48ee-b574-4ed09af4aa4c_0]',
  '<2026-11-28T23:29:49.453Z> [Notice] <CLocalMissionPhaseMarker::CreateMarker> Creating objective marker: missionId [957a3638-a1a7-4c38-bf77-d33aa9302afd], generator name [LingFamilyHauling_Hauling], contract [HaulCargo_AToB_Interstellar_Medium_DistSpri_PartyFav_ElecEq_Souv], contractDefinitionId[44e71db6-73d6-4ca6-83b3-b83496306b00], objectiveId [pickup_1f934d6b-bc1b-48ee-b574-4ed09af4aa4c_0]',
  '<2026-11-28T23:29:49.462Z> [Notice] <SHUDEvent_OnNotification> Added notification "Contract Accepted:  Ling Family Rookie Cargo Haul - Medium Scale: " [4] to queue. New queue size: 1, MissionId: [957a3638-a1a7-4c38-bf77-d33aa9302afd], ObjectiveId: [] [Team_CoreGameplayFeatures][Missions][Comms]',
  '<2026-11-28T23:29:49.462Z>    "Contract Accepted:  Ling Family Rookie Cargo Haul - Medium Scale: " [4]',
  '<2026-11-28T23:29:49.462Z> [Notice] <SHUDEvent_OnNotification> Added notification "New Objective: Deliver 0/24 SCU of Distilled Spirits to Stanton System: " [5] to queue. New queue size: 2, MissionId: [957a3638-a1a7-4c38-bf77-d33aa9302afd], ObjectiveId: [dropoff_1f934d6b-bc1b-48ee-b574-4ed09af4aa4c_0] [Team_CoreGameplayFeatures][Missions][Comms]',
  '<2026-11-29T03:43:08.665Z> [Notice] <SHUDEvent_OnNotification> Added notification "Entered Monitored Space: " [0] to queue. New queue size: 1, MissionId: [00000000-0000-0000-0000-000000000000], ObjectiveId: [] [Team_CoreGameplayFeatures][Missions][Comms]',
  '<2026-10-10T05:36:28.693Z> [Notice] <EndMission> Ending mission for player. MissionId[38f24a0f-78d9-49d0-807a-a532cfc4cd03] Player[caselat] PlayerId[6654947852278] CompletionType[Complete] Reason[Mission Ended] [Team_MissionFeatures][Missions]',
  '<2026-10-10T05:36:28.696Z> [Notice] <SHUDEvent_OnNotification> Added notification "Contract Complete: NEW RETRIEVAL RUN AVAILABLE: " [9] to queue. New queue size: 1, MissionId: [38f24a0f-78d9-49d0-807a-a532cfc4cd03], ObjectiveId: [] [Team_CoreGameplayFeatures][Missions][Comms]',
  '<2026-06-15T03:02:42.498Z> [Notice] <EndMission> Ending mission for player. MissionId[c467993a-f57b-4c2f-ab16-571380bc52f8] Player[caselat] PlayerId[6654947852278] CompletionType[Fail] Reason[Mission Ended] [Team_MissionFeatures][Missions]',
  '<2026-06-15T03:02:40.000Z> [Notice] <EndMission> Ending mission for player. MissionId[16752a5e-ee39-4f08-9224-f339c15a8c17] Player[caselat] PlayerId[6654947852278] CompletionType[Abandon] Reason[Player left] [Team_MissionFeatures][Missions]',
];

test('Game.log: where you are, accepted contracts, objectives and endings are read', () => {
  const events = gamelog.parseLines(LOG);
  assert.deepStrictEqual(events.map((e) => e.type), ['location', 'contractInfo', 'accepted', 'objective', 'ended', 'ended', 'ended', 'ended']);
  assert.strictEqual(events[0].code, 'Nyx_Levski');
  assert.strictEqual(events[1].company, 'Ling Family Hauling');
  assert.deepStrictEqual(events[2], { type: 'accepted', missionId: '957a3638-a1a7-4c38-bf77-d33aa9302afd', title: 'Ling Family Rookie Cargo Haul - Medium Scale', time: '2026-11-28T23:29:49.462Z' });
  assert.strictEqual(events[3].text, 'Deliver 0/24 SCU of Distilled Spirits to Stanton System');
  assert.deepStrictEqual(events.slice(4).map((e) => e.result), ['complete', 'complete', 'failed', 'abandoned']);
  assert.strictEqual(events[5].title, 'NEW RETRIEVAL RUN AVAILABLE');
});

test('Game.log: the contract name gives its shape', () => {
  assert.deepStrictEqual(gamelog.contractShape('HaulCargo_AToB_Interstellar_Medium_DistSpri_PartyFav_ElecEq_Souv'), { pickups: 1, dropoffs: 1, interstellar: true });
  assert.deepStrictEqual(gamelog.contractShape('HaulCargo_Multi2ToSingle_Interstellar_Medium_Souv'), { pickups: 2, dropoffs: 1, interstellar: true });
  assert.strictEqual(gamelog.contractShape('FTL_RecoverItem_Space_Stanton_Intro'), null);
});

test('Game.log: location codes become names the location list can match', () => {
  const cases = {
    Nyx_Levski: { text: 'Levski', system: 'Nyx' },
    Stanton1_Lorville: { text: 'Lorville', system: 'Stanton' },
    RR_HUR_L1: { text: 'HUR-L1', system: 'Stanton' },
    RR_HUR_LEO: { text: 'Everus Harbor', system: 'Stanton' },
    RR_JP_NyxPyro: { text: 'Pyro Gateway', system: 'Nyx' },
    Stanton1a_HurdynMining_HDMSLathan: { text: 'HDMS Lathan', system: 'Stanton' },
    Nyx_TSG_QVExtractionStation_013: { text: 'QV Extraction Station', system: 'Nyx' },
  };
  for (const [code, want] of Object.entries(cases)) { const got = gamelog.placeFromCode(code); if (got) delete got.hint; assert.deepStrictEqual(got, want, code); }
});

test('Game.log: a place is matched only when it is certain, in its own system first', () => {
  const list = [
    { id: 'lev', name: 'Levski', system: 'Nyx' },
    { id: 'gg', name: 'HUR-L1 Green Glade Station', system: 'Stanton' },
    { id: 'pg-s', name: 'Pyro Gateway', system: 'Stanton' },
    { id: 'pg-n', name: 'Pyro Gateway', system: 'Nyx' },
    { id: 'eh', name: 'Everus Harbor', system: 'Stanton' },
    { id: 'l2a', name: 'HUR-L2 Faithful Dream Station', system: 'Stanton' },
    { id: 'l2b', name: 'HUR-L2 Something Else', system: 'Stanton' },
  ];
  const at = (code) => { const m = gamelog.matchPlace(gamelog.placeFromCode(code), list, locations); return m && m.id; };
  assert.strictEqual(at('Nyx_Levski'), 'lev');
  assert.strictEqual(at('RR_HUR_L1'), 'gg');
  assert.strictEqual(at('RR_HUR_LEO'), 'eh');
  assert.strictEqual(at('RR_JP_NyxPyro'), 'pg-n');
  assert.strictEqual(at('RR_JP_StantonPyro'), 'pg-s');
  assert.strictEqual(at('RR_HUR_L2'), null); // two names start with HUR-L2: not certain
  assert.strictEqual(at('Nyx_TSG_QVExtractionStation_013'), null); // not in the list
});

test('Game.log: only hauling, courier and delivery contracts count as delivery work', () => {
  const yes = [
    { generator: 'LingFamilyHauling_Hauling', contract: 'HaulCargo_AToB_Interstellar_Medium_DistSpri_PartyFav_ElecEq_Souv' },
    { generator: 'Covalex_Hauling', contract: 'HaulCargo_AToB_Nyx_Small_Medical_Intro' },
    { generator: 'RedWind_Delivery', contract: 'Delivery_Package_Stanton' },
    // Real, 29 Nov 2026: a courier job and two package jobs.
    { generator: 'FTL_Courier', contract: 'FTL_Courier_Nyx_Fluorine_Rank0' },
    { generator: 'RedWind_RecoverItem', contract: 'RedWind_RecoverPackage_Nyx_1Box_Intro' },
    { generator: 'FTL_RecoverItem', contract: 'FTL_RecoverItem_Space_Nyx_VeryEasy' },
  ];
  const no = [
    { generator: 'FFFinale_Phase1_Generator', contract: '2025Content_FFFinale_P1_HH_EliminateSpecific_Courier_M' },
    { generator: 'CitizensForProsperity_DefendShip', contract: 'CitizensForProsperity_DefendShip_Nyx_VeryEasy' },
    { generator: 'BountyHuntersGuild_KIllShip', contract: 'BountyHuntersGuild_Bounty_Stanton_VeryEasy_0' },
    null,
  ];
  for (const info of yes) assert.ok(gamelog.isDeliveryJob(info), JSON.stringify(info));
  for (const info of no) assert.ok(!gamelog.isDeliveryJob(info), JSON.stringify(info));
});

test('Game.log: a title read from the screen must be the contract the log accepted', () => {
  const logged = 'Ling Family Rookie Cargo Haul - Medium Scale';
  assert.ok(gamelog.sameTitle('Ling Family Rookie Cargo Haul - Medium Scale', logged));
  assert.ok(gamelog.sameTitle('Linq Family Rookie Carqo Haul - Medium Scale', logged)); // two misread letters
  assert.ok(!gamelog.sameTitle('Ling Family Rookie Cargo Haul - Small Scale', logged)); // a different contract
  assert.ok(!gamelog.sameTitle('', logged));
  // No title found by the parser: a mixed-case line holding it counts, the all-capitals list does not.
  const glued = [{ text: ': WHALE = INIT RIRR LAR Ling Family Rookie Cargo Haul - Medium Scale BE Be mis WA' }];
  assert.ok(gamelog.titleOnScreen(glued, logged, ''));
  assert.ok(!gamelog.titleOnScreen([{ text: 'LING FAMILY ROOKIE CARGO HAUL - MEDIUM SCALE 194k' }], logged, ''));
  // Lines with a position: the list (left third) never counts, the title area does, in capitals too.
  const caps = 'ENTRY LVL. COURIER NEEDED IN NYX';
  assert.ok(gamelog.titleOnScreen([{ text: 'ENTRY LVL. COURIER NEEDED IN NYX', x: 0.36, y: 0.2 }], caps, ''));
  assert.ok(!gamelog.titleOnScreen([{ text: 'ENTRY LVL. COURIER NEEDED IN NYX 12k', x: 0.09, y: 0.27 }], caps, ''));
  assert.ok(!gamelog.titleOnScreen([{ text: 'Ling Family Rookie Cargo Haul - Small Scale', x: 0.36, y: 0.2 }], logged, ''));
});

test('numbers in front of SCU read with I, l or O are read as digits', () => {
  assert.strictEqual(parser.fixScuNumbers('a ship that can hold I SCU cargo containers'), 'a ship that can hold 1 SCU cargo containers');
  assert.strictEqual(parser.fixScuNumbers('Deliver O/I2 SCU of Party Favors'), 'Deliver 0/12 SCU of Party Favors');
  assert.strictEqual(parser.fixScuNumbers('up to l6 SCU'), 'up to 16 SCU');
  assert.strictEqual(parser.fixScuNumbers('Deliver 0/24 SCU of Distilled Spirits'), 'Deliver 0/24 SCU of Distilled Spirits');
  assert.strictEqual(parser.fixScuNumbers('cargo of SCU size'), 'cargo of SCU size'); // a word, not a number
});

test('a box size whose 1 was read as I is still found', () => {
  // Covalex intro contract, 29 Nov 2026: "a ship that can hold 1 SCU cargo containers".
  const read = require('./fixtures/windows-read-ling-family.json');
  const lines = read.lines.map((l) => (/containers up to 8 SCU/.test(l.text) ? Object.assign({}, l, { text: l.text.replace('handling cargo containers up to 8 SCU', 'a ship that can hold I SCU cargo containers') }) : l));
  assert.ok(lines.some((l) => /hold I SCU/.test(l.text)), 'the test line was not swapped in');
  assert.strictEqual(parser.parse(lines).containerSize, '1');
});

// --- Packages: courier and delivery jobs with no SCU amount ----------------------------
test('a package fits any hold, and a ship with no hold is allowed with a note', () => {
  const noHold = Object.assign({}, tiny, { id: 'f', name: 'Fighter', cargoCapacity: 0, maxContainerSCU: null });
  const pkg = Object.assign({}, job, { quantity: 0, containerSize: 32, lines: [{ cargo: 'Package', qty: 0, package: true, fromStationID: 'a', toStationID: 'b' }] });
  const r = scoring.scoreContract(pkg, ctx({ candidateShips: [noHold, tiny, huge] }));
  const of = (id) => r.shipScores.find((x) => x.shipID === id);
  assert.ok(of('t').eligible && of('t').reasons.includes('A package: fits any hold')); // 2 SCU hold, 32 SCU box size ignored
  assert.ok(of('f').eligible && of('f').reasons.some((x) => /room to stand/.test(x)));
  assert.notStrictEqual(r.chosen.shipID, 'f'); // a ship with a hold is preferred
});

test('the planner carries a package without using hold space', () => {
  const pkg = K('p', 'A', 'B', 0, 30000, { lines: [{ cargo: 'Package', qty: 0, package: true, fromStationID: 'A', toStationID: 'B' }] });
  const box = K('b', 'A', 'B', 100, 50000, { lines: [{ cargo: 'Goods', qty: 100, fromStationID: 'A', toStationID: 'B' }] });
  const p = planner.planForShip(planInput([pkg, box]));
  assert.deepStrictEqual(p.contractIDs.sort(), ['b', 'p']); // the 100 SCU hold is full and the package still fits
});

test('objectives with no SCU amount are read as a package', () => {
  const found = parser.packageObjectives(['Deliver the Package to Levski.', 'o Collect the Package from Nyx - Castra Jump Point.', 'Deliver 0/6 SCU of Medical Supplies to Levski.']);
  assert.deepStrictEqual(found, [{ cargo: 'Package', from: 'Nyx - Castra Jump Point', to: 'Levski' }]);
  assert.deepStrictEqual(parser.packageObjectives(['Deliver 0/6 SCU of Medical Supplies to Levski.']), []);
});

test('Game.log: courier and package jobs are told apart from SCU hauling', () => {
  assert.ok(gamelog.isPackageJob({ generator: 'FTL_Courier', contract: 'FTL_Courier_Nyx_Fluorine_Rank0' }));
  assert.ok(gamelog.isPackageJob({ generator: 'RedWind_RecoverItem', contract: 'RedWind_RecoverPackage_Nyx_1Box_Intro' }));
  assert.ok(!gamelog.isPackageJob({ generator: 'Covalex_Hauling', contract: 'HaulCargo_AToB_Nyx_Small_Medical_Intro' }));
});

test('real courier reads: a delivery with no SCU, and a retrieval with its places only in the details', () => {
  const courier = parser.parse(require('./fixtures/windows-read-ftl-courier.json').lines);
  assert.strictEqual(courier.lines.length, 1);
  assert.ok(courier.lines[0].package);
  assert.strictEqual(courier.lines[0].cargo, 'Fluorine');
  assert.strictEqual(courier.lines[0].to, 'Nyx - Pyro Jump Point');
  const retrieval = parser.parse(require('./fixtures/windows-read-ftl-retrieval.json').lines);
  assert.deepStrictEqual(retrieval.lines.map((l) => [l.package, l.cargo, l.from, l.to]), [[true, 'Package', 'Glaciem Ring', 'Nyx - Pyro Jump Point']]);
  // Red Wind's wording, from the screenshot of the same day.
  assert.deepStrictEqual(parser.courierDetails('We need a resilient new hire to head to a location in the Glaciem Ring, recover the package abandoned by a former employee, and finish the delivery. PACKAGES TO RECOVER · 1x Medical Supplies DROP OFF LOCATION · Deliver to the freight elevator at Nyx - Castra Jump Point If you are able to handle this contract'),
    { from: 'Glaciem Ring', to: 'Nyx - Castra Jump Point', cargo: 'Medical Supplies' });
});

test('a place name with 8 read as B is still matched', () => {
  // Real read, 29 Nov 2026: "Riker Memorial Spaceport in ArealB" in one row, "Area18" in the other three.
  const list = [
    { id: 'a18', name: 'Area18', type: 'LandingZone', system: 'Stanton' },
    { id: 'arc', name: 'ArcCorp', type: 'Planet', system: 'Stanton' },
    { id: 'lev', name: 'Levski', type: 'LandingZone', system: 'Nyx' },
  ];
  for (const text of ['Riker Memorial Spaceport in ArealB', 'Riker Memorial Spaceport in Area18']) {
    const m = locations.matchLocation(text, list);
    assert.strictEqual(m && m.location.id, 'a18', text);
  }
});

test('Game.log: abandoning a contract in 4.10 (PlayerLeft) and MissionEnded lines end it', () => {
  const events = gamelog.parseLines([
    '<2026-11-29T04:38:53.602Z> [Notice] <PlayerLeft> Received PlayerLeft push message for: mission_id 77adbdd5-707e-4e3c-b6c2-9078818ff865 - player_id 344402062420 [Team_GameServices][Missions]',
    '<2025-10-13T23:40:13.118Z> [Notice] <MissionEnded> Received MissionEnded push message for: mission_id 9d0f7b4f-b934-45f1-8c3c-cbe8b62a05b4 - mission_state MISSION_STATE_COMPLETED [Team_GameServices][Missions]',
    '<2025-10-13T23:40:13.118Z> [Notice] <MissionEnded> Received MissionEnded push message for: mission_id 9d0f7b4f-b934-45f1-8c3c-cbe8b62a05b5 - mission_state MISSION_STATE_FAILED [Team_GameServices][Missions]',
  ]);
  assert.deepStrictEqual(events.map((e) => [e.type, e.missionId.slice(0, 8), e.result]), [['ended', '77adbdd5', 'abandoned'], ['ended', '9d0f7b4f', 'complete'], ['ended', '9d0f7b4f', 'failed']]);
});

test('real reads, 29 Nov 2026: Red Wind courier wording, and the Covalex box size read as its own piece', () => {
  const redWind = parser.parse(require('./fixtures/windows-read-redwind-courier.json').lines);
  assert.deepStrictEqual(redWind.lines.map((l) => [l.package, l.cargo, l.from, l.to]), [[true, 'Corundum', 'Keeger Belt', 'Levski']]);
  const covalex = parser.parse(require('./fixtures/windows-read-covalex-intro.json').lines);
  assert.strictEqual(covalex.containerSize, '1');
  assert.deepStrictEqual(covalex.lines.map((l) => [l.qty, l.cargo]), [[6, 'Medical Supplies']]);
});

test('a courier pick up that wraps onto a second line is read whole', () => {
  // Real read, 29 Nov 2026: "Collect Fluorine from People's Service Station" / "Theta in the Keeger Belt."
  const d = parser.parse(require('./fixtures/windows-read-ftl-courier-wrapped.json').lines);
  assert.deepStrictEqual(d.lines.map((l) => [l.package, l.cargo, l.from, l.to]), [[true, 'Fluorine', "People's Service Station Theta in the Keeger Belt", "People's Service Station Alpha"]]);
});

test('a region (Keeger Belt, Glaciem Ring) stands in as a known place inside it, but a named place wins', () => {
  const L = [
    { id: 'a', name: "People's Service Station Alpha", type: 'Manmade', system: 'Nyx' },
    { id: 'b', name: "People's Service Station Lambda", type: 'Manmade', system: 'Nyx' },
    { id: 'l', name: 'Levski', type: 'Manmade', system: 'Nyx' },
  ];
  const m = (t) => { const r = locations.matchLocation(t, L); return r && [r.location.id, r.how]; };
  assert.deepStrictEqual(m('Keeger Belt'), ['a', 'region']);
  assert.deepStrictEqual(m('a wreck site in the Keeger Belt'), ['a', 'region']);
  assert.deepStrictEqual(m('Glaciem Ring'), ['l', 'region']);
  assert.deepStrictEqual(m("People's Service Station Lambda in the Keeger Belt"), ['b', 'exact']);
});

test('ship names from the catalogue find their cargo grid, editions included', () => {
  const g = (name, scu) => { const r = cargoGrids.findGrid(name, cargoGridData, scu); return r && r.name; };
  assert.strictEqual(g('C2 Hercules Starlifter'), 'Crusader C2 Hercules Starlifter');
  assert.strictEqual(g('MISC Hull C'), 'MISC Hull C');
  assert.strictEqual(g('Liberator'), 'Anvil Liberator'); // the 400 SCU carrier, not the Valkyrie Liberator Edition
  assert.strictEqual(g('Caterpillar Pirate'), 'Drake Caterpillar');
  assert.strictEqual(g('Reclaimer 2949 Best In Show Edition'), 'Aegis Reclaimer');
  assert.strictEqual(g('600i', 44), 'Origin 600i Explorer');
  assert.strictEqual(g('Hyun'), 'Gatac Hyūn');
  assert.strictEqual(g('Hull D'), 'MISC Hull-D');
  assert.strictEqual(g('UTV'), null);
});

test('loads split into the largest boxes allowed', () => {
  assert.deepStrictEqual(cargoGrids.splitBoxes(24, 2), Array(12).fill(2));
  assert.deepStrictEqual(cargoGrids.splitBoxes(3, 2), [2, 1]);
  assert.deepStrictEqual(cargoGrids.splitBoxes(40, 32, [1, 2, 4, 8, 16]), [16, 16, 8]);
  assert.deepStrictEqual(cargoGrids.splitBoxes(0, 4), []);
});

// True when a box is in front of b (between it and the exit) or on top of it.
function inWayOf(o, b) {
  if (o === b || o.grid !== b.grid) return false;
  const g = b.gridRef;
  const overX = o.x < b.x + b.w && b.x < o.x + o.w;
  const overY = o.y < b.y + b.h && b.y < o.y + o.h;
  const overZ = o.z < b.z + b.l && b.z < o.z + o.l;
  if (overX && overZ && o.y >= b.y + b.h) return true;
  if (g.axis === 'x') return overY && overZ && (g.dir > 0 ? o.x >= b.x + b.w : o.x + o.w <= b.x);
  return overX && overY && (g.dir > 0 ? o.z >= b.z + b.l : o.z + o.l <= b.z);
}
// Checks a packed run: at every stop, nothing that stays aboard is in the way of a box
// coming off, and nothing already aboard is in the way of a box going on.
function noDigging(packed) {
  packed.stops.forEach((st, i) => {
    const staying = st.aboard.filter((b) => b.loadedAt < i);
    for (const b of st.unloaded) assert.ok(!st.aboard.concat(st.unloaded).some((o) => o.leavesAt > i && o.loadedAt < i && inWayOf(o, b)), 'something in the way of unloading at stop ' + (i + 1));
    for (const b of st.loaded) assert.ok(!staying.some((o) => inWayOf(o, b)), 'something in the way of loading at stop ' + (i + 1));
  });
}

test('the hold is packed so no box is ever in the way of another', () => {
  // One grid 2 wide, 1 high, 4 long, cargo leaves by the +z face.
  const record = { name: 'Test', scu: 8, sizes: null, grids: [[0, 0, 0, 2, 1, 4, 0, 'z', 1]] };
  const plan = { lines: [{ cargo: 'Late', qty: 4 }, { cargo: 'Early', qty: 4 }], steps: [{ load: [0, 1], unload: [] }, { load: [], unload: [1] }, { load: [], unload: [0] }] };
  const packed = cargoGrids.pack(plan, record, () => 1);
  const first = packed.stops[0];
  assert.strictEqual(first.aboard.length, 8);
  noDigging(packed);
  assert.strictEqual(packed.stops[1].unloaded.length, 4);
  // A pickup later in the run that comes off last gets room kept for it: here a lane
  // of its own, so nothing is ever in its way and nothing has to be moved.
  const later = { lines: plan.lines, steps: [{ load: [0], unload: [] }, { load: [1], unload: [] }, { load: [], unload: [0] }, { load: [], unload: [1] }] };
  const kept = cargoGrids.pack(later, record, () => 1);
  assert.strictEqual(kept.lost, 0);
  noDigging(kept);
  for (const line of [0, 1]) assert.strictEqual(new Set(kept.stops[1].aboard.filter((b) => b.line === line).map((b) => b.x)).size, 1, 'line ' + line + ' in one lane');
});

test('boxes that do not fit are reported, not drawn somewhere wrong', () => {
  const record = { name: 'Tiny', scu: 2, sizes: null, grids: [[0, 0, 0, 1, 1, 2, 0, '', 0]] };
  const plan = { lines: [{ cargo: 'A', qty: 4 }], steps: [{ load: [0], unload: [] }, { load: [], unload: [0] }] };
  const packed = cargoGrids.pack(plan, record, () => 1);
  assert.strictEqual(packed.stops[0].aboard.length, 2);
  assert.strictEqual(packed.stops[0].offGrid.length, 2);
  assert.strictEqual(packed.stops[1].offGrid.length, 0);
});

test('the hold drawing has one shape per box and marks the exit', () => {
  const record = cargoGrids.findGrid('C2 Hercules Starlifter', cargoGridData);
  const plan = { lines: [{ cargo: 'A', qty: 6 }], steps: [{ load: [0], unload: [] }, { load: [], unload: [0] }] };
  const packed = cargoGrids.pack(plan, record, () => 2);
  const svg = holdView.holdSVG(packed.grids, packed.stops[0], { colourOf: () => '#f7b41b' });
  assert.strictEqual((svg.match(/class="hv-box hv-new"/g) || []).length, 3);
  assert.ok(svg.includes('hv-exit'));
  const after = holdView.holdSVG(packed.grids, packed.stops[1], { colourOf: () => '#f7b41b' });
  assert.strictEqual((after.match(/class="hv-gone"/g) || []).length, 3);
  assert.strictEqual(holdView.shade('#ffffff', 0.5), '#808080');
});

test('the route map draws a panel per system and names the jump between them', () => {
  const locs = [
    { id: 's1', name: 'Nyx', type: 'Star', system: 'nyx', x: 0, y: 0, z: 0 },
    { id: 'p1', name: 'Nyx I', type: 'Planet', system: 'nyx', x: 5e9, y: 0, z: 0 },
    { id: 'a', name: 'Levski', type: 'Manmade', system: 'nyx', x: -9e9, y: -11e9, z: 0 },
    { id: 'j1', name: 'Nyx - Pyro Jump Point', type: 'Anomaly', system: 'nyx', x: 20e9, y: 20e9, z: 0 },
    { id: 's2', name: 'Pyro', type: 'Star', system: 'pyro', x: 0, y: 0, z: 0 },
    { id: 'j2', name: 'Pyro - Nyx Jump Point', type: 'Anomaly', system: 'pyro', x: 1e9, y: 1e9, z: 0 },
    { id: 'j3', name: 'Pyro-Stanton Jump Point', type: 'Anomaly', system: 'pyro', x: 2e9, y: 2e9, z: 0 },
    { id: 's3', name: 'Stanton', type: 'Star', system: 'stanton', x: 0, y: 0, z: 0 },
    { id: 'p3', name: 'Crusader', type: 'Planet', system: 'stanton', x: -19e9, y: -2.6e9, z: 0 },
    { id: 'o', name: 'Orison', type: 'LandingZone', system: 'stanton', x: -19.01e9, y: -2.61e9, z: 0 },
    { id: 'g', name: 'Seraphim Station', type: 'Manmade', system: 'stanton', x: -18.99e9, y: -2.6e9, z: 0 },
    { id: 'j4', name: 'Stanton-Pyro Jump Point', type: 'Anomaly', system: 'stanton', x: 3e9, y: 3e9, z: 0 },
  ];
  const jumps = [{ entryID: 'j1', exitID: 'j2' }, { entryID: 'j3', exitID: 'j4' }];
  const byID = (id) => locs.find((l) => l.id === id);
  const stops = [['Start', 'a', {}], ['1', 'o', { pick: true }], ['2', 'g', { pick: true, drop: true }]].map(([label, id, role]) => Object.assign({ label, name: byID(id).name, loc: byID(id) }, role));
  const maps = routeMap.routeMaps(stops, locs, jumps, {});
  // Nyx, then Pyro flown through on the way, then Stanton.
  assert.deepStrictEqual(maps.systems, ['nyx', 'pyro', 'stanton']);
  assert.ok(maps.svg[0].includes('To Pyro, then Stanton'));
  assert.ok(maps.svg[1].includes('Passing through') && maps.svg[1].includes('From Nyx') && maps.svg[1].includes('To Stanton'));
  assert.ok(maps.svg[2].includes('From Pyro'));
  assert.ok(maps.svg[2].includes('rm-pick-stop') && maps.svg[2].includes('rm-both-stop'));
  // Numbers only: no names drawn on the map.
  assert.ok(!routeMap.routeMaps(stops, locs, jumps, { numbersOnly: true }).svg[2].includes('class="rm-name"'));
  assert.strictEqual(routeMap.homePlanet(byID('o'), [byID('p3')]).name, 'Crusader');
  assert.strictEqual(routeMap.homePlanet(byID('a'), [byID('p1')]), null);
});

test('short hops are shown in kilometres, not as 0 Gm', () => {
  assert.strictEqual(scoring.formatDistance(81e6), '81,000 km');
  assert.strictEqual(scoring.formatDistance(4.26e9), '4.3 Gm');
});

test('a small load sits by the exit, not at the far end of an empty hold', () => {
  // A long grid, 2 wide, 1 high, 10 long, exit at the +z end.
  const record = { name: 'Long', scu: 20, sizes: null, grids: [[0, 0, 0, 2, 1, 10, 0, 'z', 1]] };
  const plan = { lines: [{ cargo: 'Late', qty: 2 }, { cargo: 'Early', qty: 2 }], steps: [{ load: [0, 1], unload: [] }, { load: [], unload: [1] }, { load: [], unload: [0] }] };
  const boxes = cargoGrids.pack(plan, record, () => 1).stops[0].aboard;
  // Two jobs with an empty cell between them: all four boxes in the last four of ten rows.
  assert.ok(boxes.every((b) => b.z >= 6), 'all four boxes near the exit');
  noDigging(cargoGrids.pack(plan, record, () => 1));
});

test('the load order puts what comes off last on first, and shares a step for the same drop-off', () => {
  const record = { name: 'Bay', scu: 32, sizes: null, grids: [[0, 0, 0, 2, 2, 8, 0, 'z', -1]] };
  const plan = { lines: [{ cargo: 'A', qty: 4 }, { cargo: 'B', qty: 4 }, { cargo: 'C', qty: 4 }],
    steps: [{ load: [0, 1, 2], unload: [] }, { load: [], unload: [0] }, { load: [], unload: [1, 2] }] };
  const packed = cargoGrids.pack(plan, record, () => 2);
  noDigging(packed);
  const groups = cargoGrids.groupsOf(packed.stops[0].loadOrder);
  assert.deepStrictEqual(groups.map((g) => [g.line, g.n]).sort(), [[0, 2], [1, 1], [2, 1]]);
});

test('a near-full C2 run with mid-route pickups loads with nothing in the way', () => {
  // Five jobs, five stops, peak 616 of 696 SCU (the test run of 1 Dec 2026).
  const jobs = [[240, 16, 0, 4], [160, 8, 0, 2], [120, 4, 1, 3], [96, 16, 1, 4], [64, 8, 2, 4]];
  const steps = Array.from({ length: 5 }, () => ({ load: [], unload: [] }));
  const lines = jobs.map(([qty, box, from, to], i) => { steps[from].load.push(i); steps[to].unload.push(i); return { qty, box, cargo: 'c' + i }; });
  const record = cargoGrids.findGrid('C2 Hercules Starlifter', cargoGridData);
  const packed = cargoGrids.pack({ lines, steps }, record, (i) => lines[i].box);
  assert.strictEqual(packed.lost, 0);
  noDigging(packed);
  assert.strictEqual(cargoGrids.unplaced({ lines, steps }, record, (i) => lines[i].box), 0);
});

test('Nyx and Stanton are joined directly, even when the downloaded jump list misses it', () => {
  const locs = [
    { id: 'n', name: 'Nyx - Castra Jump Point', system: 'nyx', x: 1e9, y: 0, z: 0 },
    { id: 'p1', name: 'Nyx - Pyro Jump Point', system: 'nyx', x: 0, y: 1e9, z: 0 },
    { id: 's', name: 'Stanton - Magnus Jump Point', system: 'stanton', x: 2e9, y: 0, z: 0 },
  ];
  const fromDownload = [{ entryID: 'p1', exitID: 'x', entrySystem: 'nyx', exitSystem: 'pyro' }];
  const all = locations.withKnownJumps(fromDownload, locs);
  assert.strictEqual(all.length, 2);
  assert.deepStrictEqual([all[1].entryID, all[1].exitID], ['n', 's']);
  // Not added twice when the download already has it.
  assert.strictEqual(locations.withKnownJumps(all, locs).length, 2);
  // The legend says where the Castra-named gate goes.
  assert.strictEqual(routeMap.areaOf(locs[0], locs, all), 'Jump point to Stanton');
});

test('jobs are kept apart by an empty cell when there is room, and the gap goes when there is not', () => {
  const record = { name: 'Bay', scu: 40, sizes: null, grids: [[0, 0, 0, 4, 1, 10, 0, 'z', 1]] };
  const plan = { lines: [{ cargo: 'A', qty: 6, contractID: 'one' }, { cargo: 'B', qty: 6, contractID: 'two' }, { cargo: 'C', qty: 4, contractID: 'two' }],
    steps: [{ load: [0, 1, 2], unload: [] }, { load: [], unload: [0] }, { load: [], unload: [1, 2] }] };
  const roomy = cargoGrids.pack(plan, record, () => 1);
  noDigging(roomy);
  assert.strictEqual(roomy.gaps, true);
  assert.deepStrictEqual(roomy.stops[0].touching, []);
  // Two loads of the same job may touch; it is one job.
  // Full hold: no room for a gap, so it is dropped and the touch is reported.
  const full = { lines: [{ cargo: 'A', qty: 20, contractID: 'one' }, { cargo: 'B', qty: 20, contractID: 'two' }], steps: [{ load: [0, 1], unload: [] }, { load: [], unload: [0] }, { load: [], unload: [1] }] };
  const tight = cargoGrids.pack(full, record, () => 1);
  assert.strictEqual(tight.lost, 0);
  assert.strictEqual(tight.gaps, false);
  assert.deepStrictEqual(tight.stops[0].touching, [['one', 'two']]);
});

test('cargo that comes off first sits at the ramp, even in a lane of its own', () => {
  // A bay 6 wide, 1 high, 9 long, ramp at the low z end. Two jobs: one stays to the end, one comes off at the next stop.
  const record = { name: 'Bay', scu: 54, sizes: null, grids: [[0, 0, 0, 6, 1, 9, 0, 'z', -1]] };
  const plan = { lines: [{ cargo: 'Long', qty: 8, contractID: 'L' }, { cargo: 'Soon', qty: 3, contractID: 'S' }],
    steps: [{ load: [0], unload: [] }, { load: [1], unload: [] }, { load: [], unload: [1] }, { load: [], unload: [0] }] };
  const packed = cargoGrids.pack(plan, record, () => 1);
  noDigging(packed);
  const soon = packed.stops[1].aboard.filter((b) => b.line === 1);
  assert.strictEqual(Math.min(...soon.map((b) => b.z)), 0, 'the first box off is right at the ramp');
  assert.deepStrictEqual(packed.stops[1].touching, []);
});

test('Hull bays sit on a frame round the spine: stacked outwards, reached from outside, no ramp', () => {
  const record = cargoGrids.findGrid('MISC Hull C', cargoGridData);
  assert.strictEqual(record.outside, true);
  const grids = cargoGrids.makeGrids(record);
  // Down points at the spine: the bay below it hangs down, the side bays point outwards.
  assert.deepStrictEqual(grids.slice(0, 4).map((g) => g.floor), ['y+', 'x+', 'x-', 'y-']);
  assert.ok(grids.every((g) => g.exit === 'outside' && !g.known));
  // A side bay 6 deep outwards from the spine, 8 along it.
  assert.deepStrictEqual([grids[1].w, grids[1].h, grids[1].l], [8, 6, 12]);
  // Turned back into the ship: the layer against the spine is next to it.
  assert.deepStrictEqual(grids[1].toShip({ x: 0, y: 0, z: 0, w: 1, h: 1, l: 1 }), { x: 5, y: 0, z: 0, w: 1, h: 1, l: 1 });
  assert.deepStrictEqual(grids[0].toShip({ x: 0, y: 0, z: 0, w: 1, h: 1, l: 1 }).y, 11);
  // A load that stays to the end sits against the spine, and what comes off sooner is outside it.
  const plan = { lines: [{ cargo: 'Long', qty: 96, contractID: 'L' }, { cargo: 'Soon', qty: 24, contractID: 'L' }],
    steps: [{ load: [0, 1], unload: [] }, { load: [], unload: [1] }, { load: [], unload: [0] }] };
  const packed = cargoGrids.pack(plan, record, () => 2);
  assert.strictEqual(packed.lost, 0);
  const stay = packed.stops[0].aboard.filter((b) => b.line === 0);
  const soon = packed.stops[0].aboard.filter((b) => b.line === 1);
  for (const s of soon) for (const b of stay) {
    if (s.grid !== b.grid) continue;
    const overX = s.x < b.x + b.w && b.x < s.x + s.w, overZ = s.z < b.z + b.l && b.z < s.z + s.l;
    assert.ok(!(overX && overZ && b.y >= s.y + s.h), 'nothing staying sits outside a box that comes off sooner');
  }
  assert.deepStrictEqual(packed.stops[0].exits, ['outside']);
  // Hull A and B: the same frame.
  assert.ok(cargoGrids.makeGrids(cargoGrids.findGrid('MISC Hull A', cargoGridData)).every((g) => g.top));
});

test('Starfarer side bays open onto the centre bay, so all its cargo goes out by the tail', () => {
  const record = cargoGrids.findGrid('MISC Starfarer', cargoGridData);
  const grids = cargoGrids.makeGrids(record);
  assert.deepStrictEqual(grids.map((g) => g.exit), ['tail', 'tail', 'tail', 'tail', 'tail']);
  assert.ok(grids.slice(1).every((g) => g.via === grids[0]));
  // Only the side bay (one bay 2 x 2 x 2 plus a 2 x 1 x 1 way into a 2 x 1 x 3 centre): a box in it
  // that comes off last keeps the way across the centre clear when it moves.
  const small = { name: 'Two bays', scu: 14, sizes: null, grids: [[0, 0, 0, 2, 1, 3, 0, 'z', 1], [-3, 0, 0, 2, 1, 2, 0, 'x', 1]] };
  const g2 = cargoGrids.makeGrids(small);
  assert.strictEqual(g2[1].via, g2[0]);
  const plan = { lines: [{ cargo: 'Side', qty: 6, contractID: 'S' }, { cargo: 'Mid', qty: 2, contractID: 'M' }],
    steps: [{ load: [0], unload: [] }, { load: [1], unload: [] }, { load: [], unload: [1] }, { load: [], unload: [0] }] };
  // 8 SCU in 10 cells: the side bay has to be used.
  const packed = cargoGrids.pack(plan, small, () => 1);
  assert.strictEqual(packed.lost, 0);
  assert.ok(packed.stops[1].aboard.some((b) => b.gridRef.via), 'the side bay is used');
  for (const st of packed.stops) {
    for (const b of st.aboard.filter((x) => x.gridRef.via)) {
      for (const o of st.aboard.filter((x) => x.gridRef === b.gridRef.via)) {
        const across = (b.path || []).some((p) => o.x < p[1] && p[0] < o.x + o.w && o.z < p[5] && p[4] < o.z + o.l);
        const moving = [b.loadedAt, b.leavesAt].some((t) => o.loadedAt < t && t < o.leavesAt);
        assert.ok(!(across && moving), 'nothing in the centre is across the way out of a side box when it moves');
      }
    }
  }
});

test('Packing uses the real crates when they are known', () => {
  const record = cargoGrids.findGrid('C2 Hercules Starlifter', cargoGridData);
  const plan = { lines: [{ cargo: 'Organics', qty: 27, contractID: 'L' }], steps: [{ load: [0], unload: [] }, { load: [], unload: [0] }] };
  const packed = cargoGrids.pack(plan, record, () => new Array(12).fill(2).concat([1, 1, 1]));
  const sizes = packed.stops[0].aboard.map((b) => b.size).sort((a, b) => b - a);
  assert.deepStrictEqual(sizes, new Array(12).fill(2).concat([1, 1, 1]));
});

test('A long title the game cuts short still counts as the accepted contract', () => {
  const gl = require('../src/core/gamelog.js');
  assert.strictEqual(gl.titleOnScreen([], 'Rookie Hauler Needed for Large Shipment', 'Rookie Hauler Needed for Large Shi'), true);
  assert.strictEqual(gl.titleOnScreen([], 'Ling Family Rookie Cargo Haul - Small Scale', 'Ling Family Rookie Cargo Haul - Småus'), true);
  assert.strictEqual(gl.titleOnScreen([], 'Ling Family Rookie Cargo Haul - Medium Scale', 'Ling Family Rookie Cargo Haul - Sm'), false);
  assert.strictEqual(gl.titleOnScreen([], 'Ling Family Rookie Cargo Haul - Small Scale', 'Ling Family Rookie'), false);
});

test('A title read in broken pieces still counts, but only for its own contract', () => {
  const gl = require('../src/core/gamelog.js');
  const lines = [{ text: 'Rookie H', x: 0.430, y: 0.201, w: 0.03, h: 0.015 }, { text: 'eeded for Direct Bulk Shipment', x: 0.477, y: 0.2015, w: 0.09, h: 0.015 }];
  assert.strictEqual(gl.titleOnScreen(lines, 'Rookie Hauler Needed for Direct Bulk Shipment', 'eeded for Direct Bulk Shipment'), true);
  assert.strictEqual(gl.titleOnScreen(lines, 'Rookie Hauler Needed for Large Shipment', 'eeded for Direct Bulk Shipment'), false);
  assert.strictEqual(gl.titleOnScreen(lines, 'Rookie Hauler Needed for Medium Shipment', 'eeded for Direct Bulk Shipment'), false);
  assert.strictEqual(gl.titleOnScreen([], 'Ling Family Rookie Cargo Haul - Medium Scale', 'Ling Family Rookie Cargo Haul - Small'), false);
});

test('A short code misread by one look-alike letter still finds the place: HOMS-Thedus', () => {
  const locs = [
    { id: 'H0', name: 'Hurston', type: 'Planet', system: 'stanton', x: 0, y: 0, z: 0 },
    { id: 'H1', name: 'HDMS-Thedus', type: 'Outpost', system: 'stanton', parentID: 'H0', x: 0, y: 0, z: 0 },
    { id: 'H2', name: 'HDMS-Edmond', type: 'Outpost', system: 'stanton', parentID: 'H0', x: 0, y: 0, z: 0 },
  ];
  const name = (t) => { const m = locations.matchLocation(t, locs); return m ? m.location.name : null; };
  assert.strictEqual(name('Freight elevator at HOMS-Thedus on Hurston'), 'HDMS-Thedus');
  assert.strictEqual(name('HOMS-Thedus'), 'HDMS-Thedus');
  assert.strictEqual(name('HUMS-Thedus on Hurston') === 'HDMS-Edmond', false);
});

test('A spaceport named alone is its city: Teasa Spaceport is Lorville', () => {
  const L = require('../src/core/locations.js');
  const places = [
    { id: 'hu', name: 'Hurston', type: 'Planet', system: 'Stanton', parentID: null },
    { id: 'lv', name: 'Lorville', type: 'LandingZone', system: 'Stanton', parentID: 'hu' },
    { id: 'cr', name: 'Crusader', type: 'Planet', system: 'Stanton', parentID: null },
    { id: 'or', name: 'Orison', type: 'LandingZone', system: 'Stanton', parentID: 'cr' },
    { id: 'ar', name: 'ArcCorp', type: 'Planet', system: 'Stanton', parentID: null },
    { id: 'a18', name: 'Area18', type: 'LandingZone', system: 'Stanton', parentID: 'ar' },
  ];
  const name = (t) => { const m = L.matchLocation(t, places); return m ? m.location.name : null; };
  assert.strictEqual(name('Teasa Spaceport'), 'Lorville');
  assert.strictEqual(name('Collect from Teasa Spaceport'), 'Lorville');
  assert.strictEqual(name('August Dunlow Spaceport'), 'Orison');
  assert.strictEqual(name('Riker Memorial Spaceport'), 'Area18');
});

test('Trade: the best run fits the budget, the hold and the stock, one per commodity', () => {
  const T = require('../src/core/trade.js');
  const now = 1800000000;
  const prices = T.trimPrices([
    { id_commodity: 1, id_terminal: 10, commodity_name: 'Agricium', price_buy: 2500, scu_buy: 40, container_sizes: '1,2,4', date_modified: now - 600 },
    { id_commodity: 1, id_terminal: 20, commodity_name: 'Agricium', price_sell: 2800, scu_sell: 500, date_modified: now - 600 },
    { id_commodity: 1, id_terminal: 30, commodity_name: 'Agricium', price_sell: 2900, scu_sell: 500, date_modified: now - 600 },
    { id_commodity: 2, id_terminal: 10, commodity_name: 'Waste', price_buy: 10, scu_buy: 1000, container_sizes: '32', date_modified: now - 600 },
    { id_commodity: 2, id_terminal: 20, commodity_name: 'Waste', price_sell: 15, scu_sell: 1000, date_modified: now - 600 },
  ]);
  const terminals = T.trimTerminals([
    { id: 10, name: 'TDD A', type: 'commodity', star_system_name: 'Stanton', space_station_name: 'Station A', is_available: 1, is_available_live: 1 },
    { id: 20, name: 'TDD B', type: 'commodity', star_system_name: 'Stanton', space_station_name: 'Station B', is_available: 1, is_available_live: 1 },
    { id: 30, name: 'TDD C', type: 'commodity', star_system_name: 'Pyro', space_station_name: 'Station C', is_available: 1, is_available_live: 1 },
  ]);
  const locs = { 'Station A': { id: 'A', system: 'stanton' }, 'Station B': { id: 'B', system: 'stanton' }, 'Station C': { id: 'C', system: 'pyro' } };
  const places = T.placeTerminals(terminals, (text) => locs[Object.keys(locs).find((k) => text.startsWith(k))] || null);
  assert.strictEqual(places.size, 3);
  const minutes = (a, b) => (a === b ? 0 : 10);
  const run = (opts, extra) => T.bestRuns(Object.assign({ offers: T.offers(prices, terminals, places, Object.assign({ now }, opts)), budget: 50000, cargo: 32, fromID: 'A', minutes, stopMinutes: 5, sortBy: 'profit' }, extra));
  // Budget 50,000 buys 20 SCU of Agricium; Pyro pays 100 more a unit.
  let best = run({})[0];
  assert.deepStrictEqual([best.commodity, best.units, best.sell.loc.id, best.profit], ['Agricium', 20, 'C', 8000]);
  // Avoiding lawless systems, the sale goes to Station B.
  best = run({ avoidLawless: true })[0];
  assert.deepStrictEqual([best.sell.loc.id, best.profit], ['B', 6000]);
  // A ship whose largest box is 4 SCU cannot take Waste sold only in 32 SCU boxes.
  assert.ok(!run({}, { maxBox: 4 }).some((r) => r.commodity === 'Waste'));
  assert.ok(run({}, { maxBox: 32 }).some((r) => r.commodity === 'Waste'));
  // Stock limits it: only 40 SCU of Agricium for sale.
  assert.strictEqual(run({}, { budget: 1e9, cargo: 100 })[0].units, 40);
  assert.strictEqual(T.ageText(now - 7200, now), '2 h ago');
});

test('Trade chains: each hop buys where the last sold, and the money grows', () => {
  const T = require('../src/core/trade.js');
  const now = 1800000000;
  const row = (c, t, buy, sell) => ({ id_commodity: c.length, id_terminal: t, commodity_name: c, price_buy: buy || 0, price_sell: sell || 0, scu_buy: 1000, scu_sell: 1000, date_modified: now });
  const prices = T.trimPrices([row('Gold', 1, 100), row('Gold', 2, 0, 150), row('Ice', 2, 50), row('Ice', 3, 0, 90), row('Gold', 3, 0, 120)]);
  const terminals = T.trimTerminals([1, 2, 3].map((id) => ({ id, name: 'T' + id, type: 'commodity', star_system_name: 'Stanton', space_station_name: 'S' + id, is_available: 1, is_available_live: 1 })));
  const places = T.placeTerminals(terminals, (text) => ({ id: text.slice(0, 2), system: 'stanton' }));
  const offers = T.offers(prices, terminals, places, { now });
  const chains = T.bestChains({ offers, budget: 10000, cargo: 1000, fromID: 'S1', minutes: (a, b) => (a === b ? 0 : 10), stopMinutes: 5, sortBy: 'profit' });
  const best = chains[0];
  // 10,000 buys 100 Gold at S1, sold at S2 for 15,000; that 15,000 buys 300 Ice at S2, sold at S3.
  assert.deepStrictEqual(best.hops.map((h) => [h.commodity, h.buy.loc.id, h.sell.loc.id, h.units]), [['Gold', 'S1', 'S2', 100], ['Ice', 'S2', 'S3', 300]]);
  assert.strictEqual(best.profit, 5000 + 12000);
  // From S1: 0 to reach, then each hop a 10 minute leg and a stop at every place = 5 + 10 + 5 + 10 + 5.
  assert.strictEqual(best.minutes, 35);
});

test('Trade "Here": only runs and chains that buy where you are', () => {
  const T = require('../src/core/trade.js');
  const now = 1800000000;
  const row = (c, t, buy, sell) => ({ id_commodity: c.length, id_terminal: t, commodity_name: c, price_buy: buy || 0, price_sell: sell || 0, scu_buy: 1000, scu_sell: 1000, date_modified: now });
  const prices = T.trimPrices([row('Gold', 1, 100), row('Gold', 2, 0, 500), row('Ice', 3, 50), row('Ice', 2, 0, 90)]);
  const terminals = T.trimTerminals([1, 2, 3].map((id) => ({ id, name: 'T' + id, type: 'commodity', star_system_name: 'Stanton', space_station_name: 'S' + id, is_available: 1, is_available_live: 1 })));
  const places = T.placeTerminals(terminals, (text) => ({ id: text.slice(0, 2), system: 'stanton' }));
  const input = { offers: T.offers(prices, terminals, places, { now }), budget: 1000, cargo: 100, fromID: 'S3', minutes: (a, b) => (a === b ? 0 : 10), stopMinutes: 5, sortBy: 'profit' };
  assert.strictEqual(T.bestRuns(input)[0].commodity, 'Gold'); // Gold pays more, but is sold at S1
  const here = T.bestRuns(Object.assign({}, input, { startAt: 'S3' }));
  assert.deepStrictEqual(here.map((r) => r.buy.loc.id), ['S3']);
});

test('Trade boxes: biggest size the ship takes, and loading time counts', () => {
  const T = require('../src/core/trade.js');
  assert.deepStrictEqual(T.boxesFor(100, [1, 2, 4, 8, 16, 32], 16), { size: 16, count: 7 });
  assert.deepStrictEqual(T.boxesFor(100, [1, 2], 32), { size: 2, count: 50 });
  assert.deepStrictEqual(T.boxesFor(64, [], 32), { size: 32, count: 2 });
  const now = 1800000000;
  const row = (c, t, buy, sell, sizes) => ({ id_commodity: c.length, id_terminal: t, commodity_name: c, price_buy: buy || 0, price_sell: sell || 0, scu_buy: 1000, scu_sell: 1000, container_sizes: sizes || '', date_modified: now });
  const prices = T.trimPrices([row('Tiny', 1, 10, 0, '1'), row('Tiny', 2, 0, 21), row('Big', 1, 10, 0, '32'), row('Big', 2, 0, 20)]);
  const terminals = T.trimTerminals([1, 2].map((id) => ({ id, name: 'T' + id, type: 'commodity', star_system_name: 'Stanton', space_station_name: 'S' + id, is_available: 1, is_available_live: 1 })));
  const places = T.placeTerminals(terminals, (text) => ({ id: text.slice(0, 2), system: 'stanton' }));
  const base = { offers: T.offers(prices, terminals, places, { now }), budget: 1e6, cargo: 320, maxBox: 32, fromID: 'S1', minutes: (a, b) => (a === b ? 0 : 10), stopMinutes: 5, sortBy: 'rate' };
  // Without handling time Tiny pays a little more; 320 one-SCU boxes at 12 s each sinks it.
  assert.strictEqual(T.bestRuns(base)[0].commodity, 'Tiny');
  assert.strictEqual(T.bestRuns(Object.assign({}, base, { boxSeconds: 12 }))[0].commodity, 'Big');
  assert.strictEqual(T.bestRuns(Object.assign({}, base, { sortBy: 'boxes' }))[0].commodity, 'Big');
});

test('Game.log: an outpost code finds its full name (Cantwell, Kaltag)', () => {
  const gl = require('../src/core/gamelog.js'); const lc = require('../src/core/locations.js');
  const list = [
    { id: 'a', name: 'Rayari Cantwell Research Outpost', type: 'Outpost', system: 'stanton' },
    { id: 'b', name: 'Rayari Kaltag Research Outpost', type: 'Outpost', system: 'stanton' },
    { id: 'c', name: 'Port Tressler', type: 'Manmade', system: 'stanton' },
  ];
  assert.strictEqual(gl.matchPlace(gl.placeFromCode('Stanton4b_RayariHydro_Cantwell'), list, lc).id, 'a');
  assert.strictEqual(gl.matchPlace(gl.placeFromCode('Stanton4a_RayariHydro_Kaltag'), list, lc).id, 'b');
});

test('Trade: fill the hold stacks goods from here to one stop, within money and space', () => {
  const tr = require('../src/core/trade.js');
  const A = { id: 'A' }, B = { id: 'B' }, C = { id: 'C' };
  const e = (loc, price, scu) => ({ loc, price, scu, sizes: [1, 8, 16, 32], system: 'stanton' });
  const offers = new Map([
    ['Quartz', { name: 'Quartz', buys: [e(A, 1000, 103)], sells: [e(B, 1500, 0)] }],
    ['Iron', { name: 'Iron', buys: [e(A, 200, 0)], sells: [e(B, 300, 0), e(C, 350, 0)] }],
    ['Gold', { name: 'Gold', buys: [e(A, 5000, 0)], sells: [e(C, 5200, 0)] }],
  ]);
  const got = tr.stackRuns({ offers, budget: 1000000, cargo: 640, maxBox: 32, startAt: 'A', minutes: () => 5, stopMinutes: 8, boxSeconds: 0, sortBy: 'profit' });
  assert.strictEqual(got.length, 1); // at C one good fills the money or the hold alone, so no stack
  const toB = got.find((g) => g.sell.loc.id === 'B');
  assert.deepStrictEqual(toB.goods.map((g) => [g.commodity, g.units]), [['Quartz', 103], ['Iron', 537]]);
  assert.strictEqual(toB.profit, 103 * 500 + 537 * 100);
  assert.ok(toB.cost <= 1000000 && toB.units <= 640);
});

test('Game.log: a Pyro cargo hauling contract counts as delivery work, with or without its generator', () => {
  const gl = require('../src/core/gamelog.js');
  const contract = 'RedWind_Pyro_SupplyGrade_RegionB_HH_StationToTradepost_Carbon_CargoHauling_AtoB';
  assert.strictEqual(gl.isDeliveryJob({ contract }), true);
  assert.strictEqual(gl.isDeliveryJob({ contract, generator: 'RedWind_Hauling' }), true);
});

test('commodities list keeps the three cheapest buys and three best sells, one per place', () => {
  const tr = require('../src/core/trade.js');
  const L = (id) => ({ id, name: id });
  const offers = new Map([['q', { name: 'Quartz',
    buys: [{ loc: L('a'), price: 5 }, { loc: L('b'), price: 3 }, { loc: L('b'), price: 4 }, { loc: L('c'), price: 9 }, { loc: L('d'), price: 7 }],
    sells: [{ loc: L('x'), price: 10 }, { loc: L('y'), price: 14 }, { loc: L('z'), price: 12 }, { loc: L('w'), price: 11 }] }]]);
  const o = tr.overview(offers)[0];
  assert.deepStrictEqual(o.buys.map((e) => e.loc.id + e.price), ['b3', 'a5', 'd7']);
  assert.deepStrictEqual(o.sells.map((e) => e.loc.id + e.price), ['y14', 'z12', 'w11']);
  assert.strictEqual(o.margin, 11);
});

test('Pyro rest stops in the log: orbit stations by planet number, L points by the station parked there', () => {
  const gl = require('../src/core/gamelog.js');
  const locs = require('../src/core/locations.js');
  const list = [
    { id: 'ruin', name: 'Ruin Station', type: 'Manmade', system: 'pyro', x: 0, y: 0, z: 0 },
    { id: 'l4', name: 'PYR6 L4', type: 'Asteroid', system: 'pyro', x: 5e10, y: 0, z: 0 },
    { id: 'dd', name: 'Dudley & Daughters', type: 'Manmade_VisibleOnInteraction', system: 'pyro', x: 5e10 + 3e7, y: 0, z: 0 },
    { id: 'l1', name: 'PYR6 L1', type: 'Asteroid', system: 'pyro', x: 3e9, y: 0, z: 0 },
  ];
  const at = (code) => { const m = gl.matchPlace(gl.placeFromCode(code), list, locs); return m ? m.id : null; };
  assert.strictEqual(at('RR_P6_LEO'), 'ruin');
  assert.strictEqual(at('RR_P6_L4'), 'dd');
  assert.strictEqual(at('RR_P6_L1'), null); // no station there
  assert.strictEqual(at('RR_P6_L2'), null); // point not in the list
});

test('refine: where to take ore, with what buying it would make when a terminal sells it', () => {
  const tr = require('../src/core/trade.js');
  const L = (id) => ({ id, name: id, system: 'stanton' });
  const offers = new Map([
    ['Borase (Ore)', { name: 'Borase (Ore)', buys: [{ loc: L('mine'), price: 5500, scu: 0, sizes: [] }, { loc: L('dear'), price: 9000, scu: 0, sizes: [] }], sells: [] }],
    ['Borase', { name: 'Borase', buys: [], sells: [{ loc: L('l1'), price: 31500, scu: 0 }, { loc: L('far'), price: 20000, scu: 0 }] }],
    ['Gold', { name: 'Gold', buys: [], sells: [{ loc: L('l1'), price: 6000, scu: 0 }] }],
    ['Quartz', { name: 'Quartz', buys: [{ loc: L('mine'), price: 3000, scu: 0, sizes: [] }], sells: [{ loc: L('l1'), price: 4000, scu: 0 }] }],
  ]);
  const yields = [{ name: 'Borase', loc: L('l5'), value: 9 }, { name: 'Borase', loc: L('l1'), value: 1 }, { name: 'Gold (Raw)', loc: L('l5'), value: -2 }, { name: 'Unsold', loc: L('l5'), value: 5 }];
  const input = { offers, yields, budget: 660000, cargo: 696, minutes: (a, b) => (a === b ? 0 : 10), stopMinutes: 8, fromID: 'mine' };
  assert.strictEqual(tr.refinedName('Borase (Ore)'), 'Borase');
  assert.strictEqual(tr.refinedName('Quartz'), null);
  const blank = tr.refineOptions(input);
  assert.deepStrictEqual(blank.map((r) => r.metal), ['Borase', 'Gold']); // no yield figure for Quartz, nobody buys Unsold
  assert.strictEqual(blank[0].refinery.loc.id, 'l5'); // the bigger bonus pays more per SCU
  assert.strictEqual(blank[0].sell.loc.id, 'l1');
  assert.strictEqual(blank[0].perScu, null);
  assert.strictEqual(blank[0].minutes, 10 + 10 + 16);
  assert.strictEqual(blank[0].buy.offer.loc.id, 'mine'); // the cheaper of the two sellers
  assert.strictEqual(blank[0].buy.profit, null);
  assert.strictEqual(Math.ceil(blank[0].buy.breakEven), 17);
  assert.strictEqual(blank[1].buy, null); // gold ore is not for sale
  assert.strictEqual(blank[1].refinery.bonus, -2);
  const typed = tr.refineOptions(Object.assign({ yieldPct: 44.4 }, input))[0];
  assert.strictEqual(typed.buy.units, 120);
  assert.strictEqual(typed.buy.out, 58); // 120 x 44.4% x 1.09
  assert.strictEqual(typed.buy.profit, 58 * 31500 - 660000);
  assert.strictEqual(Math.round(typed.perScu), Math.round(0.444 * 1.09 * 31500));
  assert.deepStrictEqual(tr.trimYields([{ commodity_name: 'Borase', star_system_name: 'Stanton', space_station_name: 'MIC-L5', value: 9 }, { commodity_name: '', value: 3 }]), [{ name: 'Borase', system: 'stanton', place: 'MIC-L5', moon: '', planet: '', value: 9 }]);
});

test('Alpha 5.0 objective wording: "Deliver Carbon to <place>: 0/290 SCU", read on Casey\'s PC on 20 Dec', () => {
  const lines = [{"text": "Reward", "x": 0.592, "y": 0.179, "w": 0.015, "h": 0.012}, {"text": "PRIMARY OBJECTIVES", "x": 0.572, "y": 0.29, "w": 0.069, "h": 0.017}, {"text": "\u00c4 301.250", "x": 0.685, "y": 0.179, "w": 0.021, "h": 0.014}, {"text": "Junior Hauler Needed for Direct Medium", "x": 0.427, "y": 0.193, "w": 0.122, "h": 0.025}, {"text": "Shipment", "x": 0.428, "y": 0.225, "w": 0.029, "h": 0.031}, {"text": "DETAILS", "x": 0.428, "y": 0.29, "w": 0.026, "h": 0.016}, {"text": "that can handle containers up to 8 SCU in size.", "x": 0.428, "y": 0.437, "w": 0.081, "h": 0.014}, {"text": "O Deliver Carbon to The Golden Riviera on Pyro Ill: 0/290", "x": 0.572, "y": 0.327, "w": 0.12, "h": 0.016}, {"text": "SCU", "x": 0.578, "y": 0.345, "w": 0.008, "h": 0.013}, {"text": "O Collect Carbon from Checkmate.", "x": 0.579, "y": 0.371, "w": 0.073, "h": 0.013}];
  const d = parser.parse(lines);
  assert.strictEqual(d.lines.length, 1);
  assert.strictEqual(d.lines[0].cargo, 'Carbon');
  assert.strictEqual(d.lines[0].qty, 290);
  assert.strictEqual(d.lines[0].to, 'The Golden Riviera on Pyro Ill');
  assert.strictEqual(d.lines[0].from, 'Checkmate.');
  // The older wording still reads.
  const old = parser.parse(lines.map((l) => (/Deliver/.test(l.text) ? Object.assign({}, l, { text: 'O Deliver 0/290 SCU of Carbon to The Golden Riviera on' }) : l.text === 'SCU' ? Object.assign({}, l, { text: 'Pyro Ill.' }) : l)));
  assert.strictEqual(old.lines[0].qty, 290);
  assert.strictEqual(old.lines[0].cargo, 'Carbon');
});

test('radars are kept as components, with a short description', () => {
  const item = { uuid: 'r1', name: 'Abetti', type: 'Radar', sub_type: 'MidRangeRadar', size: 1, grade: 'A', class: 'Civilian', required_tags: [],
    description: { en_EN: 'Item Type: Radar\nManufacturer: WillsOp\nSize: 1\n\nThe Abetti is a mid-range radar. It is quick. It has a third sentence.' },
    radar: { sensitivity: { infrared: 0.8, electromagnetic: 0.8, cross_section: 0.8 }, aim_assist: { distance_max_assignment: 1173 } },
    uex_prices: { purchase: [{ price_buy: 35200, terminal_name: 'Omega New Babbage', starmap_location: { name: 'New Babbage', uuid: 'nb', star_system_name: 'Stanton' } }] } };
  const [r] = loadout.componentCatalogue([item]);
  assert.strictEqual(r.comp.kind, 'radar');
  assert.strictEqual(r.comp.sens, 80);
  assert.strictEqual(r.comp.range, 1173);
  assert.strictEqual(r.price.price, 35200);
  assert.strictEqual(r.description, 'The Abetti is a mid-range radar. It is quick.');
});

test('flight blades fit only the ship whose tag they carry, and nothing is recommended', () => {
  const blade = (uuid, name, tag, scm, price) => ({ uuid, name, type: 'FlightController', size: 1, grade: 'A', required_tags: [tag], flight_controller: { scm_speed: scm, boost_speed_forward: 400, max_speed: 1000, pitch: 30, yaw: 28, roll: 90 },
    uex_prices: { purchase: price ? [{ price_buy: price, terminal_name: 'Shop', starmap_location: { name: 'Orison', uuid: 'o', star_system_name: 'Stanton' } }] : [] } });
  const parts = loadout.componentCatalogue([blade('s', 'Arrow Standard Flight Blade', 'ANVL_Arrow_Blade', 200, 0), blade('p', 'Arrow PHB Flight Blade', 'ANVL_Arrow_Blade', 180, 5000), blade('x', 'Carrack PHB Flight Blade', 'ANVL_Carrack_Blade', 150, 9000)]);
  assert.strictEqual(parts.length, 3);
  // The port as on the live Arrow record: editable, tagged for the ship.
  const lo = loadout.mapLoadout({ name: 'Arrow', mounting_positions: [], ports: [{ port_id: 'loadout.37', editable: true, sizes: { min: 1, max: 1 }, required_tags: ['ANVL_Arrow_Blade'], compatible_types: [{ type: 'FlightController', sub_types: [] }], equipped_item: { uuid: 's', name: 'Arrow Standard Flight Blade', type: 'FlightController', size: 1 } }] });
  assert.strictEqual(lo.mapped, loadout.MAPPED);
  const slot = loadout.slotsOf(lo, { guns: [], missiles: [], components: parts }, { soldOnly: true }).slots.find((s) => s.kind === 'blade');
  assert.strictEqual(slot.open, true);
  assert.deepStrictEqual(slot.candidates.map((p) => p.name), ['Arrow PHB Flight Blade']);
  assert.strictEqual(loadout.goalChoice(slot, 'sustained'), null);
});

test('mining traits say only what differs between the lasers listed', () => {
  const laser = (name, power, extract, mods, slots) => ({ name, mining: { kind: 'laser', power, extract, slots, optimalRange: 30, mods: Object.assign({ resistance: 0, instability: 0, window: 0, chargeRate: 0, inert: -30, shatter: 0, overcharge: 0 }, mods) } });
  const helix = laser('Helix I', 3900, 1850, { resistance: -30, window: -40 }, 2);
  const hof = laser('Hofstede-S1', 2600, 1295, { resistance: -30, instability: 10, window: 60, chargeRate: 20 }, 1);
  const arbor = laser('Arbor MH1', 2340, 1850, { resistance: 25, instability: -35, window: 40 }, 1);
  const all = [helix, hof, arbor];
  assert.deepStrictEqual(loadout.miningTraits(helix, all), ['Most power', 'Pulls ore fastest', 'Softens the rock (-30% resistance)', 'Narrower sweet spot (-40%)', '2 module slots']);
  assert.deepStrictEqual(loadout.miningTraits(hof, all), ['Pulls ore slowest', 'Shakier (+10% instability)', 'Softens the rock (-30% resistance)', 'Wider sweet spot (+60%)', 'Fills faster (+20%)', '1 module slot']);
  assert.deepStrictEqual(loadout.miningTraits(arbor, all), ['Least power', 'Pulls ore fastest', 'Steadier (-35% instability)', 'Rock fights back more (+25% resistance)', 'Wider sweet spot (+40%)', '1 module slot']);
});

test('mining gadgets are kept when sold, and a laser adds up with its always-on modules', () => {
  const gadget = (name, price) => ({ uuid: name, name, type: 'Gadget', sub_type: 'Gadget', size: 2, mining_modifier: { type: 'Passive', item_type: 'Gadget', modifier_map: { optimal_charge_window_size: 50, optimal_charge_rate: 100, cluster_factor: -20 } },
    uex_prices: { purchase: price ? [{ price_buy: price, terminal_name: 'Refinery', starmap_location: { name: 'Pyro Gateway', uuid: 'pg', star_system_name: 'Stanton' } }] : [] } });
  const { gadgets } = loadout.miningCatalogue([], [], [gadget('Okunis', 22088), gadget('Unsold', 0)]);
  assert.deepStrictEqual(gadgets.map((g) => g.name), ['Okunis']);
  assert.deepStrictEqual([gadgets[0].mining.kind, gadgets[0].mining.mods.window, gadgets[0].mining.mods.chargeRate, gadgets[0].mining.mods.cluster], ['gadget', 50, 100, -20]);
  const part = (mods, active) => ({ mining: { active: !!active, mods: Object.assign({ resistance: 0, window: 0 }, mods) } });
  assert.deepStrictEqual(loadout.miningSum(part({ resistance: -30, window: 60 }), [part({ window: 40 }), part({ resistance: -15 }, true)]), { resistance: -30, window: 100 });
});

console.log('\n' + passed + ' passed');
