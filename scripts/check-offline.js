// Run with: npm run check-offline
// Confirms the app can start and read screenshots with no internet.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
let ok = true;

function check(label, pass, fix) {
  console.log((pass ? 'ok    ' : 'MISSING ') + label + (pass ? '' : '\n        Fix: ' + fix));
  if (!pass) ok = false;
}

const electronDir = path.join(root, 'node_modules', 'electron');
let electronBinary = false;
try {
  const rel = fs.readFileSync(path.join(electronDir, 'path.txt'), 'utf8').trim();
  electronBinary = fs.existsSync(path.join(electronDir, 'dist', rel));
} catch (error) {}
check('Electron runtime downloaded', electronBinary, 'run "npm install" while online');

let langData = false;
try {
  const dir = path.dirname(require.resolve('@tesseract.js-data/eng/package.json'));
  langData = fs.existsSync(path.join(dir, '4.0.0_best_int', 'eng.traineddata.gz'));
} catch (error) {}
check('Basic text reader and its language data', langData, 'run "npm install" while online');

if (process.platform === 'darwin') {
  check('Apple Vision text reader built', fs.existsSync(path.join(root, 'ocr', 'bin', 'ocr-helper')), 'install Xcode, then run "npm run build-ocr"');
}

console.log(ok ? '\nReady to work offline.' : '\nNot ready for offline use yet. See the fixes above.');
process.exitCode = ok ? 0 : 1;
