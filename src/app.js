// The interface. Plain JavaScript, no framework and no build step:
// edit a file, then restart the app (or press Cmd/Ctrl+R in the window).
(function () {
  'use strict';

  const { scoring, catalogue, parser, locations, planner, missions, glyphs, loadout } = window.HC;
  const api = window.hc;

  const STATUSES = ['available', 'accepted', 'traveling', 'docked', 'loading', 'inTransit', 'unloading', 'completed', 'abandoned'];
  const FINISHED = new Set(['completed', 'abandoned']);
  const DAY_MS = 24 * 60 * 60 * 1000;

  // Everything in `state` is saved to disk. `ui` is not.
  const state = {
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
    components: [], // every shield, power plant, cooler and quantum drive (see core/loadout.js componentCatalogue)
    lasers: [], // every mining laser, and below it every mining module (see core/loadout.js miningCatalogue)
    modules: [],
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
    ground: 'light', // 'light' | 'dark'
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
    let station = state.stations.find((s) => s.locationID === loc.id);
    if (!station) {
      const id = state.stations.some((s) => s.id === loc.id) ? 'loc-' + loc.id : loc.id;
      station = { id, name: loc.name, locationID: loc.id, system: loc.system || '', hasExternalCargo: null, riskLevel: 0, notes: '' };
      state.stations.push(station);
    }
    return station.id;
  }

  // Finds a station by name, or adds one with unverified capabilities.
  // Finds or creates the station for a location name. When the name matches a
  // real location from the wiki API the station is tied to it (locationID),
  // which is what makes a quantum distance possible.
  function stationIDForName(name) {
    const raw = locations.cleanName(name);
    if (!raw) return 'unknown';
    const match = locations.matchLocation(raw, state.locations);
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
        if (match) {
          station.locationID = match.location.id;
          station.name = match.location.name;
          station.system = match.location.system || '';
          station.notes = '';
        }
      }
      const twin = state.stations.find(
        (other) => other !== station && ((station.locationID && other.locationID === station.locationID) || other.name.toLowerCase() === station.name.toLowerCase())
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
      result = from.locationID === to.locationID ? { distance: 0, jumps: 0 } : locations.distanceBetween(from.locationID, to.locationID, state.locations, state.jumps);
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
    return stationAmenities(station).includes('Loading Dock') ? true : null;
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
    return lines.map((l) => ({ cargo: l.cargo || '?', quantity: l.qty, from: stationName(l.fromStationID), to: stationName(l.toStationID) }));
  }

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
        return { type: a.type, contractID: line.contractID, cargo: line.cargo, qty: line.qty, to: stationName(line.to), done: false };
      }),
    }));
    for (const id of plan.acceptIDs) state.contracts.find((c) => c.id === id).status = 'accepted';
    state.run = { shipName: plan.ship.name, startedAt: new Date().toISOString(), contractIDs: plan.contractIDs.slice(), steps };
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
        '<label class="check' + (a.done ? ' done' : '') + '"><input type="checkbox" data-run="' + si + ':' + ai + '"' + (a.done ? ' checked' : '') + '>' +
        '<span class="verb">' + (a.type === 'unload' ? 'Unload' : 'Load') + '</span><span>' + esc(fmt(a.qty)) + ' SCU ' + esc(a.cargo) +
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
        '<div class="tile red span-3 on-colour"><div class="row"><div class="label">Stop ' + (nextIndex + 1) + ' of ' + run.steps.length + ', ' + where(step) + '</div>' +
        '<button class="btn small push" data-action="run-stop" data-id="' + nextIndex + '">Tick all</button></div>' +
        '<p class="headline" style="margin:18px 0 14px">' + esc(step.stationName) + '</p>' + checks(step, nextIndex) + '</div>';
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
    if (loc) confirmHere();
  }

  // ---- Plan: what to take, in which ship, in what order --------------------------------

  function viewPlan() {
    if (state.run) return viewRun();

    const shipOptions = [['auto', 'Compare my ships']].concat(activeShips().slice(0, 400).map((s) => [s.id, s.name]));
    const controls =
      '<div class="filters">' +
      '<label>Priority<select data-bind="priority">' + options(scoring.PRIORITIES.map((p) => [p, p]), state.priority) + '</select></label>' +
      '<label>Ship<select data-bind="selectedShipID">' + options(shipOptions, state.selectedShipID) + '</select></label>' +
      herePicker() +
      '</div>' +
      '<details class="more"' + (ui.tuneOpen ? ' open' : '') + ' data-fold="tuneOpen"><summary>Tune</summary><div class="filters" style="margin-top:8px">' +
      '<label>How picky<select data-bind="planStyle">' +
      options([['best', 'Only the best rate'], ['balanced', 'Balanced'], ['everything', 'Everything that fits']], state.planStyle) + '</select></label>' +
      '<label>My minutes at an external elevator<input type="number" min="0" max="120" data-bind="minutesExternalStop" value="' + esc(state.minutesExternalStop) + '"></label>' +
      '<label>My minutes at a hangar stop<input type="number" min="0" max="120" data-bind="minutesHangarStop" value="' + esc(state.minutesHangarStop) + '"></label>' +
      '</div><p class="muted small" style="max-width:70ch">Offers are jobs marked "available". Anything else counts as already accepted and is always included. ' +
      'Time is quantum travel plus your own stop times. Leave both at 0 to count travel only.</p></details>';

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
      return controls + stillHere + '<div class="tile outline"><div class="empty"><strong>Nothing to plan yet</strong>' + esc(built.empty) + '</div></div>';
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
    const styleOf = glyphs.distinctStyles(best.lines.map((l) => l.cargo));
    const boxOf = (line) => { const c = byID.get(line.contractID); return line.box || (c ? c.containerSize : null); };
    const block = (line, widthPercent) => {
      const split = glyphs.boxes(line.qty, boxOf(line));
      const title = fmt(line.qty) + ' SCU ' + line.cargo + (split ? ', ' + split.count + (split.count === 1 ? ' box of ' : ' boxes of ') + boxOf(line) + ' SCU' : ', box size not known');
      const open = '<span class="cargo-block" title="' + esc(title) + '" style="width:' + widthPercent + '%;--c:' + styleOf(line.cargo).colour + '">';
      if (!split) return open + '<i></i></span>';
      // Too many boxes to draw one by one: fine stripes instead.
      if (split.count > 96) return open.replace('class="cargo-block"', 'class="cargo-block fine"').replace('">', ';--box:' + split.percent + '%">') + '</span>';
      return open + '<i></i>'.repeat(split.count) + '</span>';
    };
    const hold = glyphs.holdRows(best);
    const widest = Math.max(1, ...hold.map((row) => row.total));
    // One load as a row of aligned cells: colour, SCU, cargo, box size and,
    // when loading for more than one place, where it is going.
    const lineText = (i, loading) => {
      const line = best.lines[i];
      return '<span class="swatch" style="background:' + styleOf(line.cargo).colour + '"></span>' +
        '<span class="num">' + esc(fmt(line.qty)) + ' SCU</span><span>' + esc(line.cargo) + '</span>' +
        '<span class="muted">' + (boxOf(line) ? esc(boxOf(line)) + ' SCU boxes' : '') + '</span>' +
        '<span class="muted">' + (loading && destinations.length > 1 ? 'for ' + esc(stationName(line.to)) : '') + '</span>';
    };
    const moveList = (indexes, loading) => (indexes.length ? '<div class="lines">' + indexes.map((i) => lineText(i, loading)).join('') + '</div>' : none);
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
    const none = '<span class="muted">nothing</span>';
    const stops = best.steps.map((step, index) =>
      '<div class="stop"><div class="n">' + (index + 1) + '</div>' +
      '<div class="where"><div class="name">' + esc(stationName(step.stationID)) + '</div>' +
      '<div>' + (step.leg > 0 ? esc(scoring.formatDistance(step.leg)) + ', ' : '') + esc(stopKind(step.stationID)) + '</div>' +
      '<div>' + fmt(step.holdAfter) + ' SCU aboard</div></div>' +
      '<div class="manifest">' +
      '<div class="strip" role="img" aria-label="Hold after this stop: ' + fmt(step.holdAfter) + ' SCU">' +
      (hold[index].segments.length ? hold[index].segments.map((seg) => block(seg, (seg.qty / widest) * 100)).join('') : '<span class="empty-hold">Hold empty</span>') + '</div>' +
      '<div class="moves"><div><div class="col-label">Unload</div>' + moveList(step.unload, false) + '</div>' +
      '<div><div class="col-label">Load</div>' + moveList(step.load, true) + '</div></div>' +
      '</div></div>'
    ).join('');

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

    const headline = best.acceptIDs.length ? 'Take ' + best.acceptIDs.length + ' of ' + offerCount + ' offers' : kept.length === 1 ? 'Fly your accepted job' : 'Fly your ' + kept.length + ' accepted jobs';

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
      stat('', 'Fullest the hold gets', fmt(best.peakLoad) + '<small>of ' + fmt(best.ship.cargoCapacity) + ' SCU</small>', '',
        '<div class="bar"><div style="width:' + Math.min(100, Math.round((best.peakLoad / Math.max(1, best.ship.cargoCapacity)) * 100)) + '%"></div></div>') +
      '<div class="tile ink span-4"><div class="row"><h2>Route</h2><span class="muted small push">Hold after each stop. One bar is one box. The widest row is ' + fmt(widest) + ' of ' + fmt(best.ship.cargoCapacity) + ' SCU.</span></div>' + mixups.map((m) => '<div class="warn">' + esc(m) + '</div>').join('') + '<div class="stops">' + stops + '</div>' +
      '</div>' +
      '<div class="tile fog span-2 on-colour"><h2>' + (best.acceptIDs.length ? 'Take these' : 'Your jobs') + '</h2><ul class="list">' +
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
    if (!scored.length) return jobs.bar + jobs.body; // nothing to plan until there is a job
    return jobs.bar + viewPlan() + '<h2 class="part-title">Jobs</h2>' + jobs.body;
  }

  function viewJobs(scored, parts) {
    const together = (top, body) => (parts ? { bar: top, body } : top + body);
    const bar =
      '<div class="row" style="margin-bottom:10px"><button class="btn light" data-action="paste">Paste screenshot</button>' +
      '<button class="btn" data-action="open-image">Open images</button><button class="btn" data-action="new-contract">Manual</button>' +
      (scored.length ? '<button class="btn quiet push" data-action="clear-contracts">Clear all</button>' : '') + '</div>';
    if (!scored.length) {
      return together(bar, '<div class="tile outline"><div class="empty"><strong>No jobs yet</strong>Open a contract in the game, copy a screenshot of it, then choose Paste screenshot. Several saved images can be opened at once.</div></div>');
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
        const colour = finished ? 'outline done' : mine ? 'fog on-colour' : '';
        let html =
          '<div class="tile job ' + colour + '"><div><div class="route">' + routeHTML(scoring.routeStopIDs(c)) + '</div>' +
          '<div class="small"><span class="muted">' + esc([c.title, c.faction].filter(Boolean).join(', ')) + '</span>' +
          (c.status === 'available' ? '<span class="chip lilac">Offer</span>' : '') + (pickupIsHere(c) ? '<span class="chip green">Pick up here</span>' : '') +
          (c.needsReview ? '<span class="chip red">Check fields</span>' : '') + '</div></div>' +
          '<div class="money"><div class="numeral">' + (c.rewardKnown === false ? '?' : short(c.credits)) + '<small>aUEC</small></div></div>' +
          '<div class="facts"><span><b>' + fmt(c.quantity) + ' SCU</b> ' + (cargo.length ? cargo.length + ' loads, ' + (cargoKinds === 1 ? esc(cargo[0].cargo) : cargoKinds + ' cargo types') : esc(c.cargoName)) + (c.containerSize ? ', ' + esc(c.containerSize) + ' SCU boxes' : '') + '</span>' +
          (rep.source === 'none' ? '<span>Rep unknown</span>' : '<span><b>+' + short(rep.rep) + '</b> rep</span>') +
          '<span>' + (quantum ? '<b>' + esc(quantum) + '</b>' : 'Travel time unknown') + '</span>' +
          '<span>' + esc(r.chosen.shipName) + '</span></div>' +
          '<div class="tools"><select aria-label="Status" data-status="' + esc(c.id) + '">' + options(STATUSES.map((st) => [st, st]), c.status) + '</select>' +
          '<button class="btn small quiet" data-action="toggle" data-id="' + esc(c.id) + '">' + (open ? 'Hide detail' : 'Why this ship') + '</button>' +
          '<button class="btn small quiet" data-action="edit" data-id="' + esc(c.id) + '">Edit</button>' +
          '<button class="btn small quiet" data-action="remove" data-id="' + esc(c.id) + '">Remove</button></div>';
        if (cargo.length) {
          const sameRoute = cargo.every((l) => l.from === cargo[0].from && l.to === cargo[0].to);
          html += '<div class="chips full">' + cargo.map((l) => '<span class="chip' + (mine ? ' ink' : '') + '">' + (l.quantity == null ? '?' : fmt(l.quantity)) + ' ' + esc(l.cargo) + (sameRoute ? '' : ' to ' + esc(l.to || '?')) + '</span>').join('') + '</div>';
        }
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
            (s.benchmarkSeconds ? ', ' + fmt(s.benchmarkSeconds) + ' s benchmark jump' : ''))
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
    const saved = (s) => (state.loadouts[s.id] ? ' (saved)' : '');
    const mine = state.ships.filter((s) => owned.has(s.id));
    const rest = state.ships.filter((s) => !owned.has(s.id));
    const group = (label, ships) => (ships.length ? '<optgroup label="' + label + '">' + ships.map((s) =>
      '<option value="' + esc(s.id) + '"' + (s.id === ui.loadoutShipID ? ' selected' : '') + '>' + esc(s.name) + saved(s) + '</option>').join('') + '</optgroup>' : '');
    // A saved loadout whose ship is no longer in the catalogue is still offered.
    const orphans = Object.keys(state.loadouts).filter((id) => !state.ships.some((s) => s.id === id));
    return '<option value="">Choose a ship</option>' + group('My ships', mine) + group('All ships', rest) +
      orphans.map((id) => '<option value="' + esc(id) + '"' + (id === ui.loadoutShipID ? ' selected' : '') + '>' + esc(state.loadouts[id].shipName || id) + ' (saved)</option>').join('');
  }

  // ---- The build: what is in each slot. Stock unless you fit something else. ---------

  const ammoText = (g) => (g.rounds != null ? fmt(g.rounds) + ' rounds' : g.capacitor && g.capacitor.shots != null ? 'None needed' : 'not known');
  const SIGNAL_SHORT = { Electromagnetic: 'Electromagnetic', Infrared: 'Heat', CrossSection: 'Cross-section' };
  const sizeText = (slot) => (slot && slot.maxSize != null ? (slot.minSize === slot.maxSize ? 'S' + slot.maxSize : 'S' + slot.minSize + '-' + slot.maxSize) : 'S?');
  const cols = (widths) => '<colgroup>' + widths.map((w) => '<col style="width:' + w + '%">').join('') + '</colgroup>';
  const versus = (now, next) => (now > 0 && Math.abs(next - now) >= 0.5 ? (next > now ? 'Up ' : 'Down ') + Math.abs(Math.round(((next - now) / now) * 100)) + '% from stock' : 'Stock');

  // A build saved by the earlier goal-based version (it has a goal) starts again at stock.
  // picks: the part you chose for a slot. equipped: the picks you have confirmed are bought and fitted.
  const buildFor = (shipID) => { const saved = state.builds[shipID]; const ok = saved && saved.goal === undefined; return { picks: (ok && saved.picks) || {}, equipped: (ok && saved.equipped) || {} }; };
  // The location id of where you are, when it has a starmap position.
  function hereLocationID() {
    if (!hereKnown()) return null;
    const station = state.stations.find((st) => st.id === state.currentLocationID);
    return station ? station.locationID : null;
  }
  // "You are here", "228 km", "24 Gm" or "1 jump away".
  const whereText = (v, hereID) => (v.placeID && v.placeID === hereID ? 'You are here' : v.distance == null ? '' : v.jumps ? plural(v.jumps, 'jump') + ' away' : v.distance < 1e8 ? fmt(v.distance / 1000) + ' km' : scoring.formatDistance(v.distance));

  // Everything the Loadout tab needs about the build, worked out once per draw.
  // Every slot holds its stock part unless you have fitted another one.
  function buildContext(lo) {
    const ctx = { ready: false, needsRefresh: false, rowsByKey: new Map() };
    if (!state.weapons.length || !lo || !lo.known) return ctx;
    const hereID = hereLocationID();
    const parts = { guns: state.weapons, missiles: state.missiles, components: state.components, lasers: state.lasers, modules: state.modules, heads: state.heads, scrapers: state.scrapers };
    const distanceTo = hereID ? (placeID) => locations.distanceBetween(hereID, placeID, state.locations, state.jumps) : null;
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
      '<span class="what' + (o.quiet ? ' muted' : '') + '"' + (o.openKey ? ' data-m="w:' + esc(o.openKey) + '"' : '') + '>' + o.what + (o.state === 'equipped' ? '<span class="mark done">Equipped</span>' : o.state === 'planned' ? '<span class="mark mine">Planned</span>' : o.state === 'stock' ? '<span class="mark stock">Stock</span>' : '') + (o.note ? '<span class="mark quiet">' + o.note + '</span>' : '') + '</span>' +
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
      return slotShell({ openKey: 'part:' + m.id, size, type: 'Gun', who: WHO_FIRES(m.operators), quiet: !chosen, what: chosen ? emptyRow.count + ' × ' + esc(chosen.name) : 'Empty', state: chosen ? (emptyRow.owned ? 'equipped' : 'planned') : '',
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
    return slotShell({ openKey: 'part:' + m.id, size: sizeText(held), type: isGun ? 'Gun' : 'Missile', what: n + ' × ' + esc(part ? part.name : first.name) + (others.length ? ' + ' + esc(others.join(' + ')) : ''), who: WHO_FIRES(m.operators), state: row && row.choice ? (row.owned ? 'equipped' : 'planned') : 'stock',
      note: row && !row.open ? 'Locked' : '', figure: hasFigures(kind, part) ? spec.figure(part, n) : fallback,
      detail: () => slotDetail({ kind, row, part, stockPart, count: n, where: mountLine, missing: isMissile && !state.missiles.length }, ctx) });
  }

  // A shield, power plant, cooler or quantum drive.
  function componentLine(row) {
    const spec = KIND_SPEC[row.kind];
    const part = row.choice || row.fitted;
    return slotShell({ openKey: 'part:' + row.key, size: sizeText(row.slot), type: spec.title, quiet: !part, what: (row.count > 1 ? row.count + ' × ' : '') + esc(part ? part.name : row.fittedName), state: row.choice ? (row.owned ? 'equipped' : 'planned') : row.item.empty ? '' : 'stock',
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
      what: (row.count > 1 ? row.count + ' × ' : '') + esc(name), state: row.choice ? (row.owned ? 'equipped' : 'planned') : row.item.empty ? '' : 'stock',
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
      state: row.choice ? (row.owned ? 'equipped' : 'planned') : row.item.empty ? '' : 'stock', note: !row.open ? 'Locked' : '',
      figure: hasFigures(row.kind, part) ? spec.figure(part, row.count) + (!isModule && row.choice && hasFigures('laser', row.fitted) && row.fitted.mining.power !== part.mining.power ? ' <span class="was">was ' + fmt(row.fitted.mining.power) + '</span>' : '') : '',
      detail: () => slotDetail({ kind: row.kind, row, part, stockPart: row.fitted, count: row.count, where: isModule ? (part ? 'Mining module' : 'Nothing fitted') : 'Mining laser' }, buildCtx) });
  }

  // The opened slot: the part's figures, the recommended part, where to buy, and every part that fits.
  function slotDetail(d, ctx) {
    const { kind, row, part, stockPart, count } = d;
    const spec = KIND_SPEC[kind];
    const about = (hasFigures(kind, part) ? '<div class="facts-row">' + spec.facts(part) + '</div>' : '') +
      '<p class="muted small about">' + esc((hasFigures(kind, part) ? spec.about(part) : []).filter(Boolean).concat(d.where || []).join(', ')) + '.</p>';
    if (!ctx.ready || !row) return about + '<p class="muted small">Press Refresh to see what else fits.</p>';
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
      // One rule each. With an ore chosen, the first row follows the rule that suits that ore.
      const ore = state.ores.find((o) => o.name === state.ore) || null;
      const put = (rule, label) => {
        const pick = loadout.laserChoice(row, rule);
        const target = pick || stockPart;
        if (!target || !hasFigures(kind, target)) return;
        const same = recos.find((x) => x.part.uuid === target.uuid);
        if (same) { if (!same.label.includes(label)) same.label += ', ' + label.toLowerCase(); return; }
        recos.push({ part: target, label, stock: !pick });
      };
      if (ore) { const rule = loadout.oreRule(ore, state.ores); put(rule, 'For ' + esc(oreLabel(ore.name))); }
      put('power', 'Most power');
      put('control', 'Easiest to control');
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
    } else if (kind !== 'module' && kind !== 'head') {
      add('sustained', 'Recommended');
      if (kind === 'gun') { add('energy', 'Best energy gun'); add('ballistic', 'Best ballistic gun'); }
    }
    const recoHTML = recos.map((x) => '<div class="reco"><span class="col-label">' + x.label + '</span>' +
      (isInstalled(x.part) ? '<span class="fitted">' + esc(x.part.name) + (row.choice && !row.owned ? ' is planned' : ' is fitted') + '</span>' : '<button class="btn small-btn fit"' + fit(x.stock ? '' : x.part.uuid) + '>Fit ' + esc(x.part.name) + '</button>') +
      '<span class="muted small">' + spec.does(x.part) + (x.part.price && !x.stock ? ', from ' + short(x.part.price.price) : '') + weaker(x) + '</span></div>').join('') +
      // The same on the main figure, dearer, with something extra: said in full so the choice is yours.
      (() => {
        const alt = recos.length && KIND_SPEC[kind].title && !['laser', 'module', 'head', 'scraper'].includes(kind) ? loadout.alternativeFor(row, recos[0].part) : null;
        if (!alt) return '';
        const sturdier = alt.sturdier;
        return '<div class="reco"><span class="col-label">' + (sturdier ? 'Same, but sturdier' : 'Same, but harder to detect') + '</span>' +
          (isInstalled(alt.part) ? '<span class="fitted">' + esc(alt.part.name) + (row.choice && !row.owned ? ' is planned' : ' is fitted') + '</span>' : '<button class="btn small-btn back"' + fit(isStock(alt.part) ? '' : alt.part.uuid) + '>Fit ' + esc(alt.part.name) + '</button>') +
          '<span class="muted small">' + (alt.part.grade ? 'Grade ' + esc(alt.part.grade) + '. ' : '') + alt.why.map(esc).join('. ') + '.' + (alt.extra > 0 ? ' ' + short(alt.extra) + ' more.' : '') + '</span></div>';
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
        '<div class="row" style="gap:8px;margin-top:6px"><button class="btn small-btn fit" data-action="build-equip" data-id="' + esc(row.key) + '">I have fitted it</button><button class="btn small-btn back"' + fit('') + '>' + putBack + '</button></div></div>';
    }

    // Everything that fits, one level further down.
    const allKey = 'all:' + row.key;
    const allOpen = ui.open.has(allKey);
    let all = '<button class="btn quiet fold-btn" data-action="toggle" data-id="' + esc(allKey) + '">' + (allOpen ? '&minus;' : '+') + ' All ' + listed.length + ' ' + spec.plural + ' that fit</button>';
    if (allOpen) {
      const body = listed.map((p) => '<tr' + (isInstalled(p) ? ' class="on"' : '') + '><td><div class="clip">' + esc(p.name) + (isStock(p) ? ' <span class="muted">(stock)</span>' : '') + '</div></td>' + spec.cells(p) +
        '<td class="num">' + (p.price ? short(p.price.price) : '-') + '</td><td class="num">' + (isInstalled(p) ? '<span class="muted small">Fitted</span>' : '<button class="btn try"' + fit(isStock(p) ? '' : p.uuid) + '>Fit</button>') + '</td></tr>').join('');
      all += '<div class="scroll-x' + (ui.motion === allKey ? ' enter' : '') + '"><table class="parts">' + cols(spec.widths) + '<thead><tr>' + spec.head + '<th class="num">From</th><th></th></tr></thead><tbody>' + body + '</tbody></table></div>';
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

  function viewLoadout() {
    const ship = state.ships.find((s) => s.id === ui.loadoutShipID);
    const lo = ui.loadoutShipID ? state.loadouts[ui.loadoutShipID] : null;
    const name = (ship && ship.name) || (lo && lo.shipName) || '';
    const controls =
      '<div class="filters steady"><label>Ship<select data-loadout-ship>' + loadoutShips() + '</select></label>' +
      '<button class="btn light" data-action="loadout-sync"' + (!ui.loadoutShipID || ui.loadoutBusy ? ' disabled' : '') + '>' + (ui.loadoutBusy ? 'Getting it' : lo ? 'Refresh' : 'Get loadout') + '</button>' +
      (lo && lo.known ? herePicker() : '') + '</div>';
    if (!ui.loadoutShipID) {
      return controls + '<div class="tile outline"><div class="empty"><strong>Choose a ship</strong>See what is in every weapon slot, what else fits and where to buy it.' +
        (state.ships.length ? '' : ' Sync in Settings first to get the list of ships.') + '</div></div>';
    }
    if (!lo) return controls + '<div class="tile outline"><div class="empty"><strong>Nothing saved for the ' + esc(name) + ' yet.</strong>Press Get loadout.</div></div>';
    if (!lo.known) return controls + '<div class="tile outline"><div class="empty"><strong>No weapon data for this ship.</strong></div></div>';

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
      const ore = state.ores.find((o) => o.name === state.ore) || null;
      const picker = state.ores.length ? '<label class="push ore">Mining for<select data-bind="ore">' + options([['', 'Anything']].concat(state.ores.map((o) => [o.name, oreLabel(o.name)])), ore ? ore.name : '') + '</select></label>' : '';
      // The ore in plain words, from the wiki's two figures for it.
      const rule = ore ? loadout.oreRule(ore, state.ores) : '';
      const oreLine = ore ? '<p class="muted small" style="margin:8px 0 0">' + esc(oreLabel(ore.name)) + ': ' +
        (rule === 'control' ? 'unstable rock, so a steady laser helps most.' : rule === 'soften' ? 'hard rock, so a laser that softens it helps most.' : 'soft, steady rock, so raw power helps most.') +
        (ore.systems.length ? ' Found in ' + esc(ore.systems.join(', ')) + '.' : '') + '</p>' : '';
      const body = !ctx.ready || !state.lasers.length ? '<p class="muted small" style="margin:10px 0 0">Press Refresh to see mining parts.</p>' : '<div class="slots">' + rows.map(miningLine).join('') + '</div>';
      return '<div class="tile ink span-4"><div class="row"><h2>' + esc(name) + ' mining</h2>' + picker + '</div>' + oreLine + body + '</div>';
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
      '<div class="bento">' +
      (showWeapons ?
      stat('ink', 'Guns, sustained per second', hasWeapons ? fmt(next.sustained) : '-', hasWeapons ? versus(now.sustained, next.sustained) : '') +
      stat('ink', 'Guns, burst per second', hasWeapons ? fmt(next.burst) : '-', hasWeapons ? versus(now.burst, next.burst) : '') +
      stat('ink', 'Guns, per volley', hasWeapons && next.alpha ? fmt(next.alpha) : '-', hasWeapons && next.alpha ? versus(now.alpha, next.alpha) : '') +
      stat('ink', 'Missiles, all fired', next.missiles ? short(next.missiles) : '-', next.missiles ? versus(now.missiles, next.missiles) : '') +
      '<div class="tile ink span-4"><div class="row"><h2>' + esc(name) + ' weapons</h2><span class="muted small push">Click a line for more.</span></div>' +
      (weaponLines ? '<div class="slots">' + weaponLines + '</div>' : '<p class="muted small" style="margin:10px 0 0">No weapons listed.</p>') + '</div>' : '') +
      miningHTML +
      salvageHTML +
      compTiles +
      '<div class="tile ink span-4"><div class="row"><h2>' + esc(name) + ' components</h2></div>' + componentsHTML + '</div>' +
      shoppingHTML(ctx) +
      '<div class="tile outline span-4"><details class="fold"><summary>Notes and what the words mean</summary><ul class="reasons" style="max-width:86ch">' +
      '<li><b>Pilot, Gunner, Crew:</b> who fires a weapon. A gunner sits in the turret; crew fire it from a station.</li>' +
      '<li><b>Stock, Planned and Equipped:</b> Stock is the part the ship is sold with. A part you choose is Planned and goes on the shopping list. Press "I have fitted it" once it is on the ship and it becomes Equipped, is saved, and leaves the list.</li>' +
      '<li><b>Not checked:</b> whether the ship can power and cool the parts you fit.</li>' +
      '<li><b>Not covered yet:</b> racks, mounts, turrets, torpedoes, radar, life support, jump modules and tools.</li>' +
      '<li><b>What fits:</b> a part is offered when the slot is open and untagged, the part is not made for one ship, and its size and kind match.</li>' +
      '<li><b>Same, but sturdier or harder to detect:</b> a dearer part that matches the recommended one on its main number and beats it on its own hit points, the distortion it takes, or how hard it is to detect.</li>' +
      '<li><b>Recommended:</b> the part that does the most of one thing. Gun: sustained damage. Missile: damage. Shield: health, then how fast it regains. Power plant: power. Cooler: cooling. Quantum drive: speed. Between equals, the cheaper one. Distortion guns are left out, and what a missile homes on is not weighed.</li>' +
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
    applyColours(state.colours);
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
      '<span class="muted small">The only thing that needs internet.</span></div></div>' +
      '<div class="tile"><h2>Backup</h2><p class="muted small">Save your jobs, stations and ship ticks to a file, or load one.</p>' +
      '<div class="row"><button class="btn" data-action="export">Export</button><button class="btn" data-action="import">Import</button></div></div>' +
      '<div class="tile"><h2>Start over</h2><p class="muted small">Clearing keeps your synced ships and ticks.</p>' +
      '<div class="row"><button class="btn" data-action="clear-contracts">Clear jobs</button><button class="btn" data-action="clear-all">Clear jobs and stations</button></div></div>' +
      '<div class="tile span-4"><h2>Appearance</h2><div class="filters" style="margin:12px 0 0"><label>Ground<select data-bind="ground">' + options([['light', 'Light'], ['dark', 'Dark']], state.ground) + '</select></label></div>' +
      '<h3 class="group on-plain">Colours</h3><div class="colours">' + COLOUR_ROLES.map((role) => {
        const mine = isHex(state.colours[role.id]);
        // The Reset button sits outside the label: inside it, a click would also reopen the picker and save the old colour back.
        return '<div class="colour"><label><input type="color" data-colour="' + role.id + '" value="' + (mine ? state.colours[role.id] : role.normal) + '"><span>' + role.label + '</span></label>' +
          (mine ? '<button class="btn quiet" data-action="colour-reset" data-id="' + role.id + '">Reset</button>' : '') + '</div>';
      }).join('') + '</div>' +
      (Object.keys(state.colours).length ? '<div class="row" style="margin-top:12px"><button class="btn small-btn" data-action="colour-reset">Reset all colours</button></div>' : '') + '</div>' +
      '<div class="tile span-4"><h2>Demo job</h2><p class="muted small" style="max-width:70ch">Adds one made-up accepted job that uses every part of the hold picture: seven cargo types, each box size from 1 to 32 SCU, one load with no box size, two pick ups and two drop offs. It uses real stations from your synced list so it can be planned.</p>' +
      '<div class="row"><button class="btn" data-action="demo-add">Add the demo job</button><button class="btn" data-action="demo-remove">Remove it</button></div></div>' +
      (ui.debugAvailable ? '<div class="tile span-4"><h2>Debug report</h2><p class="muted small" style="max-width:70ch">Saves your jobs, the plan as worked out, your settings and pictures of the Jobs and Plan tabs into the checks/reports folder in the project. Nothing is sent anywhere. The window flicks through the tabs for a few seconds while it works.</p>' +
        '<div class="row"><button class="btn" data-action="debug-report"' + (ui.debugBusy ? ' disabled' : '') + '>' + (ui.debugBusy ? 'Saving' : 'Save debug report') + '</button></div></div>' : '') +
      '</div>' +
      '<h2 class="part-title">Fleet</h2>' + viewFleet() +
      '<div class="tile outline" style="margin-top:3px"><p class="muted small" style="margin:0">Ship, location and mission data from api.star-citizen.wiki. Unofficial fan project, not affiliated with Cloud Imperium Games.</p></div>'
    );
  }

  function render() {
    applyAppearance();
    distanceCache = new Map();
    const scored = scoreAll();
    const tabs = [['plan', 'Deliveries'], ['loadout', 'Loadout'], ['settings', 'Settings']];
    if (!tabs.some(([id]) => id === ui.tab)) ui.tab = 'plan';
    $('#tabs').innerHTML = tabs.map(([id, label]) => '<button data-action="tab" data-id="' + id + '" data-label="' + label + '" class="' + (ui.tab === id ? 'on' : '') + '">' + label + '</button>').join('');
    const views = { plan: viewDeliveries, loadout: viewLoadout, settings: viewSettings };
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
    showStatus();
  }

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
      : status === 'guess' ? '<span class="warn">Matched from "' + esc(was) + '". Check it.</span>'
      : status === 'unknown' ? '<span class="warn">' + (was ? 'Read as "' + esc(was) + '", which is not a known location. ' : '') + 'Choose the right one.</span>' : '';

  // Every known stop as <option>s, grouped by system and then by planet or
  // moon. Built once per form and shared by every location list in it.
  function placeOptions() {
    const ids = new Set();
    const group = (label, list) => {
      list.forEach((l) => ids.add(l.id));
      return list.length ? '<optgroup label="' + esc(label) + '">' + list.map((l) => '<option value="' + esc(l.id) + '">' + esc(l.name) + '</option>').join('') + '</optgroup>' : '';
    };
    const html = locations.systemsOf(state.locations).map((system) => {
      const places = locations.placesIn(system, state.locations);
      const name = systemLabel(system);
      return group(name + ', stations', places.stations) +
        places.bodies.map((body) => group(name + ', ' + body.name, locations.outpostsOf(body.id, state.locations))).join('') + group(name, places.flat);
    }).join('');
    return { html, ids };
  }

  // The status of one location cell: known, a guess to check, or still to choose.
  function cellStatus(row, field) {
    if (row[field + 'ID']) return row[field + 'Was'] ? 'guess' : 'known';
    return String(row[field] || '').trim() ? 'unknown' : '';
  }

  function rowsHTML() {
    const rows = ui.draft.rows;
    const total = rows.reduce((sum, r) => sum + (parseInt(digits(r.qty), 10) || 0), 0);
    const strict = state.locations.length > 0;
    if (strict && !ui.draft.places) ui.draft.places = placeOptions();
    const cargoList = ui.draft.cargoNames || [];
    return (
      '<table class="sheet"><thead><tr><th style="width:21%">Cargo</th><th style="width:9%">SCU</th><th>Pick up</th><th>Drop off</th><th style="width:34px"></th></tr></thead><tbody>' +
      rows.map((r, i) => {
        const cell = (field) => {
          const label = (field === 'from' ? 'Pick up' : 'Drop off') + ', row ' + (i + 1);
          const id = r[field + 'ID'] || '';
          // Known locations only. Free text is offered only before the first sync, when there is no list to choose from.
          const control = strict
            ? '<select data-row="' + i + '" data-field="' + field + 'ID" data-value="' + esc(id) + '" aria-label="' + label + '"><option value="">Choose a location</option>' +
              (id && !ui.draft.places.ids.has(id) ? '<option value="' + esc(id) + '">' + esc(r[field]) + '</option>' : '') + ui.draft.places.html + '</select>'
            : '<input type="text" data-row="' + i + '" data-field="' + field + '" value="' + esc(r[field]) + '" aria-label="' + label + '">';
          return '<td>' + control + '<div class="note" id="note-' + field + '-' + i + '">' + (strict ? rowNote(cellStatus(r, field), r[field + 'Was'] || (id ? '' : r[field])) : '') + '</div></td>';
        };
        const cargo = cargoList.length
          ? '<select data-row="' + i + '" data-field="cargo" data-value="' + esc(r.cargo) + '" aria-label="Cargo, row ' + (i + 1) + '"><option value="">Choose cargo</option>' +
            [...new Set(cargoList.concat(r.cargo ? [r.cargo] : []))].sort((a, b) => a.localeCompare(b)).map((n) => '<option value="' + esc(n) + '">' + esc(n) + '</option>').join('') + '</select>'
          : '<input type="text" data-row="' + i + '" data-field="cargo" value="' + esc(r.cargo) + '" aria-label="Cargo, row ' + (i + 1) + '">';
        return '<tr><td>' + cargo + '</td>' +
          '<td><input type="text" inputmode="numeric" data-row="' + i + '" data-field="qty" value="' + esc(r.qty == null ? '' : r.qty) + '" aria-label="SCU, row ' + (i + 1) + '"></td>' +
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
    row[field] = el.value;
    if (field === 'qty') {
      const total = ui.draft.rows.reduce((sum, r) => sum + (parseInt(digits(r.qty), 10) || 0), 0);
      $('#draft-total').textContent = fmt(total) + ' SCU in total';
    }
    if (field === 'fromID' || field === 'toID') {
      // A location was chosen from the list: it is known, whatever was read before.
      const name = field.slice(0, -2);
      const loc = state.locations.find((l) => l.id === el.value);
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
      .map((r) => ({
        cargo: String(r.cargo || '').trim(),
        qty: parseInt(digits(r.qty), 10) || null,
        box: r.box || null,
        fromStationID: stationIDFor(r.fromID, r.from),
        toStationID: stationIDFor(r.toID, r.to),
      }));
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
        return { cargo: l.cargo, qty: l.qty == null ? '' : l.qty, box: l.box || null, from: stationName(l.fromStationID), to: stationName(l.toStationID), fromID: locationOf(l.fromStationID), toID: locationOf(l.toStationID) };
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
      return { cargo: line.cargo, qty: line.qty, from: from.name, to: to.name, fromID: from.id, toID: to.id, fromWas: from.status === 'guess' ? from.raw : '', toWas: to.status === 'guess' ? to.raw : '' };
    });
    draft.warnings = [...new Set(draft.warnings)];
  }

  async function readContract(source) {
    setStatus('Reading screenshot');
    const result = source === 'file' ? await api.readImageFileContract() : source === 'selftest' ? await api.selfTestOcr() : await api.readClipboardContract();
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
    openDraft(draft, { engine: result.engine, seconds: result.seconds, problems: result.problems, preview: result.preview });
  }

  // ---- Ship sync ------------------------------------------------------------------

  function applyVehicles(vehicles) {
    const merged = catalogue.mergeCatalogue(state.ships, vehicles, state.ownedShipIDs, {});
    state.ships = merged.ships;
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
    if (messages.length === 3) {
      setStatus('Synced ' + messages.join(', '));
    } else {
      const failed = [];
      if (!shipResult.ok || !shipResult.vehicles.length) failed.push('ships: ' + (shipResult.offline ? 'offline' : shipResult.error || 'none returned'));
      if (!locationResult.ok || !locationResult.locations.length) failed.push('locations: ' + (locationResult.offline ? 'offline' : locationResult.error || 'none returned'));
      if (!missionResult.ok || !missionResult.missions.length) failed.push('missions: ' + (missionResult.offline ? 'offline' : missionResult.error || 'none returned'));
      const kept = state.ships.length ? ' Using saved data where available.' : '';
      setStatus((messages.length ? 'Synced ' + messages.join(', ') + '. ' : '') + (quiet && !messages.length && !state.ships.length ? 'No connection and no saved data yet. Sync once while online.' : 'Not synced, ' + failed.join('; ') + '.' + kept));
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
    if (gotMining) { state.lasers = result.mining.lasers; state.modules = result.mining.modules || []; }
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
    tab: (id) => { if (ui.tab !== id) ui.motion = 'tab'; ui.tab = id; render(); },
    paste: () => readContract('clipboard'),
    'open-image': () => readContract('file'),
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
    'here-no': () => { state.currentLocationID = 'auto'; ui.here = { system: (ui.here && ui.here.system) || '', bodyID: null }; save(); setStatus('Choose where you are now'); render(); },
    'clear-contracts': () => { state.contracts = []; state.run = null; pruneStations(); ui.open.clear(); save(); setStatus('Jobs cleared'); render(); },
    'clear-all': () => { state.contracts = []; state.run = null; state.stations = []; state.routeLegs = []; state.currentLocationID = 'auto'; ui.open.clear(); save(); setStatus('Jobs and stations cleared'); render(); },
    sync: () => syncData(false),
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
    'build-equip-all': () => { const build = buildFor(ui.loadoutShipID); build.equipped = Object.assign({}, build.picks); state.builds[ui.loadoutShipID] = build; save(); setStatus('Saved as equipped'); render(); },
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
    'loadout-sync': async () => {
      const id = ui.loadoutShipID;
      if (!id || ui.loadoutBusy) return;
      ui.loadoutBusy = true; setStatus('Getting the loadout from the wiki'); render();
      const result = await api.syncLoadout(id);
      await fetchWeapons(); // Refresh also brings the latest guns, missiles and shop prices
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
  });

  // Dragging in the colour picker previews the colour live. Letting go saves it.
  document.addEventListener('input', (event) => {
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
    if (el.dataset.bind) {
      state[el.dataset.bind] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Math.max(0, Number(el.value) || 0) : el.value;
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
    } else if (el.id === 'owned-only') {
      ui.ownedOnly = el.checked;
      $('#fleet-list').innerHTML = fleetRows();
    }
  });

  document.addEventListener('toggle', (event) => {
    const key = event.target && event.target.dataset && event.target.dataset.fold;
    if (key) { ui[key] = event.target.open; if (event.target.open) event.target.classList.add('enter'); }
  }, true);

  document.addEventListener('input', (event) => {
    if (event.target.dataset && event.target.dataset.field && ui.draft) return draftRowEdited(event.target, false);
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
          credits: c.credits, rewardKnown: c.rewardKnown !== false, rep: rep.rep, repSource: rep.source, containerSize: c.containerSize, quantity: c.quantity, cargoName: c.cargoName,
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
        settings: { priority: state.priority, planStyle: state.planStyle, selectedShip: state.selectedShipID, considerAllShips: state.considerAllShips, whereIAm: state.currentLocationID === 'auto' ? null : place(state.currentLocationID),
          systemIAmIn: hereSystem(), whereConfirmedAt: state.hereConfirmedAt, askingIfStillHere: hereStale(), minutesExternalStop: state.minutesExternalStop, minutesHangarStop: state.minutesHangarStop, defaultStatus: state.defaultStatus, ground: state.ground },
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
      for (const tab of ['jobs', 'plan']) {
        ui.tab = tab; render(); window.scrollTo(0, 0); await settle();
        const step = Math.max(200, window.innerHeight - 80);
        for (let n = 1; n <= 8; n++) {
          if (!(await api.debugShot(stamp, tab + '-' + n))) problems.push('picture ' + tab + '-' + n);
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
    if (state.locations.length) rematchStations();
    pruneStations();
    render();
    const info = await api.selfTest();
    if (info) return selfTest(info);
    // The debug report button shows only while the project has a checks folder.
    try { ui.debugAvailable = !!(api.debugAvailable && (await api.debugAvailable())); } catch (error) { ui.debugAvailable = false; }
    if (ui.debugAvailable && ui.tab === 'settings') render();
    const stale = !state.lastSync || Date.now() - new Date(state.lastSync).getTime() > DAY_MS;
    if (!state.ships.length || !state.locations.length || !Object.keys(state.amenities || {}).length || !state.missions.length || !state.commodities.length || stale) syncData(true);
  }

  start();
})();
