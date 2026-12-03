// Puts an edited copy.md back into the app's files.
// Usage: ACORN=/tmp/cx/node_modules/acorn node scripts/copy/apply.js <edited copy.md> [--dry]
// After applying: run the tests. A few pin exact wording (reasons, 'Locked.', '1 min') and need the new words too.
// Only lines whose words changed are touched. A tag the code no longer has is reported, never guessed at.
'use strict';
const fs = require('fs');
const path = require('path');
const { extract, ROOT } = require('./extract.js');

function parse(text) {
  const edits = new Map();
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\[([0-9a-f]{6})\] ?(.*)$/);
    if (m) edits.set(m[1], m[2].replace(/\s+$/, ''));
  }
  return edits;
}
// Smart quotes and the like are kept as typed. Only what would break the code is escaped.
const forHTML = (s, attr) => { const t = s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); return attr ? t.replace(/"/g, '&quot;') : t; };
const forJS = (s, quote) => (!quote ? s : s.replace(/\\/g, '\\\\').replace(new RegExp(quote, 'g'), '\\' + quote));

function apply(docText, options) {
  const { files, rows } = extract();
  const edits = parse(docText);
  const byID = new Map(rows.map((r) => [r.id, r]));
  const report = { changed: [], missing: [], empty: [], refused: [], unchanged: 0 };
  const perFile = {};
  for (const [id, typed] of edits) {
    let text = typed;
    const row = byID.get(id);
    if (!row) { report.missing.push({ id, text }); continue; }
    if (text === row.text) { report.unchanged += 1; continue; }
    if (!text.trim()) { report.empty.push({ id, was: row.text }); continue; }
    // A plain string can land inside HTML as it is, so it cannot hold angle brackets, and straight double
    // quotes become curly ones.
    if (!row.html && /[<>]/.test(text)) { report.refused.push({ id, now: text }); continue; }
    if (!row.html) text = text.replace(/"([^"]*)"/g, '\u201c$1\u201d').replace(/"/g, '\u201d');
    report.changed.push({ id, file: row.file, was: row.text, now: text, places: row.runs.length });
    for (const run of row.runs) (perFile[row.file] = perFile[row.file] || []).push({ from: run.from, to: run.to, text: forJS(run.html ? forHTML(text, run.attr) : text, run.quote) });
  }
  report.notInDoc = rows.filter((r) => !edits.has(r.id)).map((r) => ({ id: r.id, text: r.text }));
  if (!(options && options.dry)) {
    for (const file of Object.keys(perFile)) {
      let source = files[file];
      for (const e of perFile[file].sort((a, b) => b.from - a.from)) source = source.slice(0, e.from) + e.text + source.slice(e.to);
      fs.writeFileSync(path.join(ROOT, file), source);
    }
  }
  return report;
}

if (require.main === module) {
  const file = process.argv[2];
  if (!file) { console.error('Give the edited copy file.'); process.exit(1); }
  const report = apply(fs.readFileSync(file, 'utf8'), { dry: process.argv.includes('--dry') });
  for (const c of report.changed) console.log('changed  [' + c.id + '] ' + JSON.stringify(c.was) + ' -> ' + JSON.stringify(c.now) + (c.places > 1 ? '  (' + c.places + ' places)' : ''));
  for (const m of report.missing) console.log('NOT FOUND [' + m.id + '] ' + JSON.stringify(m.text));
  for (const r of report.refused) console.log('NOT APPLIED, holds < or > [' + r.id + '] ' + JSON.stringify(r.now));
  for (const e of report.empty) console.log('LEFT EMPTY, not applied [' + e.id + '] was ' + JSON.stringify(e.was));
  console.log(report.changed.length + ' changed, ' + report.unchanged + ' unchanged, ' + report.missing.length + ' not found, ' + report.notInDoc.length + ' lines of the app not in the file');
}
module.exports = { apply, parse };
