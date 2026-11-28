// Ship loadouts: what is mounted where, and what it does.
//
// Turns two kinds of wiki API record into the small records the app keeps:
//   GET /api/vehicles/{uuid}  ->  mapLoadout()   mounting positions, fitted items, totals
//   GET /api/items/{uuid}     ->  mapItem()      one weapon or missile in detail
//
// The damage figures are the wiki's own. Nothing here invents or re-derives a
// game value. burstFrom() and check() exist only to cross-check those figures.
// A field the record does not carry stays null.
//
// Field names were confirmed against live records for the M80, Avenger
// Stalker, Arrow, Paladin, Liberator and Terrapin Medic (game data 4.10.3).
// Pure functions only, so they run in the app window, in main.js and in tests.
(function (root) {
  'use strict';

  const num = (value) => (typeof value === 'number' && isFinite(value) ? value : null);
  const text = (value) => (typeof value === 'string' ? value : '');
  const list = (value) => (Array.isArray(value) ? value : []);

  // { alpha, burst, sustained } from one of the wiki's combat summaries, or
  // null when it carries none of the three.
  function gunStats(source, prefix) {
    const s = source || {};
    const p = prefix || '';
    const stats = { alpha: num(s[p + 'alpha']), burst: num(s[p + 'dps']), sustained: num(s[p + 'sustained_dps']) };
    return stats.alpha == null && stats.burst == null && stats.sustained == null ? null : stats;
  }

  // One fitted item inside a mounting position.
  function mapPayload(p) {
    const stats = (p && p.combat_stats) || {};
    return {
      uuid: text(p && p.uuid),
      name: text(p && p.name),
      kind: text(p && p.type), // "WeaponGun.Gun", "Missile.Missile", ...
      size: num(p && p.size),
      alpha: num(stats.alpha),
      burst: num(stats.dps),
      sustained: num(stats.sustained_dps),
      missileDamage: num(stats.missile_damage),
    };
  }

  // The loadout of one ship. Returns { known: false } when the record has no
  // mounting list (older data snapshots omit it), so the app can say "unknown"
  // instead of showing an empty ship.
  function mapLoadout(vehicle) {
    const v = vehicle || {};
    if (!Array.isArray(v.mounting_positions)) return { known: false, shipName: text(v.name), version: text(v.version) };
    const w = v.weaponry || {};
    const shield = v.shield || null;
    const mounts = v.mounting_positions.map((m) => {
      const stats = m.combat_stats || {};
      return {
        id: text(m.port_id),
        hardpoint: text(m.hardpoint_name),
        minSize: num(m.min_size),
        maxSize: num(m.max_size),
        mountType: text(m.mount_type), // "Gimbal", "Rack", "Turret" seen so far
        occupied: m.occupied !== false,
        operators: list(m.operating_stations).map((s) => text(s && s.kind)).filter(Boolean), // "Pilot", "InTurret"
        alpha: num(stats.alpha),
        burst: num(stats.dps),
        sustained: num(stats.sustained_dps),
        missileDamage: num(stats.missile_damage),
        items: list(m.payload).map(mapPayload),
      };
    });
    const itemIDs = [...new Set(mounts.flatMap((m) => m.items.map((i) => i.uuid)).filter(Boolean))];
    return {
      known: true,
      shipName: text(v.name),
      version: text(v.version),
      totals: {
        pilot: gunStats(w, 'pilot_'),
        turret: gunStats(w, 'turret_'),
        missileDamage: num(w.total_missile_damage),
        missileCount: num(w.missiles && w.missiles.count),
      },
      shield: shield ? { hp: num(shield.hp), regen: num(shield.regeneration), faceType: text(shield.face_type) } : null,
      mounts,
      itemIDs,
    };
  }

  // The damage type that carries most of a { physical, energy, ... } map.
  function mainDamageType(map) {
    let best = '';
    let most = 0;
    for (const [type, value] of Object.entries(map || {})) {
      if (type !== 'total' && typeof value === 'number' && value > most) { most = value; best = type; }
    }
    return best;
  }

  // The cheapest listed price and where: { price, shop, place, shops } or null.
  function cheapest(prices) {
    const offers = list(prices && prices.purchase).filter((p) => p && p.price_buy > 0);
    if (!offers.length) return null;
    const best = offers.reduce((a, b) => (b.price_buy < a.price_buy ? b : a));
    return { price: best.price_buy, shop: text(best.terminal_name), place: text(best.starmap_location && best.starmap_location.name), shops: offers.length };
  }

  // One weapon or missile in detail.
  function mapItem(item) {
    const it = item || {};
    const vw = it.vehicle_weapon || null;
    const ms = it.missile || null;
    const description = it.description && typeof it.description === 'object' ? text(it.description.en_EN) : text(it.description);
    const out = {
      uuid: text(it.uuid),
      name: text(it.name),
      maker: text(it.manufacturer && it.manufacturer.name),
      kind: text(it.type),
      size: num(it.size),
      grade: it.grade == null ? '' : String(it.grade),
      description,
      version: text(it.version),
      price: cheapest(it.uex_prices),
      gun: null,
      missile: null,
    };
    if (vw) {
      const damage = vw.damage || {};
      const ammo = vw.ammunition || {};
      const cap = vw.capacitor || null;
      out.gun = {
        typeLabel: text(vw.type), // "Laser Repeater", "Ballistic Gatling", ...
        damageType: mainDamageType(damage.alpha),
        alpha: num(damage.alpha_total),
        burst: num(damage.burst),
        sustained60: num(damage.sustained_60s), // the wiki's 60 second average
        rpm: num(vw.rpm),
        range: num(vw.range),
        speed: num(ammo.speed),
        rounds: vw.capacity > 0 ? vw.capacity : null, // carried ammunition; 0 on energy weapons
        capacitor: cap ? { shots: num(cap.max_ammo_load), refillPerSecond: num(cap.regen_per_second) } : null,
      };
    }
    if (ms) {
      const lock = ms.target_lock || {};
      out.missile = {
        damage: num(ms.damage_total),
        damageType: mainDamageType(ms.damage_map),
        signal: text(ms.signal_type), // what it tracks: "Electromagnetic", "Infrared", "CrossSection"
        lockTime: num(ms.lock_time),
        lockRangeMin: num(lock.range_min != null ? lock.range_min : ms.lock_range_min),
        lockRangeMax: num(lock.range_max != null ? lock.range_max : ms.lock_range_max),
        speed: num(ms.speed),
      };
    }
    return out;
  }

  // Mounting positions that hold the same things, shown once with a count.
  // [{ count, mount }] in the order they first appear.
  function groupMounts(mounts) {
    const groups = new Map();
    for (const m of mounts || []) {
      const key = [m.mountType, m.minSize, m.maxSize, m.occupied, m.operators.join('/'), m.items.map((i) => i.uuid || i.name).join('+')].join('|');
      if (!groups.has(key)) groups.set(key, { count: 0, mount: m });
      groups.get(key).count += 1;
    }
    return [...groups.values()];
  }

  // Cross-check only: burst damage per second from damage per shot and fire rate.
  const burstFrom = (alpha, rpm) => (alpha > 0 && rpm > 0 ? (alpha * rpm) / 60 : null);

  // Cross-check only: do the per-position figures add up to the ship totals?
  // Returns a list of mismatches, empty when everything agrees within 1%.
  // Totals the record does not carry are skipped.
  function check(loadout) {
    const problems = [];
    if (!loadout || !loadout.known) return problems;
    const close = (a, b) => Math.abs(a - b) <= Math.max(1, Math.abs(b) * 0.01);
    const sum = (mounts, field) => mounts.reduce((total, m) => total + (m[field] || 0), 0);
    const pilot = loadout.mounts.filter((m) => m.operators.includes('Pilot'));
    const t = loadout.totals;
    // The wiki leaves the operator list empty when it is not known (seen on
    // remote turrets). Then the pilot's share cannot be worked out from here.
    const operatorsKnown = loadout.mounts.every((m) => m.operators.length || m.burst == null);
    if (t.pilot && operatorsKnown) {
      for (const [field, label] of [['alpha', 'volley'], ['burst', 'burst'], ['sustained', 'sustained']]) {
        if (t.pilot[field] != null && !close(sum(pilot, field), t.pilot[field])) problems.push('Pilot ' + label + ': positions add up to ' + sum(pilot, field).toFixed(1) + ', the total says ' + t.pilot[field]);
      }
    }
    if (t.missileDamage != null && !close(sum(loadout.mounts, 'missileDamage'), t.missileDamage)) {
      problems.push('Missiles: positions add up to ' + sum(loadout.mounts, 'missileDamage') + ', the total says ' + t.missileDamage);
    }
    return problems;
  }

  const api = { mapLoadout, mapItem, groupMounts, burstFrom, check, cheapest, mainDamageType };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.HC = root.HC || {};
  root.HC.loadout = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
