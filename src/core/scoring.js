// Scoring engine. Plain JavaScript with no dependencies, so it runs the same
// in the app window and in Node (see test/run-tests.js).
//
// Score = 60% contract value + 40% ship suitability, 0 to 100.
// A ship that cannot do the job scores 0 and lists why.
//
// TIME is quantum travel only: route distance divided by the ship's quantum
// speed. Loading, unloading and docking are NOT estimated, because they depend
// on the player. When a distance is unknown the time is unknown (null), never
// a made-up number.
(function (root) {
  'use strict';

  const PRIORITIES = ['AUEC Rep', 'AUEC Credits', 'Balanced', 'Safe Route', 'Fastest Rank'];
  const GM = 1e9; // metres in a gigametre

  // Ordered, de-duplicated station IDs for a contract: every pickup, then every
  // drop-off. Stops saved from a multi-cargo contract carry a stationID. Older
  // contracts fall back to the single origin and destination.
  function routeStopIDs(contract) {
    const ids = [];
    const add = (id) => {
      if (id && id !== 'unknown' && !ids.includes(id)) ids.push(id);
    };
    const pickups = (contract.pickupStops || []).map((s) => s && s.stationID).filter(Boolean);
    const dropoffs = (contract.dropoffStops || []).map((s) => s && s.stationID).filter(Boolean);
    if (pickups.length) pickups.forEach(add);
    else add(contract.originStationID);
    if (dropoffs.length) dropoffs.forEach(add);
    else add(contract.destinationStationID);
    return ids;
  }

  // Total quantum distance for a contract: from the current location (when set)
  // to the first stop, then stop to stop.
  // legDistance(fromStationID, toStationID) returns { distance, jumps } or null.
  // Returns { distance, jumps } in metres, or null if any leg is unknown.
  function routeDistance(contract, currentLocationID, legDistance) {
    const stops = routeStopIDs(contract);
    if (stops.length < 2 || typeof legDistance !== 'function') return null;
    const path = currentLocationID && currentLocationID !== 'auto' && currentLocationID !== stops[0] ? [currentLocationID].concat(stops) : stops;
    let distance = 0;
    let jumps = 0;
    for (let i = 1; i < path.length; i++) {
      const leg = legDistance(path[i - 1], path[i]);
      if (!leg) return null;
      distance += leg.distance;
      jumps += leg.jumps || 0;
    }
    return { distance, jumps };
  }

  // Minutes of quantum travel for a ship over a distance, or null if unknown.
  function quantumMinutes(distance, quantumSpeed) {
    if (!(distance >= 0) || !(quantumSpeed > 0)) return null;
    return distance / quantumSpeed / 60;
  }

  // Quantum fuel for a ship over a distance, scaled from the API's benchmark
  // trip (fuel used, seconds taken and speed give fuel per metre). Null if unknown.
  function quantumFuel(distance, ship) {
    if (!(distance >= 0) || !(ship.benchmarkFuel > 0) || !(ship.benchmarkSeconds > 0) || !(ship.quantumSpeed > 0)) return null;
    return (ship.benchmarkFuel / (ship.benchmarkSeconds * ship.quantumSpeed)) * distance;
  }

  // Highest and lowest values across the WHOLE catalogue, so a ship scores the
  // same whether or not other ships are ticked as owned.
  function fleetStats(ships) {
    const times = ships.map((s) => s.benchmarkSeconds).filter((v) => v > 0);
    const fuels = ships.map((s) => s.benchmarkFuel).filter((v) => v > 0);
    const hulls = ships.map((s) => s.hullHP || 0);
    const speeds = ships.map((s) => s.quantumSpeed).filter((v) => v > 0).sort((a, b) => a - b);
    return {
      minTripSeconds: times.length ? Math.min(...times) : 0,
      maxTripSeconds: times.length ? Math.max(...times) : 0,
      minTripFuel: fuels.length ? Math.min(...fuels) : 0,
      maxTripFuel: fuels.length ? Math.max(...fuels) : 0,
      maxHull: hulls.length ? Math.max(...hulls) : 0,
      // A typical quantum speed, used to compare contracts with each other
      // before a ship is chosen.
      medianQuantumSpeed: speeds.length ? speeds[Math.floor(speeds.length / 2)] : 0,
    };
  }

  // How contracts in the queue are compared with each other.
  // If every contract has a known distance: pay per minute of quantum travel
  // at a typical ship speed (never less than one minute, so a very short hop
  // does not look infinitely valuable). Otherwise: plain pay per contract.
  function contractStats(contracts, distanceOf, stats) {
    const distances = contracts.map((c) => distanceOf(c));
    const byTime = contracts.length > 0 && stats.medianQuantumSpeed > 0 && distances.every((d) => d && d.distance >= 0);
    const minutesOf = (c) => {
      const d = byTime ? distanceOf(c) : null;
      if (!d) return 1;
      return Math.max(1, quantumMinutes(d.distance, stats.medianQuantumSpeed));
    };
    let maxCredits = 0;
    let maxRep = 0;
    for (const c of contracts) {
      const minutes = minutesOf(c);
      maxCredits = Math.max(maxCredits, (c.credits || 0) / minutes);
      maxRep = Math.max(maxRep, (c.rep || 0) / minutes);
    }
    return { byTime, maxCredits, maxRep, minutesOf };
  }

  // 100 for the lowest value in the catalogue, 0 for the highest, on a log
  // scale so a few huge ships do not flatten everyone else. null = no data.
  function lowerIsBetter(value, lowest, highest) {
    if (!(value > 0) || !(lowest > 0) || !(highest > lowest)) return null;
    const score = ((Math.log(highest) - Math.log(value)) / (Math.log(highest) - Math.log(lowest))) * 100;
    return Math.max(0, Math.min(100, score));
  }

  function suitabilityWeights(priority) {
    if (priority === 'AUEC Credits') return { fit: 0.35, speed: 0.2, cost: 0.45 };
    if (priority === 'AUEC Rep' || priority === 'Fastest Rank') return { fit: 0.35, speed: 0.5, cost: 0.15 };
    return { fit: 0.4, speed: 0.3, cost: 0.3 };
  }

  // A job saved with one row per load can be carried a load at a time.
  const hasRows = (contract) => Array.isArray(contract.lines) && contract.lines.some((l) => typeof l.qty === 'number');
  function largestLoad(contract) {
    if (!hasRows(contract)) return contract.quantity || 0;
    return Math.max(0, ...contract.lines.map((l) => (typeof l.qty === 'number' ? l.qty : 0)));
  }

  // True when two jobs look like one contract read twice: same reward, same
  // contractor, a stop in common and a cargo in common, and no sign that they
  // differ (two different titles). Two different contracts can share a reward
  // and a stop, so this is only ever a prompt for the player, never automatic.
  function looksLikeSameContract(a, b) {
    const text = (v) => String(v || '').trim().toLowerCase();
    if (!a || !b || a === b || !(a.credits > 0) || a.credits !== b.credits) return false;
    if (!text(a.faction) || text(a.faction) !== text(b.faction)) return false;
    if (text(a.title) && text(b.title) && text(a.title) !== text(b.title)) return false;
    const cargoOf = (c) => new Set((Array.isArray(c.lines) && c.lines.length ? c.lines.map((l) => l.cargo) : String(c.cargoName || '').split(',')).map(text).filter(Boolean));
    const cargoA = cargoOf(a);
    if (![...cargoOf(b)].some((name) => cargoA.has(name))) return false;
    const stopsOf = (c) => (Array.isArray(c.lines) && c.lines.length ? [].concat(...c.lines.map((l) => [l.fromStationID, l.toStationID])) : routeStopIDs(c)).filter((id) => id && id !== 'unknown');
    const stopsA = new Set(stopsOf(a));
    return stopsOf(b).some((id) => stopsA.has(id));
  }

  // route: { distance, jumps } or null. stops: the contract's station records.
  function scoreShip(contract, ship, origin, route, priority, stats, cStats, stops) {
    const blockers = [];

    if (ship.isSpaceship === false) blockers.push('Not a spaceship');
    if (ship.productionStatus && ship.productionStatus !== 'flight-ready') {
      blockers.push('Not flight ready (' + ship.productionStatus + ')');
    }
    // A package (a box or item, no SCU amount) fits any hold. A ship with no hold can still
    // take it if there is room to stand aboard with it; the data cannot say, so it is noted, not blocked.
    const packageOnly = Array.isArray(contract.lines) && contract.lines.length > 0 && contract.lines.every((l) => l.package);
    if (packageOnly) {
      // nothing to block on size
    } else if (!(ship.cargoCapacity > 0)) {
      blockers.push('No cargo hold');
    } else if (largestLoad(contract) > ship.cargoCapacity) {
      // One load cannot be split, so a load bigger than the hold rules the ship out.
      blockers.push('Cargo too small: ' + (hasRows(contract) ? 'one load is ' + largestLoad(contract) : 'needs ' + contract.quantity) + ' SCU, holds ' + (ship.cargoCapacity || 0));
    }
    // Several loads that each fit but not all together: the ship can do the job,
    // going back for the rest. The plan works the same way, so the two agree.
    const severalTrips = ship.cargoCapacity > 0 && largestLoad(contract) <= ship.cargoCapacity && (contract.quantity || 0) > ship.cargoCapacity;
    if (!packageOnly && contract.containerSize && ship.maxContainerSCU != null && contract.containerSize > ship.maxContainerSCU) {
      blockers.push(
        'Cargo grid takes containers up to ' + ship.maxContainerSCU + ' SCU, contract uses ' + contract.containerSize + ' SCU'
      );
    }
    if (contract.requiresExternalCargo) {
      if (!ship.externalCargo) blockers.push('Ship cannot use external cargo');
      if (origin && origin.hasExternalCargo === false) blockers.push('Origin station lacks external cargo');
    }
    // A ship that cannot land with cargo needs external freight elevators at every stop.
    if (ship.externalOnly) {
      // Only a known "no" blocks. Unknown is allowed and warned about in the app.
      const without = (stops || []).filter((st) => st.hasExternalCargo === false).map((st) => st.name);
      if (without.length) blockers.push('Can only load at external freight elevators. None at: ' + without.join(', '));
    }

    const minutes = route ? quantumMinutes(route.distance, ship.quantumSpeed) : null;
    const fuel = route ? quantumFuel(route.distance, ship) : null;

    if (blockers.length) {
      return { shipID: ship.id, shipName: ship.name, score: 0, eligible: false, reasons: blockers, minutes, fuel };
    }

    const reasons = [];
    if (severalTrips) reasons.push('Too small for one trip: ' + contract.quantity + ' SCU in a ' + ship.cargoCapacity + ' SCU hold, so it goes back for the rest');

    // 1. Contract value, relative to the best contract in the queue.
    const basis = cStats.minutesOf(contract);
    const creditValue = cStats.maxCredits > 0 ? ((contract.credits || 0) / basis / cStats.maxCredits) * 100 : 0;
    const hasRep = cStats.maxRep > 0;
    const repValue = hasRep ? ((contract.rep || 0) / basis / cStats.maxRep) * 100 : creditValue;
    const repNote = !hasRep && priority !== 'AUEC Credits' ? 'No rep entered on any contract, so value uses credits' : null;

    let value;
    switch (priority) {
      case 'AUEC Rep':
        value = repValue * 0.8 + creditValue * 0.2;
        break;
      case 'AUEC Credits':
        value = creditValue * 0.8 + repValue * 0.2;
        break;
      case 'Fastest Rank':
        value = repValue;
        break;
      case 'Safe Route':
        value = (repValue * 0.5 + creditValue * 0.5) * Math.max(0.3, 1 - (contract.riskLevel || 0) * 0.12);
        break;
      default:
        value = repValue * 0.5 + creditValue * 0.5;
    }

    // 2. Ship suitability.
    // Right-sizing: the smallest ship that holds the cargo scores highest.
    let fit = 50;
    if (packageOnly) {
      fit = ship.cargoCapacity > 0 ? 80 : 30;
      reasons.push(ship.cargoCapacity > 0 ? 'A package: fits any hold' : 'A package and no cargo hold: works only if there is room to stand aboard with it');
    } else if (contract.quantity > 0 && ship.cargoCapacity > 0) {
      const utilisation = Math.min(1, contract.quantity / ship.cargoCapacity);
      // A ship that must go back for the rest is a worse fit than one that
      // takes it all: the fit is shared out over the trips it needs.
      fit = (Math.sqrt(utilisation) * 100) / (severalTrips ? Math.ceil(contract.quantity / ship.cargoCapacity) : 1);
      reasons.push('Uses ' + Math.round(utilisation * 100) + '% of its ' + ship.cargoCapacity + ' SCU hold');
      if (utilisation < 0.1) reasons.push('Far larger than this job needs');
    } else {
      reasons.push('Cargo quantity unknown, so size is not judged');
    }

    if (contract.containerSize && ship.maxContainerSCU == null) {
      reasons.push('No cargo grid data, so container size is not checked');
    }

    // Speed and cost rank ships on the API benchmark quantum trip (same trip
    // for every ship). The route's own time and fuel are shown alongside.
    let speed = 50;
    const speedScore = lowerIsBetter(ship.benchmarkSeconds, stats.minTripSeconds, stats.maxTripSeconds);
    if (speedScore != null) speed = speedScore;
    if (minutes != null) {
      reasons.push('Quantum travel for this route: ' + formatMinutes(minutes) + (speedScore != null ? ' (speed ' + Math.round(speed) + '/100)' : ''));
    } else if (speedScore != null) {
      reasons.push('Quantum speed rating ' + Math.round(speed) + '/100. Route distance unknown, so no travel time');
    } else {
      reasons.push('No quantum speed data for this ship, so speed is treated as average');
    }

    let cost = 50;
    const costScore = lowerIsBetter(ship.benchmarkFuel, stats.minTripFuel, stats.maxTripFuel);
    if (costScore != null) {
      cost = costScore;
      reasons.push(
        (fuel != null ? 'Quantum fuel for this route: about ' + Math.round(fuel) : 'Fuel economy rated on the benchmark trip') +
          ' (economy ' + Math.round(cost) + '/100)'
      );
    } else {
      reasons.push('No fuel data for this ship, so cost is treated as average');
    }

    // Toughness only matters as much as the contract is risky.
    const toughness = stats.maxHull > 0 ? Math.min(100, ((ship.hullHP || 0) / stats.maxHull) * 100) : 50;
    const risk = Math.min(1, (contract.riskLevel || 0) / 5);
    const toughnessWeight = (priority === 'Safe Route' ? 0.6 : 0.3) * risk;
    const remaining = 1 - toughnessWeight;
    if (risk > 0) {
      if (toughness >= 60) reasons.push('Tough hull for a risky contract');
      else if (toughness < 20) reasons.push('Fragile for a risky contract');
    }

    const w = suitabilityWeights(priority);
    const suitability = (fit * w.fit + speed * w.speed + cost * w.cost) * remaining + toughness * toughnessWeight;

    if (repNote) reasons.push(repNote);

    const finalScore = Math.max(0, Math.min(100, value * 0.6 + suitability * 0.4));

    return {
      shipID: ship.id,
      shipName: ship.name,
      score: Math.round(finalScore * 10) / 10,
      eligible: true,
      reasons,
      minutes,
      fuel,
      parts: { value: Math.round(value), suitability: Math.round(suitability), fit: Math.round(fit), speed: Math.round(speed), cost: Math.round(cost) },
    };
  }

  function formatMinutes(minutes) {
    if (minutes == null) return 'unknown';
    if (minutes < 1) return Math.max(1, Math.round(minutes * 60)) + ' sec';
    if (minutes < 90) return Math.round(minutes) + ' min';
    return Math.floor(minutes / 60) + ' h ' + Math.round(minutes % 60) + ' min';
  }

  function formatDistance(distance) {
    if (distance == null) return 'unknown';
    const gm = distance / GM;
    // Short hops (a station and the city below it) in thousands of kilometres, not "0 Gm".
    if (gm < 0.1) return (Math.round(distance / 1e6) * 1000).toLocaleString('en-US') + ' km';
    return (gm >= 10 ? Math.round(gm) : Math.round(gm * 10) / 10) + ' Gm';
  }

  // Scores one contract against a list of candidate ships.
  // ctx.legDistance(fromStationID, toStationID) -> { distance, jumps } | null
  // selectedShipID: 'auto' picks the best ship, otherwise that ship is used.
  function scoreContract(contract, ctx) {
    const origin = ctx.stations.find((s) => s.id === contract.originStationID) || null;
    const route = routeDistance(contract, ctx.currentLocationID, ctx.legDistance);

    const routeDisplay =
      routeStopIDs(contract)
        .map((id) => {
          const station = ctx.stations.find((st) => st.id === id);
          return station ? station.name : id;
        })
        .join(' → ') || '?';

    const stops = routeStopIDs(contract).map((id) => ctx.stations.find((st) => st.id === id) || { id, name: id, hasExternalCargo: null });

    const shipScores = ctx.candidateShips
      .map((ship) => scoreShip(contract, ship, origin, route, ctx.priority, ctx.fleetStats, ctx.contractStats, stops))
      .sort((a, b) => b.score - a.score || a.shipName.localeCompare(b.shipName));

    let chosen = shipScores[0] || { shipID: 'none', shipName: 'No ships', score: 0, eligible: false, reasons: ['No ships to choose from'], minutes: null, fuel: null };
    if (ctx.selectedShipID && ctx.selectedShipID !== 'auto') {
      chosen = shipScores.find((s) => s.shipID === ctx.selectedShipID) || chosen;
    }

    return {
      contractID: contract.id,
      route: routeDisplay,
      distance: route ? route.distance : null,
      jumps: route ? route.jumps : 0,
      quantumMinutes: chosen.minutes,
      chosen,
      shipScores,
    };
  }

  const api = {
    PRIORITIES, routeStopIDs, routeDistance, quantumMinutes, quantumFuel, fleetStats, contractStats,
    lowerIsBetter, scoreShip, scoreContract, looksLikeSameContract, formatMinutes, formatDistance,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.HC = root.HC || {};
  root.HC.scoring = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
