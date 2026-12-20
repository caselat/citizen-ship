// Turns text read from a contract screenshot into a contract draft.
//
// Input: lines of { text, x, y, w, h } with positions normalised 0..1 and the
// origin at the TOP-LEFT of the image. Output: a draft plus warnings for
// anything that could not be read. Nothing is guessed: unread fields stay blank.
(function (root) {
  'use strict';

  const midY = (l) => l.y + l.h / 2;

  // Top row first, left to right within a row. Coloured link text is often
  // recognised as its own piece, so plain top-to-bottom order scrambles words.
  function readingOrder(lines) {
    const sorted = [...lines].sort((a, b) => midY(a) - midY(b));
    const rows = [];
    for (const line of sorted) {
      const last = rows[rows.length - 1];
      if (last && Math.abs(midY(last[0]) - midY(line)) < Math.max(last[0].h, line.h) * 0.5) last.push(line);
      else rows.push([line]);
    }
    return rows.flatMap((row) => row.sort((a, b) => a.x - b.x));
  }

  // Finds a label such as "Reward" and returns the text on the same row to its right.
  // accept (optional) says whether a piece of text can be the value. It keeps a
  // sentence that only starts with the label word ("Reward is paid on delivery")
  // from being taken for the value.
  function valueForLabel(label, lines, accept) {
    const ok = (text) => !accept || accept(text);
    for (const line of lines) {
      const lower = line.text.toLowerCase();
      if (lower.startsWith(label) && lower.length > label.length + 1) {
        const rest = line.text.slice(label.length).replace(/^[\s:]+/, '').trim();
        if (rest && ok(rest)) return rest;
      }
    }
    // The label on its own is the real one. A longer line starting with the
    // same word is only used when no such line exists.
    const labelLine = lines.find((l) => l.text.trim().toLowerCase().replace(/[\s:]+$/, '') === label) || lines.find((l) => l.text.toLowerCase().startsWith(label));
    if (!labelLine) return null;
    const tolerance = Math.max(labelLine.h * 0.9, 0.008);
    const sameRow = lines
      .filter((l) => l.x > labelLine.x + labelLine.w && Math.abs(midY(l) - midY(labelLine)) < tolerance)
      .sort((a, b) => a.x - b.x)
      .filter((l) => ok(l.text));
    return sameRow.length ? sameRow[0].text : null;
  }

  // "Freight elevator at Beautiful Glen Station at ..." -> "Beautiful Glen Station at ..."
  function locationName(text) {
    let name = text.replace(/^[\s.]+|[\s.,]+$/g, '');
    const at = name.indexOf(' at ');
    if (at >= 0) name = name.slice(at + 4);
    return name.replace(/^[\s.]+|[\s.,]+$/g, '');
  }

  // Known misread: Lagrange points are L1 to L5, and "L5" is often read as "LS".
  function tidyLocation(name) {
    return name.replace(/\bLS Lagrange/g, 'L5 Lagrange');
  }

  function titleCase(text) {
    return text.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
  }

  // Pulls location names out of the details text, which reads like:
  //   "... PICK UP Freight elevator at <place>. DROP OFF Freight elevator at <place>. Complete this ..."
  // Headers are matched loosely because text recognition confuses O/0 and I/1/l.
  // Each paragraph ends at the next header or at the first sentence that is not
  // shaped like "<facility> at <place>", so trailing prose is never mistaken
  // for a place.
  function locationSections(details) {
    const header = /\b(P[I1l|]CK\s*UP|DR[O0]P\s*[O0]FF)\b/g;
    const marks = [];
    let m;
    while ((m = header.exec(details))) marks.push({ kind: /^P/.test(m[1]) ? 'pickup' : 'dropoff', start: m.index, end: m.index + m[0].length });
    const found = { pickup: [], dropoff: [] };
    marks.forEach((mark, index) => {
      const stop = index + 1 < marks.length ? marks[index + 1].start : details.length;
      // The heading may read "DROP OFF LOCATIONS (ANY ORDER)", and the places
      // may be a bulleted list with no full stops.
      const body = details.slice(mark.end, stop).replace(/^\s*LOCATIONS?\b/i, '').replace(/^\s*\(\s*ANY\s+ORDER\s*\)/i, '').replace(/^[\s.:]+/, '');
      const sentences = body.split(/\.(?:\s+|$)|(?:^|\s)[-\u2022\u2013]\s+/).filter((part) => part.trim());
      for (const sentence of sentences) {
        // A location line reads "<facility> at <place>", so "at" comes early.
        const lead = sentence.trim().split(/\s+/).slice(0, 5);
        if (lead.indexOf('at') < 1) break;
        const name = locationName(sentence).split(/\s+/).slice(0, 14).join(' ');
        if (name) found[mark.kind].push(name);
      }
    });
    return found;
  }

  // Letters and digits only, with look-alikes folded (5/S, 0/O, 1/L).
  function fold(text) {
    return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '').replace(/5/g, 's').replace(/0/g, 'o').replace(/1/g, 'l');
  }

  // True when `full` begins with the cut-off text `short` ("August Dunlow..." / "Augus").
  function startsWithFolded(full, short) {
    const a = fold(short);
    return a.length >= 3 && fold(full).startsWith(a);
  }

  // Decides which found places are pick ups and which are drop offs.
  // The headings usually settle it, but text recognition sometimes misses a
  // heading entirely (seen: "DROP OFF" not read at all, leaving both places
  // under PICK UP). The cut-off objective names are the cross-check:
  // "Deliver ... to Augus" marks the place starting "Augus" as a drop off.
  function sortLocations(sections, shortPickups, shortDropoffs) {
    const pool = sections.pickup.map((name) => ({ name, kind: 'pickup', fixed: false })).concat(
      sections.dropoff.map((name) => ({ name, kind: 'dropoff', fixed: false }))
    );
    const claim = (shorts, kind) => {
      for (const short of shorts) {
        const item = pool.find((p) => !p.fixed && startsWithFolded(p.name, short));
        if (item) {
          item.kind = kind;
          item.fixed = true;
        }
      }
    };
    claim(shortDropoffs, 'dropoff');
    claim(shortPickups, 'pickup');

    // Still no drop off, but more pick ups than objectives ask for: the
    // DROP OFF heading was lost, so the later places are the drop offs.
    if (!pool.some((p) => p.kind === 'dropoff')) {
      const keep = Math.max(1, shortPickups.length);
      pool.filter((p) => p.kind === 'pickup' && !p.fixed).slice(keep).forEach((p) => { p.kind = 'dropoff'; });
      if (!pool.some((p) => p.kind === 'dropoff')) {
        const loose = pool.filter((p) => p.kind === 'pickup');
        if (loose.length > keep) loose.slice(keep).forEach((p) => { p.kind = 'dropoff'; });
      }
    }
    return { pickup: pool.filter((p) => p.kind === 'pickup').map((p) => p.name), dropoff: pool.filter((p) => p.kind === 'dropoff').map((p) => p.name) };
  }

  // Numbers in front of "SCU" are often misread: 1 as I, l or |, and 0 as O ("hold I SCU",
  // "Deliver O/I2 SCU"). A run of digits and those look-alikes right before SCU is read as the number.
  // A word that only happens to sit before SCU ("of SCU") is left alone: it must hold a digit or be a lone I/l/|.
  function fixScuNumbers(text) {
    return String(text).replace(/(^|[^A-Za-z0-9])([0-9Il|Oo]+(?:\s*\/\s*[0-9Il|Oo]+)?)(\s*SCU\b)/g, (all, before, number, after) => {
      if (!/\d/.test(number) && !/^[Il|]$/.test(number)) return all;
      return before + number.replace(/[Il|]/g, '1').replace(/[Oo]/g, '0') + after;
    });
  }

  // Courier and retrieval jobs say where to go in the details, in sentences seen on real contracts (29 Nov 2026):
  //   "PICKUP LOCATION - Need a courier dispatched to a location in the Glaciem Ring to retrieve a package ..."
  //   "... to head to a location in the Glaciem Ring, recover the package abandoned ..."
  //   "DROPOFF LOCATION - Package will need to be delivered to the freight elevator at Nyx - Pyro Jump Point."
  //   "DROP OFF LOCATION · Deliver to the freight elevator at Nyx - Castra Jump Point"
  //   "PACKAGES TO RECOVER · 1x Medical Supplies"
  //   "head to a wreck site in the Keeger Belt", "Deliver to the marked drop off point at Levski"
  // Returns { from, to, cargo }, each '' when not found.
  function courierDetails(details) {
    const text = String(details || '').replace(/\s+/g, ' ');
    const end = '(?=\\.(?:\\s|$)|,|\\s+(?:to\\s+retrieve|recover|If|THREAT|TRAVEL|DROP\\s*OFF|PACKAGES?)\\b|$)';
    // "a location in the Glaciem Ring", "a wreck site in the Keeger Belt"
    const from = new RegExp('\\ba (?:[\\w-]+ ){0,2}?(?:location|site) in (?:the )?(.+?)' + end, 'i').exec(text);
    // "the freight elevator at Nyx - Pyro Jump Point", "the marked drop off point at Levski"
    const to = new RegExp('\\b(?:delivered to|Deliver to)\\s+(?:the\\s+)?(?:(?:freight elevator|(?:marked\\s+)?drop[\\s-]*off point)\\s+at\\s+)?(.+?)' + end, 'i').exec(text);
    // "1x Medical Supplies"; the 1 is often read as l or I ("lx Corundum").
    const cargo = /PACKAGES? TO RECOVER\W+[\dIl|]+\s*x\s+(.+?)(?=\s+DROP\s*OFF\b|\.(?:\s|$)|$)/i.exec(text);
    const clean = (m) => (m ? m[1].replace(/[\s.]+$/, '').trim() : '');
    return { from: clean(from), to: clean(to), cargo: clean(cargo) };
  }

  // "Deliver the Package to Levski." / "Collect Package from Nyx - Castra Jump Point." with no SCU.
  // Returns [{ cargo, from, to }], one per delivery, each with the collection listed with it (or the only one).
  function packageObjectives(texts) {
    const name = (what) => {
      const words = String(what || '').replace(/^\s*(the|a|an|your)\s+/i, '').trim();
      return words ? words.replace(/^./, (c) => c.toUpperCase()) : 'Package';
    };
    const place = (text) => String(text || '').replace(/[\s.]+$/, '').trim();
    const delivers = [];
    const collects = [];
    for (const text of texts) {
      if (/\bSCU\b/i.test(text)) continue;
      let m = /^\W*(?:[oO0]\s+)?De\w{2,5}er\s+(.+?)\s+to\s+(.+)$/i.exec(text);
      if (m) { delivers.push({ cargo: name(m[1]), to: place(m[2]) }); continue; }
      m = /^\W*(?:[oO0]\s+)?(?:Collect|Pick\s*up|Retrieve|Recover)\s+(.+?)\s+(?:from|at)\s+(.+)$/i.exec(text);
      if (m) collects.push({ cargo: name(m[1]), from: place(m[2]) });
    }
    return delivers.map((d, i) => {
      const same = collects.find((c) => c.cargo.toLowerCase() === d.cargo.toLowerCase());
      const from = (same || collects[i] || collects[0] || {}).from || '';
      return { cargo: d.cargo, from, to: d.to };
    });
  }

  // The objectives as whole sentences. A long one wraps onto a second line ("Collect Fluorine from
  // People's Service Station" then "Theta in the Keeger Belt.", a real read on 29 Nov 2026): inside the
  // objectives column, a line that does not start an objective is the rest of the one above it.
  // Without a PRIMARY OBJECTIVES heading, every line is taken as it is.
  function objectiveTexts(lines) {
    const heading = lines.find((l) => /PRIMARY\s+OBJECTIVES/i.test(l.text));
    if (!heading) return lines.map((l) => l.text);
    const starts = (text) => /^\W*(?:[oO0]\s+)?(De\w{2,5}er|Collect|Pick\s*up|Retrieve|Recover|Go\s+to)\b/i.test(text);
    const out = [];
    for (const line of lines) {
      if (line.x < heading.x - 0.02 || line.y <= heading.y) continue;
      if (starts(line.text)) out.push(line.text);
      else if (out.length && !/[.!?]$/.test(out[out.length - 1].trim())) out[out.length - 1] += ' ' + line.text.trim();
    }
    return out;
  }

  function parse(rawLines) {
    const lines = readingOrder(rawLines.filter((l) => l && typeof l.text === 'string' && l.text.trim()).map((l) => Object.assign({}, l, { text: fixScuNumbers(l.text) })));
    const warnings = [];
    
    // Variables for origin/destination
    let shortOrigin = '';
    let shortDestination = '';
    
    const draft = {
      title: '',
      faction: '',
      cargoName: '',
      quantity: '',
      containerSize: '',
      credits: '',
      rep: '',
      origin: '',
      destination: '',
      riskLevel: 0,
      requiresExternalCargo: false,
      status: 'accepted',
      warnings,
      rawText: lines.map((l) => l.text).join('\n'),
    };

    // Title: the tallest mixed-case line with at least three words. The contract
    // list repeats it in capitals, so use that copy if it is longer (glare).
    // When the DETAILS or PRIMARY OBJECTIVES heading is found, the title can only
    // sit above it and left of the objectives column. That keeps a sentence from
    // the description, a pick up line or an objective from being taken as the
    // title, and lets a two-word title through.
    const objectivesHeading = lines.find((l) => l.text.toUpperCase().includes('PRIMARY OBJECTIVES'));
    const detailsHeading = lines.find((l) => /^\W*DETAILS\W*$/i.test(l.text.trim()));
    const headings = [objectivesHeading, detailsHeading].filter(Boolean);
    let titleCandidates;
    if (headings.length) {
      const top = Math.min(...headings.map((l) => l.y));
      const right = objectivesHeading ? objectivesHeading.x - 0.01 : Infinity;
      titleCandidates = lines.filter((l) => l.y + l.h * 0.5 < top && l.x < right && (l.text.match(/[A-Za-z]{2,}/g) || []).length >= 2 && /[a-z]/.test(l.text) && !/^\W*(reward|contract deadline|contracted by)\b/i.test(l.text));
      if (!titleCandidates.length) warnings.push('Title not found. Enter it yourself.');
    } else {
      titleCandidates = lines.filter((l) => l.text.trim().split(/\s+/).length >= 3 && /[a-z]/.test(l.text));
    }
    if (titleCandidates.length) {
      const title = titleCandidates.reduce((best, l) => (l.h > best.h ? l : best));
      draft.title = title.text.trim();
      const upperTitle = draft.title.toUpperCase();
      const fuller = lines.find((l) => {
        const upper = l.text.trim().toUpperCase();
        return upper.length > upperTitle.length && upper.endsWith(upperTitle);
      });
      if (fuller) draft.title = titleCase(fuller.text.trim());
    }

    const rewardText = valueForLabel('reward', lines, (text) => /\d/.test(text));
    if (rewardText) {
      draft.credits = rewardText.replace(/\D/g, '');
      // Windows reads the thousands comma as a full stop ("194.500"); credits have no decimals.
      if (!/^\D{0,3}(\d{1,3}([,.]\d{3})*|\d+)\D?$/.test(rewardText.trim())) {
        warnings.push('Reward may be misread (read as "' + rewardText + '"). Check credits.');
      }
    }
    if (!draft.credits) warnings.push('Reward not found. Enter credits yourself.');

    // "Contracted Bv": Windows reads the y as a v.
    const contractor = valueForLabel('contracted by', lines) || valueForLabel('contracted bv', lines);
    if (contractor) draft.faction = contractor.trim();

    // Objectives, e.g. "Deliver 0/6 SCU of Ship Ammunition to August..."
    const deliveries = [];
    const collections = [];
    const seen = new Set();
    let firstKind = null; // 'deliver' or 'collect': whichever objective is listed first
    // A long objective wraps onto a second line ("...from ArcCorp Mining Area"
    // then "048."). Inside the objectives column, a line that does not start a
    // new objective is the rest of the one above it.
    const heading = lines.find((l) => l.text.toUpperCase().includes('PRIMARY OBJECTIVES'));
    let objectiveLines = lines;
    if (heading) {
      // The bullet in front of an objective is often read as a letter: "o Deliver",
      // "0 Deliver", "• Deliver". All of them start an objective. (Seen with Apple
      // Vision on 24 Nov: without this, "o Deliver ..." was glued onto the line
      // above it and the load was lost.)
      const startsObjective = (text) => /^\W*(?:[oO0]\s+)?(De\w{2,5}er|Collect)\b/i.test(text);
      // columnOnly: read nothing outside the objectives column. Outside it is
      // the description, where a sentence such as "we moved 12 SCU of Scrap to
      // a buyer" is not an objective.
      const gather = (columnOnly) => {
        const out = [];
        let open = null;
        for (const line of lines) {
          const inColumn = line !== heading && line.x >= heading.x - 0.01 && line.y > heading.y;
          if (!inColumn) { if (!columnOnly) out.push(line); continue; }
          // A bullet read on a line of its own ("O", seen with Windows on 28 Nov) is not words. Glued onto the
          // objective above, it turned "Levski." into "Levski. O".
          if (/^\W*[oO0]?\W*$/.test(line.text)) continue;
          if (startsObjective(line.text)) { open = Object.assign({}, line, { lastY: line.y }); out.push(open); continue; }
          const near = open && line.y - open.lastY < Math.max(0.045, (line.h || 0.02) * 2.5);
          if (near) { open.text += ' ' + line.text.trim(); open.lastY = line.y; continue; }
          open = null;
          out.push(line);
        }
        out.forEach((l) => { if (l.lastY === undefined) l.lastY = l.y; });
        return out;
      };
      objectiveLines = gather(true);
      // Safety net: if the column holds no objective at all (the heading was read
      // in an odd place), search the whole picture as before, and say so.
      if (!objectiveLines.some((l) => /SCU\b/i.test(l.text) || /Collect\s+.+\S{0,2}rom\s/i.test(l.text))) {
        const everywhere = gather(false);
        if (everywhere.some((l) => /(\S+)\s*SCU\s+(of\s+.+?\s+)?to\s+/i.test(l.text))) {
          objectiveLines = everywhere;
          warnings.push('No objectives were found under PRIMARY OBJECTIVES, so the whole picture was searched. Check the loads.');
        }
      }
    }
    for (const line of objectiveLines) {
      // Three wordings exist: "Deliver 0/6 SCU of Ship Ammunition to <place>" and,
      // under a "Collect" line that already names the cargo, "Deliver 0/2 SCU to <place>".
      // The short form is only accepted on a line that says "Deliver", so a
      // sentence such as "(4 SCU or smaller) that needs to be..." is not mistaken for one.
      const d = line.text.match(/(\S+)\s*SCU\s+of\s+(.+?)\s+to\s+(.+)/i) ||
        (/De\w{2,5}er\b/i.test(line.text) ? line.text.match(/(\d+\s*\/\s*\d+)\W{0,2}SCU()\s+to\s+(.+)/i) : null) ||
        // Since Alpha 5.0 the count comes last: "Deliver Carbon to The Golden Riviera on Pyro III: 0/290 SCU".
        ((m5) => (m5 ? [m5[0], m5[3], m5[1], m5[2]] : null))(line.text.match(/De\w{2,5}er\s+(.+?)\s+to\s+(.+?)\s*[:;.,]?\s*(\d+\s*\/\s*\d+)\W{0,2}SCU\b/i));
      if (d) {
        const last = collections.length ? collections[collections.length - 1] : null;
        const cargo = d[2].trim() || (last ? last.cargo : '');
        const x = line.x || 0;
        // The same line read twice (two recognition passes) sits at the same
        // height. Two real objectives with the same wording sit on different rows.
        const key = (cargo + '>' + d[3]).toLowerCase() + '@' + Math.round((line.y || 0) * 150);
        if (!seen.has(key)) {
          seen.add(key);
          deliveries.push({ token: d[1].replace(/\s+/g, ''), cargo, to: d[3].trim(), x, before: last ? collections.length - 1 : null, after: null });
          if (!firstKind) firstKind = 'deliver';
        }
        continue;
      }
      // "from" is allowed one or two wrong letters; screen clutter over the word is common.
      const c = line.text.match(/Collect\s+(.+?)\s+\S{0,2}rom\s+(.+)/i);
      if (c) {
        collections.push({ cargo: c[1].trim(), from: c[2].trim(), x: line.x || 0 });
        if (!firstKind) firstKind = 'collect';
        // The first collection read after a delivery is a candidate for that delivery's pick up.
        const open = deliveries[deliveries.length - 1];
        if (open && open.after == null) open.after = collections.length - 1;
      }
    }
    // Which collection belongs to which delivery. The game nests them, in
    // either order: "Collect X from A" with its deliveries indented under it,
    // or "Deliver ... to B" with its "Collect" indented under it. The indent
    // decides. With no indent to go by, the collection above is used.
    const INDENT = 0.004;
    for (const d of deliveries) {
      const above = d.before != null ? collections[d.before] : null;
      const below = d.after != null ? collections[d.after] : null;
      if (above && d.x > above.x + INDENT) d.pickup = d.before;
      else if (below && below.x > d.x + INDENT) d.pickup = d.after;
      // No usable indent (a bullet read as a character shifts a line). The list
      // then follows whichever kind came first: under "Deliver" parents each
      // Collect sits below its Deliver, under "Collect" parents it sits above.
      else if (firstKind === 'deliver' && d.after != null) d.pickup = d.after;
      else d.pickup = d.before != null ? d.before : d.after;
    }

    // A known game quirk, reported in a player guide for Alpha 4.10.2. It is
    // flagged for the player to check, never corrected automatically.
    // (An earlier version also warned whenever one drop off appeared more than
    // once. That is normal: a contract with several pick ups or cargo types
    // lists the same drop off once per load, so the warning was removed.)
    const stopNames = deliveries.map((d) => d.to.toLowerCase()).concat(collections.map((c) => c.from.toLowerCase()));
    if (stopNames.some((name) => name.includes('destination address'))) {
      warnings.push('A stop reads "Destination address". A player guide for 4.10.2 says this means Nyx Gateway station. Check it.');
    }

    // Build route from all deliveries and collections
    const pickupStops = [];
    const dropoffStops = [];
    
    // Process collections (pickups)
    for (const c of collections) {
      pickupStops.push({
        cargo: c.cargo,
        location: c.from
      });
    }
    
    // Process deliveries (dropoffs)
    for (const d of deliveries) {
      dropoffStops.push({
        cargo: d.cargo,
        location: d.to,
        delivered: d.token.includes('/') ? parseInt(d.token.split('/')[0], 10) : null,
        total: d.token.includes('/') ? parseInt(d.token.split('/')[1].replace(/\D/g, '')) : null
      });
    }
    
    // Calculate total quantity from deliveries like "0/6 SCU" or "2/8 SCU"
    // The total (after /) represents the amount to deliver at each stop in single-stop contracts
    // For multi-stop, sum all totals (they should be the same for identical cargo)
    let calculatedQuantity = null;
    const totalAmounts = deliveries.map((d) => {
      if (!d.token.includes('/')) return null;
      const after = d.token.split('/')[1].replace(/\D/g, '');
      return after ? parseInt(after, 10) : null;
    });
    if (totalAmounts.every((t) => t != null)) {
      calculatedQuantity = totalAmounts.reduce((a, b) => a + b, 0);
      draft.quantity = String(calculatedQuantity);
    } else {
      warnings.push('Quantity was unclear (read as "' + (deliveries[0]?.token || 'N/A') + '"). Enter it yourself.');
    }
    
    // Combine all cargo names when there are multiple cargos
    const cargoNames = new Set();
    deliveries.forEach((d) => cargoNames.add(d.cargo));
    collections.forEach((c) => cargoNames.add(c.cargo));
    if (cargoNames.size > 1) {
      draft.cargoName = Array.from(cargoNames).join(", ");
    } else {
      draft.cargoName = deliveries[0]?.cargo || collections[0]?.cargo || '';
    }
    
    // Set origin and destination from the first pickup/dropoff for backward compatibility
    shortOrigin = pickupStops[0]?.location || '';
    shortDestination = dropoffStops[0]?.location || '';
    
    // Store all stops for multi-route support
    draft.pickupStops = pickupStops;
    draft.dropoffStops = dropoffStops;
    
    // Full names come from the PICK UP / DROP OFF text in the details column
    // (everything left of the objectives column).
    let detailLines = lines;
    const anchor = lines.find((l) => l.text.toUpperCase().includes('PRIMARY OBJECTIVES'));
    if (anchor) detailLines = lines.filter((l) => l.x < anchor.x - 0.01);
    // Lines are joined into running text. A taller gap than normal line spacing
    // is a paragraph break and ends the sentence, so a list of locations does
    // not run on into the paragraph below it.
    const gaps = detailLines.slice(1).map((l, i) => l.y - detailLines[i].y).filter((g) => g > 0.002).sort((a, b) => a - b);
    const spacing = gaps.length ? gaps[Math.floor(gaps.length / 10)] : 0;
    const details = detailLines.map((l, i) => {
      const next = detailLines[i + 1];
      const paragraphEnds = next && spacing && next.y - l.y > spacing * 1.6 && !/[.!?:]$/.test(l.text.trim());
      return l.text + (paragraphEnds ? '.' : '');
    }).join(' ');

    // Full location names. The objectives list cuts names short in the game
    // itself ("Augus", "CRU-L5 B"), so the PICK UP and DROP OFF paragraphs in
    // the details are the reliable source.
    const sections = sortLocations(locationSections(details), collections.map((c) => c.from), deliveries.map((d) => d.to));
    const fullPickupStops = sections.pickup;
    const fullDropoffStops = sections.dropoff;

    // Swap each cut-off objective name for its full version where one is found.
    const fullNames = fullPickupStops.concat(fullDropoffStops);
    const complete = (short) => fullNames.find((full) => startsWithFolded(full, short)) || short;
    // The objectives sometimes name a place by a code the details spell out
    // differently ("CRU-L5 B" for "Beautiful Glen Station at Crusader's L5
    // Lagrange point"), so the start does not match. When the contract has one
    // such place and the details name exactly one, they are the same place.
    const completeAll = (stops, fulls) => {
      // "Destination address" is a known game quirk with its own warning. It is left as read.
      const one = fulls.length === 1 && new Set(stops.map((st) => fold(st.location))).size === 1 && !stops.some((st) => /destination address/i.test(st.location));
      for (const stop of stops) {
        const found = complete(stop.location);
        stop.location = found === stop.location && one && !fullNames.some((full) => fold(full) === fold(stop.location)) ? fulls[0] : found;
      }
    };
    completeAll(pickupStops, fullPickupStops);
    completeAll(dropoffStops, fullDropoffStops);

    // A wrapped objective can lose its second line ("ArcCorp Mining Area" with
    // the "048." underneath not read). When exactly one other stop in the same
    // list starts with the same words, the short one is that place cut off.
    for (const stops of [pickupStops, dropoffStops]) {
      for (const stop of stops) {
        const longer = [...new Set(stops.map((other) => other.location).filter((name) => fold(name) !== fold(stop.location) && startsWithFolded(name, stop.location)))];
        if (longer.length === 1) {
          warnings.push('"' + stop.location + '" looked cut short, so it was filled in as "' + longer[0].replace(/[.\s]+$/, '') + '" from another line. Check it.');
          stop.location = longer[0];
        }
      }
    }

    draft.origin = tidyLocation(fullPickupStops[0] || shortOrigin);
    draft.destination = tidyLocation(fullDropoffStops[0] || shortDestination);

    // One row per load: what, how much, from where, to where. This is what
    // the app plans with. A delivery with no "Collect" line above it (single
    // pick up contracts) takes the contract's pick up.
    const allLines = deliveries.map((d, i) => {
      const sameCargo = pickupStops.find((p) => p.cargo.toLowerCase() === d.cargo.toLowerCase());
      const pick = d.pickup != null ? pickupStops[d.pickup] : sameCargo || pickupStops[0];
      const drop = dropoffStops[i];
      // "2/5 SCU" on an accepted contract means 2 of 5 are delivered, so 3 remain.
      const left = drop.total == null ? null : Math.max(0, drop.total - (drop.delivered || 0));
      return { cargo: d.cargo, qty: left, from: tidyLocation(pick ? pick.location : draft.origin), to: tidyLocation(drop.location) };
    });
    draft.lines = allLines.filter((l) => l.qty !== 0);
    // No SCU loads at all: a courier or package job ("Deliver the package to Levski", "Collect the
    // package from ..."). A package is a box or item that needs no hold space, so it gets no amount.
    if (!allLines.length) {
      // Only the details column itself: the contract list to its left holds other titles and timers.
      const column = detailsHeading ? detailLines.filter((l) => l.x >= detailsHeading.x - 0.02) : detailLines;
      const courier = courierDetails(column.map((l) => l.text).join(' '));
      let packages = packageObjectives(objectiveTexts(lines));
      // Retrieval jobs list only "Go to Glaciem Ring" as an objective: the places are in the details.
      if (!packages.length && (courier.from || courier.to)) packages = [{ cargo: courier.cargo || 'Package', from: courier.from, to: courier.to }];
      if (packages.length) {
        draft.lines = packages.map((p) => ({ cargo: p.cargo, qty: null, package: true, from: tidyLocation(p.from || courier.from || draft.origin), to: tidyLocation(p.to || courier.to || draft.destination) }));
        if (!draft.origin) draft.origin = draft.lines[0].from;
        if (!draft.destination) draft.destination = draft.lines[0].to;
        warnings.push('No SCU amount, so this is read as a package: it needs no hold space.');
      }
    }
    const finished = allLines.length - draft.lines.length;
    if (finished && draft.lines.length) warnings.push(finished + ' of ' + allLines.length + ' loads are already delivered and were left out.');
    if (finished && !draft.lines.length) {
      warnings.push('Every load on this contract is already delivered.');
      draft.allDelivered = true; // nothing left to haul, so no row is offered
      draft.quantity = '';
    }
    if (draft.lines.length) draft.quantity = String(draft.lines.reduce((sum, l) => sum + (l.qty || 0), 0));

    // Kept so a cut-off objective name can still help identify the place.
    draft.originShort = shortOrigin;
    draft.destinationShort = shortDestination;
    draft.fullPickupLocations = fullPickupStops;
    draft.fullDropoffLocations = fullDropoffStops;

    if (fullPickupStops.length === 0) {
      warnings.push('The PICK UP paragraph was not readable. The pick up name comes from the objectives list, which the game cuts short. Check it.');
    }
    if (fullDropoffStops.length === 0) {
      warnings.push('The DROP OFF paragraph was not readable. The drop off name comes from the objectives list, which the game cuts short. Check it.');
    }

    if (!draft.origin) warnings.push('Pick up not found.');
    if (!draft.destination) warnings.push('Drop off not found.');

    // Covalex: "a ship that can hold 1 SCU cargo containers". The "1 SCU" link is read as its own piece,
    // can be taken for a paragraph end ("1 SCU. cargo containers") or land earlier in the sentence.
    const cs = details.match(/(\d+)\s*SCU\.?\s+cargo\s+containers/i) || details.match(/(\d+)\s*SCU\b[^?]{0,120}?\bcan hold\s+cargo\s+containers/i) || details.match(/containers\s+(\d+)\s*SCU/i) || details.match(/(\d+)\s*SCU\s+or\s+smaller/i) ||
      // "handling cargo containers up to 8 SCU" (a real contract, 28 Nov 2026)
      details.match(/containers\s+up\s+to\s+(\d+)\s*SCU/i);
    if (cs) draft.containerSize = cs[1];
    else warnings.push('Container size not found. Enter it if the contract states one.');

    return draft;
  }

  const api = { fixScuNumbers, packageObjectives, courierDetails, parse, readingOrder, valueForLabel, locationName, tidyLocation, locationSections, sortLocations };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.HC = root.HC || {};
  root.HC.parser = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
