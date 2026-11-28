// Checker for Citizen Ship. Run with:  node checks/run-checks.js
// Add the slow timed planning checks with:  CHECK_TIMED=1 node checks/run-checks.js
// Reads nothing but this project folder. Changes nothing in the app or its saved data.
//
// What it does: lays each fake contract out like the in-game screen, hands the
// text to the app's own reader (src/core/parser.js), matches places with the
// app's own matcher (locations.js), then plans with the app's own planner and
// scorer. Every result is compared with what the contract actually says.
//
// What it cannot do: run the window, the screenshot text reader, or the code
// in src/app.js that turns a reviewed form into a saved job. The small piece
// of glue below stands in for that and is a simplified copy, not the real thing.
//
// TEST-ONLY data, labelled as such: starmap positions (the reference files have
// names but no positions), the jump link, and ships whose names start "TEST".
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const parser = require(path.join(root, 'src/core/parser.js'));
const locations = require(path.join(root, 'src/core/locations.js'));
const planner = require(path.join(root, 'src/core/planner.js'));
const scoring = require(path.join(root, 'src/core/scoring.js'));
const catalogue = require(path.join(root, 'src/core/catalogue.js'));
const fakes = require('./fake-contracts.js');

// ---- Real names, test positions ------------------------------------------------
let records = [];
for (let i = 1; i <= 6; i++) records = records.concat(JSON.parse(fs.readFileSync(path.join(root, 'reference/locations-page' + i + '.json'), 'utf8')).data);
const hash = (s) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
const LOCS = records.map((l) => ({
  id: l.uuid, name: l.name, type: (l.type && l.type.name) || '', system: l.system || '', parentID: (l.parent && l.parent.uuid) || null,
  x: hash(l.uuid + 'x') * 60e9, y: hash(l.uuid + 'y') * 60e9, z: hash(l.uuid + 'z') * 4e9,
}));
LOCS.push({ id: 'TEST-JP-S', name: 'TEST Jump Point Stanton side', type: 'JumpPoint', system: 'Stanton System', parentID: null, x: 30e9, y: 30e9, z: 0 });
LOCS.push({ id: 'TEST-JP-P', name: 'TEST Jump Point Pyro side', type: 'JumpPoint', system: 'Pyro System', parentID: null, x: 30e9, y: 30e9, z: 0 });
const JUMPS = [{ entryID: 'TEST-JP-S', exitID: 'TEST-JP-P' }];
const byID = new Map(LOCS.map((l) => [l.id, l]));
const idOf = (name, system) => { const l = LOCS.find((x) => x.name === name && (!system || x.system === system)); if (!l) throw new Error('No reference record for ' + name); return l.id; };
// Remembered, as the app does, so timings are fair.
const legCache = new Map();
const legDistance = (a, b) => { const k = a + '>' + b; if (!legCache.has(k)) legCache.set(k, a === b ? { distance: 0, jumps: 0 } : locations.distanceBetween(a, b, LOCS, JUMPS)); return legCache.get(k); };
const hasPosition = (id) => byID.has(id);
const nameOf = (id) => (byID.get(id) ? byID.get(id).name : id);

// ---- Ships -----------------------------------------------------------------------
const vehicles = JSON.parse(fs.readFileSync(path.join(root, 'reference/vehicles-page1.json'), 'utf8')).data;
const titan = catalogue.mapVehicle(vehicles.find((v) => v.name === 'Avenger Titan')); // real record: 8 SCU, 4 SCU boxes
const testShip = (id, name, scu, box, extra) => Object.assign({ id, name, cargoCapacity: scu, maxContainerSCU: box, benchmarkSeconds: 120, benchmarkFuel: 900, quantumSpeed: 300e6, hullHP: 50000, isSpaceship: true, productionStatus: 'flight-ready', externalCargo: false }, extra || {});
const mid = testShip('test-mid', 'TEST Mid 96', 96, 8);
const big = testShip('test-big', 'TEST Big 696', 696, 32);
const hull = testShip('test-hull', 'TEST Hull 4608', 4608, 32, { externalCargo: true, externalOnly: true });

// ---- The in-game screen layout ---------------------------------------------------
const L = (text, x, y, w, h) => ({ text, x, y, w: w || 0.2, h: h || 0.015 });
function screen(c) {
  const out = [L('OFFERS', 0.34, 0.07), L('ACCEPTED (1/10)', 0.41, 0.07), L('HISTORY', 0.52, 0.07), L('BEACONS', 0.59, 0.07),
    L('Reward', 0.67, 0.155, 0.03), L('Contract Deadline', 0.67, 0.178, 0.07), L('N/A', 0.875, 0.178, 0.02),
    L('Contracted By', 0.67, 0.2, 0.055), L(c.by, 0.82, 0.2, 0.07), L('HAULING', 0.1, 0.18, 0.05),
    L(c.title, 0.4, 0.185, 0.14, 0.03), L(c.listTitle || c.title.toUpperCase(), 0.095, 0.243, 0.125, 0.012),
    L('DETAILS', 0.35, 0.28, 0.05), L('PRIMARY OBJECTIVES', 0.63, 0.278, 0.14), L('3,444,135', 0.2, 0.92, 0.05, 0.02)];
  if (c.reward) out.push(L(c.reward, 0.86, 0.154, 0.04));
  c.objectives.forEach(([indent, text], i) => out.push(L(text, 0.642 + indent * 0.014, 0.316 + i * 0.028, 0.3)));
  let y = 0.33;
  const block = (lines, header) => { if (!lines.length && !header) return; y += 0.016; if (header) { out.push(L(header, 0.35, y, 0.05)); y += 0.016; } for (const t of lines) { out.push(L(t, 0.35, y, 0.27)); y += 0.016; } y += 0.016; };
  block(c.prose);
  if (c.pickups.length) block(c.pickups, 'PICK UP');
  block(c.dropoffs, c.dropHeader || 'DROP OFF');
  block(c.after);
  return out;
}

// ---- Stand-in for the app's "read, match places, save as a job" step -------------
function toJob(draft, id, status) {
  // As the app does: a name found in two systems means the one in the system you are in (Stanton for these checks).
  const match = (text) => { const m = locations.matchLocation(locations.cleanName(text), LOCS); return m ? locations.sameNameChoice(m.location, LOCS, 'Stanton System').location : null; };
  const lines = (draft.lines || []).map((l) => {
    const from = match(l.from), to = match(l.to);
    return { cargo: l.cargo, qty: typeof l.qty === 'number' ? l.qty : null, fromStationID: from ? from.id : 'unmatched:' + l.from, toStationID: to ? to.id : 'unmatched:' + l.to };
  });
  const num = (v) => parseInt(String(v || '').replace(/\D/g, ''), 10) || 0;
  return { id, title: draft.title, credits: num(draft.credits), rep: 0, riskLevel: 0, containerSize: num(draft.containerSize) || null, quantity: lines.reduce((s, l) => s + (l.qty || 0), 0),
    originStationID: lines[0] ? lines[0].fromStationID : 'unknown', destinationStationID: lines[0] ? lines[0].toStationID : 'unknown', status: status || 'available', lines };
}
// A job written directly (for planner checks): rows are [cargo, qty, from name, to name].
function job(id, credits, rows, extra) {
  const lines = rows.map(([cargo, qty, from, to]) => ({ cargo, qty, fromStationID: idOf(from, 'Stanton System'), toStationID: idOf(to, 'Stanton System') }));
  return Object.assign({ id, title: id, credits, rep: 0, riskLevel: 0, containerSize: 1, quantity: lines.reduce((s, l) => s + l.qty, 0), originStationID: lines[0].fromStationID, destinationStationID: lines[0].toStationID, status: 'available', lines }, extra || {});
}
const planWith = (ships, contracts, over) => planner.plan(Object.assign({ contracts, mandatoryIDs: contracts.filter((c) => c.status !== 'available').map((c) => c.id), ships, startStationID: null, legDistance, hasPosition, priority: 'Balanced', stopMinutes: () => 0, hasExternalFreight: () => null, stationName: nameOf, pickiness: 0.5, maxContracts: 10 }, over || {}));

// Rules every plan must obey, whatever the contracts are.
function planFaults(p, contracts) {
  const faults = [];
  if (!p.ok) return faults;
  const cap = p.ship.cargoCapacity;
  const state = p.lines.map(() => 'waiting');
  let hold = 0;
  for (const step of p.steps) {
    for (const i of step.unload) { if (state[i] !== 'aboard' && !step.load.includes(i)) faults.push('unloads "' + p.lines[i].cargo + '" before loading it'); if (p.lines[i].to !== step.stationID) faults.push('unloads at the wrong stop'); hold -= state[i] === 'aboard' ? p.lines[i].qty : 0; state[i] = 'done'; }
    for (const i of step.load) { if (p.lines[i].from !== step.stationID) faults.push('loads at the wrong stop'); if (state[i] !== 'done') { state[i] = 'aboard'; hold += p.lines[i].qty; } }
    if (hold > cap) faults.push('hold is ' + hold + ' SCU in a ' + cap + ' SCU ship');
    if (hold !== step.holdAfter) faults.push('says hold is ' + step.holdAfter + ' after a stop, but the loads add up to ' + hold);
  }
  if (state.some((s) => s !== 'done')) faults.push('ends with cargo not delivered');
  const want = contracts.filter((c) => p.contractIDs.includes(c.id)).reduce((s, c) => s + (c.credits || 0), 0);
  if (want !== p.credits) faults.push('credits ' + p.credits + ' do not equal the sum of its contracts ' + want);
  for (const c of contracts) if (c.status !== 'available' && !p.contractIDs.includes(c.id) && !p.skipped.some((s) => s.contractID === c.id)) faults.push('accepted contract ' + c.id + ' vanished without a reason');
  if (!(p.minutes >= 0) || !isFinite(p.minutes)) faults.push('time is ' + p.minutes);
  return faults;
}

// ---- Run ---------------------------------------------------------------------------
const results = [];
// The timed planning checks take minutes. They run only with CHECK_TIMED=1.
const SLOW = new Set(['P11', 'P12', 'P13', 'P14', 'P16', 'P17', 'P18']);
function check(group, id, what, fn) {
  if (SLOW.has(id) && !process.env.CHECK_TIMED) return;
  const started = Date.now();
  let problems;
  try { problems = fn() || []; } catch (e) { problems = ['CRASHED: ' + (e && e.stack ? e.stack.split('\n').slice(0, 2).join(' ') : e)]; }
  results.push({ group, id, what, ok: !problems.length, problems, ms: Date.now() - started });
  if (process.env.CHECK_PROGRESS) console.error(id + ' ' + (Date.now() - started) + ' ms');
}
const same = (a, b) => String(a == null ? '' : a) === String(b == null ? '' : b);
const scoreCtx = (ships, list) => {
  const ctx = { stations: [], currentLocationID: 'auto', priority: 'Balanced', candidateShips: ships, legDistance, selectedShipID: 'auto' };
  ctx.fleetStats = scoring.fleetStats(ships);
  ctx.contractStats = scoring.contractStats(list, (x) => scoring.routeDistance(x, 'auto', legDistance), ctx.fleetStats);
  return ctx;
};

const jobs = {};
for (const c of fakes) {
  check('Reading', c.id, c.why, () => {
    const bad = [];
    const d = parser.parse(screen(c));
    const j = toJob(d, c.id);
    jobs[c.id] = j;
    const e = c.expect;
    if (e.title !== undefined && d.title !== e.title) bad.push('title read as "' + d.title + '", should be "' + e.title + '"');
    if (!same(d.credits, e.credits)) bad.push('reward read as "' + d.credits + '", should be ' + (e.credits == null ? 'blank' : e.credits));
    if (e.faction !== undefined && d.faction !== e.faction) bad.push('contracted by read as "' + d.faction + '", should be "' + e.faction + '"');
    if (!same(d.containerSize, e.box)) bad.push('box size read as "' + d.containerSize + '", should be ' + (e.box == null ? 'blank' : e.box));
    const show = (rows) => rows.map((r) => r[1] + ' ' + r[0] + ': ' + r[2] + ' > ' + r[3]).join(' | ') || 'no loads';
    const tidy = (id) => (/^unmatched:/.test(id) ? 'UNMATCHED' : nameOf(id));
    const wantRows = e.lines.map((r) => [r[0], r[1], r[2], r[3] == null ? 'UNMATCHED' : r[3]]);
    const gotRows = j.lines.map((l) => [l.cargo, l.qty, tidy(l.fromStationID), tidy(l.toStationID)]);
    if (JSON.stringify(wantRows) !== JSON.stringify(gotRows)) bad.push('loads read as [' + show(gotRows) + '], should be [' + show(wantRows) + ']');
    const total = e.lines.reduce((s, r) => s + r[1], 0);
    if (e.lines.length && !same(d.quantity, total)) bad.push('total read as ' + d.quantity + ' SCU, should be ' + total);
    for (const w of [e.warn, e.warn2]) if (w && !d.warnings.some((x) => w.test(x))) bad.push('no warning matching ' + w);
    const drop = j.lines[0] && byID.get(j.lines[0].toStationID);
    if (e.dropSystem && drop && drop.system !== e.dropSystem) bad.push('drop off matched to the one in ' + drop.system + ', contract says ' + e.dropSystem);
    return bad;
  });
}

// Each fake contract, planned on its own with every test ship.
for (const c of fakes) {
  check('Planning one job', c.id, c.why, () => {
    const j = jobs[c.id];
    if (!j) return ['not read, so not planned'];
    const bad = [];
    const plans = planWith([titan, mid, big, hull], [j]);
    plans.forEach((p) => planFaults(p, [j]).forEach((f) => bad.push(p.ship.name + ': ' + f)));
    const planned = plans.some((p) => p.ok && p.contractIDs.includes(j.id));
    const e = c.expect;
    const plannable = e.lines.length > 0 && e.lines.every((r) => r[3] != null);
    if (plannable && !planned) bad.push('no ship could plan it. Reasons: ' + plans.map((p) => p.ship.name + ': ' + (p.reason || (p.skipped[0] || {}).reason)).join(' / '));
    if (!plannable && planned) bad.push('was planned, but it should not be plannable');
    if (!plannable && !plans.every((p) => p.reason || p.skipped.some((s) => s.reason))) bad.push('left out with no reason given');
    const s = scoring.scoreContract(j, scoreCtx([titan, mid, big, hull], [j]));
    for (const one of s.shipScores) if (!(one.score >= 0 && one.score <= 100)) bad.push('score for ' + one.shipName + ' is ' + one.score);
    return bad;
  });
}

const P = 'Port Tressler', NB = 'New Babbage', BP = 'Baijini Point', A18 = 'Area18', EH = 'Everus Harbor', LV = 'Lorville', OR = 'Orison';
const C5 = 'CRU-L5 Beautiful Glen Station', C4 = 'CRU-L4 Shallow Fields Station', C1 = 'CRU-L1 Ambitious Dream Station', H1 = 'HUR-L1 Green Glade Station';
const firstOK = (plans) => plans.find((p) => p.ok);

check('Planning', 'P01', 'All sixteen fake contracts offered at once.', () => {
  const all = Object.values(jobs);
  const plans = planWith([titan, mid, big, hull], all);
  const bad = [];
  plans.forEach((p) => planFaults(p, all).forEach((f) => bad.push(p.ship.name + ': ' + f)));
  if (!firstOK(plans)) bad.push('no plan at all');
  for (const p of plans) for (const c of all) if (p.ok && !p.contractIDs.includes(c.id) && !p.skipped.some((s) => s.contractID === c.id)) bad.push(p.ship.name + ': ' + c.id + ' left out with no reason');
  return bad;
});
check('Planning', 'P02', 'Two 6 SCU loads from one pick up, in an 8 SCU ship. Each fits, both together do not.', () => {
  const j = job('split', 30000, [['Stims', 6, P, NB], ['Stims', 6, P, BP]]);
  const p = planWith([titan], [j])[0];
  const s = scoring.scoreContract(j, scoreCtx([titan], [j])).chosen;
  const bad = planFaults(p, [j]);
  if (p.ok === s.eligible) return bad;
  return bad.concat(['the two screens disagree. Plan: ' + (p.ok ? 'can do it in ' + p.steps.length + ' stops (goes back for the second load)' : 'cannot') + '. Jobs list: ' + (s.eligible ? 'can' : '"' + s.reasons[0] + '"')]);
});
check('Planning', 'P03', 'A load exactly the size of the hold.', () => { const j = job('full', 10000, [['Scrap', 8, EH, LV]], { containerSize: 4 }); const p = planWith([titan], [j])[0]; return p.ok ? planFaults(p, [j]) : ['refused: ' + p.reason]; });
check('Planning', 'P04', 'Boxes bigger than the ship takes (8 SCU boxes, ship takes 4).', () => { const j = job('box', 10000, [['Scrap', 8, EH, LV]], { containerSize: 8 }); const p = planWith([titan], [j])[0]; return !p.ok || !p.contractIDs.includes('box') ? (/8 SCU containers/.test(JSON.stringify(p)) ? [] : ['refused, but the reason does not mention box size']) : ['planned it anyway']; });
check('Planning', 'P05', 'An accepted contract with a place the app could not match, next to a good offer.', () => {
  const lost = { id: 'lost', title: 'lost', credits: 9000, rep: 0, containerSize: 1, status: 'accepted', lines: [{ cargo: 'Scrap', qty: 2, fromStationID: idOf(EH), toStationID: 'unmatched:Zebulon' }] };
  const good = job('good', 20000, [['Stims', 4, P, NB]]);
  const p = planWith([mid], [lost, good])[0];
  const bad = planFaults(p, [lost, good]);
  if (!p.ok) bad.push('the whole plan failed: ' + p.reason);
  else { if (!p.contractIDs.includes('good')) bad.push('the good offer was dropped'); if (!p.skipped.some((s) => s.contractID === 'lost' && /not matched/.test(s.reason))) bad.push('no clear reason for the unmatched one'); }
  return bad;
});
check('Planning', 'P06', 'Accepted contracts that cannot all fit the ship on any route.', () => {
  const a = job('a', 10000, [['Scrap', 8, EH, LV]], { status: 'accepted' }); const b = job('b', 10000, [['Stims', 12, P, NB]], { status: 'accepted' });
  const p = planWith([titan], [a, b])[0];
  return p.ok ? ['planned something impossible'] : (p.reason ? [] : ['failed with no reason']);
});
check('Planning', 'P07', 'A ship that can only use external freight elevators, at a stop known to have none.', () => {
  const j = job('ext', 500000, [['Titanium', 1152, EH, BP]], { containerSize: 32 });
  const p = planWith([hull], [j], { hasExternalFreight: (id) => (id === idOf(BP) ? false : null) })[0];
  if (p.ok && p.contractIDs.includes('ext')) return ['planned it anyway'];
  return /external freight/.test(JSON.stringify(p)) ? [] : ['refused without naming the reason'];
});
check('Planning', 'P08', 'Pick up and drop off at the same station.', () => { const j = job('same', 5000, [['Scrap', 2, EH, EH]]); const p = planWith([mid], [j])[0]; return p.ok ? planFaults(p, [j]) : ['refused: ' + p.reason]; });
check('Planning', 'P09', 'A plan starting from where you are (Orison), not from the first pick up.', () => { const j = job('start', 20000, [['Stims', 4, P, NB]]); const p = planWith([mid], [j], { startStationID: idOf(OR) })[0]; const free = planWith([mid], [j])[0]; const bad = planFaults(p, [j]); if (!(p.distance > free.distance)) bad.push('flying in from Orison added no distance'); return bad; });
check('Planning', 'P10', 'Every priority setting and every plan style.', () => {
  const set = [job('x1', 40000, [['Stims', 4, P, NB]], { rep: 10 }), job('x2', 9000, [['Scrap', 6, EH, LV]], { rep: 90, riskLevel: 4 }), job('x3', 25000, [['Steel', 20, BP, A18]])];
  const bad = [];
  for (const priority of scoring.PRIORITIES) for (const pickiness of [0, 0.5, 1]) {
    const plans = planWith([titan, mid, big], set, { priority, pickiness });
    plans.forEach((p) => planFaults(p, set).forEach((f) => bad.push(priority + '/' + pickiness + ' ' + p.ship.name + ': ' + f)));
    if (!firstOK(plans)) bad.push(priority + '/' + pickiness + ': no plan');
  }
  const none = planWith([mid], set, { pickiness: 0 })[0];
  if (none.ok && none.contractIDs.length !== 3) bad.push('"take everything that fits" took ' + none.contractIDs.length + ' of 3 that fit');
  return bad;
});
const many = (n, rowsEach, status) => Array.from({ length: n }, (_, i) => {
  const stops = [P, NB, BP, A18, EH, LV, OR, C5, C4, C1, H1];
  const rows = Array.from({ length: rowsEach }, (_, r) => ['Stims', 2 + ((i + r) % 4), stops[(i * 3 + r) % stops.length], stops[(i * 3 + r + 1 + (i % 5)) % stops.length]]).filter((r) => r[2] !== r[3]);
  return job('m' + i, 10000 + i * 3500, rows, { status: status || 'available' });
});
const timed = (set, ships, limitNote) => { const t = Date.now(); const plans = planWith(ships, set); const ms = Date.now() - t; const bad = []; plans.forEach((p) => planFaults(p, set).forEach((f) => bad.push(f))); if (!firstOK(plans)) bad.push('no plan: ' + plans[0].reason); if (ms > 3000) bad.push('took ' + (ms / 1000).toFixed(1) + ' s for one ship. ' + (limitNote || '')); return bad; };
check('Planning', 'P11', 'A busy board: 8 offers, 2 loads each (tries every combination). Timed.', () => timed(many(8, 2), [mid], 'Measured in a Linux shell with test positions. The Plan tab works the plan out again each time it redraws, once per ship compared.'));
check('Planning', 'P12', 'A very busy board: 14 offers (switches to the quicker method). Timed.', () => timed(many(14, 2), [mid]));
check('Planning', 'P13', 'Ten accepted contracts with four loads each (40 loads that all fit a 696 SCU ship).', () => {
  const set = many(10, 4, 'accepted'); const loads = set.reduce((s, c) => s + c.lines.length, 0);
  const t = Date.now(); const p = planWith([big], set)[0]; const ms = Date.now() - t;
  const bad = planFaults(p, set);
  if (!p.ok) bad.push(loads + ' loads totalling ' + set.reduce((s, c) => s + c.quantity, 0) + ' SCU. Plan refused with: "' + p.reason + '"');
  if (ms > 3000) bad.push('took ' + (ms / 1000).toFixed(1) + ' s');
  return bad;
});
check('Planning', 'P14', 'Seven accepted contracts with four loads each (28 loads). Timed.', () => timed(many(7, 4, 'accepted'), [big]));
check('Planning', 'P15', 'Broken or empty jobs: no loads, zero quantity, missing reward, old-style job, no ships, junk text.', () => {
  const bad = [];
  const odd = [{ id: 'empty', status: 'available', lines: [] }, { id: 'zero', credits: 100, status: 'available', lines: [{ cargo: 'Scrap', qty: 0, fromStationID: idOf(EH), toStationID: idOf(LV) }] },
    { id: 'nocredits', status: 'available', lines: [{ cargo: 'Scrap', qty: 2, fromStationID: idOf(EH), toStationID: idOf(LV) }] }, { id: 'legacy', credits: 500, quantity: 3, originStationID: idOf(P), destinationStationID: idOf(NB), status: 'available' }];
  const plans = planWith([titan, mid], odd);
  plans.forEach((p) => planFaults(p, odd).forEach((f) => bad.push(p.ship.name + ': ' + f)));
  for (const p of plans) if (p.ok && (isNaN(p.credits) || isNaN(p.rate))) bad.push('a figure came out as "not a number"');
  if (planWith([], odd).length !== 0) bad.push('planning with no ships returned something');
  const junk = parser.parse([]); if (!junk.warnings.length) bad.push('an empty screenshot gave no warnings');
  parser.parse([{ text: 'Reward' }, { text: 'Deliver SCU of to' }, { text: 'Collect from' }, { text: 'PRIMARY OBJECTIVES', x: 0.6, y: 0.3, w: 0.1, h: 0.01 }, null, { text: 5 }]);
  return bad;
});

// The screenshot set: 28 offers once every file in checks/screenshots is loaded
// (the 16 contracts, repeats of four of them, and a twelve-load job twice).
const screenshotSet = () => {
  const twelve = (id) => job(id, 305000, [['Waste', 2, H1, LV], ['Waste', 1, H1, EH], ['Scrap', 3, 'HUR-L2 Faithful Dream Station', LV], ['Scrap', 2, 'HUR-L2 Faithful Dream Station', EH], ['Waste', 4, 'HUR-L3 Thundering Express Station', LV], ['Waste', 3, 'HUR-L3 Thundering Express Station', EH],
    ['Scrap', 5, 'HUR-L4 Melodic Fields Station', LV], ['Scrap', 4, 'HUR-L4 Melodic Fields Station', EH], ['Waste', 6, 'HUR-L5 High Course Station', LV], ['Waste', 5, 'HUR-L5 High Course Station', EH], ['Scrap', 7, EH, LV], ['Scrap', 6, EH, H1]], { containerSize: 4 });
  const base = Object.values(jobs).filter((j) => j.lines.length);
  const again = ['F01', 'F01', 'F01', 'F05', 'F05', 'F05', 'F09', 'F09', 'F06'].map((id, i) => Object.assign({}, jobs[id], { id: id + '-again' + i }));
  return base.concat(again, [twelve('twelve-a'), twelve('twelve-b')]);
};
for (const [id, n, what] of [['P16', 6, 'The first six screenshots loaded as offers. Timed.'], ['P17', 12, 'Twelve screenshots loaded as offers. Timed.'], ['P18', 99, 'Every screenshot loaded as offers at once, twelve-load jobs included. Timed.']]) {
  check('Planning', id, what, () => { const set = screenshotSet(); const use = n > 50 ? set : set.slice(0, n); const t = Date.now(); const plans = planWith([mid], use); const ms = Date.now() - t; const bad = []; plans.forEach((p) => planFaults(p, use).forEach((f) => bad.push(f))); if (ms > 3000) bad.push(use.length + ' offers took ' + (ms / 1000).toFixed(1) + ' s for one ship (Linux shell, test positions). The app opens on the Plan tab, so this wait would come at every launch until the offers are removed'); return bad; });
}

// ---- Report --------------------------------------------------------------------------
const failed = results.filter((r) => !r.ok);
let text = 'Citizen Ship checker\n' + results.length + ' checks, ' + (results.length - failed.length) + ' passed, ' + failed.length + ' found a problem\n';
let group = '';
for (const r of results) {
  if (r.group !== group) { group = r.group; text += '\n' + group.toUpperCase() + '\n'; }
  text += (r.ok ? '  ok       ' : '  PROBLEM  ') + r.id + '  ' + r.what + (r.ms > 500 ? '  (' + (r.ms / 1000).toFixed(1) + ' s)' : '') + '\n';
  for (const p of r.problems) text += '             - ' + p + '\n';
}
console.log(text);
fs.writeFileSync(path.join(__dirname, 'last-report.txt'), text);
