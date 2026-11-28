// Fake contracts for checking Citizen Ship. NOT game data and never loaded by the app.
// Names of places and cargo are real (from reference/). Rewards, quantities and
// wording are made up to probe the reader. "expect" is written from the contract
// itself, not from what the app produced.
//
// Each contract is described the way the in-game screen lays it out:
//   prose     description lines in the DETAILS column (left)
//   pickups   lines under PICK UP        dropoffs  lines under DROP OFF
//   after     prose under the locations
//   objectives  [indent, text] in the PRIMARY OBJECTIVES column (right)
const CRU5 = 'CRU-L5 Beautiful Glen Station', CRU4 = 'CRU-L4 Shallow Fields Station', CRU1 = 'CRU-L1 Ambitious Dream Station';
const std = (box) => ['We need a hauler with a ship that can handle ' + box + ' SCU', 'cargo containers for a quick run.'];

module.exports = [
  {
    id: 'F01', why: 'Baseline: one load, one pick up, one drop off.',
    title: 'Seeking New Haulers', listTitle: 'RED WIND SEEKING NEW HAULERS', reward: '¤ 52,500', by: 'Red Wind Linehaul',
    prose: std(4), pickups: ["Freight elevator at Beautiful Glen Station at Crusader's L5", 'Lagrange point.'], dropoffs: ['Freight elevator at Area18 on ArcCorp.'],
    after: ["Complete this contract and we'll send more work your way."],
    objectives: [[0, 'Deliver 0/6 SCU of Ship Ammunition to Area1'], [1, 'Collect Ship Ammunition from CRU-L5 B']],
    expect: { title: 'Red Wind Seeking New Haulers', credits: 52500, faction: 'Red Wind Linehaul', box: 4, lines: [['Ship Ammunition', 6, CRU5, 'Area18']] },
  },
  {
    id: 'F02', why: 'A two-word title.',
    title: 'Cargo Run', reward: '¤ 18,250', by: 'Covalex Independent Contractors',
    prose: std(2), pickups: ['Freight elevator at Port Tressler above microTech.'], dropoffs: ['Freight elevator at New Babbage on microTech.'], after: [],
    objectives: [[0, 'Collect Stims from Port Tressler.'], [1, 'Deliver 0/4 SCU of Stims to New Babbage.']],
    expect: { title: 'Cargo Run', credits: 18250, faction: 'Covalex Independent Contractors', box: 2, lines: [['Stims', 4, 'Port Tressler', 'New Babbage']] },
  },
  {
    id: 'F03', why: 'The description itself mentions an amount "of" something "to" somewhere.',
    title: 'Rookie Rank - Local Small Cargo Haul', reward: '¤ 31,000', by: 'Covalex Independent Contractors',
    prose: ['Last month we moved 12 SCU of Scrap to a buyer in a hurry and', 'it went badly. This time the load is in 2 SCU cargo containers.'],
    pickups: ['Freight elevator at Everus Harbor above Hurston.'], dropoffs: ['Freight elevator at Lorville on Hurston.'], after: [],
    objectives: [[0, 'Collect Medical Supplies from Everus Harbor.'], [1, 'Deliver 0/8 SCU of Medical Supplies to Lorville.']],
    expect: { title: 'Rookie Rank - Local Small Cargo Haul', credits: 31000, box: 2, lines: [['Medical Supplies', 8, 'Everus Harbor', 'Lorville']] },
  },
  {
    id: 'F04', why: 'A description line that starts with the word "Reward".',
    title: 'Junior Rank - Solar Medium Cargo Haul', reward: '¤ 96,750', by: 'Ling Family Hauling',
    prose: std(8).concat(['Reward is paid in full on delivery.']),
    pickups: ['Freight elevator at Baijini Point above ArcCorp.'], dropoffs: ['Freight elevator at Everus Harbor above Hurston.'], after: [],
    objectives: [[0, 'Collect Processed Food from Baijini Point.'], [1, 'Deliver 0/24 SCU of Processed Food to Everus Harbor.']],
    expect: { title: 'Junior Rank - Solar Medium Cargo Haul', credits: 96750, faction: 'Ling Family Hauling', box: 8, lines: [['Processed Food', 24, 'Baijini Point', 'Everus Harbor']] },
  },
  {
    id: 'F05', why: 'Two pick ups, two cargo types, one shared drop off. Collect is the parent line.',
    title: 'Rookie Rank - Solar Small Cargo Haul', reward: '¤ 42,000', by: 'Covalex Independent Contractors',
    prose: std(1), pickups: ['Freight elevator at CRU-L5 Beautiful Glen Station.', 'Freight elevator at CRU-L4 Shallow Fields Station.'],
    dropoffs: ['Freight elevator at CRU-L1 Ambitious Dream Station.'], after: [],
    objectives: [
      [0, 'Collect Waste from CRU-L5 Beautiful Glen Station.'], [1, 'Deliver 0/2 SCU of Waste to CRU-L1 Ambitious Dream Station.'],
      [0, 'Collect Waste from CRU-L4 Shallow Fields Station.'], [1, 'Deliver 0/3 SCU of Waste to CRU-L1 Ambitious Dream Station.'],
      [0, 'Collect Scrap from CRU-L5 Beautiful Glen Station.'], [1, 'Deliver 0/2 SCU of Scrap to CRU-L1 Ambitious Dream Station.'],
      [0, 'Collect Scrap from CRU-L4 Shallow Fields Station.'], [1, 'Deliver 0/3 SCU of Scrap to CRU-L1 Ambitious Dream Station.'],
    ],
    expect: { credits: 42000, box: 1, lines: [['Waste', 2, CRU5, CRU1], ['Waste', 3, CRU4, CRU1], ['Scrap', 2, CRU5, CRU1], ['Scrap', 3, CRU4, CRU1]] },
  },
  {
    id: 'F06', why: 'An accepted contract part way through: 2 of 5 delivered at one stop, another stop finished.',
    title: 'Experienced Rank - Local Small Cargo Haul', reward: '¤ 61,500', by: 'Covalex Independent Contractors',
    prose: ['They will be packaged up in containers 4', 'SCU or smaller.'], pickups: [],
    dropHeader: 'DROP OFF LOCATIONS (ANY ORDER)',
    dropoffs: ['- Freight elevator at ArcCorp Mining Area 045 on Wala', '- Freight elevator at ArcCorp Mining Area 048 on Wala'], after: ['Thanks again for the help.'],
    objectives: [[0, 'Collect Stims from Baijini Point.'], [1, 'Deliver 2/5 SCU to ArcCorp Mining Area 045.'], [1, 'Deliver 3/3 SCU to ArcCorp Mining Area 048.']],
    expect: { credits: 61500, box: 4, lines: [['Stims', 3, 'Baijini Point', 'ArcCorp Mining Area 045']], warn: /1 of 2 loads are already delivered/ },
  },
  {
    id: 'F07', why: 'Every load already delivered.',
    title: 'Rookie Rank - Local Small Cargo Haul', reward: '¤ 20,000', by: 'Covalex Independent Contractors',
    prose: std(1), pickups: ['Freight elevator at Port Tressler above microTech.'], dropoffs: ['Freight elevator at New Babbage on microTech.'], after: [],
    objectives: [[0, 'Collect Quartz from Port Tressler.'], [1, 'Deliver 4/4 SCU of Quartz to New Babbage.']],
    expect: { credits: 20000, box: 1, lines: [], warn: /Every load on this contract is already delivered/ },
  },
  {
    id: 'F08', why: 'A very large load and a seven-figure reward (Hull-size job).',
    title: 'Master Rank - Interstellar Bulk Cargo Haul', reward: '¤ 1,250,000', by: 'Ling Family Hauling',
    prose: std(32), pickups: ['Freight elevator at Everus Harbor above Hurston.'], dropoffs: ['Freight elevator at Baijini Point above ArcCorp.'], after: [],
    objectives: [[0, 'Collect Titanium from Everus Harbor.'], [1, 'Deliver 0/1,152 SCU of Titanium to Baijini Point.']],
    expect: { credits: 1250000, box: 32, lines: [['Titanium', 1152, 'Everus Harbor', 'Baijini Point']] },
  },
  {
    id: 'F09', why: 'One pick up, different cargo to different drop offs, no Collect line per load.',
    title: 'Junior Rank - Local Medium Cargo Haul', reward: '¤ 74,300', by: 'Red Wind Linehaul',
    prose: std(4), pickups: ['Freight elevator at Baijini Point above ArcCorp.'],
    dropoffs: ['Freight elevator at Area18 on ArcCorp.', 'Freight elevator at ArcCorp Mining Area 141 on Daymar.'], after: [],
    objectives: [[0, 'Collect Steel from Baijini Point.'], [0, 'Collect Hydrogen Fuel from Baijini Point.'],
      [0, 'Deliver 0/8 SCU of Steel to Area18.'], [0, 'Deliver 0/12 SCU of Hydrogen Fuel to ArcCorp Mining Area 141.']],
    expect: { credits: 74300, box: 4, lines: [['Steel', 8, 'Baijini Point', 'Area18'], ['Hydrogen Fuel', 12, 'Baijini Point', 'ArcCorp Mining Area 141']] },
  },
  {
    id: 'F10', why: 'A cargo name with a dash and number in it.',
    title: 'Senior Rank - Solar Medium Cargo Haul', reward: '¤ 133,000', by: 'Red Wind Linehaul',
    prose: std(8), pickups: ['Freight elevator at HUR-L1 Green Glade Station.'], dropoffs: ['Freight elevator at Everus Harbor above Hurston.'], after: [],
    objectives: [[0, 'Collect Ship Ammunition - Size 4 from HUR-L1 Green Glade Station.'], [1, 'Deliver 0/16 SCU of Ship Ammunition - Size 4 to Everus Harbor.']],
    expect: { credits: 133000, box: 8, lines: [['Ship Ammunition - Size 4', 16, 'HUR-L1 Green Glade Station', 'Everus Harbor']] },
  },
  {
    id: 'F11', why: 'A route into another system (Stanton to Pyro).',
    title: 'Senior Rank - Interstellar Small Cargo Haul', reward: '¤ 210,000', by: 'Ling Family Hauling',
    prose: std(2), pickups: ['Freight elevator at Port Tressler above microTech.'], dropoffs: ['Freight elevator at Checkmate in Pyro.'], after: [],
    objectives: [[0, 'Collect Agricultural Supplies from Port Tressler.'], [1, 'Deliver 0/10 SCU of Agricultural Supplies to Checkmate.']],
    expect: { credits: 210000, box: 2, lines: [['Agricultural Supplies', 10, 'Port Tressler', 'Checkmate']] },
  },
  {
    id: 'F12', why: 'Two look-alike outposts that differ by one digit (045 and 048), both as drop offs.',
    title: 'Rookie Rank - Planetary Small Cargo Haul', reward: '¤ 27,500', by: 'Covalex Independent Contractors',
    prose: std(1), pickups: ['Freight elevator at Baijini Point above ArcCorp.'],
    dropoffs: ['Freight elevator at ArcCorp Mining Area 045 on Wala.', 'Freight elevator at ArcCorp Mining Area 048 on Wala.'], after: [],
    objectives: [[0, 'Collect Stims from Baijini Point.'], [1, 'Deliver 0/2 SCU of Stims to ArcCorp Mining Area 045.'], [1, 'Deliver 0/3 SCU of Stims to ArcCorp Mining Area 048.']],
    expect: { credits: 27500, box: 1, lines: [['Stims', 2, 'Baijini Point', 'ArcCorp Mining Area 045'], ['Stims', 3, 'Baijini Point', 'ArcCorp Mining Area 048']] },
  },
  {
    id: 'F13', why: 'Nyx Gateway exists in Stanton and in Pyro. Rule (Casey, 24 Nov): it is the one in the system where the contract was accepted. This contract is taken in Stanton.',
    title: 'Senior Rank - Solar Small Cargo Haul', reward: '¤ 88,000', by: 'Ling Family Hauling',
    prose: std(2), pickups: ['Freight elevator at Port Tressler above microTech.'], dropoffs: ['Freight elevator at Nyx Gateway.'], after: [],
    objectives: [[0, 'Collect Quartz from Port Tressler.'], [1, 'Deliver 0/6 SCU of Quartz to Nyx Gateway.']],
    expect: { credits: 88000, box: 2, lines: [['Quartz', 6, 'Port Tressler', 'Nyx Gateway']], dropSystem: 'Stanton System' },
  },
  {
    id: 'F14', why: 'No reward on screen and no box size stated. Both must be flagged, not guessed.',
    title: 'Rookie Rank - Local Small Cargo Haul', reward: null, by: 'Covalex Independent Contractors',
    prose: ['A quick one if you are nearby.'], pickups: ['Freight elevator at Everus Harbor above Hurston.'], dropoffs: ['Freight elevator at Lorville on Hurston.'], after: [],
    objectives: [[0, 'Collect Scrap from Everus Harbor.'], [1, 'Deliver 0/3 SCU of Scrap to Lorville.']],
    expect: { credits: null, box: null, lines: [['Scrap', 3, 'Everus Harbor', 'Lorville']], warn: /Reward not found/, warn2: /Container size not found/ },
  },
  {
    id: 'F15', why: 'A place the app cannot know (made-up name). It must stay unmatched and be flagged, never matched to something real.',
    title: 'Rookie Rank - Local Small Cargo Haul', reward: '¤ 15,000', by: 'Covalex Independent Contractors',
    prose: std(1), pickups: ['Freight elevator at Everus Harbor above Hurston.'], dropoffs: ['Freight elevator at Zebulon Relay Kappa.'], after: [],
    objectives: [[0, 'Collect Scrap from Everus Harbor.'], [1, 'Deliver 0/3 SCU of Scrap to Zebulon Relay Kappa.']],
    expect: { credits: 15000, box: 1, lines: [['Scrap', 3, 'Everus Harbor', null]] },
  },
  {
    id: 'F16', why: 'The same load listed on two rows with identical wording (two real, separate loads).',
    title: 'Junior Rank - Local Small Cargo Haul', reward: '¤ 36,000', by: 'Red Wind Linehaul',
    prose: std(2), pickups: ['Freight elevator at Port Tressler above microTech.'], dropoffs: ['Freight elevator at New Babbage on microTech.'], after: [],
    objectives: [[0, 'Collect Stims from Port Tressler.'], [1, 'Deliver 0/4 SCU of Stims to New Babbage.'], [1, 'Deliver 0/4 SCU of Stims to New Babbage.']],
    expect: { credits: 36000, box: 2, lines: [['Stims', 4, 'Port Tressler', 'New Babbage'], ['Stims', 4, 'Port Tressler', 'New Babbage']] },
  },
];
