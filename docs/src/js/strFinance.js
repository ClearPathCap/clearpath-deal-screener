// ─── STR pure math + verdict ──────────────────────────────────────────────────
// Extracted VERBATIM from rental.js analyzeRental in the F-6 blocker-fix cycle so
// the STR analyzer is unit-testable the way finance.js is (the split engine meant
// STR had no Node-loadable math at all — the architectural root of F-6). Zero
// behavior change: the Pass-0 W4-F4 / W4-F4b goldens pin this in
// tests/blockerfix.test.mjs. Pure functions only — no DOM, no imports — loadable
// via the same data: URL pattern as finance.js.
//
// All rate/% args arrive as FRACTIONS (already /100, matching how rental.js read
// them before the extraction). `rent` is ANNUAL revenue at 100% occupancy.
// Wave A · A2 (2026-09-06): `hoa` is the MONTHLY HOA figure (the same unit LTR /
// BRRRR store and hand off); it is annualized exactly once here and sits above
// NOI like every other operating expense. Default 0 keeps the W4-F4 / W4-F4b
// goldens byte-identical for every caller that does not pass it.
// 3.5.0 (owner phone audit 2026-12-21): `rehab` (one-time repairs / make-ready, $), `points` and `cc` (loan points and
// closing costs, FRACTIONS of the loan and of the price) join the cash invested, as Long-Term has always counted them
// (STR-15, RF-10). All three default to 0, so every caller that does not pass them — and every golden — is byte-identical.
export function computeStr({ price, rent, down, occ, mgmt, pm, tax, maint, furnish, tgtCoc, interestRate, util = 0, hoa = 0, rehab = 0, points = 0, cc = 0 }) {
  const effRent     = rent * occ;
  const platformFee = effRent * mgmt;
  const pmFee       = effRent * pm;
  const hoaYr       = (+hoa || 0) * 12;                                   // HOA (monthly $) → annual, once
  const totalExp    = platformFee + pmFee + tax + maint + (+util || 0) + hoaYr;   // owner-paid utilities (annual $) + HOA — opEx above NOI
  const noi         = effRent - totalExp;
  const capRate     = (noi / price) * 100;
  const loan        = price - (price * down);
  const pointsAmt   = loan * (+points || 0);
  const closingAmt  = price * (+cc || 0);
  const downAmt     = price * down + furnish + (+rehab || 0) + pointsAmt + closingAmt;   // total cash invested
  const monthlyRate = interestRate / 12;
  const n           = 360;
  // A 0% rate (validation allows 0–30%) is a straight-line payment: the
  // amortization formula is 0/0 = NaN there (same guard as finance.js
  // amortizedPaymentMonthly). Every other rate is unchanged.
  const mo          = loan > 0
    ? (monthlyRate === 0 ? loan / n : loan * monthlyRate * Math.pow(1 + monthlyRate, n) / (Math.pow(1 + monthlyRate, n) - 1))
    : 0;
  const debt        = mo * 12;
  const cashflow    = noi - debt;
  const dscr        = debt > 0 ? noi / debt : 0;   // the metric a rental lender underwrites to
  const coc         = (cashflow / downAmt) * 100;
  const grm         = Math.round((price / rent) * 10) / 10;

  let verdict, vsub, cls;
  if (coc >= tgtCoc && capRate >= 6) {
    verdict = 'Strong STR Play'; cls = 'hot';
    vsub = 'Cash-on-cash return of ' + (Math.round(coc * 10) / 10) + '% clears your ' + tgtCoc + '% target. ' +
      'Cap Rate (' + (Math.round(capRate * 10) / 10) + '%) measures return as if you paid cash. Verify occupancy with AirDNA before closing.';
  } else if (coc >= tgtCoc * 0.75 && capRate >= 4.5) {
    verdict = 'Dig Deeper & Negotiate'; cls = 'warm';
    vsub = 'Cash-on-cash of ' + (Math.round(coc * 10) / 10) + '% is close to your ' + tgtCoc + '% target. ' +
      'A few more booked nights/month changes the math. Verify occupancy in AirDNA and negotiate on price.';
  } else {
    verdict = 'Thin Margins — Walk Away'; cls = 'pass';
    vsub = 'Cash-on-cash of ' + (Math.round(coc * 10) / 10) + '% misses your ' + tgtCoc + '% target. ' +
      'Negotiate price down significantly or find a property with stronger revenue potential.';
  }

  // DSCR bridge: a warm cash-on-cash deal that still clears lender DSCR is fundable.
  if (cls === 'warm' && dscr >= 1.25) {
    vsub += ' The income does cover the loan comfortably: DSCR ' + dscr.toFixed(2) + ' clears DealFit\'s 1.25 DSCR bar, even though cash-on-cash trails your target.';
  }

  return { effRent, platformFee, pmFee, totalExp, util: +util || 0, hoa: +hoa || 0, hoaYr, noi, capRate, downAmt, loan, mo, debt, cashflow, dscr, coc, grm, verdict, vsub, cls,
           rehab: +rehab || 0, pointsAmt, closingAmt };
}

// ─── 3.5.0 · Short-term stress test (owner ruling 2026-12-21, STR-07) ────────
// "I would like to add a stress test to short-term rentals. It's arguably more important there than elsewhere."
// One modest bad year, applied together: occupancy 5 points lower, nightly rate 5% lower, taxes + insurance, maintenance
// and utilities 10% higher, and the interest rate half a point higher. Graded like the other calculators:
//   fails  — the stressed deal loses money (cash flow below $0)
//   strong — it still pays its debt with room to spare (stressed DSCR ≥ 1.15; an all-cash deal that stays positive is strong)
//   tight  — positive, but with less room than that
export const STR_STRESS = { occPts: 0.05, revenue: 0.95, costs: 1.10, ratePts: 0.005, strongDscr: 1.15 };
export const STR_STRESS_TEXT = 'occupancy −5 points, revenue −5%, costs +10%, rate +0.5%';   // "revenue": the form asks for annual revenue, not a nightly rate
export function computeStrStress(i) {
  const s = computeStr({ ...i,
    occ: Math.max(0, i.occ - STR_STRESS.occPts), rent: i.rent * STR_STRESS.revenue,
    tax: (+i.tax || 0) * STR_STRESS.costs, maint: (+i.maint || 0) * STR_STRESS.costs, util: (+i.util || 0) * STR_STRESS.costs,
    interestRate: i.interestRate + STR_STRESS.ratePts });
  const survives = s.cashflow >= 0;
  const marginOfSafety = !survives ? 'fails' : (s.debt > 0 ? s.dscr >= STR_STRESS.strongDscr : true) ? 'strong' : 'tight';
  return { stressedCashflow: s.cashflow, stressedDscr: s.debt > 0 ? s.dscr : null, marginOfSafety };
}

// The highest purchase price at which the deal still meets the investor's cash-on-cash target, every other figure held as
// entered (STR-14: a miss is shown with the price that would work, the way Fix & Flip and Long-Term already do). Rounded
// DOWN to $1,000. null = no positive price meets the target at these revenue and cost figures.
export function strPriceForTarget(i) {
  const cocAt = (p) => computeStr({ ...i, price: p }).coc;
  if (!(i.tgtCoc > 0) || !(cocAt(1000) >= i.tgtCoc)) return null;
  let lo = 1000, hi = 2000;
  while (cocAt(hi) >= i.tgtCoc) { lo = hi; hi *= 2; if (hi > 1e9) return null; }
  while (hi - lo > 1000) { const mid = Math.floor((lo + hi) / 2000) * 1000; if (mid <= lo) break; if (cocAt(mid) >= i.tgtCoc) lo = mid; else hi = mid; }
  return lo;
}

// The verdict shown on screen: computeStr's own class and thresholds (unchanged), read together with the stress test.
//   · a Strong deal that loses money under stress is shown as "Dig Deeper" — it is not strong;
//   · a miss names the price that would meet the target and no longer says "negotiate price down significantly";
//   · an occupancy above the market's own range is called out.
// `ctx`: { tgtCoc, occPct, occHighPct (null when unknown), priceForTarget (null when none), price, money(n) }.
export function strVerdictWithStress(base, stress, ctx) {
  const r1 = (n) => { const r = Math.round(n * 10) / 10; return r < 0 ? '\u2212' + (-r) : String(r); };   // a true minus sign, as format.js pct
  let { verdict, vsub, cls } = base;
  const stressNote = stress.marginOfSafety === 'fails'
    ? 'it loses money under a modest stress test (' + STR_STRESS_TEXT + ' → ' + ctx.money(stress.stressedCashflow) + ' a year)'
    : null;
  if (cls === 'hot' && stressNote) {
    cls = 'warm'; verdict = 'Dig Deeper & Negotiate';
    vsub = 'Cash-on-cash of ' + r1(base.coc) + '% clears your ' + ctx.tgtCoc + '% target at your numbers, but ' + stressNote + '. Build in more cushion or negotiate the price.';
  } else if (cls === 'hot') {
    vsub += ' Survives a stress test (' + STR_STRESS_TEXT + ').';
  } else if (cls === 'pass') {
    const near = base.debt > 0 ? base.dscr >= 0.95 : base.cashflow >= 0;
    const head = base.cashflow < 0 ? 'Loses Money' : 'Thin Margins';   // user test 2026-12-27: "thin" read as a small profit on a deal that loses money
    verdict = head + (near ? ' — Misses Your Target' : ' — Walk Away');
    vsub = 'Cash-on-cash of ' + r1(base.coc) + '% misses your ' + ctx.tgtCoc + '% target.';
  }
  if (cls !== 'hot') {
    const p = ctx.priceForTarget;
    // Review findings: the price is the one where CASH-ON-CASH reaches the target (the verdict also weighs cap rate), and it is
    // named only when cash-on-cash actually misses the target.
    const misses = base.coc < ctx.tgtCoc;
    vsub += misses && p != null && p < ctx.price ? ' Cash-on-cash reaches your ' + ctx.tgtCoc + '% target at about ' + ctx.money(p) + ' (est.), with every other figure as entered.'
      : misses && p == null ? ' No purchase price reaches your target at these revenue and cost figures.' : '';
    if (cls === 'warm' && stressNote && base.cls !== 'hot') vsub += ' Also: ' + stressNote + '.';
  }
  if (ctx.occHighPct != null && ctx.occPct > ctx.occHighPct) {
    // Walk-through finding: this caution was the fifth sentence under a "Strong" headline. It leads.
    vsub = 'Check the occupancy first: ' + ctx.occPct + '% is above this market’s usual range (up to ' + ctx.occHighPct + '%), and every figure below depends on it. ' + vsub;
  }
  return { verdict, vsub, cls };
}
