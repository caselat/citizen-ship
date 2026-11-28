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
    // Builds you are trying on the Loadout tab: { shipID: { goal, picks: { slot key: gun id, '' = stock } } }
    builds: {},
    buyFrom: 'nearest', // 'nearest' | 'cheapest': which shop the shopping list sends you to
    // Ships that cannot land with cargo (your tick on the Fleet tab): { shipID: true/false }
    externalOnlyOverrides: {},
    // Planner settings. Stop times are the player's own numbers, 0 = not counted.
    minutesExternalStop: 0, // a stop at an external freight elevator
    minutesHangarStop: 0, // a stop that needs a hangar or pad landing
    planStyle: 'balanced', // 'best' | 'balanced' | 'everything'
    defaultStatus: 'available', // status given to newly read contracts
    ground: 'light', // 'light' | 'dark'
    // The run in progress: a frozen copy of the plan with a tick box per action.
    run: null,
  };

  const ui = { loadoutShipID: '', loadoutBusy: false, soldOnly: true, tab: 'plan', tuneOpen: false, status: 'Ready', syncing: false, fleetSearch: '', ownedOnly: false, open: new Set(), draft: null, here: { system: '', bodyID: null } };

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
    $('#status').textContent = message;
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
    state.stations.push({ id, name: raw, hasExternalCargo: null, riskLevel: 0, notes: 'Not matched to a known location, so travel time is unknown.' });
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
    if (!state.locations.length) return 'No position data yet. Click Sync Data on the Fleet tab while online.';
    const unmatched = scoring.routeStopIDs(contract)
      .map((id) => state.stations.find((s) => s.id === id))
      .filter((s) => !s || !s.locationID)
      .map((s) => (s ? s.name : 'unknown'));
    if (unmatched.length) return 'No known location matches: ' + [...new Set(unmatched)].join(', ') + '. Edit the contract to correct the name.';
    if (scoring.routeStopIDs(contract).length < 2) return 'Needs a pick up and a drop off.';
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
      '<div class="tile stat ' + colour + (colour ? ' on-colour' : '') + '"><div class="label">' + label + '</div><div><div class="numeral">' + figure + '</div>' +
      (sub ? '<div class="sub">' + sub + '</div>' : '') + (extra || '') + '</div></div>'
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
    if (!live.length) return { empty: 'No active contracts. Add offers from the Queue tab first.' };
    if (!ships.length) return { empty: 'No cargo ship to plan with. Sync data and tick your ships on the Fleet tab.' };
    if (ships.length > MAX_PLAN_SHIPS) return { empty: 'Planning compares up to ' + MAX_PLAN_SHIPS + ' ships. Tick the ships you own on the Fleet tab, or pick one ship above.' };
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

    let html = '<label>I am in<select data-here="system">' + opt('', 'Not set', !here.system) +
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
      '<details class="more"' + (ui.tuneOpen ? ' open' : '') + ' data-fold="tuneOpen"><summary>Tune the plan</summary><div class="filters" style="margin-top:8px">' +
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
        '<button class="btn small light" data-action="here-yes">Yes, still here</button><button class="btn small" data-action="here-no">No, I have moved</button></div></div>'
      : '';

    const built = buildPlans();
    if (built.empty) {
      return controls + stillHere + '<div class="tile outline"><div class="empty"><strong>Nothing to plan yet</strong>' + esc(built.empty) +
        '<div class="row" style="margin-top:16px"><button class="btn light" data-action="tab" data-id="jobs">Go to Jobs</button></div></div></div>';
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
        '<div class="tile span-2"><h2>Left out</h2>' + leftOut(best) + '</div></div>';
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
      '<div class="tile span-2"><h2>Left out</h2>' + leftOut(best) + '</div>' +
      '</div>' + compare
    );
  }

  // ---- Jobs: every contract you have added ------------------------------------------------

  function viewJobs(scored) {
    const bar =
      '<div class="row" style="margin-bottom:10px"><button class="btn light" data-action="paste">Paste screenshot</button>' +
      '<button class="btn" data-action="open-image">Open images</button><button class="btn" data-action="new-contract">Add by hand</button>' +
      (scored.length ? '<button class="btn quiet push" data-action="clear-contracts">Clear all</button>' : '') + '</div>';
    if (!scored.length) {
      return bar + '<div class="tile outline"><div class="empty"><strong>No jobs yet</strong>Open a contract in the game, copy a screenshot of it, then choose Paste screenshot. Several saved images can be opened at once.</div></div>';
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
            '<div class="why full"><strong>' + esc(r.chosen.shipName) + ', score ' + r.chosen.score.toFixed(1) + '</strong>' + reasonsList(r.chosen.reasons) +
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
    return bar + '<div class="stack">' + cards + '</div>';
  }

  // ---- Fleet --------------------------------------------------------------------------------

  function fleetRows() {
    const owned = new Set(state.ownedShipIDs);
    const fresh = new Set(state.newShipIDs);
    const query = ui.fleetSearch.trim().toLowerCase();
    const ships = state.ships.filter((s) => (!ui.ownedOnly || owned.has(s.id)) && (!query || s.name.toLowerCase().includes(query)));
    if (!ships.length) return '<div class="empty">' + (state.ships.length ? 'No ships match.' : 'No ships yet. Choose Sync now in Settings while online.') + '</div>';
    return (
      '<table><thead><tr><th>Mine</th><th>Ship</th><th class="num">Cargo SCU</th><th class="num">Largest box</th></tr></thead><tbody>' +
      ships.map((s) =>
        '<tr><td><input type="checkbox" aria-label="Mine: ' + esc(s.name) + '" data-own="' + esc(s.id) + '"' + (owned.has(s.id) ? ' checked' : '') + '></td>' +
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
      '<label class="inline small"><input type="checkbox" id="owned-only"' + (ui.ownedOnly ? ' checked' : '') + '> Mine only</label>' +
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
  const known = (value, unit) => (value == null ? 'not known' : fmt(value) + (unit || ''));
  const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
  const capital = (word) => String(word).replace(/^./, (c) => c.toUpperCase());
  // What the wiki's labels mean in plain words. These explain the label; the label itself is data.
  const MOUNT_WORDS = { Gimbal: 'Gimbal mount, which swivels to help you aim', Rack: 'Missile rack', Turret: 'Turret, which rotates to follow a target' };
  const MOUNT_UNIT = { Rack: 'rack', Turret: 'turret' };
  const OPERATOR_WORDS = { Pilot: 'fired by the pilot', InTurret: 'fired by a gunner sitting in it' };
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

  // One group of identical weapon positions as a row.
  function mountRow(group, lo, ctx) {
    const m = group.mount;
    const first = m.items[0];
    // The badge is the size of what the position holds: the gun's own slot when known, else the item, else the mount.
    const held = first && first.slot && first.slot.maxSize != null ? first.slot : null;
    const lo0 = held ? held.minSize : first && first.size != null ? first.size : m.minSize;
    const hi0 = held ? held.maxSize : first && first.size != null ? first.size : m.maxSize;
    const size = lo0 === hi0 || lo0 == null ? 'S' + (hi0 == null ? '?' : hi0) : 'S' + lo0 + ' to ' + hi0;
    const unit = MOUNT_UNIT[m.mountType] || 'position';
    const mountLine = [
      MOUNT_WORDS[m.mountType] || esc(m.mountType || 'Mount'),
      m.items.length > 1 ? m.items.length + ' per ' + unit : '',
      group.count > 1 ? group.count + ' ' + unit + 's' : '',
      m.operators.length ? m.operators.map((o) => OPERATOR_WORDS[o] || esc(o)).join(' or ') : 'operator not listed',
    ].filter(Boolean).join(', ');
    // The changeable parts in this position, when the build could be worked out.
    const partRows = ctx && ctx.ready ? [...new Set(m.items.map((i) => m.id + '|' + (i.uuid || i.name)))].map((key) => ctx.rowsByKey.get(key)).filter(Boolean) : [];
    const openKey = 'part:' + m.id;
    const isOpen = partRows.length > 0 && ui.open.has(openKey);
    const trying = partRows.filter((row) => row.choice).map((row) => '<div class="trying">Trying: ' + esc(row.choice.name) + '</div>').join('');
    const changeButton = partRows.length ? '<button class="btn small-btn change" data-action="toggle" data-id="' + esc(openKey) + '">' + (isOpen ? 'Close' : trying ? 'Change' : 'See what fits') + '</button>' : '';
    const panel = isOpen ? '<div class="panel">' + partRows.map((row) => partPanel(row, ctx)).join('') + '</div>' : '';
    const opens = partRows.length ? ' data-action="toggle" data-id="' + esc(openKey) + '" role="button" tabindex="0" class="opens ' : ' class="';
    const open = '<div class="mount' + (isOpen ? ' open' : '') + '"><div' + opens + 'size">' + size + '</div>';
    if (!first) return open + '<div class="where"><div class="name">Empty</div><div>' + mountLine + '</div></div><div class="detail muted">Nothing fitted here.</div></div>';
    const item = lo.items && lo.items[first.uuid];
    const price = item && item.price ? '<div class="facts"><span><b>' + short(item.price.price) + ' aUEC</b> at ' + esc(item.price.shop || item.price.place) +
      (item.price.place && item.price.shop && !item.price.shop.includes(item.price.place) ? ', ' + esc(item.price.place) : '') + '</span><span class="muted">' + plural(item.price.shops, 'shop') + ' listed</span></div>'
      : '<div class="facts muted">' + (item ? 'No shop price listed.' : 'Details for this item were not available.') + '</div>';
    const maker = item ? '<div>' + esc([item.maker, item.gun && item.gun.typeLabel, item.grade ? 'grade ' + item.grade : ''].filter(Boolean).join(', ')) + '</div>' : '';
    // What is fitted, by name. A position normally holds one kind of item; if the data ever mixes them, each is named.
    const counts = new Map();
    m.items.forEach((i) => counts.set(i.name, (counts.get(i.name) || 0) + group.count));
    const fitted = [...counts].map(([itemName, n]) => n + ' × ' + esc(itemName)).join(' + ');
    const where = '<div class="where"><div' + opens + 'name">' + fitted + '</div>' + maker + '<div>' + mountLine + '</div>' +
      (counts.size > 1 ? '<div>Details are for the ' + esc(first.name) + '.</div>' : '') + trying + changeButton + '</div>';
    // A mining laser, tractor beam or other tool sits in a weapon position but is not a weapon.
    const isMissile = first.missileDamage != null || !!(item && item.missile);
    const isGun = m.burst != null || m.alpha != null || !!(item && item.gun);
    if (!isMissile && !isGun) {
      const what = /mining/i.test(first.kind) ? 'A mining tool.' : /salvage/i.test(first.kind) ? 'A salvage tool.' : /tractor/i.test(first.kind) ? 'A tractor beam.' : 'A tool, listed by the wiki as ' + esc(first.kind || 'unknown type') + '.';
      return open + where + '<div class="detail"><div class="muted">' + what + ' It has no damage figures in the data. Tools are not covered yet.</div>' + price + '</div></div>';
    }
    let body;
    if (isMissile) {
      const ms = (item && item.missile) || {};
      const each = first.missileDamage != null ? first.missileDamage : ms.damage;
      body = '<div class="figures"><div><div class="col-label">Damage each</div><div class="numeral">' + known(each) + '</div></div>' +
        '<div><div class="col-label">Each ' + unit + '</div><div class="numeral">' + known(m.missileDamage) + '</div></div></div>' +
        '<div class="pips" style="--c:' + damageColour(ms.damageType) + '" title="One block per missile">' + '<i></i>'.repeat(Math.min(m.items.length, 40)) + '</div>' +
        '<div class="facts">' + (ms.damageType ? '<span>' + esc(capital(ms.damageType)) + ' damage</span>' : '') +
        (ms.signal ? '<span>Homes on ' + (SIGNAL_WORDS[ms.signal] || esc(ms.signal)) + '</span>' : '') +
        (ms.lockTime != null ? '<span>' + ms.lockTime + ' s to lock</span>' : '') +
        (ms.lockRangeMax != null ? '<span>Locks from ' + known(ms.lockRangeMin, ' m') + ' to ' + known(ms.lockRangeMax, ' m') + '</span>' : '') +
        (ms.speed != null ? '<span>' + fmt(ms.speed) + ' m/s</span>' : '') + '</div>';
    } else {
      const g = (item && item.gun) || {};
      const together = m.items.length > 1; // the wiki's figures for a position cover every gun in it
      const perGun = together ? ', all ' + m.items.length + ' guns together' : '';
      const share = m.burst > 0 && m.sustained != null ? Math.max(0, Math.min(100, (m.sustained / m.burst) * 100)) : null;
      body = '<div class="figures"><div><div class="col-label">' + (together ? 'Per volley, ' + m.items.length + ' guns' : 'Per shot') + '</div><div class="numeral">' + known(m.alpha) + '</div></div>' +
        '<div><div class="col-label">Burst per second</div><div class="numeral">' + known(m.burst) + '</div></div>' +
        '<div><div class="col-label">Sustained per second</div><div class="numeral">' + known(m.sustained) + '</div></div></div>' +
        (share == null ? '' : '<div class="keeps" style="--c:' + damageColour(g.damageType) + '" title="Sustained as a share of burst"><div style="width:' + share + '%"></div></div>' +
          '<div class="small muted">Keeps ' + Math.round(share) + '% of its burst damage over a minute of firing' + perGun + '.</div>') +
        '<div class="facts">' + (g.damageType ? '<span>' + esc(capital(g.damageType)) + ' damage</span>' : '') +
        (g.rpm != null ? '<span>' + fmt(g.rpm) + ' shots a minute</span>' : '') +
        (g.range != null ? '<span>' + fmt(g.range) + ' m range</span>' : '') +
        (g.speed != null ? '<span>' + fmt(g.speed) + ' m/s shots</span>' : '') +
        (g.rounds != null ? '<span>Carries ' + fmt(g.rounds) + ' rounds</span>' : g.capacitor && g.capacitor.shots != null ? '<span>No ammunition. Charge for ' + fmt(g.capacitor.shots) + ' shots, refilling ' + known(g.capacitor.refillPerSecond) + ' a second</span>' : '') + '</div>';
    }
    return open + where + '<div class="detail">' + body + price + '</div>' + panel + '</div>';
  }

  // ---- Trying a build: swap parts, see the numbers, find where to buy ---------------

  const ammoText = (g) => (g.rounds != null ? fmt(g.rounds) + ' rounds' : g.capacitor && g.capacitor.shots != null ? 'None needed' : 'not known');
  const change = (now, next) => (now > 0 && Math.abs(next - now) >= 0.5 ? (next > now ? 'Up ' : 'Down ') + Math.abs(Math.round(((next - now) / now) * 100)) + '% from ' + (now >= 100000 ? short(now) : fmt(now)) : 'Same as stock');
  const SIGNAL_SHORT = { Electromagnetic: 'Electromagnetic', Infrared: 'Heat', CrossSection: 'Cross-section' };
  const sizeText = (slot) => (slot && slot.maxSize != null ? (slot.minSize === slot.maxSize ? 'S' + slot.maxSize : 'S' + slot.minSize + ' to ' + slot.maxSize) : 'S?');
  const cols = (widths) => '<colgroup>' + widths.map((w) => '<col style="width:' + w + '%">').join('') + '</colgroup>';

  const buildFor = (shipID) => state.builds[shipID] || { goal: 'sustained', picks: {} };
  // The location id of where you are, when it has a starmap position.
  function hereLocationID() {
    if (!hereKnown()) return null;
    const station = state.stations.find((st) => st.id === state.currentLocationID);
    return station ? station.locationID : null;
  }

  // Everything the Loadout tab needs about the build being tried, worked out once per draw.
  function buildContext(lo) {
    const ctx = { ready: false, needsRefresh: false, rowsByKey: new Map() };
    if (!state.weapons.length || !lo || !lo.known) return ctx;
    const build = buildFor(ui.loadoutShipID);
    const hereID = hereLocationID();
    const parts = { guns: state.weapons, missiles: state.missiles };
    const options_ = { soldOnly: ui.soldOnly, buy: state.buyFrom, distanceTo: hereID ? (placeID) => locations.distanceBetween(hereID, placeID, state.locations, state.jumps) : null };
    const found = loadout.slotsOf(lo, parts, options_);
    if (found.needsRefresh) { ctx.needsRefresh = true; return ctx; }
    // The goal fills every slot. A slot you set by hand wins over the goal ('' means stock).
    const goal = loadout.GOALS.find((g) => g.id === build.goal) || loadout.GOALS[1];
    const goalPicks = loadout.picksFor(found.slots, goal.id);
    const r = loadout.evaluate(lo, parts, Object.assign({}, goalPicks, build.picks), options_);
    r.rows.forEach((row) => ctx.rowsByKey.set(row.key, row));
    const byHand = Object.keys(build.picks).filter((key) => ctx.rowsByKey.has(key) && (build.picks[key] || '') !== (goalPicks[key] || ''));
    const hereName = hereID ? stationName(state.currentLocationID) : '';
    // One line that says which shops are being shown, used in every panel and in the shopping list.
    const shopRule = r.staleOffers ? 'The saved parts list only knows the cheapest shop for each part. Refresh it to find the nearest place.'
      : state.buyFrom !== 'nearest' ? 'Shops shown are the cheapest listed anywhere.'
        : !state.locations.length ? 'Sync in Settings to get the starmap, then the app can find the nearest shop. Showing the cheapest.'
          : !hereID ? 'Choose where you are at the top to see the nearest shop. Showing the cheapest.'
            : 'Shops shown are the nearest to ' + hereName + '.';
    return Object.assign(ctx, { ready: true, build, goal, goalPicks, r, hereID, hereName, options_, byHand, shopRule });
  }

  // "You are here", "228 km", "24 Gm" or "1 jump away" for a place on a shopping list.
  const whereText = (v, hereID) => (v.placeID && v.placeID === hereID ? 'You are here' : v.distance == null ? '' : v.jumps ? plural(v.jumps, 'jump') + ' away' : v.distance < 1e8 ? fmt(v.distance / 1000) + ' km' : scoring.formatDistance(v.distance));

  // The parts that fit one slot, opened under its row in the Weapons list.
  function partPanel(row, ctx) {
    const isGun = row.kind === 'gun';
    const noun = isGun ? 'gun' : 'missile';
    const head = '<div class="row"><b>' + sizeText(row.slot) + ' ' + noun + ' slot, ' + row.count + ' on this ship</b><span class="muted small push">' + esc(ctx.shopRule) + '</span></div>';
    if (!row.open) return head + '<p class="muted small">' + esc(row.why) + '</p>';
    if (!isGun && !state.missiles.length) {
      return head + '<div class="row" style="gap:12px;margin-top:10px"><span>The list of missiles has not been fetched from the wiki yet.</span><button class="btn small-btn" data-action="weapons-sync"' + (ui.loadoutBusy ? ' disabled' : '') + '>' + (ui.loadoutBusy ? 'Getting it' : 'Refresh the parts list') + '</button></div>';
    }
    // The stock part leads the list when shops do not sell it, so it can always be put back.
    const isStock = (g) => g.name === row.fittedName || g.uuid === (row.fitted && row.fitted.uuid);
    const listed = row.candidates.some(isStock) || !row.fitted ? row.candidates : [row.fitted].concat(row.candidates);
    if (listed.length < 2) return head + '<p class="muted small">' + esc(row.why || 'Nothing else in the list fits this slot.') + '</p>';
    // Which part each goal would choose here. Missiles have one rule, so one mark.
    const marks = new Map();
    for (const g of loadout.GOALS.filter((x) => x.accepts && (isGun || x.id === 'sustained'))) {
      const pick = loadout.goalChoice(row, g.id);
      const applies = pick || !isGun || (row.fitted && row.fitted.gun && g.accepts(row.fitted));
      if (!applies) continue;
      const id = pick ? pick.uuid : 'stock';
      marks.set(id, (marks.get(id) || []).concat(g.label));
    }
    const body = listed.map((g) => {
      const stock = isStock(g);
      const on = stock ? !row.choice : !!row.choice && g.uuid === row.choice.uuid;
      const tags = (marks.get(stock ? 'stock' : g.uuid) || []).map((label) => '<span class="mark">' + esc(label) + '</span>').join('');
      const offer = g.price ? loadout.shop([{ gun: g, count: row.count }], ctx.options_).visits[0] : null;
      const name = '<td><div class="pname">' + esc(g.name) + (stock ? ' <span class="muted">(stock)</span>' : '') + '</div><div class="sub">' + esc(isGun ? g.gun.typeLabel : g.maker || '') + tags + '</div></td>';
      const figures = isGun
        ? '<td class="num">' + known(g.gun.sustained60) + '</td><td class="num">' + known(g.gun.burst) + '</td><td class="num">' + known(g.gun.alpha) + '</td><td class="num">' + known(g.gun.speed) + '</td><td class="num">' + known(g.gun.range) + '</td><td>' + ammoText(g.gun) + '</td>'
        : '<td class="num">' + known(g.missile.damage) + '</td><td>' + esc(SIGNAL_SHORT[g.missile.signal] || g.missile.signal || 'not known') + '</td><td class="num">' + known(g.missile.lockTime, ' s') + '</td><td class="num">' + known(g.missile.lockRangeMax, ' m') + '</td><td class="num">' + known(g.missile.speed, ' m/s') + '</td>';
      const buy = '<td class="num">' + (offer ? short(offer.items[0].priceEach) : 'n/a') + '</td><td>' + (offer ? '<div class="clip">' + esc(offer.place) + '</div><div class="sub">' + (offer.placeID && offer.placeID === ctx.hereID ? 'You are here' : [offer.system, whereText(offer, ctx.hereID)].filter(Boolean).map(esc).join(', ')) + '</div>' : '<span class="muted">Not sold</span>') + '</td>';
      const action = '<td class="num">' + (on ? '<span class="inslot">In the slot</span>' : '<button class="btn try" data-action="build-pick" data-id="' + esc(row.key + '@@' + (stock ? '' : g.uuid)) + '">Try it</button>') + '</td>';
      return '<tr' + (on ? ' class="on"' : '') + '>' + name + figures + buy + action + '</tr>';
    }).join('');
    const headRow = isGun
      ? '<th>Gun</th><th class="num">Sustained</th><th class="num">Burst</th><th class="num">Per shot</th><th class="num">Shot speed</th><th class="num">Range</th><th>Ammunition</th>'
      : '<th>Missile</th><th class="num">Damage</th><th>Homes on</th><th class="num">Lock time</th><th class="num">Lock range</th><th class="num">Speed</th>';
    return head + '<div class="scroll-x"><table class="parts">' + cols(isGun ? [24, 8, 7, 7, 8, 7, 10, 7, 14, 8] : [22, 8, 14, 8, 11, 9, 7, 14, 7]) +
      '<thead><tr>' + headRow + '<th class="num">Each</th><th>Buy at</th><th></th></tr></thead><tbody>' + body + '</tbody></table></div>' +
      (isGun ? '' : '<p class="muted small" style="margin:8px 0 0">Most damage looks only at damage. What a missile homes on is not weighed, and it decides which targets it tracks well.</p>');
  }

  // The result of the build, read-only: what changed, the new totals and where to buy.
  function buildSummaryHTML(lo, ctx) {
    const title = '<div class="row"><h2>Your build</h2><span class="muted small push">Read-only. Change a part in the Weapons list above.</span></div>';
    if (!state.weapons.length) {
      return '<div class="tile span-4">' + title + '<p class="muted" style="max-width:70ch">This needs the list of ship guns and missiles from the wiki, fetched once.</p>' +
        '<div class="row"><button class="btn light" data-action="weapons-sync"' + (ui.loadoutBusy ? ' disabled' : '') + '>' + (ui.loadoutBusy ? 'Getting it' : 'Get the parts list') + '</button></div></div>';
    }
    if (ctx.needsRefresh) return '<div class="tile span-4">' + title + '<p class="warn">This loadout was saved before the app recorded what each slot accepts. Press Refresh at the top, then come back.</p></div>';
    if (!ctx.ready || !ctx.r.rows.length) return '<div class="tile span-4">' + title + '<p class="muted">This ship has no guns or missiles to change.</p></div>';
    const { r, goal, byHand } = ctx;
    const changed = r.rows.some((row) => row.choice);
    const refresh = '<button class="btn small-btn" data-action="weapons-sync"' + (ui.loadoutBusy ? ' disabled' : '') + '>' + (ui.loadoutBusy ? 'Getting it' : 'Refresh the parts list') + '</button>';
    const origin = '<p style="margin:10px 0 0;max-width:90ch"><b>' + esc(goal.label) + (byHand.length ? ', with ' + plural(byHand.length, 'change') + ' of yours' : '') + '.</b> ' + esc(goal.rule) + '</p>' +
      '<div class="row" style="gap:10px;margin-top:10px">' + (byHand.length ? '<button class="btn small-btn" data-action="build-reset">Undo my ' + plural(byHand.length, 'change') + '</button>' : '') +
      (state.missiles.length ? '' : '<span class="small">No missile list is saved yet, so missiles stay stock.</span>' + refresh) + '</div>';

    const rows = r.rows.map((row) => {
      const mine = byHand.includes(row.key);
      const why = mine ? 'Your pick' : row.choice ? (row.kind === 'missile' ? 'Most damage' : goal.label) : !row.open ? 'Cannot be changed' : 'Stock';
      const part = row.choice || row.fitted || {};
      const was = row.fitted || {};
      const figure = row.kind === 'gun'
        ? known((part.gun || {}).sustained60) + ' sustained' + (row.choice ? '<span class="was">was ' + known((was.gun || {}).sustained60) + '</span>' : '')
        : known(part.missile ? part.missile.damage : row.item.missileDamage) + ' damage' + (row.choice ? '<span class="was">was ' + known(was.missile ? was.missile.damage : row.item.missileDamage) + '</span>' : '');
      const each = row.choice ? (r.priceOf[row.choice.name] != null ? short(r.priceOf[row.choice.name]) : 'n/a') : '';
      return '<tr' + (row.choice ? ' class="swapped"' : '') + '><td><span class="size">' + sizeText(row.slot) + '</span></td><td class="num">' + row.count + '</td><td><div class="clip">' + esc(row.fittedName) + '</div></td>' +
        '<td><div class="clip">' + (row.choice ? '<b>' + esc(row.choice.name) + '</b>' : '<span class="muted">No change</span>') + '</div></td><td><span class="mark' + (mine ? ' mine' : row.choice ? '' : ' quiet') + '">' + esc(why) + '</span></td>' +
        '<td>' + figure + '</td><td class="num">' + each + '</td></tr>';
    }).join('');
    const table = '<div class="scroll-x"><table class="build">' + cols([7, 6, 23, 23, 14, 19, 8]) + '<thead><tr><th>Slot</th><th class="num">Count</th><th>Stock</th><th>In this build</th><th>Why</th><th>Each one does</th><th class="num">Each, aUEC</th></tr></thead><tbody>' + rows + '</tbody></table></div>';

    const stops = r.shopping.map((v) => v.items.map((i, n) => '<tr' + (n ? ' class="same"' : '') + '><td>' + (n ? '' : '<div class="clip"><b>' + esc(v.place) + '</b>' + (v.system ? '<span class="sys">' + esc(v.system) + '</span>' : '') + '</div>') + '</td><td>' + (n ? '' : whereText(v, ctx.hereID)) + '</td><td><div class="clip">' + esc(i.name) + '</div></td><td class="num">' + i.count + '</td><td class="num">' + short(i.priceEach) + '</td><td class="num"><b>' + short(i.count * i.priceEach) + '</b></td></tr>').join('')).join('');
    const extra = r.cost - r.cheapestCost;
    const note = !changed || r.buyRule !== 'nearest' ? ''
      : '<p class="small note">' + (r.shopping.length === 1 ? 'One place sells everything on the list.' : 'No one place sells everything, so each part is at its own nearest shop.') + ' Nearest means fewest jumps first, then distance.' +
        (extra > 0 ? ' This costs ' + short(extra) + ' more than buying each part at its cheapest shop.' : ' It is also the cheapest.') + '</p>';
    const buy = '<div class="tile fog on-colour span-4"><div class="row"><h2>Where to buy</h2><span class="small push">' + (ctx.hereName ? 'You are at ' + esc(ctx.hereName) + '. ' : '') + esc(ctx.shopRule) + '</span></div>' +
      (r.staleOffers ? '<div class="row" style="margin-top:10px">' + refresh + '</div>' : '') +
      (changed && stops ? '<div class="scroll-x"><table class="shops">' + cols([27, 14, 31, 8, 10, 10]) + '<thead><tr><th>Place</th><th>Distance</th><th>Part</th><th class="num">Count</th><th class="num">Each</th><th class="num">Total</th></tr></thead><tbody>' + stops +
        '<tr class="sum"><td colspan="5">Total, aUEC</td><td class="num"><b>' + short(r.cost) + '</b></td></tr></tbody></table></div>' : '<p style="margin:10px 0 0">' + (changed ? 'None of the chosen parts has a shop price.' : 'Nothing to buy. Every slot has its stock part.') + '</p>') +
      (r.unpriced.length ? '<p class="small note">No shop price listed for: ' + esc(r.unpriced.join(', ')) + '.</p>' : '') + note +
      '<p class="small note">Prices are UEX listings copied by the wiki.</p></div>';

    return (
      '<div class="tile span-4">' + title + origin + '</div>' +
      stat('ink', 'Guns, sustained per second', fmt(r.next.sustained), change(r.now.sustained, r.next.sustained)) +
      stat('ink', 'Guns, burst per second', fmt(r.next.burst), change(r.now.burst, r.next.burst)) +
      stat('ink', 'Missiles, all fired', short(r.next.missiles), change(r.now.missiles, r.next.missiles)) +
      stat('yellow', 'Cost', changed ? short(r.cost) + '<small>aUEC</small>' : '0', changed ? plural(r.shopping.length, 'place') + ' to visit' + (r.unpriced.length ? ', ' + plural(r.unpriced.length, 'part') + ' with no price' : '') : 'Nothing to buy') +
      '<div class="tile ink span-4"><div class="row"><h2>What changes</h2>' + (r.locked ? '<span class="muted small push">' + plural(r.locked, 'slot') + ' cannot be changed.</span>' : '') + '</div>' + table + '</div>' +
      buy +
      '<div class="tile outline span-4"><p class="muted small" style="margin:0">Not checked: whether the ship can power the chosen guns. Guns and missiles only: racks, mounts, turrets, torpedoes and other components stay as fitted. A part is offered for a slot when the slot is open and untagged, the part is not made for one ship, and its size and kind match. ' +
      'Goals leave distortion guns out because they disable systems instead of doing hull damage, but you can pick one by hand. ' + (ui.soldOnly ? '' : 'With unsold parts included, the list can contain parts you cannot buy and may not be able to fit. ') + state.weapons.length + ' guns and ' + state.missiles.length + ' missiles in the list' + (state.weaponsVersion ? ', game data ' + esc(state.weaponsVersion) : '') + '.</p></div>'
    );
  }

  function viewLoadout() {
    const ship = state.ships.find((s) => s.id === ui.loadoutShipID);
    const lo = ui.loadoutShipID ? state.loadouts[ui.loadoutShipID] : null;
    const name = (ship && ship.name) || (lo && lo.shipName) || '';
    const savedCount = Object.keys(state.loadouts).length;
    const controls =
      '<div class="filters"><label>Ship<select data-loadout-ship>' + loadoutShips() + '</select></label>' +
      '<button class="btn light" data-action="loadout-sync"' + (!ui.loadoutShipID || ui.loadoutBusy ? ' disabled' : '') + '>' + (ui.loadoutBusy ? 'Getting it' : lo ? 'Refresh' : 'Get loadout') + '</button>' +
      '<span class="muted small" style="padding-bottom:9px">Needs internet once per ship. ' + (savedCount ? plural(savedCount, 'ship') + ' saved for offline use.' : 'Nothing saved yet.') + '</span></div>';
    // What the build is filled with, where you are and which shop to be sent to. Set once, used everywhere below.
    const buildControls = '<div class="filters steady"><label>Fill every slot with<select data-build-goal>' + options(loadout.GOALS.map((g) => [g.id, g.label]), buildFor(ui.loadoutShipID).goal) + '</select></label>' +
      herePicker() + '<label>Send me to<select data-bind="buyFrom">' + options([['nearest', 'The nearest shop'], ['cheapest', 'The cheapest shop']], state.buyFrom) + '</select></label>' +
      '<label class="inline small" style="flex-direction:row;padding-bottom:9px"><input type="checkbox" data-ui-check="soldOnly"' + (ui.soldOnly ? ' checked' : '') + '> Only parts with a shop price</label></div>';
    if (!ui.loadoutShipID) {
      return controls + '<div class="tile outline"><div class="empty"><strong>Choose a ship</strong>See every weapon position on it, what is fitted, what each weapon does and where to buy it.' +
        (state.ships.length ? '' : ' Sync in Settings first to get the list of ships.') + '</div></div>';
    }
    if (!lo) return controls + '<div class="tile outline"><div class="empty"><strong>No loadout saved for the ' + esc(name) + '</strong>Choose Get loadout while online. After that it works offline.</div></div>';
    if (!lo.known) return controls + '<div class="tile outline"><div class="empty"><strong>The wiki has no weapon list for the ' + esc(name) + '</strong>Its record does not include mounting positions, so the loadout is unknown.</div></div>';

    const t = lo.totals || {};
    const guns = t.pilot || t.turret;
    const gunLabel = t.pilot ? 'Pilot guns' : 'Turret guns';
    const gunMounts = lo.mounts.filter((m) => m.burst != null).length;
    const groups = loadout.groupMounts(lo.mounts);
    const mismatch = loadout.check(lo);
    const ctx = buildContext(lo);
    return (
      controls + buildControls +
      '<div class="bento">' +
      '<div class="tile lilac on-colour span-2 rows-2 hero"><div><div class="label">Stock loadout</div><h2 class="headline">' + esc(name) + '</h2></div>' +
      '<div><div>' + plural(lo.mounts.length, 'weapon position') + ', ' + plural(gunMounts, 'gun position') + (t.missileCount != null ? ', ' + plural(t.missileCount, 'missile') : '') + '</div>' +
      '<div class="small" style="opacity:.8;margin-top:4px">Game data ' + esc(lo.version || 'version unknown') + (lo.syncedAt ? ', fetched ' + esc(new Date(lo.syncedAt).toLocaleDateString()) : '') + '</div></div></div>' +
      stat('ink', gunLabel + ', burst per second', guns ? known(guns.burst) : 'n/a', guns ? known(guns.alpha) + ' per volley' : 'No figure in the data') +
      stat('ink', gunLabel + ', sustained per second', guns ? known(guns.sustained) : 'n/a', t.pilot && t.turret ? 'Turrets add ' + known(t.turret.sustained) : 'Averaged over a minute of firing') +
      stat('ink', 'Missiles, all fired', t.missileDamage == null ? 'n/a' : short(t.missileDamage), t.missileCount == null ? '' : plural(t.missileCount, 'missile') + ' aboard') +
      stat('ink', 'Shields', lo.shield && lo.shield.hp != null ? short(lo.shield.hp) : 'n/a', lo.shield && lo.shield.regen != null ? 'Regains ' + fmt(lo.shield.regen) + ' a second' : '') +
      '<div class="tile ink span-4"><div class="row"><h2>Weapons</h2><span class="muted small push">Figures are for each position as sold. Identical positions are shown once.' + (ctx.ready ? ' Open one to try other parts in it.' : '') + '</span></div>' +
      mismatch.map((line) => '<div class="warn">The data does not add up: ' + esc(line) + '.</div>').join('') +
      '<div class="mounts">' + groups.map((g) => mountRow(g, lo, ctx)).join('') + '</div></div>' +
      buildSummaryHTML(lo, ctx) +
      '<div class="tile span-4"><details class="fold"><summary>What these words mean</summary><ul class="reasons" style="max-width:80ch">' +
      '<li><b>S4, S5:</b> the size of a weapon position. The data gives each position a smallest and largest size.</li>' +
      '<li><b>Per shot and volley:</b> damage from one shot. Volley is one shot from every gun together.</li>' +
      '<li><b>Burst per second:</b> damage per second while firing flat out. It is damage per shot times shots a minute, divided by 60.</li>' +
      '<li><b>Sustained per second:</b> the wiki\'s average over 60 seconds of firing. It is lower than burst because a gun cannot fire flat out for a full minute.</li>' +
      '<li><b>Energy and physical:</b> the kind of damage. In this data, energy guns carry no ammunition and fire from a charge that refills. Ballistic guns carry a set number of rounds.</li>' +
      '<li><b>Homes on:</b> what a missile tracks to find its target.</li>' +
      '<li><b>Shields:</b> how much damage the shield soaks up before the hull is hit, and how fast it comes back.</li></ul></details></div>' +
      '<div class="tile outline span-4"><p class="muted small" style="margin:0">Damage figures, prices and shops are from api.star-citizen.wiki and change with game patches. The Weapons list shows the ship as sold; Your build shows it with the parts you are trying.</p></div>' +
      '</div>'
    );
  }

  function applyAppearance() {
    document.documentElement.dataset.ground = state.ground === 'dark' ? 'dark' : 'light';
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
      '<div class="tile span-4"><h2>Appearance</h2><div class="filters" style="margin:12px 0 0"><label>Ground<select data-bind="ground">' + options([['light', 'Light'], ['dark', 'Dark']], state.ground) + '</select></label></div></div>' +
      '<div class="tile span-4"><h2>Demo job</h2><p class="muted small" style="max-width:70ch">Adds one made-up accepted job that uses every part of the hold picture: seven cargo types, each box size from 1 to 32 SCU, one load with no box size, two pick ups and two drop offs. It uses real stations from your synced list so it can be planned.</p>' +
      '<div class="row"><button class="btn" data-action="demo-add">Add the demo job</button><button class="btn" data-action="demo-remove">Remove it</button></div></div>' +
      (ui.debugAvailable ? '<div class="tile span-4"><h2>Debug report</h2><p class="muted small" style="max-width:70ch">Saves your jobs, the plan as worked out, your settings and pictures of the Jobs and Plan tabs into the checks/reports folder in the project. Nothing is sent anywhere. The window flicks through the tabs for a few seconds while it works.</p>' +
        '<div class="row"><button class="btn" data-action="debug-report"' + (ui.debugBusy ? ' disabled' : '') + '>' + (ui.debugBusy ? 'Saving' : 'Save debug report') + '</button></div></div>' : '') +
      '<div class="tile outline span-4">' +
      '<p class="muted small" style="margin:0">Ship, location and mission data from api.star-citizen.wiki. Unofficial fan project, not affiliated with Cloud Imperium Games.</p></div>' +
      '</div>'
    );
  }

  function render() {
    applyAppearance();
    distanceCache = new Map();
    const scored = scoreAll();
    const tabs = [['plan', state.run ? 'Run' : 'Plan'], ['jobs', 'Jobs'], ['fleet', 'Fleet'], ['loadout', 'Loadout'], ['settings', 'Settings']];
    if (!tabs.some(([id]) => id === ui.tab)) ui.tab = 'plan';
    $('#tabs').innerHTML = tabs.map(([id, label]) => '<button data-action="tab" data-id="' + id + '" class="' + (ui.tab === id ? 'on' : '') + '">' + label + '</button>').join('');
    const views = { plan: viewPlan, jobs: viewJobs, fleet: viewFleet, loadout: viewLoadout, settings: viewSettings };
    $('#view').innerHTML = views[ui.tab](scored);
    $('#status').textContent = ui.status;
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
    ui.tab = 'jobs';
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
      ui.tab = 'jobs';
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
    ui.missilesError = Array.isArray(result.missiles) ? (result.missiles.length ? '' : 'the wiki returned no missiles') : result.missilesError || 'no reply';
    state.weaponsVersion = result.version || '';
    save();
    return true;
  }

  const actions = {
    tab: (id) => { ui.tab = id; render(); },
    paste: () => readContract('clipboard'),
    'open-image': () => readContract('file'),
    'new-contract': () => openDraft({ status: state.defaultStatus, riskLevel: 0, warnings: [], rawText: '' }, {}),
    toggle: (id) => { ui.open.has(id) ? ui.open.delete(id) : ui.open.add(id); render(); },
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
      build.picks[key] = uuid || '';
      state.builds[ui.loadoutShipID] = build;
      save(); render();
    },
    'build-reset': () => { state.builds[ui.loadoutShipID] = { goal: buildFor(ui.loadoutShipID).goal, picks: {} }; save(); render(); },
    'weapons-sync': async () => {
      if (ui.loadoutBusy) return;
      ui.loadoutBusy = true; setStatus('Getting guns and missiles from the wiki'); render();
      const ok = await fetchWeapons();
      ui.loadoutBusy = false;
      setStatus(!ok ? 'Could not get the parts list. Check your connection.' : ui.missilesError ? state.weapons.length + ' guns saved. Missiles could not be fetched: ' + ui.missilesError : state.weapons.length + ' guns and ' + state.missiles.length + ' missiles saved for offline use');
      render();
    },
    'loadout-sync': async () => {
      const id = ui.loadoutShipID;
      if (!id || ui.loadoutBusy) return;
      ui.loadoutBusy = true; setStatus('Getting the loadout from the wiki'); render();
      const result = await api.syncLoadout(id);
      if (!state.weapons.length || !state.missiles.length) await fetchWeapons(); // the first loadout also brings the parts list
      ui.loadoutBusy = false;
      if (result && result.ok) {
        state.loadouts[id] = result.loadout;
        save();
        setStatus(result.loadout.known ? 'Loadout saved for offline use' : 'The wiki has no weapon list for this ship');
      } else {
        setStatus('Could not get the loadout: ' + ((result && result.error) || 'no answer') + '. Check your connection.');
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

  document.addEventListener('change', (event) => {
    const el = event.target;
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
    } else if (el.dataset.buildGoal !== undefined) {
      state.builds[ui.loadoutShipID] = { goal: el.value, picks: {} }; // a new goal starts clean
      save(); render();
    } else if (el.dataset.loadoutShip !== undefined) {
      ui.loadoutShipID = el.value;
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
    if (key) ui[key] = event.target.open;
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
    const shot = async (name) => { await new Promise((r) => setTimeout(r, 300)); await api.selfTestShot(name); };
    if (info.vehicles) applyVehicles(info.vehicles);
    if (info.loadouts) {
      state.loadouts = info.loadouts;
      if (Array.isArray(info.weapons)) state.weapons = info.weapons;
      else if (info.weapons) { state.weapons = info.weapons.guns || []; state.missiles = info.weapons.missiles || []; }
      for (const id of Object.keys(info.loadouts)) { ui.loadoutShipID = id; ui.tab = 'loadout'; render(); await shot('L-' + id); window.scrollTo(0, 460); await shot('L-' + id + '-lower');
        const goTo = (text) => { const h = [...document.querySelectorAll('h2')].find((x) => x.textContent === text); if (h) window.scrollTo(0, h.closest('.tile').offsetTop - 70); return !!h; };
        if (goTo('Your build')) {
          const hereBefore = state.currentLocationID;
          await shot('L-' + id + '-build');
          const at = (name) => { const l = state.locations.find((x) => x.name === name); if (l) pickHere('place', 'loc:' + l.id); return !!l; };
          if (at('Area18')) {
            state.builds[id] = { goal: 'energy', picks: {} }; render(); goTo('Your build'); await shot('L-' + id + '-build-energy-near');
            state.buyFrom = 'cheapest'; render(); goTo('Your build'); await shot('L-' + id + '-build-energy-cheapest');
            at('Checkmate'); render(); goTo('Your build'); await shot('L-' + id + '-build-energy-cheapest-pyro');
            state.buyFrom = 'nearest'; at('Area18');
          }
          state.builds[id] = { goal: 'sustained', picks: {} };
          const buttons = () => [...document.querySelectorAll('.mount .change')];
          render(); if (buttons()[0]) { buttons()[0].click(); goTo('Weapons'); await shot('L-' + id + '-panel-gun');
            const tryIt = [...document.querySelectorAll('.panel tr')].find((tr) => /Attrition/.test(tr.textContent)); if (tryIt) { tryIt.querySelector('.try').click(); goTo('Weapons'); await shot('L-' + id + '-panel-gun-picked'); }
            buttons()[0].click(); }
          if (buttons()[1]) { buttons()[1].click(); goTo('Weapons'); window.scrollBy(0, 200); await shot('L-' + id + '-panel-missile'); buttons()[1].click(); }
          goTo('Your build'); await shot('L-' + id + '-build-by-hand');
          const was = state.ground; state.ground = 'dark'; document.documentElement.dataset.ground = 'dark'; render(); goTo('Your build'); await shot('L-' + id + '-build-dark'); window.scrollTo(0, 0); await shot('L-' + id + '-top-dark'); state.ground = was; document.documentElement.dataset.ground = was;
          ui.open.clear(); state.builds = {}; state.currentLocationID = hereBefore; ui.here = { system: '', bodyID: null };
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
    ui.tab = 'jobs'; render(); await shot('3-jobs');
    if (state.contracts[0]) { ui.open.add(state.contracts[0].id); render(); await shot('4-jobs-why'); ui.open.clear(); }
    ui.tab = 'fleet'; render(); await shot('5-fleet');
    ui.tab = 'settings'; render(); await shot('7-settings');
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
      const mine = state.contracts.length; openDraft(draft, {}); saveDraft(); setStatus('Self-test: saved rows = ' + JSON.stringify((state.contracts[mine] || {}).lines)); ui.tab = 'jobs'; render(); await shot('8c-saved');
    }
    ui.tab = 'plan'; actions['run-start']();
    if (state.run) { actions['run-stop']('0'); if (state.run.steps[1]) state.run.steps[1].actions[0].done = true; syncRunProgress(); render(); }
    await shot('9-run');
    if (state.run) { state.run.steps.forEach((st) => st.actions.forEach((a) => { a.done = true; })); syncRunProgress(); render(); }
    await shot('10-run-complete');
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
