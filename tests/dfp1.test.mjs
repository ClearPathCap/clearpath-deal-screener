// ─── DF-P1 Mobile quick read (2026-11-22) ────────────────────────────────────
// Owner direction: Fix & Flip on a phone — purchase price, ARV and repair budget
// first, the Min Profit Target editable and visible beside them, every other
// existing control behind progressive disclosure, and a result that says it is
// preliminary, lists the assumptions behind it with their source, separates
// missing information from a negative outcome and opens the full analysis.
// Layout + display only: the analyzer still runs the canonical computeFlip /
// computeFlipStress / flipVerdict with unchanged thresholds. This suite pins
// (§A) the form by source, (§B) the pure source-labelling model, (§C) the
// collapsed-section summaries, (§D) analyzer ↔ engine parity across the verdict,
// stress and failure boundaries by EXECUTING the real flip.js, (§E) the
// collapsed-section reveal for a blocking field, and (§F) scope guards.
// Run: node --import ./tests/_hooks/register-stubs.mjs tests/dfp1.test.mjs
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const JS = pathToFileURL(join(ROOT, 'docs', 'src', 'js') + '/').href;
const src = (rel) => readFileSync(join(ROOT, rel), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('  FAIL: ' + msg); } };

let fundingCalls = 0;
globalThis.__dfp1Funding = () => { fundingCalls++; };
const STUBS = {
  'clearpath.js': `export const maybeShowFundingButton = (r) => globalThis.__dfp1Funding(r); export const getPipelineFundingButtonHTML = () => ''; export const handlePipelineFundingClick = () => {}; export const getFundingLabel = () => '';`,
};
registerHooks({
  resolve(spec, ctx, next) { const base = spec.split('/').pop(); if (STUBS[base] && ctx.parentURL && ctx.parentURL.includes('/docs/src/js/')) return { url: 'stub:' + base, shortCircuit: true }; return next(spec, ctx); },
  load(url, ctx, next) { if (url.startsWith('stub:')) return { format: 'module', source: STUBS[url.slice(5)], shortCircuit: true }; if (url.startsWith('file:') && url.includes('/docs/src/js/')) return { format: 'module', source: readFileSync(fileURLToPath(url), 'utf8'), shortCircuit: true }; return next(url, ctx); },
});

// ── minimal DOM built from the shipped index.html (inputs + selects) ─────────
const elements = new Map();
function makeEl(id) {
  const L = {};
  return { id, value: '', textContent: '', innerHTML: '', style: {}, checked: false, dataset: {}, attrs: {}, className: '', parentNode: null, validity: { badInput: false },
    classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, contains(c) { return this._s.has(c); }, toggle() {} },
    setAttribute(n, v) { this.attrs[n] = String(v); }, getAttribute(n) { return n in this.attrs ? this.attrs[n] : null; }, removeAttribute(n) { delete this.attrs[n]; },
    addEventListener(t, f) { (L[t] || (L[t] = [])).push(f); }, dispatchEvent(ev) { (L[ev.type] || []).forEach(f => f.call(this, ev)); return true; },
    focus() {}, blur() {}, scrollIntoView() {}, closest() { return null; }, appendChild(c) { return c; }, querySelector() { return null; }, querySelectorAll() { return []; },
    getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0 }; } };
}
const el = (id) => { if (!elements.has(id)) elements.set(id, makeEl(id)); return elements.get(id); };
const html = src('docs/index.html');
for (const m of html.matchAll(/<input\b([^>]*)>/g)) {
  const attrs = m[1]; const id = (attrs.match(/\bid="([^"]+)"/) || [])[1]; if (!id) continue;
  const e = el(id); const v = (attrs.match(/\bvalue="([^"]*)"/) || [])[1]; if (v !== undefined) e.value = v; e.defaultValue = v !== undefined ? v : '';
}
for (const m of html.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/g)) {
  const id = (m[1].match(/\bid="([^"]+)"/) || [])[1]; if (!id) continue;
  const opts = [...m[2].matchAll(/<option(?:\s+value="([^"]*)")?[^>]*>([^<]*)<\/option>/g)].map(o => ({ value: o[1] !== undefined ? o[1] : o[2].trim() }));
  const e = el(id); e.options = opts; e.value = opts.length ? opts[0].value : '';
}
globalThis.document = { getElementById: el, querySelector: () => null, querySelectorAll: () => [], createElement: t => makeEl('_' + t + '_' + Math.random()), body: makeEl('body'), addEventListener() {} };
globalThis.window = globalThis; globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };

const flip = await import(JS + 'flip.js');
const FIN = await import(JS + 'finance.js');
const FMT = await import(JS + 'format.js');

// ── §A the form, by source ───────────────────────────────────────────────────
console.log('— §A Fix & Flip form: quick inputs first, everything else preserved behind disclosure ─');
const page = html.slice(html.indexOf('id="page-flip"'), html.indexOf('id="page-rental"'));
const pos = (needle) => page.indexOf(needle);
{
  const ORIGINAL_IDS = ['flip-slots', 'flip-review-banner', 'self-reno', 'f-addr', 'f-city', 'f-state', 'f-ptype', 'f-units', 'f-ask', 'f-arv',
    'repair-result', 'repair-est', 'use-est-btn', 'sqft', 'f-rep', 'f-hold', 'f-loan', 'f-rate', 'f-points', 'f-cc1', 'f-cc2', 'f-carry', 'f-target',
    'flip-guide', 'fg-range', 'fg-labor', 'fg-basis', 'fg-soft', 'fg-adopt', 'hold-cost-label', 'carry-total-row', 'carry-total-text',
    'flip-results', 'flip-stale', 'flip-verdict', 'fvtag', 'fvlabel', 'fvsub', 'fv-whatif', 'flip-metrics', 'flip-funding-btn', 'flip-breakdown',
    'flip-deal-name', 'flip-save-btn', 'flip-notes', 'flip-save-confirm'];
  const missing = ORIGINAL_IDS.filter(id => (html.match(new RegExp('id="' + id + '"', 'g')) || []).length !== 1);
  ok(missing.length === 0, 'A1 every pre-DF-P1 Fix & Flip id still ships exactly once (no field removed or duplicated): ' + missing.join(','));
  const firstAnalyze = pos('<button class="btn-analyze" onclick="analyzeFlip()">Analyze This Deal</button>');
  ok(firstAnalyze > -1 && ['id="f-ask"', 'id="f-arv"', 'id="f-rep"', 'id="f-target"'].every(n => pos(n) > -1 && pos(n) < firstAnalyze),
     'A2 purchase price, ARV, repair budget and Min Profit Target all precede the primary Analyze button');
  ok(['id="f-ask"', 'id="f-arv"', 'id="f-rep"', 'id="f-target"'].every(n => pos(n) < pos('<details')),
     'A3 none of the four quick inputs sits inside a collapsible section');
  ok(/id="f-target"[^>]*value="40,000"/.test(page) && /id="f-target-source"[^>]*>[^<]*pre-filled from your market \(about 9% of its median ARV\), or \$40,000 by default; you can change it/.test(page),
     'A4 the Min Profit Target keeps its $40,000 shell default and its pre-fill source is stated beside it (SEO wave-2 wording)');
  ok(!/no market (is )?selected/.test(html), 'A4b independent review M1: the app no longer says "with no market selected" (matches SEO wave-2 W6)');
  const sections = [...page.matchAll(/<details class="more-section" id="([^"]+)">([\s\S]*?)<\/details>/g)].map(m => ({ id: m[1], body: m[2] }));
  ok(sections.map(s => s.id).join() === 'flip-more-repair,flip-more-fin,flip-more-costs,flip-more-prop', 'A5 four refine sections in order: repair, financing, costs, property');
  const inSection = (sid, ids) => { const s = sections.find(x => x.id === sid); return !!s && ids.every(i => s.body.includes('id="' + i + '"')); };
  ok(inSection('flip-more-repair', ['self-reno', 'sqft', 'repair-est', 'use-est-btn']), 'A6 renovation scope + repair estimator live in the repair section');
  ok(inSection('flip-more-fin', ['f-loan', 'f-rate', 'f-points']), 'A7 loan, rate and points live in the financing section');
  ok(inSection('flip-more-costs', ['f-hold', 'f-carry', 'f-cc1', 'f-cc2', 'carry-total-row']), 'A8 hold, monthly hold cost, buy/sell costs and the carry total live in the costs section');
  ok(inSection('flip-more-prop', ['f-addr', 'f-city', 'f-state', 'f-ptype', 'f-units']), 'A9 address, city/state, type and units live in the property section');
  ok(sections.every(s => !/\bopen\b/.test(page.slice(page.indexOf('id="' + s.id + '"') - 40, page.indexOf('id="' + s.id + '"')))) &&
     sections.every(s => new RegExp('<summary>[\\s\\S]*?id="flip-sum-' + s.id.replace('flip-more-', '') + '"').test(s.body)),
     'A10 sections start collapsed and each summary carries a live current-values line');
  const analyzeButtons = page.match(/<button class="btn-analyze[^"]*" onclick="analyzeFlip\(\)">/g) || [];
  ok(analyzeButtons.length === 2 && pos('btn-analyze-refine') > pos('id="flip-more-prop"') && pos('btn-analyze-refine') < pos('id="flip-results"'),
     'A11 a second Analyze (same handler) follows the refine sections; no other trigger was added');
  ok((page.match(/>Analyze This Deal<\/button>/g) || []).length === 2, 'A11b both triggers say "Analyze This Deal" (no "Re-analyze" before any analysis — browser finding 4)');
  const iErr = pos('id="flip-input-errors"');
  ok(iErr > pos('<button class="btn-analyze" onclick="analyzeFlip()">') && iErr < pos('<details'), 'A11c range / incomplete messages render under the primary Analyze, above the refine sections (browser finding 2)');
  ok(!/id="f-target"[^>]*aria-describedby/.test(page), 'A11d f-target carries no aria-describedby a blocking run could overwrite and drop (review L2)');
  const res = page.slice(pos('id="flip-results"'));
  const iM = res.indexOf('id="flip-metrics"'), iQ = res.indexOf('id="flip-firstlook"'), iF = res.indexOf('id="flip-funding-btn"'), iB = res.indexOf('id="flip-breakdown"');
  ok(iM > -1 && iQ > iM && iF > iQ && iB > iF, 'A12 the quick-read panel follows the metric tiles and precedes the funding CTA and breakdown (A8 order kept)');
  // RE-PINNED 2026-12-21 (owner phone audit, FF-08): the handler is still exposed to the inline onclick, but as a wrapper. In the
  // guided steps the input sections are hidden on the results step, so the old handler did nothing there; the wrapper opens Step 4
  // (the first step whose figures DealFit assumed) and otherwise calls flip.js openFlipDetails unchanged.
  ok(/onclick="openFlipDetails\(\)"/.test(res) && /window|Object\.assign/.test(src('docs/src/js/main.js')) && /openFlipDetails: \(\) => \{ const pg = document\.getElementById\('page-flip'\); if \(pg && pg\.classList\.contains\('uw-steps'\)\) \{ uwShow\(4\);[^\n]*\} else openFlipDetails\(\); \},/.test(src('docs/src/js/main.js')),
     'A13 the quick read offers the route to the full analysis, exposed to the inline handler');
  ok(!/first look/i.test(html + src('docs/src/js/flip.js') + src('docs/src/css/styles.css')), 'A14 no "first look" wording (prohibited funding-priority phrase, tier law)');
  { const mainSrc = src('docs/src/js/main.js');
    const fnBody = (name) => { const i = mainSrc.indexOf('function ' + name + '('); return i < 0 ? '' : mainSrc.slice(i, mainSrc.indexOf('\n}', i)); };
    ok(/selfEl\.checked = type === 'flip' \? !!data\.self[^\n]*\r?\n\s*if \(selfEl && type === 'flip' && selfEl\.dataset\) selfEl\.dataset\.reviewPrefill = '1';/.test(mainSrc)
       && /delete s\.dataset\.reviewPrefill/.test(fnBody('releaseReviewProtection'))
       && /delete s\.dataset\.reviewPrefill/.test(fnBody('updateSelfReno'))
       && /delete s\.dataset\.reviewPrefill/.test(fnBody('clearNewDeal')),
       'A15 main.js marks the reviewed self-renovating toggle as prefilled and releases it on review end, user toggle and Clear & New Deal (independent review L2)'); }
}

// ── §B pure source-labelling model ───────────────────────────────────────────
console.log('— §B flipFirstLookModel: every assumption is named, with an honest source ─');
const D = { 'f-hold': '5', 'f-cc1': '2', 'f-cc2': '5', 'f-carry': '900', 'f-target': '40,000', 'f-rate': '10', 'f-points': '3' };
const base = (over = {}) => ({
  used: { hold: 5, cc1: 2, cc2: 5, carry: 2900, target: 38000, rate: 10, points: 3, loan: 0, rep: 60000, self: false, financed: false },
  raw: { ...D, 'f-carry': '2,900', 'f-target': '38,000' }, defaults: D, userEdited: {}, presetText: { 'f-carry': '2,900', 'f-target': '38,000' }, repSource: 'manual',
  cls: 'hot', addr: '', state: '', ptype: '', ...over,
});
const item = (m, k) => m.items.find(i => i.key === k);
{
  const m = flip.flipFirstLookModel(base());
  // RE-PINNED 2026-12-10 (owner decision 1): the hold cost DealFit writes is this property's planning estimate, not a market figure.
  ok(item(m, 'target').source === 'Market estimate' && item(m, 'carry').source === 'Planning estimate', 'B1 the market-preset target is a market estimate; the hold cost DealFit wrote is a planning estimate');
  ok(['hold', 'cc1', 'cc2', 'fin'].every(k => item(m, k).source === 'DealFit default' && item(m, k).assumed), 'B2 untouched hold, buy/sell costs and all-cash financing are DealFit defaults');
  ok(m.assumed === 6 && /plus 6 assumed inputs/.test(m.lead), 'B3 the lead counts the assumed inputs (6)');
  ok(/^This strong signal relies partly on assumed inputs/.test(m.lead), 'B4 a strong signal built on assumptions says so first');
  ok(!item(m, 'rep'), 'B5 a typed repair budget is not listed as an assumption');
  const est = flip.flipFirstLookModel(base({ repSource: 'estimator' }));
  ok(item(est, 'rep').source === 'Planning estimate' && est.assumed === 7, 'B6 an estimator-filled repair budget is a planning estimate (assumed)');
  const typed = flip.flipFirstLookModel(base({ userEdited: { 'f-target': true, 'f-carry': true, 'f-hold': true }, raw: { ...D, 'f-hold': '6', 'f-carry': '1,800', 'f-target': '45,000', 'f-cc1': '1.5', 'f-cc2': '6' },
    used: { hold: 6, cc1: 1.5, cc2: 6, carry: 1800, target: 45000, rate: 11, points: 2, loan: 200000, rep: 60000, self: true, financed: true } }));
  ok(['target', 'carry', 'hold', 'cc1', 'cc2', 'loan'].every(k => item(typed, k).source === 'Your entry'), 'B7 values the user typed are labelled their entry');
  ok(item(typed, 'rate').source === 'DealFit default' && item(typed, 'points').source === 'DealFit default', 'B8 a financed run still flags untouched rate / points as defaults');
  ok(item(typed, 'self') && /75% of ARV/.test(item(typed, 'self').value), 'B9 self-renovating is disclosed with its Max Offer effect');
  // RE-PINNED 2026-12-02 (RF-P1, Dan's bounded implementation authorization; GPT D3): an explicit 0 in a zero-valid field
  // (here selling costs) is now used as 0 and is the investor's entry; a 0 the analyzer still replaces (hold) is reported
  // as the default it became, never "your entry".
  const zero = flip.flipFirstLookModel(base({ raw: { ...D, 'f-carry': '2,900', 'f-target': '38,000', 'f-cc2': '0', 'f-hold': '0' }, userEdited: {},
    used: { ...base().used, cc2: 0 } }));
  ok(item(zero, 'cc2').source === 'Your entry' && item(zero, 'cc2').value === '0%', 'B10 (RF-P1) an explicit 0 selling cost is used as 0% and labelled the investor\'s entry');
  ok(item(zero, 'hold').source === 'DealFit default' && item(zero, 'hold').value === '5 mo', 'B10b a 0 the analyzer replaced with its fallback (hold) is still reported as the default it became (never "your entry")');
  const noMarket = flip.flipFirstLookModel(base({ presetText: {}, raw: D, used: { ...base().used, carry: 900, target: 40000 } }));
  ok(item(noMarket, 'target').source === 'DealFit default' && item(noMarket, 'carry').source === 'DealFit default', 'B11 with no market, target and hold cost are DealFit defaults');
  const adopted = flip.flipFirstLookModel(base({ adoptedTarget: '39,000', raw: { ...D, 'f-carry': '2,900', 'f-target': '39,000' } }));
  ok(item(adopted, 'target').source === 'DealFit suggestion you adopted' && !item(adopted, 'target').assumed, 'B12 an adopted DealFit midpoint is the user\'s choice, labelled as such');
  const pass1 = flip.flipFirstLookModel(base({ cls: 'pass' }));
  ok(/Nothing required is missing: this verdict reflects the economics of the numbers shown, not missing information\./.test(pass1.lead) && !/strong signal/.test(pass1.lead),
     'B13 a NOT A DEAL verdict states it is economics, not missing information');
  const warm = flip.flipFirstLookModel(base({ cls: 'warm' }));
  ok(!/strong signal/.test(warm.lead) && !/Nothing required is missing/.test(warm.lead), 'B14 a NEEDS REVIEW verdict carries neither the strong-signal nor the negative-outcome line');
  ok(/property address, state, property type/.test(m.missingText) && /^Optional, not entered: /.test(m.missingText) && /adjust the tax estimate slightly/.test(m.missingText), 'B15 optional facts not yet given are listed as missing information, separately');
  const full = flip.flipFirstLookModel(base({ addr: '1 Main St', state: 'NC', ptype: 'SFR' }));
  ok(full.missingText === '', 'B16 nothing is listed missing once address, state and type are given');
  const allMine = flip.flipFirstLookModel(base({ userEdited: { 'f-target': true, 'f-carry': true, 'f-hold': true }, raw: { ...D, 'f-hold': '4', 'f-carry': '1,000', 'f-target': '30,000', 'f-cc1': '3', 'f-cc2': '6', 'f-rate': '9', 'f-points': '2' },
    used: { hold: 4, cc1: 3, cc2: 6, carry: 1000, target: 30000, rate: 9, points: 2, loan: 100000, rep: 50000, self: false, financed: true } }));
  ok(allMine.assumed === 0 && /Every input listed below is your own entry/.test(allMine.lead) && !/strong signal relies/.test(allMine.lead), 'B17 with no assumptions the lead says so and adds no caveat');
  ok(!/(approv|qualif|guarantee|pre-?approv|lender will)/i.test([m, pass1, warm, est, allMine].map(x => x.lead + x.missingText + x.items.map(i => i.label + i.value).join('')).join(' ')),
     'B18 broker compliance: no approval / qualification / guarantee language in any quick-read copy');
  // Review M1: a saved deal's prefilled values are protected (userEdited) AND marked
  // reviewPrefill — they must never be claimed as typed by the user.
  const PF = { 'f-hold': true, 'f-carry': true, 'f-target': true, 'f-cc1': true, 'f-cc2': true, 'f-rate': true, 'f-points': true };
  const saved = flip.flipFirstLookModel(base({ userEdited: { ...PF }, prefilled: { ...PF }, raw: { ...D, 'f-carry': '2,900', 'f-target': '31,000' } }));
  ok(['target', 'hold', 'carry', 'cc1', 'cc2'].every(k => item(saved, k).source === 'From your saved deal'), 'B19 every review-prefilled value reads "From your saved deal" — one provenance, one label (review M1)');
  ok(!saved.items.some(i => i.source === 'Your entry') && /5 values come from your saved deal — confirm they still apply\./.test(saved.lead), 'B20 none is labelled "Your entry"; the lead asks the user to confirm them');
  const retyped = flip.flipFirstLookModel(base({ userEdited: { ...PF }, prefilled: { ...PF, 'f-hold': false }, raw: { ...D, 'f-hold': '7', 'f-carry': '2,900', 'f-target': '31,000' } }));
  ok(item(retyped, 'hold').source === 'Your entry' && item(retyped, 'carry').source === 'From your saved deal', 'B21 a value the user retyped during the review becomes their entry');
  // Review M2: "Market estimate" only while the field still holds the preset's own text.
  const gone = flip.flipFirstLookModel(base({ raw: D, used: { ...base().used, carry: 900, target: 40000 } }));
  ok(item(gone, 'target').source === 'DealFit default' && item(gone, 'carry').source === 'DealFit default', 'B22 after a preset ran, the HTML defaults back on the form read "DealFit default", not "Market estimate" (review M2)');
  // Review L1: an adopted midpoint wins over a stale userEdited mark; absent adoption, it does not apply.
  const adoptEd = flip.flipFirstLookModel(base({ adoptedTarget: '39,000', userEdited: { 'f-target': true }, raw: { ...D, 'f-carry': '2,900', 'f-target': '39,000' } }));
  ok(item(adoptEd, 'target').source === 'DealFit suggestion you adopted', 'B23 adopting after typing still reads as the adopted suggestion');
  ok(/You can add them under Property details/.test(m.missingText) && !/before you save/.test(m.missingText), 'B24 the missing-facts line does not claim saving requires them (review L4)');
  // Independent review L2 + L3: saved-deal loan and self-renovating rows; "(est.)" on every loan figure.
  const fin = { used: { ...base().used, loan: 150000, rate: 11, points: 2, financed: true, self: true }, raw: { ...D, 'f-carry': '2,900', 'f-target': '38,000', 'f-rate': '11', 'f-points': '2' } };
  const savedFin = flip.flipFirstLookModel(base({ ...fin, prefilled: { 'f-loan': true, 'self-reno': true, 'f-rate': true, 'f-points': true }, userEdited: { 'f-rate': true, 'f-points': true } }));
  ok(['loan', 'rate', 'points', 'self'].every(k => item(savedFin, k).source === 'From your saved deal'), 'B25 a saved deal\'s loan, rate, points and self-renovating rows read "From your saved deal" (independent review L2)');
  const typedFin = flip.flipFirstLookModel(base(fin));
  ok(item(typedFin, 'loan').source === 'Your entry' && item(typedFin, 'self').source === 'Your entry', 'B26 a typed loan and a user-toggled self-renovating stay "Your entry"');
  ok(['loan', 'rate', 'points'].every(k => /\(est\.\)$/.test(item(typedFin, k).value)) && item(typedFin, 'loan').value === '$150,000 (est.)', 'B27 every loan figure in the quick read carries "(est.)" (independent review L3, law §5)');
  // Re-verification N2: a lead with no assumption must not call saved-deal values the user's own entry.
  const ALL = { 'f-hold': true, 'f-carry': true, 'f-target': true, 'f-cc1': true, 'f-cc2': true, 'f-rate': true, 'f-points': true, 'f-loan': true, 'self-reno': true };
  const finRaw = { ...D, 'f-carry': '2,900', 'f-target': '38,000', 'f-rate': '11', 'f-points': '2' };
  const allSaved = flip.flipFirstLookModel(base({ ...fin, raw: finRaw, prefilled: { ...ALL }, userEdited: { ...ALL } }));
  ok(allSaved.assumed === 0 && !/your own entry/.test(allSaved.lead) && /No input listed below is assumed: each comes from your saved deal\./.test(allSaved.lead)
     && /9 values come from your saved deal — confirm they still apply\./.test(allSaved.lead), 'B28 only saved-deal values: the lead says they come from the saved deal, never "your own entry" (re-verification N2) — ' + allSaved.lead);
  const mixed = flip.flipFirstLookModel(base({ ...fin, raw: { ...finRaw, 'f-rate': '12' }, prefilled: { ...ALL, 'f-rate': false }, userEdited: { ...ALL } }));
  ok(mixed.assumed === 0 && item(mixed, 'rate').source === 'Your entry' && /each is either your own entry or a value from your saved deal\./.test(mixed.lead) && /8 values come from your saved deal/.test(mixed.lead),
     'B29 entries and saved values together: the lead names both, and each row keeps its own label (re-verification N2)');
  ok(/Every input listed below is your own entry\./.test(allMine.lead) && !/saved deal/.test(allMine.lead), 'B30 with no saved value the all-entries lead is unchanged');
  ok(['hold', 'carry', 'target', 'cc1', 'cc2', 'rate', 'points'].every(k => item(allSaved, k).assumed === false) && item(allSaved, 'fin') === undefined, 'B31 the lead wording changes no row: saved values are still not counted as assumptions');
  // Re-verification I-b: a value the user typed that equals the default is their entry; the same text untouched is the default.
  const typedDefault = flip.flipFirstLookModel(base({ ...fin, raw: { ...D, 'f-carry': '2,900', 'f-target': '38,000' }, userEdited: { 'f-rate': true, 'f-points': true, 'f-cc1': true, 'f-cc2': true, 'f-hold': true } }));
  ok(['rate', 'points', 'cc1', 'cc2', 'hold'].every(k => item(typedDefault, k).source === 'Your entry' && !item(typedDefault, k).assumed), 'B32 typing the default number (10%, 3 pts, 2%, 5%, 5 mo) reads "Your entry" — the source follows the interaction');
  const untouchedDefault = flip.flipFirstLookModel(base({ ...fin, raw: { ...D, 'f-carry': '2,900', 'f-target': '38,000' } }));
  ok(['rate', 'points', 'cc1', 'cc2', 'hold'].every(k => item(untouchedDefault, k).source === 'DealFit default' && item(untouchedDefault, k).assumed), 'B33 the same numbers left untouched read "DealFit default"');
}

// ── §C summaries ─────────────────────────────────────────────────────────────
console.log('— §C collapsed-section summaries mirror the analyzer\'s own fallbacks ─');
{
  const s = flip.flipSectionSummaries({ self: false, sqft: '', loan: '', rate: '10', points: '3', hold: '5', carry: '2,900', cc1: '2', cc2: '5', addr: '', state: '' });
  ok(s.repair === 'Hired labor' && s.fin === 'All-cash view — no loan cost modeled' && s.costs === '5 mo hold · $2,900/mo · buy 2% · sell 5%' && s.prop === 'Address not entered', 'C1 default summaries');
  const t = flip.flipSectionSummaries({ self: true, sqft: '1400', loan: '150,000', rate: '11.5', points: '2', hold: '7', carry: '1,250', cc1: '1.5', cc2: '6', addr: '412 Oak St, Charlotte NC', state: 'NC' });
  ok(t.repair === 'Self-renovating labor · 1,400 sf' && t.fin === '$150,000 loan · 11.5% · 2 pts (est.)' && t.costs === '7 mo hold · $1,250/mo · buy 1.5% · sell 6%' && t.prop === '412 Oak St, NC', 'C2 edited summaries');
  const z = flip.flipSectionSummaries({ hold: '', carry: '', cc1: '0', cc2: '', rate: '', points: '', loan: '100,000' });
  // RE-PINNED 2026-12-02 (RF-P1, Dan's bounded implementation authorization; GPT D3): a valid explicit zero in buying
  // costs now means 0% in the analyzer, so the summary shows "buy 0%"; the blank fields still show the fallbacks.
  ok(z.costs === '5 mo hold · $900/mo · buy 0% · sell 5%' && z.fin === '$100,000 loan · 10% · 3 pts (est.)', 'C3 blank fields summarise as the fallback the analyzer would use, an explicit zero as 0 (RF-P1); loan terms carry (est.) (independent review L3)');
  // Independent review L1: a half-typed number (validity.badInput → value '') is never summarised as the fallback.
  const half = flip.flipSectionSummaries({ hold: '', cc1: '', cc2: '2', rate: '', points: '3', loan: '100,000', sqft: '', self: false,
    badInput: { hold: true, cc1: true, rate: true, sqft: true } });
  ok(half.costs === 'hold needs a number · $900/mo · buy % needs a number · sell 2%' && half.fin === '$100,000 loan · rate needs a number · 3 pts (est.)'
     && half.repair === 'Hired labor · square footage needs a number' && !/5 mo hold|buy 2%|10%/.test(half.costs + half.fin),
     'C6 half-typed hold / buy % / rate / sqft read "needs a number", never the 5 mo / 2% / 10% fallback (independent review L1)');
  const bad = flip.flipSectionSummaries({ loan: '12a', carry: '9OO', hold: '5', cc1: '2', cc2: '5' });
  ok(bad.fin === 'Loan amount needs a valid dollar amount' && /monthly cost needs a valid amount/.test(bad.costs) && !/\$12|\$9\//.test(bad.fin + bad.costs),
     'C4 a malformed loan / hold cost is never summarised as a parsed dollar amount (browser finding 1, review L3)');
  const tierSt = flip.flipSectionSummaries({ self: false, sqft: '1600', tier: 'Full Gut', addr: '12 Test Ln, Rock Hill SC', state: 'sc' });
  ok(tierSt.repair === 'Hired labor · 1,600 sf · Full Gut estimate' && tierSt.prop === '12 Test Ln, SC', 'C5 the repair summary names the estimator tier; the state displays upper-case');
}

// ── §D analyzer ↔ canonical engine parity, by execution ──────────────────────
console.log('— §D the real analyzer still equals computeFlip / computeFlipStress / flipVerdict (no new engine) ─');
const set = (id, v) => { el(id).value = v; };
// RE-PINNED 2026-12-02 (RF-P1 7j, GPT-approved positive provenance): a zero in holding cost, buying %, selling %, rate or
// points counts as entered only after a TRUSTED keystroke in that field (or a reviewed record's zeroEntered list, or Rapid
// Fire's transfer of an entered holding cost). The real main.js keystroke listener is wired here, executed from source, and
// `ev(true)` — the existing §Y helper, moved up — stands for a keystroke. runFlip types each zero-valid value its fixture
// names (the investor's own entry); a default the fixture does not name is written with no event, and `typed: false` (Rapid
// Fire's transfer, which carries its own mark) types nothing.
const ev = (trusted) => ({ type: 'input', isTrusted: trusted });
const ZERO_FIELD = { carry: 'f-carry', cc1: 'f-cc1', cc2: 'f-cc2', rate: 'f-rate', points: 'f-points' };
{ const M0 = src('docs/src/js/main.js').replace(/\r\n/g, '\n'); const a = M0.indexOf('FLIP_ZERO_OK.forEach(id =>');
  new Function('document', 'FLIP_ZERO_OK', M0.slice(a, M0.indexOf('\n', a)))(globalThis.document, flip.FLIP_ZERO_OK); }
function runFlip(f, { typed = true } = {}) {
  set('f-addr', f.addr || ''); set('f-city', ''); set('f-state', '');
  // RE-PINNED 2026-12-10 (owner decisions 1 and 3): an untouched form now starts with a BLANK holding cost (the analyzer writes
  // this property's estimate) and 6% selling costs (the HTML defaults). Was '900' / '5'.
  set('f-ask', f.ask); set('f-arv', f.arv); set('f-rep', f.rep); set('f-hold', f.hold ?? '5'); set('f-cc1', f.cc1 ?? '2'); set('f-cc2', f.cc2 ?? '6');
  set('f-carry', f.carry ?? ''); set('f-target', f.target ?? '40,000'); set('sqft', ''); set('f-loan', f.loan ?? ''); set('f-rate', f.rate ?? '10'); set('f-points', f.points ?? '3');
  el('self-reno').checked = !!f.self; set('f-ptype', ''); set('f-units', '');
  if (typed) for (const [k, id] of Object.entries(ZERO_FIELD)) if (f[k] !== undefined) el(id).dispatchEvent(ev(true));   // 7j: the fixture's own entry, typed
  el('flip-results').style.display = 'none'; el('flip-firstlook').style.display = 'none';
  flip.analyzeFlip();
  return flip.getLastFlipResult();
}
// RE-PINNED 2026-12-02 (RF-P1, GPT D2/D3): the expected values follow the analyzer's rule — a valid explicit zero in
// holding cost, buying %, selling %, rate or points means zero; blank / malformed / non-zero keep the fallbacks.
// `old: true` = the rule before RF-P1 (every 0 falls back), kept to prove where the two differ and where they cannot.
function engine(f, { old = false } = {}) {
  const n = (s) => FMT.parseComma(String(s));
  const z = (raw, v) => (!old && flip.isExplicitZero(raw) ? 0 : v);
  const ask = n(f.ask), arv = n(f.arv), rep = n(f.rep), hold = +(f.hold ?? 5) || 5, cc1 = z(f.cc1, +(f.cc1 ?? 2) || 2) / 100, cc2 = (String(f.cc2 ?? '6').trim() === '' ? 6 : z(f.cc2, +(f.cc2 ?? 6) || 5)) / 100;   // final review C: a blank selling field is the 6% default
  // A blank holding cost is this property's estimate (the one the analyzer displayed; its figures are tested independently in uwaudit §T).
  const blankCarry = f.carry === undefined;   // an untouched form; an explicit '' keeps the old fallback meaning (Y8)
  const est = flip.getFlipHoldEstimate();
  const carry = blankCarry ? (est ? est.total : 900) : z(f.carry, n(f.carry ?? '900') || 900), target = n(f.target ?? '40,000') || 40000, loan = f.loan ? n(f.loan) : 0, rate = z(f.rate, +(f.rate ?? 10) || 10) / 100, points = z(f.points, +(f.points ?? 3) || 3) / 100;
  const self = !!f.self, financed = loan > 0;
  const c = FIN.computeFlip({ ask, arv, rep, hold, cc1, cc2, carry, loan, rate, points, self });
  const s = FIN.computeFlipStress({ ask, arv, rep, cc1, cc2, carry, hold, financed, loan, rate, points, target });
  const nego = FIN.flipNegotiationGuidance({ ask, arv, rep, hold, cc1, cc2, carry, loan, rate, points, self, target });
  const v = FIN.flipVerdict({ profit: c.profit, roi: c.roi, target, maxOffer: c.maxOffer, marginOfSafety: s.marginOfSafety, stressedProfit: s.stressedProfit, self, ask, nego });
  return { ...c, ...s, ...v };
}
const FIXTURES = [
  { name: 'strong, all-cash', ask: '185,000', arv: '340,000', rep: '60,000', carry: '2,900', target: '38,000' },
  { name: 'financed, mid', ask: '225,000', arv: '425,000', rep: '75,000', hold: '6', loan: '240,000', rate: '11', points: '2', target: '45,000' },
  { name: 'thin margin', ask: '250,000', arv: '340,000', rep: '40,000' },
  { name: 'works but misses the target (needs review)', ask: '200,000', arv: '300,000', rep: '40,000' },
  { name: 'stress fails (base positive)', ask: '280,000', arv: '360,000', rep: '30,000', carry: '1,500' },
  { name: 'loss', ask: '300,000', arv: '320,000', rep: '50,000' },
  { name: 'max offer ≤ 0', ask: '50,000', arv: '100,000', rep: '90,000' },
  { name: 'self-renovating', ask: '150,000', arv: '300,000', rep: '55,000', self: true },
  { name: 'zero buy cost is honoured (RF-P1 D3; was: falls back)', ask: '185,000', arv: '340,000', rep: '60,000', cc1: '0' },
  { name: 'target exactly at profit boundary', ask: '185,000', arv: '340,000', rep: '60,000', carry: '2,900', target: '59,800' },
];
const KEYS = ['profit', 'roi', 'maxOffer', 'buyCost', 'sellCost', 'holdCost', 'cashIn', 'totalIn', 'stressedProfit', 'marginOfSafety', 'cls', 'verdict'];
const seenCls = new Set(), seenMos = new Set();
for (const f of FIXTURES) {
  const r = runFlip(f), e = engine(f);
  const diffs = r ? KEYS.filter(k => r[k] !== e[k]) : ['no result'];
  ok(diffs.length === 0, `D ${f.name}: analyzer result equals the canonical engine (${diffs.map(k => k + ' ' + (r && r[k]) + '≠' + e[k]).join('; ')})`);
  ok(el('flip-firstlook').style.display === '' && el('fl-lead').textContent.length > 0, `D ${f.name}: the quick read rendered`);
  if (r) { seenCls.add(r.cls); seenMos.add(r.marginOfSafety); }
}
// 5059abf §4A N5: the analyzer itself puts the fixed-loan leverage check on the result (not only flipResultChecks in isolation).
{ runFlip({ ask: '135,000', arv: '230,000', rep: '50,000', hold: '8', cc2: '8', carry: '715', loan: '164,750', rate: '11', target: '30,000' });
  const fx = el('flip-checks').innerHTML;
  runFlip({ ask: '135,000', arv: '230,000', rep: '50,000', hold: '8', cc2: '8', carry: '715', loan: '100,000', rate: '11', target: '30,000' });
  const ok2 = el('flip-checks').innerHTML;
  ok(/fixed \$164,750 loan/.test(fx) && /not a realistic loan/.test(fx) && !/not a realistic loan/.test(ok2), 'D-N5 the analyzer flags a fixed loan above cost at its suggested prices on the result; a smaller loan is not flagged'); }
ok(seenCls.has('hot') && seenCls.has('warm') && seenCls.has('pass'), 'D* fixtures cover all three verdicts (' + [...seenCls].join(',') + ')');
ok(seenMos.has('fails') && seenMos.has('strong'), 'D* fixtures cover stress failure and strong margin (' + [...seenMos].join(',') + ')');
{
  runFlip(FIXTURES[0]);
  const n = (k) => (el('fl-list').innerHTML.match(new RegExp(k, 'g')) || []).length;
  // No market preset runs in this harness, so the typed $38,000 target and
  // $2,900 hold cost are the user's entries; hold, buy, sell and financing are
  // the untouched defaults.
  ok(n('class="fl-src assumed"') === 4 && n('class="fl-src"') === 2 && /Financing/.test(el('fl-list').innerHTML) && /\$2,900\/mo/.test(el('fl-list').innerHTML),
     'D+ the rendered list marks exactly the 4 assumed rows and shows the hold cost the run used');
  ok(!/<script|onerror=/i.test(el('fl-list').innerHTML), 'D+ the rendered list is escaped text only');
  const before = fundingCalls; runFlip(FIXTURES[0]);
  ok(fundingCalls === before + 1, 'D+ the funding renderer is still called exactly once per analysis (gating untouched)');
  // validation abort: no result, no quick read
  el('flip-firstlook').style.display = 'none';
  const prev = flip.getLastFlipResult();
  runFlip({ ...FIXTURES[0], rate: '45', loan: '100,000' });
  ok(flip.getLastFlipResult() === prev && el('flip-firstlook').style.display === 'none' && el('flip-results').style.display === 'none', 'D+ an out-of-range input still blocks the run; no quick read renders');
  flip.resetFlip();
  ok(el('flip-firstlook').style.display === 'none' && flip.getLastFlipResult() === null, 'D+ resetFlip hides the quick read and drops the result');
}
console.log('— §D2 provenance across presets, adoption, reset and review (executed, real flip.js) ─');
{
  const rows = () => Object.fromEntries((el('fl-list').innerHTML.match(/<li>[\s\S]*?<\/li>/g) || []).map(li => {
    const t = li.replace(/<[^>]+>/g, '|').split('|').filter(Boolean); return [t[0], t[1]]; }));
  const fresh = (id, v) => { const e = el(id); e.value = v; delete e.dataset.userEdited; delete e.dataset.reviewPrefill; };
  ['f-hold', 'f-carry', 'f-target', 'f-cc1', 'f-cc2'].forEach(id => fresh(id, el(id).defaultValue));
  flip.setFlipPreset('charlotte-nc', null);
  const carryTxt = el('f-carry').value, targetTxt = el('f-target').value;
  set('f-ask', '185,000'); set('f-arv', '340,000'); set('f-rep', '60,000'); set('f-loan', ''); set('f-rate', '10'); set('f-points', '3'); el('self-reno').checked = false;
  el('flip-results').style.display = 'none'; flip.analyzeFlip();
  let r = rows();
  // RE-PINNED 2026-12-10 (owner decision 1): the hold cost DealFit writes is this property's planning estimate, not a market figure.
  ok(r['Monthly hold cost (excl. loan)'] === 'Planning estimate' && r['Min Profit Target'] === 'Market estimate'
     && el('f-carry').value === flip.flipHoldingFor({ slug: 'charlotte-nc', price: 185000 }).total.toLocaleString('en-US'),
     'D2-1 the preset-written target reads "Market estimate"; the hold cost is this property\'s planning estimate (' + el('f-carry').value + ', ' + targetTxt + ')');
  // the market goes away and Clear & New Deal restores the HTML defaults (main.js writes them programmatically)
  fresh('f-carry', ''); fresh('f-target', '40,000');
  el('flip-results').style.display = 'none'; flip.analyzeFlip(); r = rows();
  ok(r['Monthly hold cost (excl. loan)'] === 'Planning estimate' && r['Min Profit Target'] === 'DealFit default', 'D2-2 after the preset values are gone the target reads "DealFit default" and the blank hold cost is the property\'s planning estimate (review M2, executed)');
  // adoption, then reset: the adopted marker must not survive
  flip.adoptDealFitTarget();
  const adoptedTxt = el('f-target').value; r = rows();
  ok(r['Min Profit Target'] === 'DealFit suggestion you adopted', 'D2-3 "Use DealFit midpoint" labels the target as the adopted suggestion (' + adoptedTxt + ')');
  ok(el('flip-guide').style.display === '', 'D2-4 the suggested-profit box is shown after an analysis');
  flip.resetFlip();
  ok(el('flip-guide').style.display === 'none', 'D2-5 resetFlip hides the suggested-profit box describing the previous deal (browser finding 3)');
  el('f-target').value = adoptedTxt; el('flip-results').style.display = 'none'; flip.analyzeFlip(); r = rows();
  ok(r['Min Profit Target'] !== 'DealFit suggestion you adopted', 'D2-6 after a reset the same target text is no longer called "adopted" (review L1, executed)');
  flip.adoptDealFitTarget(); flip.clearLastFlipResult();
  el('flip-results').style.display = 'none'; flip.analyzeFlip(); r = rows();
  ok(r['Min Profit Target'] !== 'DealFit suggestion you adopted', 'D2-7 entering a saved-deal review (clearLastFlipResult) also drops the adopted marker');
  // a review prefill: main.js reviewSetField marks userEdited + reviewPrefill
  for (const [id, v] of [['f-hold', '5'], ['f-carry', '2,900'], ['f-target', '31,000'], ['f-cc1', '2'], ['f-cc2', '5']]) { el(id).value = v; el(id).dataset.userEdited = '1'; el(id).dataset.reviewPrefill = '1'; }
  el('flip-results').style.display = 'none'; flip.analyzeFlip(); r = rows();
  ok(['Hold period', 'Monthly hold cost (excl. loan)', 'Min Profit Target', 'Buying costs', 'Selling costs'].every(k => r[k] === 'From your saved deal'), 'D2-8 review-prefilled values read "From your saved deal", never "Your entry" (review M1, executed)');
  ok(/5 values come from your saved deal/.test(el('fl-lead').textContent), 'D2-9 the lead asks the user to confirm the saved values');
  // independent review L2, executed: a review-prefilled loan and self-renovating toggle (main.js reviewDeal marks both)
  el('f-loan').value = '150,000'; el('f-loan').dataset.userEdited = '1'; el('f-loan').dataset.reviewPrefill = '1';
  el('self-reno').checked = true; el('self-reno').dataset.reviewPrefill = '1';
  el('flip-results').style.display = 'none'; flip.analyzeFlip(); r = rows();
  ok(r['Loan amount'] === 'From your saved deal' && r['Self-renovating labor'] === 'From your saved deal' && /\$150,000 \(est\.\)/.test(el('fl-list').innerHTML),
     'D2-10 a review-prefilled loan and self-renovating toggle read "From your saved deal"; the loan shows "(est.)" (executed)');
  delete el('self-reno').dataset.reviewPrefill; delete el('f-loan').dataset.reviewPrefill;
  el('flip-results').style.display = 'none'; flip.analyzeFlip(); r = rows();
  ok(r['Loan amount'] === 'Your entry' && r['Self-renovating labor'] === 'Your entry', 'D2-11 once the user toggles / retypes them they read "Your entry"');
  el('f-loan').value = ''; delete el('f-loan').dataset.userEdited; el('self-reno').checked = false;
  ['f-hold', 'f-carry', 'f-target', 'f-cc1', 'f-cc2'].forEach(id => fresh(id, el(id).defaultValue));
}

// ── §E reveal opens a collapsed section ─────────────────────────────────────
console.log('— §E a blocking field inside a collapsed section is revealed ─');
{
  const section = { open: false };
  const f = el('f-rate'); const focus = []; f.closest = (sel) => sel === 'details' ? section : null; f.focus = (o) => focus.push(o);
  FMT.revealBlockingField('f-rate', 'Loan rate: must be between 0% and 30%.', 'flip', 'f-rate-issue');
  ok(section.open === true && focus.length === 1 && f.attrs['aria-invalid'] === 'true', 'E1 the section opens before the field is scrolled to and focused');
  const g = el('f-ask'); g.closest = () => null; let focused = 0; g.focus = () => { focused++; };
  FMT.revealBlockingField('f-ask', 'Required — enter Purchase Price', 'flip');
  ok(focused === 1, 'E2 a field outside any section reveals exactly as before');
  FMT.clearBlockingMarks('flip');
  // review L3: every blocking field's section opens, not only the revealed one
  const sCarry = { open: false }, sLoan = { open: false }, sRate = { open: false };
  el('f-carry').closest = (q) => q === 'details' ? sCarry : null;
  el('f-loan').closest = (q) => q === 'details' ? sLoan : null;
  el('f-rate').closest = (q) => q === 'details' ? sRate : null;
  FMT.markBlockingField(el('f-carry'), 'flip');
  ok(sCarry.open === true, 'E3 a blocking field that is not the revealed one still gets its section opened (markBlockingField)');
  FMT.renderInputIssues('flip', [{ field: 'f-rate', label: 'Loan rate', message: 'x' }, { field: 'f-loan', label: 'Loan', message: 'y' }], []);
  ok(sRate.open === true && sLoan.open === true, 'E4 renderInputIssues opens the section of every erroring field');
  FMT.clearBlockingMarks('flip');
  ['f-carry', 'f-loan', 'f-rate'].forEach(id => { el(id).closest = () => null; });
}

// ── §F scope guards ──────────────────────────────────────────────────────────
console.log('— §F scope: engine, thresholds, billing and other analyzers untouched ─');
{
  const flipSrc = src('docs/src/js/flip.js');
  ok(/computeFlip\(\{ ask, arv, rep, hold, cc1, cc2, carry, loan, rate, points, self \}\)/.test(flipSrc) && /computeFlipStress\(\{/.test(flipSrc) && /flipVerdict\(\{/.test(flipSrc),
     'F1 flip.js still runs the canonical engine calls');
  ok(!/function compute[A-Z]\w*\(/.test(flipSrc.slice(flipSrc.indexOf('DF-P1 Mobile') > -1 ? flipSrc.indexOf('DF-P1 Mobile') : flipSrc.indexOf('DF-P1 mobile'))), 'F2 the DF-P1 code defines no compute* function (no second engine)');
  ok(/const target = parseComma\(document\.getElementById\('f-target'\)\.value\) \|\| 40000;/.test(flipSrc), 'F3 the analyzer\'s $40,000 target fallback is unchanged');
  ok(!/details/.test(src('docs/src/js/rental.js') + src('docs/src/js/ltr.js') + src('docs/src/js/brrr.js')), 'F4 STR / LTR / BRRRR analyzers carry no DF-P1 change');
  // Re-verification N1: every quick-read field has a keystroke listener that marks it the user's and clears the
  // review mark — the currency mask (format.js) for data-currency inputs, the main.js guard list for the rest.
  const mainSrc = src('docs/src/js/main.js');
  const guard = (mainSrc.match(/\n\[((?:'[a-z0-9-]+',?)+)\]\.forEach\(id => \{\r?\n  const el = document\.getElementById\(id\);\r?\n  if \(!el\) return;\r?\n  if \(el\.value !== ''[^\n]*\r?\n  el\.addEventListener\('input', \(e\) => \{ el\.dataset\.userEdited = '1'; if \(!e \|\| e\.isTrusted\) delete el\.dataset\.reviewPrefill; \}\);/) || [])[1];
  const guarded = new Set(String(guard || '').replace(/'/g, '').split(','));
  const currency = (id) => new RegExp('<input\\b[^>]*\\bid="' + id + '"[^>]*\\bdata-currency').test(html);
  const FLQ = ['f-hold', 'f-cc1', 'f-cc2', 'f-carry', 'f-target', 'f-rate', 'f-points', 'f-loan'];
  ok(!!guard && FLQ.every(id => currency(id) || guarded.has(id)) && ['f-rate', 'f-points', 'f-cc1', 'f-cc2'].every(id => guarded.has(id)),
     'F5 rate, points, buying and selling costs are in the main.js keystroke guard; every other quick-read field is a currency input (re-verification N1)');
  ok(!/getElementById\('f-(rate|points|cc1|cc2)'\)[^;\n]*dataset\.userEdited/.test(mainSrc + flipSrc) && !/\[['"]f-(rate|points|cc1|cc2)['"][^\]]*\]\.forEach\([^)]*\)\s*=>[^\n]*userEdited\) el\.value/.test(mainSrc + flipSrc),
     'F6 no preset or default writer reads the userEdited mark of rate, points or buying / selling costs (the guard changes labels only)');
}

// ── §Z RF-P1: a valid explicit zero means zero (Dan's bounded implementation authorization; GPT D2 / D3) ──
console.log('— §Z RF-P1 explicit zero: holding cost, buying %, selling %, rate and points, through the real analyzer ─');
{
  const rows = () => Object.fromEntries((el('fl-list').innerHTML.match(/<li>[\s\S]*?<\/li>/g) || []).map(li => {
    const t = li.replace(/<[^>]+>/g, '|').split('|').filter(Boolean); return [t[0], [t[1], t[2]]]; }));
  const KEYZ = ['profit', 'roi', 'maxOffer', 'buyCost', 'sellCost', 'holdCost', 'cashIn', 'totalIn', 'stressedProfit', 'marginOfSafety', 'cls', 'verdict', 'loanFees', 'loanInt'];
  const same = (r, e) => !!r && KEYZ.every(k => r[k] === e[k]);
  const BASE = { ask: '185,000', arv: '340,000', rep: '60,000', loan: '150,000' };   // financed, so rate and points count
  const clean = () => ['f-carry', 'f-cc1', 'f-cc2', 'f-rate', 'f-points', 'f-hold', 'f-target', 'f-loan'].forEach(id => { delete el(id).dataset.userEdited; delete el(id).dataset.reviewPrefill; delete el(id).dataset.rfCarried; delete el(id).dataset.zeroEntered; });
  // Z1 each zero-valid field alone, then all five together.
  const FIELDS = { carry: 'Monthly hold cost', cc1: 'Buying costs', cc2: 'Selling costs', rate: 'Loan rate', points: 'Points' };
  for (const k of Object.keys(FIELDS)) {
    clean(); const f = { ...BASE, [k]: '0' }; const r = runFlip(f);
    ok(same(r, engine(f)) && !same(r, engine(f, { old: true })) && r[k] === 0,
       `Z1 ${k} = 0 alone: the analyzer computes with 0 (profit ${r && r.profit}, was ${engine(f, { old: true }).profit}) and the saved result records ${k} 0`);
  }
  clean(); const all = { ...BASE, carry: '0', cc1: '0', cc2: '0', rate: '0', points: '0' }; const rAll = runFlip(all);
  ok(same(rAll, engine(all)) && rAll.buyCost === 0 && rAll.sellCost === 0 && rAll.holdCost === 0 && rAll.loanInt === 0 && rAll.loanFees === 0 && rAll.financed === true,
     'Z2 all five at 0 together: no buying, selling, holding, interest or points cost — and the loan is still modeled (financing eligibility unchanged)');
  // Z3 controls: blank, malformed and non-zero inputs behave exactly as before RF-P1.
  // RE-PINNED 2026-12-10 (owner decision 1): a BLANK holding cost is no longer the $900 fallback — it is this property's estimate
  // (Z5c); malformed and non-zero entries are unchanged.
  const CONTROLS = { carry: ['abc', '0a', '1,250', '$2,900'], cc1: ['', '1.5', '3'], cc2: ['', '4', '6.5'], rate: ['', '9', '12.5'], points: ['', '1', '2.5'] };
  const bad = [];
  for (const [k, vals] of Object.entries(CONTROLS)) for (const v of vals) {
    clean(); const f = { ...BASE, [k]: v }; const r = runFlip(f);
    if (!(same(r, engine(f)) && same(r, engine(f, { old: true })))) bad.push(k + '=' + JSON.stringify(v));
  }
  ok(bad.length === 0, 'Z3 blank, malformed and non-zero holding cost / buying % / selling % / rate / points give exactly the pre-RF-P1 result (' + bad.join(', ') + ')');
  // Z4 hold and the Min Profit Target are unchanged: 0 still falls back to 5 months / $40,000.
  clean(); const h0 = runFlip({ ...BASE, hold: '0' }); const h0e = engine({ ...BASE, hold: '0' });
  clean(); const t0 = runFlip({ ...BASE, target: '0' });
  ok(same(h0, h0e) && h0.hold === 5 && t0.target === 40000 && same(h0, engine({ ...BASE, hold: '0' }, { old: true })),
     'Z4 a 0 hold period and a 0 Min Profit Target keep their fallbacks (5 months, $40,000) — not part of RF-P1');
  // Z5 display and provenance: a zero reads as 0 and as the investor's entry, never "DealFit default".
  clean(); el('f-carry').dataset.userEdited = '1'; runFlip(all); const rz = rows();
  ok(rz['Monthly hold cost (excl. loan)'][0] === 'Your entry' && rz['Monthly hold cost (excl. loan)'][1] === '$0/mo'
     && rz['Buying costs'][0] === 'Your entry' && rz['Buying costs'][1] === '0%' && rz['Selling costs'][1] === '0%'
     && rz['Loan rate (interest-only)'][0] === 'Your entry' && rz['Loan rate (interest-only)'][1] === '0% (est.)' && rz['Points'][1] === '0% (est.)',
     'Z5 the Quick look shows each zero as 0 ($0/mo, 0%, 0% (est.)) labelled "Your entry" — calculation, display and provenance agree');
  clean(); runFlip(BASE); const rb = rows();
  // RE-PINNED 2026-12-10 (owner decision 1): the untouched holding cost is this property's planning estimate, labelled so.
  const estTxt = () => '$' + flip.getFlipHoldEstimate().total.toLocaleString('en-US') + '/mo';
  ok(rb['Monthly hold cost (excl. loan)'][0] === 'Planning estimate' && rb['Monthly hold cost (excl. loan)'][1] === estTxt() && rb['Points'][0] === 'DealFit default',
     'Z5b untouched defaults: points read "DealFit default"; the holding cost is this property\'s planning estimate');
  clean(); runFlip({ ...BASE, carry: '' }); const rblank = rows();
  ok(rblank['Monthly hold cost (excl. loan)'][0] === 'Planning estimate' && rblank['Monthly hold cost (excl. loan)'][1] === estTxt() && estTxt() !== '$0/mo', 'Z5c a blank holding cost is this property\'s estimate, labelled so (a blank is not a zero)');
  const zs = flip.flipSectionSummaries({ hold: '0', carry: '0', cc1: '0', cc2: '0', rate: '0', points: '0', loan: '100,000' });
  ok(zs.costs === '5 mo hold · $0/mo · buy 0% · sell 0%' && zs.fin === '$100,000 loan · 0% · 0 pts (est.)',
     'Z6 the collapsed-section summaries show the zeros the analyzer uses (hold 0 still summarises as its 5-month fallback)');
  // Z7 Aaron's example, transferred from Rapid Fire with an entered $0 holding cost (userEdited + rfCarried).
  clean(); el('f-carry').dataset.userEdited = '1'; el('f-carry').dataset.rfCarried = '1'; el('f-carry').dataset.zeroEntered = '1';   // 7j: the marks rapidFireView's transfer writes (rapidfire P13i / P13l)
  // 2026-12-10: Aaron's Rapid Fire figures were at 5% selling costs; the fixture names 5% now that the form starts at 6%.
  const aar = runFlip({ ask: '350,000', arv: '485,000', rep: '25,000', loan: '262,500', carry: '0', cc2: '5' }, { typed: false });
  ok(Math.round(aar.profit) === 59938 && Math.round(engine({ ask: '350,000', arv: '485,000', rep: '25,000', loan: '262,500', carry: '0', cc2: '5' }, { old: true }).profit) === 55438,
     'Z7 Aaron\'s example with a transferred $0 holding cost and $25,000 repairs: the analyzer computes $59,938 (Rapid Fire\'s figure), not $55,438');
  // Z8 main.js updateCarryTotal, executed from source: $0 shows as $0, blank stays hidden as before.
  clean();   // F-n: Z8 starts without Z7's Rapid Fire marks, so only its own typed keystroke can mark f-carry
  const mainSrc = src('docs/src/js/main.js').replace(/\r\n/g, '\n'), flipSrc = src('docs/src/js/flip.js').replace(/\r\n/g, '\n');
  const a = mainSrc.indexOf('function updateCarryTotal() {'); let d = 0, b = a;
  for (let i = mainSrc.indexOf('{', a); i < mainSrc.length; i++) { if (mainSrc[i] === '{') d++; else if (mainSrc[i] === '}' && --d === 0) { b = i + 1; break; } }
  // RE-PINNED 2026-12-02 (RF-P1 legacy-zero correction): the carry total now asks flipZeroEntered (an explicit zero not marked legacy).
  // RE-PINNED 2026-12-02 (7j): flipZeroEntered needs the positive mark, so each holding cost here is typed (a trusted keystroke).
  const uct = new Function('document', 'parseComma', 'flipZeroEntered', mainSrc.slice(a, b) + '\nreturn updateCarryTotal;')(globalThis.document, FMT.parseComma, flip.flipZeroEntered);
  const carryTotal = (c, h) => { set('f-carry', c); el('f-carry').dispatchEvent(ev(true)); set('f-hold', h); uct(); return el('carry-total-row').style.display === 'block' ? el('carry-total-text').innerHTML.replace(/<[^>]+>/g, '') : 'hidden'; };
  ok(carryTotal('0', '5') === '$0 ($0/mo × 5 mo)' && carryTotal('', '5') === 'hidden' && carryTotal('900', '5') === '$4,500 ($900/mo × 5 mo)' && carryTotal('abc', '5') === 'hidden',
     'Z8 the carrying-cost line shows "$0 ($0/mo × 5 mo)" for an explicit $0; blank and malformed stay hidden and $900 reads as before');
  set('f-hold', '5'); set('f-carry', '900'); clean();
  // Z9 the rule is pinned in the analyzer and only for the five fields.
  ok(/const cc1    = zeroOr\('f-cc1', \+document\.getElementById\('f-cc1'\)\.value \|\| 2\) \/ 100;/.test(flipSrc)
     && /const carry  = zeroOr\('f-carry', parseComma\(document\.getElementById\('f-carry'\)\.value\) \|\| 900\);/.test(flipSrc)
     && /const hold   = \+document\.getElementById\('f-hold'\)\.value \|\| 5;/.test(flipSrc) && /const target = parseComma\(document\.getElementById\('f-target'\)\.value\) \|\| 40000;/.test(flipSrc),
     'Z9 the explicit-zero rule wraps exactly the five fallbacks; hold and the target are untouched');
  // Z10 RF-P1 H2, executed: the REAL "Use DealFit midpoint" writes its success signal only when it adopts.
  clean(); delete el('f-target').dataset.dfAdopted; flip.resetFlip(); flip.adoptDealFitTarget();
  const noGuide = !el('f-target').dataset.dfAdopted;
  runFlip(BASE); const targetBefore = el('f-target').value; flip.adoptDealFitTarget();
  ok(noGuide && el('f-target').dataset.dfAdopted === '1' && el('f-target').value !== targetBefore,
     'Z10 (H2) adoptDealFitTarget sets the success signal (dfAdopted) only when it adopts the midpoint; with no guidance it writes nothing and sets no signal');
  delete el('f-target').dataset.dfAdopted; set('f-target', '40,000'); flip.resetFlip();
}
// ── §Y RF-P1 legacy-zero correction (Quinn's blocking finding; GPT corrective scope; Dan, 2026-12-02) ──
// D-b NOT accepted: a zero a saved deal stores WITHOUT entry provenance (a blank buying / selling % was saved as 0) keeps
// 6dc029e's re-analysis; a zero the investor enters is honored and saved in the record's optional `zeroEntered`. Executed
// from source: main.js REVIEW_FIELDS + reviewSetField / reviewResetField (the review prefill), resetAnalyzerProtection
// (Clear & New Deal — and Rapid Fire's transfer, which clears first), releaseReviewProtection (cancel / end of review),
// updateCarryTotal and the keystroke listener, with the real flip.js analyzer. Synthetic records only.
console.log('— §Y RF-P1 legacy zeros keep 6dc029e; entered zeros persist through save / reload ─');
{
  const M = src('docs/src/js/main.js').replace(/\r\n/g, '\n');
  const fnSlice = (head) => { const a = M.indexOf(head); if (a < 0) throw new Error('missing ' + head); let d = 0; for (let i = M.indexOf('{', a); i < M.length; i++) { if (M[i] === '{') d++; else if (M[i] === '}' && --d === 0) return M.slice(a, i + 1); } return ''; };
  const rfA = M.indexOf('const REVIEW_FIELDS = {'), rfB = M.indexOf('\n};', rfA) + 3;
  const lsA = M.indexOf('FLIP_ZERO_OK.forEach(id =>'), lsB = M.indexOf('\n', lsA);
  const MAIN = new Function('document', 'fmtCurrencyInput', 'propertyBand', 'parseNumOpt', 'parseComma', 'flipZeroEntered', 'FLIP_ZERO_OK',
    'const SELF_ID = { flip: "self-reno" }; const reviewPrefilledIds = { flip: [], rental: [], ltr: [], brrr: [] };\n'
    + M.slice(rfA, rfB) + '\n'
    + ['function reviewSetField(', 'function refreshMask(', 'function reviewResetField(', 'function resetAnalyzerProtection(', 'function releaseReviewProtection(', 'function updateCarryTotal('].map(fnSlice).join('\n')
    + '\nconst listen = () => { ' + M.slice(lsA, lsB) + ' };'
    + '\nreturn { REVIEW_FIELDS, reviewSetField, reviewResetField, resetAnalyzerProtection, releaseReviewProtection, updateCarryTotal, listen, setFilled: (f) => { reviewPrefilledIds.flip = f; } };'
  )(globalThis.document, () => {}, () => '', () => null, FMT.parseComma, flip.flipZeroEntered, flip.FLIP_ZERO_OK);
  MAIN.listen();
  const review = (data) => {   // main.js reviewDeal step 3 for a flip record, then its RF-P1 mark (the order is pinned in Y12)
    const filled = [];
    for (const [fid, key, kind, statusKey] of MAIN.REVIEW_FIELDS.flip) {
      if (MAIN.reviewSetField(fid, data[key], kind, statusKey ? data[statusKey] : undefined)) filled.push(fid); else MAIN.reviewResetField(fid, kind);
    }
    MAIN.setFilled(filled);
    flip.markFlipLegacyZeros(data);
    // 2026-12-10 (owner direction, main.js reviewDeal): a saved deal is never re-estimated — the holding estimate is frozen and a
    // record with no holding cost keeps the $900 the form used to show.
    flip.setFlipHoldingFrozen(true); if (String(el('f-carry').value).trim() === '') el('f-carry').value = '900';
    el('self-reno').checked = !!data.self;
  };
  const analyze = () => { el('flip-results').style.display = 'none'; el('flip-firstlook').style.display = 'none'; flip.clearLastFlipResult(); flip.analyzeFlip(); return flip.getLastFlipResult(); };
  const fresh = () => { MAIN.resetAnalyzerProtection('flip'); flip.setFlipHoldingFrozen(false); };   // 2026-12-10: Clear & New Deal unfreezes
  const fOf = () => ({ ask: el('f-ask').value, arv: el('f-arv').value, rep: el('f-rep').value, hold: el('f-hold').value, cc1: el('f-cc1').value, cc2: el('f-cc2').value,
    carry: el('f-carry').value, target: el('f-target').value, loan: el('f-loan').value, rate: el('f-rate').value, points: el('f-points').value, self: el('self-reno').checked });
  const KEYY = ['profit', 'roi', 'maxOffer', 'buyCost', 'sellCost', 'holdCost', 'cashIn', 'totalIn', 'stressedProfit', 'marginOfSafety', 'cls', 'verdict', 'loanFees', 'loanInt'];
  const same = (r, e) => !!r && !!e && KEYY.every(k => r[k] === e[k]);
  const rows = () => Object.fromEntries((el('fl-list').innerHTML.match(/<li>[\s\S]*?<\/li>/g) || []).map(li => {
    const t = li.replace(/<[^>]+>/g, '|').split('|').filter(Boolean); return [t[0], [t[1], t[2]]]; }));
  const REC = { type: 'flip', addr: '1 Synthetic Ln', ask: 185000, arv: 340000, rep: 60000, hold: 5, cc1: 2, cc2: 5, carry: 2900, target: 38000, sqft: 0, self: false, loan: 150000, rate: 0.10, points: 0.03 };
  const ZID = { carry: 'f-carry', cc1: 'f-cc1', cc2: 'f-cc2', rate: 'f-rate', points: 'f-points' };
  const FIVE = Object.keys(ZID);
  const ALL0 = { carry: 0, cc1: 0, cc2: 0, rate: 0, points: 0 };
  const OLD_STORE = { carry: 900, cc1: 0, cc2: 0, rate: 0.10, points: 0.03 };   // what 6dc029e's analyzer stores after re-analysing a legacy 0
  const BASE6 = { ask: '185,000', arv: '340,000', rep: '60,000', loan: '150,000' };
  // RE-PINNED 2026-12-02 (7j): there is no legacy mark any more. `marks()` lists the zeros that keep 6dc029e's fallback — an
  // explicit zero WITHOUT the positive entry mark — and `entered()` the fields that carry the mark.
  const marks = () => FIVE.filter(k => flip.isExplicitZero(el(ZID[k]).value) && el(ZID[k]).dataset.zeroEntered !== '1');
  const entered = () => FIVE.filter(k => el(ZID[k]).dataset.zeroEntered === '1');
  // Y1 each legacy zero alone, reviewed and re-analyzed unchanged: exactly 6dc029e.
  for (const k of FIVE) {
    fresh(); review({ ...REC, [k]: 0 }); const f = fOf(); const r = analyze();
    ok(same(r, engine(f, { old: true })) && !same(r, engine(f)) && r[k] === OLD_STORE[k] && !('zeroEntered' in r) && marks().join() === k,
       `Y1 a legacy saved ${k} = 0 (no entry provenance), reviewed and re-analyzed unchanged: 6dc029e's result (profit ${r && r.profit}; an honored 0 would give ${engine(f).profit}); it stores 6dc029e's ${k} and claims no entered zero`);
  }
  // Y2 the all-five legacy example.
  fresh(); review({ ...REC, ...ALL0 }); const fAll = fOf(); const rL = analyze();
  ok(same(rL, engine(fAll, { old: true })) && Math.round(rL.profit) === 59050 && Math.round(engine(fAll).profit) === 95000 && marks().length === 5 && !('zeroEntered' in rL),
     'Y2 the all-five-zero legacy record re-analyzes unchanged at $59,050 (6dc029e), not $95,000');
  // Y3 display and provenance agree with the value actually used.
  const q = rows(); MAIN.updateCarryTotal();
  ok(q['Monthly hold cost (excl. loan)'].join() === 'DealFit default,$900/mo' && q['Buying costs'].join() === 'DealFit default,2%' && q['Selling costs'].join() === 'DealFit default,5%'
     && q['Loan rate (interest-only)'].join() === 'DealFit default,10% (est.)' && q['Points'].join() === 'DealFit default,3% (est.)'
     && el('flip-sum-costs').textContent === '5 mo hold · $900/mo · buy 2% · sell 5%' && el('flip-sum-fin').textContent === '$150,000 loan · 10% · 3 pts (est.)'
     && el('carry-total-row').style.display === 'none',
     'Y3 the Quick look, the section summaries and the carrying-cost line show the values the legacy re-analysis used (6dc029e\'s fallbacks, "DealFit default"); none shows a 0 the calculation did not use');
  // Y4 controls: missing, null, malformed and non-zero stored values are exactly 6dc029e and get no mark.
  const bad = [];
  for (const k of FIVE) for (const [name, v] of Object.entries({ missing: undefined, null: null, malformed: 'abc', nonzero: { carry: 1250, cc1: 3, cc2: 6, rate: 0.12, points: 0.02 }[k] })) {
    fresh(); const d = { ...REC }; if (name === 'missing') delete d[k]; else d[k] = v; review(d); const f = fOf(); const r = analyze();
    if (!(same(r, engine(f, { old: true })) && same(r, engine(f)) && marks().length === 0 && !('zeroEntered' in r))) bad.push(k + ':' + name);
  }
  fresh(); review({ ...REC, cc1: '' }); const fb = fOf(); const rb = analyze();
  ok(bad.length === 0 && fb.cc1 === '0' && same(rb, engine(fb, { old: true })) && marks().join() === 'cc1',
     'Y4 controls: a missing, null, malformed or non-zero stored value behaves exactly as in 6dc029e (no mark, no entered zero); a stored blank prefills as 0 and stays a legacy zero (' + bad.join(', ') + ')');
  // Y5 records carrying entry provenance: honored, each alone, all five, and mixed per field.
  for (const k of FIVE) {
    fresh(); review({ ...REC, [k]: 0, zeroEntered: [k] }); const f = fOf(); const r = analyze();
    ok(same(r, engine(f)) && !same(r, engine(f, { old: true })) && r[k] === 0 && JSON.stringify(r.zeroEntered) === JSON.stringify([k]) && marks().length === 0,
       `Y5 a saved ${k} = 0 the investor entered (zeroEntered) is honored on review and re-analysis and keeps its provenance (profit ${r && r.profit})`);
  }
  fresh(); review({ ...REC, ...ALL0, zeroEntered: FIVE }); const rE = analyze(); const qE = rows();
  ok(Math.round(rE.profit) === 95000 && JSON.stringify(rE.zeroEntered) === JSON.stringify(FIVE) && qE['Monthly hold cost (excl. loan)'].join() === 'From your saved deal,$0/mo'
     && qE['Buying costs'].join() === 'From your saved deal,0%' && el('flip-sum-costs').textContent === '5 mo hold · $0/mo · buy 0% · sell 0%',
     'Y5b all five entered zeros saved together are honored ($95,000), labelled "From your saved deal", with 0 shown in the Quick look and summaries');
  fresh(); review({ ...REC, carry: 0, cc1: 0, zeroEntered: ['carry'] }); const fm = fOf(); const rm = analyze();
  ok(same(rm, engine({ ...fm, cc1: '' })) && JSON.stringify(rm.zeroEntered) === '["carry"]' && marks().join() === 'cc1',
     'Y5c provenance is per field: an entered $0 holding cost is honored while a legacy 0% buying cost on the same record keeps 6dc029e\'s 2%');
  // Y6 fresh entries are recorded; records without an entered zero keep their exact shape.
  const bad6 = [];
  for (const k of FIVE) { fresh(); const r = runFlip({ ...BASE6, [k]: '0' }); if (!(r && JSON.stringify(r.zeroEntered) === JSON.stringify([k]) && r[k] === 0)) bad6.push(k); }
  fresh(); const rAllE = runFlip({ ...BASE6, carry: '0', cc1: '0', cc2: '0', rate: '0', points: '0' });
  fresh(); const rNone = runFlip({ ...BASE6, carry: '', cc1: '3', cc2: '', rate: '9', points: '' });
  ok(bad6.length === 0 && JSON.stringify(rAllE.zeroEntered) === JSON.stringify(FIVE) && rNone && !('zeroEntered' in rNone),
     'Y6 a fresh zero the investor enters (each field, and all five) is recorded in the result\'s zeroEntered; blank and non-zero entries add no key (' + bad6.join(', ') + ')');
  // Y7 save → reload → re-analysis → save → reload (JSON, as save_pipeline / get_pipeline carry the record).
  fresh(); const r0 = runFlip({ ...BASE6, carry: '0', cc1: '0', cc2: '0', rate: '0', points: '0' });
  fresh(); review(JSON.parse(JSON.stringify({ ...r0, addr: '1 Synthetic Ln' }))); const r1 = analyze();
  fresh(); review(JSON.parse(JSON.stringify(r1))); const r2 = analyze();
  ok(same(r1, r0) && same(r2, r0) && JSON.stringify(r2.zeroEntered) === JSON.stringify(FIVE) && marks().length === 0,
     'Y7 entered zeros survive save → reload → re-analysis → save → reload unchanged (profit ' + (r0 && r0.profit) + ')');
  // Y8 only a real keystroke in that field makes a legacy zero the investor's.
  fresh(); review({ ...REC, ...ALL0 });
  el('f-carry').dispatchEvent(ev(false));   // a programmatic re-format / preset event
  el('f-ask').dispatchEvent(ev(true));      // a keystroke in an unrelated field
  const kept = marks().length === 5; const rU = analyze();
  el('f-cc1').value = '0'; el('f-cc1').dispatchEvent(ev(true));   // the investor deliberately types 0
  const fT = fOf(); const rT = analyze();
  ok(kept && Math.round(rU.profit) === 59050 && marks().join() === 'carry,cc2,rate,points' && same(rT, engine({ ...fT, carry: '', cc2: 'legacy-zero', rate: '', points: '' }))   /* final review C: '' now means the 6% default; a legacy saved 0 keeps the 5% fallback */ && JSON.stringify(rT.zeroEntered) === '["cc1"]',
     'Y8 a programmatic event or an edit to another field changes nothing ($59,050); typing 0 into buying % honors that one entry and records it, the other legacy zeros keep 6dc029e');
  // Y9 deal switching and a fresh deal: marks never leak.
  fresh(); review({ ...REC, ...ALL0 }); const m1 = marks().length;
  review({ ...REC, ...ALL0, zeroEntered: FIVE }); const m2 = marks().length; const rS = analyze();
  review({ ...REC }); const m3 = marks().length;
  review({ ...REC, carry: 0 }); const m4 = marks().join();
  MAIN.resetAnalyzerProtection('flip'); flip.setFlipHoldingFrozen(false); const m5 = marks().length; const v5 = el('f-carry').value;
  const rF = runFlip({ ...BASE6, carry: '0' });
  ok(m1 === 5 && m2 === 0 && Math.round(rS.profit) === 95000 && m3 === 0 && m4 === 'carry' && m5 === 0 && v5 === ''   /* 2026-12-10: the form's holding cost starts blank (was '900') */ && rF && rF.carry === 0 && JSON.stringify(rF.zeroEntered) === '["carry"]',
     'Y9 each review re-derives every mark from the record being reviewed (legacy → entered → non-zero → legacy); Clear & New Deal clears marks with the values; a fresh $0 is then honored');
  // Y10 cancelling the review keeps the values and the legacy mark.
  fresh(); review({ ...REC, cc2: 0 }); MAIN.releaseReviewProtection('flip');
  const fC = fOf(); const rC = analyze();
  ok(marks().join() === 'cc2' && fC.cc2 === '0' && same(rC, engine(fC, { old: true })),
     'Y10 cancelling (or ending) the review keeps the saved values on the form and the legacy mark, so a later Analyze is still 6dc029e\'s');
  // Y11 Rapid Fire's transfer after a legacy review: Aaron's $0 holding cost is still honored.
  fresh(); review({ ...REC, carry: 0 }); const hadMark = marks().join() === 'carry';
  MAIN.resetAnalyzerProtection('flip'); flip.setFlipHoldingFrozen(false);   // the transfer clears the form first (deps.clearDeal → clearNewDeal → resetAnalyzerProtection)
  el('f-carry').dataset.userEdited = '1'; el('f-carry').dataset.rfCarried = '1'; el('f-carry').dataset.zeroEntered = '1';   // 7j: the transfer's own marks
  const rRF = runFlip({ ask: '350,000', arv: '485,000', rep: '25,000', loan: '262,500', carry: '0', cc2: '5' }, { typed: false });   // 5%: Aaron's figure
  ok(hadMark && rRF && Math.round(rRF.profit) === 59938 && JSON.stringify(rRF.zeroEntered) === '["carry"]',
     'Y11 after a legacy review, Aaron\'s transferred $0 holding cost still analyzes at $59,938 and is recorded as entered');
  delete el('f-carry').dataset.userEdited; delete el('f-carry').dataset.rfCarried; delete el('f-carry').dataset.zeroEntered;
  // Y12 the main.js wiring is pinned.
  const rd = fnSlice('function reviewDeal(');
  const iLoop = rd.indexOf('else reviewResetField(fid, kind);'), iMark = rd.indexOf("if (type === 'flip') markFlipLegacyZeros(data);"), iShow = rd.indexOf("if (type === 'flip') { onSelfRenoToggle(); calcRepair(); updateCarryTotal(); refreshFlipSummaries(); }");
  ok(iLoop > 0 && iMark > iLoop && iShow > iMark && (rd.match(/markFlipLegacyZeros/g) || []).length === 1
     && /delete el\.dataset\.zeroEntered;/.test(fnSlice('function resetAnalyzerProtection(')) && !/zeroEntered/.test(fnSlice('function releaseReviewProtection('))
     && /if \(\(carry \|\| flipZeroEntered\('f-carry'\)\) && hold\)/.test(fnSlice('function updateCarryTotal(')) && /if \(e && e\.isTrusted\) el\.dataset\.zeroEntered = '1';/.test(M.slice(lsA, lsB)),
     'Y12 main.js wiring is pinned: the mark is set right after the review prefill and before the carry total / summaries render; Clear & New Deal clears it; cancelling keeps the form as it is; only a trusted keystroke sets the positive mark (7j)');
  // Y13 (7j regression) a form the browser restored after a reload or Back: the values come back with no mark (no review, no
  // keystroke). Every zero keeps 6dc029e's fallback and nothing claims an entered zero.
  fresh();
  for (const [id, v] of Object.entries({ 'f-ask': '185,000', 'f-arv': '340,000', 'f-rep': '60,000', 'f-loan': '150,000', 'f-carry': '0', 'f-cc1': '0', 'f-cc2': '0', 'f-rate': '0', 'f-points': '0' })) set(id, v);
  const fRs = fOf(); const rRs = analyze(); MAIN.updateCarryTotal(); const qRs = rows();
  ok(same(rRs, engine(fRs, { old: true })) && Math.round(rRs.profit) === 59050 && !('zeroEntered' in rRs) && marks().length === 5 && entered().length === 0
     && qRs['Buying costs'].join() === 'DealFit default,2%' && qRs['Monthly hold cost (excl. loan)'].join() === 'DealFit default,$900/mo' && el('carry-total-row').style.display === 'none',
     'Y13 (7j) restored zeros without a positive mark keep 6dc029e\'s fallbacks ($59,050), are labelled "DealFit default" and write no zeroEntered');
  // Y14 (7j regression) an untrusted input event — a script, a preset, a synthetic restore event — establishes no provenance;
  // one trusted keystroke then marks only its own field.
  fresh();
  for (const [id, v] of Object.entries({ 'f-ask': '185,000', 'f-arv': '340,000', 'f-rep': '60,000', 'f-loan': '150,000' })) set(id, v);
  for (const id of Object.values(ZID)) { el(id).value = '0'; el(id).dispatchEvent(ev(false)); }
  const noMark = entered().length === 0; const fUt = fOf(); const rUt = analyze();
  el('f-points').dispatchEvent(ev(true)); const rPt = analyze();
  ok(noMark && same(rUt, engine(fUt, { old: true })) && Math.round(rUt.profit) === 59050 && !('zeroEntered' in rUt)
     && entered().join() === 'points' && JSON.stringify(rPt.zeroEntered) === '["points"]' && rPt.points === 0,
     'Y14 (7j) an untrusted input event marks no field ($59,050, no zeroEntered); a trusted keystroke in points then honors that one zero only');
  // ── RF-P3 (Quinn's scope; r3 Low 1, 2026-12-04): Y12's wiring EXECUTED, not only pinned. The REAL main.js reviewDeal and the
  // REAL Clear & New Deal (clearNewDeal → releaseReviewProtection / resetAnalyzerProtection / cancelDealReview) run from source
  // over this suite's form, with the real flip.js (markFlipLegacyZeros, resetFlip, refreshFlipSummaries, the analyzer) and the
  // real keystroke listener wired in §Y. Only navigation, market slots, repair, band and banner plumbing are neutral stand-ins.
  // Synthetic records only; nothing is saved.
  const DEALS = []; let reviewingId = null; const noop = () => {};
  const deal = (id, data) => { DEALS.push({ id, name: 'RF-P3 synthetic ' + id, type: 'flip', notes: '', data: JSON.parse(JSON.stringify(data)) }); return id; };
  const lineOf = (name) => M.match(new RegExp('const ' + name + '\\s+=[^\\n]+'))[0];
  const appSrc = ['REVIEW_VIEW', 'RESULTS_ID', 'FUNDING_ID', 'SELF_ID'].map(lineOf).join('\n') + '\n' + M.slice(rfA, rfB) + '\n'
    + 'const reviewPrefilledIds = { flip: [], rental: [], ltr: [], brrr: [] };\n'
    + ['function reviewSetField(', 'function refreshMask(', 'function reviewResetField(', 'function exitReviewUI(', 'function cancelDealReview(', 'function releaseReviewProtection(',
       'function reviewDeal(', 'function resetAnalyzerProtection(', 'function clearNewDeal(', 'function updateCarryTotal('].map(fnSlice).join('\n')
    + '\nreturn { reviewDeal, clearNewDeal };';
  const adeps = { document: globalThis.document, window: { scrollTo: noop },
    beginDealReview: (id) => { const d = DEALS.find((x) => x.id === id) || null; reviewingId = d ? id : null; return d; }, endDealReview: () => { reviewingId = null; },
    getReviewingDealId: () => reviewingId, getDeals: () => DEALS, rfForgetCarry: noop, showPage: noop, switchRentalView: noop,
    CLEAR_RESULT: { flip: flip.clearLastFlipResult }, clearStaleWatch: noop, markFlipLegacyZeros: flip.markFlipLegacyZeros, analyzerOwner: { flip: '' },
    isSignedIn: () => false, getUserId: () => '', clearBlockingMarks: noop, autofillAddressComponents: noop, onSelfRenoToggle: noop, calcRepair: noop,
    refreshFlipSummaries: flip.refreshFlipSummaries, updateSelfManage: noop, syncBandDefaults: noop, escapeHtml: (s) => String(s), fmtCurrencyInput: noop,
    resetFlip: flip.resetFlip, resetLtr: noop, resetBrrr: noop, resetRental: noop, renderMarketSlots: noop, propertyBand: () => '', parseNumOpt: () => null,
    parseComma: FMT.parseComma, flipZeroEntered: flip.flipZeroEntered };
  const APP = new Function(...Object.keys(adeps), appSrc)(...Object.values(adeps));
  const IDS = MAIN.REVIEW_FIELDS.flip.map((r) => r[0]);
  const anyMark = () => IDS.filter((id) => el(id).dataset.zeroEntered);
  const L5 = deal(9401, { ...REC, ...ALL0 });                                        // legacy: all five stored 0, no provenance
  const E5 = deal(9402, { ...REC, ...ALL0, zeroEntered: FIVE });                     // intentional: all five entered
  const EC = deal(9403, { ...REC, carry: 0, cc1: 0, zeroEntered: ['carry'] });       // entered $0 holding + legacy 0% buying
  const T0 = deal(9404, { ...REC });                                                 // typical, no zero
  const LR = deal(9405, { ...REC, rate: 0 });                                        // legacy 0% rate
  const ER = deal(9406, { ...REC, rate: 0, points: 0, zeroEntered: ['rate', 'points'] });
  APP.clearNewDeal('flip');
  // Y12a an intentional-zero record through the REAL reviewDeal: field-level provenance from its own list.
  const s1 = APP.reviewDeal(E5).status; const e1 = entered().join(); const rE5 = analyze();
  ok(s1 === 'reviewing' && e1 === FIVE.join() && Math.round(rE5.profit) === 95000 && JSON.stringify(rE5.zeroEntered) === JSON.stringify(FIVE),
     'Y12a (RF-P3) the REAL reviewDeal of an intentional-zero record establishes all five field marks from its own list ($95,000, zeroEntered kept)');
  // Y12b a legacy record reviewed right after it: the previous deal's provenance is cleared, nothing is inferred.
  const s2 = APP.reviewDeal(L5).status; const e2 = entered().length; const rL5 = analyze();
  ok(s2 === 'reviewing' && e2 === 0 && anyMark().length === 0 && marks().length === 5 && Math.round(rL5.profit) === 59050 && !('zeroEntered' in rL5),
     'Y12b (RF-P3) the REAL reviewDeal of a legacy record clears the provenance the previous intentional review left: $59,050, no zeroEntered');
  // Y12c per-field provenance through the REAL review.
  APP.reviewDeal(EC); const fEC = fOf(); const rEC = analyze();
  ok(entered().join() === 'carry' && marks().join() === 'cc1' && same(rEC, engine({ ...fEC, cc1: '' })) && JSON.stringify(rEC.zeroEntered) === '["carry"]',
     'Y12c (RF-P3) the REAL review marks exactly the listed field: an entered $0 holding cost is honored, the legacy 0% buying cost on the same record keeps 2%');
  // Y12d switching records through the REAL review never leaks provenance.
  const SEQ = [[E5, FIVE], [T0, []], [LR, []], [ER, ['rate', 'points']], [L5, []], [E5, FIVE], [LR, []], [EC, ['carry']], [T0, []]];
  const leak = SEQ.filter(([id, want]) => { APP.reviewDeal(id); return entered().join() !== want.join() || anyMark().length !== want.length; }).map(([id]) => id);
  APP.reviewDeal(L5); const rSw = analyze();
  ok(leak.length === 0 && Math.round(rSw.profit) === 59050 && !('zeroEntered' in rSw),
     'Y12d (RF-P3) switching between saved records through the REAL review re-derives every mark from the record under review; nothing leaks from an earlier record (' + leak.join(', ') + ')');
  // Y12e an unrelated edit on a reviewed legacy record cannot convert a legacy zero into an intentional zero.
  APP.reviewDeal(L5);
  el('flip-deal-name').value = 'RF-P3 renamed'; el('f-ask').value = '186,000'; el('f-ask').dispatchEvent(ev(true)); el('f-target').dispatchEvent(ev(true));
  for (const id of Object.values(ZID)) el(id).dispatchEvent(ev(false));
  const fU = fOf(); const rUn = analyze();
  ok(entered().length === 0 && marks().length === 5 && same(rUn, engine(fU, { old: true })) && !('zeroEntered' in rUn),
     'Y12e (RF-P3) after the REAL review of a legacy record, a name edit, keystrokes in price and target, and untrusted events in the five fields leave every legacy zero on 6dc029e\'s fallback, no zeroEntered');
  // Y12f the REAL Clear & New Deal after an intentional review removes every previous deal's provenance and ends the review:
  // zeros written afterwards with no keystroke (a restore, a script) are not honored.
  APP.reviewDeal(E5); const mBefore = anyMark().length;
  APP.clearNewDeal('flip'); const mAfter = anyMark().length; const pending = reviewingId;
  for (const [id, v] of Object.entries({ 'f-ask': '185,000', 'f-arv': '340,000', 'f-rep': '60,000', 'f-loan': '150,000', 'f-carry': '0', 'f-cc1': '0', 'f-cc2': '0', 'f-rate': '0', 'f-points': '0' })) set(id, v);
  const rCl = analyze();
  ok(mBefore === 5 && mAfter === 0 && pending === null && entered().length === 0 && Math.round(rCl.profit) === 59050 && !('zeroEntered' in rCl),
     'Y12f (RF-P3) the REAL Clear & New Deal after an intentional-zero review removes every field mark and ends the review; zeros written afterwards without a keystroke keep the fallbacks ($59,050, no zeroEntered)');
  // Y12g the clear removes provenance, not the investor's later entry: a $0 typed afterwards is honored again.
  el('f-carry').dispatchEvent(ev(true)); const rT2 = analyze();
  ok(rT2 && rT2.carry === 0 && JSON.stringify(rT2.zeroEntered) === '["carry"]', 'Y12g (RF-P3) after the REAL Clear & New Deal, a typed $0 holding cost is honored and recorded again');
  APP.clearNewDeal('flip');
  fresh();
}

console.log(`\ndfp1: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
