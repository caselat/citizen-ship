// A flat map of a planned route, as SVG text: one panel per star system,
// seen from above, with the star, the planets on their orbits, and the stops
// numbered in the order they are flown. Distances are to scale within a panel.
// Stops at the same planet are fanned out around it so each can be read.
// Pure functions, no window. Covered by test/run-tests.js.
(function (root) {
  'use strict';

  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const sys = (l) => String((l && l.system) || '').toLowerCase();
  const title = (t) => String(t || '').replace(/\b\w/g, (c) => c.toUpperCase());
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));

  // The planet a place belongs to, when it is close to one: a station in orbit,
  // a city on the surface. Null for places out on their own (belts, Lagrange points).
  function homePlanet(loc, planets) {
    let best = null;
    for (const p of planets) {
      const d = dist(loc, p);
      // Within 2% of the planet's own distance from the star counts as at the planet.
      if (d < Math.hypot(p.x, p.y) * 0.02 && (!best || d < best.d)) best = { p, d };
    }
    return best ? best.p : null;
  }

  // Asteroid belts and rings, found from where the asteroids are: a distance from
  // the star that many asteroids share, spread all the way round. Named from this
  // list when one is known to sit there (the data names few of them).
  const BELT_NAMES = { nyx: [['Glaciem Ring', 15e9], ['Keeger Belt', 48e9]], stanton: [['Aaron Halo', 20e9]], pyro: [['Akiro Cluster', 21e9]] };
  function beltsOf(system, locations, star) {
    const rocks = locations.filter((l) => sys(l) === system && /^asteroid/i.test(l.type || ''));
    const bins = new Map();
    for (const r of rocks) {
      const d = Math.hypot(r.x - star.x, r.y - star.y);
      const key = Math.round(d / 2e9);
      if (!bins.has(key)) bins.set(key, []);
      bins.get(key).push({ d, a: Math.atan2(r.y - star.y, r.x - star.x) });
    }
    const belts = [];
    for (const list of bins.values()) {
      if (list.length < 40) continue;
      // All the way round: asteroids in at least 6 of 8 directions.
      const sectors = new Set(list.map((p) => Math.floor(((p.a + Math.PI) / (2 * Math.PI)) * 8) % 8));
      if (sectors.size < 6) continue;
      const radius = list.reduce((s2, p) => s2 + p.d, 0) / list.length;
      const known = (BELT_NAMES[system] || []).find(([, r]) => Math.abs(r - radius) < radius * 0.15);
      belts.push({ radius, name: known ? known[0] : '' });
    }
    return { belts, rocks };
  }

  // stops: [{ label, name, loc, key, pick, drop }] in flying order. pick / drop: cargo goes on / comes off there. The first is where you start.
  // locations: every known location (for planets, stars and jump points).
  // jumps: [{ entryID, exitID }].
  // Returns { svg: [one per system, in order], systems: [names] }.
  function routeMaps(stops, locations, jumps, opts) {
    const o = opts || {};
    const W = o.width || 560;
    const H = o.height || 420;
    const known = stops.filter((s) => s.loc && isFinite(s.loc.x) && isFinite(s.loc.y));
    if (!known.length) return { svg: [], systems: [] };
    const byID = new Map((locations || []).map((l) => [l.id, l]));

    // Split the route into runs in one system. A run that changes system goes
    // through that system's jump point.
    const runs = [];
    for (const s of known) {
      const last = runs[runs.length - 1];
      if (!last || last.system !== sys(s.loc)) runs.push({ system: sys(s.loc), stops: [] });
      runs[runs.length - 1].stops.push(s);
    }
    // Jump connections both ways, as [{ from, to, out, in }].
    const links = [];
    for (const j of jumps || []) {
      const a = byID.get(j.entryID);
      const b = byID.get(j.exitID);
      if (!a || !b) continue;
      links.push({ from: sys(a), to: sys(b), out: a, in: b });
      links.push({ from: sys(b), to: sys(a), out: b, in: a });
    }
    // The jumps from one system to another, fewest first (Nyx to Stanton goes by Pyro).
    const chain = (from, to) => {
      let frontier = [[from, []]];
      const seen = new Set([from]);
      for (let depth = 0; depth < 6 && frontier.length; depth++) {
        const next = [];
        for (const [at, hops] of frontier) {
          for (const link of links.filter((l) => l.from === at)) {
            if (link.to === to) return hops.concat([link]);
            if (seen.has(link.to)) continue;
            seen.add(link.to);
            next.push([link.to, hops.concat([link])]);
          }
        }
        frontier = next;
      }
      return null;
    };
    runs.forEach((run, i) => {
      if (!i) return;
      const prev = runs[i - 1];
      const hops = chain(prev.system, run.system);
      prev.gateOut = hops && hops[0].out;
      prev.nextSystem = hops ? hops[0].to : run.system;
      prev.beyond = hops && hops.length > 1 ? run.system : '';
      run.gateIn = hops && hops[hops.length - 1].in;
      run.prevSystem = hops ? hops[hops.length - 1].from : prev.system;
      // Systems flown through on the way get a panel of their own: in by one jump point, out by the next.
      run.transits = hops ? hops.slice(0, -1).map((h, j) => ({ system: h.to, stops: [], gateIn: h.in, gateOut: hops[j + 1].out, prevSystem: h.from, nextSystem: hops[j + 1].to, transit: true })) : [];
    });
    const all = [];
    for (const run of runs) { (run.transits || []).forEach((t) => all.push(t)); all.push(run); }
    runs.length = 0;
    all.forEach((r) => runs.push(r));

    const svg = runs.map((run) => panel(run, locations || [], W, H, o));
    // labels: the stop labels drawn in each panel, so a page can say which stops a panel holds.
    return { svg, systems: runs.map((r) => r.system), labels: runs.map((r) => r.stops.map((s) => s.label)) };
  }

  // opts.numbersOnly: stops show their numbers only (a legend beside names them).
  // opts.scenery: asteroid belts, moons and every planet named, for a solar-system look.
  function panel(run, locations, W, H, opts) {
    const o = opts || {};
    const inSystem = locations.filter((l) => sys(l) === run.system);
    const star = inSystem.find((l) => /^star$/i.test(l.type)) || { x: 0, y: 0, name: '' };
    const planets = inSystem.filter((l) => /^planet$/i.test(l.type));
    const gates = [run.gateIn, run.gateOut].filter(Boolean);

    // Scale: the whole system, so the route is seen in place.
    const reach = Math.max(1, ...planets.map((p) => Math.hypot(p.x - star.x, p.y - star.y)), ...run.stops.map((s) => Math.hypot(s.loc.x - star.x, s.loc.y - star.y)), ...gates.map((g) => Math.hypot(g.x - star.x, g.y - star.y)), ...(o.scenery ? beltsOf(run.system, locations, star).belts.map((b) => b.radius) : []));
    const pad = 34;
    const r = Math.min(W, H) / 2 - pad;
    const cx = W / 2;
    const cy = H / 2 + 8;
    const k = r / (reach * 1.04);
    const P = (l) => [cx + (l.x - star.x) * k, cy - (l.y - star.y) * k];

    const parts = [];
    // Scenery under everything: belts as a scatter of their real asteroids, moons as specks.
    let belts = [];
    if (o.scenery) {
      const found = beltsOf(run.system, locations, star);
      belts = found.belts;
      for (const b of belts) parts.push('<circle class="rm-belt" cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + (b.radius * k).toFixed(1) + '"/>');
      for (const r of found.rocks) { const [x, y] = P(r); parts.push('<circle class="rm-rock" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="0.9"/>'); }
      for (const m of inSystem.filter((l) => /^moon$/i.test(l.type))) { const [x, y] = P(m); parts.push('<circle class="rm-moon" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="1.6"><title>' + esc(m.name) + '</title></circle>'); }
    }
    parts.push('<text class="rm-system" x="12" y="20">' + esc(title(run.system)) + '</text>');
    parts.push('<text class="rm-note" x="' + (W - 12) + '" y="20" text-anchor="end">' + (run.transit ? 'Passing through' : 'Seen from above') + '</text>');
    // Orbits and planets.
    for (const p of planets) {
      const rr = Math.hypot(p.x - star.x, p.y - star.y) * k;
      parts.push('<circle class="rm-orbit" cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + rr.toFixed(1) + '"/>');
    }
    parts.push('<circle class="rm-star" cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="' + (o.scenery ? 8 : 5) + '"><title>' + esc(star.name || '') + '</title></circle>');
    for (const p of planets) {
      const [x, y] = P(p);
      parts.push('<circle class="rm-planet" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (o.scenery ? 5 : 3.5) + '"><title>' + esc(p.name) + '</title></circle>');
    }

    // Where each stop is drawn. Places at one planet share a fan around it.
    const spots = new Map();
    const atPlanet = new Map();
    for (const s of run.stops) {
      const key = s.key || s.loc.id || s.loc.name;
      if (spots.has(key)) continue;
      const home = homePlanet(s.loc, planets);
      if (home) { if (!atPlanet.has(home)) atPlanet.set(home, []); atPlanet.get(home).push(key); }
      spots.set(key, { key, loc: s.loc, home, labels: [], name: s.name || s.loc.name, pick: false, drop: false });
    }
    for (const [home, locs] of atPlanet) {
      const [hx, hy] = P(home);
      const out = Math.atan2(hy - cy, hx - cx) || 0;
      locs.forEach((key, i) => {
        const spread = locs.length === 1 ? 0 : (i - (locs.length - 1) / 2) * 0.9;
        const a = out + spread;
        const d = 20 + (locs.length > 3 ? 6 : 0);
        spots.get(key).xy = [hx + Math.cos(a) * d, hy + Math.sin(a) * d];
      });
    }
    const placed = [];
    for (const spot of spots.values()) {
      if (!spot.xy) spot.xy = P(spot.loc);
      // Keep markers from sitting on each other.
      for (let tries = 0; tries < 8; tries++) {
        const near = placed.find((q) => Math.hypot(q[0] - spot.xy[0], q[1] - spot.xy[1]) < 22);
        if (!near) break;
        spot.xy = [spot.xy[0] + 14, spot.xy[1] + 14];
      }
      placed.push(spot.xy);
    }
    const keyOf = (s) => s.key || s.loc.id || s.loc.name;
    run.stops.forEach((s) => {
      const spot = spots.get(keyOf(s));
      spot.labels.push(s.label);
      if (s.pick) spot.pick = true;
      if (s.drop) spot.drop = true;
    });

    // The path: in through a jump point, every stop in order, out through one.
    const path = [];
    if (run.gateIn) path.push(P(run.gateIn));
    run.stops.forEach((s) => path.push(spots.get(keyOf(s)).xy));
    if (run.gateOut) path.push(P(run.gateOut));
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1], path[i]];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1) continue;
      parts.push('<line class="rm-leg" x1="' + a[0].toFixed(1) + '" y1="' + a[1].toFixed(1) + '" x2="' + b[0].toFixed(1) + '" y2="' + b[1].toFixed(1) + '"/>');
      // A small arrowhead halfway, pointing the way you fly.
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const tip = (dx, dy) => [mx + Math.cos(ang) * dx - Math.sin(ang) * dy, my + Math.sin(ang) * dx + Math.cos(ang) * dy];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 40) parts.push('<polygon class="rm-arrow" points="' + [tip(5, 0), tip(-4, 4), tip(-4, -4)].map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ') + '"/>');
    }
    for (const [gate, other, way] of [[run.gateIn, run.prevSystem, 'From'], [run.gateOut, run.nextSystem, 'To']]) {
      if (!gate) continue;
      const [x, y] = P(gate);
      parts.push('<polygon class="rm-gate" points="' + [[x, y - 7], [x + 7, y], [x, y + 7], [x - 7, y]].map((p) => p.join(',')).join(' ') + '"><title>' + esc(gate.name) + '</title></polygon>');
      const then = way === 'To' && run.beyond ? ', then ' + title(run.beyond) : '';
      parts.push('<text class="rm-gate-name" x="' + (x + 11).toFixed(1) + '" y="' + (y + 4).toFixed(1) + '">' + way + ' ' + esc(title(other) + then) + '</text>');
    }

    // Markers on top: a filled square with the stop numbers. Names go where
    // they cover nothing: right, left, above or below the marker.
    const taken = [];
    const overlaps = (b) => clash(b) > 0;
    // How badly a label box clashes: overlap with what is drawn, and a large cost for leaving the panel.
    const clash = (b) => {
      let cost = (b.x < 0 || b.y < 26 || b.x + b.w > W || b.y + b.h > H) ? 1e6 : 0;
      for (const t of taken) cost += Math.max(0, Math.min(b.x + b.w, t.x + t.w) - Math.max(b.x, t.x)) * Math.max(0, Math.min(b.y + b.h, t.y + t.h) - Math.max(b.y, t.y));
      return cost;
    };
    const marks = [];
    for (const spot of spots.values()) {
      const [x, y] = spot.xy;
      const text = spot.labels.join(', ');
      const w = Math.max(18, 8 + text.length * 7);
      marks.push({ spot, x, y, w, text });
      taken.push({ x: x - w / 2 - 2, y: y - 11, w: w + 4, h: 22 });
    }
    const names = [];
    for (const m of marks) {
      const tw = m.spot.name.length * 6.6;
      const tries = [
        [m.x + m.w / 2 + 6, m.y + 4, 'start', { x: m.x + m.w / 2 + 4, y: m.y - 8, w: tw + 4, h: 16 }],
        [m.x - m.w / 2 - 6, m.y + 4, 'end', { x: m.x - m.w / 2 - 8 - tw, y: m.y - 8, w: tw + 4, h: 16 }],
        [m.x, m.y - 15, 'middle', { x: m.x - tw / 2 - 2, y: m.y - 27, w: tw + 4, h: 16 }],
        [m.x, m.y + 24, 'middle', { x: m.x - tw / 2 - 2, y: m.y + 12, w: tw + 4, h: 16 }],
        [m.x + m.w / 2 + 6, m.y - 14, 'start', { x: m.x + m.w / 2 + 4, y: m.y - 26, w: tw + 4, h: 16 }],
        [m.x + m.w / 2 + 6, m.y + 22, 'start', { x: m.x + m.w / 2 + 4, y: m.y + 10, w: tw + 4, h: 16 }],
      ];
      if (o.numbersOnly) continue;
      const pick = tries.find((t) => !overlaps(t[3])) || tries.slice().sort((a, b) => clash(a[3]) - clash(b[3]))[0];
      taken.push(pick[3]);
      names.push('<text class="rm-name" x="' + pick[0].toFixed(1) + '" y="' + pick[1].toFixed(1) + '" text-anchor="' + pick[2] + '">' + esc(m.spot.name) + '</text>');
    }
    // Planet names where they fit (with the scenery on, any side of the dot); the dot keeps its name on hover.
    const sides = (x, y, tw) => [[x + 8, y - 6, 'start', { x: x + 6, y: y - 17, w: tw + 4, h: 14 }]].concat(o.scenery ? [
      [x - 8, y - 6, 'end', { x: x - 10 - tw, y: y - 17, w: tw + 4, h: 14 }],
      [x + 8, y + 15, 'start', { x: x + 6, y: y + 4, w: tw + 4, h: 14 }],
      [x - 8, y + 15, 'end', { x: x - 10 - tw, y: y + 4, w: tw + 4, h: 14 }]] : []);
    for (const p of planets) {
      const [x, y] = P(p);
      const pick = sides(x, y, p.name.length * 6).find((t) => !overlaps(t[3]));
      if (!pick) continue;
      taken.push(pick[3]);
      parts.push('<text class="rm-planet-name" x="' + pick[0].toFixed(1) + '" y="' + pick[1].toFixed(1) + '" text-anchor="' + pick[2] + '">' + esc(p.name) + '</text>');
    }
    // Belt names on the ring, at the first clear spot going round.
    for (const b of belts) {
      if (!b.name) continue;
      const r = b.radius * k;
      const tw = b.name.length * 6;
      for (let i = 0; i < 16; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 8;
        const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        const box = { x: x - tw / 2 - 2, y: y - 9, w: tw + 4, h: 14 };
        if (overlaps(box)) continue;
        taken.push(box);
        parts.push('<text class="rm-belt-name" x="' + x.toFixed(1) + '" y="' + (y + 2).toFixed(1) + '" text-anchor="middle">' + esc(b.name) + '</text>');
        break;
      }
    }
    // Marker colour says what happens there: pick up, drop off, or both (split corner to corner).
    for (const m of marks) {
      const start = m.spot.labels[0] === 'Start' && m.spot.labels.length === 1;
      const kind = m.spot.pick && m.spot.drop ? 'both' : m.spot.pick ? 'pick' : m.spot.drop ? 'drop' : '';
      const x0 = m.x - m.w / 2, y0 = m.y - 9, x1 = x0 + m.w, y1 = y0 + 18;
      const shape = kind === 'both'
        ? '<polygon class="rm-pick" points="' + [[x0, y0], [x1, y0], [x0, y1]].map((q) => q.map((n) => n.toFixed(1)).join(',')).join(' ') + '"/>' +
          '<polygon class="rm-drop" points="' + [[x1, y0], [x1, y1], [x0, y1]].map((q) => q.map((n) => n.toFixed(1)).join(',')).join(' ') + '"/>'
        : '<rect' + (kind ? ' class="rm-' + kind + '"' : '') + ' x="' + x0.toFixed(1) + '" y="' + y0.toFixed(1) + '" width="' + m.w + '" height="18"/>';
      const what = kind === 'both' ? 'pick up and drop off' : kind === 'pick' ? 'pick up' : kind === 'drop' ? 'drop off' : '';
      parts.push('<g class="rm-stop' + (start ? ' rm-start' : '') + (kind ? ' rm-' + kind + '-stop' : '') + '"><title>' + esc(m.spot.name + (what ? ': ' + what : '')) + '</title>' + shape +
        '<text x="' + m.x.toFixed(1) + '" y="' + (m.y + 4.5).toFixed(1) + '" text-anchor="middle">' + esc(m.text) + '</text></g>');
    }
    // Where you are (opts.here: a stop's key, opts.hereLoc: the place): a ring round that stop's
    // marker, or a marker of its own when you are somewhere off the route in this system.
    if (o.here || o.hereLoc) {
      const at = marks.find((m) => m.spot.key === o.here);
      let x, y, w;
      if (at) { x = at.x; y = at.y; w = at.w; }
      else if (o.hereLoc && sys(o.hereLoc) === run.system && typeof o.hereLoc.x === 'number') {
        [x, y] = P(o.hereLoc); w = 14;
        parts.push('<circle class="rm-you-dot" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="5"><title>' + esc('You are here: ' + (o.hereName || o.hereLoc.name || '')) + '</title></circle>');
      }
      if (x != null) {
        parts.push('<rect class="rm-you" x="' + (x - w / 2 - 5).toFixed(1) + '" y="' + (y - 14).toFixed(1) + '" width="' + (w + 10) + '" height="28" rx="3"/>');
        parts.push('<text class="rm-you-label" x="' + x.toFixed(1) + '" y="' + (y - 19).toFixed(1) + '" text-anchor="middle">YOU</text>');
      }
    }
    parts.push(names.join(''));
    return '<svg class="routemap" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="Route in ' + esc(title(run.system)) + '">' + parts.join('') + '</svg>';
  }

  // Where a place is, in a word: its planet when it is at one, else the belt it
  // sits in, else its parent body (a moon's planet, say). '' when none fits.
  function areaOf(loc, locations, jumps) {
    if (!loc) return '';
    if (/jump ?point/i.test(loc.name)) {
      // Where it leads, which its name may not say (Nyx's Castra gate goes to Stanton for now).
      const byID = new Map((locations || []).map((l) => [l.id, l]));
      const j = (jumps || []).find((x) => x.entryID === loc.id || x.exitID === loc.id);
      const other = j && byID.get(j.entryID === loc.id ? j.exitID : j.entryID);
      return other ? 'Jump point to ' + title(sys(other)) : 'Jump point';
    }
    const inSystem = (locations || []).filter((l) => sys(l) === sys(loc));
    const planets = inSystem.filter((l) => /^planet$/i.test(l.type));
    const home = homePlanet(loc, planets);
    if (home && home.name !== loc.name) return home.name;
    const star = inSystem.find((l) => /^star$/i.test(l.type)) || { x: 0, y: 0 };
    const d = Math.hypot(loc.x - star.x, loc.y - star.y);
    const belt = beltsOf(sys(loc), locations || [], star).belts.find((b) => b.name && Math.abs(b.radius - d) < b.radius * 0.12);
    if (belt) return belt.name;
    const parent = (locations || []).find((l) => l.id === loc.parentID);
    return parent && !/^star$/i.test(parent.type) && parent.name !== loc.name ? parent.name : '';
  }

  const api = { routeMaps, homePlanet, areaOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.HC = root.HC || {};
  root.HC.routeMap = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
