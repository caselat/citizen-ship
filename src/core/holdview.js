// Drawings of a ship's hold, as SVG text: the grids seen from above at an
// angle, with every box of one stop of a plan in its place.
//
// Flat colour, no lighting: a box's top is its cargo colour and its two sides
// are the same colour mixed toward black, so the shape reads. Boxes loaded at
// this stop are drawn solid. Boxes already aboard are paler. Boxes that come
// off here are dashed outlines where they were. The face cargo leaves by is a
// heavy line on the floor.
// Pure functions, no window. Covered by test/run-tests.js.
(function (root) {
  'use strict';

  const COS = Math.cos(Math.PI / 6);
  const SIN = 0.5;
  // Screen position of a point in cells.
  const project = (x, y, z, s) => [(x - z) * COS * s, ((x + z) * SIN - y) * s];

  // '#rrggbb' mixed toward black by `amount` (0..1).
  function shade(hex, amount) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return hex;
    const n = parseInt(m[1], 16);
    const f = (v) => Math.round(v * (1 - amount)).toString(16).padStart(2, '0');
    return '#' + f((n >> 16) & 255) + f((n >> 8) & 255) + f(n & 255);
  }
  const pts = (list) => list.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  // The three visible faces of a box in cells: top, the +x side, the +z side.
  function faces(x, y, z, w, h, l, s) {
    const P = (a, b, c) => project(a, b, c, s);
    return {
      top: [P(x, y + h, z), P(x + w, y + h, z), P(x + w, y + h, z + l), P(x, y + h, z + l)],
      right: [P(x + w, y, z), P(x + w, y, z + l), P(x + w, y + h, z + l), P(x + w, y + h, z)],
      left: [P(x, y, z + l), P(x + w, y, z + l), P(x + w, y + h, z + l), P(x, y + h, z + l)],
    };
  }

  // grids: from cargoGrids.pack. stop: one entry of its stops.
  // opts: { colourOf(line) -> '#hex', title(box) -> text, maxWidth, maxHeight }
  function holdSVG(grids, stop, opts) {
    const o = opts || {};
    const s = 10; // pixels per cell before fitting
    // opts.turn: turn the ship half way round (on the spot, seen from above) so a
    // ramp at the far side faces the viewer. Boxes and bays keep their shapes.
    const flip = !!o.turn;
    // A box as the ship holds it: bays packed on their side are turned back here.
    const inShip = (b) => { const g = grids[b.grid]; return g.toShip ? g.toShip(b) : b; };
    const abs = (b) => { const g = grids[b.grid]; const c = inShip(b); return flip ? [-(g.x + c.x + c.w), g.y + c.y, -(g.z + c.z + c.l)] : [g.x + c.x, g.y + c.y, g.z + c.z]; };
    const dims = (b) => inShip(b);
    const gridAt = (g) => {
      const d = g.ship || g;
      return flip ? { x: -(g.x + d.w), y: g.y, z: -(g.z + d.l), w: d.w, h: d.h, l: d.l, axis: g.axis, dir: -g.dir, known: g.known, via: g.via, floor: g.floor, top: g.top, index: g.index }
        : { x: g.x, y: g.y, z: g.z, w: d.w, h: d.h, l: d.l, axis: g.axis, dir: g.dir, known: g.known, via: g.via, floor: g.floor, top: g.top, index: g.index };
    };

    // Bounds of everything drawn, to fit the picture.
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const take = (p) => { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); };
    // opts.only: the bays to draw (by index), so a small load in a big ship is drawn large.
    const shown = (o.only ? grids.filter((g) => o.only.includes(g.index)) : grids).map(gridAt);
    for (const g of shown) {
      for (const dx of [0, g.w]) for (const dy of [0, g.h]) for (const dz of [0, g.l]) take(project(g.x + dx, g.y + dy, g.z + dz, s));
    }
    const pad = 8;
    const width = maxX - minX + pad * 2;
    const height = maxY - minY + pad * 2;
    const parts = [];

    // A frame ship: the spine the bays hang on, a bar through the middle of them all.
    const frame = shown.filter((g) => g.top);
    if (frame.length > 1) {
      const lo = (f) => Math.min(...frame.map(f)), hi = (f) => Math.max(...frame.map(f));
      const cx = (lo((g) => g.x) + hi((g) => g.x + g.w)) / 2, cy = (lo((g) => g.y) + hi((g) => g.y + g.h)) / 2;
      const z0 = lo((g) => g.z), z1 = hi((g) => g.z + g.l), r = 0.6;
      const f = faces(cx - r, cy - r, z0, r * 2, r * 2, z1 - z0, s);
      parts.push('<g class="hv-spine"><title>Spine</title><polygon points="' + pts(f.left) + '"/><polygon points="' + pts(f.right) + '"/><polygon points="' + pts(f.top) + '"/></g>');
    }

    // Grids: floor, back walls as thin lines. opts.faint: bays this run does not use, drawn paler.
    const faint = new Set(o.faint || []);
    for (const g of shown) {
      const P = (a, b, c) => project(g.x + a, g.y + b, g.z + c, s);
      if (faint.has(g.index)) parts.push('<g class="hv-unused"><title>Not used on this run</title>');
      if (g.top) {
        // A bay on an outside frame: its outline, and the face against the spine shaded.
        const face = { 'y-': [P(0, 0, 0), P(g.w, 0, 0), P(g.w, 0, g.l), P(0, 0, g.l)], 'y+': [P(0, g.h, 0), P(g.w, g.h, 0), P(g.w, g.h, g.l), P(0, g.h, g.l)],
          'x-': [P(0, 0, 0), P(0, g.h, 0), P(0, g.h, g.l), P(0, 0, g.l)], 'x+': [P(g.w, 0, 0), P(g.w, g.h, 0), P(g.w, g.h, g.l), P(g.w, 0, g.l)] }[g.floor];
        parts.push('<polygon class="hv-floor" points="' + pts(face) + '"><title>Against the spine</title></polygon>');
        const c = [0, 1].flatMap((a) => [0, 1].flatMap((b) => [0, 1].map((d) => [a, b, d])));
        for (const [a, b, d] of c) for (const [e, f, k] of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
          if ((e && a) || (f && b) || (k && d)) continue;
          const p = P(a * g.w, b * g.h, d * g.l), q = P((a + e) * g.w, (b + f) * g.h, (d + k) * g.l);
          parts.push('<line class="hv-wall" x1="' + p[0].toFixed(1) + '" y1="' + p[1].toFixed(1) + '" x2="' + q[0].toFixed(1) + '" y2="' + q[1].toFixed(1) + '"/>');
        }
        if (faint.has(g.index)) parts.push('</g>');
        continue;
      }
      parts.push('<polygon class="hv-floor" points="' + pts([P(0, 0, 0), P(g.w, 0, 0), P(g.w, 0, g.l), P(0, 0, g.l)]) + '"/>');
      const back = [[P(0, 0, 0), P(0, g.h, 0)], [P(g.w, 0, 0), P(g.w, g.h, 0)], [P(0, 0, g.l), P(0, g.h, g.l)], [P(0, g.h, 0), P(g.w, g.h, 0)], [P(0, g.h, 0), P(0, g.h, g.l)]];
      for (const [a, b] of back) parts.push('<line class="hv-wall" x1="' + a[0].toFixed(1) + '" y1="' + a[1].toFixed(1) + '" x2="' + b[0].toFixed(1) + '" y2="' + b[1].toFixed(1) + '"/>');
      if (faint.has(g.index)) parts.push('</g>');
    }

    // Boxes, far ones first.
    const loaded = new Set(stop.loaded);
    const drawn = stop.aboard.map((b) => ({ b, kind: loaded.has(b) ? 'new' : 'old' })).concat((stop.unloaded || []).map((b) => ({ b, kind: 'gone' })));
    const key = (d) => { const [x, y, z] = abs(d.b); const c = dims(d.b); return x + c.w / 2 + y + c.h / 2 + z + c.l / 2; };
    drawn.sort((a, b) => key(a) - key(b));
    for (const { b, kind } of drawn) {
      const [x, y, z] = abs(b);
      const c0 = dims(b);
      const f = faces(x, y, z, c0.w, c0.h, c0.l, s);
      const title = o.title ? '<title>' + esc(o.title(b, kind)) + '</title>' : '';
      if (kind === 'gone') {
        parts.push('<g class="hv-gone">' + title + '<polygon points="' + pts(f.top) + '"/><polygon points="' + pts(f.right) + '"/><polygon points="' + pts(f.left) + '"/></g>');
        continue;
      }
      const c = (o.colourOf && o.colourOf(b.line)) || '#888888';
      parts.push('<g class="hv-box ' + (kind === 'new' ? 'hv-new' : 'hv-old') + '">' + title +
        '<polygon points="' + pts(f.left) + '" fill="' + shade(c, 0.22) + '"/>' +
        '<polygon points="' + pts(f.right) + '" fill="' + shade(c, 0.4) + '"/>' +
        '<polygon points="' + pts(f.top) + '" fill="' + c + '"/></g>');
    }

    // Frame bays: the bay's number, as in the end-on view, just off the nose end of the bay.
    const frameAll = grids.filter((g) => g.top);
    for (const g of shown) {
      if (!g.top || frameAll.length < 2) continue;
      const n = frameAll.findIndex((h) => h.index === g.index) + 1;
      // Outside the bay's outer face: away from the spine.
      const out = { 'y-': [0, 1], 'y+': [0, -1], 'x-': [1, 0], 'x+': [-1, 0] }[g.floor] || [0, 1];
      const ox = (flip ? -out[0] : out[0]), oy = out[1];
      const p = project(g.x + g.w / 2 + ox * (g.w / 2 + 1.8), g.y + g.h / 2 + oy * (g.h / 2 + 1.8), g.z + g.l / 2, s);
      parts.push('<text class="hv-baynum" x="' + p[0].toFixed(1) + '" y="' + p[1].toFixed(1) + '" text-anchor="middle" font-size="' + (s * 1.4).toFixed(1) + '">' + n + '</text>');
    }

    // Exit faces, drawn last so boxes never hide them.
    for (const g of shown) {
      if (!g.known || g.via) continue;
      const P = (a, b, c) => project(g.x + a, g.y + b, g.z + c, s);
      const edge = g.axis === 'x' ? (g.dir > 0 ? [P(g.w, 0, 0), P(g.w, 0, g.l)] : [P(0, 0, 0), P(0, 0, g.l)]) : g.dir > 0 ? [P(0, 0, g.l), P(g.w, 0, g.l)] : [P(0, 0, 0), P(g.w, 0, 0)];
      parts.push('<line class="hv-exit' + (faint.has(g.index) ? ' hv-unused' : '') + '" x1="' + edge[0][0].toFixed(1) + '" y1="' + edge[0][1].toFixed(1) + '" x2="' + edge[1][0].toFixed(1) + '" y2="' + edge[1][1].toFixed(1) + '"><title>Cargo comes out this side</title></line>');
    }

    const view = [minX - pad, minY - pad, width, height].map((n) => n.toFixed(1)).join(' ');
    const maxW = o.maxWidth || 520;
    const maxH = o.maxHeight || 240;
    const scale = Math.min(maxW / width, maxH / height, 4);

    // A number on each load, matching the order list: on the top of the box of
    // that load nearest the viewer, the same size on screen whatever the ship.
    const used = [];
    const size = 15 / scale;
    for (const label of o.labels || []) {
      if (!label.boxes.length) continue;
      const text = String(label.n);
      const w = size * (0.6 + text.length * 0.62);
      // The load's boxes nearest the viewer first; the first whose label clears the others.
      const spots = label.boxes.slice()
        .sort((a, b) => { const [ax, ay, az] = abs(a); const [bx, by, bz] = abs(b); return (bx + bz + by * 2) - (ax + az + ay * 2); })
        .map((b) => { const [x, y, z] = abs(b); const c = dims(b); return project(x + c.w / 2, y + c.h, z + c.l / 2, s); });
      const clear = (p) => !used.some((u) => Math.abs(u[0] - p[0]) < (w + u[2]) / 2 + 1 / scale && Math.abs(u[1] - p[1]) < size + 1 / scale);
      let at = spots.find(clear);
      // Nowhere clear: stack it just above the last label in the way.
      if (!at) { at = spots[0].slice(); while (!clear(at)) at[1] -= size; }
      const [cx, cy] = at;
      used.push([cx, cy, w]);
      parts.push('<g class="hv-label"><rect x="' + (cx - w / 2).toFixed(1) + '" y="' + (cy - size / 2).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + size.toFixed(1) + '"/>' +
        '<text x="' + cx.toFixed(1) + '" y="' + (cy + size * 0.32).toFixed(1) + '" text-anchor="middle" font-size="' + (size * 0.8).toFixed(1) + '">' + esc(text) + '</text></g>');
    }
    return '<svg class="holdview" viewBox="' + view + '" width="' + Math.round(width * scale) + '" height="' + Math.round(height * scale) + '" role="img" aria-label="' + esc(o.label || 'Cargo hold') + '">' + parts.join('') + '</svg>';
  }

  // A frame ship seen end on, looking down the spine from the nose: one panel
  // per ring of bays (bays that share a stretch of the spine), each bay
  // numbered, the spine in the middle. Nearer boxes hide the ones behind them.
  // opts: { colourOf(line), title(box, kind), maxWidth, maxHeight }
  function frameSVG(grids, stop, opts) {
    const o = opts || {};
    const frame = grids.filter((g) => g.top);
    if (!frame.length) return '';
    // Rings: bays whose stretch along the spine overlaps.
    const rings = [];
    for (const g of frame.slice().sort((a, b) => a.z - b.z)) {
      const ring = rings.find((r) => r.some((h) => g.z < h.z + h.ship.l && h.z < g.z + g.ship.l));
      if (ring) ring.push(g); else rings.push([g]);
    }
    const number = new Map(frame.map((g, i) => [g.index, i + 1]));
    const lo = (f) => Math.min(...frame.map(f)), hi = (f) => Math.max(...frame.map(f));
    const x0 = lo((g) => g.x), x1 = hi((g) => g.x + g.ship.w), y0 = lo((g) => g.y), y1 = hi((g) => g.y + g.ship.h);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const pad = 2, gap = 4, head = 3;
    const pw = x1 - x0 + pad * 2, ph = y1 - y0 + pad * 2 + head;
    const width = rings.length * pw + (rings.length - 1) * gap, height = ph;
    const scale = Math.min((o.maxWidth || 400) / width, (o.maxHeight || 240) / height, 12);
    // Screen position: x across, y up turned to screen down, inside panel i.
    const X = (i, x) => i * (pw + gap) + pad + (x - x0);
    const Y = (y) => head + pad + (y1 - y);
    const parts = [];
    const loaded = new Set(stop.loaded);
    const names = rings.length === 2 ? ['Front ring', 'Back ring'] : rings.map((_, i) => 'Ring ' + (i + 1));
    rings.forEach((ring, i) => {
      parts.push('<text class="hf-head" x="' + X(i, x0).toFixed(1) + '" y="' + (head - 0.8).toFixed(1) + '" font-size="1.9">' + esc(rings.length > 1 ? names[i] : 'Seen from the nose') + '</text>');
      // Spine.
      parts.push('<rect class="hf-spine" x="' + (X(i, cx) - 0.8).toFixed(1) + '" y="' + (Y(cy) - 0.8).toFixed(1) + '" width="1.6" height="1.6"><title>Spine</title></rect>');
      for (const g of ring) {
        parts.push('<rect class="hf-bay" x="' + X(i, g.x).toFixed(1) + '" y="' + Y(g.y + g.ship.h).toFixed(1) + '" width="' + g.ship.w + '" height="' + g.ship.h + '"/>');
        // The face against the spine.
        const f = { 'y-': [g.x, g.y, g.ship.w, 0.35], 'y+': [g.x, g.y + g.ship.h - 0.35, g.ship.w, 0.35], 'x-': [g.x, g.y, 0.35, g.ship.h], 'x+': [g.x + g.ship.w - 0.35, g.y, 0.35, g.ship.h] }[g.floor];
        parts.push('<rect class="hf-floor" x="' + X(i, f[0]).toFixed(1) + '" y="' + Y(f[1] + f[3]).toFixed(1) + '" width="' + f[2] + '" height="' + f[3] + '"/>');
      }
      // Boxes, furthest from the nose first so nearer ones are on top.
      const inRing = new Set(ring.map((g) => g.index));
      const drawn = stop.aboard.map((b) => ({ b, kind: loaded.has(b) ? 'new' : 'old' })).concat((stop.unloaded || []).map((b) => ({ b, kind: 'gone' })))
        .filter((d) => inRing.has(d.b.grid))
        .map((d) => { const g = grids[d.b.grid]; const c = g.toShip(d.b); return Object.assign(d, { x: g.x + c.x, y: g.y + c.y, z: g.z + c.z, w: c.w, h: c.h }); })
        .sort((a, b) => b.z - a.z || (a.kind === 'gone') - (b.kind === 'gone'));
      for (const d of drawn) {
        const title = o.title ? '<title>' + esc(o.title(d.b, d.kind)) + '</title>' : '';
        const r = 'x="' + (X(i, d.x) + 0.05).toFixed(2) + '" y="' + (Y(d.y + d.h) + 0.05).toFixed(2) + '" width="' + (d.w - 0.1).toFixed(2) + '" height="' + (d.h - 0.1).toFixed(2) + '"';
        if (d.kind === 'gone') { parts.push('<rect class="hf-gone" ' + r + '>' + title + '</rect>'); continue; }
        const c = (o.colourOf && o.colourOf(d.b.line)) || '#888888';
        parts.push('<rect class="hf-box ' + (d.kind === 'new' ? 'hv-new' : 'hv-old') + '" ' + r + ' fill="' + c + '">' + title + '</rect>');
      }
      // Bay numbers, outside each bay on the side away from the spine.
      for (const g of ring) {
        const mx = g.x + g.ship.w / 2, my = g.y + g.ship.h / 2;
        const dx = mx - cx, dy = my - cy;
        let tx = mx, ty = my;
        if (Math.abs(dx) > Math.abs(dy)) tx = dx < 0 ? g.x - 1.1 : g.x + g.ship.w + 1.1; else ty = dy < 0 ? g.y - 1.1 : g.y + g.ship.h + 1.1;
        parts.push('<text class="hf-num" x="' + X(i, tx).toFixed(1) + '" y="' + (Y(ty) + 0.6).toFixed(1) + '" text-anchor="middle" font-size="1.7">' + number.get(g.index) + '</text>');
      }
    });
    return '<svg class="holdview frameview" viewBox="0 0 ' + width.toFixed(1) + ' ' + height.toFixed(1) + '" width="' + Math.round(width * scale) + '" height="' + Math.round(height * scale) + '" role="img" aria-label="' + esc(o.label || 'Bays seen from the nose') + '">' + parts.join('') + '</svg>';
  }

  const api = { holdSVG, frameSVG, shade, project };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.HC = root.HC || {};
  root.HC.holdView = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
