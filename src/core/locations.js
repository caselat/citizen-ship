// Location names and distances.
//
// Two jobs:
//  1. Match messy text read from a screenshot ("Ruin Station above Pyro VI.")
//     to a real location name from the wiki API ("Ruin Station").
//  2. Measure the straight-line distance between two locations from their
//     starmap positions, which is what quantum travel time is based on.
//
// Location records come from /api/locations/positions:
//   { id, name, type, system, parentID, x, y, z }
// Pure logic, no window or network. Covered by test/run-tests.js.
(function (root) {
  'use strict';

  // Bodies you fly past rather than deliver to. A station wins over these
  // when both names appear in the same text.
  const CELESTIAL = new Set(['planet', 'moon', 'star', 'asteroid', 'jumppoint', 'solarsystem', 'anomaly']);

  // Words for comparison. Characters that text recognition mixes up are folded
  // together (5 and S, 0 and O, 1 and L), so "CRU-LS" and "CRU-L5" compare equal.
  function tokens(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/[’']s\b/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .split(' ')
      .filter(Boolean)
      // Digits and the letters readers confuse them with count as the same, on both sides of a
      // comparison: 5/s, 0/o, 1/l, and 8/b ("ArealB" for "Area18", a real read on 29 Nov 2026).
      .map((word) => word.replace(/5/g, 's').replace(/0/g, 'o').replace(/1/g, 'l').replace(/8/g, 'b'));
  }

  // Tidy-up used when no location list is available: trims punctuation.
  function cleanName(text) {
    return String(text || '').replace(/\s+/g, ' ').replace(/^[\s.,;:]+|[\s.,;:]+$/g, '');
  }

  // Edit distance, capped: returns true when a and b differ by at most one edit.
  // City spaceports by the names contracts use, and the city each belongs to.
  const SPACEPORTS = [
    [['teasa'], 'lorville'],
    [['riker', 'memorial'], 'area18'],
    [['riker'], 'area18'],
    [['august', 'dunlow'], 'orison'],
    [['dunlow'], 'orison'],
    [['new', 'babbage', 'interstellar'], 'new babbage'],
    [['nb', 'int'], 'new babbage'],
  ];

  // Short words get no free misread letter ("hdms" would take "hums"), only a letter the reader is
  // known to mistake for another: "HOMS-Thedus" for HDMS-Thedus (6 Dec 2026).
  const LOOK_ALIKE = new Set(['do', 'od', 'o0', '0o', 'd0', '0d', 'il', 'li', 'i1', '1i', 'l1', '1l', 's5', '5s', 'b8', '8b', 'g6', '6g', 'z2', '2z', 'uv', 'vu', 'mn', 'nm']);
  function oneLookAlike(a, b) {
    if (a.length !== b.length || a.length < 3) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
      if (a[i] === b[i]) continue;
      if (++diff > 1 || !LOOK_ALIKE.has(a[i] + b[i])) return false;
    }
    return diff === 1;
  }

  function withinOneEdit(a, b) {
    if (a === b) return true;
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0;
    let j = 0;
    let edits = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) {
        i++;
        j++;
        continue;
      }
      if (++edits > 1) return false;
      if (a.length > b.length) i++;
      else if (b.length > a.length) j++;
      else {
        i++;
        j++;
      }
    }
    return edits + (a.length - i) + (b.length - j) <= 1;
  }

  const isCelestial = (location) => CELESTIAL.has(String(location.type || '').toLowerCase().replace(/[^a-z]/g, ''));

  // Index of where `needle` tokens appear as a run inside `haystack`, or -1.
  function indexOfRun(haystack, needle) {
    for (let start = 0; start + needle.length <= haystack.length; start++) {
      let hit = true;
      for (let k = 0; k < needle.length; k++) {
        if (haystack[start + k] !== needle[k]) {
          hit = false;
          break;
        }
      }
      if (hit) return start;
    }
    return -1;
  }

  // Finds the real location a piece of screenshot text refers to.
  // Returns { location, how } or null when there is no confident match.
  // hint (optional): a second, possibly cut-off name for the same place, such
  // as the objective text "CRU-L5 B". It only breaks ties.
  function matchLocation(text, locations, hint) {
    // A place name is short. Anything longer is a sentence, so only its start is used.
    const words = tokens(text).slice(0, 14);
    if (!words.length || !Array.isArray(locations) || !locations.length) return null;

    const prepared = locations
      .filter((l) => l && l.name)
      .map((l) => ({ location: l, words: tokens(l.name) }))
      .filter((p) => p.words.length && p.words.join('').length >= 3);

    // 1. The real name appears word for word inside the text.
    //    Prefer stations over planets, then longer names, then earlier position.
    const contained = [];
    for (const p of prepared) {
      const at = indexOfRun(words, p.words);
      // A planet, moon or star named inside a longer phrase ("Shubin Mining
      // Facility SMO-22 on microTech") says where the place is. It is not the
      // place, so it only counts when the text is little more than its name.
      if (at >= 0 && !(isCelestial(p.location) && words.length > p.words.length + 1)) contained.push({ p, at });
    }
    // A full multi-word name found word for word is decisive. A single word
    // ("Orison", "Crusader") is weaker evidence, so the word-overlap step below
    // gets a chance first and the single word is the fallback.
    const single = contained.length && contained.every((c) => c.p.words.length === 1);
    if (contained.length && !single) {
      contained.sort(
        (a, b) =>
          (isCelestial(a.p.location) ? 1 : 0) - (isCelestial(b.p.location) ? 1 : 0) ||
          b.p.words.length - a.p.words.length ||
          a.at - b.at
      );
      return { location: contained[0].p.location, how: 'exact' };
    }

    // 1a. A region, not a place: contracts send you to "a wreck site in the Keeger Belt" or "a location in
    //    the Glaciem Ring". The spot is random, so a known place inside the region stands in for it.
    const region = regionStandIn(words, prepared);
    if (region) return region;

    // 1a2. A city spaceport by its own name, with no planet after it ("Collect from Teasa Spaceport",
    //     11 Dec 2026). The location list has only the cities.
    for (const [port, city] of words.includes('spaceport') ? SPACEPORTS : []) {
      if (indexOfRun(words, port) < 0) continue;
      const found = prepared.find((p) => p.words.join('') === tokens(city).join('') && String(p.location.type || '').toLowerCase().replace(/[^a-z]/g, '') === 'landingzone');
      if (found) return { location: found.location, how: 'spaceport' };
    }

    // 1b. A city spaceport. Contracts name it ("NB Int. Spaceport on microTech"), but the location list has
    //     only the city ("New Babbage"). Read as: the one landing zone on the planet or moon the text names.
    const port = words.indexOf('spaceport');
    if (port >= 0) {
      const named = prepared.filter((p) => ['planet', 'moon'].includes(String(p.location.type || '').toLowerCase()) && indexOfRun(words, p.words) > port);
      if (named.length === 1) {
        const zones = prepared.filter((p) => p.location.parentID === named[0].location.id && String(p.location.type || '').toLowerCase().replace(/[^a-z]/g, '') === 'landingzone');
        if (zones.length === 1) return { location: zones[0].location, how: 'spaceport' };
      }
    }

    // 2. Most of the real name's words appear, allowing one misread letter
    //    per word ("Ounlow" for "Dunlow") and any word order.
    let best = [];
    let bestScore = 0;
    for (const p of prepared) {
      if (p.words.length < 2) continue;
      let shared = 0;
      for (const w of p.words) {
        if (words.some((t) => t === w || (w.length >= 5 && withinOneEdit(t, w)) || oneLookAlike(t, w))) shared++;
      }
      const score = shared / p.words.length;
      if (shared < 2 || score < 0.75) continue;
      const weighted = score * 100 + shared;
      if (weighted > bestScore) {
        bestScore = weighted;
        best = [p];
      } else if (weighted === bestScore) {
        best.push(p);
      }
    }
    const hintText = tokens(hint).join(' ');
    const fitsHint = (p) => hintText.length >= 3 && p.words.join(' ').startsWith(hintText);
    if (best.length > 1 && best.some(fitsHint)) best = best.filter(fitsHint);
    if (best.length > 1) best = best.filter((p) => !isCelestial(p.location));
    if (best.length === 1) return { location: best[0].location, how: 'close' };

    if (single) {
      contained.sort((a, b) => (isCelestial(a.p.location) ? 1 : 0) - (isCelestial(b.p.location) ? 1 : 0) || a.at - b.at);
      return { location: contained[0].p.location, how: 'exact' };
    }

    // 3. The text is the cut-off start of exactly one real name ("Augus").
    const joined = words.join(' ');
    if (joined.length >= 4) {
      let starts = prepared.filter((p) => p.words.join(' ').startsWith(joined));
      if (starts.length > 1) starts = starts.filter((p) => !isCelestial(p.location));
      if (starts.length === 1) return { location: starts[0].location, how: 'cut-off' };
    }
    // Nothing from the main text alone. The hint is the start of the name as the
    // objectives cut it ("CRU-L5 B"). Among the places whose name starts that
    // way, the one that shares most words with the main text is the place
    // ("...Beautftul Gien Station at Crusader s L5..." picks the station, not its
    // clinic, and not the "CRU L5" Lagrange point marker the hint alone finds).
    if (hint && hint !== text) {
      const start = tokens(hint).join(' ');
      if (start.length >= 4) {
        const shared = (p) => p.words.filter((w) => words.some((t) => t === w || (w.length >= 4 && withinOneEdit(t, w)))).length;
        const ranked = prepared.filter((p) => !isCelestial(p.location) && p.words.join(' ').startsWith(start)).map((p) => ({ p, shared: shared(p) })).sort((a, b) => b.shared - a.shared);
        if (ranked.length && ranked[0].shared > 0 && (ranked.length === 1 || ranked[0].shared > ranked[1].shared)) return { location: ranked[0].p.location, how: 'cut-off' };
      }
      return matchLocation(hint, locations);
    }
    return null;
  }

  // Region -> the place that stands in for it, first one found in the location list.
  const REGIONS = [
    { name: 'Keeger Belt', words: ['keeger', 'belt'], standIns: ["People's Service Station Alpha", "People's Service Station Lambda"] },
    { name: 'Glaciem Ring', words: ['glaciem', 'ring'], standIns: ['levski', 'delamar'] },
  ];
  function regionStandIn(words, prepared) {
    for (const r of REGIONS) {
      if (indexOfRun(words, r.words) < 0) continue;
      for (const want of r.standIns) {
        const p = prepared.find((x) => x.words.join(' ') === tokens(want).join(' '));
        if (p) return { location: p.location, how: 'region', region: r.name };
      }
    }
    return null;
  }

  const hasPosition = (l) => l && [l.x, l.y, l.z].every((n) => typeof n === 'number' && isFinite(n));
  const straightLine = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2);
  const sameSystem = (a, b) => String(a.system || '').toLowerCase() === String(b.system || '').toLowerCase();

  // Quantum distance between two locations, in the API's position units
  // (metres). Within one system it is the straight line. Across systems it is
  // the flying done on each side of the jump points; the jump tunnel itself is
  // not included. Returns { distance, jumps } or null when a position is missing.
  function distanceBetween(fromID, toID, locations, jumps) {
    const byID = new Map((locations || []).map((l) => [l.id, l]));
    const from = byID.get(fromID);
    const to = byID.get(toID);
    if (!hasPosition(from) || !hasPosition(to)) return null;
    if (sameSystem(from, to)) return { distance: straightLine(from, to), jumps: 0 };

    // Breadth-first search across jump connections, fewest jumps first.
    const edges = [];
    for (const j of jumps || []) {
      const entry = byID.get(j.entryID);
      const exit = byID.get(j.exitID);
      if (!hasPosition(entry) || !hasPosition(exit)) continue;
      edges.push({ entry, exit });
      edges.push({ entry: exit, exit: entry });
    }
    let frontier = [{ at: from, distance: 0, jumps: 0 }];
    const visited = new Set([String(from.system || '').toLowerCase()]);
    for (let depth = 0; depth < 6 && frontier.length; depth++) {
      const next = [];
      let arrived = null;
      for (const state of frontier) {
        for (const edge of edges) {
          if (!sameSystem(edge.entry, state.at)) continue;
          const flown = state.distance + straightLine(state.at, edge.entry);
          if (sameSystem(edge.exit, to)) {
            const total = flown + straightLine(edge.exit, to);
            if (!arrived || total < arrived.distance) arrived = { distance: total, jumps: state.jumps + 1 };
            continue;
          }
          const key = String(edge.exit.system || '').toLowerCase();
          if (visited.has(key)) continue;
          next.push({ at: edge.exit, distance: flown, jumps: state.jumps + 1 });
        }
      }
      if (arrived) return arrived;
      next.forEach((s) => visited.add(String(s.at.system || '').toLowerCase()));
      frontier = next;
    }
    return null;
  }

  // Some places share a name across systems ("Nyx Gateway" is in Stanton and in
  // Pyro). A contract means the one in the system it was accepted in, which is
  // the system the player is in. Returns { location, ambiguous }: the namesake in
  // `system` when there is one, otherwise the location given with ambiguous
  // true, so the app can ask instead of guessing. Twins in the same system
  // cannot be told apart this way and are left alone.
  function sameNameChoice(location, locations, system) {
    if (!location) return { location, ambiguous: false };
    const key = String(location.name || '').toLowerCase();
    const twins = (locations || []).filter((l) => l && l.id !== location.id && String(l.name || '').toLowerCase() === key && !sameSystem(l, location));
    if (!twins.length) return { location, ambiguous: false };
    const want = String(system || '').toLowerCase();
    if (!want) return { location, ambiguous: true };
    const here = [location].concat(twins).filter((l) => String(l.system || '').toLowerCase() === want);
    return here.length ? { location: here[0], ambiguous: false } : { location, ambiguous: true };
  }

  // ---- Picking where you are: system, then station or planet, then outpost ----
  //
  // Built from the stored location list alone (type, system, parentID). Type
  // names follow the wiki API: Planet, Moon, Star, Manmade, LandingZone,
  // Outpost and so on. A type this code does not know is never shown as a
  // station or outpost, and a system where nothing is recognised falls back
  // to one flat list, so a change in the data cannot leave the picker empty.
  const typeKey = (location) => String((location && location.type) || '').toLowerCase().replace(/[^a-z]/g, '');
  const isBody = (location) => ['planet', 'moon'].includes(typeKey(location));
  const isStationType = (location) => typeKey(location).startsWith('manmade');
  const isSurfaceType = (location) => {
    const key = typeKey(location);
    return key === 'landingzone' || (key.startsWith('outpost') && !key.includes('invalid'));
  };
  const isPlace = (location) => isStationType(location) || isSurfaceType(location);
  const systemKey = (location) => String((location && location.system) || '').trim();
  const byName = (a, b) => a.name.localeCompare(b.name);

  function systemsOf(locations) {
    return [...new Set((locations || []).map(systemKey).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  }

  // Drops unnamed placeholder records and repeats of the same name, which
  // could not be told apart in a list anyway.
  function tidy(list) {
    const seen = new Set();
    return list
      .filter((l) => l.name && !/placeholder|^[<\[]/i.test(l.name))
      .sort(byName)
      .filter((l) => !seen.has(l.name.toLowerCase()) && seen.add(l.name.toLowerCase()));
  }

  // True when a place is listed under its planet or moon instead of as a
  // station: every landing zone and outpost on a body, and facilities on a
  // moon. The data types moon facilities and space stations alike, so a
  // station that orbits a moon is listed under that moon too.
  function underBody(location, parent) {
    if (!parent || !isBody(parent)) return false;
    return isSurfaceType(location) || (isStationType(location) && typeKey(parent) === 'moon');
  }

  // { stations, bodies, flat }. stations: places in space. bodies: planets
  // and moons with at least one place listed under them. flat: only filled
  // when nothing above was recognised.
  function placesIn(system, locations) {
    const inSystem = (locations || []).filter((l) => systemKey(l) === system);
    const byID = new Map((locations || []).map((l) => [l.id, l]));
    const parentOf = (l) => (l.parentID ? byID.get(l.parentID) : null);
    // A place inside another place (a clinic inside a station) is not a stop of its own.
    const topLevel = inSystem.filter((l) => isPlace(l) && !(parentOf(l) && isPlace(parentOf(l))));
    const stations = tidy(topLevel.filter((l) => !underBody(l, parentOf(l))));
    const bodyIDs = new Set(topLevel.filter((l) => underBody(l, parentOf(l))).map((l) => l.parentID));
    const bodies = inSystem.filter((l) => bodyIDs.has(l.id)).sort(byName);
    const flat = stations.length || bodies.length ? [] : tidy(inSystem.filter((l) => !isCelestial(l)));
    return { stations, bodies, flat };
  }

  // The places listed under a planet or moon.
  function outpostsOf(bodyID, locations) {
    const body = (locations || []).find((l) => l.id === bodyID);
    return tidy((locations || []).filter((l) => l.parentID === bodyID && underBody(l, body)));
  }

  // Where a location sits in the picker: { system, bodyID }. bodyID is set
  // when the place is listed under a planet or moon.
  // How to get to a place, in words: what it is, what it is on or near, and what to set course to.
  // { what: 'Outpost on Calliope, a moon of microTech', course: 'Set course to Calliope, then to the outpost', body (the planet or moon), planet }
  const LAGRANGE = { HUR: 'Hurston', CRU: 'Crusader', ARC: 'ArcCorp', MIC: 'microTech' };
  function placeGuide(loc, locations) {
    if (!loc) return null;
    const byID = new Map((locations || []).map((l) => [l.id, l]));
    const type = String(loc.type || '').toLowerCase().replace(/[^a-z]/g, '');
    const parent = byID.get(loc.parentID) || null;
    const ptype = parent ? String(parent.type || '').toLowerCase() : '';
    const planetOf = (body) => { let b = body; while (b && !/^planet$/i.test(b.type || '')) b = byID.get(b.parentID); return b || null; };
    if (type === 'planet' || type === 'moon') {
      return { what: 'Somewhere on ' + loc.name + ': the exact place is not known', course: 'Set course to ' + loc.name + ' and check the terminal name', body: loc, planet: planetOf(loc) };
    }
    const surface = /^outpost|^landingzone|^pointofinterest/.test(type);
    if (surface && parent && (ptype === 'moon' || ptype === 'planet')) {
      const planet = planetOf(parent);
      const on = ptype === 'moon' ? parent.name + ', a moon of ' + (planet ? planet.name : '?') : parent.name;
      const kind = type === 'landingzone' ? 'City' : 'Outpost';
      return { what: kind + ' on ' + on, course: type === 'landingzone' ? 'Set course to ' + loc.name + ' on ' + parent.name : 'Set course to ' + parent.name + ', then to ' + loc.name + ' on its surface', body: parent, planet };
    }
    if (parent && (ptype === 'moon' || ptype === 'planet')) {
      return { what: 'Station orbiting ' + parent.name, course: 'Set course to ' + loc.name + ' directly', body: parent, planet: planetOf(parent) };
    }
    const l = /^([A-Z]{3})-L(\d)\b/.exec(loc.name || '');
    if (l && LAGRANGE[l[1]]) {
      const planet = (locations || []).find((x) => x.name === LAGRANGE[l[1]]) || null;
      return { what: 'Station at ' + LAGRANGE[l[1]] + "'s L" + l[2] + ' point, in open space', course: 'Set course to ' + loc.name + ' directly', body: null, planet };
    }
    if (/gateway|jump ?point/i.test(loc.name || '')) return { what: 'Station at the jump point', course: 'Set course to ' + loc.name + ' directly', body: null, planet: null };
    return { what: 'Station in open space', course: 'Set course to ' + loc.name + ' directly', body: null, planet: null };
  }

  function pickerPath(locationID, locations) {
    const location = (locations || []).find((l) => l.id === locationID);
    if (!location) return null;
    const parent = location.parentID ? locations.find((l) => l.id === location.parentID) : null;
    return { system: systemKey(location), bodyID: underBody(location, parent) ? parent.id : null };
  }

  // Names offered while typing a pick up or drop off: every station, landing
  // zone and outpost, without the places inside them.
  function stopNames(locations) {
    const byID = new Map((locations || []).map((l) => [l.id, l]));
    const top = (locations || []).filter((l) => isPlace(l) && !(l.parentID && byID.get(l.parentID) && isPlace(byID.get(l.parentID))));
    return tidy(top.length ? top : (locations || []).filter((l) => !isCelestial(l))).map((l) => l.name);
  }

  // Jump connections the game has but the downloaded list may lack. Nyx and
  // Stanton are joined directly (a placeholder since 4.4.0): on the Nyx side the
  // gate is still named for Castra, and on the Stanton side it reuses the Magnus
  // gate (starcitizen.tools, Stanton - Nyx jump point). Added only when both ends
  // are in the location list and the two systems are not already joined.
  const KNOWN_JUMPS = [{ from: ['nyx', 'Nyx - Castra Jump Point'], to: ['stanton', 'Stanton - Magnus Jump Point'] }];
  function withKnownJumps(jumps, locations) {
    const list = (jumps || []).slice();
    const sysOf = (s) => String(s || '').toLowerCase();
    const joined = (a, b) => list.some((j) => (sysOf(j.entrySystem) === a && sysOf(j.exitSystem) === b) || (sysOf(j.entrySystem) === b && sysOf(j.exitSystem) === a));
    for (const k of KNOWN_JUMPS) {
      if (joined(k.from[0], k.to[0])) continue;
      const find = ([system, name]) => (locations || []).find((l) => sysOf(l.system) === system && l.name === name && typeof l.x === 'number');
      const a = find(k.from);
      const b = find(k.to);
      if (a && b) list.push({ entryID: a.id, exitID: b.id, entrySystem: k.from[0], exitSystem: k.to[0], sizeClass: 'L', added: true });
    }
    return list;
  }

  const api = { tokens, cleanName, matchLocation, sameNameChoice, distanceBetween, systemsOf, placesIn, outpostsOf, pickerPath, placeGuide, stopNames, withKnownJumps };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.HC = root.HC || {};
  root.HC.locations = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
