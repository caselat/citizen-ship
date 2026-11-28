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

  // Every port of a ship by its id, including the ports inside mounts and turrets.
  function portIndex(ports, index) {
    const out = index || new Map();
    for (const port of list(ports)) {
      if (port && port.port_id) out.set(port.port_id, port);
      if (port) portIndex(port.ports, out);
    }
    return out;
  }

  // The slot a fitted item sits in: what the ship's own port record says may
  // go there. A gun slot is often smaller than the mount or turret holding it
  // (the Paladin's size 5 turrets hold size 4 guns), so fit is judged here,
  // never by the mount. null when the port record is missing.
  function mapSlot(port) {
    if (!port) return null;
    const sizes = port.sizes || {};
    return {
      editable: port.editable === true,
      minSize: num(sizes.min),
      maxSize: num(sizes.max),
      takesGuns: list(port.compatible_types).some((t) => t && t.type === 'WeaponGun'),
      tags: list(port.required_tags).map(String), // a tagged slot only takes parts made for it
    };
  }

  // One fitted item inside a mounting position.
  function mapPayload(p, ports) {
    const stats = (p && p.combat_stats) || {};
    return {
      slot: mapSlot(ports && p ? ports.get(p.port_id) : null),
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
    const ports = portIndex(v.ports);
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
        items: list(m.payload).map((p) => mapPayload(p, ports)),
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
  // Prices are the wiki's copy of UEX shop listings.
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
      tags: list(it.required_tags).map(String), // a tagged part only fits the ship it was made for
      baseVariant: it.is_base_variant !== false,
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

  // ---- Recommending guns -------------------------------------------------------
  //
  // The fit rule is deliberately cautious. A gun is offered for a slot only when:
  //   the slot is editable and carries no tag, the gun carries no tag,
  //   the slot takes guns, and the gun's size is inside the slot's size range.
  // Anything else is reported as "cannot be changed". Mounts, turrets and
  // missiles are left as fitted. Power draw is not checked: the data here does
  // not say whether a ship can power a different set of guns.

  // The guns worth recommending, from GET /api/items?filter[classification]=Ship.Weapon.Gun.
  // Drops guns with no damage figures and guns made for one ship. Variants
  // share a name (the Galdereen has an Idris-only twin), so each name is kept
  // once, preferring one that shops sell.
  function gunCatalogue(items) {
    const byName = new Map();
    for (const raw of list(items)) {
      const g = mapItem(raw);
      if (!g.gun || !(g.gun.burst > 0) || g.tags.length) continue;
      g.description = '';
      const have = byName.get(g.name);
      if (!have || (!have.price && g.price) || (!!have.price === !!g.price && !have.baseVariant && g.baseVariant)) byName.set(g.name, g);
    }
    return [...byName.values()].sort((a, b) => a.size - b.size || a.name.localeCompare(b.name));
  }

  const slotOpen = (slot) => !!(slot && slot.editable && slot.takesGuns && !slot.tags.length && slot.minSize != null && slot.maxSize != null);
  const fits = (slot, gun) => slotOpen(slot) && gun && gun.gun && !(gun.tags || []).length && gun.size >= slot.minSize && gun.size <= slot.maxSize;

  // Distortion weapons knock out a ship's systems instead of destroying it, so
  // their figures are not comparable with energy and ballistic damage.
  const dealsDamage = (gun) => gun.gun.damageType === 'energy' || gun.gun.damageType === 'physical';

  // Each goal is one rule on one field, so the choice can be read off the table.
  // pick(candidates, fitted) returns the gun to fit, or null to keep what is there.
  const top = (candidates, field) => candidates.filter(dealsDamage).sort((a, b) => (b.gun[field] || 0) - (a.gun[field] || 0))[0] || null;
  const GOALS = [
    { id: 'sustained', field: 'sustained60', mustBeat: true, label: 'Most damage over time', rule: 'The highest sustained damage per second that fits.', pick: (c) => top(c, 'sustained60') },
    { id: 'burst', field: 'burst', mustBeat: true, label: 'Biggest burst', rule: 'The highest burst damage per second that fits.', pick: (c) => top(c, 'burst') },
    { id: 'noammo', field: 'sustained60', label: 'Most damage, no ammunition', rule: 'The highest sustained damage among guns that carry no ammunition.', pick: (c) => top(c.filter((g) => g.gun.rounds == null), 'sustained60') },
    { id: 'fast', field: 'speed', mustBeat: true, label: 'Fastest shots', rule: 'The highest shot speed that fits, which makes moving targets easier to hit.', pick: (c) => top(c, 'speed') },
    { id: 'cheap', field: 'sustained60', label: 'Cheapest step up', rule: 'The cheapest gun with more sustained damage than the one fitted.',
      pick: (c, fitted) => c.filter((g) => dealsDamage(g) && g.price && fitted && fitted.gun && g.gun.sustained60 > fitted.gun.sustained60).sort((a, b) => a.price.price - b.price.price)[0] || null },
  ];

  // A build for one goal.
  //   loadout:   from mapLoadout(), with loadout.items filled by mapItem()
  //   catalogue: from gunCatalogue()
  //   options:   { soldOnly } true keeps to guns with a shop price
  // Returns { goal, rows, now, next, cost, unpriced, shopping, locked, needsRefresh }.
  function recommend(loadout, catalogue, goalID, options) {
    const goal = GOALS.find((g) => g.id === goalID) || GOALS[0];
    const soldOnly = !options || options.soldOnly !== false;
    const out = { goal, rows: [], now: { alpha: 0, burst: 0, sustained: 0 }, next: { alpha: 0, burst: 0, sustained: 0 }, cost: 0, unpriced: [], shopping: [], locked: 0, needsRefresh: false };
    if (!loadout || !loadout.known) return out;
    const byID = new Map(list(catalogue).map((g) => [g.uuid, g]));
    const byName = new Map(list(catalogue).map((g) => [g.name, g]));
    const groups = new Map();
    for (const mount of loadout.mounts) {
      for (const item of mount.items) {
        if (item.burst == null && item.alpha == null) continue; // missiles and tools are left alone
        if (item.slot === undefined) out.needsRefresh = true; // saved before slots were recorded
        const fitted = byID.get(item.uuid) || (loadout.items && loadout.items[item.uuid]) || byName.get(item.name) || null;
        const slot = item.slot || null;
        const key = [item.uuid || item.name, slot ? [slot.editable, slot.minSize, slot.maxSize, slot.takesGuns, slot.tags.join('+')].join(':') : 'none'].join('|');
        if (!groups.has(key)) groups.set(key, { count: 0, item, fitted, slot });
        groups.get(key).count += 1;
      }
    }
    const add = (sum, gun, payload, count) => {
      const g = gun && gun.gun;
      sum.alpha += count * ((g ? g.alpha : payload.alpha) || 0);
      sum.burst += count * ((g ? g.burst : payload.burst) || 0);
      sum.sustained += count * ((g ? g.sustained60 : payload.sustained) || 0);
    };
    const visits = new Map();
    for (const { count, item, fitted, slot } of groups.values()) {
      const open = slotOpen(slot);
      const candidates = open ? list(catalogue).filter((g) => fits(slot, g) && (!soldOnly || g.price)) : [];
      let choice = open ? goal.pick(candidates, fitted) : null;
      if (choice && (choice.uuid === item.uuid || choice.name === item.name)) choice = null; // already fitted
      // A swap that only ties the fitted gun on the goal's own figure is not worth buying.
      if (choice && goal.mustBeat && fitted && fitted.gun && dealsDamage(fitted) && !((choice.gun[goal.field] || 0) > (fitted.gun[goal.field] || 0))) choice = null;
      // Already ammunition-free and no weaker: nothing to gain.
      if (choice && goal.id === 'noammo' && fitted && fitted.gun && fitted.gun.rounds == null && !((choice.gun.sustained60 || 0) > (fitted.gun.sustained60 || 0))) choice = null;
      if (!open) out.locked += count;
      add(out.now, fitted, item, count);
      add(out.next, choice || fitted, item, count);
      // The best few for this slot under the same rule, so the pick can be compared with its rivals.
      const rivals = candidates.filter(dealsDamage).sort((a, b) => (b.gun[goal.field] || 0) - (a.gun[goal.field] || 0)).slice(0, 4);
      out.rows.push({ count, fittedName: item.name, fitted, slot, open, choice, rivals,
        why: !slot ? 'The saved loadout has no slot details. Refresh it.' : !open ? (slot.tags.length ? 'This slot only takes parts made for it.' : !slot.editable ? 'This slot cannot be changed.' : 'This slot does not take guns.')
          : !candidates.length ? 'No gun in the list fits this slot.' : choice ? '' : 'What is fitted is already the best fit for this goal.' });
      if (choice) {
        if (!choice.price) { out.unpriced.push(choice.name); continue; }
        out.cost += count * choice.price.price;
        const place = choice.price.place || choice.price.shop || 'Unknown place';
        if (!visits.has(place)) visits.set(place, { place, items: [], subtotal: 0 });
        const visit = visits.get(place);
        visit.items.push({ name: choice.name, count, priceEach: choice.price.price, shop: choice.price.shop });
        visit.subtotal += count * choice.price.price;
      }
    }
    out.shopping = [...visits.values()].sort((a, b) => b.subtotal - a.subtotal);
    return out;
  }

  const api = { mapLoadout, mapItem, groupMounts, burstFrom, check, cheapest, mainDamageType, gunCatalogue, slotOpen, fits, GOALS, recommend };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.HC = root.HC || {};
  root.HC.loadout = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
