#!/usr/bin/env node
// Builds metric cards in a PBIR report from a JSON spec, styled from the report's own theme.
// Usage: node build_cards.js <spec.json> [--dry-run] [--rebuild]
// --rebuild replaces a page this script made earlier, for example after a theme change.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const fail = m => { console.error('ERROR: ' + m); process.exit(1); };
const readJson = p => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
const newId = () => crypto.randomBytes(10).toString('hex');

// ---------- theme ----------
function loadTheme(report) {
  const tc = readJson(path.join(report, 'definition/report.json')).themeCollection || {};
  const files = [];
  (function walk(d) { if (fs.existsSync(d)) for (const e of fs.readdirSync(d, { withFileTypes: true })) e.isDirectory() ? walk(path.join(d, e.name)) : files.push(path.join(d, e.name)); })(path.join(report, 'StaticResources'));
  const get = t => {
    if (!t) return null;
    const want = t.name.replace(/\.json$/i, '').toLowerCase();
    const f = files.find(x => path.basename(x).replace(/\.json$/i, '').toLowerCase() === want);
    if (!f) { console.warn(`WARNING: theme file for "${t.name}" not found; its colors can't be checked for contrast`); return null; }
    return readJson(f);
  };
  const base = get(tc.baseTheme) || {}, custom = get(tc.customTheme) || {};
  const pick = (k, d) => custom[k] || base[k] || d;
  const bg = pick('background', '#FFFFFF'), fg = pick('foreground', '#252423');
  const font = c => custom.textClasses?.[c]?.fontFace || base.textClasses?.[c]?.fontFace || 'Segoe UI';
  const pageColor = t => t.visualStyles?.page?.['*']?.background?.[0]?.color?.solid?.color;
  let page = pageColor(custom) || pageColor(base) || bg;
  if (typeof page !== 'string' || !page.startsWith('#')) page = page === 'foreground' ? fg : bg;
  return { name: (tc.customTheme || tc.baseTheme || { name: 'none' }).name, bg, fg, page, good: pick('good'), bad: pick('bad'), data: pick('dataColors', ['#118DFF']), fonts: { value: font('callout'), title: font('header'), label: font('label') } };
}
const rgb = h => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
const shade = (c, p) => c.map(v => p > 0 ? v + (255 - v) * p : v * (1 + p));   // same rule Power BI uses for Percent
const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
const hsl = c => { const [r, g, b] = c.map(v => v / 255), M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m, l = (M + m) / 2; let h = 0; if (d) h = M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4; return { h: h * 60, s: d ? d / (1 - Math.abs(2 * l - 1)) : 0 }; };

const PALETTE_SLOTS = 8;   // tested: Power BI resolves slots 2-9 only; higher ones silently become the text color
function roles(theme, accentOption) {
  const bg = rgb(theme.bg), fg = rgb(theme.fg), dir = lum(bg) > .4 ? -1 : 1;
  // Slots 0 and 1 are always plain white and black, so the theme's background and text colors are written as hex.
  // Palette colors are written as theme slots (slot 2 = first data color), moved away from the background only as far as contrast needs.
  const hex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
  const reach = (slot, base) => { for (let p = 0; p <= .8; p += .05) { const r = contrast(shade(base, dir * p), bg); if (r >= 4.5) return { slot, pct: +(dir * p).toFixed(2), ratio: r }; } return null; };
  // Gains and losses: the theme's own good/bad color if it is readable as text, else the palette color of that hue needing the least change.
  const byHue = (own, test) => {
    const mine = own && reach(-1, rgb(own)); if (mine && Math.abs(mine.pct) <= .15) return { hex: hex(shade(rgb(own), mine.pct)), ratio: mine.ratio };
    const c = theme.data.map((h, i) => ({ i, c: rgb(h), ...hsl(rgb(h)) })).filter(x => x.s > .3 && test(x.h)).map(x => ({ ...x, r: reach(x.i + 2, x.c) })).filter(x => x.r).sort((a, b) => Math.abs(a.r.pct) - Math.abs(b.r.pct) || a.i - b.i)[0];
    return c && (c.i < PALETTE_SLOTS ? c.r : { hex: hex(shade(c.c, c.r.pct)), ratio: c.r.ratio });
  };
  const text = { hex: hex(fg), ratio: contrast(fg, bg) };
  const positive = byHue(theme.good, h => h >= 85 && h <= 165) || text, negative = byHue(theme.bad, h => h <= 14 || h >= 340) || text;
  let accent;
  if (accentOption === 'positive') accent = positive;
  else { const i = Number.isInteger(accentOption) ? accentOption : 0, max = Math.min(theme.data.length, PALETTE_SLOTS); if (i < 0 || i >= max) fail(`accent must be "positive" or 0 to ${max - 1}`); accent = reach(i + 2, rgb(theme.data[i])) || text; }
  // Muted text: the text color eased toward the surface it sits on, still readable there.
  const mutedOn = (on, floor = 5.5) => { let c = fg; if (contrast(c, on) < floor) c = lum(on) > .4 ? [37, 36, 35] : [255, 255, 255]; let best = c;
    for (let t = .05; t <= .8; t += .05) { const m = c.map((v, i) => v + (on[i] - v) * t); if (contrast(m, on) < floor) break; best = m; } return { hex: hex(best), ratio: contrast(best, on) }; };
  return { surface: { hex: hex(bg) }, text, muted: mutedOn(bg), mutedBar: mutedOn(bg, 3), pageMuted: mutedOn(rgb(theme.page)), accent, positive, negative };
}

// ---------- model references ----------
function loadModel(report) {
  const ref = readJson(path.join(report, 'definition.pbir')).datasetReference || {};
  if (!ref.byPath) return null;
  const dir = path.resolve(report, ref.byPath.path, 'definition/tables');
  if (!fs.existsSync(dir)) return null;
  const objs = new Set(), nm = s => s.startsWith("'") ? s.slice(1, -1).replace(/''/g, "'") : s;
  for (const f of fs.readdirSync(dir)) {
    const t = fs.readFileSync(path.join(dir, f), 'utf8'), T = t.match(/^\uFEFF?table ('(?:[^']|'')+'|\S+)/m); if (!T) continue;
    for (const m of t.matchAll(/^\t(measure|column) ('(?:[^']|'')+'|[^\s=]+)/gm)) objs.add(`${m[1]}:${nm(T[1])}[${nm(m[2])}]`);
  }
  return objs;
}

// ---------- PBIR helpers ----------
const L = v => ({ expr: { Literal: { Value: v } } }), S = s => L(`'${String(s).replace(/'/g, "''")}'`), D = n => L(n + 'D'), I = n => L(n + 'L'), B = b => L(String(b));
const colorExpr = r => r.hex ? { Literal: { Value: `'${r.hex}'` } } : ({ ThemeDataColor: { ColorId: r.slot, Percent: r.pct } }), fill = r => ({ solid: { color: { expr: colorExpr(r) } } });
const def = { id: 'default' }, off = { properties: { show: B(false) } }, clear = r => [{ properties: { fillColor: fill(r), transparency: D(100) }, selector: def }];
const parts = ref => { const m = /^(.+)\[(.+)\]$/.exec(ref || ''); if (!m) fail(`"${ref}" should look like Table[Name]`); return [m[1].replace(/^'|'$/g, ''), m[2]]; };
const field = (ref, kind) => { const [t, p] = parts(ref); return { [kind]: { Expression: { SourceRef: { Entity: t } }, Property: p } }; };
const proj = (ref, kind, label) => { const [t, p] = parts(ref); return { field: field(ref, kind), queryRef: `${t}.${p}`, nativeQueryRef: p, ...(label ? { displayName: label } : {}) }; };
const frame = (alt, extra = {}) => ({ background: [off], border: [off], dropShadow: [off], title: [off], subTitle: [off], visualHeader: [off], general: [{ properties: { altText: S(alt) } }], padding: [{ properties: { top: D(0), bottom: D(0), left: D(0), right: D(0) } }], ...extra });

const surface = (R, radius, blur, dist) => ({ visualType: 'shape', objects: { shape: [{ properties: { tileShape: S('rectangle') } }], fill: [{ properties: { fillColor: fill(R.surface), transparency: D(0) }, selector: def }], outline: [off, { properties: { lineColor: fill(R.surface), weight: D(0), transparency: D(100) }, selector: def }] },
  visualContainerObjects: frame('Card background', { background: [{ properties: { show: B(true), color: fill(R.surface), transparency: D(0) } }], border: [{ properties: { show: B(true), color: fill(R.surface), radius: D(radius), width: D(1) } }],
    dropShadow: [{ properties: { show: B(true), preset: S('Custom'), position: S('Outer'), color: { solid: { color: S('#000000') } }, transparency: D(86), shadowSpread: D(1), shadowBlur: D(blur), angle: D(90), shadowDistance: D(dist) } }] }) });
// Static text is a shape. Shape text does not inherit the theme font, so the font is written from the theme.
const text = (R, t, size, role, align = 'left', bold = false) => ({ visualType: 'shape', objects: { shape: [{ properties: { tileShape: S('rectangle') } }], fill: clear(R.surface), outline: [off, { properties: { lineColor: fill(R.surface), weight: D(0), transparency: D(100) }, selector: def }],
  text: [{ properties: { show: B(true) } }, { properties: { text: S(t), fontFamily: S(bold ? R.fonts.title : R.fonts.label), fontSize: D(size), bold: B(bold), fontColor: fill(role), horizontalAlignment: S(align), verticalAlignment: S('middle'), leftMargin: I(0), rightMargin: I(0), topMargin: I(0), bottomMargin: I(0) }, selector: def }] }, visualContainerObjects: frame(t) });
const value = (R, ref, size, color, bold, align, alt, extra = {}) => ({ visualType: 'cardVisual', query: { queryState: { Data: { projections: [proj(ref, 'Measure')] } } }, objects: {
  value: [{ properties: { fontSize: D(size), fontColor: color, bold: B(bold), labelDisplayUnits: D(1), horizontalAlignment: S(align), ...extra }, selector: def }],
  label: [{ ...off, selector: def }], outline: [{ ...off, selector: def }], fillCustom: clear(R.surface),
  padding: [{ properties: { paddingUniform: D(0), paddingIndividual: B(true), leftMargin: I(0), rightMargin: I(0), topMargin: I(0), bottomMargin: I(0) }, selector: def }], layout: [{ properties: { paddingUniform: D(0) }, selector: def }] }, visualContainerObjects: frame(alt) });
const signColor = (R, ref, flip) => { if (!ref) return fill(R.text); const [up, down] = flip ? [R.negative, R.positive] : [R.positive, R.negative]; const c = (k, r) => ({ Condition: { Comparison: { ComparisonKind: k, Left: field(ref, 'Measure'), Right: { Literal: { Value: '0D' } } } }, Value: colorExpr(r) }); return { solid: { color: { expr: { Conditional: { Cases: [c(2, up), c(3, down)] } } } } }; };
const chart = (R, c, w, legend) => {
  const main = proj(c.line, 'Measure', c.lineLabel), base = c.baseline && proj(c.baseline, 'Measure', c.baselineLabel), dt = proj(c.date, 'Column');
  const ser = (p, r, w, st, step) => [{ properties: { fill: fill(r) }, selector: { metadata: p.queryRef } }, { properties: { strokeWidth: D(w), lineStyle: S(st), lineChartType: S(step ? 'step' : 'linear'), ...(step ? { interpolationStep: S('after') } : {}) }, selector: { metadata: p.queryRef } }];
  const s = [ser(main, c.lineColor === 'muted' ? R.muted : R.accent, w, c.lineStyle || 'solid', c.lineStep), ...(base ? [ser(base, R.muted, 2, 'dotted', c.baselineStep !== false)] : [])];
  return { visualType: 'lineChart', query: { queryState: { Category: { projections: [{ ...dt, active: true }] }, Y: { projections: [main, ...(base ? [base] : [])] } }, sortDefinition: { sort: [{ field: dt.field, direction: 'Ascending' }], isDefaultSort: true } },
    // The band is an error band whose bounds are the two measures, so it stays correct where the lines cross.
    objects: { ...(c.band ? { error: [{ properties: { errorRange: { kind: 'ErrorRange', explicit: { isRelative: B(false), upperBound: { expr: main.field }, lowerBound: { expr: base.field } } } }, selector: { data: [{ dataViewWildcard: { matchingOption: 0 } }], metadata: main.queryRef, highlightMatching: 1 } },
        { properties: { enabled: B(true), barShow: B(false), markerShow: B(false), labelShow: B(false), tooltipShow: B(false), shadeShow: B(true), shadeBandStyle: S('fill'), shadeMatchSeriesColor: B(false), shadeColor: fill(R.accent), shadeTransparency: D(78) }, selector: { metadata: main.queryRef } }] } : {}),
      dataPoint: s.map(x => x[0]), lineStyles: s.map(x => x[1]), legend: [{ properties: legend ? { show: B(true), position: S('TopRight'), showTitle: B(false), labelColor: fill(R.muted), fontSize: D(legend), legendMarkerRendering: S('lineOnly') } : { show: B(false) } }],
      categoryAxis: [{ properties: { show: B(false), axisType: S('Scalar'), showAxisTitle: B(false), gridlineShow: B(false) } }], valueAxis: [{ properties: { show: B(false), showAxisTitle: B(false), gridlineShow: B(false) } }] },
    visualContainerObjects: frame(`Line chart: ${c.lineLabel}${base ? ' against ' + c.baselineLabel : ''}`) }; };
// Bars compare a few measures that share one scale. Their names are text shapes, because a bar chart has no axis labels for measures.
// The category is the selected period: one value, so one group of bars.
// Power BI gives a single category about a quarter of the height. A preferred size raises that, up to 1/1.8 of the height.
const BAR_SHARE = 1 / 1.8;
const bars = (R, c, size, period, h) => {
  const ps = c.bars.map(b => proj(b.value, 'Measure', b.label));
  return { visualType: 'clusteredBarChart', query: { queryState: { Category: { projections: [{ ...proj(period, 'Column'), active: true }] }, Y: { projections: ps } } }, objects: {
    dataPoint: c.bars.map((b, i) => ({ properties: { fill: fill(b.color === 'muted' ? R.mutedBar : R.accent) }, selector: { metadata: ps[i].queryRef } })),
    labels: [{ properties: { show: B(true), labelPosition: S('OutsideEnd'), color: fill(R.muted), fontSize: D(size), labelOverflow: B(true), optimizeLabelDisplay: B(false), ...(c.barFormat ? { labelDisplayUnits: D(-1), valueCustomFormatString: S(c.barFormat) } : { labelDisplayUnits: D(1) }) } }],
    layout: [{ properties: { clusteredGapSize: D(15) } }], legend: [off],
    categoryAxis: [{ properties: { show: B(false), showAxisTitle: B(false), innerPadding: I(0), preferredCategoryWidth: D(Math.floor(h * BAR_SHARE)) } }], valueAxis: [{ properties: { show: B(false), showAxisTitle: B(false), gridlineShow: B(false) } }] },
    visualContainerObjects: frame('Bar chart: ' + c.bars.map(b => b.label).join(', ')) }; };
const buttons = (R, per, size, gap) => { const [t, col] = parts(per.column), n = per.values.length, sel = { id: 'selection:selected' };
  return { visualType: 'advancedSlicerVisual', query: { queryState: { Values: { projections: [proj(per.column, 'Column')] } } }, objects: {
    layout: [{ properties: { orientation: D(2), rowCount: I(1), columnCount: I(n), maxTiles: I(n), cellPadding: I(gap) } }], selection: [{ properties: { singleSelect: B(true), strictSingleSelect: B(true) } }], shapeCustomRectangle: [{ properties: { tileShape: S('pill') }, selector: def }],
    value: [{ properties: { fontSize: D(size), bold: B(true), fontColor: fill(R.accent), horizontalAlignment: S('center') }, selector: def }, { properties: { fontColor: fill(R.surface), bold: B(true) }, selector: sel }],
    fillCustom: [{ properties: { show: B(true), fillColor: fill(R.surface), transparency: D(0) }, selector: def }, { properties: { fillColor: fill(R.accent), transparency: D(0) }, selector: sel }], outline: [{ ...off, selector: def }],
    padding: [{ properties: { paddingSelection: S('Custom'), leftMargin: I(0), rightMargin: I(0), topMargin: I(0), bottomMargin: I(0) }, selector: def }],
    general: [{ properties: { filter: { filter: { Version: 2, From: [{ Name: 'p', Entity: t, Type: 0 }], Where: [{ Condition: { In: { Expressions: [{ Column: { Expression: { SourceRef: { Source: 'p' } }, Property: col } }], Values: [[{ Literal: { Value: `'${per.default.replace(/'/g, "''")}'` } }]] } } }] } } } }] },
    visualContainerObjects: frame('Period: ' + per.values.join(', ')) }; };

// ---------- sizes (approved proportions; heights leave room for each font) ----------
const SIZES = {
  large: { w: 880, h: 480, pad: 36, radius: 28, blur: 24, dist: 6, title: [18, 36, 20], value: [54, 60, 36], sub: [114, 28, 14], chart: [142, 216, 3, 10], dates: [360, 22, 10, 200], per: [390, 40, 12, 48], foot: [442, 22, 9] },
  small: { w: 400, h: 280, pad: 16, radius: 16, blur: 12, dist: 3, title: [10, 22, 12], value: [32, 36, 22], sub: [68, 20, 10], chart: [88, 112, 2, 9], dates: [199, 22, 9, 120], per: [222, 28, 10, 12], foot: [254, 20, 8] },
  tile: { w: 256, h: 144, pad: 12, radius: 12, blur: 8, dist: 2, title: [6, 22, 10], value: [28, 30, 18], sub: [58, 20, 9], chart: [80, 56, 2, 0] }
};

// ---------- main ----------
const args = process.argv.slice(2), dry = args.includes('--dry-run'), rebuild = args.includes('--rebuild'), specPath = args.find(a => !a.startsWith('--'));
if (!specPath) fail('pass the path of a spec file');
const spec = readJson(specPath), report = path.resolve(path.dirname(path.resolve(specPath)), spec.report || fail('spec.report is missing'));
if (!fs.existsSync(path.join(report, 'definition/pages/pages.json'))) fail(`no PBIR report at ${report}`);
const size = SIZES[spec.size] || fail('size must be large, small or tile'), cards = spec.cards || [], tile = spec.size === 'tile';
if (!cards.length) fail('the spec has no cards');
const addTo = !!spec.addToExistingPage, controls = tile ? (spec.controls ?? !addTo) : true;
// Period buttons, dates and footer are each left out when the spec doesn't have them.
const show = { period: controls && !!spec.period, dates: controls && !!spec.dates, footer: controls && !!spec.footer };
if (!tile && cards.length > 1 && show.period) fail('large and small cards carry their own period buttons, and those would filter each other on one page. Use size "tile" for several cards, or leave out "period"');
if (show.period && !(spec.period.column && spec.period.values?.includes(spec.period.default))) fail('period needs "column", "values" and a "default" that is one of the values');
if (show.dates && !(spec.dates.start && spec.dates.end)) fail('dates needs "start" and "end"');
// A misspelled option would otherwise be ignored without a word.
const KNOWN = { spec: 'report page size accent period dates footer lineKey tileWidth addToExistingPage controls cards', card: 'title value valueFormat valueSign subtitle note sign lowerIsBetter line lineLabel lineStep lineStyle lineColor baseline baselineLabel baselineStep band bars barFormat barLabelWidth date x y' };
const unknown = (o, k, where) => Object.keys(o).filter(x => !KNOWN[k].split(' ').includes(x)).forEach(x => console.warn(`WARNING: ${where} has an unknown option "${x}", which is ignored`));
unknown(spec, 'spec', 'the spec'); cards.forEach((c, i) => unknown(c, 'card', `card ${i + 1}`));

const model = loadModel(report), bad = [];
const check = (ref, kind) => { if (!ref) return; const [t, n] = parts(ref); if (model && !model.has(`${kind}:${t}[${n}]`)) bad.push(`${kind} ${t}[${n}]`); };
cards.forEach((c, i) => {
  for (const k of ['title', 'value']) if (!c[k]) fail(`card ${i + 1} needs "${k}"`);
  if (c.line && !(c.date && c.lineLabel)) fail(`card "${c.title}": a line needs "date" and "lineLabel"`);
  if (c.baseline && !(c.line && c.baselineLabel)) fail(`card "${c.title}": a baseline needs "line" and "baselineLabel"`);
  if (c.subtitle && c.note) fail(`card "${c.title}": use "subtitle" (a measure) or "note" (fixed text), not both`);
  if (c.lowerIsBetter && !c.sign && !c.valueSign) fail(`card "${c.title}": lowerIsBetter needs "sign" or "valueSign", because it decides which sign is green`);
  if (c.band && !c.baseline) fail(`card "${c.title}": a band fills the gap between "line" and "baseline", so it needs both`);
  if (c.bars && (!tile || c.line || c.bars.some(b => !b.value || !b.label))) fail(`card "${c.title}": bars are for tiles without a line, and each needs "value" and "label"`);
  if (c.bars && !spec.period?.column) fail(`card "${c.title}": bars need "period" in the spec, because the selected period is their category`);
  (c.bars || []).forEach(b => check(b.value, 'measure')); check(c.valueSign, 'measure');
  ['value', 'subtitle', 'sign', 'line', 'baseline'].forEach(k => check(c[k], 'measure')); check(c.date, 'column');
});
if (spec.period) check(spec.period.column, 'column');
if (show.dates) { check(spec.dates.start, 'measure'); check(spec.dates.end, 'measure'); }
if (bad.length) fail('not in the model: ' + bad.join('; '));
if (!model) console.warn('WARNING: no local model files, so measure and column names were not checked');

const theme = loadTheme(report), R = roles(theme, spec.accent); R.fonts = theme.fonts;
// Tiles are tight. Fonts other than Segoe UI are usually wider, so give those tiles 296 px (still four across).
if (tile) size.w = spec.tileWidth || (/^'?segoe ui/i.test(theme.fonts.value) ? 256 : 296);
// Large and small cards get shorter when a row is left out, so there is no empty gap.
if (!tile) { const { dates, per, foot } = size, dDates = show.dates ? 0 : per[0] - dates[0], dPer = show.period ? 0 : foot[0] - per[0], dFoot = show.footer ? 0 : size.h - foot[0] - Math.round(size.pad / 2);
  per[0] -= dDates; foot[0] -= dDates + dPer; size.h -= dDates + dPer + dFoot; }
const pages = path.join(report, 'definition/pages'), meta = readJson(path.join(pages, 'pages.json'));
const known = meta.pageOrder.map(n => ({ n, j: readJson(path.join(pages, n, 'page.json')) })), hit = known.find(p => p.j.displayName === spec.page);
if (!spec.page) fail('spec.page is missing');
if (hit && !addTo && !rebuild) fail(`page "${spec.page}" already exists. Pick another name, set addToExistingPage, or pass --rebuild if this script made the page`);
if (rebuild && (!hit || addTo)) fail('--rebuild needs an existing page and no addToExistingPage');
if (!hit && addTo) fail(`page "${spec.page}" does not exist`);
const PW = hit ? hit.j.width : 1280, PH = hit ? hit.j.height : 720, pageId = hit ? hit.n : 'ReportSection' + newId().slice(0, 12), vdir = path.join(pages, pageId, 'visuals');
const MARK = 'metricCardSkill';
if (rebuild) for (const d of fs.readdirSync(vdir)) if (!(readJson(path.join(vdir, d, 'visual.json')).annotations || []).some(a => a.name === MARK)) fail(`page "${spec.page}" has visuals this script did not make, so it was left alone`);
let z = 0; if (hit && !rebuild && fs.existsSync(vdir)) for (const d of fs.readdirSync(vdir)) z = Math.max(z, (readJson(path.join(vdir, d, 'visual.json')).position.z || 0) + 1000);

const out = [];
const put = (x, y, w, h, visual) => { out.push({ $schema: 'https://developer.microsoft.com/json-schemas/fabric/item/report/definition/visualContainer/2.9.0/schema.json', name: newId(), position: { x, y, z, height: h, width: w, tabOrder: z }, visual, annotations: [{ name: MARK, value: spec.size }] }); z += 1000; };
const dfmt = { customFormatString: S((spec.dates && spec.dates.format) || 'MMM d, yyyy') };
const keys = tile && controls ? [...new Set(cards.filter(c => c.line).map(c => `Solid line: ${c.lineLabel}.` + (c.baseline ? ` Dotted line: ${c.baselineLabel}.` : '')))] : [];
if (keys.length > 1 && !spec.lineKey) fail('the tiles\' lines mean different things, so set "lineKey" to one sentence that covers them, or put them on separate pages');
const flow = tile || cards.length > 1, topRow = tile && (show.period || show.dates || keys.length > 0);
const M = 24, GAP = 16, top0 = topRow ? 72 : M, perRow = Math.floor((PW - 2 * M + GAP) / (size.w + GAP)), boxes = [];
if (tile && controls) {
  let x = M;
  if (show.period) { const n = spec.period.values.length, longest = Math.max(...spec.period.values.map(v => String(v).length));
    const bw = Math.round(n * Math.max(61.4, longest * 8 + 28));   // longer period names need wider buttons
    put(M, 24, bw, 28, buttons(R, spec.period, 10, 12)); x += bw + 16; }
  if (show.dates) { put(x, 27, 88, 22, value(R, spec.dates.start, 10, fill(R.pageMuted), false, 'right', 'First date shown', dfmt)); put(x + 92, 28, 20, 22, text(R, 'to', 10, R.pageMuted, 'center')); put(x + 116, 27, 88, 22, value(R, spec.dates.end, 10, fill(R.pageMuted), false, 'left', 'Last date shown', dfmt)); x += 220; }
  if (keys.length) { if (PW - M - x < 200) fail('no room for the line key next to the period buttons. Use shorter period names'); put(x, 28, PW - M - x, 22, text(R, spec.lineKey || keys[0], 10, R.pageMuted, 'right')); }
  if (show.footer) put(M, PH - 36, 600, 20, text(R, spec.footer, 8, R.pageMuted));
}
cards.forEach((c, i) => {
  const X = c.x ?? (flow ? M + (i % perRow) * (size.w + GAP) : (PW - size.w) / 2), Y = c.y ?? (flow ? top0 + Math.floor(i / perRow) * (size.h + GAP) : (PH - size.h) / 2), p = size.pad, W = size.w - 2 * p;
  if (X < 0 || Y < 0 || X + size.w > PW || Y + size.h > PH) fail(`card "${c.title}" does not fit on the ${PW} x ${PH} page`);
  if (boxes.some(b => X < b[0] + size.w && b[0] < X + size.w && Y < b[1] + size.h && b[1] < Y + size.h)) fail(`card "${c.title}" overlaps another card`); boxes.push([X, Y]);
  put(X, Y, size.w, size.h, surface(R, size.radius, size.blur, size.dist));
  put(X + p, Y + size.title[0], W, size.title[1], text(R, c.title, size.title[2], R.text, 'left', true));
  put(X + p, Y + size.value[0], W, size.value[1], value(R, c.value, size.value[2], signColor(R, c.valueSign, c.lowerIsBetter), true, 'left', c.title, c.valueFormat ? { labelDisplayUnits: D(-1), customFormatString: S(c.valueFormat) } : {}));
  if (c.subtitle) put(X + p, Y + size.sub[0], W, size.sub[1], value(R, c.subtitle, size.sub[2], signColor(R, c.sign, c.lowerIsBetter), true, 'left', c.title + ': change in the selected period'));
  if (c.note) put(X + p, Y + size.sub[0], W, size.sub[1], text(R, c.note, size.sub[2], R.muted));
  if (c.bars) { const [y, h] = size.chart, names = c.barLabelWidth || 84, row = h * BAR_SHARE / c.bars.length, y0 = Y + y + h * (1 - BAR_SHARE) / 2 + 3;   // +3: shape text sits slightly above center
    c.bars.forEach((b, i) => put(X + p, Math.round(y0 + i * row), names, Math.round(row), text(R, b.label, size.sub[2], R.muted)));
    put(X + p + names, Y + y, W - names, h, bars(R, c, size.sub[2], spec.period.column, h)); }
  if (c.line) put(X + p, Y + size.chart[0], W, size.chart[1], chart(R, c, size.chart[2], size.chart[3]));
  if (!tile) { const d = size.dates, q = size.per;
    if (show.dates) { put(X + p, Y + d[0], d[3], d[1], value(R, spec.dates.start, d[2], fill(R.muted), false, 'left', 'First date shown', dfmt)); put(X + size.w - p - d[3], Y + d[0], d[3], d[1], value(R, spec.dates.end, d[2], fill(R.muted), false, 'right', 'Last date shown', dfmt)); }
    if (show.period) put(X + p, Y + q[0], W, q[1], buttons(R, spec.period, q[2], q[3])); if (show.footer) put(X + p, Y + size.foot[0], W, size.foot[1], text(R, spec.footer, size.foot[2], R.muted)); }
});

console.log(`Theme: ${theme.name}`);
for (const [k, r] of Object.entries(R)) if (r.ratio) console.log(`  ${k.padEnd(9)} ${(r.hex || `slot ${r.slot} (${r.pct})`).padEnd(16)} contrast ${r.ratio.toFixed(1)}`);
console.log(`  fonts     ${theme.fonts.value} / ${theme.fonts.title} / ${theme.fonts.label}`);
if (R.positive === R.text) console.log('  NOTE: no readable green in the theme palette, so gains use the text color');
if (R.negative === R.text) console.log('  NOTE: no readable red in the theme palette, so losses use the text color');
const left = Object.entries({ period: 'period buttons', dates: 'dates', footer: 'footer' }).filter(([k]) => controls && !show[k]).map(x => x[1]);
if (left.length) console.log('Left out, because the spec does not have them: ' + left.join(', '));
if (dry) { console.log(`Dry run: ${out.length} visuals for "${spec.page}", nothing written`); process.exit(0); }
const save = (p, o) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(o, null, 2)); };
if (rebuild) for (const d of fs.readdirSync(vdir)) fs.rmSync(path.join(vdir, d), { recursive: true });
for (const v of out) save(path.join(vdir, v.name, 'visual.json'), v);
if (!hit) { save(path.join(pages, pageId, 'page.json'), { $schema: known[0].j.$schema, name: pageId, displayName: spec.page, displayOption: 'FitToPage', height: PH, width: PW }); save(path.join(pages, 'pages.json'), { ...meta, pageOrder: [...meta.pageOrder, pageId], activePageName: pageId }); }
console.log(`Wrote ${out.length} visuals to "${spec.page}" (${pageId})`);
