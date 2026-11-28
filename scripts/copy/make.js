// Writes copy.md: every piece of wording in the app, one per line, grouped by screen.
// Usage: ACORN=/tmp/cx/node_modules/acorn node scripts/copy/make.js [output file]
'use strict';
const fs = require('fs');
const path = require('path');
const { extract, ROOT } = require('./extract.js');

// Where each part of the code shows up on screen, in the order the document lists them.
const GROUPS = [
  ['Name and tabs at the top', ['src/index.html::page', 'src/app.js::render']],
  ['Deliveries: the plan', ['src/app.js::viewDeliveries', 'src/app.js::viewPlan', 'src/app.js::buildPlans', 'src/app.js::routeHTML', 'src/app.js::quantumText', 'src/app.js::missingDistanceReason', 'src/app.js::stationIDForName', 'src/app.js::herePicker']],
  ['Deliveries: why a ship or job was or was not picked', ['src/core/planner.js::planForShip', 'src/core/scoring.js::scoreShip', 'src/core/scoring.js::scoreContract', 'src/core/scoring.js::formatMinutes', 'src/core/scoring.js::formatDistance']],
  ['Deliveries: flying a run', ['src/app.js::viewRun']],
  ['Deliveries: the job list', ['src/app.js::viewJobs', 'src/core/missions.js::repFor']],
  ['Adding or editing a job', ['src/app.js::DRAFT_FIELDS', 'src/app.js::openDraft', 'src/app.js::rowsHTML', 'src/app.js::rowNote', 'src/app.js::resolveLocation', 'src/app.js::draftRowEdited', 'src/app.js::saveDraft', 'src/app.js::readContract', 'main.js::readContractImage', 'main.js::picked']],
  ['Loadout: the screen', ['src/app.js::viewLoadout', 'src/app.js::loadoutShips', 'src/app.js::versus']],
  ['Loadout: one line per part', ['src/app.js::slotLine', 'src/app.js::componentLine', 'src/app.js::miningLine', 'src/app.js::salvageLine', 'src/app.js::WHO_WORDS', 'src/core/loadout.js::slotsOf', 'src/core/loadout.js::evaluate']],
  ['Loadout: a part opened up', ['src/app.js::slotDetail', 'src/app.js::KIND_SPEC', 'src/app.js::MOD_WORDS', 'src/app.js::ammoText', 'src/app.js::MOUNT_WORDS', 'src/app.js::OPERATOR_WORDS', 'src/app.js::SIGNAL_WORDS', 'src/app.js::SIGNAL_SHORT', 'src/core/loadout.js::alternativeFor', 'src/core/loadout.js::GOALS']],
  ['Loadout: shopping list', ['src/app.js::shoppingHTML', 'src/app.js::whereText', 'src/core/loadout.js::shop']],
  ['Settings', ['src/app.js::viewSettings', 'src/app.js::COLOUR_ROLES', 'src/app.js::catalogueSummary']],
  ['Settings: owned ships', ['src/app.js::viewFleet', 'src/app.js::fleetRows']],
  ['Messages in the top right corner', ['src/app.js::actions', 'src/app.js::ui', 'src/app.js::start', 'src/app.js::syncData', 'src/app.js::fetchWeapons', 'src/app.js::debugReport', 'main.js::top']],
];

function build() {
  const { rows } = extract();
  const placed = new Set();
  const lines = [
    '# Citizen Ship copy',
    '',
    'Every piece of wording in the app, one per line. Edit the words after the [tag] and leave the tag alone.',
    'Hand the file back to Claude when you are done and the changes go into the app.',
    '',
    '- Lines that start with "appears as" are there to help you. They show the whole phrase, with a box (▢) wherever',
    '  the app fills in a name or a number. Editing them changes nothing.',
    '- You can change the words on a line. You cannot add a line, remove one, or move the boxes around.',
    '- Spaces before and after the words are kept for you.',
    '',
  ];
  const section = (title, keys) => {
    const mine = rows.filter((r) => keys(r) && !placed.has(r.id));
    if (!mine.length) return;
    lines.push('', '## ' + title, '');
    for (const r of mine) {
      placed.add(r.id);
      if (/[\r\n]/.test(r.text)) throw new Error('A row holds a line break: ' + r.text);
      lines.push('[' + r.id + '] ' + r.text);
      const notes = [r.context ? 'appears as: ' + r.context : '', r.runs.length > 1 ? 'used in ' + r.runs.length + ' places' : ''].filter(Boolean);
      if (notes.length) lines.push('         ' + notes.join('. ') + (r.context ? '' : '.'));
    }
  };
  for (const [title, keys] of GROUPS) section(title, (r) => keys.includes(r.file + '::' + r.section));
  // The big list of small labels declared loose at the top of app.js belongs with the opened-up part.
  section('Loadout: mining and salvage labels', (r) => r.file === 'src/app.js' && r.section === 'top');
  section('Everything else', () => true);
  return { text: lines.join('\n') + '\n', rows };
}

if (require.main === module) {
  const { text, rows } = build();
  const out = process.argv[2] || path.join(ROOT, 'copy.md');
  fs.writeFileSync(out, text);
  fs.writeFileSync(path.join(__dirname, 'manifest.json'), JSON.stringify(rows.map((r) => ({ id: r.id, file: r.file, section: r.section, text: r.text, places: r.runs.length })), null, 1) + '\n');
  console.log(rows.length + ' lines written to ' + out);
}
module.exports = { build };
