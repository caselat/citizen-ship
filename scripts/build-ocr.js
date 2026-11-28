// Builds the small Apple Vision text-recognition helper on a Mac.
// Runs automatically after "npm install". Safe to re-run: npm run build-ocr
// On Windows and Linux there is nothing to build.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

if (process.platform !== "darwin") {
  console.log('[build-ocr] Not a Mac, nothing to build.');
  return;
}

const src = path.join(__dirname, '..', 'ocr', 'ocr-helper.swift');
const outDir = path.join(__dirname, '..', 'ocr', 'bin');
const out = path.join(outDir, 'ocr-helper');

try {
  fs.mkdirSync(outDir, { recursive: true });
  execFileSync('swiftc', ['-O', src, '-o', out], { stdio: 'inherit' });
  console.log('[build-ocr] Built ' + out);
} catch (error) {
  // Not fatal: the app falls back to the bundled basic reader.
  console.log('[build-ocr] Could not build the Apple Vision helper (' + error.message + ').');
  console.log('[build-ocr] The app will use the basic text reader. Install Xcode, then run: npm run build-ocr');
}
