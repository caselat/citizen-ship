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

// Where guns are sold: every shop offer for the size 4 and 5 guns above, and the
// starmap position of each of those places, read from the same wiki records on
// 28 Nov 2026. Location ids are the first 8 characters of the wiki's ids.
//   place: [id, name, type, system, x, y, z]
const packedPlaces = [
  ['f602528f', 'MIC-L2 Long Forest Station', 'Manmade_VisibleOnInteraction', 'stanton', 24713774898, 40912934444, -10634827],
  ['122e8057', 'New Babbage', 'LandingZone', 'stanton', 22462605975, 37186164329, 743655],
  ['de5f2d1d', 'HUR-L3 Thundering Express Station', 'Manmade_VisibleOnInteraction', 'stanton', -12844743551, -1554387, 1335043],
  ['c6535844', 'Area18', 'LandingZone', 'stanton', 18586917331, -22152033654, -262094],
  ['567f92d7', 'Orison', 'LandingZone', 'stanton', -18956880483, -2665823194, 5282237],
  ['8e83f4da', 'HUR-L5 High Course Station', 'Manmade_VisibleOnInteraction', 'stanton', 6425723013, -11128362131, -842035],
  ['468d4102', 'Levski', 'Manmade', 'nyx', -9641669472, -11490738599, -93643],
  ['a88ae72e', 'Dudley & Daughters', 'Manmade_VisibleOnInteraction', 'pyro', 23342575878, -64225960280, -10765064],
  ['07463f54', 'Checkmate', 'Manmade_VisibleOnInteraction', 'pyro', 1833362390, 10434543321, 2570931],
  ['1711f3cc', "Rod's Fuel 'N Supplies", 'Manmade_VisibleOnInteraction', 'pyro', 14664316072, 40338624604, -9518769],
  ['1c585a2e', 'Ruin Station', 'Manmade', 'pyro', -52336834869, -43917925432, -100478],
  ['5e241629', "Rat's Nest", 'Manmade_VisibleOnInteraction', 'pyro', 3732645628, -42766913618, 18513515],
  ['b6771617', 'Endgame', 'Manmade_VisibleOnInteraction', 'pyro', 48296754636, 48291979196, 2735552],
  ['82a8afd8', 'Megumi Refueling', 'Manmade_VisibleOnInteraction', 'pyro', -59145570654, 34145522707, 12705743],
  ['a8b1ec44', 'Starlight Service Station', 'Manmade_VisibleOnInteraction', 'pyro', -7756636101, -14008864143, 1357701],
  ['beaadc7f', 'Gaslight', 'Manmade_VisibleOnInteraction', 'pyro', 46494448945, -8190926213, 17665446],
  ['430316d5', 'Patch City', 'Manmade_VisibleOnInteraction', 'pyro', 11445282815, 13622341259, 2752554],
  ['28e220ba', 'Orbituary', 'Manmade', 'pyro', -8900432615, -15417844553, 226044],
  ['f1759f46', 'Lorville', 'LandingZone', 'stanton', 12850128104, -752435, 572120],
  ['5905eecd', 'CRU-L5 Beautiful Glen Station', 'Manmade_VisibleOnInteraction', 'stanton', -11785012209, 15091235756, -2796441],
  ['a66119fa', 'Pyro Gateway', 'Manmade', 'nyx', -12000044530, 20784580529, -38674],
  ['6396623a', 'Stanton Gateway', 'Manmade', 'nyx', -13499931610, -23382701964, -36662],
  ['a1b8a311', 'Stanton Gateway', 'Manmade', 'pyro', -37609223453, 37435743642, 6728],
  ['2cc61d92', 'Nyx Gateway', 'Manmade', 'pyro', 32993982419, -38151730073, 6728],
  ['45d2d370', 'Seraphim Station', 'Manmade', 'stanton', -18956299902, -2666344207, 5565883],
  ['81e3150a', 'HUR-L2 Faithful Dream Station', 'Manmade_VisibleOnInteraction', 'stanton', 14139635583, -1967278, -527794],
  ['164ca676', 'Baijini Point', 'Manmade', 'stanton', 18586892779, -22152238268, -359509],
  ['137c093d', 'ARC-L5 Yellow Core Station', 'Manmade_VisibleOnInteraction', 'stanton', -9895751577, -27175156672, 882465],
  ['2800c56f', 'MIC-L3 Endless Odyssey Station', 'Manmade_VisibleOnInteraction', 'stanton', -22452218252, -37179923023, -10590411],
  ['a3a7fa73', 'Terra Gateway', 'Manmade', 'stanton', 51118210045, -5270029474, -4339552359],
  ['59b22155', 'Pyro Gateway', 'Manmade', 'stanton', 3310495680, -27979395048, -2676322341],
  ['6e99473c', 'HUR-L4 Melodic Fields Station', 'Manmade_VisibleOnInteraction', 'stanton', 6427627577, 11124766832, 666284],
  ['e1501a68', 'Nyx Gateway', 'Manmade', 'stanton', -62284323874, 23467575726, 20198379369],
  ['45b909df', 'ARC-L2 Lively Pathway Station', 'Manmade_VisibleOnInteraction', 'stanton', 20451005908, -24368053521, -293845],
  ['3a43118d', 'ARC-L3 Modern Express Station', 'Manmade_VisibleOnInteraction', 'stanton', -25045525487, 14463255233, -1892763],
  ['8cda0b9b', 'Grim HEX', 'Manmade', 'stanton', -19023485458, -2613612587, -2042],
  // The four jump points, each beside its gateway station.
  ['63105afc', 'Nyx - Pyro Jump Point', 'Anomaly', 'nyx', -12000043845, 20784584131, 0],
  ['80bac534', 'Pyro - Nyx Jump Point', 'Anomaly', 'pyro', 32994001581, -38151692231, 0],
  ['5de4be76', 'Pyro-Stanton Jump Point', 'Anomaly', 'pyro', -37609204291, 37435781484, 0],
  ['f497eb74', 'Stanton-Pyro Jump Point', 'Anomaly', 'stanton', 3310491640, -27979408221, -2676285679],
];
const LOCATIONS = packedPlaces.map(([id, name, type, system, x, y, z]) => ({ id, name, type, system, parentID: null, x, y, z }));
// The wiki lists two jump connections: Nyx to Pyro and Pyro to Stanton.
const JUMPS = [
  { entryID: '63105afc', exitID: '80bac534', entrySystem: 'nyx', exitSystem: 'pyro', sizeClass: '' },
  { entryID: '5de4be76', exitID: 'f497eb74', entrySystem: 'pyro', exitSystem: 'stanton', sizeClass: '' },
];
//   terminal: [shop name, place id]
const terminals = [["Ship Weapons - Crusader Showroom - Orison","567f92d7"],["Ship Weapons - HUR-L5","8e83f4da"],["CenterMass - IO North Tower - Area 18","c6535844"],["Teach's Item Shop - Levski","468d4102"],["Ship Parts - Dudley & Daughters","a88ae72e"],["Ship Parts - Checkmate","07463f54"],["Ship Parts - Rod's Fuel 'N Supplies","1711f3cc"],["Ship Parts - Ruin Station","1c585a2e"],["Ship Parts - Rat's Nest","5e241629"],["Ship Parts - Endgame","b6771617"],["Ship Parts - Megumi Refueling","82a8afd8"],["Ship Parts - Starlight Service","a8b1ec44"],["Ship Parts - Gaslight","beaadc7f"],["Ship Parts - Patch City","430316d5"],["Ship Parts - Orbituary","28e220ba"],["Hurston Dynamics Showcase - Lorville","f1759f46"],["Ship Weapons - CRU-L5","5905eecd"],["Ship Weapons - MIC-L2","f602528f"],["CenterMass - New Babbage","122e8057"],["Ship Weapons - HUR-L3","de5f2d1d"],["Ship Weapons - Pyro Gateway (Nyx)","a66119fa"],["Ship Weapons - Stanton Gateway (Nyx)","6396623a"],["Ship Weapons - Stanton Gateway (Pyro)","a1b8a311"],["Ship Weapons - Nyx Gateway (Pyro)","2cc61d92"],["Ship Weapons - HUR-L2","81e3150a"],["Ship Weapons - ARC-L5","137c093d"],["Ship Weapons - MIC-L3","2800c56f"],["Ship Weapons - Terra Gateway (Stanton)","a3a7fa73"],["Ship Weapons - Pyro Gateway (Stanton)","59b22155"],["Ship Weapons - Nyx Gateway (Stanton)","e1501a68"],["Ship Weapons - ARC-L2","45b909df"],["Ship Weapons - ARC-L3","3a43118d"],["Ship Weapons - Seraphim","45d2d370"],["Ship Weapons - Baijini Point","164ca676"],["Ship Weapons - HUR-L4","6e99473c"]];
//   gun name: [[terminal index, price], ...]
const packedOffers = {"AD4B Ballistic Gatling":[[0,54105],[1,54105],[2,54105]],"AD5B Ballistic Gatling":[[0,121735],[2,121735]],"Attrition-4 Repeater":[[3,122805],[4,122805],[5,122805],[6,122805],[7,122805],[8,122805],[9,122805],[10,122805],[11,122805],[12,122805],[13,122805],[14,122805],[15,116665]],"Attrition-5 Repeater":[[15,262495]],"C-788 Cannon":[[16,135265],[17,135265],[18,140876],[19,135265],[2,135265]],"CF-447 Rhino Repeater":[[20,96110],[21,96110],[22,96110],[23,96110],[24,96110],[25,96110],[26,96110],[17,96110],[18,81694],[27,96110],[28,91305],[19,96110],[29,96110],[30,96110],[31,96110]],"CF-557 Galdereen Repeater":[[18,183809],[2,183809]],"Deadbolt IV Cannon":[[18,128145],[0,128145]],"Deadbolt V Cannon":[[18,288325],[0,288325]],"Lightstrike IV Cannon":[[18,160180],[0,160180]],"Lightstrike V Cannon":[[18,360405],[0,360405]],"M6A Cannon":[[20,169080],[21,169080],[22,169080],[23,169080],[24,169080],[25,169080],[26,169080],[18,176093],[27,169080],[28,160626],[0,169080],[29,169080],[30,169080],[31,169080],[2,176093]],"M7A Cannon":[[20,380430],[21,380430],[22,380430],[23,380430],[24,380430],[25,380430],[26,380430],[18,396209],[27,380430],[28,361409],[0,380430],[29,380430],[30,380430],[31,380430],[2,396209]],"Omnisky XII Cannon":[[32,169080],[33,169080],[18,176093],[0,169080],[34,169080],[1,169080],[2,176093]],"Omnisky XV Cannon":[[17,380430],[18,380430],[0,380430],[19,380430],[2,380430]],"Revenant Gatling":[[32,56955],[33,56955],[17,56955],[0,56955],[19,56955],[34,56955]]};
const placeByID = new Map(LOCATIONS.map((l) => [l.id, l]));
// Every size 1 and size 3 missile in the wiki's list (the M80's two rack sizes), with every shop offer.
//   missile: [id, name, size, maker, damage, homes on, lock time, lock range min, lock range max, speed, [[terminal index, price], ...]]
const missileTerminals = [["Ship Weapons - Seraphim","45d2d370"],["Ship Weapons - Baijini Point","164ca676"],["CenterMass - New Babbage","122e8057"],["Ship Weapons - Crusader Showroom - Orison","567f92d7"],["Ship Weapons - HUR-L4","6e99473c"],["Dumper's Depot - GrimHEX","8cda0b9b"],["CenterMass - IO North Tower - Area 18","c6535844"],["Ship Weapons - MIC-L2","f602528f"],["Ship Weapons - HUR-L3","de5f2d1d"],["Ship Weapons - Pyro Gateway (Nyx)","a66119fa"],["Ship Weapons - Stanton Gateway (Pyro)","a1b8a311"],["Ship Weapons - Nyx Gateway (Pyro)","2cc61d92"],["Ship Weapons - ARC-L5","137c093d"],["Ship Weapons - MIC-L3","2800c56f"],["Ship Weapons - Terra Gateway (Stanton)","a3a7fa73"],["Ship Weapons - Pyro Gateway (Stanton)","59b22155"],["Ship Weapons - Nyx Gateway (Stanton)","e1501a68"],["Ship Weapons - ARC-L2","45b909df"],["Ship Weapons - ARC-L3","3a43118d"],["Ship Weapons - CRU-L5","5905eecd"],["Ship Weapons - HUR-L5","8e83f4da"],["Ship Weapons - Stanton Gateway (Nyx)","6396623a"],["Ship Weapons - HUR-L2","81e3150a"]];
const packedMissiles = [
  ['dee6efca', 'Arrester III Missile', 3, 'FireStorm Kinetics', 3200, 'CrossSection', 1, 1900, 25000, 857.5, [[0,550],[1,550],[2,678],[3,678],[4,550],[5,613],[6,678]]],
  ['082c2ffb', "'Arrow' I Missile", 1, 'Vanduul Clans', 600, 'Infrared', 0.5, 1700, 10000, 1372, [[7,240],[8,240],[5,240]]],
  ['d4408421', "'Chaos' III Missile", 3, 'Vanduul Clans', 2500, 'Infrared', 1, 1900, 25000, 857.5, [[7,735],[2,735],[3,735],[8,735],[6,735]]],
  ['37a5512d', 'Marksman I Missile', 1, 'Behring Applied Technology', 650, 'Infrared', 0.5, 1700, 10000, 1372, [[9,200],[10,200],[11,200],[12,200],[13,200],[2,209],[14,200],[15,190],[3,209],[16,200],[17,200],[18,200],[6,209]]],
  ['1fcc8a40-af4a-4446-8a7a-354d9244b5d1', 'Pioneer I Missile', 1, 'Behring Applied Technology', 750, 'Electromagnetic', 0.9, 1700, 10000, 1372, [[2,2672],[3,2627],[6,2672]]],
  ['b86bd2f2', 'Spark I Missile', 1, 'FireStorm Kinetics', 800, 'CrossSection', 0.4, 1700, 10000, 1372, [[19,180],[20,180],[5,201]]],
  ['7561e67e', 'TaskForce I Missile', 1, 'Thermyte Concern', 700, 'Electromagnetic', 0.1, 1700, 10000, 1372, [[9,200],[21,200],[10,200],[11,200],[22,200],[12,200],[13,200],[2,254],[14,200],[15,190],[3,254],[16,200],[17,200],[18,200],[6,254]]],
  ['9a741b0a-200d-4f1a-92a8-f917510804e1', 'Thunderbolt III Missile', 3, 'FireStorm Kinetics', 2900, 'Electromagnetic', 1, 1900, 25000, 857.5, [[9,550],[21,550],[10,550],[11,550],[22,550],[12,550],[13,550],[2,678],[14,550],[15,523],[3,678],[16,550],[17,550],[5,613],[18,550],[6,678]]],
  ['e5aa84b6', 'Viper III Missile', 3, 'Nova Pyrotechnica', 2650, 'Infrared', 1, 1900, 25000, 857.5, [[19,550],[5,621]]],
];
const offersFrom = (table, list) => list.map(([t, price]) => {
  const at = placeByID.get(table[t][1]);
  return { price, shop: table[t][0], place: at.name, placeID: at.id, system: at.system.replace(/^./, (c) => c.toUpperCase()) };
}).sort((a, b) => a.price - b.price);
const MISSILES = packedMissiles.map(([uuid, name, size, maker, damage, signal, lockTime, lockRangeMin, lockRangeMax, speed, offerList]) => {
  const offers = offersFrom(missileTerminals, offerList);
  return { uuid, name, maker, kind: 'Missile', kindFull: 'Missile.Missile', size, grade: 'A', description: '', version: '4.10.3-LIVE.13165946', tags: [], baseVariant: true, gun: null,
    price: { price: offers[0].price, shop: offers[0].shop, place: offers[0].place, shops: offers.length }, offers,
    missile: { damage, damageType: 'physical', signal, lockTime, lockRangeMin, lockRangeMax, speed } };
});

for (const g of GUNS) {
  g.offers = (packedOffers[g.name] || []).map(([t, price]) => {
    const at = placeByID.get(terminals[t][1]);
    return { price, shop: terminals[t][0], place: at.name, placeID: at.id, system: at.system.replace(/^./, (c) => c.toUpperCase()) };
  }).sort((a, b) => a.price - b.price);
}

function unpack(p) {
  // Slots as the live port records gave them for these two ships: every gun
  // slot is editable, untagged and exactly the gun's size.
  const payload = (index) => {
    const [name, kind, size, alpha, burst, sustained, missileDamage] = p.payload[index];
    const slot = { editable: true, minSize: size, maxSize: size, takesGuns: kind === 'WeaponGun.Gun', takes: [kind], tags: [] };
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

module.exports = { M80: unpack(packed.M80), Avenger: unpack(packed.Avenger), GUNS, MISSILES, LOCATIONS, JUMPS };
