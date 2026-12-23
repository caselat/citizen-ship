// Main process: owns the window, files, network and text recognition.
// The interface lives in src/ and talks to this file through preload.js.
const { app, BrowserWindow, ipcMain, clipboard, dialog, nativeImage, desktopCapturer, screen, Tray, Menu } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ocr = require('./ocr');

const sync = require('./sync');
const trade = require('./src/core/trade.js');
const SELFTEST_DIR = process.env.HC_SELFTEST || '';

let win = null;

app.setName('Citizen Ship');
// Saved data lives in a fixed folder name, so it does not depend on how the app is started.
if (SELFTEST_DIR) app.setPath('userData', path.join(SELFTEST_DIR, 'userdata'));
else app.setPath('userData', path.join(app.getPath('appData'), 'citizen-ship'));

// The app used to be called Hauler Copilot. Bring its saved data across once.
function migrateOldData() {
  if (SELFTEST_DIR) return;
  try {
    const fresh = statePath();
    const old = path.join(app.getPath('appData'), 'hauler-copilot', 'state.json');
    if (!fs.existsSync(fresh) && fs.existsSync(old)) {
      fs.mkdirSync(path.dirname(fresh), { recursive: true });
      fs.copyFileSync(old, fresh);
    }
  } catch (error) {
    // Not fatal: the app simply starts with empty data.
  }
}

function statePath() {
  return path.join(app.getPath('userData'), 'state.json');
}

// Where the window was last: its screen, size, and whether it filled the
// screen. Reopened there, as long as that screen is still plugged in.
function windowStatePath() { return path.join(app.getPath('userData'), 'window.json'); }
function savedWindow() {
  if (SELFTEST_DIR) return null;
  try {
    const w = JSON.parse(fs.readFileSync(windowStatePath(), 'utf8'));
    const b = w && w.bounds;
    if (!b || ![b.x, b.y, b.width, b.height].every(Number.isFinite)) return null;
    const { screen } = require('electron');
    // Still on a screen: the window's middle is inside one that is connected now.
    const mx = b.x + b.width / 2, my = b.y + b.height / 2;
    const on = screen.getAllDisplays().some((d) => mx >= d.bounds.x && mx < d.bounds.x + d.bounds.width && my >= d.bounds.y && my < d.bounds.y + d.bounds.height);
    return on ? w : null;
  } catch (_) { return null; }
}
function keepWindowState() {
  let timer = null;
  const save = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!win || win.isDestroyed() || SELFTEST_DIR) return;
      const state = { bounds: win.getNormalBounds(), maximized: win.isMaximized(), fullScreen: win.isFullScreen() };
      try { fs.writeFileSync(windowStatePath(), JSON.stringify(state)); } catch (_) { /* best effort */ }
    }, 400);
  };
  for (const e of ['resize', 'move', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) win.on(e, save);
  win.on('close', save);
}

function createWindow() {
  // Self-test only: HC_SELFTEST_SIZE=1100x900 checks a layout at another window size.
  const [testWidth, testHeight] = SELFTEST_DIR && /^\d+x\d+$/.test(process.env.HC_SELFTEST_SIZE || '') ? process.env.HC_SELFTEST_SIZE.split('x').map(Number) : [];
  const last = savedWindow();
  win = new BrowserWindow({
    width: testWidth || (last ? last.bounds.width : 1280),
    height: testHeight || (last ? last.bounds.height : 820),
    ...(last ? { x: last.bounds.x, y: last.bounds.y } : {}),
    // Low enough for a Xeneon Edge strip (720 high, less a taskbar).
    minWidth: 1000,
    minHeight: 560,
    title: 'Citizen Ship',
    icon: path.join(__dirname, 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    backgroundColor: '#0a0a0a',
    // Windows: no system title bar. The app's own header is the bar, and the
    // window buttons sit in its corner in the app's colours (see window:ground).
    ...(process.platform === 'win32' ? { titleBarStyle: 'hidden', titleBarOverlay: { color: '#0a0a0a', symbolColor: '#f8f8f8', height: 44 } } : {}),
    // backgroundThrottling off: the app sits behind the game while it keeps frames of an accepted
    // contract at set moments, and a throttled window would keep them late.
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false },
  });
  if (last && last.maximized) win.maximize();
  if (last && last.fullScreen) win.setFullScreen(true);
  keepWindowState();
  // F11: fill the screen, hiding the title bar and any taskbar. F11 again to leave.
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); event.preventDefault(); }
  });
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  // Links never open inside the app window.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
}

// Keep the game focused: the window can be clicked and touched without
// taking focus, so the game keeps its sound and your controls. Typing into
// the app does not work while it is on.
// Game telemetry: the game's own local feed, read-only. The reader lives in the telemetry folder,
// which is kept on the PC and is not part of the published app: without it, the setting is not shown.
let telemetry = null;
try { telemetry = require('./telemetry'); } catch (_) { telemetry = null; }
let telemetryReader = null;
ipcMain.handle('telemetry:available', () => !!telemetry);
ipcMain.handle('telemetry:set', (_event, config) => {
  if (!telemetry) return;
  if (!telemetryReader) telemetryReader = telemetry.create((message) => { if (win && !win.isDestroyed()) win.webContents.send('telemetry:update', message); });
  telemetryReader.set(config || {});
});
ipcMain.handle('telemetry:sample', () => (telemetryReader ? telemetryReader.sample() : null));

ipcMain.handle('window:focusable', (_event, focusable) => {
  if (!win || win.isDestroyed()) return;
  win.setFocusable(!!focusable);
  if (focusable) win.focus(); // pressed into a text box: take the keyboard now
});

// Tray icon by the clock: a way back to the window that always works, even while
// "Keep game focused" stops the window being clicked into or shown on the taskbar.
let tray = null;
let trayFocusOn = false;
function showWindow() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.moveTop();
}
function trayMenu() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Show Citizen Ship', click: showWindow },
    { label: 'Keep game focused', type: 'checkbox', checked: trayFocusOn, click: () => { if (win && !win.isDestroyed()) win.webContents.send('tray:toggle-focus'); } },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() },
  ]));
}
function createTray() {
  if (SELFTEST_DIR || tray) return;
  try {
    tray = new Tray(path.join(__dirname, 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png'));
    tray.setToolTip('Citizen Ship');
    tray.on('click', showWindow);
    trayMenu();
  } catch (_) { tray = null; /* no tray on this system: the app works without it */ }
}
ipcMain.handle('tray:focus', (_event, on) => { trayFocusOn = !!on; trayMenu(); });

// The window buttons follow the app's light or dark ground.
ipcMain.handle('window:ground', (_event, dark) => {
  if (process.platform !== 'win32' || !win || win.isDestroyed() || !win.setTitleBarOverlay) return;
  win.setTitleBarOverlay(dark ? { color: '#0a0a0a', symbolColor: '#f8f8f8' } : { color: '#f8f8f8', symbolColor: '#0a0a0a' });
  win.setBackgroundColor(dark ? '#0a0a0a' : '#f8f8f8');
});

// ---- Saved data -----------------------------------------------------------

ipcMain.handle('state:load', () => {
  try {
    return JSON.parse(fs.readFileSync(statePath(), 'utf8'));
  } catch (error) {
    return null;
  }
});

ipcMain.handle('state:save', (_event, state) => {
  const file = statePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + '.tmp', JSON.stringify(state));
  fs.renameSync(file + '.tmp', file);
  return true;
});

// ---- Data sync: fetched by sync.js, shared with the web build ----------------
ipcMain.handle('ships:sync', (event) => sync.syncShips((count) => event.sender.send('ships:progress', count)));
ipcMain.handle('locations:sync', () => sync.syncLocations());
ipcMain.handle('commodities:sync', () => sync.syncCommodities());
ipcMain.handle('trade:sync', () => sync.syncTrade());
ipcMain.handle('loadout:sync', (_event, uuid) => sync.syncLoadout(uuid));
ipcMain.handle('weapons:sync', () => sync.syncWeapons());
ipcMain.handle('missions:sync', () => sync.syncMissions());

// ---- Game.log ---------------------------------------------------------------
// Follows Star Citizen's Game.log while the app is open and sends what it finds
// (see src/core/gamelog.js) to the window. The file is only ever opened for
// reading. The game starts a fresh Game.log each session; that is noticed when
// the file is replaced or gets shorter, and it is then read from the start.

const gamelogCore = require('./src/core/gamelog.js');
// The capture sounds play while the game has focus, with no click in the app first.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
const GAME_LOG_DEFAULT = 'C:\\Program Files\\Roberts Space Industries\\StarCitizen\\LIVE\\Game.log';
let logWatch = null; // { path, offset, rest (Buffer), id, listener }

function sendLog(message) {
  if (win && !win.isDestroyed()) win.webContents.send('gamelog:events', message);
}

function stopLog() {
  if (!logWatch) return;
  fs.unwatchFile(logWatch.path, logWatch.listener);
  logWatch = null;
}

// Reads whatever was added since last time.
function readLog() {
  const watch = logWatch;
  if (!watch) return;
  let stat;
  try {
    stat = fs.statSync(watch.path);
  } catch (error) {
    sendLog({ status: 'missing', path: watch.path });
    return;
  }
  const id = stat.ino + ':' + stat.birthtimeMs;
  const reset = watch.id !== id || stat.size < watch.offset;
  if (reset) { watch.offset = 0; watch.rest = Buffer.alloc(0); watch.id = id; }
  if (stat.size === watch.offset) { if (reset) sendLog({ status: 'reading', path: watch.path, reset, events: [] }); return; }
  let fd = null;
  try {
    fd = fs.openSync(watch.path, 'r');
    const length = stat.size - watch.offset;
    const buffer = Buffer.alloc(length);
    const read = fs.readSync(fd, buffer, 0, length, watch.offset);
    watch.offset += read;
    const all = Buffer.concat([watch.rest, buffer.subarray(0, read)]);
    // Only whole lines: a line still being written waits for the next read.
    const end = all.lastIndexOf(10);
    watch.rest = end >= 0 ? all.subarray(end + 1) : all;
    const lines = end >= 0 ? all.subarray(0, end).toString('utf8').split(/\r?\n/) : [];
    sendLog({ status: 'reading', path: watch.path, reset, events: gamelogCore.parseLines(lines) });
  } catch (error) {
    sendLog({ status: 'error', path: watch.path, error: String((error && error.message) || error) });
  } finally {
    if (fd !== null) fs.closeSync(fd);
  }
}

// The version in package.json, shown beside the name so Casey and Claude can tell which build is running.
ipcMain.handle('app:version', () => app.getVersion());

ipcMain.handle('gamelog:default', () => (process.platform === 'win32' && fs.existsSync(GAME_LOG_DEFAULT) ? GAME_LOG_DEFAULT : null));

ipcMain.handle('gamelog:pick', async () => {
  const result = await dialog.showOpenDialog(win, {
    title: 'Choose Game.log',
    defaultPath: process.platform === 'win32' ? path.dirname(GAME_LOG_DEFAULT) : undefined,
    filters: [{ name: 'Game log', extensions: ['log'] }],
    properties: ['openFile'],
  });
  return result.canceled || !result.filePaths.length ? null : result.filePaths[0];
});

ipcMain.handle('gamelog:start', (_event, file) => {
  stopLog();
  if (!file || !fs.existsSync(file)) return { ok: false, missing: true };
  const listener = () => readLog();
  logWatch = { path: file, offset: 0, rest: Buffer.alloc(0), id: null, listener };
  fs.watchFile(file, { interval: 1000 }, listener);
  readLog();
  return { ok: true };
});

ipcMain.handle('gamelog:stop', () => { stopLog(); return { ok: true }; });

// ---- Screenshot reading -----------------------------------------------------

// Two cleaned-up copies for the basic reader: enlarged greyscale negative, and
// enlarged black-on-white threshold. Bright game text becomes dark on light.
function tesseractVariants(image, dir) {
  const size = image.getSize();
  const big = image.resize({ width: size.width * 2, height: size.height * 2, quality: 'best' });
  const { width, height } = big.getSize();
  const source = big.toBitmap(); // BGRA
  const variants = [];
  for (const mode of ['negative', 'threshold']) {
    const out = Buffer.alloc(source.length);
    for (let i = 0; i < source.length; i += 4) {
      const grey = (source[i] * 0.114 + source[i + 1] * 0.587 + source[i + 2] * 0.299) | 0;
      const value = mode === 'negative' ? 255 - grey : grey > 140 ? 0 : 255;
      out[i] = out[i + 1] = out[i + 2] = value;
      out[i + 3] = 255;
    }
    const file = path.join(dir, 'ocr-' + mode + '.png');
    fs.writeFileSync(file, nativeImage.createFromBitmap(out, { width, height }).toPNG());
    variants.push({ path: file, width, height });
  }
  return variants;
}

// Debug mode (Settings, off by default). While on, every read is saved under checks/reads
// (reader, seconds, each line with its position) with the picture it came from, and the
// Debug report button shows. While off, a captured screenshot is read and thrown away.
// checks/ sits beside the app when run from the project folder, and in the user's app data
// folder in the installed app (whose own folder is not for writing).
let debugOn = false;
const CHECKS_DIR = app.isPackaged ? path.join(app.getPath('userData'), 'checks') : path.join(__dirname, 'checks');
const READS_DIR = path.join(CHECKS_DIR, 'reads');
const KEEP_PICTURES = 30; // debug pictures are about 12 MB each: only the latest are kept
ipcMain.handle('debug:set', (_event, on) => { debugOn = !!on; return debugOn; });
let readCount = 0;
function logRead(label, result, seconds, meta) {
  try {
    if (!debugOn) return;
    fs.mkdirSync(READS_DIR, { recursive: true });
    const name = String(label || 'clipboard').replace(/\.[a-z]+$/i, '').replace(/[^a-z0-9-]+/gi, '_').slice(0, 60);
    const file = path.join(READS_DIR, new Date().toISOString().replace(/[:.]/g, '-') + '-' + String(++readCount).padStart(2, '0') + '-' + name + '.json');
    fs.writeFileSync(file, JSON.stringify(Object.assign({ source: label || 'clipboard', engine: result.engine, problems: result.problems, seconds }, meta ? { capture: meta } : {}, { lines: result.lines }), null, 1));
  } catch (error) {
    // The log is optional. A failure here must never stop a read.
  }
}

async function readContractImage(image, label, meta) {
  if (!image || image.isEmpty()) return { ok: false, error: 'No image found. Copy a screenshot first.' };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'citizen-ship-'));
  try {
    const file = path.join(dir, 'screenshot.png');
    fs.writeFileSync(file, image.toPNG());
    const started = Date.now();
    const result = await ocr.recognize(file, async () => tesseractVariants(image, dir), path.join(app.getPath('userData'), 'ocr-cache'));
    const size = image.getSize();
    const preview = image.resize({ width: Math.min(900, size.width) }).toDataURL();
    // Shown in the status line, so a slow read can be traced to the reader that did it.
    const seconds = Math.round((Date.now() - started) / 100) / 10;
    logRead(label, result, seconds, meta);
    return { ok: true, engine: result.engine, problems: result.problems, lines: result.lines, preview, seconds };
  } catch (error) {
    return { ok: false, error: 'Text recognition failed: ' + ((error && error.message) || error) };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}


// ---- Reading the game's screen ---------------------------------------------------
// Asked for by the window when the game log says a hauling contract was just
// accepted. The window opens a live feed of the game window (the same kind of
// capture OBS makes; nothing touches the game), waits until the objectives stop
// typing in, and sends the final frame here to be read like a pasted screenshot.
// A feed gives a new frame at once. Asking Windows for full-size pictures of every
// window each time took about 2 s per frame (29 Nov 2026), too slow to watch the
// objectives type in.

// Which window or screen to watch. No pictures are made here, so this is quick.
// The Star Citizen window first; with avoidWindow (its feed came back black), or
// when no such window exists, the screen the mouse is on (the game keeps the
// pointer on its own screen).
// onlyGame: no screen in its place when the game is not running (the feed is kept open only for the game).
ipcMain.handle('capture:source', async (_event, avoidWindow, onlyGame) => {
  try {
    const sources = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 0, height: 0 } });
    // More than one window can be called Star Citizen: the Easy Anti-Cheat start-up splash
    // (1200 x 674) is one (seen 29 Nov 2026). All are listed; the window keeps the big one.
    const games = sources.filter((source) => /^star citizen$/i.test(String(source.name).trim()));
    const game = games[0];
    if (game && !avoidWindow) return { ok: true, id: game.id, ids: games.map((g) => g.id), from: 'the Star Citizen window', kind: 'window' };
    if (!game && onlyGame) return { ok: false, error: 'Star Citizen is not running.' };
    const here = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    const own = sources.find((source) => source.id.startsWith('screen:') && String(source.display_id) === String(here.id)) || sources.find((source) => source.id.startsWith('screen:'));
    if (own) return { ok: true, id: own.id, from: 'the screen', kind: 'screen' };
    return { ok: false, error: 'No window or screen to capture.' };
  } catch (error) {
    return { ok: false, error: 'Could not find the game window: ' + ((error && error.message) || error) };
  }
});

// The final frame, as PNG bytes, read like a screenshot. meta (timings) is kept with the read.
ipcMain.handle('capture:read', async (_event, bytes, title, meta) => {
  try {
    const buffer = Buffer.from(bytes);
    // In debug mode, keep the picture beside the text read from it (the latest few only).
    try {
      if (debugOn) {
        fs.mkdirSync(READS_DIR, { recursive: true });
        fs.writeFileSync(path.join(READS_DIR, new Date().toISOString().replace(/[:.]/g, '-') + '-auto.png'), buffer);
        const pictures = fs.readdirSync(READS_DIR).filter((f) => f.endsWith('.png')).sort();
        for (const old of pictures.slice(0, Math.max(0, pictures.length - KEEP_PICTURES))) fs.rmSync(path.join(READS_DIR, old), { force: true });
      }
    } catch (error) {
      // Optional. Never stops the read.
    }
    return await readContractImage(nativeImage.createFromBuffer(buffer), 'auto ' + String(title || ''), meta);
  } catch (error) {
    return { ok: false, error: 'Could not read the captured screen: ' + ((error && error.message) || error) };
  }
});

ipcMain.handle('ocr:clipboard', () => readContractImage(clipboard.readImage()));

ipcMain.handle('ocr:file', async () => {
  const picked = await dialog.showOpenDialog(win, {
    title: 'Choose a contract screenshot',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg'] }],
  });
  if (picked.canceled || !picked.filePaths.length) return { ok: false, cancelled: true };
  if (picked.filePaths.length === 1) return readContractImage(nativeImage.createFromPath(picked.filePaths[0]), path.basename(picked.filePaths[0]));
  // Several files: read each in turn and return them together.
  const results = [];
  for (const file of picked.filePaths.slice(0, 20)) results.push(await readContractImage(nativeImage.createFromPath(file), path.basename(file)));
  // More than 20 were chosen: say so, never drop them silently.
  return { ok: true, results, notRead: Math.max(0, picked.filePaths.length - 20) };
});

// ---- Import / export ---------------------------------------------------------

ipcMain.handle('data:export', async (_event, data) => {
  const picked = await dialog.showSaveDialog(win, {
    title: 'Export data',
    defaultPath: 'citizen-ship.json',
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });
  if (picked.canceled || !picked.filePath) return { ok: false, cancelled: true };
  fs.writeFileSync(picked.filePath, JSON.stringify(data, null, 2));
  return { ok: true, name: path.basename(picked.filePath) };
});

ipcMain.handle('data:import', async () => {
  const picked = await dialog.showOpenDialog(win, {
    title: 'Import data',
    properties: ['openFile'],
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });
  if (picked.canceled || !picked.filePaths.length) return { ok: false, cancelled: true };
  try {
    return { ok: true, name: path.basename(picked.filePaths[0]), data: JSON.parse(fs.readFileSync(picked.filePaths[0], 'utf8')) };
  } catch (error) {
    return { ok: false, error: 'That file is not valid JSON.' };
  }
});

// ---- Debug report (developer use) ---------------------------------------------
// Offered only while the folder checks/ exists in the project, so a shipped copy
// without it never shows the button. A report is one folder under
// checks/reports: report.json (jobs, plan, settings) and pictures of the tabs.
// Nothing leaves this computer.
const reportDir = (stamp) => path.join(CHECKS_DIR, 'reports', String(stamp).replace(/[^a-z0-9-]/gi, '').slice(0, 40) || 'report');
ipcMain.handle('debug:available', () => debugOn);
ipcMain.handle('debug:save', (_event, stamp, report) => {
  if (!debugOn) return { ok: false, error: 'Debug mode is off.' };
  try {
    fs.mkdirSync(reportDir(stamp), { recursive: true });
    fs.writeFileSync(path.join(reportDir(stamp), 'report.json'), JSON.stringify(report, null, 1));
    return { ok: true, folder: app.isPackaged ? reportDir(stamp) : path.relative(__dirname, reportDir(stamp)) };
  } catch (error) {
    return { ok: false, error: String((error && error.message) || error) };
  }
});
ipcMain.handle('debug:shot', async (_event, stamp, name) => {
  if (!debugOn || !win) return false;
  try {
    fs.mkdirSync(reportDir(stamp), { recursive: true });
    const image = await win.webContents.capturePage();
    fs.writeFileSync(path.join(reportDir(stamp), String(name).replace(/[^a-z0-9-]/gi, '') + '.png'), image.toPNG());
    return true;
  } catch (error) {
    return false;
  }
});

// ---- Self-test (developer use: HC_SELFTEST=<folder> npm start) ---------------

ipcMain.handle('selftest:info', () => {
  if (!SELFTEST_DIR) return null;
  const imagePath = path.join(SELFTEST_DIR, 'input.png');
  const vehiclesPath = path.join(SELFTEST_DIR, 'vehicles.json');
  const vehicles = fs.existsSync(vehiclesPath) ? JSON.parse(fs.readFileSync(vehiclesPath, 'utf8')).map(slim) : null;
  const locationsPath = path.join(SELFTEST_DIR, 'locations.json');
  const locations = fs.existsSync(locationsPath) ? JSON.parse(fs.readFileSync(locationsPath, 'utf8')) : null;
  const loadoutsPath = path.join(SELFTEST_DIR, 'loadouts.json');
  const loadouts = fs.existsSync(loadoutsPath) ? JSON.parse(fs.readFileSync(loadoutsPath, 'utf8')) : null;
  const weaponsPath = path.join(SELFTEST_DIR, 'weapons.json');
  const weapons = fs.existsSync(weaponsPath) ? JSON.parse(fs.readFileSync(weaponsPath, 'utf8')) : null;
  // A file named plan-only in the folder: pictures of the plan and nothing else.
  const planOnly = fs.existsSync(path.join(SELFTEST_DIR, 'plan-only'));
  const loadoutOnly = fs.existsSync(path.join(SELFTEST_DIR, 'loadout-only'));
  const tradePath = path.join(SELFTEST_DIR, 'trade.json'); // { prices, terminals } as UEX sends them: pictures of the Trade tab only
  const tradeData = fs.existsSync(tradePath) ? JSON.parse(fs.readFileSync(tradePath, 'utf8')) : null;
  const tradeOnly = tradeData ? { prices: trade.trimPrices(tradeData.prices), terminals: trade.trimTerminals(tradeData.terminals), fetchedAt: Date.now() - 20 * 60 * 1000, ships: tradeData.ships || null, owned: tradeData.owned || null, amenities: tradeData.amenities || null } : null;
  return { image: fs.existsSync(imagePath), vehicles, locations, loadouts, weapons, planOnly, loadoutOnly, tradeOnly };
});
ipcMain.handle('selftest:ocr', () => readContractImage(nativeImage.createFromPath(path.join(SELFTEST_DIR, 'input.png'))));
ipcMain.handle('selftest:shot', async (_event, name) => {
  const image = await win.webContents.capturePage();
  fs.writeFileSync(path.join(SELFTEST_DIR, String(name).replace(/[^a-z0-9-]/gi, '') + '.png'), image.toPNG());
  return true;
});
ipcMain.handle('selftest:done', () => app.quit());

// ---- App lifecycle -------------------------------------------------------------

// Only one copy runs at a time, so two windows never overwrite each other's
// saved data. Opening the app again brings the existing window forward.
if (!SELFTEST_DIR && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
}

app.whenReady().then(() => {
  // Dock icon on a Mac when started from the launcher or from "npm start".
  migrateOldData();
  if (process.platform === 'darwin' && app.dock) {
    const dockIcon = nativeImage.createFromPath(path.join(__dirname, 'assets', 'icon.png'));
    if (!dockIcon.isEmpty()) app.dock.setIcon(dockIcon);
  }
  createWindow();
  createTray();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  ocr.shutdown().catch(() => {});
});
