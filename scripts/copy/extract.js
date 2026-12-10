// Finds every piece of wording the app shows, so it can be edited in one text file (copy.md) and put back.
// Used by scripts/copy/make.js (writes copy.md) and scripts/copy/apply.js (puts an edited copy.md back).
//
// It reads the code with a real JavaScript parser (acorn; install it outside the project and point ACORN at
// it: ACORN=/tmp/cx/node_modules/acorn node scripts/copy/make.js). A piece of wording is a run of text inside
// a string: the text between HTML tags, the value of a placeholder / title / aria-label attribute, or a plain
// string that reads like words. Class names, ids, data values and anything compared or looked up are left out.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const acorn = require(process.env.ACORN || 'acorn');

const ROOT = path.join(__dirname, '..', '..');
const FILES = ['src/app.js', 'src/core/loadout.js', 'src/core/scoring.js', 'src/core/planner.js', 'src/core/locations.js', 'src/core/missions.js', 'main.js'];
const SHOWN_ATTRIBUTES = new Set(['placeholder', 'title', 'aria-label', 'alt']);
// Calls whose string arguments are never wording.
const DATA_CALLS = new Set(['querySelector', 'querySelectorAll', 'getElementById', 'addEventListener', 'removeEventListener', 'closest', 'matches', 'createElement', 'setAttribute', 'getAttribute', 'removeAttribute',
  'require', 'includes', 'startsWith', 'endsWith', 'indexOf', 'split', 'replace', 'test', 'match', 'has', 'delete', 'get', 'set', 'handle', 'invoke', 'on', 'send', 'toggle', 'contains', 'remove', 'RegExp', 'join',
  'readFileSync', 'writeFileSync', 'existsSync', 'renameSync', 'mkdirSync', 'getPath', 'setProperty', 'getPropertyValue', 'padStart', 'padEnd', 'toLocaleString', 'localeCompare', 'createFromPath', 'Event', 'find', 'filter',
  'itemsOfClass', 'getJSON', 'encodeURIComponent', 'Error', 'warn', 'log', 'error', 'insertAdjacentHTML', 'slice', 'trim', 'shot', 'at', 'pickHere', 'registerSchemesAsPrivileged', 'appendSwitch', 'loadFile', 'num', 'text', 'gunStats']);
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", minus: '−', times: '×', nbsp: ' ', middot: '·', rarr: '→', larr: '←', hellip: '…' };

// A string literal's characters, each with where it sits in the source file, escapes decoded.
function charsOf(source, node) {
  const out = [];
  const end = node.end - 1;
  for (let i = node.start + 1; i < end;) {
    if (source[i] !== '\\') { out.push({ ch: source[i], from: i, to: i + 1 }); i += 1; continue; }
    const next = source[i + 1];
    if (next === 'u') { out.push({ ch: String.fromCharCode(parseInt(source.slice(i + 2, i + 6), 16)), from: i, to: i + 6 }); i += 6; continue; }
    if (next === 'x') { out.push({ ch: String.fromCharCode(parseInt(source.slice(i + 2, i + 4), 16)), from: i, to: i + 4 }); i += 4; continue; }
    const map = { n: '\n', t: '\t', r: '\r', 0: '\0' };
    out.push({ ch: map[next] !== undefined ? map[next] : next, from: i, to: i + 2 });
    i += 2;
  }
  return out;
}
const decodeEntities = (s) => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, name) => {
  if (name[0] === '#') return String.fromCodePoint(name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10));
  return ENTITIES[name] !== undefined ? ENTITIES[name] : all;
});

function extractFile(file) {
  const source = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const ast = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'script', allowReturnOutsideFunction: true });
  const runs = [];
  const quoteOf = (node) => source[node.start];

  // One chain of joined strings. `st` is where the HTML reader stands: in text, inside a tag, or inside an attribute value.
  function chain(node, section, dataContext) {
    const tokens = []; // ['run', run] | ['tag'] | ['expr']
    const st = { mode: 'text', attr: '', quote: '', name: '' };
    let sawTag = false;
    const literals = [];
    const visit = (n) => {
      if (!n) return;
      if (n.type === 'Literal' && typeof n.value === 'string') { literals.push(n); read(n); return; }
      if (n.type === 'BinaryExpression' && n.operator === '+') { visit(n.left); visit(n.right); return; }
      if (n.type === 'ParenthesizedExpression') { visit(n.expression); return; }
      // A choice inside the chain: each branch is read from the same place and is its own little chain for context.
      if (n.type === 'ConditionalExpression' || n.type === 'LogicalExpression') {
        const branches = n.type === 'ConditionalExpression' ? [n.consequent, n.alternate] : [n.left, n.right];
        if (n.type === 'ConditionalExpression') walk(n.test, section);
        if (st.mode === 'text') tokens.push(['expr']);
        const saved = Object.assign({}, st);
        const mine = tokens.length;
        for (const b of branches) {
          Object.assign(st, saved);
          tokens.push(['tag']);
          visit(b);
          tokens.push(['tag']);
        }
        void mine;
        return;
      }
      if (st.mode === 'text') tokens.push(['expr']);
      walk(n, section); // anything else (a call, a name) may hold chains of its own
    };
    const read = (lit) => {
      const chars = charsOf(source, lit);
      let run = null;
      const close = () => { if (run) { if (run.kind === 'attr') tokens.push(['tag']); tokens.push(['run', run]); if (run.kind === 'attr') tokens.push(['tag']); run = null; } };
      const take = (c, kind) => {
        if (!run) run = { file, section, lit, chars: [], kind, quote: quoteOf(lit), attr: kind === 'attr' ? st.name : '' };
        run.chars.push(c);
      };
      for (let i = 0; i < chars.length; i++) {
        const c = chars[i];
        if (st.mode === 'text') {
          const next = chars[i + 1] ? chars[i + 1].ch : '';
          if (c.ch === '<' && (/[a-zA-Z/!]/.test(next) || i === chars.length - 1)) { close(); st.mode = 'tag'; st.name = ''; sawTag = true; tokens.push(['tag']); continue; }
          take(c, 'text');
        } else if (st.mode === 'tag') {
          if (c.ch === '>') { st.mode = 'text'; continue; }
          if (c.ch === '"' || c.ch === "'") { st.mode = 'attr'; st.quote = c.ch; continue; }
          if (/[\w-]/.test(c.ch)) st.name = /[\w-]/.test(chars[i - 1] ? chars[i - 1].ch : ' ') ? st.name + c.ch : c.ch;
        } else {
          if (c.ch === st.quote) { close(); st.mode = 'tag'; st.name = ''; continue; }
          if (SHOWN_ATTRIBUTES.has(st.name)) take(c, 'attr');
        }
      }
      close();
    };
    visit(node);
    const html = sawTag || st.mode !== 'text';
    const css = literals.some((l) => /<style|[\w\])]\s*\{\s*[\w-]+\s*:|--[\w-]+\s*:|^\s*\}\s*$/.test(l.value));
    tokens.forEach(([type, run], index) => {
      if (type !== 'run') return;
      const raw = run.chars.map((c) => c.ch).join('');
      const lead = raw.match(/^\s*/)[0].length;
      const tail = raw.length - raw.match(/\s*$/)[0].length;
      if (tail <= lead) return;
      const body = run.chars.slice(lead, tail);
      const shown = html ? decodeEntities(body.map((c) => c.ch).join('')) : body.map((c) => c.ch).join('');
      if (!/[A-Za-z]/.test(shown) || css) return;
      if (!html) {
        // A plain string is wording only when it reads like words: it has a space, or starts with a capital letter.
        if (dataContext) return;
        if (!(/[A-Za-z],? [A-Za-z(]/.test(shown) || /^[A-Z][a-z]+[.:,]?$/.test(shown) || /^[A-Z][a-z]+,? /.test(shown) || (tokens.length > 1 && /^[a-z]/.test(shown) && /\s/.test(raw)))) return;
        if (/^[\w./-]+\.(js|json|png|css|html|md|icns|ico)$|^https?:|^[a-z]+:[a-z-]+$|^(application|text|image)\//.test(shown)) return;
      }
      // The phrase the run sits in: its neighbours up to the nearest tag, with a box for each value put in by the app.
      let a = index; while (a > 0 && tokens[a - 1][0] !== 'tag') a -= 1;
      let b = index; while (b < tokens.length - 1 && tokens[b + 1][0] !== 'tag') b += 1;
      const span = tokens.slice(a, b + 1);
      const context = span.some(([t]) => t === 'expr') ? span.map(([t, r]) => (t === 'expr' ? '▢' : (html ? decodeEntities(r.chars.map((c) => c.ch).join('')) : r.chars.map((c) => c.ch).join('')))).join('').replace(/\s+/g, ' ').trim() : '';
      runs.push({ file, section, text: shown, from: body[0].from, to: body[body.length - 1].to, quote: run.quote, html, attr: run.kind === 'attr', context: context === shown ? '' : context });
    });
  }

  const isChainTop = (n) => (n.type === 'Literal' && typeof n.value === 'string') || (n.type === 'BinaryExpression' && n.operator === '+');
  // Is this string a value the code looks up or compares, not something it shows?
  function isData(node, parent, key) {
    if (!parent) return false;
    if (parent.type === 'Property' && key === 'key') return true;
    if (parent.type === 'MemberExpression' && key === 'property') return true;
    if (parent.type === 'BinaryExpression' && /^(===|!==|==|!=|in|<|>|<=|>=)$/.test(parent.operator)) return true;
    if (parent.type === 'SwitchCase') return true;
    if ((parent.type === 'CallExpression' || parent.type === 'NewExpression') && key === 'arguments') {
      const callee = parent.callee;
      const name = callee.type === 'Identifier' ? callee.name : callee.type === 'MemberExpression' && callee.property ? callee.property.name : '';
      if (DATA_CALLS.has(name)) return true;
    }
    return false;
  }
  function walk(node, section, parent, key) {
    if (!node || typeof node.type !== 'string') return;
    // The name of the part of the app a string belongs to: the nearest named function or top-level constant.
    let here = section;
    if (node.type === 'FunctionDeclaration' && node.id) here = node.id.name;
    if (node.type === 'VariableDeclarator' && node.id && node.id.name && (!section || section === 'top')) here = node.id.name;
    if (node.type === 'Property' && !node.computed && node.key && (node.key.name || node.key.value) && node.value && /Function/.test(node.value.type) && parent && parent.type === 'ObjectExpression' && section === 'actions') here = 'actions';
    if (isChainTop(node)) {
      if (parent && parent.type === 'Property' && key === 'key') return;
      if (parent && parent.type === 'MemberExpression' && key === 'property') return;
      chain(node, here || 'top', isData(node, parent, key));
      return;
    }
    for (const k of Object.keys(node)) {
      if (k === 'type' || k === 'start' || k === 'end') continue;
      const v = node[k];
      if (Array.isArray(v)) v.forEach((c) => walk(c, here, node, k));
      else if (v && typeof v.type === 'string') walk(v, here, node, k);
    }
  }
  // app.js wraps everything in one function; sections are the functions and constants directly inside it.
  const body = ast.body.length === 1 && ast.body[0].type === 'ExpressionStatement' ? unwrap(ast.body[0].expression) : ast.body;
  function unwrap(expr) {
    let e = expr;
    while (e && e.type !== 'FunctionExpression' && e.type !== 'ArrowFunctionExpression') e = e.callee || e.expression || (e.arguments && e.arguments[0]) || null;
    return e && e.body && e.body.body ? e.body.body : ast.body;
  }
  for (const stmt of body) walk(stmt, 'top', null, '');
  return { source, runs };
}

// Strings that look like wording and are not: values the app saves or matches, test data, and developer output.
const SKIP_SECTIONS = new Set(['src/app.js::selfTest', 'src/core/loadout.js::check', 'src/core/scoring.js::PRIORITIES', 'src/core/missions.js::RED_WIND_RANKS', 'main.js::AMENITIES', 'main.js::createWindow']);
const SKIP_TEXT = new Set(['use strict', 'AUEC Rep', 'outline done', 'fog on-colour', 'Citizen Ship', 'Scrap', 'Hydrogen Fuel', 'Medical Supplies', 'Stims', 'Waste', 'Quartz', 'Potassium', 'Demo', 'DEMO Every element', 'Citizen Ship demo']);
const skipped = (run) => SKIP_SECTIONS.has(run.file + '::' + run.section) || SKIP_TEXT.has(run.text) || (!run.html && /="/.test(run.text));

// Rows: one per distinct piece of wording in one part of one file. The id is made from those three, so it does
// not change when code moves. `runs` are the places it sits in the file.
function extract() {
  const files = {};
  const rows = new Map();
  for (const file of FILES) {
    const { source, runs } = extractFile(file);
    files[file] = source;
    for (const run of runs) {
      if (skipped(run)) continue;
      const id = crypto.createHash('sha1').update([run.file, run.section, run.text].join('\u0000')).digest('hex').slice(0, 6);
      if (!rows.has(id)) rows.set(id, { id, file: run.file, section: run.section, text: run.text, context: run.context, html: run.html, runs: [] });
      const row = rows.get(id);
      if (!row.context && run.context) row.context = run.context;
      row.runs.push({ from: run.from, to: run.to, quote: run.quote, html: run.html, attr: run.attr });
    }
  }
  // The page itself: the text between tags in the body of src/index.html.
  const page = 'src/index.html';
  const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
  files[page] = html;
  const bodyAt = html.indexOf('<body');
  for (const m of html.slice(bodyAt).matchAll(/>([^<>]*[A-Za-z][^<>]*)</g)) {
    const raw = m[1];
    const lead = raw.match(/^\s*/)[0].length;
    const text = raw.trim();
    const from = bodyAt + m.index + 1 + lead;
    const id = crypto.createHash('sha1').update([page, 'page', text].join('\u0000')).digest('hex').slice(0, 6);
    if (!rows.has(id)) rows.set(id, { id, file: page, section: 'page', text, context: '', html: true, runs: [] });
    rows.get(id).runs.push({ from, to: from + text.length, quote: '', html: true, attr: false });
  }
  return { files, rows: [...rows.values()] };
}

module.exports = { extract, ROOT, FILES };
