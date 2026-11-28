// The visual code of Citizen Ship: how data becomes colour and shape.
// One place decides it, so the same cargo looks the same on every screen.
//
//   colour           = which cargo (decided from its name, always the same)
//   width            = how many SCU
//   bars in a block  = the boxes it comes in: one bar per box, so small boxes
//                      make thin slivers and 32 SCU boxes make wide slabs
//   one solid block  = box size not known
//   one row          = the hold after one stop; rows stack in flying order
//   empty space      = room left, measured against the fullest the hold gets
//
// Pure functions only. Nothing here draws; the app turns the results into HTML.
(function (root) {
  'use strict';

  // One colour per cargo. They are drawn on black, apart from the tile
  // colours that mean money, reputation, travel and so on.
  const CARGO_COLOURS = ['#017eff', '#00b57e', '#ee1c25', '#f7b41b', '#ff7aac', '#9a6be0', '#ff7c00', '#c89d70', '#d2d2d2', '#e0218a'];

  // FNV-1a: a small, stable text hash. The same name always gives the same number.
  function hash(text) {
    let h = 0x811c9dc5;
    const s = String(text || '').trim().toLowerCase();
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h;
  }

  // The colour for a cargo name: { index, colour }.
  function cargoStyle(name) {
    const index = hash(name) % CARGO_COLOURS.length;
    return { index, colour: CARGO_COLOURS[index] };
  }

  // Styles for a set of cargo names shown together. Each keeps its own colour
  // unless another name in the set already has it; then it takes the next free
  // one. Past ten cargos colours repeat; the key beside each load names them.
  function distinctStyles(names) {
    const taken = new Set();
    const styles = new Map();
    for (const name of [...new Set(names.map((n) => String(n || '').trim()))].sort()) {
      let index = hash(name) % CARGO_COLOURS.length;
      for (let tries = 0; tries < CARGO_COLOURS.length && taken.has(index); tries++) index = (index + 1) % CARGO_COLOURS.length;
      taken.add(index);
      styles.set(name.toLowerCase(), { index, colour: CARGO_COLOURS[index] });
    }
    return (name) => styles.get(String(name || '').trim().toLowerCase()) || cargoStyle(name);
  }

  // How a load of `qty` SCU splits into boxes of `boxSCU`.
  // Returns { count, percent } where percent is one box's share of the block,
  // or null when the box size is unknown or makes no sense for this load.
  function boxes(qty, boxSCU) {
    if (!(qty > 0) || !(boxSCU > 0) || boxSCU > qty) return null;
    const count = Math.ceil(qty / boxSCU);
    return { count, percent: 100 / count };
  }

  // The hold after each stop of a plan.
  // plan: { lines: [{ cargo, qty, contractID, to, box }], steps: [{ stationID, load: [i], unload: [i], holdAfter }] }
  // Returns one row per stop: { stationID, total, segments: [{ line, cargo, qty, contractID, box, loadedHere }] }.
  // Within a row, cargo that stays aboard longest sits on the left, so blocks
  // leave from the right as they are delivered.
  function holdRows(plan) {
    const lines = (plan && plan.lines) || [];
    const steps = (plan && plan.steps) || [];
    const leavesAt = new Map();
    steps.forEach((step, index) => (step.unload || []).forEach((line) => leavesAt.set(line, index)));
    const aboard = new Set();
    return steps.map((step) => {
      (step.unload || []).forEach((line) => aboard.delete(line));
      (step.load || []).forEach((line) => aboard.add(line));
      const order = [...aboard].sort((a, b) => (leavesAt.get(b) || 0) - (leavesAt.get(a) || 0) || a - b);
      const segments = order.map((line) => ({ line, cargo: lines[line].cargo, qty: lines[line].qty, contractID: lines[line].contractID, box: lines[line].box, loadedHere: (step.load || []).includes(line) }));
      return { stationID: step.stationID, total: segments.reduce((sum, s) => sum + (s.qty || 0), 0), segments };
    });
  }

  const api = { CARGO_COLOURS, hash, cargoStyle, distinctStyles, boxes, holdRows };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.HC = root.HC || {};
  root.HC.glyphs = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
