// ─── Aspire 05 · rental and refinance accuracy (2026-12-26) ──────────────────
// A read-only review of the rental and BRRRR results (GPT's Aspire 05 brief, relayed by the owner) reproduced every test
// figure and found four faults, corrected in one wave:
//   1. a refinance that does not cover the purchase loan AND its own costs printed "only −4.3% of your capital comes back";
//   2. with all cash recovered, cash-on-cash printed "∞", even beside a negative annual cash flow;
//   3. the cash a refinance returns had two names ("Cash back at refinance" / "Cash out at refinance");
//   4. the seasoning months changed no figure: a 4-month rehab with 12 months of seasoning counted 4 months of interest.
// Plus: the Guide says a lender may calculate DSCR differently. No verdict class, funding rule or investor target moves;
// the only figures that move are item 4's, and only when the seasoning is longer than the rehab period.
// Every fixture is synthetic. Run: node --import ./tests/_hooks/register-stubs.mjs tests/aspire05.test.mjs
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const JS = pathToFileURL(join(ROOT, 'docs', 'src', 'js') + '/').href;
const src = (rel) => readFileSync(join(ROOT, rel), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('  FAIL: ' + msg); } };
const near = (a, b, tol = 0.51) => Math.abs(a - b) <= tol;

const F = await import(JS + 'finance.js');
const S = await import(JS + 'strFinance.js');
const DS = await import(JS + 'dealStats.js');
const BL = await import(JS + 'bottomLine.js');
const SV = await import(JS + 'sharedView.js');
const SH = await import(JS + 'share.js');
const GT = await import(JS + 'guideTerms.js');
const brrrSrc = src('docs/src/js/brrr.js'), html = src('docs/index.html');

// ── §A · the annual fixture (unchanged behaviour, pinned so it stays reproducible) ──
// Gross potential rent 120,000 · vacancy 6,000 · other collection loss 3,000 · verified other income 2,000 · operating
// expenses 48,000 · debt service 50,000 · reserve 5,000. DealFit has ONE rent box and ONE vacancy box, so the two losses
// and the other income are folded into the vacancy rate: (6,000 + 3,000 − 2,000) ÷ 120,000.
const payFactor = (r, yrs) => { const i = r / 12, n = yrs * 12; return (i * Math.pow(1 + i, n)) / (Math.pow(1 + i, n) - 1); };
const loan50k = 50000 / 12 / payFactor(0.0725, 30);
const ltrBase = { price: loan50k / 0.75, rentMo: 10000, units: 1, down: 25, selfManage: true, maint: 0, tax: 30000, ins: 18000, rate: 7.25, amort: 30, points: 0, cc: 0, target: 8,
  vac: 7000 / 120000 * 100, capex: 5000 / 120000 * 100 };
{ const m = F.computeLtr(ltrBase);
  ok(near(m.EGI, 113000) && near(m.opEx, 48000) && near(m.NOI, 65000) && near(m.debtYr, 50000) && near(m.dscr, 1.30, 0.0001) && near(m.capexRes, 5000) && near(m.cashFlowYr, 10000),
     'A1 the fixture reproduces: income 113,000, NOI 65,000, DSCR 1.30, cash 10,000 after the 5,000 reserve');
  // Management on collected rent, maintenance on scheduled rent: 8% × 113,000 + 5% × 120,000 + 20,000 + 12,960 = 48,000. Nothing counted twice.
  const p = F.computeLtr({ ...ltrBase, selfManage: false, pm: 8, maint: 5, tax: 20000, ins: 12960 });
  ok(near(p.opEx, 48000) && near(p.NOI, 65000), 'A2 management is charged on collected rent and maintenance on scheduled rent, each once');
  // Expenses 10% higher: NOI 60,200, DSCR 1.204, cash 5,200.
  const e = F.computeLtr({ ...ltrBase, tax: 33000, ins: 19800 });
  ok(near(e.NOI, 60200) && near(e.dscr, 1.204, 0.0001) && near(e.cashFlowYr, 5200), 'A3 expenses 10% higher: NOI 60,200, DSCR 1.20, cash 5,200');
  // The built-in stress test against a hand calculation: rent −5%, vacancy +3 points, rate +0.5%.
  const sEgi = 114000 * (1 - (7000 / 120000 + 0.03)), sDebt = loan50k * payFactor(0.0775, 30) * 12;
  ok(near(m.stressedDscr, (sEgi - 48000) / sDebt, 0.0001) && near(m.stressedCfMo, (sEgi - 48000 - sDebt - 114000 * 5000 / 120000) / 12, 0.01), 'A4 the Long-Term stress test matches a hand calculation');
  // All cash: no loan, no DSCR, no divide by zero.
  const c = F.computeLtr({ ...ltrBase, down: 100 });
  ok(c.loan === 0 && c.dscr === null && Number.isFinite(c.coc) && Number.isFinite(c.cashFlowYr), 'A5 all cash: DSCR is absent (not zero, not infinite) and every figure is finite');
  const s = S.computeStr({ price: loan50k / 0.75, rent: 120000, down: 0.25, occ: 113000 / 120000, mgmt: 0, pm: 0, tax: 48000, maint: 0, furnish: 0, tgtCoc: 8, interestRate: 0.0725 });
  ok(near(s.effRent, 113000) && near(s.noi, 65000) && near(s.dscr, 1.30, 0.0001), 'A6 Short-Term reproduces the same income, NOI and DSCR');
}

// ── §B · the refinance fixtures ──────────────────────────────────────────────
// All-in cost 470,000 with a 390,000 purchase loan = 80,000 of the investor's cash (no interest, points, closing or
// holding costs, so the capital measure is the simple one). Refinance costs 10,000.
const rentSide = { rent: 10000, vac: 7000 / 120000 * 100, selfManage: true, maint: 0, tax: 30000, ins: 18000, capex: 5000 / 120000 * 100, units: 1 };
const acq = { price: 400000, rehab: 70000, contingency: 0, cc: 0, hold: 6, carry: 0, acqLoan: 390000, acqRate: 0, acqPoints: 0, arv: 600000, refiRate: 7, refiAmort: 30 };
const refi = (loan, extra = {}) => F.computeBrrr({ ...acq, ...rentSide, refiLtv: loan / 600000 * 100, reficost: 10000 / loan * 100, ...extra });
{ const m = refi(450000);
  ok(near(m.cashInvested, 80000) && near(m.refiLoan, 450000) && near(m.cashOut, 50000) && near(m.capitalLeft, 30000) && near(m.cashRecoveredPct, 62.5, 0.001),
     'B1 450,000 against a 390,000 payoff and 10,000 of costs: 50,000 comes back, the new debt is 450,000 and 30,000 of the 80,000 stays in');
  // Property equity after the refinance is a different thing from the cash left in: 600,000 − 450,000 = 150,000.
  ok(near(m.postRefiEquity, 150000) && near(m.equityCreated, 130000) && near(m.postRefiEquity, m.capitalLeft + m.equityCreated - m.refiCosts),
     'B2 equity after the refinance (150,000) is not the cash left in (30,000): equity = cash left + equity created − refinance costs');
  ok(near(m.cashFlowYr, m.NOI - m.refiDebtYr - m.capexRes) && near(m.postRefiCoC, m.cashFlowYr / m.capitalLeft * 100, 0.0001),
     'B3 the return after the refinance is rental cash flow ÷ the cash left in: the borrowed cash is not counted as income or profit');
  ok(/'Cash left in deal'/.test(brrrSrc) && /'Equity created \(ARV − all-in cost\)'/.test(brrrSrc), 'B4 the calculator keeps "Cash left in deal" and "Equity created" as two rows');
}
{ // 1 · the loan covers the payoff but not the costs: 395,000 against 390,000 + 10,000 → 5,000 needed.
  const m = refi(395000), v = F.brrrVerdict(m);
  ok(near(m.cashOut, -5000) && near(m.capitalLeft, 85000), 'C1 a 395,000 loan leaves the refinance 5,000 short; 85,000 of cash is then in the deal');
  ok(v.cls === 'warm' && v.verdict === 'Partial BRRRR — Capital Trapped or Tight', 'C2 the class of this deal is decided exactly as before (reported separately: it is graded Needs Review, not "breaks")');
  ok(/the refinance comes up about \$5,000 short of your purchase loan and the refinance costs \(est\.\), so no cash comes back and you would bring that amount to the refinance/.test(v.vsub)
     && !/of your capital comes back/.test(v.vsub) && !/-\d/.test(v.vsub) && !/−\d+(\.\d+)?%/.test(v.vsub), 'C3 the sentence names the 5,000 and prints no negative "capital comes back": ' + v.vsub);
  // The 380,000 loan of the brief: 20,000 needed. Still "breaks", now with the amount.
  const m2 = refi(380000), v2 = F.brrrVerdict(m2);
  ok(near(m2.cashOut, -20000) && near(m2.capitalLeft, 100000) && v2.cls === 'pass' && /You would need to bring about \$20,000 \(est\.\) to the refinance\./.test(v2.vsub) && /doesn't cover your \$390,000 acquisition loan and the refinance costs/.test(v2.vsub),
     'C4 a 380,000 loan: still "BRRRR Breaks", and the sentence names the 20,000 to bring: ' + v2.vsub);
  // Every screen: one name, a plain amount, no negative "cash out" and no negative percentage.
  const st = DS.buildDealStats('brrr', { dscr: m.dscr, capitalLeft: m.capitalLeft, cashRecoveredPct: m.cashRecoveredPct, cashOut: m.cashOut });
  ok(st[2].l === 'Cash needed at refinance' && st[2].v === '$5,000' && st[2].cls === 'bad' && st[1].l === 'Cash left in deal' && st[1].v === '$85,000', 'C5 the saved card and shared page tiles: "Cash needed at refinance $5,000"');
  ok(DS.refiCashStat(50000).l === 'Cash out at refinance' && DS.refiCashStat(50000).v === '$50,000' && DS.refiCashStat(0).l === 'Cash out at refinance' && DS.cashRecoveredText({ cashOut: -5000, cashRecoveredPct: -6.25 }) === 'None'
     && DS.cashRecoveredText({ cashRecoveredPct: 62.5 }) === '62.5%', 'C6 cash that comes back keeps the one name; "Cash recovered" reads None when cash is needed and is unchanged otherwise (a record with no cashOut included)');
  const rec = { ...acq, ...rentSide, price: m.price, rehabTotal: m.rehabTotal, allInCost: m.allInCost, cashInvested: m.cashInvested, refiLoan: m.refiLoan, refiCosts: m.refiCosts, cashOut: m.cashOut, capitalLeft: m.capitalLeft,
    cashRecoveredPct: m.cashRecoveredPct, dscr: m.dscr, cashFlowMo: m.cashFlowMo, refiDebtYr: m.refiDebtYr, insStatus: 'entered', taxStatus: 'entered' };
  const page = SV.buildSharedDealHTML({ name: 'Synthetic', type: 'brrr', verdict: v.verdict, cls: v.cls, date: 'Dec 26, 2026', stats: [], data: rec });
  ok(/Cash needed at refinance \(est\.\)<\/span><span class="dv">\$5,000</.test(page) && !/Cash out at refinance/.test(page) && !/−\$5,000/.test(page) && !/\$-5,000/.test(page) && /plus \$5,000 more at the refinance/.test(page),
     'C7 the shared page: "Cash needed at refinance (est.) $5,000", and the bottom line still says "plus $5,000 more at the refinance"');
  const sum = SH.buildDealSummaryText({ name: 'Synthetic', type: 'brrr', verdict: v.verdict, data: rec });
  ok(/Cash needed at refinance: \$5,000/.test(sum) && !/Cash recovered/.test(sum), 'C8 the copied summary says "Cash needed at refinance: $5,000"');
  const good = SH.buildDealSummaryText({ name: 'Synthetic', type: 'brrr', verdict: 'x', data: { ...rec, cashOut: 50000, capitalLeft: 30000, cashRecoveredPct: 62.5 } });
  ok(/Cash recovered: 62\.5%/.test(good) && !/Cash needed/.test(good), 'C9 a refinance that returns cash reads as before in the summary');
  ok(BL.bottomLine('brrr', rec).some((r) => r.sub === 'plus $5,000 more at the refinance'), 'C10 the bottom line names the same 5,000');
  // The calculator's own rows and tile, by source (they are built in the page).
  ok(/const refiCash = refiCashStat\(m\.cashOut\);/.test(brrrSrc) && /refiCash\.needed \? \{ label: 'Cash Needed at Refinance', val: refiCash\.v, cls: 'bad', est: true \}/.test(brrrSrc)
     && /refiCash\.needed \? \{ l: refiCash\.l \+ ' \(est\.\)', v: refiCash\.v, color: 'var\(--danger\)' \} : \{ l: refiCash\.l, v: refiCash\.v \}/.test(brrrSrc) && /\{ l: 'Cash recovered',\s+v: cashRecoveredText\(m\) \}/.test(brrrSrc),
     'C11 the calculator shows the same name and amount in its tile and its breakdown');
}
{ // 3 · one name everywhere.
  const all = ['brrr.js', 'pipeline.js', 'sharedView.js', 'share.js', 'dealStats.js', 'guideTerms.js', 'bottomLine.js'].map((f) => src('docs/src/js/' + f)).join('\n') + html;
  ok(!/Cash back at refinance/i.test(all) && /'Cash out at refinance'/.test(src('docs/src/js/dealStats.js')) && /cash out at refinance/.test(src('docs/brrrr-calculator/index.html')),
     'D1 "Cash back at refinance" is gone: the calculator, the card, the shared page and the landing page all say "Cash out at refinance"');
  const ex = GT.explainTerm('refi', { results: { brrr: { refiLoan: 395000, cashOut: -5000 } } }, 'brrr');
  ok(/Below zero, it is cash you bring to the refinance\./.test(GT.GUIDE_TERMS.refi.calc), 'D2 the Guide says what a figure below zero means');
  void ex;
}
{ // 2 · all cash recovered: no "∞", no "infinite return", and the real cash flow stays in view.
  const full = F.computeBrrr({ ...acq, ...rentSide, price: 370000, refiLtv: 75, reficost: 10000 / 450000 * 100 });   // 50,000 in, 50,000 back
  const v = F.brrrVerdict(full);
  ok(near(full.capitalLeft, 0, 0.001) && v.cls === 'hot' && /All of your cash came back out, so none of it is left in the deal\./.test(v.vsub) && !/infinite/i.test(v.vsub) && !/more than you put in/.test(v.vsub),
     'E1 exactly all cash back: the sentence says so, and no longer says "more than you put in" or "infinite-return": ' + v.vsub);
  const over = F.computeBrrr({ ...acq, ...rentSide, price: 360000, refiLtv: 75, reficost: 10000 / 450000 * 100 }), vo = F.brrrVerdict(over);
  ok(near(over.capitalLeft, -10000) && vo.cls === 'hot' && /More cash came back than you put in \(about \$10,000 more, est\.\), so none of your cash is left in the deal\./.test(vo.vsub) && !/infinite/i.test(vo.vsub),
     'E2 more than all cash back: the extra is named in dollars, with no "infinite return": ' + vo.vsub);
  // Weak rent: more than all cash back, but the rent does not cover the loan. The cash flow is negative and stays shown.
  const weak = F.computeBrrr({ ...acq, ...rentSide, rent: 7000, price: 360000, refiLtv: 75, reficost: 10000 / 450000 * 100 });
  ok(weak.capitalLeft < 0 && weak.cashFlowYr < 0 && F.brrrVerdict(weak).cls === 'pass', 'E3 fixture: cash all recovered with a negative annual cash flow (still "not a deal", as before)');
  ok(/m\.postRefiCoC === Infinity \? 'n\/a \(all cash recovered\)' : pct\(m\.postRefiCoC\)/.test(brrrSrc) && !/∞/.test(brrrSrc) && /\{ l: 'Net cash flow \(annual\)', v: insP \? insP\.pendingText : fmt\(m\.cashFlowYr\)/.test(brrrSrc),
     'E4 the calculator prints "n/a (all cash recovered)" for cash-on-cash and keeps the annual cash flow row, negative or not');
  ok(!/∞|infinite/i.test(src('docs/src/js/finance.js').slice(src('docs/src/js/finance.js').indexOf('export function brrrVerdict'))), 'E5 no "infinite" wording is left in the BRRRR verdict');
  ok(/Not applicable once all your cash is back out\./.test(GT.GUIDE_TERMS.coc.calc.brrr) && GT.explainTerm('coc', { results: { brrr: { cashFlowYr: -8000, capitalLeft: -10000 } } }, 'brrr') !== undefined,
     'E6 the Guide says cash-on-cash does not apply once all the cash is back out');
}
{ // 4 · seasoning. The refinance cannot happen before the seasoning months are up: interest and holding costs run until then.
  const base = { price: 400000, rehab: 60000, contingency: 10, cc: 2, carry: 800, acqLoan: 390000, acqRate: 10, acqPoints: 2, ...rentSide, arv: 600000, refiLtv: 75, reficost: 3, refiRate: 7, refiAmort: 30 };
  const a = F.computeBrrr({ ...base, hold: 4, season: 12 });
  // 12 months: interest 390,000 × 10% = 39,000 (it was 13,000 for 4 months); holding 800 × 12 = 9,600 (it was 3,200).
  ok(a.monthsToRefi === 12 && a.hold === 4 && near(a.acqInterest, 39000) && near(a.carryTotal, 9600) && near(a.allInCost, 400000 + 66000 + 8000 + 9600 + 39000 + 7800) && near(a.cashInvested, a.allInCost - 390000),
     'F1 a 4-month rehab with 12 months of seasoning counts 12 months of interest (39,000) and holding costs (9,600)');
  const b = F.computeBrrr({ ...base, hold: 12, season: 12 });
  ok(['allInCost', 'cashInvested', 'cashOut', 'capitalLeft', 'cashRecoveredPct', 'equityCreated', 'postRefiCoC', 'stressedCapitalLeftPct', 'marginOfSafety'].every((k) => a[k] === b[k]),
     'F2 every dependent figure equals the same deal entered as a 12-month hold');
  // Seasoning at or below the rehab period: nothing moves (the common case: both boxes at their default of 6).
  const d6 = F.computeBrrr({ ...base, hold: 6 }), d63 = F.computeBrrr({ ...base, hold: 6, season: 3 }), d60 = F.computeBrrr({ ...base, hold: 6, season: 0 });
  ok(d6.monthsToRefi === 6 && near(d6.acqInterest, 19500) && near(d6.carryTotal, 4800) && d63.allInCost === d6.allInCost && d60.allInCost === d6.allInCost && d63.monthsToRefi === 6,
     'F3 seasoning at or below the rehab period changes nothing: 6 and 6 is 6 months, as before');
  // A blank seasoning box is 6 months (its default), so a 3-month rehab is counted to month 6.
  const d3 = F.computeBrrr({ ...base, hold: 3 });
  ok(d3.monthsToRefi === 6 && near(d3.acqInterest, 19500), 'F4 a 3-month rehab with the default 6 months of seasoning is counted to month 6');
  ok(F.computeBrrr({ ...base, hold: 4, season: NaN }).monthsToRefi === 4 && F.computeBrrr({ ...base, hold: 4, season: -3 }).monthsToRefi === 4, 'F5 an unusable seasoning figure falls back to the rehab period');
  // The rental side after the refinance does not depend on the wait.
  ok(a.NOI === d6.NOI && a.refiDebtYr === d6.refiDebtYr && a.dscr === d6.dscr && a.cashFlowYr === d6.cashFlowYr && a.cashOut === d6.cashOut, 'F6 the wait changes the cash invested, not the refinance loan or the rental figures');
  ok(/const toRefi   = m\.monthsToRefi > m\.hold;/.test(brrrSrc) && /'Holding costs \(' \+ m\.monthsToRefi \+ ' mo' \+ \(toRefi \? ', until the refinance' : ''\) \+ '\)'/.test(brrrSrc)
     && /'Purchase loan interest' \+ \(toRefi \? ' \(' \+ m\.monthsToRefi \+ ' mo\)' : ''\) \+ ' \+ points \(est\.\)'/.test(brrrSrc), 'F7 the breakdown names the months it counted, and says "until the refinance" when the seasoning set them');
  ok(/If this is longer than the rehab period, loan interest and holding costs are counted until then\./.test(html) && /Taxes\/insurance\/utilities until the refinance\./.test(html)
     && /assumes the refinance happens once both your rehab period and these months \(6 by default\) are over/.test(GT.GUIDE_TERMS.seasoning.calc) && /Rent collected while you wait is not counted\./.test(GT.GUIDE_TERMS.seasoning.calc)
     && !/DealFit uses the months you enter/.test(GT.GUIDE_TERMS.seasoning.calc), 'F8 the seasoning hint and the Guide say what the months do (the Guide used to say DealFit "uses" them when it did not)');
}
{ // 5 · a lender may calculate DSCR differently. DealFit's own formula is untouched.
  ok(/may calculate it differently \(many compare the rent with the full payment, including taxes and insurance\), so a lender’s figure can differ from DealFit’s\./.test(GT.GUIDE_TERMS.dscr.why)
     && GT.GUIDE_TERMS.dscr.calc === 'NOI ÷ a year of principal and interest payments. All cash: no loan, so no DSCR.' && /may calculate DSCR differently, so a lender's figure can differ from DealFit's\./.test(html)
     && /<div class="gi-val">NOI ÷ Annual Principal &amp; Interest<\/div>/.test(html), 'G1 the Guide says a lender may calculate DSCR differently; DealFit\'s formula (NOI ÷ principal and interest) is as it was');
  // On the fixture: DealFit 1.30; rent ÷ (payment + taxes + insurance) = 120,000 ÷ 98,000 = 1.22. Both are right; they measure different things.
  ok(near(F.computeLtr(ltrBase).dscr, 1.30, 0.0001) && near(120000 / (50000 + 30000 + 18000), 1.2245, 0.0001), 'G2 the fixture shows why: 1.30 by DealFit\'s formula, 1.22 as rent ÷ full payment');
}
{ // What must NOT move: classes and funding rule on deals this wave does not touch.
  const m = refi(450000), v = F.brrrVerdict(m);
  ok(v.cls === 'warm' && /62\.5% recovered/.test(v.vsub), 'H1 a refinance that returns cash keeps its class and its sentence');
  ok(F.qualifiesForCpcBrrr({ loan: 450000, ltv: 0.75, dscr: 1.5 }) === true && F.qualifiesForCpcBrrr({ loan: 90000, ltv: 0.75, dscr: 1.5 }) === false, 'H2 the funding rule is untouched');
}

console.log(`aspire05: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
