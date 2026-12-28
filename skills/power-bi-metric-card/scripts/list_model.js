#!/usr/bin/env node
// Lists what a local semantic model offers for cards: tables, columns, measures, and likely date and period tables.
// Usage: node list_model.js <path to the .Report or .SemanticModel folder>
// Reads files only. It guesses roles from names and types; confirm them before writing a spec.
const fs = require('fs'), path = require('path');
const fail = m => { console.error('ERROR: ' + m); process.exit(1); };
const read = p => fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
const arg = process.argv[2] || fail('pass the path of a .Report or .SemanticModel folder');
let dir = path.resolve(arg);
if (fs.existsSync(path.join(dir, 'definition.pbir'))) {
  const ref = JSON.parse(read(path.join(dir, 'definition.pbir'))).datasetReference || {};
  if (!ref.byPath) fail('this report uses a published model, so there are no local model files. List its measures with a semantic model tool instead');
  dir = path.resolve(dir, ref.byPath.path);
}
const tdir = path.join(dir, 'definition/tables'); if (!fs.existsSync(tdir)) fail(`no TMDL tables in ${dir}`);
const NAME = `('(?:[^']|'')+'|[^\\s=.]+)`, un = s => s.startsWith("'") ? s.slice(1, -1).replace(/''/g, "'") : s;
const relFile = path.join(dir, 'definition/relationships.tmdl'), related = new Set();
if (fs.existsSync(relFile)) for (const m of read(relFile).matchAll(new RegExp(`(?:from|to)Column: ${NAME}\\.`, 'g'))) related.add(un(m[1]));

const tables = fs.readdirSync(tdir).filter(f => f.endsWith('.tmdl')).map(f => {
  const t = { cols: [], measures: [] }; let cur = null, doc = '';
  for (const line of read(path.join(tdir, f)).split('\n')) {
    let m;
    if ((m = line.match(/^\t*\/\/\/ ?(.*)/))) { doc += (doc ? ' ' : '') + m[1]; continue; }
    if ((m = line.match(new RegExp(`^table ${NAME}`)))) { t.name = un(m[1]); }
    else if ((m = line.match(new RegExp(`^\\t(measure|column) ${NAME}(.*)`)))) { cur = { name: un(m[2]), doc, code: m[3], props: {} }; (m[1] === 'measure' ? t.measures : t.cols).push(cur); }
    else if (/^\t\S/.test(line)) { cur = null; if ((m = line.match(/^\tdataCategory: (\w+)/))) t.category = m[1]; }
    else if (cur && (m = line.match(/^\t\t(\w+)(?:: (.*))?$/))) cur.props[m[1]] = m[2] ?? true;
    else if (cur) cur.code += ' ' + line.trim();
    doc = '';
  }
  return t;
}).filter(t => t.name);

const isDate = c => /^dateTime/.test(c.props.dataType || ''), dateTables = tables.filter(t => t.category === 'Time');
console.log(`Model: ${path.basename(dir)}\n\nTables`);
for (const t of tables) {
  const loose = !related.has(t.name), notes = [];
  if (t.category === 'Time') notes.push('marked date table'); else if (loose && t.cols.some(c => c.props.dataType === 'string') && !t.measures.length) notes.push('not related to any table: could be the period table');
  console.log(`  ${t.name}${notes.length ? '   <- ' + notes.join('; ') : ''}`);
  for (const c of t.cols) console.log(`    ${c.name} (${[c.props.dataType || 'type not stated', c.props.isHidden && 'hidden', c.props.sortByColumn && 'sorted by ' + un(c.props.sortByColumn)].filter(Boolean).join(', ')})`);
}
console.log('\nMeasures');
for (const t of tables) for (const m of t.measures) {
  const kind = /\bFORMAT\s*\(/i.test(m.code) && /&/.test(m.code) ? 'text' : m.props.formatString || 'no format';
  console.log(`  ${t.name}[${m.name}]   ${kind}${m.doc ? '   ' + m.doc : ''}`);
}
if (!tables.some(t => t.measures.length)) console.log('  none');
console.log('\nChart date column: ' + (dateTables.map(t => { const c = t.cols.find(c => c.props.isKey) || t.cols.find(isDate); return c && `${t.name}[${c.name}]`; }).filter(Boolean).join(', ') || 'no table is marked as the date table. Ask which one to use'));
