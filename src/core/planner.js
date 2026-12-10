// Job planner: which offered contracts are worth accepting together, in which
// order to fly the stops, and with which ship.
//
// "Efficient" means value per minute. Time is quantum travel for the whole
// route, plus the player's own allowance for each stop. A stop at an external
// freight elevator and a stop that needs a hangar landing take different
// times, so the allowance is looked up per station (input.stopMinutes).
// Both default to 0, because loading time depends on the player.
//
// How picky the plan is comes from `pickiness`, 0 to 1:
//   1   only the single best rate. Usually one job or one tight cluster.
//   0.5 (default) also take add-on jobs that earn at least half the best rate
//       for the extra time they cost.
//   0   take everything that fits, shortest route.
// Technically: first find the best achievable rate, then choose the set that
// maximises value minus (pickiness x best rate x minutes).
//
// Rules the planner respects:
//  - contracts already accepted are always in the plan; offers are optional
//  - a cargo line is loaded whole and must be picked up before it is delivered
//  - the hold never exceeds the ship's cargo capacity at any point
//  - containers must fit the ship's cargo grid
//  - a ship marked externalOnly (it cannot land with cargo) is kept away from
//    stations known to have no external freight elevators; unknown is allowed
//  - a contract with an unknown location or distance is left out, with a reason
//
// Pure logic, no window or network. Covered by test/run-tests.js.
(function (root) {
  'use strict';

  const SEARCH_BUDGET = 60000; // route states explored before settling for the best found
  const EXHAUSTIVE_LIMIT = 8; // offers: up to this many, every combination is tried
  const MAX_LOADS = 30; // loads routed together; more than this is refused with a plain reason

  // One line per cargo movement: { contractID, cargo, qty, from, to }.
  // Returns null when a quantity or stop is unclear.
  // The loads of a contract as rows: [{ cargo, qty, fromStationID, toStationID }].
  // Jobs saved by the current form carry their rows in contract.lines. Older
  // jobs carry stops, where a drop off is paired with the first pick up of
  // the same cargo (a weaker rule, kept only so old jobs still plan).
  function cargoRows(contract) {
    if (Array.isArray(contract.lines) && contract.lines.length) {
      // box is the box size of this one load, when it differs from the contract's (optional).
      // A package (a box or item with no SCU amount) takes no hold space: qty 0, package true.
      return contract.lines.map((l) => Object.assign({ cargo: l.cargo || contract.cargoName || 'cargo', qty: l.package ? 0 : typeof l.qty === 'number' ? l.qty : null, fromStationID: l.fromStationID, toStationID: l.toStationID, box: l.box || null }, l.package ? { package: true } : {}));
    }
    const drops = contract.dropoffStops || [];
    const picks = contract.pickupStops || [];
    if (drops.length > 1 || picks.length > 1) {
      return drops.map((drop) => {
        const pick = picks.find((p) => p.cargo && drop.cargo && p.cargo.toLowerCase() === drop.cargo.toLowerCase()) || picks[0];
        return {
          cargo: drop.cargo || contract.cargoName || 'cargo',
          qty: typeof drop.total === 'number' ? drop.total : null,
          fromStationID: (pick && pick.stationID) || contract.originStationID,
          toStationID: drop.stationID || contract.destinationStationID,
        };
      });
    }
    return [{ cargo: contract.cargoName || 'cargo', qty: contract.quantity > 0 ? contract.quantity : null, fromStationID: contract.originStationID, toStationID: contract.destinationStationID }];
  }

  // The same rows in the planner's own shape, or null when one cannot be planned.
  function cargoLinesFor(contract) {
    const lines = cargoRows(contract).map((r) => Object.assign({ contractID: contract.id, cargo: r.cargo, qty: r.qty, from: r.fromStationID, to: r.toStationID }, r.box ? { box: r.box } : {}, r.package ? { package: true } : {}));
    if (!lines.length || lines.some((l) => l.qty == null || !l.from || !l.to)) return null;
    return lines;
  }

  // Shortest route that picks up and delivers every line without overfilling
  // the hold. distance(a, b) returns metres or null. start may be null (begin
  // at the first pickup). Returns { distance, steps, peakLoad } or null.
  function bestRoute(lines, capacity, start, distance) {
    const n = lines.length;
    if (!n) return { distance: 0, steps: [], peakLoad: 0 };
    if (n > MAX_LOADS || lines.some((l) => l.qty > capacity)) return null;
    const all = (1 << n) - 1;
    const memo = new Map();
    let best = null;
    let budget = SEARCH_BUDGET;

    // What happens on arriving at a station: unload everything for here, then
    // load what starts here, largest first, as long as it fits.
    function visit(station, loaded, delivered, load) {
      const unload = [];
      const pickUp = [];
      for (let i = 0; i < n; i++) {
        if (loaded & (1 << i) && lines[i].to === station) {
          unload.push(i);
          load -= lines[i].qty;
        }
      }
      for (const i of unload) {
        loaded &= ~(1 << i);
        delivered |= 1 << i;
      }
      const waiting = [];
      for (let i = 0; i < n; i++) {
        if (!(loaded & (1 << i)) && !(delivered & (1 << i)) && lines[i].from === station) waiting.push(i);
      }
      waiting.sort((a, b) => lines[b].qty - lines[a].qty);
      for (const i of waiting) {
        if (load + lines[i].qty > capacity) continue;
        load += lines[i].qty;
        if (lines[i].to === station) {
          delivered |= 1 << i; // same-station job: handed straight over
          load -= lines[i].qty;
          unload.push(i);
        } else {
          loaded |= 1 << i;
        }
        pickUp.push(i);
      }
      return { loaded, delivered, load, unload, pickUp };
    }

    function search(at, loaded, delivered, load, travelled, steps, peak) {
      if (delivered === all) {
        if (!best || travelled < best.distance) best = { distance: travelled, steps: steps.slice(), peakLoad: peak };
        return;
      }
      if (best && travelled >= best.distance) return;
      if (--budget < 0) return;
      const key = at + '|' + loaded + '|' + delivered;
      const seen = memo.get(key);
      if (seen != null && seen <= travelled) return;
      memo.set(key, travelled);

      const options = new Set();
      for (let i = 0; i < n; i++) {
        if (delivered & (1 << i)) continue;
        if (loaded & (1 << i)) options.add(lines[i].to);
        else if (load + lines[i].qty <= capacity || lines.some((l, j) => loaded & (1 << j) && l.to === lines[i].from)) options.add(lines[i].from);
      }
      const moves = [];
      for (const station of options) {
        const leg = at == null ? 0 : station === at ? 0 : distance(at, station);
        if (leg == null) continue;
        moves.push({ station, leg });
      }
      moves.sort((a, b) => a.leg - b.leg);
      for (const move of moves) {
        const after = visit(move.station, loaded, delivered, load);
        if (!after.unload.length && !after.pickUp.length) continue;
        steps.push({ stationID: move.station, unload: after.unload, load: after.pickUp, holdAfter: after.load, leg: move.leg });
        search(move.station, after.loaded, after.delivered, after.load, travelled + move.leg, steps, Math.max(peak, after.load, load));
        steps.pop();
      }
    }

    search(start || null, 0, 0, 0, 0, [], 0);
    return best;
  }

  function priorityWeights(priority) {
    if (priority === 'AUEC Rep') return { credits: 0.2, rep: 0.8 };
    if (priority === 'AUEC Credits') return { credits: 0.8, rep: 0.2 };
    if (priority === 'Fastest Rank') return { credits: 0, rep: 1 };
    return { credits: 0.5, rep: 0.5 };
  }

  // Plans for one ship.
  // input: { contracts, mandatoryIDs, ship, startStationID, legDistance, hasPosition,
  //          priority, minutesPerStop, maxContracts }
  function planForShip(input) {
    const ship = input.ship;
    const capacity = ship.cargoCapacity || 0;
    const mandatoryIDs = new Set(input.mandatoryIDs || []);
    const distance = (a, b) => {
      const leg = input.legDistance(a, b);
      return leg ? leg.distance : null;
    };
    const skipped = [];
    const usable = [];

    for (const contract of input.contracts) {
      const lines = cargoLinesFor(contract);
      let reason = null;
      let shipLimit = true; // false when the problem is the contract's data, not this ship
      if (!lines) reason = 'Cargo amounts or stops are unclear. Edit the contract to complete them.';
      else if (lines.some((l) => !input.hasPosition(l.from) || !input.hasPosition(l.to))) reason = 'A location is not matched, so its distance is unknown.';
      else if (!(capacity > 0) && !lines.every((l) => l.package)) reason = ship.name + ' has no cargo hold.';
      else if (lines.some((l) => l.qty > capacity)) reason = 'Too big for ' + ship.name + ': one load is ' + Math.max(...lines.map((l) => l.qty)) + ' SCU, the hold is ' + capacity + ' SCU.';
      else if (!lines.every((l) => l.package) && contract.containerSize && ship.maxContainerSCU != null && contract.containerSize > ship.maxContainerSCU) {
        reason = 'Uses ' + contract.containerSize + ' SCU containers. ' + ship.name + ' takes up to ' + ship.maxContainerSCU + ' SCU.';
      } else if (contract.requiresExternalCargo && !ship.externalCargo) reason = ship.name + ' cannot carry external cargo.';
      else if (ship.externalOnly && input.hasExternalFreight) {
        const stops = [...new Set([].concat(...lines.map((l) => [l.from, l.to])))];
        // Only a known "no" rules a stop out. Unknown is allowed, because the
        // facility data is incomplete; the app shows a warning for those stops.
        const without = stops.filter((id) => input.hasExternalFreight(id) === false);
        if (without.length) {
          const names = without.map((id) => (input.stationName ? input.stationName(id) : id)).join(', ');
          reason = ship.name + ' can only load at external freight elevators. None at: ' + names + '.';
        }
      }
      if (reason && (!lines || lines.some((l) => !input.hasPosition(l.from) || !input.hasPosition(l.to)))) shipLimit = false;
      if (reason) skipped.push({ contractID: contract.id, reason, blocked: true, shipLimit });
      else usable.push({ contract, lines });
    }

    // A ship that cannot carry something already accepted is not a real option.
    const stuck = skipped.find((s) => s.shipLimit && mandatoryIDs.has(s.contractID));
    if (stuck) return { ship, ok: false, reason: 'Cannot carry a contract you already accepted. ' + stuck.reason, skipped };

    const maxCredits = Math.max(0, ...usable.map((u) => u.contract.credits || 0));
    const maxRep = Math.max(0, ...usable.map((u) => u.contract.rep || 0));
    const weights = priorityWeights(input.priority);
    const valueOf = (c) => {
      const credits = maxCredits > 0 ? (c.credits || 0) / maxCredits : 0;
      const rep = maxRep > 0 ? (c.rep || 0) / maxRep : credits; // no rep data: credits stand in
      let value = credits * weights.credits + rep * weights.rep;
      if (input.priority === 'Safe Route') value *= Math.max(0.3, 1 - (c.riskLevel || 0) * 0.12);
      return value;
    };

    const speed = ship.quantumSpeed > 0 ? ship.quantumSpeed : null;
    const flatStop = Math.max(0, input.minutesPerStop || 0);
    const stopMinutes = (stationID) => (typeof input.stopMinutes === 'function' ? Math.max(0, input.stopMinutes(stationID) || 0) : flatStop);

    function evaluate(set) {
      const lines = [].concat(...set.map((u) => u.lines));
      const route = bestRoute(lines, capacity, input.startStationID || null, distance);
      if (!route) return null;
      const quantum = speed ? route.distance / speed / 60 : null;
      const stopTime = route.steps.reduce((sum, step) => sum + stopMinutes(step.stationID), 0);
      const minutes = (quantum == null ? 0 : quantum) + stopTime;
      const value = set.reduce((sum, u) => sum + valueOf(u.contract), 0);
      return { set, lines, route, quantumMinutes: quantum, stopMinutes: stopTime, minutes, value, rate: value / Math.max(1, minutes) };
    }

    // Whether a plan's cargo can be laid out so nothing is ever in the way of
    // loading or unloading (input.loadCheck, from the hold layout). Checked only
    // for plans about to be chosen, and remembered, because a layout takes a moment.
    const loadChecked = new Map();
    function loadOk(plan) {
      if (!plan || typeof input.loadCheck !== 'function') return true;
      if (plan.lines.every((l) => l.package)) return true;
      const key = plan.set.map((u) => u.contract.id).sort().join('|');
      if (!loadChecked.has(key)) loadChecked.set(key, !!input.loadCheck(ship, { lines: plan.lines, steps: plan.route.steps }));
      return loadChecked.get(key);
    }
    const NO_CLEAN_LOAD = 'Does not fit with the others without moving cargo mid-route.';

    const mandatory = usable.filter((u) => mandatoryIDs.has(u.contract.id));
    const offers = usable.filter((u) => !mandatoryIDs.has(u.contract.id));
    const room = Math.max(0, (input.maxContracts || 10) - mandatory.length);
    const mandatoryPlan = mandatory.length ? evaluate(mandatory) : null;
    const mandatoryFits = !mandatory.length || !!mandatoryPlan;

    // Finds the best set of offers under a scoring rule.
    function choose(score) {
      const better = (a, b) => !b || score(a) > score(b) + 1e-12 || (Math.abs(score(a) - score(b)) <= 1e-12 && a.minutes < b.minutes);
      let top = mandatoryPlan;
      if (offers.length <= EXHAUSTIVE_LIMIT) {
        for (let mask = 1; mask < 1 << offers.length; mask++) {
          const picked = offers.filter((_, i) => mask & (1 << i));
          if (picked.length > room) continue;
          const candidate = evaluate(mandatory.concat(picked));
          if (candidate && better(candidate, top) && loadOk(candidate)) top = candidate;
        }
        return top;
      }
      // Many offers: add whichever helps most until nothing does.
      let chosen = [];
      for (;;) {
        let step = null;
        for (const offer of offers) {
          if (chosen.includes(offer) || chosen.length >= room) continue;
          const candidate = evaluate(mandatory.concat(chosen, [offer]));
          if (candidate && (!step || better(candidate, step.plan)) && loadOk(candidate)) step = { plan: candidate, offer };
        }
        if (!step || (top && !better(step.plan, top))) break;
        top = step.plan;
        chosen = chosen.concat([step.offer]);
      }
      return top;
    }

    // Accepted jobs that cannot be loaded cleanly together: this ship is not an
    // option, and the job to abandon is named when dropping one would fix it.
    if (mandatoryPlan && !loadOk(mandatoryPlan)) {
      const byValue = mandatory.slice().sort((a, b) => (a.contract.credits || 0) - (b.contract.credits || 0));
      const fix = byValue.find((u) => {
        const rest = mandatory.filter((m) => m !== u);
        return !rest.length || loadOk(evaluate(rest));
      });
      const name = (c) => c.title || c.cargoName || 'a job';
      const reason = 'Your accepted jobs cannot all be loaded in the ' + ship.name + ' without moving cargo mid-route. ' +
        (fix ? 'Abandon ' + name(fix.contract) + ' and the rest fit.' : 'Abandon one or more of them.');
      return { ship, ok: false, reason, abandonID: fix ? fix.contract.id : null, skipped };
    }

    // Pass 1: the best rate available. Pass 2: the set worth taking at this pickiness.
    const pickiness = input.pickiness == null ? 0.5 : Math.max(0, Math.min(1, input.pickiness));
    const topRate = choose((p) => p.rate);
    const threshold = topRate ? topRate.rate * pickiness : 0;
    const worth = (p) => p.value - threshold * p.minutes;
    const best = pickiness >= 1 ? topRate : choose(worth);

    if (!best) {
      const mandatoryLoads = mandatory.reduce((sum, u) => sum + u.lines.length, 0);
      const why = !mandatory.length || mandatoryFits ? 'No contract can be planned with ' + ship.name + '.'
        : mandatoryLoads > MAX_LOADS ? 'Your accepted contracts have ' + mandatoryLoads + ' loads between them. The planner routes up to ' + MAX_LOADS + ' at once, so finish or remove some first.'
        : 'Your accepted contracts do not all fit in ' + ship.name + ' on one route.';
      return { ship, ok: false, reason: why, skipped };
    }

    // Say why each remaining offer was left out.
    const inPlan = new Set(best.set.map((u) => u.contract.id));
    for (const offer of offers) {
      if (inPlan.has(offer.contract.id)) continue;
      const withIt = best.set.length - mandatory.length >= room ? null : evaluate(best.set.concat([offer]));
      let reason;
      if (withIt && !loadOk(withIt)) reason = NO_CLEAN_LOAD;
      else if (!withIt) {
        reason = best.set.length - mandatory.length >= room ? 'Contract limit reached.'
          : best.lines.length + offer.lines.length > MAX_LOADS ? 'Too many loads to route together: the planner handles up to ' + MAX_LOADS + ' at once.'
          : 'No room in the hold alongside the others on any route.';
      }
      else {
        const extra = withIt.minutes - best.minutes;
        reason = 'Not worth the detour: adds about ' + (extra < 1 ? 'under a minute' : Math.round(extra) + ' min') + ' for ' + (offer.contract.rewardKnown === false ? 'a reward that was not read.' : Math.round(offer.contract.credits || 0).toLocaleString('en-US') + ' aUEC.');
      }
      skipped.push({ contractID: offer.contract.id, reason, blocked: false });
    }

    const credits = best.set.reduce((sum, u) => sum + (u.contract.credits || 0), 0);
    const rep = best.set.reduce((sum, u) => sum + (u.contract.rep || 0), 0);
    const fuel = ship.benchmarkFuel > 0 && ship.benchmarkSeconds > 0 && speed ? (ship.benchmarkFuel / (ship.benchmarkSeconds * speed)) * best.route.distance : null;
    return {
      ship,
      ok: true,
      contractIDs: best.set.map((u) => u.contract.id),
      acceptIDs: best.set.filter((u) => !mandatoryIDs.has(u.contract.id)).map((u) => u.contract.id),
      lines: best.lines,
      steps: best.route.steps,
      distance: best.route.distance,
      peakLoad: best.route.peakLoad,
      quantumMinutes: best.quantumMinutes,
      stopMinutes: best.stopMinutes,
      minutes: best.minutes,
      credits,
      rep,
      fuel,
      rate: best.rate,
      creditsPerHour: best.minutes > 0 ? (credits / Math.max(1, best.minutes)) * 60 : null,
      skipped,
    };
  }

  // Plans for several ships and returns them best first.
  function plan(input) {
    const plans = input.ships.map((ship) => planForShip(Object.assign({}, input, { ship })));
    plans.sort((a, b) => (b.ok ? 1 : 0) - (a.ok ? 1 : 0) || (b.rate || 0) - (a.rate || 0) || (b.credits || 0) - (a.credits || 0));
    return plans;
  }

  const api = { cargoRows, cargoLinesFor, bestRoute, planForShip, plan };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.HC = root.HC || {};
  root.HC.planner = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
