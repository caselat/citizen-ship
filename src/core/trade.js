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

  // The best buy-here-sell-there runs.
  // input: { offers (from offers()), budget, cargo (SCU), maxBox (ship's largest box, or null),
  //          fromID (start location id, or null), minutes(fromLocID, toLocID) -> minutes or null,
  //          stopMinutes, sortBy: 'rate' | 'profit', limit }
  // Each run: { commodity, buy, sell, units, cost, profit, margin, minutes, rate }
  function bestRuns(input) {
    const budget = Math.max(0, input.budget || 0);
    const cargo = Math.max(0, input.cargo || 0);
    const stop = Math.max(0, input.stopMinutes || 0);
    const runs = [];
    if (!budget || !cargo) return runs;
    for (const c of input.offers.values()) {
      for (const buy of c.buys) {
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
          const minutes = toBuy + leg + stop * 2;
          const profit = units * (sell.price - buy.price);
          runs.push({ commodity: c.name, buy, sell, units, cost: units * buy.price, profit, margin: sell.price - buy.price, minutes, rate: profit / Math.max(1, minutes) });
        }
      }
    }
    const key = input.sortBy === 'profit' ? (r) => r.profit : (r) => r.rate;
    runs.sort((a, b) => key(b) - key(a));
    // One run per commodity, so the list is not ten versions of the same trade.
    const seen = new Set();
    return runs.filter((r) => (seen.has(r.commodity) ? false : seen.add(r.commodity))).slice(0, input.limit || 10);
  }

  // The commodities list: for each, the cheapest place to buy and the best place to sell.
  // near(locID) -> minutes from you, or null; used to prefer a near buy when prices tie.
  function overview(offersByCommodity) {
    const rows = [];
    for (const c of offersByCommodity.values()) {
      const buy = c.buys.slice().sort((a, b) => a.price - b.price)[0] || null;
      const sell = c.sells.slice().sort((a, b) => b.price - a.price)[0] || null;
      rows.push({ commodity: c.name, buy, sell, margin: buy && sell ? sell.price - buy.price : null });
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

  const api = { LAWLESS, trimPrices, trimTerminals, placeTerminals, offers, bestRuns, overview, ageText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.HC = root.HC || {};
  root.HC.trade = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
