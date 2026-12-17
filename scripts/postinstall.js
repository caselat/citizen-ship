// Runs after "npm install". Makes sure the Electron app runtime is on disk now,
// while there is still a connection (otherwise it downloads on first launch).
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const electronDir = path.join(__dirname, '..', 'node_modules', 'electron');
const installer = path.join(electronDir, 'install.js');

if (fs.existsSync(installer) && !fs.existsSync(path.join(electronDir, 'path.txt'))) {
  console.log('[setup] Downloading the Electron runtime (one time, about 100 MB)...');
  try {
    execFileSync(process.execPath, [installer], { stdio: 'inherit', cwd: electronDir });
  } catch (error) {
    console.log('[setup] Electron download failed: ' + error.message);
  }
}

