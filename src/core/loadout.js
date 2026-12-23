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
      // Every kind of part the port lists, as "Type.SubType": "WeaponGun.Gun", "Missile.Missile".
      takes: list(port.compatible_types).flatMap((t) => (t && t.type ? (list(t.sub_types).length ? t.sub_types.map((sub) => t.type + '.' + sub) : [String(t.type)]) : [])),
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
        // What the position itself accepts. It matters when nothing is fitted: an empty position
        // that is locked or takes no guns (the C2's unused bridge turret) is not a slot you can fill.
        slot: ports.has(text(m.port_id)) ? mapSlot(ports.get(text(m.port_id))) : null,
      };
    });
    // Shields, power plants, coolers and quantum drives, wherever they sit in the port tree.
    const components = [];
    for (const port of ports.values()) {
      const it = port.equipped_item;
      const kind = it && COMPONENT_KINDS[it.type];
      if (kind) components.push({ id: text(port.port_id), kind, uuid: text(it.uuid), name: text(it.name), size: num(it.size), grade: it.grade == null ? '' : String(it.grade), partClass: text(it.class), slot: mapSlot(port) });
      // An open component slot with nothing in it (the C2 has a spare shield slot): listed as empty so it can be filled.
      if (!it) {
        const kinds = [...new Set(list(port.compatible_types).map((t) => COMPONENT_KINDS[t && t.type]).filter(Boolean))];
        const slot = mapSlot(port);
        if (kinds.length === 1 && componentSlotOpen(slot, kinds[0])) components.push({ id: text(port.port_id), kind: kinds[0], uuid: '', name: '', size: null, grade: '', partClass: '', empty: true, slot });
      }
    }
    components.sort((a, b) => COMPONENT_ORDER.indexOf(a.kind) - COMPONENT_ORDER.indexOf(b.kind));
    // Mining lasers, wherever they sit: on an arm (Prospector, Golem) or in a turret (MOLE). Only a port that
    // itself takes mining lasers counts; the ROC's laser sits in a utility turret port and is left alone.
    const mining = [];
    for (const port of ports.values()) {
      const it = port.equipped_item;
      if (it && it.type === 'WeaponMining' && list(port.compatible_types).some((t) => t && t.type === 'WeaponMining')) {
        mining.push({ id: text(port.port_id), uuid: text(it.uuid), name: text(it.name), size: num(it.size), slot: mapSlot(port) });
      }
    }
    // Salvage heads, and under each the modules it holds (scrapers and the tractor module).
    const salvage = [];
    const takesType = (port, type) => list(port.compatible_types).some((t) => t && t.type === type);
    for (const port of ports.values()) {
      const it = port.equipped_item;
      if (!it || it.type !== 'SalvageHead' || !takesType(port, 'SalvageHead')) continue;
      salvage.push({ id: text(port.port_id), kind: 'head', uuid: text(it.uuid), name: text(it.name), size: num(it.size), slot: mapSlot(port),
        modules: list(port.ports).filter((sub) => sub && takesType(sub, 'SalvageModifier')).map((sub) => {
          const m = sub.equipped_item || null;
          return { id: text(sub.port_id), uuid: text(m && m.uuid), name: text(m && m.name), size: num(m && m.size), empty: !m, slot: mapSlot(sub) };
        }) });
    }
    const itemIDs = [...new Set(mounts.flatMap((m) => m.items.map((i) => i.uuid)).filter(Boolean))];
    return {
      known: true,
      mapped: MAPPED,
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
      components,
      mining,
      salvage,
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
  // Every shop offer for an item, cheapest first:
  //   [{ price, shop, place, placeID, system }]
  // placeID is the wiki's location id, the same id /api/locations/positions uses.
  function offersOf(prices) {
    return list(prices && prices.purchase).filter((p) => p && p.price_buy > 0).map((p) => {
      const at = p.starmap_location || {};
      return { price: p.price_buy, shop: text(p.terminal_name), place: text(at.name), placeID: text(at.uuid), system: text(at.star_system_name) };
    }).sort((a, b) => a.price - b.price);
  }

  function cheapest(prices) {
    const offers = offersOf(prices);
    if (!offers.length) return null;
    const best = offers[0];
    return { price: best.price, shop: best.shop, place: best.place, shops: offers.length };
  }

  // Ship components this app covers, by the wiki's item type.
  const COMPONENT_KINDS = { Shield: 'shield', PowerPlant: 'power', Cooler: 'cooler', QuantumDrive: 'quantum', Radar: 'radar', FlightController: 'blade' };
  // Kinds with no single best part: no recommendation is made, each part carries its own description.
  const SUBJECTIVE = { radar: true, blade: true };
  // Raised when mapLoadout reads more from a ship, so ships saved before it are fetched again.
  const MAPPED = 3;
  const COMPONENT_ORDER = ['shield', 'power', 'cooler', 'quantum', 'radar', 'blade'];
  // The one figure each kind is judged by.
  const MAIN_FIGURE = { shield: 'hp', power: 'power', cooler: 'cooling', quantum: 'speed', radar: 'range', blade: 'scm' };

  // What a component does, from its item record. Field names are the wiki's:
  //   shield.max_health, shield.regen_rate
  //   power_plant.power_segment_generation
  //   cooler.coolant_segment_generation
  //   quantum_drive.standard_jump.drive_speed / spool_up_time / cooldown_time,
  //   quantum_drive.quantum_fuel_requirement, quantum_drive.travel_time_10gm.seconds
  function componentFigures(it) {
    const kind = COMPONENT_KINDS[it && it.type];
    if (!kind) return null;
    if (kind === 'shield') { const sh = it.shield || {}; return { kind, hp: num(sh.max_health), regen: num(sh.regen_rate) }; }
    if (kind === 'power') return { kind, power: num((it.power_plant || {}).power_segment_generation) };
    if (kind === 'cooler') return { kind, cooling: num((it.cooler || {}).coolant_segment_generation) };
    if (kind === 'radar') {
      // radar.sensitivity.infrared / electromagnetic / cross_section are 0 to 1: how well it picks up each kind of signature.
      // radar.aim_assist.distance_max_assignment is how far out aim assist reaches, in metres.
      const r = it.radar || {};
      const s = r.sensitivity || {};
      const each = [num(s.infrared), num(s.electromagnetic), num(s.cross_section)];
      const have = each.filter((v) => v != null);
      return { kind, sens: have.length ? Math.round((have.reduce((x, y) => x + y, 0) / have.length) * 100) : null, ir: each[0], em: each[1], cs: each[2], range: num(r.aim_assist && r.aim_assist.distance_max_assignment) };
    }
    if (kind === 'blade') {
      // flight_controller.scm_speed / boost_speed_forward / max_speed in m/s, pitch / yaw / roll in degrees a second.
      const f = it.flight_controller || {};
      return { kind, scm: num(f.scm_speed), boost: num(f.boost_speed_forward), max: num(f.max_speed), pitch: num(f.pitch), yaw: num(f.yaw), roll: num(f.roll) };
    }
    const q = it.quantum_drive || {};
    const jump = q.standard_jump || {};
    return { kind, speed: num(jump.drive_speed), spool: num(jump.spool_up_time), cooldown: num(jump.cooldown_time), fuel: num(q.quantum_fuel_requirement), time10Gm: num(q.travel_time_10gm && q.travel_time_10gm.seconds) };
  }

  // A mining laser's or module's figures, from its item record.
  //   laser:  mining_laser.laser_power.max / .min, extraction_throughput, module_slots, optimal_range, maximum_range
  //   module: mining_modifier.type ("Active" / "Passive"), charges, duration
  //   both:   modifier_map, percentages: resistance, laser_instability, optimal_charge_window_size,
  //           optimal_charge_rate, inert_materials, and for modules shatter_damage and overcharge_rate.
  // A modifier the record leaves out is 0, as Erkul shows it. A module's single "power_modifier" is not read:
  // the record does not say whether it changes laser power or extraction, and Erkul lists those separately.
  function miningFigures(it) {
    const mods = (map) => {
      const m = map && !Array.isArray(map) ? map : {};
      const v = (key) => (typeof m[key] === 'number' ? m[key] : 0);
      return { resistance: v('resistance'), instability: v('laser_instability'), window: v('optimal_charge_window_size'), chargeRate: v('optimal_charge_rate'), inert: v('inert_materials'), shatter: v('shatter_damage'), overcharge: v('overcharge_rate'), cluster: v('cluster_factor') };
    };
    if (it && it.type === 'WeaponMining' && it.mining_laser) {
      const l = it.mining_laser;
      const power = l.laser_power || {};
      return { kind: 'laser', power: num(power.max != null ? power.max : power.maximum), powerMin: num(power.min != null ? power.min : power.minimum), extract: num(l.extraction_throughput), slots: num(l.module_slots) || 0,
        optimalRange: num(l.optimal_range), maxRange: num(l.maximum_range), mods: mods(l.modifier_map) };
    }
    // A gadget is stuck on the rock by hand. Its figures sit in the same map as a module's.
    if (it && it.type === 'Gadget' && it.mining_modifier) {
      const map = it.mining_modifier.modifier_map && !Array.isArray(it.mining_modifier.modifier_map) ? it.mining_modifier.modifier_map : {};
      return { kind: 'gadget', blank: !Object.keys(map).length, mods: mods(map) };
    }
    if (it && it.type === 'MiningModifier' && it.mining_modifier) {
      const m = it.mining_modifier;
      const map = m.modifier_map && !Array.isArray(m.modifier_map) ? m.modifier_map : {};
      return { kind: 'module', active: m.type === 'Active', charges: num(m.charges), duration: num(m.duration), blank: !Object.keys(map).length, mods: mods(map) };
    }
    return null;
  }

  // A salvage head's or scraper module's figures, from its item record.
  //   head:    vehicle_weapon.range. (Ship tractor beams share the SalvageHead type; they carry a tractor_beam
  //            block and are not salvage heads.)
  //   scraper: weapon_modifier.salvage: radius_multiplier, extraction_efficiency, salvage_speed_multiplier.
  //            These are the same three figures Erkul's swap list shows for each module. The tractor module
  //            (sub type SalvageModifier_TractorBeam) holds 1 / 1 / 1 as placeholders, so its figures are unknown.
  function salvageFigures(it) {
    if (it && it.type === 'SalvageHead' && !it.tractor_beam && it.vehicle_weapon) return { kind: 'head', range: num(it.vehicle_weapon.range) };
    if (it && it.type === 'SalvageModifier') {
      const tractor = it.sub_type === 'SalvageModifier_TractorBeam';
      const f = (it.weapon_modifier && it.weapon_modifier.salvage) || {};
      return { kind: 'scraper', tractor, radius: tractor ? null : num(f.radius_multiplier), efficiency: tractor ? null : num(f.extraction_efficiency), speed: tractor ? null : num(f.salvage_speed_multiplier) };
    }
    return null;
  }

  // One weapon, missile or component in detail.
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
      kindFull: [text(it.type), text(it.sub_type)].filter(Boolean).join('.'), // "Missile.Missile", as ports list it
      size: num(it.size),
      grade: it.grade == null ? '' : String(it.grade),
      description,
      version: text(it.version),
      price: cheapest(it.uex_prices),
      offers: offersOf(it.uex_prices),
      tags: list(it.required_tags).map(String), // a tagged part only fits the ship it was made for
      baseVariant: it.is_base_variant !== false,
      partClass: text(it.class), // "Civilian", "Military", "Industrial", "Stealth", "Competition"
      gun: null,
      missile: null,
      comp: componentFigures(it),
      mining: miningFigures(it),
      salvage: salvageFigures(it),
      // How the part itself holds up, where the record says: its own hit points, the distortion it takes before
      // shutting down, and how visible it makes the ship (durability.health, distortion.maximum, emission.em_max / ir).
      body: { health: num(it.durability && it.durability.health), distortion: num(it.distortion && it.distortion.maximum), em: num(it.emission && it.emission.em_max), ir: num(it.emission && it.emission.ir) },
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

  // What a slot accepts, as text, so positions that hold the same item in different slots stay apart.
  const slotSignature = (slot) => (slot ? '~' + [slot.editable, slot.minSize, slot.maxSize, slot.takesGuns, list(slot.tags).join(',')].join(':') : slot === null ? '~none' : '');

  // Mounting positions that hold the same things, shown once with a count.
  // [{ count, mount }] in the order they first appear.
  function groupMounts(mounts) {
    const groups = new Map();
    for (const m of mounts || []) {
      const key = [m.mountType, m.minSize, m.maxSize, m.occupied, m.operators.join('/'), m.items.length ? m.items.map((i) => (i.uuid || i.name) + slotSignature(i.slot)).join('+') : 'empty' + slotSignature(m.slot)].join('|');
      if (!groups.has(key)) groups.set(key, { count: 0, mount: m });
      groups.get(key).count += 1;
    }
    return [...groups.values()];
  }

  // An empty weapon position you cannot fill: its own port is locked, tagged, or takes no guns.
  // A loadout saved before positions recorded their port (slot undefined) is shown as before.
  const unusable = (mount) => !!mount && !mount.items.length && mount.slot !== undefined && !slotOpen(mount.slot);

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
    // Some records count every gun in the pilot total whoever fires it (the Hull C's crew turrets).
    // When all the guns together match the total, the figures agree.
    const everyGun = loadout.mounts.filter((m) => m.burst != null);
    const allAgree = t.pilot && !t.turret && ['alpha', 'burst', 'sustained'].every((f) => t.pilot[f] == null || close(sum(everyGun, f), t.pilot[f]));
    if (t.pilot && operatorsKnown && !allAgree) {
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

  // The missiles worth offering, from GET /api/items?filter[classification]=Ship.Missile.Missile.
  // Same rules as the gun list: no damage figure or made for one ship means left out, each name once.
  function missileCatalogue(items) {
    const byName = new Map();
    for (const raw of list(items)) {
      const m = mapItem(raw);
      if (!m.missile || !(m.missile.damage > 0) || m.tags.length) continue;
      m.description = '';
      const have = byName.get(m.name);
      if (!have || (!have.price && m.price) || (!!have.price === !!m.price && !have.baseVariant && m.baseVariant)) byName.set(m.name, m);
    }
    return [...byName.values()].sort((a, b) => a.size - b.size || a.name.localeCompare(b.name));
  }

  // The last paragraph of a wiki description (the ones before it repeat maker, size and grade), cut to two sentences.
  function blurb(description) {
    const para = String(description || '').split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean).pop() || '';
    if (/^[\w ]+:/.test(para) && !/[.!?]\s/.test(para)) return '';
    const two = (para.match(/[^.!?]+[.!?]+/g) || [para]).slice(0, 2).join('').trim();
    return two.length > 260 ? two.slice(0, 257).trimEnd() + '...' : two;
  }

  // Every shield, power plant, cooler, quantum drive and radar, from
  // GET /api/items?filter[classification]=Ship.Shield (and Ship.PowerPlant.Power, Ship.Cooler, Ship.QuantumDrive).
  // Unsold parts are kept so a ship's stock part can always be looked up; parts with no figure are dropped.
  function componentCatalogue(items) {
    const seen = new Map();
    for (const raw of list(items)) {
      const c = mapItem(raw);
      // A flight blade is made for one ship, so it alone is kept with its tag.
      if (!c.comp || !(c.comp[MAIN_FIGURE[c.comp.kind]] > 0) || (c.tags.length && c.comp.kind !== 'blade')) continue;
      // A radar or flight blade is a judgement call, so its own description is kept, short. Other kinds are judged by one figure.
      c.description = SUBJECTIVE[c.comp.kind] ? blurb(c.description) : '';
      const key = c.comp.kind + '|' + c.size + '|' + c.name + '|' + c.tags.join(',');
      const have = seen.get(key);
      if (!have || (!have.price && c.price)) seen.set(key, c);
    }
    return [...seen.values()].sort((a, b) => COMPONENT_ORDER.indexOf(a.comp.kind) - COMPONENT_ORDER.indexOf(b.comp.kind) || a.size - b.size || a.name.localeCompare(b.name));
  }

  // A component fits a slot of its own kind when the slot is editable and untagged
  // and the part's size is inside the slot's range. Slots list sub-kinds
  // inconsistently ("PowerPlant.$editable", or none), so only the kind is matched.
  // A flight blade's slot carries its ship's tag, and takes only blades with that tag.
  const componentSlotOpen = (slot, kind) => !!(slot && slot.editable && (kind === 'blade' || !slot.tags.length) && slot.minSize != null && slot.maxSize != null);
  const componentFits = (slot, part, kind) => componentSlotOpen(slot, kind) && !!part && !!part.comp && part.comp.kind === kind && part.size >= slot.minSize && part.size <= slot.maxSize &&
    (kind === 'blade' ? list(part.tags).length > 0 && list(part.tags).every((tag) => slot.tags.includes(tag)) : !(part.tags || []).length);
  // Best first: the kind's main figure, then for shields the faster regeneration, then the lower price.
  const byComponent = (a, b) => {
    const f = MAIN_FIGURE[a.comp.kind];
    return (b.comp[f] || 0) - (a.comp[f] || 0) || (b.comp.regen || 0) - (a.comp.regen || 0) || (a.price ? a.price.price : Infinity) - (b.price ? b.price.price : Infinity) || a.name.localeCompare(b.name);
  };
  // Does part a do more than part b? Price is not part of "more".
  const outdoes = (a, b) => {
    const f = MAIN_FIGURE[a.comp.kind];
    const main = (a.comp[f] || 0) - ((b && b.comp && b.comp[f]) || 0);
    return main > 0 || (main === 0 && (a.comp.regen || 0) > ((b && b.comp && b.comp.regen) || 0));
  };

  // Mining lasers and modules, from GET /api/items?filter[classification]=Ship.Mining.Gun and =Mining.Module.
  // Every record is kept by its own id: two lasers share the name "Arbor MH1" with different figures,
  // and Erkul lists both. Modules with no modifiers at all (placeholders) are dropped.
  function miningCatalogue(laserItems, moduleItems, gadgetItems) {
    const tidy = (raw) => { const p = mapItem(raw); p.description = ''; return p; };
    const lasers = list(laserItems).map(tidy).filter((p) => p.mining && p.mining.kind === 'laser' && p.mining.power > 0);
    const modules = list(moduleItems).map(tidy).filter((p) => p.mining && p.mining.kind === 'module' && !p.mining.blank);
    lasers.sort((a, b) => a.size - b.size || (b.mining.power || 0) - (a.mining.power || 0) || a.name.localeCompare(b.name));
    modules.sort((a, b) => a.name.localeCompare(b.name));
    const gadgets = list(gadgetItems).map(tidy).filter((p) => p.mining && p.mining.kind === 'gadget' && !p.mining.blank && p.price).sort((a, b) => a.name.localeCompare(b.name));
    return { lasers, modules, gadgets };
  }

  // Salvage heads and their modules, from GET /api/items?filter[type]=SalvageHead and =SalvageModifier.
  function salvageCatalogue(headItems, moduleItems) {
    const tidy = (raw) => { const p = mapItem(raw); p.description = ''; return p; };
    const heads = list(headItems).map(tidy).filter((p) => p.salvage && p.salvage.kind === 'head');
    const scrapers = list(moduleItems).map(tidy).filter((p) => p.salvage && p.salvage.kind === 'scraper');
    heads.sort((a, b) => a.name.localeCompare(b.name));
    scrapers.sort((a, b) => a.name.localeCompare(b.name));
    return { heads, scrapers };
  }
  // A head fits like a mining laser: an editable port, the size in range, every tag the head requires on the port.
  const headFits = (slot, part) => laserSlotOpen(slot) && !!part && !!part.salvage && part.salvage.kind === 'head' && part.size >= slot.minSize && part.size <= slot.maxSize && list(part.tags).every((tag) => list(slot.tags).includes(tag));
  // THE ONE EXCEPTION to "a locked slot is never offered a swap". The wiki marks every module port under a
  // salvage head as not editable, yet the modules are sold in shops, the Baler's own description says it is
  // "designed to swap between three modules", and Erkul swaps them on all four salvage ships in the data: Vulture,
  // Reclaimer, Fortune and Salvation (checked 29 Nov 2026: the same six modules offered in each slot). So a port that takes
  // SalvageModifier and sits under a salvage head is open whatever its editable flag says. Nothing else is.
  const scraperSlotOpen = (slot) => !!slot && list(slot.takes).some((t) => /^SalvageModifier(\.|$)/.test(t)) && slot.minSize != null && slot.maxSize != null;
  const scraperFits = (slot, part) => scraperSlotOpen(slot) && !!part && !!part.salvage && part.salvage.kind === 'scraper' && part.size >= slot.minSize && part.size <= slot.maxSize;
  // The two ways a scraper is recommended, each one figure. The speed figure is not ranked: the module with the
  // highest sold one (Cinch) is the one its own description calls slower, so it does not mean "fastest".
  //   wide:  the widest beam; between equals, the one that keeps more material.
  //   clean: keeps the most material; between equals, the wider beam.
  const SCRAPER_ORDER = {
    wide: (a, b) => (b.salvage.radius || 0) - (a.salvage.radius || 0) || (b.salvage.efficiency || 0) - (a.salvage.efficiency || 0),
    clean: (a, b) => (b.salvage.efficiency || 0) - (a.salvage.efficiency || 0) || (b.salvage.radius || 0) - (a.salvage.radius || 0),
  };
  // The scraper one rule would fit: a part from slot.candidates, or null when the fitted one is as good,
  // or when the slot holds the tractor module (swapping that away is a choice, not an upgrade).
  function scraperChoice(slot, rule) {
    const order = SCRAPER_ORDER[rule];
    if (!order || !slot || slot.kind !== 'scraper' || !slot.open) return null;
    const fitted = slot.fitted && slot.fitted.salvage ? slot.fitted : null;
    if (!fitted || fitted.salvage.tractor) return null;
    const best = slot.candidates.filter((p) => !p.salvage.tractor).sort((a, b) => order(a, b) || ((a.price && a.price.price) || 0) - ((b.price && b.price.price) || 0) || a.name.localeCompare(b.name))[0];
    if (!best || best.uuid === fitted.uuid || order(best, fitted) >= 0) return null;
    return best;
  }

  // The ores a ship can mine, from GET /api/commodities: records with has_ship_mineables, each with the wiki's
  // own resistance and instability figures and the systems it is found in.
  function mapOres(commodities) {
    return list(commodities).filter((c) => c && c.has_ship_mineables && typeof c.name === 'string')
      .map((c) => ({ name: c.name.trim(), tier: text(c.tier), resistance: num(c.resistance), instability: num(c.instability), systems: list(c.systems).map((sys) => text(sys && sys.name ? sys.name : sys).replace(/ System$/, '')).filter(Boolean) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  // A mining laser fits a port when the port is editable, the size matches, and the port carries every tag
  // the laser requires. Every laser requires "miningMount"; the Golem's Pitman also requires "DRAK_Golem",
  // which no port carries, so it is only ever a ship's own stock laser. (Erkul's lists for the Prospector,
  // Golem and MOLE are exactly this.)
  // The same laser: the same record, or the same name with the same power. (Two records are both
  // "Arbor MH1 Mining Laser" with different power; a ship's stock laser can also be an unsold twin of a sold one.)
  const sameLaser = (a, b) => !!a && !!b && (a.uuid === b.uuid || (a.name === b.name && !!a.mining && !!b.mining && a.mining.power === b.mining.power));
  const laserSlotOpen = (slot) => !!(slot && slot.editable && slot.minSize != null && slot.maxSize != null);
  const laserFits = (slot, part) => laserSlotOpen(slot) && !!part && !!part.mining && part.mining.kind === 'laser' && part.size >= slot.minSize && part.size <= slot.maxSize && list(part.tags).every((tag) => list(slot.tags).includes(tag));

  // The three ways a laser is recommended, each one rule:
  //   power:   the highest laser power.
  //   control: the lowest instability; between equals, the widest optimal window.
  //   soften:  the lowest resistance; between equals, the highest power.
  const LASER_ORDER = {
    power: (a, b) => (b.mining.power || 0) - (a.mining.power || 0),
    control: (a, b) => a.mining.mods.instability - b.mining.mods.instability || b.mining.mods.window - a.mining.mods.window || (b.mining.power || 0) - (a.mining.power || 0),
    soften: (a, b) => a.mining.mods.resistance - b.mining.mods.resistance || (b.mining.power || 0) - (a.mining.power || 0),
  };
  // What sets a mining laser or module apart from the others it is listed with, in plain words.
  // A figure every part in the list shares is left out, so only the differences are said.
  const TRAITS = [
    ['instability', 'Steadier', 'Shakier', 'instability'],
    ['resistance', 'Softens the rock', 'Rock fights back more', 'resistance'],
    ['window', 'Wider sweet spot', 'Narrower sweet spot', ''],
    ['chargeRate', 'Fills faster', 'Fills slower', ''],
    ['inert', 'Less waste rock', 'More waste rock', ''],
    ['shatter', 'More shatter damage', 'Gentler when it shatters', ''],
    ['overcharge', 'Overcharges faster', 'Overcharges slower', ''],
  ];
  function miningTraits(part, peers) {
    const m = part && part.mining;
    if (!m) return [];
    const others = list(peers).filter((p) => p && p.mining && p.mining.kind === m.kind);
    const differs = (get) => others.length < 2 || others.some((p) => get(p) !== get(part));
    const top = (get) => others.length > 1 && differs(get) && others.every((p) => get(p) <= get(part));
    const bottom = (get) => others.length > 1 && differs(get) && others.every((p) => get(p) >= get(part));
    const signed = (v) => (v > 0 ? '+' : '') + Math.round(v * 10) / 10 + '%';
    const out = [];
    if (m.kind === 'laser') {
      const power = (p) => p.mining.power || 0;
      const pull = (p) => p.mining.extract || 0;
      if (top(power)) out.push('Most power');
      else if (bottom(power)) out.push('Least power');
      if (top(pull)) out.push('Pulls ore fastest');
      else if (bottom(pull)) out.push('Pulls ore slowest');
    }
    for (const [key, less, more, word] of TRAITS) {
      const v = m.mods[key];
      if (!v || !differs((p) => p.mining.mods[key])) continue;
      // Less instability and less resistance are the good direction, so "less" is said first for those.
      // A module's waste rock figure is how much it filters out, whichever way the data signs it.
      if (key === 'inert' && m.kind === 'module') { out.push('Filters out waste rock (' + Math.abs(Math.round(v * 10) / 10) + '%)'); continue; }
      const lowIsGood = key === 'instability' || key === 'resistance' || key === 'inert';
      const label = lowIsGood ? (v < 0 ? less : more) : key === 'shatter' || key === 'overcharge' ? (v > 0 ? less : more) : (v > 0 ? less : more);
      out.push(label + ' (' + signed(v) + (word ? ' ' + word : '') + ')');
    }
    if (m.mods.cluster && differs((p) => p.mining.mods.cluster)) out.push('Cluster factor ' + signed(m.mods.cluster));
    if (m.kind === 'laser') {
      const slots = (p) => p.mining.slots || 0;
      if (differs(slots)) out.push(m.slots ? m.slots + ' module slot' + (m.slots > 1 ? 's' : '') : 'No module slots');
      const reach = (p) => p.mining.optimalRange || 0;
      if (top(reach)) out.push('Works from furthest back (' + m.optimalRange + ' m)');
      else if (bottom(reach)) out.push('Has to be close (' + m.optimalRange + ' m)');
    } else if (m.kind === 'gadget') out.push('One per rock');
    else if (m.active) out.push('You switch it on: ' + (m.charges || '?') + ' uses of ' + (m.duration || '?') + ' s');
    else out.push('Always on');
    return out;
  }

  // A laser's figures with its always-on modules added on. A plain sum: the game's own maths is not published.
  function miningSum(laser, modules) {
    const sum = {};
    for (const p of [laser].concat(list(modules).filter((m) => m && m.mining && !m.mining.active))) {
      if (!p || !p.mining) continue;
      for (const key of Object.keys(p.mining.mods)) sum[key] = Math.round(((sum[key] || 0) + (p.mining.mods[key] || 0)) * 10) / 10;
    }
    return sum;
  }

  // Which rule suits an ore. These are the app's own rules of thumb, built only from the wiki's two figures
  // for the ore, and no formula is applied to the laser's numbers:
  //   an ore whose instability is above the middle of all ship-mined ores -> control
  //   otherwise an ore with resistance above zero                        -> soften
  //   otherwise                                                          -> power
  function oreRule(ore, ores) {
    if (!ore) return 'power';
    const all = list(ores).map((o) => o.instability).filter((v) => typeof v === 'number').sort((a, b) => a - b);
    const middle = all.length ? (all[Math.floor((all.length - 1) / 2)] + all[Math.ceil((all.length - 1) / 2)]) / 2 : 0;
    if ((ore.instability || 0) > middle) return 'control';
    if ((ore.resistance || 0) > 0) return 'soften';
    return 'power';
  }
  // The laser one rule would fit in a slot: a part from slot.candidates, or null when the fitted laser is
  // already as good or better by that rule.
  function laserChoice(slot, rule) {
    const order = LASER_ORDER[rule] || LASER_ORDER.power;
    if (!slot || slot.kind !== 'laser' || !slot.open) return null;
    const best = slot.candidates.slice().sort((a, b) => order(a, b) || a.name.localeCompare(b.name))[0];
    if (!best) return null;
    const fitted = slot.fitted && slot.fitted.mining ? slot.fitted : null;
    if (fitted && (sameLaser(best, fitted) || order(best, fitted) >= 0)) return null;
    return best;
  }

  // A missile fits a slot when the slot is editable and untagged, the missile is
  // not made for one ship, its size is inside the slot's range, and it is a kind
  // the slot lists. A loadout saved before slots listed their kinds falls back to
  // "the same kind as the missile fitted there now".
  const missileSlotOpen = (slot) => !!(slot && slot.editable && !slot.tags.length && slot.minSize != null && slot.maxSize != null);
  const missileFits = (slot, missile, fittedKind) => missileSlotOpen(slot) && !!missile && !!missile.missile && !(missile.tags || []).length &&
    missile.size >= slot.minSize && missile.size <= slot.maxSize &&
    (Array.isArray(slot.takes) && slot.takes.length ? slot.takes.includes(missile.kindFull || 'Missile.Missile') : (missile.kindFull || 'Missile.Missile') === fittedKind);

  const slotOpen = (slot) => !!(slot && slot.editable && slot.takesGuns && !slot.tags.length && slot.minSize != null && slot.maxSize != null);
  const fits = (slot, gun) => slotOpen(slot) && gun && gun.gun && !(gun.tags || []).length && gun.size >= slot.minSize && gun.size <= slot.maxSize;

  // Distortion weapons knock out a ship's systems instead of destroying it, so
  // their figures are not comparable with energy and ballistic damage.
  const dealsDamage = (gun) => gun.gun.damageType === 'energy' || gun.gun.damageType === 'physical';

  const isEnergy = (gun) => gun.gun.damageType === 'energy';
  const isBallistic = (gun) => gun.gun.damageType === 'physical';

  // Each goal is one rule: the highest sustained damage among the guns it
  // accepts. In the wiki's data every energy gun runs off a recharging
  // capacitor and every ballistic gun carries rounds, so "energy" also means
  // "never needs ammunition".
  const GOALS = [
    { id: 'stock', label: 'Stock', rule: 'Everything as the ship is sold.', accepts: null },
    { id: 'sustained', label: 'Most damage', rule: 'Guns with the highest sustained damage that fit. Missiles with the highest damage.', accepts: dealsDamage },
    { id: 'energy', label: 'Energy', rule: 'Energy guns with the highest sustained damage; they never need ammunition. Missiles with the highest damage.', accepts: isEnergy },
    { id: 'ballistic', label: 'Ballistic', rule: 'Ballistic guns with the highest sustained damage; they carry ammunition. Missiles with the highest damage.', accepts: isBallistic },
  ];
  const goalFor = (id) => GOALS.find((g) => g.id === id) || GOALS.find((g) => g.id === 'sustained');
  const bySustained = (a, b) => (b.gun.sustained60 || 0) - (a.gun.sustained60 || 0) || a.name.localeCompare(b.name);

  const byDamage = (a, b) => (b.missile.damage || 0) - (a.missile.damage || 0) || a.name.localeCompare(b.name);
  const asParts = (parts) => (Array.isArray(parts) ? { guns: parts, missiles: [], components: [], lasers: [], modules: [], heads: [], scrapers: [] } : { guns: list(parts && parts.guns), missiles: list(parts && parts.missiles), components: list(parts && parts.components), lasers: list(parts && parts.lasers), modules: list(parts && parts.modules), heads: list(parts && parts.heads), scrapers: list(parts && parts.scrapers) });

  // The ship's changeable parts: one entry per kind of gun or missile in each
  // group of identical weapon positions, in the order groupMounts() lists them.
  //   loadout: from mapLoadout(), with loadout.items filled by mapItem()
  //   parts:   { guns: gunCatalogue(), missiles: missileCatalogue() }, or just the gun list
  //   options: { soldOnly } true keeps to parts with a shop price
  // Returns { slots: [{ key, mountID, kind, count, item, fitted, slot, open, candidates, why }], needsRefresh }.
  // kind is 'gun' or 'missile'. candidates are the parts that fit, best first
  // (sustained damage for guns, damage for missiles).
  function slotsOf(loadout, parts, options) {
    const soldOnly = !options || options.soldOnly !== false;
    const out = { slots: [], needsRefresh: false };
    if (!loadout || !loadout.known) return out;
    const { guns, missiles, components, lasers } = asParts(parts);
    const index = (catalogue) => ({ byID: new Map(catalogue.map((g) => [g.uuid, g])), byName: new Map(catalogue.map((g) => [g.name, g])) });
    const known = { gun: index(guns), missile: index(missiles) };
    for (const group of groupMounts(loadout.mounts)) {
      const entries = new Map();
      if (!group.mount.items.length && slotOpen(group.mount.slot)) {
        // An empty position that takes guns.
        entries.set(group.mount.id + '|empty', { key: group.mount.id + '|empty', mountID: group.mount.id, kind: 'gun', count: group.count, item: { uuid: '', name: 'Empty', empty: true, slot: group.mount.slot }, fitted: null, slot: group.mount.slot });
      }
      for (const item of group.mount.items) {
        const kind = item.burst != null || item.alpha != null ? 'gun' : item.missileDamage != null || /^Missile/.test(item.kind) ? 'missile' : '';
        if (!kind) continue; // tools are left alone
        if (item.slot === undefined) out.needsRefresh = true; // saved before slots were recorded
        const key = group.mount.id + '|' + (item.uuid || item.name);
        if (!entries.has(key)) {
          const fitted = known[kind].byID.get(item.uuid) || (loadout.items && loadout.items[item.uuid]) || known[kind].byName.get(item.name) || null;
          entries.set(key, { key, mountID: group.mount.id, kind, count: 0, item, fitted, slot: item.slot || null });
        }
        entries.get(key).count += group.count;
      }
      for (const entry of entries.values()) {
        const slot = entry.slot;
        const open = entry.kind === 'gun' ? slotOpen(slot) : missileSlotOpen(slot);
        const sold = (g) => !soldOnly || g.price;
        const candidates = !open ? [] : entry.kind === 'gun' ? guns.filter((g) => fits(slot, g) && sold(g)).sort(bySustained)
          : missiles.filter((m) => missileFits(slot, m, entry.item.kind || 'Missile.Missile') && sold(m)).sort(byDamage);
                const why = !slot ? 'Press Refresh.' : !open ? 'Locked.' : !candidates.length ? 'Nothing else fits.' : '';
        out.slots.push(Object.assign(entry, { open, candidates, why }));
      }
    }
    // Mining lasers: identical ones in identical ports are one entry.
    const heads = new Map();
    for (const l of list(loadout.mining)) {
      const key = [l.uuid || l.name, slotSignature(l.slot)].join('|');
      if (!heads.has(key)) heads.set(key, { key: l.id + '|' + (l.uuid || l.name), mountID: l.id, kind: 'laser', count: 0, item: l, fitted: lasers.find((p) => p.uuid === l.uuid) || null, slot: l.slot || null });
      heads.get(key).count += 1;
    }
    for (const entry of heads.values()) {
      const open = laserSlotOpen(entry.slot);
      const candidates = open ? lasers.filter((p) => laserFits(entry.slot, p) && (!soldOnly || p.price)).sort((a, b) => LASER_ORDER.power(a, b) || a.name.localeCompare(b.name)) : [];
      const others = candidates.filter((p) => !sameLaser(p, entry.fitted || entry.item));
      out.slots.push(Object.assign(entry, { open, candidates, why: !entry.slot ? 'Press Refresh.' : !open ? 'Locked.' : !others.length ? 'Nothing else fits.' : '' }));
    }
    // Salvage: heads, each followed by its modules. Two heads are one entry only when they hold the same
    // modules too (the Reclaimer's pair); the Vulture's two heads differ and stay apart.
    const { heads: salvageHeads, scrapers } = asParts(parts);
    const arms = new Map();
    for (const h of list(loadout.salvage)) {
      const key = [h.uuid || h.name, slotSignature(h.slot)].concat(h.modules.map((m) => m.uuid || 'empty')).join('|');
      if (!arms.has(key)) arms.set(key, { head: h, count: 0 });
      arms.get(key).count += 1;
    }
    for (const { head: h, count } of arms.values()) {
      const headKey = h.id + '|' + (h.uuid || h.name);
      const fittedHead = salvageHeads.find((p) => p.uuid === h.uuid) || null;
      const headChoices = salvageHeads.filter((p) => headFits(h.slot, p) && (!soldOnly || p.price));
      const otherHeads = headChoices.filter((p) => p.uuid !== h.uuid);
      out.slots.push({ key: headKey, mountID: h.id, kind: 'head', count, item: h, fitted: fittedHead, slot: h.slot, open: otherHeads.length > 0, candidates: otherHeads.length ? headChoices : [], why: !h.slot ? 'Press Refresh.' : 'Nothing else fits.' });
      for (const m of h.modules) {
        const open = scraperSlotOpen(m.slot);
        const candidates = open ? scrapers.filter((p) => scraperFits(m.slot, p) && (!soldOnly || p.price)) : [];
        out.slots.push({ key: m.id + '|' + (m.uuid || 'empty'), headKey, mountID: m.id, kind: 'scraper', count, item: m.empty ? { uuid: '', name: 'Empty', empty: true } : m, fitted: scrapers.find((p) => p.uuid === m.uuid) || null, slot: m.slot, open, candidates,
          why: !open ? 'Locked.' : !candidates.some((p) => p.uuid !== m.uuid) ? (scrapers.length ? 'Nothing else fits.' : 'Press Refresh.') : '' });
      }
    }
    // Components: identical ones in identical slots are one entry.
    const groups = new Map();
    for (const c of list(loadout.components)) {
      const key = [c.kind, c.empty ? 'empty' : c.uuid || c.name, slotSignature(c.slot)].join('|');
      if (!groups.has(key)) {
        const fitted = c.empty ? null : components.find((p) => p.uuid === c.uuid) || components.find((p) => p.comp.kind === c.kind && p.name === c.name && p.size === c.size) || null;
        groups.set(key, { key: c.id + '|' + (c.empty ? 'empty' : c.uuid || c.name), mountID: c.id, kind: c.kind, count: 0, item: c.empty ? Object.assign({}, c, { name: 'Empty' }) : c, fitted, slot: c.slot || null });
      }
      groups.get(key).count += 1;
    }
    for (const entry of groups.values()) {
      const open = componentSlotOpen(entry.slot, entry.kind);
      const candidates = open ? components.filter((p) => componentFits(entry.slot, p, entry.kind) && (!soldOnly || p.price)).sort(byComponent) : [];
      const others = candidates.filter((p) => p.uuid !== entry.item.uuid && p.name !== entry.item.name);
      out.slots.push(Object.assign(entry, { open, candidates, why: !entry.slot ? 'Press Refresh.' : !open ? 'Locked.' : !others.length ? 'Nothing else fits.' : '' }));
    }
    return out;
  }

  // What one goal would put in one slot: a part from slot.candidates, or null to
  // keep what is fitted. Guns follow the goal's kind. Missiles take the highest
  // damage under every goal except Stock; what a missile homes on is not weighed.
  function goalChoice(slot, goalID) {
    const goal = goalFor(goalID);
    if (!goal.accepts || !slot.open) return null;
    const fitted = slot.fitted;
    let best;
    if (SUBJECTIVE[slot.kind]) return null;
    if (MAIN_FIGURE[slot.kind]) {
      // A component: the best that fits, when it does more than the one fitted.
      best = slot.candidates[0];
      if (!best || (fitted && fitted.comp && !outdoes(best, fitted))) return null;
    } else if (slot.kind === 'missile') {
      best = slot.candidates[0];
      if (!best) return null;
      const now = fitted && fitted.missile ? fitted.missile.damage : slot.item.missileDamage;
      if (!((best.missile.damage || 0) > (now || 0))) return null;
    } else {
      best = slot.candidates.filter(goal.accepts)[0];
      if (!best) return null;
      // When the fitted gun is already the kind asked for, a swap must do more damage to be worth buying.
      if (fitted && fitted.gun && goal.accepts(fitted) && !((best.gun.sustained60 || 0) > (fitted.gun.sustained60 || 0))) return null;
    }
    if (best.uuid === slot.item.uuid || best.name === slot.item.name) return null; // already fitted
    return best;
  }

  // Price decides between components that do the same on the main figure. This finds the dearer equal that
  // gives something extra, and says what, so the choice is yours.
  //   slot: an entry from slotsOf();  chosen: the recommended (cheaper) part
  // Returns null, or { part, why: ['Tougher: 840 health against 290', ...], extra: price difference or null }.
  // Only figures both records carry are compared, and only real advantages are listed.
  function alternativeFor(slot, chosen) {
    if (!slot || !chosen || !chosen.comp || !MAIN_FIGURE[slot.kind]) return null;
    const f = MAIN_FIGURE[slot.kind];
    const same = (p) => p.uuid !== chosen.uuid && p.comp && p.comp[f] === chosen.comp[f] && (p.comp.regen || 0) === (chosen.comp.regen || 0);
    const reasons = (p) => {
      const a = p.body || {};
      const b = chosen.body || {};
      const why = [];
      let sturdier = false; // said by the figures, never read back out of the wording
      const n = (v) => Math.round(v).toLocaleString('en-US');
      if (a.health != null && b.health != null && a.health > b.health) sturdier = !!why.push('Tougher: ' + n(a.health) + ' health against ' + n(b.health));
      if (a.distortion != null && b.distortion != null && a.distortion > b.distortion) sturdier = !!why.push('Takes more distortion before shutting down: ' + n(a.distortion) + ' against ' + n(b.distortion));
      if (a.em != null && b.em != null && a.em < b.em) why.push('Harder to detect: ' + n(a.em) + ' EM against ' + n(b.em));
      return { why, sturdier };
    };
    const options = slot.candidates.filter(same).map((part) => Object.assign({ part }, reasons(part))).filter((o) => o.why.length)
      .sort((x, y) => y.why.length - x.why.length || ((y.part.body || {}).health || 0) - ((x.part.body || {}).health || 0) || (x.part.price ? x.part.price.price : Infinity) - (y.part.price ? y.part.price.price : Infinity));
    if (!options.length) return null;
    const best = options[0];
    return { part: best.part, why: best.why, sturdier: best.sturdier, extra: best.part.price && chosen.price ? best.part.price.price - chosen.price.price : null };
  }

  // The parts a goal would fit: { slot key: part uuid }. A slot is left out when
  // the goal keeps what is fitted there.
  function picksFor(slots, goalID) {
    const picks = {};
    for (const s of list(slots)) {
      const best = goalChoice(s, goalID);
      if (best) picks[s.key] = best.uuid;
    }
    return picks;
  }

  // Where to buy a set of parts (guns or missiles).
  //   wanted:  [{ gun: the part, count }]
  //   options: { buy: 'cheapest' | 'nearest', distanceTo(placeID) -> { distance, jumps } | null }
  // Cheapest: each gun at its cheapest price. Where you are plays no part. When several shops share
  //           the lowest price, the place that covers most of the list is used, then the system where most
  //           of the list can be bought, then the first by name.
  // Nearest:  the nearest single place that sells every gun; when no one place does, the nearest shop for each gun.
  //           "Nearest" is fewest jumps first, then distance, because distance across a jump is not comparable.
  // Returns { visits: [{ placeID, place, system, distance, jumps, items, subtotal }], cost, cheapestCost, unpriced, rule, unranked,
  //           priceOf: { gun name: price each at the chosen shop } }.
  function shop(wanted, options) {
    const out = { visits: [], cost: 0, cheapestCost: 0, unpriced: [], rule: 'cheapest', unranked: false, priceOf: {} };
    const distanceTo = options && typeof options.distanceTo === 'function' ? options.distanceTo : null;
    const ranks = new Map();
    const rank = (offer) => {
      if (!distanceTo || !offer.placeID) return null;
      if (!ranks.has(offer.placeID)) ranks.set(offer.placeID, distanceTo(offer.placeID) || null);
      return ranks.get(offer.placeID);
    };
    const nearer = (a, b) => {
      const ra = rank(a);
      const rb = rank(b);
      if (!ra || !rb) return (ra ? 0 : 1) - (rb ? 0 : 1);
      return ra.jumps - rb.jumps || ra.distance - rb.distance;
    };
    const buying = [];
    // The same gun wanted for two kinds of slot is one line on the list.
    const merged = new Map();
    for (const w of list(wanted)) {
      const key = w.gun.uuid || w.gun.name;
      if (merged.has(key)) merged.get(key).count += w.count;
      else merged.set(key, { gun: w.gun, count: w.count });
    }
    for (const w of merged.values()) {
      // A gun list saved before every offer was kept only knows the cheapest one.
      const offers = list(w.gun.offers).length ? w.gun.offers : w.gun.price ? [{ price: w.gun.price.price, shop: w.gun.price.shop, place: w.gun.price.place, placeID: '', system: '' }] : [];
      if (!offers.length) { out.unpriced.push(w.gun.name); continue; }
      buying.push({ gun: w.gun, count: w.count, offers });
      out.cheapestCost += w.count * Math.min(...offers.map((o) => o.price));
    }
    let chosen = null;
    if (options && options.buy === 'nearest' && distanceTo) {
      const ranked = buying.every((b) => b.offers.some((o) => rank(o)));
      if (ranked) {
        out.rule = 'nearest';
        // Places that sell everything on the list.
        const everywhere = buying.length ? buying[0].offers.filter((o) => rank(o) && buying.every((b) => b.offers.some((x) => x.placeID === o.placeID))).sort(nearer)[0] : null;
        chosen = buying.map((b) => (everywhere
          ? b.offers.filter((o) => o.placeID === everywhere.placeID).sort((x, y) => x.price - y.price)[0]
          : b.offers.filter((o) => rank(o)).sort((x, y) => nearer(x, y) || x.price - y.price)[0]));
      } else {
        out.unranked = true;
      }
    }
    if (!chosen) {
      // Offers at each gun's lowest price, then places picked to cover as much of the list as possible.
      const lowest = buying.map((b) => { const min = Math.min(...b.offers.map((o) => o.price)); return b.offers.filter((o) => o.price === min); });
      const placeKey = (o) => o.placeID || o.place || o.shop;
      const label = (o) => (o.place || o.shop || '') + '|' + (o.system || '') + '|' + placeKey(o);
      // Between places that cover the same number of parts, prefer the system where most of the list can be bought,
      // so equal prices do not send you through a jump point.
      const inSystem = new Map();
      lowest.forEach((offers) => new Set(offers.map((o) => o.system || '')).forEach((sys) => inSystem.set(sys, (inSystem.get(sys) || 0) + 1)));
      chosen = buying.map(() => null);
      while (chosen.some((c) => !c)) {
        const cover = new Map();
        lowest.forEach((offers, i) => { if (!chosen[i]) for (const o of offers) { const k = placeKey(o); if (!cover.has(k)) cover.set(k, { n: 0, label: label(o), sys: inSystem.get(o.system || '') || 0 }); cover.get(k).n += 1; } });
        const best = [...cover.entries()].sort((a, b) => b[1].n - a[1].n || b[1].sys - a[1].sys || a[1].label.localeCompare(b[1].label))[0][0];
        lowest.forEach((offers, i) => { if (!chosen[i]) { const o = offers.find((x) => placeKey(x) === best); if (o) chosen[i] = o; } });
      }
    }
    const visits = new Map();
    buying.forEach((b, i) => {
      const offer = chosen[i];
      const key = offer.placeID || offer.place || offer.shop || 'Unknown place';
      const r = rank(offer);
      if (!visits.has(key)) visits.set(key, { placeID: offer.placeID, place: offer.place || offer.shop || 'Unknown place', system: offer.system, distance: r ? r.distance : null, jumps: r ? r.jumps : null, items: [], subtotal: 0 });
      const visit = visits.get(key);
      visit.items.push({ name: b.gun.name, uuid: b.gun.uuid, count: b.count, priceEach: offer.price, shop: offer.shop });
      visit.subtotal += b.count * offer.price;
      out.priceOf[b.gun.name] = offer.price;
      out.cost += b.count * offer.price;
    });
    out.visits = [...visits.values()].sort((a, b) => (out.rule === 'nearest' ? (a.jumps - b.jumps || a.distance - b.distance) : b.subtotal - a.subtotal));
    return out;
  }

  // A build: the ship with the picked parts fitted.
  //   picks:   { slot key: part uuid }. A slot with no pick keeps what is fitted.
  //            A pick that does not fit its slot is ignored.
  //   options: { soldOnly, buy, distanceTo } (see slotsOf and shop), and
  //            owned: { slot key: part uuid } for picks you have already bought and fitted
  // Returns { rows, now, next, cost, cheapestCost, unpriced, shopping, priceOf, buyRule, unranked, locked, needsRefresh, staleOffers }.
  // now and next are { alpha, burst, sustained, missiles }: gun figures summed, and the damage of every missile aboard.
  function evaluate(loadout, parts, picks, options) {
    const { guns, missiles, components } = asParts(parts);
    const zero = () => ({ alpha: 0, burst: 0, sustained: 0, missiles: 0 });
    const out = { rows: [], now: zero(), next: zero(), cost: 0, cheapestCost: 0, unpriced: [], shopping: [], priceOf: {}, buyRule: 'cheapest', unranked: false, locked: 0, needsRefresh: false,
      staleOffers: guns.concat(missiles, components, asParts(parts).lasers, asParts(parts).modules, asParts(parts).heads, asParts(parts).scrapers).some((g) => g.price && !Array.isArray(g.offers)),
      shields: { stock: 0, build: 0 } };
    const found = slotsOf(loadout, parts, options);
    out.needsRefresh = found.needsRefresh;
    const add = (sum, part, payload, count) => {
      const g = part && part.gun;
      const m = part && part.missile;
      sum.alpha += count * ((g ? g.alpha : payload.alpha) || 0);
      sum.burst += count * ((g ? g.burst : payload.burst) || 0);
      sum.sustained += count * ((g ? g.sustained60 : payload.sustained) || 0);
      sum.missiles += count * ((m ? m.damage : payload.missileDamage) || 0);
    };
    const wanted = [];
    const { modules } = asParts(parts);
    const soldOnly = !options || options.soldOnly !== false;
    const moduleChoices = modules.filter((p) => !soldOnly || p.price);
    const take = (s) => {
      const picked = picks && picks[s.key];
      let choice = picked ? s.candidates.find((g) => g.uuid === picked) || null : null;
      // Already fitted. Parts that share a name (two lasers are both "Arbor MH1") are told apart by id.
      if (choice && (s.kind === 'laser' ? sameLaser(choice, s.fitted || s.item) : choice.uuid === s.item.uuid || choice.name === s.item.name)) choice = null;
      if (!s.open) out.locked += s.count;
      if (s.kind === 'laser' || s.kind === 'module' || s.kind === 'head' || s.kind === 'scraper') {
        // Mining and salvage parts have no damage figures to add up.
      } else if (MAIN_FIGURE[s.kind]) {
        // Components are not weapons. Shield health is added up on its own, for the caller to compare with the ship's figure.
        if (s.kind === 'shield') {
          out.shields.stock += s.count * ((s.fitted && s.fitted.comp && s.fitted.comp.hp) || 0);
          out.shields.build += s.count * (((choice || s.fitted) && (choice || s.fitted).comp && (choice || s.fitted).comp.hp) || 0);
        }
      } else {
        add(out.now, s.fitted, s.item, s.count);
        add(out.next, choice || s.fitted, s.item, s.count);
      }
      // A part you have confirmed as fitted is yours already: it counts in the figures but is not on the shopping list.
      const owned = !!choice && !!options && !!options.owned && options.owned[s.key] === choice.uuid;
      const row = { key: s.key, mountID: s.mountID, kind: s.kind, count: s.count, fittedName: s.item.name, fitted: s.fitted, item: s.item, slot: s.slot, open: s.open, choice, candidates: s.candidates, why: s.why, owned };
      if (s.laserKey) row.laserKey = s.laserKey;
      if (s.headKey) row.headKey = s.headKey;
      out.rows.push(row);
      if (choice && !owned) wanted.push({ gun: choice, count: s.count });
      return row;
    };
    for (const s of found.slots) {
      const row = take(s);
      if (s.kind !== 'laser') continue;
      // Module slots belong to the laser, not the ship: the count is the fitted laser's own, so it changes
      // with the laser. Slots start empty. A pick for a slot the laser does not have is simply not used.
      const head = row.choice || row.fitted;
      const slots = head && head.mining ? head.mining.slots : 0;
      for (let i = 0; i < slots; i++) {
        take({ key: s.key + '#module' + (i + 1), laserKey: s.key, mountID: s.mountID, kind: 'module', count: s.count, item: { uuid: '', name: 'Empty', empty: true }, fitted: null,
          slot: { editable: true, minSize: 1, maxSize: 1, takesGuns: false, takes: ['MiningModifier.Gun'], tags: ['miningConsumable'] }, open: true, candidates: moduleChoices, why: moduleChoices.length ? '' : 'Press Refresh.' });
      }
    }
    const bought = shop(wanted, options);
    Object.assign(out, { cost: bought.cost, cheapestCost: bought.cheapestCost, unpriced: bought.unpriced, shopping: bought.visits, priceOf: bought.priceOf, buyRule: bought.rule, unranked: bought.unranked });
    return out;
  }

  // What the fitted components add up to, stock and as built, from evaluate()'s rows.
  //   shield, cooling: every fitted part added up (Erkul shows the same totals on the M80 and the Hull C).
  //   power:           per plant, because a ship's usable power is not its plants added together.
  //   speed:           the quantum drive's speed in m/s.
  //   regen:           shield regeneration added up. Only its change is meaningful: ships do not regenerate
  //                    at the sum of their shields, so callers show the percentage, never this total.
  // Each is { stock, build }. A value is null when a fitted part's figure is unknown (never counted as zero).
  // An empty slot adds nothing.
  function componentTotals(rows) {
    const of = (kind) => list(rows).filter((row) => row.kind === kind);
    const stock = (row) => (row.item && row.item.empty ? undefined : row.fitted); // undefined: truly empty
    const build = (row) => row.choice || stock(row);
    const fig = (part, f) => (part && part.comp && part.comp[f] != null ? part.comp[f] : null);
    const sum = (kind, f, pick) => {
      const group = of(kind);
      if (!group.length) return null;
      let total = 0;
      for (const row of group) {
        const part = pick(row);
        if (part === undefined) continue;
        const v = fig(part, f);
        if (v == null) return null;
        total += v * row.count;
      }
      return total;
    };
    const top = (kind, f, pick) => {
      const group = of(kind).filter((row) => pick(row) !== undefined);
      if (!group.length) return null;
      const values = group.map((row) => fig(pick(row), f));
      return values.some((v) => v == null) ? null : Math.max(...values);
    };
    const pair = (fn, kind, f) => ({ stock: fn(kind, f, stock), build: fn(kind, f, build) });
    return { shield: pair(sum, 'shield', 'hp'), regen: pair(sum, 'shield', 'regen'), power: pair(top, 'power', 'power'), cooling: pair(sum, 'cooler', 'cooling'), speed: pair(top, 'quantum', 'speed') };
  }

  // A build for one goal: evaluate() with the goal's own picks.
  function recommend(loadout, catalogue, goalID, options) {
    const out = evaluate(loadout, catalogue, picksFor(slotsOf(loadout, catalogue, options).slots, goalID), options);
    out.goal = goalFor(goalID);
    return out;
  }

  const api = { blurb, miningTraits, miningSum, SUBJECTIVE, MAPPED, mapLoadout, mapItem, groupMounts, burstFrom, check, cheapest, offersOf, mainDamageType, gunCatalogue, missileCatalogue, slotOpen, fits, missileSlotOpen, missileFits, componentCatalogue, componentFits, COMPONENT_KINDS, MAIN_FIGURE, GOALS, slotsOf, goalChoice, alternativeFor, unusable, componentTotals, miningCatalogue, salvageCatalogue, scraperChoice, scraperFits, scraperSlotOpen, SCRAPER_ORDER, mapOres, laserFits, laserChoice, sameLaser, oreRule, LASER_ORDER, picksFor, shop, evaluate, recommend };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.HC = root.HC || {};
  root.HC.loadout = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
