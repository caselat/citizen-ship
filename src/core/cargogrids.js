// Cargo grids: which shape a ship's hold has, and where each box of a plan
// goes in it, stop by stop.
//
// Grid shapes come from cargogrids-data.js (see scripts/build-cargo-grids.js).
// One cell is one 1 SCU box. y is up. Each grid may say which face the cargo
// leaves by; boxes that come off last are placed furthest from that face.
// Pure logic, no window. Covered by test/run-tests.js.
(function (root) {
  'use strict';

  // Box sizes in cells: [width, height, length]. Width and length can swap.
  const BOX = { 1: [1, 1, 1], 2: [1, 1, 2], 4: [2, 1, 2], 8: [2, 2, 2], 16: [2, 2, 4], 24: [2, 2, 6], 32: [2, 2, 8] };
  const SIZES = [32, 24, 16, 8, 4, 2, 1];

  // Words that say who built a ship, or nothing about which ship it is.
  const DROP = new Set(['aegis', 'anvil', 'aopoa', 'argo', 'banu', 'consolidated', 'outland', 'co', 'crusader', 'drake', 'esperia', 'gatac',
    'grey', 'greys', 'market', 'misc', 'mirai', 'origin', 'rsi', 'tumbril', 'kruger', 'concept', 'starlifter']);

  function nameWords(name) {
    return String(name || '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/c\.o\./g, 'co')
      .replace(/[’']s\b/g, 's')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .split(' ')
      .filter((w) => w && !DROP.has(w));
  }
  const nameKey = (name) => nameWords(name).slice().sort().join(' ');

  // The grid record for a ship name from the app's catalogue, or null.
  // An exact match of the words wins. Otherwise the record whose words are all
  // in the name ("Caterpillar Pirate Edition" is a Caterpillar), the longest one.
  // Special editions share their base ship's hold.
  const EDITION = new Set(['edition', 'bis', 'best', 'in', 'show', 'citizencon', 'pirate', 'emerald', 'executive', 'carbon', 'talus', 'expedition', 'renegade']);
  function findGrid(shipName, data, scu) {
    const found = findGridByWords(nameWords(shipName), data, scu);
    if (found) return found;
    const plain = nameWords(shipName).filter((w) => !EDITION.has(w) && !/^2\d{3}$/.test(w));
    return plain.length ? findGridByWords(plain, data, scu) : null;
  }
  function findGridByWords(words, data, scu) {
    const list = data || root.HC.cargoGridData || [];
    if (!words.length) return null;
    const key = words.slice().sort().join(' ');
    const exact = list.find((s) => nameKey(s.name) === key);
    if (exact) return exact;
    const have = new Set(words);
    let best = null;
    let bestCount = 0;
    for (const s of list) {
      const w = nameWords(s.name);
      if (!w.length || !w.every((x) => have.has(x))) continue;
      if (w.length > bestCount) { best = s; bestCount = w.length; }
      else if (w.length === bestCount) best = null; // two equally good: do not guess
    }
    if (bestCount) return best;
    // A short catalogue name ("600i") for a record with more words ("600i Explorer"):
    // only when one such record has the same capacity, or all of them do.
    const longer = list.filter((s) => words.every((x) => nameWords(s.name).includes(x)));
    const same = scu ? longer.filter((s) => s.scu === scu) : [];
    if (same.length) return same.sort((a, b) => a.name.length - b.name.length)[0];
    if (longer.length && longer.every((s) => s.scu === longer[0].scu)) return longer.sort((a, b) => a.name.length - b.name.length)[0];
    return null;
  }

  // Splits an amount into boxes, largest first, no larger than maxBox and only
  // sizes the ship takes. The game may split a little differently.
  function splitBoxes(qty, maxBox, allowed) {
    const sizes = SIZES.filter((s) => (!maxBox || s <= maxBox) && (!allowed || allowed.includes(s)));
    if (!sizes.length || !(qty > 0)) return [];
    const out = [];
    let left = qty;
    for (const s of sizes) {
      while (left >= s) { out.push(s); left -= s; }
    }
    // A remainder smaller than every allowed size still needs a box.
    if (left > 0) out.push(sizes[sizes.length - 1]);
    return out;
  }

  // ---- Planning a whole run ------------------------------------------------------
  //
  // Every box is on board for a stretch of the run: from the stop it is loaded
  // at to the stop it comes off at, [load, leave). Each box gets one spot for
  // that whole stretch, chosen before the run starts, so cargo picked up later
  // has room kept for it. Two boxes may use the same cells at different times.
  // A spot is only taken when, at the stop the box goes on and the stop it
  // comes off, nothing is between it and its exit and nothing sits on it.
  // At one stop, boxes come off front and top first, and go on back and bottom first.

  // The side cargo leaves by, named for the player. In the grid data the tail
  // end is +z (Freelancer, Corsair, C1, Zeus and Taurus ramps all are).
  function exitKind(g) {
    if (g.top) return 'outside';
    if (!g.known) return '';
    if (g.axis === 'x') return 'side';
    return g.dir > 0 ? 'tail' : 'nose';
  }
  const EXIT_RANK = { outside: 0, nose: 0, tail: 1, side: 2, '': 3 };

  // Which way is down in each bay of a ship. Bays on an outside frame (the
  // Hull series) rest against the spine, so down points at the middle of the
  // ship. The game's own data is not consistent about this, so it is worked
  // out from where the bays are. Every other ship: the floor is underneath.
  function floorsOf(record) {
    const gs = record.grids;
    if (!record.outside || new Set(gs.map((g) => g[1] + ',' + g[4])).size === 1) return gs.map(() => 'y-');
    const mid = (lo, hi) => (Math.min(...gs.map(lo)) + Math.max(...gs.map(hi))) / 2;
    const cx = mid((g) => g[0], (g) => g[0] + g[3]);
    const cy = mid((g) => g[1], (g) => g[1] + g[4]);
    return gs.map((g) => {
      const dx = g[0] + g[3] / 2 - cx, dy = g[1] + g[4] / 2 - cy;
      if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'x+' : 'x-';
      return dy < 0 ? 'y+' : 'y-';
    });
  }

  // A bay is packed in its own frame where down is -y. For a bay whose floor
  // is on its side, the bay is turned so it is; toShip turns a box back.
  // An outside bay is reached from the outside: its "top" is open.
  function makeGrid(g, index, floor, top) {
    const [x, y, z, w, h, l, max, axis, dir] = g;
    const side = floor === 'x-' || floor === 'x+';
    const lw = side ? h : w, lh = side ? w : h;
    // No exit side in the data: the low z end, as SC Hauling Manager reads it, and nothing is named.
    const grid = { index, x, y, z, w: lw, h: lh, l, max, ship: { w, h, l }, floor: floor || 'y-', top: !!top,
      axis: top ? 'z' : axis || 'z', dir: top ? 1 : axis ? (dir >= 0 ? 1 : -1) : -1, known: !top && !!axis, occ: [], pass: null, via: null };
    for (let i = 0; i < lw * lh * l; i++) grid.occ.push([]);
    grid.exit = exitKind(grid);
    grid.toShip = (b) => {
      if (grid.floor === 'y+') return { x: b.x, y: h - b.y - b.h, z: b.z, w: b.w, h: b.h, l: b.l };
      if (grid.floor === 'x-') return { x: b.y, y: b.x, z: b.z, w: b.h, h: b.w, l: b.l };
      if (grid.floor === 'x+') return { x: w - b.y - b.h, y: b.x, z: b.z, w: b.h, h: b.w, l: b.l };
      return { x: b.x, y: b.y, z: b.z, w: b.w, h: b.h, l: b.l };
    };
    return grid;
  }

  // Bays whose opening faces straight onto another bay (the Starfarer's side
  // bays open onto its centre bay): their cargo goes through that bay, so the
  // way across it has to be clear. Only for bays with a floor underneath.
  function linkBays(grids) {
    for (const g of grids) {
      if (!g.known || g.top || g.axis !== 'x') continue;
      const face = g.dir > 0 ? g.x + g.w : g.x;
      const into = grids.find((p) => p !== g && !p.top && p.known && p.floor === 'y-' && g.floor === 'y-' &&
        (g.dir > 0 ? p.x - face : face - (p.x + p.w)) >= 0 && (g.dir > 0 ? p.x - face : face - (p.x + p.w)) <= 1.5 &&
        p.z <= g.z && g.z + g.l <= p.z + p.l && p.y <= g.y && g.y < p.y + p.h);
      if (!into) continue;
      g.via = into;
      if (!into.pass) { into.pass = []; for (let i = 0; i < into.w * into.h * into.l; i++) into.pass.push([]); }
      g.exit = into.exit;
    }
  }

  // The cells of the next bay a box in a linked bay passes through, in that
  // bay's cells: straight in across the opening, then along that bay to its own exit.
  function pathOf(g, x, y, z, w, h, l) {
    const p = g.via;
    const dz = Math.round(g.z - p.z), dy = Math.round(g.y - p.y);
    const y0 = Math.max(0, y + dy), y1 = Math.min(p.h, y + h + dy);
    const z0 = Math.max(0, z + dz), z1 = Math.min(p.l, z + l + dz);
    if (y0 >= y1 || z0 >= z1) return [];
    const depth = Math.min(p.w, w);
    const sx0 = g.dir > 0 ? 0 : p.w - depth, sx1 = g.dir > 0 ? depth : p.w;
    const out = [[sx0, sx1, y0, y1, z0, z1]];
    if (p.axis === 'x') {
      // Straight on through, to the far side.
      if (g.dir === p.dir) out.push(g.dir > 0 ? [sx1, p.w, y0, y1, z0, z1] : [0, sx0, y0, y1, z0, z1]);
    } else {
      out.push(p.dir > 0 ? [sx0, sx1, y0, y1, z1, p.l] : [sx0, sx1, y0, y1, 0, z0]);
    }
    return out.filter((b) => b[0] < b[1] && b[4] < b[5]);
  }
  const at = (g, x, y, z) => (y * g.l + z) * g.w + x;
  const overlaps = (a0, a1, b0, b1) => a0 < b1 && b0 < a1;
  const inside = (t, a0, a1) => a0 < t && t < a1;

  // Distance from the exit to the far side of a box, in cells (1 = right at the exit).
  function reachOf(g, x, z, w, l) {
    if (g.top) return 1;
    if (g.axis === 'x') return g.dir > 0 ? g.w - x : x + w;
    return g.dir > 0 ? g.l - z : z + l;
  }

  // Visits the cells of a block; stops early when visit returns false.
  function each(g, x0, x1, y0, y1, z0, z1, visit) {
    for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) if (visit(g.occ[at(g, x, y, z)]) === false) return false;
    return true;
  }

  // Can a box with this stretch [L, U) sit here?
  function allowed(g, x, y, z, w, h, l, L, U, job, gaps) {
    // 1. Free for the whole stretch.
    if (!each(g, x, x + w, y, y + h, z, z + l, (list) => !list.some((iv) => overlaps(L, U, iv[0], iv[1])))) return false;
    // 1b. With gaps: no box of another job touching any face while both are aboard,
    //     so each job is a block of its own with an empty cell around it.
    if (gaps) {
      const otherJob = (list) => !list.some((iv) => iv[2] !== job && overlaps(L, U, iv[0], iv[1]));
      const shell = [];
      if (x > 0) shell.push([x - 1, x, y, y + h, z, z + l]);
      if (x + w < g.w) shell.push([x + w, x + w + 1, y, y + h, z, z + l]);
      if (z > 0) shell.push([x, x + w, y, y + h, z - 1, z]);
      if (z + l < g.l) shell.push([x, x + w, y, y + h, z + l, z + l + 1]);
      if (y > 0) shell.push([x, x + w, y - 1, y, z, z + l]);
      if (y + h < g.h) shell.push([x, x + w, y + h, y + h + 1, z, z + l]);
      for (const b of shell) if (!each(g, b[0], b[1], b[2], b[3], b[4], b[5], otherJob)) return false;
    }
    // 2. Resting on the floor, or on boxes aboard for the whole stretch.
    if (y > 0 && !each(g, x, x + w, y - 1, y, z, z + l, (list) => list.some((iv) => iv[0] <= L && iv[1] >= U))) return false;
    const inWay = (list) => !list.some((iv) => inside(L, iv[0], iv[1]) || inside(U, iv[0], iv[1]));
    const blocks = (list) => !list.some((iv) => inside(iv[0], L, U) || inside(iv[1], L, U));
    // 2b. Not across the way out of a bay that opens into this one, when that cargo moves.
    if (g.pass) {
      for (let yy = y; yy < y + h; yy++) for (let zz = z; zz < z + l; zz++) for (let xx = x; xx < x + w; xx++) {
        if (!blocks(g.pass[at(g, xx, yy, zz)])) return false;
      }
    }
    // 2c. Through the next bay: the way across it is clear when this box moves.
    if (g.via) {
      const p = g.via;
      for (const b of pathOf(g, x, y, z, w, h, l)) if (!each(p, b[0], b[1], b[2], b[3], b[4], b[5], inWay)) return false;
    }
    // Outside a frame: reached from the outside, so only what is on top or under it counts.
    if (g.top) {
      if (!each(g, x, x + w, y + h, g.h, z, z + l, inWay)) return false;
      if (!each(g, x, x + w, 0, y, z, z + l, blocks)) return false;
      return true;
    }
    // The lane between the box and the exit, and the lane behind it.
    let front, back;
    if (g.axis === 'x') {
      front = g.dir > 0 ? [x + w, g.w, y, y + h, z, z + l] : [0, x, y, y + h, z, z + l];
      back = g.dir > 0 ? [0, x, y, y + h, z, z + l] : [x + w, g.w, y, y + h, z, z + l];
    } else {
      front = g.dir > 0 ? [x, x + w, y, y + h, z + l, g.l] : [x, x + w, y, y + h, 0, z];
      back = g.dir > 0 ? [x, x + w, y, y + h, 0, z] : [x, x + w, y, y + h, z + l, g.l];
    }
    // 3. Nothing in front of it or on top of it when it goes on or comes off.
    if (!each(g, front[0], front[1], front[2], front[3], front[4], front[5], inWay)) return false;
    if (!each(g, x, x + w, y + h, g.h, z, z + l, inWay)) return false;
    // 4. And it is not in the way of a box behind it or under it.
    if (!each(g, back[0], back[1], back[2], back[3], back[4], back[5], blocks)) return false;
    if (!each(g, x, x + w, 0, y, z, z + l, blocks)) return false;
    return true;
  }

  // The first allowed spot in a grid within `reach` of the exit. Lane by lane
  // across the bay, and in a lane deepest first, then lowest: the way a bay is
  // filled by hand, so a later load can have a lane of its own.
  function spotFor(g, box, reach, aligned, gaps) {
    if (g.max && box.size > g.max) return null;
    const [bw, bh, bl] = BOX[box.size];
    const turns = bw === bl ? [[bw, bl]] : [[bw, bl], [bl, bw]];
    // On an outside frame: the layer against the spine first, spread across it,
    // so as few boxes as possible sit on others.
    if (g.top) {
      for (let y = 0; y + bh <= g.h; y++) for (let x = 0; x < g.w; x++) for (let z = 0; z < g.l; z++) for (const [w, l] of turns) {
        if (x + w > g.w || z + l > g.l) continue;
        if (allowed(g, x, y, z, w, bh, l, box.loadedAt, box.leavesAt, box.job, gaps)) return { x, y, z, w, h: bh, l };
      }
      return null;
    }
    const span = g.axis === 'x' ? g.w : g.l;
    const across = g.axis === 'x' ? g.l : g.w;
    // Lanes in order. Aligned: lanes on a grid the width of the box first, then the odd offsets.
    const lanes = [];
    if (aligned) {
      const step = Math.min(...turns.map(([w, l]) => (g.axis === 'x' ? l : w)));
      for (let c = 0; c < across; c += step) lanes.push(c);
    }
    for (let c = 0; c < across; c++) if (!lanes.includes(c)) lanes.push(c);
    for (const c of lanes) {
      for (let r = Math.min(span, (!g.top && reach) || span); r >= 1; r--) {
        for (let y = 0; y + bh <= g.h; y++) {
          for (const [w, l] of turns) {
            const along = g.axis === 'x' ? w : l;
            const wide = g.axis === 'x' ? l : w;
            if (r < along || c + wide > across) continue;
            let x, z;
            if (g.axis === 'x') { x = g.dir > 0 ? g.w - r : r - w; z = c; }
            else { z = g.dir > 0 ? g.l - r : r - l; x = c; }
            if (x < 0 || z < 0 || x + w > g.w || z + l > g.l) continue;
            if (allowed(g, x, y, z, w, bh, l, box.loadedAt, box.leavesAt, box.job, gaps)) return { x, y, z, w, h: bh, l };
          }
        }
      }
    }
    return null;
  }

  function unplace(g, box) {
    const drop = (list) => { for (let i = list.length - 1; i >= 0; i--) if (list[i][3] === box) list.splice(i, 1); };
    each(g, box.x, box.x + box.w, box.y, box.y + box.h, box.z, box.z + box.l, drop);
    if (g.via) for (const b of box.path || []) eachPass(g.via, b, drop);
    box.path = null;
  }
  function eachPass(p, b, visit) {
    for (let y = b[2]; y < b[3]; y++) for (let z = b[4]; z < b[5]; z++) for (let x = b[0]; x < b[1]; x++) visit(p.pass[at(p, x, y, z)]);
  }

  // The allowed spot nearest the exit in one grid: shallowest first, then lowest.
  function nearestSpot(g, box, gaps) {
    if (g.max && box.size > g.max) return null;
    const [bw, bh, bl] = BOX[box.size];
    const turns = bw === bl ? [[bw, bl]] : [[bw, bl], [bl, bw]];
    const span = g.axis === 'x' ? g.w : g.l;
    const across = g.axis === 'x' ? g.l : g.w;
    for (let r = 1; r <= span; r++) {
      for (let y = 0; y + bh <= g.h; y++) {
        for (let c = 0; c < across; c++) {
          for (const [w, l] of turns) {
            const along = g.axis === 'x' ? w : l;
            const wide = g.axis === 'x' ? l : w;
            if (r < along || c + wide > across) continue;
            let x, z;
            if (g.axis === 'x') { x = g.dir > 0 ? g.w - r : r - w; z = c; }
            else { z = g.dir > 0 ? g.l - r : r - l; x = c; }
            if (x < 0 || z < 0 || x + w > g.w || z + l > g.l) continue;
            if (allowed(g, x, y, z, w, bh, l, box.loadedAt, box.leavesAt, box.job, gaps)) return { x, y, z, w, h: bh, l, r };
          }
        }
      }
    }
    return null;
  }

  // Cargo that comes off sooner is moved as near the exit as the rules allow:
  // nothing in its way, nothing it blocks, a gap from other jobs. A box with
  // another box resting on it at any time stays where it is.
  function pullForward(placed, gaps) {
    // Soonest off first, top of a stack before what it sits on; repeated while boxes still move.
    const soonest = placed.slice().sort((a, b) => a.leavesAt - b.leavesAt || b.y - a.y || b.loadedAt - a.loadedAt);
    for (let pass = 0, moved = true; moved && pass < 4; pass++) {
      moved = false;
      for (const box of soonest) if (pullOne(box, gaps)) moved = true;
    }
  }
  function pullOne(box, gaps) {
    const g = box.gridRef;
    if (g.top) return false;
    const carrying = !each(g, box.x, box.x + box.w, box.y + box.h, Math.min(g.h, box.y + box.h + 1), box.z, box.z + box.l,
      (list) => !list.some((iv) => iv[3] !== box && overlaps(box.loadedAt, box.leavesAt, iv[0], iv[1])));
    if (carrying) return false;
    const now = reachOf(g, box.x, box.z, box.w, box.l);
    unplace(g, box);
    const spot = nearestSpot(g, box, gaps);
    const better = spot && (spot.r < now || (spot.r === now && spot.y < box.y));
    if (better) Object.assign(box, { x: spot.x, y: spot.y, z: spot.z, w: spot.w, h: spot.h, l: spot.l });
    place(g, box);
    return !!better;
  }

  function place(g, box) {
    each(g, box.x, box.x + box.w, box.y, box.y + box.h, box.z, box.z + box.l, (list) => { list.push([box.loadedAt, box.leavesAt, box.job, box]); });
    if (g.via) {
      box.path = pathOf(g, box.x, box.y, box.z, box.w, box.h, box.l);
      for (const b of box.path) eachPass(g.via, b, (list) => { list.push([box.loadedAt, box.leavesAt, box.job, box]); });
    }
  }

  // Does box a have to go on before box b at the same stop (b is in front of a or on top of it)?
  function before(a, b) {
    // A box in a bay that opens into another goes on before what stands in its way there.
    if (a.gridRef.via && a.gridRef.via === b.gridRef) {
      return (a.path || []).some((p) => b.x < p[1] && p[0] < b.x + b.w && b.y < p[3] && p[2] < b.y + b.h && b.z < p[5] && p[4] < b.z + b.l);
    }
    if (a.grid !== b.grid) return false;
    const g = a.gridRef;
    const overX = a.x < b.x + b.w && b.x < a.x + a.w;
    const overY = a.y < b.y + b.h && b.y < a.y + a.h;
    const overZ = a.z < b.z + b.l && b.z < a.z + a.l;
    if (overX && overZ && b.y >= a.y + a.h) return true;
    if (g.top) return false;
    if (g.axis === 'x') return overY && overZ && (g.dir > 0 ? b.x >= a.x + a.w : b.x + b.w <= a.x);
    return overX && overY && (g.dir > 0 ? b.z >= a.z + a.l : b.z + b.l <= a.z);
  }
  // Boxes in the order they go on: back and bottom first.
  function loadingOrder(boxes) {
    const left = boxes.slice().sort((a, b) => a.grid - b.grid || reachOf(b.gridRef, b.x, b.z, b.w, b.l) - reachOf(a.gridRef, a.x, a.z, a.w, a.l) || a.y - b.y);
    const out = [];
    while (left.length) {
      const i = left.findIndex((b) => !left.some((a) => a !== b && before(a, b)));
      out.push(left.splice(i < 0 ? 0 : i, 1)[0]);
    }
    return out;
  }

  function makeGrids(record) {
    const floors = floorsOf(record);
    const grids = record.grids.map((g, i) => makeGrid(g, i, floors[i], !!record.outside));
    linkBays(grids);
    return grids;
  }

  // The run's boxes, each with its stretch aboard.
  function boxesOf(plan, record, maxBoxOf, shipMax) {
    const leavesAt = new Map();
    const loadsAt = new Map();
    plan.steps.forEach((step, i) => {
      (step.unload || []).forEach((line) => { if (!leavesAt.has(line)) leavesAt.set(line, i); });
      (step.load || []).forEach((line) => { if (!loadsAt.has(line)) loadsAt.set(line, i); });
    });
    const boxes = [];
    for (const [line, loadedAt] of loadsAt) {
      const l = plan.lines[line];
      const leaves = leavesAt.has(line) ? leavesAt.get(line) : plan.steps.length;
      if (!l || l.package || leaves <= loadedAt) continue;
      const given = maxBoxOf ? maxBoxOf(line) : null;
      const job = l.contractID || 'line ' + line;
      // The real crates when known: those sizes exactly.
      if (Array.isArray(given) && given.length) {
        for (const size of given) boxes.push({ line, job, size, loadedAt, leavesAt: leaves });
        continue;
      }
      const max = Math.min(given || shipMax, shipMax);
      for (const size of splitBoxes(l.qty, max, record.sizes)) boxes.push({ line, job, size, loadedAt, leavesAt: leaves });
    }
    return boxes;
  }

  // Lays out a whole run. Tries the fewest bays (nose ramp bays first) and the
  // shortest reach from the exit that hold everything, so cargo sits near the ramp.
  //   plan: { lines: [{ qty, cargo, package }], steps: [{ load: [line], unload: [line] }] }
  //   record: a grid record from findGrid
  //   maxBoxOf(lineIndex): the largest box the contract uses, or null
  // Returns { grids, stops: [{ aboard, loaded, unloaded, offGrid, loadOrder, unloadOrder, exits }] }.
  // A box: { line, size, grid, x, y, z, w, h, l, loadedAt, leavesAt }.
  // Ways of placing boxes. Which one leaves fewest boxes without a clean spot
  // depends on the ship and the run, so each is tried and the best is kept.
  // Tested on 150 random near-full runs across six ships (1 Dec 2026).
  const VARIANTS = [
    { laterFirst: false, aligned: false },
    { laterFirst: true, aligned: false },
    { laterFirst: true, aligned: true },
  ];

  // The fewest boxes without a clean spot over the whole hold, and the way that got it.
  function bestVariant(plan, record, maxBoxOf, gaps) {
    let best = null;
    for (const v of VARIANTS) {
      const r = packWithin(plan, record, maxBoxOf, 0, 0, v, gaps);
      if (!best || r.lost < best.result.lost) best = { variant: v, result: r };
      if (!r.lost) break;
    }
    return best;
  }

  // How many boxes of a run have no clean spot in this ship (0 when it loads cleanly).
  // Gaps between jobs are a nicety, so they do not count against a run here.
  function unplaced(plan, record, maxBoxOf) {
    return bestVariant(plan, record, maxBoxOf, false).result.lost;
  }

  // Lays out a run with a gap between jobs when every box still gets a clean spot;
  // without the gaps when they would cost a box. result.gaps says which.
  function pack(plan, record, maxBoxOf) {
    const tight = bestVariant(plan, record, maxBoxOf, false);
    const spaced = bestVariant(plan, record, maxBoxOf, true);
    const gaps = spaced.result.lost <= tight.result.lost;
    const { variant, result: all } = gaps ? spaced : tight;
    const lost = (r) => r.lost;
    const span = Math.max(...record.grids.map((g) => (g[7] === 'x' ? g[3] : g[5])));
    // Big loads in big holds: the whole hold is the answer, skip the search.
    if (all.boxes > 400) return Object.assign(all, { gaps });
    for (let bays = 1; bays <= record.grids.length; bays++) {
      let best = packWithin(plan, record, maxBoxOf, 0, bays, variant, gaps);
      if (lost(best) > lost(all)) continue;
      let lo = 1, hi = span;
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        const tried = packWithin(plan, record, maxBoxOf, mid, bays, variant, gaps);
        if (lost(tried) <= lost(all)) { best = tried; hi = mid; } else lo = mid + 1;
      }
      return Object.assign(best, { gaps });
    }
    return Object.assign(all, { gaps });
  }

  // Pairs of jobs whose boxes touch face to face among the boxes aboard: [[jobA, jobB]].
  function touching(aboard) {
    if (aboard.length > 400) return [];
    const pairs = new Map();
    for (let i = 0; i < aboard.length; i++) {
      const a = aboard[i];
      for (let j = i + 1; j < aboard.length; j++) {
        const b = aboard[j];
        if (a.job === b.job || a.grid !== b.grid) continue;
        const ox = a.x < b.x + b.w && b.x < a.x + a.w, oy = a.y < b.y + b.h && b.y < a.y + a.h, oz = a.z < b.z + b.l && b.z < a.z + a.l;
        const tx = a.x + a.w === b.x || b.x + b.w === a.x, ty = a.y + a.h === b.y || b.y + b.h === a.y, tz = a.z + a.l === b.z || b.z + b.l === a.z;
        if ((tx && oy && oz) || (ty && ox && oz) || (tz && ox && oy)) {
          const key = [a.job, b.job].sort().join('|');
          if (!pairs.has(key)) pairs.set(key, [a.job, b.job].sort());
        }
      }
    }
    return [...pairs.values()];
  }

  // bays: use only the first this many bays in fill order (0 for all). reach: 0 for no limit.
  // gaps: keep an empty cell between jobs.
  function packWithin(plan, record, maxBoxOf, reach, bays, variant, gaps) {
    const v = variant || VARIANTS[0];
    const grids = makeGrids(record);
    const shipMax = Math.max(...grids.map((g) => g.max || 32));
    const order = grids.slice().sort((a, b) => !!a.via - !!b.via || EXIT_RANK[a.exit] - EXIT_RANK[b.exit] || b.w * b.h * b.l - a.w * a.h * a.l || a.index - b.index).slice(0, bays || grids.length);
    const boxes = boxesOf(plan, record, maxBoxOf, shipMax);
    // Boxes aboard until the end are placed first, so the deep spots are theirs
    // even when they are picked up late in the run.
    // laterFirst: among boxes that come off at the same stop, the ones picked up later choose first.
    boxes.sort((a, b) => b.leavesAt - a.leavesAt || (v.laterFirst ? b.loadedAt - a.loadedAt : a.loadedAt - b.loadedAt) || b.size - a.size || a.line - b.line);
    // A bay that opens into another is the deepest place there is: tried first,
    // so what stays longest goes there and nothing short-stay ends up behind it.
    const tryOrder = order.filter((g) => g.via).concat(order.filter((g) => !g.via));
    const placed = [];
    const off = [];
    for (const box of boxes) {
      let spot = null;
      let g = null;
      for (const grid of tryOrder) { spot = spotFor(grid, box, reach, v.aligned, gaps); if (spot) { g = grid; break; } }
      if (!spot) { off.push(box); continue; }
      Object.assign(box, spot, { grid: g.index, gridRef: g });
      place(g, box);
      placed.push(box);
    }
    pullForward(placed, gaps);
    const stops = plan.steps.map((step, i) => {
      const aboard = placed.filter((b) => b.loadedAt <= i && i < b.leavesAt);
      const loaded = placed.filter((b) => b.loadedAt === i);
      const unloaded = placed.filter((b) => b.leavesAt === i);
      const exits = [...new Set(loaded.concat(unloaded).map((b) => b.gridRef.exit).filter(Boolean))].sort((a, b) => EXIT_RANK[a] - EXIT_RANK[b]);
      return {
        aboard, loaded, unloaded, exits,
        loadOrder: loadingOrder(loaded),
        unloadOrder: loadingOrder(unloaded).reverse(),
        offGrid: off.filter((b) => b.loadedAt <= i && i < b.leavesAt),
        touching: touching(aboard),
        moves: 0,
      };
    });
    return { grids, stops, lost: off.length, boxes: boxes.length };
  }

  // Groups the boxes going on at a stop by load: [{ line, boxes, n }]. Loads that
  // come off last go on first. n numbers the steps: loads that come off at the
  // same stop share a number, because they can go on in any order, back to front.
  // A load that comes off later is never behind or under one that comes off sooner,
  // so loading step by step never blocks anything.
  function groupsOf(order) {
    const groups = [];
    const byLine = new Map();
    for (const b of order) {
      if (!byLine.has(b.line)) { const g = { line: b.line, boxes: [], leavesAt: b.leavesAt }; byLine.set(b.line, g); groups.push(g); }
      byLine.get(b.line).boxes.push(b);
    }
    groups.sort((a, b) => b.leavesAt - a.leavesAt);
    const steps = [...new Set(groups.map((g) => g.leavesAt))];
    groups.forEach((g) => { g.n = steps.indexOf(g.leavesAt) + 1; });
    return groups;
  }

  const api = { BOX, nameKey, nameWords, findGrid, splitBoxes, pack, unplaced, groupsOf, exitKind, makeGrids };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.HC = root.HC || {};
  root.HC.cargoGrids = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
