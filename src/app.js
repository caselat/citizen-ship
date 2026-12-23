// The interface. Plain JavaScript, no framework and no build step:
// edit a file, then restart the app (or press Cmd/Ctrl+R in the window).
(function () {
  'use strict';

  const { scoring, catalogue, parser, locations, planner, missions, glyphs, loadout, gamelog, cargoGrids, holdView, routeMap, trade } = window.HC;
  const api = window.hc;

  const STATUSES = ['available', 'accepted', 'traveling', 'docked', 'loading', 'inTransit', 'unloading', 'completed', 'abandoned'];
  const FINISHED = new Set(['completed', 'abandoned']);
  const DAY_MS = 24 * 60 * 60 * 1000;

  // Everything in `state` is saved to disk. `ui` is not.
  const state = {
    // Trade tab
    loadingDocksOnly: false, // Hull C, D, E: a stop with no loading dock listed counts as a no
    telemetryOn: false, telemetryPass: '', telemetryPort: 2942, // the game's own telemetry feed, with the passphrase the game shows in its options
    tradeRefineYield: 0, // Refine: % of ore that comes back refined, before a refinery's bonus. 0 = not typed yet
    tradeBoxSeconds: 12, // seconds to load one box by hand, counted into a trade run's time
    tradeBudget: 100000, tradeShipID: '', tradeFromID: '', tradeSystems: { stanton: true, nyx: true, pyro: true }, tradeScope: 'near', tradeSort: 'rate', tradeStops: 'any', tradeExtraPct: 10, tradeStock: {}, tradeBuild: { lines: [] },
    trade: null, // { prices, terminals, fetchedAt } from UEX
    tradeRun: null, // the trade run in progress: a copy of the picked run, with what has been ticked
    tradeLog: [], // finished trade runs, newest first
    priority: 'AUEC Rep',
    currentLocationID: 'auto',
    hereConfirmedAt: null, // when you last chose or confirmed where you are
    selectedShipID: 'auto',
    considerAllShips: false,
    gameBuild: '',
    ships: [],
    ownedShipIDs: [],
    externalOverrides: {},
    newShipIDs: [],
    catalogueVersion: '',
    lastSync: null,
    stations: [],
    contracts: [],
    routeLegs: [],
    // Starmap positions and jump connections from the wiki API, used to match
    // location names and to measure quantum distance.
    locations: [],
    jumps: [],
    // Station facilities from the API: { 'Loading Dock': [{ id, name, system, parent }], ... }
    amenities: {},
    // Hauling mission records from the API, used to look up reputation by title.
    missions: [],
    commodities: [], // cargo names from the wiki API, for the job form's type-ahead
    // Weapon loadouts fetched for single ships: { shipID: loadout } (see core/loadout.js).
    loadouts: {},
    // Every ship gun worth recommending, from the wiki (see core/loadout.js gunCatalogue).
    weapons: [],
    weaponsVersion: '',
    missiles: [], // every ship missile worth offering (see core/loadout.js missileCatalogue)
    components: [], // every shield, power plant, cooler, quantum drive, radar and flight blade (see core/loadout.js componentCatalogue)
    lasers: [], // every mining laser, and below it every mining module (see core/loadout.js miningCatalogue)
    modules: [],
    gadgets: [], // mining gadgets, stuck on a rock by hand
    mineShipID: '', // the ship being fitted on the Mining tab
    mineWants: {}, // gadgets on the Mining tab's To buy list, by uuid
    heads: [], // every salvage head, and below it every module a head holds (see core/loadout.js salvageCatalogue)
    scrapers: [],
    ores: [], // the ores a ship can mine, with the wiki's resistance and instability for each
    ore: '', // the ore you are after, for the mining laser recommendation ('' = no ore chosen)
    // Builds you are trying on the Loadout tab: { shipID: { goal, picks: { slot key: gun id, '' = stock } } }
    builds: {},
    buyFrom: 'cheapest', // 'cheapest' | 'nearest': which shops the shopping list uses
    // Ships that cannot land with cargo (your tick in Settings, under Fleet): { shipID: true/false }
    externalOnlyOverrides: {},
    // Planner settings. Stop times are the player's own numbers, 0 = not counted.
    minutesExternalStop: 0, // a stop at an external freight elevator
    minutesHangarStop: 0, // a stop that needs a hangar or pad landing
    planStyle: 'balanced', // 'best' | 'balanced' | 'everything'
    defaultStatus: 'available', // status given to newly read contracts
    // Star Citizen's Game.log, followed while the app is open (see core/gamelog.js). Read only.
    gameLogOn: true,
    gameLogPath: '', // '' = the standard place in the game's LIVE folder
    autoCapture: true, // read the screen when the log shows a hauling contract accepted
    liveView: true, // keep a live view of the game window open while it runs (instant captures); off: opened at each accept
    captureSound: true, // a short sound when an accepted contract's screen is captured, and a low one when that fails
    dismissedMissions: [], // game contracts you cleared or dismissed from the "not in the app yet" note (mission IDs)
    hereFrom: '', // 'log' when "where I am" was last set from the game log, 'you' when you chose it
    ground: 'light', // 'light' | 'dark'
    debug: false, // debug mode: keeps every read and its screenshot, and shows the Debug report button
    tradeFolded: {}, // Trade sections twirled shut, by key. Commodities starts shut.
    tradeHiddenCols: [], // Trade table columns hidden with a right-click, by heading
    tradeCommSort: 'gap', // commodities list: 'gap' | 'name'
    keepGameFocus: false, // clicks on the app leave the game focused (sound keeps playing); typing into the app is off
    size: 'normal', // 'normal' | 'big': big zooms the whole app, for a small touch screen like a Xeneon Edge
    colours: {}, // your own colours, by what they mean: { money: '#f7b41b', ... }. Empty means the built-in palette.
    // The run in progress: a frozen copy of the plan with a tick box per action.
    run: null,
  };

  const ui = { loadoutShipID: '', loadoutBusy: false, soldOnly: true, tab: 'plan', motion: 'tab', tuneOpen: false, status: 'Ready', syncing: false, fleetSearch: '', ownedOnly: false, open: new Set(), draft: null, here: { system: '', bodyID: null } };

  // ---- Helpers ---------------------------------------------------------------

  const $ = (selector) => document.querySelector(selector);
  const esc = (value) =>
    String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => (n == null || isNaN(n) ? 'n/a' : Math.round(n).toLocaleString('en-US'));
  // Short form for money and rep: 5,000 is 5k, 12,500 is 12.5k, 1,250,000 is 1.25M.
  // Three significant figures at most. Cargo counts stay exact because you load to them.
  const short = (n) => {
    if (n == null || isNaN(n)) return 'n/a';
    const value = Math.round(n);
    const size = Math.abs(value);
    if (size < 1000) return String(value);
    const scaled = (divisor) => {
      const v = value / divisor;
      return parseFloat(v.toFixed(Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2));
    };
    if (size < 999500) return scaled(1e3) + 'k';
    if (size < 999500000) return scaled(1e6) + 'M';
    return scaled(1e9) + 'B';
  };
  const newID = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2));
  const digits = (text) => String(text == null ? '' : text).replace(/\D/g, '');

  let saveTimer = null;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => api.saveState(state), 250);
  }

  function setStatus(message) {
    ui.status = message;
    showStatus();
  }
  // The corner message fades in when its words change.
  function showStatus() {
    const el = $('#status');
    if (el.textContent === ui.status) return;
    el.textContent = ui.status;
    el.classList.remove('changed');
    void el.offsetWidth; // lets the fade start again
    el.classList.add('changed');
  }

  // Ships that cannot land with cargo and so need external freight elevators.
  // Not something the user sets. The Hull C, D and E are treated this way (a
  // player guide says so for the Hull C; D and E are assumed to behave the
  // same). The wiki API has no field for it, so this rule is the only source.
  const shipExternalOnly = (ship) => /\bhull\s+[cde]\b/i.test(ship.name || '');
  const withShipFlags = (ship) => Object.assign({}, ship, { externalOnly: shipExternalOnly(ship) });

  // Reputation for a contract: entered by you, else looked up (see core/missions.js).
  let missionIndex = null;
  function repInfo(contract) {
    if (!missionIndex) missionIndex = missions.buildIndex(state.missions);
    return missions.repFor(contract, missionIndex);
  }
  const withRep = (contract) => (contract.rep > 0 ? contract : Object.assign({}, contract, { rep: repInfo(contract).rep }));

  // True when the contract has a pick up at the station you are at.
  function pickupIsHere(contract) {
    if (state.currentLocationID === 'auto') return false;
    const lines = planner.cargoLinesFor(contract);
    return lines ? lines.some((l) => l.from === state.currentLocationID) : contract.originStationID === state.currentLocationID;
  }

  function activeShips() {
    if (state.considerAllShips || !state.ownedShipIDs.length) return state.ships;
    const owned = new Set(state.ownedShipIDs);
    const mine = state.ships.filter((s) => owned.has(s.id));
    return mine.length ? mine : state.ships;
  }

  function stationName(id) {
    const station = state.stations.find((s) => s.id === id);
    return station ? station.name : id || '?';
  }

  // The system you are in: from where you said you are, else the system picked
  // in the "I am in" list. '' when neither is set.
  function hereSystem() {
    const station = state.currentLocationID === 'auto' ? null : state.stations.find((s) => s.id === state.currentLocationID);
    const loc = station && station.locationID ? state.locations.find((l) => l.id === station.locationID) : null;
    return (loc && loc.system) || (ui.here && ui.here.system) || '';
  }

  // A job that looks like one already in the list: same reward, same
  // contractor and at least one stop in common. Returns the earlier job or null.
  // It only looks alike, so the app warns and offers to merge; it never merges by itself.
  function duplicateOf(contract) {
    if (FINISHED.has(contract.status)) return null;
    for (const other of state.contracts) {
      if (other.id === contract.id) return null; // only jobs added before this one
      if (!FINISHED.has(other.status) && scoring.looksLikeSameContract(contract, other)) return other;
    }
    return null;
  }

  // The station record for a real location, added on first use.
  function stationIDForLocation(loc) {
    let station = state.stations.find((s) => s.locationID === loc.id && !s.approximate);
    if (!station) {
      const id = state.stations.some((s) => s.id === loc.id) ? 'loc-' + loc.id : loc.id;
      station = { id, name: loc.name, locationID: loc.id, system: loc.system || '', hasExternalCargo: null, riskLevel: 0, notes: '' };
      state.stations.push(station);
    }
    return station.id;
  }

  // A region ("Keeger Belt"): its own stop, measured from a known place inside it, so travel is roughly right.
  function regionNote(match) {
    return 'Somewhere in the ' + match.region + '. Distance measured from ' + match.location.name + ', so it is approximate.';
  }
  function stationIDForRegion(match) {
    const existing = state.stations.find((s) => s.name.toLowerCase() === match.region.toLowerCase());
    if (existing) {
      Object.assign(existing, { locationID: match.location.id, system: match.location.system || '', approximate: true, notes: regionNote(match) });
      return existing.id;
    }
    let id = 'region-' + match.region.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    for (let n = 2; state.stations.some((s) => s.id === id); n++) id = id.replace(/-\d+$/, '') + '-' + n;
    state.stations.push({ id, name: match.region, locationID: match.location.id, system: match.location.system || '', approximate: true, hasExternalCargo: null, riskLevel: 0, notes: regionNote(match) });
    return id;
  }

  // Finds a station by name, or adds one with unverified capabilities.
  // Finds or creates the station for a location name. When the name matches a
  // real location from the wiki API the station is tied to it (locationID),
  // which is what makes a quantum distance possible.
  function stationIDForName(name) {
    const raw = locations.cleanName(name);
    if (!raw) return 'unknown';
    const match = locations.matchLocation(raw, state.locations);
    if (match && match.how === 'region') return stationIDForRegion(match);
    if (match) return stationIDForLocation(locations.sameNameChoice(match.location, state.locations, hereSystem()).location);
    const existing = state.stations.find((s) => s.name.toLowerCase() === raw.toLowerCase());
    if (existing) return existing.id;
    const slug = raw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'station';
    let id = slug;
    for (let n = 2; state.stations.some((s) => s.id === id); n++) id = slug + '-' + n;
    state.stations.push({ id, name: raw, hasExternalCargo: null, riskLevel: 0, notes: 'Not matched to a known location, travel time unknown.' });
    return id;
  }

  // Drops station records that matched no known location and that nothing uses
  // any more (a misread such as "us, no" left behind when its job is removed).
  // Stations tied to a real location are kept: they are harmless and reused.
  function pruneStations() {
    const used = new Set([state.currentLocationID]);
    for (const c of state.contracts) {
      [c.originStationID, c.destinationStationID].forEach((id) => used.add(id));
      for (const stop of (c.pickupStops || []).concat(c.dropoffStops || [])) used.add(stop.stationID);
      for (const line of c.lines || []) { used.add(line.fromStationID); used.add(line.toStationID); }
    }
    for (const step of (state.run && state.run.steps) || []) used.add(step.stationID);
    state.stations = state.stations.filter((s) => s.locationID || used.has(s.id));
  }

  // Points every reference to station `fromID` at `toID`, then removes `fromID`.
  function mergeStation(fromID, toID) {
    for (const c of state.contracts) {
      if (c.originStationID === fromID) c.originStationID = toID;
      if (c.destinationStationID === fromID) c.destinationStationID = toID;
      for (const stop of (c.pickupStops || []).concat(c.dropoffStops || [])) if (stop.stationID === fromID) stop.stationID = toID;
      for (const line of c.lines || []) {
        if (line.fromStationID === fromID) line.fromStationID = toID;
        if (line.toStationID === fromID) line.toStationID = toID;
      }
    }
    if (state.currentLocationID === fromID) state.currentLocationID = toID;
    state.stations = state.stations.filter((s) => s.id !== fromID);
  }

  // Re-checks saved stations against the location list. Stations that turn out
  // to be the same place ("Ruin Station above" and "Ruin Station above Pyro VI.")
  // are merged into one. Runs at startup and after every sync.
  function rematchStations() {
    for (const station of state.stations.slice()) {
      if (!state.stations.includes(station)) continue;
      if (!station.locationID) {
        station.name = locations.cleanName(station.name);
        const match = locations.matchLocation(station.name, state.locations);
        if (match && match.how === 'region') {
          Object.assign(station, { locationID: match.location.id, system: match.location.system || '', approximate: true, notes: regionNote(match) });
        } else if (match) {
          station.locationID = match.location.id;
          station.name = match.location.name;
          station.system = match.location.system || '';
          station.notes = '';
        }
      }
      const twin = state.stations.find(
        (other) => other !== station && ((station.locationID && !station.approximate && !other.approximate && other.locationID === station.locationID) || other.name.toLowerCase() === station.name.toLowerCase())
      );
      if (twin) mergeStation(station.id, twin.id);
    }
  }

  // Quantum distance between two stations, or null when either one is not
  // tied to a location with a known position. Answers are remembered until
  // the next render, because the planner asks for the same legs many times.
  let distanceCache = new Map();
  function legDistance(fromStationID, toStationID) {
    const key = fromStationID + '>' + toStationID;
    if (distanceCache.has(key)) return distanceCache.get(key);
    const from = state.stations.find((s) => s.id === fromStationID);
    const to = state.stations.find((s) => s.id === toStationID);
    let result = null;
    if (from && to && from.locationID && to.locationID) {
      result = from.locationID === to.locationID ? { distance: 0, jumps: 0 } : locations.distanceBetween(from.locationID, to.locationID, state.locations, allJumps());
    }
    distanceCache.set(key, result);
    return result;
  }

  // Facilities the API lists for a station ("Loading Dock", "Docking", ...).
  // Matched by location id, or by exact name as a fallback.
  function stationAmenities(station) {
    if (!station) return [];
    const name = String(station.name || '').toLowerCase();
    return Object.keys(state.amenities || {}).filter((label) =>
      (state.amenities[label] || []).some((l) => (station.locationID && l.id === station.locationID) || l.name.toLowerCase() === name)
    );
  }

  // Whether a station can load external cargo (Hull-series style).
  // Your own Yes/No on the Stations tab wins. Otherwise a "Loading Dock" in the
  // API data means yes. No listing means unknown (null), not no: most
  // locations have no facility data at all.
  function externalCargoAt(station) {
    if (!station) return null;
    // From the synced facility data only. Yes or no ticks saved by older
    // versions are ignored, because there is no longer a screen to change them.
    if (stationAmenities(station).includes('Loading Dock')) return true;
    // "Loading docks only": a known place with no loading dock listed is a no, so the jobs that stop there stand out.
    if (state.loadingDocksOnly && station.locationID && ((state.amenities || {})['Loading Dock'] || []).length) return false;
    return null;
  }

  // True when a station is tied to a location that has a starmap position.
  function stationHasPosition(stationID) {
    const station = state.stations.find((s) => s.id === stationID);
    if (!station || !station.locationID) return false;
    const loc = state.locations.find((l) => l.id === station.locationID);
    return !!loc && [loc.x, loc.y, loc.z].every((n) => typeof n === 'number');
  }

  // Why a contract has no travel time, in plain words. '' when it has one.
  function missingDistanceReason(contract) {
    if (!state.locations.length) return 'No position data yet. Press Sync now in Settings while online.';
    const unmatched = scoring.routeStopIDs(contract)
      .map((id) => state.stations.find((s) => s.id === id))
      .filter((s) => !s || !s.locationID)
      .map((s) => (s ? s.name : 'unknown'));
    if (unmatched.length) return 'No known location matches: ' + [...new Set(unmatched)].join(', ') + '. Edit the contract to correct the name.';
    if (scoring.routeStopIDs(contract).length < 2) return 'Needs pick up and a drop off.';
    return 'No position or jump route is known between these locations.';
  }

  // One line per cargo type for a multi-cargo contract: what, how much, from, to.
  // Returns [] for an ordinary single-cargo contract.
  function cargoLines(contract) {
    const lines = planner.cargoRows(contract);
    if (lines.length < 2) return [];
    return lines.map((l) => ({ cargo: l.cargo || '?', quantity: l.qty, package: !!l.package, from: stationName(l.fromStationID), to: stationName(l.toStationID) }));
  }
  // A package (box or item, no SCU amount) is shown by name, with no amount.
  const amountText = (qty, isPackage) => (isPackage ? '' : fmt(qty) + ' SCU ');
  const packageOnly = (contract) => Array.isArray(contract.lines) && contract.lines.length > 0 && contract.lines.every((l) => l.package);
  // A load typed with no amount and named like a package is one: "Package", "Box", "Item".
  const PACKAGE_NAME = /\b(package|parcel|box|item|crate)\b/i;

  function scoreAll() {
    const candidates = activeShips();
    if (state.selectedShipID !== 'auto' && !candidates.some((s) => s.id === state.selectedShipID)) state.selectedShipID = 'auto';
    const live = state.contracts.filter((c) => !FINISHED.has(c.status));
    const ctx = {
      // Stations as the scorer sees them, with external cargo filled in from the API.
      stations: state.stations.map((st) => Object.assign({}, st, { hasExternalCargo: externalCargoAt(st) })),
      legDistance,
      currentLocationID: state.currentLocationID,
      priority: state.priority,
      candidateShips: candidates.map(withShipFlags),
      selectedShipID: state.selectedShipID,
      fleetStats: scoring.fleetStats(state.ships),
    };
    ctx.contractStats = scoring.contractStats(live.map(withRep), (c) => scoring.routeDistance(c, state.currentLocationID, legDistance), ctx.fleetStats);
    return state.contracts
      .map((contract) => ({ contract, result: scoring.scoreContract(withRep(contract), ctx) }))
      .sort((a, b) => {
        const fa = FINISHED.has(a.contract.status) ? 1 : 0;
        const fb = FINISHED.has(b.contract.status) ? 1 : 0;
        return fa - fb || b.result.chosen.score - a.result.chosen.score;
      });
  }

  function catalogueSummary() {
    if (!state.ships.length) return 'No ships yet. Click Sync Data while online.';
    const when = state.lastSync ? new Date(state.lastSync).toLocaleDateString() : 'unknown date';
    return state.ships.length + ' ships, game data ' + (state.catalogueVersion || 'unknown') + ', synced ' + when;
  }

  // ---- Views -------------------------------------------------------------------
  // Every view returns HTML built from tiles. styles.css explains what each
  // tile colour means. Keep screens sparse: one large figure per tile, and
  // anything secondary behind a fold.

  function options(list, selected) {
    return list.map(([value, label]) => '<option value="' + esc(value) + '"' + (value === selected ? ' selected' : '') + '>' + esc(label) + '</option>').join('');
  }

  function reasonsList(reasons) {
    return '<ul class="reasons">' + reasons.map((r) => '<li>' + esc(r) + '</li>').join('') + '</ul>';
  }

  // A tile with a small label and one large figure.
  function stat(colour, label, figure, sub, extra) {
    return (
      '<div class="tile stat ' + colour + (colour ? ' on-colour' : '') + '"><div class="label">' + label + '</div><div><div class="numeral" data-m="n:' + esc(label) + '">' + figure + '</div>' +
      (sub ? '<div class="sub" data-m="s:' + esc(label) + '">' + sub + '</div>' : '') + (extra || '') + '</div></div>'
    );
  }

  const routeHTML = (ids) => (ids.length ? ids.map((id) => esc(stationName(id))).join('<span class="to">→</span>') : 'Route unknown');

  // "12 min, 38 Gm, 1 jump" for the chosen ship, or null when the distance is unknown.
  function quantumText(result) {
    if (result.distance == null) return null;
    const parts = [];
    if (result.quantumMinutes != null) parts.push(scoring.formatMinutes(result.quantumMinutes));
    parts.push(scoring.formatDistance(result.distance));
    if (result.jumps) parts.push(result.jumps + (result.jumps === 1 ? ' jump' : ' jumps'));
    return parts.join(', ');
  }

  // ---- Plan: which offers to accept, with which ship, in what order -------------

  const PLAN_STYLES = { best: 1, balanced: 0.5, everything: 0 };
  const MAX_PLAN_SHIPS = 15;

  // The jump list with connections the download is known to miss (Nyx to Stanton).
  let jumpCache = null;
  function allJumps() {
    if (!jumpCache || jumpCache.jumps !== state.jumps || jumpCache.locations !== state.locations) {
      jumpCache = { jumps: state.jumps, locations: state.locations, all: locations.withKnownJumps(state.jumps, state.locations) };
    }
    return jumpCache.all;
  }

  // Can this ship carry this run with nothing ever in the way? Ships with no
  // known grid shape are planned on SCU alone. Answers are remembered between
  // screens, because the plan is rebuilt often and a layout takes a moment.
  const loadChecks = new Map();
  function loadCheck(ship, plan) {
    const record = cargoGrids.findGrid(ship.name, null, ship.cargoCapacity);
    if (!record) return true;
    const boxOf = (i) => { const line = plan.lines[i]; const c = state.contracts.find((x) => x.id === line.contractID); return line.box || (c ? c.containerSize : null); };
    const key = JSON.stringify([record.name, plan.lines.map((l, i) => [l.contractID, l.qty, l.package ? 1 : 0, boxOf(i)]), plan.steps.map((st) => [st.load, st.unload])]);
    if (!loadChecks.has(key)) {
      if (loadChecks.size > 500) loadChecks.clear();
      loadChecks.set(key, cargoGrids.unplaced(plan, record, boxOf) === 0);
    }
    return loadChecks.get(key);
  }

  function buildPlans() {
    const live = state.contracts.filter((c) => !FINISHED.has(c.status));
    let ships = activeShips().filter((s) => s.cargoCapacity > 0 && s.isSpaceship !== false && (!s.productionStatus || s.productionStatus === 'flight-ready')).map(withShipFlags);
    if (state.selectedShipID !== 'auto') ships = ships.filter((s) => s.id === state.selectedShipID);
    if (!live.length) return { empty: 'No active contracts.' };
    if (!ships.length) return { empty: 'No cargo ship to plan with. Sync data and tick your ships in Settings, under Fleet.' };
    if (ships.length > MAX_PLAN_SHIPS) return { empty: 'Planning compares up to ' + MAX_PLAN_SHIPS + ' ships. Tick the ships you own in Settings, under Fleet, or pick one ship above.' };
    const start = state.currentLocationID !== 'auto' && stationHasPosition(state.currentLocationID) ? state.currentLocationID : null;
    const stationByID = (id) => state.stations.find((st) => st.id === id);
    const plans = planner.plan({
      contracts: live.map(withRep),
      mandatoryIDs: live.filter((c) => c.status !== 'available').map((c) => c.id),
      ships,
      startStationID: start,
      legDistance,
      hasPosition: stationHasPosition,
      priority: state.priority,
      // Your own stop times: an external elevator stop or a hangar stop.
      stopMinutes: (id) => (externalCargoAt(stationByID(id)) === true ? Number(state.minutesExternalStop) || 0 : Number(state.minutesHangarStop) || 0),
      hasExternalFreight: (id) => externalCargoAt(stationByID(id)),
      stationName,
      pickiness: PLAN_STYLES[state.planStyle] == null ? 0.5 : PLAN_STYLES[state.planStyle],
      maxContracts: 10,
      loadCheck,
    });
    return { plans, live, start };
  }

  // ---- Run checklist ------------------------------------------------------------------

  // Freezes a plan into a checklist the player ticks off while flying it.
  function startRun(plan) {
    const steps = plan.steps.map((step) => ({
      stationID: step.stationID,
      stationName: stationName(step.stationID),
      external: externalCargoAt(state.stations.find((st) => st.id === step.stationID)) === true,
      needsElevator: shipExternalOnly(plan.ship),
      leg: step.leg,
      actions: step.unload.map((i) => ({ type: 'unload', index: i })).concat(step.load.map((i) => ({ type: 'load', index: i }))).map((a) => {
        const line = plan.lines[a.index];
        return Object.assign({ type: a.type, contractID: line.contractID, cargo: line.cargo, qty: line.qty, to: stationName(line.to), done: false }, line.package ? { package: true } : {});
      }),
    }));
    for (const id of plan.acceptIDs) state.contracts.find((c) => c.id === id).status = 'accepted';
    state.run = { shipName: plan.ship.name, startedAt: new Date().toISOString(), contractIDs: plan.contractIDs.slice(), steps, startID: state.currentLocationID,
      // Kept so the hold can be drawn during the run, the same as in the plan.
      lines: plan.lines.map((l) => Object.assign({ cargo: l.cargo, qty: l.qty, contractID: l.contractID, to: l.to }, l.box ? { box: l.box } : {}, l.package ? { package: true } : {})),
      loads: plan.steps.map((st) => ({ load: st.load.slice(), unload: st.unload.slice() })) };
    state.selectedShipID = plan.ship.id;
  }

  // Keeps contract statuses and your current location in step with the ticks.
  function syncRunProgress() {
    const run = state.run;
    if (!run) return;
    const actions = [].concat(...run.steps.map((step) => step.actions));
    for (const id of run.contractIDs) {
      const contract = state.contracts.find((c) => c.id === id);
      if (!contract) continue;
      const mine = actions.filter((a) => a.contractID === id);
      const loads = mine.filter((a) => a.type === 'load');
      const drops = mine.filter((a) => a.type === 'unload');
      if (drops.length && drops.every((a) => a.done)) contract.status = 'completed';
      else if (drops.some((a) => a.done) || (loads.length && loads.every((a) => a.done))) contract.status = 'inTransit';
      else if (loads.some((a) => a.done)) contract.status = 'loading';
      else contract.status = 'accepted';
    }
    // You are at the last stop where you ticked something.
    for (let i = run.steps.length - 1; i >= 0; i--) {
      if (run.steps[i].actions.some((a) => a.done)) {
        if (state.stations.some((st) => st.id === run.steps[i].stationID)) { state.currentLocationID = run.steps[i].stationID; confirmHere(); }
        break;
      }
    }
  }

  function runProgress() {
    const actions = [].concat(...state.run.steps.map((step) => step.actions));
    return { done: actions.filter((a) => a.done).length, total: actions.length };
  }

  // ---- Run: the checklist for the plan you are flying ---------------------------------

  // A run as a plan again, for drawing its hold: its ship, loads and stops. Runs started
  // before the loads were kept are rebuilt from the checklist: each load is matched to
  // the unload of the same job, cargo and amount further on.
  function runAsPlan(run) {
    const ship = state.ships.find((x) => x.name === run.shipName);
    if (!ship) return null;
    let lines = run.lines;
    let loads = run.loads;
    if (!lines || !loads || loads.length !== run.steps.length) {
      lines = [];
      loads = run.steps.map(() => ({ load: [], unload: [] }));
      const open = [];
      run.steps.forEach((step, si) => {
        for (const a of step.actions) {
          if (a.type === 'load') {
            const i = lines.push(Object.assign({ cargo: a.cargo, qty: a.qty, contractID: a.contractID, to: '' }, a.package ? { package: true } : {})) - 1;
            loads[si].load.push(i);
            open.push(i);
          }
        }
      });
      run.steps.forEach((step, si) => {
        for (const a of step.actions.filter((x) => x.type === 'unload')) {
          const k = open.findIndex((i) => lines[i].contractID === a.contractID && lines[i].cargo === a.cargo && lines[i].qty === a.qty && loads.findIndex((l) => l.load.includes(i)) < si);
          if (k < 0) continue;
          const i = open.splice(k, 1)[0];
          lines[i].to = step.stationID;
          loads[si].unload.push(i);
        }
      });
    }
    return { ship, lines, steps: run.steps.map((step, si) => ({ stationID: step.stationID, leg: step.leg, load: loads[si].load, unload: loads[si].unload })) };
  }

  function viewRun() {
    const run = state.run;
    const progress = runProgress();
    const nextIndex = run.steps.findIndex((step) => step.actions.some((a) => !a.done));
    const jobTitle = (id) => {
      const c = state.contracts.find((x) => x.id === id);
      return c ? c.title || c.cargoName || '' : '';
    };
    const checks = (step, si) =>
      step.actions.map((a, ai) =>
        '<label class="check' + (a.done ? ' done' : '') + (ui.ticked && ui.ticked.get(si + ':' + ai) > Date.now() ? ' ticked' : '') + '"><input type="checkbox" data-run="' + si + ':' + ai + '"' + (a.done ? ' checked' : '') + '>' +
        '<span class="verb">' + (a.type === 'unload' ? 'Unload' : 'Load') + '</span><span>' + esc(amountText(a.qty, a.package)) + esc(a.cargo) +
        ' <span class="for">' + (a.type === 'load' ? 'for ' + esc(a.to) + ', ' : '') + esc(jobTitle(a.contractID)) + '</span></span></label>'
      ).join('');
    const where = (step) => (step.leg > 0 ? esc(scoring.formatDistance(step.leg)) + ' quantum, ' : '') + (step.external ? 'external elevator' : step.needsElevator ? 'elevator not confirmed' : 'hangar landing');

    let hero;
    if (nextIndex < 0) {
      hero =
        '<div class="tile green hero span-3 on-colour"><div class="label">Every load and unload is ticked</div>' +
        '<p class="headline">Run complete</p><div class="row"><button class="btn solid" data-action="run-end">Finish run</button></div></div>';
    } else {
      const step = run.steps[nextIndex];
      hero =
        '<div class="tile red span-3 on-colour' + (ui.goUntil > Date.now() ? ' go' : '') + '"><div class="row"><div class="label">Stop ' + (nextIndex + 1) + ' of ' + run.steps.length + ', ' + where(step) + '</div>' +
        '<button class="btn small push" data-action="run-stop" data-id="' + nextIndex + '">Tick all</button></div>' +
        '<p class="headline" style="margin:18px 0 14px">' + esc(step.stationName) + '</p>' + checks(step, nextIndex) + '</div>';
    }

    // The hold at the next stop, as in the plan: the picture, which way to land, and the order to move the loads.
    let holdTile = '';
    const asPlan = nextIndex >= 0 ? runAsPlan(run) : null;
    if (asPlan) {
      const kit = holdKit(asPlan, new Map(state.contracts.map((c) => [c.id, c])));
      const step = asPlan.steps[nextIndex];
      // Ticked so far at this stop, as plan lines: the checklist lists unloads then loads, each in the plan's order.
      const acts = run.steps[nextIndex].actions;
      const done = new Set();
      acts.filter((a) => a.type === 'unload').forEach((a, k) => { if (a.done && step.unload[k] != null) done.add(step.unload[k]); });
      acts.filter((a) => a.type === 'load').forEach((a, k) => { if (a.done && step.load[k] != null) done.add(step.load[k]); });
      if (kit.packed) {
        holdTile = '<div class="tile ink span-4 route-tile run-hold"><div class="row"><h2>Hold at stop ' + (nextIndex + 1) + '</h2>' +
          (kit.rampNote(nextIndex) ? '<span class="ramp push">' + esc(kit.rampNote(nextIndex)) + '</span>' : '') + '</div>' +
          '<div class="stops"><div class="stop"><div class="manifest">' + kit.holdPicture(nextIndex, done) +
          '<div class="moves"><div><div class="col-label">Unload</div>' + kit.moveList(step.unload, false, kit.unloadGroups(nextIndex).map((g) => Object.assign({}, g, { n: 0 })), done) + '</div>' +
          '<div><div class="col-label">Load, in this order</div>' + kit.moveList(step.load, true, kit.loadGroups(nextIndex), done) + '</div></div></div></div></div></div>';
      }
    }

    const others = run.steps
      .map((step, si) => {
        if (si === nextIndex) return '';
        const complete = step.actions.every((a) => a.done);
        return (
          '<div class="tile ' + (complete ? 'outline' : '') + '"><div class="row"><div><div class="route">' + (si + 1) + '. ' + esc(step.stationName) +
          (complete ? '<span class="chip green">Done</span>' : '') + '</div><div class="muted small">' + where(step) + '</div></div>' +
          '<button class="btn small quiet push" data-action="run-stop" data-id="' + si + '">' + (complete ? 'Untick all' : 'Tick all') + '</button></div>' +
          (complete ? '<details class="fold"><summary>Show what was done here</summary>' + checks(step, si) + '</details>' : checks(step, si)) + '</div>'
        );
      })
      .join('');

    return (
      '<div class="bento">' + hero +
      stat('', 'Done so far', progress.done + '<small>of ' + progress.total + '</small>', esc(run.shipName),
        '<div class="bar"><div style="width:' + (progress.total ? Math.round((progress.done / progress.total) * 100) : 0) + '%"></div></div>' +
        (nextIndex < 0 ? '' : '<div class="row" style="margin-top:14px"><button class="btn small" data-action="run-end">End run early</button></div>')) +
      // The same map as the plan. A run started before the start was kept begins at its first stop.
      routeMapTile(run.startID || (run.steps[0] && run.steps[0].stationID), run.steps.map((step) => ({ stationID: step.stationID, leg: step.leg,
        pick: step.actions.some((a) => a.type === 'load'), drop: step.actions.some((a) => a.type === 'unload') })), nextIndex < 0 ? '' : String(nextIndex + 1)).replace('map-tile', 'map-tile run-map') +
      holdTile +
      '</div><div class="stack section">' + others + '</div>'
    );
  }

  // ---- Where you are: system, then station or planet, then outpost ---------------------

  const systemLabel = (system) => String(system).replace(/\s+system$/i, '').replace(/^./, (c) => c.toUpperCase());

  function herePicker() {
    // Before the first sync there is no location list, so offer the stations named in jobs.
    if (!state.locations.length) {
      return '<label>I am at<select data-bind="currentLocationID">' +
        options([['auto', 'Not set']].concat(state.stations.map((s) => [s.id, s.name])), state.currentLocationID) + '</select></label>';
    }
    const station = state.currentLocationID === 'auto' ? null : state.stations.find((s) => s.id === state.currentLocationID);
    const path = station && station.locationID ? locations.pickerPath(station.locationID, state.locations) : null;
    if (path) ui.here = path;
    const here = ui.here;
    const opt = (value, label, selected) => '<option value="' + esc(value) + '"' + (selected ? ' selected' : '') + '>' + esc(label) + '</option>';
    const atID = path ? station.locationID : '';

    let html = '<label>System<select data-here="system">' + opt('', 'Not set', !here.system) +
      locations.systemsOf(state.locations).map((s) => opt(s, systemLabel(s), s === here.system)).join('') + '</select></label>';
    if (!here.system) return html;

    const places = locations.placesIn(here.system, state.locations);
    const group = (label, items) => (items.length ? '<optgroup label="' + esc(label) + '">' + items.join('') + '</optgroup>' : '');
    html += '<label>Station or planet<select data-here="place">' + opt('', 'Choose', !here.bodyID && !atID) +
      group('Stations', places.stations.map((l) => opt('loc:' + l.id, l.name, !here.bodyID && l.id === atID))) +
      group('Planets and moons', places.bodies.map((l) => opt('body:' + l.id, l.name, l.id === here.bodyID))) +
      places.flat.map((l) => opt('loc:' + l.id, l.name, l.id === atID)).join('') + '</select></label>';
    if (here.bodyID) {
      html += '<label>Outpost<select data-here="outpost">' + opt('', 'Choose', !atID) +
        locations.outpostsOf(here.bodyID, state.locations).map((l) => opt('loc:' + l.id, l.name, l.id === atID)).join('') + '</select></label>';
    }
    // A station read from a job that matched no known location cannot be shown in the lists.
    if (station && !path) html += '<span class="muted small" style="padding-bottom:9px">At ' + esc(station.name) + '</span>';
    return html;
  }

  // Where you are is needed to plan (the route starts there) and to read a
  // place name that exists in two systems. It is known once it is a place with
  // a starmap position.
  const HERE_STALE_MS = 2 * 60 * 60 * 1000;
  const hereKnown = () => state.currentLocationID !== 'auto' && stationHasPosition(state.currentLocationID);
  function confirmHere() {
    state.hereConfirmedAt = new Date().toISOString();
    ui.hereConfirmed = true;
  }
  // Worth asking again: not confirmed since the app was opened, or not for two hours.
  const hereStale = () => hereKnown() && (!ui.hereConfirmed || !state.hereConfirmedAt || Date.now() - new Date(state.hereConfirmedAt).getTime() > HERE_STALE_MS);

  function pickHere(level, value) {
    const locationID = value.startsWith('loc:') ? value.slice(4) : '';
    const loc = locationID ? state.locations.find((l) => l.id === locationID) : null;
    if (level === 'system') ui.here = { system: value, bodyID: null };
    else if (level === 'place') ui.here = { system: ui.here.system, bodyID: value.startsWith('body:') ? value.slice(5) : null };
    state.currentLocationID = loc ? stationIDForLocation(loc) : 'auto';
    state.hereFrom = 'you';
    if (loc) confirmHere();
  }

  // ---- Game.log: followed while the app is open (see core/gamelog.js) -----------------
  // ui.log: { status: 'off' | 'looking' | 'reading' | 'missing' | 'error', path, error,
  //           place: { text, name, time } (the last place the log named), missions: Map of
  //           missionId -> { title, company, contract }, unmatched: [{ missionId, title }] }
  // The log tells where you last used a terminal, and which contracts you accepted,
  // finished, failed or dropped. Jobs are matched by title, then by the game's mission ID.

  const titleKey = (title) => String(title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  async function startGameLog() {
    if (!api.gameLogStart) return;
    if (!state.gameLogOn) {
      await api.gameLogStop();
      ui.log = { status: 'off', missions: new Map(), unmatched: [] };
      return;
    }
    const file = state.gameLogPath || (await api.gameLogDefault());
    ui.log = { status: file ? 'looking' : 'missing', path: file || '', missions: new Map(), unmatched: [] };
    if (!file) return;
    const result = await api.gameLogStart(file);
    if (!result || !result.ok) ui.log.status = 'missing';
  }

  function logPlace(event) {
    const place = gamelog.placeFromCode(event.code);
    const loc = gamelog.matchPlace(place, state.locations, locations);
    ui.log.place = { text: place ? place.text : event.code, name: loc ? loc.name : '', time: event.time };
    if (!loc) return false;
    // While game telemetry is giving the place, it is the better source: it names the place itself.
    if (ui.tele && ui.tele.status === 'connected' && ui.tele.placed) return false;
    // A place you chose yourself after the log's last mention stays.
    if (state.hereFrom === 'you' && state.hereConfirmedAt && event.time && new Date(state.hereConfirmedAt) > new Date(event.time)) return false;
    const id = stationIDForLocation(loc);
    const changed = state.currentLocationID !== id || state.hereFrom !== 'log';
    state.currentLocationID = id;
    state.hereFrom = 'log';
    // The game has seen you somewhere new, so the Trade tab follows the game again.
    if (changed) state.tradeUseHere = true;
    confirmHere();
    return changed;
  }

  // ---- Game telemetry: the game's own feed of where you are and what you have -------------
  // Where the game says you are, as a place the app knows. The hierarchy runs system, planet, moon, place;
  // only a station, outpost or landing zone counts, so flying past a planet does not move you.
  const HERE_KINDS = /station|outpost|landingzone|city|settlement|manmade/i;
  function telemetryPlace(hierarchy) {
    if (!hierarchy || hierarchy.length < 2 || !state.locations.length) return null;
    const system = String(hierarchy[0].name || '').toLowerCase();
    const inSystem = state.locations.filter((l) => String(l.system || '').toLowerCase() === system);
    const pool = inSystem.length ? inSystem : state.locations;
    for (let i = hierarchy.length - 1; i >= 1; i--) {
      const m = hierarchy[i].name ? locations.matchLocation(hierarchy[i].name, pool) : null;
      if (!m || m.how === 'region' || !HERE_KINDS.test(String(m.location.type || '').replace(/[^a-z]/gi, ''))) continue;
      // A loose match is trusted only for the innermost name.
      if (m.how === 'exact' || i === hierarchy.length - 1) return m.location;
    }
    return null;
  }
  // ---- The contract the game is tracking (from telemetry) ---------------------------------
  // The game sends its title, its top objective as text, how many objectives are done, and its time limit.
  // The objective is read with the same reader as a screenshot, only there is nothing to misread.
  function trackedParts(text) {
    const t = String(text || '').trim();
    const read = t ? parser.parse([{ text: 'PRIMARY OBJECTIVES', x: 0.5, y: 0.3, w: 0.1, h: 0.02 }, { text: t, x: 0.5, y: 0.34, w: 0.4, h: 0.02 }]) : null;
    const line = read && read.lines && read.lines[0];
    const collect = /Collect\s+(.+?)\s+from\s+(.+?)\.?\s*$/i.exec(t);
    return { deliver: line && line.to ? { cargo: line.cargo || '', qty: line.qty || null, to: line.to } : null,
      collect: collect ? { cargo: collect[1].trim(), from: collect[2].trim() } : null };
  }
  const stationPlace = (stationID) => { const st = state.stations.find((x) => x.id === stationID); return st && st.locationID ? st.locationID : ''; };
  const placeKnown = (stationID) => !!stationPlace(stationID);
  // The job the tracked contract is. Titles repeat (three "Junior Hauler..." at once), so cargo and places decide between twins.
  function trackedJobFor(tc, parts) {
    const key = titleKey(tc.title);
    const sameTitle = (c) => { const k = titleKey(c.title); return k === key || (k.length >= 12 && (key.startsWith(k) || k.startsWith(key))); };
    const open = state.contracts.filter((c) => !FINISHED.has(c.status) && c.status !== 'available' && sameTitle(c));
    if (open.length <= 1) return open[0] || null;
    const want = parts.deliver || parts.collect;
    if (!want) return null;
    const placeID = resolveLocation(parts.deliver ? parts.deliver.to : parts.collect.from).id;
    const fits = open.filter((c) => planner.cargoRows(c).some((r) => String(r.cargo || '').toLowerCase() === want.cargo.toLowerCase() &&
      (!placeID || stationPlace(parts.deliver ? r.toStationID : r.fromStationID) === placeID) && (!parts.deliver || !parts.deliver.qty || !r.qty || r.qty === parts.deliver.qty)));
    return fits.length === 1 ? fits[0] : null;
  }
  // Blanks in a job are filled from the tracked objective. What was read or typed is never overwritten.
  function fillFromTracked(job, parts) {
    let changed = false;
    const rows = Array.isArray(job.lines) ? job.lines : null;
    if (rows && !rows.length && parts.deliver) {
      const f = contractFields({ title: job.title, faction: job.faction, containerSize: job.containerSize, credits: job.rewardKnown === false ? '' : job.credits, rep: job.rep, riskLevel: job.riskLevel, requiresExternalCargo: job.requiresExternalCargo, status: job.status },
        [{ cargo: parts.deliver.cargo, qty: parts.deliver.qty, from: parts.collect ? parts.collect.from : '', to: parts.deliver.to }]);
      Object.assign(job, { lines: f.lines, cargoName: f.cargoName, quantity: f.quantity, originStationID: f.originStationID, destinationStationID: f.destinationStationID });
      return true;
    }
    const row = rows && rows.length === 1 && !rows[0].package ? rows[0] : !rows ? job : null;
    if (!row) return false;
    const toKey = rows ? 'toStationID' : 'destinationStationID', fromKey = rows ? 'fromStationID' : 'originStationID';
    if (parts.deliver) {
      if (!placeKnown(row[toKey])) { row[toKey] = stationIDForName(parts.deliver.to); job.destinationStationID = row[toKey]; changed = true; }
      if (parts.deliver.qty && rows && !row.qty) { row.qty = parts.deliver.qty; job.quantity = parts.deliver.qty; changed = true; }
      if (parts.deliver.qty && !rows && !job.quantity) { job.quantity = parts.deliver.qty; changed = true; }
      if (parts.deliver.cargo && rows && !row.cargo) { row.cargo = parts.deliver.cargo; job.cargoName = parts.deliver.cargo; changed = true; }
    }
    if (parts.collect && !placeKnown(row[fromKey])) { row[fromKey] = stationIDForName(parts.collect.from); job.originStationID = row[fromKey]; changed = true; }
    return changed;
  }
  // A tracked delivery that is still not a job 20 seconds on (no screenshot read came through) is added from what the game says.
  function scheduleTrackedAdd(tc, parts) {
    if (!parts.deliver) return;
    const key = titleKey(tc.title) + '|' + parts.deliver.cargo + '|' + parts.deliver.to + '|' + parts.deliver.qty;
    if (ui.trackAddKey === key) return;
    ui.trackAddKey = key;
    clearTimeout(ui.trackAddTimer);
    ui.trackAddTimer = setTimeout(() => {
      const now = ui.tracked;
      if (!now || now.jobID || titleKey(now.title) !== titleKey(tc.title) || !(ui.tele && ui.tele.status === 'connected')) return;
      if (((ui.log && ui.log.unmatched) || []).some((u) => u.reading)) { ui.trackAddKey = ''; return; }
      if (trackedJobFor(tc, parts)) return;
      const f = contractFields({ title: tc.title, faction: tc.giver || '', status: 'accepted', credits: '' },
        [{ cargo: parts.deliver.cargo, qty: parts.deliver.qty, from: parts.collect ? parts.collect.from : '', to: parts.deliver.to }]);
      const job = Object.assign({ id: newID(), notes: 'From game telemetry' }, f, { needsReview: true }, tc.endsAt ? { deadline: tc.endsAt } : {});
      state.contracts.push(job);
      ui.tracked.jobID = job.id; ui.tracked.sig = '';
      save();
      setStatus('Added "' + tc.title + '" from the game. Its reward and pick up are not known: check it.');
      if (!$('#draft-dialog').open) render();
    }, 20000);
  }
  // Ticks a job's run steps when the game shows them done: 'load' ticks its pick ups, 'all' its drop offs too.
  // Nothing is ever unticked. With no run going, the job's status moves on instead. A green flash says "move on".
  function autoTick(contractID, which) {
    const job = state.contracts.find((c) => c.id === contractID);
    let any = false;
    const run = state.run;
    if (run && run.contractIDs.includes(contractID)) {
      run.steps.forEach((step, si) => step.actions.forEach((act, ai) => {
        if (act.contractID !== contractID || act.done || (which !== 'all' && act.type !== 'load')) return;
        act.done = true; any = true;
        (ui.ticked = ui.ticked || new Map()).set(si + ':' + ai, Date.now() + 6000);
      }));
      if (any) syncRunProgress();
    } else if (job && !FINISHED.has(job.status)) {
      const next = which === 'all' ? 'completed' : 'inTransit';
      if (which === 'all' || ['accepted', 'traveling', 'docked', 'loading'].includes(job.status)) { job.status = next; any = true; }
    }
    if (any) { ui.goUntil = Date.now() + 2600; ui.goJob = contractID; }
    return any;
  }
  // What the tracked contract says is done: its pick up (an objective finished, or deliveries counted), or all of it.
  // What the tracked contract says is done. The game's exact signal for a finished pick up is not documented, so any of these counts:
  // an objective more marked done, an objective gone from the list, the top objective changing from Collect to Deliver,
  // or deliveries counted. A drop off is done when the count reaches the total, or every objective is done.
  function tickFromTracked(job, tc, prev) {
    const count = /(\d+)\s*\/\s*(\d+)\W{0,2}SCU/i.exec(tc.objective || '');
    const delivered = count ? Number(count[1]) : 0, wanted = count ? Number(count[2]) : 0;
    if ((tc.total > 0 && tc.done >= tc.total) || (wanted > 0 && delivered >= wanted)) return autoTick(job.id, 'all');
    const loads = state.run ? [].concat(...state.run.steps.map((st) => st.actions)).filter((x) => x.contractID === job.id && x.type === 'load').length : 1;
    const collecting = (t) => /^\W*Collect\b/i.test(t || '');
    const moved = prev && prev.jobID === job.id && (tc.done > prev.done || (prev.total > 0 && tc.total < prev.total) || (collecting(prev.objective) && !collecting(tc.objective)));
    if (tc.done >= Math.max(1, loads) || delivered > 0 || moved) return autoTick(job.id, 'load');
    return false;
  }
  // Every change of the tracked contract, kept for the debug report: what the game said, and what the app made of it.
  function noteTracked(tc, job, ticked) {
    const entry = { at: new Date().toISOString(), title: tc.title, objective: tc.objective, done: tc.done, total: tc.total, job: job ? job.title + ' (' + job.status + ')' : 'no matching job', ticked: !!ticked };
    state.trackedTrail = (state.trackedTrail || []).concat([entry]).slice(-60);
  }
  function applyTracked(tc) {
    if (!tc || !tc.title) { const had = !!ui.tracked; ui.tracked = null; return had; }
    const parts = trackedParts(tc.objective);
    const job = trackedJobFor(tc, parts);
    const sig = JSON.stringify([tc, job && job.id]);
    if (ui.tracked && ui.tracked.sig === sig) return false;
    const prev = ui.tracked && titleKey(ui.tracked.title) === titleKey(tc.title) ? ui.tracked : null;
    ui.tracked = { sig, jobID: job ? job.id : '', title: tc.title, objective: tc.objective, done: tc.done, total: tc.total, endsAt: tc.endsAt };
    if (job) {
      if (tc.endsAt && job.deadline !== tc.endsAt) job.deadline = tc.endsAt;
      fillFromTracked(job, parts);
      noteTracked(tc, job, tickFromTracked(job, tc, prev));
    } else { noteTracked(tc, null, false); scheduleTrackedAdd(tc, parts); }
    return true;
  }
  // "2 h 5 min left", red when under 20 minutes. '' when the job has no time limit.
  function timeLeftHTML(endsAt) {
    if (!endsAt) return '';
    const mins = Math.round((endsAt - Date.now()) / 60000);
    if (mins <= 0) return '<span class="chip time-left bad">Time is up</span>';
    const text = mins >= 2880 ? Math.round(mins / 1440) + ' days' : mins >= 60 ? Math.floor(mins / 60) + ' h ' + (mins % 60) + ' min' : mins + ' min';
    return '<span class="chip time-left' + (mins < 20 ? ' bad' : '') + '">' + text + ' left</span>';
  }
  // Deadlines count down, so the Deliveries screen is redrawn now and then while one is showing.
  setInterval(() => {
    if (ui.tab !== 'plan' || !state.contracts.some((c) => c.deadline && !FINISHED.has(c.status))) return;
    const busy = $('#draft-dialog').open || (document.activeElement && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName));
    if (!busy) render();
  }, 30000);

  function startTelemetry() {
    if (!api.setTelemetry || !ui.teleAvailable) return;
    if (!state.telemetryOn) { ui.tele = null; ui.tracked = null; }
    api.setTelemetry({ enabled: !!state.telemetryOn, passphrase: state.telemetryPass || '', port: Number(state.telemetryPort) || 2942 });
  }
  function onTelemetry(message) {
    const was = ui.tele || {};
    ui.tele = { status: message.status, error: message.error || '', summary: message.summary || null, placed: false, placeName: '' };
    let changed = was.status !== message.status || was.error !== (message.error || '');
    if (message.status !== 'connected' && ui.tracked) { ui.tracked = null; changed = true; }
    const s = message.summary;
    if (s && s.inGame) {
      const loc = telemetryPlace(s.location);
      if (loc) {
        ui.tele.placed = true; ui.tele.placeName = loc.name;
        const id = stationIDForLocation(loc);
        if (state.currentLocationID !== id || state.hereFrom !== 'log') {
          state.currentLocationID = id; state.hereFrom = 'log'; state.tradeUseHere = true; ui.tradeCache = null; changed = true;
        }
        confirmHere();
      } else { ui.tele.placed = !!was.placed && was.status === 'connected'; ui.tele.placeName = was.placeName || ''; }
      // "I can spend" follows your balance, so plans are sized to what you have.
      if (s.balance != null && s.balance !== ui.teleBalance) {
        ui.teleBalance = s.balance;
        if (Number(state.tradeBudget) !== s.balance) { state.tradeBudget = s.balance; ui.tradeCache = null; changed = true; }
      }
      // The ship you are flying becomes the Trade ship, when it is one of yours.
      const flying = s.vehicle && (s.vehicle.className || s.vehicle.name) ? s.vehicle.className + '|' + s.vehicle.name : '';
      if (flying && flying !== ui.teleFlying) {
        const slug = String(s.vehicle.className || '').toLowerCase().replace(/_/g, '-');
        const named = String(s.vehicle.name || '').toLowerCase();
        const ship = activeShips().find((x) => slug && x.slug === slug) || activeShips().find((x) => named && String(x.name || '').toLowerCase() === named);
        if (ship && state.tradeShipID !== ship.id) { state.tradeShipID = ship.id; ui.tradeCache = null; changed = true; }
      }
      ui.teleFlying = flying;
      // Quantum: where the drive is pointed, checked against the next stop of a trade run.
      const q = s.quantum && /ALIGNING|TRAVELING/.test(s.quantum.state || '') && s.quantum.destination ? s.quantum.destination.name : '';
      if (q !== (ui.teleHeading || '')) { ui.teleHeading = q; changed = true; }
      if (applyTracked(s.contract)) changed = true;
      if (was.placeName !== ui.tele.placeName || (was.summary && was.summary.balance) !== s.balance) changed = true;
    }
    if (!changed) return;
    save();
    const busy = $('#draft-dialog').open || (document.activeElement && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName));
    if (!busy) render();
  }
  function viewTelemetry() {
    if (!ui.teleAvailable) return ''; // only where the telemetry reader is present
    const t = ui.tele || { status: 'off' };
    const s = t.summary;
    const lines = {
      off: 'Off.',
      missing: 'A part is missing. Close the app and start it again with start-test.bat.',
      nopass: 'Paste the passphrase below.',
      connecting: 'Connecting.',
      waiting: 'Waiting for Star Citizen. In the game, Game Telemetry must be set to Yes.',
      passphrase: 'The game did not accept the passphrase. Copy it again from the game.',
      connected: s && !s.inGame ? 'Connected. Waiting for you to load in.' : 'Connected.',
    };
    const rows = t.status === 'connected' && s && s.inGame
      ? (s.player ? '<li><span>Player</span><span class="amount">' + esc(s.player) + '</span></li>' : '') +
        '<li><span>Place</span><span class="amount">' + esc(t.placeName || ((s.location || []).map((l) => l.name).filter(Boolean).slice(-1)[0] || 'not known') + (t.placeName ? '' : ' (not a stop)')) + '</span></li>' +
        (s.balance != null ? '<li><span>Balance</span><span class="amount">' + fmt(s.balance) + ' aUEC</span></li>' : '') +
        (s.vehicle && s.vehicle.name ? '<li><span>Flying</span><span class="amount">' + esc(s.vehicle.name) + '</span></li>' : '')
      : '';
    return '<div class="tile span-4"><h2>Game telemetry</h2>' +
      '<ul class="list"><li><span>Status</span><span class="amount">' + esc(lines[t.status] || lines.off) + (t.error && t.status !== 'missing' ? ' ' + esc(t.error) : '') + '</span></li>' + rows + '</ul>' +
      '<div class="checks"><label class="check-line"><input type="checkbox" data-bind="telemetryOn"' + (state.telemetryOn ? ' checked' : '') + '><span>Use game telemetry for where I am, my balance and my ship</span></label></div>' +
      (state.telemetryOn ? '<label class="field tele-pass"><span class="muted small">Passphrase</span><input type="text" autocomplete="off" spellcheck="false" data-bind="telemetryPass" value="' + esc(state.telemetryPass || '') + '" placeholder="Paste it here"></label>' +
        '<p class="muted small">In the game: Options, then Comms, FOIP, VR &amp; Head Tracking. Set Game Telemetry to Yes and click Game Telemetry Passphrase to copy it.</p>' : '') + '</div>';
  }

  // Every accept the app sees this session, and what it did with it (for the debug report).
  function noteAccept(event, what) {
    const lagMs = event.time ? Date.now() - new Date(event.time).getTime() : null;
    ui.acceptLog = (ui.acceptLog || []).concat([{ at: new Date().toISOString(), logTime: event.time || null, lagMs, title: event.title, missionId: event.missionId || null, what }]).slice(-40);
    if (state.debug && lagMs != null && lagMs < 60000) setStatus('Accept seen ' + Math.round(lagMs / 1000) + ' s after the game logged it: ' + what);
  }

  function logAccepted(event) {
    const info = ui.log.missions.get(event.missionId) || {};
    info.title = event.title;
    ui.log.missions.set(event.missionId, info);
    if (!event.missionId) return false;
    const acceptedAt = event.time ? new Date(event.time).getTime() : 0;
    if (Date.now() - acceptedAt < 15000) newestAccept = Math.max(newestAccept, acceptedAt);
    // Only delivery work is tracked; other contracts are not jobs in this app.
    const delivery = info.contract ? gamelog.isDeliveryJob(info) : true;
    // ui.log.unmatched holds every delivery contract open in the game this session. The note shows
    // the ones no job is linked to, worked out when it is drawn, so a job removed later shows up again.
    if (delivery && !ui.log.unmatched.some((u) => u.missionId === event.missionId)) ui.log.unmatched.push({ missionId: event.missionId, title: event.title });
    if (state.contracts.some((c) => c.missionId === event.missionId)) { noteAccept(event, 'already a job'); return false; }
    const key = titleKey(event.title);
    const same = state.contracts.filter((c) => !c.missionId && !FINISHED.has(c.status) && titleKey(c.title) === key);
    const job = same.find((c) => c.status === 'available') || same[0];
    if (!job) {
      if (!delivery) { noteAccept(event, 'not a delivery job'); return false; }
      // Accepted just now (not a replay of the log when the app opens): read the contract off the screen.
      const fresh = event.time && Date.now() - new Date(event.time).getTime() < 15000;
      if (fresh && state.autoCapture && info.contract && api.captureSource) { noteAccept(event, 'capturing'); queueCapture(event, info); }
      else noteAccept(event, !fresh ? 'too late to capture (over 15 s)' : !state.autoCapture ? 'auto capture off' : !info.contract ? 'contract type not in the log yet' : 'capture not available');
      return false;
    }
    noteAccept(event, 'linked to the job "' + job.title + '"');
    job.missionId = event.missionId;
    if (job.status === 'available') job.status = 'accepted';
    return true;
  }

  // ---- Watching the game's screen ------------------------------------------------------
  // While auto-reading is on and the game is running, a low-rate feed of the game window
  // stays open (the same kind of capture OBS makes; nothing touches the game). Opening a
  // feed of a 4K window took about 3.5 s (29 Nov 2026), too slow to start at each accept.
  //
  // When a contract is accepted, frames are kept from 2 to 6 s after it, one a second,
  // and no longer once the next contract is accepted (the screen then shows that one).
  // Reading comes afterwards from the kept frames, so a slow read never makes the app miss
  // the screen. The newest kept frame that shows the right title is used: the mobiGlas
  // types the objectives in letter by letter, so the newest is the most complete.
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const FEED_FPS = 2;
  // The game window is at least this wide. The Easy Anti-Cheat splash, also called
  // Star Citizen, is 1200 wide, and text at that size cannot be read.
  const MIN_GAME_WIDTH = 1280;
  const GRAB_AT_MS = [2000, 3000, 4000, 5000, 6000];
  let feed = null; // { stream, video, source, close }
  let feedOpening = null;
  let newestAccept = 0; // time of the newest contract accepted while the app was watching

  async function openFeed(source) {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: source.id, maxWidth: 7680, maxHeight: 4320, maxFrameRate: FEED_FPS } },
    });
    const video = document.createElement('video');
    video.muted = true;
    video.srcObject = stream;
    await video.play();
    for (let i = 0; i < 60 && !video.videoWidth; i++) await sleep(50);
    return { stream, video, source, close: () => stream.getTracks().forEach((track) => track.stop()) };
  }

  // True when the frame is all black (the game window in fullscreen mode can come back black).
  const probe = document.createElement('canvas');
  function isBlack(video) {
    probe.width = 64;
    probe.height = 36;
    const ctx = probe.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(video, 0, 0, 64, 36);
    const data = ctx.getImageData(0, 0, 64, 36).data;
    let total = 0;
    for (let i = 0; i < data.length; i += 4) total += data[i] + data[i + 1] + data[i + 2];
    return total / (data.length / 4) / 3 < 4;
  }

  const feedLive = () => feed && feed.stream.getVideoTracks().some((track) => track.readyState === 'live');
  function closeFeed() {
    if (feed) feed.close();
    feed = null;
  }
  // Opens the feed on the game window if the game is running. Returns the feed, or null.
  // check: also look again at which windows exist, and move to a better one (run every 20 s).
  function ensureFeed(check) {
    if (feedLive() && !check) return Promise.resolve(feed);
    if (feedOpening) return feedOpening;
    feedOpening = (async () => {
      try {
        let source = await api.captureSource(false, true);
        // A lookup that found nothing at all (not even a screen) is tried once more.
        if (source && !source.ok && !/not running/.test(source.error || '')) source = await api.captureSource(false, true);
        if (!source || !source.ok) {
          if (/not running/.test((source && source.error) || '')) closeFeed();
          return feedLive() ? feed : null;
        }
        // Still on a game window that exists and is game sized: keep it.
        if (feedLive() && feed.source.kind === 'window' && (source.ids || []).includes(feed.source.id) && feed.video.videoWidth >= MIN_GAME_WIDTH) return feed;
        // Try each window called Star Citizen and keep the biggest that is game sized and not black.
        let opened = null;
        for (const id of source.ids || [source.id]) {
          let tried = null;
          try {
            tried = await openFeed(Object.assign({}, source, { id }));
          } catch (error) {
            tried = null;
          }
          if (!tried) continue;
          const good = tried.video.videoWidth >= MIN_GAME_WIDTH && !isBlack(tried.video);
          if (good && (!opened || tried.video.videoWidth > opened.video.videoWidth)) {
            if (opened) opened.close();
            opened = tried;
          } else {
            tried.close();
          }
        }
        // No game-sized window that shows a picture: either the game is still starting (only the
        // splash is up) or it is in fullscreen mode and comes back black. Its screen is watched
        // instead, if that is game sized; otherwise this is tried again in 20 s.
        if (!opened) {
          source = await api.captureSource(true, false);
          if (source && !source.ok) source = await api.captureSource(true, false);
          if (!source || !source.ok) return null;
          opened = await openFeed(source);
          if (opened.video.videoWidth < MIN_GAME_WIDTH || isBlack(opened.video)) {
            opened.close();
            return feedLive() ? feed : null;
          }
        }
        closeFeed();
        feed = opened;
        return feed;
      } catch (error) {
        return null;
      } finally {
        feedOpening = null;
      }
    })();
    return feedOpening;
  }
  // With the live view on: kept open while the game log is read and auto-reading is on. Every 20 s
  // it is checked without any window lookup; only a view that closed, went black or shrank (the
  // game restarted, or only the start-up splash was up) looks for the game window again.
  // With the live view off: opened at each accept and closed once its frames are kept.
  let capturing = 0;
  function keepFeed() {
    const wanted = state.gameLogOn && state.autoCapture && api.captureSource;
    if (!wanted || (!state.liveView && !capturing)) { closeFeed(); return; }
    if (!state.liveView) return;
    const healthy = feedLive() && feed.video.videoWidth >= MIN_GAME_WIDTH && !isBlack(feed.video);
    if (!healthy) ensureFeed(true);
  }

  // Sounds, made here so there are no sound files. Short square-wave blips through a filter,
  // like a cockpit readout:
  //   'start'    two quick blips: an accepted contract was seen, hold the screen on it
  //   'tick'     one click a second while frames are kept, lower each time: the countdown
  //   'captured' a rising two-tone chirp: the screen is kept, you can move on
  //   'failed'   two low buzzes: nothing was added
  let audio = null;
  function blip(type, hz, at, length, level, filter, toHz) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    const shape = audio.createBiquadFilter();
    const start = audio.currentTime + at;
    osc.type = type;
    osc.frequency.setValueAtTime(hz, start);
    if (toHz) osc.frequency.exponentialRampToValueAtTime(toHz, start + length);
    shape.type = filter[0];
    shape.frequency.value = filter[1];
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(level, start + 0.004);
    gain.gain.setValueAtTime(level, start + length * 0.6);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    osc.connect(shape).connect(gain).connect(audio.destination);
    osc.start(start);
    osc.stop(start + length + 0.02);
  }
  function ping(kind, step) {
    if (!state.captureSound) return;
    try {
      audio = audio || new AudioContext();
      if (audio.state === 'suspended') audio.resume();
      if (kind === 'start') {
        blip('square', 1046, 0, 0.035, 0.07, ['lowpass', 3500]);
        blip('square', 1046, 0.07, 0.035, 0.07, ['lowpass', 3500]);
      } else if (kind === 'tick') {
        // step counts down to 1: each tick a little lower, so you hear it running out.
        blip('square', 1400 + 180 * (step || 1), 0, 0.018, 0.05, ['highpass', 900]);
      } else if (kind === 'captured') {
        blip('square', 1318, 0, 0.045, 0.08, ['lowpass', 4200]);
        blip('square', 1975, 0.055, 0.09, 0.08, ['lowpass', 4200], 2350);
      } else {
        blip('sawtooth', 165, 0, 0.13, 0.12, ['lowpass', 900]);
        blip('sawtooth', 130, 0.19, 0.2, 0.12, ['lowpass', 800]);
      }
    } catch (error) {
      // No sound is fine.
    }
  }

  // Frames for one accepted contract: one a second from 2 to 6 s after the accept, stopping
  // when a newer contract is accepted. Each is { bitmap, afterMs }.
  async function keepFrames(event) {
    const acceptedAt = new Date(event.time).getTime();
    const frames = [];
    capturing++;
    try {
      const ready = await ensureFeed();
      // Countdown: a sound and the seconds left in the status line, so you know when you can click away.
      const lastAt = acceptedAt + GRAB_AT_MS[GRAB_AT_MS.length - 1];
      const left = () => Math.max(1, Math.ceil((lastAt - Date.now()) / 1000));
      if (ready) { ping('start'); setStatus('Contract accepted: keep it on screen, ' + left() + ' s'); }
      for (const offset of ready ? GRAB_AT_MS : []) {
        const wait = acceptedAt + offset - Date.now();
        if (wait > 0) await sleep(wait);
        if (newestAccept > acceptedAt && Date.now() >= newestAccept) break;
        if (!feedLive() || isBlack(feed.video) || feed.video.videoWidth < MIN_GAME_WIDTH) continue;
        frames.push({ bitmap: await createImageBitmap(feed.video), afterMs: Date.now() - acceptedAt, from: feed.source ? feed.source.from : '' });
        // A tick for each second still to go; the last frame gets the "captured" chirp instead.
        if (offset !== GRAB_AT_MS[GRAB_AT_MS.length - 1] && wait > -500) { ping('tick', left()); setStatus('Contract accepted: keep it on screen, ' + left() + ' s'); }
      }
    } finally {
      capturing--;
      if (!state.liveView && !capturing) closeFeed();
    }
    // A frame taken after the next accept shows that contract: dropped.
    const kept = frames.filter((frame) => !(newestAccept > acceptedAt && acceptedAt + frame.afterMs >= newestAccept));
    const note = (ui.acceptLog || []).find((a) => a.missionId === event.missionId && a.what === 'capturing');
    if (note) Object.assign(note, { frames: frames.length, kept: kept.length, feed: feed && feed.video ? { live: feedLive(), width: feed.video.videoWidth, from: feed.source ? feed.source.from : '' } : null });
    // Sound as soon as the frames are kept: the screen is no longer needed.
    ping(kept.length ? 'captured' : 'failed');
    if (kept.length) setStatus('Contract screen kept: you can move on. Reading it now.');
    return kept;
  }

  async function readFrame(frame, title) {
    const canvas = document.createElement('canvas');
    canvas.width = frame.bitmap.width;
    canvas.height = frame.bitmap.height;
    canvas.getContext('2d').drawImage(frame.bitmap, 0, 0);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const meta = { from: frame.from || '', liveView: !!state.liveView, width: canvas.width, height: canvas.height, frameAfterAcceptMs: frame.afterMs };
    const result = await api.readCapture(bytes, title, meta);
    return Object.assign(result || { ok: false }, { capture: meta });
  }

  // The Capture button: one frame of the game screen now, read like a screenshot. For when the
  // read after an accept failed, or for an offer you want to plan before taking it.
  async function captureNow() {
    if (!api.captureSource || !api.readCapture) return { ok: false, error: 'Capture works in the desktop app only.' };
    setStatus('Capturing the game screen');
    let frame = null;
    capturing++;
    try {
      if (await ensureFeed() && feedLive() && !isBlack(feed.video) && feed.video.videoWidth >= MIN_GAME_WIDTH) {
        frame = { bitmap: await createImageBitmap(feed.video), afterMs: 0, from: feed.source ? feed.source.from : '' };
      }
    } finally {
      capturing--;
      if (!state.liveView && !capturing) closeFeed();
    }
    if (!frame) { ping('failed'); return { ok: false, error: 'The game screen could not be captured. Is the game running? Borderless or windowed mode works.' }; }
    ping('captured');
    setStatus('Reading the captured screen');
    try {
      return await readFrame(frame, 'button');
    } finally {
      frame.bitmap.close();
    }
  }

  // One read at a time, in the order contracts were accepted. Frames are kept at once.
  let captureChain = Promise.resolve();
  function queueCapture(event, info) {
    const entry = ui.log.unmatched.find((u) => u.missionId === event.missionId);
    if (entry) entry.reading = true;
    const frames = keepFrames(event).catch(() => []);
    captureChain = captureChain.then(() => captureContract(event, info, frames)).catch(() => {});
  }

  async function captureContract(event, info, framesPromise) {
    const log = ui.log;
    const entry = log.unmatched.find((u) => u.missionId === event.missionId);
    const done = (message) => {
      if (entry) entry.reading = false;
      if (message) setStatus(message);
      if (!$('#draft-dialog').open) render();
    };
    const frames = await framesPromise;
    let result = null;
    let draft = null;
    try {
      if (!frames.length) return done('The game screen could not be captured for "' + event.title + '". Borderless or windowed mode works. Add it from a screenshot.');
      // Newest first; at most three reads, spread back through the kept frames.
      const order = frames.length <= 3 ? frames.slice().reverse() : [frames[frames.length - 1], frames[Math.floor((frames.length - 1) / 2)], frames[0]];
      for (const frame of order) {
        result = await readFrame(frame, event.title);
        if (!result || !result.ok || !result.lines || !result.lines.length) continue;
        const read = parser.parse(result.lines);
        if (gamelog.titleOnScreen(result.lines, event.title, read.title)) { draft = read; break; }
      }
    } finally {
      frames.forEach((frame) => frame.bitmap.close());
    }
    if (!draft) {
      ping('failed');
      if (result && !result.ok && result.error) return done('Could not read the accepted contract off the screen: ' + result.error + ' Open it in the game and press Capture below.');
      return done('"' + event.title + '" was not on screen in the seconds after it was accepted, so nothing was added. Open it in the game and press Capture below.');
    }
    // Already added another way while this was reading.
    if (state.contracts.some((c) => c.missionId === event.missionId)) return done('');
    // A courier or package job the reader found no loads in: one package row, places to check.
    if (gamelog.isPackageJob(info) && !(draft.lines && draft.lines.length)) {
      draft.lines = [{ cargo: 'Package', qty: null, package: true, from: draft.origin || '', to: draft.destination || '' }];
    }
    tidyDraftLocations(draft);
    draft.title = event.title; // the log has the exact title
    if (!draft.faction && info.company) draft.faction = info.company;
    const fields = contractFields(Object.assign({}, draft, { status: 'accepted' }), draft.lines);
    state.contracts.push(Object.assign({ id: newID(), notes: 'Read from the screen when accepted in the game' }, fields, { needsReview: true, missionId: event.missionId }));
    save();
    done('Added "' + event.title + '" from the game, read with ' + result.engine + '. Check its loads and places.');
  }

  function logEnded(event) {
    ui.log.unmatched = ui.log.unmatched.filter((u) => u.missionId !== event.missionId);
    const job = event.missionId && state.contracts.find((c) => c.missionId === event.missionId);
    if (!job) return false;
    const status = event.result === 'complete' ? 'completed' : 'abandoned';
    if (job.status === status) return false;
    job.status = status;
    job.endedInGame = event.result; // 'complete' | 'failed' | 'abandoned'
    if (event.result === 'complete') autoTick(job.id, 'all'); // the game says it is done: tick its steps in the run
    return true;
  }

  function onGameLog(message) {
    if (!ui.log || !ui.log.missions) ui.log = { missions: new Map(), unmatched: [] };
    const log = ui.log;
    const before = log.status + '|' + (log.place ? log.place.text : '') + '|' + log.unmatched.length;
    log.status = message.status;
    log.path = message.path || log.path;
    log.error = message.error || '';
    if (message.reset) { log.missions = new Map(); log.unmatched = []; }
    let changed = false;
    let lastPlace = null;
    for (const event of message.events || []) {
      if (event.type === 'location') lastPlace = event;
      else if (event.type === 'contractInfo') log.missions.set(event.missionId, Object.assign(log.missions.get(event.missionId) || {}, { company: event.company, generator: event.generator, contract: event.contract }));
      else if (event.type === 'accepted') changed = logAccepted(event) || changed;
      else if (event.type === 'ended') changed = logEnded(event) || changed;
    }
    if (lastPlace) { log.lastPlace = lastPlace; changed = logPlace(lastPlace) || changed; }
    if (changed) save();
    const after = log.status + '|' + (log.place ? log.place.text : '') + '|' + log.unmatched.length;
    if (!changed && before === after) return;
    // Not while you are typing or a dialog is open: the redraw would take your place. The next redraw shows it.
    const busy = $('#draft-dialog').open || (document.activeElement && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName));
    if (!busy) render();
  }

  // Clearing jobs, or Dismiss on the note, means you are done with every contract the game
  // log has shown so far: none of them is listed again, also after the app is reopened.
  function dismissOpenGameContracts() {
    const ids = ((ui.log && ui.log.unmatched) || []).map((u) => u.missionId);
    state.dismissedMissions = [...new Set((state.dismissedMissions || []).concat(ids))].slice(-300);
  }


  // Contracts accepted in game that are not jobs here yet.
  function unmatchedNote() {
    const dismissed = new Set(state.dismissedMissions || []);
    const list = ((ui.log && ui.log.unmatched) || []).filter((u) => !dismissed.has(u.missionId) && !state.contracts.some((c) => c.missionId === u.missionId));
    if (!list.length) return '';
    const reading = list.filter((u) => u.reading);
    const waiting = list.filter((u) => !u.reading);
    return '<div class="tile outline" style="margin-bottom:12px">' +
      (reading.length ? '<p class="small" style="margin:0">Reading the screen for ' + reading.map((u) => '<strong>' + esc(u.title) + '</strong>').join(', ') + '.</p>' : '') +
      (waiting.length ? '<p class="small" style="margin:' + (reading.length ? '6px' : '0') + ' 0 0">Accepted in the game, not in the app yet: ' +
        waiting.map((u) => '<strong>' + esc(u.title) + '</strong>').join(', ') + '. Open each in the game and press Capture below to add it. ' +
        '<button class="btn quiet small" data-action="dismiss-unmatched">Dismiss</button></p>' : '') + '</div>';
  }

  // On the web: the section shown greyed, with what it does and where to get the app.
  const DESKTOP_URL = 'https://github.com/caselat/citizen-ship/releases/latest/download/Citizen-Ship.exe';
  const INSTALLER_URL = 'https://github.com/caselat/citizen-ship/releases/latest/download/Citizen-Ship-Setup.exe';
  function desktopOnlyTile(title, what) {
    return '<div class="tile span-4 desktop-only"><div class="row"><h2>' + title + '</h2><span class="badge-desktop">Desktop app only</span></div>' +
      '<p class="muted">' + what + '</p>' +
      '<div class="row"><button class="btn solid" data-action="get-desktop">Get the desktop app</button></div></div>';
  }

  function viewGameLog() {
    if (api.platform === 'web') return desktopOnlyTile('Game log and capture', 'Follows where you are and the contracts you accept, and reads contracts off the game screen as you accept them. A browser is not allowed to read the game\'s files or screen.');
    const log = ui.log || { status: state.gameLogOn ? 'looking' : 'off' };
    const time = (iso) => (iso ? new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '');
    const lines = {
      off: 'Off.',
      looking: 'Looking for the file.',
      missing: state.gameLogPath ? 'The file is not there: ' + state.gameLogPath : 'Game.log is not in the usual place. Choose it below.',
      error: 'Could not read the file. ' + (log.error || ''),
      reading: 'Reading ' + (log.path || 'Game.log') + '.',
    };
    let place = '';
    if (log.status === 'reading' && log.place) {
      place = log.place.name
        ? '<li><span>Last place</span><span class="amount">' + esc(log.place.name) + (log.place.time ? ', ' + esc(time(log.place.time)) : '') + '</span></li>'
        : '<li><span>Last place</span><span class="amount">' + esc(log.place.text) + ' (not in the location list)</span></li>';
    }
    const tracked = state.contracts.filter((c) => c.missionId && !FINISHED.has(c.status)).length;
    return '<div class="tile span-4"><h2>Game log</h2>' +
      '<ul class="list"><li><span>Status</span><span class="amount">' + esc(lines[log.status] || lines.looking) + '</span></li>' + place +
      (log.status === 'reading' ? '<li><span>Open jobs matched to the game</span><span class="amount">' + tracked + '</span></li>' : '') + '</ul>' +
      '<div class="row" style="margin-top:14px">' +
      (state.gameLogOn ? '<button class="btn" data-action="gamelog-pick">Choose file</button>' : '') +
      (state.gameLogOn && state.gameLogPath ? '<button class="btn" data-action="gamelog-default">Use the usual place</button>' : '') +
      '<button class="btn" data-action="gamelog-toggle">' + (state.gameLogOn ? 'Turn off' : 'Turn on') + '</button></div>' +
      (state.gameLogOn ? '<div class="checks">' +
        '<label class="check-line"><input type="checkbox" data-action="autocapture-toggle"' + (state.autoCapture ? ' checked' : '') + '><span>Add contracts as you accept them</span></label>' +
        (state.autoCapture ? '<label class="check-line"><input type="checkbox" data-action="liveview-toggle"' + (state.liveView ? ' checked' : '') + '><span>Live view (faster capture, 1 to 3% CPU)</span></label>' +
          '<div class="check-line"><label><input type="checkbox" data-action="capturesound-toggle"' + (state.captureSound ? ' checked' : '') + '><span>Capture sounds</span></label><button class="btn quiet small" data-action="capturesound-test">Play</button></div>' : '') +
        '</div>' : '') + '</div>';
  }

  // ---- Plan: what to take, in which ship, in what order --------------------------------

  // The route on a map: where the run starts, then every stop in order. Used by the plan and,
  // once a run has started, by the run checklist. stops: [{ stationID, leg, pick, drop }].
  // focus: the label of the stop to show first when the route crosses systems (the next stop during a run).
  function routeMapTile(startID, stops, focus) {
    const placeOf = (stationID) => {
      const st = state.stations.find((x) => x.id === stationID);
      return st && st.locationID ? state.locations.find((l) => l.id === st.locationID) : null;
    };
    const roleClass = (r) => (r.pick && r.drop ? 'both' : r.pick ? 'pick' : r.drop ? 'drop' : '');
    // The planet, belt or kind of place a stop is at, for the legend.
    const areaOf = (loc) => routeMap.areaOf(loc, state.locations, allJumps());
    const mapStops = [{ label: 'Start', name: stationName(startID), loc: placeOf(startID), key: startID }]
      .concat(stops.map((step, i) => ({ label: String(i + 1), name: stationName(step.stationID), loc: placeOf(step.stationID), key: step.stationID, pick: step.pick, drop: step.drop })));
    // Drawn at the size shown, so the text stays full size. Numbers only on the map; the legend names them.
    // One system at a time, full size. When the route crosses systems, a button for each panel switches between them.
    // Where you are now, from the game log or your pick: marked on the map and in the list.
    const hereID = state.currentLocationID && state.currentLocationID !== 'auto' ? state.currentLocationID : null;
    const maps = routeMap.routeMaps(mapStops, state.locations, allJumps(), { width: 640, height: 520, numbersOnly: true, scenery: true,
      here: hereID, hereLoc: hereID ? placeOf(hereID) : null, hereName: hereID ? stationName(hereID) : '' });
    if (!maps.svg.length) return '';
    const routeKey = mapStops.map((s) => s.key).join('>');
    const focusAt = focus ? maps.labels.findIndex((ls) => ls.includes(focus)) : -1;
    if (!ui.mapPick || ui.mapPick.key !== routeKey || ui.mapPick.focus !== focus) ui.mapPick = { key: routeKey, focus, index: Math.max(0, focusAt) };
    const shown = Math.min(ui.mapPick.index, maps.svg.length - 1);
    const stopsText = (ls) => ls.map((l) => (l === 'Start' ? 'start' : l)).join(', ');
    const tabs = maps.svg.length > 1
      ? '<div class="seg map-tabs">' + maps.systems.map((sys, i) => '<button class="btn small-btn' + (i === shown ? ' solid' : '') + '" data-action="map-panel" data-id="' + i + '">' +
          esc(sys.charAt(0).toUpperCase() + sys.slice(1)) + (maps.labels[i].length ? ' <span class="map-tab-stops">' + esc(stopsText(maps.labels[i])) + '</span>' : ' <span class="map-tab-stops">passing through</span>') + '</button>').join('') + '</div>'
      : '';
    // Starting where the first stop is: one legend row, not two.
    const startHere = stops.length && stops[0].stationID === startID;
    const missing = mapStops.filter((s) => !s.loc).map((s) => s.name);
    const keyMark = (cls, text) => '<span class="n' + (cls ? ' ' + cls : '') + '">' + esc(text) + '</span>';
    // The first row shown for where you are (the Start row is hidden when the first stop is the start).
    const youRow = hereID ? mapStops.findIndex((t, i) => t.key === hereID && !(i === 0 && startHere)) : -1;
    return '<div class="tile ink span-4 map-tile"><div class="row"><h2>Map</h2>' + tabs + '</div>' +
      '<div class="map-row"><div class="maps one">' + maps.svg[shown] + '</div><div>' +
      '<div class="map-roles">' + keyMark('pick', '') + 'Pick up' + keyMark('drop', '') + 'Drop off' + keyMark('both', '') + 'Both</div><ol class="map-key">' +
      (hereID && !mapStops.some((s) => s.key === hereID) ? '<li>' + keyMark('you', 'You') + '<span>' + esc(stationName(hereID)) + '<span class="you">You are here</span></span><span></span></li>' : '') +
      mapStops.map((s, i) => (!i && startHere ? '' : '<li>' + (i ? keyMark(roleClass(s), s.label) : keyMark('start', 'Start')) + '<span>' + esc(s.name) + (i === 1 && startHere ? ' <span class="here">Start</span>' : '') +
        (i === youRow ? '<span class="you">You are here</span>' : '') +
        (areaOf(s.loc) ? '<div class="muted small">' + esc(areaOf(s.loc)) + '</div>' : '') + '</span><span class="muted num">' + (i && stops[i - 1].leg > 0 ? esc(scoring.formatDistance(stops[i - 1].leg)) : '') + '</span></li>')).join('') +
      '</ol></div></div>' + (missing.length ? '<div class="warn">Not on the map, position unknown: ' + esc(missing.join(', ')) + '</div>' : '') + '</div>';
  }

  // The hold for a planned run: the packed layout, the picture after each stop, which way
  // to land, and the loads in the order to move them. Used by the plan and by a run in
  // progress. best: { ship, lines, steps } as the planner gives them; byID: jobs by id.
  function holdKit(best, byID) {
    const none = '<span class="muted">nothing</span>';
      const styleOf = glyphs.distinctStyles(best.lines.map((l) => l.cargo));
      const boxOf = (line) => { const c = byID.get(line.contractID); return line.box || (c ? c.containerSize : null); };
      const block = (line, widthPercent) => {
        const split = glyphs.boxes(line.qty, boxOf(line));
        const boxes = split ? ', ' + split.count + (split.count === 1 ? ' box of ' : ' boxes of ') + boxOf(line) + ' SCU' : ', box size not known';
        const title = amountText(line.qty, line.package) + line.cargo + (line.package ? ', no hold space needed' : boxes);
        const open = '<span class="cargo-block" title="' + esc(title) + '" style="width:' + widthPercent + '%;--c:' + styleOf(line.cargo).colour + '">';
        if (!split) return open + '<i></i></span>';
        // Too many boxes to draw one by one: fine stripes instead.
        if (split.count > 96) return open.replace('class="cargo-block"', 'class="cargo-block fine"').replace('">', ';--box:' + split.percent + '%">') + '</span>';
        return open + '<i></i>'.repeat(split.count) + '</span>';
      };
      const hold = glyphs.holdRows(best);
      // Where every box goes, stop by stop, when the ship's grid shape is known.
      const gridRecord = cargoGrids.findGrid(best.ship.name, null, best.ship.cargoCapacity);
      // The layout is planned for the whole run at once, and remembered: a big hold takes a moment.
      const packKey = gridRecord ? JSON.stringify([gridRecord.name, best.lines.map((l, i) => [l.qty, l.package ? 1 : 0, boxOf(l)]), best.steps.map((st) => [st.load, st.unload])]) : '';
      if (gridRecord && (!ui.packCache || ui.packCache.key !== packKey)) ui.packCache = { key: packKey, packed: cargoGrids.pack(best, gridRecord, (i) => boxOf(best.lines[i])) };
      const packed = gridRecord ? ui.packCache.packed : null;
      const exitsKnown = packed && packed.grids.some((g) => g.known);
      // A frame ship is always drawn whole, every bay round the spine, so you can see where each load is.
      const onFrame = packed && packed.grids.some((g) => g.top);
      // Loads in the order they go on, and come off, at a stop: one numbered group per load.
      // Numbers only when the order matters: one step means no numbers.
      const loadGroups = (index) => {
        const groups = packed ? cargoGrids.groupsOf(packed.stops[index].loadOrder) : [];
        return groups.some((g) => g.n > 1) ? groups : groups.map((g) => Object.assign({}, g, { n: 0 }));
      };
      const unloadGroups = (index) => (packed ? cargoGrids.groupsOf(packed.stops[index].unloadOrder) : []);
      // Only the bays this run uses are drawn, the same ones at every stop, so a small load is drawn large.
      const usedBays = packed ? [...new Set(packed.stops.flatMap((st) => st.aboard.concat(st.unloaded).map((b) => b.grid)))] : [];
      // Every bay is drawn, so you can see the whole hold; the ones this run leaves empty are pale.
      const unusedBays = packed ? packed.grids.map((g) => g.index).filter((i) => !usedBays.includes(i)) : [];
      // The drawing looks from the +x, +z side. When the main bay's ramp is on the far side, turn the ship round.
      const mainBay = packed && usedBays.length ? packed.grids[usedBays.slice().sort((a, b) => packed.stops.reduce((n, st) => n + st.aboard.filter((x) => x.grid === b).length, 0) - packed.stops.reduce((n, st) => n + st.aboard.filter((x) => x.grid === a).length, 0))[0]] : null;
      const rampAway = !!(mainBay && mainBay.known && mainBay.dir < 0);
      // done: lines already ticked off at this stop during a run. Those loads are drawn as
      // already aboard and lose their numbers; those unloads are gone from the picture.
      const holdPicture = (index, done) => {
        const was = packed.stops[index];
        const at = done && done.size ? Object.assign({}, was, { loaded: was.loaded.filter((b) => !done.has(b.line)), unloaded: was.unloaded.filter((b) => !done.has(b.line)) }) : was;
        const svg = holdView.holdSVG(packed.grids, at, {
          faint: unusedBays,
          turn: rampAway,
          colourOf: (line) => styleOf(best.lines[line].cargo).colour,
          title: (b, kind) => b.size + ' SCU ' + best.lines[b.line].cargo + ', for ' + stationName(best.lines[b.line].to) + (kind === 'new' ? ', loaded here' : kind === 'gone' ? ', comes off here' : ', already aboard'),
          labels: loadGroups(index).filter((g) => g.n && !(done && done.has(g.line))).map((g) => ({ n: g.n, boxes: g.boxes })),
          maxWidth: onFrame ? 520 : 460, maxHeight: onFrame ? 320 : unusedBays.length ? 260 : 210, label: 'Hold after stop ' + (index + 1),
        });
        const notes = [];
        if (at.touching && at.touching.length) {
          const name = (id) => { const c = byID.get(id); return c ? c.faction || c.title || 'a job' : 'a job'; };
          notes.push('<div class="muted small">Not enough room to keep a gap between ' + at.touching.map(([a, b]) => esc(name(a)) + ' and ' + esc(name(b))).join(', ') + ' here. Check labels as you load.</div>');
        }
        if (at.offGrid.length) notes.push('<div class="warn">' + at.offGrid.length + (at.offGrid.length === 1 ? ' box has' : ' boxes have') + ' no spot that keeps every load reachable. Carry ' + (at.offGrid.length === 1 ? 'it' : 'them') + ' loose by the ramp, or drop a job.</div>');
        // A frame ship also gets the end-on view, so each bay round the spine can be told apart.
        const end = onFrame ? holdView.frameSVG(packed.grids, at, {
          colourOf: (line) => styleOf(best.lines[line].cargo).colour,
          title: (b, kind) => b.size + ' SCU ' + best.lines[b.line].cargo + ', for ' + stationName(best.lines[b.line].to) + (kind === 'new' ? ', loaded here' : kind === 'gone' ? ', comes off here' : ', already aboard'),
          maxWidth: 420, maxHeight: 260, label: 'Bays after stop ' + (index + 1) + ', seen from the nose',
        }) : '';
        return '<div class="hold-pic">' + (end ? '<div class="hold-views">' + svg + end + '</div>' : svg) + notes.join('') + '</div>';
      };
      // Which way to land, from the ramp the cargo at this stop goes through.
      const RAMP = { nose: 'Nose ramp: land nose toward the elevator', tail: 'Tail ramp: land tail toward the elevator', side: 'Side door: land side-on to the elevator', outside: 'Outside frame: tractor boxes on and off by hand, outermost first' };
      const rampNote = (index) => (packed ? packed.stops[index].exits.map((e) => RAMP[e]).filter(Boolean).join('. ') : '');
      const leavesAtStop = new Map();
      best.steps.forEach((step, i) => step.unload.forEach((line) => { if (!leavesAtStop.has(line)) leavesAtStop.set(line, i); }));
      const jobName = (line) => { const c = byID.get(best.lines[line].contractID); return c ? c.faction || c.title || '' : ''; };
      const widest = Math.max(1, ...hold.map((row) => row.total));
      // One load as a row of aligned cells: colour, SCU, cargo, box size and,
      // when loading for more than one place, where it is going.
      const lineText = (i, loading, n) => {
        const line = best.lines[i];
        const drop = leavesAtStop.has(i) ? ' (stop ' + (leavesAtStop.get(i) + 1) + ')' : '';
        const detail = [jobName(i), loading ? 'for ' + stationName(line.to) + drop : ''].filter(Boolean).join(', ');
        return (packed ? '<span class="order">' + (n ? n : '') + '</span>' : '') +
          '<span class="swatch" style="background:' + styleOf(line.cargo).colour + '"></span>' +
          '<span class="num">' + esc(line.package ? 'Package' : fmt(line.qty) + ' SCU') + '</span><span>' + esc(line.cargo) + '</span>' +
          '<span class="muted">' + (line.package ? '' : boxOf(line) ? 'up to ' + esc(boxOf(line)) + ' SCU boxes' : '') + '</span>' +
          '<span class="muted">' + esc(detail) + '</span>';
      };
      // With a planned layout, loads are listed in the order to move them, numbered
      // like the boxes in the drawing. Packages and anything without a spot come last.
      // done: lines ticked off during a run, shown dimmed.
      const moveList = (indexes, loading, groups, done) => {
        if (!indexes.length) return none;
        const ordered = (groups || []).map((g) => [g.line, g.n]);
        const seen = new Set(ordered.map(([line]) => line));
        indexes.filter((i) => !seen.has(i)).forEach((i) => ordered.push([i, 0]));
        return '<div class="lines' + (packed ? ' ordered' : '') + '">' + ordered.map(([i, n]) => (done && done.has(i) ? lineText(i, loading, n).replace(/<span class="/g, '<span class="is-done ').replace(/<span>/g, '<span class="is-done">') : lineText(i, loading, n))).join('') + '</div>';
      };
    return { styleOf, boxOf, block, hold, widest, packed, exitsKnown, onFrame, loadGroups, unloadGroups, unusedBays, holdPicture, rampNote, moveList, none };
  }

  function viewPlan() {
    if (state.run) return viewRun();

    const shipOptions = [['auto', 'Compare my ships']].concat(activeShips().slice(0, 400).map((s) => [s.id, s.name]));
    const controls =
      '<div class="filters">' +
      '<label>Priority<select data-bind="priority">' + options(scoring.PRIORITIES.map((p) => [p, p]), state.priority) + '</select></label>' +
      '<label>Ship<select data-bind="selectedShipID">' + options(shipOptions, state.selectedShipID) + '</select></label>' +
      herePicker() +
      (activeShips().some(shipExternalOnly) ? '<label class="dock-check" title="Treat any stop with no loading dock listed as one a Hull C, D or E cannot use"><input type="checkbox" data-bind="loadingDocksOnly"' + (state.loadingDocksOnly ? ' checked' : '') + '><span>Loading docks only</span></label>' : '') +
      '</div>' +
      '<details class="more"' + (ui.tuneOpen ? ' open' : '') + ' data-fold="tuneOpen"><summary>Tune</summary><div class="filters" style="margin-top:8px">' +
      '<label>How picky<select data-bind="planStyle">' +
      options([['best', 'Only the best rate'], ['balanced', 'Balanced'], ['everything', 'Everything that fits']], state.planStyle) + '</select></label>' +
      '<label>My minutes at an external elevator<input type="number" min="0" max="120" data-bind="minutesExternalStop" value="' + esc(state.minutesExternalStop) + '"></label>' +
      '<label>My minutes at a hangar stop<input type="number" min="0" max="120" data-bind="minutesHangarStop" value="' + esc(state.minutesHangarStop) + '"></label>' +
      '</div></details>' + unmatchedNote();

    // No plan without knowing where you are: the route starts there.
    const liveJobs = state.contracts.some((c) => !FINISHED.has(c.status));
    if (state.locations.length && liveJobs && !hereKnown()) {
      return controls + '<div class="tile outline"><div class="empty"><strong>Where are you?</strong>Choose where you are in the lists above. The plan starts from there, and a place name found in two systems is read as the one in your system.</div></div>';
    }
    const stillHere = hereStale()
      ? '<div class="tile outline" style="margin-bottom:12px"><div class="row" style="gap:12px;align-items:center"><span>Are you still at <strong>' + esc(stationName(state.currentLocationID)) + '</strong>?</span>' +
        '<button class="btn small light" data-action="here-yes">Yes</button><button class="btn small" data-action="here-no">No</button></div></div>'
      : '';

    const built = buildPlans();
    if (built.empty) {
      // No live jobs: just the heading. Any other reason (no ships, too many ships) is said as it is.
      const none = built.empty === 'No active contracts.';
      return controls + stillHere + '<div class="tile outline"><div class="empty"><strong>' + (none ? 'No active contracts' : 'Nothing to plan yet') + '</strong>' + (none ? '' : esc(built.empty)) + '</div></div>';
    }

    const best = built.plans[0];
    const byID = new Map(built.live.map((c) => [c.id, c]));
    const jobLine = (id, right) => {
      const c = byID.get(id);
      if (!c) return '';
      return '<li><span>' + routeHTML(scoring.routeStopIDs(c)) + (pickupIsHere(c) ? '<span class="chip green">Pick up here</span>' : '') +
        '<div class="muted small">' + esc(c.title || c.cargoName || '') + ', ' + fmt(c.quantity) + ' SCU</div>' + (right && right.note ? '<div class="small" style="margin-top:2px">' + esc(right.note) + '</div>' : '') + '</span>' +
        (right && right.amount ? '<span class="amount">' + right.amount + '</span>' : '') + '</li>';
    };
    const leftOut = (plan) =>
      plan.skipped.length ? '<ul class="list">' + plan.skipped.map((sk) => jobLine(sk.contractID, { note: sk.reason })).join('') + '</ul>' : '<p class="muted small">Nothing was left out.</p>';

    if (!best.ok) {
      return controls + stillHere + '<div class="bento"><div class="tile red hero span-2 on-colour"><div class="label">No workable plan</div><p class="headline" style="font-size:44px">' + esc(best.reason) + '</p><div></div></div>' +
        '<div class="tile span-2"><h2>Ignored</h2>' + leftOut(best) + '</div></div>';
    }

    const timed = (Number(state.minutesExternalStop) || 0) + (Number(state.minutesHangarStop) || 0) > 0;
    const kept = best.contractIDs.filter((id) => !best.acceptIDs.includes(id));
    const offerCount = built.live.filter((c) => c.status === 'available').length;
    const time = best.quantumMinutes == null ? 'unknown' : scoring.formatMinutes(best.quantumMinutes);

    // Cargo is grouped by where it is going, because two loads of the same
    // commodity for different places are easy to mix up.
    const destinations = [...new Set(best.lines.map((l) => l.to))];
    // The picture of the hold (see core/glyphs.js). Colour says which cargo,
    // width says how much, and every box is its own bar with a black cut
    // between bars. With no box size the block is one solid piece.
    const { block, hold, widest, packed, exitsKnown, onFrame, loadGroups, unloadGroups, unusedBays, holdPicture, rampNote, moveList, none } = holdKit(best, byID);
    const mixups = [];
    // An external-only ship is planned through stops whose elevators are unknown, with this warning.
    if (shipExternalOnly(best.ship)) {
      const unknown = [...new Set(best.steps.map((step) => step.stationID))].filter((id) => externalCargoAt(state.stations.find((st) => st.id === id)) !== true);
      if (unknown.length) mixups.push('The ' + best.ship.name + ' loads only at external freight elevators. Not confirmed at: ' + unknown.map(stationName).join(', ') + '. Check before you fly.');
    }
    best.steps.forEach((step) => {
      const byCargo = new Map();
      for (const i of step.load) {
        const line = best.lines[i];
        const key = line.cargo.toLowerCase();
        if (!byCargo.has(key)) byCargo.set(key, []);
        byCargo.get(key).push(line);
      }
      for (const lines of byCargo.values()) {
        if (new Set(lines.map((l) => l.to)).size > 1) {
          mixups.push('At ' + stationName(step.stationID) + ', ' + lines[0].cargo + ' goes to different places: ' +
            lines.map((l) => fmt(l.qty) + ' SCU for ' + stationName(l.to)).join(', ') + '. Bring each load up separately and tell them apart by SCU total.');
        }
      }
    });
    const stopKind = (stationID) => {
      const external = externalCargoAt(state.stations.find((st) => st.id === stationID)) === true;
      return external ? 'External elevator' : shipExternalOnly(best.ship) ? 'Elevator not confirmed' : 'Hangar landing';
    };
    const stops = best.steps.map((step, index) =>
      '<div class="stop"><div class="n">' + (index + 1) + '</div>' +
      '<div class="where"><div class="name">' + esc(stationName(step.stationID)) + '</div>' +
      '<div>' + (step.leg > 0 ? esc(scoring.formatDistance(step.leg)) + ', ' : '') + esc(stopKind(step.stationID)) + '</div>' +
      '<div>' + fmt(step.holdAfter) + ' SCU aboard</div>' + (rampNote(index) ? '<div class="ramp">' + esc(rampNote(index)) + '</div>' : '') + '</div>' +
      '<div class="manifest">' +
      (packed
        ? holdPicture(index)
        : '<div class="strip" role="img" aria-label="Hold after this stop: ' + fmt(step.holdAfter) + ' SCU">' +
          (hold[index].segments.length ? hold[index].segments.map((seg) => block(seg, (seg.qty / widest) * 100)).join('') : '<span class="empty-hold">Hold empty</span>') + '</div>') +
      '<div class="moves"><div><div class="col-label">Unload</div>' + moveList(step.unload, false, unloadGroups(index).map((g) => Object.assign({}, g, { n: 0 }))) + '</div>' +
      '<div><div class="col-label">Load</div>' + moveList(step.load, true, loadGroups(index)) + '</div></div>' +
      '</div></div>'
    ).join('');

    const mapTile = routeMapTile(state.currentLocationID, best.steps.map((step) => ({ stationID: step.stationID, leg: step.leg, pick: step.load.length > 0, drop: step.unload.length > 0 })));
    const holdNote = packed
      ? 'The hold after each stop, planned for the whole run so nothing is ever in the way. ' + (unusedBays.length ? 'Pale bays are not used on this run. ' : '') + 'Each job is kept as its own block with an empty cell around it when there is room. Load in the numbered order, ' + (onFrame ? 'from the spine outwards' : 'back to front') + '; loads with the same number can go in any order. Bright boxes go on at that stop, pale ones are already aboard, dashed ones come off. ' + (onFrame ? 'The shaded face is the side against the spine. Beside it, the same bays seen from the nose, numbered. ' : exitsKnown ? 'The heavy line is the ramp. ' : '') + 'Box sizes are the largest each contract allows, so the game may split loads differently.'
      : 'Hold after each stop. One bar is one box. The widest row is ' + fmt(widest) + ' of ' + fmt(best.ship.cargoCapacity) + ' SCU.';

    const compare = built.plans.length > 1
      ? '<details class="fold section"><summary>Compare ships</summary><div class="tile" style="margin-top:6px"><table><thead><tr><th>Ship</th><th class="num">Jobs</th><th class="num">Reward</th><th class="num">Quantum travel</th><th class="num">Quantum fuel</th>' +
        (timed ? '<th class="num">aUEC per hour</th>' : '') + '</tr></thead><tbody>' +
        built.plans.map((p) =>
          p.ok
            ? '<tr><td>' + esc(p.ship.name) + '</td><td class="num">' + p.contractIDs.length + '</td><td class="num">' + short(p.credits) + '</td><td class="num">' +
              (p.quantumMinutes == null ? 'unknown' : esc(scoring.formatMinutes(p.quantumMinutes))) + '</td><td class="num">' + short(p.fuel) + '</td>' + (timed ? '<td class="num">' + short(p.creditsPerHour) + '</td>' : '') + '</tr>'
            : '<tr><td>' + esc(p.ship.name) + '</td><td colspan="' + (timed ? 5 : 4) + '" class="muted small">' + esc(p.reason) + '</td></tr>'
        ).join('') + '</tbody></table><p class="muted small">Ranked by value per minute. Fuel is shown for comparison and is not priced in.</p></div></details>'
      : '';

    const headline = best.acceptIDs.length ? 'Take ' + best.acceptIDs.length + ' of ' + offerCount + ' offers' : kept.length === 1 ? 'Take your accepted job' : 'Take your ' + kept.length + ' accepted jobs';

    return (
      controls + stillHere +
      '<div class="bento">' +
      '<div class="tile lilac hero span-2 rows-2 on-colour"><div class="label">Best plan for ' + esc(state.priority) + '</div>' +
      '<div><p class="headline">' + esc(headline) + '</p><div style="margin-top:12px;font-size:18px">in the ' + esc(best.ship.name) + '</div></div>' +
      '<div class="row"><button class="btn solid" data-action="run-start">Start this run</button>' +
      (best.acceptIDs.length ? '<button class="btn" data-action="plan-accept">Mark as accepted</button>' : '') + '</div></div>' +
      stat('yellow', 'Reward', short(best.credits) + '<small>aUEC</small>', timed && best.creditsPerHour != null ? short(best.creditsPerHour) + ' per hour at your stop times' : '') +
      stat('pink', 'Reputation', '+' + short(best.rep), '') +
      stat('olive', 'Quantum travel', esc(time), esc(scoring.formatDistance(best.distance)) + ', ' + best.steps.length + ' stops' + (best.stopMinutes ? ', plus ' + esc(scoring.formatMinutes(best.stopMinutes)) + ' at stops' : '')) +
      stat('', 'Cargo capacity', fmt(best.peakLoad) + '<small>of ' + fmt(best.ship.cargoCapacity) + ' SCU</small>', '',
        '<div class="bar"><div style="width:' + Math.min(100, Math.round((best.peakLoad / Math.max(1, best.ship.cargoCapacity)) * 100)) + '%"></div></div>') +
      mapTile +
      '<div class="tile ink span-4 route-tile"><div class="row"><h2>Route</h2><span class="muted small push">' + esc(holdNote) + '</span></div>' + mixups.map((m) => '<div class="warn">' + esc(m) + '</div>').join('') + '<div class="stops">' + stops + '</div>' +
      '</div>' +
      '<div class="tile fog span-2 on-colour take-tile"><h2>' + (best.acceptIDs.length ? 'Take these' : 'Your jobs') + '</h2><ul class="list">' +
      best.acceptIDs.map((id) => jobLine(id, { amount: byID.get(id).rewardKnown === false ? '?' : short(byID.get(id).credits) })).join('') +
      kept.map((id) => jobLine(id, { amount: byID.get(id).rewardKnown === false ? '?' : short(byID.get(id).credits), note: best.acceptIDs.length ? 'Already accepted' : '' })).join('') + '</ul></div>' +
      '<div class="tile span-2"><h2>Ignored</h2>' + leftOut(best) + '</div>' +
      '</div>' + compare
    );
  }

  // ---- Jobs: every contract you have added ------------------------------------------------

  // Deliveries: add jobs at the top, the plan (or the run in progress) next, then the list of jobs.
  function viewDeliveries(scored) {
    const jobs = viewJobs(scored, true);
    // Adding jobs by hand or from saved images sits at the very bottom: most jobs come in from the game log or Ctrl+V.
    // The game is tracking a contract that is not one of the jobs here.
    const stray = ui.tracked && !ui.tracked.jobID
      ? '<div class="tile outline tracked-note"><span class="chip ink">Tracking in the game</span> <strong>' + esc(ui.tracked.title) + '</strong>' + (ui.tracked.objective ? '<span class="small">' + esc(ui.tracked.objective) + '</span>' : '') + timeLeftHTML(ui.tracked.endsAt) + '</div>' : '';
    if (!scored.length) return stray + jobs.body + jobs.bar; // nothing to plan until there is a job
    return stray + viewPlan() + '<h2 class="part-title">Jobs</h2>' + jobs.body + jobs.bar;
  }

  // With "Loading docks only" on: the stops of a job a Hull C, D or E cannot use, and which of your ships that is.
  function dockless(c) {
    if (!state.loadingDocksOnly) return null;
    const pick = state.ships.find((s) => s.id === state.selectedShipID);
    const ship = pick && shipExternalOnly(pick) ? pick : activeShips().find(shipExternalOnly);
    if (!ship) return null;
    const places = [...new Set(scoring.routeStopIDs(c))].filter((id) => externalCargoAt(state.stations.find((st) => st.id === id)) === false).map(stationName);
    return places.length ? { ship: ship.name, places } : null;
  }

  function viewJobs(scored, parts) {
    const together = (top, body) => (parts ? { bar: top, body } : top + body);
    const bar =
      '<div class="row jobs-bar" style="margin-top:14px">' + (api.platform === 'web'
        ? '<button class="btn is-desktop" data-action="get-desktop">Capture</button><button class="btn is-desktop" data-action="get-desktop">Open images</button><button class="btn" data-action="new-contract">Manual</button>'
        : '<button class="btn" data-action="capture-screen" title="Read the contract on the game screen now">Capture</button><button class="btn" data-action="open-image">Open images</button><button class="btn" data-action="new-contract">Manual</button>') +
      (scored.length ? '<button class="btn quiet push" data-action="clear-contracts">Clear all</button>' : '') + '</div>';
    if (!scored.length) {
      return together(bar, unmatchedNote() + '<div class="tile outline"><div class="empty"><strong>No jobs yet</strong>' + (api.platform === 'web' ? 'Add a contract with Manual below.' : 'Open a contract in the game, copy a screenshot of it and press Ctrl+V here, or choose Open images below. Several saved images can be opened at once.') + '</div></div>');
    }

    const cards = scored
      .map(({ contract: c, result: r }) => {
        const open = ui.open.has(c.id);
        const finished = FINISHED.has(c.status);
        const mine = !finished && c.status !== 'available';
        const cargo = cargoLines(c);
        const cargoKinds = new Set(cargo.map((l) => String(l.cargo).toLowerCase())).size;
        const rep = repInfo(c);
        const quantum = quantumText(r);
        const colour = (finished ? 'outline done' : mine ? 'fog on-colour' : '') + (ui.goJob === c.id && ui.goUntil > Date.now() ? ' go' : '');
        const tracking = !!(ui.tracked && ui.tracked.jobID === c.id);
        let html =
          '<div class="tile job ' + colour + '"><div><div class="route">' + routeHTML(scoring.routeStopIDs(c)) + '</div>' +
          '<div class="small"><span class="muted">' + esc([c.title, c.faction].filter(Boolean).join(', ')) + '</span>' +
          (c.status === 'available' ? '<span class="chip lilac">Offer</span>' : '') + (pickupIsHere(c) ? '<span class="chip green">Pick up here</span>' : '') +
          (tracking ? '<span class="chip ink">Tracking</span>' : '') + (finished ? '' : timeLeftHTML(c.deadline)) +
          '</div>' + (tracking && ui.tracked.objective ? '<div class="small tracking-line">' + esc(ui.tracked.objective) + (ui.tracked.total ? ' <span class="muted">' + ui.tracked.done + ' of ' + ui.tracked.total + ' done</span>' : '') + '</div>' : '') + '</div>' +
          '<div class="money"><div class="numeral">' + (c.rewardKnown === false ? '?' : short(c.credits)) + '<small>aUEC</small></div></div>' +
          '<div class="facts"><span>' + (packageOnly(c) ? '<b>Package</b> ' : '<b>' + fmt(c.quantity) + ' SCU</b> ') + (packageOnly(c) && !cargo.length && /^package$/i.test(c.cargoName || '') ? '' : cargo.length ? cargo.length + ' loads, ' + (cargoKinds === 1 ? esc(cargo[0].cargo) : cargoKinds + ' cargo types') : esc(c.cargoName)) + (c.containerSize ? ', ' + esc(c.containerSize) + ' SCU boxes' : '') + '</span>' +
          (rep.source === 'none' ? '<span>Rep unknown</span>' : '<span><b>+' + short(rep.rep) + '</b> rep</span>') +
          '<span>' + (quantum ? '<b>' + esc(quantum) + '</b>' : 'Travel time unknown') + '</span>' +
          '<span>' + esc(r.chosen.shipName) + '</span></div>' +
          '<div class="tools"><select aria-label="Status" data-status="' + esc(c.id) + '">' + options(STATUSES.map((st) => [st, st]), c.status) + '</select>' +
          '<button class="btn small quiet" data-action="edit" data-id="' + esc(c.id) + '">Edit</button>' +
          '<button class="btn small quiet" data-action="remove" data-id="' + esc(c.id) + '">Remove</button></div>';
        if (cargo.length) {
          const sameRoute = cargo.every((l) => l.from === cargo[0].from && l.to === cargo[0].to);
          html += '<div class="chips full">' + cargo.map((l) => '<span class="chip' + (mine ? ' ink' : '') + '">' + (l.package ? '' : (l.quantity == null ? '?' : fmt(l.quantity)) + ' ') + esc(l.cargo) + (sameRoute ? '' : ' to ' + esc(l.to || '?')) + '</span>').join('') + '</div>';
        }
        const noDock = !finished ? dockless(c) : null;
        if (noDock) html += '<div class="warn full bad-dock">No loading dock at ' + esc(noDock.places.join(', ')) + '. The ' + esc(noDock.ship) + ' cannot load or unload there.</div>';
        if (c.rewardKnown === false) html += '<div class="warn full">Reward was not read. Edit the job to enter it.</div>';
        const trips = (r.chosen.reasons || []).find((reason) => reason.startsWith('Too small for one trip'));
        if (trips) html += '<div class="warn full">' + esc(r.chosen.shipName) + ': ' + esc(trips) + '.</div>';
        const twin = duplicateOf(c);
        if (twin) html += '<div class="warn full row" style="gap:12px;align-items:center">Looks like a second copy of a job already here (same reward, contractor and cargo).' +
          '<button class="btn small" data-action="merge" data-id="' + esc(c.id) + '" title="Keeps the copy with more cargo and removes the other">Merge the two</button></div>';
        if (r.distance == null) html += '<div class="warn full">' + esc(missingDistanceReason(c)) + '</div>';
        if (open) {
          const top = r.shipScores.slice(0, 8);
          html +=
            '<div class="why full' + (ui.motion === c.id ? ' enter' : '') + '"><strong>' + esc(r.chosen.shipName) + ', score ' + r.chosen.score.toFixed(1) + '</strong>' + reasonsList(r.chosen.reasons) +
            (rep.source === 'entered' || !rep.rep ? '' : '<p class="small muted">Rep is ' + esc(rep.label) + '.</p>') +
            '<table style="margin-top:8px"><tbody>' +
            top.map((sh) =>
              '<tr><td>' + esc(sh.shipName) + '</td><td class="num">' + sh.score.toFixed(1) + '</td><td class="num">' + (sh.minutes == null ? '' : esc(scoring.formatMinutes(sh.minutes))) + '</td>' +
              '<td class="small muted">' + esc(sh.reasons[0] || '') + '</td></tr>'
            ).join('') + '</tbody></table></div>';
        }
        return html + '</div>';
      })
      .join('');
    return together(bar, '<div class="stack">' + cards + '</div>');
  }

  // ---- Fleet --------------------------------------------------------------------------------

  function fleetRows() {
    const owned = new Set(state.ownedShipIDs);
    const fresh = new Set(state.newShipIDs);
    const query = ui.fleetSearch.trim().toLowerCase();
    const ships = state.ships.filter((s) => (!ui.ownedOnly || owned.has(s.id)) && (!query || s.name.toLowerCase().includes(query)));
    if (!ships.length) return '<div class="empty">' + (state.ships.length ? 'No ships match.' : 'No ships yet. Choose Sync now in Settings while online.') + '</div>';
    return (
      '<table class="fleet">' + cols([10, 54, 18, 18]) + '<thead><tr><th>Owned</th><th>Ship</th><th class="num">Cargo SCU</th><th class="num">Largest box</th></tr></thead><tbody>' +
      ships.map((s) =>
        '<tr><td><input type="checkbox" aria-label="Owned: ' + esc(s.name) + '" data-own="' + esc(s.id) + '"' + (owned.has(s.id) ? ' checked' : '') + '></td>' +
        '<td>' + esc(s.name) + (fresh.has(s.id) ? '<span class="chip green">New</span>' : '') + (s.notes ? '<div class="muted small">' + esc(s.notes) + '</div>' : '') + '</td>' +
        '<td class="num">' + fmt(s.cargoCapacity) + '</td><td class="num">' + (s.maxContainerSCU == null ? 'n/a' : esc(s.maxContainerSCU) + ' SCU') + '</td>' +
        '</tr>'
      ).join('') + '</tbody></table>'
    );
  }

  function viewFleet() {
    const owned = new Set(state.ownedShipIDs);
    const mine = state.ships.filter((s) => owned.has(s.id));
    const tiles = mine.length
      ? mine.map((s) =>
          stat('fog', esc(s.name), fmt(s.cargoCapacity) + '<small>SCU</small>',
            (s.maxContainerSCU == null ? 'Box size unknown' : 'Boxes up to ' + esc(s.maxContainerSCU) + ' SCU') +
            '')
        ).join('')
      : '<div class="tile outline span-4"><div class="empty"><strong>Tick the ships you own</strong>Plans and recommendations then come from your own fleet instead of every ship in the game.</div></div>';
    return (
      '<div class="bento">' + tiles + '</div>' +
      '<div class="tile section"><div class="row"><h2>All ships</h2>' +
      '<input type="search" id="fleet-search" placeholder="Search" value="' + esc(ui.fleetSearch) + '" style="width:220px;margin-left:10px">' +
      '<label class="inline small"><input type="checkbox" id="owned-only"' + (ui.ownedOnly ? ' checked' : '') + '> Owned only</label>' +
      '<span class="muted small push">' + state.ships.length + ' ships</span></div>' +
      '<div class="fleet-list" id="fleet-list">' + fleetRows() + '</div>' +
      '</div>'
    );
  }

  // ---- Loadout: a ship's weapons, what they do and where to buy them ------------------
  //
  // Everything shown comes from a loadout record fetched for that ship (see
  // core/loadout.js). Damage figures are the wiki's own. A missing value is
  // shown as "not known", never filled in.

  const DAMAGE_COLOURS = { energy: '#01adff', physical: '#f7b41b', distortion: '#9a6be0', thermal: '#ff7c00', biochemical: '#00b57e', stun: '#ff7aac' };
  const damageColour = (type) => DAMAGE_COLOURS[type] || '#d2d2d2';
  const known = (value, unit) => (value == null ? '-' : fmt(value) + (unit || ''));
  const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
  const capital = (word) => String(word).replace(/^./, (c) => c.toUpperCase());
  // What the wiki's labels mean in plain words. These explain the label; the label itself is data.
  const MOUNT_WORDS = { Gimbal: 'Gimbal mount, which swivels to help you aim', Rack: 'Missile rack', Turret: 'Turret, which rotates to follow a target' };
  const MOUNT_UNIT = { Rack: 'rack', Turret: 'turret' };
  const OPERATOR_WORDS = { Pilot: 'fired by the pilot', InTurret: 'fired by a gunner sitting in it', Crew: 'fired by a crew member' };
  const SIGNAL_WORDS = { Electromagnetic: 'electromagnetic signature', Infrared: 'heat (infrared signature)', CrossSection: 'cross-section signature' };

  function loadoutShips() {
    const owned = new Set(state.ownedShipIDs);
    // "(saved)" only for a ship whose build you saved as equipped, not one whose stock loadout was fetched.
    const mark = (id) => { const b = state.builds[id]; return b && b.equipped && Object.keys(b.equipped).length ? ' (saved)' : ''; };
    const saved = (s) => mark(s.id);
    const mine = state.ships.filter((s) => owned.has(s.id));
    const rest = state.ships.filter((s) => !owned.has(s.id));
    const group = (label, ships) => (ships.length ? '<optgroup label="' + label + '">' + ships.map((s) =>
      '<option value="' + esc(s.id) + '"' + (s.id === ui.loadoutShipID ? ' selected' : '') + '>' + esc(s.name) + saved(s) + '</option>').join('') + '</optgroup>' : '');
    // A saved loadout whose ship is no longer in the catalogue is still offered.
    const orphans = Object.keys(state.loadouts).filter((id) => !state.ships.some((s) => s.id === id));
    return '<option value="">Choose a ship</option>' + group('My ships', mine) + group('All ships', rest) +
      orphans.map((id) => '<option value="' + esc(id) + '"' + (id === ui.loadoutShipID ? ' selected' : '') + '>' + esc(state.loadouts[id].shipName || id) + mark(id) + '</option>').join('');
  }

  // ---- The build: what is in each slot. Stock unless you fit something else. ---------

  const ammoText = (g) => (g.rounds != null ? fmt(g.rounds) + ' rounds' : g.capacitor && g.capacitor.shots != null ? 'None needed' : 'not known');
  const SIGNAL_SHORT = { Electromagnetic: 'Electromagnetic', Infrared: 'Heat', CrossSection: 'Cross-section' };
  const sizeText = (slot) => (slot && slot.maxSize != null ? (slot.minSize === slot.maxSize ? 'S' + slot.maxSize : 'S' + slot.minSize + '-' + slot.maxSize) : 'S?');
  // A list you pick from: a fixed first column for the Add button, then the kind's own columns without its old button column.
  const pickCols = (widths) => '<colgroup><col style="width:84px">' + widths.slice(0, -1).map((w) => '<col style="width:' + w + '%">').join('') + '</colgroup>';
  const cols = (widths) => '<colgroup>' + widths.map((w) => '<col style="width:' + w + '%">').join('') + '</colgroup>';
  const versus = (now, next) => (now > 0 && Math.abs(next - now) >= 0.5 ? (next > now ? 'Up ' : 'Down ') + Math.abs(Math.round(((next - now) / now) * 100)) + '% from stock' : 'Stock');

  // A build saved by the earlier goal-based version (it has a goal) starts again at stock.
  // picks: the part you chose for a slot. equipped: the picks you have confirmed are bought and fitted.
  const buildFor = (shipID) => { const saved = state.builds[shipID]; const ok = saved && saved.goal === undefined; return { picks: (ok && saved.picks) || {}, equipped: (ok && saved.equipped) || {}, bought: (ok && saved.bought) || {} }; };
  // A chosen part goes Planned, then Bought (ticked on the shopping list), then Equipped.
  const rowState = (row) => (row.owned ? 'equipped' : row.choice && buildFor(ui.loadoutShipID).bought[row.choice.uuid] ? 'bought' : 'planned');
  // The location id of where you are, when it has a starmap position.
  function hereLocationID() {
    if (!hereKnown()) return null;
    const station = state.stations.find((st) => st.id === state.currentLocationID);
    return station ? station.locationID : null;
  }
  // "You are here", "228 km", "24 Gm" or "1 jump away".
  // Every place that sells a part, one line each at that place's lowest price: nearest first when
  // where you are is known, otherwise cheapest first. For the twirl-downs in Loadout.
  function partPlaces(part, ctx) {
    const best = new Map();
    for (const o of Array.isArray(part.offers) ? part.offers : []) {
      const key = o.placeID || o.place;
      if (!best.has(key) || o.price < best.get(key).price) best.set(key, o);
    }
    const rows = [...best.values()].map((o) => Object.assign({}, o, o.placeID && ctx.distanceTo ? ctx.distanceTo(o.placeID) || {} : {}));
    const far = (v) => (v.placeID && v.placeID === ctx.hereID ? -1 : v.distance == null ? Infinity : (v.jumps || 0) * 1e15 + v.distance);
    rows.sort((x, y) => (ctx.distanceTo ? far(x) - far(y) : 0) || x.price - y.price || x.place.localeCompare(y.place));
    const says = part.description ? '<p class="small says">' + esc(part.description) + '</p>' : '';
    if (!rows.length) return says + '<p class="muted small">Not sold in shops.</p>';
    return says + '<table class="places"><tbody>' + rows.map((v) => '<tr><td><b>' + esc(v.place) + '</b>' + (v.system ? '<span class="sys">' + esc(v.system) + '</span>' : '') + '</td><td>' + whereText(v, ctx.hereID) + '</td><td class="muted small">' + esc(v.shop || '') + '</td><td class="num">' + short(v.price) + '</td></tr>').join('') + '</tbody></table>';
  }
  const placesFold = (key, part, ctx, label) => {
    const n = new Set((Array.isArray(part.offers) ? part.offers : []).map((o) => o.placeID || o.place)).size;
    if (!n) return '';
    const open = ui.open.has(key);
    return '<button class="btn quiet fold-btn places-btn" data-action="toggle" data-id="' + esc(key) + '">' + (open ? '&minus;' : '+') + ' ' + (label || 'Sold at') + ' ' + plural(n, 'place') + '</button>' + (open ? partPlaces(part, ctx) : '');
  };
  // A small "where" link beside a part's name, and the list it opens. Shut unless clicked.
  const placesLink = (key, part, ctx) => {
    const sold = part && Array.isArray(part.offers) && part.offers.length;
    if (!sold) return { link: '', list: '' };
    const open = ui.open.has(key);
    return { link: ' <button class="where-link" data-action="toggle" data-id="' + esc(key) + '">' + (open ? 'hide shops' : 'shops') + '</button>', list: open ? '<div class="where-list">' + partPlaces(part, ctx) + '</div>' : '' };
  };
  const whereText = (v, hereID) => (v.placeID && v.placeID === hereID ? 'You are here' : v.distance == null ? '' : v.jumps ? plural(v.jumps, 'jump') + ' away' : v.distance < 1e8 ? fmt(v.distance / 1000) + ' km' : scoring.formatDistance(v.distance));

  // Everything the Loadout tab needs about the build, worked out once per draw.
  // Every slot holds its stock part unless you have fitted another one.
  function buildContext(lo) {
    const ctx = { ready: false, needsRefresh: false, rowsByKey: new Map() };
    if (!state.weapons.length || !lo || !lo.known) return ctx;
    const hereID = hereLocationID();
    const parts = { guns: state.weapons, missiles: state.missiles, components: state.components, lasers: state.lasers, modules: state.modules, heads: state.heads, scrapers: state.scrapers };
    const distanceTo = hereID ? (placeID) => locations.distanceBetween(hereID, placeID, state.locations, allJumps()) : null;
    const build = buildFor(ui.loadoutShipID);
    const options_ = { soldOnly: true, buy: state.buyFrom, distanceTo, owned: build.equipped };
    const picks = build.picks;
    const r = loadout.evaluate(lo, parts, picks, options_);
    if (r.needsRefresh) { ctx.needsRefresh = true; return ctx; }
    r.rows.forEach((row) => ctx.rowsByKey.set(row.key, row));
    return Object.assign(ctx, { ready: true, r, hereID, distanceTo, changed: r.rows.filter((row) => row.choice).length, toBuy: r.rows.filter((row) => row.choice && !row.owned).length });
  }

  // How each kind of part is shown: the figure on its line, its facts when opened, and its row in "all that fit".
  const fact = (label, value) => '<div><div class="col-label">' + label + '</div><div>' + value + '</div></div>';
  const td = (value, cls) => '<td' + (cls === undefined ? ' class="num"' : cls ? ' class="' + cls + '"' : '') + '>' + value + '</td>';
  const mms = (speed) => (speed == null ? '-' : fmt(speed / 1e6) + ' Mm/s');
  const KIND_SPEC = {
    gun: { plural: 'guns', figure: (p, n) => '<b>' + fmt(p.gun.sustained60 * n) + '</b> sustained', does: (p) => fmt(p.gun.sustained60) + ' sustained each',
      facts: (p) => fact('Sustained, each', known(p.gun.sustained60)) + fact('Burst, each', known(p.gun.burst)) + fact('Per shot', known(p.gun.alpha)) + fact('Range', known(p.gun.range, ' m')) + fact('Shot speed', known(p.gun.speed, ' m/s')) + fact('Ammunition', ammoText(p.gun)),
      about: (p) => [p.maker, p.gun.typeLabel, p.gun.damageType ? capital(p.gun.damageType) + ' damage' : ''],
      head: '<th>Gun</th><th class="num">Sustained</th><th class="num">Burst</th><th class="num">Per shot</th><th class="num">Range, m</th><th>Ammunition</th>', widths: [32, 11, 10, 10, 10, 13, 8, 6],
      cells: (p) => td(known(p.gun.sustained60)) + td(known(p.gun.burst)) + td(known(p.gun.alpha)) + td(known(p.gun.range)) + td(ammoText(p.gun), '') },
    missile: { plural: 'missiles', figure: (p, n) => '<b>' + short(p.missile.damage * n) + '</b> damage', does: (p) => fmt(p.missile.damage) + ' damage each',
      facts: (p) => fact('Damage, each', known(p.missile.damage)) + fact('Homes on', esc(SIGNAL_SHORT[p.missile.signal] || p.missile.signal || '-')) + fact('Lock time', known(p.missile.lockTime, ' s')) + fact('Lock range', known(p.missile.lockRangeMax, ' m')) + fact('Speed', known(p.missile.speed, ' m/s')),
      about: (p) => [p.maker],
      head: '<th>Missile</th><th class="num">Damage</th><th>Homes on</th><th class="num">Lock time</th><th class="num">Speed</th>', widths: [36, 12, 18, 11, 11, 6, 6],
      cells: (p) => td(known(p.missile.damage)) + td(esc(SIGNAL_SHORT[p.missile.signal] || p.missile.signal || '-'), '') + td(known(p.missile.lockTime, ' s')) + td(known(p.missile.speed, ' m/s')) },
    shield: { plural: 'shields', title: 'Shield', figure: (p, n) => '<b>' + short(p.comp.hp) + '</b> shield' + (n > 1 ? ' each' : ''), does: (p) => short(p.comp.hp) + ' shield, regains ' + fmt(p.comp.regen) + ' a second',
      facts: (p) => fact('Shield health', known(p.comp.hp)) + fact('Regains', known(p.comp.regen, ' a second')) + fact('Class', esc(p.partClass || '-')) + fact('Grade', esc(p.grade || '-')),
      about: (p) => [p.maker],
      head: '<th>Shield</th><th class="num">Health</th><th class="num">Regains</th><th>Class</th><th>Grade</th>', widths: [34, 13, 13, 16, 8, 9, 7],
      cells: (p) => td(known(p.comp.hp)) + td(known(p.comp.regen)) + td(esc(p.partClass || '-'), '') + td(esc(p.grade || '-'), '') },
    power: { plural: 'power plants', title: 'Power plant', figure: (p, n) => '<b>' + known(p.comp.power) + '</b> power' + (n > 1 ? ' each' : ''), does: (p) => known(p.comp.power) + ' power',
      facts: (p) => fact('Power', known(p.comp.power)) + fact('Class', esc(p.partClass || '-')) + fact('Grade', esc(p.grade || '-')),
      about: (p) => [p.maker],
      head: '<th>Power plant</th><th class="num">Power</th><th>Class</th><th>Grade</th>', widths: [40, 14, 20, 10, 9, 7],
      cells: (p) => td(known(p.comp.power)) + td(esc(p.partClass || '-'), '') + td(esc(p.grade || '-'), '') },
    cooler: { plural: 'coolers', title: 'Cooler', figure: (p, n) => '<b>' + known(p.comp.cooling) + '</b> cooling' + (n > 1 ? ' each' : ''), does: (p) => known(p.comp.cooling) + ' cooling',
      facts: (p) => fact('Cooling', known(p.comp.cooling)) + fact('Class', esc(p.partClass || '-')) + fact('Grade', esc(p.grade || '-')),
      about: (p) => [p.maker],
      head: '<th>Cooler</th><th class="num">Cooling</th><th>Class</th><th>Grade</th>', widths: [40, 14, 20, 10, 9, 7],
      cells: (p) => td(known(p.comp.cooling)) + td(esc(p.partClass || '-'), '') + td(esc(p.grade || '-'), '') },
    quantum: { plural: 'quantum drives', title: 'Quantum drive', figure: (p) => '<b>' + fmt(p.comp.speed / 1e6) + '</b> Mm/s', does: (p) => mms(p.comp.speed),
      facts: (p) => fact('Speed', mms(p.comp.speed)) + fact('10 Gm takes', known(p.comp.time10Gm, ' s')) + fact('Spool up', known(p.comp.spool, ' s')) + fact('Cooldown', known(p.comp.cooldown, ' s')) + fact('Class', esc(p.partClass || '-')) + fact('Grade', esc(p.grade || '-')),
      about: (p) => [p.maker],
      head: '<th>Quantum drive</th><th class="num">Mm/s</th><th class="num">10 Gm, s</th><th class="num">Spool, s</th><th>Class</th>', widths: [32, 11, 12, 11, 18, 9, 7],
      cells: (p) => td(fmt(p.comp.speed / 1e6)) + td(known(p.comp.time10Gm)) + td(known(p.comp.spool)) + td(esc(p.partClass || '-'), '') },
  };
  const share = (v) => (v == null ? '-' : Math.round(v * 100) + '%');
  KIND_SPEC.radar = { plural: 'radars', title: 'Radar', figure: (p) => '<b>' + known(p.comp.range) + '</b> m aim assist', does: (p) => 'aim assist to ' + known(p.comp.range, ' m'),
    facts: (p) => fact('Aim assist to', known(p.comp.range, ' m')) + fact('Picks up heat', share(p.comp.ir)) + fact('EM', share(p.comp.em)) + fact('Size', share(p.comp.cs)) + fact('Class', esc(p.partClass || '-')) + fact('Grade', esc(p.grade || '-')),
    about: (p) => [p.maker],
    head: '<th>Radar</th><th class="num">Aim assist, m</th><th class="num">Picks up</th><th>Class</th><th>Grade</th>', widths: [34, 13, 13, 16, 8, 9, 7],
    cells: (p) => td(known(p.comp.range)) + td(known(p.comp.sens, '%')) + td(esc(p.partClass || '-'), '') + td(esc(p.grade || '-'), '') };
  KIND_SPEC.blade = { plural: 'flight blades', title: 'Flight blade', figure: (p) => '<b>' + known(p.comp.scm) + '</b> m/s combat speed', does: (p) => known(p.comp.scm) + ' m/s combat speed',
    facts: (p) => fact('Combat speed', known(p.comp.scm, ' m/s')) + fact('Boost', known(p.comp.boost, ' m/s')) + fact('Top speed', known(p.comp.max, ' m/s')) + fact('Pitch', known(p.comp.pitch, '°/s')) + fact('Yaw', known(p.comp.yaw, '°/s')) + fact('Roll', known(p.comp.roll, '°/s')),
    about: (p) => [p.maker],
    head: '<th>Flight blade</th><th class="num">Combat</th><th class="num">Boost</th><th class="num">Top</th><th class="num">Pitch</th><th class="num">Yaw</th><th class="num">Roll</th>', widths: [28, 10, 10, 10, 9, 9, 9, 9, 6],
    cells: (p) => td(known(p.comp.scm)) + td(known(p.comp.boost)) + td(known(p.comp.max)) + td(known(p.comp.pitch)) + td(known(p.comp.yaw)) + td(known(p.comp.roll)) };
  // Mining figures are percentages the laser or module adds or takes away. 0 shows as a dash.
  const pct = (v) => (v == null || v === 0 ? '-' : (v > 0 ? '+' : '') + (Math.round(v * 10) / 10) + '%');
  const MOD_WORDS = [['Resistance', 'resistance'], ['Instability', 'instability'], ['Window', 'window'], ['Charge rate', 'chargeRate'], ['Waste rock', 'inert'], ['Shatter damage', 'shatter'], ['Overcharge', 'overcharge']];
  // A module's two biggest changes, in words.
  const moduleEffect = (p) => MOD_WORDS.filter(([, key]) => p.mining.mods[key]).sort((a, b) => Math.abs(p.mining.mods[b[1]]) - Math.abs(p.mining.mods[a[1]])).slice(0, 2).map(([label, key]) => label + ' ' + pct(p.mining.mods[key])).join(', ');
  const oreLabel = (name) => String(name || '').replace(/ \((Ore|Raw|R)\)$/, '').replace(/^Raw /, '');
  KIND_SPEC.laser = { plural: 'mining lasers', title: 'Mining laser', figure: (p) => '<b>' + fmt(p.mining.power) + '</b> power', does: (p) => [fmt(p.mining.power) + ' power', p.mining.mods.instability ? 'instability ' + pct(p.mining.mods.instability) : '', p.mining.mods.resistance ? 'resistance ' + pct(p.mining.mods.resistance) : '', p.mining.slots ? p.mining.slots + ' module slot' + (p.mining.slots > 1 ? 's' : '') : 'no module slots'].filter(Boolean).join(', '),
    facts: (p) => fact('Laser power', known(p.mining.power)) + fact('Extraction', known(p.mining.extract)) + fact('Instability', pct(p.mining.mods.instability)) + fact('Resistance', pct(p.mining.mods.resistance)) + fact('Optimal window', pct(p.mining.mods.window)) +
      fact('Charge rate', pct(p.mining.mods.chargeRate)) + fact('Waste rock', pct(p.mining.mods.inert)) + fact('Module slots', fmt(p.mining.slots)) + fact('Best range', known(p.mining.optimalRange, ' m')),
    about: (p) => [p.maker],
    head: '<th>Laser</th><th class="num">Power</th><th class="num">Extraction</th><th class="num">Instability</th><th class="num">Resistance</th><th class="num">Window</th><th class="num">Slots</th>', widths: [28, 9, 11, 11, 11, 9, 7, 8, 6],
    cells: (p) => td(known(p.mining.power)) + td(known(p.mining.extract)) + td(pct(p.mining.mods.instability)) + td(pct(p.mining.mods.resistance)) + td(pct(p.mining.mods.window)) + td(fmt(p.mining.slots)) };
  KIND_SPEC.module = { plural: 'modules', title: 'Module', figure: (p) => moduleEffect(p), does: (p) => moduleEffect(p),
    facts: (p) => fact('Kind', p.mining.active ? 'Active, you switch it on' : 'Passive, always on') + (p.mining.active ? fact('Uses', known(p.mining.charges)) + fact('Lasts', known(p.mining.duration, ' s')) : '') +
      [['Resistance', 'resistance'], ['Instability', 'instability'], ['Optimal window', 'window'], ['Charge rate', 'chargeRate'], ['Waste rock', 'inert'], ['Shatter damage', 'shatter'], ['Overcharge rate', 'overcharge']].filter(([, key]) => p.mining.mods[key]).map(([label, key]) => fact(label, pct(p.mining.mods[key]))).join(''),
    about: (p) => [p.maker],
    head: '<th>Module</th><th>Kind</th><th class="num">Resistance</th><th class="num">Instability</th><th class="num">Window</th><th class="num">Charge rate</th><th class="num">Waste rock</th>', widths: [24, 10, 11, 11, 10, 11, 10, 7, 6],
    cells: (p) => td(p.mining.active ? 'Active' : 'Passive', '') + td(pct(p.mining.mods.resistance)) + td(pct(p.mining.mods.instability)) + td(pct(p.mining.mods.window)) + td(pct(p.mining.mods.chargeRate)) + td(pct(p.mining.mods.inert)) };
  KIND_SPEC.gadget = { plural: 'gadgets', title: 'Gadget', figure: (p) => moduleEffect(p), does: (p) => moduleEffect(p), facts: () => '', about: (p) => [p.maker],
    head: '<th>Gadget</th><th class="num">Resistance</th><th class="num">Instability</th><th class="num">Window</th><th class="num">Charge rate</th><th class="num">Cluster</th>', widths: [28, 11, 11, 11, 11, 11, 9, 8],
    cells: (p) => td(pct(p.mining.mods.resistance)) + td(pct(p.mining.mods.instability)) + td(pct(p.mining.mods.window)) + td(pct(p.mining.mods.chargeRate)) + td(pct(p.mining.mods.cluster)) };
  // Salvage. A scraper has three figures, each a multiplier on the ship's own beam. They are shown as they are.
  const times = (v) => (v == null ? '-' : '×' + (Math.round(v * 100) / 100));
  const kept = (v) => (v == null ? '-' : Math.round(v * 100) + '%');
  KIND_SPEC.head = { plural: 'salvage heads', title: 'Salvage head', figure: (p) => (p.salvage.range ? '<b>' + fmt(p.salvage.range) + '</b> m reach' : ''), does: () => '',
    facts: (p) => fact('Reach', known(p.salvage.range, ' m')), about: (p) => [p.maker], head: '<th>Head</th><th class="num">Reach</th>', widths: [60, 20, 12, 8], cells: (p) => td(known(p.salvage.range, ' m')) };
  KIND_SPEC.scraper = { plural: 'modules', title: 'Scraper', figure: (p) => (p.salvage.tractor ? 'Tractor beam' : 'Beam <b>' + times(p.salvage.radius) + '</b> keeps <b>' + kept(p.salvage.efficiency) + '</b>'),
    does: (p) => (p.salvage.tractor ? 'a tractor beam in place of a scraper' : 'beam ' + times(p.salvage.radius) + ', keeps ' + kept(p.salvage.efficiency)),
    facts: (p) => (p.salvage.tractor ? fact('Kind', 'Tractor beam, for moving things') : fact('Beam width', times(p.salvage.radius)) + fact('Material kept', kept(p.salvage.efficiency)) + fact('Speed figure', times(p.salvage.speed))),
    about: (p) => [p.maker === 'Unknown' ? '' : p.maker],
    head: '<th>Module</th><th class="num">Beam width</th><th class="num">Material kept</th><th class="num">Speed figure</th>', widths: [38, 16, 16, 16, 8, 6],
    cells: (p) => td(times(p.salvage.radius)) + td(kept(p.salvage.efficiency)) + td(times(p.salvage.speed)) };
  const hasFigures = (kind, p) => !!p && (kind === 'gun' ? !!p.gun : kind === 'missile' ? !!p.missile : kind === 'head' || kind === 'scraper' ? !!p.salvage && p.salvage.kind === kind : kind === 'laser' || kind === 'module' ? !!p.mining && p.mining.kind === kind : !!p.comp && p.comp.kind === kind);

  // One line: size, what is in the slot, what it does. Click it for the rest.
  function slotShell(o) {
    const isOpen = !o.still && ui.open.has(o.openKey);
    const line = '<div class="line' + (o.still ? ' still' : '') + '"' + (o.still ? '' : ' data-action="toggle" data-id="' + esc(o.openKey) + '" role="button" tabindex="0"') + '><span class="size">' + o.size + '</span><span class="type">' + (o.type || '') + (o.who ? '<small>' + o.who + '</small>' : '') + '</span>' +
      '<span class="what' + (o.quiet ? ' muted' : '') + '"' + (o.openKey ? ' data-m="w:' + esc(o.openKey) + '"' : '') + '>' + o.what + (o.state === 'equipped' ? '<span class="mark done">Equipped</span>' : o.state === 'bought' ? '<span class="mark bought">Bought</span>' : o.state === 'planned' ? '<span class="mark mine">Planned</span>' : o.state === 'stock' ? '<span class="mark stock">Stock</span>' : '') + (o.note ? '<span class="mark quiet">' + o.note + '</span>' : '') + '</span>' +
      '<span class="does"' + (o.openKey ? ' data-m="d:' + esc(o.openKey) + '"' : '') + '>' + (o.figure || '') + '</span><span class="sign">' + (o.still ? '' : isOpen ? '&minus;' : '+') + '</span></div>';
    return '<div class="slot' + (isOpen ? ' open' : '') + (o.indent ? ' sub' : '') + '">' + line + (isOpen ? '<div class="more' + (ui.motion === o.openKey ? ' enter' : '') + '">' + o.detail() + '</div>' : '') + '</div>';
  }

  // Who fires a weapon, in one word, from the operators the ship record lists.
  const WHO_WORDS = { Pilot: 'Pilot', InTurret: 'Gunner', Crew: 'Crew' };
  const WHO_FIRES = (operators) => [...new Set((operators || []).map((o) => WHO_WORDS[o] || o))].join(' or ');

  // A weapon position.
  function slotLine(group, lo, ctx) {
    const m = group.mount;
    const first = m.items[0];
    if (!first) {
      if (loadout.unusable(m)) return ''; // a position the game does not let you fill
      const emptyRow = ctx.ready ? ctx.rowsByKey.get(m.id + '|empty') : null;
      const size = sizeText({ minSize: m.minSize, maxSize: m.maxSize });
      if (!emptyRow) return slotShell({ still: true, quiet: true, size, type: 'Weapon', what: 'Empty' });
      const chosen = emptyRow.choice;
      return slotShell({ openKey: 'part:' + m.id, size, type: 'Gun', who: WHO_FIRES(m.operators), quiet: !chosen, what: chosen ? emptyRow.count + ' × ' + esc(chosen.name) : 'Empty', state: chosen ? rowState(emptyRow) : '',
        figure: chosen ? KIND_SPEC.gun.figure(chosen, emptyRow.count) : '', detail: () => slotDetail({ kind: 'gun', row: emptyRow, part: chosen, stockPart: null, count: emptyRow.count, where: 'Nothing fitted' }, ctx) });
    }
    const isMissile = first.missileDamage != null || /^Missile/.test(first.kind);
    const isGun = !isMissile && (first.burst != null || first.alpha != null);
    const count = group.count * m.items.length;
    const held = first.slot && first.slot.maxSize != null ? first.slot : { minSize: first.size != null ? first.size : m.minSize, maxSize: first.size != null ? first.size : m.maxSize };
    // A mining laser on its arm is drawn in the Mining group, not here.
    if (!isGun && !isMissile && lo.mining && lo.mining.length && m.items.some((i) => /^WeaponMining/.test(i.kind))) return '';
    // Salvage heads are drawn in the Salvage group. The game's unnamed salvage fixtures are not parts at all.
    if (!isGun && !isMissile && m.items.some((i) => /^Salvage/.test(i.kind)) && (lo.salvage && lo.salvage.length || m.items.every((i) => !i.name || /PLACEHOLDER/.test(i.name)))) return '';
    if (!isGun && !isMissile) return slotShell({ still: true, size: sizeText(held), type: /mining/i.test(first.kind) ? 'Mining tool' : /salvage/i.test(first.kind) ? 'Salvage tool' : /tractor/i.test(first.kind) ? 'Tractor beam' : 'Tool', what: count + ' × ' + esc(first.name), note: 'Not covered yet' });
    const kind = isGun ? 'gun' : 'missile';
    const spec = KIND_SPEC[kind];
    const row = ctx.ready ? ctx.rowsByKey.get(m.id + '|' + (first.uuid || first.name)) : null;
    const stockPart = (row && row.fitted) || (lo.items && lo.items[first.uuid]) || null;
    const part = (row && row.choice) || stockPart;
    const n = row ? row.count : count;
    const others = [...new Set(m.items.map((i) => i.name))].filter((name) => name !== first.name); // a position that mixes parts, if the data ever has one
    // With no item record, the figures the ship record gives for the position still show.
    const fallback = isGun ? (first.sustained == null ? '' : '<b>' + fmt(first.sustained * n) + '</b> sustained') : first.missileDamage == null ? '' : '<b>' + short(first.missileDamage * n) + '</b> damage';
    const unit = MOUNT_UNIT[m.mountType] || 'position';
    const mountLine = [MOUNT_WORDS[m.mountType] || esc(m.mountType || 'Mount'), m.items.length > 1 ? m.items.length + ' per ' + unit : '', group.count > 1 ? group.count + ' ' + unit + 's' : '',
      m.operators.length ? m.operators.map((o) => OPERATOR_WORDS[o] || esc(o)).join(' or ') : ''].filter(Boolean).join(', ');
    return slotShell({ openKey: 'part:' + m.id, size: sizeText(held), type: isGun ? 'Gun' : 'Missile', what: n + ' × ' + esc(part ? part.name : first.name) + (others.length ? ' + ' + esc(others.join(' + ')) : ''), who: WHO_FIRES(m.operators), state: row && row.choice ? rowState(row) : 'stock',
      note: row && !row.open ? 'Locked' : '', figure: hasFigures(kind, part) ? spec.figure(part, n) : fallback,
      detail: () => slotDetail({ kind, row, part, stockPart, count: n, where: mountLine, missing: isMissile && !state.missiles.length }, ctx) });
  }

  // A shield, power plant, cooler or quantum drive.
  function componentLine(row) {
    const spec = KIND_SPEC[row.kind];
    const part = row.choice || row.fitted;
    return slotShell({ openKey: 'part:' + row.key, size: sizeText(row.slot), type: spec.title, quiet: !part, what: (row.count > 1 ? row.count + ' × ' : '') + esc(part ? part.name : row.fittedName), state: row.choice ? rowState(row) : row.item.empty ? '' : 'stock',
      note: !row.open ? 'Locked' : '', figure: hasFigures(row.kind, part) ? spec.figure(part, row.count) : '',
      detail: () => slotDetail({ kind: row.kind, row, part, stockPart: row.fitted, count: row.count, where: row.item.empty && !part ? 'Nothing fitted' : spec.title }, buildCtx) });
  }
  let buildCtx = null; // the build being drawn, for componentLine's detail

  // A salvage head, or one of the modules it holds.
  function salvageLine(row) {
    const isModule = row.kind === 'scraper';
    const part = row.choice || row.fitted;
    const spec = KIND_SPEC[row.kind];
    const type = isModule ? (part && part.salvage && part.salvage.tractor ? 'Tractor' : part ? 'Scraper' : 'Module') : spec.title;
    const name = part ? part.name : row.fittedName;
    return slotShell({ openKey: 'part:' + row.key, size: sizeText(row.slot), type, quiet: !!row.item.empty && !row.choice, indent: isModule,
      what: (row.count > 1 ? row.count + ' × ' : '') + esc(name), state: row.choice ? rowState(row) : row.item.empty ? '' : 'stock',
      figure: hasFigures(row.kind, part) ? spec.figure(part, row.count) : '',
      detail: () => slotDetail({ kind: row.kind, row, part, stockPart: row.fitted, count: row.count, where: isModule ? 'Sits in the salvage head' : (row.count > 1 ? row.count + ' heads, each with the same modules' : 'Salvage head') }, buildCtx) });
  }

  // A mining laser, or one of its module slots.
  function miningLine(row) {
    const spec = KIND_SPEC[row.kind];
    const part = row.choice || row.fitted;
    const isModule = row.kind === 'module';
    return slotShell({ openKey: 'part:' + row.key, size: sizeText(row.slot), type: spec.title, quiet: !part, indent: isModule,
      what: part ? (row.count > 1 ? row.count + ' × ' : '') + esc(part.name) : row.count > 1 ? row.count + ' × empty' : 'Empty',
      state: row.choice ? rowState(row) : row.item.empty ? '' : 'stock', note: !row.open ? 'Locked' : '',
      figure: hasFigures(row.kind, part) ? spec.figure(part, row.count) + (!isModule && row.choice && hasFigures('laser', row.fitted) && row.fitted.mining.power !== part.mining.power ? ' <span class="was">was ' + fmt(row.fitted.mining.power) + '</span>' : '') : '',
      detail: () => slotDetail({ kind: row.kind, row, part, stockPart: row.fitted, count: row.count, where: isModule ? (part ? 'Mining module' : 'Nothing fitted') : 'Mining laser' }, buildCtx) });
  }

  // The opened slot: the part's figures, the recommended part, where to buy, and every part that fits.
  function slotDetail(d, ctx) {
    const { kind, row, part, stockPart, count } = d;
    const spec = KIND_SPEC[kind];
    let about = (hasFigures(kind, part) ? '<div class="facts-row">' + spec.facts(part) + '</div>' : '') +
      '<p class="muted small about">' + esc((hasFigures(kind, part) ? spec.about(part) : []).filter(Boolean).concat(d.where || []).join(', ')) + '.</p>' + (part && part.description ? '<p class="small says">' + esc(part.description) + '</p>' : '');
    if (!ctx.ready || !row) return about + '<p class="muted small">Press Refresh to see what else fits.</p>';
    if (part) about += placesFold('placesA:' + row.key + ':' + part.uuid, part, ctx, esc(part.name) + ' is sold at');
    if (!row.open) return about + (kind === 'head' ? '<p class="muted small">No other head is sold, so this one stays.</p>' : '');
    if (d.missing) return about + '<p class="muted small">Press Refresh to see what else fits.</p>';

    const fit = (uuid) => ' data-action="build-pick" data-id="' + esc(row.key + '@@' + uuid) + '"';
    // Two lasers share the name "Arbor MH1", so lasers are told apart by id alone.
    const isStock = (p) => (kind === 'laser' ? loadout.sameLaser(p, row.fitted || row.item) : p.name === row.fittedName || p.uuid === (row.fitted && row.fitted.uuid));
    const isInstalled = (p) => (row.choice ? p.uuid === row.choice.uuid : isStock(p));
    const listed = (row.candidates.some(isStock) || !row.fitted ? row.candidates : [row.fitted].concat(row.candidates)).filter((p) => hasFigures(kind, p));
    const wasEmpty = !!row.item.empty;
    if (listed.length < (wasEmpty ? 1 : 2)) return about + '<p class="muted small">' + (wasEmpty ? 'Nothing fits.' : 'Nothing else fits.') + '</p>';

    // Recommended. For guns, also the best of the other kind (energy or ballistic).
    const recos = [];
    const add = (goalID, label) => {
      const pick = loadout.goalChoice(row, goalID);
      // No pick for the main recommendation means the stock part is already the best that fits.
      const target = pick || (goalID === 'sustained' ? stockPart : null);
      if (!target || !hasFigures(kind, target) || recos.some((x) => x.part.uuid === target.uuid)) return;
      recos.push({ part: target, label, stock: !pick });
    };
    // A recommended component can do more and still be more fragile than the stock one. Say so.
    const weaker = (x) => {
      const a = (x.part.body || {}).health;
      const b = ((stockPart || {}).body || {}).health;
      return !x.stock && KIND_SPEC[kind].title && !['laser', 'scraper'].includes(kind) && a != null && b != null && a < b ? '. Less tough than stock: ' + fmt(a) + ' health against ' + fmt(b) : '';
    };
    if (kind === 'laser') {
      // No laser is best: each trades one thing for another. The list says what, in words.
    } else if (kind === 'scraper') {
      // One figure each. Nothing is recommended in place of the tractor module.
      for (const [rule, label] of [['wide', 'Widest beam'], ['clean', 'Wastes least']]) {
        const fittedNow = stockPart && stockPart.salvage && !stockPart.salvage.tractor ? stockPart : null;
        const pick = loadout.scraperChoice(row, rule);
        const target = pick || fittedNow;
        if (!target) continue;
        const same = recos.find((x) => x.part.uuid === target.uuid);
        if (same) { same.label += ', ' + label.toLowerCase(); continue; }
        recos.push({ part: target, label, stock: !pick });
      }
    } else if (kind !== 'module' && kind !== 'head' && !loadout.SUBJECTIVE[kind]) {
      add('sustained', 'Recommended');
      if (kind === 'gun') { add('energy', 'Best energy gun'); add('ballistic', 'Best ballistic gun'); }
    }
    const recoHTML = recos.map((x) => { const w = placesLink('placesR:' + row.key + ':' + x.part.uuid, x.part, ctx); return '<div class="reco"><span class="col-label">' + x.label + '</span>' +
      (isInstalled(x.part) ? '<span class="fitted">' + esc(x.part.name) + (row.choice && !row.owned ? ' is planned' : ' is fitted') + '</span>' : '<button class="btn small-btn fit"' + fit(x.stock ? '' : x.part.uuid) + '>Fit ' + esc(x.part.name) + '</button>') +
      '<span class="muted small">' + spec.does(x.part) + (x.part.price && !x.stock ? ', from ' + short(x.part.price.price) : '') + weaker(x) + w.link + '</span></div>' + w.list; }).join('') +
      // The same on the main figure, dearer, with something extra: said in full so the choice is yours.
      (() => {
        const alt = recos.length && KIND_SPEC[kind].title && !['laser', 'module', 'head', 'scraper'].includes(kind) ? loadout.alternativeFor(row, recos[0].part) : null;
        if (!alt) return '';
        const sturdier = alt.sturdier;
        const w = placesLink('placesR:' + row.key + ':' + alt.part.uuid, alt.part, ctx);
        return '<div class="reco"><span class="col-label">' + (sturdier ? 'Same, but sturdier' : 'Same, but harder to detect') + '</span>' +
          (isInstalled(alt.part) ? '<span class="fitted">' + esc(alt.part.name) + (row.choice && !row.owned ? ' is planned' : ' is fitted') + '</span>' : '<button class="btn small-btn back"' + fit(isStock(alt.part) ? '' : alt.part.uuid) + '>Fit ' + esc(alt.part.name) + '</button>') +
          '<span class="muted small">' + (alt.part.grade ? 'Grade ' + esc(alt.part.grade) + '. ' : '') + alt.why.map(esc).join('. ') + '.' + (alt.extra > 0 ? ' ' + short(alt.extra) + ' more.' : '') + w.link + '</span></div>' + w.list;
      })();

    // A part that is not the stock one is planned until you confirm it is fitted. Planned parts show where to buy.
    let buy = '';
    const putBack = wasEmpty ? 'Leave it empty' : 'Put the stock ' + esc(row.fittedName) + ' back';
    if (row.choice && row.owned) {
      buy = '<div class="buy"><div class="row" style="gap:10px"><span class="mark done" style="margin:0">Equipped</span><span class="muted small">Bought and fitted. Not on the shopping list.</span></div>' +
        '<div class="row" style="gap:8px;margin-top:6px"><button class="btn small-btn back" data-action="build-unequip" data-id="' + esc(row.key) + '">Not fitted yet</button><button class="btn small-btn back"' + fit('') + '>' + putBack + '</button></div></div>';
    } else if (row.choice) {
      const want = [{ gun: row.choice, count }];
      const cheap = loadout.shop(want, { buy: 'cheapest', distanceTo: ctx.distanceTo }).visits[0];
      const near = ctx.distanceTo ? loadout.shop(want, { buy: 'nearest', distanceTo: ctx.distanceTo }) : null;
      const close = near && near.rule === 'nearest' ? near.visits[0] : null;
      const shopLine = (label, v) => '<div class="shop"><span class="col-label">' + label + '</span><span><b>' + esc(v.place) + '</b>' + (v.system ? ', ' + esc(v.system) : '') + '</span><span>' + whereText(v, ctx.hereID) + '</span><span class="num">' + short(v.items[0].priceEach) + (count > 1 ? ' each' : '') + '</span><span class="num">' + (count > 1 ? '<b>' + short(v.subtotal) + '</b> for ' + count : '') + '</span></div>';
      const stale = !Array.isArray(row.choice.offers);
      buy = '<div class="buy">' + (!cheap ? '<p class="muted small">Not sold in shops.</p>'
        // The closest shop at the cheapest price is the only line needed.
        : close && close.items[0].priceEach === cheap.items[0].priceEach ? shopLine('Cheapest and closest', close)
          : shopLine('Cheapest', cheap) + (close ? shopLine('Closest', close)
            : '<div class="shop"><span class="col-label">Closest</span><span class="muted">' + (stale ? 'Press Refresh.' : !state.locations.length ? 'Sync in Settings first.' : 'Choose where you are.') + '</span></div>')) +
        '<div class="row" style="gap:8px;margin-top:6px">' + (cheap ? '<button class="btn small-btn back" data-action="build-bought" data-id="' + esc(row.choice.uuid) + '">' + (rowState(row) === 'bought' ? 'Not bought yet' : 'I have bought it') + '</button>' : '') + '<button class="btn small-btn fit" data-action="build-equip" data-id="' + esc(row.key) + '">I have fitted it</button><button class="btn small-btn back"' + fit('') + '>' + putBack + '</button></div></div>';
    }

    // Everything that fits, one level further down.
    const allKey = 'all:' + row.key;
    // Where nothing is recommended, the list is the choice, so it starts open.
    const ownCall = loadout.SUBJECTIVE[kind] || kind === 'laser' || kind === 'module';
    const allOpen = ownCall ? !ui.open.has(allKey) : ui.open.has(allKey);
    let all = '<button class="btn quiet fold-btn" data-action="toggle" data-id="' + esc(allKey) + '">' + (allOpen ? '&minus;' : '+') + ' Try any part: all ' + listed.length + ' ' + spec.plural + ' that fit</button>';
    if (allOpen) {
      // Click a part's name to see every place that sells it.
      const body = listed.map((p) => {
        const key = 'places:' + row.key + ':' + p.uuid;
        const sold = Array.isArray(p.offers) && p.offers.length;
        const open = sold && ui.open.has(key);
        // The button comes first so it is never off the edge. Add plans the part; Remove on a planned one goes back to stock.
        const button = row.choice && p.uuid === row.choice.uuid ? '<button class="btn try added"' + fit('') + '>Remove</button>'
          : isInstalled(p) ? '<span class="muted small">Fitted</span>' : '<button class="btn try"' + fit(isStock(p) ? '' : p.uuid) + '>Add</button>';
        return '<tr' + (isInstalled(p) ? ' class="on"' : '') + '><td class="act">' + button + '</td><td><div class="clip">' + (sold ? '<button class="part-name" data-action="toggle" data-id="' + esc(key) + '"><i>' + (open ? '&minus;' : '+') + '</i>' : '') + esc(p.name) + (sold ? '</button>' : '') + (isStock(p) ? ' <span class="muted">(stock)</span>' : '') + '</div></td>' + spec.cells(p) +
          '<td class="num">' + (p.price ? short(p.price.price) : '-') + '</td></tr>' +
          (p.mining ? '<tr class="traits-row"><td colspan="' + (spec.widths.length + 2) + '">' + esc(loadout.miningTraits(p, listed).join('. ')) + '</td></tr>' : '') +
          (open ? '<tr class="places-row"><td colspan="' + (spec.widths.length + 2) + '">' + partPlaces(p, ctx) + '</td></tr>' : '');
      }).join('');
      all += '<div class="scroll-x' + (ui.motion === allKey ? ' enter' : '') + '"><table class="parts pick">' + pickCols(spec.widths) + '<thead><tr><th></th>' + spec.head + '<th class="num">From</th></tr></thead><tbody>' + body + '</tbody></table></div>';
    }
    return about + (recoHTML ? '<div class="recos">' + recoHTML + '</div>' : '') + buy + all;
  }

  // What to buy for the whole build, shown only when something is not stock.
  function shoppingHTML(ctx) {
    if (!ctx.ready || !ctx.toBuy) return '';
    const r = ctx.r;
    const seg = (id, label) => '<button class="btn small-btn' + (state.buyFrom === id ? ' solid' : '') + '" data-action="buy-from" data-id="' + id + '">' + label + '</button>';
    const stops = r.shopping.map((v) => v.items.map((i, n) => '<tr' + (n ? ' class="same"' : '') + '><td>' + (n ? '' : '<div class="clip"><b>' + esc(v.place) + '</b>' + (v.system ? '<span class="sys">' + esc(v.system) + '</span>' : '') + '</div>') + '</td><td>' + (n ? '' : whereText(v, ctx.hereID)) + '</td><td><div class="clip">' + i.count + ' × ' + esc(i.name) + '</div></td><td class="num">' + short(i.priceEach) + '</td><td class="num"><b>' + short(i.count * i.priceEach) + '</b></td></tr>').join('')).join('');
    const fellBack = state.buyFrom === 'nearest' && r.buyRule !== 'nearest';
    const note = fellBack ? (r.staleOffers ? 'Press Refresh at the top to find the closest shops. Showing the cheapest.' : !state.locations.length ? 'Sync in Settings to get the starmap. Showing the cheapest.' : 'Choose where you are at the top to find the closest shops. Showing the cheapest.')
      : state.buyFrom === 'nearest' && r.cost > r.cheapestCost ? short(r.cost - r.cheapestCost) + ' more than the cheapest shops.' : '';
    return '<div class="tile fog on-colour span-4" data-m-new="buy"><div class="row"><h2>To buy</h2><span class="push seg">' + seg('cheapest', 'Cheapest') + seg('nearest', 'Closest') + '</span></div>' +
      (stops ? '<div class="scroll-x"><table class="shops">' + cols([30, 14, 34, 10, 12]) + '<tbody>' + stops + '<tr class="sum"><td colspan="4">Total</td><td class="num"><b>' + short(r.cost) + '</b></td></tr></tbody></table></div>' : '<p style="margin:10px 0 0">No shop lists these parts.</p>') +
      (r.unpriced.length ? '<p class="small note">No shop price for: ' + esc(r.unpriced.join(', ')) + '.</p>' : '') + (note ? '<p class="small note">' + note + '</p>' : '') +
      '<div class="row" style="margin-top:12px;gap:8px"><button class="btn small-btn solid" data-action="build-equip-all">I have fitted all of these</button><button class="btn small-btn" data-action="build-reset">Put everything back to stock</button></div></div>';
  }

  // Everything still to buy across every ship with planned parts, grouped by where to buy it.
  function allShoppingHTML(ctx) {
    if (!state.weapons.length) return '';
    const parts = { guns: state.weapons, missiles: state.missiles, components: state.components, lasers: state.lasers, modules: state.modules, heads: state.heads, scrapers: state.scrapers };
    const distanceTo = ctx.distanceTo || (hereLocationID() ? (placeID) => locations.distanceBetween(hereLocationID(), placeID, state.locations, allJumps()) : null);
    const wanted = [], info = new Map(), ships = new Set();
    for (const shipID of Object.keys(state.builds || {})) {
      const lo = state.loadouts[shipID];
      const build = buildFor(shipID);
      if (!lo || !lo.known || !Object.keys(build.picks).length) continue;
      const r = loadout.evaluate(lo, parts, build.picks, { soldOnly: true, buy: 'cheapest', owned: build.equipped });
      if (r.needsRefresh) continue;
      const ship = state.ships.find((s) => s.id === shipID);
      const shipName = (ship && ship.name) || lo.shipName || 'Ship';
      for (const row of r.rows) {
        if (!row.choice || row.owned) continue;
        const id = shipID + '::' + row.choice.uuid;
        if (info.has(id)) { info.get(id).want.count += row.count; continue; }
        const want = { gun: Object.assign({}, row.choice, { uuid: id }), count: row.count };
        wanted.push(want); ships.add(shipID);
        info.set(id, { want, part: row.choice, shipName, bought: !!build.bought[row.choice.uuid] });
      }
    }
    if (!wanted.length) return '';
    const s = loadout.shop(wanted, { buy: state.buyFrom, distanceTo });
    let left = 0;
    const stops = s.visits.map((v) => v.items.map((i, n) => {
      const x = info.get(i.uuid);
      if (!x.bought) left += i.count * i.priceEach;
      const key = 'placesT:' + i.uuid, open = ui.open.has(key);
      return '<tr class="' + (n ? 'same' : '') + (x.bought ? ' ticked-off' : '') + '"><td>' + (n ? '' : '<div class="clip"><b>' + esc(v.place) + '</b>' + (v.system ? '<span class="sys">' + esc(v.system) + '</span>' : '') + '</div>') + '</td><td>' + (n ? '' : whereText(v, ctx.hereID)) + '</td>' +
        '<td><div class="clip"><button class="tickbox' + (x.bought ? ' on' : '') + '" data-action="build-bought" data-id="' + esc(i.uuid) + '" title="' + (x.bought ? 'Bought' : 'Tick when bought') + '">' + (x.bought ? '✓' : '') + '</button>' +
        '<button class="part-name" data-action="toggle" data-id="' + esc(key) + '">' + i.count + ' × ' + esc(i.name) + '</button></div></td><td><div class="clip">' + esc(x.shipName) + '</div></td><td class="num">' + short(i.priceEach) + '</td><td class="num"><b>' + short(i.count * i.priceEach) + '</b></td>' +
        '<td class="num"><button class="btn try" data-action="build-fitted-part" data-id="' + esc(i.uuid) + '">Fitted</button></td></tr>' +
        (open ? '<tr class="places-row"><td colspan="7">' + partPlaces(x.part, ctx) + '</td></tr>' : '');
    }).join('')).join('');
    const seg = (id, label) => '<button class="btn small-btn' + (state.buyFrom === id ? ' solid' : '') + '" data-action="buy-from" data-id="' + id + '">' + label + '</button>';
    return '<div class="tile fog on-colour span-4"><div class="row"><h2>Shopping list, all ships</h2><span class="push seg">' + seg('cheapest', 'Cheapest') + seg('nearest', 'Closest') + '</span></div>' +
      (stops ? '<div class="scroll-x"><table class="shops">' + cols([22, 11, 27, 16, 8, 8, 8]) + '<thead><tr><th>Where</th><th></th><th>Bought, part</th><th>For</th><th class="num">Each</th><th class="num">Cost</th><th></th></tr></thead><tbody>' + stops +
        '<tr class="sum"><td colspan="5">' + (left < s.cost ? 'Still to buy' : 'Total') + '</td><td class="num"><b>' + short(left) + '</b></td><td></td></tr></tbody></table></div>' : '<p style="margin:10px 0 0">No shop lists these parts.</p>') +
      (s.unpriced && s.unpriced.length ? '<p class="small note">No shop price for: ' + esc(s.unpriced.join(', ')) + '.</p>' : '') + '</div>';
  }

  function viewLoadout() {
    const ship = state.ships.find((s) => s.id === ui.loadoutShipID);
    const lo = ui.loadoutShipID ? state.loadouts[ui.loadoutShipID] : null;
    const name = (ship && ship.name) || (lo && lo.shipName) || '';
    const controls =
      '<div class="filters steady"><label>Ship<select data-loadout-ship>' + loadoutShips() + '</select></label>' +
      '<button class="btn light" data-action="loadout-sync"' + (!ui.loadoutShipID || ui.loadoutBusy ? ' disabled' : '') + '>' + (ui.loadoutBusy ? 'Getting it' : lo ? 'Refresh' : 'Get loadout') + '</button>' +
      (lo && lo.known ? herePicker() : '') + '</div>';
    if (!ui.loadoutShipID) {
      return controls + '<div class="tile outline"><div class="empty"><strong>Choose a ship</strong></div></div>';
    }
    if (!lo) return controls + '<div class="tile outline"><div class="empty"><strong>' + (ui.loadoutBusy ? 'Getting the ' + esc(name) + ' loadout' : 'No loadout for the ' + esc(name) + ' yet.') + '</strong>' + (ui.loadoutBusy ? '' : 'Press Get loadout to try again.') + '</div></div>';
    if (!lo.known) return controls + '<div class="tile outline"><div class="empty"><strong>No weapon data for this ship.</strong></div></div>';
    // A ship saved before the app read radars and flight blades is fetched again, once, without being asked.
    if (lo.mapped !== loadout.MAPPED && !ui.loadoutBusy && !(ui.refetched = ui.refetched || new Set()).has(ui.loadoutShipID)) {
      ui.refetched.add(ui.loadoutShipID);
      setTimeout(() => actions['loadout-sync']('auto'), 0);
    }

    const ctx = buildContext(lo);
    buildCtx = ctx;
    const t = lo.totals || {};
    const stockGuns = ['alpha', 'burst', 'sustained'].reduce((sum, f) => Object.assign(sum, { [f]: ((t.pilot && t.pilot[f]) || 0) + ((t.turret && t.turret[f]) || 0) }), {});
    const now = ctx.ready ? ctx.r.now : { sustained: stockGuns.sustained, burst: stockGuns.burst, alpha: stockGuns.alpha, missiles: t.missileDamage || 0 };
    const next = ctx.ready ? ctx.r.next : now;
    // The app's own cross-check goes to the developer console, not the screen.
    loadout.check(lo).forEach((line) => console.warn('Loadout check, ' + name + ': ' + line));
    const hasWeapons = lo.mounts.length > 0;
    const weaponLines = hasWeapons ? loadout.groupMounts(lo.mounts).map((g) => slotLine(g, lo, ctx)).join('') : '';
    // A mining ship with no guns shows no empty weapons block.
    const showWeapons = !!weaponLines || !((lo.mining && lo.mining.length) || (lo.salvage && lo.salvage.length));
    // Component figures, from the parts fitted. Shields and cooling add up across parts (Erkul shows the same
    // totals on the M80 and the Hull C). Power does not add up to a ship's own figure, so it is shown per plant.
    const compTiles = (() => {
      if (!ctx.ready) return '';
      const t = loadout.componentTotals(ctx.r.rows);
      const sub = (pair) => (pair.build == null ? '' : pair.stock == null ? '' : !pair.stock ? (pair.build ? 'Was empty' : '') : versus(pair.stock, pair.build));
      const value = (pair, show) => (pair.build == null ? '-' : show(pair.build));
      // A shield swap can leave the health the same and change how fast it comes back. Only the change is said:
      // a ship does not regain at the sum of its shields.
      const faster = t.regen.stock && t.regen.build != null ? Math.round((t.regen.build / t.regen.stock - 1) * 100) : 0;
      const shieldSub = t.shield.build != null && t.shield.build === t.shield.stock && faster ? 'Regains ' + Math.abs(faster) + '% ' + (faster > 0 ? 'faster' : 'slower') + ' than stock' : sub(t.shield);
      return stat('ink', 'Shields', value(t.shield, short), shieldSub) +
        stat('ink', 'Power, per plant', value(t.power, fmt), sub(t.power)) +
        stat('ink', 'Cooling', value(t.cooling, fmt), sub(t.cooling)) +
        stat('ink', 'Quantum speed', t.speed.build == null ? '-' : fmt(t.speed.build / 1e6) + '<small>Mm/s</small>', sub(t.speed));
    })();
    const componentRows = ctx.ready ? ctx.r.rows.filter((row) => loadout.MAIN_FIGURE[row.kind]) : [];
    const componentsHTML = lo.components === undefined || (ctx.ready && !state.components.length) || !ctx.ready
      ? '<p class="muted small" style="margin:10px 0 0">Press Refresh to see components.</p>'
      : componentRows.length ? '<div class="slots">' + componentRows.map(componentLine).join('') + '</div>' : '<p class="muted small" style="margin:10px 0 0">No component data for this ship.</p>';
    // Mining: only on a ship with a mining laser. Lasers, and under each its own module slots.
    const miningHTML = (() => {
      if (!lo.mining || !lo.mining.length) return '';
      const rows = ctx.ready ? ctx.r.rows.filter((row) => row.kind === 'laser' || row.kind === 'module') : [];
      const body = !ctx.ready || !state.lasers.length ? '<p class="muted small" style="margin:10px 0 0">Press Refresh to see mining parts.</p>' : '<div class="slots">' + rows.map(miningLine).join('') + '</div>';
      return '<div class="tile ink span-4"><div class="row"><h2>' + esc(name) + ' mining</h2></div>' + body + '</div>';
    })();
    // Salvage: only on a ship with a salvage head. Each head, and under it the modules it holds.
    const salvageHTML = (() => {
      if (!lo.salvage || !lo.salvage.length) return '';
      const rows = ctx.ready ? ctx.r.rows.filter((row) => row.kind === 'head' || row.kind === 'scraper') : [];
      const body = !ctx.ready || !state.scrapers.length ? '<p class="muted small" style="margin:10px 0 0">Press Refresh to see salvage parts.</p>' : '<div class="slots">' + rows.map(salvageLine).join('') + '</div>';
      return '<div class="tile ink span-4"><div class="row"><h2>' + esc(name) + ' salvage</h2></div>' + body + '</div>';
    })();
    return (
      controls +
      '<div class="bento loadout-grid">' +
      // Two columns on a wide screen (stats and the shopping list, then the lists of parts); one bento otherwise, in this order: see .loadout-grid in styles.css.
      '<div class="lo-col lo-col1">' +
      (showWeapons ? '<div class="lo-a">' +
      stat('ink', 'Guns, sustained per second', hasWeapons ? fmt(next.sustained) : '-', hasWeapons ? versus(now.sustained, next.sustained) : '') +
      stat('ink', 'Guns, burst per second', hasWeapons ? fmt(next.burst) : '-', hasWeapons ? versus(now.burst, next.burst) : '') +
      stat('ink', 'Guns, per volley', hasWeapons && next.alpha ? fmt(next.alpha) : '-', hasWeapons && next.alpha ? versus(now.alpha, next.alpha) : '') +
      stat('ink', 'Missiles, all fired', next.missiles ? short(next.missiles) : '-', next.missiles ? versus(now.missiles, next.missiles) : '') + '</div>' : '') +
      '<div class="lo-d">' + compTiles + '</div>' +
      '<div class="lo-f">' + shoppingHTML(ctx) + '</div>' +
      '</div><div class="lo-col lo-col2">' +
      (showWeapons ? '<div class="tile ink span-4 lo-list lo-b"><div class="row"><h2>' + esc(name) + ' weapons</h2><span class="muted small push">Click a line for more.</span></div>' +
      (weaponLines ? '<div class="slots">' + weaponLines + '</div>' : '<p class="muted small" style="margin:10px 0 0">No weapons listed.</p>') + '</div>' : '') +
      '<div class="lo-c">' + miningHTML + salvageHTML + '</div>' +
      '<div class="tile ink span-4 lo-list lo-e"><div class="row"><h2>' + esc(name) + ' components</h2></div>' + componentsHTML + '</div>' +
      '</div>' +
      '<div class="lo-all">' + allShoppingHTML(ctx) + '</div>' +
      '<div class="tile outline span-4 lo-notes"><details class="fold"><summary>Notes</summary><ul class="reasons" style="max-width:86ch">' +
      '<li><b>Pilot, Gunner, Crew:</b> who fires a weapon. A gunner sits in the turret; crew fire it from a station.</li>' +
      '<li><b>Stock, Planned and Equipped:</b> Stock is the part the ship is sold with. A part you choose is Planned and goes on To buy for that ship and on the shopping list for all ships at the bottom. Tick it there when you have bought it. Press Fitted once it is on the ship and it becomes Equipped, is saved, and leaves the list.</li>' +
      '<li><b>Not checked:</b> whether the ship can power and cool the parts you fit.</li>' +
      '<li><b>Not covered yet:</b> racks, mounts, turrets, torpedoes, radar, life support, jump modules and tools.</li>' +
      '<li><b>What fits:</b> a part is offered when the slot is open and untagged, the part is not made for one ship, and its size and kind match.</li>' +
      '<li><b>Same, but sturdier or harder to detect:</b> a dearer part that matches the recommended one on its main number and beats it on its own hit points, the distortion it takes, or how hard it is to detect.</li>' +
      '<li><b>Recommended:</b> the part that does the most of one thing. Gun: sustained damage. Missile: damage. Shield: health, then how fast it regains. Power plant: power. Cooler: cooling. Quantum drive: speed. Between equals, the cheaper one. Distortion guns are left out, and what a missile homes on is not weighed. Radars and flight blades get no recommendation: each has its own description, so the call is yours.</li>' +
      (lo.mining && lo.mining.length ? '<li><b>Mining lasers:</b> Most power is the highest laser power. Easiest to control is the lowest instability, then the widest window. For an ore, the app uses its own rule of thumb from the wiki\'s two figures for that ore: unstable rock gets the steadiest laser, hard rock the one that lowers resistance most, anything else the most power. Treat it as a starting point.</li>' +
        '<li><b>Mining modules:</b> they slot into the laser, so the number of slots changes with the laser. No module is recommended, because the wiki gives one power figure where the game has two.</li>' +
        '<li><b>Instability, resistance, window:</b> lower instability is a steadier rock. Lower resistance is a rock that cracks with less power. A wider window is a bigger safe zone to hold the charge in.</li>' : '') +
      (lo.salvage && lo.salvage.length ? '<li><b>Salvage modules:</b> each head holds scraper modules, and often a tractor module. Beam width is how much hull one pass covers. Material kept is how much of the scraped hull you keep. Widest beam and Wastes least each go by that one figure. The speed figure is the game\'s own number and is shown as it is: a narrow beam has a high one and still takes longer to clear a hull, so nothing is ranked by it.</li>' +
        '<li><b>Salvage figures:</b> these are the module\'s own. Each ship scales them, so compare modules on one ship, not across ships.</li>' +
        '<li><b>Salvage heads:</b> no other head is sold, so the head stays as it is.</li>' : '') +
      '<li><b>S4, S5:</b> the size of a slot. S1-2 is a slot that takes either size.</li>' +
      '<li><b>Sustained:</b> damage per second averaged over a minute of firing. <b>Burst:</b> damage per second while firing flat out.</li>' +
      '<li><b>Energy and ballistic:</b> energy guns fire from a charge that refills. Ballistic guns carry a set number of rounds.</li>' +
      '<li><b>Homes on:</b> what a missile tracks to find its target.</li>' +
      '<li><b>Class and grade:</b> the game\'s own labels for a part. Grade A is the highest.</li>' +
      '<li><b>Component figures:</b> shields and cooling are the fitted parts added up. Power is shown per plant, because a ship\'s usable power is not the plants added together.</li>' +
      '<li><b>Data:</b> figures, prices and shops are from api.star-citizen.wiki' + (lo.version ? ', game data ' + esc(lo.version) : '') + '. Prices are UEX listings copied by the wiki.</li></ul></details></div>' +
      '</div>'
    );
  }

  // Each colour has one meaning across the app. `token` is its name in styles.css,
  // `tiles` the blocks filled with it, whose text must stay readable on it.
  const COLOUR_ROLES = [
    { id: 'plan', label: 'The plan and stock parts', token: '--lilac', tiles: '.tile.lilac, .mark.stock', normal: '#017eff' },
    { id: 'money', label: 'Money and cost', token: '--yellow', tiles: '.tile.yellow, .mark.mine', normal: '#f7b41b' },
    { id: 'rep', label: 'Reputation', token: '--pink', tiles: '.tile.pink', normal: '#ff7aac' },
    { id: 'travel', label: 'Travel', token: '--olive', tiles: '.tile.olive', normal: '#01adff' },
    { id: 'next', label: 'The next thing to do', token: '--orange', tiles: '.tile.red', normal: '#ff7c00' },
    { id: 'done', label: 'Done and ticks', token: '--green', tiles: '.tile.green, .chip.green, .mark.done', normal: '#00b57e' },
    { id: 'lists', label: 'Your lists and what to buy', token: '--fog', tiles: '.tile.fog', normal: '#c89d70' },
    { id: 'warn', label: 'Warning chips', token: '--red', tiles: '.chip.red', normal: '#ee1c25' },
    { id: 'offer', label: 'Offer chip', token: '--purple', tiles: '.chip.lilac', normal: '#5f3a97' },
  ];
  const isHex = (value) => /^#[0-9a-f]{6}$/i.test(String(value || ''));
  // Is black or white text easier to read on this colour? (WCAG relative luminance.)
  function inkOn(hex) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return (luminance + 0.05) / 0.05 >= 1.05 / (luminance + 0.05) ? '#0a0a0a' : '#f8f8f8';
  }
  function applyColours(colours) {
    const root = document.documentElement;
    if (!root || !root.style || typeof root.style.setProperty !== 'function' || !document.head) return; // no real page (the smoke check)
    let css = '';
    for (const role of COLOUR_ROLES) {
      const chosen = colours && isHex(colours[role.id]) ? colours[role.id] : '';
      if (!chosen) { root.style.removeProperty(role.token); continue; }
      root.style.setProperty(role.token, chosen);
      // Text, quiet text and rules on that block follow whichever of black or white reads better.
      const ink = inkOn(chosen);
      const tint = ink === '#0a0a0a' ? '10, 10, 10' : '248, 248, 248';
      css += role.tiles + ' { color: ' + ink + '; --ink: ' + ink + '; --paper: ' + (ink === '#0a0a0a' ? '#f8f8f8' : '#0a0a0a') + '; --dim: rgba(' + tint + ', .74); --rule: rgba(' + tint + ', .3); }\n';
    }
    let sheet = document.getElementById('your-colours');
    if (!sheet) { sheet = document.createElement('style'); sheet.id = 'your-colours'; document.head.appendChild(sheet); }
    sheet.textContent = css;
  }
  function applyAppearance() {
    document.documentElement.dataset.ground = state.ground === 'dark' ? 'dark' : 'light';
    if (window.hc && window.hc.setGround) window.hc.setGround(state.ground === 'dark');
    if (window.hc && window.hc.setZoom) window.hc.setZoom(state.size === 'big' ? 1.35 : 1);
    if (window.hc && window.hc.setFocusable && ui.focusApplied !== !!state.keepGameFocus) { ui.focusApplied = !!state.keepGameFocus; window.hc.setFocusable(!state.keepGameFocus); if (window.hc.reportGameFocus) window.hc.reportGameFocus(!!state.keepGameFocus); }
    if (window.hc && window.hc.setDebug && ui.debugApplied !== !!state.debug) { ui.debugApplied = !!state.debug; window.hc.setDebug(state.debug); }
    ui.debugAvailable = !!state.debug;
    applyColours(state.colours);
  }

  // ---- Trade ----------------------------------------------------------------------
  // Buy here, sell there, from UEX's player-reported prices. See src/core/trade.js.
  const JUMP_MINUTES = 12; // a guess: a trip through a jump point, gateway to gateway
  const FLIGHT_MINUTES = 4; // a guess: undock or take off, spool, and land, on top of quantum time
  // Systems by safety: green policed, orange lawless but quieter, red lawless.
  const TRADE_SYSTEMS = [['stanton', 'Stanton', 'safe'], ['nyx', 'Nyx', 'risky'], ['pyro', 'Pyro', 'danger']];
  const tradeStale = () => !state.trade || Date.now() - (state.trade.fetchedAt || 0) > 60 * 60 * 1000;
  const tradeSystemsOn = () => { const on = state.tradeSystems || {}; return new Set(TRADE_SYSTEMS.map(([id]) => id).filter((id) => on[id] !== false)); };

  function tradeShip() {
    const mine = activeShips();
    return mine.find((s) => s.id === state.tradeShipID) || mine.slice().sort((a, b) => (b.cargoCapacity || 0) - (a.cargoCapacity || 0))[0] || null;
  }

  // Where you start: the place picked in the From box, else where you are.
  // Where a run in progress ends: the next plan starts there.
  const runEndID = () => { const r = state.tradeRun; return r && r.hops.length ? r.hops[r.hops.length - 1].sell.locID : ''; };
  const planStartID = () => runEndID() || tradeFromID();

  function tradeFromID() {
    const here = hereLocationID();
    if (state.tradeUseHere !== false && here) return here;
    if (state.tradeFromID && state.locations.some((l) => l.id === state.tradeFromID)) return state.tradeFromID;
    return here;
  }

  const tradePlaceLabel = (loc) => (loc ? loc.name + ', ' + String(loc.system || '').replace(/^./, (c) => c.toUpperCase()) : '');
  const sysClass = (system) => { const hit = TRADE_SYSTEMS.find(([id]) => id === String(system || '').toLowerCase()); return hit ? hit[2] : ''; };
  // A place with its system's colour dot.
  const tradePlace = (loc) => '<span class="place"><i class="sysdot ' + sysClass(loc && loc.system) + '"></i>' + esc(loc ? loc.name : '?') + '</span>';

  // Worked out once per change of inputs: matching UEX terminals to places and timing every leg is slow.
  // Stock you typed in at a place: { commodity: SCU }, kept for 6 hours.
  const STOCK_HOURS = 6;
  // What you typed at a kiosk, per place and good: { scu, price, at }. Older saves held plain numbers.
  function typedAt(locID) {
    const s = locID && state.tradeStock && state.tradeStock[locID];
    if (!s || !s.goods) return {};
    const out = {};
    for (const [name, v] of Object.entries(s.goods)) out[name] = typeof v === 'number' ? { scu: v, price: null, at: s.at || 0 } : v;
    return out;
  }
  // The typed numbers used for planning: those from the last few hours.
  function stockHere(locID) {
    const all = typedAt(locID);
    const fresh = {};
    for (const [name, v] of Object.entries(all)) if (Date.now() - (v.at || 0) < STOCK_HOURS * 3600e3) fresh[name] = v;
    return Object.keys(fresh).length ? fresh : null;
  }

  // Commodities sold where you are, by the latest prices, for the stock box.
  function goodsSoldAt(locID) {
    if (!locID || !state.trade || !ui.tradePlaces) return [];
    const names = new Set();
    for (const p of state.trade.prices) if (p.buy > 0) { const loc = ui.tradePlaces.places.get(p.t); if (loc && loc.id === locID) names.add(p.name); }
    return [...names].sort();
  }

  function stockRow(fromLoc) {
    if (!fromLoc) return '';
    const goods = stockHere(fromLoc.id) || {};
    const sold = goodsSoldAt(fromLoc.id);
    return '<div class="stock-row"><span class="muted small">Stock at ' + esc(fromLoc.name) + '</span>' +
      Object.keys(goods).map((n) => '<span class="chip">' + esc(n) + ' ' + fmt(goods[n]) + ' <button class="btn quiet small" data-action="stock-remove" data-id="' + esc(n) + '" title="Remove">×</button></span>').join('') +
      '<input type="text" id="stock-what" list="stock-goods" placeholder="Commodity" autocomplete="off"><datalist id="stock-goods">' + sold.map((n) => '<option value="' + esc(n) + '"></option>').join('') + '</datalist>' +
      '<input type="number" id="stock-scu" min="0" placeholder="SCU">' +
      '<button class="btn small-btn" data-action="stock-add">Add</button></div>';
  }


  // ---- Run builder: lines of goods you plan before starting, every value editable ----
  // A line: { id, commodity, buyLocID, units, buyPrice, sellLocID, sellPrice }.
  const placeName = (id) => { const l = state.locations.find((x) => x.id === id); return l ? l.name : ''; };
  function priceAt(commodity, locID, side) {
    if (!state.trade || !ui.tradePlaces || !commodity || !locID) return null;
    let best = null;
    for (const p of state.trade.prices) {
      if (p.name !== commodity || !(p[side] > 0)) continue;
      const loc = ui.tradePlaces.places.get(p.t);
      if (!loc || loc.id !== locID) continue;
      if (!best || (side === 'buy' ? p.buy < best.buy : p.sell > best.sell)) best = p;
    }
    return best;
  }
  function findPlace(text) {
    const t = String(text || '').trim();
    if (!t) return null;
    return state.locations.find((l) => tradePlaceLabel(l) === t) || state.locations.find((l) => l.name === t) || (locations.matchLocation(t, state.locations) || {}).location || null;
  }
  // Whether a place can be a trade stop: the Stops setting, and for a ship that cannot land with
  // cargo (Hull C, D, E) only places with a loading dock in the synced facility data.
  function tradeStopOK(loc, ship) {
    if (!loc) return false;
    const kinds = state.tradeStops === 'stations' ? /^manmade/i : state.tradeStops === 'landing' ? /^(manmade|landingzone)/i : null;
    if (kinds && !kinds.test(String(loc.type || ''))) return false;
    if (ship && shipExternalOnly(ship)) return ((state.amenities || {})['Loading Dock'] || []).some((l) => l.id === loc.id);
    return true;
  }

  function buyersFor(commodity) {
    const on = tradeSystemsOn(); const ship = tradeShip();
    return sellPlacesFor(commodity).filter((x) => on.has(x.system) && tradeStopOK(x.loc, ship)).sort((a, b) => b.price - a.price);
  }

  // Stops in order, with the hold and the wallet worked out along the way.
  function buildRoute(lines) {
    const ship = tradeShip();
    const order = [];
    const add = (id) => { if (id && !order.includes(id)) order.push(id); };
    for (const l of lines) { add(l.buyLocID); add(l.sellLocID); }
    let load = 0, wallet = Number(state.tradeBudget) || 0, peak = 0, low = wallet, boxes = 0, profit = 0;
    const after = []; // hold and wallet when leaving each stop
    for (let k = 0; k < order.length; k++) {
      for (const l of lines) if (l.sellLocID === order[k] && order.indexOf(l.buyLocID) < k) { load -= l.units; wallet += l.units * (l.sellPrice || 0); }
      for (const l of lines) if (l.buyLocID === order[k]) {
        load += l.units; wallet -= l.units * (l.buyPrice || 0);
        const p = priceAt(l.commodity, l.buyLocID, 'buy');
        boxes += trade.boxesFor(l.units, p && p.sizes, ship && ship.maxContainerSCU).count;
      }
      peak = Math.max(peak, load); low = Math.min(low, wallet);
      after.push({ load, wallet });
    }
    for (const l of lines) if (l.sellLocID && l.sellPrice > 0) profit += l.units * (l.sellPrice - (l.buyPrice || 0));
    const fromID = tradeFromID();
    let minutes = fromID && order[0] ? legMinutes(fromID, order[0], ship) || 0 : 0;
    for (let k = 1; k < order.length; k++) minutes += legMinutes(order[k - 1], order[k], ship) || 0;
    minutes += order.length * (Number(state.minutesHangarStop) || 8) + boxes * (state.tradeBoxSeconds == null ? 12 : Number(state.tradeBoxSeconds) || 0) / 60;
    return { order, after, peak, low, boxes, profit, minutes, cap: ship ? ship.cargoCapacity || 0 : 0 };
  }

  // A new line: a good bought at locID, the most that fits and is affordable, sold at the best buyer.
  function newLine(locID, commodity, sellLocID) {
    const lines = state.tradeBuild.lines;
    const id = lines.reduce((n, l) => Math.max(n, l.id + 1), 0);
    const line = { id, commodity: commodity || '', buyLocID: locID, units: 0, buyPrice: 0, sellLocID: '', sellPrice: 0 };
    if (commodity) fillLine(line, sellLocID);
    return line;
  }
  function fillLine(line, sellLocID) {
    const p = priceAt(line.commodity, line.buyLocID, 'buy');
    line.buyPrice = p ? p.buy : 0;
    const buyers = buyersFor(line.commodity).filter((b) => b.loc.id !== line.buyLocID);
    const sell = (sellLocID && buyers.find((b) => b.loc.id === sellLocID)) || buyers[0] || null;
    line.sellLocID = sell ? sell.loc.id : sellLocID || '';
    line.sellPrice = sell ? sell.price : 0;
    // Room and money from the stop it is bought at onward: a chain stop has the earlier sales' money.
    const r = buildRoute(state.tradeBuild.lines.filter((l) => l !== line));
    const k = r.order.indexOf(line.buyLocID);
    const rest = k >= 0 ? r.after.slice(k) : [{ load: r.after.length ? r.after[r.after.length - 1].load : 0, wallet: r.after.length ? r.after[r.after.length - 1].wallet : Number(state.tradeBudget) || 0 }];
    const room = Math.max(0, r.cap - Math.max(...rest.map((x) => x.load)));
    const money = Math.max(0, Math.min(...rest.map((x) => x.wallet)));
    line.units = Math.max(0, Math.min(room, line.buyPrice > 0 ? Math.floor(money / line.buyPrice) : room));
  }

  // What could fill what is left: bought at the first stop, sold on the route first.
  function buildSuggestions(r) {
    const ship = tradeShip();
    const lines = state.tradeBuild.lines;
    const at = r.order[0];
    const room = r.cap - r.peak, money = r.low;
    if (!at || room < 1 || money < 1 || !state.trade || !ui.tradePlaces) return [];
    const taken = new Set(lines.filter((l) => l.buyLocID === at).map((l) => l.commodity));
    const floor = r.profit * (state.tradeExtraPct == null ? 10 : Number(state.tradeExtraPct) || 0) / 100;
    const out = new Map();
    for (const name of goodsSoldAt(at)) {
      if (taken.has(name)) continue;
      const p = priceAt(name, at, 'buy'); if (!p) continue;
      for (const b of buyersFor(name)) {
        if (b.price <= p.buy || b.loc.id === at) continue;
        const units = Math.min(room, Math.floor(money / p.buy), b.scu > 0 ? b.scu : room);
        if (units < 1) continue;
        const onRoute = r.order.includes(b.loc.id);
        const profit = units * (b.price - p.buy);
        if (profit < Math.max(5000, r.profit * 0.02) || (!onRoute && profit < floor)) continue;
        const extra = onRoute ? 0 : legMinutes(r.order[r.order.length - 1], b.loc.id, ship);
        const v = onRoute ? 1e12 + profit : extra == null ? -1 : profit / (extra + (Number(state.minutesHangarStop) || 8));
        const was = out.get(name);
        if (!was || v > was.v) out.set(name, { name, units, buy: p.buy, sell: b, profit, onRoute, extra, v });
      }
    }
    return [...out.values()].sort((a, b) => b.v - a.v).slice(0, 3);
  }

  // Lines into a run: a chain of hops (each bought where the last sold), the rest as extras.
  function buildToRun() {
    const lines = state.tradeBuild.lines.filter((l) => l.commodity && l.units > 0 && l.buyLocID && l.sellLocID);
    if (!lines.length) return null;
    const ship = tradeShip();
    const snap = (locID, price, l) => { const loc = state.locations.find((x) => x.id === locID) || { id: locID, name: '' }; const p = priceAt(l.commodity, l.buyLocID, 'buy');
      return snapPlace({ loc, price, system: String(loc.system || '').toLowerCase(), sizes: p ? p.sizes : [], at: Math.floor(Date.now() / 1000) }); };
    const asHop = (l) => { const p = priceAt(l.commodity, l.buyLocID, 'buy');
      return { commodity: l.commodity, units: l.units, cost: l.units * l.buyPrice, profit: l.units * (l.sellPrice - l.buyPrice), boxes: trade.boxesFor(l.units, p && p.sizes, ship && ship.maxContainerSCU), buy: snap(l.buyLocID, l.buyPrice, l), sell: snap(l.sellLocID, l.sellPrice, l) }; };
    const left = lines.slice();
    const hops = [], extras = [];
    let at = left[0].buyLocID;
    while (left.length) {
      const here = left.filter((l) => l.buyLocID === at);
      if (!here.length) break;
      const main = here.slice().sort((a, b) => b.units * (b.sellPrice - b.buyPrice) - a.units * (a.sellPrice - a.buyPrice))[0];
      hops.push(asHop(main));
      for (const l of here) { left.splice(left.indexOf(l), 1); if (l !== main) extras.push(Object.assign(asHop(l), { id: extras.length, from: hops.length - 1 })); }
      at = main.sellLocID;
    }
    const profit = hops.concat(extras).reduce((n, h) => n + h.profit, 0);
    return { startedAt: Date.now(), shipName: ship ? ship.name : '', profit, minutes: buildRoute(lines).minutes, done: [], hops, extras, skipped: left.length };
  }

  function tradeResults() {
    if (!state.trade || !state.locations.length) return null;
    const ship = tradeShip();
    // With a run going, the next runs start where it ends, bought right there.
    const endID = runEndID();
    const fromID = endID || tradeFromID();
    const systems = tradeSystemsOn();
    const anywhere = !endID && state.tradeScope === 'anywhere';
    const hereOnly = endID || (state.tradeScope === 'here' && fromID ? fromID : null);
    const stock = stockHere(fromID);
    const key = [JSON.stringify(stock), state.tradeStops, hereOnly, state.tradeBoxSeconds, state.trade.fetchedAt, ship && ship.id, fromID, state.tradeBudget, [...systems].join(','), anywhere, state.tradeSort, state.tradeRefineYield, state.locations.length].join('|');
    if (ui.tradeCache && ui.tradeCache.key === key) return ui.tradeCache;
    if (!ui.tradePlaces || ui.tradePlaces.key !== state.trade.fetchedAt + '|' + state.locations.length) {
      const bySystem = new Map();
      const match = (text, system) => {
        if (!text) return null;
        if (!bySystem.has(system)) bySystem.set(system, state.locations.filter((l) => !system || String(l.system || '').toLowerCase() === system));
        const m = locations.matchLocation(text, bySystem.get(system));
        return m && m.how !== 'region' ? m.location : null;
      };
      // Refineries with a yield bonus, placed the same way as terminals.
      const yields = (state.trade.yields || []).map((y) => {
        const where = [y.place, y.moon && y.moon !== y.place ? 'on ' + y.moon : y.planet && y.planet !== y.place ? 'on ' + y.planet : ''].join(' ').trim();
        return { name: y.name, value: y.value, loc: match(where, y.system) || match(y.place, y.system) };
      }).filter((y) => y.loc);
      ui.tradePlaces = { key: state.trade.fetchedAt + '|' + state.locations.length, places: trade.placeTerminals(state.trade.terminals, match), yields };
    }
    const places = ui.tradePlaces.places;
    // Stock you typed in for where you are replaces what UEX reported there (0: none left to buy).
    const prices = stock ? state.trade.prices.map((p) => {
      const t = p.buy > 0 ? stock[p.name] : null;
      const loc = t ? places.get(p.t) : null;
      if (!loc || loc.id !== fromID) return p;
      if (t.scu === 0) return Object.assign({}, p, { buy: 0 });
      return Object.assign({}, p, { at: Math.floor(Date.now() / 1000) }, t.scu > 0 ? { stock: t.scu } : {}, t.price > 0 ? { buy: t.price } : {});
    }) : state.trade.prices;
    const offers = trade.offers(prices, state.trade.terminals, places, { systems: systems.size ? systems : new Set(['none']), maxAgeDays: 7 });
    // Stations only, or stations and cities: outposts and places on a surface are left out.
    for (const o of offers.values()) { const ok = (e) => tradeStopOK(e.loc, ship); o.buys = o.buys.filter(ok); o.sells = o.sells.filter(ok); }
    const speed = (ship && ship.quantumSpeed > 0) ? ship.quantumSpeed : 2e8;
    const legs = new Map();
    // Quantum time is seconds for short hops, so each leg also gets FLIGHT_MINUTES for leaving, spooling and arriving.
    const minutes = (a, b) => {
      if (a === b) return 0;
      const k = a < b ? a + '>' + b : b + '>' + a;
      if (!legs.has(k)) { const d = locations.distanceBetween(a, b, state.locations, allJumps()); legs.set(k, d && d.distance >= 0 ? d.distance / speed / 60 + FLIGHT_MINUTES + (d.jumps || 0) * JUMP_MINUTES : null); }
      return legs.get(k);
    };
    const input = { offers, budget: Number(state.tradeBudget) || 0, cargo: ship ? ship.cargoCapacity || 0 : 0, maxBox: ship ? ship.maxContainerSCU || null : null,
      fromID: anywhere ? null : fromID, anywhere, startAt: hereOnly, minutes, stopMinutes: Number(state.minutesHangarStop) || 8, boxSeconds: state.tradeBoxSeconds == null ? 12 : Number(state.tradeBoxSeconds) || 0, sortBy: state.tradeSort };
    const runs = ship ? trade.bestRuns(Object.assign({}, input, { limit: 12 })) : [];
    const chains = ship ? trade.bestChains(Object.assign({}, input, { fromID, hops: 3, limit: 6 })) : [];
    // Fill the hold: goods bought where you are, all sold at one stop.
    const stacks = ship && fromID ? trade.stackRuns(Object.assign({}, input, { startAt: fromID, limit: 5 })) : [];
    // Each pick as a list of hops, and how far its first stop is from you.
    const toStart = (locID) => (fromID ? minutes(fromID, locID) : null);
    const items = runs.map((r, i) => ({ id: 'r' + i, kind: 'run', hops: [r], profit: r.profit, minutes: r.minutes, rate: r.rate, boxes: r.boxes.count, toStart: toStart(r.buy.loc.id) }))
      .concat(chains.map((c, i) => ({ id: 'c' + i, kind: 'chain', hops: c.hops, profit: c.profit, minutes: c.minutes, rate: c.rate, boxes: c.boxes, toStart: toStart(c.hops[0].buy.loc.id) })))
      .concat(stacks.map((k, i) => ({ id: 'k' + i, kind: 'stack', hops: [k.goods[0]], goods: k.goods, units: k.units, profit: k.profit, minutes: k.minutes, rate: k.rate, boxes: k.boxes, toStart: 0 })));
    // Refine: ore bought, left at a refinery in a system that is switched on, sold as metal.
    const refineries = ui.tradePlaces.yields.filter((y) => systems.has(String(y.loc.system || '').toLowerCase()) && tradeStopOK(y.loc, ship));
    const refine = trade.refineOptions(Object.assign({}, input, { fromID: tradeFromID() || null, yields: refineries, yieldPct: Number(state.tradeRefineYield) || 0 }));
    ui.tradeCache = { key, ship, fromID, anywhere, hereOnly, items, refine, refineries: refineries.length, overview: trade.overview(offers), placed: places.size, terminals: state.trade.terminals.length };
    return ui.tradeCache;
  }

  // The map of a pick: start, then each stop, buying (pick up), selling (drop off) or both.
  function tradeMapTile(item, fromID) {
    const stops = [];
    const first = item.hops[0].buy.loc;
    if (fromID && fromID !== first.id) { const loc = state.locations.find((l) => l.id === fromID); stops.push({ label: 'Start', name: loc ? loc.name : '', loc, key: fromID }); }
    stops.push({ label: '1', name: first.name, loc: first, key: first.id, pick: true });
    item.hops.forEach((h, i) => stops.push({ label: String(i + 2), name: h.sell.loc.name, loc: h.sell.loc, key: h.sell.loc.id + '#' + i, drop: true, pick: i < item.hops.length - 1 }));
    const maps = routeMap.routeMaps(stops, state.locations, allJumps(), { width: 520, height: 460, numbersOnly: true, scenery: true });
    if (!maps.svg.length) return '<div class="warn">These places have no map position.</div>';
    const routeKey = 'trade>' + stops.map((x) => x.key).join('>');
    if (!ui.mapPick || ui.mapPick.key !== routeKey) ui.mapPick = { key: routeKey, focus: null, index: 0 };
    const shown = Math.min(ui.mapPick.index, maps.svg.length - 1);
    const tabs = maps.svg.length > 1 ? '<div class="seg map-tabs">' + maps.systems.map((sys, i) => '<button class="btn small-btn' + (i === shown ? ' solid' : '') + '" data-action="map-panel" data-id="' + i + '">' + esc(sys.charAt(0).toUpperCase() + sys.slice(1)) +
      // A route that goes back to a system gets numbered tabs: Stanton 1, Pyro, Stanton 2.
      (maps.systems.filter((x) => x === sys).length > 1 ? ' ' + maps.systems.slice(0, i + 1).filter((x) => x === sys).length : '') + '</button>').join('') + '</div>' : '';
    return tabs + '<div class="maps one">' + maps.svg[shown] + '</div>';
  }

  // The steps of a pick, one line per stop: what to sell there and what to buy.
  function tradeSteps(item, fromID, now) {
    const lines = [];
    const first = item.hops[0].buy;
    if (fromID && fromID !== first.loc.id) lines.push('<li><span class="n start">Start</span><span>' + tradePlace(state.locations.find((l) => l.id === fromID)) + (item.toStart != null ? '<div class="muted small">' + scoring.formatMinutes(item.toStart) + ' away</div>' : '') + '</span></li>');
    const buyText = (h) => 'Buy ' + fmt(h.units) + ' SCU ' + esc(h.commodity) + (h.boxes ? ' (' + fmt(h.boxes.count) + ' × ' + h.boxes.size + ' SCU boxes)' : '') + ' <span class="muted small" title="Reported ' + esc(trade.ageText(h.buy.at, now)) + '">' + fmt(h.buy.price) + ' each, ' + fmt(h.cost) + ' total</span>';
    const sellText = (h) => 'Sell ' + esc(h.commodity) + ' <span class="muted small" title="Reported ' + esc(trade.ageText(h.sell.at, now)) + '">' + fmt(h.sell.price) + ' each, +' + fmt(h.profit) + '</span>';
    if (item.goods) {
      lines.push('<li><span class="n pick">1</span><span>' + tradePlace(first.loc) + guideLine(first.loc) + item.goods.map((g) => '<div>' + buyText(g) + '</div>').join('') + '</span></li>');
      lines.push('<li><span class="n drop">2</span><span>' + tradePlace(item.hops[0].sell.loc) + guideLine(item.hops[0].sell.loc) + item.goods.map((g) => '<div>' + sellText(g) + '</div>').join('') + '</span></li>');
      return '<ol class="map-key trade-key">' + lines.join('') + '</ol>';
    }
    lines.push('<li><span class="n pick">1</span><span>' + tradePlace(first.loc) + guideLine(first.loc) + '<div>' + buyText(item.hops[0]) + '</div></span></li>');
    item.hops.forEach((h, i) => {
      const next = item.hops[i + 1];
      lines.push('<li><span class="n ' + (next ? 'both' : 'drop') + '">' + (i + 2) + '</span><span>' + tradePlace(h.sell.loc) + guideLine(h.sell.loc) + '<div>' + sellText(h) + '</div>' + (next ? '<div>' + buyText(next) + '</div>' : '') + '</span></li>');
    });
    return '<ol class="map-key trade-key">' + lines.join('') + '</ol>';
  }

  // Where a place is, in words: "Outpost on Calliope, a moon of microTech".
  function guideOf(loc) {
    const real = loc && state.locations.find((l) => l.id === loc.id);
    const g = real ? locations.placeGuide(real, state.locations) : null;
    if (g && /^Open space/.test(g.what)) { const near = routeMap.areaOf(real, state.locations, allJumps()); if (near) g.what = 'Open space, near ' + near; }
    return g;
  }
  const guideLine = (loc) => { const g = guideOf(loc); return g ? '<div class="guide">' + esc(g.what) + (g.course ? '. ' + esc(g.course) : '') + '</div>' : ''; };

  // The planet a stop belongs to, seen from above, with its moons and stations: the stop, or the
  // moon it is on, is ringed. Distances are squeezed so near stations and far moons both fit.
  function localMapSVG(loc) {
    const real = loc && state.locations.find((l) => l.id === loc.id);
    const g = real ? locations.placeGuide(real, state.locations) : null;
    const planet = g && (g.planet || (g.body && /^planet$/i.test(g.body.type) ? g.body : null));
    if (!planet) return '';
    const W = 300, H = 340, cx = W / 2, cy = H / 2 + 6, pr = 16;
    const kids = state.locations.filter((l) => l.parentID === planet.id && /^(moon|manmade|landingzone)/i.test(String(l.type || '')));
    const dist = (l) => Math.hypot(l.x - planet.x, l.y - planet.y, (l.z || 0) - (planet.z || 0));
    const surfaceD = Math.max(1, ...state.locations.filter((l) => l.parentID === planet.id && /^outpost/i.test(l.type || '')).map(dist).slice(0, 5));
    const far = Math.max(surfaceD * 2, ...kids.map(dist));
    const radius = (d) => (d < surfaceD * 1.6 ? pr + 16 : pr + 34 + (Math.log(d / surfaceD) / Math.log(far / surfaceD)) * (Math.min(W, H) / 2 - pr - 50));
    const at = (l, r) => { const a = Math.atan2(l.y - planet.y, l.x - planet.x); return [cx + r * Math.cos(a), cy - r * Math.sin(a)]; };
    const target = g.body && g.body.id !== planet.id ? g.body : real; // a moon outpost rings its moon
    const marks = [];
    const taken = [];
    for (const k of kids.slice().sort((p, q) => (/^moon$/i.test(q.type) ? 1 : 0) - (/^moon$/i.test(p.type) ? 1 : 0) || (p.id === target.id ? -1 : 0))) {
      const [x, y] = at(k, radius(dist(k)));
      const on = k.id === target.id;
      const moon = /^moon$/i.test(k.type);
      marks.push('<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (moon ? 6 : 3) + '" class="' + (moon ? 'lm-moon' : 'lm-st') + (on ? ' lm-on' : '') + '"/>');
      if (moon || on) {
        // Labels that would sit on another are moved down a line.
        let ly = y + 4;
        const clash = () => taken.some((t) => Math.abs(t.y - ly) < 11 && Math.abs(t.x - (x + 9)) < 70);
        while (clash()) ly += 12;
        if (ly > H - 4) { ly = y - 8; while (clash()) ly -= 12; } // off the bottom: stack upwards
        taken.push({ x: x + 9, y: ly });
        marks.push('<text x="' + (x + 9).toFixed(1) + '" y="' + ly.toFixed(1) + '" class="lm-t' + (on ? ' lm-on-t' : '') + '">' + esc(k.name) + '</text>');
      }
      if (on) marks.push('<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (moon ? 11 : 8) + '" class="lm-ring"/>');
    }
    if (target.id === real.id && real.parentID === planet.id && !kids.some((k) => k.id === real.id)) {
      // An outpost or city on the planet itself: on its rim, on the side it sits.
      const [x, y] = at(real, pr);
      marks.push('<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="7" class="lm-ring"/><text x="' + (x + 10).toFixed(1) + '" y="' + (y + 4).toFixed(1) + '" class="lm-t lm-on-t">' + esc(real.name) + '</text>');
    }
    return '<svg class="localmap" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(planet.name) + ' and what is around it">' +
      '<text x="8" y="14" class="lm-h">' + esc(planet.name) + '</text>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + pr + '" class="lm-planet"/>' + marks.join('') + '</svg>';
  }

  // A started run keeps its own copy of the hops: places by id, prices as they were.
  const snapPlace = (o) => ({ locID: o.loc.id, name: o.loc.name, system: o.system || o.loc.system, price: o.price, terminal: o.terminal ? o.terminal.name : '', sizes: o.sizes || [], at: o.at });
  const runLoc = (p) => state.locations.find((l) => l.id === p.locID) || { id: p.locID, name: p.name, system: p.system };
  // The run's hops in the shape the map and steps use.
  const liveHops = (run) => run.hops.map((h) => Object.assign({}, h, {
    buy: Object.assign({}, h.buy, { loc: runLoc(h.buy), system: h.buy.system }), sell: Object.assign({}, h.sell, { loc: runLoc(h.sell), system: h.sell.system }) }));
  // Each stop of a run and what to do there: buy at the first, then sell (and buy again) at each next.
  // What a hop or an extra really came to: the numbers you typed, else the plan (scaled to what you got).
  function hopActual(run, h, buyKey, sellKey) {
    const got = (run.actual || {})[buyKey] || {};
    const units = got.units >= 0 && got.units !== '' && got.units != null ? Number(got.units) : h.units;
    const cost = got.amount > 0 ? Number(got.amount) : got.price > 0 ? units * Number(got.price) : units === h.units ? h.cost : units * h.buy.price;
    const sold = (run.actual || {})[sellKey] || {};
    const income = sold.amount > 0 ? Number(sold.amount) : sold.price > 0 ? units * Number(sold.price) : units * h.sell.price;
    return { units, cost, income, profit: income - cost };
  }
  // What the run should make now: each buy and sale as you entered it, else as planned.
  const runExpected = (run) => run.hops.reduce((sum, h, i) => sum + hopActual(run, h, 'b' + i, 's' + i).profit, 0) +
    (run.extras || []).reduce((sum, x) => sum + hopActual(run, x, 'xb' + x.id, 'xs' + x.id).profit, 0);
  const runMade = (run) => run.hops.reduce((sum, h, i) => sum + (run.done.includes('s' + i) ? hopActual(run, h, 'b' + i, 's' + i).profit : 0), 0) +
    (run.extras || []).reduce((sum, x) => sum + (run.done.includes('xs' + x.id) ? hopActual(run, x, 'xb' + x.id, 'xs' + x.id).profit : 0), 0);

  function runStops(run) {
    const boxText = (h) => (h.boxes ? ', ' + fmt(h.boxes.count) + ' × ' + h.boxes.size + ' SCU boxes' : '');
    const buyJob = (h, key) => { const a = hopActual(run, h, key, ''); return { key, h, buy: true, text: 'Buy ' + fmt(a.units) + ' SCU ' + h.commodity, note: fmt(h.buy.price) + ' each, ' + fmt(a.cost) + ' total' + boxText(h.boxes && a.units !== h.units ? { boxes: { size: h.boxes.size, count: Math.ceil(a.units / h.boxes.size) } } : h) }; };
    const sellJob = (h, key, buyKey) => ({ key, h, sell: true, buyKey, text: 'Sell ' + fmt(hopActual(run, h, buyKey, key).units) + ' SCU ' + h.commodity, note: fmt(h.sell.price) + ' each' });
    const stops = [{ loc: run.hops[0].buy, jobs: [buyJob(run.hops[0], 'b0')] }];
    run.hops.forEach((h, i) => {
      const jobs = [sellJob(h, 's' + i, 'b' + i)];
      const next = run.hops[i + 1];
      if (next) jobs.push(buyJob(next, 'b' + (i + 1)));
      stops.push({ loc: h.sell, jobs });
    });
    // Extras: bought alongside a hop, sold at a stop already on the route, else at a stop of their own after the hop's sale.
    for (const x of run.extras || []) {
      const at = stops.findIndex((st) => st.jobs.some((j) => j.key === 'b' + x.from));
      if (at < 0) continue;
      const bi = stops[at].jobs.findIndex((j) => j.key === 'b' + x.from);
      stops[at].jobs.splice(bi + 1, 0, buyJob(x, 'xb' + x.id));
      const sell = sellJob(x, 'xs' + x.id, 'xb' + x.id);
      const there = stops.findIndex((st, k) => k > at && st.loc.locID === x.sell.locID);
      if (there >= 0) stops[there].jobs.splice(1, 0, sell);
      else stops.splice(Math.min(at + 2, stops.length), 0, { loc: x.sell, jobs: [sell], extra: true });
    }
    return stops;
  }
  function finishTradeRun(ended) {
    const run = state.tradeRun;
    if (!run) return;
    const made = runMade(run);
    state.tradeLog = [{ startedAt: run.startedAt, endedAt: Date.now(), route: [run.hops[0].buy.name].concat(run.hops.map((h) => h.sell.name)), goods: run.hops.map((h) => h.commodity).concat((run.extras || []).map((x) => x.commodity)),
      expected: runExpected(run), made, ended: !!ended, ship: run.shipName }].concat(state.tradeLog || []).slice(0, 30);
    state.tradeRun = null;
  }

  // Every place buying a commodity, best price per place, from the latest prices (all systems).
  function sellPlacesFor(commodity) {
    if (!state.trade || !ui.tradePlaces) return [];
    const tByID = new Map(state.trade.terminals.map((t) => [t.id, t]));
    const best = new Map();
    for (const p of state.trade.prices) {
      if (p.name !== commodity || !(p.sell > 0)) continue;
      const loc = ui.tradePlaces.places.get(p.t);
      if (!loc) continue;
      const was = best.get(loc.id);
      if (!was || p.sell > was.price) best.set(loc.id, { loc, price: p.sell, scu: p.demand, at: p.at, terminal: tByID.get(p.t), system: String(loc.system || '').toLowerCase() });
    }
    return [...best.values()];
  }

  // Where else a hop's cargo could be sold: type a place or pick one from the list of places buying it.
  // A place with no reported price, or a price you see at the kiosk, can be typed in.
  function resellMinutes(id) {
    const here = hereLocationID();
    if (!here) return null;
    if (here === id) return 0;
    const ship = tradeShip();
    const speed = ship && ship.quantumSpeed > 0 ? ship.quantumSpeed : 2e8;
    const d = locations.distanceBetween(here, id, state.locations, allJumps());
    return d && d.distance >= 0 ? d.distance / speed / 60 + FLIGHT_MINUTES + (d.jumps || 0) * JUMP_MINUTES : null;
  }
  function resellOptions(run, i) {
    const h = run.hops[i];
    const here = hereLocationID();
    return sellPlacesFor(h.commodity).map((o) => {
      const units = o.scu > 0 ? Math.min(h.units, Math.floor(o.scu)) : h.units;
      return Object.assign(o, { units, profit: units * (o.price - h.buy.price), here: o.loc.id === here, label: o.loc.name + ', ' + fmt(o.price) + ' each, ' + (units * (o.price - h.buy.price) >= 0 ? '+' : '') + fmt(units * (o.price - h.buy.price)) + (o.loc.id === here ? ' (you are here)' : '') });
    }).sort((a, b) => (b.here - a.here) || (b.profit - a.profit));
  }
  // The places menu under the box: buyers first, then every other station, outpost and city,
  // greyed, so a place you type is always there even when no price is reported.
  function resellMenu(run, i, text) {
    const h = run.hops[i];
    const q = String(text || '').toLowerCase().trim();
    const buyers = resellOptions(run, i);
    const buyerIDs = new Set(buyers.map((o) => o.loc.id));
    const hit = (name) => !q || name.toLowerCase().includes(q);
    const picked = ui.resellPick && ui.resellPick.i === i ? ui.resellPick.locID : null;
    const rows = buyers.filter((o) => hit(o.loc.name)).slice(0, 12).map((o) => '<button class="resell-item' + (picked === o.loc.id ? ' on' : '') + '" data-action="resell-choose" data-id="' + i + '|' + esc(o.loc.id) + '">' + tradePlace(o.loc) + (o.here ? ' <span class="here">You are here</span>' : '') +
      '<span class="push">' + fmt(o.price) + ' each <strong>' + (o.profit >= 0 ? '+' : '') + fmt(o.profit) + '</strong></span></button>');
    {
      // Everywhere else, greyed: where you are first, then by name (by distance when you have typed nothing).
      const here = hereLocationID();
      const hereLoc = here && state.locations.find((l) => l.id === here);
      const far = (l) => (hereLoc && l.system === hereLoc.system ? Math.hypot(l.x - hereLoc.x, l.y - hereLoc.y) : Infinity);
      const others = state.locations.filter((l) => !buyerIDs.has(l.id) && /station|outpost|landingzone|manmade/i.test(String(l.type || '').replace(/[^a-z]/gi, '')) && hit(l.name))
        .sort((a, b) => (b.id === here) - (a.id === here) || (q ? 0 : far(a) - far(b)) || a.name.localeCompare(b.name)).slice(0, q ? 20 : 30);
      others.forEach((l) => rows.push('<button class="resell-item none' + (picked === l.id ? ' on' : '') + '" data-action="resell-choose" data-id="' + i + '|' + esc(l.id) + '">' + tradePlace(l) + (l.id === here ? ' <span class="here">You are here</span>' : '') +
        '<span class="push muted small">no reported price for ' + esc(h.commodity) + '</span></button>'));
    }
    return rows.length ? rows.join('') : '<div class="muted small resell-empty">No place by that name.</div>';
  }

  function resellList(run, i) {
    const h = run.hops[i];
    const opts = resellOptions(run, i);
    const pick = ui.resellPick && ui.resellPick.i === i ? ui.resellPick : null;
    const loc = pick ? state.locations.find((l) => l.id === pick.locID) : null;
    const offer = loc ? opts.find((o) => o.loc.id === loc.id) : null;
    const price = pick && pick.price > 0 ? pick.price : offer ? offer.price : null;
    const units = offer ? offer.units : h.units;
    const profit = price != null ? units * (price - h.buy.price) : null;
    const mins = loc ? resellMinutes(loc.id) : null;
    const later = run.hops.length - 1 - i;
    return '<div class="resell">' +
      (later > 0 ? '<div class="warn">Ends the chain here: drops ' + plural(later, 'later hop') + '.</div>' : '') +
      '<div class="row tight"><div class="resell-box"><input type="text" class="resell-place" data-resell-hop="' + i + '" autocomplete="off" placeholder="Type a place, or pick from the list" value="' + esc(loc ? loc.name : '') + '">' +
      '<div class="resell-menu" id="resell-menu-' + i + '">' + resellMenu(run, i, '') + '</div></div>' +
      (loc ? '<label class="muted small">Price each <input type="number" min="0" class="resell-price" data-resell-price="' + i + '" value="' + esc(price != null ? price : '') + '" placeholder="?"></label>' : '') + '</div>' +
      (loc ? '<div class="resell-preview">' + tradePlace(loc) + (mins != null ? ' <span class="muted small">' + (mins === 0 ? 'you are here' : scoring.formatMinutes(mins) + ' from you') + '</span>' : '') +
        (profit != null ? ' <strong>' + (profit >= 0 ? '+' : '') + fmt(profit) + '</strong> <span class="muted small">vs +' + fmt(h.profit) + ' planned' + (units < h.units ? ', only ' + fmt(units) + ' SCU wanted' : '') + (offer && !(pick.price > 0) ? ', reported ' + trade.ageText(offer.at, Math.floor(Date.now() / 1000)) : '') + '</span>'
          : ' <span class="muted small">No reported price here. Type the price the kiosk shows.</span>') +
        ' <button class="btn small-btn" data-action="trade-resell" data-id="' + i + '"' + (price != null ? '' : ' disabled') + '>Sell here instead</button></div>'
        : '<div class="muted small">' + (opts.length ? opts.length + ' places buy ' + esc(h.commodity) + ' in the latest prices.' : 'No place buying ' + esc(h.commodity) + ' in the latest prices: type one and the price you see.') + '</div>') +
      '</div>';
  }

  // Quantum time plus FLIGHT_MINUTES per leg, and JUMP_MINUTES per jump, as in the run planner.
  function legMinutes(a, b, ship) {
    if (a === b) return 0;
    const d = locations.distanceBetween(a, b, state.locations, allJumps());
    if (!d || !(d.distance >= 0)) return null;
    const speed = ship && ship.quantumSpeed > 0 ? ship.quantumSpeed : 2e8;
    return d.distance / speed / 60 + FLIGHT_MINUTES + (d.jumps || 0) * JUMP_MINUTES;
  }

  // Room left after a short buy, and what could fill it: bought where you are, sold on the route first.
  function fillOptions(run, i) {
    const h = run.hops[i];
    const ship = state.ships.find((sh) => sh.name === run.shipName) || null;
    if (!h || !ship || !state.trade || !ui.tradePlaces) return null;
    const mine = (run.extras || []).filter((x) => x.from === i);
    const got = hopActual(run, h, 'b' + i, 's' + i);
    const room = (ship.cargoCapacity || 0) - got.units - mine.reduce((n, x) => n + hopActual(run, x, 'xb' + x.id, 'xs' + x.id).units, 0);
    // Money on hand at that stop: your budget, less what was bought and plus what was sold so far.
    let wallet = Number(state.tradeBudget) || 0;
    for (const st of runStops(run)) {
      for (const j of st.jobs) {
        const isX = j.key[0] === 'x', id = isX ? j.key.slice(2) : j.key.slice(1);
        const hop = isX ? (run.extras || []).find((x) => String(x.id) === id) : run.hops[Number(id)];
        if (!hop) continue;
        const a = isX ? hopActual(run, hop, 'xb' + hop.id, 'xs' + hop.id) : hopActual(run, hop, 'b' + id, 's' + id);
        if (j.sell) wallet += a.income; else if (j.buy) wallet -= a.cost;
      }
      if (st.jobs.some((j) => j.key === 'b' + i)) break;
    }
    const money = Math.max(h.cost - got.cost - mine.reduce((n, x) => n + hopActual(run, x, 'xb' + x.id, 'xs' + x.id).cost, 0), wallet);
    if (room < 1 || money < 1) return { room, money, list: [] };
    const on = tradeSystemsOn();
    const route = new Set(run.hops.slice(i).map((hp) => hp.sell.locID));
    const taken = new Set([h.commodity].concat(mine.map((x) => x.commodity)));
    const list = [];
    for (let p of state.trade.prices) {
      if (!(p.buy > 0) || taken.has(p.name)) continue;
      const loc = ui.tradePlaces.places.get(p.t);
      if (!loc || loc.id !== h.buy.locID) continue;
      const t = (stockHere(loc.id) || {})[p.name];
      if (t && t.scu === 0) continue;
      if (t) p = Object.assign({}, p, t.price > 0 ? { buy: t.price } : {}, t.scu > 0 ? { stock: t.scu } : {});
      for (const s of sellPlacesFor(p.name)) {
        if (s.price <= p.buy || !on.has(s.system) || !tradeStopOK(s.loc, ship)) continue;
        // The cargo rides along until it is sold, so the room is the least left over every hop until then.
        const k = run.hops.findIndex((hp, n) => n >= i && hp.sell.locID === s.loc.id);
        const until = k >= 0 ? k : Math.min(i + 1, run.hops.length - 1);
        let space = room;
        for (let n = i + 1; n <= until; n++) space = Math.min(space, (ship.cargoCapacity || 0) - hopActual(run, run.hops[n], 'b' + n, 's' + n).units - mine.reduce((m, x) => m + hopActual(run, x, 'xb' + x.id, 'xs' + x.id).units, 0));
        const units = Math.min(space, Math.floor(money / p.buy), p.stock > 0 ? p.stock : space, s.scu > 0 ? s.scu : space);
        if (units < 1) continue;
        const boxes = trade.boxesFor(units, p.sizes, ship.maxContainerSCU);
        const onRoute = route.has(s.loc.id);
        const extra = onRoute ? 0 : legMinutes(h.sell.locID, s.loc.id, ship);
        list.push({ commodity: p.name, units, cost: units * p.buy, profit: units * (s.price - p.buy), boxes, sizes: p.sizes || [], onRoute, extra,
          buy: { loc, price: p.buy, at: p.at, sizes: p.sizes, system: String(loc.system || '').toLowerCase() }, sell: s });
      }
    }
    // Best place per commodity; on the route first, then by profit for the added time.
    const best = new Map();
    for (const o of list) { const k = o.commodity; const was = best.get(k); const v = o.onRoute ? 1e12 + o.profit : o.extra == null ? -1 : o.profit / (o.extra + Number(state.minutesHangarStop || 8)); if (!was || v > was.v) best.set(k, Object.assign(o, { v })); }
    // An extra stop must add at least tradeExtraPct % of the run's profit; on-route sales always count.
    const pct = state.tradeExtraPct == null ? 10 : Number(state.tradeExtraPct) || 0;
    const floor = runExpected(run) * pct / 100;
    const all = [...best.values()];
    const kept = all.filter((o) => o.onRoute || o.profit >= floor);
    return { room, money, hidden: all.length - kept.length, list: kept.sort((a, b) => b.v - a.v).slice(0, 3) };
  }

  function fillTile(run, i) {
    const f = fillOptions(run, i);
    if (!f || f.room < 1 || f.money < 1 || (!f.list.length && f.money < 1000)) return '';
    ui.fill = ui.fill || {}; ui.fill[i] = f.list;
    return '<div class="fill"><div class="row tight muted small"><span>Room for ' + fmt(f.room) + ' SCU, ' + fmt(f.money) + ' aUEC spare</span>' +
      '<label class="push">Extra stop if over <input type="number" min="0" max="100" class="pct" data-bind="tradeExtraPct" value="' + esc(state.tradeExtraPct == null ? 10 : state.tradeExtraPct) + '">% of run</label></div>' +
      (f.list.length ? f.list.map((o, k) => '<div class="fill-row"><span><strong>' + esc(o.commodity) + '</strong> ' + fmt(o.units) + ' SCU <span class="muted small">' + fmt(o.buy.price) + ' → ' + fmt(o.sell.price) + '</span> ' + tradePlace(o.sell.loc) +
        ' <span class="muted small">' + (o.onRoute ? 'on your route' : o.extra != null ? '+' + scoring.formatMinutes(o.extra) : '') + '</span> <strong>+' + fmt(o.profit) + '</strong></span>' +
        '<button class="btn small-btn" data-action="trade-fill" data-id="' + i + '|' + k + '">Add</button></div>').join('')
        : '<div class="muted small">Nothing here worth adding' + (f.hidden ? ': ' + plural(f.hidden, 'extra stop') + ' under ' + esc(state.tradeExtraPct == null ? 10 : state.tradeExtraPct) + '%' : '') + '.</div>') + '</div>';
  }

  // What you really got: shown once a buy or sale is ticked, filled in with the plan.
  function gotInputs(run, j) {
    if (!run.done.includes(j.key) || !(j.buy || j.sell)) return '';
    const a = (run.actual || {})[j.key] || {};
    const h = j.key[0] === 'x' ? (run.extras || []).find((x) => String(x.id) === j.key.slice(2)) : run.hops[Number(j.key.slice(1))];
    if (!h) return '';
    const plan = hopActual(run, h, j.buy ? j.key : j.buyKey, j.sell ? j.key : '');
    return '<div class="got muted small">Got ' + (j.buy ? '<input type="number" min="0" data-got="' + j.key + '|units" value="' + esc(a.units != null ? a.units : h.units) + '"> SCU for ' : '') +
      '<input type="number" min="0" class="wide" data-got="' + j.key + '|amount" value="' + esc(a.amount > 0 ? a.amount : j.buy ? plan.cost : plan.income) + '"> aUEC</div>';
  }

  // A filler sold at another stop of the run instead, at the price the kiosk shows.
  function moveExtraTile(run, x) {
    const stops = run.hops.slice(x.from).map((h) => h.sell).filter((p, k, a) => p.locID !== x.sell.locID && a.findIndex((q) => q.locID === p.locID) === k);
    if (!stops.length) return '';
    const pick = ui.moveExtra && ui.moveExtra.id === x.id ? ui.moveExtra : { id: x.id, locID: stops[0].locID, price: '' };
    ui.moveExtra = pick;
    return '<div class="got muted small">Sell at <select data-move-extra="loc">' + stops.map((p) => '<option value="' + esc(p.locID) + '"' + (p.locID === pick.locID ? ' selected' : '') + '>' + esc(p.name) + '</option>').join('') + '</select>' +
      ' for <input type="number" min="0" data-move-extra="price" placeholder="price each" value="' + esc(pick.price) + '"> each' +
      ' <button class="btn small-btn" data-action="trade-move-extra" data-id="' + x.id + '"' + (pick.price > 0 ? '' : ' disabled') + '>Move</button></div>';
  }

  // A buy or sale in the run, with its SCU and price editable in place.
  function jobLine(run, j) {
    const done = run.done.includes(j.key);
    const a = (run.actual || {})[j.key] || {};
    const h = j.h;
    const tick = '<input type="checkbox" data-trade-tick="' + j.key + '"' + (done ? ' checked' : '') + '>';
    if (!h) return '<div class="trade-job' + (done ? ' is-done' : '') + '">' + tick + esc(j.text) + '</div>';
    const num = (field, value, cls) => '<input type="number" min="0" class="' + (cls || '') + '" data-got="' + j.key + '|' + field + '" value="' + esc(value) + '">';
    if (j.buy) {
      const act = hopActual(run, h, j.key, '');
      const size = h.boxes && h.boxes.size;
      return '<div class="trade-job edit' + (done ? ' is-done' : '') + '">' + tick + '<span>Buy ' + num('units', act.units) + ' SCU <strong>' + esc(h.commodity) + '</strong> at ' + num('price', a.price > 0 ? a.price : h.buy.price, 'wide') + ' each' +
        ' <span class="muted small">' + fmt(act.cost) + ' total' + (size ? ', ' + fmt(Math.ceil(act.units / size)) + ' × ' + size + ' SCU boxes' : '') + '</span></span></div>';
    }
    const act = hopActual(run, h, j.buyKey, j.key);
    return '<div class="trade-job edit' + (done ? ' is-done' : '') + '">' + tick + '<span>Sell ' + fmt(act.units) + ' SCU <strong>' + esc(h.commodity) + '</strong> at ' + num('price', a.price > 0 ? a.price : h.sell.price, 'wide') + ' each' +
      ' <span class="muted small">' + (act.profit >= 0 ? '+' : '') + fmt(act.profit) + '</span></span></div>';
  }

  // Fill the hold, under the run: goods from the stop you are buying at, going to the next location.
  function runFillTile(run, stop) {
    // The hop bought at your next stop; none when nothing is bought there.
    const job = stop && stop.jobs.find((j) => /^b\d+$/.test(j.key));
    if (!job) return '';
    const i = Number(job.key.slice(1));
    const f = fillOptions(run, i);
    if (!f || f.room < 1 || f.money < 1) return '';
    ui.fill = ui.fill || {}; ui.fill[i] = f.list;
    const h = run.hops[i];
    return '<div class="fill run-fill"><div class="row"><h3>Fill the hold</h3><span class="muted small">at ' + esc(h.buy.name) + ' · room for ' + fmt(f.room) + ' SCU, ' + fmt(f.money) + ' aUEC spare</span>' +
      '<label class="push muted small">Extra stop if over <input type="number" min="0" max="100" class="pct" data-bind="tradeExtraPct" value="' + esc(state.tradeExtraPct == null ? 10 : state.tradeExtraPct) + '">% of run</label></div>' +
      (f.list.length ? f.list.map((o, k) => { const key = i + '|' + k; const u = (ui.fillUnits || {})[key] != null ? ui.fillUnits[key] : o.units;
        return '<div class="fill-row"><span><strong>' + esc(o.commodity) + '</strong> <input type="number" min="0" data-fill-units="' + key + '" value="' + esc(u) + '"> SCU <span class="muted small">' + fmt(o.buy.price) + ' → ' + fmt(o.sell.price) + '</span> → ' + tradePlace(o.sell.loc) +
          ' <span class="muted small">' + (o.onRoute ? 'on your route' : o.extra != null ? '+' + scoring.formatMinutes(o.extra) : '') + '</span> <strong>+' + fmt(u * (o.sell.price - o.buy.price)) + '</strong></span>' +
          '<button class="btn small-btn" data-action="trade-fill" data-id="' + key + '">Add</button></div>'; }).join('')
        : '<div class="muted small">Nothing here worth adding' + (f.hidden ? ': ' + plural(f.hidden, 'extra stop') + ' under ' + esc(state.tradeExtraPct == null ? 10 : state.tradeExtraPct) + '%' : '') + '.</div>') + '</div>';
  }

  function tradeRunTile() {
    const run = state.tradeRun;
    if (!run) return '';
    const stops = runStops(run);
    const all = [].concat(...stops.map((st) => st.jobs.map((j) => j.key)));
    const nextStop = stops.findIndex((st) => st.jobs.some((j) => !run.done.includes(j.key)));
    const made = runMade(run);
    const mins = Math.round((Date.now() - run.startedAt) / 60000);
    const finished = all.every((k) => run.done.includes(k));
    const item = { hops: liveHops(run) };
    // From game telemetry: the quantum target, flagged when it is not the next stop.
    let heading = '';
    if (ui.teleHeading && nextStop >= 0 && ui.tele && ui.tele.status === 'connected') {
      const want = runLoc(stops[nextStop].loc);
      const m = locations.matchLocation(ui.teleHeading, state.locations);
      const same = want && m && m.how !== 'region' && m.location.id === want.id;
      heading = '<p class="heading-note' + (same ? '' : ' bad') + '">Quantum to ' + esc(ui.teleHeading) + (same ? '' : '. Next stop is ' + esc(want ? want.name : '') + '.') + '</p>';
    }
    const rows = stops.map((st, i) => '<li class="' + (i === nextStop ? 'next' : '') + '"><span class="n ' + (i === 0 ? 'pick' : i === stops.length - 1 ? 'drop' : 'both') + '">' + (i + 1) + '</span><span>' +
      tradePlace(runLoc(st.loc)) + (i === nextStop ? ' <span class="here">Next</span>' : '') + guideLine(runLoc(st.loc)) +
      st.jobs.map((j) => jobLine(run, j) +
        (/^xs\d+$/.test(j.key) && !run.done.includes(j.key) ? '<button class="btn small-btn alt-btn' + (ui.tradeAlt === j.key ? ' toggle on' : '') + '" data-action="trade-alt" data-id="' + j.key + '">Sell elsewhere</button>' +
          (ui.tradeAlt === j.key ? moveExtraTile(run, (run.extras || []).find((x) => 'xs' + x.id === j.key)) : '') : '') +
        (/^s\d+$/.test(j.key) && !run.done.includes(j.key) ? '<button class="btn small-btn alt-btn' + (ui.tradeAlt === j.key ? ' toggle on' : '') + '" data-action="trade-alt" data-id="' + j.key + '">Sell elsewhere</button>' +
          (ui.tradeAlt === j.key ? resellList(run, Number(j.key.slice(1))) : '') : '')).join('') + '</span></li>').join('');
    return '<div class="tile ink full trade-active"><div class="row"><h2>Run in progress: +' + fmt(made) + ' of +' + fmt(runExpected(run)) + ' aUEC</h2>' +
      '<span class="muted small push">' + run.done.length + ' of ' + all.length + '</span>' +
      (finished ? '<button class="btn small-btn toggle on" data-action="trade-finish">Finish run</button>' : '<button class="btn small-btn" data-action="trade-end">End run</button>') + '</div>' +
      '<div class="trade-detail"><div class="trade-steps">' + heading + '<ol class="map-key trade-key">' + rows + '</ol>' + runFillTile(run, stops[nextStop]) +
      '</div>' +
      (nextStop >= 0 ? '<div class="trade-local">' + localMapSVG(runLoc(stops[nextStop].loc)) + '</div>' : '') +
      '<div class="trade-map">' + tradeMapTile(item, null) + '</div></div></div>';
  }

  // Trade sections twirl shut from their heading. Kept between visits.
  const tradeShut = (key) => { const f = state.tradeFolded || {}; return key === 'comm' ? f.comm !== false : !!f[key]; };
  const foldHead = (key, title, extra) => '<div class="row sec-head' + (tradeShut(key) ? ' shut' : '') + '"><h2 class="twirl" data-action="trade-fold" data-id="' + key + '"><i>' + (tradeShut(key) ? '▸' : '▾') + '</i>' + title + '</h2>' + (extra ? '<span class="muted small push">' + extra + '</span>' : '') + '</div>';

  function tradeLogTile() {
    const log = state.tradeLog || [];
    if (!log.length) return '';
    const total = log.reduce((sum, r) => sum + (r.made || 0), 0);
    if (tradeShut('log')) return '<div class="tile full">' + foldHead('log', 'Trade log', '+' + fmt(total) + ' aUEC over ' + plural(log.length, 'run')) + '</div>';
    return '<div class="tile full">' + foldHead('log', 'Trade log', '+' + fmt(total) + ' aUEC over ' + plural(log.length, 'run')) +
      '<table class="sheet trade-runs"><colgroup><col style="width:14%"><col style="width:50%"><col class="c-n"><col class="c-n"><col class="c-n"></colgroup><thead><tr><th>When</th><th>Route</th><th class="num">Made</th><th class="num">Expected</th><th class="num">Took</th></tr></thead><tbody>' +
      log.slice(0, 8).map((r) => '<tr><td>' + esc(new Date(r.endedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })) + '</td><td>' +
        esc(r.route.map((name, i) => (i ? (r.goods[i - 1] ? ' (' + r.goods[i - 1] + ') → ' : ' → ') : '') + name).join('')) + (r.ended ? ' <span class="muted small">ended early</span>' : '') + '</td>' +
        '<td class="num"><strong>+' + fmt(r.made) + '</strong></td><td class="num muted">+' + fmt(r.expected) + '</td><td class="num">' + scoring.formatMinutes((r.endedAt - r.startedAt) / 60000) + '</td></tr>').join('') +
      '</tbody></table></div>';
  }


  // ---- The plan: the picked run as editable lines, with its steps and map ----
  const planSig = (item) => item ? (item.goods || item.hops).map((h) => h.commodity + '@' + h.buy.loc.id + '>' + h.sell.loc.id).join('|') : '';
  const itemLines = (item) => (item.goods || item.hops).map((h, i) => ({ id: i, commodity: h.commodity, buyLocID: h.buy.loc.id, units: h.units, buyPrice: h.buy.price, sellLocID: h.sell.loc.id, sellPrice: h.sell.price }));
  const planLines = () => (state.tradeBuild && state.tradeBuild.lines) || [];
  const planEdited = () => !!(state.tradeBuild && state.tradeBuild.edited) && planLines().some((l) => l.commodity);
  function markEdited() { state.tradeBuild.edited = true; }

  // Until you change it, the plan follows the picked row.
  function syncPlan(pick) {
    const b = state.tradeBuild = state.tradeBuild || { lines: [] };
    // A plan with no goods in it is not yours to keep: it follows the pick again.
    if ((b.edited && planEdited()) || !pick) return;
    b.edited = false;
    const sig = planSig(pick);
    if (b.from !== sig) { b.lines = itemLines(pick); b.from = sig; }
  }

  function planSteps(lines, r, fromID) {
    const L = (id) => state.locations.find((x) => x.id === id) || { id, name: '' };
    const out = [];
    if (fromID && r.order[0] && fromID !== r.order[0]) out.push('<li><span class="n start">Start</span><span>' + tradePlace(L(fromID)) + '</span></li>');
    r.order.forEach((id, k) => {
      const sells = lines.filter((l) => l.sellLocID === id && r.order.indexOf(l.buyLocID) < k && l.commodity);
      const buys = lines.filter((l) => l.buyLocID === id && l.commodity && l.units > 0);
      const cls = buys.length && sells.length ? 'both' : buys.length ? 'pick' : 'drop';
      out.push('<li><span class="n ' + cls + '">' + (k + 1) + '</span><span>' + tradePlace(L(id)) + guideLine(L(id)) +
        sells.map((l) => '<div>Sell ' + fmt(l.units) + ' SCU ' + esc(l.commodity) + ' <span class="muted small">' + fmt(l.sellPrice) + ' each</span></div>').join('') +
        buys.map((l) => { const p = priceAt(l.commodity, l.buyLocID, 'buy'); const bx = trade.boxesFor(l.units, p && p.sizes, (tradeShip() || {}).maxContainerSCU);
          return '<div>Buy ' + fmt(l.units) + ' SCU ' + esc(l.commodity) + ' (' + fmt(bx.count) + ' × ' + bx.size + ' SCU boxes) <span class="muted small">' + fmt(l.buyPrice) + ' each</span></div>'; }).join('') +
        '</span></li>');
    });
    return '<ol class="map-key trade-key">' + out.join('') + '</ol>';
  }

  // What is for sale where you are: type in what the kiosk shows, so the plans use it. Folded.
  function forSaleTile(locID) {
    if (!locID || !state.trade) return '';
    const names = goodsSoldAt(locID);
    if (!names.length) return '';
    const typed = typedAt(locID), fresh = stockHere(locID) || {};
    const now = Date.now();
    const ago = (at) => { const m = Math.round((now - at) / 60000); return m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };
    const count = Object.keys(fresh).length;
    const head = '<button class="btn quiet small fold" data-action="forsale-toggle">' + (ui.forSaleOpen ? '▾' : '▸') + ' For sale at ' + esc(placeName(locID)) + (count ? ' <span class="muted small">(' + plural(count, 'typed in') + ')</span>' : '') + '</button>';
    if (!ui.forSaleOpen) return '<div class="forsale">' + head + '</div>';
    const rows = names.map((n) => {
      const p = priceAt(n, locID, 'buy'), t = typed[n], f = fresh[n];
      const k = (field) => 'data-forsale="' + esc(n) + '|' + field + '"';
      return '<tr><td>' + esc(n) + '</td><td class="num muted">' + (p ? fmt(p.buy) : '') + '</td>' +
        '<td class="num"><input type="number" min="0" ' + k('price') + ' value="' + esc(f && f.price > 0 ? f.price : '') + '" placeholder="' + esc(p ? p.buy : '') + '"></td>' +
        '<td class="num"><input type="number" min="0" ' + k('scu') + ' value="' + esc(f && f.scu != null ? f.scu : '') + '" placeholder="?"></td>' +
        '<td class="muted small">' + (t && !f ? 'Last ' + (t.scu != null ? fmt(t.scu) + ' SCU' : '') + (t.price > 0 ? ' at ' + fmt(t.price) : '') + ', ' + ago(t.at) : '') + '</td></tr>';
    }).join('');
    return '<div class="forsale">' + head + '<table class="sheet forsale-table"><thead><tr><th>Commodity</th><th class="num">UEX</th><th class="num">Price here</th><th class="num">SCU for sale</th><th></th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function planPanel(res, pick, now) {
    syncPlan(pick);
    const lines = planLines();
    const fromID = res.fromID || planStartID();
    const r = buildRoute(lines);
    ui.buildSuggest = buildSuggestions(r);
    const over = r.peak > r.cap, broke = r.low < 0;
    const ready = lines.some((l) => l.commodity && l.units > 0 && l.sellLocID) && !over && !broke;
    const confirm = ui.pendingPick ? '<div class="warn row">Replace your plan with this run? <button class="btn small-btn push" data-action="plan-keep">Keep mine</button><button class="btn small-btn toggle on" data-action="plan-replace">Replace</button></div>' : '';
    const placeList = '<datalist id="build-places">' + state.locations.filter((l) => /manmade|outpost|landingzone/i.test(String(l.type || ''))).map((l) => '<option value="' + esc(l.name) + '"></option>').join('') + '</datalist>';
    const rows = lines.map((l) => {
      const goods = goodsSoldAt(l.buyLocID);
      const buyers = l.commodity ? buyersFor(l.commodity).filter((x) => x.loc.id !== l.buyLocID) : [];
      const sellLoc = state.locations.find((x) => x.id === l.sellLocID);
      const f = (field) => 'data-build="' + l.id + '|' + field + '"';
      return '<tr>' +
        '<td><input type="text" list="build-goods-' + l.id + '" ' + f('commodity') + ' value="' + esc(l.commodity) + '" placeholder="Commodity"><datalist id="build-goods-' + l.id + '">' + goods.map((n) => '<option value="' + esc(n) + '"></option>').join('') + '</datalist></td>' +
        '<td><input type="text" list="build-places" ' + f('buy') + ' value="' + esc(placeName(l.buyLocID)) + '"></td>' +
        '<td class="num"><input type="number" min="0" ' + f('units') + ' value="' + esc(l.units) + '"></td>' +
        '<td class="num"><input type="number" min="0" ' + f('buyPrice') + ' value="' + esc(l.buyPrice || '') + '"></td>' +
        '<td><input type="text" list="build-buyers-' + l.id + '" ' + f('sell') + ' value="' + esc(sellLoc ? sellLoc.name : '') + '" placeholder="Sell at"><datalist id="build-buyers-' + l.id + '">' + buyers.map((x) => '<option value="' + esc(x.loc.name) + '">' + fmt(x.price) + '</option>').join('') + '</datalist></td>' +
        '<td class="num"><input type="number" min="0" ' + f('sellPrice') + ' value="' + esc(l.sellPrice || '') + '"></td>' +
        '<td class="num"><strong>' + (l.sellPrice > 0 ? (l.sellPrice >= l.buyPrice ? '+' : '') + fmt(l.units * (l.sellPrice - l.buyPrice)) : '') + '</strong></td>' +
        '<td><button class="btn quiet small" data-action="build-remove" data-id="' + l.id + '" title="Remove">×</button></td></tr>';
    }).join('');
    const sug = ui.buildSuggest.length ? '<div class="build-sug">' + ui.buildSuggest.map((o, k) =>
      '<button class="btn small-btn" data-action="build-suggest" data-id="' + k + '">+ ' + esc(o.name) + ' ' + fmt(o.units) + ' → ' + esc(o.sell.loc.name) + ' <strong>+' + fmt(o.profit) + '</strong>' + (o.onRoute ? '' : o.extra != null ? ' <span class="muted small">+' + scoring.formatMinutes(o.extra) + '</span>' : '') + '</button>').join('') + '</div>' : '';
    const lawless = r.order.some((id) => { const l = state.locations.find((x) => x.id === id); return l && trade.LAWLESS.has(String(l.system || '').toLowerCase()); });
    const L = (id) => state.locations.find((x) => x.id === id) || { id, name: '' };
    const mapItem = r.order.length > 1 ? { hops: r.order.slice(1).map((id, k) => ({ buy: { loc: L(r.order[k]) }, sell: { loc: L(id) } })) } : null;
    const forSale = forSaleTile(planStartID());
    const shown = ui.tradePicked || planEdited() || ui.pendingPick;
    const names = r.order.map((id) => placeName(id)).filter(Boolean);
    const goods = [...new Set(lines.map((l) => l.commodity).filter(Boolean))];
    const dockSum = (goods.length ? esc(goods.join(', ')) + ' · ' : '') + esc(names.join(' → '));
    const blink = ui.dockBlink && shown ? ' blink' : ''; ui.dockBlink = false;
    return '<div class="tile ink full trade-pick builder dock' + (ui.planDockOpen ? '' : ' slim') + (shown ? '' : ' unpicked') + blink + '">' + forSale + '<div class="row dock-row"><button class="btn quiet small plan-twirl" data-action="plan-dock" title="' + (ui.planDockOpen ? 'Hide' : 'Show the plan') + '">' + (ui.planDockOpen ? '▾' : '▸') + '</button><h2>' + (lines.length ? (r.profit >= 0 ? '+' : '') + fmt(r.profit) + ' aUEC' : 'Plan') + '</h2>' +
      '<span class="dock-sum" data-action="plan-dock">' + dockSum + '</span>' +
      (lines.length ? '<span class="muted small push dock-stats"><span class="' + (over ? 'bad' : '') + '">' + fmt(r.peak) + ' / ' + fmt(r.cap) + ' SCU</span> · <span class="' + (broke ? 'bad' : '') + '">' + fmt(Math.max(0, r.low)) + ' spare</span> · ' + scoring.formatMinutes(r.minutes) + '</span>' : '<span class="push"></span>') +
      '<button class="btn add-cta" data-action="build-start"' + (ready ? '' : ' disabled') + '>+ Add</button></div>' + confirm +
      (lines.length ? '<table class="sheet build-table"><thead><tr><th>Commodity</th><th>Buy at</th><th class="num">SCU</th><th class="num">Buy</th><th>Sell at</th><th class="num">Sell</th><th class="num">Profit</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>' + placeList : '') +
      
      (mapItem ? '<div class="trade-detail"><div class="trade-steps">' + planSteps(lines, r, fromID) +
        (lawless ? '<div class="warn">Goes through lawless space with your own cargo on board.</div>' : '') +
        '</div><div class="trade-map">' + tradeMapTile(mapItem, fromID) + '</div></div>' : '') + '</div>';
  }

  // Refine: where to take ore you have, and whether any of it is worth buying to refine.
  // Refining runs while you are logged off, so only the flying is counted as time.
  // Mining: what each ore is like and worth, then every laser and module with what sets it apart.
  function viewMining() {
    const busy = ui.mineBusy;
    if (!state.lasers.length || !state.ores.length) {
      return '<div class="bento"><div class="tile outline full"><div class="empty"><strong>' + (busy ? 'Getting mining data' : 'No mining data yet.') + '</strong>' +
        (busy ? '' : '<button class="btn light" data-action="mine-sync" style="margin-top:10px">Get it</button>') + '</div></div></div>';
    }
    const hereID = hereLocationID();
    const ctx = { hereID, distanceTo: hereID && state.locations.length ? (placeID) => locations.distanceBetween(hereID, placeID, state.locations, allJumps()) : null };
    const tried = (ui.refetched = ui.refetched || new Set());
    if (!(state.gadgets || []).length && !busy && !tried.has('gadgets')) { tried.add('gadgets'); setTimeout(() => actions['mine-sync'](), 0); }
    const gadgets = state.gadgets || [];
    const mineWants = state.mineWants || {};
    // The ship being fitted. Its slots are the same ones Loadout shows, so a part fitted here is fitted there.
    const owned = new Set(state.ownedShipIDs);
    const miners = state.ships.filter((s) => /mining/i.test(String(s.role || '') + ' ' + String(s.career || '')) || /prospector|mole|golem|\broc\b/i.test(s.name)).sort((x, y) => Number(owned.has(y.id)) - Number(owned.has(x.id)) || x.name.localeCompare(y.name));
    const ship = miners.find((s) => s.id === state.mineShipID) || null;
    const lo = ship ? state.loadouts[ship.id] : null;
    if (ship) {
      ui.loadoutShipID = ship.id;
      if ((!lo || (lo.known && lo.mapped !== loadout.MAPPED)) && !ui.loadoutBusy && !tried.has(ship.id)) { tried.add(ship.id); setTimeout(() => actions['loadout-sync']('auto'), 0); }
    }
    const picker = '<label class="push ore">Ship<select data-bind="mineShipID">' + options([['', 'Choose a mining ship']].concat(miners.map((s) => [s.id, s.name])), ship ? ship.id : '') + '</select></label>';
    const build = ship && lo && lo.known ? buildContext(lo) : null;
    if (build) buildCtx = build;
    const rows = build && build.ready ? build.r.rows.filter((row) => row.kind === 'laser' || row.kind === 'module') : [];
    // Each laser with its always-on modules added on.
    const sums = rows.filter((row) => row.kind === 'laser').map((row) => {
      const laser = row.choice || row.fitted;
      if (!laser || !laser.mining) return '';
      const mods = rows.filter((m) => m.kind === 'module' && m.laserKey === row.key).map((m) => m.choice || m.fitted).filter(Boolean);
      const sum = loadout.miningSum(laser, mods);
      const said = MOD_WORDS.filter(([, key]) => sum[key]).map(([label, key]) => label + ' ' + pct(sum[key])).join(', ');
      return '<p class="small sum-line"><b>' + esc(laser.name) + (mods.length ? ' with ' + mods.map((m) => esc(m.name.replace(/ Module$/, ''))).join(', ') : '') + '</b> ' + fmt(laser.mining.power) + ' power' + (said ? ', ' + said : '') + '</p>';
    }).join('');
    const buildBody = !ship ? '<p class="muted small" style="margin:10px 0 0">Choose a ship to fit lasers and modules.</p>'
      : !lo ? '<p class="muted small" style="margin:10px 0 0">' + (ui.loadoutBusy ? 'Getting the ' + esc(ship.name) : 'Could not get the ' + esc(ship.name) + '. Check your connection.') + '</p>'
        : !rows.length ? '<p class="muted small" style="margin:10px 0 0">No mining laser slot found on this ship.</p>'
          : '<div class="slots">' + rows.map(miningLine).join('') + '</div>' + sums + (sums ? '<p class="muted small" style="margin:4px 0 0">Always-on parts added together. Modules you switch on are left out.</p>' : '');
    const buildHTML = '<div class="tile ink full"><div class="row"><h2>' + (ship ? esc(ship.name) : 'Fit a ship') + '</h2>' + picker + '</div>' + buildBody + '</div>';
    // To buy: the ship's planned mining parts, and any gadgets wanted.
    const wants = rows.filter((row) => row.choice && !row.owned).map((row) => ({ gun: row.choice, count: row.count }))
      .concat(state.lasers.concat(state.modules, gadgets).filter((g) => mineWants[g.uuid]).map((g) => ({ gun: g, count: 1 })));
    // The button on each laser and module below: Fit puts it in the first slot of the chosen ship that takes it.
    // With no ship, or a part that ship can't take, Add puts it straight on To buy.
    const fitButton = (p) => {
      const kind = p.mining.kind;
      const mine = rows.filter((row) => row.kind === kind);
      const has = mine.find((row) => row.choice && row.choice.uuid === p.uuid);
      if (has) return '<button class="btn try added" data-action="build-pick" data-id="' + esc(has.key + '@@') + '">Remove</button>';
      if (mine.some((row) => !row.choice && row.fitted && row.fitted.uuid === p.uuid)) return '<span class="muted small">Fitted</span>';
      const takes = mine.filter((row) => row.open && (row.candidates || []).some((c) => c.uuid === p.uuid));
      const slot = takes.find((row) => !row.choice && !row.fitted) || takes.find((row) => !row.choice) || takes[0];
      if (slot) return '<button class="btn try" data-action="build-pick" data-id="' + esc(slot.key + '@@' + p.uuid) + '">Add</button>';
      return '<button class="btn try' + (mineWants[p.uuid] ? ' added' : '') + '" data-action="mine-want" data-id="' + esc(p.uuid) + '">' + (mineWants[p.uuid] ? 'Remove' : 'Add') + '</button>';
    };
    const how = ship && rows.length ? 'Add puts it on the ' + esc(ship.name) + ' and on To buy' : 'Add puts it on To buy. Choose a ship at the top to try parts on';
    const buyHTML = (() => {
      if (!wants.length) return '';
      const s = loadout.shop(wants, { buy: state.buyFrom, distanceTo: ctx.distanceTo });
      const seg = (id, label) => '<button class="btn small-btn' + (state.buyFrom === id ? ' solid' : '') + '" data-action="buy-from" data-id="' + id + '">' + label + '</button>';
      const stops = s.visits.map((v) => v.items.map((i, n) => '<tr' + (n ? ' class="same"' : '') + '><td>' + (n ? '' : '<div class="clip"><b>' + esc(v.place) + '</b>' + (v.system ? '<span class="sys">' + esc(v.system) + '</span>' : '') + '</div>') + '</td><td>' + (n ? '' : whereText(v, ctx.hereID)) + '</td><td><div class="clip">' + i.count + ' × ' + esc(i.name) + '</div></td><td class="num">' + short(i.priceEach) + '</td><td class="num"><b>' + short(i.count * i.priceEach) + '</b></td></tr>').join('')).join('');
      return '<div class="tile fog on-colour full"><div class="row"><h2>To buy</h2><span class="push seg">' + seg('cheapest', 'Cheapest') + seg('nearest', 'Closest') + '</span></div>' +
        '<div class="scroll-x"><table class="shops">' + cols([30, 14, 34, 10, 12]) + '<tbody>' + stops + '<tr class="sum"><td colspan="4">Total</td><td class="num"><b>' + short(s.cost) + '</b></td></tr></tbody></table></div></div>';
    })();
    // Ore. Worth comes from the Refine list, so it follows the systems and "comes back" figure set there.
    const res = state.trade ? tradeResults() : null;
    const worth = new Map(((res && res.refine) || []).map((r) => [String(r.metal).toLowerCase(), r]));
    const ores = state.ores.map((o) => ({ o, rule: loadout.oreRule(o, state.ores), r: worth.get(String(trade.refinedName(o.name) || oreLabel(o.name)).toLowerCase()) || null }))
      .sort((x, y) => ((y.r && y.r.sell ? y.r.sell.price : 0) - (x.r && x.r.sell ? x.r.sell.price : 0)) || x.o.name.localeCompare(y.o.name));
    const ROCK = { control: 'Unstable. A steady laser helps most.', soften: 'Hard. A laser that softens rock helps most.', power: 'Soft and steady. Raw power is enough.' };
    const oreRows = ores.map(({ o, rule, r }) => '<tr><td>' + esc(oreLabel(o.name)) + '</td><td>' + ROCK[rule] + '</td>' +
      '<td>' + (o.systems || []).map((sys) => '<span class="sys-tag"><i class="sysdot ' + sysClass(sys) + '"></i>' + esc(sys) + '</span>').join(' ') + '</td>' +
      '<td class="buy-from">' + (r && r.sell ? tradePlace(r.sell.loc) + ' <span class="muted small">' + fmt(r.sell.price) + '</span>' : '') + '</td>' +
      '<td class="buy-from">' + (r && r.refinery ? tradePlace(r.refinery.loc) + ' <span class="muted small ' + (r.refinery.bonus > 0 ? 'good' : r.refinery.bonus < 0 ? 'bad' : '') + '">' + (r.refinery.bonus > 0 ? '+' : '') + fmt(r.refinery.bonus) + '%</span>' : '') + '</td></tr>').join('');
    const oreHTML = '<div class="tile full trade-runs-tile">' + foldHead('mine-ore', 'Ore', worth.size ? 'Refined price per SCU, best first' : 'Press Refresh on Refine for prices') +
      (tradeShut('mine-ore') ? '' : '<table class="sheet trade-runs refine-table mine-table"><colgroup><col style="width:14%"><col style="width:30%"><col style="width:18%"><col style="width:19%"><col style="width:19%"></colgroup>' +
        '<thead><tr><th>Ore</th><th>The rock</th><th>Found in</th><th class="buy-from">Sells best at</th><th class="buy-from">Refine at</th></tr></thead><tbody>' + oreRows + '</tbody></table>') + '</div>';
    // Parts. One size of laser at a time, so like is compared with like.
    const sizes = [...new Set(state.lasers.map((p) => p.size))].sort((x, y) => x - y);
    const size = sizes.includes(state.mineSize) ? state.mineSize : (sizes.includes(1) ? 1 : sizes[0]);
    const SIZE_WORDS = { 0: 'Hand and vehicle', 1: 'Size 1', 2: 'Size 2' };
    const sizeBar = '<span class="push seg">' + sizes.map((s) => '<button class="btn small-btn toggle' + (s === size ? ' on' : '') + '" data-action="mine-size" data-id="' + s + '">' + (SIZE_WORDS[s] || 'Size ' + s) + '</button>').join('') + '</span>';
    const table = (kind, parts, last) => {
      const spec = KIND_SPEC[kind];
      const sold = parts.filter((p) => p.price);
      const rows = sold.map((p) => {
        const key = 'mine:' + p.uuid;
        const open = ui.open.has(key);
        return '<tr><td class="act">' + last(p) + '</td><td><div class="clip"><button class="part-name" data-action="toggle" data-id="' + esc(key) + '"><i>' + (open ? '&minus;' : '+') + '</i>' + esc(p.name) + '</button></div></td>' + spec.cells(p) + '<td class="num">' + short(p.price.price) + '</td></tr>' +
          '<tr class="traits-row"><td colspan="' + (spec.widths.length + 1) + '">' + esc(loadout.miningTraits(p, sold).join('. ')) + '</td></tr>' +
          (open ? '<tr class="places-row"><td colspan="' + (spec.widths.length + 1) + '">' + partPlaces(p, ctx) + '</td></tr>' : '');
      }).join('');
      return '<div class="scroll-x"><table class="parts pick">' + pickCols(spec.widths) + '<thead><tr><th></th>' + spec.head + '<th class="num">From</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
    };
    const lasers = state.lasers.filter((p) => p.size === size && p.price).sort((x, y) => (y.mining.power || 0) - (x.mining.power || 0) || x.name.localeCompare(y.name));
    // Two lasers can share a name (a ship's built-in copy and the shop one). The stronger is the one sold.
    for (let i = lasers.length - 1; i > 0; i--) if (lasers.slice(0, i).some((p) => p.name === lasers[i].name)) lasers.splice(i, 1);
    const laserHTML = '<div class="tile ink full">' + '<div class="row sec-head' + (tradeShut('mine-laser') ? ' shut' : '') + '"><h2 class="twirl" data-action="trade-fold" data-id="mine-laser"><i>' + (tradeShut('mine-laser') ? '▸' : '▾') + '</i>Lasers</h2>' + (tradeShut('mine-laser') ? '' : sizeBar) + '</div>' +
      (tradeShut('mine-laser') ? '' : '<p class="muted small" style="margin:6px 0 0">' + how + '.</p>' + table('laser', lasers, fitButton)) + '</div>';
    const modules = state.modules.slice().sort((x, y) => Number(y.mining.active) - Number(x.mining.active) || x.name.localeCompare(y.name));
    const moduleHTML = '<div class="tile ink full">' + foldHead('mine-module', 'Modules', 'Slot into a laser') + (tradeShut('mine-module') ? '' : table('module', modules, fitButton)) + '</div>';
    const gadgetHTML = !gadgets.length ? '' : '<div class="tile ink full">' + foldHead('mine-gadget', 'Gadgets', 'Stuck on the rock by hand. One per rock') +
      (tradeShut('mine-gadget') ? '' : table('gadget', gadgets, fitButton)) + '</div>';
    return '<div class="bento">' + buildHTML + buyHTML + oreHTML + laserHTML + moduleHTML + gadgetHTML + '</div>';
  }

  function viewRefine() {
    const ships = activeShips().slice().sort((a, b) => (b.cargoCapacity || 0) - (a.cargoCapacity || 0));
    const res = tradeResults();
    const ship = res ? res.ship : tradeShip();
    const now = Math.floor(Date.now() / 1000);
    const fromID = tradeFromID();
    const on = tradeSystemsOn();
    const fromLoc = fromID ? state.locations.find((l) => l.id === fromID) : null;
    const fromList = '<datalist id="trade-places">' + state.locations.filter((l) => /station|outpost|landingzone|city|settlement|manmade/i.test(String(l.type || '').replace(/[^a-z]/gi, ''))).map((l) => '<option value="' + esc(tradePlaceLabel(l)) + '"></option>').join('') + '</datalist>';
    const typed = Number(state.tradeRefineYield) > 0;
    const controls =
      '<div class="tile full trade-controls"><div class="row">' +
      '<label class="field"><span class="muted small">Ship</span><select data-bind="tradeShipID">' + ships.map((s) => '<option value="' + esc(s.id) + '"' + (ship && s.id === ship.id ? ' selected' : '') + '>' + esc(s.name) + ' (' + fmt(s.cargoCapacity) + ' SCU)</option>').join('') + '</select></label>' +
      '<div class="field"><span class="muted small">I am at</span><div class="row tight">' +
        (fromLoc ? '<span class="from-dot"><i class="sysdot ' + sysClass(fromLoc.system) + '"></i></span>' : '') +
        '<input type="text" id="trade-from" class="trade-from" list="trade-places" autocomplete="off" placeholder="Type a place" value="' + esc(fromLoc ? fromLoc.name : '') + '">' + fromList + '</div></div>' +
      '<div class="field"><span class="muted small">Systems</span><div class="row tight">' +
        TRADE_SYSTEMS.map(([id, label, cls]) => '<button class="btn small-btn toggle sys' + (on.has(id) ? ' on' : '') + '" data-action="trade-system" data-id="' + id + '"><i class="sysdot ' + cls + '"></i>' + label + '</button>').join('') + '</div></div>' +
      '<label class="field" title="Of 100 SCU of ore, how many come back refined at a refinery with no bonus. The refinery\'s quote shows it."><span class="muted small">Comes back (%)</span><input type="number" min="0" max="100" step="any" placeholder="?" data-bind="tradeRefineYield" value="' + (typed ? esc(state.tradeRefineYield) : '') + '"></label>' +
      '<label class="field"><span class="muted small">To buy ore (aUEC)</span><input type="number" min="0" step="1000" data-bind="tradeBudget" value="' + esc(state.tradeBudget) + '"></label>' +
      '<div class="field push"><span class="muted small">' + (state.trade ? 'Prices ' + esc(trade.ageText(Math.floor(state.trade.fetchedAt / 1000), now)) : 'No prices yet') + '</span><button class="btn small-btn" data-action="trade-sync"' + (ui.tradeBusy ? ' disabled' : '') + '>' + (ui.tradeBusy ? 'Fetching' : 'Refresh') + '</button></div>' +
      '</div>' + (ui.tradeError ? '<div class="warn">' + esc(ui.tradeError) + '</div>' : '') + '</div>';
    const empty = (strong, rest) => '<div class="bento">' + controls + '<div class="tile outline full"><div class="empty"><strong>' + strong + '</strong>' + rest + '</div></div></div>';
    if (!state.trade) return empty(ui.tradeBusy ? 'Getting prices from UEX' : 'No prices yet.', ui.tradeBusy ? '' : 'Press Refresh.');
    if (!res) return empty('Places not loaded.', 'Sync data in Settings first.');
    const list = res.refine || [];
    if (!list.length) return empty((state.trade.yields || []).length ? 'Nothing to refine with these settings.' : 'No refinery data yet.', (state.trade.yields || []).length ? '' : 'Press Refresh.');
    const price = (e) => ' <span class="muted small">' + fmt(e.price) + '</span>';
    const time = (m) => (m == null ? '' : m >= 90 ? (m / 60).toFixed(1).replace(/\.0$/, '') + ' h' : Math.round(m) + ' min');
    const rows = list.map((r) => '<tr><td>' + esc(r.metal) + '</td>' +
      '<td>' + tradePlace(r.refinery.loc) + '</td><td class="num ' + (r.refinery.bonus > 0 ? 'good' : r.refinery.bonus < 0 ? 'bad' : '') + '">' + (r.refinery.bonus > 0 ? '+' : '') + fmt(r.refinery.bonus) + '%</td>' +
      '<td class="buy-from">' + tradePlace(r.sell.loc) + price(r.sell) + '</td>' +
      '<td class="num">' + (fromID ? time(r.minutes) : '') + '</td>' +
      '<td class="num">' + (r.perScu == null ? '' : fmt(Math.round(r.perScu))) + '</td>' +
      '<td class="buy-from">' + (r.buy ? tradePlace(r.buy.offer.loc) + price(r.buy.offer) : '') + '</td>' +
      '<td class="num">' + (r.buy && r.buy.units > 0 ? fmt(r.buy.units) : '') + '</td>' +
      '<td class="num ' + (!r.buy || r.buy.profit == null ? '' : r.buy.profit >= 0 ? 'good' : 'bad') + '">' + (!r.buy || r.buy.profit == null ? '' : (r.buy.profit >= 0 ? '+' : '') + fmt(r.buy.profit)) + '</td>' +
      '<td class="num">' + (r.buy ? Math.ceil(r.buy.breakEven) + '%' : '') + '</td></tr>').join('');
    return '<div class="bento">' + controls + '<div class="tile full trade-runs-tile">' +
      '<table class="sheet trade-runs refine-table"><colgroup><col style="width:10%"><col style="width:16%"><col style="width:6%"><col style="width:19%"><col style="width:6%"><col style="width:8%"><col style="width:16%"><col style="width:5%"><col style="width:8%"><col style="width:6%"></colgroup>' +
      '<thead><tr><th>Ore</th><th>Refine at</th><th class="num" title="The refinery\'s yield bonus for this ore">Bonus</th><th class="buy-from">Sell at</th><th class="num">Flying</th><th class="num" title="What one SCU of ore is worth once refined and sold">Per SCU</th><th class="buy-from">For sale at</th><th class="num" title="How much of it your money and hold allow">Buy SCU</th><th class="num">Profit</th><th class="num" title="The share of bought ore that has to come back refined to cover what it cost">Even at</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<p class="muted small refine-note">' + (typed ? 'Before the refinery\'s fee.' : 'Type what comes back to see what the ore is worth.') + '</p></div></div>';
  }

  function viewTrade() {
    const ships = activeShips().slice().sort((a, b) => (b.cargoCapacity || 0) - (a.cargoCapacity || 0));
    const res = tradeResults();
    const ship = res ? res.ship : tradeShip();
    const now = Math.floor(Date.now() / 1000);
    const age = state.trade ? 'Prices from UEX, fetched ' + trade.ageText(Math.floor(state.trade.fetchedAt / 1000), now) : 'No prices yet';
    const fromID = tradeFromID();
    const hereID = hereLocationID();
    const on = tradeSystemsOn();
    const fromList = '<datalist id="trade-places">' + state.locations.filter((l) => /station|outpost|landingzone|city|settlement|manmade/i.test(String(l.type || '').replace(/[^a-z]/gi, ''))).map((l) => '<option value="' + esc(tradePlaceLabel(l)) + '"></option>').join('') + '</datalist>';
    const fromLoc = fromID ? state.locations.find((l) => l.id === fromID) : null;
    const anywhere = !runEndID() && state.tradeScope === 'anywhere';
    const useHere = state.tradeUseHere !== false && !!hereID;
    const controls =
      '<div class="tile full trade-controls"><div class="row">' +
      '<label class="field"><span class="muted small">I can spend (aUEC)</span><input type="number" min="0" step="1000" data-bind="tradeBudget" value="' + esc(state.tradeBudget) + '"></label>' +
      '<label class="field"><span class="muted small">Ship</span><select data-bind="tradeShipID">' + ships.map((s) => '<option value="' + esc(s.id) + '"' + (ship && s.id === ship.id ? ' selected' : '') + '>' + esc(s.name) + ' (' + fmt(s.cargoCapacity) + ' SCU)</option>').join('') + '</select></label>' +
      // Where you start: where the game says you are, or a place you type.
      '<div class="field"><span class="muted small">I am at</span><div class="row tight">' +
        (fromLoc ? '<span class="from-dot"><i class="sysdot ' + sysClass(fromLoc.system) + '"></i></span>' : '') +
        '<input type="text" id="trade-from" class="trade-from" list="trade-places" autocomplete="off" placeholder="Type a place" value="' + esc(fromLoc ? fromLoc.name : '') + '"' + (useHere ? ' title="From the game. Type a place to change it."' : '') + '>' + fromList + '</div></div>' +
      '<label class="field"><span class="muted small">Runs starting</span><select data-bind="tradeScope">' + [['here', 'Here'], ['near', 'Near me'], ['anywhere', 'Anywhere']].map(([v, t]) => '<option value="' + v + '"' + ((state.tradeScope || 'near') === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
      '<div class="field"><span class="muted small">Systems</span><div class="row tight">' +
        TRADE_SYSTEMS.map(([id, label, cls]) => '<button class="btn small-btn toggle sys' + (on.has(id) ? ' on' : '') + '" data-action="trade-system" data-id="' + id + '"><i class="sysdot ' + cls + '"></i>' + label + '</button>').join('') + '</div></div>' +
      // A ship that cannot land with cargo trades only at loading docks, so there is no choice to make.
      (ship && shipExternalOnly(ship)
        ? '<div class="field"><span class="muted small">Stops</span><span class="fixed-stops">Loading docks only</span></div>'
        : '<label class="field"><span class="muted small">Stops</span><select data-bind="tradeStops">' + [['any', 'Any place'], ['stations', 'Stations only'], ['landing', 'Stations and cities']].map(([v, t]) => '<option value="' + v + '"' + ((state.tradeStops || 'any') === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>') +
      '<label class="field"><span class="muted small">Best by</span><select data-bind="tradeSort"><option value="rate"' + (state.tradeSort === 'rate' ? ' selected' : '') + '>Profit per minute</option><option value="profit"' + (state.tradeSort === 'profit' ? ' selected' : '') + '>Total profit</option><option value="boxes"' + (state.tradeSort === 'boxes' ? ' selected' : '') + '>Fewest boxes</option></select></label>' +
      '<div class="field push"><span class="muted small">' + (state.trade ? 'Prices ' + esc(trade.ageText(Math.floor(state.trade.fetchedAt / 1000), now)) : 'No prices yet') + '</span><button class="btn small-btn" data-action="trade-sync" title="' + esc(age) + '"' + (ui.tradeBusy ? ' disabled' : '') + '>' + (ui.tradeBusy ? 'Fetching' : 'Refresh') + '</button></div>' +
      '</div>' + (ui.tradeError ? '<div class="warn">' + esc(ui.tradeError) + '</div>' : '') + '</div>';
    if (!state.trade) return '<div class="bento">' + controls + '<div class="tile outline full"><div class="empty"><strong>' + (ui.tradeBusy ? 'Getting prices from UEX' : 'No prices yet.') + '</strong>' + (ui.tradeBusy ? '' : 'Press Refresh prices.') + '</div></div></div>';
    if (!res) return '<div class="bento">' + controls + '<div class="tile outline full"><div class="empty"><strong>Places not loaded.</strong>Sync data in Settings first.</div></div></div>';
    if (!ui.tradePick || !res.items.some((r) => r.id === ui.tradePick)) ui.tradePick = res.items.length ? res.items[0].id : '';
    const pick = res.items.find((r) => r.id === ui.tradePick);
    const price = (o) => ' <span class="muted" title="Reported ' + esc(trade.ageText(o.at, now)) + '">' + fmt(o.price) + '</span>';
    const runs = res.items.filter((x) => x.kind === 'run');
    const chains = res.items.filter((x) => x.kind === 'chain');
    const stacks = res.items.filter((x) => x.kind === 'stack');
    const stacksHTML = stacks.length
      ? '<table class="sheet trade-runs"><colgroup><col class="c-route"><col class="c-n"><col class="c-n"><col class="c-n"><col class="c-n"><col class="c-n"></colgroup>' +
        '<thead><tr><th>Goods, sold at</th><th class="num">SCU</th><th class="num">Boxes</th><th class="num">Profit</th><th class="num">Time</th><th class="num">/ min</th></tr></thead><tbody>' +
        stacks.map((x) => '<tr class="' + (x.id === ui.tradePick ? 'on' : '') + '" data-action="trade-pick" data-id="' + x.id + '"><td>' + x.goods.map((g) => '<span class="hop">' + esc(g.commodity) + ' ' + fmt(g.units) + '</span>').join(' · ') + ' → ' + tradePlace(x.hops[0].sell.loc) + '</td>' +
          '<td class="num">' + fmt(x.units) + '</td><td class="num' + (x.boxes > 60 ? ' many' : '') + '">' + fmt(x.boxes) + '</td><td class="num"><strong>+' + fmt(x.profit) + '</strong></td><td class="num">' + scoring.formatMinutes(x.minutes) + '</td><td class="num">' + fmt(x.rate) + '</td></tr>').join('') +
        '</tbody></table>'
      : '';
    const getThere = (x) => (anywhere && x.toStart != null ? '<td class="num muted">' + scoring.formatMinutes(x.toStart) + '</td>' : '');
    const runsHTML = runs.length
      ? '<table class="sheet trade-runs' + (anywhere ? ' with-there' : '') + '"><colgroup><col class="c-what"><col class="c-at"><col class="c-at"><col class="c-n"><col class="c-n"><col class="c-n"><col class="c-n"><col class="c-n">' + (anywhere ? '<col class="c-n">' : '') + '</colgroup>' +
        '<thead><tr><th>Commodity</th><th>Buy at</th><th>Sell at</th><th class="num">SCU</th><th class="num" title="Boxes to load, in the biggest size the terminal sells that your ship takes">Boxes</th><th class="num">Profit</th><th class="num">Time</th><th class="num">/ min</th>' + (anywhere ? '<th class="num" title="From where you are to the first stop, not counted in Time">Get there</th>' : '') + '</tr></thead><tbody>' +
        runs.map((x) => { const r = x.hops[0]; return '<tr class="' + (x.id === ui.tradePick ? 'on' : '') + '" data-action="trade-pick" data-id="' + x.id + '">' +
          '<td><strong>' + esc(r.commodity) + '</strong></td><td>' + tradePlace(r.buy.loc) + price(r.buy) + '</td><td>' + tradePlace(r.sell.loc) + price(r.sell) + '</td>' +
          '<td class="num">' + fmt(r.units) + '</td><td class="num' + (r.boxes.count > 40 ? ' many' : '') + '">' + fmt(r.boxes.count) + ' <span class="muted small">× ' + r.boxes.size + '</span></td><td class="num"><strong>+' + fmt(x.profit) + '</strong></td><td class="num">' + scoring.formatMinutes(x.minutes) + '</td><td class="num">' + fmt(x.rate) + '</td>' + getThere(x) + '</tr>'; }).join('') +
        '</tbody></table>'
      : '<div class="empty"><strong>' + (res.hereOnly ? 'Nothing worth buying at ' + esc((fromLoc || {}).name || 'this place') + '.' : 'No profitable run found.') + '</strong>' + (res.hereOnly ? 'Prices here may not be reported yet. Try Near me.' : 'Try a bigger budget, another ship, or more systems.') + '</div>';
    const chainsHTML = chains.length
      ? '<table class="sheet trade-runs"><colgroup><col class="c-route"><col class="c-n"><col class="c-n"><col class="c-n"><col class="c-n">' + (anywhere ? '<col class="c-n">' : '') + '</colgroup>' +
        '<thead><tr><th>Route</th><th class="num">Boxes</th><th class="num">Profit</th><th class="num">Time</th><th class="num">/ min</th>' + (anywhere ? '<th class="num">Get there</th>' : '') + '</tr></thead><tbody>' +
        chains.map((x) => '<tr class="' + (x.id === ui.tradePick ? 'on' : '') + '" data-action="trade-pick" data-id="' + x.id + '"><td>' + tradePlace(x.hops[0].buy.loc) +
          x.hops.map((h) => ' <span class="hop">' + esc(h.commodity) + ' →</span> ' + tradePlace(h.sell.loc)).join('') + '</td>' +
          '<td class="num' + (x.boxes > 60 ? ' many' : '') + '">' + fmt(x.boxes) + '</td><td class="num"><strong>+' + fmt(x.profit) + '</strong></td><td class="num">' + scoring.formatMinutes(x.minutes) + '</td><td class="num">' + fmt(x.rate) + '</td>' + getThere(x) + '</tr>').join('') +
        '</tbody></table>'
      : '<div class="muted small">No chain beats a single run with these settings.</div>';
    const detail = planPanel(res, pick, now);
    // Commodities: folded. Each line twirls down to its three cheapest buys and three best sells.
    const commRows = () => {
      const find = (ui.tradeFind || '').trim().toLowerCase();
      const byName = state.tradeCommSort === 'name';
      const list = res.overview.filter((o) => o.buy || o.sell);
      if (byName) list.sort((x, y) => x.commodity.localeCompare(y.commodity));
      const places = (arr, none) => (arr.length ? arr.map((e) => '<div>' + tradePlace(e.loc) + price(e) + '</div>').join('') : '<span class="muted">' + none + '</span>');
      const sortTh = (id, label, cls) => '<th class="sortable' + (cls ? ' ' + cls : '') + '" data-col="' + label + '" data-action="comm-sort" data-id="' + id + '">' + label + ((state.tradeCommSort === 'name') === (id === 'name') ? ' <span class="sort-on">↓</span>' : '') + '</th>';
      return '<input class="comm-find" type="search" placeholder="Find a commodity" data-comm-find value="' + esc(ui.tradeFind || '') + '">' +
        '<table class="sheet trade-runs comm-table"><colgroup><col class="c-what"><col class="c-at2"><col class="c-at2"><col class="c-n"></colgroup><thead><tr>' + sortTh('name', 'Commodity') + '<th>Cheapest to buy</th><th>Best place to sell</th>' + sortTh('gap', 'Gap per SCU', 'num') + '</tr></thead><tbody>' +
        list.map((o) => { const key = 'comm:' + o.commodity, open = ui.open.has(key), hide = find && !o.commodity.toLowerCase().includes(find) ? ' style="display:none"' : '';
          return '<tr class="comm-row' + (open ? ' open' : '') + '" data-name="' + esc(o.commodity.toLowerCase()) + '" data-action="toggle" data-id="' + esc(key) + '"' + hide + '><td><i class="tw"></i>' + esc(o.commodity) + '</td>' +
            (open ? '<td class="tall">' + places(o.buys || (o.buy ? [o.buy] : []), 'not sold') + '</td><td class="tall">' + places(o.sells || (o.sell ? [o.sell] : []), 'not bought') + '</td>'
              : '<td>' + (o.buy ? tradePlace(o.buy.loc) + price(o.buy) : '<span class="muted">not sold</span>') + '</td><td>' + (o.sell ? tradePlace(o.sell.loc) + price(o.sell) : '<span class="muted">not bought</span>') + '</td>') +
            '<td class="num">' + (o.margin != null ? fmt(o.margin) : '') + '</td></tr>'; }).join('') +
        '</tbody></table>';
    };
    const overviewHTML = '<div class="tile full">' + foldHead('comm', 'Commodities', '') + (tradeShut('comm') ? '' : commRows()) + '</div>';
    const shipNote = ship ? '' : '<div class="warn">Pick a ship.</div>';
    const head = (title, extra) => '<div class="row"><h2>' + title + '</h2><span class="muted small push">' + extra + '</span></div>';
    const shipText = ship ? esc(ship.name) + ', ' + fmt(ship.cargoCapacity) + ' SCU' + (ship.maxContainerSCU ? ', boxes up to ' + ship.maxContainerSCU + ' SCU' : '') : '';
    return '<div class="bento">' + controls + tradeRunTile() + shipNote +
      '<div class="tile full trade-runs-tile">' + foldHead('runs', runEndID() ? 'Next from ' + esc(placeName(runEndID())) : 'Best runs', '<label class="box-secs">Secs per box <input type="number" min="0" max="120" data-bind="tradeBoxSeconds" value="' + esc(state.tradeBoxSeconds == null ? 12 : state.tradeBoxSeconds) + '"></label>') + (tradeShut('runs') ? '' : runsHTML) +
      (stacksHTML ? foldHead('stacks', 'Fill the hold', '') + (tradeShut('stacks') ? '' : stacksHTML) : '') +
      foldHead('chains', 'Chains', '') + (tradeShut('chains') ? '' : chainsHTML) + '</div>' +
      detail + tradeLogTile() + overviewHTML + '</div>';
  }

  function showDesktopPopup() {
    const d = document.getElementById('draft-dialog');
    d.innerHTML = '<div class="desktop-pop"><h2>Needs the desktop app</h2>' +
      '<p>Reading contracts off the game screen and following Game.log only work in the Windows app. Browsers can\'t read the game\'s files or screen.</p>' +
      '<div class="dl-pair"><a class="dl-big" href="' + DESKTOP_URL + '"><b>Windows standalone</b><span>One file, just run it</span></a>' +
      '<a class="dl-big" href="' + INSTALLER_URL + '"><b>Windows installer</b><span>Adds a Start menu shortcut</span></a></div>' +
      '<p class="muted small">Windows may warn about an unknown publisher: choose More info, then Run anyway.</p>' +
      '<div class="row"><a class="btn" href="https://github.com/caselat/citizen-ship" target="_blank" rel="noopener">See it on GitHub</a><button class="btn quiet" data-action="desktop-close">Close</button></div></div>';
    d.showModal();
  }

  function viewSettings() {
    const when = state.lastSync ? new Date(state.lastSync).toLocaleString() : 'never';
    return (
      '<div class="bento">' +
      '<div class="tile span-2"><h2>Game data</h2><ul class="list">' +
      '<li><span>Ships</span><span class="amount">' + state.ships.length + '</span></li>' +
      '<li><span>Locations</span><span class="amount">' + state.locations.length + '</span></li>' +
      '<li><span>Hauling missions</span><span class="amount">' + state.missions.length + '</span></li>' +
      '<li><span>Game version in the data</span><span class="amount">' + esc(state.catalogueVersion || 'unknown') + '</span></li>' +
      '<li><span>Last synced</span><span class="amount">' + esc(when) + '</span></li></ul>' +
      '<div class="row" style="margin-top:14px"><button class="btn light" data-action="sync"' + (ui.syncing ? ' disabled' : '') + '>' + (ui.syncing ? 'Syncing' : 'Sync now') + '</button>' +
      '</div></div>' +
      '<div class="tile"><h2>Backup</h2>' +
      '<div class="row"><button class="btn" data-action="export">Export</button><button class="btn" data-action="import">Import</button></div></div>' +
      '<div class="tile"><h2>Start over</h2>' +
      '<div class="row"><button class="btn" data-action="clear-all">Clear job data</button><button class="btn" data-action="clear-trade">Clear trade data</button><button class="btn" data-action="clear-ships">Clear ship data</button></div></div>' +
      viewGameLog() + viewTelemetry() +
      '<div class="tile span-4"><h2>Appearance</h2><div class="filters" style="margin:12px 0 0"><label>Ground<select data-bind="ground">' + options([['light', 'Light'], ['dark', 'Dark']], state.ground) + '</select></label>' +
        '<label>Size<select data-bind="size">' + options([['normal', 'Normal'], ['big', 'Big']], state.size) + '</select></label></div>' +
      // Keep game focused and Debug mode need the desktop app.
      (api.platform === 'web' ? '' :
      '<div class="row" style="margin-top:14px;gap:12px;align-items:center"><button class="btn' + (state.keepGameFocus ? ' solid' : '') + '" data-action="toggle-game-focus">' + (state.keepGameFocus ? 'Keep game focused: on' : 'Keep game focused: off') + '</button>' +
      '</div>' +
      '<div class="row" style="margin-top:14px;gap:12px;align-items:center"><button class="btn' + (state.debug ? ' solid' : '') + '" data-action="toggle-debug">' + (state.debug ? 'Debug mode: on' : 'Debug mode: off') + '</button>' +
      '</div>') +
      '<h3 class="group on-plain">Colours</h3><div class="colours">' + COLOUR_ROLES.map((role) => {
        const mine = isHex(state.colours[role.id]);
        // The Reset button sits outside the label: inside it, a click would also reopen the picker and save the old colour back.
        return '<div class="colour"><label><input type="color" data-colour="' + role.id + '" value="' + (mine ? state.colours[role.id] : role.normal) + '"><span>' + role.label + '</span></label>' +
          (mine ? '<button class="btn quiet" data-action="colour-reset" data-id="' + role.id + '">Reset</button>' : '') + '</div>';
      }).join('') + '</div>' +
      (Object.keys(state.colours).length ? '<div class="row" style="margin-top:12px"><button class="btn small-btn" data-action="colour-reset">Reset all colours</button></div>' : '') + '</div>' +
      (ui.debugAvailable ? '<div class="tile span-4"><h2>Debug report</h2>' +
        '<div class="row"><button class="btn" data-action="debug-report"' + (ui.debugBusy ? ' disabled' : '') + '>' + (ui.debugBusy ? 'Saving' : 'Save debug report') + '</button></div></div>' : '') +
      '</div>' +
      '<h2 class="part-title">Fleet</h2>' + viewFleet() +
      '<div class="tile outline" style="margin-top:3px"><p class="muted small" style="margin:0">Data from api.star-citizen.wiki and UEX. Fan project, not affiliated with Cloud Imperium Games.' +
        (api.platform === 'web' ? ' <a href="' + DESKTOP_URL + '">Download the desktop app</a> · <a href="https://github.com/caselat/citizen-ship" target="_blank" rel="noopener">GitHub</a>' : '') + '</p></div>'
    );
  }

  function render() {
    applyAppearance();
    distanceCache = new Map();
    const scored = scoreAll();
    const tabs = [['plan', 'Deliveries'], ['trade', 'Trade'], ['refine', 'Refine'], ['mining', 'Mining'], ['loadout', 'Loadout'], ['settings', 'Settings']];
    if (!tabs.some(([id]) => id === ui.tab)) ui.tab = 'plan';
    $('#tabs').innerHTML = tabs.map(([id, label]) => '<button data-action="tab" data-id="' + id + '" data-label="' + label + '" class="' + (ui.tab === id ? 'on' : '') + '">' + label + '</button>').join('');
    const views = { plan: viewDeliveries, trade: viewTrade, refine: viewRefine, mining: viewMining, loadout: viewLoadout, settings: viewSettings };
    // Motion plays once, for the thing just opened: the screen is redrawn on every click, so nothing else may replay.
    // What changed is found by comparing the watched pieces (data-m) before and after the redraw.
    const view = $('#view');
    const scene = ui.tab + '|' + (ui.tab === 'loadout' ? ui.loadoutShipID : state.run ? 'run' : '');
    const before = new Map();
    const hadNew = new Set();
    if (view.dataset.scene === scene) {
      view.querySelectorAll('[data-m]').forEach((el) => before.set(el.dataset.m, el.textContent));
      view.querySelectorAll('[data-m-new]').forEach((el) => hadNew.add(el.dataset.mNew));
    }
    const sameScene = view.dataset.scene === scene;
    view.innerHTML = (ui.motion === 'tab' ? '<div class="enter-view">' : '<div>') + views[ui.tab](scored) + '</div>';
    if (sameScene && ui.motion !== 'tab') {
      view.querySelectorAll('[data-m]').forEach((el) => { if (before.has(el.dataset.m) && before.get(el.dataset.m) !== el.textContent) el.classList.add('changed'); });
      view.querySelectorAll('[data-m-new]').forEach((el) => { if (!hadNew.has(el.dataset.mNew)) el.classList.add('enter'); });
    }
    view.dataset.scene = scene;
    ui.motion = '';
    applyHiddenCols();
    dockAway();
    showStatus();
  }

  // Trade tables: number columns can be hidden with a right-click on a heading. Hidden by heading, in every Trade table.
  const colKey = (th) => (th.dataset.col || th.textContent).trim();
  function applyHiddenCols() {
    const hidden = new Set(state.tradeHiddenCols || []);
    if (!hidden.size) return;
    document.querySelectorAll('#view table.trade-runs').forEach((table) => {
      const ths = [...table.querySelectorAll('thead th')];
      const idx = ths.map((th, i) => (th.classList.contains('num') && hidden.has(colKey(th)) ? i : -1)).filter((i) => i >= 0);
      if (!idx.length) return;
      const cols = table.querySelectorAll('colgroup col');
      idx.forEach((i) => { ths[i].style.display = 'none'; if (cols[i]) cols[i].style.display = 'none'; });
      table.querySelectorAll('tbody tr').forEach((tr) => { if (tr.children.length === ths.length) idx.forEach((i) => { tr.children[i].style.display = 'none'; }); });
    });
  }
  // The plan bar steps aside once you scroll down to Commodities.
  function dockAway() {
    const dock = document.querySelector('.trade-pick.dock');
    const comm = document.querySelector('[data-action="trade-fold"][data-id="comm"]');
    if (!dock) return;
    dock.classList.toggle('away', !!comm && window.scrollY > 0 && comm.getBoundingClientRect().top < window.innerHeight - 24);
  }
  window.addEventListener('scroll', dockAway, { passive: true });
  function closeColMenu() { const m = document.getElementById('col-menu'); if (m) m.remove(); }
  function openColMenu(th, x, y) {
    closeColMenu();
    const table = th.closest('table.trade-runs');
    const names = [...new Set([...table.querySelectorAll('thead th.num')].map(colKey).filter(Boolean))];
    if (!names.length) return;
    const hidden = new Set(state.tradeHiddenCols || []);
    const own = th.classList.contains('num') ? colKey(th) : '';
    const m = document.createElement('div');
    m.id = 'col-menu';
    m.innerHTML = (own ? '<button data-action="col-toggle" data-id="' + esc(own) + '">Hide ' + esc(own) + '</button><hr>' : '') +
      names.map((n) => '<button data-action="col-toggle" data-id="' + esc(n) + '"><i>' + (hidden.has(n) ? '' : '✓') + '</i>' + esc(n) + '</button>').join('');
    document.body.appendChild(m);
    m.style.left = Math.max(4, Math.min(x, window.innerWidth - m.offsetWidth - 4)) + 'px';
    m.style.top = Math.max(4, Math.min(y, window.innerHeight - m.offsetHeight - 4)) + 'px';
  }
  document.addEventListener('contextmenu', (event) => {
    const th = event.target.closest && event.target.closest('table.trade-runs thead th');
    if (!th) return closeColMenu();
    event.preventDefault();
    openColMenu(th, event.clientX, event.clientY);
  });
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeColMenu(); });

  // ---- Contract draft dialog ---------------------------------------------------

  const DRAFT_FIELDS = [
    ['title', 'Title'], ['faction', 'Contracted by'], ['credits', 'Reward (aUEC)'], ['rep', 'Rep'], ['containerSize', 'Largest box (SCU)'],
  ];

  // Checks a location name against the synced location list.
  // status: 'known' (the name is a real location), 'guess' (matched from a
  // cut-off or misread name, so worth a look), 'unknown', or '' when there is
  // nothing to check against. Never adds a station record.
  function resolveLocation(text, hint) {
    const raw = locations.cleanName(text);
    if (!raw || !state.locations.length) return { name: raw, id: '', status: '', raw };
    const match = locations.matchLocation(raw, state.locations, hint);
    if (!match) return { name: raw, id: '', status: 'unknown', raw };
    // A region ("Keeger Belt") stays a stop of its own; only its distance borrows a place inside it.
    if (match.how === 'region') return { name: match.region, id: '', status: 'region', raw };
    // A name that exists in more than one system means the one in the system you are in.
    const pick = locations.sameNameChoice(match.location, state.locations, hereSystem());
    return { name: pick.location.name, id: pick.location.id, status: match.how === 'exact' && !pick.ambiguous ? 'known' : 'guess', raw: pick.ambiguous ? pick.location.name + ' (this name is in more than one system)' : raw };
  }

  // The form's rows: one per load. Built from what the reader found, or from
  // a saved job.
  function draftRows(draft) {
    if (Array.isArray(draft.lines) && draft.lines.length) return draft.lines.map((l) => Object.assign({}, l));
    // Every load already delivered: nothing is left to haul, so no load is offered.
    if (draft.allDelivered) return [{ cargo: '', qty: '', from: '', to: '' }];
    return [{ cargo: draft.cargoName || '', qty: draft.quantity || '', from: draft.origin || '', to: draft.destination || '' }];
  }

  const rowNote = (status, was) =>
    status === 'known' ? '<span class="ok">Known location</span>'
      : status === 'region' ? '<span class="muted">An area, not one place. Distance is approximate.</span>'
      : status === 'guess' ? '<span class="warn">Matched from "' + esc(was) + '". Check it.</span>'
      : status === 'unknown' ? '<span class="warn">' + (was ? 'Read as "' + esc(was) + '", which is not a known location. ' : '') + 'Choose the right one.</span>' : '';

  // Every known stop as <option>s, grouped by system and then by planet or
  // moon. Built once per form and shared by every location list in it.
  function placeOptions() {
    const ids = new Set();
    const byLabel = new Map(), labelOf = new Map(); // the typeable list: "Lorville, Hurston, Stanton" to its id
    const group = (label, list) => {
      list.forEach((l) => {
        ids.add(l.id);
        let text = l.name + ', ' + label.replace(/, stations$/, '');
        if (byLabel.has(text)) text += ' (' + l.id.slice(0, 4) + ')';
        byLabel.set(text, l.id); labelOf.set(l.id, text);
      });
      return list.length ? '<optgroup label="' + esc(label) + '">' + list.map((l) => '<option value="' + esc(l.id) + '">' + esc(l.name) + '</option>').join('') + '</optgroup>' : '';
    };
    const html = locations.systemsOf(state.locations).map((system) => {
      const places = locations.placesIn(system, state.locations);
      const name = systemLabel(system);
      return group(name + ', stations', places.stations) +
        places.bodies.map((body) => group(name + ', ' + body.name, locations.outpostsOf(body.id, state.locations))).join('') + group(name, places.flat);
    }).join('');
    const datalist = '<datalist id="draft-places">' + [...byLabel.keys()].map((t) => '<option value="' + esc(t) + '"></option>').join('') + '</datalist>';
    return { html, ids, byLabel, labelOf, datalist };
  }

  // The status of one location cell: known, a guess to check, or still to choose.
  function cellStatus(row, field) {
    if (row[field + 'ID']) return row[field + 'Was'] ? 'guess' : 'known';
    const text = String(row[field] || '').trim();
    if (!text) return '';
    const match = state.locations.length ? locations.matchLocation(text, state.locations) : null;
    return match && match.how === 'region' ? 'region' : 'unknown';
  }

  function rowsHTML() {
    const rows = ui.draft.rows;
    const total = rows.reduce((sum, r) => sum + (parseInt(digits(r.qty), 10) || 0), 0);
    const strict = state.locations.length > 0;
    if (strict && !ui.draft.places) ui.draft.places = placeOptions();
    const cargoList = ui.draft.cargoNames || [];
    return (
      (strict ? ui.draft.places.datalist : '') +
      '<table class="sheet"><thead><tr><th style="width:21%">Cargo</th><th style="width:9%">SCU</th><th>Pick up</th><th>Drop off</th><th style="width:34px"></th></tr></thead><tbody>' +
      rows.map((r, i) => {
        const cell = (field) => {
          const label = (field === 'from' ? 'Pick up' : 'Drop off') + ', row ' + (i + 1);
          const id = r[field + 'ID'] || '';
          // Known locations only. Free text is offered only before the first sync, when there is no list to choose from.
          // Type to search: the list narrows as you type. Leaving the box picks the place.
          const shown = id ? (ui.draft.places.labelOf.get(id) || r[field]) : '';
          const control = strict
            ? '<input type="text" list="draft-places" autocomplete="off" data-row="' + i + '" data-field="' + field + 'ID" value="' + esc(shown) + '" placeholder="' +
              esc(!id && cellStatus(r, field) === 'region' ? r[field] + ' (an area)' : 'Type a location') + '" aria-label="' + label + '">'
            : '<input type="text" data-row="' + i + '" data-field="' + field + '" value="' + esc(r[field]) + '" aria-label="' + label + '">';
          return '<td>' + control + '<div class="note" id="note-' + field + '-' + i + '">' + (strict ? rowNote(cellStatus(r, field), r[field + 'Was'] || (id ? '' : r[field])) : '') + '</div></td>';
        };
        const cargo = cargoList.length
          ? '<select data-row="' + i + '" data-field="cargo" data-value="' + esc(r.cargo) + '" aria-label="Cargo, row ' + (i + 1) + '"><option value="">Choose cargo</option>' +
            [...new Set(cargoList.concat(['Package'], r.cargo ? [r.cargo] : []))].sort((a, b) => a.localeCompare(b)).map((n) => '<option value="' + esc(n) + '">' + esc(n) + '</option>').join('') + '</select>'
          : '<input type="text" data-row="' + i + '" data-field="cargo" value="' + esc(r.cargo) + '" aria-label="Cargo, row ' + (i + 1) + '">';
        return '<tr><td>' + cargo + '</td>' +
          '<td><input type="text" inputmode="numeric" data-row="' + i + '" data-field="qty" value="' + esc(r.qty == null ? '' : r.qty) + '"' + (r.package || PACKAGE_NAME.test(r.cargo || '') ? ' placeholder="none"' : '') + ' aria-label="SCU, row ' + (i + 1) + '"></td>' +
          cell('from') + cell('to') +
          '<td><button class="btn quiet small" data-action="draft-row-remove" data-id="' + i + '" aria-label="Remove row ' + (i + 1) + '"' + (rows.length < 2 ? ' disabled' : '') + '>&times;</button></td></tr>';
      }).join('') + '</tbody></table>' +
      '<div class="row" style="margin-top:8px"><button class="btn small" data-action="draft-row-add">Add a row</button>' +
      '<button class="btn small quiet" data-action="draft-row-copy">Copy the last row</button>' +
      '<span class="muted small push" id="draft-total">' + fmt(total) + ' SCU in total</span></div>'
    );
  }

  // Puts the rows into the form and selects each list's saved value.
  function showRows() {
    $('#draft-rows').innerHTML = rowsHTML();
    document.querySelectorAll('#draft-rows select[data-value]').forEach((el) => { el.value = el.dataset.value; });
    // Clicking a place box clears it so the whole list shows; leaving it empty puts the old place back.
    document.querySelectorAll('#draft-rows input[list="draft-places"]').forEach((el) => {
      el.addEventListener('focus', () => { el.dataset.was = el.value; el.value = ''; });
      el.addEventListener('blur', () => { if (!el.value.trim() && el.dataset.was) el.value = el.dataset.was; });
    });
  }

  // Warnings the rows already answer are not repeated above them.
  const COVERED_BY_ROWS = /paragraph was not readable|No known location matches|Container size not found/i;

  function openDraft(draft, meta) {
    ui.draft = { draft, meta: meta || {}, rows: draftRows(draft), places: null, cargoNames: [] };
    const d = draft;
    const m = ui.draft.meta;
    const dialog = $('#draft-dialog');
    // Cargo is chosen from the synced commodity list. Until that list exists, it is typed.
    ui.draft.cargoNames = state.commodities.length ? state.commodities : [];
    const warnings = (d.warnings || []).filter((w) => !COVERED_BY_ROWS.test(w));
    const lookedUp = repInfo({ title: d.title, faction: d.faction, rep: 0 });
    dialog.innerHTML =
      '<h2>' + (m.editingID ? 'Edit job' : m.engine ? 'Job from screenshot' : 'New job') + '</h2>' +
      (m.engine ? '<p class="muted small">Read on this computer with ' + esc(m.engine) + (m.seconds != null ? ' in ' + esc(m.seconds) + ' s' : '') + '. Check it before adding.</p>' : '') +
      (m.problems || []).map((p) => '<div class="warn">' + esc(p) + '</div>').join('') +
      '<div class="sheet-head">' +
      DRAFT_FIELDS.map(([key, label]) => '<label class="f-' + key + '">' + label + '<input type="text" id="d-' + key + '" value="' + esc(d[key]) + '"></label>').join('') +
      '<label class="f-status">Status<select id="d-status">' + options(STATUSES.map((st) => [st, st]), d.status || state.defaultStatus) + '</select></label>' +
      '</div>' +
      (!(parseInt(digits(d.rep), 10) > 0) && lookedUp.rep ? '<div class="muted small">Rep left blank will use ' + short(lookedUp.rep) + ' (' + esc(lookedUp.label) + ').</div>' : '') +
      '<h3>Cargo, one row per load</h3><div id="draft-rows"></div>' +
      (state.locations.length ? '' : '<div class="warn">No location list yet, so places are typed for now. Sync in Settings to choose from known locations.</div>') +
      warnings.map((w) => '<div class="warn">' + esc(w) + '</div>').join('') +
      '<details class="fold"><summary>More</summary><div class="row" style="gap:18px;margin-top:6px">' +
      '<label class="inline small">Risk, 0 to 5 <input type="number" id="d-riskLevel" min="0" max="5" value="' + esc(d.riskLevel || 0) + '" style="width:70px"></label>' +
      '<label class="inline small"><input type="checkbox" id="d-requiresExternalCargo"' + (d.requiresExternalCargo ? ' checked' : '') + '> Cargo must ride outside the ship</label></div></details>' +
      (m.preview ? '<details class="fold"><summary>Screenshot</summary><img class="preview" alt="The screenshot that was read" src="' + esc(m.preview) + '"></details>' : '') +
      (d.rawText ? '<details class="fold"><summary>Raw text read from the image</summary><pre class="raw">' + esc(d.rawText) + '</pre></details>' : '') +
      '<div class="row" style="margin-top:16px">' +
      (d.rawText ? '<button class="btn quiet" data-action="copy-raw">Copy raw text</button>' : '') +
      '<span class="push"></span><button class="btn" data-action="draft-cancel">Cancel</button>' +
      '<button class="btn light" data-action="draft-save">' + (m.editingID ? 'Save job' : 'Add job') + '</button></div>';
    showRows();
    if (!dialog.open) dialog.showModal();
  }

  // Typing in a row writes straight to ui.draft.rows. Leaving a location box
  // checks the name and swaps in the real one when it is recognised.
  function draftRowEdited(el, finished) {
    const row = ui.draft.rows[Number(el.dataset.row)];
    const field = el.dataset.field;
    if (!row) return;
    if (field !== 'fromID' && field !== 'toID') row[field] = el.value;
    if (field === 'qty') {
      const total = ui.draft.rows.reduce((sum, r) => sum + (parseInt(digits(r.qty), 10) || 0), 0);
      $('#draft-total').textContent = fmt(total) + ' SCU in total';
    }
    if (field === 'fromID' || field === 'toID') {
      // A location typed or picked from the list: it is known, whatever was read before.
      const name = field.slice(0, -2);
      const text = el.value.trim();
      if (!finished) return; // still typing: the place is settled on leaving the box
      if (!text && el.dataset.was) { el.value = el.dataset.was; return; } // left empty: keep the place it had
      let id = ui.draft.places && ui.draft.places.byLabel.get(text);
      if (!id && text) { const m = locations.matchLocation(text, state.locations); if (m && m.location && m.how !== 'region') id = m.location.id; }
      row[field] = id || '';
      if (id && ui.draft.places) el.value = ui.draft.places.labelOf.get(id) || el.value;
      if (!id && text) { row[name] = text; $('#note-' + name + '-' + el.dataset.row).innerHTML = rowNote(cellStatus(row, name), text); return; }
      const loc = state.locations.find((l) => l.id === row[field]);
      row[name] = loc ? loc.name : '';
      row[name + 'Was'] = '';
      $('#note-' + name + '-' + el.dataset.row).innerHTML = rowNote(cellStatus(row, name), '');
    }
  }

  // The station for a chosen location, or for a typed or misread name when none was chosen.
  function stationIDFor(locationID, name) {
    const loc = locationID ? state.locations.find((l) => l.id === locationID) : null;
    return loc ? stationIDForLocation(loc) : stationIDForName(name);
  }

  // Turns the reviewed form into the fields of a saved job.
  // values: { title, faction, containerSize, credits, rep, riskLevel, requiresExternalCargo, status }
  // rows:   [{ cargo, qty, from, to }] with location names
  function contractFields(values, rows) {
    const lines = (rows || [])
      .filter((r) => r && (String(r.cargo || '').trim() || String(r.from || '').trim() || String(r.to || '').trim() || parseInt(digits(r.qty), 10)))
      .map((r) => {
        const cargo = String(r.cargo || '').trim();
        const amount = parseInt(digits(r.qty), 10) || null;
        // A package: read as one, or typed with no amount and a package-like name. It needs no hold space.
        const isPackage = amount == null && (!!r.package || PACKAGE_NAME.test(cargo));
        return Object.assign({
          cargo: cargo || (isPackage ? 'Package' : ''),
          qty: isPackage ? 0 : amount,
          box: isPackage ? null : r.box || null,
          fromStationID: stationIDFor(r.fromID, r.from),
          toStationID: stationIDFor(r.toID, r.to),
        }, isPackage ? { package: true } : {});
      });
    const fields = {
      title: String(values.title || '').trim(),
      faction: String(values.faction || '').trim(),
      cargoName: [...new Set(lines.map((l) => l.cargo).filter(Boolean))].join(', '),
      quantity: lines.reduce((sum, l) => sum + (l.qty || 0), 0),
      containerSize: parseInt(digits(values.containerSize), 10) || null,
      credits: parseInt(digits(values.credits), 10) || 0,
      // False when no reward was read or entered. Shown as unknown, never as 0.
      rewardKnown: digits(values.credits) !== '',
      rep: parseInt(digits(values.rep), 10) || 0,
      originStationID: lines.length ? lines[0].fromStationID : 'unknown',
      destinationStationID: lines.length ? lines[0].toStationID : 'unknown',
      riskLevel: Math.max(0, Math.min(5, parseInt(values.riskLevel, 10) || 0)),
      requiresExternalCargo: !!values.requiresExternalCargo,
      status: values.status || state.defaultStatus,
      lines,
    };
    // Older parts of the app read the stops, so they are kept in step with the rows.
    const many = lines.length > 1;
    fields.pickupStops = many ? lines.map((l) => ({ cargo: l.cargo, location: stationName(l.fromStationID), stationID: l.fromStationID })) : undefined;
    fields.dropoffStops = many ? lines.map((l) => ({ cargo: l.cargo, location: stationName(l.toStationID), stationID: l.toStationID, total: l.qty })) : undefined;
    return fields;
  }

  function saveDraft() {
    const read = (key) => $('#d-' + key).value;
    const fields = contractFields(
      {
        title: read('title'), faction: read('faction'), containerSize: read('containerSize'), credits: read('credits'), rep: read('rep'),
        riskLevel: read('riskLevel'), requiresExternalCargo: $('#d-requiresExternalCargo').checked, status: read('status'),
      },
      ui.draft.rows
    );
    fields.needsReview = false;
    if (ui.draft.meta.missionId) fields.missionId = ui.draft.meta.missionId;
    const editingID = ui.draft.meta.editingID;
    if (editingID) {
      Object.assign(state.contracts.find((c) => c.id === editingID), fields);
      setStatus('Job saved');
    } else {
      state.contracts.push(Object.assign({ id: newID(), notes: ui.draft.meta.engine ? 'From screenshot' : 'Added manually' }, fields));
      state.defaultStatus = fields.status; // the next contract starts with the same status
      setStatus('Job added');
    }
    closeDraft();
    ui.tab = 'plan';
    save();
    render();
  }

  function closeDraft() {
    ui.draft = null;
    const dialog = $('#draft-dialog');
    if (dialog.open) dialog.close();
  }

  function draftFromContract(c) {
    return {
      title: c.title || '', faction: c.faction || '', containerSize: c.containerSize || '', credits: c.credits || '', rep: c.rep || '',
      riskLevel: c.riskLevel || 0, requiresExternalCargo: !!c.requiresExternalCargo, status: c.status, warnings: [], rawText: '',
      // Jobs saved before rows existed are turned into rows the same way the planner reads them.
      lines: planner.cargoRows(c).map((l) => {
        const locationOf = (stationID) => { const st = state.stations.find((x) => x.id === stationID); return (st && st.locationID) || ''; };
        return Object.assign({ cargo: l.cargo, qty: l.qty == null || l.package ? '' : l.qty, box: l.box || null, from: stationName(l.fromStationID), to: stationName(l.toStationID), fromID: locationOf(l.fromStationID), toID: locationOf(l.toStationID) }, l.package ? { package: true } : {});
      }),
    };
  }

  // Replaces messy location text in a draft with the real location name, and
  // records what was changed so the review sheet can show it.
  function tidyDraftLocations(draft) {
    const origin = resolveLocation(draft.origin, draft.originShort);
    const destination = resolveLocation(draft.destination, draft.destinationShort);
    const rawOrigin = locations.cleanName(draft.origin);
    const rawDestination = locations.cleanName(draft.destination);
    draft.origin = origin.name;
    draft.destination = destination.name;
    // Last resort for a name that matched nothing: if it is the start of exactly
    // one known location whose full name appears elsewhere in the text that was
    // read (the details often name the place in a sentence), use that one.
    const fold = (text) => String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
    const readText = fold(draft.rawText);
    const fromText = (found) => {
      if (found.status !== 'unknown' || fold(found.raw).length < 6) return found;
      const fits = state.locations.filter((l) => fold(l.name).startsWith(fold(found.raw)) && readText.includes(fold(l.name)));
      const names = [...new Set(fits.map((l) => l.name))];
      return names.length === 1 ? { name: fits[0].name, id: fits[0].id, status: 'guess', raw: found.raw } : found;
    };
    const resolve = (text) => fromText(resolveLocation(text));
    draft.lines = draftRows(draft).map((line) => {
      // A row that uses the contract's own pick up or drop off shares its match, cut-off hint included.
      const from = locations.cleanName(line.from) === rawOrigin ? fromText(origin) : resolve(line.from);
      const to = locations.cleanName(line.to) === rawDestination ? fromText(destination) : resolve(line.to);
      return Object.assign({ cargo: line.cargo, qty: line.qty, from: from.name, to: to.name, fromID: from.id, toID: to.id, fromWas: from.status === 'guess' ? from.raw : '', toWas: to.status === 'guess' ? to.raw : '' }, line.package ? { package: true } : {});
    });
    draft.warnings = [...new Set(draft.warnings)];
  }

  async function readContract(source) {
    if (source !== 'capture') setStatus('Reading screenshot');
    const result = source === 'capture' ? await captureNow() : source === 'file' ? await api.readImageFileContract() : source === 'selftest' ? await api.selfTestOcr() : await api.readClipboardContract();
    if (!result.ok) {
      setStatus(result.cancelled ? 'Ready' : result.error);
      return;
    }

    // Several image files at once: add them all as offers, flagged for a check.
    if (Array.isArray(result.results)) {
      let added = 0;
      let finishedJobs = 0;
      let notContracts = 0;
      for (const one of result.results) {
        if (!one.ok || !one.lines.length) continue;
        const draft = parser.parse(one.lines);
        // Nothing left to haul, or nothing that looks like a contract: not saved as a job.
        if (draft.allDelivered) { finishedJobs++; continue; }
        if (!draft.lines.length && !draft.origin && !draft.destination && !draft.credits) { notContracts++; continue; }
        tidyDraftLocations(draft);
        const fields = contractFields(Object.assign({}, draft, { status: 'available' }), draft.lines);
        state.contracts.push(Object.assign({ id: newID(), notes: 'From screenshot' }, fields, { needsReview: true }));
        added++;
      }
      save();
      ui.tab = 'plan';
      const readers = [...new Set(result.results.filter((one) => one.ok).map((one) => one.engine))].join(' and ');
      setStatus('Added ' + added + ' of ' + result.results.length + ' screenshots as offers' + (readers ? ', read with ' + readers : '') + '.' +
        (result.notRead ? ' ' + result.notRead + ' more were not read: 20 at a time is the limit.' : '') + (finishedJobs ? ' ' + finishedJobs + ' already delivered, not added.' : '') + (notContracts ? ' ' + notContracts + ' not a contract, not added.' : '') + ' Check the fields on each card.');
      render();
      return;
    }

    if (!result.lines.length) {
      setStatus('No text found in the image');
      return;
    }
    setStatus('Read ' + result.lines.length + ' lines with ' + result.engine + (result.seconds != null ? ' in ' + result.seconds + ' s' : ''));
    const draft = parser.parse(result.lines);
    // Nothing that looks like a contract: say so plainly, with no form of blanks.
    if (!draft.lines.length && !draft.allDelivered && !draft.origin && !draft.destination && !draft.credits) {
      setStatus('No contract found in that picture (read ' + result.lines.length + ' lines with ' + result.engine + ').');
      return;
    }
    draft.status = state.defaultStatus;
    tidyDraftLocations(draft);
    // A contract accepted in the game that never made it in: the job is linked to it, as accepted.
    const dismissed = new Set(state.dismissedMissions || []);
    const waiting = ((ui.log && ui.log.unmatched) || []).find((u) => !dismissed.has(u.missionId) && !state.contracts.some((c) => c.missionId === u.missionId) && gamelog.titleOnScreen(result.lines, u.title, draft.title));
    if (waiting) { draft.title = waiting.title; draft.status = 'accepted'; }
    openDraft(draft, { engine: result.engine, seconds: result.seconds, problems: result.problems, preview: result.preview, missionId: waiting ? waiting.missionId : null });
  }

  // ---- Ship sync ------------------------------------------------------------------

  // The wiki's largest box can be too small: it gives the Gatac Railen 16 SCU, yet a 24 SCU box
  // goes on (10 Dec 2026), and the cargo grid sources give it 32. Where the grid sources know a
  // larger box than the wiki, the larger one is used.
  function widenBoxSizes(ships) {
    for (const ship of ships || []) {
      const record = cargoGrids.findGrid(ship.name, null, ship.cargoCapacity);
      const sizes = record && Array.isArray(record.sizes) ? record.sizes : [];
      const most = sizes.length ? Math.max(...sizes) : null;
      if (most && (ship.maxContainerSCU == null || most > ship.maxContainerSCU)) ship.maxContainerSCU = most;
    }
  }

  function applyVehicles(vehicles) {
    const merged = catalogue.mergeCatalogue(state.ships, vehicles, state.ownedShipIDs, {});
    state.ships = merged.ships;
    widenBoxSizes(state.ships);
    state.newShipIDs = merged.newIDs;
    state.catalogueVersion = merged.version;
    state.lastSync = new Date().toISOString();
    save();
    return merged;
  }

  async function syncData(quiet) {
    if (ui.syncing) return;
    ui.syncing = true;
    setStatus('Syncing ships and locations from the wiki API');
    render();

    const messages = [];
    const shipResult = await api.syncShips();
    if (shipResult.ok && shipResult.vehicles.length) {
      const merged = applyVehicles(shipResult.vehicles);
      messages.push(merged.ships.length + ' ships' + (merged.newIDs.length ? ' (' + merged.newIDs.length + ' new)' : ''));
    }

    const locationResult = await api.syncLocations();
    if (locationResult.ok && locationResult.locations.length) {
      state.locations = locationResult.locations;
      state.jumps = locationResult.jumps;
      if (locationResult.amenities && Object.keys(locationResult.amenities).length) state.amenities = locationResult.amenities;
      rematchStations();
      save();
      const docks = ((state.amenities || {})['Loading Dock'] || []).length;
      messages.push(state.locations.length + ' locations' + (docks ? ' (' + docks + ' with loading docks)' : locationResult.amenitiesError ? ' (facilities failed: ' + locationResult.amenitiesError + ')' : ''));
    }

    const missionResult = await api.syncMissions();
    if (missionResult.ok && missionResult.missions.length) {
      state.missions = missionResult.missions;
      missionIndex = null;
      save();
      messages.push(state.missions.length + ' hauling missions');
    }

    // Cargo names for the job form. A bonus: a failure here is not reported as a failed sync.
    const cargoResult = await api.syncCommodities();
    if (cargoResult.ok && cargoResult.names.length) { state.commodities = cargoResult.names; save(); }

    ui.syncing = false;
    // Short: the details are in Settings.
    if (messages.length === 3) {
      setStatus('Synced');
    } else {
      const failed = [];
      if (!shipResult.ok || !shipResult.vehicles.length) failed.push('ships: ' + (shipResult.offline ? 'offline' : shipResult.error || 'none returned'));
      if (!locationResult.ok || !locationResult.locations.length) failed.push('locations: ' + (locationResult.offline ? 'offline' : locationResult.error || 'none returned'));
      if (!missionResult.ok || !missionResult.missions.length) failed.push('missions: ' + (missionResult.offline ? 'offline' : missionResult.error || 'none returned'));
      const kept = '';
      setStatus((messages.length ? 'Synced. ' : '') + (quiet && !messages.length && !state.ships.length ? 'No connection and no saved data yet. Sync once while online.' : 'Could not sync ' + failed.map((f) => f.split(':')[0]).join(', ') + kept));
    }
    render();
  }

  // ---- Events ------------------------------------------------------------------------

  // Fetches the gun list. Returns true when it was saved.
  async function fetchWeapons() {
    const result = await api.syncWeapons();
    if (!result || !result.ok || !result.guns.length) return false;
    state.weapons = result.guns;
    if (Array.isArray(result.missiles) && result.missiles.length) state.missiles = result.missiles; // a failed missile fetch keeps the old list
    if (Array.isArray(result.components) && result.components.length) state.components = result.components;
    const gotMining = !!(result.mining && result.mining.lasers && result.mining.lasers.length);
    if (gotMining) { state.lasers = result.mining.lasers; state.modules = result.mining.modules || []; if ((result.mining.gadgets || []).length) state.gadgets = result.mining.gadgets; }
    if (Array.isArray(result.ores) && result.ores.length) state.ores = result.ores;
    const gotSalvage = !!(result.salvage && result.salvage.scrapers && result.salvage.scrapers.length);
    if (gotSalvage) { state.heads = result.salvage.heads || []; state.scrapers = result.salvage.scrapers; }
    // What could not be fetched, in plain words, for the status line.
    ui.missilesError = [Array.isArray(result.missiles) && result.missiles.length ? '' : 'missiles', Array.isArray(result.components) && result.components.length ? '' : 'components', gotMining ? '' : 'mining parts', gotSalvage ? '' : 'salvage parts'].filter(Boolean).join(' and ');
    state.weaponsVersion = result.version || '';
    save();
    return true;
  }

  const actions = {
    tab: (id) => { if (ui.tab !== id) ui.motion = 'tab'; ui.tab = id; render(); if ((id === 'trade' || id === 'refine' || id === 'mining') && tradeStale()) actions['trade-sync'](); },
    'mine-want': (id) => { state.mineWants = state.mineWants || {}; if (state.mineWants[id]) delete state.mineWants[id]; else state.mineWants[id] = true; save(); render(); },
    'mine-size': (id) => { state.mineSize = Number(id); save(); render(); },
    'mine-sync': async () => { ui.mineBusy = true; render(); const ok = await fetchWeapons(); ui.mineBusy = false; setStatus(ok ? 'Mining parts updated' : 'Couldn\'t reach the wiki. Check your connection.'); render(); },
    'trade-sync': async () => {
      if (ui.tradeBusy || !api.syncTrade) return;
      ui.tradeBusy = true; ui.tradeError = ''; render();
      const result = await api.syncTrade();
      ui.tradeBusy = false;
      if (result && result.ok) { state.trade = { prices: result.prices, terminals: result.terminals, yields: result.yields || [], fetchedAt: result.fetchedAt }; ui.tradeCache = null; save(); }
      else ui.tradeError = (result && result.error) || 'Could not reach UEX.';
      render();
    },
    'trade-here': () => { state.tradeFromID = ''; save(); render(); },
    'trade-use-here': () => { const here = hereLocationID(); if (!here) return; if (state.tradeUseHere !== false) { state.tradeUseHere = false; state.tradeFromID = state.tradeFromID || here; } else state.tradeUseHere = true; save(); render(); },
    // System buttons; "Avoid lawless" turns Pyro and Nyx off, or back on.
    'trade-system': (id) => { const sys = Object.assign({ stanton: true, nyx: true, pyro: true }, state.tradeSystems || {}); sys[id] = sys[id] === false; state.tradeSystems = sys; save(); render(); },
    'trade-lawless': () => { const sys = Object.assign({ stanton: true, nyx: true, pyro: true }, state.tradeSystems || {}); const off = sys.pyro === false && sys.nyx === false; sys.pyro = off; sys.nyx = off; state.tradeSystems = sys; save(); render(); },
    'trade-start': () => {
      const res = ui.tradeCache; const pick = res && res.items.find((x) => x.id === ui.tradePick);
      if (!pick || state.tradeRun) return;
      state.tradeRun = { startedAt: Date.now(), shipName: res.ship ? res.ship.name : '', profit: pick.profit, minutes: pick.minutes, done: [],
        hops: pick.hops.map((h) => ({ commodity: h.commodity, units: h.units, cost: h.cost, profit: h.profit, boxes: h.boxes || null, buy: snapPlace(h.buy), sell: snapPlace(h.sell) })) };
      if (pick.goods) state.tradeRun.extras = pick.goods.slice(1).map((g, i) => ({ id: i, from: 0, commodity: g.commodity, units: g.units, cost: g.cost, profit: g.profit, boxes: g.boxes || null, buy: snapPlace(g.buy), sell: snapPlace(g.sell) }));
      save(); window.scrollTo(0, 0); render();
    },
    'resell-choose': (id) => {
      const [iText, locID] = String(id).split('|');
      ui.resellPick = { i: Number(iText), locID, price: null }; render();
      const loc = state.locations.find((l) => l.id === locID);
      const has = state.tradeRun && loc && resellOptions(state.tradeRun, Number(iText)).some((o) => o.loc.id === locID);
      const box = document.querySelector('.resell-price'); if (box && !has) box.focus();
    },
    'trade-alt': (key) => { ui.tradeAlt = ui.tradeAlt === key ? '' : key; ui.resellPick = null; render(); },
    'trade-resell': (id) => {
      const run = state.tradeRun; const i = Number(id); const h = run && run.hops[i]; const pick = ui.resellPick;
      if (!h || !pick || pick.i !== i) return;
      const loc = state.locations.find((l) => l.id === pick.locID); if (!loc) return;
      const offer = resellOptions(run, i).find((o) => o.loc.id === loc.id);
      const price = pick.price > 0 ? pick.price : offer ? offer.price : null; if (price == null) return;
      const units = offer ? offer.units : h.units;
      run.hops = run.hops.slice(0, i + 1);
      run.hops[i] = Object.assign({}, h, { units, profit: units * (price - h.buy.price),
        sell: { locID: loc.id, name: loc.name, system: String(loc.system || '').toLowerCase(), price, terminal: offer && offer.terminal ? offer.terminal.name : '', sizes: [], at: pick.price > 0 ? Math.floor(Date.now() / 1000) : offer.at } });
      run.profit = run.hops.reduce((sum, x) => sum + x.profit, 0);
      const keys = new Set(['b0'].concat(...run.hops.map((x, k) => ['s' + k, 'b' + k])));
      run.done = run.done.filter((k) => keys.has(k));
      ui.tradeAlt = ''; ui.resellPick = null; save(); render();
    },
    'trade-end': () => { finishTradeRun(true); save(); render(); },
    'trade-move-extra': (id) => {
      const run = state.tradeRun; const x = run && (run.extras || []).find((e) => e.id === Number(id)); const pick = ui.moveExtra;
      if (!x || !pick || pick.id !== x.id || !(pick.price > 0)) return;
      const stop = run.hops.map((h) => h.sell).find((p) => p.locID === pick.locID); if (!stop) return;
      const profit = x.units * (pick.price - x.buy.price);
      run.profit += profit - x.profit;
      Object.assign(x, { profit, sell: Object.assign({}, stop, { price: pick.price }) });
      ui.tradeAlt = ''; ui.moveExtra = null; save(); render();
    },
    'build-add': () => { const at = planStartID(); if (!at) return; state.tradeBuild.lines.push(newLine(at)); markEdited(); save(); render(); },
    'build-chain': () => { const ls = state.tradeBuild.lines; const last = ls[ls.length - 1]; const at = (last && last.sellLocID) || planStartID(); if (!at) return; ls.push(newLine(at)); markEdited(); save(); render(); },
    'build-remove': (id) => { state.tradeBuild.lines = state.tradeBuild.lines.filter((l) => l.id !== Number(id)); markEdited(); save(); render(); },
    'build-clear': () => { state.tradeBuild.lines = []; save(); render(); },
    'build-suggest': (k) => {
      const o = ui.buildSuggest && ui.buildSuggest[Number(k)]; const r = buildRoute(state.tradeBuild.lines); if (!o || !r.order[0]) return;
      const line = newLine(r.order[0]); Object.assign(line, { commodity: o.name, buyPrice: o.buy, sellLocID: o.sell.loc.id, sellPrice: o.sell.price, units: o.units });
      state.tradeBuild.lines.push(line); markEdited(); save(); render();
    },
    'build-load': () => {
      const res = ui.tradeCache; const pick = res && res.items.find((x) => x.id === ui.tradePick); if (!pick) return;
      const list = pick.goods || pick.hops;
      state.tradeBuild.lines = list.map((h, i) => ({ id: i, commodity: h.commodity, buyLocID: h.buy.loc.id, units: h.units, buyPrice: h.buy.price, sellLocID: h.sell.loc.id, sellPrice: h.sell.price }));
      save(); window.scrollTo(0, 0); render();
    },
    'build-start': () => {
      const run = buildToRun(); if (!run || !run.hops.length) return;
      const skipped = run.skipped; delete run.skipped;
      const cur = state.tradeRun;
      if (cur) {
        // Added onto the end: the plan must begin where the run ends.
        if (run.hops[0].buy.locID !== runEndID()) { setStatus('The plan has to start at ' + placeName(runEndID()) + ', where your run ends.'); render(); return; }
        const n = cur.hops.length;
        const xid = (cur.extras || []).reduce((m, x) => Math.max(m, x.id + 1), 0);
        cur.hops = cur.hops.concat(run.hops);
        cur.extras = (cur.extras || []).concat((run.extras || []).map((x, k) => Object.assign(x, { id: xid + k, from: x.from + n })));
        cur.profit += run.profit; cur.minutes = (cur.minutes || 0) + (run.minutes || 0);
      } else state.tradeRun = run;
      state.tradeBuild = { lines: [], edited: false, from: '' }; ui.tradePick = ''; ui.tradePicked = false; ui.planDockOpen = false;
      if (skipped) setStatus(plural(skipped, 'line') + ' left out: bought at a place the route never reaches.');
      save(); window.scrollTo(0, 0); render();
    },
    'stock-add': () => {
      const what = document.getElementById('stock-what'), scu = document.getElementById('stock-scu');
      const fromID = tradeFromID(); const name = what && what.value.trim();
      if (!fromID || !name || !scu || scu.value === '') return;
      const sold = goodsSoldAt(fromID);
      const real = sold.find((n) => n.toLowerCase() === name.toLowerCase()) || name;
      state.tradeStock = state.tradeStock || {};
      const was = state.tradeStock[fromID] && Date.now() - state.tradeStock[fromID].at < STOCK_HOURS * 3600e3 ? state.tradeStock[fromID].goods : {};
      state.tradeStock[fromID] = { at: Date.now(), goods: Object.assign({}, was, { [real]: Math.max(0, Math.floor(Number(scu.value) || 0)) }) };
      ui.tradeCache = null; save(); render();
      const next = document.getElementById('stock-what'); if (next) next.focus();
    },
    'stock-remove': (name) => {
      const fromID = tradeFromID(); const s = state.tradeStock && state.tradeStock[fromID];
      if (!s) return;
      delete s.goods[name]; ui.tradeCache = null; save(); render();
    },
    'trade-finish': () => { finishTradeRun(false); setStatus('Trade run done.'); save(); render(); },
    // Add a filler to the run: bought here alongside hop i.
    'trade-fill': (id) => {
      const run = state.tradeRun; const [iText, kText] = String(id).split('|'); const i = Number(iText);
      const base = ui.fill && ui.fill[i] && ui.fill[i][Number(kText)];
      if (!run || !base) return;
      const typed = (ui.fillUnits || {})[id];
      const units = typed != null ? Math.max(0, Math.floor(typed)) : base.units;
      if (!units) return;
      const o = Object.assign({}, base, { units, cost: units * base.buy.price, profit: units * (base.sell.price - base.buy.price), boxes: trade.boxesFor(units, base.buy.sizes, (state.ships.find((sh) => sh.name === run.shipName) || {}).maxContainerSCU) });
      ui.fillUnits = {};
      run.extras = run.extras || [];
      const xid = run.extras.reduce((n, x) => Math.max(n, x.id + 1), 0);
      run.extras.push({ id: xid, from: i, commodity: o.commodity, units: o.units, cost: o.cost, profit: o.profit, boxes: o.boxes,
        buy: snapPlace(o.buy), sell: snapPlace(o.sell) });
      run.profit += o.profit;
      save(); render();
    },
    'trade-scope': (id) => { state.tradeScope = ['here', 'anywhere'].includes(id) ? id : 'near'; save(); render(); },
    'trade-fold': (key) => { const f = Object.assign({}, state.tradeFolded); f[key] = !tradeShut(key); state.tradeFolded = f; save(); render(); },
    'comm-sort': (id) => { state.tradeCommSort = id === 'name' ? 'name' : 'gap'; save(); render(); },
    'col-toggle': (name) => { const h = new Set(state.tradeHiddenCols || []); if (h.has(name)) h.delete(name); else h.add(name); state.tradeHiddenCols = [...h]; save(); render(); },
    // Picking another row replaces the plan, after asking if you have changed it.
    'trade-pick': (id) => {
      // A narrow window keeps the plan in a bar at the bottom, shown once a run is picked.
      if (id === ui.tradePick) { if (!ui.tradePicked) { ui.tradePicked = true; ui.dockBlink = true; render(); } return; }
      ui.tradePicked = true; ui.dockBlink = true;
      if (planEdited()) { ui.pendingPick = id; render(); return; }
      ui.tradePick = id; ui.motion = ''; render();
    },
    'plan-replace': () => { const id = ui.pendingPick; ui.pendingPick = ''; state.tradeBuild.edited = false; state.tradeBuild.from = ''; ui.tradePick = id || ui.tradePick; save(); render(); },
    'plan-dock': () => { ui.planDockOpen = !ui.planDockOpen; render(); },
    'forsale-toggle': () => { ui.forSaleOpen = !ui.forSaleOpen; render(); },
    'plan-keep': () => { ui.pendingPick = ''; render(); },

    paste: () => readContract('clipboard'),
    'open-image': () => readContract('file'),
    'capture-screen': () => readContract('capture'),
    'new-contract': () => openDraft({ status: state.defaultStatus, riskLevel: 0, warnings: [], rawText: '' }, {}),
    toggle: (id) => { if (ui.open.has(id)) ui.open.delete(id); else { ui.open.add(id); ui.motion = id; } render(); },
    edit: (id) => { const c = state.contracts.find((x) => x.id === id); if (c) openDraft(draftFromContract(c), { editingID: id }); },
    remove: (id) => { state.contracts = state.contracts.filter((c) => c.id !== id); pruneStations(); save(); setStatus('Job removed'); render(); },
    // Folds a look-alike job into its twin: the one with more cargo read is kept,
    // blanks on it are filled from the other, and the other is removed.
    merge: (id) => {
      const c = state.contracts.find((x) => x.id === id);
      const twin = c && duplicateOf(c);
      if (!twin) return;
      if (state.run) { setStatus('End the run before merging jobs'); return; }
      const keep = (c.quantity || 0) > (twin.quantity || 0) ? c : twin;
      const drop = keep === c ? twin : c;
      for (const key of ['title', 'containerSize', 'rep']) if (!keep[key] && drop[key]) keep[key] = drop[key];
      if (keep.status === 'available' && drop.status !== 'available') keep.status = drop.status;
      state.contracts = state.contracts.filter((x) => x !== drop);
      pruneStations();
      ui.open.delete(drop.id);
      save(); setStatus('Merged two copies of one contract'); render();
    },
    'debug-report': () => debugReport(),
    'here-yes': () => { confirmHere(); save(); render(); },
    // Moved: where you are is cleared (the system is kept), so the plan waits for the new place.
    'here-no': () => { state.currentLocationID = 'auto'; state.hereFrom = ''; ui.here = { system: (ui.here && ui.here.system) || '', bodyID: null }; save(); setStatus('Choose where you are now'); render(); },
    'dismiss-unmatched': () => { dismissOpenGameContracts(); save(); render(); },
    'clear-trade': () => {
      if (!confirm('Clear your trade run, plan, trade log and the stock you typed in?')) return;
      state.tradeRun = null; state.tradeLog = []; state.tradeBuild = { lines: [] }; state.tradeStock = {}; state.tradeStockLog = [];
      ui.tradePick = ''; ui.tradeCache = null; save(); setStatus('Trade data cleared'); render();
    },
    'clear-ships': () => {
      if (!confirm('Clear your owned ships, saved loadouts and ship changes? Ship data synced from the wiki stays.')) return;
      state.ownedShipIDs = []; state.externalOverrides = {}; state.loadouts = {}; state.newShipIDs = []; state.selectedShipID = 'auto'; state.tradeShipID = '';
      save(); setStatus('Ship data cleared'); render();
    },
    // The desktop app, for what a browser cannot do.
    'get-desktop': () => showDesktopPopup(),
    'desktop-close': () => document.getElementById('draft-dialog').close(),
    'clear-contracts': () => { dismissOpenGameContracts(); state.contracts = []; state.run = null; pruneStations(); ui.open.clear(); save(); setStatus('Jobs cleared'); render(); },
    // Where you are is not a job or a station you added, so it stays.
    'clear-all': () => {
      if (!confirm('Clear all jobs and the stations you added?')) return;
      dismissOpenGameContracts();
      state.contracts = []; state.run = null; state.routeLegs = [];
      state.stations = state.stations.filter((s) => s.id === state.currentLocationID);
      if (!state.stations.length) state.currentLocationID = 'auto';
      if (state.currentLocationID === 'auto' && ui.log && ui.log.lastPlace) logPlace(ui.log.lastPlace);
      ui.open.clear(); save(); setStatus('Jobs and stations cleared'); render();
    },
    sync: () => syncData(false),
    'gamelog-pick': async () => {
      const file = await api.gameLogPick();
      if (!file) return;
      state.gameLogPath = file;
      save();
      await startGameLog();
      render();
    },
    'gamelog-default': async () => { state.gameLogPath = ''; save(); await startGameLog(); render(); },
    'liveview-toggle': () => { state.liveView = !state.liveView; save(); keepFeed(); render(); },
    'capturesound-toggle': () => { state.captureSound = !state.captureSound; save(); render(); },
    'capturesound-test': () => {
      const was = state.captureSound; state.captureSound = true;
      // The whole sequence, sped up: seen, the countdown, captured, then the failure buzz.
      ping('start');
      [4, 3, 2, 1].forEach((n, i) => setTimeout(() => ping('tick', n), 500 + i * 450));
      setTimeout(() => ping('captured'), 500 + 4 * 450);
      setTimeout(() => { ping('failed'); state.captureSound = was; }, 500 + 4 * 450 + 900);
    },
    'autocapture-toggle': () => { state.autoCapture = !state.autoCapture; save(); keepFeed(); render(); },
    'gamelog-toggle': async () => { state.gameLogOn = !state.gameLogOn; save(); await startGameLog(); keepFeed(); render(); },
    'run-start': () => {
      const built = buildPlans();
      const best = built.plans && built.plans[0];
      if (!best || !best.ok) return;
      startRun(best);
      ui.motion = 'tab';
      save(); setStatus('Run started in the ' + best.ship.name); render();
    },
    'run-stop': (index) => {
      const step = state.run && state.run.steps[Number(index)];
      if (!step) return;
      const tick = !step.actions.every((a) => a.done);
      step.actions.forEach((a) => { a.done = tick; });
      syncRunProgress(); save(); render();
    },
    'run-end': () => {
      const progress = runProgress();
      state.run = null;
      ui.motion = 'tab';
      save(); setStatus(progress.done === progress.total ? 'Run finished' : 'Run ended with ' + (progress.total - progress.done) + ' actions not ticked'); render();
    },
    'plan-accept': () => {
      const built = buildPlans();
      const best = built.plans && built.plans[0];
      if (!best || !best.ok) return;
      for (const id of best.acceptIDs) state.contracts.find((c) => c.id === id).status = 'accepted';
      save(); setStatus('Marked ' + best.acceptIDs.length + ' contracts as accepted'); render();
    },
    // One made-up job that exercises every part of the hold picture.
    'demo-add': () => {
      const located = (l) => [l.x, l.y, l.z].every((n) => typeof n === 'number');
      let stops = [];
      for (const system of locations.systemsOf(state.locations)) {
        const found = locations.placesIn(system, state.locations).stations.filter(located);
        if (found.length > stops.length) stops = found;
        if (stops.length >= 4) break;
      }
      if (stops.length < 2) { setStatus('The demo job needs synced locations. Choose Sync now first.'); return; }
      const at = (n) => stationIDForLocation(stops[n % stops.length]);
      const [a, b, c, d] = [at(0), at(1), at(2), at(3)];
      const lines = [
        { cargo: 'Scrap', qty: 64, box: 32, fromStationID: a, toStationID: c },
        { cargo: 'Hydrogen Fuel', qty: 64, box: 16, fromStationID: a, toStationID: c },
        { cargo: 'Medical Supplies', qty: 32, box: 8, fromStationID: b, toStationID: c },
        { cargo: 'Stims', qty: 16, box: 4, fromStationID: b, toStationID: d },
        { cargo: 'Waste', qty: 12, box: 2, fromStationID: a, toStationID: d },
        { cargo: 'Quartz', qty: 8, box: 1, fromStationID: b, toStationID: d },
        { cargo: 'Potassium', qty: 40, box: null, fromStationID: a, toStationID: d },
      ];
      state.contracts = state.contracts.filter((x) => !x.demo);
      state.contracts.push({
        id: newID(), demo: true, notes: 'Demo', title: 'DEMO Every element', faction: 'Citizen Ship demo', status: 'accepted', needsReview: false,
        cargoName: lines.map((l) => l.cargo).join(', '), quantity: lines.reduce((sum, l) => sum + l.qty, 0), containerSize: null,
        credits: 250000, rep: 0, riskLevel: 0, requiresExternalCargo: false, originStationID: a, destinationStationID: c, lines,
        pickupStops: lines.map((l) => ({ cargo: l.cargo, location: stationName(l.fromStationID), stationID: l.fromStationID })),
        dropoffStops: lines.map((l) => ({ cargo: l.cargo, location: stationName(l.toStationID), stationID: l.toStationID, total: l.qty })),
      });
      save(); ui.tab = 'plan'; setStatus('Demo job added. Remove it in Settings.'); render();
    },
    'demo-remove': () => { state.contracts = state.contracts.filter((x) => !x.demo); save(); setStatus('Demo job removed'); render(); },
    'build-pick': (arg) => {
      const [key, uuid] = String(arg).split('@@');
      const build = buildFor(ui.loadoutShipID);
      if (uuid) build.picks[key] = uuid; else delete build.picks[key]; // no part means back to stock
      delete build.equipped[key]; // a new choice is planned until you confirm it
      state.builds[ui.loadoutShipID] = build;
      save(); render();
    },
    'build-equip': (key) => { const build = buildFor(ui.loadoutShipID); if (build.picks[key]) build.equipped[key] = build.picks[key]; state.builds[ui.loadoutShipID] = build; save(); setStatus('Saved as equipped'); render(); },
    'build-unequip': (key) => { const build = buildFor(ui.loadoutShipID); delete build.equipped[key]; state.builds[ui.loadoutShipID] = build; save(); render(); },
    // id is a part's uuid on the ship on screen, or "shipID::uuid" from the list for all ships.
    'build-bought': (id) => { const [shipID, uuid] = String(id).includes('::') ? String(id).split('::') : [ui.loadoutShipID, id]; const build = buildFor(shipID); if (build.bought[uuid]) delete build.bought[uuid]; else build.bought[uuid] = true; state.builds[shipID] = build; save(); render(); },
    'build-fitted-part': (id) => {
      const [shipID, uuid] = String(id).includes('::') ? String(id).split('::') : [ui.loadoutShipID, id];
      const build = buildFor(shipID);
      Object.keys(build.picks).forEach((key) => { if (build.picks[key] === uuid) build.equipped[key] = uuid; });
      delete build.bought[uuid];
      state.builds[shipID] = build; save(); setStatus('Saved as equipped'); render();
    },
    'build-equip-all': () => { const build = buildFor(ui.loadoutShipID); build.equipped = Object.assign({}, build.picks); state.builds[ui.loadoutShipID] = build; save(); setStatus('Saved as equipped'); render(); },
    'map-panel': (id) => { if (ui.mapPick) ui.mapPick.index = Number(id) || 0; render(); },
    'toggle-debug': () => { state.debug = !state.debug; save(); render(); },
    'toggle-game-focus': () => { state.keepGameFocus = !state.keepGameFocus; save(); render(); },
    'colour-reset': (id) => { if (id) delete state.colours[id]; else state.colours = {}; save(); render(); },
    'build-reset': () => { delete state.builds[ui.loadoutShipID]; save(); render(); },
    'buy-from': (id) => { state.buyFrom = id === 'nearest' ? 'nearest' : 'cheapest'; save(); render(); },
    'weapons-sync': async () => {
      if (ui.loadoutBusy) return;
      ui.loadoutBusy = true; setStatus('Getting guns and missiles from the wiki'); render();
      const ok = await fetchWeapons();
      ui.loadoutBusy = false;
      setStatus(!ok ? "Couldn't reach the wiki. Check your connection." : ui.missilesError ? 'Parts saved, but not ' + ui.missilesError + '. Try Refresh again.' : 'Parts saved for offline use');
      render();
    },
    'loadout-sync': async (how) => {
      const id = ui.loadoutShipID;
      if (!id || ui.loadoutBusy) return;
      ui.loadoutBusy = true; setStatus('Getting the loadout from the wiki'); render();
      const result = await api.syncLoadout(id);
      // Refresh also brings the latest parts and shop prices. The automatic fetch skips that once flight blades are in the list.
      if (how !== 'auto' || !state.components.some((p) => p.comp && p.comp.kind === 'blade')) await fetchWeapons();
      ui.loadoutBusy = false;
      if (result && result.ok) {
        state.loadouts[id] = result.loadout;
        save();
        setStatus(!result.loadout.known ? 'No weapon data for this ship' : ui.missilesError ? 'Loadout saved, but not ' + ui.missilesError + '. Try Refresh again.' : 'Loadout saved for offline use');
      } else {
        setStatus("Couldn't reach the wiki. Check your connection.");
      }
      render();
    },
    'draft-cancel': closeDraft,
    'draft-save': saveDraft,
    'draft-row-add': () => { ui.draft.rows.push({ cargo: '', qty: '', from: '', to: '', fromID: '', toID: '' }); showRows(); },
    'draft-row-copy': () => { ui.draft.rows.push(Object.assign({}, ui.draft.rows[ui.draft.rows.length - 1])); showRows(); },
    'draft-row-remove': (index) => { if (ui.draft.rows.length > 1) { ui.draft.rows.splice(Number(index), 1); showRows(); } },
    'copy-raw': () => { navigator.clipboard.writeText(ui.draft.draft.rawText || ''); setStatus('Raw text copied'); },
    export: async () => {
      const r = await api.exportData({ stations: state.stations, ships: state.ships, contracts: state.contracts, routeLegs: state.routeLegs, ownedShipIDs: state.ownedShipIDs });
      if (r.ok) setStatus('Exported ' + r.name);
    },
    import: async () => {
      const r = await api.importData();
      if (!r.ok) { if (!r.cancelled) setStatus(r.error); return; }
      const d = r.data || {};
      for (const key of ['stations', 'ships', 'contracts', 'routeLegs', 'ownedShipIDs']) if (Array.isArray(d[key])) state[key] = d[key];
      save(); setStatus('Imported ' + r.name); render();
    },
  };

  document.addEventListener('click', (event) => {
    const target = event.target.closest('[data-action]');
    if (target && actions[target.dataset.action]) actions[target.dataset.action](target.dataset.id);
    closeColMenu();
  });

  // Dragging in the colour picker previews the colour live. Letting go saves it.
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.target && (event.target.id === 'stock-scu' || event.target.id === 'stock-what')) {
      event.preventDefault();
      if (event.target.id === 'stock-what') { const n = document.getElementById('stock-scu'); if (n) n.focus(); } else actions['stock-add']();
    }
  });
  document.addEventListener('input', (event) => {
    // Find a commodity: rows are hidden in place, so the box keeps the keyboard.
    if (event.target.dataset && event.target.dataset.commFind != null) {
      ui.tradeFind = event.target.value;
      const find = ui.tradeFind.trim().toLowerCase();
      document.querySelectorAll('.comm-table tr.comm-row').forEach((tr) => { tr.style.display = find && !tr.dataset.name.includes(find) ? 'none' : ''; });
      return;
    }
    const el = event.target;
    if (el.dataset && el.dataset.colour && isHex(el.value)) applyColours(Object.assign({}, state.colours, { [el.dataset.colour]: el.value }));
  });

  document.addEventListener('change', (event) => {
    const el = event.target;
    if (el.dataset.colour) {
      if (isHex(el.value)) state.colours[el.dataset.colour] = el.value.toLowerCase();
      save(); render();
      return;
    }
    if (el.dataset.resellHop !== undefined && state.tradeRun) {
      // A place typed or picked for selling elsewhere: a list entry, else the place it names.
      const i = Number(el.dataset.resellHop);
      const text = el.value.trim();
      const opt = resellOptions(state.tradeRun, i).find((o) => o.label === text || o.loc.name === text);
      // Only a full name: part of a name is left for the menu, or the redraw would swallow the click on it.
      const loc = opt ? opt.loc : text ? state.locations.find((l) => l.name.toLowerCase() === text.toLowerCase()) : null;
      if (!loc || (ui.resellPick && ui.resellPick.locID === loc.id)) return; // a click in the menu chose already
      ui.resellPick = { i, locID: loc.id, price: null };
      render();
      const box = document.querySelector('.resell-price'); if (box && !(ui.resellPick && opt)) box.focus();
      return;
    }
    if (el.dataset.resellPrice !== undefined && ui.resellPick) {
      ui.resellPick.price = Math.max(0, Number(el.value) || 0) || null;
      render();
      return;
    }
    if (el.dataset.tradeTick && state.tradeRun) {
      const run = state.tradeRun; const key = el.dataset.tradeTick;
      run.done = el.checked ? [...new Set(run.done.concat(key))] : run.done.filter((k) => k !== key);
      save(); render();
      return;
    }
    // A number typed from the kiosk: kept for the place, logged, and used in the plans.
    if (el.dataset.forsale) {
      const [name, field] = el.dataset.forsale.split('|');
      const locID = planStartID(); if (!locID) return;
      state.tradeStock = state.tradeStock || {};
      const place = state.tradeStock[locID] = { goods: typedAt(locID) };
      const was = stockHere(locID) && stockHere(locID)[name] ? place.goods[name] : { scu: null, price: null };
      const v = el.value === '' ? null : Math.max(0, Math.floor(Number(el.value) || 0));
      const entry = Object.assign({}, was, { [field]: v, at: Date.now() });
      if (entry.scu == null && entry.price == null) delete place.goods[name]; else place.goods[name] = entry;
      if (v != null) state.tradeStockLog = (state.tradeStockLog || []).concat([{ at: Date.now(), locID, place: placeName(locID), name, [field]: v }]).slice(-1000);
      ui.tradeCache = null; save(); render();
      return;
    }
    if (el.dataset.build) {
      const [idText, field] = el.dataset.build.split('|');
      const line = state.tradeBuild.lines.find((l) => l.id === Number(idText)); if (!line) return;
      const v = el.value;
      if (field === 'commodity') {
        const goods = goodsSoldAt(line.buyLocID);
        line.commodity = goods.find((n) => n.toLowerCase() === v.trim().toLowerCase()) || v.trim();
        if (line.commodity) fillLine(line);
      } else if (field === 'buy') {
        const loc = findPlace(v); if (loc) { line.buyLocID = loc.id; const p = priceAt(line.commodity, loc.id, 'buy'); if (p) line.buyPrice = p.buy; }
      } else if (field === 'sell') {
        const loc = findPlace(v);
        if (loc) { line.sellLocID = loc.id; const p = priceAt(line.commodity, loc.id, 'sell'); line.sellPrice = p ? p.sell : 0; }
      } else line[field] = Math.max(0, Math.floor(Number(v) || 0));
      markEdited(); save(); render();
      return;
    }
    if (el.dataset.fillUnits) { ui.fillUnits = ui.fillUnits || {}; ui.fillUnits[el.dataset.fillUnits] = el.value === '' ? null : Math.max(0, Number(el.value) || 0); return; }
    if (el.dataset.moveExtra && ui.moveExtra) {
      if (el.dataset.moveExtra === 'loc') { ui.moveExtra.locID = el.value; render(); } else ui.moveExtra.price = Math.max(0, Number(el.value) || 0);
      return;
    }
    if (el.dataset.got && state.tradeRun) {
      const [key, field] = el.dataset.got.split('|');
      const run = state.tradeRun; run.actual = run.actual || {};
      const a = run.actual[key] = run.actual[key] || {};
      a[field] = el.value === '' ? null : Math.max(0, Number(el.value) || 0);
      save(); render();
      return;
    }
    if (el.id === 'trade-from') {
      // A place typed or picked in the Trade tab's From box.
      const text = el.value.trim();
      const loc = state.locations.find((l) => tradePlaceLabel(l) === text) || state.locations.find((l) => l.name === text) || (text ? (locations.matchLocation(text, state.locations) || {}).location : null);
      state.tradeFromID = loc ? loc.id : '';
      // A place you type wins over the game until the game sees you somewhere new.
      if (loc) state.tradeUseHere = false;
      ui.tradeCache = null;
      save(); render();
      return;
    }
    if (el.dataset.bind) {
      state[el.dataset.bind] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Math.max(0, Number(el.value) || 0) : el.value;
      if (/^telemetry/.test(el.dataset.bind)) startTelemetry();
      save(); render();
    } else if (el.dataset.field && ui.draft) {
      draftRowEdited(el, true);
    } else if (el.dataset.ui) {
      ui[el.dataset.ui] = el.value;
      render();
    } else if (el.dataset.uiCheck) {
      ui[el.dataset.uiCheck] = el.checked;
      render();
    } else if (el.dataset.loadoutShip !== undefined) {
      ui.loadoutShipID = el.value;
      ui.motion = 'tab';
      render();
      // A ship with nothing fetched yet loads straight away; Refresh is still there to update it.
      if (el.value && !state.loadouts[el.value]) actions['loadout-sync']();
    } else if (el.dataset.here) {
      pickHere(el.dataset.here, el.value);
      save(); render();
    } else if (el.dataset.run) {
      const [si, ai] = el.dataset.run.split(':').map(Number);
      state.run.steps[si].actions[ai].done = el.checked;
      syncRunProgress(); save(); render();
    } else if (el.dataset.status) {
      state.contracts.find((c) => c.id === el.dataset.status).status = el.value;
      save(); render();
    } else if (el.dataset.own) {
      const owned = new Set(state.ownedShipIDs);
      el.checked ? owned.add(el.dataset.own) : owned.delete(el.dataset.own);
      state.ownedShipIDs = [...owned];
      save();
      // Redraw so the ship tiles and plans follow the tick, keeping the list where it was scrolled.
      const list = $('#fleet-list'), top = list ? list.scrollTop : 0, y = window.scrollY;
      render();
      const again = $('#fleet-list'); if (again) again.scrollTop = top;
      window.scrollTo(0, y);
    } else if (el.id === 'owned-only') {
      ui.ownedOnly = el.checked;
      $('#fleet-list').innerHTML = fleetRows();
    }
  });

  // "Keep the game focused" stops the window taking the keyboard, so text boxes cannot be typed in.
  // Pressing in a text box lets the window take focus while you type; leaving the box hands it back.
  const typable = (el) => !!el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|reset|range|color|file|image)$/i.test(el.type)));
  document.addEventListener('pointerdown', (event) => {
    if (!state.keepGameFocus || !window.hc || !window.hc.setFocusable) return;
    const el = event.target && event.target.closest ? event.target.closest('input, textarea') : null;
    if (!typable(el)) return;
    ui.typingFocus = true;
    Promise.resolve(window.hc.setFocusable(true)).then(() => el.isConnected && el.focus());
  }, true);
  document.addEventListener('focusout', () => {
    if (!ui.typingFocus) return;
    setTimeout(() => {
      if (typable(document.activeElement)) return; // moved to another box, or the box was redrawn
      ui.typingFocus = false;
      if (state.keepGameFocus && window.hc && window.hc.setFocusable) window.hc.setFocusable(false);
    }, 250);
  }, true);

  document.addEventListener('toggle', (event) => {
    const key = event.target && event.target.dataset && event.target.dataset.fold;
    if (key) { ui[key] = event.target.open; if (event.target.open) event.target.classList.add('enter'); }
  }, true);

  document.addEventListener('input', (event) => {
    if (event.target.dataset && event.target.dataset.field && ui.draft) return draftRowEdited(event.target, false);
    // A fill quantity is kept as you type, without redrawing (a redraw would eat the Add click).
    if (event.target.dataset && event.target.dataset.fillUnits) {
      ui.fillUnits = ui.fillUnits || {}; ui.fillUnits[event.target.dataset.fillUnits] = event.target.value === '' ? null : Math.max(0, Number(event.target.value) || 0);
      return;
    }
    // The Move button turns on as you type a price, without redrawing (a redraw would eat the click).
    if (event.target.dataset && event.target.dataset.moveExtra === 'price' && ui.moveExtra) {
      ui.moveExtra.price = Math.max(0, Number(event.target.value) || 0);
      const btn = document.querySelector('[data-action="trade-move-extra"]'); if (btn) btn.disabled = !(ui.moveExtra.price > 0);
      return;
    }
    if (event.target.classList && event.target.classList.contains('resell-place') && state.tradeRun) {
      const i = Number(event.target.dataset.resellHop);
      const menu = document.getElementById('resell-menu-' + i);
      if (menu) { menu.innerHTML = resellMenu(state.tradeRun, i, event.target.value); menu.classList.add('open'); }
      return;
    }
    if (event.target.id === 'fleet-search') {
      ui.fleetSearch = event.target.value;
      $('#fleet-list').innerHTML = fleetRows(); // keeps the cursor in the search box
    }
  });

  // Cmd/Ctrl+Shift+V anywhere, or a normal paste outside a text box, reads a contract screenshot.
  document.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'v') {
      event.preventDefault();
      readContract('clipboard');
    }
  });
  document.addEventListener('paste', (event) => {
    const tag = (event.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || ui.draft) return;
    const hasImage = [...(event.clipboardData ? event.clipboardData.items : [])].some((item) => item.type.startsWith('image/'));
    if (hasImage) { event.preventDefault(); readContract('clipboard'); }
  });
  $('#draft-dialog').addEventListener('close', () => { ui.draft = null; });

  // ---- Debug report (developer use) -----------------------------------------------------
  // Writes what the app holds and what it shows into checks/reports, so a wrong
  // result can be studied without retyping or screenshots. Reads only; the one
  // thing it changes is which tab is showing, and it puts that back.
  async function debugReport() {
    if (ui.debugBusy) return;
    ui.debugBusy = true;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const wasTab = ui.tab;
    const problems = [];
    try {
      const place = (id) => {
        const st = state.stations.find((s) => s.id === id);
        const loc = st && st.locationID ? state.locations.find((l) => l.id === st.locationID) : null;
        return { id, name: st ? st.name : id || null, matched: !!loc, system: loc ? loc.system : (st && st.system) || '', type: loc ? loc.type : '', externalFreight: st ? externalCargoAt(st) : null };
      };
      const scored = scoreAll();
      const jobs = scored.map(({ contract: c, result: r }) => {
        const twin = duplicateOf(c);
        const rep = repInfo(c);
        return {
          id: c.id, title: c.title, faction: c.faction, status: c.status, needsReview: !!c.needsReview, notes: c.notes,
          credits: c.credits, rewardKnown: c.rewardKnown !== false, rep: rep.rep, repSource: rep.source, missionId: c.missionId || null, endedInGame: c.endedInGame || null, containerSize: c.containerSize, quantity: c.quantity, cargoName: c.cargoName,
          loads: planner.cargoRows(c).map((l) => ({ cargo: l.cargo, qty: l.qty, box: l.box, from: place(l.fromStationID), to: place(l.toStationID) })),
          route: scoring.routeStopIDs(c).map(stationName), distance: r.distance, jumps: r.jumps, quantumMinutes: r.quantumMinutes, noTravelTimeBecause: r.distance == null ? missingDistanceReason(c) : '',
          ship: { name: r.chosen.shipName, score: r.chosen.score, eligible: r.chosen.eligible, reasons: r.chosen.reasons },
          looksLikeSameContractAs: twin ? twin.id : null,
        };
      });
      const started = performance.now();
      const built = buildPlans();
      const planMs = Math.round(performance.now() - started);
      const plans = (built.plans || []).map((p) => (!p.ok ? { ship: p.ship.name, ok: false, reason: p.reason, skipped: p.skipped } : {
        ship: p.ship.name, capacity: p.ship.cargoCapacity, ok: true, contractIDs: p.contractIDs, acceptIDs: p.acceptIDs, credits: p.credits, rep: p.rep,
        distance: p.distance, quantumMinutes: p.quantumMinutes, stopMinutes: p.stopMinutes, minutes: p.minutes, peakLoad: p.peakLoad, fuel: p.fuel,
        steps: p.steps.map((st) => ({ at: stationName(st.stationID), leg: st.leg, holdAfter: st.holdAfter,
          unload: st.unload.map((i) => ({ cargo: p.lines[i].cargo, qty: p.lines[i].qty, contractID: p.lines[i].contractID })),
          load: st.load.map((i) => ({ cargo: p.lines[i].cargo, qty: p.lines[i].qty, contractID: p.lines[i].contractID, for: stationName(p.lines[i].to) })) })),
        skipped: p.skipped,
      }));
      const report = {
        savedAt: new Date().toISOString(),
        note: 'Citizen Ship debug report. Holds your real jobs. Stays in this folder.',
        window: { width: window.innerWidth, height: window.innerHeight, status: ui.status },
        telemetry: api.telemetrySample ? await api.telemetrySample().catch(() => null) : null,
        trackedContract: { now: ui.tracked || null, trail: state.trackedTrail || [] },
        gameLog: { status: ui.log && ui.log.status, path: ui.log && ui.log.path, autoCapture: !!state.autoCapture, liveView: !!state.liveView, accepts: ui.acceptLog || [] },
        settings: { priority: state.priority, planStyle: state.planStyle, selectedShip: state.selectedShipID, considerAllShips: state.considerAllShips, whereIAm: state.currentLocationID === 'auto' ? null : place(state.currentLocationID),
          systemIAmIn: hereSystem(), whereConfirmedAt: state.hereConfirmedAt, askingIfStillHere: hereStale(), minutesExternalStop: state.minutesExternalStop, minutesHangarStop: state.minutesHangarStop, defaultStatus: state.defaultStatus, ground: state.ground, size: state.size, keepGameFocus: !!state.keepGameFocus,
          loadoutShip: ui.loadoutShipID ? (state.ships.find((x) => x.id === ui.loadoutShipID) || {}).name || ui.loadoutShipID : null, tabWhenSaved: wasTab },
        data: { ships: state.ships.length, ownedShips: state.ships.filter((s) => state.ownedShipIDs.includes(s.id)).map((s) => ({ name: s.name, cargoCapacity: s.cargoCapacity, maxContainerSCU: s.maxContainerSCU, quantumSpeed: s.quantumSpeed })),
          locations: state.locations.length, locationsWithPosition: state.locations.filter((l) => typeof l.x === 'number').length, jumps: state.jumps.length, missions: state.missions.length, commodities: state.commodities.length,
          stations: state.stations.length, unmatchedStations: state.stations.filter((s) => !s.locationID).map((s) => s.name), lastSync: state.lastSync, catalogueVersion: state.catalogueVersion },
        jobs,
        plan: { millisecondsToWorkOut: planMs, empty: built.empty || null, startsFrom: built.start ? stationName(built.start) : null, plans },
        run: state.run ? { shipName: state.run.shipName, steps: (state.run.steps || []).length } : null,
      };
      const saved = await api.debugSave(stamp, report);
      if (!saved || !saved.ok) throw new Error((saved && saved.error) || 'could not save');
      // Pictures: each tab from the top, one picture per screenful, eight at most.
      const settle = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 250)));
      // Every tab: Deliveries (jobs, plan or the run), Loadout for the ship picked there, and Settings.
      for (const [tab, label] of [['plan', 'deliveries'], ['trade', 'trade'], ['mining', 'mining'], ['loadout', 'loadout'], ['settings', 'settings']]) {
        ui.tab = tab; render(); window.scrollTo(0, 0); await settle();
        const step = Math.max(200, window.innerHeight - 80);
        for (let n = 1; n <= 8; n++) {
          if (!(await api.debugShot(stamp, label + '-' + n))) problems.push('picture ' + label + '-' + n);
          if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) break;
          window.scrollTo(0, window.scrollY + step); await settle();
        }
      }
      ui.debugBusy = false;
      ui.tab = wasTab; render(); window.scrollTo(0, 0);
      setStatus('Debug report saved in ' + saved.folder + (problems.length ? ' (missing: ' + problems.join(', ') + ')' : ''));
    } catch (error) {
      ui.debugBusy = false;
      ui.tab = wasTab; render();
      setStatus('Debug report failed: ' + ((error && error.message) || error));
    }
  }

  // ---- Start ---------------------------------------------------------------------------

  async function selfTest(info) {
    document.documentElement.classList.add('still'); // pictures are taken of the finished screen, not mid-move
    const shot = async (name) => { await new Promise((r) => setTimeout(r, 300)); await api.selfTestShot(name); };
    if (info.loadoutOnly) {
      // Each saved loadout, top to bottom, one picture per screen.
      for (const id of Object.keys(state.loadouts)) {
        ui.loadoutShipID = id; ui.tab = 'loadout'; render();
        for (let i = 0, y = 0; i < 6 && y < document.body.scrollHeight; i++, y += window.innerHeight - 80) { window.scrollTo(0, y); await shot('L-' + id.slice(0, 6) + '-' + i); }
      }
      ui.tab = 'settings'; render();
      for (let i = 0, y = 0; i < 8 && y < document.body.scrollHeight; i++, y += window.innerHeight - 80) { window.scrollTo(0, y); await shot('T-' + i); }
      await api.selfTestDone();
      return;
    }
    if (info.tradeOnly) {
      if (info.locations) { state.locations = info.locations.locations; state.jumps = info.locations.jumps; }
      if (info.vehicles) applyVehicles(info.vehicles);
      if (info.tradeOnly.ships) { state.ships = info.tradeOnly.ships; state.ownedShipIDs = info.tradeOnly.owned || []; }
      if (info.tradeOnly.amenities) state.amenities = info.tradeOnly.amenities;
      state.trade = info.tradeOnly; ui.tab = 'trade';
      for (const [name, set] of [['A-default', {}], ['B-from-ruin', { from: 'Ruin Station' }], ['C-avoid-lawless', { from: 'Ruin Station', avoid: true }], ['D-small-budget', { budget: 8000 }], ['E-anywhere', { anywhere: true }], ['F-dark', { dark: true }], ['G-here', { from: 'Ruin Station', here: true }]]) {
        state.tradeSystems = { stanton: true, nyx: !set.avoid, pyro: !set.avoid }; state.ground = set.dark ? 'dark' : 'light'; document.documentElement.dataset.ground = state.ground; state.tradeScope = set.anywhere ? 'anywhere' : set.here ? 'here' : 'near'; state.tradeBudget = set.budget || 250000;
        const from = set.from ? state.locations.find((l) => l.name === set.from) : state.locations.find((l) => l.name === 'Port Tressler');
        state.tradeFromID = from ? from.id : ''; ui.tradeCache = null; ui.tradePick = ''; render();
        for (let i = 0, y = 0; i < 4 && y < document.body.scrollHeight; i++, y += window.innerHeight - 80) { window.scrollTo(0, y); await shot('X-' + name + '-' + i); }
        if (ui.tradeCache && ui.tradeCache.items.some((x) => x.id === 'c0')) { ui.tradePick = 'c0'; render(); const t = document.querySelector('.trade-pick'); if (t) window.scrollTo(0, t.offsetTop - 70); await shot('X-' + name + '-chain'); ui.tradePick = ''; }
        window.scrollTo(0, 0);
      }
      // Stock typed in at Port Tressler, a big budget: the hold filled with several goods, then that fill started.
      { const pt = state.locations.find((l) => l.name === 'Port Tressler');
        state.tradeSystems = { stanton: true, nyx: true, pyro: true }; state.tradeScope = 'near'; state.tradeBudget = 1000000; state.tradeFromID = pt ? pt.id : ''; state.tradeUseHere = false;
        ui.tradeCache = null; render(); const sold = goodsSoldAt(state.tradeFromID);
        if (sold.length) { state.tradeStock = { [state.tradeFromID]: { at: Date.now(), goods: { [sold[0]]: 103 } } }; }
        ui.tradeCache = null; ui.tradePick = ''; render(); window.scrollTo(0, 0); await shot('X-I-stock-0');
        const k = ui.tradeCache && ui.tradeCache.items.find((x) => x.kind === 'stack');
        if (k) { ui.tradePick = k.id; render(); const t = document.querySelector('.trade-pick'); if (t) window.scrollTo(0, t.offsetTop - 70); await shot('X-I-stock-fill');
          actions['trade-start'](); window.scrollTo(0, 0); await shot('X-I-stock-run'); state.tradeRun = null; }
        // The plan: the picked run shown as editable lines; then from scratch, a good added by hand,
        // its SCU cut, a suggestion and a chain stop added; another row asks first; then started.
        state.tradeStock = {}; state.tradeBuild = { lines: [] }; ui.tradeCache = null; ui.tradePick = ''; render();
        const scrollToPlan = () => { const t = document.querySelector('.trade-pick'); if (t) window.scrollTo(0, t.offsetTop - 70); };
        scrollToPlan(); await shot('X-J-plan-picked');
        // For sale here: opened, one good typed in as short stock; the plan and Fill the hold follow it.
        { const at = planStartID(); const n = goodsSoldAt(at); ui.forSaleOpen = true;
          if (n.length) { const el = { dataset: { forsale: n[0] + '|scu' }, value: '40' }; state.tradeStock = { [at]: { goods: { [n[0]]: { scu: 40, price: null, at: Date.now() } } } }; }
          ui.tradeCache = null; render(); scrollToPlan(); await shot('X-K-forsale'); ui.forSaleOpen = false; state.tradeStock = {}; ui.tradeCache = null; render(); }
        state.tradeBuild = { lines: [], edited: false, from: 'test' }; actions['build-add'](); const l0 = state.tradeBuild.lines[0]; const g = l0 ? goodsSoldAt(l0.buyLocID) : [];
        if (g.length) { l0.commodity = g[0]; fillLine(l0); l0.units = Math.min(l0.units, 103); }
        render(); scrollToPlan(); await shot('X-J-build-0');
        if (ui.buildSuggest && ui.buildSuggest.length) actions['build-suggest']('0');
        actions['build-chain'](); const l2 = state.tradeBuild.lines[state.tradeBuild.lines.length - 1]; const g2 = goodsSoldAt(l2.buyLocID);
        if (g2.length) { l2.commodity = g2[0]; fillLine(l2); }
        render(); scrollToPlan(); await shot('X-J-build-1');
        const other = ui.tradeCache && ui.tradeCache.items.find((x) => x.id !== ui.tradePick); if (other) { actions['trade-pick'](other.id); scrollToPlan(); await shot('X-J-ask'); actions['plan-keep'](); }
        actions['build-start'](); window.scrollTo(0, 0); await shot('X-J-build-run');
        // With the run going, the next runs start where it ends; the first is added onto the end.
        ui.tradeCache = null; render(); scrollToPlan(); await shot('X-J-next');
        const hopsBefore = state.tradeRun.hops.length; actions['build-start'](); window.scrollTo(0, 0); await shot('X-J-added');
        if (state.tradeRun.hops.length <= hopsBefore) console.log('SELFTEST: + Add did not extend the run');
        state.tradeRun = null; state.tradeBuild = { lines: [] };
        state.tradeBudget = 250000; window.scrollTo(0, 0); }
      // A chain started, its first buy ticked, then ended into the log.
      state.ground = 'dark'; document.documentElement.dataset.ground = 'dark'; state.tradeScope = 'near'; state.tradeSystems = { stanton: true, nyx: true, pyro: true };
      ui.tradeCache = null; render(); ui.tradePick = 'c0'; render(); actions['trade-start']();
      state.tradeRun.done = ['b0']; render(); window.scrollTo(0, 0); await shot('X-H-run-0');
      // A short buy: half the stock, so the room left gets fillers; add the first one.
      { const h0 = state.tradeRun.hops[0]; state.tradeRun.actual = { b0: { units: Math.floor(h0.units / 2), amount: Math.round(h0.cost / 2) } }; render(); await shot('X-H-run-short');
        { const was = state.tradeBudget; state.tradeBudget = 2000000; state.tradeRun.done = ['b0', 's0']; render(); await shot('X-H-run-fill-next'); state.tradeBudget = was; state.tradeRun.done = ['b0']; render(); }
        const add = document.querySelector('[data-action="trade-fill"]'); if (add) { add.click(); await shot('X-H-run-filled');
          const x = state.tradeRun.extras[0]; const other = state.tradeRun.hops.find((h) => h.sell.locID !== x.sell.locID);
          if (other) { actions['trade-alt']('xs' + x.id); ui.moveExtra = { id: x.id, locID: other.sell.locID, price: x.buy.price + 50 }; render(); await shot('X-H-run-move');
            actions['trade-move-extra'](String(x.id)); await shot('X-H-run-moved'); } }
        state.tradeRun.extras = []; state.tradeRun.actual = {}; render(); }
      { const k = state.locations.find((l) => l.name === 'Rayari Kaltag Research Outpost'); if (k) { state.tradeRun.hops[0].sell = Object.assign({}, state.tradeRun.hops[0].sell, { locID: k.id, name: k.name, system: 'stanton' }); render(); await shot('X-H-run-kaltag'); } }
      { const k = state.locations.find((l) => l.name === 'Port Tressler'); if (k) { state.tradeRun.hops[0].sell = Object.assign({}, state.tradeRun.hops[0].sell, { locID: k.id, name: k.name, system: 'stanton' }); render(); await shot('X-H-run-tressler'); } }
      { const was = JSON.stringify(state.tradeRun); ui.tradeAlt = 's0'; render(); await shot('X-H-run-alt');
        const box = document.querySelector('.resell-place');
        if (box) { box.focus(); box.value = 'po'; box.dispatchEvent(new Event('input', { bubbles: true })); await shot('X-H-run-menu');
          const first = document.querySelector('.resell-item:not(.none)'); if (first) { first.click(); await shot('X-H-run-picked'); } }
        const typed = document.querySelector('.resell-place'); if (typed) { typed.focus(); typed.value = 'kaltag'; typed.dispatchEvent(new Event('input', { bubbles: true })); await shot('X-H-run-menu-grey');
          const grey = document.querySelector('.resell-item.none'); if (grey) grey.click(); await shot('X-H-run-typed');
          const pr = document.querySelector('.resell-price'); if (pr) { pr.value = '300'; pr.dispatchEvent(new Event('change', { bubbles: true })); await shot('X-H-run-typed-price'); } }
        const btn = document.querySelector('[data-action="trade-resell"]'); if (btn) { btn.click(); await shot('X-H-run-resold'); }
        state.tradeRun = JSON.parse(was); ui.tradeAlt = ''; render(); }
      { const k = state.locations.find((l) => l.name === 'HDMS-Thedus'); if (k) { state.tradeRun.hops[0].sell = Object.assign({}, state.tradeRun.hops[0].sell, { locID: k.id, name: k.name, system: 'stanton' }); render(); await shot('X-H-run-thedus'); } }
      actions['trade-end'](); window.scrollTo(0, 0); const log = document.querySelector('.trade-runs-tile'); if (log) window.scrollTo(0, document.body.scrollHeight); await shot('X-H-run-log');
      await api.selfTestDone();
      return;
    }
    if (info.planOnly) {
      // The plan as saved, top to bottom, one picture per screen.
      ui.tab = 'plan'; render();
      for (let i = 0, y = 0; i < 12 && y < document.body.scrollHeight; i++, y += window.innerHeight - 80) { window.scrollTo(0, y); await shot('P-' + String(i).padStart(2, '0')); }
      await api.selfTestDone();
      return;
    }
    if (info.vehicles) applyVehicles(info.vehicles);
    if (info.loadouts) {
      state.loadouts = info.loadouts;
      if (Array.isArray(info.weapons)) state.weapons = info.weapons;
      else if (info.weapons) { state.weapons = info.weapons.guns || []; state.missiles = info.weapons.missiles || []; state.components = info.weapons.components || []; state.lasers = info.weapons.lasers || []; state.modules = info.weapons.modules || []; state.ores = info.weapons.ores || []; state.heads = info.weapons.heads || []; state.scrapers = info.weapons.scrapers || []; }
      state.ores = (info.weapons && info.weapons.ores) || [];
      for (const id of Object.keys(info.loadouts).filter((k) => (info.loadouts[k].mining || []).length)) {
        ui.loadoutShipID = id; ui.tab = 'loadout'; state.ore = ''; ui.open.clear(); render(); await shot('M-' + id);
        const laser = () => document.querySelector('.slot .line[data-action]');
        laser().click(); await shot('M-' + id + '-laser-open');
        state.ore = 'Quantainium (Raw)'; render(); await shot('M-' + id + '-quantainium');
        state.ore = 'Borase (Ore)'; render(); const fitB = document.querySelector('.reco button'); if (fitB) fitB.click(); await shot('M-' + id + '-borase-fitted');
        const all = document.querySelector('.fold-btn'); if (all) { all.click(); await shot('M-' + id + '-all-lasers'); }
        ui.open.clear(); render(); const mod = document.querySelector('.slot.sub .line'); if (mod) { mod.click(); const allM = document.querySelector('.fold-btn'); if (allM) allM.click(); const fitM = document.querySelector('.slot.open table .btn.try'); if (fitM) fitM.click(); await shot('M-' + id + '-module'); window.scrollTo(0, document.body.scrollHeight); await shot('M-' + id + '-to-buy'); }
        state.ore = ''; ui.open.clear(); state.builds = {}; window.scrollTo(0, 0);
      }
      for (const id of Object.keys(info.loadouts).filter((k) => (info.loadouts[k].salvage || []).length)) {
        ui.loadoutShipID = id; ui.tab = 'loadout'; ui.open.clear(); render(); await shot('S-' + id); window.scrollTo(0, 420); await shot('S-' + id + '-lower');
        const mods = () => [...document.querySelectorAll('.slot.sub .line')];
        const last = mods().pop(); if (last) { last.click(); const el = document.querySelector('.slot.open'); window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 200); await shot('S-' + id + '-module-open');
          const fitS = document.querySelector('.slot.open .reco button'); if (fitS) { fitS.click(); await shot('S-' + id + '-module-fitted'); }
          const allS = document.querySelector('.slot.open .fold-btn'); if (allS) { allS.click(); await shot('S-' + id + '-all-modules'); } }
        ui.open.clear(); render(); const head = [...document.querySelectorAll('.slot .line[data-action]')].find((l) => /Salvage head/.test(l.textContent)); if (head) { head.click(); const el = document.querySelector('.slot.open'); window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 200); await shot('S-' + id + '-head-open'); }
        ui.open.clear(); state.builds = {}; window.scrollTo(0, 0);
      }
      for (const id of Object.keys(info.loadouts).filter((k) => !(info.loadouts[k].mining || []).length && !(info.loadouts[k].salvage || []).length)) { ui.loadoutShipID = id; ui.tab = 'loadout'; render(); await shot('L-' + id); window.scrollTo(0, 460); await shot('L-' + id + '-lower');
        const lines = () => [...document.querySelectorAll('.slot .line[data-action]')];
        if (lines().length) {
          const hereBefore = state.currentLocationID;
          const at = (name) => { const l = state.locations.find((x) => x.name === name); if (l) pickHere('place', 'loc:' + l.id); return !!l; };
          at('Area18'); render(); window.scrollTo(0, 0); await shot('L-' + id + '-closed');
          lines().forEach((l) => ui.open.add(l.dataset.id)); render(); await shot('L-' + id + '-every-row-open'); ui.open.clear(); render();
          at('Orison'); lines()[0].click(); const fitFirst = document.querySelector('.reco button'); if (fitFirst) { fitFirst.click(); await shot('L-' + id + '-same-price'); document.querySelector('.buy .back').click(); }
          at('Area18'); render(); await shot('L-' + id + '-open-stock');
          const reco = [...document.querySelectorAll('.reco button')]; if (reco[1]) { reco[1].click(); await shot('L-' + id + '-fitted-energy'); }
          const all = document.querySelector('.fold-btn'); if (all) { all.click(); await shot('L-' + id + '-all-that-fit'); document.querySelector('.fold-btn').click(); }
          lines()[0].click();
          if (lines()[1]) { lines()[1].click(); const r2 = document.querySelector('.reco button'); if (r2) r2.click(); await shot('L-' + id + '-missile'); lines()[1].click(); }
          const comp = lines().filter((l) => /\|/.test(l.dataset.id));
          const powerLine = comp.find((l) => /Power plant/.test(l.textContent)); if (powerLine) { ui.open.add(powerLine.dataset.id); render(); const el = document.querySelector('.slot.open'); window.scrollTo(0, el.offsetTop + el.closest('.tile').offsetTop - 200); await shot('L-' + id + '-power-open'); ui.open.clear(); render(); }
          if (comp.length) { window.scrollTo(0, 330); await shot('L-' + id + '-components'); const shieldLine = comp[0].dataset.id; ui.open.add(shieldLine); render(); const fitShield = document.querySelector('.slot.open .reco button'); if (fitShield) fitShield.click(); const iHave = document.querySelector('.slot.open [data-action="build-equip"]'); if (iHave) iHave.click();
            const q = lines().filter((l) => /\|/.test(l.dataset.id)).pop(); ui.open.add(q.dataset.id); render(); const fitQ = [...document.querySelectorAll('.slot.open .reco button')].pop(); if (fitQ) fitQ.click(); const openSlots = document.querySelectorAll('.slot.open'); if (openSlots[0]) window.scrollTo(0, openSlots[0].offsetTop + openSlots[0].closest('.tile').offsetTop - 130); await shot('L-' + id + '-components-open'); window.scrollTo(0, 0); await shot('L-' + id + '-top-after-shield'); ui.open.clear(); render(); }
          state.buyFrom = 'nearest'; render(); window.scrollTo(0, document.body.scrollHeight); await shot('L-' + id + '-to-buy-closest');
          const was = state.ground; state.ground = 'dark'; document.documentElement.dataset.ground = 'dark'; render(); window.scrollTo(0, 0); await shot('L-' + id + '-dark'); state.ground = was; document.documentElement.dataset.ground = was;
          state.buyFrom = 'cheapest'; ui.open.clear(); state.builds = {}; state.currentLocationID = hereBefore; ui.here = { system: '', bodyID: null };
        }
        window.scrollTo(0, 0); }
    }
    if (info.locations) { state.locations = info.locations.locations; state.jumps = info.locations.jumps; rematchStations(); }
    ui.tab = 'plan'; render(); await shot('1-plan');
    if (state.locations.some((l) => l.id === 'P1')) {
      const was = state.currentLocationID;
      pickHere('place', 'body:P1'); render(); await shot('1b-planet');
      pickHere('outpost', 'loc:O1'); render(); await shot('1c-outpost');
      state.currentLocationID = was; render();
    }
    window.scrollTo(0, document.body.scrollHeight); await shot('2-plan-lower'); window.scrollTo(0, 0);
    state.contracts.forEach((c) => { if (c.status !== 'available') c.status = 'completed'; }); actions['demo-add']();
    const routeTile = document.querySelector('.tile.ink'); if (routeTile) { window.scrollTo(0, routeTile.offsetTop - 70); await shot('2b-route'); window.scrollTo(0, 0); }
    ui.tab = 'plan'; render(); { const t = [...document.querySelectorAll('h2.part-title')].find((h) => h.textContent === 'Jobs'); if (t) { t.scrollIntoView(); window.scrollBy(0, -70); } } await shot('3-jobs');
    if (state.contracts[0]) { ui.open.add(state.contracts[0].id); render(); { const t = [...document.querySelectorAll('h2.part-title')].find((h) => h.textContent === 'Jobs'); if (t) { t.scrollIntoView(); window.scrollBy(0, -70); } } await shot('4-jobs-why'); ui.open.clear(); }
    ui.tab = 'settings'; render(); await shot('7-settings');
    { const title = document.querySelector('h2.part-title'); if (title) { title.scrollIntoView(); window.scrollBy(0, -70); await shot('7g-fleet-in-settings'); { const first = document.querySelector('[data-own]'); if (first) first.click(); const pos = () => [...document.querySelectorAll('table.fleet th')].map((th) => Math.round(th.getBoundingClientRect().left)).join(','); const before = pos(); const only = document.getElementById('owned-only'); only.click(); const after = pos(); setStatus('Self-test: fleet columns before ' + before + ' / owned only ' + after); document.querySelector('h2.part-title').scrollIntoView(); window.scrollBy(0, -70); await shot('7i-fleet-owned-only'); document.getElementById('owned-only').click(); const again = document.querySelector('[data-own]'); if (again && !again.checked) again.click(); }
      const box = document.getElementById('fleet-search'); if (box) { box.value = 'huge'; box.dispatchEvent(new Event('input', { bubbles: true })); await shot('7h-fleet-search'); box.value = ''; box.dispatchEvent(new Event('input', { bubbles: true })); } window.scrollTo(0, 0); } }
    window.scrollTo(0, 260); await shot('7a-settings-colours');
    state.colours = { plan: '#1d1a5c', money: '#b7ff3c', lists: '#2f4f4f' }; render(); window.scrollTo(0, 260); await shot('7b-settings-my-colours'); ui.tab = 'plan'; render(); window.scrollTo(0, 0); await shot('7c-plan-my-colours');
    ui.tab = 'plan'; render(); await shot('7d-jobs-my-colours');
    state.colours = {}; ui.tab = 'settings'; render();
    // The picker itself: dragging previews, letting go saves.
    const swatch = document.querySelector('[data-colour="next"]');
    if (swatch) {
      swatch.value = '#3a0d0d'; swatch.dispatchEvent(new Event('input', { bubbles: true }));
      const live = getComputedStyle(document.documentElement).getPropertyValue('--orange').trim();
      swatch.dispatchEvent(new Event('change', { bubbles: true }));
      setStatus('Self-test: picker live = ' + live + ', saved = ' + state.colours.next); await shot('7e-picker');
      const resetOne = document.querySelector('[data-action="colour-reset"][data-id="next"]'); if (resetOne) resetOne.click();
      const afterOne = JSON.stringify(state.colours); state.colours = { next: '#3a0d0d', money: '#111111' }; render();
      const resetAll = document.querySelector('[data-action="colour-reset"]:not([data-id])'); if (resetAll) resetAll.click();
      setStatus('Self-test: reset one = ' + afterOne + ', reset all = ' + JSON.stringify(state.colours) + ', --orange now = "' + getComputedStyle(document.documentElement).getPropertyValue('--orange').trim() + '"'); await shot('7f-reset');
      state.colours = { next: '#3a0d0d', lists: '#2f4f4f', money: '#40105a' };
    }
    if (info.image) { await readContract('selftest'); await shot('8-draft'); closeDraft(); }
    else if (state.contracts[0]) {
      // Opening a job saved by an older version and saving it unchanged must not change the plan.
      const signature = () => { const p = (buildPlans().plans || [])[0]; return p ? JSON.stringify([p.contractIDs, p.steps.map((st) => [st.stationID, st.holdAfter]), p.credits, Math.round(p.distance)]) : 'none'; };
      const before = signature();
      actions.edit(state.contracts[0].id); await shot('8-draft');
      saveDraft();
      setStatus('Self-test: plan unchanged after re-saving an old job = ' + (signature() === before));
      const text = ['TEST Rows Haul', 'PRIMARY OBJECTIVES', 'Collect Waste from TEST Alpha Station.', 'Deliver 0/2 SCU of Waste to TEST Gamm', 'Collect Waste from TEST Beta Station.',
        'Deliver 0/3 SCU of Waste to TEST Gamm', 'Collect Scrap from TEST Alpha Station.', 'Deliver 0/2 SCU of Scrap to Mystery Depot.'];
      const draft = parser.parse(text.map((t, i) => ({ text: t, x: 0.6, y: 0.1 + i * 0.03, w: 0.3, h: 0.02 })));
      tidyDraftLocations(draft); openDraft(draft, { engine: 'self-test text', seconds: 0.1 }); await shot('8b-draft-rows'); closeDraft();
      const mine = state.contracts.length; openDraft(draft, {}); saveDraft(); setStatus('Self-test: saved rows = ' + JSON.stringify((state.contracts[mine] || {}).lines)); ui.tab = 'plan'; render(); await shot('8c-saved');
    }
    ui.tab = 'plan'; actions['run-start']();
    if (state.run) { actions['run-stop']('0'); if (state.run.steps[1]) state.run.steps[1].actions[0].done = true; syncRunProgress(); render(); }
    await shot('9-run');
    if (state.run) { state.run.steps.forEach((st) => st.actions.forEach((a) => { a.done = true; })); syncRunProgress(); render(); }
    await shot('10-run-complete');
    if (Object.keys(state.loadouts).length) { const id = Object.keys(state.loadouts)[0]; ui.loadoutShipID = id; ui.tab = 'loadout'; const slots0 = loadout.slotsOf(state.loadouts[id], { guns: state.weapons, missiles: state.missiles, components: state.components }).slots.filter((x) => x.candidates.length > 1); state.builds[id] = { picks: Object.fromEntries(slots0.slice(0, 3).map((x) => [x.key, x.candidates.find((c) => c.name !== x.item.name).uuid])) }; render(); window.scrollTo(0, document.body.scrollHeight); await shot('11-loadout-my-colours'); state.ground = 'dark'; render(); window.scrollTo(0, document.body.scrollHeight); await shot('12-loadout-my-colours-dark'); }
    await api.selfTestDone();
  }

  async function start() {
    api.onSyncProgress((count) => setStatus('Syncing ships: ' + count + ' so far'));
    const saved = await api.loadState();
    if (saved && typeof saved === 'object') {
      for (const key of Object.keys(state)) if (saved[key] !== undefined && saved[key] !== null || key === 'lastSync') state[key] = saved[key] === undefined ? state[key] : saved[key];
    }
    if (saved && saved.minutesPerStop > 0 && !saved.minutesExternalStop && !saved.minutesHangarStop) {
      state.minutesExternalStop = saved.minutesPerStop;
      state.minutesHangarStop = saved.minutesPerStop;
    }
    if (api.platform) document.documentElement.dataset.platform = api.platform;
    widenBoxSizes(state.ships);
    if (state.locations.length) rematchStations();
    pruneStations();
    render();
    const info = await api.selfTest();
    if (info) return selfTest(info);
    if (api.appVersion) api.appVersion().then((version) => { $('header .role').textContent = version ? 'v' + version : ''; }).catch(() => {});
    if (api.onGameLog) {
      api.onGameLog(onGameLog);
      if (api.onTelemetry && api.hasTelemetry) api.hasTelemetry().then((yes) => { ui.teleAvailable = !!yes; if (!yes) return; api.onTelemetry(onTelemetry); startTelemetry(); if (ui.tab === 'settings') render(); }).catch(() => {});
      if (api.onTrayFocusToggle) api.onTrayFocusToggle(() => { state.keepGameFocus = !state.keepGameFocus; save(); render(); });
      startGameLog().then(() => { if (ui.tab === 'settings') render(); });
      keepFeed();
      setInterval(keepFeed, 20000);
    }
    const stale = !state.lastSync || Date.now() - new Date(state.lastSync).getTime() > DAY_MS;
    if (!state.ships.length || !state.locations.length || !Object.keys(state.amenities || {}).length || !state.missions.length || !state.commodities.length || stale) syncData(true);
  }

  start();
})();
