// The only bridge between the app window and the computer. The window cannot
// touch files or the network except through these functions.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('hc', {
  loadState: () => ipcRenderer.invoke('state:load'),
  saveState: (state) => ipcRenderer.invoke('state:save', state),
  syncShips: () => ipcRenderer.invoke('ships:sync'),
  syncLocations: () => ipcRenderer.invoke('locations:sync'),
  syncMissions: () => ipcRenderer.invoke('missions:sync'),
  syncCommodities: () => ipcRenderer.invoke('commodities:sync'),
  syncLoadout: (uuid) => ipcRenderer.invoke('loadout:sync', uuid),
  syncWeapons: () => ipcRenderer.invoke('weapons:sync'),
  onSyncProgress: (callback) => ipcRenderer.on('ships:progress', (_event, count) => callback(count)),
  readClipboardContract: () => ipcRenderer.invoke('ocr:clipboard'),
  readImageFileContract: () => ipcRenderer.invoke('ocr:file'),
  exportData: (data) => ipcRenderer.invoke('data:export', data),
  importData: () => ipcRenderer.invoke('data:import'),
  // Developer aid, only offered while the checks folder exists (see main.js).
  debugAvailable: () => ipcRenderer.invoke('debug:available'),
  debugSave: (stamp, report) => ipcRenderer.invoke('debug:save', stamp, report),
  debugShot: (stamp, name) => ipcRenderer.invoke('debug:shot', stamp, name),
  selfTest: () => ipcRenderer.invoke('selftest:info'),
  selfTestOcr: () => ipcRenderer.invoke('selftest:ocr'),
  selfTestShot: (name) => ipcRenderer.invoke('selftest:shot', name),
  selfTestDone: () => ipcRenderer.invoke('selftest:done'),
});
