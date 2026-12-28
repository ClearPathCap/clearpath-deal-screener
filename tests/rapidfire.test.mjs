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
// Re-pinned 2026-12-28: the quick answer also imports the analyzers' own verdict functions and input checks (tests/rfanswer).
ok(/import \{ computeFlip, computeFlipStress, computeLtr, computeBrrr, plausibilityWarnings, MAX_ENTRY,\s+flipVerdict, ltrVerdict, ltrGates, brrrVerdict, validateInputs \} from '\.\/finance\.js';/.test(src), 'A1 the adapter imports the existing engines from finance.js');
{ const code = src.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  ok(!/Math\.pow|amortized|rentYr|\/ 12\b|\* 12\b|incomeBlock|NOI|EGI/.test(code), 'A2 no payment, income or interest formula of its own (no Math.pow, /12, NOI, EGI, incomeBlock)');
  // RE-PINNED 2026-12-14 (DF-RF-STR, Rapid Fire's Short-Term path; tests/rfstr): the Short-Term path re-expresses its quick revenue entry in the analyzer's unit (annual at 100%
  // occupancy) with two NAMED constants, 365 nights and 12 months, inside rfStrRevenue only; tests/rfstr A2b pins that this is the
  // only place either is used, and that every Short-Term result is computeStr's own output.
  ok((code.match(/RF_NIGHTS_PER_YEAR|RF_MONTHS_PER_YEAR/g) || []).length === 4, 'A2a the two unit constants are declared once and used once each (rfStrRevenue)'); }
ok(!/tier|getActiveTier|entitle|supabase|startCheckout|redeem/i.test(src + viewSrc), 'A3 no tier gating, entitlement, Supabase, checkout or redeem in Rapid Fire');
ok(!/CPC_BROKER_MIN|qualifiesForCpc|0\.9\b|90%|70% ARV|LTC/i.test(src.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n')), 'A4 no CPC referral gates (90% LTC / 70% ARV, broker minimum) used as loan amounts');

console.log('— §B Fix & Flip —');
// RE-PINNED 2026-12-10 (owner decisions 1 and 3, Aaron): the Flip holding cost is the property's own non-loan costs — tax on the
// purchase price (no market here: the flat 1.25% placeholder) + $425 insurance / utilities / upkeep placeholders — and selling
// costs start at 6%. Was: $900 a month and 5%.
const RF_CARRY_200K = Math.round(200000 * 0.0125 / 12) + 425;   // 208 + 425 = 633
{ const s = deal(); const m = R.rapidFireModel(s);
  const eng = (rep) => F.computeFlip({ ask: 200000, arv: 320000, rep, hold: 5, cc1: 0.02, cc2: 0.06, carry: RF_CARRY_200K, loan: 150000, rate: 0.10, points: 0.03 });
  const lo = eng(30000), hi = eng(50000);
  const v = (k) => m.results.find((r) => r.key === k).value;
  ok(R.rfPath(s) === 'flip' && m.ready && m.results.map((r) => r.key).join() === 'profit,cash,loan', 'B1 the default path is Fix & Flip with three results: profit, cash, loan');
  ok(near(v('profit').low, hi.profit) && near(v('profit').high, lo.profit) && v('profit').isRange, 'B2 net profit is a range: engine at repair HIGH .. repair LOW (' + Math.round(hi.profit) + '..' + Math.round(lo.profit) + ')');
  ok(near(v('cash').low, lo.cashIn) && near(v('cash').high, hi.cashIn) && v('cash').isRange, 'B3 total project cash is a range: engine cashIn at repair low .. high');
  ok(v('loan').low === 150000 && !v('loan').isRange, 'B4 the illustrative loan is one value: 75% of purchase (repairs cash-funded)');
  ok(/Illustrative financing scenario/.test(m.results[2].note) && /not a lender quote/.test(m.results[2].note), 'B5 the loan is labeled an illustrative financing scenario, not a lender quote');
  const st = F.computeFlipStress({ ask: 200000, arv: 320000, rep: 50000, hold: 5, cc1: 0.02, cc2: 0.06, carry: RF_CARRY_200K, loan: 150000, rate: 0.10, points: 0.03, financed: true, target: R.RF_FLIP_TARGET });
  ok((st.marginOfSafety === 'fails') === m.warnings.some((w) => /Fails the stress check/.test(w)), 'B6 the stress warning follows computeFlipStress at the high repair estimate');
  const cash = R.rapidFireModel(R.rfSetFinanced(s, 'flip', false));
  ok(cash.results[2].value.low === 0 && /All-cash/.test(cash.results[2].note)
     && near(cash.results[1].value.low, F.computeFlip({ ask: 200000, arv: 320000, rep: 30000, hold: 5, cc1: 0.02, cc2: 0.06, carry: RF_CARRY_200K }).cashIn),
     'B7 all-cash (under Assumptions) runs the engine with no loan'); }

console.log('— §C Hold —');
{ const s = R.rfSetStrategy(deal(), 'hold'); const m = R.rapidFireModel(s);
  const L = F.computeLtr({ price: 200000, rentMo: 2000, down: 20, rate: 7.25, points: 1, amort: 30, cc: 2, vac: 5, pm: 8, maint: 5, capex: 5, tax: 2500, ins: 2000 });   // Re-pinned 2026-11-29: the flat tax fallback is now 1.25% (Dan with GPT, under Aaron's direction).
  const v = (k) => m.results.find((r) => r.key === k).value;
  ok(R.rfPath(s) === 'hold' && m.results.map((r) => r.key).join() === 'cashflow,cash,dscr', 'C1 Hold shows cash flow, initial cash, DSCR');
  ok(near(v('cashflow').low, L.cashFlowMo) && !v('cashflow').isRange, 'C2 monthly cash flow is ONE value (repairs do not move it): computeLtr cashFlowMo');
  ok(near(v('cash').low, L.cashToClose + 30000) && near(v('cash').high, L.cashToClose + 50000) && v('cash').isRange, 'C3 initial cash = engine cash to close + repairs, as a range');
  ok(near(v('dscr').low, L.dscr) && !v('dscr').isRange && /1\.25/.test(m.results[2].note) && /DealFit screening target, not a universal lender requirement/.test(m.results[2].note), 'C4 DSCR is one value with the 1.25 screening-target label');
  ok(m.flags.includes(R.RF_LABELS.noCarry), 'C5 the plain flag: pre-rental carrying costs are not included');
  const a = Object.fromEntries(m.assumptions.map((x) => [x.key, x]));
  // Re-pinned 2026-11-29 (Dan's corrective pass): the tax note now opens with its rate label; no market = the flat fallback.
  // Re-pinned 2026-11-29: the flat tax fallback is now 1.25% (Dan with GPT, under Aaron's direction).
  ok(a.tax.value === 2500 && a.ins.value === 2000 && a.tax.note === 'Tax rate: flat estimate — select your market for a more localized estimate · 1.25% of purchase price · Preliminary estimate — enter actual to firm up'
     && a.ins.note === 'Preliminary estimate — enter actual to firm up', 'C6 no market: taxes 1.25% (flat fallback, labeled) / insurance 1.0% of purchase, labeled preliminary');
  const m2 = R.rapidFireModel(R.rfSetField(s, 'rent', null));
  ok(!m2.ready && m2.prompts.includes('Enter the monthly rent to see Long-Term results.') && m2.results.every((r) => r.value === null), 'C7 missing rent: a prompt, no numbers');
  ok(R.rfSetField(s, 'rent', null).rent === null, 'C8 rent is never invented');
  const cashOnly = R.rapidFireModel(R.rfSetFinanced(s, 'hold', false));
  ok(cashOnly.results[2].value === null && /All-cash/.test(cashOnly.results[2].note), 'C9 all-cash Hold: DSCR is n/a, said plainly'); }

console.log('— §D Hold + BRRRR —');
{ const s = R.rfSetBrrrr(R.rfSetStrategy(deal(), 'hold'), true); const m = R.rapidFireModel(s);
  const eng = (rep) => F.computeBrrr({ price: 200000, rehab: rep, arv: 320000, rent: 2000, acqLoan: 150000, acqRate: 10, acqPoints: 2, cc: 2, hold: 6, carry: 600, contingency: 15,
                                        refiLtv: 75, refiRate: 7, refiAmort: 30, reficost: 3, vac: 5, pm: 8, maint: 5, capex: 5, tax: 4000, ins: 3200 });   // Re-pinned 2026-11-29: the flat tax fallback is now 1.25% (Dan with GPT, under Aaron's direction).
  const lo = eng(30000), hi = eng(50000);
  const v = (k) => m.results.find((r) => r.key === k).value;
  ok(R.rfPath(s) === 'brrrr' && m.results.map((r) => r.key).join() === 'left,before,cashflow', 'D1 BRRRR shows capital left, capital before refinance, post-refi cash flow');
  ok(near(v('left').low, lo.capitalLeft) && near(v('left').high, hi.capitalLeft) && v('left').isRange, 'D2 capital left after refinance is a range (engine at repair low .. high)');
  ok(near(v('before').low, lo.cashInvested) && near(v('before').high, hi.cashInvested) && v('before').isRange, 'D3 capital required before refinance is a range');
  ok(near(v('cashflow').low, lo.cashFlowMo) && near(lo.cashFlowMo, hi.cashFlowMo) && !v('cashflow').isRange, 'D4 post-refinance cash flow is one value');
  const a = Object.fromEntries(m.assumptions.map((x) => [x.key, x]));
  ok(a.tax.value === 4000 && a.ins.value === 3200, 'D5 BRRRR taxes / insurance use the HIGHER of purchase or ARV (1.25% / 1.0%)');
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
  // RE-PINNED 2026-12-10 (owner decisions 1 and 3): the carry default is the $425 placeholder total (tax on the price is added
  // by rfMarketDefault) and selling costs start at 6%. Was $900 / 5%.
  ok(fl.loanPct === 75 && fl.rate === 10 && fl.points === 3 && fl.buyCost === 2 && fl.holdMonths === 5 && fl.carry === 425 && fl.sellCost === 6
     && R.RF_HOLD_FIXED === 425, 'G1 Flip defaults: 75% / 10% IO / 3 pts / 2% / 5 mo at $425 + tax on the price / 6% selling');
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
  ok(near(R.rapidFireModel(R.rfSetOverride(s, 'hold', 'tax', null)).results[0].value.low, F.computeLtr({ price: 200000, rentMo: 2000, tax: 2500, ins: 2000 }).cashFlowMo), 'G8 clearing it returns to the default'); }

console.log('— §H compliance copy and the screen —');
{ const copy = src.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n') + '\n' + page.replace(/<!--[\s\S]*?-->/g, '');
  ok(!/you qualify|you'?ll qualify|pre-?approved|CPC can bring|we can get you|guaranteed/i.test(copy), 'H1 no "you qualify", pre-approval, guarantee or "CPC can bring you X%" language');
  ok(/Estimate only — not a loan offer, approval, or guarantee of terms\./.test(page) && /Clear Path Capital is a broker; final terms come from the lender\./.test(page) && /Taxes, insurance and operating expenses are estimates/.test(page), 'H2 the estimate / broker disclosure and the expense-estimate line are on the screen');
  const radios = page.match(/<input type="radio" name="rf-strategy"/g) || [];
  // RE-PINNED 2026-12-14 (DF-RF-STR, Rapid Fire's Short-Term path; tests/rfstr): a third option, Short-Term, joins Fix & Flip and Hold.
  ok(radios.length === 3 && /id="rf-s-flip"[^>]*checked[^>]*><span>Fix &amp; Flip<\/span><\/label>/.test(page) && /id="rf-s-hold"[^>]*><span>Long-Term<\/span><\/label>/.test(page)
     && /id="rf-s-str"[^>]*><span>Short-Term<\/span><\/label>/.test(page), 'H3 one three-option segmented control, Fix & Flip | Hold | Short-Term, Fix & Flip selected');
  ok(/id="rf-brrrr-wrap" hidden><input type="checkbox" id="rf-brrrr"[^>]*> Refinance after rehab \(BRRRR\)<\/label>/.test(page), 'H4 one checkbox "Refinance after rehab (BRRRR)", hidden until Hold');
  const p = (id) => page.indexOf('id="' + id + '"');
  ok(p('rf-price') < p('rf-rep-low') && p('rf-rep-low') < p('rf-rep-high') && p('rf-rep-high') < p('rf-arv') && p('rf-arv') < p('rf-rent'), 'H5 price, repair low, repair high sit above the one swapping slot (ARV / rent)');
  ok(/<details class="rf-assumptions">/.test(page) && !/<details class="rf-assumptions" open/.test(page) && /id="rf-financed"/.test(viewSrc), 'H6 financed / all-cash lives in the collapsed Assumptions');
  ok(!/<canvas|chart|compare|Rate Finder|preset/i.test(page), 'H7 no charts, comparisons, presets or Rate Finder on the screen');
  ok(/onclick="openRapidFire\(\)"/.test(html) && (html.match(/class="nav-btn/g) || []).length === 4, 'H8 the entry card on Fix & Flip (the same card on Rentals: §N); the tab bar still holds four tabs');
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
  // Re-pinned 2026-11-29: the note still never promises repairs (review L5) and now says they are NOT carried (never silently lost).
  // Re-pinned 2026-12-21 (owner phone audit, RF-10): the Long-Term analyzer has a repairs box now, so the HIGH repair estimate is
  // carried into it (as Fix & Flip and BRRRR always carried it) and the note says so. Review L5's point — never promise a carry
  // that does not happen — still holds: the carry happens (K19, L1b, P12c pin it).
  ok(R.rfCarryOver(h).note === 'Carries your price, rent and high repair estimate. Taxes and insurance carry only if you entered them here.'
     && R.rfCarryOver(h).fields['l-rehab'] === 50000, 'J13 the Hold carry note says repairs carry, and they do (the high estimate, into the analyzer\'s repairs box)');
  ok(R.rfCarryOver(deal()).fields['f-loan'] === 150000 && R.rfCarryOver(R.rfSetFinanced(deal(), 'flip', false)).fields['f-loan'] === '', 'J14 Flip carries the illustrative loan (blank = all-cash), so the analyzer matches (review M1)');
  const fn = viewSrc.slice(viewSrc.indexOf('export function rfOpenFullAnalyzer'));
  // Re-pinned 2026-11-29 (final simplification): the page switch moved into navigate(); the order law is unchanged.
  ok(fn.indexOf('written.push(el)') < fn.indexOf('navigate(c);\n  for (const el of written)') && fn.indexOf('navigate(c);\n  for (const el of written)') < fn.indexOf("dispatchEvent(new Event('input'")
     && /function navigate\(c\) \{\n  if \(_deps\.showPage\) _deps\.showPage\(c\.page\);\n  if \(c\.view && _deps\.switchRentalView\)/.test(viewSrc), 'J15 carry-over writes the fields, then switches page, then marks an old result stale (review M1)');
  ok(/rf-financed'\) \{ _state = rfSetFinanced\(_state, path, t\.checked\); renderAssumptions\(false\);/.test(viewSrc), 'J16 the financing toggle is never rebuilt under the focus (review M3)');
  ok(!/id="rf-results" aria-live/.test(page) && /id="rf-status" role="status" aria-live="polite"/.test(page), 'J17 one settled screen-reader summary instead of re-announcing every card (review L1)');
  ok(/class="rf-back" onclick="rfBack\(\)"/.test(page) && /export function rfBack\(\)/.test(viewSrc), 'J18 an on-screen Back (review L6)');
  // Closure L-a: a rebuilt list drops rejected entries, so no error sits next to the default in force
  const b2 = R.rfClearBad(R.rfSetOverride(h, 'hold', 'loanPct', 120), 'hold');
  const a2 = Object.fromEntries(R.rfAssumptions(b2).map((x) => [x.key, x]));
  ok(!a2.loanPct.bad && a2.loanPct.value === 80 && a2.loanPct.tag === 'defaulted' && /_state = rfClearBad\(_state, path\);/.test(viewSrc), 'J19 switching back to a path clears its rejected entries (closure L-a)'); }

console.log('— §K corrective pass: market tax, carry-over isolation, provenance —');
{ const h = R.rfSetStrategy(deal(), 'hold'), b = R.rfSetBrrrr(h, true);
  const CLT = { id: 'charlotte-nc', label: 'Charlotte, NC', taxRate: 0.0083 };
  const tax = (s) => R.rfAssumptions(s).find((x) => x.key === 'tax');
  const code = src.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  // Re-pinned 2026-11-29: the flat tax fallback is now 1.25% (Dan with GPT, under Aaron's direction).
  ok(R.RF_TAX_FALLBACK_PCT === 1.25 && (code.match(/\b1\.5\b/g) || []).length === 0 && (code.match(/\b1\.25\b/g) || []).length === 2 && /export const RF_TAX_FALLBACK_PCT = 1\.25;/.test(code) && /export const RF_DSCR_TARGET = 1\.25;/.test(code) && /basis: \{ tax: true, of: 'price' \}/.test(code) && /basis: \{ tax: true, of: 'max' \}/.test(code),
     'K1 the flat tax fallback is ONE named constant (1.25%), used by both rental paths; no other flat rate in the code');
  const hm = R.rfSetMarket(h, CLT), t = tax(hm);
  ok(t.value === 1660 && t.tag === 'defaulted' && t.note.startsWith('Tax rate: Charlotte, NC data · 0.83% of purchase price · Preliminary estimate'), 'K2 a selected market: Hold tax = price × the market rate, labeled "Tax rate: Charlotte, NC data"');
  ok(near(R.rapidFireModel(hm).results[0].value.low, F.computeLtr({ price: 200000, rentMo: 2000, tax: 1660, ins: 2000 }).cashFlowMo), 'K3 the market tax reaches the engine');
  const bt = tax(R.rfSetMarket(b, CLT));
  ok(bt.value === Math.round(320000 * 0.0083) && /of the higher of purchase price and ARV/.test(bt.note), 'K4 BRRRR market tax uses the higher of price and ARV');
  ok(tax(R.rfSetMarket(h, { id: 'augusta-ga', label: 'Augusta, GA' })).note.startsWith('Tax rate: flat estimate (no tax data for Augusta, GA) · 1.25% of purchase price') && tax(R.rfSetMarket(h, { id: 'augusta-ga', label: 'Augusta, GA' })).value === 2500,
     'K5 a market without tax data: the flat fallback, labeled with why');
  // Re-pinned 2026-11-29 (Dan, copy-only tidy): the label no longer repeats the percentage; the suffix carries it once.
  ok(tax(R.rfSetMarket(h, null)).note === 'Tax rate: flat estimate — select your market for a more localized estimate · 1.25% of purchase price · Preliminary estimate — enter actual to firm up' && (tax(R.rfSetMarket(h, null)).note.match(/1\.25%/g) || []).length === 1,
     'K6 no market selected: the approved label, with the percentage shown once in the existing suffix');
  ok([0, -0.01, 0.5, 'x', NaN].every((r) => tax(R.rfSetMarket(h, { id: 'm', label: 'M', taxRate: r })).value === 2500), 'K7 an unusable market rate (0, negative, 50%, text) falls back to the flat rate');
  const te = tax(R.rfSetOverride(R.rfSetMarket(h, CLT), 'hold', 'tax', 4100));
  ok(te.value === 4100 && te.tag === 'entered', 'K8 an entered tax wins over the market estimate');
  const mainSrc = rd('docs/src/js/main.js');
  // Re-pinned 2026-12-01 (RF-P2, Dan): getMarket also supplies the analyzers' Flip holding cost and LTR vacancy (§P P9);
  // the tax rate it pins here is unchanged.
  // RE-PINNED 2026-12-10 (owner decision 1): getMarket no longer supplies a market-median holding cost; the tax rate is unchanged.
  // RE-PINNED fix 2026-12-14 (RF-P1 F1): getMarket also supplies the market's Fix & Flip profit target, by setFlipPreset's own rule.
  ok(/return id \? \{ id, label: getMarketLabel\(id\), taxRate: LTR_MARKETS\[id\]\?\.taxRate, vacPct: ltrVacancyPct\(id\),\n[^\n]*RF-P1 F1[^\n]*\n\s*flipTarget: \(\(\) => \{ try \{ const m = getFlipMarket\(id\); return Math\.max\(10000, Math\.round\(\(\(m && m\.medianArv\) \|\| 300000\) \* 0\.09 \/ 1000\) \* 1000\); \} catch \{ return null; \} \}\)\(\),\n[^\n]*DF-RF-STR[^\n]*\n\s*str: \(\(\) => \{ try \{ return strMarketStart\(id\); \} catch \{ return null; \} \}\)\(\) \} : null; \},/.test(mainSrc) && !/<select/i.test(page) && !/market/i.test(page.replace(/<!--[\s\S]*?-->/g, '')),
     'K9 the rate is the app\'s selected market\'s LTR tax data; Rapid Fire adds no market picker (re-pinned 2026-12-14, DF-RF-STR: getMarket also supplies the Short-Term analyzer\'s market starting figures)');
  // Tax and insurance on a transfer (final simplification): only an amount ENTERED in Rapid Fire is carried.
  ok(JSON.stringify(R.rfExpenseCarry(h)) === '{}' && R.rfExpenseCarry(R.rfSetOverride(h, 'hold', 'tax', 4100))['l-tax'] === 4100
     && R.rfExpenseCarry(R.rfSetOverride(b, 'brrrr', 'ins', 1800))['b-ins'] === 1800 && JSON.stringify(R.rfExpenseCarry(deal())) === '{}',
     'K10 an entered tax or insurance is carried; an estimate never is (Flip has none)');
  ok(typeof R.rfSameDeal === 'undefined' && typeof R.rfDealSig === 'undefined' && typeof R.rfExpenseAction === 'undefined' && !/sameDeal|DealSig|keptTyped/.test(src + viewSrc),
     'K11 no deal-identity heuristic remains: property identity is never inferred from matching financial inputs (closes R-1 / R-2)');
  ok(typeof R.rfTaxNote === 'undefined', 'K12 scope (Aaron, 2026-11-29 18:31): no tax-comparison line was added (R-4 transparency dropped)');
  const all = [deal(), h, b].map((s) => R.rfCarryOver(s));
  ok(all.every((c) => !['l-tax', 'l-ins', 'b-tax', 'b-ins'].some((id) => id in c.fields)), 'K16 an estimated tax or insurance is never written as a carried field (estimates stay estimates; Pending stays Pending)');
  const cb = R.rfCarryOver(b);
  ok(cb.fields['b-acqloan'] === 150000 && cb.assumed['b-acqloan'] === true && R.rfCarryOver(R.rfSetFinanced(b, 'brrrr', false)).fields['b-acqloan'] === ''
     && R.rfCarryOver(R.rfSetOverride(b, 'brrrr', 'acqPct', 70)).assumed['b-acqloan'] === false, 'K17 BRRRR carries the purchase loan (blank = all-cash), so a previous deal\'s loan never stays; a default loan is marked as one');
  ok(R.rfCarryOver(deal()).assumed['f-loan'] === true && R.rfCarryOver(R.rfSetOverride(deal(), 'flip', 'loanPct', 70)).assumed['f-loan'] === false && R.rfCarryOver(R.rfSetFinanced(deal(), 'flip', false)).assumed['f-loan'] === false,
     'K18 Flip: a loan from the default 75% is marked assumed; an entered loan percent is the investor\'s');
  const ch = R.rfCarryOver(h), c0 = R.rfCarryOver(R.rfSetField(R.rfSetField(h, 'repLow', 0), 'repHigh', 0)), c1 = R.rfCarryOver(R.rfSetField(h, 'repLow', null));
  ok(ch.pageNote === 'From Rapid Fire: your high repair estimate ($50,000) is in Repairs / make-ready below.' && c0.pageNote === '' && !/repair/.test(c0.note) && c0.fields['l-rehab'] === '' && /\(\$50,000\)/.test(c1.pageNote),
     'K19 Hold → LTR: repairs are never silently lost — they are carried, and the rental page says where (no line when repairs are $0)');
  const FL = await import('../docs/src/js/flip.js');
  const base = { used: { hold: 5, cc1: 2, cc2: 5, carry: 900, target: 40000, rate: 10, points: 3, loan: 150000, rep: 50000, self: false, financed: true }, raw: {}, defaults: {}, repSource: 'manual', cls: 'warm' };
  const li = (o) => FL.flipFirstLookModel({ ...base, ...o }).items.find((i) => i.key === 'loan');
  ok(li({ assumedLoan: true }).source === 'DealFit default' && li({}).source === 'Your entry' && li({ assumedLoan: true, prefilled: { 'f-loan': true } }).source === 'From your saved deal',
     'K20 Quick look: a carried default loan reads "DealFit default", never "Your entry"; a typed loan and a saved deal read as before');
  const fn = viewSrc.slice(viewSrc.indexOf('export function rfOpenFullAnalyzer'));
  // RE-PINNED 2026-12-14 (DF-RF-STR, Rapid Fire's Short-Term path; tests/rfstr): the write now also says whether a percent is written as entered.
  ok(fn.indexOf('if (_deps.clearDeal) _deps.clearDeal(c.type);') > 0 && fn.indexOf('if (_deps.clearDeal) _deps.clearDeal(c.type);') < fn.indexOf('put(el, v, !assumed, ')
     && /if \(assumed\) el\.dataset\.rfDefault = '1'; else delete el\.dataset\.rfDefault;/.test(fn) && /if \(!e \|\| e\.isTrusted\) delete el\.dataset\.rfDefault;/.test(viewSrc),
     'K21 every transfer starts a new draft (Clear & New Deal) before writing; a default loan loses its mark on a real keystroke');
  ok(!/saveDeal|updateDeal|deleteDeal|savePipeline|removeDeal|storage\.js|pipeline\.js|supabase/i.test(viewSrc) && /Saved deals are never changed\./.test(fn),
     'K21b the transfer never saves, updates or deletes a deal (no pipeline / storage access) and says so');
  ok(/<div class="modal-backdrop" id="modal-rf-replace">[\s\S]*?<h3 id="modal-rf-replace-title">Start a new analysis\?<\/h3>[\s\S]*?onclick="rfCancelReplace\(\)">Keep what's there<\/button>[\s\S]*?onclick="rfConfirmReplace\(\)">Start new analysis<\/button>/.test(html)
     && /  rfConfirmReplace,\r?\n  rfCancelReplace,/.test(mainSrc), 'K21c one confirmation sheet, Cancel first ("Keep what\'s there"), wired to window');
  const ltrView = html.slice(html.indexOf('id="rental-view-ltr"'), html.indexOf('id="ltr-slots"') + 400);
  ok(/<p class="rf-carried" id="rf-carried-ltr" role="status" hidden><\/p>/.test(ltrView) && /id="flip-slots"><\/div>\r?\n  <p class="rf-carried" id="rf-carried-flip" role="status" hidden><\/p>/.test(html)
     && /id="brrr-slots"><\/div>\r?\n    <p class="rf-carried" id="rf-carried-brrr" role="status" hidden><\/p>/.test(html) && /function clearNewDeal\(type\) \{\r?\n  rfForgetCarry\(type\);/.test(mainSrc),
     'K22 each analyzer has a hidden "from Rapid Fire" line; Clear & New Deal drops it');
  ok(/if \(!REVIEW_FIELDS\[type\]\) \{ endDealReview\(\); return \{ status: 'unsupported' \}; \}\r?\n  rfForgetCarry\(type\);/.test(mainSrc)
     && /export function rfForgetCarry\(type\) \{\n  hideNote\(type\);\n  if \(type in _lastCarry\) _lastCarry\[type\] = null;\n  const loan = LOAN_FIELD\[type\] && \$\(LOAN_FIELD\[type\]\);\n  if \(loan\) delete loan\.dataset\.rfDefault;/.test(viewSrc),
     'K23 a saved-deal review or Clear & New Deal ends Rapid Fire\'s hold: line hidden, no longer "Rapid Fire\'s deal", default-loan mark dropped (review L3/L4)');
  ok(/getMarket: \(\) => \{ const slot = _activeSlot < getUnlockedSlotCount\(\) && getMarketForSlot\(_activeSlot\) \? _activeSlot : 0; const id = getMarketForSlot\(slot\);/.test(mainSrc) && /clearDeal: \(type\) => clearNewDeal\(type\), openModal, closeModal,\r?\n  reviewing: \(type\) => \{ const rid = getReviewingDealId\(\); const d = rid != null \? getDeals\(\)\.find\(x => x\.id === rid\) : null; return d && d\.type === type \? \(d\.name \|\| 'this saved deal'\) : null; \} \}\);/.test(mainSrc),
     'K24 Rapid Fire\'s market is the analyzers\' market (unlocked, populated active slot, else slot 0 — review L1)');
  const z0 = R.rfCarryOver(R.rfSetField(R.rfSetField(b, 'repLow', 0), 'repHigh', 0));
  ok(/needs a rehab amount above \$0 to run/.test(z0.note) && /needs a rehab amount above \$0 to run/.test(z0.pageNote) && !/above \$0/.test(R.rfCarryOver(b).note), 'K25 a $0-repair BRRRR carry says the BRRRR analyzer needs rehab above $0 (review L2; brrr.js unchanged)'); }

console.log('— §I the screen module loads without a page —');
{ const V = await import('../docs/src/js/rapidFireView.js');
  let threw = false; try { V.initRapidFire({}); V.rfUiSetStrategy('hold'); V.rfUiSetBrrrr(true); } catch (e) { threw = e; }
  ok(!threw && R.rfPath(V.rapidFireState()) === 'brrrr', 'I1 importable and callable in Node (no top-level DOM)'); }

console.log('— §L the transfer rule, driven through the real view code on a small simulated page —');
{ // A minimal DOM: just enough elements for rapidFireView's transfer (no layout, no rendering).
  class FE {
    constructor(id, o = {}) { Object.assign(this, { id, tagName: 'INPUT', type: 'text', value: '', defaultValue: '', checked: false, hidden: false, textContent: '', dataset: {}, _h: {}, ...o }); }
    addEventListener(t, f) { (this._h[t] || (this._h[t] = [])).push(f); }
    dispatchEvent(e) { (this._h[e.type] || []).forEach((f) => f(e)); return true; }
    setAttribute() {} removeAttribute() {}
  }
  const els = {}, forms = {};
  const mk = (form, ids) => { forms[form] = ids.map((id) => (els[id] = new FE(id))); };
  mk('rental-view-ltr', ['l-addr', 'l-city', 'l-state', 'l-ptype', 'l-units', 'l-price', 'l-rent', 'l-tax', 'l-ins', 'l-hoa', 'ltr-deal-name', 'ltr-notes']);
  mk('page-flip', ['f-addr', 'f-city', 'f-state', 'f-ptype', 'f-units', 'sqft', 'f-ask', 'f-arv', 'f-rep', 'f-loan', 'flip-deal-name', 'flip-notes']);
  mk('rental-view-brrr', ['b-addr', 'b-city', 'b-state', 'b-ptype', 'b-units', 'b-price', 'b-rehab', 'b-arv', 'b-rent', 'b-acqloan', 'b-tax', 'b-ins', 'brrr-deal-name', 'brrr-notes']);
  // The forms' own HTML defaults (index.html): units 1 on the rental analyzers, blank on Fix & Flip; property type SFR / Not specified.
  const SEL = (dflt, ...rest) => ({ tagName: 'SELECT', value: dflt, options: [{ value: dflt, defaultSelected: true }, ...rest.map((v) => ({ value: v }))] });
  Object.assign(els['l-units'], { value: '1', defaultValue: '1' }); Object.assign(els['b-units'], { value: '1', defaultValue: '1' });
  Object.assign(els['l-ptype'], SEL('SFR', '2–4 Unit')); Object.assign(els['b-ptype'], SEL('SFR', '2–4 Unit')); Object.assign(els['f-ptype'], SEL('', 'SFR'));
  for (const id of ['rf-price', 'rf-rep-low', 'rf-rep-high', 'rf-arv', 'rf-rent', 'rf-carried-ltr', 'rf-carried-flip', 'rf-carried-brrr', 'rf-replace-text']) els[id] = new FE(id);
  for (const f of Object.keys(forms)) els[f] = { querySelectorAll: () => forms[f] };
  globalThis.document = { getElementById: (id) => els[id] || null, activeElement: null };
  const V = await import('../docs/src/js/rapidFireView.js');
  const log = { clear: 0, modal: [], pages: [] };
  let reviewing = null;
  // A simplified STAND-IN for main.js clearNewDeal, not a copy of it: it returns the controls listed in CLEAR below to
  // their HTML defaults — every control modeled on this small page except the LTR / BRRRR property type and f-loan
  // (main.js resets many more, and to its own values; RF-P1 H4 corrected this sentence). The property type is left
  // alone deliberately, as main.js does (§4A F2), so Rapid Fire's own fresh-draft step must reset it; f-loan is
  // rewritten by every Flip transfer itself. §M runs the REAL clearNewDeal over the full forms.
  const CLEAR = { ltr: ['l-addr', 'l-city', 'l-state', 'l-units', 'l-price', 'l-rent', 'l-tax', 'l-ins', 'l-hoa', 'ltr-deal-name', 'ltr-notes'],
                  flip: ['f-addr', 'f-city', 'f-state', 'f-ptype', 'f-units', 'sqft', 'f-ask', 'f-arv', 'f-rep', 'flip-deal-name', 'flip-notes'],
                  brrr: ['b-addr', 'b-city', 'b-state', 'b-units', 'b-price', 'b-rehab', 'b-arv', 'b-rent', 'b-acqloan', 'b-tax', 'b-ins', 'brrr-deal-name', 'brrr-notes'] };
  const dflt = (el) => el.tagName === 'SELECT' ? (el.options.find((o) => o.defaultSelected) || el.options[0]).value : el.defaultValue;
  const reset = (t) => { for (const id of CLEAR[t]) { els[id].value = dflt(els[id]); els[id].dataset = {}; } };
  const resetAll = (t) => { reset(t); const s = els[t[0] === 'l' ? 'l-ptype' : t[0] === 'b' ? 'b-ptype' : 'f-ptype']; s.value = dflt(s); s.dataset = {}; };   // a hand-started form
  V.initRapidFire({ showPage: (p) => log.pages.push(p), switchRentalView: () => {}, refreshMask: () => {},
    clearDeal: (t) => { log.clear++; reviewing = null; V.rfForgetCarry(t); reset(t); },   // the stand-in above: ends the review, resets the modeled controls (not the property type), saves nothing
    reviewing: () => reviewing, openModal: (id) => log.modal.push('open:' + id), closeModal: (id) => log.modal.push('close:' + id), getMarket: () => null });
  const type = (id, v) => { els[id].value = v; els[id].dispatchEvent(new Event('input')); };                   // a Rapid Fire field
  const user = (id, v) => { els[id].value = v; els[id].dataset.userEdited = '1'; };                             // the investor typing in the analyzer
  V.rfUiSetStrategy('hold'); V.rfUiSetBrrrr(false);
  type('rf-price', '200,000'); type('rf-rep-low', '30,000'); type('rf-rep-high', '50,000'); type('rf-rent', '2,000');
  let r = V.rfOpenFullAnalyzer();
  ok(r.status === 'opened' && log.clear === 1 && els['l-price'].value === '200,000' && els['l-rent'].value === '2,000' && els['l-tax'].value === '' && log.modal.length === 0,
     'L1 the first transfer into a blank analyzer starts a new draft with no question; tax and insurance stay blank (Pending)');
  ok(els['rf-carried-ltr'].textContent === 'From Rapid Fire: your high repair estimate ($50,000) is in Repairs / make-ready below.' && !els['rf-carried-ltr'].hidden,
     'L1b the rental page says where the repair figure went (re-pinned 2026-12-21, RF-10)');
  r = V.rfOpenFullAnalyzer();
  ok(r.status === 'opened' && log.clear === 2 && els['l-price'].value === '200,000' && log.modal.length === 0 && !/status: 'unchanged'/.test(viewSrc),
     'L2 an identical repeat ALSO starts a fresh analysis (no "same deal" shortcut); the analyzer as Rapid Fire left it holds nothing of the investor\'s, so no question');
  type('rf-price', '190,000'); r = V.rfOpenFullAnalyzer();
  ok(r.status === 'opened' && log.clear === 3 && els['l-price'].value === '190,000' && log.modal.length === 0, 'L3 a single-input change into an untouched destination starts a new draft, no question (no identity inferred)');
  user('l-tax', '4,000'); user('l-addr', '12 Oak St');
  r = V.rfOpenFullAnalyzer();
  ok(r.status === 'confirm' && log.clear === 3 && els['l-tax'].value === '4,000' && els['l-addr'].value === '12 Oak St' && log.modal.at(-1) === 'open:modal-rf-replace'
     && /The Long-Term Rental analyzer holds details you entered\. Starting a new analysis there replaces them; anything you haven’t saved will be lost\. Saved deals are never changed\./.test(els['rf-replace-text'].textContent),
     'L4 the SAME Rapid Fire numbers after the investor typed in the analyzer: it asks first and changes nothing yet (identical inputs never mean the same property)');
  r = V.rfCancelReplace();
  ok(r.status === 'cancelled' && els['l-tax'].value === '4,000' && els['l-addr'].value === '12 Oak St' && log.clear === 3 && log.modal.at(-1) === 'close:modal-rf-replace', 'L5 Cancel keeps everything');
  V.rfOpenFullAnalyzer(); r = V.rfConfirmReplace();
  ok(r.status === 'opened' && log.clear === 4 && els['l-tax'].value === '' && els['l-addr'].value === '' && els['l-price'].value === '190,000', 'L6 Start new analysis: a new draft; the previous tax and address are gone');
  type('rf-rent', '2,100'); user('l-hoa', '1,200'); r = V.rfOpenFullAnalyzer();
  ok(r.status === 'confirm', 'L7 a single-input change after the investor edited the analyzer asks first (never a silent keep or wipe)');
  V.rfCancelReplace();
  // A deal typed by hand (not from Rapid Fire) with IDENTICAL price and rent — a different property.
  V.rfForgetCarry('ltr'); resetAll('ltr');
  user('l-price', '190,000'); user('l-rent', '2,100'); user('l-addr', '77 Elm St');
  r = V.rfOpenFullAnalyzer();
  ok(r.status === 'confirm' && els['l-addr'].value === '77 Elm St', 'L8 identical financial inputs, different property: never treated as the same deal — it asks before replacing');
  V.rfConfirmReplace();
  ok(els['l-addr'].value === '' && els['l-price'].value === '190,000', 'L8b after confirming, the other property\'s address is gone');
  // A pending saved-deal review in that analyzer — even an analyzer exactly as Rapid Fire left it asks first.
  reviewing = '412 Oak St'; r = V.rfOpenFullAnalyzer();
  ok(r.status === 'confirm' && r.reviewing && /This ends your review of “412 Oak St” in Long-Term Rental without changing the saved deal\./.test(els['rf-replace-text'].textContent), 'L9 a pending saved-deal review: it asks, naming the deal and saying it is not changed');
  V.rfCancelReplace();
  ok(reviewing === '412 Oak St' && log.clear === 5, 'L10 Cancel leaves the review running');
  V.rfOpenFullAnalyzer(); V.rfConfirmReplace();
  ok(reviewing === null && log.clear === 6, 'L11 confirming ends the review through Clear & New Deal (the saved record is untouched; nothing saves)');
  // Flip: an address typed before opening Rapid Fire is user content — asked, not silently cleared.
  V.rfUiSetStrategy('flip'); type('rf-arv', '320,000'); user('f-addr', '9 New Ave');
  r = V.rfOpenFullAnalyzer();
  ok(r.status === 'confirm' && /The Fix & Flip analyzer holds details you entered/.test(els['rf-replace-text'].textContent) && els['f-addr'].value === '9 New Ave', 'L12 Flip asks before replacing what the investor typed there');
  V.rfConfirmReplace();
  ok(els['f-ask'].value === '190,000' && els['f-loan'].value === '142,500' && els['f-loan'].dataset.rfDefault === '1' && !els['f-loan'].dataset.userEdited, 'L13 Flip carries the default loan marked as a DealFit default');
  // ── F-1 (Dan, final F-1 correction): property details typed in an analyzer are protected even though the app
  // gives them no "user-edited" mark. Typed exactly as the browser leaves them: no flag on the address, the
  // parser's auto-fill mark on City / State.
  const auto = (id, v) => { els[id].value = v; els[id].dataset = { autoFilled: '1' }; };
  const plain = (id, v) => { els[id].value = v; els[id].dataset = {}; };
  V.rfForgetCarry('flip'); reset('flip');                                   // a Fix & Flip form the investor started by hand
  plain('f-addr', '9 New Ave, Charlotte NC'); auto('f-city', 'Charlotte'); auto('f-state', 'NC');
  let n = log.clear; r = V.rfOpenFullAnalyzer();
  ok(r.status === 'confirm' && log.clear === n && /^The Fix & Flip analyzer holds details you entered\. /.test(els['rf-replace-text'].textContent),
     'L14 F-1: an address typed alone (no flag; City / State auto-filled) asks before a transfer replaces it');
  V.rfCancelReplace();
  ok(els['f-addr'].value === '9 New Ave, Charlotte NC' && els['f-city'].value === 'Charlotte' && els['f-state'].value === 'NC' && els['f-city'].dataset.autoFilled === '1' && log.clear === n,
     'L15 Cancel preserves the address and its City / State exactly');
  V.rfOpenFullAnalyzer(); r = V.rfConfirmReplace();
  ok(r.status === 'opened' && log.clear === n + 1 && els['f-addr'].value === '' && els['f-city'].value === '' && els['f-state'].value === '' && els['f-ask'].value === '190,000',
     'L16 Start new analysis clears the previous analysis, address included');
  V.rfForgetCarry('flip'); reset('flip'); plain('sqft', '1400');
  ok(V.rfOpenFullAnalyzer().status === 'confirm', 'L17 Fix & Flip square footage typed by hand is protected too'); V.rfCancelReplace();
  V.rfForgetCarry('flip'); reset('flip'); plain('f-units', '2');
  ok(V.rfOpenFullAnalyzer().status === 'confirm', 'L17b Fix & Flip units typed by hand are protected'); V.rfCancelReplace();
  V.rfForgetCarry('flip'); reset('flip'); els['f-ptype'].value = 'SFR';
  ok(V.rfOpenFullAnalyzer().status === 'confirm', 'L17c a Fix & Flip property type chosen by hand is protected'); V.rfCancelReplace();
  // BRRRR: untouched defaults never ask; each detail the investor set does.
  V.rfUiSetStrategy('hold'); V.rfUiSetBrrrr(true); type('rf-arv', '320,000');
  V.rfForgetCarry('brrr'); resetAll('brrr');
  n = log.clear; r = V.rfOpenFullAnalyzer();
  ok(r.status === 'opened' && log.clear === n + 1 && els['b-price'].value === '190,000' && log.modal.at(-1) !== 'open:modal-rf-replace',
     'L18 untouched defaults (units 1, type SFR, blank address) never ask: the first BRRRR transfer opens straight away');
  V.rfForgetCarry('brrr'); resetAll('brrr'); auto('b-city', 'Indianapolis'); auto('b-state', 'IN');
  ok(V.rfOpenFullAnalyzer().status === 'opened', 'L18b an auto-filled City / State alone is not the investor\'s detail: no question');
  const ask = (setup, label) => { V.rfForgetCarry('brrr'); resetAll('brrr'); setup(); const st = V.rfOpenFullAnalyzer().status; V.rfCancelReplace(); return ok(st === 'confirm', label); };
  ask(() => plain('b-addr', '77 Birch St'), 'L19 BRRRR: an address typed alone asks');
  ask(() => { els['b-city'].value = 'Carmel'; els['b-city'].dataset = { userEdited: '1' }; }, 'L19b BRRRR: a City typed by hand asks');
  ask(() => plain('b-state', 'IN'), 'L19c BRRRR: a State that is not the parser\'s auto-fill asks');
  ask(() => plain('b-units', '3'), 'L19d BRRRR: units changed from the default 1 ask');
  ask(() => { els['b-ptype'].value = '2–4 Unit'; }, 'L19e BRRRR: a property type changed from the default SFR asks');
  V.rfForgetCarry('brrr'); resetAll('brrr'); plain('b-units', '3'); plain('b-addr', '77 Birch St'); els['b-ptype'].value = '2–4 Unit';
  V.rfOpenFullAnalyzer(); V.rfCancelReplace();
  ok(els['b-units'].value === '3' && els['b-addr'].value === '77 Birch St' && els['b-ptype'].value === '2–4 Unit', 'L19f Cancel keeps the BRRRR details, property type included');
  V.rfOpenFullAnalyzer(); V.rfConfirmReplace();
  ok(els['b-units'].value === '1' && els['b-addr'].value === '' && els['b-ptype'].value === 'SFR' && els['b-price'].value === '190,000', 'L19g confirming starts BRRRR fresh: details back to their defaults — the property type by Rapid Fire’s own reset (§4A F2; the simulated Clear & New Deal leaves it, as main.js does)');
  // Long-Term Rental: the same rule.
  V.rfUiSetBrrrr(false); V.rfForgetCarry('ltr'); resetAll('ltr');
  ok(V.rfOpenFullAnalyzer().status === 'opened', 'L20 Long-Term Rental with untouched defaults: no question');
  V.rfForgetCarry('ltr'); resetAll('ltr'); plain('l-addr', '5 Pine St');
  ok(V.rfOpenFullAnalyzer().status === 'confirm', 'L20b Long-Term Rental: an address typed alone asks'); V.rfCancelReplace();
  ok(els['l-addr'].value === '5 Pine St', 'L20c Cancel keeps it');
  V.rfForgetCarry('ltr'); resetAll('ltr'); plain('l-units', '2');
  ok(V.rfOpenFullAnalyzer().status === 'confirm', 'L20d Long-Term Rental: units changed from 1 ask'); V.rfCancelReplace();
  ok(/const DETAILS = \{\n  flip: \['f-addr', 'f-city', 'f-state', 'f-ptype', 'f-units', 'sqft'\],\n  ltr:  \['l-addr', 'l-city', 'l-state', 'l-ptype', 'l-units'\],\n  brrr: \['b-addr', 'b-city', 'b-state', 'b-ptype', 'b-units'\],/.test(viewSrc)
     && /if \(\/-\(city\|state\)\$\/\.test\(el\.id\)\) return !\(el\.dataset && el\.dataset\.autoFilled\);/.test(viewSrc),
     'L21 the property details judged by value are pinned for all three analyzers; an auto-filled City / State never counts');
  delete globalThis.document; }

console.log('— §M §4A corrective (F1 / F2): every deal control, through the REAL main.js Clear & New Deal —');
{ // The three analyzer forms built from index.html (every input / select / textarea with its HTML default),
  // events that reach the form like a browser's (capture on the form, then the field), and the REAL
  // clearNewDeal + resetAnalyzerProtection + REVIEW_FIELDS / SELF_ID from main.js and the real resetFlip /
  // resetLtr / resetBrrr. Nothing here assumes the reset's outcome: the fresh-draft values are measured.
  const html = rd('docs/index.html');
  const mainJs = rd('docs/src/js/main.js');
  const block = (src, start) => { const a = src.indexOf(start); if (a < 0) throw new Error('missing ' + start); let d = 0;
    for (let i = src.indexOf('{', a); i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}' && --d === 0) return src.slice(a, i + 1); } };
  const sect = (id) => { const a = html.indexOf('id="' + id + '"'); const s = html.lastIndexOf('<', a); const re = /<(\/?)div\b[^>]*>/g; re.lastIndex = s; let m, d = 0;
    while ((m = re.exec(html))) { if (m[1]) d--; else d++; if (d === 0) return html.slice(s, re.lastIndex); } };
  const els = {}, roots = {};
  class ME {
    constructor(id, o = {}) { Object.assign(this, { id, tagName: 'DIV', type: '', value: '', defaultValue: '', checked: false, defaultChecked: false, hidden: false,
      textContent: '', innerHTML: '', style: {}, dataset: {}, classList: { add() {}, remove() {}, contains() { return false; } }, _h: {}, _root: null, ...o }); }
    // RF-P1 H2: a form root's non-capture listener runs in the BUBBLE phase, after the control's own handler, as in a
    // browser (capture on the form → the control → bubble on the form). Capture listeners are unchanged.
    addEventListener(t, f, cap) { const L = this._isRoot && !cap ? (this._hb || (this._hb = {})) : this._h; (L[t] || (L[t] = [])).push(f); }
    dispatchEvent(e) { const ev = { type: e.type, isTrusted: !!e.isTrusted, target: e.target || this };
      if (this._root) (this._root._h[ev.type] || []).forEach((f) => f(ev)); (this._h[ev.type] || []).forEach((f) => f(ev));
      for (let p = this.parentNode; p && p !== this._root; p = p.parentNode) (p._h[ev.type] || []).forEach((f) => f(ev));   // e.g. a label inside the button
      if (this._root && this._root._hb) (this._root._hb[ev.type] || []).forEach((f) => f(ev)); return true; }
    setAttribute() {} removeAttribute() {} querySelectorAll() { return []; } querySelector() { return null; }
  }
  const FORMS = { flip: 'page-flip', ltr: 'rental-view-ltr', brrr: 'rental-view-brrr' };
  for (const [type, fid] of Object.entries(FORMS)) {
    const root = (els[fid] = new ME(fid, { _isRoot: true })); const ctls = [];
    root.querySelectorAll = () => ctls;
    const t = sect(fid);
    for (const m of t.matchAll(/<(input|textarea)\b([^>]*)>|<(select)\b([^>]*)>([\s\S]*?)<\/select>/g)) {
      const a = m[2] ?? m[4]; const id = (a.match(/\bid="([^"]+)"/) || [])[1]; if (!id) continue;
      const tag = (m[1] || m[3]).toUpperCase(); m[3] = m[5]; const typ = tag === 'INPUT' ? ((a.match(/\btype="([^"]+)"/) || [])[1] || 'text') : tag.toLowerCase();
      const e = new ME(id, { tagName: tag, type: typ, _root: root });
      if (tag === 'SELECT') {
        e.options = [...(m[3] || '').matchAll(/<option\b([^>]*)>([^<]*)<\/option>/g)].map((o) => ({ value: (o[1].match(/\bvalue="([^"]*)"/) || [])[1] ?? o[2], defaultSelected: /\bselected\b/.test(o[1]) }));
        e.value = (e.options.find((o) => o.defaultSelected) || e.options[0] || { value: '' }).value;
      } else if (typ === 'checkbox') { e.defaultChecked = e.checked = /\bchecked\b/.test(a); }
      else { e.defaultValue = e.value = (a.match(/\bvalue="([^"]*)"/) || [])[1] ?? ''; }
      els[id] = e; ctls.push(e); roots[type] = ctls;
    }
  }
  const getEl = (id) => els[id] || (els[id] = new ME(id));          // everything else (results, buttons, notes) is a plain stand-in
  globalThis.document = { getElementById: getEl, activeElement: null, querySelectorAll: () => [] };
  const V = await import('../docs/src/js/rapidFireView.js');
  const { resetFlip } = await import('../docs/src/js/flip.js');
  const { resetLtr } = await import('../docs/src/js/ltr.js');
  const { resetBrrr } = await import('../docs/src/js/brrr.js');
  const { propertyBand } = await import('../docs/src/js/finance.js');
  const { parseNumOpt } = await import('../docs/src/js/format.js');
  // A market preset, as renderMarketSlots applies one: written in code (no event), only where the investor has not typed.
  const PRESET = { ltr: { 'l-tax': '1,660', 'l-vac': '6' }, brrr: { 'b-tax': '2,100', 'b-arv': '427,000' }, flip: { 'f-target': '35,000' } };
  const slotType = { 'flip-slots': 'flip', 'ltr-slots': 'ltr', 'brrr-slots': 'brrr' };
  const renderMarketSlots = (slot) => { for (const [id, v] of Object.entries(PRESET[slotType[slot]] || {})) if (!els[id].dataset.userEdited) els[id].value = v; };
  const noop = () => {};
  const realSrc = block(mainJs, 'const REVIEW_FIELDS = {') + ';\n' + mainJs.match(/const SELF_ID\s+=[^\n]+/)[0] + '\n'
    + block(mainJs, 'function resetAnalyzerProtection(type) {') + '\n' + block(mainJs, 'function clearNewDeal(type) {') + '\nreturn clearNewDeal;';
  const deps = { rfForgetCarry: V.rfForgetCarry, analyzerOwner: {}, releaseReviewProtection: noop, clearStaleWatch: noop, getReviewingDealId: () => null, getDeals: () => [],
    cancelDealReview: noop, resetFlip, resetLtr, resetBrrr, resetRental: noop, renderMarketSlots, calcRepair: noop, updateCarryTotal: noop, refreshFlipSummaries: noop,
    updateSelfManage: noop, clearBlockingMarks: noop, refreshMask: noop, propertyBand, parseNumOpt, document: globalThis.document };
  const clearNewDeal = new Function(...Object.keys(deps), realSrc)(...Object.values(deps));
  let clears = 0, modal = [];
  V.initRapidFire({ showPage: noop, switchRentalView: noop, refreshMask: noop, clearDeal: (t) => { clears++; clearNewDeal(t); }, reviewing: () => null,
    openModal: (id) => modal.push('open:' + id), closeModal: (id) => modal.push('close:' + id), getMarket: () => null });
  ok(typeof clearNewDeal === 'function' && /function clearNewDeal\(type\) \{\n  rfForgetCarry\(type\);/.test(realSrc), 'M0 the transfer here runs main.js’s own clearNewDeal (source executed, not re-typed)');
  const rf = (id, v) => { getEl(id).value = v; getEl(id).dispatchEvent(new Event('input')); };
  const val = (e) => (e.type === 'checkbox' ? (e.checked ? 'on' : 'off') : e.value);
  const state = (t) => Object.fromEntries(roots[t].map((e) => [e.id, val(e)]));
  // The investor's own action on one control: a real (trusted) input, then change, as a browser fires them.
  const act = (e, v) => { if (e.type === 'checkbox') e.checked = !e.checked; else e.value = v; e.dispatchEvent({ type: 'input', isTrusted: true }); e.dispatchEvent({ type: 'change', isTrusted: true }); };
  const otherValue = (e) => {
    if (e.tagName === 'SELECT') return e.options.map((o) => o.value).find((x) => x !== e.value);
    if (/-(addr)$/.test(e.id)) return '19 Test Ln';
    if (/-(city)$/.test(e.id)) return 'Testville';
    if (/-(state)$/.test(e.id)) return 'TX';
    if (/-(deal-name|notes)$/.test(e.id)) return 'my note';
    return e.value === '7' ? '8' : '7';
  };
  const setup = { flip: () => { V.rfUiSetStrategy('flip'); }, ltr: () => { V.rfUiSetStrategy('hold'); V.rfUiSetBrrrr(false); }, brrr: () => { V.rfUiSetStrategy('hold'); V.rfUiSetBrrrr(true); } };
  rf('rf-price', '200,000'); rf('rf-rep-low', '30,000'); rf('rf-rep-high', '50,000'); rf('rf-arv', '320,000'); rf('rf-rent', '2,000');
  const DAN = { ltr: ['l-rate', 'l-amort', 'l-points', 'l-cc', 'l-target', 'l-self-manage-toggle'],
    brrr: ['b-contingency', 'b-cc', 'b-hold', 'b-acqrate', 'b-acqpoints', 'b-refiltv', 'b-refirate', 'b-refiamort', 'b-reficost', 'b-season', 'b-targetdscr', 'b-self-manage-toggle'],
    flip: ['self-reno'] };
  for (const t of ['ltr', 'brrr', 'flip']) {
    setup[t]();
    // A hand-started form at its HTML defaults: untouched defaults are frictionless.
    let n = clears; modal = [];
    let r = V.rfOpenFullAnalyzer();
    ok(r.status === 'opened' && clears === n + 1 && modal.length === 0, 'M1 ' + t + ': untouched HTML defaults open straight away (no question)');
    const fresh = state(t);
    r = V.rfOpenFullAnalyzer();
    ok(r.status === 'opened' && modal.length === 0 && JSON.stringify(state(t)) === JSON.stringify(fresh), 'M2 ' + t + ': an untouched repeat transfer opens straight away and lands on the same fresh draft');
    ok(roots[t].length >= (t === 'brrr' ? 33 : t === 'ltr' ? 24 : 20), 'M3 ' + t + ': every deal control of the form is in play (' + roots[t].length + ')');
    // Every control, one at a time, from BOTH starting points: a form the investor began with Clear & New Deal
    // (no Rapid Fire carry), and the analyzer as a previous Rapid Fire transfer left it. Each edit asks; Cancel
    // keeps the whole draft; confirming lands on exactly the fresh draft.
    const START = { hand: () => clearNewDeal(t), transfer: () => { if (V.rfOpenFullAnalyzer().status === 'confirm') V.rfConfirmReplace(); } };
    for (const [mode, start] of Object.entries(START)) {
      const bad = { ask: [], keep: [], fresh: [] };
      for (const e of roots[t]) {
        start();
        act(e, otherValue(e));
        const before = state(t);
        modal = []; n = clears;
        r = V.rfOpenFullAnalyzer();
        if (!(r.status === 'confirm' && clears === n && modal[0] === 'open:modal-rf-replace')) bad.ask.push(e.id);
        V.rfCancelReplace();
        if (JSON.stringify(state(t)) !== JSON.stringify(before)) bad.keep.push(e.id);
        V.rfOpenFullAnalyzer(); V.rfConfirmReplace();
        if (JSON.stringify(state(t)) !== JSON.stringify(fresh)) bad.fresh.push(e.id + ':' + Object.keys(fresh).filter((k) => state(t)[k] !== fresh[k]).join('/'));
      }
      ok(bad.ask.length === 0, 'M4 ' + t + ' (' + mode + '): EVERY control the investor changes (text, number, select, checkbox, name, notes) asks before a transfer replaces it (' + bad.ask.join(', ') + ')');
      ok(bad.keep.length === 0, 'M5 ' + t + ' (' + mode + '): Cancel keeps the complete draft after each edit (' + bad.keep.join(', ') + ')');
      ok(bad.fresh.length === 0, 'M6 ' + t + ' (' + mode + '): confirming lands on exactly the fresh draft — no control carries the previous deal (' + bad.fresh.join(', ') + ')');
      // Dan's named fields, each its own result.
      for (const id of DAN[t]) {
        const e = els[id]; start(); act(e, otherValue(e)); const kept = val(e);
        r = V.rfOpenFullAnalyzer(); const asked = r.status === 'confirm'; V.rfCancelReplace(); const keptOk = val(e) === kept;
        V.rfOpenFullAnalyzer(); V.rfConfirmReplace();
        ok(asked && keptOk && val(e) === fresh[id], 'M7 ' + t + ' ' + id + ' (' + mode + '): an isolated edit asks, Cancel keeps it (' + kept + '), confirming restores ' + fresh[id]);
      }
    }
  }
  // Edge cases, Long-Term Rental, from both starting points.
  setup.ltr();
  const startFresh = () => { if (V.rfOpenFullAnalyzer().status === 'confirm') V.rfConfirmReplace(); };   // a fresh draft, whatever the form held
  for (const [mode, start] of [['hand', () => { startFresh(); clearNewDeal('ltr'); }], ['transfer', startFresh]]) {
    const edge = (fn) => { start(); fn(); const r = V.rfOpenFullAnalyzer(); const st = r.status; if (st === 'confirm') V.rfCancelReplace(); return st; };
    const m = ' (' + mode + ')';
    ok(edge(() => act(els['l-util'], '0')) === 'confirm', 'M8 an explicit zero typed over the default 0 is the investor’s and asks' + m);
    ok(edge(() => act(els['l-rate'], '')) === 'confirm' && els['l-rate'].value === '', 'M9 an intentional blank (rate cleared) asks, and Cancel keeps it blank' + m);
    ok(edge(() => act(els['l-tax'], '4,200')) === 'confirm' && els['l-tax'].value === '4,200', 'M10 a preset-driven field (tax) the investor edits asks — never excluded for being preset-driven' + m);
    ok(edge(() => { els['l-vac'].value = '9'; }) === 'opened', 'M11 a value written in code (a market preset) with no investor action is not the investor’s: no question' + m);
    ok(edge(() => { els['l-rent'].value = '2,500'; els['l-rent'].dispatchEvent({ type: 'input', isTrusted: false }); }) === 'opened', 'M12 an untrusted (code-dispatched) input event never counts as the investor’s' + m);
    ok(edge(() => { els['l-city'].value = 'Charlotte'; els['l-city'].dataset.autoFilled = '1'; els['l-state'].value = 'NC'; els['l-state'].dataset.autoFilled = '1'; }) === 'opened',
       'M13 the address parser’s City / State auto-fill alone does not ask' + m);
    ok(edge(() => { act(els['l-self-manage-toggle']); act(els['l-self-manage-toggle']); }) === 'confirm', 'M14 a checkbox tapped on and off again still counts as the investor’s action (asks; never a silent wipe)' + m);
  }
  // F2: property type, both rental analyzers, through the real reset.
  for (const [t, id] of [['ltr', 'l-ptype'], ['brrr', 'b-ptype']]) {
    setup[t](); startFresh(); const def = els[id].value;
    act(els[id], 'Townhome');
    let r = V.rfOpenFullAnalyzer(); V.rfCancelReplace();
    ok(r.status === 'confirm' && els[id].value === 'Townhome', 'M15 ' + id + ': choosing Townhome asks, and Cancel keeps Townhome');
    V.rfOpenFullAnalyzer(); V.rfConfirmReplace();
    ok(els[id].value === def && def === 'SFR', 'M16 ' + id + ': a confirmed transfer returns it to its HTML default SFR (real clearNewDeal leaves it; Rapid Fire’s fresh draft resets it)');
  }
  // Ordinary Clear & New Deal is unchanged: it still leaves the rental property type alone (baseline behavior).
  act(els['l-ptype'], 'Condo'); clearNewDeal('ltr');
  ok(els['l-ptype'].value === 'Condo' && !/l-ptype/.test(block(mainJs, 'function clearNewDeal(type) {')), 'M17 Clear & New Deal itself is not changed (the reset lives only in Rapid Fire’s transfer)');
  ok(/root\.addEventListener\('input', markInvestor, true\);\n    root\.addEventListener\('change', markInvestor, true\);/.test(viewSrc.replace(/\r\n/g, '\n'))
     && /if \(!e\.isTrusted \|\| !t \|\| !t\.id/.test(viewSrc) && /freshSelects\(c\.type\);/.test(viewSrc)
     && /el\.dataset\.rfInvestor \|\| \(el\.dataset\.userEdited && !el\.dataset\.rfCarried\)/.test(viewSrc),
     'M18 the mechanism is pinned: trusted input / change on each analyzer form marks the control; the transfer resets selects after Clear & New Deal');

  // ── §4A investor-action protection (Dan, 2026-11-30): a button the investor taps to adopt a DealFit suggestion
  // writes its deal field in code (no input event). It must count exactly like typing that value.
  console.log('— §M (actions) investor-initiated programmatic field changes, every analyzer —');
  const RFA = V.RF_FIELD_ACTIONS || {};
  // The action-to-field audit: EVERY clickable control inside each analyzer form in index.html (a button, a link,
  // a role="button" row, an onclick or an id-less checkbox), keyed by its id or else its onclick, and what it
  // does to deal fields. "FIELD <id>" = writes that deal field in code. A control added later without a line here fails M19.
  const AUDIT = {
    flip: { '#fg-adopt': 'FIELD f-target', '#use-est-btn': 'FIELD f-rep', '#rep-undo': 'FIELD f-rep',   // audit 2026-12-10: Undo restores the replaced repair figure
      '#f-hold-items-toggle': 'disclosure (shows the itemized holding-cost inputs; writes no field)',   // C2 2026-12-10
      'chooseFinMethod(this.value)': 'funding method (DF-UX UX-04): shows that method\'s boxes; it only CLEARS the other method\'s loan boxes (kept in memory), and switching back restores only the investor\'s own earlier entry, never a DealFit figure (DF-UX I4 wording, 2026-12-14)',
      '#flip-glossary-toggle': 'disclosure (what the result figures mean; writes no field)',   // C2 2026-12-10
      'toggleGuideMode(this.checked)': 'display preference (Guide mode help text)', 'openRapidFire()': 'navigation (opens Rapid Fire)',
      'analyzeFlip()': 'ordinary analysis', '#flip-stale-update': 'ordinary analysis (DF-UX UX-05: "Update results" in the stale notice)', "setRepairTier('light',this)": 'estimator display preference (scope card)',
      "setRepairTier('mid',this)": 'estimator display preference (scope card)', "setRepairTier('full',this)": 'estimator display preference (scope card)',
      '#fv-whatif': 'opens the read-only offer scenario sheet', '#fl-open': 'disclosure (opens the full analysis)', '#flip-save-btn': 'saves the deal',
      "clearNewDeal('flip')": 'Clear & New Deal (unchanged)', '#guc-entry-link': 'navigation (external link)' },
    ltr: { 'analyzeLtr()': 'ordinary analysis', '#lv-whatif': 'opens the read-only offer scenario sheet', '#ltr-save-btn': 'saves the deal',
      "clearNewDeal('ltr')": 'Clear & New Deal (unchanged)' },
    brrr: { 'analyzeBrrr()': 'ordinary analysis', '#brrr-save-btn': 'saves the deal', "clearNewDeal('brrr')": 'Clear & New Deal (unchanged)' },
  };
  { const miss = [];
    for (const [t, fid] of Object.entries(FORMS)) {
      const seen = new Set();
      for (const m of sect(fid).matchAll(/<(button|a|div|span|label|input)\b([^>]*)>/g)) {
        const a = m[2];
        if (!(m[1] === 'button' || m[1] === 'a' || /role="button"/.test(a) || /\bonclick=/.test(a) || (m[1] === 'input' && !/\bid="/.test(a)))) continue;
        const id = (a.match(/\bid="([^"]+)"/) || [])[1]; const oc = (a.match(/\bon(?:click|change)="([^"]+)"/) || [])[1];
        const key = id ? '#' + id : oc || '(unlabeled ' + m[1] + ')'; seen.add(key);
        if (!(key in AUDIT[t])) miss.push(t + ' ' + key + ' (not in the audit)');
      }
      for (const k of Object.keys(AUDIT[t])) if (!seen.has(k)) miss.push(t + ' ' + k + ' (in the audit, not in the form)');
      const fieldActs = Object.entries(AUDIT[t]).filter(([, v]) => v.startsWith('FIELD ')).map(([k, v]) => [k.slice(1), v.slice(6)]);
      if (JSON.stringify(Object.entries(RFA[t] || {}).sort()) !== JSON.stringify(fieldActs.sort())) miss.push(t + ': RF_FIELD_ACTIONS ≠ the audited field-writing actions');
      for (const [, f] of fieldActs) if (!roots[t].some((e) => e.id === f)) miss.push(t + ' ' + f + ' is not a control of the form');
    }
    ok(miss.length === 0, 'M19 action-to-field audit: every clickable control in all three analyzers is classified, and exactly the field-writing ones (Fix & Flip “Use DealFit midpoint” → Min Profit Target, “Use midpoint estimate” → Repair Costs) are protected (' + miss.join('; ') + ')'); }

  const { useRepairEstimate, undoRepairEstimate } = await import('../docs/src/js/repair.js');
  const flipRoot = els['page-flip'];
  // The two actions, each wired as the app wires it: flip.js already registered the real adoptDealFitTarget on
  // #fg-adopt at import (it only writes after an analysis produced guidance, so the stand-in below performs its
  // exact writes: t.value = midpoint, no event, and — RF-P1 H2 — its success signal dfAdopted); #use-est-btn runs
  // the REAL repair.js useRepairEstimate (its success signal is the autoFilled mark it writes). `guide` = the
  // guidance exists (adoptDealFitTarget returns without writing when it does not).
  let guide = true;
  const ACTS = [
    { id: 'fg-adopt', field: 'f-target', name: '“Use DealFit midpoint”', run: () => { if (!guide) return; els['f-target'].value = '52,500'; els['f-target'].dataset.dfAdopted = '1'; } },
    { id: 'use-est-btn', field: 'f-rep', name: '“Use midpoint estimate”', run: useRepairEstimate, prep: () => { els['sqft'].value = '1400'; } },
    // C1 (2026-12-10): Undo after a midpoint replaced the investor's own figure restores it — an investor field write.
    { id: 'rep-undo', field: 'f-rep', name: '“Undo” (repair estimate)', run: undoRepairEstimate,
      // 5059abf §4A N4: the investor's typing leaves the trusted-input mark (rfInvestor) a real keystroke sets; Undo restores it.
      prep: () => { els['sqft'].value = '1400'; els['f-rep'].value = '40,000'; els['f-rep'].dataset.userEdited = '1'; els['f-rep'].dataset.rfInvestor = '1'; useRepairEstimate(); delete els['f-rep'].dataset.rfInvestor; } },
  ];
  for (const a of ACTS) { const b = getEl(a.id); Object.assign(b, { tagName: 'BUTTON', type: 'button', _root: flipRoot }); b.addEventListener('click', a.run); }
  // A touch tap, a mouse click and Enter / Space on a <button> all reach the page as one trusted 'click'.
  const tap = (el, trusted = true) => el.dispatchEvent({ type: 'click', isTrusted: trusted });
  setup.flip(); startFresh(); const freshFlip = state('flip');
  const FLIP_START = [['hand', () => { startFresh(); clearNewDeal('flip'); }], ['transfer', startFresh]];
  for (const a of ACTS) for (const [mode, start] of FLIP_START) {
    start(); if (a.prep) a.prep();
    const was = els[a.field].value;
    tap(getEl(a.id));
    const adopted = els[a.field].value;
    modal = []; const n = clears;
    const r = V.rfOpenFullAnalyzer();
    ok(adopted !== was && r.status === 'confirm' && clears === n && modal[0] === 'open:modal-rf-replace',
       'M20 ' + a.name + ' (' + mode + '): the investor’s tap writes ' + a.field + ' (' + was + ' → ' + adopted + ') and a transfer then asks before replacing it');
    V.rfCancelReplace();
    ok(els[a.field].value === adopted && els[a.field].dataset.rfInvestor === '1' && clears === n,
       'M21 ' + a.name + ' (' + mode + '): Cancel keeps the adopted value (' + adopted + '), still recorded as the investor’s');
    V.rfOpenFullAnalyzer(); V.rfConfirmReplace();
    ok(JSON.stringify(state('flip')) === JSON.stringify(freshFlip) && !els[a.field].dataset.rfInvestor,
       'M22 ' + a.name + ' (' + mode + '): confirming starts exactly the fresh draft (' + a.field + ' ' + els[a.field].value + ')');
    modal = []; const again = V.rfOpenFullAnalyzer();
    ok(again.status === 'opened' && modal.length === 0, 'M22b ' + a.name + ' (' + mode + '): the untouched repeat transfer after it opens straight away');
  }
  { // A tap on the text inside the button is the same action (the listener is delegated, from the form).
    startFresh(); const lbl = new ME('', { tagName: 'SPAN', _root: flipRoot, parentNode: getEl('fg-adopt') });
    tap(lbl); const st = V.rfOpenFullAnalyzer().status; if (st === 'confirm') V.rfCancelReplace();
    ok(st === 'confirm' && els['f-target'].dataset.rfInvestor === '1', 'M23 a tap that lands on the label inside “Use DealFit midpoint” counts too'); }
  { // Not the investor: a click dispatched in code (untrusted) never counts, like any untrusted event.
    startFresh(); tap(getEl('fg-adopt'), false); const st = V.rfOpenFullAnalyzer().status; if (st === 'confirm') V.rfCancelReplace();
    ok(st === 'opened' && !els['f-target'].dataset.rfInvestor, 'M24 an untrusted (code-dispatched) click is not the investor’s action'); }
  { // Every other clickable kind in each analyzer (navigation, disclosure, Analyze, Save, scenario sheet, scope cards,
    // guide toggle, funding hand-off, market slot): a real tap marks nothing and the untouched transfer stays frictionless.
    const bad = [];
    for (const [t, ids] of [['flip', ['fl-open', 'fv-whatif', 'flip-save-btn', 'guc-entry-link', 'x-analyze', 'x-tier-card', 'x-guide-toggle', 'x-rf-entry', 'x-funding', 'x-slot']],
                            ['ltr', ['lv-whatif', 'ltr-save-btn', 'x-analyze-l', 'x-funding-l', 'l-manual-review-btn', 'x-slot-l']],
                            ['brrr', ['brrr-save-btn', 'x-analyze-b', 'x-funding-b', 'b-manual-review-btn', 'x-slot-b']]]) {
      setup[t](); startFresh();
      for (const id of ids) { const el = getEl(id); el._root = els[FORMS[t]]; tap(el); }
      modal = []; const st = V.rfOpenFullAnalyzer().status; if (st === 'confirm') { V.rfCancelReplace(); bad.push(t); }
      if (roots[t].some((e) => e.dataset.rfInvestor)) bad.push(t + ' marked');
    }
    ok(bad.length === 0, 'M25 navigation, disclosure, analysis, Save and other non-edit taps never count as an edit, in all three analyzers (' + bad.join(', ') + ')'); }
  { // Automatic defaults stay frictionless: a market preset rewriting the target, and the estimator's own auto-fill of Repair Costs.
    setup.flip(); startFresh();
    els['f-target'].value = '45,000';                                                     // a preset, written in code
    els['f-rep'].value = '78,000'; els['f-rep'].dataset.autoFilled = '1';                // calcRepair's auto-fill (not the investor's)
    modal = []; const st = V.rfOpenFullAnalyzer().status; if (st === 'confirm') V.rfCancelReplace();
    ok(st === 'opened' && modal.length === 0, 'M26 automatic defaults (a preset target, the estimator’s auto-filled repair figure) never ask'); }
  // RE-PINNED 2026-12-10 (underwriting audit candidate C1): the repair estimate's Undo is a third investor field write (it
  // restores the Repair costs figure the midpoint replaced); M20–M22 now exercise it like the other two.
  // RE-PINNED 2026-12-14 (DF-RF-STR, Rapid Fire's Short-Term path; tests/rfstr): the Short-Term analyzer ('rental') joins with no audited field action.
  ok(JSON.stringify(RFA) === JSON.stringify({ flip: { 'fg-adopt': 'f-target', 'use-est-btn': 'f-rep', 'rep-undo': 'f-rep' }, ltr: {}, brrr: {}, rental: {} }) && Object.isFrozen(RFA)
     && /root\.addEventListener\('click', \(e\) => markAction\(type, root, e\), true\);/.test(viewSrc) && /if \(!e \|\| !e\.isTrusted\) return;/.test(viewSrc)
     && /t\.value = _lastGuide\.mid\.toLocaleString\(\);/.test(rd('docs/src/js/flip.js')) && /repField\.value = mid\.toLocaleString\(\);/.test(rd('docs/src/js/repair.js')),
     'M27 the mechanism is pinned: one trusted delegated click listener per analyzer form marks exactly the audited fields; flip.js and repair.js still write them in code');

  // ── RF-P1 H2 (Dan / GPT, 2026-12-02): a field is marked only when the intended action SUCCEEDS. ──
  console.log('— §M (RF-P1 H2) only a successful investor action marks its field —');
  const adoptBtn = getEl('fg-adopt'), estBtn = getEl('use-est-btn');
  const tapAsk = (btn) => { tap(btn); modal = []; const st = V.rfOpenFullAnalyzer().status; if (st === 'confirm') V.rfCancelReplace(); return st; };
  setup.flip();
  for (const [label, block] of [['hidden', (b) => { b.hidden = true; }], ['display:none', (b) => { b.style = { display: 'none' }; }],
                                ['disabled', (b) => { b.disabled = true; }], ['aria-disabled', (b) => { b.getAttribute = (n) => (n === 'aria-disabled' ? 'true' : null); }]]) {
    startFresh(); els['f-target'].dataset.dfAdopted = '1';                     // a stale signal from an earlier adoption
    block(adoptBtn); const st = tapAsk(adoptBtn);
    ok(st === 'opened' && !els['f-target'].dataset.rfInvestor && els['f-target'].dataset.dfAdopted === '1',
       'M28 a ' + label + ' “Use DealFit midpoint” marks nothing (the transfer stays frictionless) and leaves the field’s state as it was');
    Object.assign(adoptBtn, { hidden: false, style: {}, disabled: false }); delete adoptBtn.getAttribute;
  }
  startFresh(); guide = false; const before29 = els['f-target'].value; els['f-target'].dataset.dfAdopted = '1';
  let st29 = tapAsk(adoptBtn); guide = true;
  ok(st29 === 'opened' && els['f-target'].value === before29 && !els['f-target'].dataset.rfInvestor && els['f-target'].dataset.dfAdopted === '1',
     'M29 an unsuccessful “Use DealFit midpoint” (no guidance: the action returns without writing) marks nothing; the earlier signal is restored');
  startFresh(); els['f-target'].value = '52,500'; delete els['f-target'].dataset.dfAdopted;   // the target already equals the midpoint
  tap(adoptBtn);
  ok(els['f-target'].value === '52,500' && els['f-target'].dataset.rfInvestor === '1' && V.rfOpenFullAnalyzer().status === 'confirm',
     'M30 a successful adoption that equals the value already there (a selection matching a default) still counts as the investor’s and asks');
  V.rfCancelReplace();
  // H3: "Use midpoint estimate" exercised ALONE — square footage set and then cleared in code, so nothing but the action can ask.
  startFresh(); els['sqft'].value = '1400'; tap(estBtn); els['sqft'].value = '';
  modal = []; const st31 = V.rfOpenFullAnalyzer().status; if (st31 === 'confirm') V.rfCancelReplace();
  ok(st31 === 'confirm' && els['f-rep'].dataset.rfInvestor === '1' && els['f-rep'].dataset.autoFilled === '1',
     'M31 (H3) “Use midpoint estimate” on its own (no square footage left, no other edit) marks Repair Costs and the transfer asks');
  startFresh(); els['f-rep'].value = '78,000'; els['f-rep'].dataset.autoFilled = '1';     // the estimator's own auto-fill, no action
  modal = []; const st31b = V.rfOpenFullAnalyzer().status; if (st31b === 'confirm') V.rfCancelReplace();
  ok(st31b === 'opened' && !els['f-rep'].dataset.rfInvestor, 'M31b (H3 control) the same repair figure auto-filled by the estimator alone does not ask');
  startFresh(); estBtn.style = { display: 'none' }; els['f-rep'].dataset.autoFilled = '1';
  tap(estBtn); estBtn.style = {};
  const kept31c = !els['f-rep'].dataset.rfInvestor && els['f-rep'].dataset.autoFilled === '1';
  modal = []; const st31c = V.rfOpenFullAnalyzer().status; if (st31c === 'confirm') V.rfCancelReplace();
  ok(kept31c && st31c === 'opened', 'M31c a hidden “Use midpoint estimate” marks nothing and keeps the estimator’s mark; the transfer stays frictionless');
  ok(/const RF_ACTION_SIGNAL = Object\.freeze\(\{ 'fg-adopt': 'dfAdopted', 'use-est-btn': 'autoFilled', 'rep-undo': 'repUndone' \}\);/.test(viewSrc)   // RE-PINNED 2026-12-10 (C1: Undo's signal)
     && /repField\.dataset\.repUndone = '1';/.test(rd('docs/src/js/repair.js'))
     && /root\.addEventListener\('click', settleAction\);/.test(viewSrc) && /t\.dataset\.dfAdopted = '1';/.test(rd('docs/src/js/flip.js'))
     && /repField\.dataset\.autoFilled = '1';/.test(rd('docs/src/js/repair.js')),
     'M32 the H2 mechanism is pinned: each action’s own success signal, cleared before it runs and read after it (bubble), on every analyzer form');

  // ── RF-P1 H5: carried figures plus a later automatic preset never ask. ──
  setup.ltr(); startFresh(); els['l-vac'].value = '6';          // a market preset written in code after the transfer
  modal = []; let st33 = V.rfOpenFullAnalyzer().status; if (st33 === 'confirm') V.rfCancelReplace();
  ok(st33 === 'opened' && modal.length === 0 && els['l-price'].dataset.rfCarried === '1',
     'M33 (H5) after a transfer (carried price / rent marked as Rapid Fire’s), an automatic preset changing another field does not make the next transfer ask');

  // ── RF-P1 H6: the release path executed through the REAL main.js clearNewDeal (no regex pin). ──
  { const hadW = 'window' in globalThis, oldW = globalThis.window;
    const win = { scrollY: 0, n: 0, scrollTo() { this.n++; } }; globalThis.window = win;
    const returns = () => { const n0 = win.n; V.openRapidFire('rental'); return win.n > n0; };   // the return restores Rapid Fire's scroll; an ordinary entry does not
    setup.ltr(); startFresh(); setup.brrr(); startFresh();                    // both rental analyzers hold a Rapid Fire transfer
    const r0 = returns(); clearNewDeal('ltr'); const r1 = returns(); clearNewDeal('brrr'); const r2 = returns();
    ok(r0 && r1, 'M34 (H6) the REAL Clear & New Deal on Long-Term while BRRRR still holds a transfer: the Rentals card still returns to Rapid Fire');
    ok(!r2, 'M34b (H6) once the REAL Clear & New Deal has released BRRRR too, the card is an ordinary entry again');
    setup.ltr(); startFresh(); setup.brrr(); startFresh();
    clearNewDeal('brrr'); const r3 = returns(); clearNewDeal('ltr'); const r4 = returns();
    ok(r3 && !r4, 'M34c (H6) the other direction through the REAL Clear & New Deal: BRRRR released while Long-Term holds still returns; both released, ordinary entry');
    // ── RF-P3 N15b (Quinn's RF-P3 scope, 2026-12-04): the SAVED-DEAL REVIEW release executed through the REAL main.js reviewDeal.
    // Before RF-P3 only the regex pin in §A covered that path. M34 / M34b / M34c above already execute Clear & New Deal in both
    // directions and are credited, not repeated. Reviewing a saved Long-Term deal releases Long-Term only — BRRRR keeps its
    // transfer, its form and its "from Rapid Fire" line, and the Rentals card still returns — then the reverse. Synthetic records,
    // nothing saved; every reviewDeal dependency that is not part of the release is a neutral stand-in.
    const DEALS = [
      { id: 9301, name: 'RF-P3 synthetic Long-Term', type: 'ltr', data: { addr: '12 Synthetic Rd', price: 210000, rent: 1900, units: 1 } },
      { id: 9302, name: 'RF-P3 synthetic BRRRR', type: 'brrr', data: { addr: '34 Synthetic Rd', price: 150000, rehab: 40000, arv: 260000, rent: 2100, units: 1 } }];
    const lineOf = (name) => mainJs.match(new RegExp('const ' + name + '\\s+=[^\\n]+'))[0];
    const reviewSrc = ['REVIEW_VIEW', 'RESULTS_ID', 'FUNDING_ID', 'SELF_ID'].map(lineOf).join('\n') + '\n' + block(mainJs, 'const REVIEW_FIELDS = {') + ';\n'
      + 'const reviewPrefilledIds = { flip: [], rental: [], ltr: [], brrr: [] };\n'
      + ['function reviewSetField(', 'function refreshMask(', 'function reviewResetField(', 'function exitReviewUI(', 'function releaseReviewProtection(', 'function reviewDeal(']
        .map((h) => block(mainJs, h)).join('\n') + '\nreturn reviewDeal;';
    const rdeps = { document: { ...globalThis.document, querySelector: () => null }, window: win,
      beginDealReview: (id) => DEALS.find((d) => d.id === id) || null, endDealReview: noop, rfForgetCarry: V.rfForgetCarry,
      showPage: noop, switchRentalView: noop, CLEAR_RESULT: { flip: noop, rental: noop, ltr: noop, brrr: noop }, clearStaleWatch: noop,
      markFlipLegacyZeros: noop, analyzerOwner: {}, isSignedIn: () => false, getUserId: () => '', clearBlockingMarks: noop, autofillAddressComponents: noop,
      onSelfRenoToggle: noop, calcRepair: noop, updateCarryTotal: noop, refreshFlipSummaries: noop, updateSelfManage: noop, syncBandDefaults: noop,
      escapeHtml: (s) => String(s), fmtCurrencyInput: noop };
    const reviewDeal = new Function(...Object.keys(rdeps), reviewSrc)(...Object.values(rdeps));
    const held = (t) => ({ note: getEl('rf-carried-' + t).hidden === false, form: JSON.stringify(state(t)) });
    const both = () => { setup.ltr(); startFresh(); setup.brrr(); startFresh(); };
    both(); const b0 = held('brrr'), l0 = held('ltr');
    const rv1 = reviewDeal(9301); const r5 = returns(); const b1 = held('brrr'), l1 = held('ltr');
    ok(rv1.status === 'reviewing' && els['l-price'].value === '210,000' && l0.note && !l1.note && b1.note === b0.note && b1.form === b0.form && r5,
       'M35 (RF-P3 N15b) the REAL saved-deal review of a Long-Term deal releases Long-Term only (its Rapid Fire line goes): BRRRR keeps its transfer and its form exactly, so the Rentals card still returns');
    const rv2 = reviewDeal(9302); const r6 = returns();
    ok(rv2.status === 'reviewing' && els['b-price'].value === '150,000' && !held('brrr').note && !r6,
       'M35b (RF-P3 N15b) reviewing the saved BRRRR deal too releases it: the card is an ordinary entry again');
    both(); const l2 = held('ltr');
    const rv3 = reviewDeal(9302); const r7 = returns(); const l3 = held('ltr');
    const rv4 = reviewDeal(9301); const r8 = returns();
    ok(rv3.status === 'reviewing' && rv4.status === 'reviewing' && l2.note && l3.note && l3.form === l2.form && r7 && !held('brrr').note && !r8,
       'M35c (RF-P3 N15b) the reverse through the REAL review: BRRRR reviewed while Long-Term holds keeps Long-Term (form and line) and the card returning; Long-Term reviewed next, ordinary entry');
    if (hadW) globalThis.window = oldW; else delete globalThis.window; }
  delete globalThis.document; }

console.log('— §N Rapid Fire on Rentals: the permanent card, its return and its ordinary entry (Aaron 2026-11-30; Dan 2026-11-30 / 2026-12-01) —');
{ // The installed iPhone app has no browser Back or edge swipe. At 0ee767a the rental analyzer reached by "Open the
  // full analyzer" had no control back to Rapid Fire; 49eca86 added a conditional "‹ Back to Rapid Fire" link. Dan,
  // 2026-12-01: one permanent Rapid Fire card at the top of Rentals instead, the same as Fix & Flip's, on every
  // sub-view and tier. While a rental analyzer holds a Rapid Fire transfer the card is the reviewed way back;
  // otherwise it is an ordinary entry whose Back returns to Rentals as it was left.
  const html = rd('docs/index.html'), mainSrc = rd('docs/src/js/main.js');
  // RE-PINNED 2026-12-14 (DF-RF-STR, Rapid Fire's Short-Term path; tests/rfstr): both cards' line now names short-term rentals.
  const flipCard = '<button type="button" class="rf-entry" onclick="openRapidFire()"><span class="rf-entry-title">Rapid Fire</span><span class="rf-entry-sub">New here? Check a flip, a long-term or a short-term rental in seconds</span></button>';   // re-worded 2026-12-27 (user test: "hold" was not understood; the newcomer needed pointing here)
  const rentCard = flipCard.replace('openRapidFire()', "openRapidFire('rental')");
  const rental = html.slice(html.indexOf('<div class="page" id="page-rental">'), html.indexOf('id="rental-view-str"'));
  ok(html.split(flipCard).length === 2 && html.split(rentCard).length === 2 && rental.includes(rentCard)
     && rental.indexOf('<div class="header">') < rental.indexOf(rentCard) && rental.indexOf(rentCard) < rental.indexOf('<div class="sub-tabs">'),
     'N1 Rentals carries ONE Rapid Fire card, byte-for-byte Fix & Flip\'s card (same class and copy), after the Rentals header and above the sub-tabs, outside every sub-view');
  ok(!/rf-return-rental|rfReturn\(\)|Back to Rapid Fire/.test(html) && !/\brfReturn\b/.test(mainSrc) && (html.match(/class="nav-btn/g) || []).length === 4
     && (html.match(/onclick="openRapidFire\(/g) || []).length === 2 && /\n  openRapidFire,/.test(mainSrc.replace(/\r\n/g, '\n')),
     'N1b the card is the single entry / return control: no separate "Back to Rapid Fire" link, nothing new exposed, no new tab (four tabs)');
  const between = rental.slice(rental.indexOf('</div>\n  </div>'.replace(/\n/g, html.includes('\r\n') ? '\r\n' : '\n')), rental.indexOf(rentCard));
  ok(!/\bhidden\b|data-tier|tier-|locked|style=/.test(rentCard) && !/rf-entry/.test(viewSrc + mainSrc) && !/<div/.test(between),
     'N1c the card is permanent: never hidden, no tier gate or lock around it, and no code shows or hides it');
  class FE {
    constructor(id, o = {}) { Object.assign(this, { id, tagName: 'INPUT', type: 'text', value: '', defaultValue: '', checked: false, hidden: false, textContent: '', innerHTML: '', dataset: {}, _h: {}, ...o }); }
    addEventListener(t, f) { (this._h[t] || (this._h[t] = [])).push(f); }
    dispatchEvent(e) { (this._h[e.type] || []).forEach((f) => f(e)); return true; }
    setAttribute() {} removeAttribute() {}
  }
  const els = {}, forms = {};
  const mk = (form, ids) => { forms[form] = ids.map((id) => (els[id] = new FE(id))); };
  mk('rental-view-ltr', ['l-addr', 'l-price', 'l-rent', 'l-tax', 'l-ins']);
  mk('page-flip', ['f-addr', 'f-ask', 'f-arv', 'f-rep', 'f-loan']);
  mk('rental-view-brrr', ['b-addr', 'b-price', 'b-rehab', 'b-arv', 'b-rent', 'b-acqloan', 'b-tax', 'b-ins']);
  for (const id of ['rf-price', 'rf-rep-low', 'rf-rep-high', 'rf-arv', 'rf-rent', 'rf-carried-ltr', 'rf-carried-flip', 'rf-carried-brrr', 'rf-replace-text', 'page-rapid']) els[id] = new FE(id);
  for (const f of Object.keys(forms)) els[f] = { querySelectorAll: () => forms[f] };
  globalThis.document = { getElementById: (id) => els[id] || null, activeElement: null };
  const win = { scrollY: 0, scrolls: [], scrollTo(x, y) { this.scrolls.push(y); this.scrollY = y; } };
  const hadWindow = 'window' in globalThis, oldWindow = globalThis.window;
  globalThis.window = win;
  const V = await import('../docs/src/js/rapidFireView.js');
  const log = { pages: [], back: 0, clear: 0, modal: [], views: [] };
  let historyBelow = true;                                                                     // the view stack has an entry to step back to
  V.initRapidFire({ showPage: (p) => log.pages.push(p), switchRentalView: (v) => log.views.push(v), refreshMask: () => {},
    back: () => { if (!historyBelow) return false; log.back++; return true; },
    clearDeal: (t) => { log.clear++; V.rfForgetCarry(t); for (const el of forms[t === 'flip' ? 'page-flip' : 'rental-view-' + t]) { el.value = ''; el.dataset = {}; } },
    reviewing: () => null, openModal: (id) => log.modal.push('open:' + id), closeModal: (id) => log.modal.push('close:' + id), getMarket: () => null });
  for (const t of ['flip', 'ltr', 'brrr']) V.rfForgetCarry(t);                                 // a clean start (earlier sections share this module)
  const type = (id, v) => { els[id].value = v; els[id].dispatchEvent(new Event('input')); };
  const snap = () => JSON.stringify(V.rapidFireState());
  // The Rentals card, tapped the way index.html wires it. Reports what it did: shown = Rapid Fire on screen;
  // restored = the scroll position Rapid Fire put back (null when it left the scroll to the page switch).
  const rentalsCard = () => { win.scrolls = []; log.pages = []; win.scrollY = 0; V.openRapidFire('rental'); return { shown: log.pages.at(-1) === 'rapid', restored: win.scrolls.length ? win.scrolls.at(-1) : null }; };
  // Rapid Fire's Back, reported as where it went: 'history' = the view stack's own step back, else the page shown.
  const backTo = () => { const b0 = log.back; log.pages = []; V.rfBack(); return log.back > b0 ? 'history' : (log.pages.at(-1) || 'nowhere'); };
  // Ordinary entry from Rentals before any transfer.
  log.views = [];
  let c = rentalsCard();
  ok(c.shown && c.restored === null && log.modal.length === 0 && log.clear === 0, 'N2 before any transfer the Rentals card is an ordinary entry: Rapid Fire opens; nothing asks or clears');
  ok(backTo() === 'history', 'N2b its Back steps the view stack back to Rentals, at the sub-view and scroll it was left at');
  historyBelow = false; rentalsCard(); const noHist = backTo(); historyBelow = true;
  ok(noHist === 'rental' && log.views.length === 0, 'N2c with nothing to step back to, Back shows Rentals (not Fix & Flip); Rapid Fire never switches the rental sub-view');
  // The investor screens a Hold from that entry and transfers.
  rentalsCard();
  V.rfUiSetStrategy('hold'); V.rfUiSetBrrrr(false);
  type('rf-price', '350,000'); type('rf-rep-low', '15,000'); type('rf-rep-high', '25,000'); type('rf-arv', '485,000'); type('rf-rent', '3,000');
  win.scrollY = 1840;                                                                          // the investor scrolled down to the transfer button
  let r = V.rfOpenFullAnalyzer();
  ok(r.status === 'opened' && log.pages.at(-1) === 'rental' && r.view === 'ltr', 'N3 Hold → "Open the full analyzer": Long-Term opens');
  const before = snap(), clearsBefore = log.clear, ltrPrice = els['l-price'].value;
  c = rentalsCard();
  ok(c.shown && snap() === before && log.clear === clearsBefore && log.modal.length === 0 && els['l-price'].value === ltrPrice && els['rf-price'].value === '350,000' && els['rf-rent'].value === '3,000',
     'N4 the Rentals card returns to Rapid Fire with every input, the strategy and the assumptions unchanged; it clears nothing, saves nothing and asks nothing');
  ok(c.restored === 1840, 'N5 the return puts Rapid Fire back where the investor left it (scroll position restored)');
  ok(backTo() === 'flip', 'N6 Rapid Fire\'s Back after a return goes to Fix & Flip (where Rapid Fire lives), not back into the analyzer — no trapped loop');
  // The Fix & Flip card keeps the view stack's own step back (unchanged), and no origin goes stale between cards.
  V.openRapidFire();
  ok(backTo() === 'history', 'N7 opened from the Fix & Flip card, Back still steps the view stack back (unchanged)');
  historyBelow = false; V.openRapidFire(); const n7b = backTo(); historyBelow = true;
  ok(n7b === 'flip', 'N7b with nothing to step back to, Back from a Fix & Flip entry shows Fix & Flip (unchanged; no stale Rentals origin)');
  // Hold + BRRRR, repeated entry, untouched repeat transfer.
  V.openRapidFire(); V.rfUiSetBrrrr(true); log.modal = [];
  r = V.rfOpenFullAnalyzer();
  ok(r.status === 'opened' && r.view === 'brrr' && log.modal.length === 0, 'N8 Hold + BRRRR → the BRRRR analyzer opens');
  const b3 = snap(); c = rentalsCard();
  ok(c.shown && c.restored === 1840 && snap() === b3 && V.rapidFireState().strategy === 'hold' && V.rapidFireState().brrrr === true, 'N9 the card returns to Rapid Fire on Hold with BRRRR still ticked and every number kept');
  r = V.rfOpenFullAnalyzer();
  ok(r.status === 'opened' && log.modal.length === 0 && rentalsCard().restored === 1840, 'N10 the untouched repeat transfer after returning starts a fresh analysis with no question, and the card still returns');
  let cyc = true;
  for (let i = 0; i < 3; i++) { if (V.rfOpenFullAnalyzer().status !== 'opened') cyc = false; const k = rentalsCard(); if (!k.shown || k.restored !== 1840) cyc = false; }
  ok(cyc && log.modal.length === 0, 'N11 repeated transfer / return cycles never ask and the card returns every time');
  // Confirmation cancelled: the investor's analyzer edit survives, and so does the way back.
  els['b-tax'].value = '4,000'; els['b-tax'].dataset.rfInvestor = '1';
  r = V.rfOpenFullAnalyzer();
  ok(r.status === 'confirm', 'N12 an analyzer the investor edited still asks first (unsaved-input protection unchanged)');
  V.rfCancelReplace();
  ok(els['b-tax'].value === '4,000' && log.pages.at(-1) === 'rapid' && rentalsCard().restored === 1840, 'N13 Keep what\'s there: the edit stays, Rapid Fire stays on screen, and the card still returns');
  // Strategy changes on return: Fix & Flip's own way back is its card.
  V.rfUiSetStrategy('flip');
  r = V.rfOpenFullAnalyzer();
  ok(r.status === 'opened' && r.page === 'flip' && html.includes(flipCard), 'N14 Fix & Flip opens with the Rapid Fire card at its top (its existing way back)');
  // Clear & New Deal (or a saved-deal review) ends Rapid Fire's hold on that analyzer; the card stays, as an ordinary entry.
  V.rfForgetCarry('brrr');
  ok(rentalsCard().restored !== null && backTo() === 'flip', 'N15 while the other rental analyzer still holds a Rapid Fire transfer, the card still returns');
  V.rfForgetCarry('ltr');
  const kept = snap(); c = rentalsCard();
  ok(c.shown && c.restored === null && snap() === kept, 'N16 with both rental analyzers released the card is an ordinary entry again (no stale return): Rapid Fire opens with every input kept');
  ok(backTo() === 'history', 'N16b and its Back steps back to Rentals, not to Fix & Flip');
  historyBelow = false; rentalsCard(); const n16c = backTo(); historyBelow = true;
  ok(n16c === 'rental', 'N16c with nothing to step back to, that Back shows Rentals');
  V.rfUiSetStrategy('hold'); r = V.rfOpenFullAnalyzer(); if (r.status === 'confirm') r = V.rfConfirmReplace();   // the released BRRRR form still holds values: it asks, and the investor confirms
  ok(r.status === 'opened' && rentalsCard().restored !== null, 'N16d a new transfer makes the card the way back again');
  // RF-P1 H6 (N15b): the reverse of N15 — Long-Term released while BRRRR still holds a transfer.
  V.rfUiSetBrrrr(false); r = V.rfOpenFullAnalyzer(); if (r.status === 'confirm') r = V.rfConfirmReplace();   // Long-Term holds one too now
  V.rfForgetCarry('ltr');
  ok(r.status === 'opened' && rentalsCard().restored !== null && backTo() === 'flip', 'N15b (RF-P1 H6) while BRRRR still holds a Rapid Fire transfer, releasing Long-Term leaves the card returning');
  V.rfForgetCarry('brrr');
  ok(rentalsCard().restored === null, 'N15c with both released (Long-Term first), the card is an ordinary entry again');
  ok(/export function rfReturn\(\) \{\n  _openedFrom = 'return';\n  if \(_deps\.showPage\) _deps\.showPage\('rapid'\);\n  render\(\);/.test(viewSrc.replace(/\r\n/g, '\n'))
     && !/(clearDeal|openModal|rfSetField|rfSetStrategy)/.test(viewSrc.slice(viewSrc.indexOf('export function openRapidFire'), viewSrc.indexOf('export function rfUiSetStrategy'))),
     'N17 the mechanism is pinned: the cards, Back and the return only show pages and repaint (no clear, no sheet, no state change)');
  // RE-PINNED 2026-12-14 (DF-RF-STR, Rapid Fire's Short-Term path; tests/rfstr): the Short-Term analyzer is a rental analyzer too.
  ok(/if \(from === 'rental' && \(_lastCarry\.ltr \|\| _lastCarry\.brrr \|\| _lastCarry\.rental\)\) \{ rfReturn\(\); return; \}/.test(viewSrc),
     'N18 the card returns exactly while a rental analyzer holds Rapid Fire\'s last transfer (released by Clear & New Deal and a saved-deal review via rfForgetCarry)');
  delete globalThis.document;
  if (hadWindow) globalThis.window = oldWindow; else delete globalThis.window; }

console.log('— §P RF-P2 assumption continuity: the analyzers\' market starting figures; entered holding cost / vacancy carried (Dan, 2026-12-01) —');
{ // Aaron's live iPhone test (2026-11-30): Rapid Fire said $900 holding cost and 5% vacancy while the full analyzers
  // started from the market's $2,150 and 6% (Myrtle Beach). RF-P2: Rapid Fire's Flip holding cost and Hold vacancy now
  // start from the SAME figure, through the analyzers' own helpers; no market keeps 900 / 5. An entered holding cost
  // or vacancy is carried as the investor's own; a default never is. Tax, insurance, BRRRR and every other default
  // are unchanged.
  const FL = await import('../docs/src/js/flip.js'), LT = await import('../docs/src/js/ltr.js'), MK = await import('../docs/src/js/markets.js');
  const FMT = await import('../docs/src/js/format.js');
  const mainSrc = rd('docs/src/js/main.js'), flipSrc = rd('docs/src/js/flip.js'), ltrSrc = rd('docs/src/js/ltr.js');
  // What main.js getMarket returns for a market (P9 pins that source line).
  const mkt = (id, label) => ({ id, label, taxRate: MK.LTR_MARKETS[id]?.taxRate, flipCarry: FL.flipCarryForMarket(id), vacPct: LT.ltrVacancyPct(id) });
  const MB = mkt('myrtle-beach-sc', 'Myrtle Beach, SC'), CLT = mkt('charlotte-nc', 'Charlotte, NC');
  const aaron = (o = {}) => { let s = R.rfInitialState(); for (const [k, v] of Object.entries({ price: 350000, repLow: 15000, repHigh: 25000, arv: 485000, rent: 3000, ...o })) s = R.rfSetField(s, k, v); return s; };
  const A = (s, path, key) => R.rfAssumptions(s, path).find((x) => x.key === key);
  const at = (s, market) => R.rfSetMarket(s, market);
  const hold = (s) => R.rfSetStrategy(s, 'hold');
  const show = (m, key) => VF.rfFormatValue(key, m.results.find((r) => r.key === key).value);
  const VF = await import('../docs/src/js/rapidFireView.js');

  // RE-PINNED 2026-12-10 (owner decision 1, Aaron: "Replace the existing market-median holding-cost default with
  // property-based non-loan expenses"): Rapid Fire's Flip holding cost is no longer the market median's share (RF-P2's
  // flipCarry). It is the property's own non-loan costs — tax on the purchase price at the market's rate (else the flat
  // placeholder) + $425 insurance / utilities / upkeep placeholders — the SAME formula the full analyzer uses before an address
  // is entered (flip.js flipHoldingFor). The Hold vacancy (RF-P2) is unchanged. Selling costs start at 6% (owner decision 3).
  const carryOracle = (rate) => Math.round(350000 * rate / 12) + 425;   // independent: annual tax on $350,000 ÷ 12 + placeholders
  const MBr = MK.LTR_MARKETS['myrtle-beach-sc'].taxRate, CLTr = MK.LTR_MARKETS['charlotte-nc'].taxRate;
  // 1. The analyzer's own estimate (no market-median term); vacancy helper unchanged.
  ok(LT.ltrVacancyPct('myrtle-beach-sc') === 6 && LT.ltrVacancyPct('charlotte-nc') === 5
     && FL.flipHoldingFor({ slug: 'myrtle-beach-sc', price: 350000 }).total === carryOracle(MBr) && FL.flipHoldingFor({ slug: 'charlotte-nc', price: 350000 }).total === carryOracle(CLTr)
     && FL.flipHoldingFor({ slug: null, price: 350000 }).total === carryOracle(0.0125),
     'P1 the analyzer\'s holding estimate on $350,000: Myrtle Beach $' + carryOracle(MBr) + ', Charlotte $' + carryOracle(CLTr) + ', no market $' + carryOracle(0.0125) + ' (tax on the price + $425); vacancy 6% / 5% unchanged');
  // 2. Rapid Fire defaults per case.
  const d = (s) => [A(s, 'flip', 'carry'), A(hold(s), 'hold', 'vac')];
  const [mbC, mbV] = d(at(aaron(), MB)), [cC, cV] = d(at(aaron(), CLT)), [nC, nV] = d(at(aaron(), null));
  ok(mbC.value === carryOracle(MBr) && mbV.value === 6 && cC.value === carryOracle(CLTr) && cV.value === 5 && nC.value === carryOracle(0.0125) && nV.value === 5 && [mbC, mbV, cC, cV, nC, nV].every((a) => a.tag === 'defaulted'),
     'P2 Rapid Fire defaults: Myrtle Beach $' + carryOracle(MBr) + ' / 6%, Charlotte $' + carryOracle(CLTr) + ' / 5%, no market $' + carryOracle(0.0125) + ' / 5% — all tagged "defaulted"');
  // 3. Markets with no LTR row: the tax part uses the flat placeholder; vacancy follows the analyzers' regional fallback.
  const REG = { 'South Central': 7, 'Pacific': 5, 'Midwest': 6 };
  const regional = ['galveston-tx', 'bend-or', 'galena-il'].map((id) => {
    const e = MK.ALL_MARKETS.find((m) => m.id === id), m = mkt(id, id), [c, v] = d(at(aaron(), m));
    return !MK.FLIP_MARKETS[id] && !MK.LTR_MARKETS[id] && c.value === carryOracle(0.0125) && c.value === FL.flipHoldingFor({ slug: id, price: 350000 }).total && m.vacPct === REG[e.region] && v.value === m.vacPct;
  });
  ok(regional.every(Boolean) && LT.ltrVacancyPct('galveston-tx') === 7,
     'P3 markets with no LTR row (Galveston, Bend, Galena): holding cost = flat-placeholder tax + $425, equal to the analyzer; vacancy 7% / 5% / 6% from the regional fallback');
  // 4. Parity for every selectable market: Rapid Fire's default = the analyzer's estimate on the same price; LTR vacancy preset as before.
  { const store = new Map();
    const stub = (id) => { if (!store.has(id)) store.set(id, { id, value: '', defaultValue: '', dataset: {}, checked: false, textContent: '', innerHTML: '', style: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
      addEventListener() {}, dispatchEvent() { return true; }, setAttribute() {}, removeAttribute() {}, getAttribute: () => null, querySelector: () => null, querySelectorAll: () => [], closest: () => null, scrollIntoView() {} }); return store.get(id); };
    const hadDoc = 'document' in globalThis, oldDoc = globalThis.document;
    globalThis.document = { getElementById: stub, querySelector: () => null, querySelectorAll: () => [], createElement: () => stub('x') };
    let bad = [];
    for (const { id } of MK.ALL_MARKETS) {
      for (const [k, v] of Object.entries({ 'f-hold': '5', 'f-carry': '', 'f-ask': '350,000', 'f-city': '', 'f-state': '', 'f-target': '40,000', 'l-rent': '', 'l-vac': '5', 'l-tax': '', 'l-price': '350,000' })) { const e = stub(k); e.value = v; e.dataset = {}; }
      FL.setFlipPreset(id, null); LT.setLtrPreset(id, null);
      const m = mkt(id, id), [c, v] = d(at(aaron(), m)), est = FL.flipHoldingFor({ slug: id, price: 350000 }).total;
      if (stub('f-carry').value !== est.toLocaleString('en-US') || c.value !== est || String(stub('l-vac').value) !== String(m.vacPct) || v.value !== m.vacPct
          || String(stub('l-vac').value) !== String(Math.round(LT.getLtrMarket(id).vacancyRate * 100))) bad.push(id);
    }
    if (hadDoc) globalThis.document = oldDoc; else delete globalThis.document;
    ok(bad.length === 0 && MK.ALL_MARKETS.length > 200, 'P4 for all ' + MK.ALL_MARKETS.length + ' markets Rapid Fire\'s default holding cost = what setFlipPreset writes for the same price (no address), and the vacancy rule is unchanged (' + (bad.join(', ') || 'no mismatch') + ')'); }
  // 5. One formula: the analyzer's estimate comes from propertyTax.js; Rapid Fire holds no copy of the market-median formula.
  const rfCode = src.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  // RE-PINNED 2026-12-10 (C2 §4A L2): a locked deal market's own rate is withheld (taxRate null) — the formula is unchanged.
  ok(/export function flipHoldingFor\(/.test(flipSrc) && /const mk = flipHoldMarket\(slug\);\r?\n  return holdingEstimate\(\{ state, city, value: price, market: mk && regionalOnly \? \{ \.\.\.mk, taxRate: null \} : mk, fallbackPct: RF_TAX_FALLBACK_PCT(?:, units)? \}\)/.test(flipSrc)   /* DF-TAX-PLANNING: flip.js may pass its Units field */
     && /  refreshFlipHolding\(\);   \/\/ owner direction 2026-12-10/.test(flipSrc) && !/carryEl\.value = carry\.toLocaleString\(\)/.test(flipSrc)
     && (ltrSrc.match(/vacancyRate \* 100/g) || []).length === 1
     // RE-PINNED 2026-12-10 (owner item 5, per-deal market on rentals): the one vacancy rule may take the market's region.
     && /const vacPct = ltrVacancyPct\(slug(?:, \{ regionalOnly \})?\);\n  if \(vacEl && vacPct != null && !vacEl\.dataset\.userEdited\) vacEl\.value = vacPct;/.test(ltrSrc)
     && !/holdPct|medianArv|vacancyRate|r50|getFlipMarket|getLtrMarket/.test(rfCode) && !/from '\.\/(flip|ltr|markets)\.js'/.test(src + viewSrc),
     'P5 one formula: setFlipPreset writes the property estimate (flip.js flipHoldingFor → propertyTax.js), not the market median; Rapid Fire has no copy and imports neither flip.js nor markets.js');
  // 6. Aaron's example, equal to the full analyzer's engine with the same holding cost (selling 6%).
  const flipM = (mk) => R.rapidFireModel(at(aaron(), mk)), holdM = (mk) => R.rapidFireModel(hold(at(aaron(), mk)));
  const engFlip = (carry) => F.computeFlip({ ask: 350000, arv: 485000, rep: 25000, hold: 5, cc1: 0.02, cc2: 0.06, carry, loan: 262500, rate: 0.10, points: 0.03 }).profit;
  const engLtr = (vac, tax) => F.computeLtr({ price: 350000, rentMo: 3000, down: 20, rate: 7.25, points: 1, amort: 30, cc: 2, vac, pm: 8, maint: 5, capex: 5, tax, ins: 3500 }).cashFlowMo;
  ok(near(flipM(MB).results[0].value.low, engFlip(carryOracle(MBr))) && near(flipM(CLT).results[0].value.low, engFlip(carryOracle(CLTr))) && near(flipM(null).results[0].value.low, engFlip(carryOracle(0.0125))),
     'P6 Flip profit low end = the full analyzer\'s engine at the high repair estimate, with the property-based holding cost (Myrtle Beach, Charlotte, no market)');
  ok(show(holdM(MB), 'cashflow') === '−$53/mo' && show(holdM(CLT), 'cashflow') === '−$122/mo' && show(holdM(null), 'cashflow') === '−$244/mo'
     && near(holdM(MB).results[0].value.low, engLtr(6, 1750)) && near(holdM(CLT).results[0].value.low, engLtr(5, 2905)) && near(holdM(null).results[0].value.low, engLtr(5, 4375))
     && show(holdM(MB), 'dscr') === '1.05',
     'P6b Hold cash flow: Myrtle Beach −$53/mo (DSCR 1.05), Charlotte −$122/mo, no market −$244/mo; equal to the full analyzer with the same tax and insurance');
  ok(near(R.rapidFireModel(R.rfSetOverride(at(aaron(), MB), 'flip', 'carry', 900)).results[0].value.low, engFlip(900)) && show(R.rapidFireModel(R.rfSetOverride(hold(at(aaron(), MB)), 'hold', 'vac', 5)), 'cashflow') === '−$26/mo',
     'P6c an entered $900 holding cost is used as entered; Hold at an entered 5% vacancy is −$26/mo');
  // 7. Stress warnings: a default holding cost and the same figure entered give the same warnings (one engine).
  ok([[MB, MBr], [CLT, CLTr], [null, 0.0125]].every(([mk, r]) => JSON.stringify(flipM(mk).warnings) === JSON.stringify(R.rapidFireModel(R.rfSetOverride(at(aaron(), mk), 'flip', 'carry', carryOracle(r))).warnings)),
     'P7 Flip warnings with the default holding cost equal the warnings with the same figure entered (Myrtle Beach, Charlotte, no market)');
  ok(JSON.stringify(holdM(MB).warnings) === JSON.stringify(R.rapidFireModel(R.rfSetOverride(hold(at(aaron(), MB)), 'hold', 'vac', 5)).warnings) && holdM(MB).warnings.length > 0,
     'P7b Hold warnings for Myrtle Beach are the same at 6% as at the old 5%');
  // 8. Labels: the holding-cost note says what it is made of; vacancy keeps the approved RF-P2 wording.
  const MBnote = 'Market estimate: Myrtle Beach, SC · same starting figure as the full analyzer', DF = 'DealFit default — select your market for a localized estimate';
  const carryNote = (what) => 'Estimate: property tax ' + what + ' + $425 insurance, utilities & upkeep (placeholders) · same starting figure as the full analyzer';
  ok(mbC.note === carryNote('0.5% of purchase price a year (Myrtle Beach, SC market rate)') && cC.note === carryNote('0.83% of purchase price a year (Charlotte, NC market rate)')
     && nC.note === carryNote('1.25% of purchase price a year (flat placeholder)') && mbV.note === MBnote && nV.note === DF,
     'P8 row notes: the holding cost names its tax rate and source and the $425 placeholders; vacancy keeps "Market estimate: <market> · same starting figure as the full analyzer" / "DealFit default"');
  const tx = A(hold(at(aaron(), MB)), 'hold', 'tax'), ins = A(hold(at(aaron(), MB)), 'hold', 'ins');
  ok(/· Preliminary estimate — enter actual to firm up$/.test(tx.note) && ins.note === 'Preliminary estimate — enter actual to firm up' && tx.value === 1750 && ins.value === 3500
     && !/confirmed|actual cost|your cost/i.test(MBnote + DF),
     'P8b the preliminary-estimate disclosure on taxes and insurance is unchanged (Myrtle Beach tax $1,750, insurance $3,500); nothing reads as a confirmed expense');
  // Every row except the two named ones and the (unchanged, separately pinned) tax rows: identical with or without a market.
  const sig = (s) => JSON.stringify(['flip', 'hold', 'brrrr'].map((p) => R.rfAssumptions(s, p).filter((a) => !((p === 'flip' && a.key === 'carry') || (p === 'hold' && a.key === 'vac') || a.key === 'tax')).map((a) => [a.key, a.value, a.note || ''])));
  ok(sig(at(aaron(), MB)) === sig(at(aaron(), null)) && sig(at(aaron(), CLT)) === sig(at(aaron(), null))
     && A(at(aaron(), MB), 'brrrr', 'carry').value === 600 && A(at(aaron(), MB), 'brrrr', 'vac').value === 5 && A(at(aaron(), CLT), 'brrrr', 'carry').value === 600 && !A(at(aaron(), MB), 'brrrr', 'carry').note && !A(at(aaron(), MB), 'brrrr', 'vac').note,
     'P8c every other assumption (all BRRRR rows: $600 / 5%) keeps its value and note with a market; only the two named rows follow it');
  // 9. The market source: main.js getMarket no longer supplies a market-median holding cost; id, label, tax and vacancy as before.
  ok(/return id \? \{ id, label: getMarketLabel\(id\), taxRate: LTR_MARKETS\[id\]\?\.taxRate, vacPct: ltrVacancyPct\(id\),\n[^\n]*RF-P1 F1[^\n]*\n\s*flipTarget: \(\(\) => \{ try \{ const m = getFlipMarket\(id\); return Math\.max\(10000, Math\.round\(\(\(m && m\.medianArv\) \|\| 300000\) \* 0\.09 \/ 1000\) \* 1000\); \} catch \{ return null; \} \}\)\(\),\n[^\n]*DF-RF-STR[^\n]*\n\s*str: \(\(\) => \{ try \{ return strMarketStart\(id\); \} catch \{ return null; \} \}\)\(\) \} : null; \},/.test(mainSrc)
     && /clearLastLtrResult, ltrVacancyPct \} from '\.\/ltr\.js';/.test(mainSrc),
     'P9 main.js getMarket supplies id, label, taxRate and vacPct; no flipCarry (re-pinned 2026-12-14, DF-RF-STR: and the Short-Term starting figures)');
  // 10. Overrides: an entered figure wins, survives market changes; untouched defaults follow the market; decimals kept.
  let s = R.rfSetOverride(at(aaron(), MB), 'flip', 'carry', 1200);
  s = hold(R.rfSetOverride(hold(s), 'hold', 'vac', 5.5));
  const seq = [MB, CLT, null, MB].map((mk) => { const t = at(s, mk); return [A(t, 'flip', 'carry'), A(t, 'hold', 'vac')]; });
  ok(seq.every(([c, v]) => c.value === 1200 && c.tag === 'entered' && v.value === 5.5 && v.tag === 'entered'), 'P10 an entered holding cost ($1,200) and vacancy (5.5%) win over the market and survive Myrtle Beach → Charlotte → no market → Myrtle Beach');
  const u = [MB, CLT, null, mkt('galveston-tx', 'Galveston, TX')].map((mk) => [A(at(aaron(), mk), 'flip', 'carry').value, A(hold(at(aaron(), mk)), 'hold', 'vac').value]);
  ok(JSON.stringify(u) === JSON.stringify([[carryOracle(MBr), 6], [carryOracle(CLTr), 5], [carryOracle(0.0125), 5], [carryOracle(0.0125), 7]]), 'P10b untouched defaults follow each market change');
  ok(R.rfReadNumber('5.5', '%').value === 5.5 && !R.rfReadNumber('5.5', '%').invalid && A(R.rfSetOverride(hold(aaron()), 'hold', 'vac', 5.5), 'hold', 'vac').value === 5.5,
     'P10c a decimal vacancy (5.5) reads and stays 5.5, never rounded');
  // 11. Unusable market values: vacancy falls back to the DealFit default, labeled as one; the holding cost ignores any market field but the tax rate.
  const junk = [NaN, -1, '2150', 1e9, undefined, null, Infinity];
  ok(junk.every((x) => { const t = at(aaron(), { ...MB, flipCarry: x, vacPct: typeof x === 'number' && x === 1e9 ? 101 : x }); return A(t, 'flip', 'carry').value === carryOracle(MBr) && A(hold(t), 'hold', 'vac').value === 5 && A(hold(t), 'hold', 'vac').note === DF; }),
     'P11 an unusable market vacancy (NaN, negative, text, out of range, missing) falls back to 5%, labeled "DealFit default"; a stray market holding figure is ignored');
  // 12. The carry-over data: only an entered holding cost (Flip) or vacancy (Hold); never a default; BRRRR unchanged.
  ok(JSON.stringify(R.rfAssumptionCarry(at(aaron(), MB))) === '{}' && JSON.stringify(R.rfAssumptionCarry(hold(at(aaron(), MB)))) === '{}' && JSON.stringify(R.rfAssumptionCarry(R.rfSetBrrrr(hold(at(aaron(), MB)), true))) === '{}',
     'P12 no override: nothing extra is carried (defaults are never written)');
  ok(JSON.stringify(R.rfAssumptionCarry(R.rfSetOverride(at(aaron(), MB), 'flip', 'carry', 1200))) === '{"f-carry":{"value":1200,"exact":false}}'
     && JSON.stringify(R.rfAssumptionCarry(R.rfSetOverride(hold(aaron()), 'hold', 'vac', 5.5))) === '{"l-vac":{"value":5.5,"exact":true}}'
     && JSON.stringify(R.rfAssumptionCarry(R.rfSetOverride(R.rfSetOverride(R.rfSetBrrrr(hold(aaron()), true), 'brrrr', 'vac', 7), 'brrrr', 'carry', 800))) === '{}'
     && JSON.stringify(R.rfAssumptionCarry(R.rfSetOverride(R.rfSetOverride(aaron(), 'flip', 'holdMonths', 6), 'flip', 'rate', 9))) === '{}',
     'P12b an entered Flip holding cost → f-carry; an entered Hold vacancy → l-vac (exact); nothing else (hold time, rate, BRRRR holding cost / vacancy) carries');
  const fieldsKeys = (st) => Object.keys(R.rfCarryOver(st).fields).join(',');
  ok(fieldsKeys(R.rfSetOverride(at(aaron(), MB), 'flip', 'carry', 1200)) === 'f-ask,f-arv,f-rep,f-loan' && fieldsKeys(R.rfSetOverride(hold(aaron()), 'hold', 'vac', 5.5)) === 'l-price,l-rent,l-rehab'   // re-pinned 2026-12-21 (RF-10): + the repairs box
     && JSON.stringify(R.rfExpenseCarry(R.rfSetOverride(R.rfSetOverride(hold(aaron()), 'hold', 'vac', 5.5), 'hold', 'tax', 4100))) === '{"l-tax":4100}',
     'P12c the transfer fields and the tax / insurance carry are unchanged (only an entered tax or insurance amount)');
  // 13. Through the real view: values written, marks, presets afterwards, untouched defaults left alone.
  class PE {
    constructor(id, o = {}) { Object.assign(this, { id, tagName: 'INPUT', type: 'text', value: '', defaultValue: '', checked: false, hidden: false, textContent: '', innerHTML: '', dataset: {}, style: {}, _h: {},
      classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, ...o }); }
    addEventListener(t, f) { (this._h[t] || (this._h[t] = [])).push(f); }
    dispatchEvent(e) { (this._h[e.type] || []).forEach((f) => f(e)); return true; }
    setAttribute() {} removeAttribute() {} getAttribute() { return null; } querySelector() { return null; } closest() { return null; } scrollIntoView() {}
  }
  const els = {}, forms = {};
  const HTML_DEF = { 'f-carry': '900', 'f-hold': '5', 'f-target': '40,000', 'l-vac': '5', 'b-vac': '5' };
  const mkf = (form, ids) => { forms[form] = ids.map((id) => (els[id] = new PE(id, { type: id === 'l-vac' || id === 'b-vac' ? 'number' : 'text', value: HTML_DEF[id] || '', defaultValue: HTML_DEF[id] || '' }))); };
  mkf('page-flip', ['f-addr', 'f-ask', 'f-arv', 'f-rep', 'f-loan', 'f-carry', 'f-hold', 'f-target']);
  mkf('rental-view-ltr', ['l-addr', 'l-price', 'l-rent', 'l-vac', 'l-tax', 'l-ins']);
  mkf('rental-view-brrr', ['b-addr', 'b-price', 'b-rehab', 'b-arv', 'b-rent', 'b-acqloan', 'b-vac', 'b-tax', 'b-ins']);
  for (const f of Object.keys(forms)) els[f] = new PE(f, { querySelectorAll: () => forms[f] });
  els['rf-assumption-list'] = new PE('rf-assumption-list', { querySelectorAll: () => [] });
  const auto = (id) => els[id] || (els[id] = new PE(id, { querySelectorAll: () => [] }));
  const hadDoc = 'document' in globalThis, oldDoc = globalThis.document, hadWin = 'window' in globalThis, oldWin = globalThis.window;
  globalThis.document = { getElementById: auto, querySelector: () => null, querySelectorAll: () => [], activeElement: null };
  globalThis.window = { scrollY: 0, scrollTo() {} };
  let market = MB;
  const preset = (t) => { const id = market ? market.id : null; if (!id) return; if (t === 'flip') FL.setFlipPreset(id, null); if (t === 'ltr') LT.setLtrPreset(id, null); };
  const V = await import('../docs/src/js/rapidFireView.js');
  const log = { modal: [] };
  V.initRapidFire({ showPage: (p) => { if (p === 'flip') preset('flip'); }, switchRentalView: (v) => preset(v), refreshMask: () => {}, back: () => false,
    // A stand-in for main.js clearNewDeal: HTML defaults, marks dropped, then the market preset (renderMarketSlots).
    clearDeal: (t) => { V.rfForgetCarry(t); for (const el of forms[t === 'flip' ? 'page-flip' : 'rental-view-' + t]) { el.value = el.defaultValue; el.dataset = {}; } preset(t); },
    reviewing: () => null, openModal: (id) => log.modal.push(id), closeModal: () => {}, getMarket: () => market });
  for (const t of ['flip', 'ltr', 'brrr']) V.rfForgetCarry(t);
  const type = (id, v) => { auto(id).value = v; auto(id).dispatchEvent(new Event('input')); };
  const assume = (key, unit, v) => els['rf-assumption-list'].dispatchEvent({ type: 'input', target: { id: 'rf-a-' + key, value: v, dataset: { rfKey: key, rfUnit: unit } } });
  const clearAll = () => { for (const [st, br] of [['flip', false], ['hold', false], ['hold', true]]) { V.rfUiSetStrategy(st); V.rfUiSetBrrrr(br); for (const a of R.RF_ASSUMPTIONS[R.rfPath(V.rapidFireState())]) assume(a.key, a.unit, ''); } };
  clearAll();
  V.rfUiSetStrategy('flip'); V.rfUiSetBrrrr(false);
  type('rf-price', '350,000'); type('rf-rep-low', '15,000'); type('rf-rep-high', '25,000'); type('rf-arv', '485,000'); type('rf-rent', '3,000');
  let r = V.rfOpenFullAnalyzer();
  // RE-PINNED 2026-12-10 (owner decision 1): the analyzer's own figure is no longer the market median's $2,150; Rapid Fire still never writes it.
  ok(r.status === 'opened' && els['f-carry'].value !== '2,150' && !els['f-carry'].dataset.userEdited && !r.fields.includes('f-carry'),
     'P13 Flip, no override, Myrtle Beach: f-carry is the analyzer\'s own figure (not the old $2,150 market median), not written by Rapid Fire and not marked (' + els['f-carry'].value + ')');
  assume('carry', '$', '1200'); r = V.rfOpenFullAnalyzer(); if (r.status === 'confirm') r = V.rfConfirmReplace();
  ok(r.status === 'opened' && els['f-carry'].value === '1,200' && els['f-carry'].dataset.userEdited === '1' && els['f-carry'].dataset.rfCarried === '1' && r.fields.includes('f-carry'),
     'P13b an entered holding cost ($1,200) reaches f-carry as the investor\'s own (userEdited + rfCarried) and survives the preset that runs after it');
  market = CLT; preset('flip');
  ok(els['f-carry'].value === '1,200', 'P13c a market change in the analyzer never replaces it');
  market = MB;
  V.rfUiSetStrategy('hold'); assume('vac', '%', '5.5');
  r = V.rfOpenFullAnalyzer(); if (r.status === 'confirm') r = V.rfConfirmReplace();
  ok(r.status === 'opened' && els['l-vac'].value === '5.5' && els['l-vac'].dataset.userEdited === '1' && els['l-vac'].dataset.rfCarried === '1' && FMT.parseNumOpt(els['l-vac'].value) === 5.5 && !FMT.inputIsIncomplete(els['l-vac']),
     'P13d an entered 5.5% vacancy reaches l-vac as 5.5 (not rounded to 6), marked the investor\'s own, and reads as a complete number');
  market = CLT; preset('ltr');
  ok(els['l-vac'].value === '5.5', 'P13e a market change in the analyzer never replaces the entered vacancy');
  market = MB; log.modal = [];
  r = V.rfOpenFullAnalyzer();
  ok(r.status === 'opened' && log.modal.length === 0 && els['l-vac'].value === '5.5' && els['l-vac'].dataset.rfCarried === '1',
     'P13f a carried vacancy is Rapid Fire\'s, not the investor\'s analyzer edit: the repeat transfer does not ask, and carries it again');
  assume('vac', '%', ''); assume('tax', '$', '4100');
  r = V.rfOpenFullAnalyzer(); if (r.status === 'confirm') r = V.rfConfirmReplace();
  ok(r.status === 'opened' && String(els['l-vac'].value) === '6' && !els['l-vac'].dataset.userEdited && els['l-tax'].value === '4,100' && els['l-tax'].dataset.userEdited === '1',
     'P13g vacancy back to default: l-vac is the analyzer\'s own 6% (not written, not marked); an entered tax still carries as before');
  V.rfUiSetBrrrr(true); assume('vac', '%', '7'); assume('carry', '$', '800');
  r = V.rfOpenFullAnalyzer(); if (r.status === 'confirm') r = V.rfConfirmReplace();
  ok(r.status === 'opened' && !r.fields.includes('b-vac') && els['b-vac'].value === '5' && !els['b-vac'].dataset.userEdited, 'P13h BRRRR is unchanged: an entered BRRRR vacancy or holding cost is not carried');
  // RF-P1 (D2 / F2): an entered $0 holding cost reaches f-carry as "0", the investor's own; the transfer note says what carries.
  clearAll(); V.rfUiSetStrategy('flip'); V.rfUiSetBrrrr(false); assume('carry', '$', '0');
  r = V.rfOpenFullAnalyzer(); if (r.status === 'confirm') r = V.rfConfirmReplace();
  ok(r.status === 'opened' && els['f-carry'].value === '0' && els['f-carry'].dataset.userEdited === '1' && els['f-carry'].dataset.rfCarried === '1' && FL.isExplicitZero(els['f-carry'].value) && r.fields.includes('f-carry'),
     'P13i (RF-P1 D2) an entered $0 holding cost reaches f-carry as "0" — a valid explicit zero, marked the investor\'s own — so the analyzer computes with $0 (dfp1 §Z)');
  // RF-P1 7j (GPT-approved positive provenance): the transfer marks the investor's entered holding cost as an entry
  // (zeroEntered), so the analyzer honors an entered $0; a transfer without an entered holding cost leaves f-carry unmarked.
  const markedZero = els['f-carry'].dataset.zeroEntered === '1' && FL.flipZeroEntered('f-carry');
  assume('carry', '$', ''); r = V.rfOpenFullAnalyzer(); if (r.status === 'confirm') r = V.rfConfirmReplace();
  const unmarkedNoEntry = r.status === 'opened' && !els['f-carry'].dataset.zeroEntered && !FL.flipZeroEntered('f-carry');
  assume('carry', '$', '0'); r = V.rfOpenFullAnalyzer(); if (r.status === 'confirm') r = V.rfConfirmReplace();
  ok(markedZero && unmarkedNoEntry && r.status === 'opened' && els['f-carry'].value === '0' && els['f-carry'].dataset.zeroEntered === '1',
     'P13l (RF-P1 7j) Rapid Fire\'s entered $0 holding cost reaches f-carry with positive entry provenance (zeroEntered), so the analyzer honors it (dfp1 Z7 / Y11: $59,938); with no entered holding cost the field carries no mark');
  const fullNote = () => auto('rf-full-note').textContent;
  // Re-pinned 2026-12-21 (owner phone audit, RF-02): the note under "Open the full analyzer" is ONE line saying what carries. It
  // ran to six lines of fine print on a phone (the "each transfer starts a new analysis" and "its other assumptions are its own"
  // sentences). The behaviour those sentences described is unchanged and still pinned (P12b, P13l, the L and M sections).
  ok(fullNote() === 'Carries your price, ARV, high repair estimate and the illustrative loan.',
     'P13j the Flip transfer note is one line saying what carries');
  V.rfUiSetStrategy('hold'); const holdNote = fullNote(); V.rfUiSetBrrrr(true); const brrrNote = fullNote(); V.rfUiSetBrrrr(false);
  ok(/^Carries your price, rent[^.]*\. Taxes and insurance carry only if you entered them here\.$/.test(holdNote) && /^Carries your price, ARV, rent, high repair estimate and the illustrative purchase loan\.[^.]*( The BRRRR analyzer needs a rehab amount above \$0 to run\.)? Taxes and insurance carry only if you entered them here\.$/.test(brrrNote),
     'P13k the Hold and BRRRR notes are one line each: what carries, and that tax and insurance carry only if entered');
  clearAll(); V.rfUiSetStrategy('flip'); V.rfUiSetBrrrr(false);
  for (const t of ['flip', 'ltr', 'brrr']) V.rfForgetCarry(t);
  if (hadDoc) globalThis.document = oldDoc; else delete globalThis.document;
  if (hadWin) globalThis.window = oldWin; else delete globalThis.window;
  ok(/const put = \(el, v, own, exact = false\) => \{\n    el\.value = v === '' \? '' : exact \? String\(v\) : Math\.round\(v\)\.toLocaleString\('en-US'\);/.test(viewSrc)
     && /for \(const \[id, a\] of Object\.entries\(rfAssumptionCarry\(_state\)\)\) \{ const el = \$\(id\); if \(el\) \{ put\(el, a\.value, true, a\.exact\); el\.dataset\.zeroEntered = '1'; written\.push\(el\); \} \}/.test(viewSrc),
     'P14 the transfer writes a carried percent exactly and every other carried amount as before (7j: an entered holding cost / vacancy also carries the positive entry mark)'); }

console.log('— §Q RF-P1: explicit zero, the transfer note and row notes, stale confirmations (Dan / GPT D1–D7, 2026-12-02) —');
{ const MK = await import('../docs/src/js/markets.js');
  const FL = await import('../docs/src/js/flip.js');
  const LT = await import('../docs/src/js/ltr.js');
  const VF = await import('../docs/src/js/rapidFireView.js');
  const MB = { id: 'myrtle-beach-sc', label: 'Myrtle Beach, SC', taxRate: MK.LTR_MARKETS['myrtle-beach-sc']?.taxRate, flipCarry: FL.flipCarryForMarket('myrtle-beach-sc'), vacPct: LT.ltrVacancyPct('myrtle-beach-sc') };
  const aaron = () => { let s = R.rfInitialState(); for (const [k, v] of Object.entries({ price: 350000, repLow: 15000, repHigh: 25000, arv: 485000, rent: 3000 })) s = R.rfSetField(s, k, v); return s; };
  const at = (s, m) => R.rfSetMarket(s, m), hold = (s) => R.rfSetStrategy(s, 'hold');
  const A = (s, path, key) => R.rfAssumptions(s, path).find((x) => x.key === key);
  // Q1 the explicit-zero rule: a numeric-literal zero only; a parser's fallback 0 is never one.
  const Z = ['0', '0.0', '00', '$0', ' 0 ', '0.00', '.0', '-0', '+0', '0,000'];
  const NZ = ['', ' ', 'abc', '0a', 'a0', '1', '0.5', '10', '$900', '1e0', '0x0', '.', '-', 'O', null, undefined];
  ok(Z.every((v) => FL.isExplicitZero(v)) && !NZ.some((v) => FL.isExplicitZero(v)) && JSON.stringify(FL.FLIP_ZERO_OK) === '["f-carry","f-cc1","f-cc2","f-rate","f-points"]' && Object.isFrozen(FL.FLIP_ZERO_OK),
     'Q1 a valid explicit zero is a numeric-literal 0 ($, commas and spaces allowed); blank, malformed and non-zero text are not; exactly the five zero-valid Flip fields (not hold, not the target)');
  // Q2 Aaron's example: an entered $0 holding cost in Rapid Fire.
  const s0 = R.rfSetOverride(at(aaron(), MB), 'flip', 'carry', 0);
  const s05 = R.rfSetOverride(s0, 'flip', 'sellCost', 5);   // 2026-12-10: Aaron's figures were at 5% selling costs; the default is now 6%
  ok(VF.rfFormatValue('profit', R.rapidFireModel(s05).results.find((x) => x.key === 'profit').value) === '$59,938 – $69,938'
     && JSON.stringify(R.rfAssumptionCarry(s0)) === '{"f-carry":{"value":0,"exact":false}}',
     'Q2 Rapid Fire, $0 entered (Myrtle Beach): profit $59,938 – $69,938, and the $0 is carried to f-carry (the analyzer then computes $59,938 at $25,000 repairs — dfp1 Z7)');
  // Q3 H8 — an entered value says it is the investor's and names the estimate it replaced; defaults read as before.
  // RE-PINNED 2026-12-10 (owner decision 1): the figure an entry replaced is now the property-based estimate (Myrtle Beach: tax 0.5% of
  // $350,000 a year + $425 = $571; no market: the 1.25% placeholder + $425 = $790), no longer $2,150 / $900.
  ok(A(R.rfSetOverride(at(aaron(), MB), 'flip', 'carry', 1200), 'flip', 'carry').note === 'Your entry · Market estimate: Myrtle Beach, SC was $571'
     && A(R.rfSetOverride(hold(at(aaron(), MB)), 'hold', 'vac', 5.5), 'hold', 'vac').note === 'Your entry · Market estimate: Myrtle Beach, SC was 6%'
     && A(s0, 'flip', 'carry').note === 'Your entry · Market estimate: Myrtle Beach, SC was $571'
     && A(R.rfSetOverride(aaron(), 'flip', 'carry', 0), 'flip', 'carry').note === 'Your entry · DealFit default was $790'
     && A(R.rfSetOverride(hold(aaron()), 'hold', 'vac', 5), 'hold', 'vac').note === 'Your entry · DealFit default was 5%',
     'Q3 (H8) an entered holding cost / vacancy reads "Your entry · Market estimate: <market> was <figure>" or "Your entry · DealFit default was <figure>" (also when it equals the default)');
  ok(A(at(aaron(), MB), 'flip', 'carry').note === 'Estimate: property tax 0.5% of purchase price a year (Myrtle Beach, SC market rate) + $425 insurance, utilities & upkeep (placeholders) · same starting figure as the full analyzer'
     && A(aaron(), 'flip', 'carry').note === 'Estimate: property tax 1.25% of purchase price a year (flat placeholder) + $425 insurance, utilities & upkeep (placeholders) · same starting figure as the full analyzer'   /* RE-PINNED 2026-12-10 */
     && A(R.rfSetOverride(at(aaron(), MB), 'flip', 'holdMonths', 6), 'flip', 'holdMonths').note === A(at(aaron(), MB), 'flip', 'holdMonths').note,
     'Q3b (H8) untouched rows keep the RF-P2 labels; other rows are unchanged');
  ok(R.RF_FULL_NOTE_END.flip === 'A holding cost you enter here carries over; otherwise the full analyzer starts from the same holding cost shown here. Its other assumptions are its own.'
     && R.RF_FULL_NOTE_END.ltr === 'A vacancy you enter here carries over; otherwise the full analyzer starts from the same vacancy shown here. Its other assumptions are its own.'
     && R.RF_FULL_NOTE_END.brrr === 'The full analyzer uses its own assumptions.' && Object.isFrozen(R.RF_FULL_NOTE_END)
     && !/qualif|approv|guarantee|lender/i.test(Object.values(R.RF_FULL_NOTE_END).join(' ')),
     'Q4 (F2) the approved sentences, word for word; BRRRR unchanged; no approval / qualification wording');
  // Q5 H1 — every dismissal drops the pending transfer; a stale confirmation never transfers.
  const cbs = []; const hadMO = 'MutationObserver' in globalThis, oldMO = globalThis.MutationObserver;
  globalThis.MutationObserver = class { constructor(cb) { this.cb = cb; cbs.push(this); } observe(t) { this.t = t; } };
  const cls = new Set();
  const sheet = { id: 'modal-rf-replace', dataset: {}, classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c) } };
  const fire = () => cbs.forEach((o) => { if (o.t === sheet) o.cb([]); });     // the observer's callback (a microtask in a browser)
  class FE { constructor(id) { Object.assign(this, { id, tagName: 'INPUT', type: 'text', value: '', defaultValue: '', dataset: {}, _h: {}, hidden: false, textContent: '' }); }
    addEventListener(t, f) { (this._h[t] || (this._h[t] = [])).push(f); } dispatchEvent(e) { (this._h[e.type] || []).forEach((f) => f(e)); return true; } setAttribute() {} removeAttribute() {} }
  const els = { 'modal-rf-replace': sheet }; const form = ['l-addr', 'l-price', 'l-rent', 'l-tax', 'l-ins'].map((id) => (els[id] = new FE(id)));
  els['rental-view-ltr'] = { querySelectorAll: () => form };
  for (const id of ['rf-price', 'rf-rep-low', 'rf-rep-high', 'rf-arv', 'rf-rent', 'rf-carried-ltr', 'rf-replace-text']) els[id] = new FE(id);
  const hadDoc = 'document' in globalThis, oldDoc = globalThis.document;
  globalThis.document = { getElementById: (id) => els[id] || null, activeElement: null };
  let clears = 0;
  VF.initRapidFire({ showPage: () => {}, switchRentalView: () => {}, refreshMask: () => {}, reviewing: () => null, getMarket: () => null,
    clearDeal: (t) => { clears++; VF.rfForgetCarry(t); for (const e of form) { e.value = ''; e.dataset = {}; } },
    openModal: (id) => { if (id === 'modal-rf-replace') sheet.classList.add('active'); },
    closeModal: (id) => { if (id === 'modal-rf-replace') sheet.classList.remove('active'); } });   // main.js closeModal removes "active"
  for (const t of ['flip', 'ltr', 'brrr']) VF.rfForgetCarry(t);
  VF.rfUiSetStrategy('hold'); VF.rfUiSetBrrrr(false);
  for (const [id, v] of [['rf-price', '350,000'], ['rf-rep-low', '15,000'], ['rf-rep-high', '25,000'], ['rf-arv', '485,000'], ['rf-rent', '3,000']]) { els[id].value = v; els[id].dispatchEvent(new Event('input')); }
  const edit = () => { els['l-tax'].value = '4,000'; els['l-tax'].dataset.rfInvestor = '1'; };
  const dismissals = [['Escape / Back / backdrop (class removed, observer ran)', () => { sheet.classList.remove('active'); fire(); }],
                      ['a dismissal whose observer has not run yet', () => { sheet.classList.remove('active'); }]];
  for (const [how, dismiss] of dismissals) {
    VF.rfOpenFullAnalyzer({ confirmed: true }); edit();
    const n = clears; const open = VF.rfOpenFullAnalyzer();
    dismiss();
    const stale = VF.rfConfirmReplace();
    ok(open.status === 'confirm' && stale.status === 'none' && clears === n && els['l-tax'].value === '4,000',
       'Q5 (H1) ' + how + ': a later "Start new analysis" is stale — it transfers nothing and the investor\'s edit stays');
  }
  VF.rfOpenFullAnalyzer({ confirmed: true }); edit(); let n5 = clears; VF.rfOpenFullAnalyzer(); VF.rfCancelReplace();
  ok(VF.rfConfirmReplace().status === 'none' && clears === n5, 'Q5c (H1) after "Keep what\'s there" a stale confirmation transfers nothing');
  n5 = clears; const again = VF.rfOpenFullAnalyzer(); const conf = VF.rfConfirmReplace();
  ok(again.status === 'confirm' && conf.status === 'opened' && clears === n5 + 1 && !cls.has('active'), 'Q5d (H1) a confirmation made while the sheet is open still starts the new analysis (one transfer) and closes the sheet');
  ok(VF.rfConfirmReplace().status === 'none' && clears === n5 + 1, 'Q5e (H1) a second, repeated confirmation is stale: no second transfer');
  ok(/const armed = _pendingTransfer && !\(_sheet && !_sheet\.classList\.contains\('active'\)\);\n  _pendingTransfer = false;\n  if \(_deps\.closeModal\) _deps\.closeModal\('modal-rf-replace'\);/.test(viewSrc.replace(/\r\n/g, '\n'))
     && /new MutationObserver\(\(\) => \{ if \(!s\.classList\.contains\('active'\)\) _pendingTransfer = false; \}\)\.observe\(s, \{ attributes: true, attributeFilter: \['class'\] \}\);/.test(viewSrc)
     && /watchSheet\(\);   \/\/ RF-P1 H1/.test(viewSrc) && /if \(e\.target === m && !m\.dataset\.required\) closeModal\(m\.id\);/.test(rd('docs/src/js/main.js')),
     'Q6 (H1) the mechanism is pinned: the pending flag is taken before the sheet closes, a confirmation counts only while the sheet is open, and every dismissal (all through main.js closeModal) clears it');
  for (const t of ['flip', 'ltr', 'brrr']) VF.rfForgetCarry(t);
  if (hadDoc) globalThis.document = oldDoc; else delete globalThis.document;
  if (hadMO) globalThis.MutationObserver = oldMO; else delete globalThis.MutationObserver; }

console.log(`\nrapidfire: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
