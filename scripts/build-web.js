// Builds the web version into a folder (default: site/), for GitHub Pages.
//   node scripts/build-web.js [out]
// The page is the desktop app's own src/ files plus src/web-api.js. Game data is
// fetched here (sync.js, the same code the desktop app uses) and saved as data/*.json
// beside the page, so the page never has to fetch from another site.
//
// Prices (UEX) are fetched every run. The wiki data (ships, places, missions, guns,
// loadouts) changes rarely, so with FULL unset it is copied from the live site and
// fetched only if the site has none yet. FULL=true fetches everything.
// Plain Node 20, no packages.
'use strict';
const fs = require('fs');
const path = require('path');
const sync = require('../sync');

const ROOT = path.join(__dirname, '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'site'));
const FULL = /^(1|true|yes)$/i.test(process.env.FULL || '');
const repo = process.env.GITHUB_REPOSITORY || 'caselat/citizen-ship';
const LIVE = process.env.LIVE_URL || 'https://' + repo.split('/')[0] + '.github.io/' + repo.split('/')[1] + '/data/';

const log = (...a) => console.log('[build-web]', ...a);
const write = (rel, value) => {
  const file = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
};
const copyDir = (from, to) => {
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) {
    const a = path.join(from, name), b = path.join(to, name);
    if (fs.statSync(a).isDirectory()) copyDir(a, b); else fs.copyFileSync(a, b);
  }
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// The copy already on the site, or null.
async function live(rel) {
  try {
    const r = await fetch(LIVE + rel);
    return r.ok ? await r.json() : null;
  } catch (error) {
    return null;
  }
}

// One data file: reused from the site unless FULL or missing there, else fetched.
async function file(rel, fetcher, good) {
  if (!FULL) {
    const kept = await live(rel);
    if (kept && good(kept)) { write('data/' + rel, kept); log('kept', rel); return kept; }
  }
  const fresh = await fetcher();
  if (good(fresh)) { write('data/' + rel, fresh); log('fetched', rel); return fresh; }
  // A failed fetch keeps the last good copy, if there is one.
  const kept = await live(rel);
  write('data/' + rel, kept && good(kept) ? kept : fresh);
  log('FAILED', rel, fresh && fresh.error, kept ? '(kept the old copy)' : '');
  return kept || fresh;
}

async function main() {
  fs.rmSync(OUT, { recursive: true, force: true });
  // The page: src/ as it is, with the font path made relative to the page.
  copyDir(path.join(ROOT, 'src'), OUT);
  copyDir(path.join(ROOT, 'assets', 'fonts'), path.join(OUT, 'assets', 'fonts'));
  const css = fs.readFileSync(path.join(OUT, 'styles.css'), 'utf8').replace(/url\("\.\.\/assets\//g, 'url("assets/');
  write('styles.css', css);
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  write('data/version.json', { version: pkg.version, builtAt: new Date().toISOString() });
  // Every script and the stylesheet carry the version, so a browser never mixes a new file with an old saved one.
  const page = fs.readFileSync(path.join(OUT, 'index.html'), 'utf8').replace(/(<script src="|<link rel="stylesheet" href=")([^"?]+)"/g, '$1$2?v=' + pkg.version + '"');
  fs.writeFileSync(path.join(OUT, 'index.html'), page);

  const ok = (key) => (r) => r && r.ok && Array.isArray(r[key]) && r[key].length > 0;
  const ships = await file('ships.json', () => sync.syncShips(), ok('vehicles'));
  await file('locations.json', () => sync.syncLocations(), ok('locations'));
  await file('missions.json', () => sync.syncMissions(), ok('missions'));
  await file('commodities.json', () => sync.syncCommodities(), ok('names'));
  await file('weapons.json', () => sync.syncWeapons(), ok('guns'));

  // Prices: every run.
  const prices = await sync.syncTrade();
  if (prices && prices.ok) { write('data/trade.json', prices); log('fetched trade.json'); }
  else { const kept = await live('trade.json'); write('data/trade.json', kept || prices); log('FAILED trade.json', prices && prices.error); }

  // Loadouts, one file per ship: fetched on a full run, else copied from the site.
  const list = (ships && ships.vehicles) || [];
  const items = new Map();
  let fetched = 0, kept = 0, failed = 0;
  for (const v of list) {
    const rel = 'loadouts/' + encodeURIComponent(v.uuid) + '.json';
    if (!FULL) {
      const old = await live(rel);
      if (old && old.ok) { write('data/' + rel, old); kept++; continue; }
    }
    const result = await sync.syncLoadout(v.uuid, items);
    if (result && result.ok) { write('data/' + rel, result); fetched++; } else failed++;
    await wait(150);
  }
  log('loadouts: fetched', fetched, 'kept', kept, 'failed', failed);
  write('.nojekyll', '');
  log('built', OUT, FULL ? '(full)' : '(prices)');
}

main().catch((error) => { console.error(error); process.exit(1); });
