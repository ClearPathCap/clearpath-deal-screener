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
  ok(/let start = 1; try \{[^\n]*\n\s*const s = \+sessionStorage\.getItem\('uwStep'\); if \(s >= 1 && s <= 7\) start = s;/.test(uw) || /let start = 1; try \{[^}]*sessionStorage\.getItem\('uwStep'\)/.test(uw),
     'U08a a fresh session starts at Step 1; a stored step in this tab (deliberate resume) still wins');
  ok(!/let start = 2/.test(uw), 'U08b the old Step 2 start is gone');
  ok(/uwRefresh\(\);[^\n]*\n\s*if \(typeof uwShow === 'function'\) uwShow\(1\);/.test(main) && /import \{ initUwSteps, touchSelects, uwRefresh, uwShow \} from '\.\/uwSteps\.js';/.test(main),
     'U08c Clear & New Deal returns the guide to Step 1'); }

// ── UX-09 · full state names; search by state name, abbreviation and market name (first-load market picker) ──────
{ const main = src('docs/src/js/main.js'), html = src('docs/index.html');
  ok(/stateName\(code\) \? stateName\(code\) \+ ' \(' \+ code \+ '\)' : code/.test(main) && /market\$\{count === 1 \? '' : 's'\}/.test(main), 'U09a state rows read "South Carolina (SC)" with a market count');
  ok(/const exact = toStateCode\(q\);/.test(main) && /\(stateName\(s\) \|\| ''\)\.toUpperCase\(\)\.includes\(q\)/.test(main) && /_pickerRenderSearchResults\(cityMatches, nameStates\)/.test(main),
     'U09b search matches a full state name (exact opens it; partial lists states) as well as market names');
  ok(/if \(q\.length === 2 && map\[q\]\)/.test(main), 'U09c a two-letter abbreviation still opens that state');
  ok(/placeholder="State or market — e\.g\. Texas, TX, Charlotte"/.test(html), 'U09d the search box says what it searches');
  const L = await import('../docs/src/js/location.js');
  ok(L.toStateCode('texas') === 'TX' && L.toStateCode('South Carolina') === 'SC' && L.stateName('DC') === 'District of Columbia' && L.stateOptions('').length === 52,
     'U09e names resolve to codes; the property State picker still lists all 51 + "Choose state"'); }

// ── UX-12 · spelled-out property types (stored values unchanged); a single-unit type fills only a BLANK Units field ─
{ const html = src('docs/index.html'), main = src('docs/src/js/main.js');
  const L = { 'SFR': 'SFR (Single Family Residence)', '2–4 Unit': '2–4 units (duplex, triplex, fourplex)', '5–8 Unit': '5–8 units (small multifamily)', '9+ Unit': '9+ units (multifamily)', 'Condo': 'Condo (condominium unit)', 'Townhome': 'Townhome (townhouse / row house)' };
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
  ok(/MAO — Maximum Allowable Offer \(the 70% rule\)/.test(html) && /It is not your profit target/.test(html) && !/The highest price you can pay and still hit your profit target\. Never offer more than your MAO/.test(html),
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
  ok(/^Rock Hill, SC \(York County\) · 2\.55% of value · tax year 2026 · /.test(rh.brief) && rh.annual === 3443 && /^District of Columbia residential rate · 0\.85% of value · TY2027 · DC Office of Tax and Revenue \(confidence: High\)$/.test(dc.brief)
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
     && /Total estimated loan \(est\.\) = ' \+ money0\(l\)/.test(main), 'U04c the estimated loan shows its arithmetic (Purchase × % + Repairs × % = total)');
  ok(Math.round(164750 * 3 / 100) === 4943 && /Points are the loan’s origination fees, a percent of the loan paid at closing: ' \+ pp \+ ' point/.test(main) && /money0\(loanAmt \* pp \/ 100\)/.test(main),
     'U04d points explained as origination fees with their dollar figure (3 points on $164,750 = $4,943)');
  ok(/const derived = pct \? 'pct' : none \? null : 'amount';/.test(main) && /_finChosen = null; if \(_finStash\)/.test(main) && /loanMode/.test(src('docs/src/js/flip.js')),
     'U04e the method is read from the fields (saved deals, transfers and Clear & New show their own); loanMode saving unchanged');
  ok(!/f-fin-method/.test(src('docs/src/js/finance.js')), 'U04f the engine is untouched'); }

// ── UX-02 · a fixed loan larger than purchase + rehab at a negotiation price: that scenario is hypothetical ─────────
{ const main = src('docs/src/js/main.js'), flip = src('docs/src/js/flip.js'), F = await import('../docs/src/js/finance.js');
  // Rock Hill with the fixed $164,750 loan: at the opening offer and walk-away price the loan exceeds purchase + rehab.
  const sc = F.computeNegotiationScenario({ ask: 135000, arv: 230000, rep: 50000, hold: 8, cc1: 2, cc2: 8, carry: 712, loan: 164750, rate: 0.11, points: 0.03, self: false, target: 30000 });   // cc in percent here
  const both = [sc && sc.atCounter, sc && sc.atWalkAway].filter(Boolean);
  ok(both.length === 2 && both.every(a => a.loanExceedsCost === true && 164750 > a.price + 50000 && Number.isFinite(a.profit)), 'U02a Rock Hill fixed $164,750: opening offer $' + (sc && sc.counter) + ' and walk-away $' + (sc && sc.walkAway) + ' both exceed purchase + rehab; the profit math is still computed');
  ok(/const hypo = !!a\.loanExceedsCost, noGreen = \(c\) => hypo && c === 'good' \? '' : c;/.test(main) && /Hypothetical — not realistic under the financing you entered\. The figures below show the math only\./.test(main)
     && /'Projected profit' \+ \(hypo \? ' \(hypothetical\)' : ''\), fmt\(a\.profit\), noGreen\(pCls\)\)/.test(main) && /Met on paper only — not under this financing/.test(main)
     && /a\.targetMet \? noGreen\('good'\) : 'bad'/.test(main) && /'warn' : noGreen\('good'\)\),\n\s*row\('Stress-test profit/.test(main) && /row\('Margin of safety', mos\.label, noGreen\(mos\.cls\)\)/.test(main),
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
  ok(/\{ label: 'Projected profit', val: fmt\(profit\),[^\n]*\n[^\n]*\n\s*\{ label: 'Stress-tested profit', val: fmt\(stressedProfit\)[^\n]*\n\s*\{ label: 'Your target', val: fmt\(target\) \+ \(profit >= target \? ' · met' : ' · ' \+ fmt\(target - profit\) \+ ' short'\)/.test(flip),
     'U07b the first three tiles: projected profit, stress-tested profit, your target (met / short)');
  ok(/'Open at ' \+ fmt\(nego\.counter\) \+ ' and walk away above ' \+ fmt\(nego\.walkAway\) \+ '\.'/.test(flip) && /<div class="nego-sum" id="flip-nego"[^>]*>[\s\S]*?id="fv-whatif"[\s\S]*?showMaxOfferScenario\('analyzer'\)/.test(res),
     'U07c a one-sentence negotiation strategy, with the full plan one tap away');
  ok(/id="flip-stale"[^>]*>Inputs changed — re-analyze to update this result <button type="button" class="stale-update" id="flip-stale-update" onclick="analyzeFlip\(\)">Update results<\/button>/.test(html)
     && /pg\.classList\.toggle\('uw-has-result', staleSignature\.flip != null && !!res && res\.style\.display !== 'none'\)/.test(main) && /#page-flip\.uw-has-result \.btn-analyze\{display:none\}/.test(css),
     'U05a with a result on screen the separate Analyze is hidden; the stale notice carries "Update results"');
  ok((html.match(/>Analyze This Deal<\/button>/g) || []).length >= 2 && /res\.classList\.toggle\('is-stale', !!on\)/.test(main) && /b\.disabled = !!on;/.test(main), 'U05b stale protection kept: the stale result dims and its plan / funding actions stay disabled'); }

// ── UX-11 · in-context explanations for the key figures; the full glossary stays ─────────────────────────────────────
{ const main = src('docs/src/js/main.js'), html = src('docs/index.html'), fin = src('docs/src/js/finance.js');
  ok(/const METRIC_HELP = \[/.test(main) && /function addMetricHelp\(root\)/.test(main) && /for \(const id of \['flip-metrics', 'flip-breakdown'\]\)/.test(main) && /id="flip-glossary-body"/.test(html),
     'U11a every key tile and breakdown row gets a "?" explanation; the full glossary is kept');
  ok(/Loan-to-cost: the loan ÷ the purchase price plus repairs/.test(main) && /Loan-to-value: the loan ÷ the after-repair value \(ARV\)/.test(main)
     && /Return on cash: profit ÷ the cash you put in/.test(main) && /Return on total cost: profit ÷ the whole project cost/.test(main), 'U11b LTC, LTV, return on cash and return on cost explained as DealFit computes them');
  // the stress test and margin of safety, checked against the engine itself
  ok(/arv: arv \* 0\.95, rep: rep \* 1\.1, hold: hold \+ 1,/.test(fin) && /sale price comes in 5% lower, repairs run 10% higher and the hold lasts one more month/.test(main)
     && /const strongBar = target > 0 \? 0\.5 \* target : 25000;/.test(fin) && /Strong when the stressed profit is still at least half your target, Tight when it stays positive but below that, and Fails when the stress test loses money/.test(main),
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
