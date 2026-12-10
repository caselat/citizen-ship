// Smoke run of src/app.js outside the window: fake page, fake bridge. Proves the
// code paths run without throwing. It cannot prove how anything looks.
const root = process.argv[2] || require("path").join(__dirname, "..");
const fs = require('fs');
const listeners = {};
const el = () => new Proxy(function () {}, { get: (t, k) => (k === 'innerHTML' || k === 'textContent' || k === 'value' ? '' : k === 'open' ? false : k === 'dataset' ? {} : k === 'style' ? {} : k === 'classList' ? { add() {}, remove() {}, toggle() {} } : k === 'querySelectorAll' ? () => [] : k === Symbol.toPrimitive ? () => '' : el()), set: (t, k, v) => { if (k === 'innerHTML' && typeof v === 'string') html.push(v); return true; }, apply: () => el() });
const html = [];
global.window = global;
global.document = { querySelector: () => el(), querySelectorAll: () => [], getElementById: () => el(), addEventListener: (n, f) => { (listeners[n] = listeners[n] || []).push(f); }, body: el(), documentElement: { scrollHeight: 2000, style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {} } };
global.requestAnimationFrame = (f) => setTimeout(f, 0);
global.innerWidth = 1280; global.innerHeight = 800; global.scrollY = 0; global.scrollTo = (x, y) => { global.scrollY = y; };
global.navigator = { clipboard: { writeText() {} } };
const L = (id, name, system, x) => ({ id, name, type: 'Manmade', system, parentID: null, x, y: 0, z: 0 });
const locs = [L('pt', 'Port Tressler', 'Stanton System', 1e9), L('nb', 'New Babbage', 'Stanton System', 2e9), L('bp', 'Baijini Point', 'Stanton System', 9e9), L('a141', 'ArcCorp Mining Area 141', 'Stanton System', 5e9), L('gs', 'Nyx Gateway', 'Stanton System', 7e9), L('gp', 'Nyx Gateway', 'Pyro System', 7e9)];
const st = (id) => ({ id, name: locs.find((l) => l.id === id).name, locationID: id, system: 'Stanton System' });
const ship = { id: 's1', name: 'TEST Eight', cargoCapacity: 8, maxContainerSCU: 4, benchmarkSeconds: 200, benchmarkFuel: 400, quantumSpeed: 2e8, hullHP: 1e4, isSpaceship: true, productionStatus: 'flight-ready' };
const job = (id, o) => Object.assign({ id, title: 'Junior Rank - Local Medium Cargo Haul', faction: 'Red Wind Linehaul', credits: 74300, rep: 0, riskLevel: 0, containerSize: 4, status: 'available', quantity: 8, cargoName: 'Steel', originStationID: 'bp', destinationStationID: 'a141', lines: [{ cargo: 'Steel', qty: 8, fromStationID: 'bp', toStationID: 'a141' }] }, o);
const saved = { ships: [ship], ownedShipIDs: ['s1'], locations: locs, jumps: [], stations: ['pt', 'nb', 'bp', 'a141'].map(st), currentLocationID: 'pt', lastSync: new Date().toISOString(), amenities: { x: [] }, missions: [{ title: 'x' }], commodities: ['Steel'],
  contracts: [job('j1', {}), job('j2', { title: '' }), job('j3', { credits: 0, rewardKnown: false, title: 'No Reward Job' }), job('j4', { title: 'Split Job', credits: 5000, quantity: 12, lines: [{ cargo: 'Stims', qty: 6, fromStationID: 'pt', toStationID: 'nb' }, { cargo: 'Waste', qty: 6, fromStationID: 'pt', toStationID: 'nb' }] })] };
const calls = [];
global.hc = new Proxy({}, { get: (t, k) => (...a) => { calls.push([k, a]); return Promise.resolve(k === 'loadState' ? saved : k === 'selfTest' ? null : k === 'debugAvailable' ? true : k === 'debugSave' ? { ok: true, folder: 'checks/reports/x' } : k === 'debugShot' ? true : k === 'onSyncProgress' ? undefined : { ok: false, cancelled: true }); } });
for (const m of ['scoring', 'catalogue', 'parser', 'locations', 'planner', 'missions', 'glyphs', 'loadout']) require(root + '/src/core/' + m + '.js');
require(root + '/src/app.js');
const click = (action, id) => listeners.click.forEach((f) => f({ target: { closest: () => ({ dataset: { action, id } }) }, preventDefault() {} }));
process.on('unhandledRejection', (e) => { console.log('UNHANDLED', e && e.stack); process.exit(1); });
setTimeout(async () => {
  for (const tab of ['jobs', 'plan', 'settings', 'fleet']) click('tab', tab);
  const page = html.join('\n');
  const has = (label, text) => console.log((page.includes(text) ? 'shown   ' : 'MISSING ') + label);
  has('reward shown as ?', '>?<small>aUEC'); has('reward note', 'Reward was not read'); has('rep unknown', 'Rep unknown'); has('duplicate warning', 'second copy of a job already here'); has('merge button', 'data-action="merge"');
  has('one-trip note on card', 'Too small for one trip'); has('loads wording', '2 loads, 2 cargo types'); has('debug button', 'data-action="debug-report"');
  has('asks if still here', 'Are you still at <strong>Port Tressler');
  html.length = 0; click('here-yes'); click('tab', 'plan'); console.log((html.join('').includes('Are you still at') ? 'WRONG   ' : 'ok      ') + 'question gone after Yes');
  html.length = 0; click('here-no'); click('tab', 'plan'); console.log((html.join('').includes('Where are you?') && !html.join('').includes('Best plan for') ? 'ok      ' : 'WRONG   ') + 'no plan until a place is chosen after No');
  click('debug-report');
  await new Promise((r) => setTimeout(r, 6000));
  const save = calls.find((c) => c[0] === 'debugSave');
  console.log('debugSave called:', !!save, '| pictures:', calls.filter((c) => c[0] === 'debugShot').map((c) => c[1][1]).join(' '));
  if (save) { const r = save[1][1]; JSON.stringify(r); console.log('report: jobs', r.jobs.length, '| plan ms', r.plan.millisecondsToWorkOut, '| plans', r.plan.plans.length, r.plan.plans[0] && r.plan.plans[0].ok, '| system', r.settings.systemIAmIn, '| twin of j2:', r.jobs.find((j) => j.id === 'j2').looksLikeSameContractAs); }
  const before = 4; click("merge", "j2"); await new Promise((r) => setTimeout(r, 1500));
  const st2 = calls.filter((c) => c[0] === 'saveState').pop();
  console.log('after merge, jobs saved:', st2 ? st2[1][0].contracts.map((c) => c.id + ':' + (c.title || '(no title)')).join(', ') : 'no save');
  process.exit(0);
}, 500);
