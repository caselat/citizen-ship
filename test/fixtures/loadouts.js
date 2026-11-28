// Two real loadouts, as mapped by src/core/loadout.js from live records of
// api.star-citizen.wiki on 28 Nov 2026 (game data 4.10.3-LIVE.13165946).
// Figures are the wiki's. Credit: api.star-citizen.wiki. Item descriptions are left out.
//
// Stored compactly and unpacked below into the shape the app keeps:
//   mounts:  [id, hardpoint, minSize, maxSize, mountType, operators, alpha, burst, sustained, missileDamage, item index, item count]
//   payload: [name, kind, size, alpha, burst, sustained, missileDamage]        (one per item id)
//   items:   [name, maker, kind, size, grade, price, gun, missile]            (one per item id)
'use strict';

const packed = {
  M80: {
    shipName: 'M80', version: '4.10.3-LIVE.13165946',
    totals: { pilot: { alpha: 327.2, burst: 4090.6, sustained: 2068.6 }, turret: null, missileDamage: 23600, missileCount: 20 },
    shield: { hp: 20000, regen: 3800, faceType: 'Bubble' },
    ids: ['ecac1df2-4f6f-49df-9cce-f188d118a789', '9a741b0a-200d-4f1a-92a8-f917510804e1', '4170fcb0-0cef-4228-a3d5-7efc41ba4ea3', '1fcc8a40-af4a-4446-8a7a-354d9244b5d1'],
    mounts: [
      ['loadout.2', 'hardpoint_weapon_rearright', 4, 4, 'Gimbal', 'Pilot', 65.4, 817.9, 414.5, null, 0, 1],
      ['loadout.5', 'hardpoint_weapon_rearleft', 4, 4, 'Gimbal', 'Pilot', 65.4, 817.9, 414.5, null, 0, 1],
      ['loadout.9', 'hardpoint_missile_rack_right', 4, 4, 'Rack', 'Pilot', null, null, null, 5800, 1, 2],
      ['loadout.11', 'hardpoint_missile_rack_left', 4, 4, 'Rack', 'Pilot', null, null, null, 5800, 1, 2],
      ['loadout.16', 'hardpoint_weapon_frontright', 5, 5, 'Gimbal', 'Pilot', 98.2, 1227.4, 619.8, null, 2, 1],
      ['loadout.17', 'hardpoint_weapon_frontleft', 5, 5, 'Gimbal', 'Pilot', 98.2, 1227.4, 619.8, null, 2, 1],
      ['loadout.40', 'hardpoint_missile_rack_small_right', 4, 4, 'Rack', 'Pilot', null, null, null, 6000, 3, 8],
      ['loadout.41', 'hardpoint_missile_rack_small_left', 4, 4, 'Rack', 'Pilot', null, null, null, 6000, 3, 8],
    ],
    payload: [
      ['CF-447 Rhino Repeater', 'WeaponGun.Gun', 4, 65.4, 817.9, 414.5, null],
      ['Thunderbolt III Missile', 'Missile.Missile', 3, null, null, null, 2900],
      ['CF-557 Galdereen Repeater', 'WeaponGun.Gun', 5, 98.2, 1227.4, 619.8, null],
      ['Pioneer I Missile', 'Missile.Missile', 1, null, null, null, 750],
    ],
    items: [
      ['CF-447 Rhino Repeater', 'Klaus & Werner', 'WeaponGun', 4, 'A', { price: 81694, shop: 'CenterMass - New Babbage', place: 'New Babbage', shops: 15 },
        { typeLabel: 'Laser Repeater', damageType: 'energy', alpha: 65.4, burst: 817.9, sustained60: 414.5, rpm: 750, range: 2246, speed: 1440, rounds: null, capacitor: { shots: 75, refillPerSecond: 15 } }, null],
      ['Thunderbolt III Missile', 'FireStorm Kinetics', 'Missile', 3, 'A', { price: 523, shop: 'Ship Weapons - Pyro Gateway (Stanton)', place: 'Pyro Gateway', shops: 16 },
        null, { damage: 2900, damageType: 'physical', signal: 'Electromagnetic', lockTime: 1, lockRangeMin: 1900, lockRangeMax: 25000, speed: 857.5 }],
      ['CF-557 Galdereen Repeater', 'Klaus & Werner', 'WeaponGun', 5, 'A', { price: 183809, shop: 'CenterMass - New Babbage', place: 'New Babbage', shops: 2 },
        { typeLabel: 'Laser Repeater', damageType: 'energy', alpha: 98.2, burst: 1227.4, sustained60: 619.8, rpm: 750, range: 3197, speed: 1390, rounds: null, capacitor: { shots: 75, refillPerSecond: 15 } }, null],
      ['Pioneer I Missile', 'Behring Applied Technology', 'Missile', 1, 'A', { price: 2627, shop: 'Ship Weapons - Crusader Showroom - Orison', place: 'Orison', shops: 3 },
        null, { damage: 750, damageType: 'physical', signal: 'Electromagnetic', lockTime: 0.9, lockRangeMin: 1700, lockRangeMax: 10000, speed: 1372 }],
    ],
  },
  Avenger: {
    shipName: 'Avenger Stalker', version: '4.10.3-LIVE.13165946',
    totals: { pilot: { alpha: 500.7, burst: 2359.6, sustained: 1455.5 }, turret: null, missileDamage: 6280, missileCount: 4 },
    shield: { hp: 4488, regen: 852, faceType: 'Bubble' },
    ids: ['df89e9ca-8a11-477c-8abd-f4837a277dbe', 'd358cf84-9c78-4929-a2ad-b9caade81962', '4317f2fc-4044-454e-8400-25c2e3c65136', '95c85f25-ccd9-402e-b02a-522f5a97a654'],
    mounts: [
      ['loadout.12', 'hardpoint_weapon_class2_nose', 4, 4, 'Gimbal', 'Pilot', 63.3, 1266, 874.9, null, 0, 1],
      ['loadout.26', 'hardpoint_weapon_missilerack_right_wing', 3, 3, 'Rack', 'Pilot', null, null, null, 2880, 1, 2],
      ['loadout.27', 'hardpoint_weapon_missilerack_left_wing', 3, 3, 'Rack', 'Pilot', null, null, null, 3400, 2, 2],
      ['loadout.58', 'hardpoint_weapon_gun_class1_right_wing', 3, 3, 'Gimbal', 'Pilot', 218.7, 546.8, 290.3, null, 3, 1],
      ['loadout.59', 'hardpoint_weapon_gun_class1_left_wing', 3, 3, 'Gimbal', 'Pilot', 218.7, 546.8, 290.3, null, 3, 1],
    ],
    payload: [
      ['Revenant Gatling', 'WeaponGun.Gun', 4, 63.3, 1266, 874.9, null],
      ['Ignite II Missile', 'Missile.Missile', 2, null, null, null, 1440],
      ['Tempest II Missile', 'Missile.Missile', 2, null, null, null, 1700],
      ['Omnisky IX Cannon', 'WeaponGun.Gun', 3, 218.7, 546.8, 290.3, null],
    ],
    items: [
      ['Revenant Gatling', 'Apocalypse Arms', 'WeaponGun', 4, 'A', { price: 56955, shop: 'Ship Weapons - Seraphim', place: 'Seraphim Station', shops: 6 },
        { typeLabel: 'Ballistic Gatling', damageType: 'physical', alpha: 63.3, burst: 1266, sustained60: 874.9, rpm: 1200, range: 2799, speed: 1296, rounds: 3660, capacitor: null }, null],
      ['Ignite II Missile', 'FireStorm Kinetics', 'Missile', 2, 'A', { price: 315, shop: 'Ship Weapons - MIC-L2', place: 'MIC-L2 Long Forest Station', shops: 4 },
        null, { damage: 1440, damageType: 'physical', signal: 'Infrared', lockTime: 0.3, lockRangeMin: 1800, lockRangeMax: 10000, speed: 1029 }],
      ['Tempest II Missile', 'FireStorm Kinetics', 'Missile', 2, 'A', { price: 315, shop: 'Ship Weapons - CRU-L5', place: 'CRU-L5 Beautiful Glen Station', shops: 4 },
        null, { damage: 1700, damageType: 'physical', signal: 'CrossSection', lockTime: 0.1, lockRangeMin: 1800, lockRangeMax: 10000, speed: 1029 }],
      ['Omnisky IX Cannon', 'Amon & Reese Co.', 'WeaponGun', 3, 'A', { price: 75145, shop: "Teach's Item Shop - Levski", place: 'Levski', shops: 18 },
        { typeLabel: 'Laser Cannon', damageType: 'energy', alpha: 218.7, burst: 546.8, sustained60: 290.3, rpm: 150, range: 2404, speed: 1184, rounds: null, capacitor: { shots: 25, refillPerSecond: 3 } }, null],
    ],
  },
};

// Every untagged size 4 and size 5 ship gun with damage figures, from
// GET /api/items?filter[classification]=Ship.Weapon.Gun on the same day, as mapped by gunCatalogue().
//   [uuid (shortened), name, size, maker, type, damage type, per shot, burst, sustained, shots a minute, range, shot speed, rounds, [charge shots, refill], [price, shop, place, shops]]
const packedGuns = [
  ['2e0a3446', 'Absolution Distortion Scattergun', 5, 'Preacher Armament', 'Distortion Scattergun', 'distortion', 720, 720, 671.6, 60, 1501, 750.6, null, [75, 15], null],
  ['e4afc8b4', 'AD4B Ballistic Gatling', 4, 'Behring Applied Technology', 'Ballistic Gatling', 'physical', 84.4, 1266, 1082.1, 900, 2799, 1296, 5220, null, [54105, 'Ship Weapons - Crusader Showroom - Orison', 'Orison', 3]],
  ['f52975b5', 'AD5B Ballistic Gatling', 5, 'Behring Applied Technology', 'Ballistic Gatling', 'physical', 102.5, 1537.5, 1273.8, 900, 4003, 1251, 5004, null, [121735, 'Ship Weapons - Crusader Showroom - Orison', 'Orison', 2]],
  ['8d868b78', 'Attrition-4 Repeater', 4, 'Hurston Dynamics', 'Laser Repeater', 'energy', 100, 583.3, 402.8, 350, 2246, 1440, null, [75, 15], [116665, 'Hurston Dynamics Showcase - Lorville', 'Lorville', 13]],
  ['2c9b3880', 'Attrition-5 Repeater', 5, 'Hurston Dynamics', 'Laser Repeater', 'energy', 150, 875, 602.9, 350, 3197, 1390, null, [75, 15], [262495, 'Hurston Dynamics Showcase - Lorville', 'Lorville', 1]],
  ['353a4aae', 'Breakneck S4 Gatling', 4, "Grey's Market", 'Ballistic Gatling', 'physical', 52, 953.3, 615.1, 1100, 2799, 1296, 10500, null, null],
  ['6635dc5f', 'C-788 Cannon', 4, 'Behring Applied Technology', 'Ballistic Cannon', 'physical', 975, 812.5, 567.4, 50, 3502, 1152, 270, null, [135265, 'Ship Weapons - CRU-L5', 'CRU-L5 Beautiful Glen Station', 5]],
  ['ecac1df2-4f6f-49df-9cce-f188d118a789', 'CF-447 Rhino Repeater', 4, 'Klaus & Werner', 'Laser Repeater', 'energy', 65.4, 817.9, 414.5, 750, 2246, 1440, null, [75, 15], [81694, 'CenterMass - New Babbage', 'New Babbage', 15]],
  ['4170fcb0-0cef-4228-a3d5-7efc41ba4ea3', 'CF-557 Galdereen Repeater', 5, 'Klaus & Werner', 'Laser Repeater', 'energy', 98.2, 1227.4, 619.8, 750, 3197, 1390, null, [75, 15], [183809, 'CenterMass - New Babbage', 'New Babbage', 2]],
  ['45a6750e', 'Deadbolt IV Cannon', 4, 'Esperia', 'Ballistic Cannon', 'physical', 610, 1016.7, 763.3, 100, 3502, 1152, 381, null, [128145, 'CenterMass - New Babbage', 'New Babbage', 2]],
  ['76775574', 'Deadbolt V Cannon', 5, 'Esperia', 'Ballistic Cannon', 'physical', 950, 1583.3, 1165.1, 100, 5004, 1112, 369, null, [288325, 'CenterMass - New Babbage', 'New Babbage', 2]],
  ['060aac99', 'Lightstrike IV Cannon', 4, 'Esperia', 'Laser Cannon', 'energy', 166.2, 692.6, 264.1, 250, 2799, 1152, null, [25, 3], [160180, 'CenterMass - New Babbage', 'New Babbage', 2]],
  ['5eef2a62', 'Lightstrike V Cannon', 5, 'Esperia', 'Laser Cannon', 'energy', 248.7, 1036.1, 393.4, 250, 4003, 1112, null, [25, 3], [360405, 'CenterMass - New Babbage', 'New Babbage', 2]],
  ['52c1793e', 'M6A Cannon', 4, 'Behring Applied Technology', 'Laser Cannon', 'energy', 615.3, 1025.5, 621.9, 100, 2799, 1152, null, [25, 3], [160626, 'Ship Weapons - Pyro Gateway (Stanton)', 'Pyro Gateway', 15]],
  ['b94c54b2', 'M7A Cannon', 5, 'Behring Applied Technology', 'Laser Cannon', 'energy', 921.8, 1536.3, 929.1, 100, 4003, 1112, null, [25, 3], [361409, 'Ship Weapons - Pyro Gateway (Stanton)', 'Pyro Gateway', 15]],
  ['cf57c4df', 'Omnisky XII Cannon', 4, 'Amon & Reese Co.', 'Laser Cannon', 'energy', 327.9, 819.7, 435.2, 150, 2799, 1152, null, [25, 3], [169080, 'Ship Weapons - Seraphim', 'Seraphim Station', 7]],
  ['c778d7c0', 'Omnisky XV Cannon', 5, 'Amon & Reese Co.', 'Laser Cannon', 'energy', 492.2, 1230.4, 653.3, 150, 4003, 1112, null, [25, 3], [380430, 'Ship Weapons - MIC-L2', 'MIC-L2 Long Forest Station', 5]],
  ['df89e9ca-8a11-477c-8abd-f4837a277dbe', 'Revenant Gatling', 4, 'Apocalypse Arms', 'Ballistic Gatling', 'physical', 63.3, 1266, 874.9, 1200, 2799, 1296, 3660, null, [56955, 'Ship Weapons - Seraphim', 'Seraphim Station', 6]],
  ['76706adf', 'Salvation Distortion Scattergun', 4, 'Preacher Armament', 'Distortion Scattergun', 'distortion', 480, 480, 447.9, 60, 1050, 777.6, null, [75, 15], null],
  ['60c7754c', 'Slayer Cannon', 5, 'Roberts Space Industries', 'Ballistic Cannon', 'physical', 18500, 3700, 5, 12, 5004, 1112, 309, null, null],
];
const GUNS = packedGuns.map(([uuid, name, size, maker, typeLabel, damageType, alpha, burst, sustained60, rpm, range, speed, rounds, cap, price]) => ({
  uuid, name, maker, kind: 'WeaponGun', size, grade: 'A', description: '', version: '4.10.3-LIVE.13165946', tags: [], baseVariant: true, missile: null,
  price: price ? { price: price[0], shop: price[1], place: price[2], shops: price[3] } : null,
  gun: { typeLabel, damageType, alpha, burst, sustained60, rpm, range, speed, rounds, capacitor: cap ? { shots: cap[0], refillPerSecond: cap[1] } : null },
}));

function unpack(p) {
  // Slots as the live port records gave them for these two ships: every gun
  // slot is editable, untagged and exactly the gun's size.
  const payload = (index) => {
    const [name, kind, size, alpha, burst, sustained, missileDamage] = p.payload[index];
    const slot = { editable: true, minSize: size, maxSize: size, takesGuns: kind === 'WeaponGun.Gun', tags: [] };
    return { slot, uuid: p.ids[index], name, kind, size, alpha, burst, sustained, missileDamage };
  };
  const items = {};
  p.items.forEach(([name, maker, kind, size, grade, price, gun, missile], i) => {
    items[p.ids[i]] = { uuid: p.ids[i], name, maker, kind, size, grade, description: '', version: p.version, price, tags: [], baseVariant: true, gun, missile };
  });
  return {
    known: true, shipName: p.shipName, version: p.version, totals: p.totals, shield: p.shield, itemIDs: p.ids.slice(), items,
    mounts: p.mounts.map(([id, hardpoint, minSize, maxSize, mountType, operators, alpha, burst, sustained, missileDamage, index, count]) => ({
      id, hardpoint, minSize, maxSize, mountType, occupied: true, operators: operators ? operators.split('/') : [], alpha, burst, sustained, missileDamage,
      items: Array.from({ length: count }, () => payload(index)),
    })),
  };
}

module.exports = { M80: unpack(packed.M80), Avenger: unpack(packed.Avenger), GUNS };
