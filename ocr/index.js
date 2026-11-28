// Text recognition. Picks the best reader available on this computer:
//   Mac      -> Apple Vision (ocr/bin/ocr-helper, built by "npm run build-ocr")
//   Windows  -> the recognition built into Windows (ocr/win-ocr.ps1)
//   fallback -> Tesseract, bundled in node_modules (basic; expect more mistakes)
// Everything runs on this computer. No internet is used.
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

function run(file, args) {
  return new Promise((resolve, reject) => {
    execFile(file, args, { maxBuffer: 32 * 1024 * 1024, timeout: 60000, windowsHide: true }, (error, stdout, stderr) => {
      if (error) reject(new Error((stderr && String(stderr).trim()) || error.message));
      else resolve(String(stdout));
    });
  });
}

function cleanLines(lines) {
  return (Array.isArray(lines) ? lines : [])
    .filter((l) => l && typeof l.text === 'string' && l.text.trim())
    .map((l) => ({ text: l.text.trim(), x: +l.x || 0, y: +l.y || 0, w: +l.w || 0, h: +l.h || 0 }));
}

async function appleVision(imagePath) {
  const helper = path.join(__dirname, 'bin', 'ocr-helper');
  if (!fs.existsSync(helper)) throw new Error('Apple Vision helper is not built. Run: npm run build-ocr');
  return cleanLines(JSON.parse(await run(helper, [imagePath])));
}

async function windowsOcr(imagePath) {
  const script = path.join(__dirname, 'win-ocr.ps1');
  const out = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Path', imagePath]);
  return cleanLines(JSON.parse(out));
}

let tesseractWorker = null;

// variants: [{ path, width, height }] - preprocessed copies of the same image.
async function tesseract(variants, cacheDir) {
  const { createWorker } = require('tesseract.js');
  if (!tesseractWorker) {
    const langDir = path.join(path.dirname(require.resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int');
    tesseractWorker = await createWorker('eng', 1, { langPath: langDir, cachePath: cacheDir, gzip: true });
  }
  const lines = [];
  for (const variant of variants) {
    const { data } = await tesseractWorker.recognize(variant.path, {}, { blocks: true });
    for (const block of data.blocks || []) {
      for (const paragraph of block.paragraphs || []) {
        for (const line of paragraph.lines || []) {
          const b = line.bbox;
          lines.push({
            text: line.text,
            x: b.x0 / variant.width,
            y: b.y0 / variant.height,
            w: (b.x1 - b.x0) / variant.width,
            h: (b.y1 - b.y0) / variant.height,
          });
        }
      }
    }
  }
  return cleanLines(lines);
}

// imagePath: PNG on disk. makeVariants: async () => preprocessed copies for Tesseract.
async function recognize(imagePath, makeVariants, cacheDir) {
  const problems = [];
  if (process.platform === 'darwin') {
    try {
      return { engine: 'Apple Vision', lines: await appleVision(imagePath), problems };
    } catch (error) {
      problems.push('Apple Vision: ' + error.message);
    }
  }
  if (process.platform === 'win32') {
    try {
      return { engine: 'Windows text recognition', lines: await windowsOcr(imagePath), problems };
    } catch (error) {
      problems.push('Windows text recognition: ' + error.message);
    }
  }
  const variants = await makeVariants();
  return { engine: 'Tesseract (basic reader)', lines: await tesseract(variants, cacheDir), problems };
}

async function shutdown() {
  if (tesseractWorker) {
    await tesseractWorker.terminate();
    tesseractWorker = null;
  }
}

module.exports = { recognize, shutdown };
