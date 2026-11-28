// Turns Star Citizen Wiki API vehicle records into the app's ship records.
// Field names were checked against live https://api.star-citizen.wiki/api/vehicles
// responses on 2026-11-22. Every field is read defensively: a missing or
// renamed field leaves a gap (null) instead of breaking the sync.
(function (root) {
  'use strict';

  const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
  const str = (v) => (typeof v === 'string' ? v : null);

  function mapVehicle(v, externalOverrides) {
    const grids = Array.isArray(v.cargo_grids) ? v.cargo_grids : [];
    const boxes = grids.map((g) => num(g && g.max_scu_box)).filter((n) => n != null);
    const quantum = v.quantum || {};
    const speed = v.speed || {};
    const status = v.production_status;
    const overrides = externalOverrides || {};
    const apiExternal = grids.some((g) => g && g.external === true);

    return {
      id: v.uuid,
      name: v.name,
      slug: str(v.slug),
      source: 'api.star-citizen.wiki',
      cargoCapacity: Math.round(num(v.cargo_capacity) || 0),
      maxContainerSCU: boxes.length ? Math.max(...boxes) : null,
      externalCargo: v.uuid in overrides ? overrides[v.uuid] : apiExternal,
      scmSpeed: num(speed.scm),
      maxSpeed: num(speed.max),
      quantumSpeed: num(quantum.quantum_speed),
      quantumRange: num(quantum.quantum_range),
      benchmarkSeconds: num(quantum.port_olisar_to_arccorp_time),
      benchmarkFuel: num(quantum.port_olisar_to_arccorp_fuel),
      hullHP: num(v.health),
      shieldHP: num(v.shield_hp),
      expediteCost: num(v.insurance && v.insurance.expedite_cost),
      career: str(v.career),
      role: str(v.role),
      isSpaceship: typeof v.is_spaceship === 'boolean' ? v.is_spaceship : null,
      productionStatus: status && typeof status === 'object' ? str(status.en_EN) : str(status),
      gameVersion: str(v.version),
      updatedAt: str(v.updated_at),
      notes: '',
    };
  }

  // The API lists some ships twice (a "-display" showroom copy). Keep one
  // record per name and prefer the normal one.
  function dedupeByName(vehicles) {
    const byName = new Map();
    for (const v of vehicles) {
      if (!v || typeof v.uuid !== 'string' || typeof v.name !== 'string') continue;
      const existing = byName.get(v.name);
      if (!existing) {
        byName.set(v.name, v);
        continue;
      }
      const existingIsDisplay = String(existing.slug || '').endsWith('-display');
      const newIsDisplay = String(v.slug || '').endsWith('-display');
      if (existingIsDisplay && !newIsDisplay) byName.set(v.name, v);
    }
    return [...byName.values()];
  }

  // Builds the new catalogue. Owned ships that vanished from the API are kept
  // and flagged. Returns the ships plus the ids that are new since last sync.
  function mergeCatalogue(previousShips, vehicles, ownedIDs, externalOverrides) {
    const hadCatalogue = previousShips.length > 0;
    const previousIDs = new Set(previousShips.map((s) => s.id));
    const owned = new Set(ownedIDs || []);

    const ships = dedupeByName(vehicles)
      .map((v) => mapVehicle(v, externalOverrides))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

    const syncedIDs = new Set(ships.map((s) => s.id));
    for (const old of previousShips) {
      if (owned.has(old.id) && !syncedIDs.has(old.id)) {
        ships.push(Object.assign({}, old, { notes: 'Not in latest API sync' }));
      }
    }

    const newIDs = hadCatalogue ? ships.filter((s) => !previousIDs.has(s.id)).map((s) => s.id) : [];
    const version = (vehicles.find((v) => v && typeof v.version === 'string') || {}).version || '';
    return { ships, newIDs, version };
  }

  const api = { mapVehicle, dedupeByName, mergeCatalogue };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.HC = root.HC || {};
  root.HC.catalogue = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
