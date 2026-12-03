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
  ['59485d8c', 'ARC-L1 Wide Forest Station', 'Manmade_VisibleOnInteraction', 'stanton', 16729220035, -19942048186, 2239765],
  ['75e777cf', 'CRU-L1 Ambitious Dream Station', 'Manmade_VisibleOnInteraction', 'stanton', -17068753721, -2399482273, -20044],
  ['8f23301d', 'CRU-L4 Shallow Fields Station', 'Manmade_VisibleOnInteraction', 'stanton', -7173768307, -17750056492, -2174784],
  ['ab29f65e', 'Everus Harbor', 'Manmade', 'stanton', 12849949351, -903464, 496489],
  ['233238ee', 'Port Tressler', 'Manmade', 'stanton', 22462646724, 37186290818, 808832],
  ['ffab0e7d', 'Fallow Field', 'Outpost', 'pyro', 42614520335, -7273203701, 262250],
  ['15f00205', 'Sunset Mesa', 'Outpost', 'pyro', 9198790736, 5310483748, -269591],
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

// Every size 2 shield, power plant, cooler and quantum drive in the wiki's lists (the M80's component size),
// read on 28 Nov 2026. Figures are the wiki's. To keep this file short, only the cheapest shop offer is kept for
// each part. The M80's stock parts and the recommended part of each kind (Lorica, SolarFlare, IceDive, SunFire) carry every offer.
//   part: [id, name, maker, grade, class, figures, shops listed, [[terminal index, price], ...]]
//   figures: shield [health, regeneration], power [power], cooler [cooling], quantum [speed m/s, spool s, cooldown s, fuel, seconds per 10 Gm]
const componentTerminals = [["Platinum Bay - CRU-L1","75e777cf"],["Platinum Bay - CRU-L5","5905eecd"],["Dumper's Depot - Area 18","c6535844"],["Omega Pro - New Babbage","122e8057"],["Platinum Bay - Stanton Gateway (Nyx)","6396623a"],["Teach's Item Shop - Levski","468d4102"],["Shop Terminal - Fallow Field","ffab0e7d"],["Cousin Crow's - Providence Platform - Orison","567f92d7"],["Platinum Bay - Pyro Gateway (Nyx)","a66119fa"],["Platinum Bay - Everus Harbor","ab29f65e"],["Platinum Bay - HUR-L3","de5f2d1d"],["Dumper's Depot - GrimHEX","8cda0b9b"],["Platinum Bay - ARC-L1","59485d8c"],["Platinum Bay - CRU-L4","8f23301d"],["Platinum Bay - Baijini Point","164ca676"],["Platinum Bay - Port Tressler","233238ee"],["Platinum Bay - HUR-L5","8e83f4da"],["Shop Terminal - Sunset Mesa","15f00205"],["Ship Parts - Dudley & Daughters","a88ae72e"],["Ship Parts - Checkmate","07463f54"],["Ship Parts - Rod's Fuel 'N Supplies","1711f3cc"],["Ship Parts - Ruin Station","1c585a2e"],["Ship Parts - Rat's Nest","5e241629"],["Ship Parts - Endgame","b6771617"],["Ship Parts - Megumi Refueling","82a8afd8"],["Ship Parts - Starlight Service","a8b1ec44"],["Ship Parts - Gaslight","beaadc7f"],["Ship Parts - Patch City","430316d5"],["Ship Parts - Orbituary","28e220ba"],["Platinum Bay - Stanton Gateway (Pyro)","a1b8a311"],["Platinum Bay - Nyx Gateway (Pyro)","2cc61d92"],["Platinum Bay - HUR-L2","81e3150a"],["Platinum Bay - Nyx Gateway (Stanton)","e1501a68"],["Platinum Bay - Terra Gateway (Stanton)","a3a7fa73"],["Platinum Bay - Pyro Gateway (Stanton)","59b22155"]];
const packedComponents = {"shield":[["8c2b0c60","5MA 'Chimalli'","Behring Applied Technology","C","Civilian",[10000,1900],3,[[0,29992],[1,30000],[2,30000]]],["39424912","6MA 'Kozane'","Behring Applied Technology","B","Civilian",[10000,2000],4,[[3,60000]]],["fb145cc4","7MA 'Lorica'","Behring Applied Technology","A","Civilian",[10000,2200],10,[[4,120000],[8,120000],[29,120000],[30,120000],[31,120000],[32,120000],[3,120000],[33,120000],[34,120000],[7,120000]]],["7ff2c313","Armada","Basilisk","D","Industrial",[7200,1296],4,[[1,49500]]],["37ae6971","Aspis","Basilisk","C","Industrial",[7200,1368],14,[[5,99000]]],["e2dc5036","Bamoty","Yorm","D","Competition",[6400,1152],3,[[1,45000]]],["cd1ed528","BLOC","Seal Corporation","B","Civilian",[7200,1440],4,[[3,60000]]],["a7dd60d3","Citadel","Basilisk","B","Industrial",[7200,1440],3,[[3,198000]]],["b14fb966","CoverAll","Gorgon Defender Industries","B","Military",[10560,2112],0,[]],["be9729fb","FR-76","Gorgon Defender Industries","A","Military",[10560,2323],0,[]],["924e275a","FullStop","Gorgon Defender Industries","C","Military",[10560,2006],0,[]],["78f47f2b","Haltur","Yorm","B","Competition",[6400,1280],2,[[6,221794]]],["5f3fced2","Obscura","Ascension Astro","C","Stealth",[7480,1421],1,[[7,126000]]],["a4ce7916","Rampart","Basilisk","A","Industrial",[7200,1584],11,[[8,396000]]],["0d335e5f","RPEL","Seal Corporation","D","Civilian",[7200,1296],4,[[9,14250]]],["c8b42a1b","SecureShield","Gorgon Defender Industries","D","Military",[10560,1901],0,[]],["d8c15fce","Sheut","Ascension Astro","B","Stealth",[7480,1496],0,[]],["b097ed3e","Shroud","Ascension Astro","D","Stealth",[7480,1346],13,[[5,63000]]],["86bfeaef","STOP","Seal Corporation","C","Civilian",[7200,1368],14,[[10,30000]]],["39e7e5bf","Sukoran","Banu Souli","C","Military",[7680,1459],0,[]],["33c31f29","Trenta","Yorm","C","Competition",[6400,1216],1,[[11,90000]]],["6bec0a0a","Umbra","Ascension Astro","A","Stealth",[7480,1646],0,[]]],"power":[["22ca3ca2","Bolide","Aegis Dynamics","B","Military",[20],0,[]],["aff1d3cf","Cirrus","Tyler Design & Tech","C","Stealth",[17],2,[[11,169400]]],["fda65886","DayBreak","Sakura Sun","C","Civilian",[18],3,[[12,44000],[2,44000],[11,60277]]],["be3eb52b","Diligence","Juno Starwerk","C","Industrial",[19],1,[[2,118800]]],["277e2f9c","Eclipse","Tyler Design & Tech","A","Stealth",[18],0,[]],["d49cced4","ExoGen","Amon & Reese Co.","D","Military",[20],0,[]],["dabd2d8d","FullForce","Lightning Power Ltd.","C","Civilian",[18],1,[[2,44000]]],["7efda460","GammaMax","Tyler Design & Tech","B","Stealth",[17],0,[]],["2a02027b","Genoa","Juno Starwerk","A","Industrial",[20],2,[[9,451440],[3,475200]]],["c764fc13","Helios IP-20","Roberts Space Industries","A","Industrial",[21],0,[]],["4f9781e1","IonSurge","Lightning Power Ltd.","B","Civilian",[18],6,[[0,88000]]],["f1763688","JS-400","Amon & Reese Co.","A","Military",[21],0,[]],["313907ec","Lotus","Sakura Sun","A","Civilian",[19],10,[[8,176000]]],["78e0c040","LuxCore","ACOM","A","Competition",[20],0,[]],["662e4a88","Maelstrom","Aegis Dynamics","C","Military",[20],0,[]],["18d542ac","QuadraCell MT","Aegis Dynamics","A","Military",[21],0,[]],["64844114","Radiance","Sakura Sun","B","Civilian",[18],0,[]],["bd423b9c","Sedulity","Juno Starwerk","B","Industrial",[19],2,[[0,237600]]],["bec88ea5","SolarFlare","ACOM","C","Competition",[20],9,[[4,121000],[8,121000],[29,121000],[30,121000],[31,121000],[32,121000],[33,121000],[34,121000],[7,121000]]],["fb8629ce","Sovereign IP-20","Roberts Space Industries","B","Military",[20],0,[]],["c245b408","SparkJet","Lightning Power Ltd.","D","Civilian",[18],2,[[0,22000]]],["1fc13db3","StarBurn","ACOM","B","Competition",[20],34,[[5,242000]]],["aa15e2df","Trommel","Juno Starwerk","D","Industrial",[19],2,[[2,50491]]],["5df9fe17","TurboDrive","Amon & Reese Co.","C","Military",[20],0,[]],["f549b612","UltraFlux","Amon & Reese Co.","B","Military",[20],0,[]],["75d69d04","Vortex","Aegis Dynamics","D","Military",[20],0,[]]],"cooler":[["67b6c401","AbsoluteZero","ACOM","B","Competition",[46],0,[]],["e41f4682","Arctic","Aegis Dynamics","C","Military",[46],0,[]],["308a2992","Aufeis","Wen-Cassel Propulsion","A","Civilian",[39],10,[[4,70400]]],["a52245d7","Avalanche","Aegis Dynamics","A","Military",[50],0,[]],["62f0d8cc","Boreal","Aegis Dynamics","D","Military",[41],0,[]],["be8b5a16","BriskAir IC-20","Roberts Space Industries","B","Military",[28.6],0,[]],["b5543ea6","ColdSnap","Lightning Power Ltd.","C","Civilian",[34],3,[[13,15103]]],["553f7473","CoolCore","Juno Starwerk","C","Industrial",[41],3,[[0,21600]]],["b3e803cc","Cryo-Star EX","J-Span","B","Civilian",[34],2,[[9,30400]]],["59a37716","Frost-Star EX","J-Span","C","Civilian",[34],2,[[11,19411],[2,21316]]],["572580a2","FullFrost","Lightning Power Ltd.","B","Civilian",[34],12,[[8,32000]]],["8d2c7d2d","Graupel","Wen-Cassel Propulsion","C","Civilian",[34],9,[[8,17600]]],["4df4557d","HeatSink","Tyler Design & Tech","C","Stealth",[32],13,[[5,123200]]],["866c76c0","HydroJet","Juno Starwerk","D","Industrial",[38],3,[[14,18240]]],["e6ad7280","IceBox","Tyler Design & Tech","B","Stealth",[32],14,[[5,123200]]],["c5b36e51","IceDive","ACOM","C","Competition",[46],1,[[15,44000]]],["acb949b6","NightFall","Tyler Design & Tech","A","Stealth",[34],0,[]],["5e8af166","Permafrost","Aegis Dynamics","B","Military",[46],0,[]],["8db577f4","RapidCool","ACOM","D","Competition",[43],1,[[15,22000]]],["f0429b13","Snowfall","Juno Starwerk","B","Industrial",[41],0,[]],["04285ce3","Snowpack","Juno Starwerk","A","Industrial",[46],2,[[3,172800]]],["576b939f","Taiga","Wen-Cassel Propulsion","B","Civilian",[34],3,[[3,35200]]],["29026bad","WhiteOut","Lightning Power Ltd.","D","Civilian",[32],1,[[16,8000]]],["5800c752","Winter-Star EX","J-Span","D","Civilian",[32],1,[[15,8000]]]],"quantum":[["fcfa0140","Aither","Roberts Space Industries","B","Civilian",[275942800,6.9,12.2,0.009156,76],1,[[11,84000]]],["74cc0d0b","Bolon","Juno Starwerk","C","Industrial",[275942800,8,18,0.00654,70],3,[[0,113400]]],["d6dac840","Bolt","RAMP Corporation","B","Stealth",[231792000,6.6,11.9,0.01962,79],10,[[8,323400]]],["da31a82e","Cascade","ArcCorp","D","Civilian",[237060000,7.9,15.7,0.011227,80],13,[[17,21000]]],["9e3a3bcb","Crossfield","Wei-Tek","C","Military",[203194300,6.6,14.9,0.02071,77],0,[]],["64fb8d1b","Flash","ArcCorp","B","Civilian",[289740000,6.6,12.8,0.012644,73],2,[[3,84000]]],["3bd1502d","Hemera","Roberts Space Industries","A","Civilian",[326114300,6.2,9.5,0.008393,70],3,[[1,168000]]],["1ed8932d","Huracan","Juno Starwerk","B","Industrial",[303537200,7.2,16.2,0.006104,67],14,[[5,226800]]],["1a7eabcd","Khaos","Roberts Space Industries","C","Civilian",[250857100,7.6,13.5,0.010137,79],2,[[16,42000]]],["50a21fb7","Nova","RAMP Corporation","C","Stealth",[210720000,7.3,13.2,0.01853,84],1,[[15,161700]]],["16ba45f1","Odyssey","Tarsus","C","Civilian",[238314300,6.9,14.3,0.0109,77],1,[[2,42000]]],["e4b7bb25","Quest","Tarsus","D","Civilian",[214482900,7.6,15.7,0.011227,82],1,[[0,21000]]],["4e2d202e","Sojourn","Tarsus","B","Civilian",[262145700,6.3,12.8,0.010355,74],2,[[1,84000]]],["83ecc7c9","SparkFire","Ace Astrogation","C","Competition",[301028600,8,16.5,0.00545,70],2,[[14,115500]]],["9ade5d70","Spicule","RAMP Corporation","A","Stealth",[273936000,6,9.2,0.02071,73],0,[]],["f0790cc0","SunFire","Ace Astrogation","B","Competition",[331131400,7.2,14.9,0.00654,67],15,[[5,231000],[18,231000],[19,231000],[20,231000],[21,231000],[22,231000],[23,231000],[24,231000],[25,231000],[26,231000],[27,231000],[28,231000],[3,231000],[10,231000],[15,231000]]],["d1b9fbc4","Torrent","ArcCorp","C","Civilian",[263400000,7.3,14.3,0.011881,76],2,[[11,42000],[2,42000]]],["fce50a6d","XL-1","Wei-Tek","A","Military",[264152600,5.4,10.4,0.02398,65],0,[]],["2f4b842b","Yaluk","Juno Starwerk","D","Industrial",[248348600,8.7,19.8,0.006758,74],2,[[13,56700]]],["903b3f33","Yeager","Wei-Tek","B","Military",[223513700,6,13.4,0.02289,72],0,[]]]};
// The Hull C's four stock size 3 parts, figures only.
const hullParts = { shield: ['3a2e37f0', 'Stronghold', 'Industrial', [72000, 13680]], cooler: ['2c93a027', 'Blizzard', 'Military', [60]], power: ['5db93be6', 'Centurion', 'Military', [24]], quantum: ['e2599be8', 'Kama', 'Industrial', [532468700, 9.3, 24, 0.03864, 95]] };
const figuresOf = (kind, f) => (kind === 'shield' ? { kind, hp: f[0], regen: f[1] } : kind === 'power' ? { kind, power: f[0] } : kind === 'cooler' ? { kind, cooling: f[0] } : { kind, speed: f[0], spool: f[1], cooldown: f[2], fuel: f[3], time10Gm: f[4] });
const KIND_TYPE = { shield: 'Shield', power: 'PowerPlant', cooler: 'Cooler', quantum: 'QuantumDrive' };
const COMPONENTS = [];
for (const kind of ['shield', 'power', 'cooler', 'quantum']) {
  for (const [uuid, name, maker, grade, partClass, f, shops, offerList] of packedComponents[kind]) {
    const offers = offersFrom(componentTerminals, offerList);
    COMPONENTS.push({ uuid, name, maker, kind: KIND_TYPE[kind], kindFull: KIND_TYPE[kind], size: 2, grade, partClass, description: '', version: '4.10.3-LIVE.13165946', tags: [], baseVariant: true, gun: null, missile: null,
      price: offers.length ? { price: offers[0].price, shop: offers[0].shop, place: offers[0].place, shops } : null, offers, comp: figuresOf(kind, f) });
  }
  const [uuid, name, partClass, f] = hullParts[kind];
  COMPONENTS.push({ uuid, name, maker: '', kind: KIND_TYPE[kind], kindFull: KIND_TYPE[kind], size: 3, grade: kind === 'cooler' ? 'A' : 'C', partClass, description: '', version: '4.10.3-LIVE.13165946', tags: [], baseVariant: true, gun: null, missile: null, price: null, offers: [], comp: figuresOf(kind, f) });
}
// How some of these parts hold up, from the same records: [own health, distortion it takes, EM, IR].
const bodies = { SolarFlare: [290, 2450, 8180, 0], Genoa: [840, 7000, 9900, 0], StarBurn: [330, 2750, 8180, 0], DayBreak: [470, 3950, 7430, 0], IceDive: [190, 1600, 1230, 7850], Snowpack: [550, 4600, 1980, 9500], 'Frost-Star EX': [350, 2950, 1130, 5500] };
for (const c of COMPONENTS) { const b = c.size === 2 ? bodies[c.name] : null; c.body = b ? { health: b[0], distortion: b[1], em: b[2], ir: b[3] } : { health: null, distortion: null, em: null, ir: null }; }
// The C2 Hercules' five weapon positions from its live record (28 Nov 2026), as the app maps them. The fifth is the
// "hardpoint_bridge_remote_turret": nothing fitted, its port not editable and taking only "Turret". Erkul does not list it.
// The record also has an open size 3 shield slot with nothing in it, which Erkul shows as "Empty, no shield equipped".
const c2Gun = (name, size) => ({ slot: { editable: true, minSize: size, maxSize: size, takesGuns: true, takes: ['WeaponGun.Gun'], tags: [] }, uuid: name, name, kind: 'WeaponGun.Gun', size, alpha: null, burst: 1, sustained: 1, missileDamage: null });
const c2Mount = (id, type, operator, items, slot) => ({ id, hardpoint: '', minSize: 5, maxSize: 5, mountType: type, occupied: items.length > 0, operators: operator ? [operator] : [], alpha: null, burst: items.length || null, sustained: items.length || null, missileDamage: null, items, slot });
const lockedMount = { editable: false, minSize: 5, maxSize: 5, takesGuns: true, takes: ['Turret.Gun', 'Turret.GunTurret', 'WeaponGun.Gun'], tags: [] };
const C2 = {
  known: true, shipName: 'C2 Hercules Starlifter', version: '4.10.3-LIVE.13165946', totals: { pilot: null, turret: null, missileDamage: null, missileCount: null }, shield: null, itemIDs: [], items: {},
  mounts: [
    c2Mount('loadout.68', 'Gimbal', 'Pilot', [c2Gun('M7A Cannon', 5)], lockedMount), c2Mount('loadout.69', 'Gimbal', 'Pilot', [c2Gun('M7A Cannon', 5)], lockedMount),
    c2Mount('loadout.70', 'Turret', 'Crew', [c2Gun('M6A Cannon', 4), c2Gun('M6A Cannon', 4)], { editable: false, minSize: 5, maxSize: 5, takesGuns: false, takes: ['Turret.GunTurret'], tags: ['CRUS_Starlifter'] }),
    c2Mount('loadout.84', 'Turret', 'Crew', [c2Gun('CF-447 Rhino Repeater', 4), c2Gun('CF-447 Rhino Repeater', 4)], { editable: false, minSize: 5, maxSize: 5, takesGuns: false, takes: ['Turret.GunTurret'], tags: ['CRUS_Starlifter'] }),
    c2Mount('loadout.98', '', '', [], { editable: false, minSize: 5, maxSize: 5, takesGuns: false, takes: ['Turret'], tags: [] }),
  ],
  components: [],
};
const componentSlot = (size) => ({ editable: true, minSize: size, maxSize: size, takesGuns: false, takes: [], tags: [] });
const fitted = (id, kind, name, size) => { const part = COMPONENTS.find((c) => c.comp.kind === kind && c.name === name && c.size === size); return { id, kind, uuid: part.uuid, name, size, grade: part.grade, partClass: part.partClass, slot: componentSlot(size) }; };
// The M80's component ports, as its live record lists them.
const M80_COMPONENTS = [fitted('loadout.10', 'shield', "5MA 'Chimalli'", 2), fitted('loadout.15', 'shield', "5MA 'Chimalli'", 2), fitted('loadout.36', 'power', 'DayBreak', 2), fitted('loadout.37', 'power', 'DayBreak', 2), fitted('loadout.47', 'cooler', 'Frost-Star EX', 2), fitted('loadout.19', 'quantum', 'Torrent', 2)];

// The MISC Hull C, from its live record on 28 Nov 2026: positions, operators, figures, and each gun's own port
// (editable, size 3, untagged, takes WeaponGun.Gun). Its turrets list "Crew" or "Pilot" as the operator, while the
// wiki's pilot totals count all three gun turrets. Four tractor beams sit in weapon positions.
// Erkul shows the same parts and counts (4 Stronghold, 2 Centurion, 2 Blizzard, 1 Kama) and the same gun totals.
// Erkul gives its shields as 288,000 (four added up); the wiki's ship record says 144,000.
const hullGun = (port) => ({ slot: { editable: true, minSize: 3, maxSize: 3, takesGuns: true, takes: ['WeaponGun.Gun'], tags: [] }, uuid: 'bd13235d', name: 'CF-337 Panther Repeater', kind: 'WeaponGun.Gun', size: 3, alpha: 43.7, burst: 545.6, sustained: 278.9, missileDamage: null });
const hullTurret = (id, min, max, operator) => ({ id, hardpoint: '', minSize: min, maxSize: max, mountType: 'Turret', occupied: true, operators: [operator], alpha: 87.4, burst: 1091.2, sustained: 557.8, missileDamage: null, items: [hullGun(id), hullGun(id)] });
const hullBeam = (id) => ({ id, hardpoint: '', minSize: 4, maxSize: 4, mountType: 'Turret', occupied: true, operators: ['Crew'], alpha: null, burst: null, sustained: null, missileDamage: null,
  items: [{ slot: { editable: true, minSize: 2, maxSize: 2, takesGuns: false, takes: ['Turret'], tags: [] }, uuid: '8c16ee3d', name: 'SureGrip S2 Tractor Beam', kind: 'TractorBeam.UNDEFINED', size: 2, alpha: null, burst: null, sustained: null, missileDamage: null }] });
const HULL_C = {
  known: true, shipName: 'Hull C', version: '4.10.3-LIVE.13165946',
  totals: { pilot: { alpha: 262.2, burst: 3273.6, sustained: 1673.4 }, turret: null, missileDamage: null, missileCount: null },
  shield: { hp: 144000, regen: 13680, faceType: 'Quadrant' }, itemIDs: [], items: {},
  mounts: [hullTurret('loadout.2', 1, 10, 'Crew'), hullTurret('loadout.34', 5, 5, 'Pilot'), hullBeam('loadout.54'), hullBeam('loadout.55'), hullTurret('loadout.78', 1, 10, 'Crew'), hullBeam('loadout.99'), hullBeam('loadout.100')],
  components: [fitted('loadout.1', 'shield', 'Stronghold', 3), fitted('loadout.105.loadout.3', 'shield', 'Stronghold', 3), fitted('loadout.134', 'shield', 'Stronghold', 3), fitted('loadout.135', 'shield', 'Stronghold', 3),
    fitted('loadout.105.loadout.2', 'power', 'Centurion', 3), fitted('loadout.136', 'power', 'Centurion', 3), fitted('loadout.105.loadout.0', 'cooler', 'Blizzard', 3), fitted('loadout.105.loadout.1', 'cooler', 'Blizzard', 3), fitted('loadout.105.loadout.4', 'quantum', 'Kama', 3)],
};

// Mining, read from the wiki on 29 Nov 2026: every mining laser and module record, the ores ships can mine,
// and the laser ports of the Prospector, Golem and MOLE. Only the cheapest shop is kept for each part.
//   laser:  [id, name, size, maker, required tags, [power min, max], modifier map, module slots, optimal range, max range, extraction, cheapest]
//   module: [id, name, maker, type, charges, duration, modifier map, cheapest]
//   cheapest: [price, shop, place, place id, system, shops listed] or null
const packedLasers = [["7a5a7439","Arbor MH1 Mining Laser",1,"Musashi Industrial and Starflight Concern","miningMount",[117,2340],{"resistance":25,"laser_instability":-35,"optimal_charge_window_size":40,"inert_materials":-30,"all_charge_rates":30},1,60,180,1850,null],["5b5d11f8","Arbor MH1 Mining Laser",1,"Musashi Industrial and Starflight Concern","miningMount",[1.85,1850],{},1,30,150,1000,[10795,"Tammany and Sons - Metro Center - Lorville","Lorville","f1759f46","Stanton",6]],["8bfc261a","Arbor MH1 Mining Laser",1,"Musashi Industrial and Starflight Concern","miningMount",[117,2340],{"resistance":25,"laser_instability":-35,"optimal_charge_window_size":40,"inert_materials":-30,"all_charge_rates":30},1,60,180,1850,[10795,"Tammany and Sons - Metro Center - Lorville","Lorville","f1759f46","Stanton",6]],["4435898e","Arbor MH2 Mining Laser",2,"Musashi Industrial and Starflight Concern","miningMount",[145,2900],{"resistance":25,"laser_instability":-35,"optimal_charge_window_size":40,"inert_materials":-40,"all_charge_rates":40},2,90,270,2590,[20378,"Tammany and Sons - Metro Center - Lorville","Lorville","f1759f46","Stanton",5]],["0982203d","Arbor MHV Mining Laser",0,"Greycat Industrial","miningMount",[0.16,0.8],{"laser_instability":-40},null,5,15,3,[4893,"Refinery Shop - Pyro Gateway (Stanton)","Pyro Gateway","59b22155","Stanton",24]],["3bcde69d","Helix II Mining Laser",2,"Thermyte Concern","miningMount",[1232.5,4930],{"resistance":-30,"optimal_charge_window_size":-40,"inert_materials":-40,"all_charge_rates":40},3,30,90,2590,[102600,"Tammany and Sons - Metro Center - Lorville","Lorville","f1759f46","Stanton",13]],["81e1a10a","Helix I Mining Laser",1,"Thermyte Concern","miningMount",[780,3900],{"resistance":-30,"optimal_charge_window_size":-40,"inert_materials":-30,"all_charge_rates":30},2,15,45,1850,[55100,"Refinery Shop - Pyro Gateway (Stanton)","Pyro Gateway","59b22155","Stanton",14]],["077a4a94","Hofstede-S1 Mining Laser",1,"Shubin Interstellar","miningMount",[130,2600],{"resistance":-30,"laser_instability":10,"optimal_charge_window_size":60,"optimal_charge_rate":20,"inert_materials":-30,"all_charge_rates":30},1,45,135,1295,[12113,"Tammany and Sons - Metro Center - Lorville","Lorville","f1759f46","Stanton",9]],["b422bcf8","Hofstede-S2 Mining Laser",2,"Shubin Interstellar","miningMount",[406,4060],{"resistance":-30,"laser_instability":10,"optimal_charge_window_size":60,"optimal_charge_rate":20,"inert_materials":-40,"all_charge_rates":40},2,60,180,1295,[21613,"Refinery Shop - Pyro Gateway (Stanton)","Pyro Gateway","59b22155","Stanton",14]],["ac0185ec","Impact II Mining Laser",2,"Thermyte Concern","miningMount",[2,2000],{},3,30,90,1665,null],["30545178","Impact II Mining Laser",2,"Thermyte Concern","miningMount",[1015,4060],{"resistance":10,"laser_instability":-10,"optimal_charge_window_size":20,"optimal_charge_rate":-40,"inert_materials":-40,"all_charge_rates":40},3,60,180,3145,[54863,"Refinery Shop - Pyro Gateway (Stanton)","Pyro Gateway","59b22155","Stanton",15]],["6429e3d3","Impact I Mining Laser",1,"Thermyte Concern","miningMount",[520,2600],{"resistance":10,"laser_instability":-10,"optimal_charge_window_size":20,"optimal_charge_rate":-40,"inert_materials":-30,"all_charge_rates":30},2,45,135,2775,[54863,"Tammany and Sons - Metro Center - Lorville","Lorville","f1759f46","Stanton",7]],["e6b284b9","Klein-S1 Mining Laser",1,"Shubin Interstellar","miningMount",[468,3120],{"resistance":-45,"laser_instability":35,"optimal_charge_window_size":20,"inert_materials":-30,"all_charge_rates":30},null,45,135,2220,[10150,"Refinery Shop - Levski","Levski","468d4102","Nyx",2]],["41850766","Klein-S2 Mining Laser",2,"Shubin Interstellar","miningMount",[870,4350],{"resistance":-45,"laser_instability":35,"optimal_charge_window_size":20,"inert_materials":-40,"all_charge_rates":40},1,60,180,2775,[20150,"Refinery Shop - Levski","Levski","468d4102","Nyx",2]],["ba94a262","Lancet MH1 Mining Laser",1,"Greycat Industrial","miningMount",[624,3120],{"laser_instability":-10,"optimal_charge_window_size":-60,"optimal_charge_rate":40,"inert_materials":-30,"all_charge_rates":30},1,30,90,1850,[22325,"Refinery Shop - Pyro Gateway (Stanton)","Pyro Gateway","59b22155","Stanton",17]],["c2006c91","Lancet MH2 Mining Laser",2,"Greycat Industrial","miningMount",[1087.5,4350],{"laser_instability":-10,"optimal_charge_window_size":-60,"optimal_charge_rate":40,"inert_materials":-40,"all_charge_rates":40},2,45,135,2590,[89300,"Tammany and Sons - Metro Center - Lorville","Lorville","f1759f46","Stanton",12]],["40bd6a85","Lawson Mining Laser",0,"Shubin Interstellar","miningMount",[0.16,0.8],{"resistance":-40,"laser_instability":30,"optimal_charge_window_size":40,"optimal_charge_rate":0},null,5,15,4,[2950,"Refinery Shop - Levski","Levski","468d4102","Nyx",2]],["b4da575a","mining_laser_gama_hyun_s1",1,"Gatac Manufacture","GAMA_Hyun+miningMount",[630,3150],{"resistance":25,"laser_instability":35,"optimal_charge_window_size":40,"optimal_charge_rate":-40,"inert_materials":-40,"all_charge_rates":40},2,40,45,1295,null],["5a704f96","Pitman Mining Laser",1,"Drake Interplanetary","DRAK_Golem+miningMount",[780,3900],{"resistance":25,"laser_instability":35,"optimal_charge_window_size":40,"optimal_charge_rate":-40,"inert_materials":-40,"all_charge_rates":40},2,40,45,1295,null],["1c2bab01","S00 Hofstede",0,"Shubin Interstellar","miningMount+roc_ds",[0.16,0.8],{"resistance":-40,"laser_instability":30,"optimal_charge_window_size":40,"optimal_charge_rate":20},null,8,18,4,[5463,"Refinery Shop - Pyro Gateway (Stanton)","Pyro Gateway","59b22155","Stanton",24]],["8c95c978","S0 Helix",0,"Thermyte Concern","miningMount",[0.15,1],{"optimal_charge_window_size":-40,"optimal_charge_rate":20},null,8,18,5,[8075,"Refinery Shop - Pyro Gateway (Stanton)","Pyro Gateway","59b22155","Stanton",24]]];
const packedModules = [["18a62ae8","Brandt Module","Musashi Industrial and Starflight Concern","Active",5,60,{"resistance":15.5,"shatter_damage":-30},[2138,"Tammany and Sons - Metro Center - Lorville","Lorville","f1759f46","Stanton",9]],["a6e3aeb0","Clearcut Module","Musashi Industrial and Starflight Concern","Active",6,30,{"optimal_charge_window_size":30},null],["1f8f946d","Deluge Module","Musashi Industrial and Starflight Concern","Passive",1,null,{"resistance":-15.5},null],["e2647306","FLTR-L Module","Greycat Industrial","Passive",1,null,{"all_charge_rates":23,"inert_materials":23},[17100,"Refinery Shop - Pyro Gateway (Stanton)","Pyro Gateway","59b22155","Stanton",12]],["fb3be543","FLTR Module","Greycat Industrial","Passive",1,null,{"all_charge_rates":20,"inert_materials":20},[5700,"Refinery Shop - Pyro Gateway (Stanton)","Pyro Gateway","59b22155","Stanton",13]],["6ebc1ebe","FLTR-XL Module","Greycat Industrial","Passive",1,null,{"all_charge_rates":24,"inert_materials":24},[57000,"Refinery Shop - Pyro Gateway (Stanton)","Pyro Gateway","59b22155","Stanton",14]],["91417d7d","Focus III Module","Thermyte Concern","Passive",1,null,{"optimal_charge_window_size":40},[40000,"Refinery Shop - Levski","Levski","468d4102","Nyx",10]],["bb54a97f","Focus II Module","Thermyte Concern","Passive",1,null,{"optimal_charge_window_size":37},[11400,"Refinery Shop - Pyro Gateway (Stanton)","Pyro Gateway","59b22155","Stanton",14]],["e8864c48","Focus Module","Thermyte Concern","Passive",1,null,{"optimal_charge_window_size":30},[3800,"Refinery Shop - Pyro Gateway (Stanton)","Pyro Gateway","59b22155","Stanton",19]],["6c072263","Forel Module","Shubin Interstellar","Active",6,60,{"resistance":15.5,"overcharge_rate":-60},[1853,"Refinery Shop - Pyro Gateway (Stanton)","Pyro Gateway","59b22155","Stanton",16]],["a133320c","Lifeline Module","Greycat Industrial","Active",3,15,{"resistance":-15.5,"laser_instability":-20,"overcharge_rate":60},[760,"Refinery Shop - Pyro Gateway (Stanton)","Pyro Gateway","59b22155","Stanton",20]],["c771d921","Mining Modules","Musashi Industrial and Starflight Concern","Passive",3,null,{},null],["688d8f8b","Optimum Module","Greycat Industrial","Active",5,60,{"laser_instability":-10,"overcharge_rate":-80},[3000,"Refinery Shop - Checkmate","Checkmate","07463f54","Pyro",8]],["a69721a2","Overrun Module","Musashi Industrial and Starflight Concern","Passive",1,null,{"resistance":-24.8},null],["369d2b1b","Rieger-C2 Module","Shubin Interstellar","Passive",1,null,{"optimal_charge_window_size":-3},[17100,"Refinery Shop - Levski","Levski","468d4102","Nyx",1]],["2ceb0de9","Rieger-C3 Module","Shubin Interstellar","Passive",1,null,{"optimal_charge_window_size":-1},[57000,"Refinery Shop - Levski","Levski","468d4102","Nyx",1]],["44b6d85a","Rieger Module","Shubin Interstellar","Passive",1,null,{"optimal_charge_window_size":-10},[5700,"Refinery Shop - Levski","Levski","468d4102","Nyx",1]],["4af4857b","Rime Module","Greycat Industrial","Active",10,20,{"resistance":-24.8,"shatter_damage":-10},[1045,"Refinery Shop - Pyro Gateway (Stanton)","Pyro Gateway","59b22155","Stanton",20]],["e17408e8","ROC Module","Thermyte Concern","Passive",0,null,{},null],["1bb6ee6d","Stampede Module","Thermyte Concern","Active",6,30,{"laser_instability":-10,"shatter_damage":-10},[1330,"Refinery Shop - Pyro Gateway (Stanton)","Pyro Gateway","59b22155","Stanton",17]],["46643b07","Surge Module","Thermyte Concern","Active",7,15,{"resistance":-15.5,"laser_instability":10},[1400,"Refinery Shop - Levski","Levski","468d4102","Nyx",1]],["47ba04b0","Torpid Module","Greycat Industrial","Active",5,60,{"optimal_charge_rate":60,"overcharge_rate":-60,"shatter_damage":40},[1853,"Refinery Shop - Pyro Gateway (Stanton)","Pyro Gateway","59b22155","Stanton",19]],["54f4471f","Torrent III Module","Thermyte Concern","Passive",1,null,{"optimal_charge_window_size":-1,"optimal_charge_rate":45},[38000,"Refinery Shop - Pyro Gateway (Stanton)","Pyro Gateway","59b22155","Stanton",13]],["c9944e4b","Torrent II Module","Thermyte Concern","Passive",1,null,{"optimal_charge_window_size":-3,"optimal_charge_rate":35},[11400,"Refinery Shop - Pyro Gateway (Stanton)","Pyro Gateway","59b22155","Stanton",14]],["d1b1792f","Torrent Module","Thermyte Concern","Passive",1,null,{"optimal_charge_window_size":-10,"optimal_charge_rate":30},[4000,"Refinery Shop - Levski","Levski","468d4102","Nyx",10]],["c60c2615","Vaux-C2 Module","Shubin Interstellar","Passive",1,null,{"optimal_charge_rate":-15},[5700,"Refinery Shop - Pyro Gateway (Stanton)","Pyro Gateway","59b22155","Stanton",16]],["e40337f2","Vaux-C3 Module","Shubin Interstellar","Passive",1,null,{"optimal_charge_rate":-5},[20000,"Refinery Shop - Stanton Gateway (Nyx)","Stanton Gateway","6396623a","Nyx",9]],["586a6f24","Vaux Module","Shubin Interstellar","Passive",1,null,{"optimal_charge_rate":-20},[1900,"Refinery Shop - Pyro Gateway (Stanton)","Pyro Gateway","59b22155","Stanton",18]],["79a47fc7","XTR-L Module","Greycat Industrial","Passive",1,null,{"optimal_charge_window_size":22,"all_charge_rates":5.75,"inert_materials":5.75},[5700,"Refinery Shop - Pyro Gateway (Stanton)","Pyro Gateway","59b22155","Stanton",16]],["37d62503","XTR Module","Greycat Industrial","Passive",1,null,{"optimal_charge_window_size":15,"all_charge_rates":5,"inert_materials":5},[1900,"Refinery Shop - Pyro Gateway (Stanton)","Pyro Gateway","59b22155","Stanton",15]],["a0595561","XTR-XL Module","Greycat Industrial","Passive",1,null,{"optimal_charge_window_size":25,"all_charge_rates":6,"inert_materials":6},[20000,"Refinery Shop - Levski","Levski","468d4102","Nyx",12]]];
//   ore: [name, tier, resistance, instability, systems]
const packedOres = [["Agricium (Ore)","uncommon",0.5,350,"Pyro/Stanton"],["Aluminum (Ore)","common",-0.4,0,"Nyx/Pyro/Stanton"],["Aslarite (Raw)","uncommon",0.5,700,"Pyro/Stanton"],["Beryl (Raw)","rare",0.65,350,"Stanton"],["Bexalite (Raw)","common",0.6,600,"Nyx/Pyro/Stanton"],["Borase (Ore)","rare",0.3,40,"Nyx/Pyro/Stanton"],["Copper (Ore)","common",-0.7,50,"Pyro/Stanton"],["Corundum (Raw)","rare",0.1,50,"Nyx/Pyro/Stanton"],["Gold (Ore)","rare",0.5,550,"Nyx/Pyro/Stanton"],["Hephaestanite (R)","common",-0.3,400,"Pyro/Stanton"],["Iron (Ore)","common",-0.4,50,"Nyx/Pyro/Stanton"],["Laranite (Raw)","uncommon",0.5,400,"Pyro/Stanton"],["Lindinium (Ore)","epic",0.95,1000,"Nyx"],["Quantainium (Raw)","legendary",0.95,1000,"Stanton"],["Quartz (Raw)","common",-0.7,50,"Pyro/Stanton"],["Raw Ice","common",-0.5,0,"Nyx/Pyro/Stanton"],["Raw Ouratite","epic",0.6,600,"Pyro/Stanton"],["Raw Silicon","common",-0.2,50,"Pyro/Stanton"],["Riccite (Ore)","epic",0.95,850,"Pyro"],["Savrilium (Ore)","legendary",0.95,1000,"Nyx"],["Stileron (Ore)","legendary",0.6,870,"Pyro"],["Taranite (Raw)","rare",0.5,700,"Pyro/Stanton"],["Tin (Ore)","common",-0.2,0,"Pyro/Stanton"],["Titanium (Ore)","uncommon",0.1,0,"Pyro/Stanton"],["Torite (Ore)","uncommon",0.25,550,"Nyx/Pyro/Stanton"],["Tungsten (Ore)","uncommon",-0.4,0,"Nyx/Pyro/Stanton"]];
const ORES = packedOres.map(([name, tier, resistance, instability, systems]) => ({ name, tier, resistance, instability, systems: systems.split('/') }));
const miningMods = (map) => { const v = (k) => (typeof map[k] === 'number' ? map[k] : 0); return { resistance: v('resistance'), instability: v('laser_instability'), window: v('optimal_charge_window_size'), chargeRate: v('optimal_charge_rate'), inert: v('inert_materials'), shatter: v('shatter_damage'), overcharge: v('overcharge_rate') }; };
const cheapOffer = (c) => (c ? { price: { price: c[0], shop: c[1], place: c[2], shops: c[5] }, offers: [{ price: c[0], shop: c[1], place: c[2], placeID: c[3], system: c[4] }] } : { price: null, offers: [] });
const miningPart = (uuid, name, size, maker, kind, tags) => ({ uuid, name, maker, kind, kindFull: kind + '.Gun', size, grade: 'A', partClass: '', description: '', version: '4.10.3-LIVE.13165946', tags, baseVariant: true, gun: null, missile: null, comp: null, body: { health: null, distortion: null, em: null, ir: null } });
const LASERS = packedLasers.map(([uuid, name, size, maker, tags, power, map, slots, optimalRange, maxRange, extract, cheap]) =>
  Object.assign(miningPart(uuid, name, size, maker, 'WeaponMining', tags.split('+')), cheapOffer(cheap), { mining: { kind: 'laser', power: power[1], powerMin: power[0], extract, slots: slots || 0, optimalRange, maxRange, mods: miningMods(map) } }));
const MODULES = packedModules.filter((m) => Object.keys(m[6]).length).map(([uuid, name, maker, type, charges, duration, map, cheap]) =>
  Object.assign(miningPart(uuid, name, 1, maker, 'MiningModifier', ['miningConsumable']), cheapOffer(cheap), { mining: { kind: 'module', active: type === 'Active', charges, duration, blank: false, mods: miningMods(map) } }));
// Laser ports as the three ships' live records list them: editable, tagged "miningMount", size 1 (Prospector, Golem) or 2 (MOLE).
const laserPort = (id, laserID, size) => { const l = LASERS.find((x) => x.uuid === laserID); return { id, uuid: l.uuid, name: l.name, size: l.size, slot: { editable: true, minSize: size, maxSize: size, takesGuns: false, takes: ['WeaponMining.Gun'], tags: ['miningMount'] } }; };
const miningShip = (shipName, mining, mounts) => ({ known: true, shipName, version: '4.10.3-LIVE.13165946', totals: { pilot: null, turret: null, missileDamage: null, missileCount: null }, shield: null, itemIDs: [], items: {}, mounts, components: [], mining });
const toolMount = (id, laserName) => ({ id, hardpoint: '', minSize: 1, maxSize: 1, mountType: 'Tool', occupied: true, operators: ['Pilot'], alpha: null, burst: null, sustained: null, missileDamage: null, slot: { editable: false, minSize: 1, maxSize: 1, takesGuns: false, takes: ['ToolArm'], tags: [] },
  items: [{ slot: null, uuid: 'arm', name: 'Mining Arm', kind: 'ToolArm.UNDEFINED', size: 1, alpha: null, burst: null, sustained: null, missileDamage: null }, { slot: null, uuid: 'laser', name: laserName, kind: 'WeaponMining.Gun', size: 1, alpha: null, burst: null, sustained: null, missileDamage: null }] });
const PROSPECTOR = miningShip('Prospector', [laserPort('loadout.50.loadout.0.loadout.0', '8bfc261a', 1)], [toolMount('loadout.50', 'Arbor MH1 Mining Laser')]);
const GOLEM = miningShip('Golem', [laserPort('loadout.48.loadout.0.loadout.0', '5a704f96', 1)], [toolMount('loadout.48', 'Pitman Mining Laser')]);
// The MOLE's live record lists each mining turret as a mount whose payload is the laser itself.
const laserTurret = (id) => ({ id, hardpoint: '', minSize: 2, maxSize: 2, mountType: 'Turret', occupied: true, operators: ['InTurret'], alpha: null, burst: null, sustained: null, missileDamage: null, slot: { editable: false, minSize: 2, maxSize: 2, takesGuns: false, takes: ['Turret'], tags: [] },
  items: [{ slot: laserPort(id + '.loadout.0', '4435898e', 2).slot, uuid: '4435898e', name: 'Arbor MH2 Mining Laser', kind: 'WeaponMining.Gun', size: 2, alpha: null, burst: null, sustained: null, missileDamage: null }] });
const MOLE = miningShip('MOLE', ['loadout.22', 'loadout.75', 'loadout.77'].map((id) => laserPort(id + '.loadout.0', '4435898e', 2)), ['loadout.22', 'loadout.75', 'loadout.77'].map(laserTurret));

// Salvage, read from the wiki on 29 Nov 2026, kept as raw records in the wiki's own shape and put through the
// app's own mappers. Every salvage head and module record is here (prices: the cheapest shop only).
const loadoutCore = require('../../src/core/loadout.js');
const buyAt = (c) => ({ purchase: c ? [{ price_buy: c[0], terminal_name: c[1], starmap_location: { uuid: c[3], name: c[2], star_system_name: c[4] } }] : [] });
const rawScraper = ([uuid, name, speed, radius, efficiency, cheap, tractor]) => ({ uuid, name, type: 'SalvageModifier', sub_type: tractor ? 'SalvageModifier_TractorBeam' : 'UNDEFINED', size: 1, grade: 'A', required_tags: [], manufacturer: { name: tractor ? 'Unknown' : 'Greycat Industrial' },
  weapon_modifier: { salvage: { salvage_speed_multiplier: speed, radius_multiplier: radius, extraction_efficiency: efficiency } }, uex_prices: buyAt(cheap), version: '4.10.3-LIVE.13165946' });
const RAW_SCRAPERS = [
  ['98e0e5ac', 'Abrade Scraper Module', 0.15, 3.5, 0.9, [20188, 'Platinum Bay - Everus Harbor', 'Everus Harbor', 'ab29f65e', 'Stanton']],
  ['81d7c828', 'Cinch Scraper Module', 0.6, 1.5, 1, [11150, 'Platinum Bay - Stanton Gateway (Nyx)', 'Stanton Gateway', '6396623a', 'Nyx']],
  ['089f7dc6', 'Comer Scraper Module', 0.7, 1.5, 0.8, null],
  ['1743f1e2', 'Hart Scraper Module', 0.8, 1, 1, null],
  ['cdcddccb', 'ReadyGrip Tractor Module', 1, 1, 1, [10593, 'Platinum Bay - Everus Harbor', 'Everus Harbor', 'ab29f65e', 'Stanton'], true],
  ['9dd4d8a5', 'Trawler Scraper Module', 0.05, 6, 0.6, [29593, 'Platinum Bay - Everus Harbor', 'Everus Harbor', 'ab29f65e', 'Stanton']],
].map(rawScraper);
const rawHead = (uuid, name) => ({ uuid, name, type: 'SalvageHead', sub_type: 'UNDEFINED', size: 2, grade: 'A', required_tags: ['salvageMount'], manufacturer: { name: 'Greycat Industrial' }, vehicle_weapon: { type: 'Salvage Head', range: 150 }, uex_prices: buyAt(null) });
const RAW_HEADS = [rawHead('f8aabcb1', 'Baler Salvage Head'), rawHead('f11efdf3', 'Salvation Salvage Head'),
  // One of the four ship tractor beams that share the SalvageHead type. It is not a salvage head.
  { uuid: 'ae2b705a', name: 'SureGrip S3 Tractor Beam', type: 'SalvageHead', sub_type: 'UNDEFINED', size: 3, required_tags: [], tractor_beam: { max_force: 2100000 }, vehicle_weapon: { type: 'Tractor Beam', range: 200 }, uex_prices: buyAt([24400, 'Refinery Shop - Levski', 'Levski', '468d4102', 'Nyx']) }];
const SALVAGE = loadoutCore.salvageCatalogue(RAW_HEADS, RAW_SCRAPERS);
// Ship records, trimmed to what the app reads. Ports and mounting positions are as the live records list them.
const rawPort = (port_id, editable, min, max, types, tags, item, ports) => ({ port_id, editable: !!editable, sizes: { min, max }, compatible_types: types.split(',').filter(Boolean).map((t) => ({ type: t.split('.')[0], sub_types: t.split('.')[1] ? [t.split('.')[1]] : [] })), required_tags: tags ? tags.split('+') : [], equipped_item: item || null, ports: ports || [] });
const rawItem = (uuid, name, type, size) => ({ uuid, name, type, size });
const salvageArm = (id, modules) => rawPort(id, 1, 1, 2, 'SalvageHead', 'salvageMount', rawItem('f8aabcb1', 'Baler Salvage Head', 'SalvageHead', 2),
  modules.map((uuid, n) => rawPort(id + '.loadout.' + n, 0, 1, 1, 'SalvageModifier', 'salvageMount', rawItem(uuid, RAW_SCRAPERS.find((m) => m.uuid === uuid).name, 'SalvageModifier', 1))));
const placeholder = (id, type) => rawPort(id, 0, 1, 1, type, '', rawItem('2556fa22', '<= PLACEHOLDER =>', type, 1));
const rawGun = (uuid, name, size, stats) => ({ uuid, name, type: 'WeaponGun.Gun', size, combat_stats: { alpha: stats[0], dps: stats[1], sustained_dps: stats[2] } });
const gunTurret = (id, kind, gun, size, stats, base) => ({
  mount: { port_id: id, hardpoint_name: '', occupied: true, min_size: 1, max_size: 6, mount_type: 'Turret', operating_stations: kind ? [{ kind }] : [], combat_stats: { alpha: stats[0] * 2, dps: stats[1] * 2, sustained_dps: stats[2] * 2 },
    payload: [0, 1].map((n) => Object.assign({ port_id: id + '.loadout.' + n + '.loadout.0' }, rawGun(gun[0], gun[1], size, stats))) },
  port: rawPort(id, 0, 1, 6, base, base === 'TurretBase.MannedTurret' ? '' : 'AEGS_Reclaimer_Base', null, [0, 1].map((n) => rawPort(id + '.loadout.' + n, 0, size, size, 'Turret.GunTurret', '', null, [rawPort(id + '.loadout.' + n + '.loadout.0', 1, size, size, 'WeaponGun.Gun', '', null)]))) });
const toolMount2 = (id, kind, payload) => ({ port_id: id, hardpoint_name: '', occupied: true, min_size: 1, max_size: 1, mount_type: 'Tool', operating_stations: kind ? [{ kind }] : [], payload });
const PANTHER = ['bd13235d', 'CF-337 Panther Repeater'];
const reclaimerTurrets = [gunTurret('loadout.41', 'InTurret', ['4170fcb0', 'CF-557 Galdereen Repeater'], 5, [98.2, 1227.4, 619.8], 'TurretBase.MannedTurret')]
  .concat([['loadout.57', ''], ['loadout.58', ''], ['loadout.105', ''], ['loadout.106', 'Crew'], ['loadout.107', 'Crew'], ['loadout.108', 'Crew']].map(([id, kind]) => gunTurret(id, kind, PANTHER, 3, [43.7, 545.6, 278.9], 'Turret.GunTurret')));
const pdc = (id) => ({ mount: { port_id: id, hardpoint_name: '', occupied: true, min_size: 2, max_size: 2, mount_type: 'Turret', operating_stations: [], combat_stats: { alpha: 10, dps: 166.7, sustained_dps: 74.2 }, payload: [Object.assign({ port_id: id + '.loadout.0' }, rawGun('18b795c5', 'M2C "Swarm"', 1, [10, 166.7, 74.2]))] },
  port: rawPort(id, 1, 2, 2, 'Turret', 'PDC', null, [rawPort(id + '.loadout.0', 0, 1, 1, 'WeaponGun.Gun', 'PDC', null)]) });
const reclaimerPDCs = ['loadout.150', 'loadout.154', 'loadout.158', 'loadout.162', 'loadout.166', 'loadout.170', 'loadout.174'].map(pdc);
const salvageTurret = (id) => ({ mount: { port_id: id, hardpoint_name: '', occupied: true, min_size: 1, max_size: 6, mount_type: 'Turret', operating_stations: [{ kind: 'Crew' }], payload: [{ port_id: id + '.loadout.0', uuid: 'f8aabcb1', name: 'Baler Salvage Head', type: 'SalvageHead.UNDEFINED', size: 2 }] },
  port: rawPort(id, 0, 1, 6, 'Turret.Utility', 'AEGS_Reclaimer_Base', null, [salvageArm(id + '.loadout.0', ['cdcddccb', '9dd4d8a5'])]) });
const reclaimerParts = reclaimerTurrets.slice(0, 1).concat(['loadout.42', 'loadout.43'].map(salvageTurret), reclaimerTurrets.slice(1), reclaimerPDCs);
const RAW_RECLAIMER = { name: 'Reclaimer', version: '4.10.3-LIVE.13165946',
  weaponry: { pilot_dps: 6547.2, pilot_alpha: 524.4, pilot_sustained_dps: 3346.8, turret_dps: 3621.7, turret_alpha: 266.4, turret_sustained_dps: 1759 }, shield: { hp: 194400, regeneration: 14256 },
  mounting_positions: reclaimerParts.map((x) => x.mount).concat([toolMount2('loadout.94', 'Crew', [{ port_id: 'loadout.94', uuid: '6e99cfb7', name: '', type: 'ToolArm.UNDEFINED', size: 1 }, { port_id: 'loadout.94.loadout.0', uuid: '2556fa22', name: '<= PLACEHOLDER =>', type: 'SalvageFieldEmitter.UNDEFINED', size: 1 }])]),
  ports: reclaimerParts.map((x) => x.port).concat([placeholder('loadout.84', 'SalvageController'), rawPort('loadout.94', 0, 1, 1, 'ToolArm', 'salvageMount', rawItem('6e99cfb7', 'aegs_reclaimer_salvage_arm', 'ToolArm', 1), [placeholder('loadout.94.loadout.0', 'SalvageFieldEmitter')]), placeholder('loadout.127', 'SalvageFillerStation')]) };
const vultureArm = (id, uuid, modules) => rawPort(id, 0, 1, 1, 'ToolArm', 'salvageMount', rawItem(uuid, 'drak_vulture_salvage_arm', 'ToolArm', 1), [salvageArm(id + '.loadout.0', modules)]);
const vultureGun = (id) => ({ mount: { port_id: id, hardpoint_name: '', occupied: true, min_size: 1, max_size: 1, mount_type: 'Gimbal', operating_stations: [{ kind: 'Pilot' }], combat_stats: { alpha: 17.5, dps: 218.7, sustained_dps: 111.9 }, payload: [Object.assign({ port_id: id + '.loadout.0' }, rawGun('c9c2bb19', 'CF-117 Bulldog Repeater', 1, [17.5, 218.7, 111.9]))] },
  port: rawPort(id, 1, 1, 1, 'Turret.GunTurret,WeaponGun.Gun', '', null, [rawPort(id + '.loadout.0', 1, 1, 1, 'WeaponGun.Gun', '', null)]) });
const RAW_VULTURE = { name: 'Vulture', version: '4.10.3-LIVE.13165946', weaponry: { pilot_dps: 437.4, pilot_alpha: 35, pilot_sustained_dps: 223.8 }, shield: { hp: 4320, regeneration: 546.67 },
  mounting_positions: ['loadout.12', 'loadout.13'].map((id) => vultureGun(id).mount).concat([
    toolMount2('loadout.28', 'Pilot', [{ port_id: 'loadout.28', uuid: '160cf776', name: '', type: 'ToolArm.UNDEFINED', size: 1 }, { port_id: 'loadout.28.loadout.0', uuid: 'f8aabcb1', name: 'Baler Salvage Head', type: 'SalvageHead.UNDEFINED', size: 2 }]),
    toolMount2('loadout.35', 'Pilot', [{ port_id: 'loadout.35', uuid: '374a959e', name: '', type: 'ToolArm.UNDEFINED', size: 1 }, { port_id: 'loadout.35.loadout.0', uuid: 'f8aabcb1', name: 'Baler Salvage Head', type: 'SalvageHead.UNDEFINED', size: 2 }]),
    toolMount2('loadout.80', '', [{ port_id: 'loadout.80', uuid: '2556fa22', name: '<= PLACEHOLDER =>', type: 'SalvageFieldEmitter.UNDEFINED', size: 1 }])]),
  ports: ['loadout.12', 'loadout.13'].map((id) => vultureGun(id).port).concat([placeholder('loadout.23', 'SalvageController'), vultureArm('loadout.28', '160cf776', ['81d7c828', '98e0e5ac']), vultureArm('loadout.35', '374a959e', ['81d7c828', 'cdcddccb']), rawPort('loadout.80', 0, 1, 1, '', '', rawItem('2556fa22', '<= PLACEHOLDER =>', 'SalvageFieldEmitter', 1))]) };
const RECLAIMER = loadoutCore.mapLoadout(RAW_RECLAIMER);
const VULTURE = loadoutCore.mapLoadout(RAW_VULTURE);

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

const M80 = Object.assign(unpack(packed.M80), { components: M80_COMPONENTS });
module.exports = { M80, Avenger: unpack(packed.Avenger), HULL_C, C2, PROSPECTOR, GOLEM, MOLE, LASERS, MODULES, ORES, RECLAIMER, VULTURE, RAW_RECLAIMER, RAW_VULTURE, SALVAGE, RAW_SCRAPERS, RAW_HEADS, GUNS, MISSILES, COMPONENTS, LOCATIONS, JUMPS };
