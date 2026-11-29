// rapidfire — Rapid Fire any-exit v1 (Dan's build handoff, 2026-11-29; Aaron approved v1).
// The adapter (docs/src/js/rapidFire.js) must only map inputs + labeled defaults onto the EXISTING
// engines (computeFlip / computeFlipStress / computeLtr / computeBrrr) — every number below is
// checked against a direct engine call. Also pinned: repair-range low/high, toggle state
// preservation, the missing-rent prompt, no automatic BRRRR, labels and compliance copy.
import { readFileSync } from 'node:fs';
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
const near = (a, b) => Math.abs(a - b) < 1e-6;

const F = await import('../docs/src/js/finance.js');
const R = await import('../docs/src/js/rapidFire.js');
const src = rd('docs/src/js/rapidFire.js');
const viewSrc = rd('docs/src/js/rapidFireView.js');
const html = rd('docs/index.html');
const page = html.slice(html.indexOf('id="page-rapid"'), html.indexOf('PIPELINE PAGE'));

const deal = (o = {}) => {
  let s = R.rfInitialState();
  for (const [k, v] of Object.entries({ price: 200000, repLow: 30000, repHigh: 50000, arv: 320000, rent: 2000, ...o })) s = R.rfSetField(s, k, v);
  return s;
};

console.log('— §A one engine, no duplicate math —');
ok(/import \{ computeFlip, computeFlipStress, computeLtr, computeBrrr, plausibilityWarnings \} from '\.\/finance\.js';/.test(src), 'A1 the adapter imports the existing engines from finance.js');
{ const code = src.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  ok(!/Math\.pow|amortized|rentYr|\/ 12\b|\* 12\b|incomeBlock|NOI|EGI/.test(code), 'A2 no payment, income or interest formula of its own (no Math.pow, /12, NOI, EGI, incomeBlock)'); }
ok(!/tier|getActiveTier|entitle|supabase|startCheckout|redeem/i.test(src + viewSrc), 'A3 no tier gating, entitlement, Supabase, checkout or redeem in Rapid Fire');
ok(!/CPC_BROKER_MIN|qualifiesForCpc|0\.9\b|90%|70% ARV|LTC/i.test(src.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n')), 'A4 no CPC referral gates (90% LTC / 70% ARV, broker minimum) used as loan amounts');

console.log('— §B Fix & Flip —');
{ const s = deal(); const m = R.rapidFireModel(s);
  const eng = (rep) => F.computeFlip({ ask: 200000, arv: 320000, rep, hold: 5, cc1: 0.02, cc2: 0.05, carry: 900, loan: 150000, rate: 0.10, points: 0.03 });
  const lo = eng(30000), hi = eng(50000);
  const v = (k) => m.results.find((r) => r.key === k).value;
  ok(R.rfPath(s) === 'flip' && m.ready && m.results.map((r) => r.key).join() === 'profit,cash,loan', 'B1 the default path is Fix & Flip with three results: profit, cash, loan');
  ok(near(v('profit').low, hi.profit) && near(v('profit').high, lo.profit) && v('profit').isRange, 'B2 net profit is a range: engine at repair HIGH .. repair LOW (' + Math.round(hi.profit) + '..' + Math.round(lo.profit) + ')');
  ok(near(v('cash').low, lo.cashIn) && near(v('cash').high, hi.cashIn) && v('cash').isRange, 'B3 total project cash is a range: engine cashIn at repair low .. high');
  ok(v('loan').low === 150000 && !v('loan').isRange, 'B4 the illustrative loan is one value: 75% of purchase (repairs cash-funded)');
  ok(/Illustrative financing scenario/.test(m.results[2].note) && /not a lender quote/.test(m.results[2].note), 'B5 the loan is labeled an illustrative financing scenario, not a lender quote');
  const st = F.computeFlipStress({ ask: 200000, arv: 320000, rep: 50000, hold: 5, cc1: 0.02, cc2: 0.05, carry: 900, loan: 150000, rate: 0.10, points: 0.03, financed: true, target: R.RF_FLIP_TARGET });
  ok((st.marginOfSafety === 'fails') === m.warnings.some((w) => /Fails the stress check/.test(w)), 'B6 the stress warning follows computeFlipStress at the high repair estimate');
  const cash = R.rapidFireModel(R.rfSetFinanced(s, 'flip', false));
  ok(cash.results[2].value.low === 0 && /All-cash/.test(cash.results[2].note)
     && near(cash.results[1].value.low, F.computeFlip({ ask: 200000, arv: 320000, rep: 30000, hold: 5, cc1: 0.02, cc2: 0.05, carry: 900 }).cashIn),
     'B7 all-cash (under Assumptions) runs the engine with no loan'); }

console.log('— §C Hold —');
{ const s = R.rfSetStrategy(deal(), 'hold'); const m = R.rapidFireModel(s);
  const L = F.computeLtr({ price: 200000, rentMo: 2000, down: 20, rate: 7.25, points: 1, amort: 30, cc: 2, vac: 5, pm: 8, maint: 5, capex: 5, tax: 3000, ins: 2000 });
  const v = (k) => m.results.find((r) => r.key === k).value;
  ok(R.rfPath(s) === 'hold' && m.results.map((r) => r.key).join() === 'cashflow,cash,dscr', 'C1 Hold shows cash flow, initial cash, DSCR');
  ok(near(v('cashflow').low, L.cashFlowMo) && !v('cashflow').isRange, 'C2 monthly cash flow is ONE value (repairs do not move it): computeLtr cashFlowMo');
  ok(near(v('cash').low, L.cashToClose + 30000) && near(v('cash').high, L.cashToClose + 50000) && v('cash').isRange, 'C3 initial cash = engine cash to close + repairs, as a range');
  ok(near(v('dscr').low, L.dscr) && !v('dscr').isRange && /1\.25/.test(m.results[2].note) && /DealFit screening target, not a universal lender requirement/.test(m.results[2].note), 'C4 DSCR is one value with the 1.25 screening-target label');
  ok(m.flags.includes(R.RF_LABELS.noCarry), 'C5 the plain flag: pre-rental carrying costs are not included');
  const a = Object.fromEntries(m.assumptions.map((x) => [x.key, x]));
  ok(a.tax.value === 3000 && a.ins.value === 2000 && a.tax.note === 'Preliminary estimate — enter actual to firm up', 'C6 taxes 1.5% / insurance 1.0% of purchase, labeled preliminary');
  const m2 = R.rapidFireModel(R.rfSetField(s, 'rent', null));
  ok(!m2.ready && m2.prompts.includes('Enter the monthly rent to see Hold results.') && m2.results.every((r) => r.value === null), 'C7 missing rent: a prompt, no numbers');
  ok(R.rfSetField(s, 'rent', null).rent === null, 'C8 rent is never invented');
  const cashOnly = R.rapidFireModel(R.rfSetFinanced(s, 'hold', false));
  ok(cashOnly.results[2].value === null && /All-cash/.test(cashOnly.results[2].note), 'C9 all-cash Hold: DSCR is n/a, said plainly'); }

console.log('— §D Hold + BRRRR —');
{ const s = R.rfSetBrrrr(R.rfSetStrategy(deal(), 'hold'), true); const m = R.rapidFireModel(s);
  const eng = (rep) => F.computeBrrr({ price: 200000, rehab: rep, arv: 320000, rent: 2000, acqLoan: 150000, acqRate: 10, acqPoints: 2, cc: 2, hold: 6, carry: 600, contingency: 15,
                                        refiLtv: 75, refiRate: 7, refiAmort: 30, reficost: 3, vac: 5, pm: 8, maint: 5, capex: 5, tax: 4800, ins: 3200 });
  const lo = eng(30000), hi = eng(50000);
  const v = (k) => m.results.find((r) => r.key === k).value;
  ok(R.rfPath(s) === 'brrrr' && m.results.map((r) => r.key).join() === 'left,before,cashflow', 'D1 BRRRR shows capital left, capital before refinance, post-refi cash flow');
  ok(near(v('left').low, lo.capitalLeft) && near(v('left').high, hi.capitalLeft) && v('left').isRange, 'D2 capital left after refinance is a range (engine at repair low .. high)');
  ok(near(v('before').low, lo.cashInvested) && near(v('before').high, hi.cashInvested) && v('before').isRange, 'D3 capital required before refinance is a range');
  ok(near(v('cashflow').low, lo.cashFlowMo) && near(lo.cashFlowMo, hi.cashFlowMo) && !v('cashflow').isRange, 'D4 post-refinance cash flow is one value');
  const a = Object.fromEntries(m.assumptions.map((x) => [x.key, x]));
  ok(a.tax.value === 4800 && a.ins.value === 3200, 'D5 BRRRR taxes / insurance use the HIGHER of purchase or ARV (1.5% / 1.0%)');
  ok(!R.rapidFireModel(R.rfSetField(s, 'arv', null)).ready && !R.rapidFireModel(R.rfSetField(s, 'rent', null)).ready, 'D6 BRRRR needs both ARV and rent (prompts, never invented)'); }

console.log('— §E toggle state preservation —');
{ let s = R.rfInitialState();
  s = R.rfSetField(s, 'price', 200000); s = R.rfSetField(s, 'repLow', 30000); s = R.rfSetField(s, 'repHigh', 50000); s = R.rfSetField(s, 'arv', 320000);
  ok(R.rfPath(s) === 'flip' && s.brrrr === false, 'E1 entering ARV never selects BRRRR');
  s = R.rfSetStrategy(s, 'hold');
  ok(R.rfPath(s) === 'hold' && s.arv === 320000 && s.rent === null && s.price === 200000 && s.repLow === 30000 && s.repHigh === 50000, 'E2 Flip → Hold keeps every typed field (ARV kept, rent not invented)');
  ok(s.brrrr === false, 'E3 Hold with an ARV already entered is still plain Hold (BRRRR is the investor\'s tick)');
  s = R.rfSetField(s, 'rent', 2000); s = R.rfSetStrategy(s, 'flip');
  ok(s.rent === 2000 && s.arv === 320000, 'E4 Hold → Flip keeps the rent; ARV and rent never overwrite each other');
  s = R.rfSetBrrrr(s, true);
  ok(R.rfPath(s) === 'flip', 'E5 the BRRRR box only applies under Hold (never a third main choice)');
  s = R.rfSetStrategy(s, 'hold');
  ok(R.rfPath(s) === 'brrrr', 'E6 …and is honoured once Hold is chosen');
  s = R.rfSetOverride(s, 'hold', 'rate', 6.5);
  ok(s.overrides.hold.rate === 6.5 && s.overrides.brrrr.rate === undefined && s.overrides.flip.rate === undefined, 'E7 an assumption entered for one path stays with that path');
  const x = R.rfSetField(s, 'nope', 5); ok(x === s, 'E8 unknown fields are ignored'); }

console.log('— §F repair range rules —');
{ const one = R.rapidFireModel(deal({ repLow: 40000, repHigh: 40000 }));
  ok(one.results.every((r) => r.value.isRange === false), 'F1 equal low and high: every result is a single value');
  const onlyHigh = R.rapidFireModel(deal({ repLow: null, repHigh: 40000 }));
  ok(onlyHigh.ready && onlyHigh.repLow === 40000 && onlyHigh.repHigh === 40000, 'F2 one repair figure is used as a single estimate');
  const swapped = R.rapidFireModel(deal({ repLow: 60000, repHigh: 40000 }));
  ok(!swapped.ready && swapped.prompts[0] === R.RF_PROMPTS.order, 'F3 repair low above high: a plain message, never silently swapped');
  const none = R.rapidFireModel(deal({ repLow: null, repHigh: null }));
  ok(!none.ready && none.prompts.includes(R.RF_PROMPTS.repairs), 'F4 no repair figure: prompt (0 is allowed)');
  ok(R.rapidFireModel(deal({ repLow: 0, repHigh: 0 })).ready, 'F5 repairs of 0 are a real answer'); }

console.log('— §G defaults, labels, tags —');
{ const fl = Object.fromEntries(R.RF_ASSUMPTIONS.flip.map((a) => [a.key, a.def]));
  ok(fl.loanPct === 75 && fl.rate === 10 && fl.points === 3 && fl.buyCost === 2 && fl.holdMonths === 5 && fl.carry === 900 && fl.sellCost === 5, 'G1 Flip defaults: 75% / 10% IO / 3 pts / 2% / 5 mo at $900 / 5% selling');
  const ho = Object.fromEntries(R.RF_ASSUMPTIONS.hold.map((a) => [a.key, a.def]));
  ok(ho.loanPct === 80 && ho.rate === 7.25 && ho.points === 1 && ho.amort === 30 && ho.closing === 2 && ho.vac === 5 && ho.pm === 8 && ho.maint === 5 && ho.capex === 5, 'G2 Hold defaults: 80% / 7.25% / 1 pt / 30 yr / 2% / 5-8-5-5');
  const br = Object.fromEntries(R.RF_ASSUMPTIONS.brrrr.map((a) => [a.key, a.def]));
  ok(br.acqPct === 75 && br.acqRate === 10 && br.acqPoints === 2 && br.holdMonths === 6 && br.carry === 600 && br.contingency === 15 && br.refiLtv === 75 && br.refiRate === 7 && br.refiAmort === 30 && br.refiCost === 3, 'G3 BRRRR defaults: 75% / 10% / 2 pts / 6 mo at $600 / 15% / refi 75% of ARV, 7%, 30 yr, 3%');
  const all = Object.values(R.RF_ASSUMPTIONS).flat();
  ok(all.filter((a) => /loanPct|acqPct|refiLtv/.test(a.key)).every((a) => a.note === 'DealFit illustrative modeling assumption'), 'G4 every loan-to-value default says "DealFit illustrative modeling assumption"');
  ok(all.filter((a) => /^rate$|acqRate|refiRate/.test(a.key)).every((a) => a.note === 'Assumed interest rate, not a market quote'), 'G5 every rate says "Assumed interest rate, not a market quote"');
  const s = R.rfSetOverride(R.rfSetStrategy(deal(), 'hold'), 'hold', 'tax', 4100);
  const a = Object.fromEntries(R.rfAssumptions(s).map((x) => [x.key, x]));
  ok(a.tax.tag === 'entered' && a.tax.value === 4100 && a.ins.tag === 'defaulted', 'G6 each assumption is tagged "entered" or "defaulted"');
  const m = R.rapidFireModel(s);
  ok(near(m.results[0].value.low, F.computeLtr({ price: 200000, rentMo: 2000, tax: 4100, ins: 2000 }).cashFlowMo), 'G7 an entered assumption reaches the engine');
  ok(near(R.rapidFireModel(R.rfSetOverride(s, 'hold', 'tax', null)).results[0].value.low, F.computeLtr({ price: 200000, rentMo: 2000, tax: 3000, ins: 2000 }).cashFlowMo), 'G8 clearing it returns to the default'); }

console.log('— §H compliance copy and the screen —');
{ const copy = src.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n') + '\n' + page.replace(/<!--[\s\S]*?-->/g, '');
  ok(!/you qualify|you'?ll qualify|pre-?approved|CPC can bring|we can get you|guaranteed/i.test(copy), 'H1 no "you qualify", pre-approval, guarantee or "CPC can bring you X%" language');
  ok(/Estimate only — not a loan offer, approval, or guarantee of terms\./.test(page) && /Clear Path Capital is a broker; final terms come from the lender\./.test(page) && /Taxes, insurance and operating expenses are estimates/.test(page), 'H2 the estimate / broker disclosure and the expense-estimate line are on the screen');
  const radios = page.match(/<input type="radio" name="rf-strategy"/g) || [];
  ok(radios.length === 2 && /id="rf-s-flip"[^>]*checked[^>]*><span>Fix &amp; Flip<\/span><\/label>/.test(page) && /id="rf-s-hold"[^>]*><span>Hold<\/span><\/label>/.test(page), 'H3 one two-option segmented control, Fix & Flip | Hold, Fix & Flip selected');
  ok(/id="rf-brrrr-wrap" hidden><input type="checkbox" id="rf-brrrr"[^>]*> Refinance after rehab \(BRRRR\)<\/label>/.test(page), 'H4 one checkbox "Refinance after rehab (BRRRR)", hidden until Hold');
  const p = (id) => page.indexOf('id="' + id + '"');
  ok(p('rf-price') < p('rf-rep-low') && p('rf-rep-low') < p('rf-rep-high') && p('rf-rep-high') < p('rf-arv') && p('rf-arv') < p('rf-rent'), 'H5 price, repair low, repair high sit above the one swapping slot (ARV / rent)');
  ok(/<details class="rf-assumptions">/.test(page) && !/<details class="rf-assumptions" open/.test(page) && /id="rf-financed"/.test(viewSrc), 'H6 financed / all-cash lives in the collapsed Assumptions');
  ok(!/<canvas|chart|compare|Rate Finder|preset/i.test(page), 'H7 no charts, comparisons, presets or Rate Finder on the screen');
  ok(/onclick="openRapidFire\(\)"/.test(html) && (html.match(/class="nav-btn/g) || []).length === 4, 'H8 one entry from Fix & Flip; the tab bar still holds four tabs');
  const c = R.rfCarryOver(R.rfSetBrrrr(R.rfSetStrategy(deal(), 'hold'), true));
  ok(c.page === 'rental' && c.view === 'brrr' && c.fields['b-rehab'] === 50000 && Object.keys(c.fields).every((id) => html.includes('id="' + id + '"')), 'H9 the full-analyzer path carries the inputs (repairs = high estimate) into fields that exist');
  ok(R.rfCarryOver(deal()).fields['f-rep'] === 50000 && R.rfCarryOver(R.rfSetStrategy(deal(), 'hold')).fields['l-rent'] === 2000, 'H10 Flip → f-ask/f-arv/f-rep; Hold → l-price/l-rent');
  ok(/el\.dataset\.userEdited = '1';/.test(viewSrc), 'H11 carried values are protected from market presets'); }

console.log('— §J independent review round 1 regressions —');
{ // H1: the app's F-3 money rule — never a plausible number from a malformed entry
  ok(['250k', '-5000', '1e5', '1.2.3', '$5x'].every((t) => R.rfReadMoney(t).invalid && R.rfReadMoney(t).value === null), 'J1 "250k", "-5000", "1e5", "1.2.3", "$5x" are invalid, never a number (review H1)');
  ok(R.rfReadMoney('250,000').value === 250000 && R.rfReadMoney('$1,200.50').value === 1200.5 && R.rfReadMoney('').value === null && !R.rfReadMoney('').invalid, 'J2 ordinary currency still reads');
  const s = R.rfSetField(deal(), 'price', null, true); const m = R.rapidFireModel(s);
  ok(!m.ready && /Purchase price: Not a valid dollar amount/.test(m.prompts[0]) && m.results.every((r) => r.value === null), 'J3 a malformed price shows a plain message and no numbers');
  ok(R.rapidFireModel(R.rfSetField(s, 'price', 200000)).ready, 'J4 correcting it clears the message');
  ok(R.rapidFireModel(R.rfSetField(deal(), 'rent', null, true)).ready, 'J5 a malformed field the path does not use (rent on Flip) does not block');
  // L2: bounded assumptions; out of range is shown and not applied
  const h = R.rfSetStrategy(deal(), 'hold');
  const bad = R.rfSetOverride(h, 'hold', 'loanPct', 120);
  const a = Object.fromEntries(R.rfAssumptions(bad).map((x) => [x.key, x]));
  ok(a.loanPct.bad && a.loanPct.value === 80 && a.loanPct.tag === 'defaulted', 'J6 a loan of 120% is flagged and not applied; the default stays (review L2)');
  ok(Object.fromEntries(R.rfAssumptions(R.rfSetOverride(h, 'hold', 'rate', 725)).map((x) => [x.key, x])).rate.bad, 'J7 a rate typed as 725 is out of range');
  ok(R.rfReadNumber('7,25', '%').invalid && R.rfReadNumber('6.5', '%').value === 6.5 && R.rfReadNumber('5,500', '$').value === 5500, 'J8 "7,25" is not a percent; "6.5" and "5,500" read');
  // L3: a 0% loan reads as all-cash
  const z = R.rapidFireModel(R.rfSetOverride(deal(), 'flip', 'loanPct', 0));
  ok(z.results[2].value.low === 0 && /All-cash/.test(z.results[2].note), 'J9 a 0% loan says all-cash, not "illustrative financing" (review L3)');
  // L4: the full BRRRR stress cause
  ok(/must return at least half the cash invested/.test(src), 'J10 the BRRRR stress message names both causes (review L4)');
  // M2: colours
  ok(R.rfValueClass('left', { low: -1675, high: 21325 }) === '' && R.rfValueClass('profit', { low: -5000, high: 12000 }) === ''
     && R.rfValueClass('profit', { low: -9000, high: -1000 }) === 'rf-neg' && R.rfValueClass('cashflow', { low: -715, high: -715 }) === 'rf-neg', 'J11 red only when the whole range is below zero, never for capital left (review M2)');
  const cb = R.rapidFireModel(R.rfSetBrrrr(R.rfSetStrategy(deal({ price: 150000, arv: 260000, repLow: 10000, repHigh: 30000 }), 'hold'), true));
  ok(cb.results[0].value.low < 0 && /returns more cash than you put in/.test(cb.results[0].note), 'J12 negative capital left is explained as cash back');
  // L5 / M1: carry-over notes and order
  ok(/price and rent\.$/.test(R.rfCarryOver(h).note) && !/repair/.test(R.rfCarryOver(h).note), 'J13 the Hold carry note does not promise repairs (review L5)');
  ok(R.rfCarryOver(deal()).fields['f-loan'] === 150000 && R.rfCarryOver(R.rfSetFinanced(deal(), 'flip', false)).fields['f-loan'] === '', 'J14 Flip carries the illustrative loan (blank = all-cash), so the analyzer matches (review M1)');
  const fn = viewSrc.slice(viewSrc.indexOf('export function rfOpenFullAnalyzer'));
  ok(fn.indexOf('written.push(el)') < fn.indexOf('_deps.showPage(c.page)') && fn.indexOf('switchRentalView(c.view') < fn.indexOf("dispatchEvent(new Event('input'"), 'J15 carry-over writes the fields, then switches page, then marks an old result stale (review M1)');
  ok(/rf-financed'\) \{ _state = rfSetFinanced\(_state, path, t\.checked\); renderAssumptions\(false\);/.test(viewSrc), 'J16 the financing toggle is never rebuilt under the focus (review M3)');
  ok(!/id="rf-results" aria-live/.test(page) && /id="rf-status" role="status" aria-live="polite"/.test(page), 'J17 one settled screen-reader summary instead of re-announcing every card (review L1)');
  ok(/class="rf-back" onclick="rfBack\(\)"/.test(page) && /export function rfBack\(\)/.test(viewSrc), 'J18 an on-screen Back (review L6)');
  // Closure L-a: a rebuilt list drops rejected entries, so no error sits next to the default in force
  const b2 = R.rfClearBad(R.rfSetOverride(h, 'hold', 'loanPct', 120), 'hold');
  const a2 = Object.fromEntries(R.rfAssumptions(b2).map((x) => [x.key, x]));
  ok(!a2.loanPct.bad && a2.loanPct.value === 80 && a2.loanPct.tag === 'defaulted' && /_state = rfClearBad\(_state, path\);/.test(viewSrc), 'J19 switching back to a path clears its rejected entries (closure L-a)'); }

console.log('— §I the screen module loads without a page —');
{ const V = await import('../docs/src/js/rapidFireView.js');
  let threw = false; try { V.initRapidFire({}); V.rfUiSetStrategy('hold'); V.rfUiSetBrrrr(true); } catch (e) { threw = e; }
  ok(!threw && R.rfPath(V.rapidFireState()) === 'brrrr', 'I1 importable and callable in Node (no top-level DOM)'); }

console.log(`\nrapidfire: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
