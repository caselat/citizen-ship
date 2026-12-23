// Fetching game data: ships, places, missions, prices. Plain Node (fetch), no Electron,
// so the desktop app (main.js) and the web build (scripts/build-web.js) share one copy.
const VEHICLES_URL = 'https://api.star-citizen.wiki/api/vehicles';
const POSITIONS_URL = 'https://api.star-citizen.wiki/api/locations/positions';
const LOCATIONS_URL = 'https://api.star-citizen.wiki/api/locations';
const MISSIONS_URL = 'https://api.star-citizen.wiki/api/missions';
const COMMODITIES_URL = 'https://api.star-citizen.wiki/api/commodities';
const ITEMS_URL = 'https://api.star-citizen.wiki/api/items';
const loadoutCore = require('./src/core/loadout.js');
// Station facilities worth knowing for hauling. Labels are the API's own
// (see reference/locations-filters.json, "amenity").
const AMENITIES = ['Loading Dock', 'Docking', 'Hangar (XL)', 'Hangar (L)', 'Landing Pad (XL)', 'Landing Pad (L)'];

async function getJSON(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  try {
    const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
    if (!response.ok) throw new Error('Server returned HTTP ' + response.status);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

// Which locations have each facility. Uses the documented filter[amenity]
// parameter with the amenity's own id from /api/locations/filters.
// Returns { 'Loading Dock': [{ id, name, system, parent, type }], ... }.
async function fetchAmenities() {
  const facets = await getJSON(LOCATIONS_URL + '/filters');
  const list = (facets && facets.filters && facets.filters.amenity) || [];
  const result = {};
  for (const label of AMENITIES) {
    const facet = list.find((a) => a && a.label === label && a.value);
    if (!facet) continue;
    const found = [];
    for (let page = 1; page <= 10; page++) {
      const body = await getJSON(LOCATIONS_URL + '?filter[amenity]=' + encodeURIComponent(facet.value) + '&page[size]=200&page[number]=' + page);
      const data = Array.isArray(body && body.data) ? body.data : [];
      for (const l of data) {
        if (!l || typeof l.uuid !== 'string' || typeof l.name !== 'string') continue;
        found.push({ id: l.uuid, name: l.name, system: l.system || '', parent: (l.parent && l.parent.name) || '', type: (l.type && l.type.name) || '' });
      }
      const last = body && body.meta && body.meta.last_page;
      if (!data.length || !last || page >= last) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    // Safety check: a filter the server ignored would return far more than the facet count.
    if (typeof facet.count === 'number' && found.length > facet.count * 2 + 5) continue;
    result[label] = found;
  }
  return result;
}
const PAGE_SIZE = 50;
const MAX_PAGES = 40;

// ---- Ship sync (needs internet; everything else works offline) -------------

// Keep only the fields the app uses. A full record is about 70 KB.
function slim(v) {
  const q = v.quantum || {};
  const s = v.speed || {};
  return {
    uuid: v.uuid,
    name: v.name,
    slug: v.slug,
    cargo_capacity: v.cargo_capacity,
    cargo_grids: (Array.isArray(v.cargo_grids) ? v.cargo_grids : []).map((g) => ({
      scu: g && g.scu,
      max_scu_box: g && g.max_scu_box,
      external: g && g.external,
    })),
    quantum: {
      quantum_speed: q.quantum_speed,
      quantum_range: q.quantum_range,
      port_olisar_to_arccorp_time: q.port_olisar_to_arccorp_time,
      port_olisar_to_arccorp_fuel: q.port_olisar_to_arccorp_fuel,
    },
    speed: { scm: s.scm, max: s.max },
    health: v.health,
    shield_hp: v.shield_hp,
    insurance: { expedite_cost: v.insurance && v.insurance.expedite_cost },
    career: v.career,
    role: v.role,
    is_spaceship: v.is_spaceship,
    production_status: v.production_status,
    version: v.version,
    updated_at: v.updated_at,
  };
}

async function syncShips(onProgress) {
  const all = [];
  const seen = new Set();
  try {
    for (let page = 1; page <= MAX_PAGES; page++) {
      const url = VEHICLES_URL + '?page[size]=' + PAGE_SIZE + '&page[number]=' + page;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 60000);
      let body;
      try {
        const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
        if (!response.ok) throw new Error('Server returned HTTP ' + response.status);
        body = await response.json();
      } finally {
        clearTimeout(timer);
      }

      const data = Array.isArray(body && body.data) ? body.data : [];
      const fresh = data.filter((v) => v && typeof v.uuid === 'string' && typeof v.name === 'string' && !seen.has(v.uuid));
      if (!fresh.length) break;
      for (const v of fresh) {
        seen.add(v.uuid);
        all.push(slim(v));
      }
      if (onProgress) onProgress(all.length);

      // Stop at the reported total, or when there is no next page.
      const total = body.meta && typeof body.meta.total === 'number' ? body.meta.total : null;
      if (total != null) {
        if (all.length >= total) break;
      } else if (body.links && !body.links.next) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    return { ok: true, vehicles: all };
  } catch (error) {
    const offline = /fetch failed|ENOTFOUND|EAI_AGAIN|network|abort/i.test(String(error && (error.cause || error).message || error));
    return { ok: false, offline, error: String((error && error.message) || error) };
  }
}

// Starmap positions and jump connections. Route and field names are from the
// API specification (reference/openapi.json, /api/locations/positions).
async function syncLocations() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    let body;
    try {
      const response = await fetch(POSITIONS_URL, { headers: { Accept: 'application/json' }, signal: controller.signal });
      if (!response.ok) throw new Error('Server returned HTTP ' + response.status);
      body = await response.json();
    } finally {
      clearTimeout(timer);
    }
    const number = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
    const locations = (Array.isArray(body && body.data) ? body.data : [])
      .filter((l) => l && typeof l.uuid === 'string' && typeof l.name === 'string')
      .map((l) => ({ id: l.uuid, name: l.name, type: l.type || '', system: l.system || '', parentID: l.parent_uuid || null, x: number(l.x), y: number(l.y), z: number(l.z) }));
    const jumps = (Array.isArray(body && body.connections) ? body.connections : [])
      .filter((c) => c && c.entry_uuid && c.exit_uuid)
      .map((c) => ({ entryID: c.entry_uuid, exitID: c.exit_uuid, entrySystem: c.entry_system || '', exitSystem: c.exit_system || '', sizeClass: c.size_class || '' }));
    // Facilities are a bonus: if this part fails, positions are still returned.
    let amenities = null;
    let amenitiesError = '';
    try {
      amenities = await fetchAmenities();
    } catch (error) {
      amenitiesError = String((error && error.message) || error);
    }
    return { ok: true, locations, jumps, amenities, amenitiesError };
  } catch (error) {
    const offline = /fetch failed|ENOTFOUND|EAI_AGAIN|network|abort/i.test(String(error && (error.cause || error).message || error));
    return { ok: false, offline, error: String((error && error.message) || error) };
  }
}

// Commodity names, offered while typing a cargo name in the job form.
// GET /api/commodities is a documented, paged route (reference/openapi.json).
async function syncCommodities() {
  try {
    const names = new Set();
    for (let page = 1; page <= 10; page++) {
      const body = await getJSON(COMMODITIES_URL + '?page[size]=200&page[number]=' + page);
      const data = Array.isArray(body && body.data) ? body.data : [];
      // The list holds a few broken records ("Power:", empty names); those are skipped.
      for (const c of data) if (c && typeof c.name === 'string' && /^[A-Za-z0-9][^:<>]{1,60}$/.test(c.name.trim())) names.add(c.name.trim());
      const last = body && body.meta && body.meta.last_page;
      if (!data.length || (last && page >= last)) break;
    }
    return { ok: true, names: [...names].sort((a, b) => a.localeCompare(b)) };
  } catch (error) {
    return { ok: false, names: [], error: String((error && error.message) || error) };
  }
}

// Commodity prices and terminals from UEX (see src/core/trade.js for the fields).
// Neither needs a key. Trimmed here, so only what the Trade tab uses is sent and saved.
const UEX = 'https://api.uexcorp.uk/2.0/';
const trade = require('./src/core/trade.js');
async function syncTrade() {
  try {
    const [prices, terminals] = await Promise.all([getJSON(UEX + 'commodities_prices_all'), getJSON(UEX + 'terminals')]);
    for (const [label, body] of [['prices', prices], ['terminals', terminals]]) {
      if (!body || body.status !== 'ok' || !Array.isArray(body.data)) throw new Error('UEX ' + label + ': ' + ((body && (body.message || body.status)) || 'no data'));
    }
    // Refinery yield bonuses, for Refine. Optional: without them the rest of Trade still works.
    let yields = [];
    try { const body = await getJSON(UEX + 'refineries_yields'); if (body && body.status === 'ok') yields = trade.trimYields(body.data); } catch (_) { /* left empty */ }
    return { ok: true, prices: trade.trimPrices(prices.data), terminals: trade.trimTerminals(terminals.data), yields, fetchedAt: Date.now(), raw: { prices: prices.data.length, terminals: terminals.data.length, yields: yields.length } };
  } catch (error) {
    return { ok: false, error: String((error && error.message) || error) };
  }
}

// One ship's loadout: its weapon positions and what is fitted, then each
// distinct weapon and missile in detail. Both routes are in the API
// specification (GET /api/vehicles/{uuid}, GET /api/items/{uuid}) and the
// field names were confirmed on live records (see src/core/loadout.js).
// A ship costs one request plus one per distinct item, so it is fetched on
// demand for the ship you pick, not for the whole catalogue.
// itemCache (optional, a Map): items already fetched, so building every ship's loadout
// asks for each weapon once.
async function syncLoadout(uuid, itemCache) {
  try {
    const body = await getJSON(VEHICLES_URL + '/' + encodeURIComponent(uuid));
    const loadout = loadoutCore.mapLoadout(body && body.data);
    loadout.items = {};
    loadout.missingItems = [];
    for (const id of loadout.itemIDs || []) {
      try {
        let mapped = itemCache && itemCache.get(id);
        if (!mapped) {
          const item = await getJSON(ITEMS_URL + '/' + encodeURIComponent(id));
          mapped = loadoutCore.mapItem(item && item.data);
          mapped.description = mapped.description.slice(0, 500);
          if (itemCache) itemCache.set(id, mapped);
        }
        loadout.items[id] = mapped;
      } catch (error) {
        loadout.missingItems.push(id); // shown as "details not available", never guessed
      }
    }
    loadout.syncedAt = new Date().toISOString();
    return { ok: true, loadout };
  } catch (error) {
    return { ok: false, error: String((error && error.message) || error) };
  }
}

// Every ship gun, for recommending what to fit. One documented, paged route
// (GET /api/items with filter[classification]); the list records carry the
// damage figures and shop prices, confirmed live on 28 Nov 2026 (168 guns).
// Every item of one classification, all pages. The filter and paging parameters
// are the ones the gun list already uses; "Ship.Missile.Missile" is the
// classification the wiki's own missile records carry.
// Items by one filter: "classification" for most parts, "type" for salvage parts.
async function itemsOfClass(value, filter = 'classification') {
  const all = [];
  for (let page = 1; page <= 20; page++) {
    const body = await getJSON(ITEMS_URL + '?filter[' + filter + ']=' + value + '&page[size]=200&page[number]=' + page);
    const data = Array.isArray(body && body.data) ? body.data : [];
    all.push(...data);
    const last = body && body.meta && body.meta.last_page;
    if (!data.length || (last && page >= last)) break;
  }
  return all;
}

async function syncWeapons() {
  try {
    const all = await itemsOfClass('Ship.Weapon.Gun');
    // Missiles are a second request. If it fails, the guns are still returned.
    let missiles = null;
    let missilesError = '';
    try {
      missiles = loadoutCore.missileCatalogue(await itemsOfClass('Ship.Missile.Missile'));
    } catch (error) {
      missilesError = String((error && error.message) || error);
    }
    // Components are four more requests, one per kind, using the classification each kind's own records carry.
    let components = null;
    let componentsError = '';
    try {
      const raw = [];
      for (const classification of ['Ship.Shield', 'Ship.PowerPlant.Power', 'Ship.Cooler', 'Ship.QuantumDrive']) raw.push(...(await itemsOfClass(classification)));
      // Radars and flight blades are extra: if the request fails, the other four kinds are still kept.
      for (const extra of ['Ship.Radar', 'Ship.FlightController']) { try { raw.push(...(await itemsOfClass(extra))); } catch { /* none of this kind this time */ } }
      components = loadoutCore.componentCatalogue(raw);
    } catch (error) {
      componentsError = String((error && error.message) || error);
    }
    // Mining: lasers, modules, and the ores ships can mine. Two item requests and the commodity list.
    let mining = null;
    let ores = null;
    let miningError = '';
    try {
      const lasersRaw = await itemsOfClass('Ship.Mining.Gun');
      const modulesRaw = await itemsOfClass('Mining.Module');
      // Gadgets are extra: without them the lasers and modules are still kept.
      let gadgetsRaw = [];
      try { gadgetsRaw = await itemsOfClass('Mining.Gadget'); } catch { /* no gadgets this time */ }
      mining = loadoutCore.miningCatalogue(lasersRaw, modulesRaw, gadgetsRaw);
      const commodities = [];
      for (let page = 1; page <= 10; page++) {
        const body = await getJSON(COMMODITIES_URL + '?page[size]=200&page[number]=' + page);
        const data = Array.isArray(body && body.data) ? body.data : [];
        commodities.push(...data);
        const last = body && body.meta && body.meta.last_page;
        if (!data.length || (last && page >= last)) break;
      }
      ores = loadoutCore.mapOres(commodities);
    } catch (error) {
      miningError = String((error && error.message) || error);
    }
    // Salvage: heads and the modules they hold.
    let salvage = null;
    let salvageError = '';
    try {
      salvage = loadoutCore.salvageCatalogue(await itemsOfClass('SalvageHead', 'type'), await itemsOfClass('SalvageModifier', 'type'));
    } catch (error) {
      salvageError = String((error && error.message) || error);
    }
    return { ok: true, guns: loadoutCore.gunCatalogue(all), missiles, missilesError, components, componentsError, mining, ores, miningError, salvage, salvageError, version: (all[0] && all[0].version) || '' };
  } catch (error) {
    return { ok: false, guns: [], missiles: null, error: String((error && error.message) || error) };
  }
}

// Hauling mission records, used to look up reputation by contract title.
// Uses the documented filter[reward_scope] parameter (reference/openapi.json).
async function syncMissions() {
  try {
    const seen = new Set();
    const missions = [];
    for (let page = 1; page <= 15; page++) {
      const body = await getJSON(MISSIONS_URL + '?filter[reward_scope]=Hauling&page[size]=200&page[number]=' + page);
      const data = Array.isArray(body && body.data) ? body.data : [];
      for (const m of data) {
        if (!m || typeof m.title !== 'string') continue;
        const record = {
          title: m.title,
          faction: (m.faction && m.faction.name) || m.mission_giver || '',
          rewardMin: typeof m.reward_min === 'number' ? m.reward_min : null,
          rewardMax: typeof m.reward_max === 'number' ? m.reward_max : null,
          rep: typeof m.reputation_amount === 'number' ? m.reputation_amount : null,
        };
        const key = JSON.stringify(record);
        if (seen.has(key)) continue;
        seen.add(key);
        missions.push(record);
      }
      const last = body && body.meta && body.meta.last_page;
      if (!data.length || !last || page >= last) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    return { ok: true, missions };
  } catch (error) {
    const offline = /fetch failed|ENOTFOUND|EAI_AGAIN|network|abort/i.test(String(error && (error.cause || error).message || error));
    return { ok: false, offline, error: String((error && error.message) || error) };
  }
}

module.exports = { syncShips, syncLocations, syncCommodities, syncTrade, syncLoadout, syncWeapons, syncMissions };
