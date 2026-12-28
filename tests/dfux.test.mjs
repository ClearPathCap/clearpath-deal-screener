// DF-UX — Investor Experience (Aaron 2026-12-11, "DEALFIT — TAX PLANNING RELEASE & INVESTOR EXPERIENCE", Phase 2).
// Run: node --import ./tests/_hooks/register-stubs.mjs tests/dfux.test.mjs
// Each section names the scope item it pins. Financial figures are computed here independently, never read back.
import { readFileSync } from 'node:fs';
let pass = 0, fail = 0;
const ok = (c, name) => { if (c) pass++; else { fail++; console.log('FAIL', name); } };
const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const css = src('docs/src/css/styles.css');
const uw = src('docs/src/js/uwSteps.js');

// ── UX-01 · one condition for the desktop workspace ────────────────────────────────────────────────────────────────
// Aaron's 12-11 walkthrough (11:00): the three-column grid appeared inside the 500px phone column. The grid, the wide body
// and the phone strip must all key on body.uw-wide, which is set only while Fix & Flip shows at 1024px or more.
{
  const gridRules = css.match(/[^}]*#page-flip\.uw-steps\{display:grid[^}]*\}/g) || [];
  ok(gridRules.length === 1 && /^\s*body\.uw-wide #page-flip\.uw-steps\{display:grid/.test(gridRules[0].split('\n').pop()), 'U01a the workspace grid exists once and only under body.uw-wide');
  ok(!/@media \(min-width:1024px\)\{\s*#page-flip/.test(css) && !/@media \(min-width:1024px\)\{body\.uw-wide\{max-width/.test(css), 'U01b no width-only media rule turns the grid or the wide body on by itself');
  ok(/body:not\(\.uw-wide\) \.uw-steplist\{/.test(css) && /body:not\(\.uw-wide\) #page-flip\.uw-steps\{padding-bottom/.test(css), 'U01c the phone strip applies whenever the body is not wide');
  ok(/@media \(max-width:1279px\)\{body\.uw-wide #page-flip\.uw-steps\{grid-template-columns:196px minmax\(0,1fr\) 256px/.test(css), 'U01d intermediate desktop widths narrow the side columns');
  ok(/body\.uw-wide #page-flip\.uw-steps>\*\{grid-column:2;min-width:0\}/.test(css), 'U01e centre items may shrink instead of overflowing');
  ok(/window\.matchMedia\('\(min-width: 1024px\)'\)/.test(uw) && /classList\.toggle\('uw-wide', page\.classList\.contains\('active'\) && \(!mq \|\| mq\.matches\)\)/.test(uw)
     && /mq\.addEventListener\('change', wide\)/.test(uw) && /addEventListener\('pageshow', wide\)/.test(uw),
     'U01f uw-wide = Fix & Flip active AND ≥1024px, re-checked on resize / zoom and back-forward restore');
}

// ── UX-13 · ground-up referral wording (CPC is a broker, not a lender) ─────────────────────────────────────────────
{ const html = src('docs/index.html');
  ok(/id="guc-entry-link">Send a Ground-Up Construction deal to Clear Path Capital to explore funding options &rarr;<\/a>/.test(html) && !/for broker review/.test(html),
     'U13 the referral says "to explore funding options", never "for broker review"');
  ok(!/\b(approv|guarantee|we lend|our loan)/i.test((html.match(/<div class="guc-entry"[\s\S]*?<\/div>/) || [''])[0]), 'U13b no lending, approval or guarantee language in the referral'); }

// ── UX-08 · fresh guided sessions begin at Step 1; same-tab resume kept ─────────────────────────────────────────────
{ const main = src('docs/src/js/main.js');
  // RE-PINNED 2026-12-24 (handoff F7, owner: "Yes, build them"): the same-tab resume is gone. A reload empties the form, so a resumed
  // step showed "Step 7 of 7" over an empty analyzer; every page load now opens Step 1 and no step is stored.
  ok(/\n  uwGoTo\(1\); renderLive\(\);\n\}/.test(uw.replace(/\r/g, '')) && !/uwStep'/.test(uw) && !/sessionStorage/.test(uw),
     'U08a every page load starts at Step 1; no step is stored or resumed');
  ok(!/let start = 2/.test(uw), 'U08b the old Step 2 start is gone');
  ok(/uwRefresh\(\);[^\n]*\n\s*if \(typeof uwShow === 'function'\) uwShow\(1\);/.test(main) && /import \{ initUwSteps, touchSelects, uwRefresh, uwShow \} from '\.\/uwSteps\.js';/.test(main),
     'U08c Clear & New Deal returns the guide to Step 1'); }

// ── UX-09 · full state names; search by state name, abbreviation and market name (first-load market picker) ──────
{ const main = src('docs/src/js/main.js'), html = src('docs/index.html');
  ok(/stateName\(code\) \? stateName\(code\) \+ ' \(' \+ code \+ '\)' : code/.test(main) && /market\$\{count === 1 \? '' : 's'\}/.test(main), 'U09a state rows read "South Carolina (SC)" with a market count');
  ok(/const exact = toStateCode\(q\);/.test(main) && /\(stateName\(s\) \|\| ''\)\.toUpperCase\(\)\.includes\(q\)/.test(main) && /_pickerRenderSearchResults\(cityMatches, nameStates\)/.test(main),
     'U09b search matches a full state name (exact opens it; partial lists states) as well as market names');
  ok(/if \(q\.length === 2 && map\[q\]\)/.test(main), 'U09c a two-letter abbreviation still opens that state');
  // RE-PINNED wave 2026-12-13 (DF-UX r1 I1): the longer placeholder was cut off at 340–350px ("…TX, Char"); it still says what it searches.
  ok(/placeholder="State or market, e\.g\. Texas"/.test(html), 'U09d the search box says what it searches');
  const L = await import('../docs/src/js/location.js');
  ok(L.toStateCode('texas') === 'TX' && L.toStateCode('South Carolina') === 'SC' && L.stateName('DC') === 'District of Columbia' && L.stateOptions('').length === 52,
     'U09e names resolve to codes; the property State picker still lists all 51 + "Choose state"'); }

// ── UX-12 · spelled-out property types (stored values unchanged); a single-unit type fills only a BLANK Units field ─
{ const html = src('docs/index.html'), main = src('docs/src/js/main.js');
  const L = { 'SFR': 'Single-family (SFR)', '2–4 Unit': '2–4 units (duplex, triplex, fourplex)', '5–8 Unit': '5–8 units (small multifamily)', '9+ Unit': '9+ units (multifamily)', 'Condo': 'Condo (condominium unit)', 'Townhome': 'Townhome (townhouse / row house)' };
  ok(Object.entries(L).every(([v, lab]) => html.split('<option value="' + v + '">' + lab + '</option>').length === 5) && !/<option>(SFR|Condo|Townhome|2–4 Unit|5–8 Unit|9\+ Unit)<\/option>/.test(html),
     'U12a all four property-type pickers show spelled-out labels; the stored values (SFR, 2–4 Unit, …) are unchanged');
  ok(/const ONE_UNIT_TYPES = new Set\(\['SFR', 'Condo', 'Townhome'\]\);/.test(main) && /if \(u\.value === '' \|\| filled\)/.test(main) && /else if \(filled\) \{ u\.value = '';/.test(main)
     && /if \(!e \|\| e\.isTrusted\) delete u\.dataset\.unitsFromType;/.test(main),
     'U12b a single-unit type fills Units only when blank (or when it filled it); a typed count is never overwritten'); }

// ── UX-10 · 70% / 75% rules in plain language; self-renovation wording matches the estimator; typed repairs kept ─────
{ const html = src('docs/index.html'), rep = src('docs/src/js/repair.js'), fin = src('docs/src/js/finance.js');
  ok(/const maxOffer = arv \* \(self \? 0\.75 : 0\.70\) - rep;/.test(fin) && 230000 * 0.70 - 50000 === 111000
     && /ARV \$230,000 &#215; 70% = \$161,000, minus \$50,000 of repairs = \$111,000/.test(html) && /DealFit uses 75%, because your repair costs are lower/.test(html),
     'U10a the glossary explains the 70% / 75% rule in plain words with a worked example that matches the engine');
  // Re-pin (3.5.0, owner phone audit GUIDE-06): "MAO" appears nowhere else in the app, so the Guide leads with the name the
  // calculator uses and gives MAO as the other name. The explanation under it is unchanged.
  ok(/The 70% rule \(also called MAO, maximum allowable offer\)/.test(html) && /It is not your profit target/.test(html) && !/The highest price you can pay and still hit your profit target\. Never offer more than your MAO/.test(html),
     'U10b the Guide no longer calls the 70% rule price the price that hits your profit target');
  // self-perform vs hired, from repair.js itself: market ranges self = 0.62 × hired (38% below); defaults 30–36% below
  const D = { light: [12, 22, 18, 35], mid: [28, 48, 42, 70], full: [60, 95, 90, 130] };
  const offs = Object.values(D).map(([sl, sh, hl, hh]) => 1 - (sl + sh) / (hl + hh)).concat([1 - 0.62]);
  ok(/selfLow:   Math\.round\(lo \* 0\.62\)/.test(rep) && /mid:   \{ selfLow: 28, selfHigh: 48, hiredLow: 42, hiredHigh: 70 \}/.test(rep) && offs.every(x => x >= 0.29 && x <= 0.40)
     && /self-perform repair estimates run about 30–40% below hired-contractor estimates, mostly from labor/.test(html) && !/saves 20–35% on labor/.test(html),
     'U10c self-renovation copy says what the estimator does: about 30–40% below hired estimates (' + offs.map(x => Math.round(x * 100) + '%').join(', ') + ')');
  ok(/Add roughly 40–60% to self-perform ranges/.test(html) && offs.every(x => { const up = 1 / (1 - x) - 1; return up >= 0.40 && up <= 0.62; }), 'U10d hiring out adds roughly 40–60% (inverse of the same ratios)');
  ok(/if \(repField && !repField\.dataset\.userEdited\) \{/.test(rep), 'U10e the repair estimator still respects a typed repair budget (userEdited)'); }

// ── UX-06 / UX-14 · holding: an obvious edit control, a one-line tax basis, saved vs today's estimate, no silent $900 ──
{ const html = src('docs/index.html'), flip = src('docs/src/js/flip.js'), main = src('docs/src/js/main.js');
  const PT = await import('../docs/src/js/propertyTax.js');
  ok(/id="f-hold-items-toggle"[^>]*>Edit individual monthly expenses<\/button>/.test(html) && !/>Itemize the holding cost</.test(html) && /id="f-carry"/.test(html), 'U06a "Edit individual monthly expenses"; the total box is kept');
  const rh = PT.estimateInvestmentTax({ state: 'SC', city: 'Rock Hill', value: 135000, market: { name: 'Charlotte NC', taxRate: 0.0083 }, fallbackPct: 1.25 });
  const dc = PT.estimateInvestmentTax({ state: 'DC', value: 300000, fallbackPct: 1.25 }), wy = PT.estimateInvestmentTax({ state: 'WY', value: 200000, fallbackPct: 1.25 });
  ok(/^Rock Hill, SC \(York County\) · 2\.55% of value · tax year 2026 · /.test(rh.brief) && rh.annual === 3443 && /^District of Columbia residential rate · 0\.85% of value · tax year 2027 · DC Office of Tax and Revenue \(confidence: High\)$/.test(dc.brief)
     && /flat 1\.25% placeholder/.test(wy.brief), 'U06b one-line tax basis: place, rate, year, source (figures unchanged: Rock Hill $3,443)');
  ok(/'<div class="hold-taxline">' \+ escapeText\(\(saved \? 'Today’s property tax basis: ' : 'Property tax: '\) \+ t\.brief\)/.test(flip) && /How DealFit estimated these/.test(flip), 'U06c the breakdown shows the tax line; the full method stays one tap away');
  ok(/Saved with this deal — these figures are used\. DealFit does not re-estimate a saved deal\./.test(flip) && /are not this deal’s figures/.test(flip) && /Today’s estimate \(not used\)/.test(flip),
     'U14a a reviewed saved deal labels its own figures and marks today\'s estimate "not used"');
  ok(/if \(typeof setFlipHoldingFrozen === 'function'\) setFlipHoldingFrozen\(false\);\n\s*refreshHold\(\);/.test(main), 'U14b an item typed during a review recomputes the total from the items (no silent $900 fallback)'); }

// ── UX-04 · three funding methods over the same fields; the loan arithmetic and points in dollars ────────────────────
{ const html = src('docs/index.html'), main = src('docs/src/js/main.js');
  const opts = [...html.matchAll(/<input type="radio" name="f-fin-method" value="(\w+)" onchange="chooseFinMethod\(this\.value\)"> <span><b>([^<]+)<\/b>/g)].map(m => m[1] + ':' + m[2]);
  ok(opts.join('|') === 'cash:All cash|amount:Enter my loan amount|pct:Estimate my loan using percentages', 'U04a three clearly separate methods: ' + opts.join(', '));
  ok(/Purchase financing covers part of the purchase price at closing\. Renovation \(rehab\) financing covers part of the repair budget/.test(html)
     && /Purchase financing: % of price/.test(html) && /Renovation financing: % of repairs/.test(html), 'U04b purchase and renovation financing in plain language');
  // Aaron's reference example, computed here: $135,000 × 85% = $114,750; $50,000 × 100% = $50,000; total $164,750
  ok(Math.round(135000 * 85 / 100) === 114750 && Math.round(50000 * 100 / 100) === 50000 && 114750 + 50000 === 164750
     && /'Purchase ' \+ money0\(ask\) \+ ' × ' \+ p \+ '% = ' \+ money0\(Math\.round\(ask \* p \/ 100\)\) \+ ' · Repairs ' \+ money0\(rep\) \+ ' × ' \+ r \+ '% = '/.test(main)
     && /Total loan \(est\.\) = ' \+ money0\(l\)/.test(main), 'U04c the estimated loan shows its arithmetic (Purchase × % + Repairs × % = total)');
  // RE-PINNED wave 2026-12-13 (Guide redesign): the readout keeps the dollars; "origination fee" is explained by the Points term.
  ok(Math.round(164750 * 3 / 100) === 4943 && /pts\.textContent = pp \+ ' point' \+ \(pp === 1 \? '' : 's'\) \+ ' on ' \+ money0\(loanAmt\) \+ ' = ' \+ money0\(loanAmt \* pp \/ 100\) \+ ' at closing'/.test(main)
     && /def: 'The loan’s upfront fee, as a percent of the loan: 1 point = 1%\.'/.test(src('docs/src/js/guideTerms.js')),
     'U04d points shown in dollars (3 points on $164,750 = $4,943); what a point is, in the Guide term');
  ok(/const derived = pct \? 'pct' : none \? null : 'amount';/.test(main) && /_finChosen = null; if \(_finStash\)/.test(main) && /loanMode/.test(src('docs/src/js/flip.js')),
     'U04e the method is read from the fields (saved deals, transfers and Clear & New show their own); loanMode saving unchanged');
  ok(!/f-fin-method/.test(src('docs/src/js/finance.js')), 'U04f the engine is untouched'); }
// ── UX-04 behavior (independent review r1 F1/F2/L2): the method selector driven on a small fake DOM ─────────────────
// The real refreshFinNote / finMethodSync / chooseFinMethod / resetLoanMode source runs against stand-in elements; every
// start state × every choice is checked for the checked radio, which rows show, and the investor's own values kept.
{ const main = src('docs/src/js/main.js'), cssAll = css;
  ok(/#f-fin-amount-row\[hidden\],#f-fin-pct-row\[hidden\]\{display:none\}/.test(cssAll), 'U04g the hidden method rows really hide (.field-row display:grid no longer overrides [hidden])');
  const a = main.indexOf('function refreshFinNote()'), b = main.indexOf("if (typeof window !== 'undefined') window.chooseFinMethod");
  const r0 = main.indexOf('function resetLoanMode()'), r1 = main.indexOf('\n}\n', r0) + 2;
  ok(a > 0 && b > a && r0 > 0 && r1 > r0, 'U04h selector source located');
  const parseComma = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(/[$,\s]/g, '')); return Number.isFinite(n) ? n : NaN; };
  const mk = (id, value = '') => ({ id, value, readOnly: false, hidden: false, dataset: {}, listeners: [], focused: 0,
    classList: { set: new Set(), add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); }, toggle(c, on) { if (on) this.set.add(c); else this.set.delete(c); } },
    closest() { return null; }, focus() { this.focused++; },
    addEventListener(t, f) { this.listeners.push(f); }, dispatchEvent() { for (const f of this.listeners) f(); return true; } });
  const make = () => {
    const els = {}; for (const id of ['f-loan', 'f-fin-note', 'f-lev-p', 'f-lev-r', 'f-lev-out', 'f-ask', 'f-rep', 'f-fin-amount-row', 'f-fin-pct-row', 'f-pts-out', 'f-points', 'f-rate']) els[id] = mk(id);
    const radios = ['cash', 'amount', 'pct'].map(v => Object.assign(mk('r-' + v, v), { checked: false }));
    const document = { getElementById: (id) => els[id] || null, querySelectorAll: () => radios };
    const api = new Function('document', 'parseComma', 'window', main.slice(a, b) + '\n' + main.slice(r0, r1) + '\nreturn { refreshFinNote, chooseFinMethod, resetLoanMode };')(document, parseComma, undefined);
    for (const id of ['f-loan', 'f-lev-p', 'f-lev-r', 'f-ask', 'f-rep']) els[id].addEventListener('input', api.refreshFinNote);
    const state = () => ({ m: (radios.find(r => r.checked) || {}).value, amt: !els['f-fin-amount-row'].hidden, pctRow: !els['f-fin-pct-row'].hidden, loan: els['f-loan'].value, p: els['f-lev-p'].value, r: els['f-lev-r'].value });
    return { els, api, state, focused: () => ['f-loan', 'f-lev-p'].reduce((n, id) => n + els[id].focused, 0) };
  };
  const start = (kind) => { const t = make(); t.els['f-ask'].value = '135,000'; t.els['f-rep'].value = '50,000'; t.els['f-points'].value = '3';
    if (kind === 'amount') t.els['f-loan'].value = '101,250';              // e.g. carried by a Rapid Fire transfer
    if (kind === 'pct') { t.els['f-lev-p'].value = '85'; t.els['f-lev-r'].value = '100'; }
    t.api.refreshFinNote(); return t; };
  const rows = { cash: [false, false], amount: [true, false], pct: [null, true] };   // 2026-12-27: under percentages the loan box shows only once they give a loan (either way is right here)
  for (const from of ['cash', 'amount', 'pct']) for (const to of ['cash', 'amount', 'pct']) {
    const t = start(from); ok(t.state().m === from, `U04i start state ${from} is read from the fields`);
    t.api.chooseFinMethod(to); const s = t.state();
    ok(s.m === to, `U04j ${from} → ${to}: the chosen method stays selected (got ${s.m})`);
    ok((to === 'pct' || s.amt === rows[to][0]) && s.pctRow === rows[to][1], `U04k ${from} → ${to}: only that method's boxes show (amount ${s.amt}, pct ${s.pctRow})`);
    if (to === 'cash') ok(s.loan === '' && s.p === '' && s.r === '', `U04l ${from} → cash: no loan figure is left in use`);
    if (to === 'pct' && from === 'pct') ok(s.loan === '164,750', `U04l pct stays 85/100 = $164,750 (got ${s.loan})`);
    if (to === 'pct' && from === 'amount') ok(s.loan === '' && s.p === '' && s.r === '', `U04l amount → pct: the dollar loan steps aside until percentages are typed`);
    ok(t.focused() === 0, `U04m ${from} → ${to}: focus is not pulled off the radios (review r1 L2)`);
  }
  // Round trips give back what the investor typed.
  { const t = start('amount'); t.api.chooseFinMethod('pct'); t.els['f-lev-p'].value = '80'; t.els['f-lev-p'].dispatchEvent(); t.els['f-lev-r'].value = '90'; t.els['f-lev-r'].dispatchEvent();
    ok(t.state().m === 'pct' && t.state().loan === '153,000', 'U04n after amount → pct, typed 80/90 derive $153,000 (135,000×80% + 50,000×90%)');
    t.api.chooseFinMethod('amount'); ok(t.state().m === 'amount' && t.state().loan === '101,250' && !t.els['f-loan'].readOnly, 'U04o back to amount restores the investor\'s $101,250, editable');
    t.api.chooseFinMethod('pct'); ok(t.state().m === 'pct' && t.state().p === '80' && t.state().r === '90' && t.state().loan === '153,000', 'U04p back to pct restores 80/90');
    t.api.chooseFinMethod('cash'); t.api.chooseFinMethod('amount'); ok(t.state().loan === '101,250', 'U04q cash → amount restores the dollar loan'); }
  // An explicit 0% is a typed value: it is percentage financing (loan $0), never treated as blank.
  { const t = start('cash'); t.api.chooseFinMethod('pct'); t.els['f-lev-p'].value = '0'; t.els['f-lev-p'].dispatchEvent(); t.els['f-lev-r'].value = '0'; t.els['f-lev-r'].dispatchEvent();
    ok(t.state().m === 'pct' && t.state().pctRow, 'U04r explicit 0% / 0% stays percentage financing'); }
  // A reviewed deal / Clear & New: resetLoanMode lets the fields decide again.
  { const t = start('cash'); t.api.chooseFinMethod('pct'); t.api.resetLoanMode(); t.els['f-loan'].value = '164,750'; t.api.refreshFinNote();
    ok(t.state().m === 'amount' && t.state().amt && !t.state().pctRow, 'U04s a saved dollar-loan deal shows "Enter my loan amount" after resetLoanMode'); }
}

// ── UX-02 · a fixed loan larger than purchase + rehab at a negotiation price: that scenario is hypothetical ─────────
{ const main = src('docs/src/js/main.js'), flip = src('docs/src/js/flip.js'), F = await import('../docs/src/js/finance.js');
  // Rock Hill with the fixed $164,750 loan: at the opening offer and walk-away price the loan exceeds purchase + rehab.
  const sc = F.computeNegotiationScenario({ ask: 135000, arv: 230000, rep: 50000, hold: 8, cc1: 2, cc2: 8, carry: 712, loan: 164750, rate: 0.11, points: 0.03, self: false, target: 30000 });   // cc in percent here
  const both = [sc && sc.atCounter, sc && sc.atWalkAway].filter(Boolean);
  ok(both.length === 2 && both.every(a => a.loanExceedsCost === true && 164750 > a.price + 50000 && Number.isFinite(a.profit)), 'U02a Rock Hill fixed $164,750: opening offer $' + (sc && sc.counter) + ' and walk-away $' + (sc && sc.walkAway) + ' both exceed purchase + rehab; the profit math is still computed');
  ok(/const hypo = !!a\.loanExceedsCost, noGreen = \(c\) => hypo && c === 'good' \? '' : c;/.test(main) && /Hypothetical — not realistic under the financing you entered\. The figures below show the math only\./.test(main)
     && /'Projected profit' \+ \(hypo \? ' \(hypothetical\)' : ''\), fmt\(a\.profit\), noGreen\(pCls\)\)/.test(main) && /Met on paper only — not under this financing/.test(main)
     && /a\.targetMet \? noGreen\('good'\) : 'bad'/.test(main) && /'warn' : noGreen\('good'\)\),\n\s*row\('Stress-test profit/.test(main) && /row\('Margin of safety', hypo \? 'Not graded \(hypothetical\)' : mos\.label, noGreen\(mos\.cls\)\)/.test(main),   // RE-PINNED wave 2026-12-13 (DF-UX r1 I5): a hypothetical column is not graded
     'U02b hypothetical scenarios keep their math but lose every green / PASS / "inside range" signal');
  ok(/so those price scenarios are hypothetical under this financing — this result at the asking price stands\./.test(flip) && /\(fixedLoanAt\.length \? ' \(hypothetical with your fixed loan\)' : ''\)/.test(flip),
     'U02c the verdict and its plan button say so, while the asking-price result is not suppressed'); }

// ── UX-03 · wider negotiation plan on desktop, opening offer and walk-away side by side; stacked on phones ───────────
{ const html = src('docs/index.html'), main = src('docs/src/js/main.js');
  ok(/<div class="modal-backdrop" id="modal-maxoffer">\n\s*<div class="modal modal-wide" role="dialog"/.test(html), 'U03a the negotiation sheet is a wide modal');
  ok(/@media \(min-width:760px\)\{\n\s*#modal-maxoffer \.modal\.modal-wide\{max-width:880px;width:calc\(100vw - 48px\);max-height:90vh\}/.test(css)
     && /\.plan-cols\.plan-cols-2\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/.test(css) && /\.plan-cols\{display:block\}/.test(css),
     'U03b two equal columns from 760px; one column (stacked) below');
  ok(/cols\.push\('<div class="plan-col">' \+ title\('At the opening offer — '/.test(main) && /cols\.push\('<div class="plan-col">' \+ title\('At the walk-away price — '/.test(main), 'U03c each scenario is its own column with the same rows'); }

// ── UX-07 · results order; UX-05 · one recalculation action, stale protection kept ─────────────────────────────────
{ const html = src('docs/index.html'), flip = src('docs/src/js/flip.js'), main = src('docs/src/js/main.js');
  const res = html.slice(html.indexOf('id="flip-results"'), html.indexOf('id="guc-entry"'));
  const at = (s) => res.indexOf(s);
  const seq = ['id="flip-verdict"', 'id="flip-metrics"', 'id="flip-nego"', 'id="flip-checks"', 'id="flip-firstlook"', 'id="flip-funding-btn"', 'id="flip-breakdown"', 'id="flip-glossary"', 'id="flip-save-btn"'];
  ok(seq.every((s, i) => at(s) > -1 && (i === 0 || at(s) > at(seq[i - 1]))), 'U07a verdict · key numbers · negotiation strategy · financing limits / checks · details and assumptions · save');
  // RE-PINNED 2026-12-21 (owner phone audit, FF-05): the target tile shows the figure alone and "Met" / "$X short" as a short second
  // line (`sub`), because "$38,000 · $12,667 short" wrapped onto three lines on a phone. Same three tiles, same order, same figures.
  ok(/\{ label: 'Projected profit', val: fmt\(profit\),[^\n]*\n[^\n]*\n\s*\{ label: 'Stress-tested profit', val: fmt\(stressedProfit\)[^\n]*\n[^\n]*\n\s*\{ label: 'Your target', val: fmt\(target\), cls: 'neutral', sub: profit >= target \? 'Met' : fmt\(target - profit\) \+ ' short', subCls: profit >= target \? 'good' : 'bad' \}/.test(flip),
     'U07b the first three tiles: projected profit, stress-tested profit, your target (met / short)');
  // RE-PINNED 2026-12-21 (owner ruling FF-03 / FF-09: keep the 70% rule; add the price the target still works up to): the sentence is
  // built by finance.js flipNegoSentence (pure; tests/audit350 pins its wording and that no figure changes). Still one sentence
  // in the same card, with the full plan one tap away.
  ok(/: flipNegoSentence\(nego, target, self\);/.test(flip) && /export function flipNegoSentence\(nego, target, self\)/.test(src('docs/src/js/finance.js')) && /<div class="nego-sum" id="flip-nego"[^>]*>[\s\S]*?id="fv-whatif"[\s\S]*?showMaxOfferScenario\('analyzer'\)/.test(res),
     'U07c a one-sentence negotiation strategy, with the full plan one tap away');
  ok(/id="flip-stale"[^>]*>Inputs changed — re-analyze to update this result <button type="button" class="stale-update" id="flip-stale-update" onclick="analyzeFlip\(\)">Update results<\/button>/.test(html)
     && /pg\.classList\.toggle\('uw-has-result', staleSignature\.flip != null && !!res && res\.style\.display !== 'none'\)/.test(main) && /#page-flip\.uw-has-result \.btn-analyze\{display:none\}/.test(css),
     'U05a with a result on screen the separate Analyze is hidden; the stale notice carries "Update results"');
  ok((html.match(/>Analyze This Deal<\/button>/g) || []).length >= 2 && /res\.classList\.toggle\('is-stale', !!on\)/.test(main) && /b\.disabled = !!on;/.test(main), 'U05b stale protection kept: the stale result dims and its plan / funding actions stay disabled'); }

// ── UX-11 · in-context explanations for the key figures; the full glossary stays ─────────────────────────────────────
// RE-PINNED wave 2026-12-13 (owner direction "Guide mode redesign": one reusable component, Guide on = tappable terms, Guide
// off = plain labels). The explanations moved from main.js METRIC_HELP into guideTerms.js with the same wording; they are
// checked against the engine exactly as before.
{ const main = src('docs/src/js/main.js'), html = src('docs/index.html'), fin = src('docs/src/js/finance.js'), gt = src('docs/src/js/guideTerms.js'), tips = src('docs/src/js/guideTips.js');
  ok(!/const METRIC_HELP = \[/.test(main) && /initGuideTips\(\{ context: \(\) => \(\{ flip: getLastFlipResult\(\)/.test(main) && /\.mlabel, \.bl/.test(tips) && /id="flip-glossary-body"/.test(html),
     'U11a key tiles and breakdown rows are explained through the Guide component; the full glossary is kept');
  ok(/def: 'How much of the project cost the loan covers\.'/.test(gt) && /calc: 'Loan ÷ \(purchase price \+ repairs\)\.'/.test(gt) && /flip: 'Fix & Flip: loan ÷ ARV\./.test(gt)
     && /def: 'Profit ÷ the cash you put in\.'/.test(gt) && /Profit ÷ the whole project cost/.test(gt), 'U11b LTC, LTV, return on cash and return on cost explained as DealFit computes them');
  ok(/arv: arv \* 0\.95, rep: rep \* 1\.1, hold: hold \+ 1,/.test(fin) && /Fix & Flip: sale price 5% lower, repairs 10% higher, one more month of holding\./.test(gt)
     && /const strongBar = target > 0 \? 0\.5 \* target : 25000;/.test(fin) && /Strong when the stressed profit is still at least half your target, Tight when it stays positive below that, Fails when the stress test loses money/.test(gt),
     'U11c the stress-test and margin-of-safety explanations match finance.js (ARV −5%, rehab +10%, +1 month; Strong ≥ half the target)'); }

// ── Phase 3 · the owner's Rock Hill regression, unchanged by DF-UX (engine figures vs a hand model) ──────────────────
{ const F = await import('../docs/src/js/finance.js');
  const RH = { ask: 135000, arv: 230000, rep: 50000, hold: 8, cc1: 0.02, loan: 164750, rate: 0.11, points: 0.03, self: false };
  const hand = (cc2, carry) => 230000 * (1 - cc2) - (135000 + 50000 + 135000 * 0.02 + carry * 8 + 164750 * 0.11 / 12 * 8 + 164750 * 0.03);
  const a = F.computeFlip({ ...RH, cc2: 0.06, carry: 712 }), b = F.computeFlip({ ...RH, cc2: 0.08, carry: 715 });
  ok(Math.round(a.profit) === 5780 && Math.abs(a.profit - hand(0.06, 712)) < 0.01, 'R1 6% selling, $712/mo holding: profit $5,780 (hand model ' + Math.round(hand(0.06, 712)) + ')');
  ok(Math.round(b.profit) === 1156 && Math.abs(b.profit - hand(0.08, 715)) < 0.01, 'R2 8% selling, $715/mo holding: profit $1,156'); }

console.log(`dfux: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
