// Commodity trading: where to buy, where to sell, and the best run for a budget.
//
// Prices and terminals come from UEX (uexcorp.space), whose data is crowdsourced
// from players. Field names are from UEX's API 2.0 documentation, read 12 Dec 2026:
//   GET https://api.uexcorp.uk/2.0/commodities_prices_all  (no key; updates hourly)
//     id_commodity, id_terminal, price_buy, price_sell (per SCU), scu_buy (stock you
//     can buy), scu_sell_stock, scu_sell, status_buy, status_sell, container_sizes
//     ("1,2,4"), date_modified (seconds), commodity_name, terminal_name
//   GET https://api.uexcorp.uk/2.0/terminals  (no key)
//     id, name, type ("commodity", ...), star_system_name, planet_name, moon_name,
//     space_station_name, outpost_name, city_name, max_container_size, is_available,
//     is_available_live, is_player_owned
// Not yet checked against a live answer: this workspace cannot reach UEX.
//
// "Buy" and "sell" are always from the player's side: price_buy is what you pay
// a terminal, price_sell is what a terminal pays you.
(function (root) {
  'use strict';

  const LAWLESS = new Set(['pyro', 'nyx']);
  const DAY = 86400;

  const num = (v) => (typeof v === 'number' && isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && isFinite(Number(v)) ? Number(v) : null);
  const lower = (v) => String(v || '').trim().toLowerCase();

  // Keeps only what the app uses, so the saved copy stays small.
  function trimPrices(rows) {
    return (Array.isArray(rows) ? rows : []).map((r) => ({
      c: num(r.id_commodity), t: num(r.id_terminal), name: String(r.commodity_name || ''),
      buy: num(r.price_buy) || 0, sell: num(r.price_sell) || 0,
      stock: num(r.scu_buy), demand: num(r.scu_sell) || num(r.scu_sell_stock),
      sizes: String(r.container_sizes || '').split(',').map(Number).filter((n) => n > 0),
      at: num(r.date_modified) || 0,
    })).filter((r) => r.c != null && r.t != null && r.name && (r.buy > 0 || r.sell > 0));
  }

  function trimTerminals(rows) {
    return (Array.isArray(rows) ? rows : []).filter((t) => t && lower(t.type).startsWith('commodity') && t.is_available !== 0 && t.is_available_live !== 0 && !t.is_player_owned).map((t) => ({
      id: num(t.id), name: String(t.name || ''), system: lower(t.star_system_name),
      planet: t.planet_name || '', moon: t.moon_name || '',
      place: t.space_station_name || t.outpost_name || t.city_name || t.moon_name || t.planet_name || t.name || '',
      maxBox: num(t.max_container_size),
    })).filter((t) => t.id != null);
  }

  // Each terminal's place in the app's location list, by its station, outpost or city name.
  // match(text, system) answers a location or null; the caller supplies it (locations.matchLocation).
  function placeTerminals(terminals, match) {
    const out = new Map();
    for (const t of terminals || []) {
      const where = [t.place, t.moon && t.moon !== t.place ? 'on ' + t.moon : t.planet && t.planet !== t.place ? 'on ' + t.planet : ''].join(' ').trim();
      const loc = match(where, t.system) || match(t.place, t.system);
      if (loc) out.set(t.id, loc);
    }
    return out;
  }

  // One commodity's buy and sell offers, each with its terminal and place.
  // opts: { systems: Set of allowed systems or null, avoidLawless, maxAgeDays, now }
  function offers(prices, terminals, places, opts) {
    const o = opts || {};
    const now = o.now || Math.floor(Date.now() / 1000);
    const tByID = new Map((terminals || []).map((t) => [t.id, t]));
    const byCommodity = new Map();
    for (const p of prices || []) {
      const t = tByID.get(p.t);
      const loc = places.get(p.t);
      if (!t || !loc) continue;
      const system = lower(loc.system || t.system);
      if (o.avoidLawless && LAWLESS.has(system)) continue;
      if (o.systems && o.systems.size && !o.systems.has(system)) continue;
      if (o.maxAgeDays && p.at && now - p.at > o.maxAgeDays * DAY) continue;
      if (!byCommodity.has(p.name)) byCommodity.set(p.name, { name: p.name, buys: [], sells: [] });
      const entry = { price: 0, terminal: t, loc, system, at: p.at, sizes: p.sizes, maxBox: t.maxBox };
      const c = byCommodity.get(p.name);
      if (p.buy > 0) c.buys.push(Object.assign({}, entry, { price: p.buy, scu: p.stock }));
      if (p.sell > 0) c.sells.push(Object.assign({}, entry, { price: p.sell, scu: p.demand }));
    }
    return byCommodity;
  }

  // The boxes a load comes in: the biggest size the terminal sells that the ship takes
  // (or the ship's largest, when the terminal does not say). { size, count }
  function boxesFor(units, sizes, shipMax) {
    const max = shipMax > 0 ? shipMax : 32;
    const fits = (sizes || []).filter((n) => n <= max);
    const size = fits.length ? Math.max(...fits) : sizes && sizes.length ? Math.min(...sizes) : max;
    return { size, count: Math.ceil(Math.max(0, units) / size) };
  }

  // The best buy-here-sell-there runs.
  // input: { offers (from offers()), budget, cargo (SCU), maxBox (ship's largest box, or null),
  //          fromID (start location id, or null), minutes(fromLocID, toLocID) -> minutes or null,
  //          stopMinutes, sortBy: 'rate' | 'profit', limit, startAt (only buys at this location id) }
  // Each run: { commodity, buy, sell, units, cost, profit, margin, minutes, rate }
  function bestRuns(input) {
    const budget = Math.max(0, input.budget || 0);
    const cargo = Math.max(0, input.cargo || 0);
    const stop = Math.max(0, input.stopMinutes || 0);
    const runs = [];
    if (!budget || !cargo) return runs;
    for (const c of input.offers.values()) {
      for (const buy of c.buys) {
        if (input.startAt && buy.loc.id !== input.startAt) continue; // "Here": only what is for sale where you are
        // The terminal sells in boxes the ship cannot take.
        const smallest = buy.sizes && buy.sizes.length ? Math.min(...buy.sizes) : null;
        if (input.maxBox && smallest && smallest > input.maxBox) continue;
        const toBuy = input.fromID ? input.minutes(input.fromID, buy.loc.id) : 0;
        if (toBuy == null) continue;
        for (const sell of c.sells) {
          if (sell.loc.id === buy.loc.id || sell.price <= buy.price) continue;
          let units = Math.min(cargo, Math.floor(budget / buy.price));
          if (buy.scu > 0) units = Math.min(units, Math.floor(buy.scu));
          if (sell.scu > 0) units = Math.min(units, Math.floor(sell.scu));
          if (units <= 0) continue;
          const leg = input.minutes(buy.loc.id, sell.loc.id);
          if (leg == null) continue;
          const boxes = boxesFor(units, buy.sizes, input.maxBox);
          const handling = boxes.count * (input.boxSeconds || 0) / 60; // loading each box by hand
          const minutes = toBuy + leg + stop * 2 + handling;
          const profit = units * (sell.price - buy.price);
          runs.push({ commodity: c.name, buy, sell, units, cost: units * buy.price, profit, margin: sell.price - buy.price, minutes, rate: profit / Math.max(1, minutes), boxes });
        }
      }
    }
    const key = input.sortBy === 'profit' ? (r) => r.profit : input.sortBy === 'boxes' ? (r) => -r.boxes.count + r.rate / 1e9 : (r) => r.rate;
    runs.sort((a, b) => key(b) - key(a));
    // One run per commodity, so the list is not ten versions of the same trade.
    const seen = new Set();
    return runs.filter((r) => (seen.has(r.commodity) ? false : seen.add(r.commodity))).slice(0, input.limit || 10);
  }

  // Chains: a run of 2 or more hops, each buying where the last one sold, so the money from
  // one sale pays for the next. input as bestRuns, plus hops (most hops, default 3) and
  // anywhere (true: the trip to the first stop is not counted).
  // Each chain: { hops: [{ commodity, buy, sell, units, cost, profit }], profit, minutes, rate }
  function bestChains(input) {
    const cargo = Math.max(0, input.cargo || 0);
    const stop = Math.max(0, input.stopMinutes || 0);
    const maxHops = Math.max(2, input.hops || 3);
    if (!cargo || !(input.budget > 0)) return [];
    const buysAt = new Map();
    for (const c of input.offers.values()) {
      for (const buy of c.buys) {
        const smallest = buy.sizes && buy.sizes.length ? Math.min(...buy.sizes) : null;
        if (input.maxBox && smallest && smallest > input.maxBox) continue;
        if (!buysAt.has(buy.loc.id)) buysAt.set(buy.loc.id, []);
        buysAt.get(buy.loc.id).push({ c, buy });
      }
    }
    // The best few hops out of a place (or out of anywhere, for the first hop) with this much money.
    const hopsFrom = (locID, budget, keep) => {
      const pool = locID ? buysAt.get(locID) || [] : [].concat(...buysAt.values());
      const out = [];
      for (const { c, buy } of pool) {
        for (const sell of c.sells) {
          if (sell.loc.id === buy.loc.id || sell.price <= buy.price) continue;
          let units = Math.min(cargo, Math.floor(budget / buy.price));
          if (buy.scu > 0) units = Math.min(units, Math.floor(buy.scu));
          if (sell.scu > 0) units = Math.min(units, Math.floor(sell.scu));
          if (units <= 0) continue;
          const leg = input.minutes(buy.loc.id, sell.loc.id);
          if (leg == null) continue;
          const profit = units * (sell.price - buy.price);
          const boxes = boxesFor(units, buy.sizes, input.maxBox);
          const handling = boxes.count * (input.boxSeconds || 0) / 60;
          out.push({ commodity: c.name, buy, sell, units, cost: units * buy.price, profit, leg: leg + handling, boxes, score: profit / Math.max(1, leg + handling + stop) });
        }
      }
      out.sort((a, b) => b.score - a.score);
      return out.slice(0, keep);
    };
    let beam = [];
    for (const hop of hopsFrom(input.startAt || null, input.budget, 60)) {
      const toFirst = input.fromID && !input.anywhere ? input.minutes(input.fromID, hop.buy.loc.id) : 0;
      if (toFirst == null) continue;
      beam.push({ hops: [hop], money: input.budget + hop.profit, profit: hop.profit, minutes: toFirst + stop + hop.leg + stop });
    }
    const done = [];
    for (let depth = 1; depth < maxHops; depth++) {
      const next = [];
      for (const chain of beam) {
        const last = chain.hops[chain.hops.length - 1];
        for (const hop of hopsFrom(last.sell.loc.id, chain.money, 8)) {
          if (hop.sell.loc.id === chain.hops[0].buy.loc.id || chain.hops.some((h) => h.sell.loc.id === hop.sell.loc.id)) continue; // no going round in circles
          const grown = { hops: chain.hops.concat(hop), money: chain.money + hop.profit, profit: chain.profit + hop.profit, minutes: chain.minutes + hop.leg + stop };
          next.push(grown);
          done.push(grown);
        }
      }
      next.sort((a, b) => b.profit / b.minutes - a.profit / a.minutes);
      beam = next.slice(0, 80);
    }
    done.forEach((c) => { c.rate = c.profit / Math.max(1, c.minutes); c.boxes = c.hops.reduce((n, h) => n + h.boxes.count, 0); });
    const key = input.sortBy === 'profit' ? (c) => c.profit : input.sortBy === 'boxes' ? (c) => -c.boxes + c.rate / 1e9 : (c) => c.rate;
    done.sort((a, b) => key(b) - key(a));
    // Different first stops, so the list is not one chain with small changes.
    const seen = new Set();
    return done.filter((c) => { const k = c.hops[0].buy.loc.id + '|' + c.hops[0].commodity; return seen.has(k) ? false : seen.add(k); }).slice(0, input.limit || 6);
  }

  // The commodities list: for each, the cheapest place to buy and the best place to sell.
  // near(locID) -> minutes from you, or null; used to prefer a near buy when prices tie.
  function overview(offersByCommodity) {
    // One line per place, best price first.
    const top = (list, better) => {
      const seen = new Set();
      return list.slice().sort(better).filter((e) => (seen.has(e.loc.id) ? false : seen.add(e.loc.id))).slice(0, 3);
    };
    const rows = [];
    for (const c of offersByCommodity.values()) {
      const buys = top(c.buys, (a, b) => a.price - b.price);
      const sells = top(c.sells, (a, b) => b.price - a.price);
      const buy = buys[0] || null, sell = sells[0] || null;
      rows.push({ commodity: c.name, buy, sell, buys, sells, margin: buy && sell ? sell.price - buy.price : null });
    }
    rows.sort((a, b) => (b.margin == null ? -Infinity : b.margin) - (a.margin == null ? -Infinity : a.margin) || a.commodity.localeCompare(b.commodity));
    return rows;
  }

  // "12 min ago", "3 h ago", "2 days ago".
  function ageText(at, now) {
    if (!at) return 'age unknown';
    const s = Math.max(0, (now || Math.floor(Date.now() / 1000)) - at);
    if (s < 3600) return Math.max(1, Math.round(s / 60)) + ' min ago';
    if (s < DAY) return Math.round(s / 3600) + ' h ago';
    const d = Math.round(s / DAY);
    return d + (d === 1 ? ' day ago' : ' days ago');
  }


  // Fill the hold: several goods bought at one place (input.startAt) and sold together at one
  // stop, sharing the money and the space. For each stop, goods are added best first (by profit
  // per SCU, and again by profit per aUEC; the better fill is kept). Only fills of 2 or more goods.
  // Each: { sell: loc, goods: [run-like hops], units, cost, profit, minutes, rate, boxes }
  function stackRuns(input) {
    const budget = Math.max(0, input.budget || 0);
    const cargo = Math.max(0, input.cargo || 0);
    const stop = Math.max(0, input.stopMinutes || 0);
    if (!budget || !cargo || !input.startAt) return [];
    const byStop = new Map(); // sell loc id -> [{ c, buy, sell }]
    for (const c of input.offers.values()) {
      const buy = c.buys.find((b) => b.loc.id === input.startAt);
      if (!buy) continue;
      const smallest = buy.sizes && buy.sizes.length ? Math.min(...buy.sizes) : null;
      if (input.maxBox && smallest && smallest > input.maxBox) continue;
      for (const sell of c.sells) {
        if (sell.loc.id === buy.loc.id || sell.price <= buy.price) continue;
        if (!byStop.has(sell.loc.id)) byStop.set(sell.loc.id, []);
        byStop.get(sell.loc.id).push({ c, buy, sell });
      }
    }
    const fill = (list) => {
      let space = cargo, money = budget;
      const goods = [];
      for (const { c, buy, sell } of list) {
        let units = Math.min(space, Math.floor(money / buy.price));
        if (buy.scu > 0) units = Math.min(units, Math.floor(buy.scu));
        if (sell.scu > 0) units = Math.min(units, Math.floor(sell.scu));
        if (units <= 0) continue;
        const boxes = boxesFor(units, buy.sizes, input.maxBox);
        goods.push({ commodity: c.name, buy, sell, units, cost: units * buy.price, profit: units * (sell.price - buy.price), margin: sell.price - buy.price, boxes });
        space -= units; money -= units * buy.price;
        if (space <= 0 || money <= 0) break;
      }
      return goods;
    };
    const out = [];
    for (const [locID, list] of byStop) {
      if (list.length < 2) continue;
      const bySpace = fill(list.slice().sort((a, b) => (b.sell.price - b.buy.price) - (a.sell.price - a.buy.price)));
      const byMoney = fill(list.slice().sort((a, b) => (b.sell.price / b.buy.price) - (a.sell.price / a.buy.price)));
      const sum = (g) => g.reduce((n, x) => n + x.profit, 0);
      const goods = sum(byMoney) > sum(bySpace) ? byMoney : bySpace;
      if (goods.length < 2) continue;
      const leg = input.minutes(input.startAt, locID);
      if (leg == null) continue;
      const boxes = goods.reduce((n, g) => n + g.boxes.count, 0);
      const minutes = leg + stop * 2 + boxes * (input.boxSeconds || 0) / 60;
      const profit = sum(goods);
      goods.forEach((g) => { g.minutes = minutes; g.rate = profit / Math.max(1, minutes); });
      out.push({ sell: goods[0].sell, goods, units: goods.reduce((n, g) => n + g.units, 0), cost: goods.reduce((n, g) => n + g.cost, 0), profit, minutes, rate: profit / Math.max(1, minutes), boxes });
    }
    const key = input.sortBy === 'profit' ? (r) => r.profit : input.sortBy === 'boxes' ? (r) => -r.boxes + r.rate / 1e9 : (r) => r.rate;
    return out.sort((a, b) => key(b) - key(a)).slice(0, input.limit || 5);
  }

  // Refinery yield bonuses from UEX (GET refineries_yields): one row per ore per refinery.
  // "value" is the percentage of yield bonus at that refinery (it can be negative).
  function trimYields(rows) {
    return (Array.isArray(rows) ? rows : []).map((r) => ({
      name: String(r.commodity_name || ''), system: lower(r.star_system_name),
      place: r.space_station_name || r.city_name || r.outpost_name || r.terminal_name || '',
      moon: r.moon_name || '', planet: r.planet_name || '', value: num(r.value) || 0,
    })).filter((r) => r.name && r.place);
  }
  // "Borase (Ore)" and "Borase (Raw)" both refine into "Borase".
  const refinedName = (name) => { const m = /^(.*\S)\s*\((?:ore|raw)\)$/i.exec(String(name || '')); return m ? m[1] : null; };

  // Refine: where to take ore. One line per material that some refinery has a yield figure for:
  // the refinery and the place to sell the metal that together pay the most per SCU of ore, and,
  // when a terminal sells the ore, what buying it there would make.
  // input as bestRuns, plus yields: [{ name, loc, value }] (name: the ore or the metal, loc: the refinery,
  // value: its yield bonus in %), and yieldPct: the share of ore that comes back refined at a refinery
  // with no bonus (yours to type; the game only shows it in the refinery's quote).
  // The refining fee is not known and not counted. minutes is flying time only: the wait runs offline.
  // Each: { metal, refinery: { loc, bonus }, sell, perScu, minutes,
  //         buy: null | { offer, name, units, out, cost, profit, breakEven, minutes } }
  function refineOptions(input) {
    const stop = Math.max(0, input.stopMinutes || 0);
    const base = input.yieldPct > 0 ? input.yieldPct / 100 : null;
    const refineries = new Map();
    for (const y of input.yields || []) {
      if (!y || !y.loc) continue;
      const key = lower(refinedName(y.name) || y.name);
      if (!refineries.has(key)) refineries.set(key, new Map());
      const at = refineries.get(key);
      if (!at.has(y.loc.id) || at.get(y.loc.id).bonus < y.value) at.set(y.loc.id, { loc: y.loc, bonus: y.value });
    }
    const byLower = new Map();
    for (const c of input.offers.values()) byLower.set(lower(c.name), c);
    const out = [];
    for (const [key, where] of refineries) {
      const metal = byLower.get(key);
      if (!metal || !metal.sells.length) continue;
      let best = null;
      for (const refinery of where.values()) {
        const factor = 1 + refinery.bonus / 100;
        if (factor <= 0) continue;
        const toRefinery = input.fromID ? input.minutes(input.fromID, refinery.loc.id) : 0;
        if (toRefinery == null) continue;
        for (const sell of metal.sells) {
          const leg = input.minutes(refinery.loc.id, sell.loc.id);
          if (leg == null) continue;
          const worth = sell.price * factor;
          const minutes = toRefinery + leg + stop * (sell.loc.id === refinery.loc.id ? 1 : 2);
          if (!best || worth > best.worth || (worth === best.worth && minutes < best.minutes)) best = { refinery, sell, worth, factor, minutes };
        }
      }
      if (!best) continue;
      const row = { metal: metal.name, refinery: best.refinery, sell: best.sell, perScu: base ? base * best.worth : null, minutes: best.minutes, buy: null };
      // Is the ore for sale anywhere? The cheapest place the ship can load from.
      const budget = Math.max(0, input.budget || 0), cargo = Math.max(0, input.cargo || 0);
      for (const suffix of [' (ore)', ' (raw)']) {
        const ore = byLower.get(key + suffix);
        if (!ore) continue;
        for (const offer of ore.buys) {
          const smallest = offer.sizes && offer.sizes.length ? Math.min(...offer.sizes) : null;
          if (input.maxBox && smallest && smallest > input.maxBox) continue;
          if (row.buy && row.buy.offer.price <= offer.price) continue;
          let units = Math.min(cargo, Math.floor(budget / offer.price));
          if (offer.scu > 0) units = Math.min(units, Math.floor(offer.scu));
          const got = base ? Math.floor(units * base * best.factor) : null;
          const cost = units * offer.price;
          const toBuy = input.fromID ? input.minutes(input.fromID, offer.loc.id) : 0;
          const haul = input.minutes(offer.loc.id, best.refinery.loc.id);
          row.buy = { offer, name: ore.name, units, out: got, cost, profit: got == null || units <= 0 ? null : got * best.sell.price - cost, breakEven: offer.price / best.worth * 100,
            minutes: toBuy == null || haul == null ? null : toBuy + haul + input.minutes(best.refinery.loc.id, best.sell.loc.id) + stop * (best.sell.loc.id === best.refinery.loc.id ? 2 : 3) };
        }
      }
      out.push(Object.assign(row, { worth: best.worth }));
    }
    out.sort((a, b) => b.worth - a.worth || a.metal.localeCompare(b.metal));
    return out;
  }

  const api = { LAWLESS, trimPrices, trimTerminals, trimYields, placeTerminals, offers, boxesFor, bestRuns, bestChains, stackRuns, refineOptions, refinedName, overview, ageText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.HC = root.HC || {};
  root.HC.trade = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
