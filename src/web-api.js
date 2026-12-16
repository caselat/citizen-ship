// The web version's stand-in for the desktop bridge (preload.js). In the desktop app
// window.hc already exists, so this file does nothing there.
//
// What changes in a browser:
//   - saved data lives in this browser (localStorage), with Export and Import as files
//   - game data comes from files next to the page (data/*.json), which a scheduled
//     GitHub job fetches from the Star Citizen wiki and UEX (scripts/build-web.js)
//   - Game.log is a file you pick each visit (Chrome and Edge), then read every second
//   - reading contracts off the screen is desktop only for now
(function () {
  'use strict';
  if (window.hc) return;

  const KEY = 'citizen-ship-state';
  const data = (name) => fetch('data/' + name, { cache: 'no-cache' }).then((r) => {
    if (!r.ok) throw new Error('No ' + name + ' on the site yet');
    return r.json();
  });
  const fail = (error) => ({ ok: false, error: String((error && error.message) || error) });
  const desktopOnly = () => Promise.resolve({ ok: false, error: 'Reading screenshots is in the desktop app only.' });

  // Game.log: picked once a visit, then read for what was added, once a second.
  let logHandle = null;
  let logTimer = null;
  let logListener = null;
  let logState = null; // { offset, rest, lastModified, size }
  const send = (message) => { if (logListener) logListener(message); };

  async function readLog() {
    if (!logHandle) return;
    let file;
    try {
      file = await logHandle.getFile();
    } catch (error) {
      send({ status: 'missing', path: logHandle.name });
      return;
    }
    // A new game session starts a fresh file: read it from the start.
    const reset = !logState || file.size < logState.offset;
    if (reset) logState = { offset: 0, rest: '' };
    if (file.size === logState.offset) { if (reset) send({ status: 'reading', path: logHandle.name, reset, events: [] }); return; }
    try {
      const text = await file.slice(logState.offset).text();
      logState.offset = file.size;
      const all = logState.rest + text;
      const end = all.lastIndexOf('\n');
      logState.rest = end >= 0 ? all.slice(end + 1) : all;
      const lines = end >= 0 ? all.slice(0, end).split(/\r?\n/) : [];
      send({ status: 'reading', path: logHandle.name, reset, events: window.HC.gamelog.parseLines(lines) });
    } catch (error) {
      send({ status: 'error', path: logHandle.name, error: String((error && error.message) || error) });
    }
  }

  function download(name, text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function pickFile(accept) {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file'; input.accept = accept;
      input.onchange = () => resolve(input.files && input.files[0] ? input.files[0] : null);
      input.click();
    });
  }

  window.hc = {
    platform: 'web',
    loadState: () => { try { return Promise.resolve(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch (error) { return Promise.resolve(null); } },
    saveState: (state) => {
      try { localStorage.setItem(KEY, JSON.stringify(state)); return Promise.resolve(true); }
      catch (error) { return Promise.resolve(false); } // full: the browser keeps about 5 MB
    },
    appVersion: () => data('version.json').then((v) => v.version + ' web').catch(() => 'web'),
    setZoom: (factor) => { const f = Number(factor); if (f >= 0.5 && f <= 2) document.documentElement.style.zoom = f; },

    // Game data, from the files the scheduled job keeps fresh.
    syncShips: () => data('ships.json').catch(fail),
    syncLocations: () => data('locations.json').catch(fail),
    syncMissions: () => data('missions.json').catch(fail),
    syncCommodities: () => data('commodities.json').catch(fail),
    syncWeapons: () => data('weapons.json').catch(fail),
    syncTrade: () => data('trade.json').catch(fail),
    syncLoadout: (uuid) => data('loadouts/' + encodeURIComponent(uuid) + '.json').catch(() => ({ ok: false, error: 'No loadout for this ship yet.' })),
    onSyncProgress: () => {},

    // Game.log
    gameLogDefault: () => Promise.resolve(null),
    gameLogPick: async () => {
      if (!window.showOpenFilePicker) { alert('Reading Game.log needs Chrome or Edge.'); return null; }
      try {
        const [handle] = await window.showOpenFilePicker({ types: [{ description: 'Game log', accept: { 'text/plain': ['.log'] } }] });
        logHandle = handle; logState = null;
        return handle.name;
      } catch (error) {
        return null; // cancelled
      }
    },
    gameLogStart: async () => {
      if (!logHandle) return { ok: false, missing: true };
      if (logTimer) clearInterval(logTimer);
      logTimer = setInterval(readLog, 1000);
      readLog();
      return { ok: true };
    },
    gameLogStop: () => { if (logTimer) clearInterval(logTimer); logTimer = null; return Promise.resolve({ ok: true }); },
    onGameLog: (callback) => { logListener = callback; },

    // Screenshots: desktop only for now (no captureSource, so auto capture stays off).
    readClipboardContract: desktopOnly,
    readImageFileContract: desktopOnly,

    exportData: (d) => { download('citizen-ship.json', JSON.stringify(d, null, 2)); return Promise.resolve({ ok: true, name: 'citizen-ship.json' }); },
    importData: async () => {
      const file = await pickFile('.json,application/json');
      if (!file) return { ok: false, cancelled: true };
      try { return { ok: true, name: file.name, data: JSON.parse(await file.text()) }; }
      catch (error) { return { ok: false, error: 'That file is not valid JSON.' }; }
    },

    selfTest: () => Promise.resolve(null),
  };
})();
