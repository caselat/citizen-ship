// Runs after "npm install". Makes sure everything needed to work OFFLINE is
// on disk now, while there is still a connection:
//   1. the Electron app runtime (otherwise it downloads on first launch)
//   2. the Apple Vision text reader (Mac only)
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

require('./build-ocr.js');
