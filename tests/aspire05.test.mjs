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
  ok(near(m2.cashOut, -20000) && near(m2.capitalLeft, 100000) && v2.cls === 'pass' && /You would need to bring about \$20,000 \(est\.\) to the refinance\./.test(v2.vsub) && /^The refinance loan \(about \$380,000\) doesn't cover your \$390,000 purchase loan and the refinance costs\./.test(v2.vsub) && !/acquisition loan|The refi \(/.test(v2.vsub),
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
     && /refiCash\.needed \? \{ l: refiCash\.l \+ ' \(est\.\)', v: refiCash\.v, color: 'var\(--danger\)' \} : \{ l: refiCash\.l \+ ' \(est\.\)', v: refiCash\.v \}/.test(brrrSrc) && /\{ l: 'Cash recovered',\s+v: cashRecoveredText\(m\) \}/.test(brrrSrc),
     'C11 the calculator shows the same name and amount in its tile and its breakdown');
}
{ // 3 · one name everywhere.
  const all = ['brrr.js', 'pipeline.js', 'sharedView.js', 'share.js', 'dealStats.js', 'guideTerms.js', 'bottomLine.js'].map((f) => src('docs/src/js/' + f)).join('\n') + html;
  ok(!/Cash back at refinance/i.test(all) && /'Cash out at refinance'/.test(src('docs/src/js/dealStats.js')) && /cash out at refinance/.test(src('docs/brrrr-calculator/index.html')),
     'D1 "Cash back at refinance" is gone: the calculator, the card, the shared page and the landing page all say "Cash out at refinance"');
  const ex = GT.explainTerm('refi', { brrr: { refiLoan: 395000, cashOut: -5000 } }, 'brrr');
  const exOk = GT.explainTerm('refi', { brrr: { refiLoan: 450000, cashOut: 50000 } }, 'brrr');
  const txt = (x) => JSON.stringify(x);
  ok(/Below zero, it is cash you bring to the refinance\./.test(GT.GUIDE_TERMS.refi.calc) && /cash needed at the refinance \$5,000 \(est\.\)/.test(txt(ex)) && !/cash out [−-]?\$-?5,000|−\$5,000|\$-5,000/.test(txt(ex))
     && /cash out \$50,000 \(est\.\)/.test(txt(exOk)) && !/cash needed/.test(txt(exOk)), 'D2 the Guide says what a figure below zero means, and its example names the cash needed (never a negative cash out): ' + txt(ex).slice(0, 200));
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
  ok(/Not applicable once all your cash is back out\./.test(GT.GUIDE_TERMS.coc.calc.brrr) && !/∞|Infinity|NaN/.test(JSON.stringify(GT.explainTerm('coc', { brrr: { cashFlowYr: -8000, capitalLeft: -10000 } }, 'brrr')))
     && /\$24,000 ÷ \$30,000 left in = 80\.0%/.test(JSON.stringify(GT.explainTerm('coc', { brrr: { cashFlowYr: 24000, capitalLeft: 30000 } }, 'brrr'))),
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
  const g = F.computeLtr(ltrBase);
  ok(near(g.dscr, g.NOI / g.debtYr, 1e-9) && near(g.dscr, 1.30, 0.0001) && g.dscr > g.rentYr / (g.debtYr + 30000 + 18000), 'G2 DealFit\'s figure is NOI ÷ loan payments (1.30 here); rent ÷ the full payment with taxes and insurance is a different number (1.22)');
}
{ // What must NOT move: classes and funding rule on deals this wave does not touch.
  const m = refi(450000), v = F.brrrVerdict(m);
  ok(v.cls === 'warm' && /62\.5% recovered/.test(v.vsub), 'H1 a refinance that returns cash keeps its class and its sentence');
  ok(F.qualifiesForCpcBrrr({ loan: 450000, ltv: 0.75, dscr: 1.5 }) === true && F.qualifiesForCpcBrrr({ loan: 90000, ltv: 0.75, dscr: 1.5 }) === false, 'H2 the funding rule is untouched');
}

// ── §R · independent review, round 15 ────────────────────────────────────────
{ // R1 the card DETAIL rows (the one screen of six with no check; two planted faults went unnoticed there).
  const pl = src('docs/src/js/pipeline.js');
  ok(/d\.cashOut != null \? \(\(\{ l, v \}\) => \(\{ l, v \}\)\)\(refiCashStat\(d\.cashOut\)\) : \{ l: 'Cash out at refinance', v: '—' \}/.test(pl) && /\{ l: 'Cash recovered',\s+v: d\.cashRecoveredPct != null \? cashRecoveredText\(d\) : '—' \}/.test(pl)
     && !/l: 'Cash out at refinance',\s+v: d\.cashOut != null \? fmt\(d\.cashOut\)/.test(pl) && !/l: 'Cash recovered',\s+v: d\.cashRecoveredPct != null \? pct\(d\.cashRecoveredPct\)/.test(pl),
     'R1 the saved card\'s detail rows use the same two helpers: a shortfall is "Cash needed at refinance", and "Cash recovered" is never a negative percentage');
}
{ // R2 "thin after reserves" with cash also needed: debt covered, the reserve tips cash flow negative, the refinance is short.
  const m = F.computeBrrr({ ...acq, rent: 3600, vac: 5, selfManage: true, maint: 5, capex: 12, tax: 4000, ins: 2000, units: 1, refiLtv: 395000 / 600000 * 100, reficost: 10000 / 395000 * 100 }), v = F.brrrVerdict(m);
  ok(m.dscr >= 1 && m.cashFlowMo < 0 && near(m.cashOut, -5000) && v.cls === 'warm' && v.verdict === 'Covers Debt — Thin After Reserves' && /Also, the refinance comes up about \$5,000 short of your purchase loan and the refinance costs \(est\.\)/.test(v.vsub),
     'R2 "Covers Debt — Thin After Reserves" also names the cash needed at the refinance: ' + v.cls + ' / ' + v.verdict + ' / ' + v.vsub);
}
{ // R3 (note 3) the two other "not a deal" sentences name the cash needed too. Class and headline as before.
  const noEq = F.computeBrrr({ ...acq, ...rentSide, arv: 460000, refiLtv: 395000 / 460000 * 100, reficost: 10000 / 395000 * 100 }), v1 = F.brrrVerdict(noEq);
  ok(noEq.equityCreated <= 0 && noEq.refiLoan > noEq.acqPayoff && near(noEq.cashOut, -5000) && v1.cls === 'pass' && /no equity is created/.test(v1.vsub) && /Also, the refinance comes up about \$5,000 short/.test(v1.vsub), 'R3a "no equity" with cash needed names the 5,000: ' + v1.vsub);
  const lowD = F.computeBrrr({ ...acq, ...rentSide, rent: 5000, refiLtv: 395000 / 600000 * 100, reficost: 10000 / 395000 * 100 }), v2 = F.brrrVerdict(lowD);
  ok(lowD.dscr < 1 && near(lowD.cashOut, -5000) && v2.cls === 'pass' && /is below 1\.0/.test(v2.vsub) && /Also, the refinance comes up about \$5,000 short/.test(v2.vsub), 'R3b "DSCR below 1.0" with cash needed names the 5,000: ' + v2.vsub);
  // …and neither sentence gains anything when cash comes back.
  const fine = F.brrrVerdict(F.computeBrrr({ ...acq, ...rentSide, rent: 5000, refiLtv: 75, reficost: 10000 / 450000 * 100 }));
  ok(fine.cls === 'pass' && !/comes up about/.test(fine.vsub), 'R3c a refinance that returns cash adds no such sentence');
}
{ // R4 (finding 1) Rapid Fire. It calls the same engine and has a "Rehab time" row; it now has a seasoning row beside it, so a
  // rehab time under 6 months is explained on the screen and can be changed.
  const R = await import(JS + 'rapidFire.js');
  const rows = R.RF_ASSUMPTIONS.brrrr, i = rows.findIndex((r) => r.key === 'holdMonths'), sr = rows[i + 1];
  ok(sr && sr.key === 'season' && sr.label === 'Seasoning before the refinance' && sr.unit === 'mo' && sr.def === 6, 'R4a Rapid Fire lists "Seasoning before the refinance 6 mo" directly under "Rehab time"');
  ok(/hold: a\.holdMonths, season: a\.season, carry: a\.carry/.test(src('docs/src/js/rapidFire.js')), 'R4b Rapid Fire passes the seasoning it shows to the engine');
  // The reviewer's deal: price 200,000, repairs 40,000, ARV 320,000, the BRRRR defaults.
  const eng = (hold, season) => F.computeBrrr({ price: 200000, rehab: 40000, arv: 320000, rent: 2000, acqLoan: 150000, acqRate: 10, acqPoints: 2, cc: 2, hold, season, carry: 600, contingency: 15,
    refiLtv: 75, refiRate: 7, refiAmort: 30, reficost: 3, vac: 5, pm: 8, maint: 5, capex: 5, tax: 4000, ins: 3200 });
  ok(near(eng(3, 6).cashInvested, 114100) && near(eng(6, 6).cashInvested, 114100) && near(eng(3, 3).cashInvested, 108550) && near(eng(3, 0).cashInvested, 108550) && near(eng(9, 6).cashInvested, 119650),
     'R4c a 3-month rehab: 114,100 with 6 months of seasoning, 108,550 when the investor sets the seasoning to 3 or 0');
}
{ // R5 (finding 2, for this release) the result says what the waiting months counted and that rent before the refinance is not counted.
  const m = F.computeBrrr({ price: 400000, rehab: 60000, contingency: 10, cc: 2, carry: 800, acqLoan: 390000, acqRate: 10, acqPoints: 2, ...rentSide, arv: 600000, refiLtv: 75, reficost: 3, refiRate: 7, refiAmort: 30, hold: 4, season: 12 });
  const rec = { price: m.price, refiLoan: m.refiLoan, acqLoan: m.acqLoan, cashInvested: m.cashInvested, cashOut: m.cashOut, capitalLeft: m.capitalLeft, refiDebtYr: m.refiDebtYr, cashFlowMo: m.cashFlowMo, hold: 4, season: 12, monthsToRefi: m.monthsToRefi };
  const row = (r) => BL.bottomLine('brrr', r).find((x) => /Cash you need before the refinance/.test(x.l));
  ok(row(rec).sub === 'includes loan interest and holding costs for 12 months, until the refinance; rent before the refinance is not counted', 'R5a the bottom line says it: ' + row(rec).sub);
  ok(row({ ...rec, cashOut: -5000 }).sub === 'plus $5,000 more at the refinance; includes loan interest and holding costs for 12 months, until the refinance; rent before the refinance is not counted', 'R5b with cash needed too, both are said');
  // A deal saved before this release counted the rehab months alone: it carries no monthsToRefi and gets no such line.
  const old = { ...rec }; delete old.monthsToRefi;
  ok(row(old).sub === undefined && row({ ...rec, hold: 12, monthsToRefi: 12 }).sub === undefined, 'R5c no line on an earlier saved deal, nor when the seasoning did not set the month');
  ok(/monthsToRefi: m\.monthsToRefi,/.test(brrrSrc), 'R5d the calculator saves the months it counted with the deal');
  const page = SV.buildSharedDealHTML({ name: 'Synthetic', type: 'brrr', verdict: 'x', cls: 'warm', date: 'Dec 26, 2026', stats: [], data: { ...rec, rehabTotal: 66000, arv: 600000, allInCost: m.allInCost, cashRecoveredPct: m.cashRecoveredPct, dscr: m.dscr, rent: 10000, insStatus: 'entered', taxStatus: 'entered' } });
  ok(/rent before the refinance is not counted/.test(page), 'R5e the shared page carries the same line');
}
{ // R6 (note 6) small points.
  ok(DS.refiCashStat(-0.4).l === 'Cash out at refinance' && DS.refiCashStat(-0.4).v === '$0' && DS.refiNeedsCash(-0.5) === true && DS.cashRecoveredText({ cashOut: -0.4, cashRecoveredPct: 0 }) === '0%'
     && !/comes up about/.test(F.brrrVerdict({ ...refi(450000), cashOut: -0.4 }).vsub), 'R6a a shortfall under 50 cents is not printed as "Cash needed at refinance $0"');
  const w = (season) => F.validateInputs('brrr', { season }).warnings.filter((x) => x.field === 'b-season');
  ok(w(120).length === 1 && /120 months is unusually long/.test(w(120)[0].message) && w(24).length === 0 && w(12).length === 0 && w(undefined).length === 0 && F.validateInputs('brrr', { season: 120 }).errors.length === 0,
     'R6b a seasoning above 24 months carries a note (it is never blocked)');
  ok(/How long you must own it before a lender will refinance\./.test(html), 'R6c the seasoning hint says "a lender will refinance"');
}

console.log(`aspire05: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
