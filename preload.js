// The only bridge between the app window and the computer. The window cannot
// touch files or the network except through these functions.
const { contextBridge, ipcRenderer, webFrame } = require('electron');

contextBridge.exposeInMainWorld('hc', {
  loadState: () => ipcRenderer.invoke('state:load'),
  appVersion: () => ipcRenderer.invoke('app:version'),
  platform: process.platform,
  setGround: (dark) => ipcRenderer.invoke('window:ground', !!dark),
  setFocusable: (on) => ipcRenderer.invoke('window:focusable', !!on),
  // Game telemetry: the game's own local feed. config: { enabled, passphrase, port }.
  hasTelemetry: () => ipcRenderer.invoke('telemetry:available'),
  setTelemetry: (config) => ipcRenderer.invoke('telemetry:set', config),
  onTelemetry: (callback) => ipcRenderer.on('telemetry:update', (_event, message) => callback(message)),
  telemetrySample: () => ipcRenderer.invoke('telemetry:sample'),
  // The tray icon shows the Keep game focused setting and can flip it.
  reportGameFocus: (on) => ipcRenderer.invoke('tray:focus', !!on),
  onTrayFocusToggle: (callback) => ipcRenderer.on('tray:toggle-focus', () => callback()),
  // Big mode: the whole page scaled up. A wide screen stays wide (2560 / 1.35 is still past the wide layout's 1800).
  setZoom: (factor) => { const f = Number(factor); if (f >= 0.5 && f <= 2) webFrame.setZoomFactor(f); },
  saveState: (state) => ipcRenderer.invoke('state:save', state),
  syncShips: () => ipcRenderer.invoke('ships:sync'),
  syncLocations: () => ipcRenderer.invoke('locations:sync'),
  syncMissions: () => ipcRenderer.invoke('missions:sync'),
  syncCommodities: () => ipcRenderer.invoke('commodities:sync'),
  syncLoadout: (uuid) => ipcRenderer.invoke('loadout:sync', uuid),
  syncWeapons: () => ipcRenderer.invoke('weapons:sync'),
  onSyncProgress: (callback) => ipcRenderer.on('ships:progress', (_event, count) => callback(count)),
  // Star Citizen's Game.log, followed while the app is open. Read only.
  gameLogDefault: () => ipcRenderer.invoke('gamelog:default'),
  gameLogPick: () => ipcRenderer.invoke('gamelog:pick'),
  gameLogStart: (file) => ipcRenderer.invoke('gamelog:start', file),
  gameLogStop: () => ipcRenderer.invoke('gamelog:stop'),
  onGameLog: (callback) => ipcRenderer.on('gamelog:events', (_event, message) => callback(message)),
  // Reading the game's screen, only right after the log shows a contract accepted:
  // which window to watch, then the final frame (PNG bytes) to read like a screenshot.
  captureSource: (avoidWindow, onlyGame) => ipcRenderer.invoke('capture:source', !!avoidWindow, !!onlyGame),
  readCapture: (bytes, title, meta) => ipcRenderer.invoke('capture:read', bytes, title, meta),
  readClipboardContract: () => ipcRenderer.invoke('ocr:clipboard'),
  readImageFileContract: () => ipcRenderer.invoke('ocr:file'),
  exportData: (data) => ipcRenderer.invoke('data:export', data),
  importData: () => ipcRenderer.invoke('data:import'),
  // Developer aid, only offered while the checks folder exists (see main.js).
  debugAvailable: () => ipcRenderer.invoke('debug:available'),
  setDebug: (on) => ipcRenderer.invoke('debug:set', !!on),
  syncTrade: () => ipcRenderer.invoke('trade:sync'),
  debugSave: (stamp, report) => ipcRenderer.invoke('debug:save', stamp, report),
  debugShot: (stamp, name) => ipcRenderer.invoke('debug:shot', stamp, name),
  selfTest: () => ipcRenderer.invoke('selftest:info'),
  selfTestOcr: () => ipcRenderer.invoke('selftest:ocr'),
  selfTestShot: (name) => ipcRenderer.invoke('selftest:shot', name),
  selfTestDone: () => ipcRenderer.invoke('selftest:done'),
});
