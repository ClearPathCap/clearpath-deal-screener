// DealFit corrective wave (Aaron 2026-12-14, "DEALFIT — PUBLICATION AND PRE-REVIEW CORRECTIVE WAVE", Stage 2).
// Run: node --import ./tests/_hooks/register-stubs.mjs tests/fix1214.test.mjs
// Each section names the known deficiency it closes. Behaviour is exercised by running the shipped modules (or source sliced
// between named markers and evaluated with stand-ins); source text is pinned only where a browser is the real check.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
let pass = 0, fail = 0;
const ok = (c, name) => { if (c) pass++; else { fail++; console.log('FAIL', name); } };
const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const slice = (t, from, to) => { const a = t.indexOf(from), b = t.indexOf(to, a + 1); if (a < 0 || b < 0) throw new Error('marker not found: ' + from + ' … ' + to); return t.slice(a, b); };
const main = src('docs/src/js/main.js'), html = src('docs/index.html');
const F = await import('../docs/src/js/finance.js');
const { fmt } = await import('../docs/src/js/format.js');

// ── DF-FORMAT-NEG · one money format; a negative half-dollar no longer differs by $1 between screens ──────────────────────
{
  ok(fmt(-7354.5) === '−$7,355' && fmt(-12251.6) === '−$12,252' && fmt(-0.4) === '$0' && fmt(0) === '$0', 'N01 fmt: a negative reads "−$X" from the rounded size; a value that rounds to $0 is "$0"');
  ok(fmt(5780) === '$5,780' && fmt(1155.5) === '$1,156' && fmt(164750) === '$164,750', 'N02 fmt: positive figures are unchanged');
  const { pct } = await import('../docs/src/js/format.js');
  ok(pct(-41.62) === '\u221241.6%' && pct(12.66) === '12.7%' && pct(-0.04) === '0%' && pct(0) === '0%', 'N06 pct: a negative percentage uses the same minus sign; positives unchanged');
  // Review r1 L2: the live result panel and the Guide examples follow the same minus sign
  const gp = new Function(slice(src('docs/src/js/guideTerms.js'), 'const pct1 = (n) =>', '\n') + '\nreturn pct1;')();
  ok(gp(-3.33) === '\u22123.3%' && gp(12.66) === '12.7%' && gp(0) === '0.0%' && /row\('Return on cash', pct\(p\.roi\)\)/.test(src('docs/src/js/uwSteps.js')),
     'N07 live panel uses pct; Guide examples write "\u22123.3%" (r1 L2)');
  const uw = src('docs/src/js/uwSteps.js');
  ok(/const fm = fmt;/.test(uw), 'N03 the live panel uses fmt itself (it used to round negatives its own way)');
  // the same three formatters that write money for the investor now agree on every half-dollar case
  const gt = src('docs/src/js/guideTerms.js'), rv = src('docs/src/js/rapidFireView.js'), rf = src('docs/src/js/rapidFire.js');
  const gMoney = new Function(slice(gt, 'const money = (n) =>', '\n') + '\nreturn money;')();
  const vMoney = new Function(slice(rv, 'function money(n) {', '\n') + '\nreturn money;')();
  const rUsd = new Function(slice(rf, 'const usd = (n) =>', '\n') + '\nreturn usd;')();
  const cases = [-7354.5, -55.5, -0.5, -12251.5, 1155.5, -99999.5, 0];
  ok(cases.every((n) => gMoney(n) === fmt(n) && vMoney(n) === fmt(n) && rUsd(n) === fmt(n)), 'N04 Guide examples, the Rapid Fire screen and its repair text format exactly like fmt (' + cases.length + ' half-dollar cases)');
  // the verdict text (finance.js money) too
  const d = { ask: 185000, arv: 230000, rep: 47500, hold: 6, cc1: 0.02, cc2: 0.06, carry: 900, loan: 164750, rate: 0.11, points: 0.03, self: false };
  const e = F.computeFlip(d), s = F.computeFlipStress({ ...d, loan: e.loan, financed: true, target: 40000 });
  const v = F.flipVerdict({ profit: e.profit, roi: e.roi, target: 40000, maxOffer: d.arv * 0.7 - d.rep, marginOfSafety: s.marginOfSafety, stressedProfit: s.stressedProfit, self: false, ask: d.ask, nego: F.flipNegotiationGuidance({ ...d, target: 40000 }) });
  ok(v.vsub.includes(fmt(s.stressedProfit)) && !/\$-/.test(v.vsub), 'N05 the verdict writes the stressed figure as "' + fmt(s.stressedProfit) + '", never "$-"');
}

// ── DF-VERDICT-NEG · a deal that already loses money at the ask says so ──────────────────────────────────────────────────
{
  const d = { ask: 185000, arv: 230000, rep: 47500, hold: 6, cc1: 0.02, cc2: 0.06, carry: 900, loan: 164750, rate: 0.11, points: 0.03, self: false };
  const e = F.computeFlip(d), s = F.computeFlipStress({ ...d, loan: e.loan, financed: true, target: 40000 });
  const nego = F.flipNegotiationGuidance({ ...d, target: 40000 });
  const v = F.flipVerdict({ profit: e.profit, roi: e.roi, target: 40000, maxOffer: d.arv * 0.7 - d.rep, marginOfSafety: s.marginOfSafety, stressedProfit: s.stressedProfit, self: false, ask: d.ask, nego });
  ok(e.profit < 0 && v.vsub.startsWith('At the asking price this deal loses about ' + fmt(-e.profit) + ' (est.) before any stress test') && !/goes negative under a modest stress test/.test(v.vsub),
     'V01 projected ' + fmt(e.profit) + ' at the ask: the verdict says the deal already loses money, then gives the stressed figure');
  ok(/counter at \$100,000 and walk above \$107,153\./.test(v.vsub), 'V02 the counter / walk-above sentence still follows');
  // a profitable deal that fails only under stress keeps its own sentence
  const d2 = { ask: 135000, arv: 185000, rep: 30000, hold: 5, cc1: 0.02, cc2: 0.06, carry: 900, loan: 0, rate: 0.10, points: 0.03, self: false };
  const e2 = F.computeFlip(d2), s2 = F.computeFlipStress({ ...d2, financed: false, target: 40000 });
  const v2 = F.flipVerdict({ profit: e2.profit, roi: e2.roi, target: 40000, maxOffer: d2.arv * 0.7 - d2.rep, marginOfSafety: s2.marginOfSafety, stressedProfit: s2.stressedProfit, self: false, ask: d2.ask, nego: null });
  // RE-PINNED 2026-12-25 (owner rulings of that day: no fixed profit floor; the 70% rule and the stress test are warnings; "not a deal" = no profit at the asking price): this deal is now
  // "needs review", and its sentence ends with the stress-test warning and the exact loss.
  ok(e2.profit > 0 && s2.stressedProfit < 0 && v2.cls === 'warm' && / Stress test: a 5% lower sale price, 10% higher repairs and one more month would lose about \$[\d,]+ \(est\.\)\.$/.test(v2.vsub), 'V03 a deal profitable at the ask that fails under stress is "needs review" with the stress-test warning: ' + v2.vsub);
}

// ── DF-PM-TOGGLE · Long-Term and BRRRR use Short-Term's management control ─────────────────────────────────────────────
{
  for (const p of ['l', 'b']) {
    // Re-pinned 2026-12-21 (owner phone audit, STR-06): the switch's label names what ON means and never changes ("I manage it
    // myself"). It read "Hired property manager" beside a switch that sat OFF, so it looked like "no manager" while the fee was
    // charged. The fee box has its own caption. Handler, ids and the hide / blank behaviour are unchanged.
    ok(new RegExp('<span class="self-manage-label" id="' + p + '-self-manage-label">I manage it myself</span>').test(html)
       && new RegExp('<div class="field-hint" id="' + p + '-pm-note">Hired manager\'s fee, % of collected rent\\.</div>').test(html)
       && new RegExp('id="' + p + '-self-manage-toggle" onchange="updateSelfManageFor\\(\'' + p + '\'\\)"').test(html)
       && new RegExp('<div class="input-wrap" id="' + p + '-pm-field"><input type="number" step="any" id="' + p + '-pm"').test(html), 'P01 ' + p + ': label, toggle handler and the fee field wrapper');
  }
  const fn = new Function('document', slice(main, 'function updateSelfManageFor(p) {', '\n// ─── Save deal') + '\nreturn updateSelfManageFor;');
  const mk = () => { const els = { 'l-self-manage-toggle': { checked: false }, 'l-pm-field': { style: {} }, 'l-self-manage-label': { textContent: '' }, 'l-pm': { value: '0' } };
    return { els, doc: { getElementById: (id) => els[id] || null } }; };
  const a = mk(); a.els['l-self-manage-toggle'].checked = true; fn(a.doc)('l');
  ok(a.els['l-pm-field'].style.display === 'none' && a.els['l-self-manage-label'].textContent === 'I manage it myself' && a.els['l-pm'].value === '0', 'P02 self-managing: the fee field hides, the label names the switch, the saved 0 is kept');
  const b = mk(); fn(b.doc)('l');
  ok(b.els['l-pm-field'].style.display === '' && b.els['l-self-manage-label'].textContent === 'I manage it myself' && b.els['l-pm'].value === '', 'P03 hired after a saved 0%: the field shows, blank, so DealFit\'s starting fee applies');
  const c = mk(); c.els['l-pm'].value = '10'; fn(c.doc)('l');
  ok(c.els['l-pm'].value === '10', 'P04 a typed fee is never changed');
  ok(/if \(\(type === 'ltr' \|\| type === 'brrr'\) && typeof updateSelfManageFor === 'function'\) updateSelfManageFor\(type === 'ltr' \? 'l' : 'b'\);/.test(main)
     && /updateSelfManageFor\('l'\); updateSelfManageFor\('b'\);   \/\/ DF-PM-TOGGLE/.test(main), 'P05 a reviewed deal and the first load apply the control');
  for (const f of ['ltr', 'brrr']) ok(/selfManage \? 0 :/.test(src('docs/src/js/' + f + '.js')), 'P06 ' + f + ' engine still uses 0% while self-managing (unchanged)');
}

// ── DF-SHARE-PREVIEW · a shared link previews as DealFit, with no deal data ───────────────────────────────────────────────
{
  const sh = src('docs/shared.html'), head = slice(sh, '<head>', '</head>');
  const meta = (k) => (head.match(new RegExp('<meta (?:property|name)="' + k + '" content="([^"]*)">')) || [])[1];
  // RE-PIN 2026-12-25 (owner request, same commit): the card reads as a property someone is sharing, with a wide picture in
  // place of the bare logo. Still one card for every deal, still naming who it comes through.
  // RE-PIN 2026-12-25, later (owner: "I like the way C looks the most"): the picture is the layout he chose ("Real estate deal
  // analysis", a document with a house and a chart, DealFit named larger). Its address gains "?v=2" so a message app that kept
  // the first picture fetches this one. S04a holds the new bytes.
  // RE-PIN 2026-12-25, third picture (owner: "Change the green line to investment property"): the line above the heading reads
  // INVESTMENT PROPERTY in place of REAL ESTATE, which repeated the heading's first words. Address "?v=3".
  ok(meta('og:title') === 'An investment property was shared with you' && /DealFit by Clear Path Capital/.test(meta('og:description') || '') && meta('og:image') === 'https://dealfit.clearpathcapfunding.com/icons/share-card.png?v=3'
     && meta('twitter:card') === 'summary_large_image' && meta('og:url') === 'https://dealfit.clearpathcapfunding.com/shared.html', 'S01 shared.html carries a title, description, image and card for message apps');
  {
    const png = readFileSync(new URL('../docs/icons/share-card.png', import.meta.url));
    const isPng = png.subarray(0, 8).toString('hex') === '89504e470d0a1a0a', w = png.readUInt32BE(16), h = png.readUInt32BE(20);
    ok(createHash('sha256').update(png).digest('hex') === '2f9f163c59958b6ecea9885813a08f4865022c791e9727625c2967ca4db709e6', 'S04a the card picture is the reviewed one, byte for byte (a new picture is re-pinned here with its reason)');
    ok(isPng && w === 1200 && h === 630 && png.length < 300000 && meta('og:image:width') === '1200' && meta('og:image:height') === '630' && meta('og:image:type') === 'image/png',
       'S04 the card picture exists, is a 1200 x 630 PNG under 300 KB, and the tags state its size');
    const words = [meta('og:title'), meta('og:description'), meta('description'), meta('og:image:alt')].join(' | ');
    ok(/Free to view, no sign-up/.test(meta('og:description')) && /estimated returns/.test(words) && !/\b(loan|lend|lender|approv|qualif|guarantee|pre-?approved|funding)/i.test(words),
       'S05 the card says it is free to open and that returns are estimated; it makes no lending, approval or funding claim');
    const card = src('tools/share-card/card.html').replace(/<!--[\s\S]*?-->/g, '');
    ok(/INVESTMENT PROPERTY/.test(card) && !/REAL ESTATE/.test(card) && /Real estate<br>deal analysis/.test(card) && /Estimated returns/.test(card) && !/\$\s?\d|\d{3,}/.test(card.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<svg[\s\S]*?<\/svg>/g, '')) && !/\b(loan|lend|approv|qualif|guarantee)/i.test(card),
       'S06 the picture\'s source carries no figure and no lending or approval wording');
  }
  ok(/<meta name="robots" content="noindex, nofollow">/.test(head) && !/\?d=|token|\$\d/.test(meta('og:url') + meta('og:description') + meta('og:title')), 'S02 still noindex; no token, figure or deal data in any preview tag');
  ok(src('docs/src/js/share.js').includes("const lines = ['Potential investment opportunity' + region, '', d.name];"), 'S03 the share message itself is unchanged (no figures by design: sharelink "no underwriting dump")');
}

// ── ZIP → county (DF-COUNTY-TAX / DF-LOCATION) · Census 2020, one-county ZIPs only, a tap to accept ───────────────────────
{
  const L = await import('../docs/src/js/location.js');
  const data = JSON.parse(src('docs/data/zip-county-2020.json'));
  ok(data.source && data.source.sha256 === '3ed41278d637dc249e0323306f68be8a6c234e3090f4de88ef328dee71aeaaaf' && /census\.gov/.test(data.source.url) && /never a tax-jurisdiction determination/.test(data.caveat),
     'Z01 the data names its Census source file and SHA-256, and says it is a suggestion only');
  ok(Object.keys(data.z).length === 25982 && data.counties.length === 3074, 'Z02 25,982 one-county ZIP areas over 3,074 counties (7,809 ambiguous or multi-state ZIPs have no entry)');
  const yk = L.zipCountyLookup(data, '29730', 'SC');
  ok(yk && yk.name === 'York County' && yk.fill === 'York' && yk.state === 'SC' && yk.zip === '29730', 'Z03 29730 → York County, SC; the County box would get "York"');
  ok(L.zipCountyLookup(data, '29730-1234', '') && L.zipCountyLookup(data, '29730', 'NC') === null, 'Z04 ZIP+4 reads; a chosen state that disagrees gives no suggestion');
  const amb = Object.keys(JSON.parse(src('docs/data/zip-county-2020.json')).z).length;
  ok(L.zipCountyLookup(data, '00000', '') === null && L.zipCountyLookup(data, 'abc', '') === null && L.zipCountyLookup(null, '29730', '') === null && amb > 0, 'Z05 unknown, malformed or missing data: no suggestion');
  ok(L.zipCountyLookup(data, '70112', 'LA').fill === 'Orleans Parish' && L.zipCountyLookup(data, '23219', 'VA').fill === 'Richmond city', 'Z06 parishes and independent cities keep their own names');
  const cs = slice(main, 'function countySuggest(p, s, co) {', '\n// "Rock Hill, SC" chosen');
  ok((cs.match(/co\.value = /g) || []).length === 1 && /b\.addEventListener\('click', \(e\) => \{ e\.preventDefault\(\); co\.value = fill;/.test(cs) && /if \(blank && s\.zip\)/.test(cs),
     'Z07 the county is written only by a tap, and the ZIP is consulted only while County is blank');
  ok(/a suggestion, not a tax determination/.test(cs) && /Which county is the property in\?/.test(cs), 'Z08 the wording says it is a suggestion; a ZIP and city that disagree offer both counties');
  ok(/new URL\('\.\.\/\.\.\/data\/zip-county-2020\.json', import\.meta\.url\)/.test(src('docs/src/js/location.js')), 'Z09 fetched from this site only (no third-party request)');
}

// ── Wave r2 N4 / N5 · phone layout notes ─────────────────────────────────────────────────────────────────────────────────
{
  const css = src('docs/src/css/styles.css');
  ok(/body\.beginner-mode \.mlabel\{line-height:1\.7\}/.test(css), 'L01 N4: a wrapped result-tile label has room for the Guide underline');
  ok(/\.field-row \+ \.county-sug\{/.test(css) && /row\.insertAdjacentElement\('afterend', el\)/.test(main), 'L02 N5: the county suggestion sits under the County / ZIP row at full width');
}

// ── Wording and display ────────────────────────────────────────────────────────────────────────────────────────────────
{
  ok(/' · Total loan \(est\.\) = '/.test(main) && !/Total estimated loan/.test(main), 'W01 DF-UX I3: "Total loan (est.)", not "Total estimated loan (est.)"');
  const T = await import('../docs/src/js/propertyTax.js');
  ok(/tax year 2027/.test(src('docs/src/js/propertyTax.js')) && !/'TY2027'/.test(src('docs/src/js/propertyTax.js')), 'W02 DF-UX I3: DC reads "tax year 2027", not "TY2027"');
  ok(/1\.25% class rate, where a homestead pays 1% on its first \$500,000 of value \(1\.25% above\)/.test(src('docs/src/js/propertyTax.js')), 'W03 DF-TAX-AUDIT N3: Minnesota\'s 1% holds only below $500,000');
  const fin = F.computeFlip({ ask: 185000, arv: 230000, rep: 47500, hold: 8, cc1: 0.02, cc2: 0.06, carry: 712, loan: 164750, rate: 0.11, points: 0.03 });
  const cash = F.computeFlip({ ask: 185000, arv: 230000, rep: 47500, hold: 8, cc1: 0.02, cc2: 0.06, carry: 712, loan: 0 });
  ok(fin.ltvLabel === 'Loan / ARV' && cash.ltvLabel === 'Price / ARV' && Math.abs(fin.ltvVal - 164750 / 230000 * 100) < 1e-9, 'W04 N1120-B (c): Fix & Flip\'s loan ÷ ARV tile says "Loan / ARV" (no figure changes)');
  const G = await import('../docs/src/js/guideTerms.js');
  const ft = (t) => (G.findTerm(t) || {});
  ok(ft('Loan / ARV').key === 'ltv' && ft('Loan / ARV').length === 10 && ft('LTV').key === 'ltv', 'W05 the Guide still explains it (tapping "Loan / ARV" opens LTV)');
  // DF-TAX-AUDIT N1: Tennessee's commercial rule has no upper unit bound. Review r1 L3: exercised on the MARKET-RATE path (a city
  // with no DealFit jurisdiction, a Tennessee market with a rate), the only path where the unit count changes the answer.
  const tn = (units) => T.estimateInvestmentTax({ state: 'TN', city: 'Nowhere', value: 400000, market: { id: 'nashville-tn', name: 'Nashville TN', taxRate: 0.0072 }, fallbackPct: 1.25, units });
  const t1 = tn(1), t2 = tn(2), t8 = tn(8), t9 = tn(9), t40 = tn(40);
  const low = (t) => t && t.method === 'market' && t.flag === 'likely-understated' && /^Estimated from .*Likely LOW for this property: in Tennessee, residential property with two or more rental units is commercial/.test(t.text);
  ok(low(t2) && low(t8) && low(t9) && low(t40) && t1 && t1.method === 'market' && t1.flag === null && !/Likely LOW/.test(t1.text),
     'W06 Tennessee on the market-rate path: 2, 8, 9 and 40 units are flagged "Likely LOW" (commercial, 40%); 1 unit is not');
}

// ── Inputs: decimals in percentage fields (RF-P1 H9) ─────────────────────────────────────────────────────────────────────
{
  const pctIds = ['f-cc1', 'f-cc2', 'v-down', 'v-occ', 'v-mgmt', 'v-pm', 'v-target', 'l-down', 'l-vac', 'l-target', 'l-pm', 'l-maint', 'l-capex', 'b-contingency', 'b-refiltv', 'b-vac', 'b-pm', 'b-maint', 'b-capex'];
  ok(pctIds.every((id) => html.includes('<input type="number" step="any" id="' + id + '"')), 'H01 every percentage field accepts a decimal such as 5.5 (' + pctIds.length + ' fields)');
  ok(['l-units', 'b-units', 'f-hold', 'b-hold', 'l-amort', 'b-refiamort', 'b-season'].every((id) => html.includes('<input type="number" id="' + id + '"')), 'H02 whole-number fields (units, months, years) are unchanged');
}

// ── Rapid Fire (RF-P1 F1) · the stress check uses the market's own profit target, as the analyzer does ──────────────────
{
  const R = await import('../docs/src/js/rapidFire.js');
  const deal = (price) => { let s = R.rfInitialState(); for (const [k, v] of Object.entries({ price, repLow: 30000, repHigh: 40000, arv: 330000 })) s = R.rfSetField(s, k, v); return s; };
  const MB = { id: 'myrtle-beach-sc', label: 'Myrtle Beach, SC', flipTarget: 28000 };
  ok(R.rfSetMarket(R.rfInitialState(), MB).market.flipTarget === 28000 && R.rfSetMarket(R.rfInitialState(), { ...MB, flipTarget: 'x' }).market.flipTarget === null
     && R.rfSetMarket(R.rfInitialState(), { ...MB, flipTarget: 500 }).market.flipTarget === null, 'F01 the market\'s target is kept only as a sane whole-dollar figure');
  let found = null;
  for (let p = 150000; p <= 260000 && !found; p += 1000) {
    const w0 = R.rapidFireModel(R.rfSetMarket(deal(p), { ...MB, flipTarget: null })).warnings.join('|'), w1 = R.rapidFireModel(R.rfSetMarket(deal(p), MB)).warnings.join('|');
    if (/Thin margin under stress/.test(w0) && !/Thin margin under stress/.test(w1)) found = p;
  }
  ok(found != null, 'F02 a deal graded "thin margin" against $40,000 is graded against Myrtle Beach\'s $28,000 when that market is selected (price ' + found + ')');
  ok(/flipTarget: \(\(\) => \{ try \{ const m = getFlipMarket\(id\); return Math\.max\(10000, Math\.round\(\(\(m && m\.medianArv\) \|\| 300000\) \* 0\.09 \/ 1000\) \* 1000\); \} catch \{ return null; \} \}\)\(\)/.test(main)
     && /const target = Math\.max\(10000, Math\.round\(\(m\.medianArv \|\| 300000\) \* 0\.09 \/ 1000\) \* 1000\);/.test(src('docs/src/js/flip.js')), 'F03 the target is the analyzer\'s own rule (setFlipPreset), not a copy with new numbers');
  const tnLabel = R.rfTaxRate(R.rfSetMarket(R.rfInitialState(), { id: 'nashville-tn', label: 'Nashville, TN', taxRate: 0.0065 })).label;
  // Re-pin (3.5.0, owner phone audit RF-12): the caveat stays (Rapid Fire has no unit count) but reads as the condition it is;
  // on a single house the old wording looked like a statement about that house.
  ok(/if this has two or more rental units, Tennessee taxes it as commercial property: about 60% more/.test(tnLabel) && !/Tennessee/.test(R.rfTaxRate(R.rfSetMarket(R.rfInitialState(), { id: 'charlotte-nc', label: 'Charlotte, NC', taxRate: 0.0089 })).label),
     'F04 DF-TAX-AUDIT N1: Rapid Fire (no unit count) carries the Tennessee multi-unit caveat for a Tennessee market only');
}

// ── C2 E-1 · a market change brought by sign-in keeps the inputs behind a save that is waiting for that sign-in ─────────
{
  ok(/try \{ resumeHolds = !!activeId && _resumeArmed && staleSignature\[tabType\] != null && pendingSave\.peek\(\)\?\.type === tabType; \} catch \{ resumeHolds = false; \}/.test(main)
     && /const keepInputs = !!activeId && staleSignature\[tabType\] != null && \(_presetMarket\[tabType\] === activeId \|\| resumeHolds\);/.test(main)
     && /if \(resumeHolds && _presetMarket\[tabType\] !== activeId\) \{/.test(main) && /_presetMarket\[tabType\] = activeId;\n/.test(main), 'E01 while a save waits for sign-in on this analyzer, a new market is adopted without applying its preset');
  // Review r1 L1: the waiting save is stamped with the market its figures came from (none for DealFit's defaults), and the person is told.
  const keep = slice(main, 'if (resumeHolds && _presetMarket[tabType] !== activeId) {', '\n    }\n');
  ok(/const prev = _presetMarket\[tabType\];/.test(keep) && keep.indexOf('const prev') < keep.indexOf('_presetMarket[tabType] = activeId')
     && /const r = currentResultFor\(tabType\); if \(r && !r\.dealMarket\) \{ r\.dealMarket = prev \? \{ id: prev, regionalOnly: false \} : \{ id: null, regionalOnly: true \}; e1Kept\(\)\.add\(r\); \}/.test(keep)
     && /const note = getMarketLabel\(activeId\) \+ ' is now your selected market\. This deal keeps the figures you analysed, not '/.test(keep) && /showToast\(note, 5200\)/.test(keep),
     'E02 r1 L1: the earlier market (or none) is captured before adoption and stamped on the live result; a notice says the new market\'s estimates were not applied');
  // Re-check r2 N1 / r3 N3: the notice is carried ONLY into the save confirmation, once, within 15 s; never into another message
  const SAVED = 'Signed in — deal saved to your pipeline';
  const mk = () => { const el = { textContent: '', classList: { add() {}, remove() {} } }; let now = 1000;
    const T = new Function('document', 'Date', 'RESUME_SAVED_MSG', slice(main, 'var _toastCarry = null;', '\nwindow.showToast').replace('export function showToast', 'function showToast') + '\nreturn { showToast, set: (c) => { _toastCarry = c; } };')({ getElementById: () => el }, { now: () => now }, SAVED);
    return { T, el, at: (t) => { now = t; } }; };
  const NOTE = 'Myrtle Beach, SC is now your selected market. This deal keeps the figures you analysed, not Myrtle Beach, SC’s estimates.';
  const a = mk(); a.T.set({ text: NOTE, until: 16000 }); a.T.showToast('Link copied'); const otherFirst = a.el.textContent; a.T.showToast('Inputs changed — analyze again before saving'); const refusal = a.el.textContent;
  a.T.showToast(SAVED); const confirmed = a.el.textContent; a.T.showToast(SAVED); const again = a.el.textContent;
  const b = mk(); b.T.set({ text: NOTE, until: 16000 }); b.at(20000); b.T.showToast(SAVED); const expired = b.el.textContent;
  ok(otherFirst === 'Link copied' && refusal === 'Inputs changed — analyze again before saving' && confirmed === SAVED + '. ' + NOTE && again === SAVED && expired === SAVED
     && /_toastCarry = \{ text: note, until: Date\.now\(\) \+ 15000 \};/.test(main) && /RESUME_WAIT_MSG, RESUME_SAVED_MSG \} from '\.\/resumeIntent\.js'/.test(main),
     'E04 r2 N1 / r3 N3: the notice joins only the save confirmation, once, before it expires; other messages are untouched');
  // Re-check r4 N4: a manual rental Save after a failed resume keeps the E-1 market (only a chosen per-deal market replaces it)
  const att = new Function('rentalDM', 'getLastLtrResult', 'getLastBrrrResult', 'getLastRentalResult', slice(main, 'var _e1KeptSet = null;', '\nfunction refreshRentalMarketNote') + '\nreturn { attachRentalDealMarket, e1Kept };');
  let dms = { ltr: null }; const kept = { v: 1, dealMarket: { id: 'charlotte-nc', regionalOnly: false } }, plain = { v: 2, dealMarket: { id: 'x', regionalOnly: false } };
  let cur = kept; const A = att(() => dms, () => cur, () => null, () => null);
  A.e1Kept().add(kept); A.attachRentalDealMarket('ltr'); const k1 = JSON.stringify(kept.dealMarket);
  cur = plain; A.attachRentalDealMarket('ltr'); const p1 = plain.dealMarket;
  cur = kept; dms = { ltr: { id: 'raleigh-nc', regionalOnly: false } }; A.attachRentalDealMarket('ltr'); const k2 = kept.dealMarket.id;
  ok(k1 === '{"id":"charlotte-nc","regionalOnly":false}' && p1 === undefined && k2 === 'raleigh-nc' && /e1Kept\(\)\.add\(r\);/.test(main),
     'E05 r4 N4: the kept market survives a manual Save; an ordinary result still drops a stale market; a chosen per-deal market still wins');
  // Re-check r5 N5: pick a per-deal market on a kept result (a Save that is then refused), clear it, and the E-1 market comes back
  const kept2 = { dealMarket: { id: 'charlotte-nc', regionalOnly: false } }, none2 = { dealMarket: { id: null, regionalOnly: true } }, plain2 = {};
  const B = att(() => dms, () => cur, () => null, () => null); B.e1Kept().add(kept2); B.e1Kept().add(none2);
  const pick = (r) => { cur = r; dms = { ltr: { id: 'raleigh-nc', regionalOnly: false } }; B.attachRentalDealMarket('ltr'); return r.dealMarket.id; };
  const unpick = (r) => { cur = r; dms = { ltr: null }; B.attachRentalDealMarket('ltr'); return JSON.stringify(r.dealMarket); };
  const n5 = [pick(kept2), unpick(kept2), pick(kept2), unpick(kept2), pick(none2), unpick(none2), pick(plain2), unpick(plain2)];
  ok(JSON.stringify(n5) === JSON.stringify(['raleigh-nc', '{"id":"charlotte-nc","regionalOnly":false}', 'raleigh-nc', '{"id":"charlotte-nc","regionalOnly":false}',
     'raleigh-nc', '{"id":null,"regionalOnly":true}', 'raleigh-nc', undefined]) && /function e1Orig\(\) \{ return _e1OrigMap \|\| \(_e1OrigMap = new WeakMap\(\)\); \}/.test(main),
     'E05b r5 N5: clearing a per-deal market restores the E-1 market (or none); an ordinary result still drops it');
  // Re-check r6 I-1: only the FIRST pick is remembered — pick A, pick B, clear restores the E-1 market, not A
  const kept3 = { dealMarket: { id: 'charlotte-nc', regionalOnly: false } }; B.e1Kept().add(kept3);
  const pickId = (r, id) => { cur = r; dms = { ltr: { id, regionalOnly: false } }; B.attachRentalDealMarket('ltr'); return r.dealMarket.id; };
  const twoPick = [pickId(kept3, 'raleigh-nc'), pickId(kept3, 'asheville-nc'), unpick(kept3), pickId(kept3, 'asheville-nc'), unpick(kept3)];
  ok(JSON.stringify(twoPick) === JSON.stringify(['raleigh-nc', 'asheville-nc', '{"id":"charlotte-nc","regionalOnly":false}', 'asheville-nc', '{"id":"charlotte-nc","regionalOnly":false}']),
     'E05c r6 I-1: two picks then a clear restore the E-1 market; only the first pick records it');
  // the save path stamps a result's dealMarket (regionalOnly → no market), which is what makes E02 effective
  ok(/const marketId = result && result\.dealMarket \? \(result\.dealMarket\.regionalOnly \? null : result\.dealMarket\.id\) : getActiveMarketId\(\);/.test(src('docs/src/js/pipeline.js')), 'E03 a save stamps the result\'s own market when it carries one');
}

console.log(`\nfix1214: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
