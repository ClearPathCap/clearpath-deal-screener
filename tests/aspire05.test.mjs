// ─── Aspire 05 · rental and refinance accuracy (2026-12-26) ──────────────────
// A read-only review of the rental and BRRRR results (GPT's Aspire 05 brief, relayed by the owner) reproduced every test
// figure and found four faults, corrected in one wave:
//   1. a refinance that does not cover the purchase loan AND its own costs printed "only −4.3% of your capital comes back";
//   2. with all cash recovered, cash-on-cash printed "∞", even beside a negative annual cash flow;
//   3. the cash a refinance returns had two names ("Cash back at refinance" / "Cash out at refinance");
//   4. the seasoning months changed no figure. The refinance now waits for the later of the rehab period and the seasoning, and
//      the months in between are rental months: rent after operating costs and the reserve, less the purchase-loan interest
//      (owner ruling 2026-12-26: count the rent; it assumes renting starts when the rehab is done, and the result says so).
//      That rental cash flow is kept apart from the capital figures (review round 16): a surplus is income on its own line and
//      never lowers the cash invested or raises "cash recovered"; only interest the rent does not cover is added to the cash invested.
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
  ok(v.cls === 'warm' && v.verdict === 'Refinance Falls Short — Cash Needed', 'C2 this deal is Needs Review, under a headline that says what is wrong: ' + v.verdict);
  ok(/the refinance comes up about \$5,000 short of your purchase loan and the refinance costs \(est\.\), so no cash comes back and you would bring that amount to the refinance/.test(v.vsub)
     && !/of your capital comes back/.test(v.vsub) && !/-\d/.test(v.vsub) && !/−\d+(\.\d+)?%/.test(v.vsub), 'C3 the sentence names the 5,000 and prints no negative "capital comes back": ' + v.vsub);
  // The 380,000 loan of the brief: 20,000 needed. Still "breaks", now with the amount.
  const m2 = refi(380000), v2 = F.brrrVerdict(m2);
  // Owner ruling 2026-12-26: needing cash at the refinance is not by itself "not a deal". The same headline and sentence as C2/C3.
  ok(near(m2.cashOut, -20000) && near(m2.capitalLeft, 100000) && v2.cls === 'warm' && v2.verdict === 'Refinance Falls Short — Cash Needed' && v2.verdict === v.verdict
     && /the refinance comes up about \$20,000 short of your purchase loan and the refinance costs \(est\.\), so no cash comes back and you would bring that amount to the refinance/.test(v2.vsub) && !/BRRRR Breaks|acquisition loan|The refi \(/.test(v2.verdict + v2.vsub),
     'C4 a 380,000 loan (below the payoff) is Needs Review too, with the 20,000 to bring named: ' + v2.cls + ' / ' + v2.verdict + ' / ' + v2.vsub);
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
     && /refiCash\.needed \? \{ l: refiCash\.l \+ ' \(est\.\)', v: refiCash\.v, color: 'var\(--danger\)' \} : \{ l: refiCash\.l \+ ' \(est\.\)', v: refiCash\.v \}/.test(brrrSrc) && /\{ l: 'Cash recovered',\s+v: cashPend \? insP\.pendingText : cashRecoveredText\(m\) \}/.test(brrrSrc),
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
  ok(/m\.postRefiCoC === Infinity \? \(noCashIn\(m\) \? 'n\/a \(none of your cash is in the deal\)' : 'n\/a \(all cash recovered\)'\) : pct\(m\.postRefiCoC\)/.test(brrrSrc) && !/∞/.test(brrrSrc) && /\{ l: 'Net cash flow \(annual\)', v: insP \? insP\.pendingText : fmt\(m\.cashFlowYr\)/.test(brrrSrc),
     'E4 the calculator prints "n/a (all cash recovered)" for cash-on-cash and keeps the annual cash flow row, negative or not');
  ok(!/∞|infinite/i.test(src('docs/src/js/finance.js').slice(src('docs/src/js/finance.js').indexOf('export function brrrVerdict'))), 'E5 no "infinite" wording is left in the BRRRR verdict');
  ok(/Not applicable once all your cash is back out\./.test(GT.GUIDE_TERMS.coc.calc.brrr) && !/∞|Infinity|NaN/.test(JSON.stringify(GT.explainTerm('coc', { brrr: { cashFlowYr: -8000, capitalLeft: -10000 } }, 'brrr')))
     && /\$24,000 ÷ \$30,000 left in = 80\.0%/.test(JSON.stringify(GT.explainTerm('coc', { brrr: { cashFlowYr: 24000, capitalLeft: 30000 } }, 'brrr'))),
     'E6 the Guide says cash-on-cash does not apply once all the cash is back out');
}
{ // 4 · seasoning. The refinance waits for the later of the rehab period and the seasoning; the months in between are rental months.
  const base = { price: 400000, rehab: 60000, contingency: 10, cc: 2, carry: 800, acqLoan: 390000, acqRate: 10, acqPoints: 2, ...rentSide, arv: 600000, refiLtv: 75, reficost: 3, refiRate: 7, refiAmort: 30 };
  const a = F.computeBrrr({ ...base, hold: 4, season: 12 }), live4 = F.computeBrrr({ ...base, hold: 4, season: 4 });
  // The all-in cost is the cost of buying and renovating, for the 4 rehab months: 400,000 + 66,000 + 8,000 + 3,200 + 13,000 + 7,800.
  ok(a.monthsToRefi === 12 && a.waitMonths === 8 && near(a.allInCost, 498000) && a.allInCost === live4.allInCost && a.equityCreated === live4.equityCreated && a.capRate === live4.capRate,
     'F1 the all-in cost, equity created and cap rate do not depend on the wait: 498,000 for a 4-month rehab');
  // 8 rental months: (NOI 65,000 − reserve 5,000) ÷ 12 × 8 = 40,000 of rent after costs; interest 390,000 × 10% ÷ 12 × 8 = 26,000.
  ok(near(a.preRefiRent, 40000) && near(a.preRefiInterest, 26000) && near(a.preRefiCashFlow, 14000), 'F2 8 months rented before the refinance: 40,000 of rent after costs and reserve, 26,000 of loan interest, 14,000 of rental cash flow');
  ok(a.preRefiShortfall === 0 && a.cashInvested === live4.cashInvested && near(a.cashInvested, 108000) && a.cashOut === live4.cashOut && a.capitalLeft === live4.capitalLeft && a.cashRecoveredPct === live4.cashRecoveredPct && a.postRefiCoC === live4.postRefiCoC
     && a.marginOfSafety === live4.marginOfSafety && a.stressedCapitalLeftPct === live4.stressedCapitalLeftPct,
     'F3 a surplus is income on its own line: the cash invested (108,000), cash left, cash recovered, cash-on-cash and the stress result are exactly those of the same deal with no wait');
  // No double counting: the rehab-period holding cost is not charged in the rental months (their taxes, insurance and utilities are in the NOI).
  ok(near(a.carryTotal, 800 * 4) && near(a.acqInterest, 390000 * 0.10 / 12 * 4) && near(a.preRefiRent, (a.NOI - a.capexRes) / 12 * 8), 'F4 holding costs and all-in interest are for the 4 rehab months only; the rental months use the deal\'s own NOI and reserve');
  // Rent that does not cover the interest RAISES the cash invested: the figure is honest in both directions.
  const weak = F.computeBrrr({ ...base, rent: 6000, hold: 4, season: 12 });
  // rent 6,000 a month: NOI 72,000 × (1 − 7/120) − 48,000 = 19,800; less the reserve 3,000 = 16,800 a year → 11,200 over 8 months; interest 26,000.
  ok(near(weak.preRefiRent, 11200) && near(weak.preRefiCashFlow, -14800) && near(weak.preRefiShortfall, 14800) && near(weak.cashInvested, 108000 + 14800) && near(weak.capitalLeft, 122800 - 46500) && near(weak.cashRecoveredPct, 46500 / 122800 * 100, 0.0001),
     'F5 when the rent does not cover the loan interest, the 14,800 shortfall is added to the cash invested (122,800) and the figures built on it follow');
  // All cash: no interest to carry, the rent simply comes in.
  const cash = F.computeBrrr({ ...base, acqLoan: 0, hold: 4, season: 12 });
  ok(cash.preRefiInterest === 0 && near(cash.preRefiCashFlow, 40000) && cash.preRefiShortfall === 0 && near(cash.cashInvested, cash.allInCost, 1e-9), 'F6 an all-cash purchase has no interest in the rental months, and its rent does not lower the cash invested');
  // Seasoning at or below the rehab period: no rental months before the refinance, and nothing moves.
  const d6 = F.computeBrrr({ ...base, hold: 6 }), d63 = F.computeBrrr({ ...base, hold: 6, season: 3 }), d60 = F.computeBrrr({ ...base, hold: 6, season: 0 });
  ok(d6.waitMonths === 0 && d6.preRefiCashFlow === 0 && near(d6.acqInterest, 19500) && near(d6.carryTotal, 4800) && near(d6.cashInvested, d6.allInCost - 390000, 1e-9) && d63.cashInvested === d6.cashInvested && d60.cashInvested === d6.cashInvested && d63.waitMonths === 0,
     'F7 seasoning at or below the rehab period: no rental months, and the cash invested is the all-in cost less the loan, as before');
  // A blank seasoning box is 6 months (its default), so a 3-month rehab has 3 rental months before the refinance.
  const d3 = F.computeBrrr({ ...base, hold: 3 });
  ok(d3.monthsToRefi === 6 && d3.waitMonths === 3 && near(d3.preRefiCashFlow, 60000 / 12 * 3 - 390000 * 0.10 / 12 * 3), 'F8 a 3-month rehab with the default 6 months of seasoning has 3 rental months');
  // The rule, on 4,000 random deals: rent never lowers the cash invested below the cost of buying and renovating, and never raises cash recovered.
  { let seed = 20261226; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296; let bad = 0, shortfalls = 0, surpluses = 0;
    for (let i = 0; i < 4000; i++) { const price = 60000 + rnd() * 540000, loan = rnd() < 0.2 ? 0 : price * (0.5 + rnd() * 0.45);
      const inp = { price, rehab: 5000 + rnd() * 120000, arv: price * (1.1 + rnd() * 0.9), rent: 600 + rnd() * 7000, acqLoan: loan, acqRate: 6 + rnd() * 8, acqPoints: rnd() * 4, cc: rnd() * 4, hold: Math.floor(rnd() * 10), season: Math.floor(rnd() * 14), carry: rnd() * 1500, contingency: rnd() * 20,
        refiLtv: 60 + rnd() * 20, refiRate: 5 + rnd() * 4, refiAmort: 30, reficost: 1 + rnd() * 4, vac: rnd() * 10, pm: rnd() * 10, maint: rnd() * 8, capex: rnd() * 8, tax: rnd() * 9000, ins: rnd() * 5000, units: 1 + Math.floor(rnd() * 8) };
      const n = F.computeBrrr(inp), base = F.computeBrrr({ ...inp, season: 0 });
      if (n.preRefiShortfall > 0) shortfalls++; else if (n.waitMonths > 0) surpluses++;
      if (!(n.cashInvested >= n.allInCost - n.acqLoan - 1e-6) || !near(n.cashInvested, base.cashInvested + n.preRefiShortfall, 1e-6) || n.allInCost !== base.allInCost || n.cashOut !== base.cashOut || n.equityCreated !== base.equityCreated
          || (base.cashInvested > 0 && n.cashOut > 0 && n.cashRecoveredPct > base.cashRecoveredPct + 1e-9) || (n.preRefiShortfall === 0 && (n.cashInvested !== base.cashInvested || n.capitalLeft !== base.capitalLeft || n.cashRecoveredPct !== base.cashRecoveredPct))) bad++; }
    ok(bad === 0 && shortfalls > 300 && surpluses > 300, 'F8b on 4,000 random deals the cash invested is never below the cost of buying and renovating, rent never raises cash recovered, and a surplus changes no capital figure (' + bad + ' bad, ' + shortfalls + ' shortfalls, ' + surpluses + ' surpluses)'); }
  ok(F.computeBrrr({ ...base, hold: 4, season: NaN }).waitMonths === 0 && F.computeBrrr({ ...base, hold: 4, season: -3 }).waitMonths === 0, 'F9 an unusable seasoning figure means no wait');
  // The refinance and the rental after it do not depend on the wait.
  ok(a.NOI === d6.NOI && a.refiDebtYr === d6.refiDebtYr && a.dscr === d6.dscr && a.cashFlowYr === d6.cashFlowYr && a.cashOut === d6.cashOut && a.refiLoan === d6.refiLoan, 'F10 the wait changes the cash invested, not the refinance loan, the cash out or the rental figures');
  // The stress test: rent 5% lower in the rental months too.
  const sRent = ((114000 * (1 - 7000 / 120000) - 48000) - 114000 * 5000 / 120000) / 12 * 8;
  const sWeakRent = ((68400 * (1 - 7000 / 120000) - 48000) - 68400 * 5000 / 120000) / 12 * 8;   // the weak-rent deal with its rent 5% lower
  ok(near(sRent, 36400) && near(a.stressedCapitalLeftPct, (108000 - 24675) / 108000 * 100, 0.0001) && near(live4.stressedCapitalLeftPct, (108000 - 24675) / 108000 * 100, 0.0001)
     && near(weak.stressedCapitalLeftPct, ((108000 + (26000 - sWeakRent)) - 24675) / weak.cashInvested * 100, 0.0001),
     'F11 the stress test applies its 5% lower rent to the rental months: a surplus that stays a surplus changes nothing, and a shortfall grows');
  // The calculator shows the block as its own lines, and keeps the two all-in rows as they were.
  ok(/const waited   = m\.waitMonths > 0;/.test(brrrSrc) && /'— Renting before the refinance \(' \+ moText\(m\.waitMonths\) \+ ' mo, from the end of the rehab\) —'/.test(brrrSrc) && /'Rent after operating costs and reserve \(est\.\)'/.test(brrrSrc)
     && /'Purchase loan interest, those months \(est\.\)', v: neg\(m\.preRefiInterest\)/.test(brrrSrc) && /\.\.\.\(waited \? \[\n\s+\{ l: '— Renting before the refinance/.test(brrrSrc) && /'Rental cash flow before the refinance \(est\.\)'/.test(brrrSrc) && /m\.preRefiShortfall > 0 \? 'Cash invested \(with the ' \+ fmt\(m\.preRefiShortfall\) \+ ' the rent does not cover\)' : m\.acqLoan > 0 \? 'Cash invested \(all-in cost − purchase loan\)' : 'Cash invested'/.test(brrrSrc)
     && /'Holding costs \(' \+ \(input\.hold == null \? 6 : input\.hold\) \+ ' mo\)'/.test(brrrSrc) && /'Purchase loan interest \+ points \(est\.\)'/.test(brrrSrc),
     'F12 the calculator lists the rental months as their own block, shown whenever there are such months (the condition is pinned: review round 16 could hide the block unnoticed), titled with the assumption; the cash invested row names a shortfall when there is one');
  ok(/const cashPend = !!insP && waited;/.test(brrrSrc), 'F13 while taxes or insurance are missing, the rent before the refinance and the cash figures it feeds read Pending');
  ok(/DealFit counts the rent and the loan interest for the months in between\./.test(html) && /Taxes\/insurance\/utilities during the rehab\./.test(html)
     && /For any months in between it counts the rent, after vacancy, operating costs and the reserve, against the purchase-loan interest, and assumes renting starts when the rehab is done\. Rent left over is shown as its own figure; interest the rent does not cover is added to your cash invested\./.test(GT.GUIDE_TERMS.seasoning.calc)
     && !/DealFit uses the months you enter/.test(GT.GUIDE_TERMS.seasoning.calc), 'F14 the seasoning hint and the Guide say what the months do, and the assumption behind the rent');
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
  ok(/d\.cashOut != null \? \(\(\{ l, v \}\) => \(\{ l, v \}\)\)\(refiCashStat\(d\.cashOut\)\) : \{ l: 'Cash out at refinance', v: '—' \}/.test(pl) && /\{ l: 'Cash recovered',\s+v: cashPend \? 'Pending' : d\.cashRecoveredPct != null \? cashRecoveredText\(d\) : '—' \}/.test(pl)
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
  // The reviewer's deal: price 200,000, repairs 40,000, ARV 320,000, the BRRRR defaults. A 3-month rehab costs 108,550 to buy and
  // renovate. With 6 months of seasoning there are 3 rental months: rent after costs and reserve 2,844, loan interest 3,750, so 906 the rent does not cover.
  const eng = (hold, season) => F.computeBrrr({ price: 200000, rehab: 40000, arv: 320000, rent: 2000, acqLoan: 150000, acqRate: 10, acqPoints: 2, cc: 2, hold, season, carry: 600, contingency: 15,
    refiLtv: 75, refiRate: 7, refiAmort: 30, reficost: 3, vac: 5, pm: 8, maint: 5, capex: 5, tax: 4000, ins: 3200 });
  ok(near(eng(3, 3).cashInvested, 108550) && near(eng(3, 0).cashInvested, 108550) && near(eng(3, 6).preRefiRent, 2844) && near(eng(3, 6).preRefiInterest, 3750) && near(eng(3, 6).cashInvested, 108550 + 906)
     && near(eng(6, 6).cashInvested, 114100) && near(eng(9, 6).cashInvested, 119650) && near(eng(3, 12).cashInvested, 108550 + 3 * 906), 'R4c a 3-month rehab: 108,550 with no wait; 109,456 with 6 months of seasoning (3 rental months short by 906); never below 108,550');
}
{ // R5 the result says what the rental months added and the assumption they rest on (owner ruling: count the rent; say that it assumes
  // renting starts when the rehab is done).
  const m = F.computeBrrr({ price: 400000, rehab: 60000, contingency: 10, cc: 2, carry: 800, acqLoan: 390000, acqRate: 10, acqPoints: 2, ...rentSide, arv: 600000, refiLtv: 75, reficost: 3, refiRate: 7, refiAmort: 30, hold: 4, season: 12 });
  const rec = { price: m.price, refiLoan: m.refiLoan, acqLoan: m.acqLoan, cashInvested: m.cashInvested, cashOut: m.cashOut, capitalLeft: m.capitalLeft, refiDebtYr: m.refiDebtYr, cashFlowMo: m.cashFlowMo, hold: 4, season: 12,
    monthsToRefi: m.monthsToRefi, waitMonths: m.waitMonths, preRefiRent: m.preRefiRent, preRefiInterest: m.preRefiInterest, preRefiCashFlow: m.preRefiCashFlow };
  const row = (r, p) => BL.bottomLine('brrr', r, p).find((x) => /Cash you need before the refinance/.test(x.l));
  const rentRow = (r, p) => BL.bottomLine('brrr', r, p).find((x) => /Rental cash flow before the refinance/.test(x.l));
  ok(row(rec).v === '$108,000' && row(rec).sub === undefined && rentRow(rec).v === '$14,000' && rentRow(rec).sub === 'in the 8 months before the refinance; assumes renting starts when the rehab is done',
     'R5a the bottom line: the cash needed is the full 108,000 (the rent arrives after it is spent), and the 14,000 of rental cash flow is its own row with the assumption: ' + JSON.stringify(rentRow(rec)));
  ok(row({ ...rec, cashOut: -5000 }).sub === 'plus $5,000 more at the refinance' && rentRow({ ...rec, cashOut: -5000 }).v === '$14,000', 'R5b with cash needed at the refinance too, each is said in its own place');
  ok(row({ ...rec, preRefiCashFlow: -2400 }).sub === 'including $2,400 the rent does not cover in the 8 months before the refinance; assumes renting starts when the rehab is done' && rentRow({ ...rec, preRefiCashFlow: -2400 }) === undefined
     && rentRow({ ...rec, waitMonths: 4.5 }).sub === 'in the 4.5 months before the refinance; assumes renting starts when the rehab is done' && rentRow({ ...rec, waitMonths: 1 }).sub === 'in the 1 month before the refinance; assumes renting starts when the rehab is done',
     'R5c rent that does not cover the interest is said as a cost inside the cash needed, without a minus sign and with no income row; a part month is printed as it is');
  // A deal saved before this release counted no rental months: it carries no waitMonths and gets no such line.
  const old = { ...rec }; delete old.waitMonths; delete old.preRefiCashFlow;
  ok(row(old).sub === undefined && rentRow(old) === undefined && rentRow({ ...rec, waitMonths: 0, preRefiCashFlow: 0 }) === undefined, 'R5d no such row on an earlier saved deal, nor when there are no rental months before the refinance');
  ok(row(rec, true).v === 'Pending' && row(rec, true).sub === 'waiting on taxes or insurance' && rentRow(rec, true).v === 'Pending' && row({ ...rec, waitMonths: 0 }, true).v === '$108,000', 'R5e while taxes or insurance are missing, both read Pending when there are rental months, and only then');
  ok(/waitMonths: m\.waitMonths, preRefiRent: m\.preRefiRent, preRefiInterest: m\.preRefiInterest, preRefiCashFlow: m\.preRefiCashFlow, preRefiShortfall: m\.preRefiShortfall,/.test(brrrSrc), 'R5f the calculator saves the rental months and their cash flow with the deal');
  const full = { ...rec, ...rentSide, rehabTotal: 66000, arv: 600000, allInCost: m.allInCost, cashRecoveredPct: m.cashRecoveredPct, dscr: m.dscr };
  const page = SV.buildSharedDealHTML({ name: 'Synthetic', type: 'brrr', verdict: 'x', cls: 'warm', date: 'Dec 26, 2026', stats: [], data: full });
  ok(/assumes renting starts when the rehab is done/.test(page) && /Cash out at refinance \(est\.\)<\/span><span class="dv">\$46,500</.test(page), 'R5g the shared page carries the same line, and the cash out at the refinance is its own figure (46,500)');
  const sum = SH.buildDealSummaryText({ name: 'Synthetic', type: 'brrr', verdict: 'x', data: full });
  ok(/Rental cash flow before the refinance \(8 mo, assumes renting starts when the rehab is done\): \$14,000/.test(sum) && /Cash left in deal: \$61,500/.test(sum) && /Cash recovered: 43\.1%/.test(sum), 'R5h the copied summary lists the rental cash flow as its own line, with the assumption');
  // Taxes and insurance missing: that rent is not known yet, so the summary and the card tiles hold the cash figures back.
  const noTax = { ...full }; delete noTax.tax; delete noTax.ins;
  const pSum = SH.buildDealSummaryText({ name: 'Synthetic', type: 'brrr', verdict: 'x', data: noTax });
  ok(/Cash left in deal: Pending/.test(pSum) && /Cash recovered: Pending/.test(pSum) && /Rental cash flow before the refinance \(8 mo, assumes renting starts when the rehab is done\): Pending/.test(pSum) && !/\$61,500|\$14,000/.test(pSum), 'R5j with taxes and insurance missing, the summary holds those cash figures as Pending');
  const pTiles = DS.pendingDealStats('brrr', noTax), pBack = DS.pendingDealStats('brrr', { ...noTax, capitalLeft: -5000 }), pNeed = DS.pendingDealStats('brrr', { ...noTax, cashOut: -5000 });
  ok(pTiles.map((t) => t.l + '=' + t.v).join('|') === 'DSCR=Pending|Cash left in deal=Pending|Cash recovered=Pending' && pBack[1].l === 'Cash left in deal' && pBack[1].v === 'Pending' && pNeed[2].l === 'Cash needed at refinance' && pNeed[2].v === '$5,000'
     && /const cashPend = d\.waitMonths > 0 && !!unresolvedInsPresentation\('brrr', d\);/.test(src('docs/src/js/pipeline.js')), 'R5k the saved card does the same on its tiles and detail rows (the cash needed at the refinance does not wait: it does not depend on the rent)');
  // Kept apart: the refinance cash and the recovered share are computed from the refinance alone.
  ok(near(m.cashOut, m.refiLoan - m.acqPayoff - m.refiCosts) && near(m.cashRecoveredPct, m.cashOut / m.cashInvested * 100, 1e-9) && near(m.capitalLeft, m.cashInvested - m.cashOut),
     'R5i the rental cash flow is not added to the refinance cash: cash out is loan − payoff − costs, and the recovered share is that cash out ÷ the cash invested');
}
{ // R7 (round 16, finding 1) the copied summary of a deal with rental months AND cash back out says "Cash back out", as the card does.
  const m = F.computeBrrr({ price: 300000, rehab: 40000, contingency: 10, cc: 2, carry: 800, acqLoan: 290000, acqRate: 10, acqPoints: 2, ...rentSide, arv: 600000, refiLtv: 75, reficost: 3, refiRate: 7, refiAmort: 30, hold: 4, season: 12 });
  const data = { ...rentSide, price: m.price, hold: 4, season: 12, dscr: m.dscr, capitalLeft: m.capitalLeft, cashRecoveredPct: m.cashRecoveredPct, cashOut: m.cashOut, waitMonths: m.waitMonths, preRefiCashFlow: m.preRefiCashFlow };
  const sum = SH.buildDealSummaryText({ name: 'Synthetic', type: 'brrr', verdict: 'x', data });
  ok(m.capitalLeft < 0 && m.waitMonths === 8 && new RegExp('Cash back out: \\$' + Math.round(-m.capitalLeft).toLocaleString('en-US')).test(sum) && !/Cash left in deal/.test(sum) && !/[−-]\$\d/.test(sum.replace(/Rental cash flow[^\n]*/, '')),
     'R7a with rental months and cash back out, the summary says "Cash back out" with a plain amount: ' + (sum.match(/Cash [^\n]*/g) || []).join(' | '));
  const st = DS.buildDealStats('brrr', data);
  ok(st[1].l === 'Cash back out' && st[1].cls === 'good', 'R7b and so do the card tiles');
  const noTax = { ...data }; delete noTax.tax; delete noTax.ins;
  ok(/Cash left in deal: Pending/.test(SH.buildDealSummaryText({ name: 'Synthetic', type: 'brrr', verdict: 'x', data: noTax })), 'R7c waiting on taxes or insurance, that line reads Pending');
}
{ // R6 (note 6) small points.
  ok(DS.refiCashStat(-0.4).l === 'Cash out at refinance' && DS.refiCashStat(-0.4).v === '$0' && DS.refiNeedsCash(-0.5) === true && DS.cashRecoveredText({ cashOut: -0.4, cashRecoveredPct: 0 }) === '0%'
     && !/comes up about/.test(F.brrrVerdict({ ...refi(450000), cashOut: -0.4 }).vsub), 'R6a a shortfall under 50 cents is not printed as "Cash needed at refinance $0"');
  const w = (season) => F.validateInputs('brrr', { season }).warnings.filter((x) => x.field === 'b-season');
  ok(w(120).length === 1 && /120 months is unusually long/.test(w(120)[0].message) && /DealFit counts rent and loan interest for the whole wait/.test(w(120)[0].message) && w(24).length === 0 && w(12).length === 0 && w(undefined).length === 0 && F.validateInputs('brrr', { season: 120 }).errors.length === 0,
     'R6b a seasoning above 24 months carries a note (it is never blocked)');
  ok(/How long you must own it before a lender will refinance\./.test(html), 'R6c the seasoning hint says "a lender will refinance"');
}

// ── §W · follow-up wave, 2026-12-26 (owner: "Do not automatically classify a deal as NOT A DEAL solely because additional
//    capital is required at refinance"; keep it simple; preserve existing saved deals) ─────────────────────────────
{ // W1 the rule. A refinance short of the payoff and one short only of its costs are graded the same way, by the same arms.
  const finSrc = src('docs/src/js/finance.js');
  ok(/const hardFail = !coversDebt \|\| m\.refiLoan <= 0 \|\| m\.equityCreated <= 0;/.test(finSrc) && !/hardFail = [^;]*acqPayoff/.test(finSrc), 'W1a "not a deal" is: debt not covered, no equity created, or no refinance loan at all');
  // 4,000 random deals: a deal is "not a deal" exactly when one of those three holds; needing cash alone never is.
  let seed = 7, bad = 0, shortWarm = 0; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < 4000; i++) { const price = 60000 + rnd() * 400000;
    const m = F.computeBrrr({ price, rehab: 5000 + rnd() * 90000, arv: price * (1.05 + rnd() * 0.9), rent: 700 + rnd() * 6000, acqLoan: rnd() < 0.15 ? 0 : price * (0.5 + rnd() * 0.6), acqRate: 8 + rnd() * 4, acqPoints: rnd() * 3, cc: 2, hold: 2 + Math.floor(rnd() * 8), season: Math.floor(rnd() * 13), carry: rnd() * 1200,
      contingency: 10, refiLtv: rnd() < 0.03 ? 0 : 40 + rnd() * 40, refiRate: 6 + rnd() * 3, refiAmort: 30, reficost: 1 + rnd() * 4, vac: 5, pm: rnd() * 10, maint: 5, capex: 5, tax: rnd() * 8000, ins: rnd() * 4000, units: 1 + Math.floor(rnd() * 8) });
    const v = F.brrrVerdict(m), covers = m.dscr === null ? m.NOI >= 0 : m.NOI >= m.refiDebtYr, mustFail = !covers || m.refiLoan <= 0 || m.equityCreated <= 0;
    if ((v.cls === 'pass') !== mustFail) bad++;
    if (m.cashOut <= -0.5 && !mustFail) { shortWarm++; if (v.cls !== 'warm' || !/comes up about \$[\d,]+ short/.test(v.vsub)) bad++; } }
  ok(bad === 0 && shortWarm > 100, 'W1b on 4,000 random deals "not a deal" follows those three conditions only; every deal that merely needs cash at the refinance is Needs Review and names the amount (' + bad + ' bad, ' + shortWarm + ' such deals)');
  const none = F.computeBrrr({ ...acq, ...rentSide, acqLoan: 0, refiLtv: 0, reficost: 3 }), vn = F.brrrVerdict(none);
  ok(none.refiLoan === 0 && vn.cls === 'pass' && /There is no refinance loan at these numbers/.test(vn.vsub), 'W1c no refinance loan at all is still not a BRRRR, and the sentence says why: ' + vn.vsub);
  ok(F.qualifiesForCpcBrrr({ loan: 380000, ltv: 0.633, dscr: 2.1 }) === true && /function shouldShowFunding\(result\) \{\n  return result\.cls === 'hot' \|\| result\.cls === 'warm';/.test(src('docs/src/js/clearpath.js')), 'W1d the funding rule itself is untouched (it follows the class, as before)');
  const lp = src('docs/brrrr-calculator/index.html');
  ok((lp.match(/A refinance that falls short of the acquisition loan and its costs is not a break on its own: DealFit shows the cash you would need to bring and leaves the decision to you\./g) || []).length === 2 && !/When the refinance would not pay off the acquisition loan/.test(lp), 'W1e the BRRRR page says the same in both places (the visible answer and the structured data)');
}
{ // W2 the hand-off note (free text; no hand-off field is added, renamed or removed).
  const cp = src('docs/src/js/clearpath.js');
  ok(/needsCash \? 'Cash Needed at Refi \(est\.\): ' \+ usd\(-r\.cashOut\) : 'Cash Out at Refi \(est\.\): ' \+ usd\(r\.cashOut\),/.test(cp) && /r\.capitalLeft < 0 \? 'Cash Back Out Beyond Cash Invested \(est\.\): ' \+ usd\(-r\.capitalLeft\)/.test(cp)
     && /'Cash Recovered \(est\.\): ' \+ \(needsCash \? 'None' : !cashOk \? 'Pending' : r\.cashInvested <= 0 \? 'n\/a'/.test(cp) && /const cashOk = insOk \|\| !\(r\.waitMonths > 0\);/.test(cp) && !/'Cash Out at Refi \(est\.\): \$' \+ Math\.round\(r\.cashOut\)/.test(cp),
     'W2 the note states cash needed, cash back out and the recovered share the way the screens do, and holds the cash figures as Pending when they wait on taxes or insurance');
  // …and run (review round 17: it was checked as source text only).
  const C = await import(JS + 'clearpath.js');
  const base = { addr: '1 Test St, Charlotte, NC', ptype: 'SFR', price: 400000, rehabTotal: 66000, arv: 600000, allInCost: 506100, cashInvested: 116100, acqLoan: 390000, refiLtv: 75, refiLoan: 450000, dscr: 1.84, cashOut: 46500, capitalLeft: 69600,
    cashRecoveredPct: 40.05, rent: 10000, NOI: 66000, cashFlowMo: 2106, capRate: 13, tax: 30000, ins: 18000, verdict: 'Partial BRRRR — Capital Trapped or Tight' };
  const note = (x) => C.brrrHandoffNote({ ...base, ...x }, 'TAG'), has = (t, line) => t.split('\n').includes(line);
  const ord = note({});
  ok(has(ord, 'Cash Invested (est.): $116,100') && has(ord, 'Cash Out at Refi (est.): $46,500') && has(ord, 'Capital Left In Deal (est.): $69,600') && has(ord, 'Cash Recovered (est.): 40.1%') && has(ord, 'Monthly Cash Flow (est.): $2,106') && has(ord, 'NOI (est.): $66,000')
     && !/Rental Cash Flow Before Refi|Cash Needed|Pending|n\/a/.test(ord), 'W2a an ordinary deal\'s note reads as it always has, with no rental line when there are no rental months');
  const need = note({ refiLoan: 380000, cashOut: -20000, capitalLeft: 136100, cashRecoveredPct: -17.2, cashFlowMo: -1414 });
  ok(has(need, 'Cash Needed at Refi (est.): $20,000') && has(need, 'Cash Recovered (est.): None') && has(need, 'Monthly Cash Flow (est.): -$1,414') && !/\$-/.test(need) && !/Cash Out at Refi/.test(need), 'W2b a refinance that needs cash: "Cash Needed at Refi (est.): $20,000", recovered "None", and no "$-" anywhere in the note');
  const over = note({ acqLoan: 520000, cashInvested: -4800, refiLoan: 570000, cashOut: 32900, capitalLeft: -37700, cashRecoveredPct: 0 });
  ok(has(over, 'Cash Invested (est.): $0 (purchase loan exceeds the all-in cost by $4,800)') && has(over, 'Cash Back Out Beyond Cash Invested (est.): $37,700') && has(over, 'Cash Recovered (est.): n/a') && !/\$-/.test(over), 'W2c a purchase loan above the all-in cost: $0 with the reason, cash back out named, recovered n/a');
  const wait = note({ waitMonths: 8, preRefiCashFlow: 14800 }), waitNeg = note({ waitMonths: 4.5, preRefiCashFlow: -2400.4 });
  ok(has(wait, 'Rental Cash Flow Before Refi (est., 8 mo, assumes renting starts when the rehab is done): $14,800') && has(waitNeg, 'Rental Cash Flow Before Refi (est., 4.5 mo, assumes renting starts when the rehab is done): -$2,400'), 'W2d with rental months the note carries the rental cash flow line, with the assumption');
  const pendNote = note({ waitMonths: 8, preRefiCashFlow: 14800, ins: undefined, insStatus: undefined, tax: undefined, taxStatus: undefined }), pendNoWait = note({ ins: undefined, tax: undefined });
  ok(has(pendNote, 'Cash Invested (est.): Pending') && has(pendNote, 'Capital Left In Deal (est.): Pending') && has(pendNote, 'Cash Recovered (est.): Pending') && has(pendNote, 'Cash Out at Refi (est.): $46,500') && /Rental Cash Flow Before Refi[^\n]*: Pending/.test(pendNote)
     && has(pendNoWait, 'Cash Invested (est.): $116,100') && has(pendNoWait, 'Cash Recovered (est.): 40.1%') && has(pendNoWait, 'DSCR (est.): Pending'), 'W2e waiting on taxes or insurance: the cash figures read Pending only when there are rental months; the cash out at the refinance never waits');
}
{ // W3 none of the investor's own cash in the deal (a purchase loan at or above the all-in cost).
  const m = F.computeBrrr({ ...acq, ...rentSide, acqLoan: 480000, arv: 700000, refiLtv: 75, reficost: 2 }), v = F.brrrVerdict(m);
  ok(m.cashInvested < 0 && m.capitalLeft < 0 && v.cls === 'warm' && v.verdict === 'No Cash of Your Own In — Check the Loan' && /the purchase loan covers the whole cost, so none of your own cash is in the deal to recover\. Check the purchase loan amount\.$/.test(v.vsub) && !/0% of your capital|Push ARV|Capital Trapped/.test(v.verdict + v.vsub),
     'W3a the headline and sentence say what to look at; no "only 0% of your capital comes back", no "capital trapped": ' + v.verdict + ' / ' + v.vsub);
  const st = DS.buildDealStats('brrr', { dscr: m.dscr, capitalLeft: m.capitalLeft, cashRecoveredPct: m.cashRecoveredPct, cashOut: m.cashOut, cashInvested: m.cashInvested });
  ok(st[1].l === 'Cash back out' && st[2].l === 'Cash recovered' && st[2].v === 'n/a' && DS.cashRecoveredText({ cashInvested: 50000, cashOut: 40000, cashRecoveredPct: 80 }) === '80%' && DS.cashRecoveredText({ cashOut: 40000, cashRecoveredPct: 80 }) === '80%',
     'W3b "Cash recovered" reads n/a beside "Cash back out" (never 0%); a deal with cash in, or a record with no cash-invested field, is unchanged');
  ok(/noCashIn\(m\) \? 'n\/a \(none of your cash is in the deal\)' : 'n\/a \(all cash recovered\)'/.test(brrrSrc) && /: noCashIn\(m\) \? \{ label: 'Cash Recovered', val: 'n\/a', cls: '', est: true \}/.test(brrrSrc)
     && /!cashPend && noCashIn\(m\) \? \{ l: 'Cash invested \(the purchase loan covers the whole cost\)', v: 'None' \}/.test(brrrSrc), 'W3c the calculator: cash-on-cash says which of the two it is, the tile reads n/a (never 0%), and the cash invested row reads None (never a negative amount)');
  const sum = SH.buildDealSummaryText({ name: 'Synthetic', type: 'brrr', verdict: v.verdict, data: { ...rentSide, price: m.price, dscr: m.dscr, capitalLeft: m.capitalLeft, cashRecoveredPct: m.cashRecoveredPct, cashOut: m.cashOut, cashInvested: m.cashInvested } });
  ok(/Cash recovered: n\/a/.test(sum) && /Cash back out: \$/.test(sum), 'W3d the copied summary agrees');
  const blRow = BL.bottomLine('brrr', { price: m.price, refiLoan: m.refiLoan, acqLoan: m.acqLoan, cashInvested: m.cashInvested, cashOut: m.cashOut, capitalLeft: m.capitalLeft }).find((x) => /Cash you need before the refinance/.test(x.l));
  ok(blRow.v === 'None' && blRow.sub === 'the purchase loan covers the whole cost' && BL.bottomLine('brrr', { price: 1, refiLoan: 1, cashInvested: 80000 }).find((x) => /Cash you need/.test(x.l)).v === '$80,000', 'W3e the bottom line says None (it printed a negative amount of cash "needed"); a deal with cash in is unchanged');
  ok(/r\.cashInvested < 0 \? '\$0 \(purchase loan exceeds the all-in cost by ' \+ usd\(-r\.cashInvested\) \+ '\)' : usd\(r\.cashInvested\)/.test(src('docs/src/js/clearpath.js')), 'W3f and the hand-off note says $0 with the reason, not a negative amount');
}
{ // W4 the shared page of a deal waiting on taxes or insurance says so, as the owner's card does.
  const m = refi(450000);
  const data = { rent: 10000, price: m.price, rehabTotal: m.rehabTotal, arv: 600000, allInCost: m.allInCost, cashInvested: m.cashInvested, refiLoan: m.refiLoan, cashOut: m.cashOut, capitalLeft: m.capitalLeft, cashRecoveredPct: m.cashRecoveredPct, dscr: 2.34, cashFlowMo: 2600, refiDebtYr: m.refiDebtYr };   // no tax, no insurance
  const stored = [{ l: 'DSCR', v: '2.34' }, { l: 'Cash left in deal', v: '$30,000' }, { l: 'Cash recovered', v: '62.5%' }];
  const page = SV.buildSharedDealHTML({ name: 'Synthetic', type: 'brrr', verdict: 'Textbook BRRRR — Capital Recycled', cls: 'hot', date: 'Dec 26, 2026', stats: stored, data });
  const tiles = (page.match(/<div class="dsv[^"]*">[^<]*/g) || []).map((x) => x.replace(/.*>/, ''));
  ok(tiles[0] === 'Pending' && !/>2\.34</.test(page) && !/Textbook BRRRR/.test(page) && /deal-badge warm/.test(page) && !/deal-badge hot/.test(page), 'W4a the DSCR tile reads Pending and the badge is the "needs taxes or insurance" one, not the verdict stored with the deal: ' + tiles.join(' | '));
  ok(tiles[1] === '$30,000' && tiles[2] === '62.5%', 'W4b the two refinance figures, which do not depend on those expenses, are still shown');
  const ltr = SV.buildSharedDealHTML({ name: 'L', type: 'ltr', verdict: 'Strong Rental — Clears Every DealFit Bar', cls: 'hot', date: 'Dec 26, 2026', stats: [{ l: 'DSCR', v: '1.80' }, { l: 'Cash-on-cash', v: '12%' }, { l: 'Cash flow/mo', v: '$900' }], data: { price: 200000, rent: 2000, loan: 150000, dscr: 1.8, coc: 12, cashFlowMo: 900 } });
  ok(!/>1\.80</.test(ltr) && !/Strong Rental/.test(ltr) && /deal-badge warm/.test(ltr) && !/deal-badge hot/.test(ltr) && (ltr.match(/>Pending</g) || []).length >= 3, 'W4c the same for a Long-Term deal: no stored DSCR or "Strong" badge while it waits');
  const ready = SV.buildSharedDealHTML({ name: 'Synthetic', type: 'brrr', verdict: 'Partial BRRRR — Capital Trapped or Tight', cls: 'warm', date: 'Dec 26, 2026', stats: stored, data: { ...data, ...rentSide } });
  ok(/Partial BRRRR/.test(ready) && />2\.34</.test(ready), 'W4d a deal that is not waiting is shown exactly as before');
  ok(DS.pendingDealStats('brrr', { ...data, waitMonths: 8 }).slice(1).every((t) => t.v === 'Pending') && /return sharedPendingStats\(d\.type, d\.data \|\| \{\}, d\.stats\);/.test(src('docs/src/js/pipeline.js')), 'W4e the card and the shared page use one rule for these tiles');
}

console.log(`aspire05: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
