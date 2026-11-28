// Downloads reference data from the Star Citizen Wiki API into ./reference/
// so the project can be worked on with no internet.
//
//   npm run fetch-reference
//
// Run it while online. It is safe to re-run. Every download is attempted
// separately, and reference/MANIFEST.md records what worked and what did not.
//
// Routes marked "confirmed" were seen working on 2026-11-22. Routes marked
// "attempt" follow the API's documented pattern but were NOT verified. If one
// fails, the manifest says so. Do not treat a failed route as real.
const fs = require('fs');
const os = require('os');
const path = require('path');

const API = 'https://api.star-citizen.wiki/api';
const OUT = path.join(__dirname, '..', 'reference');
const results = [];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function download(file, url, note) {
  const entry = { file, url, note, ok: false, detail: '' };
  results.push(entry);
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120000);
    const response = await fetch(url, { headers: { Accept: 'application/json' }, signal: controller.signal });
    const text = await response.text();
    clearTimeout(timer);
    if (!response.ok) {
      entry.detail = 'HTTP ' + response.status;
      console.log('FAILED  ' + file + '  (' + entry.detail + ')');
      return null;
    }
    const target = path.join(OUT, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text);
    entry.ok = true;
    entry.detail = (text.length / 1024).toFixed(0) + ' KB';
    console.log('saved   ' + file + '  (' + entry.detail + ')');
    await sleep(300);
    try {
      return JSON.parse(text);
    } catch (error) {
      return null;
    }
  } catch (error) {
    entry.detail = String((error && error.message) || error);
    console.log('FAILED  ' + file + '  (' + entry.detail + ')');
    return null;
  }
}

// The app's saved data, used to find which ships are ticked as owned.
function ownedShips() {
  const base =
    process.platform === 'darwin'
      ? path.join(os.homedir(), 'Library', 'Application Support')
      : process.platform === 'win32'
        ? process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming')
        : path.join(os.homedir(), '.config');
  try {
    const file = [path.join(base, 'citizen-ship', 'state.json'), path.join(base, 'hauler-copilot', 'state.json')].find((f) => fs.existsSync(f));
    const state = JSON.parse(fs.readFileSync(file, 'utf8'));
    const owned = new Set(state.ownedShipIDs || []);
    return (state.ships || []).filter((s) => owned.has(s.id)).map((s) => ({ id: s.id, name: s.name }));
  } catch (error) {
    return [];
  }
}

const safeName = (name) => String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const page = (resource, size, extra) => API + '/' + resource + '?page[size]=' + size + '&page[number]=1' + (extra || '');

async function main() {
  fs.mkdirSync(OUT, { recursive: true });

  // The full API description. The most useful single file: it lists every
  // route, filter and field name.
  await download('openapi.json', API + '/openapi', 'confirmed. Full API specification.');

  // One page of each resource, to show the real record shape.
  await download('vehicles-page1.json', page('vehicles', 5), 'confirmed. Five full ship records.');
  await download('vehicles-filters.json', API + '/vehicles/filters', 'confirmed route (listed on the developer page).');
  await download('missions-page1.json', page('missions', 50), 'confirmed route. Check for reward and reputation fields.');
  await download('missions-filters.json', API + '/missions/filters', 'confirmed route (in the API specification).');
  await download('locations-page1.json', page('locations', 200), 'confirmed route. Real station and location names.');
  await download('commodities-page1.json', page('commodities', 200), 'confirmed route.');
  await download('items-page1.json', page('items', 20), 'confirmed route. Item record shape.');
  await download('game-versions.json', API + '/game-versions', 'confirmed route (in the API specification).');
  await download('game-version-default.json', API + '/game-versions/default', 'confirmed route.');

  // Attempts: pattern-based, not verified.
  await download('items-filters.json', API + '/items/filters', 'ATTEMPT. Other resources have a /filters route; this one is unverified.');
  await download('locations-filters.json', API + '/locations/filters', 'ATTEMPT. Unverified.');
  await download(
    'items-quantum-drives-attempt.json',
    page('items', 200, '&filter[type]=QuantumDrive'),
    'ATTEMPT. "QuantumDrive" is a real item type value, but the filter[type] parameter is unverified. If the records are not all quantum drives, the filter was ignored.'
  );

  // Starmap positions and jump connections: the basis for quantum distance.
  await download('locations-positions.json', API + '/locations/positions', 'Route is in the API specification. Names, systems and x/y/z positions, plus jump connections.');

  // More location pages, since names are needed to correct misread screenshots.
  for (let n = 2; n <= 20; n++) {
    const body = await download('locations-page' + n + '.json', API + '/locations?page[size]=200&page[number]=' + n, 'confirmed route. Continuation.');
    if (!body || !Array.isArray(body.data) || body.data.length === 0) break;
  }

  // Full detail, including component slots, for each ship you own. This is the
  // raw material for a parts matrix.
  const owned = ownedShips();
  if (!owned.length) {
    console.log('\nNo owned ships found. Tick your ships in the app (Fleet tab), then run this again to fetch their component data.');
  }
  for (const ship of owned) {
    await download(
      path.join('owned-ships', safeName(ship.name) + '.json'),
      API + '/vehicles/' + ship.id + '?include=ports,components',
      'confirmed route and include values. Full record for ' + ship.name + ', with ports and components.'
    );
  }

  const lines = [
    '# Reference data',
    '',
    'Downloaded ' + new Date().toISOString() + ' from ' + API,
    'Source: api.star-citizen.wiki (credit required, non-commercial use only).',
    '',
    'Use these files as the ONLY source of truth for API routes and field names.',
    'A route marked FAILED or ATTEMPT below must not be assumed to work.',
    '',
    '| File | Result | Note |',
    '|---|---|---|',
  ].concat(results.map((r) => '| ' + r.file + ' | ' + (r.ok ? 'saved, ' + r.detail : 'FAILED, ' + r.detail) + ' | ' + r.note + ' |'));
  fs.writeFileSync(path.join(OUT, 'MANIFEST.md'), lines.join('\n') + '\n');

  const good = results.filter((r) => r.ok).length;
  console.log('\n' + good + ' of ' + results.length + ' downloads saved to ' + OUT);
  console.log('See reference/MANIFEST.md for the list.');
}

main();
