// Reads Star Citizen's Game.log, one line at a time, into events the app can use.
//
// The game writes Game.log in its LIVE folder while it runs, and starts a new
// one each session (the old one moves to logbackups). The app only ever reads it.
//
// Line formats are from Casey's real logs, game builds 4.3 (Oct 2025) to
// 4.10.201 (Nov 2026). What the log does NOT hold: reputation amounts, wallet
// balance, contract rewards, and the station names of pick ups and drop offs.
//
// Events:
//   { type: 'location', code, player }            you opened a terminal or inventory there
//   { type: 'accepted', missionId, title }        "Contract Accepted"
//   { type: 'objective', missionId, text }        "New Objective: Deliver 0/24 SCU of ..."
//   { type: 'contractInfo', missionId, company, generator, contract }   the game's own names for the contract
//   { type: 'ended', missionId, result, title? }  result: 'complete' | 'failed' | 'abandoned'
// Every event also has `time` (ISO text from the log) when the line has one.
// Pure logic, no window or file access. Covered by test/run-tests.js.
(function (root) {
  'use strict';

  const TIME = /^<(\d{4}-\d\d-\d\dT[\d:.]+Z)>/;
  const MISSION_ID = /MissionId: \[([0-9a-f-]{36})\]/i;

  function parseLine(line) {
    const text = String(line || '');
    const timeMatch = TIME.exec(text);
    const time = timeMatch ? timeMatch[1] : null;
    let m;

    if ((m = /<RequestLocationInventory> Player\[([^\]]*)\] requested inventory for Location\[([^\]]+)\]/.exec(text))) {
      return { type: 'location', code: m[2], player: m[1], time };
    }
    if (text.includes('<SHUDEvent_OnNotification>') && (m = /Added notification "([^"]*)"/.exec(text))) {
      const note = m[1];
      const id = MISSION_ID.exec(text);
      const missionId = id && !/^0{8}-/.test(id[1]) ? id[1] : null;
      let n;
      if ((n = /^Contract Accepted:\s+(.*?):\s*$/.exec(note))) return { type: 'accepted', missionId, title: n[1].trim(), time };
      if ((n = /^Contract (Complete|Failed):\s+(.*?):\s*$/.exec(note))) return { type: 'ended', missionId, result: n[1] === 'Complete' ? 'complete' : 'failed', title: n[2].trim(), time };
      if ((n = /^New Objective:\s+(.*?):\s*$/.exec(note))) return { type: 'objective', missionId, text: n[1].trim(), time };
      return null;
    }
    // Abandoning a contract in 4.10 writes only this (seen 29 Nov 2026), no EndMission line.
    if ((m = /<PlayerLeft> Received PlayerLeft push message for: mission_id ([0-9a-f-]{36})/i.exec(text))) {
      return { type: 'ended', missionId: m[1], result: 'abandoned', time };
    }
    if ((m = /<MissionEnded> Received MissionEnded push message for: mission_id ([0-9a-f-]{36}) - mission_state MISSION_STATE_(\w+)/i.exec(text))) {
      const result = { COMPLETED: 'complete', FAILED: 'failed' }[m[2].toUpperCase()] || 'abandoned';
      return { type: 'ended', missionId: m[1], result, time };
    }
    if ((m = /<EndMission> Ending mission for player\. MissionId\[([0-9a-f-]{36})\].*?CompletionType\[(\w+)\]/i.exec(text))) {
      const result = { Complete: 'complete', Fail: 'failed', Abandon: 'abandoned' }[m[2]];
      return result ? { type: 'ended', missionId: m[1], result, time } : null;
    }
    if ((m = /<CLocalMissionPhaseMarker::CreateMarker>.*?missionId \[([0-9a-f-]{36})\], generator name \[([^\]]*)\], contract \[([^\]]*)\]/i.exec(text))) {
      return { type: 'contractInfo', missionId: m[1], company: companyName(m[2]), generator: m[2], contract: m[3], time };
    }
    return null;
  }

  // Many lines at once; repeats of the same contract marker are dropped.
  function parseLines(lines) {
    const events = [];
    const seen = new Set();
    for (const line of lines) {
      const event = parseLine(line);
      if (!event) continue;
      if (event.type === 'contractInfo') {
        if (seen.has(event.missionId)) continue;
        seen.add(event.missionId);
      }
      events.push(event);
    }
    return events;
  }

  // "LingFamilyHauling_Hauling" -> "Ling Family Hauling". Only the company part of the generator name.
  function companyName(generator) {
    const head = String(generator || '').split('_')[0];
    return head.replace(/([a-z])([A-Z])/g, '$1 $2').trim();
  }

  // The game's contract name says its shape: "HaulCargo_AToB_Interstellar_Medium_..." is one pick up
  // to one drop off, between systems. "Multi2ToSingle" is two pick ups to one drop off.
  function contractShape(contract) {
    const parts = String(contract || '').split('_');
    if (parts[0] !== 'HaulCargo') return null;
    const route = parts[1] || '';
    let pickups = null;
    let dropoffs = null;
    let m;
    if (route === 'AToB') { pickups = 1; dropoffs = 1; }
    else if ((m = /^Multi(\d+)ToSingle$/.exec(route))) { pickups = Number(m[1]); dropoffs = 1; }
    else if ((m = /^SingleToMulti(\d+)$/.exec(route))) { pickups = 1; dropoffs = Number(m[1]); }
    return { pickups, dropoffs, interstellar: parts.includes('Interstellar') };
  }

  // The station in low orbit over each planet. These are the stations' in-game names.
  const ORBIT_STATIONS = { HUR: 'Everus Harbor', CRU: 'Seraphim Station', ARC: 'Baijini Point', MIC: 'Port Tressler' };
  const PYRO_ORBIT = { 3: 'Orbituary', 6: 'Ruin Station' };
  const SYSTEM_WORD = /^(Stanton|Nyx|Pyro)/;

  // A location code from the log to words the location list can be searched with.
  // Returns { text, system } (system '' when the code does not say), or null.
  //   Nyx_Levski -> Levski (Nyx); Stanton1_Lorville -> Lorville (Stanton)
  //   RR_HUR_L1 -> HUR-L1 (Stanton); RR_HUR_LEO -> Everus Harbor (Stanton)
  //   RR_JP_StantonPyro -> Pyro Gateway (Stanton)
  function placeFromCode(code) {
    const raw = String(code || '').trim();
    if (!raw) return null;
    let m;
    if ((m = /^RR_(HUR|CRU|ARC|MIC)_(L\d)$/.exec(raw))) return { text: m[1] + '-' + m[2], system: 'Stanton' };
    if ((m = /^RR_(HUR|CRU|ARC|MIC)_LEO$/.exec(raw))) return { text: ORBIT_STATIONS[m[1]], system: 'Stanton' };
    // Pyro rest stops: "RR_P6_LEO" orbits the sixth planet, "RR_P6_L4" is the station at its L4 point.
    if ((m = /^RR_P(\d)_LEO$/.exec(raw)) && PYRO_ORBIT[m[1]]) return { text: PYRO_ORBIT[m[1]], system: 'Pyro' };
    if ((m = /^RR_P(\d)_(L\d)$/.exec(raw))) return { text: 'PYR' + m[1] + ' ' + m[2], system: 'Pyro', near: true };
    if ((m = /^RR_JP_(Stanton|Nyx|Pyro)([A-Za-z]+)$/.exec(raw))) return { text: m[2] + ' Gateway', system: m[1] };
    // A trailing number ("_013") only counts copies, so it is dropped.
    const parts = raw.split('_').filter((part, i, all) => !(i === all.length - 1 && /^\d+$/.test(part)));
    const system = parts.map((part) => (SYSTEM_WORD.exec(part) || [''])[0]).find(Boolean) || '';
    // The place itself is the last part; the parts before it say where it is.
    const last = parts[parts.length - 1] || '';
    const words = last
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
      .replace(/(\D)(\d{2,})$/, '$1 $2')
      .trim();
    if (!words || SYSTEM_WORD.test(words) && parts.length === 1) return null;
    // The parts between the system and the place ("RayariHydro") often hold the rest of its name.
    const hint = parts.slice(0, -1).filter((part) => !SYSTEM_WORD.test(part)).join(' ').replace(/([a-z])([A-Z])/g, '$1 $2');
    return hint ? { text: words, system, hint } : { text: words, system };
  }

  // Hauling, courier and delivery work, from the game's own names for a contract. Seen in real logs:
  //   hauling:   generator "Covalex_Hauling", "LingFamilyHauling_Hauling"; contract "HaulCargo_..."
  //   courier:   generator "FTL_Courier"; contract "FTL_Courier_Nyx_Fluorine_Rank0"
  //   packages:  generator "RedWind_RecoverItem", "FTL_RecoverItem" ("Red Wind Seeking New Couriers",
  //              "COURIER NEEDED FOR RETRIEVAL"): pick a package up and bring it back
  // Combat work that only mentions a courier ("..._EliminateSpecific_Courier_M") does not count:
  // only the kind (the generator's second part) and the start of the contract name are looked at.
  const DELIVERY_KIND = /^(Hauling|Haul|Delivery|Courier|Cargo|RecoverItem|RecoverPackage)$/i;
  function isDeliveryJob(info) {
    if (!info) return false;
    const contract = String(info.contract || '');
    const kind = String(info.generator || '').split('_').slice(1).join('_');
    const contractKind = contract.split('_')[1] || '';
    // Pyro contracts name the kind at the end: RedWind_Pyro_..._Carbon_CargoHauling_AtoB.
    return /^HaulCargo_/i.test(contract) || /^(Delivery|Courier)/i.test(contract) || /_CargoHauling(_|$)/i.test(contract) || DELIVERY_KIND.test(kind) || DELIVERY_KIND.test(contractKind);
  }

  // True when a title read from a screenshot is the title the log gave. Small misreads are allowed
  // (at most one wrong character in ten); a different contract is not.
  // The details panel cuts a long title short (6 Dec 2026: "Rookie Hauler Needed for Large Shi",
  // "Ling Family Rookie Cargo Haul - Småus"). A cut title passes when it is most of the title and
  // matches its start closely: one slip per 15 letters, so "...Haul - Sm" for a Medium Scale job fails.
  function cutTitle(read, logged) {
    const plain = (t) => String(t || '').normalize('NFD').toLowerCase().replace(/[^a-z0-9]+/g, ''); // "å" read as "a"
    const a = plain(read), b = plain(logged);
    if (a.length < 20 || a.length >= b.length || a.length < b.length * 0.6) return false;
    return sameTitle(a, b.slice(0, a.length), 15);
  }

  function sameTitle(read, logged, per) {
    const a = String(read || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
    const b = String(logged || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
    if (!a || !b) return false;
    if (a === b) return true;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const row = [i];
      for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = row;
    }
    return prev[b.length] <= Math.floor(b.length / (per || 10));
  }

  // True when the screen shows the contract the log named, in the contract's own title, not in the
  // contract list. The list sits in the left third of the mobiGlas and names other contracts too, so
  // a line there never counts. `readTitle` is the title the parser found, when it found one. Lines
  // are then searched for the logged title: the parser finds no title when the reader glued other
  // text onto the line, or when the title is all capitals ("ENTRY LVL. COURIER NEEDED IN NYX").
  // Lines with no position (x) are judged by case instead: the list is all capitals.
  const LIST_RIGHT_EDGE = 0.33;
  function titleOnScreen(lines, logged, readTitle) {
    if (readTitle && sameTitle(readTitle, logged)) return true;
    if (readTitle && cutTitle(readTitle, logged)) return true;
    const want = String(logged || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
    if (!want) return false;
    const allowed = Math.floor(want.length / 10);
    for (const line of lines || []) {
      const raw = String((line && line.text) || '');
      if (typeof line.x === 'number') {
        if (line.x < LIST_RIGHT_EDGE) continue;
      } else {
        // Mostly capitals: the list ("... MEDIUM SCALE 194k" has one small letter).
        const letters = raw.replace(/[^A-Za-z]/g, '');
        if (!letters || raw.replace(/[^a-z]/g, '').length / letters.length < 0.3) continue;
      }
      const text = raw.toLowerCase().replace(/[^a-z0-9]+/g, '');
      // Fewest edits to find `want` anywhere inside `text`.
      let prev = Array.from({ length: want.length + 1 }, (_, i) => i);
      let best = prev[want.length];
      for (let i = 1; i <= text.length; i++) {
        const row = [0];
        for (let j = 1; j <= want.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (text[i - 1] === want[j - 1] ? 0 : 1));
        prev = row;
        best = Math.min(best, row[want.length]);
      }
      if (best <= allowed) return true;
    }
    // The details title read in pieces (6 Dec 2026: "Rookie H" and "eeded for Direct Bulk Shipment",
    // part of it hidden): the pieces on one row are joined and checked as fragments of the title.
    const right = (lines || []).filter((l) => l && typeof l.x === 'number' && l.x >= LIST_RIGHT_EDGE && l.text);
    const rows = [];
    for (const line of right.slice().sort((p, q) => p.y - q.y)) {
      const row = rows.find((r) => Math.abs(r.y - line.y) < Math.max(0.006, (line.h || 0) * 0.6));
      if (row) row.parts.push(line); else rows.push({ y: line.y, parts: [line] });
    }
    for (const row of rows) {
      const text = row.parts.sort((p, q) => p.x - q.x).map((l) => l.text).join(' ');
      if (cutTitle(text, logged) || fragmentsOf(text, logged)) return true;
    }
    return readTitle ? fragmentsOf(readTitle, logged) : false;
  }

  // Every word read is part of a word of the title, in order, and together they make up most of
  // it. "Rookie H eeded for Direct Bulk Shipment" is Direct Bulk; it is not "...Large Shipment",
  // because "direct" is in no word of that title.
  function fragmentsOf(read, logged) {
    const words = (t) => String(t || '').normalize('NFD').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    const got = words(read), want = words(logged);
    if (got.length < 3 || !want.length) return false;
    let j = 0, letters = 0;
    for (const w of got) {
      while (j < want.length && !want[j].includes(w)) j++;
      if (j >= want.length) return false;
      letters += w.length;
      if (w === want[j] || want[j].endsWith(w)) j++; // a whole word, or the end of one, is used up
    }
    return letters >= 0.6 * want.join('').length;
  }

  // The location from the synced list that a log place is, or null when it is not certain.
  // `locationsApi` is core/locations.js. Only sure matches count, because a wrong
  // "where I am" would quietly bend the plan:
  //   1. a name that is exactly the place's words, or
  //   2. the only name that starts with them ("HUR-L1" -> "HUR-L1 Green Glade Station"), or
  //   3. a full name found word for word (locations.matchLocation, 'exact').
  // A place in a named system is looked for in that system first.
  function matchPlace(place, list, locationsApi) {
    if (!place || !place.text || !Array.isArray(list) || !list.length) return null;
    const want = String(place.system || '').toLowerCase();
    const inSystem = want ? list.filter((l) => String(l.system || '').toLowerCase().includes(want)) : [];
    const pool = inSystem.length ? inSystem : list;
    const words = locationsApi.tokens(place.text).join(' ');
    if (!words) return null;
    const named = pool.filter((l) => l && l.name);
    const exact = named.filter((l) => locationsApi.tokens(l.name).join(' ') === words);
    // A Lagrange point in the code means the station parked at it: the closest one, if it is close.
    if (place.near) {
      const point = exact[0];
      if (!point) return null;
      let best = null, bestD = 2e8;
      for (const l of named) {
        if (!/manmade/i.test(String(l.type || ''))) continue;
        const d = Math.hypot(l.x - point.x, l.y - point.y, l.z - point.z);
        if (d < bestD) { best = l; bestD = d; }
      }
      return best;
    }
    if (exact.length === 1) return exact[0];
    if (exact.length > 1) return null;
    const starts = named.filter((l) => (locationsApi.tokens(l.name).join(' ') + ' ').startsWith(words + ' '));
    if (starts.length === 1) return starts[0];
    if (starts.length > 1) return null;
    const match = locationsApi.matchLocation(place.text, pool);
    if (match && match.how === 'exact') return match.location;
    // 4. the only name holding the words whole ("Cantwell" -> "Rayari Cantwell Research Outpost"),
    //    with the code's other parts ("Rayari Hydro") used to choose between several.
    const has = (l, w) => (' ' + locationsApi.tokens(l.name).join(' ') + ' ').includes(' ' + w + ' ');
    let holds = words.length >= 4 ? named.filter((l) => has(l, words)) : [];
    if (holds.length > 1) {
      const hints = locationsApi.tokens(place.hint || '').filter((w) => w.length >= 3);
      holds = holds.filter((l) => hints.some((w) => has(l, w)));
    }
    return holds.length === 1 ? holds[0] : null;
  }

  // Courier and package jobs: a box or item, not SCU cargo.
  function isPackageJob(info) {
    if (!info) return false;
    const kind = String(info.generator || '').split('_').slice(1).join('_');
    const contractKind = String(info.contract || '').split('_')[1] || '';
    return /^(Courier|RecoverItem|RecoverPackage)$/i.test(kind) || /^(Courier|RecoverItem|RecoverPackage)$/i.test(contractKind) || /^Courier/i.test(String(info.contract || ''));
  }

  const api = { isPackageJob, parseLine, parseLines, companyName, contractShape, placeFromCode, matchPlace, isDeliveryJob, sameTitle, titleOnScreen };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.HC = root.HC || {};
  root.HC.gamelog = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
