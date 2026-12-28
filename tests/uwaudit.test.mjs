// Underwriting + mobile UX audit (2026-12-10) — regression suite for candidate C1.
// Run: node --import ./tests/_hooks/register-stubs.mjs tests/uwaudit.test.mjs
// Expected values are computed INDEPENDENTLY here (closed-form arithmetic written for this file, plus the figures Aaron
// reconciled by hand), never read back from the engine under test.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const F = await import('data:text/javascript,' + encodeURIComponent(readFileSync(join(here, '..', 'docs', 'src', 'js', 'finance.js'), 'utf8')));
const { flipResultChecks } = await import('../docs/src/js/flip.js');

let pass = 0, fail = 0;
const ok = (c, name) => { if (c) pass++; else { fail++; console.log('FAIL', name); } };
const near = (a, b, tol = 1) => Number.isFinite(a) && Math.abs(a - b) <= tol;

// ── Independent model (hand-written; mirrors the documented flip arithmetic, not the engine's code) ──────────────────
function indep({ P, arv, rep, hold, buyPct, sellPct, carry, ratePct, pointsPct, loan }) {
  const interest = loan * (ratePct / 100) / 12 * hold, pts = loan * pointsPct / 100;
  const outlay = P + rep + P * buyPct / 100 + carry * hold + interest + pts;          // everything before selling
  const profit = arv * (1 - sellPct / 100) - outlay;
  const cash = outlay - loan;
  return { profit, cash, roi: profit / cash * 100, ltc: loan / (P + rep) * 100, outlay };
}

// ── A. Aaron's conservative Rock Hill benchmark (85% purchase + 100% rehab) ──────────────────────────────────────────
const RH = { arv: 230000, rep: 50000, hold: 8, cc1: 0.02, cc2: 0.08, carry: 500, rate: 0.11, points: 0.03, self: false, target: 30000 };
const PCT = { ...RH, levPurchase: 85, levRehab: 100 };
for (const [P, eLoan, eProfit, eCash, eRoi] of [[100000, 135000, 41650, 34950, 119.2], [108407, 142146, 32336, 37118, 87.1]]) {
  const e = F.computeFlip({ ...PCT, ask: P });
  const i = indep({ P, arv: 230000, rep: 50000, hold: 8, buyPct: 2, sellPct: 8, carry: 500, ratePct: 11, pointsPct: 3, loan: 0.85 * P + 50000 });
  ok(near(e.loan, eLoan) && near(i.profit, eProfit) && near(e.profit, i.profit, 0.01), `A1 ${P}: loan ${Math.round(e.loan)} / profit ${Math.round(e.profit)} (Aaron ${eProfit})`);
  ok(near(e.cashIn, eCash) && near(e.roi, eRoi, 0.05) && near(e.roi, i.roi, 0.001), `A2 ${P}: cash ${Math.round(e.cashIn)} / ROI ${e.roi.toFixed(1)}% (Aaron ${eRoi}%)`);
  ok(e.loanMode === 'pct' && near(e.ltc, i.ltc, 0.001), `A3 ${P}: percentage loan, LTC ${e.ltc.toFixed(1)}%`);
}
// Target ceiling, closed form: profit(P) = 230000·0.92 − 50000 − 4000 − (1 + 0.02)P − (0.85P + 50000)(0.11·8/12 + 0.03) = 30000
const k = 0.11 * 8 / 12 + 0.03;
const ceilClosed = (230000 * 0.92 - 50000 - 4000 - 50000 * k - 30000) / (1.02 + 0.85 * k);
const ceil = F.solveMaxPriceForProfit(PCT, 30000);
ok(near(ceil, ceilClosed, 1) && near(ceil, 110516, 1), `A4 target ceiling ${ceil} (closed form ${ceilClosed.toFixed(1)}, Aaron ≈ $110,516)`);
const sP = F.computeNegotiationScenario({ ...PCT, ask: 135000, cc1: 2, cc2: 8 });
ok(sP.loanMode === 'pct' && sP.walkAway === ceil && near(sP.atWalkAway.loan, 0.85 * ceil + 50000, 1) && !sP.atWalkAway.loanExceedsCost,
  'A5 the plan re-figures the loan at the walk-away price (' + Math.round(sP.atWalkAway.loan) + ')');
ok(sP.atCounter && near(sP.atCounter.loan, 0.85 * sP.counter + 50000, 1) && sP.atCounter.ltc <= 100, 'A6 … and at the opening offer');

// ── B. Fixed-dollar loan: unchanged behaviour, now disclosed and flagged ─────────────────────────────────────────────
const FIX = { ...RH, loan: 164750 };
const f0 = F.computeFlip({ ...FIX, ask: 135000 });
ok(near(f0.profit, 2876) && near(F.computeFlipStress({ ...FIX, ask: 135000, financed: true }).stressedProfit, -14714), 'B1 at the ask: $2,876 profit, −$14,714 stressed (Aaron)');
const sF = F.computeNegotiationScenario({ ...FIX, ask: 135000, cc1: 2, cc2: 8 });
ok(sF.loanMode === 'fixed' && sF.counter === 100000 && sF.walkAway === 108407, `B2 fixed loan reproduces Aaron's plan: counter ${sF.counter}, ceiling ${sF.walkAway}`);
ok(sF.atCounter.loanExceedsCost && near(sF.atCounter.ltc, 164750 / 150000 * 100, 0.01) && near(sF.atCounter.roi, 466.2, 0.05), 'B3 at the counter the fixed loan exceeds the cost (109.8% LTC) and is flagged');
ok(sF.atWalkAway.loanExceedsCost && near(sF.atWalkAway.roi, 178.1, 0.05), 'B4 at the walk-away price too (178.1% ROI shown as not meaningful)');

// ── C. No percentages = byte-for-byte the old engine (production Rock Hill runs, 2026-12-10) ─────────────────────────
const G = { ask: 135000, arv: 250000, rep: 40000, cc1: 0.02, cc2: 0.05, carry: 3250, rate: 0.11, points: 0.03, self: false };
for (const [hold, loan, profit] of [[65, 0, -151450], [6, 0, 40300], [6, 161500, 26573]]) {
  const e = F.computeFlip({ ...G, hold, loan });
  const i = indep({ P: 135000, arv: 250000, rep: 40000, hold, buyPct: 2, sellPct: 5, carry: 3250, ratePct: 11, pointsPct: 3, loan });
  ok(near(e.profit, profit) && near(e.profit, i.profit, 0.01) && e.loanMode === (loan ? 'fixed' : 'cash'), `C1 hold ${hold}, loan ${loan}: ${Math.round(e.profit)}`);
}

// ── D. Soft input checks: they warn and never block ──────────────────────────────────────────────────────────────────
const V = (o) => F.validateInputs('flip', { ask: 135000, rep: 40000, loan: 0, price: 135000, cc1: 2, cc2: 5, rate: 11, points: 3, hold: 6, carry: 650, arv: 250000, ...o });
const has = (r, f) => r.warnings.some(w => w.field === f);
ok(has(V({ hold: 65 }), 'f-hold') && V({ hold: 65 }).errors.length === 0 && /more than 5 years/.test(V({ hold: 65 }).warnings[0].message), 'D1 65 months warns (more than 5 years) and does not block');
ok(!has(V({ hold: 18 }), 'f-hold') && has(V({ hold: 19 }), 'f-hold'), 'D2 the hold check starts above 18 months');
ok(has(V({ carry: 3250 }), 'f-carry') && !has(V({ carry: 2500 }), 'f-carry') && has(V({ carry: 2501 }), 'f-carry'), 'D3 monthly cost warns above 1% of ARV ($2,500 on $250,000)');
ok(V({ levPurchase: 101 }).errors.some(e => e.field === 'f-lev-p') && V({ levRehab: -1 }).errors.some(e => e.field === 'f-lev-r') && V({ levPurchase: 85, levRehab: 100 }).errors.length === 0, 'D4 percentages outside 0–100 are refused');
ok(V({ levPurchase: NaN }).errors.some(e => e.field === 'f-lev-p'), 'D5 a half-typed percentage blocks instead of defaulting');

// ── E. Verdict text names the walk-away the plan uses, never the 70% rule as the ceiling ────────────────────────────
{
  const d = { ...G, hold: 6, loan: 0, target: 43000 };
  const e = F.computeFlip(d), nego = F.flipNegotiationGuidance(d);
  const s = F.computeFlipStress({ ...d, financed: false });
  const v = F.flipVerdict({ profit: e.profit, roi: e.roi, target: 43000, maxOffer: e.maxOffer, marginOfSafety: s.marginOfSafety, stressedProfit: s.stressedProfit, self: false, ask: 135000, nego });
  ok(v.cls === 'warm' && /walk above \$132,352/.test(v.vsub) && !/\$135,000 max offer/.test(v.vsub) && /clears your \$43,000 target/.test(v.vsub), 'E1 warm text: ' + v.vsub);
  ok(/strong-deal bar \(your target is \$43,000\)/.test(v.vsub), 'E2 the $50,000 bar is named as DealFit’s and the target as the investor’s ("own" dropped 2026-12-27: it can be the pre-filled one)');
}
{
  const v = F.flipVerdict({ profit: 20000, roi: 10, target: 40000, maxOffer: 90000, marginOfSafety: 'tight', stressedProfit: 5000, self: false, ask: 80000, nego: null });
  // RE-PINNED 2026-12-25 (owner: "remove the $25k floor"): $20,000 of profit is no longer "not a deal" by itself, so this result is
  // "needs review"; its sentence still names the rule price and never "Max offer".
  // RE-PINNED again 2026-12-25 (owner: "Yes, warning only"): without negotiation figures the rule price is given for reference.
  ok(v.cls === 'warm' && /70% rule-of-thumb price is \$90,000/.test(v.vsub) && !/Max offer/.test(v.vsub), 'E3 the text names the rule price: ' + v.vsub);
}

// ── F. Decision figures (closed form) ────────────────────────────────────────────────────────────────────────────────
{
  const e = F.computeFlip({ ...G, hold: 6, loan: 0 });
  const dfig = F.flipDecisionFigures({ totalIn: e.totalIn, profit: e.profit, cc2: 0.05 });
  ok(near(dfig.totalProjectCost, 197200) && near(dfig.breakEvenResale, 197200 / 0.95, 0.01) && near(dfig.returnOnCost, 40300 / 197200 * 100, 0.0001), 'F1 total cost $197,200, break-even resale $207,579, return on cost 20.4%');
  const e2 = F.computeFlip({ ...G, hold: 6, loan: 0, arv: dfig.breakEvenResale });
  ok(near(e2.profit, 0, 0.01), 'F2 selling at the break-even resale price leaves $0 profit');
}

// ── G. Result checks (market, fixed vs market holding cost) ──────────────────────────────────────────────────────────
{
  const gv = { slug: 'greenville-sc', name: 'Greenville SC', state: 'SC' };
  const c1 = flipResultChecks({ market: gv, city: 'Rock Hill', state: 'SC' });
  ok(c1.length === 1 && /Greenville SC, but this property is in Rock Hill, SC/.test(c1[0].text), 'G1 Rock Hill under Greenville assumptions is named');
  ok(flipResultChecks({ market: gv, city: 'Greenville', state: 'SC' }).length === 0, 'G2 same city: no note');
  ok(/in NC/.test(flipResultChecks({ market: gv, city: '', state: 'NC' })[0].text), 'G3 another state is named');
  // RE-PINNED 2026-12-10 (owner decision 1): the holding estimate excludes loan costs by construction, so the C1 "market
  // estimate with a loan" note is gone; a holding estimate whose TAX part is flagged (likely low / placeholder) says so.
  { const flagged = { method: 'market', flag: 'likely-understated', text: 'Estimated from X.' }, clean = { method: 'jurisdiction', flag: null, text: 'Rock Hill.' };
    ok(flipResultChecks({ carrySource: 'estimate', taxEstimate: flagged, carry: 715 }).some(c => /likely LOW/.test(c.text))
       && flipResultChecks({ carrySource: 'estimate', taxEstimate: clean, carry: 715 }).length === 0
       && flipResultChecks({ carrySource: 'other', taxEstimate: flagged, carry: 715 }).length === 0
       && flipResultChecks({ financed: true, carrySource: 'market', carry: 3250 }).length === 0,
       'G4 a flagged tax estimate in the holding cost is called out; a jurisdiction estimate or the investor\'s own total is not'); }
  ok(flipResultChecks({ warnings: [{ field: 'f-hold', label: 'Hold period', message: 'x' }] })[0].text === 'Hold period: x', 'G5 input warnings ride along with the result');
}

// ── I. Saved deals: the Pipeline badge re-derives a percentage-financed deal exactly as the analyzer analyzed it ────
{
  const P = await import('../docs/src/js/pipeline.js');
  const rec = { type: 'flip', ask: 135000, arv: 230000, rep: 50000, hold: 8, cc1: 2, cc2: 8, carry: 500, target: 30000, rate: 0.11, points: 0.03, self: false,
                loan: 164750, loanMode: 'pct', levPurchase: 85, levRehab: 100 };
  const eng = { ask: 135000, arv: 230000, rep: 50000, hold: 8, cc1: 0.02, cc2: 0.08, carry: 500, rate: 0.11, points: 0.03, self: false, target: 30000, levPurchase: 85, levRehab: 100 };
  const e = F.computeFlip(eng), nego = F.flipNegotiationGuidance(eng), s = F.computeFlipStress({ ...eng, loan: e.loan, financed: true });
  const want = F.flipVerdict({ profit: e.profit, roi: e.roi, target: 30000, maxOffer: e.maxOffer, marginOfSafety: s.marginOfSafety, stressedProfit: s.stressedProfit, self: false, ask: 135000, nego });
  const live = P.liveFlipVerdict(rec);
  // RE-PINNED 2026-12-25 (the stress test is a warning now): this deal makes money at the ask and loses under stress, so it reads
  // "needs review"; its walk-away price ($110,516, the target price, as before) is in the sentence, no longer the headline.
  ok(live && live.verdict === want.verdict && live.vsub === want.vsub && live.cls === 'warm' && /walk above \$110,516/.test(live.vsub), 'I1 saved percentage deal: the Pipeline verdict is the analyzer\u2019s (' + (live && live.vsub) + ')');
  const { loanMode, levPurchase, levRehab, ...asFixed } = rec;   // what production 384a510 (rollback) effectively reads: the stored dollar loan
  const old = P.liveFlipVerdict(asFixed);
  ok(old && /walk above \$108,407/.test(old.vsub), 'I2 the same record read as a fixed loan (production / rollback) keeps the old fixed-loan answer (' + (old && old.vsub) + ')');
}

// ── H. Parity: with no percentages, every engine output equals production 384a510's engine (3,000 seeded random deals) ──
{
  const { execFileSync } = await import('node:child_process');
  let baseSrc = null;
  try { baseSrc = execFileSync('git', ['-C', join(here, '..'), 'show', '384a510fe8c18e8adb2835a3c86a96f1f61c3feb:docs/src/js/finance.js'], { encoding: 'utf8' }); } catch { /* no history */ }
  if (!baseSrc) { fail++; console.log('FAIL H0 production finance.js unreadable (run from a clone with history)'); }
  else {
    const B = await import('data:text/javascript,' + encodeURIComponent(baseSrc));
    let seed = 20261210; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const pick = (lo, hi, step = 1) => lo + Math.round(rnd() * (hi - lo) / step) * step;
    const strip = (o) => { if (!o || typeof o !== 'object') return o; const c = { ...o }; delete c.loan; delete c.loanMode; delete c.loanAtAsk; delete c.levPurchase; delete c.levRehab; delete c.strongBar;
      // RE-PINNED fix 2026-12-14 (N1120-B (c)): the financed label was renamed 'LTV' → 'Loan / ARV' (it is loan ÷ ARV). Label only:
      // map it back; every figure must still equal production exactly.
      if (c.ltvLabel === 'Loan / ARV') c.ltvLabel = 'LTV';
      for (const k of ['atCounter', 'atWalkAway']) if (c[k]) { c[k] = { ...c[k] }; delete c[k].loan; delete c[k].ltc; delete c[k].loanExceedsCost; } return c; };
    // RE-PINNED 2026-12-25 (owner: "Yes, warning only"). computeFlip and the stress test must still equal production on every deal.
    // The negotiation guidance must equal production EXACTLY wherever production's walk-away was already the target price (or there
    // was no guidance, or the target was out of reach). Where production's walk-away was the rule price, or the rule left no price
    // while the target was reachable, the ONE intended difference is checked instead: the walk-away is now production's own target
    // price, with every other input to it (rule price, target price, guidance band, conservative and comfort prices) unchanged.
    const unflag = (o) => { if (!o || typeof o !== 'object') return o; const c = strip(o); delete c.overRule; delete c.walkAwayStressFails; return c; };   // the two new flags are wording, not figures
    let bad = 0, n = 0, same = 0, moved = 0, moved2 = 0;
    for (let i = 0; i < 3000; i++) {
      const arv = pick(60000, 900000, 1000), ask = pick(20000, arv, 1000), rep = pick(0, 200000, 500);
      const d = { ask, arv, rep, hold: pick(1, 24), cc1: pick(0, 6) / 100, cc2: pick(0, 10) / 100, carry: pick(0, 5000, 50), loan: rnd() < 0.5 ? 0 : pick(0, ask + rep, 1000),
                  rate: pick(0, 16, 0.25) / 100, points: pick(0, 5, 0.5) / 100, self: rnd() < 0.3, target: pick(5000, 120000, 1000) };
      const a1 = JSON.stringify(B.computeFlip(d)), b1 = JSON.stringify(strip(F.computeFlip(d)));
      const a4 = JSON.stringify(B.computeFlipStress({ ...d, financed: d.loan > 0 })), b4 = JSON.stringify(F.computeFlipStress({ ...d, financed: d.loan > 0 }));
      const P = B.flipNegotiationGuidance(d), N = F.flipNegotiationGuidance(d);
      const sd = { ...d, cc1: d.cc1 * 100, cc2: d.cc2 * 100 };
      const PS = B.computeNegotiationScenario(sd), NS = F.computeNegotiationScenario(sd);
      // RE-PINNED 2026-12-25, later (owner: "Yes, tie it to my target"): the suggested range's minimum is the investor's target when that
      // is under $25,000. Where production's $25,000 minimum was what set the range (target and the percent-of-ARV figure both under it),
      // the range, and the two prices solved from it, differ by design: that ONE difference is checked, and nothing else may move.
      const pctPoint = P ? 0.10 * d.arv * P.guidance.intensity * P.guidance.holdMult : 0;
      const tEff = P ? Math.max(0, d.target - P.guidance.laborAllowance) : 0;   // review round 14: the target sets the minimum LESS the labor allowance
      const floorMoved = !!P && tEff < 25000 && pctPoint < 25000;
      let okG;
      if (floorMoved) {
        const want = Math.max(tEff, pctPoint);
        okG = !!N && Math.abs(N.guidance.investmentPoint - want) < 1e-6 && N.guidance.investmentPoint < P.guidance.investmentPoint + 1e-9 && N.guidance.laborAllowance === P.guidance.laborAllowance
          && Math.abs(N.guidance.lowRaw - (want * 0.9 + P.guidance.laborAllowance)) < 1e-6 && Math.abs(N.guidance.highRaw - (want * 1.1 + P.guidance.laborAllowance)) < 1e-6
          && N.userCeiling === P.userCeiling && N.ruleCeiling === P.ruleCeiling && N.target === P.target && N.walkAway === P.userCeiling && N.noWorkablePrice === (P.userCeiling === null)
          && (N.counter === null || N.counter <= N.walkAway)
          && (N.noWorkablePrice || (N.conservativeCeiling === F.solveMaxPriceForProfit(d, N.guidance.lowRaw) && N.counterComfortRaw === F.solveMaxPriceForProfit(d, N.guidance.highRaw))); moved2++;
      } else if (!P || P.userCeiling === null || (!P.noWorkablePrice && P.ruleBound === false)) {
        okG = JSON.stringify(P) === JSON.stringify(unflag(N)) && JSON.stringify(PS) === JSON.stringify(unflag(NS)); same++;
      } else {   // production walked away at the rule price (or had no price under the rule) though the target was reachable
        okG = N.noWorkablePrice === false && N.walkAway === P.userCeiling && N.userCeiling === P.userCeiling && N.ruleCeiling === P.ruleCeiling && N.ruleBound === false && N.target === P.target
          && JSON.stringify(N.guidance) === JSON.stringify(P.guidance) && N.walkAway > 0 && (N.counter === null || N.counter <= N.walkAway)
          && (P.noWorkablePrice || (N.conservativeCeiling === P.conservativeCeiling && N.counterComfortRaw === P.counterComfortRaw))
          && NS.walkAway === N.walkAway && NS.atWalkAway && NS.atWalkAway.price === N.walkAway; moved++;
      }
      n++; if (a1 !== b1 || a4 !== b4 || !okG) { bad++; if (bad < 3) console.log('  parity diff', JSON.stringify(d)); }
    }
    ok(bad === 0 && same > 500 && moved > 500 && moved2 > 20, `H1 ${n} random deals: computeFlip and the stress test equal production on all; the negotiation guidance equals it on ${same}, differs only by the walk-away (now the target price) on ${moved}, and only by the suggested range's minimum (now the investor's lower target) on ${moved2} (${bad} fail)`);
  }
}

// ── T. Candidate C2 (owner direction 2026-12-10): investment-property tax, market ≠ jurisdiction, itemized holding ─────
// Expected figures come from the SC Association of Counties 2025 rate book and NC DOR tables, re-added here by hand.
{
  const PT = await import('../docs/src/js/propertyTax.js');
  const CLT = { name: 'Charlotte NC', taxRate: 0.0083 }, GVL = { name: 'Greenville SC', taxRate: 0.0057 };
  // T1 Rock Hill, SC (York County, Rock Hill School District 3), tax year 2026 (York County Auditor, 2026 Millage Levies):
  // 6% of value × (67.2 + 94.7 + 30.0 + 47.0 + 185.1 + 1.0 = 425.0 mills). Owner-occupied: 4% × 209.9 (the county's published figure).
  const rh = PT.estimateInvestmentTax({ state: 'SC', city: 'Rock Hill', value: 135000, market: CLT, fallbackPct: 1.25 });
  ok(rh.method === 'jurisdiction' && near(rh.rate, 0.06 * 0.4250, 1e-9) && rh.annual === Math.round(135000 * 0.06 * 0.425) && rh.annual === 3443 && rh.flag === null
     && /Rock Hill, SC/.test(rh.text) && /York County/.test(rh.text) && /about 0\.84%/.test(rh.text) && /tax year 2026/.test(rh.text) && /verify with the county/.test(rh.text),
     'T1 Rock Hill, SC investment property (tax year 2026): 2.55% of value ($3,443 a year on $135,000); an owner-occupied home would pay about 0.84%');
  // T2 the market never supplies the jurisdiction: Rock Hill with the Charlotte market is still taxed as SC, not at NC's rate.
  const rhG = PT.estimateInvestmentTax({ state: 'SC', city: 'Rock Hill', value: 135000, market: GVL, fallbackPct: 1.25 });
  ok(rh.annual === rhG.annual && rh.annual !== Math.round(135000 * CLT.taxRate) && !/Charlotte/.test(rh.text),
     'T2 Rock Hill is taxed by its own jurisdiction whichever market (Charlotte, Greenville) supplies the benchmarks');
  // T3 Charlotte, NC: county 49.27¢ + city 29.30¢ per $100 = 0.7857%; NC taxes investment and owner homes alike (no owner comparison line).
  const ch = PT.estimateInvestmentTax({ state: 'NC', city: 'Charlotte', value: 135000, market: CLT, fallbackPct: 1.25 });
  ok(ch.method === 'jurisdiction' && near(ch.rate, 0.007857, 1e-9) && ch.annual === Math.round(135000 * 0.007857) && !/owner-occupied home here/.test(ch.text),
     'T3 Charlotte, NC: 0.79% of value, the same for investment and owner-occupied homes');
  // T4 cross-border with no data: an SC place DealFit has no rate for, under the Charlotte (NC) market → flat placeholder, flagged, NC rate refused.
  const ak = PT.estimateInvestmentTax({ state: 'SC', city: 'Aiken', value: 100000, market: CLT, fallbackPct: 1.25 });
  ok(ak.method === 'fallback' && ak.annual === 1250 && ak.flag === 'unreviewed' && /rate is not used/.test(ak.text) && /6%/.test(ak.text),
     'T4 an SC property under the Charlotte market without SC data: flat 1.25% placeholder, flagged, Charlotte\'s rate refused, SC rule explained');
  // T5 same-state market fallback is labelled by the state's rule: SC (higher) is flagged likely LOW; TN (same) is not flagged.
  const sc = PT.estimateInvestmentTax({ state: 'SC', city: 'Aiken', value: 100000, market: GVL, fallbackPct: 1.25 });
  const tn = PT.estimateInvestmentTax({ state: 'TN', city: 'Franklin', value: 100000, market: { name: 'Nashville TN', taxRate: 0.0056 }, fallbackPct: 1.25 });
  ok(sc.method === 'market' && sc.flag === 'likely-understated' && /Likely LOW/.test(sc.text) && tn.method === 'market' && tn.flag === null && /25%/.test(tn.text),
     'T5 a same-state market rate: South Carolina flagged likely LOW for investment property; Tennessee (same treatment) not flagged');
  // T6 every SC jurisdiction's mills equal the sum of its listed components (the rate book, re-added); ratio 6% / owner 4%.
  const bad = PT.TAX_JURISDICTIONS.filter(j => j.state === 'SC').filter(j => {
    const nums = (j.parts.match(/\d+\.\d/g) || []).map(Number);
    const listed = /school 302\.7 \(/.test(j.parts) ? nums.filter((x, i) => i < 3).reduce((a, b) => a + b, 0) : nums.reduce((a, b) => a + b, 0);
    return Math.abs(listed / 1000 - j.mills) > 1e-6 || j.ratio !== 0.06 || j.ownerRatio !== 0.04 || !(j.ownerMills < j.mills);
  });
  ok(bad.length === 0 && PT.TAX_JURISDICTIONS.filter(j => j.state === 'SC').length >= 20, 'T6 every SC jurisdiction\'s millage equals its listed components; 6% investment ratio (' + (bad.map(j => j.key).join(', ') || 'none differ') + ')');
  // T7 the itemized holding estimate: tax on the price + $125 insurance + $200 utilities + $100 upkeep (DealFit placeholders), no loan costs.
  const h = PT.holdingEstimate({ state: 'SC', city: 'Rock Hill', value: 135000, market: CLT, fallbackPct: 1.25 });
  ok(h.items.tax === Math.round(3443 / 12) && h.items.ins === 125 && h.items.util === 200 && h.items.misc === 100 && h.total === 287 + 425 && !h.taxMissing,
     'T7 Rock Hill holding cost on $135,000 (tax year 2026): tax $287 + insurance $125 + utilities $200 + upkeep $100 = $712 a month (was the Greenville market\'s $3,250)');
  // T8 no market and no address: the flat placeholder, flagged — never a silent number.
  const nn = PT.estimateInvestmentTax({ state: '', city: '', value: 200000, market: null, fallbackPct: 1.25 });
  ok(nn.method === 'fallback' && nn.annual === 2500 && nn.flag === 'unreviewed', 'T8 no market or address: 1.25% placeholder, flagged');
  // T9 the market state is read from the market name; "Asheville NC ⚠️" → NC.
  ok(PT.marketState('Asheville NC ⚠️') === 'NC' && PT.marketState('Charlotte NC') === 'NC' && PT.normState(' sc ') === 'SC' && PT.findJurisdiction('sc', 'city of rock hill').key === 'sc-rock-hill',
     'T9 market state and jurisdiction lookup normalise names');
  // T10 the analyzer's estimate helper uses the property's jurisdiction and the market's LTR rate only as a same-state fallback.
  const FLP = await import('../docs/src/js/flip.js');
  ok(FLP.flipHoldingFor({ slug: 'charlotte-nc', price: 135000, city: 'Rock Hill', state: 'SC' }).total === 712
     && FLP.flipHoldingFor({ slug: 'charlotte-nc', price: 135000 }).items.tax === Math.round(135000 * 0.0083 / 12),
     'T10 flipHoldingFor: Rock Hill under Charlotte = $712; no address = Charlotte\'s market rate');
}

// ── U. Per-deal market (owner direction 2026-12-10): suggested from the property, chosen per deal, never a locked slot's ──
{
  const DM = await import('../docs/src/js/dealMarket.js');
  const FLP = await import('../docs/src/js/flip.js');
  ok(JSON.stringify(DM.suggestMarket({ city: 'Rock Hill', state: 'SC' })) === JSON.stringify({ id: 'charlotte-nc', name: 'Charlotte NC', how: 'metro' })
     && DM.suggestMarket({ city: 'Charlotte', state: 'NC' }).how === 'city' && DM.suggestMarket({ city: 'Greenville', state: 'SC' }).id === 'greenville-sc'
     && DM.suggestMarket({ city: 'Rock Hill', state: 'NC' }) === null && DM.suggestMarket({ city: 'Nowhere', state: 'SC' }) === null && DM.suggestMarket({ city: '', state: 'SC' }) === null,
     'U1 Rock Hill, SC suggests Charlotte NC (same metro); a city market matches itself; an unknown place or the wrong state suggests nothing (never a guess)');
  const locked = DM.dealMarketPlan({ id: 'charlotte-nc', unlocked: false }), open = DM.dealMarketPlan({ id: 'charlotte-nc', unlocked: true });
  ok(locked.regionalOnly === true && locked.region === 'Southeast' && open.regionalOnly === false && DM.dealMarketPlan({ id: 'nope', unlocked: true }) === null,
     'U2 a market without plan data is used through its region\'s figures; with plan data, its own');
  // U3 the preset with regional figures writes the Southeast target (9% of $310,000 = $28,000), not Charlotte's ($38,000 from $427,000).
  const store = new Map(); const stub = (id) => { if (!store.has(id)) store.set(id, { id, value: '', dataset: {}, classList: { add() {}, remove() {} }, style: {}, innerHTML: '', textContent: '', dispatchEvent() { return true; }, addEventListener() {}, querySelectorAll: () => [], querySelector: () => null }); return store.get(id); };
  const hadDoc = 'document' in globalThis, oldDoc = globalThis.document;
  globalThis.document = { getElementById: stub, querySelector: () => null, querySelectorAll: () => [], createElement: () => stub('x') };
  FLP.setFlipPreset('charlotte-nc', null, { regionalOnly: true }); const regT = stub('f-target').value;
  stub('f-target').value = ''; FLP.setFlipPreset('charlotte-nc', null); const ownT = stub('f-target').value;
  if (hadDoc) globalThis.document = oldDoc; else delete globalThis.document;
  ok(regT === (Math.round(310000 * 0.09 / 1000) * 1000).toLocaleString() && ownT === (Math.round(427000 * 0.09 / 1000) * 1000).toLocaleString(),
     'U3 regional figures for a locked market: target ' + regT + ' (Southeast), not ' + ownT + ' (Charlotte\'s own data)');
}

// ── V. Corrections from the independent §4A review of C1 (f96e18a) ─────────────────────────────────────────────
{
  const PL = await import('../docs/src/js/pipeline.js');
  const base = { ask: 135000, rep: 50000, loanMode: 'pct', levPurchase: 85, levRehab: 100 };
  ok(PL.pctConsistent({ ...base, loan: 164750 }) && !PL.pctConsistent({ ...base, ask: 130000, loan: 164750 }) && !PL.pctConsistent({ ask: 1, rep: 1, loan: 1 }),
     'V1 (L5) percentages count only while the stored loan is what they give; a record an older release re-saved with a fixed loan reads as that loan');
  const mixed = { type: 'flip', ask: 130000, arv: 230000, rep: 50000, hold: 8, cc1: 2, cc2: 8, carry: 500, target: 30000, self: false, loan: 164750, rate: 0.11, points: 0.03, loanMode: 'pct', levPurchase: 85, levRehab: 100 };
  const fixed = { ...mixed }; delete fixed.loanMode; delete fixed.levPurchase; delete fixed.levRehab;
  ok(JSON.stringify(PL.liveFlipVerdict(mixed)) === JSON.stringify(PL.liveFlipVerdict(fixed)), 'V2 (L5) the live badge reads a mixed record exactly as its fixed loan');
  const fl = flipResultChecks({ fixedLoanAt: [{ w: 'opening offer', P: 100000, loan: 164750, ltc: 109.8 }] });
  ok(fl.length === 1 && /fixed \$164,750 loan/.test(fl[0].text) && /109% of cost|110% of cost/.test(fl[0].text) && /not a realistic loan/.test(fl[0].text),
     'V3 (M2) a fixed loan above cost at the suggested price is flagged on the result itself');
  const w = F.validateInputs('flip', { ask: 100000, rep: 0, loan: 0, price: 100000, cc1: 25, cc2: 0, rate: 10, points: 3, hold: 5, holdTyped: '0', carry: 500, arv: 200000 }).warnings.map(x => x.field).sort().join();
  ok(w === 'f-cc1,f-cc2,f-hold', 'V4 (L7) a 0-month hold, 0% selling costs and 25% buying costs each get a soft check (' + w + ')');
}

// ── W. Per-deal market on the rental analyzers (owner item 5): a locked market supplies its REGION's rent and vacancy ──
{
  const LT = await import('../docs/src/js/ltr.js');
  const store = new Map(); const stub = (id) => { if (!store.has(id)) store.set(id, { id, value: '', dataset: {}, classList: { add() {}, remove() {} }, style: {} }); return store.get(id); };
  const hadDoc = 'document' in globalThis, oldDoc = globalThis.document;
  globalThis.document = { getElementById: stub, querySelector: () => null, querySelectorAll: () => [] };
  LT.setLtrPreset('charlotte-nc', null, { regionalOnly: true }); const reg = [stub('l-rent').value, String(stub('l-vac').value)];
  stub('l-rent').value = ''; stub('l-vac').value = ''; LT.setLtrPreset('charlotte-nc', null); const own = [stub('l-rent').value, String(stub('l-vac').value)];
  if (hadDoc) globalThis.document = oldDoc; else delete globalThis.document;
  ok(reg[0] === '1,500' && reg[1] === '6' && own[0] !== reg[0] && LT.ltrRegionalFor('charlotte-nc').rent2br === 1500,
     'W1 Long-Term, locked Charlotte: Southeast regional rent $1,500 / 6% vacancy, not Charlotte\'s own (' + own.join(' / ') + ')');
}

// ── X. Corrections from the independent §4A review of eaac26d ───────────────────────────────────────────────────────
{
  const PL = await import('../docs/src/js/pipeline.js');
  const SV = await import('../docs/src/js/sharedView.js');
  const FLP = await import('../docs/src/js/flip.js');
  const fixed = { type: 'flip', ask: 135000, arv: 230000, rep: 50000, hold: 8, cc1: 2, cc2: 8, carry: 500, target: 30000, self: false, loan: 164750, rate: 0.11, points: 0.03 };
  const pctD = { ...fixed, loanMode: 'pct', levPurchase: 85, levRehab: 100 };
  ok(/opening offer \(\$100,000, 110% of cost\)/.test(PL.fixedLoanFlag(fixed)) && PL.fixedLoanFlag(pctD) === '' && PL.fixedLoanFlag({ ...fixed, loan: 0 }) === '',
     'X1 (M2) the Pipeline card flags a fixed loan above cost at the suggested prices; percentage and cash deals are not flagged');
  const html = SV.buildSharedDealHTML({ name: 'x', type: 'flip', data: fixed });
  ok(/Leverage check/.test(html) && /not a realistic loan/.test(html) && !/Leverage check/.test(SV.buildSharedDealHTML({ name: 'x', type: 'flip', data: pctD })),
     'X2 (M2) the shared view carries the same leverage check');
  const lockedTax = FLP.flipHoldingFor({ slug: 'charlotte-nc', price: 200000, city: 'Matthews', state: 'NC', regionalOnly: true }).tax;
  ok(lockedTax.method === 'fallback' && !/0\.83%/.test(lockedTax.text), 'X3 (L2) a locked market\'s own tax rate is not used or shown');
  const w = F.validateInputs('flip', { ask: 1350007, rep: 500007, loan: 0, price: 1350007, cc1: 2, cc2: 6, rate: 10, points: 3, hold: 5, carry: 500, arv: 230000 }).warnings.map(x => x.field).sort().join();
  ok(/f-ask/.test(w) && /f-rep/.test(w), 'X4 (F1) a price or repairs above the ARV is called out (' + w + ')');
  const page = readFileSync(join(here, '..', 'docs', 'index.html'), 'utf8'), mainSrc = readFileSync(join(here, '..', 'docs', 'src', 'js', 'main.js'), 'utf8');
  ok(/Market data for 4 markets, not 2/.test(page) && !/Analyze deals in 4 markets/.test(page + mainSrc), 'X5 (F3) the Investor plan says "Market data for 4 markets, not 2"');
  // RE-PINNED (5059abf §4A N5): the touch-select rule itself, exercised — not only its source text.
  const US = await import('../docs/src/js/uwSteps.js');
  const inp = (o) => ({ tagName: 'INPUT', type: 'text', value: '135,000', getAttribute: (k) => (o.attrs || {})[k] ?? null, hasAttribute: (k) => k in (o.attrs || {}),
    closest: (sel) => (o.inside && sel.includes(o.inside) ? {} : null), ...o });
  ok(US.touchSelects(inp({ attrs: { 'data-currency': '' }, inside: '#page-flip' })) && US.touchSelects(inp({ type: 'number', value: '5', inside: '#page-rental' }))
     && US.touchSelects(inp({ attrs: { inputmode: 'decimal' }, value: '85', inside: '.deal-edit-form' })) && US.touchSelects(inp({ attrs: { inputmode: 'numeric' }, inside: '#page-rapid' }))
     && !US.touchSelects(inp({ attrs: {}, value: '121 N Jones', inside: '#page-flip' })) && !US.touchSelects(inp({ attrs: { 'data-currency': '' }, value: '', inside: '#page-flip' }))
     && !US.touchSelects(inp({ attrs: { 'data-currency': '' }, inside: '#page-guide' })) && !US.touchSelects({ tagName: 'SELECT', value: 'x' })
     && /touchSelects\(el\)/.test(mainSrc) && /addEventListener\('touchend'/.test(mainSrc),
     'X6 (F1, N1, N5) a tap selects every filled number field (price, %, rents, editor) on first focus and on a re-tap; text, empty and non-analyzer fields are left alone');
}

// ── Y. Texas and Florida jurisdictions (owner item 6): every row's components add to its total; year and source shown ──
{
  const PT = await import('../docs/src/js/propertyTax.js');
  const rows = PT.TAX_JURISDICTIONS.filter(j => j.state === 'TX' || j.state === 'FL');
  const bad = rows.filter(j => {
    const [lhs, rhs] = j.parts.split(' = ');
    const sum = (lhs.match(/\d+\.\d+/g) || []).map(Number).reduce((a, b) => a + b, 0);
    const total = +(rhs.match(/\d+\.\d+/) || [0])[0];
    const rate = j.state === 'TX' ? total / 100 : total / 1000;
    return Math.abs(sum - total) > 1e-6 || Math.abs(rate - j.mills) > 1e-9 || !(j.year >= 2025) || !j.source;
  });
  ok(bad.length === 0 && rows.filter(j => j.state === 'TX').length === 10 && rows.filter(j => j.state === 'FL').length === 7,
     'Y1 10 Texas and 7 Florida cities: components add to each total, rate = total ÷ 100 (TX) or ÷ 1,000 (FL), year and source carried (' + (bad.map(j => j.key).join(', ') || 'none differ') + ')');
  const d = PT.estimateInvestmentTax({ state: 'TX', city: 'Dallas', value: 200000, market: { name: 'Dallas TX', taxRate: 0.0192 }, fallbackPct: 1.25 });
  ok(d.method === 'jurisdiction' && d.annual === Math.round(200000 * 0.0222676) && /tax year 2026/.test(d.text) && /first year is at market/.test(d.text),
     'Y2 Dallas: $4,454 a year on $200,000 (2.2268%), not the 1.92% market average; tax year and first-year market value stated');
  const j = PT.estimateInvestmentTax({ state: 'FL', city: 'Jacksonville', value: 200000, market: null, fallbackPct: 1.25 });
  ok(/tax year 2025/.test(j.text) && /not posted/.test(j.text), 'Y3 Jacksonville says plainly that its rates are 2025 because 2026 was not posted');
}

// ── Z. The owner's permanent Rock Hill regression (Aaron, 2026-12-10): conservative scenario, 11% fixed loan, $715 holding ──
{
  const RHZ = { ask: 135000, arv: 230000, rep: 50000, hold: 8, cc1: 0.02, cc2: 0.08, carry: 715, loan: 164750, rate: 0.11, points: 0.03, self: false };
  const e = F.computeFlip(RHZ), s = F.computeFlipStress({ ...RHZ, financed: true, target: 30000 });
  const i = indep({ P: 135000, arv: 230000, rep: 50000, hold: 8, buyPct: 2, sellPct: 8, carry: 715, ratePct: 11, pointsPct: 3, loan: 164750 });
  // stress by hand: ARV -5%, rehab +10%, one more month (loan held)
  const st = 230000 * 0.95 * 0.92 - (135000 + 55000 + 2700 + 715 * 9 + 164750 * 0.11 / 12 * 9 + 164750 * 0.03);
  ok(Math.round(e.profit) === 1156 && near(e.profit, i.profit) && Math.round(s.stressedProfit) === -16649 && near(s.stressedProfit, st),
     'Z1 Rock Hill, $715 holding, 11%: profit $' + Math.round(e.profit) + ' (owner: ~$1,156), stressed $' + Math.round(s.stressedProfit) + ' (owner: ~-$16,649); both match the hand model');
}

// ── AA. Corrections from the independent §4A review of 5059abf ────────────────────────────────────────────────────────
{
  const w = F.validateInputs('flip', { ask: 135000, rep: 50000, loan: 0, price: 135000, cc1: 2, cc2: 6, rate: 10, points: 3, hold: 5, carry: 500, arv: 2350000 }).warnings.map(x => x.field);
  const ok1 = F.validateInputs('flip', { ask: 135000, rep: 50000, loan: 0, price: 135000, cc1: 2, cc2: 6, rate: 10, points: 3, hold: 5, carry: 500, arv: 250000 }).warnings.map(x => x.field);
  ok(w.includes('f-arv') && !ok1.includes('f-arv'), 'AA1 (N1) an ARV over three times price plus repairs ($2,350,000 vs $185,000) is called out; a normal ARV is not');
}

// ── AB. Final review B: the shared view calls a mixed (older-release-edited) record a fixed loan ──
{ const SV2 = await import('../docs/src/js/sharedView.js');
  const mixed = { type: 'flip', ask: 130000, arv: 230000, rep: 50000, hold: 8, cc1: 2, cc2: 8, carry: 500, target: 30000, loan: 164750, rate: 0.11, points: 0.03, loanMode: 'pct', levPurchase: 85, levRehab: 100 };
  const good = { ...mixed, ask: 135000 };
  ok(/\$164,750 fixed loan/.test(SV2.buildSharedDealHTML({ name: 'm', type: 'flip', data: mixed })) && /85% of price \+ 100% of rehab/.test(SV2.buildSharedDealHTML({ name: 'g', type: 'flip', data: good })),
     'AB1 a record whose percentages no longer give its loan is shown as a fixed loan; a consistent one as percentages'); }

// ── §VAL · 2026-12-25: a real Jacksonville deal was reviewed independently (GPT) and reconciled; the engine reproduced every figure.
// The owner then ruled, the same day, that DealFit must WARN and show the numbers, not decide an investor's risk tolerance:
//   · "remove the $25k floor. the floor should be set by the investor, a warning is warranted for deals that have less than $15K"
//   · the 70% rule: "Yes, warning only" (reversing his 2026-12-21 "keep the 70% rule")
//   · the stress test: a warning too ("I will take your other recommendations as well"), with the margin of safety still "Fails"
//   · "if its clearly a losing deal, i am okay to hide the get funding button"
// So "not a deal" means one thing: no profit at the asking price. Expected figures below are hand arithmetic written for this file.
{
  const flip = (x) => { const eng = { ask: x.ask, arv: x.arv, rep: x.rep, hold: x.hold, cc1: x.cc1, cc2: x.cc2, carry: x.carry, loan: x.loan || 0, rate: x.rate ?? 0.10, points: x.points ?? 0.03, self: !!x.self };
    const e = F.computeFlip(eng), s = F.computeFlipStress({ ...eng, financed: e.financed, loan: e.loan, target: x.target }), n = F.flipNegotiationGuidance({ ...eng, target: x.target });
    return { e, s, n, v: F.flipVerdict({ profit: e.profit, roi: e.roi, target: x.target, maxOffer: e.maxOffer, marginOfSafety: s.marginOfSafety, stressedProfit: s.stressedProfit, self: eng.self, ask: eng.ask, nego: n }) }; };
  const RULE_OVER = (amt) => ' The price is above the 70% rule of thumb (' + amt + '), which leaves less cushion.';
  const RULE_NONE = ' Repairs alone are more than the 70% rule of thumb allows, which leaves less cushion.';

  // V1 · the Jacksonville deal exactly as saved: every figure unchanged. It loses money at the asking price, so it is "not a deal", and
  // its $27,000 target is out of reach at ANY price (a $1 purchase leaves 242,000 − 14,520 − 1 − 192,000 − 0.02 − 3,160 − 12,140.33 = $20,178.65).
  const jax = flip({ ask: 139900, arv: 242000, rep: 192000, hold: 5, cc1: 0.02, cc2: 0.06, carry: 632, loan: 169400, rate: 0.10, points: 0.03, target: 27000 });
  ok(near(jax.e.profit, -122518.33, 0.01) && near(jax.e.cashIn, 180598.33, 0.01) && near(jax.e.roi, -67.84, 0.01) && near(jax.e.totalIn + jax.e.sellCost, 364518.33, 0.01)
     && jax.e.loanFees === 5082 && near(jax.e.loanInt, 7058.33, 0.01) && jax.e.buyCost === 2798 && jax.e.sellCost === 14520 && jax.e.holdCost === 3160 && jax.e.maxOffer === -22600
     && near(jax.s.stressedProfit, -155136, 0.01) && jax.s.marginOfSafety === 'fails', 'V1a Jacksonville: every saved figure is reproduced (profit −$122,518.33, cash $180,598.33, stress −$155,136, rule −$22,600)');
  ok(jax.n.noWorkablePrice === true && jax.n.userCeiling === null && jax.n.walkAway === null && jax.n.overRule === true && jax.v.cls === 'pass' && jax.v.verdict === 'No Workable Price — Walk Away'
     && jax.v.vsub === 'No purchase price above $0 meets your $27,000 minimum-profit target under the current assumptions. Adjust the underwriting only if the numbers truly support it — otherwise walk away.',
     'V1b Jacksonville: still "not a deal" and "No Workable Price" (a loss at the ask; the target is out of reach at any price): ' + jax.v.vsub);
  ok(near(F.computeFlip({ ask: 1, arv: 242000, rep: 192000, hold: 5, cc1: 0.02, cc2: 0.06, carry: 632, loan: 169400, rate: 0.10, points: 0.03 }).profit, 20178.65, 0.01), 'V1c Jacksonville: the best possible profit (a $1 price) is $20,178.65, under the $27,000 target');

  // V2 · GPT's alternative scenario: 275,000 − 22,000 − 139,900 − 165,000 − 2,798 − 6,800 − 14,116.67 − 5,775 = −81,389.67; cash 141,889.67. A loss, so
  // "not a deal". Its walk-away is now the target price, (275,000 − 22,000 − 165,000 − 6,800 − 14,116.67 − 5,775 − 27,000) ÷ 1.02 = 33,635 (it was the rule's 27,500).
  const alt = flip({ ask: 139900, arv: 275000, rep: 165000, hold: 8, cc1: 0.02, cc2: 0.08, carry: 850, loan: 192500, rate: 0.11, points: 0.03, target: 27000 });
  ok(near(alt.e.profit, -81389.67, 0.01) && near(alt.e.cashIn, 141889.67, 0.01) && near(alt.e.totalIn + alt.e.sellCost, 356389.67, 0.01) && near(alt.e.roi, -57.36, 0.01) && alt.e.maxOffer === 27500, 'V2a the alternative scenario\'s figures are unchanged (profit −$81,389.67, cash $141,889.67, rule $27,500)');
  ok(alt.v.cls === 'pass' && alt.n.walkAway === 33635 && alt.n.userCeiling === 33635 && alt.n.ruleBound === false && alt.n.overRule === true && /^Counter at \$\d+K — Walk Above \$33,635$/.test(alt.v.verdict) && alt.n.counter < 33635 && alt.n.counter >= 33635 * 0.92 - 1000,
     'V2b a loss is still "not a deal"; the walk-away is the price that meets the target, $33,635: ' + alt.v.verdict);

  // V3 · repairs over the rule on a deal that makes money. ARV 1,000,000, repairs 720,000 (rule 700,000 − 720,000 = −20,000), all cash, 6 months at 1,500, 2% / 6%, price 150,000:
  // profit 1,000,000 − 60,000 − 150,000 − 720,000 − 3,000 − 9,000 = 58,000; a 40,000 target works up to (1,000,000 − 60,000 − 720,000 − 9,000 − 40,000) ÷ 1.02 = 167,647.
  // Stress: 950,000 − 57,000 − 150,000 − 792,000 − 3,000 − 10,500 = −62,500. It was "No Workable Price — Walk Away" with "no purchase price hits your target".
  const edge = flip({ ask: 150000, arv: 1000000, rep: 720000, hold: 6, cc1: 0.02, cc2: 0.06, carry: 1500, target: 40000 });
  ok(edge.e.profit === 58000 && edge.e.maxOffer === -20000 && near(edge.s.stressedProfit, -62500, 0.01) && edge.s.marginOfSafety === 'fails' && edge.n.userCeiling === 167647 && edge.n.walkAway === 167647 && edge.n.noWorkablePrice === false && edge.n.overRule === true,
     'V3a figures by hand: profit $58,000, rule −$20,000, stress −$62,500; the walk-away is the target price, $167,647');
  ok(edge.v.cls === 'warm' && edge.v.verdict === 'Meets Your Target — Fails the Stress Test'
     && edge.v.vsub === 'Profit $58,000 (est.) meets your $40,000 target. It stays at Needs Review because ROI 6.6% is under the 15% bar. The ask is at or below your walk-away price of $167,647 — the highest price that still clears your $40,000 target.' + RULE_NONE + ' Stress test: a 5% lower sale price, 10% higher repairs and one more month would lose about $62,500 (est.).',
     'V3b it is "needs review" with two warnings (the rule of thumb, the stress test), not a walk-away: ' + edge.v.vsub);

  // V4 · edges of the rule warning.
  // (a) at the rule price exactly: no warning. ARV 60,000, repairs 10,000, price 32,000 = 42,000 − 10,000.
  ok(F.flipRuleNote({ ask: 32000, maxOffer: 32000, self: false }) === '' && F.flipRuleNote({ ask: 178000, maxOffer: 340000 * 0.7 - 60000, self: false }) === '' && F.flipNegotiationGuidance({ ask: 178000, arv: 340000, rep: 60000, hold: 5, cc1: 0.02, cc2: 0.06, carry: 700, target: 38000 }).overRule === false && F.flipRuleNote({ ask: 32001, maxOffer: 32000, self: false }) === RULE_OVER('$32,000') && F.flipRuleNote({ ask: 5000, maxOffer: 0, self: false }) === RULE_NONE
     && F.flipRuleNote({ ask: 5000, maxOffer: -1, self: true }) === RULE_NONE.replace('70%', '75%') && F.flipRuleNote({ maxOffer: 9000, self: false }) === '' && F.flipRuleNote({ maxOffer: 0, self: false }) === RULE_NONE,
     'V4a the warning: none at the rule price, one sentence a dollar above it, its own sentence when repairs leave the rule no price, 75% when self-performed');
  // (b) a $1,000 rule price no longer sets the walk-away: ARV 200,000, repairs 139,000, 3 months at 500, target 20,000: (200,000 − 12,000 − 139,000 − 1,500 − 20,000) ÷ 1.02 = 26,960.
  const thin = flip({ ask: 30000, arv: 200000, rep: 139000, hold: 3, cc1: 0.02, cc2: 0.06, carry: 500, target: 20000 });
  ok(thin.e.maxOffer === 1000 && thin.n.walkAway === 26960 && thin.n.ruleBound === false && thin.n.overRule === true && /walk away above \$26,960, the highest price that still meets your \$20,000 target\./.test(F.flipNegoSentence(thin.n, 20000, false))
     && thin.v.vsub.includes(RULE_OVER('$1,000')), 'V4b a $1,000 rule price: the walk-away is the target price ($26,960) and the rule is a sentence');
  // (c) a target no price can meet: ARV 100,000, repairs 30,000, 6 months at 1,000; a $1 price leaves 57,998.98 against a 60,000 target.
  const far = flip({ ask: 20000, arv: 100000, rep: 30000, hold: 6, cc1: 0.02, cc2: 0.06, carry: 1000, target: 60000 });
  // RE-PINNED 2026-12-25 (independent review round 13), finding 7: this deal MAKES 100,000 − 6,000 − 20,000 − 30,000 − 400 − 6,000 = 37,600 at the ask. It read
  // "No Workable Price — Walk Away" beside a funding button. It now says what it makes and that the target is out of reach.
  ok(far.e.maxOffer === 40000 && far.e.profit === 37600 && far.n.userCeiling === null && far.n.noWorkablePrice === true && far.n.overRule === false && far.v.cls === 'warm' && far.v.verdict === 'Below Your Target at Any Price'
     && far.v.vsub === 'This deal makes $37,600 at the asking price (est.), but no purchase price above $0 meets your $60,000 target under the current assumptions. If that profit works for you, lower your target; otherwise walk away.',
     'V4c a profitable deal whose target no price can meet says so, without "walk away" in its headline: ' + far.v.vsub);
  { const lossFar = F.flipVerdict({ profit: -4000, roi: -3, target: 60000, maxOffer: 40000, marginOfSafety: 'fails', stressedProfit: -9000, self: false, ask: 20000, nego: far.n });
    ok(lossFar.cls === 'pass' && lossFar.verdict === 'No Workable Price — Walk Away' && /^No purchase price above \$0 meets your \$60,000 minimum-profit target/.test(lossFar.vsub), 'V4c2 a LOSING deal whose target no price can meet keeps "No Workable Price — Walk Away"'); }
  // (d) a call without the negotiation figures (older callers): the rule price is given for reference, never as a limit.
  ok(F.flipVerdict({ profit: 30000, roi: 20, target: 10000, maxOffer: 50000, marginOfSafety: 'tight', stressedProfit: 2000, self: false }).vsub === 'Workable, but profit $30,000 is under DealFit’s $50,000 strong-deal bar (it does meet your $10,000 target). For reference, the 70% rule-of-thumb price is $50,000.',
     'V4d a call without negotiation figures gives the rule price for reference');

  // V5 · the screens follow (source text; the browser run is the behaviour check).
  const rd = (f) => readFileSync(join(here, '..', 'docs', f), 'utf8').replace(/\r\n/g, '\n');
  const flipSrc = rd('src/js/flip.js'), mainSrc = rd('src/js/main.js'), finSrc = rd('src/js/finance.js'), pipeSrc = rd('src/js/pipeline.js'), idx = rd('index.html'), gt = rd('src/js/guideTerms.js');
  ok(!/ruleOnly|Fails the ' \+|maxOffer <= 0/.test(finSrc.split('export function flipNegotiationGuidance')[1].split('export function amortizedPaymentMonthly')[0]) && /const walkAway = userCeiling;/.test(finSrc) && /if \(userCeiling === null\) \{/.test(finSrc),
     'V5a the engine: the walk-away is the target price; the rule leaving no price is no reason for anything');
  ok(flipSrc.includes("est: true, ...(ask - maxOffer > 0.5 ? { sub: maxOffer > 0 ? 'Your price is above it' : 'Repairs alone exceed it', subCls: 'warn' } : {}) },") && flipSrc.includes("box.style.display = nego || maxOffer > 0 ? '' : 'none';") && flipSrc.includes("if (nego || maxOffer > 0) {")
     && /val: nego && !nego\.noWorkablePrice && nego\.userCeiling != null \? fmt\(nego\.userCeiling\) : 'None'/.test(flipSrc), 'V5b the result: the rule tile says when the price is above it; the plan and its sentence no longer depend on the rule');
  ok(mainSrc.includes("'The most to pay: the highest price that still leaves your ' + fmt(sc.target) + ' Min Profit Target, with every cost in this analysis'") && mainSrc.includes("DealFit shows it as a cross-check: a price above it leaves less cushion.'")
     && !/lower of the two prices below|walks away at the lower|Repairs exceed the ARV ceiling/.test(mainSrc) && !/data\.maxOffer > 0|d\.maxOffer > 0/.test(pipeSrc), 'V5c the negotiation plan and the Pipeline buttons no longer treat the rule as a limit');
  ok(idx.includes('DealFit shows it as a cross-check, not a limit: when your price is above it, the result says so, because there is less cushion.') && idx.includes('<dt>Walk-away price</dt><dd>The max price for your target: the highest price that still leaves your minimum profit. Above it, walk away.</dd>')
     && !/lower of the two|lower of this and|lower of the max price/.test(idx) && !/lower of (this|that price) and/.test(gt), 'V5d the Guide says the same: the walk-away is the target price, the rule a cross-check');

  // V6 · the full-gut holding note: one line, only when asked for; nothing else in the list changes.
  const NOTE = 'Hold period: full-gut renovations may require additional time for permits, construction and resale. Adjust your holding period accordingly.';
  const withNote = flipResultChecks({ fullGutStartHold: true }), without = flipResultChecks({});
  ok(withNote.length === 1 && withNote[0].field === 'f-hold' && withNote[0].text === NOTE && without.length === 0 && flipResultChecks({ fullGutStartHold: false }).length === 0, 'V6a the note is one line on the hold period, and absent unless the full-gut estimate is used with the starting hold period');
  ok(flipSrc.includes("return !!(r && r.dataset.autoFilled === '1' && !r.dataset.userEdited && h && !h.dataset.userEdited && (repairEstimateSnapshot(sqft) || {}).tier === 'full'); })();"),
     'V6b it is asked for only while the repair budget is still DealFit\'s full-gut estimate and the hold period has not been typed');
  ok(/<input type="number" id="f-hold" class="has-sfx" value="5" placeholder="5"/.test(idx), 'V6c the five-month starting value is unchanged');

  // V7 · no fixed profit floor; the thin-margin warning; the stress test as a warning.
  // (a) ARV 110,000, repairs 20,000, price 55,000 (rule 77,000 − 20,000 = 57,000), 4 months at 450, loan 60,000 at 10% and 3 points:
  //     110,000 − 6,600 − 55,000 − 20,000 − 1,100 − 1,800 − 2,000 − 1,800 = 21,700. Stress: 104,500 − 6,270 − 55,000 − 22,000 − 1,100 − 2,250 − 2,500 − 1,800 = 13,580.
  //     A 15,000 target works up to (110,000 − 6,600 − 20,000 − 1,800 − 2,000 − 1,800 − 15,000) ÷ 1.02 = 61,568.
  const low = flip({ ask: 55000, arv: 110000, rep: 20000, hold: 4, cc1: 0.02, cc2: 0.06, carry: 450, loan: 60000, target: 15000 });
  ok(near(low.e.profit, 21700, 0.01) && near(low.s.stressedProfit, 13580, 0.01) && low.s.marginOfSafety === 'strong' && low.e.maxOffer === 57000 && low.n.walkAway === 61568, 'V7a figures of the low-priced flip are as worked by hand (profit $21,700, stress $13,580, rule $57,000, target price $61,568)');
  ok(low.v.cls === 'warm' && low.v.verdict === 'Meets Your Target — Weigh the Risk'
     && low.v.vsub === 'Profit $21,700 (est.) meets your $15,000 target. DealFit calls a flip strong from $50,000 of profit, so this one stays at Needs Review. The ask is at or below your walk-away price of $61,568 — the highest price that still clears your $15,000 target.',
     'V7b $21,700 against a $15,000 target: "needs review" (it was "not a deal"), no warning needed: ' + low.v.vsub);
  // (b) the same house at 61,500: profit 21,700 − 6,500 × 1.02 = 15,070; above the rule (57,000), inside the target price.
  const low2 = flip({ ask: 61500, arv: 110000, rep: 20000, hold: 4, cc1: 0.02, cc2: 0.06, carry: 450, loan: 60000, target: 15000 });
  ok(near(low2.e.profit, 15070, 0.01) && low2.v.cls === 'warm' && low2.v.vsub.endsWith('the highest price that still clears your $15,000 target.' + RULE_OVER('$57,000')) && !/walk above \$57,000/.test(low2.v.vsub),
     'V7c above the rule of thumb, inside the investor\'s own price: one warning sentence, no "walk above the rule": ' + low2.v.vsub);
  // (c) under $15,000: ARV 60,000, repairs 10,000, price 32,000, 3 months at 300, all cash: 60,000 − 3,600 − 32,000 − 10,000 − 640 − 900 = 12,860; stress 57,000 − 3,420 − 32,000 − 11,000 − 640 − 1,200 = 8,740.
  const thinD = flip({ ask: 32000, arv: 60000, rep: 10000, hold: 3, cc1: 0.02, cc2: 0.06, carry: 300, target: 10000 });
  ok(near(thinD.e.profit, 12860, 0.01) && near(thinD.s.stressedProfit, 8740, 0.01) && thinD.v.cls === 'warm'
     && / Thin margin: under \$15,000 of profit leaves little room\. If the sale price, repairs or timing slip, this deal could lose money\.$/.test(thinD.v.vsub), 'V7d $12,860 of profit: "needs review" with the thin-margin warning: ' + thinD.v.vsub);
  // (d) the verdict's edges, on the verdict alone.
  const vd = (profit, extra = {}) => F.flipVerdict({ profit, roi: 20, target: 10000, maxOffer: 50000, marginOfSafety: 'tight', stressedProfit: 2000, self: false, ...extra });
  ok(F.FLIP_THIN_PROFIT === 15000 && !/Thin margin/.test(vd(15000).vsub) && /Thin margin/.test(vd(14999.99).vsub) && vd(15000).cls === 'warm' && vd(1).cls === 'warm' && /Thin margin/.test(vd(1).vsub), 'V7e the thin-margin warning starts under $15,000 exactly; $1 of profit is still "needs review"');
  ok(vd(0).cls === 'pass' && /^At the asking price this deal makes no profit \(est\.\) before any stress test/.test(vd(0).vsub) && vd(-5000).cls === 'pass' && /loses about \$5,000 \(est\.\)/.test(vd(-5000).vsub)
     && vd(-5000, { marginOfSafety: 'strong', stressedProfit: 9000, maxOffer: 90000 }).cls === 'pass', 'V7f no profit, or a loss, at the asking price is "not a deal", whatever else is true');
  // (e) the stress test warns: 18,247 at the ask, −2,920 stressed (the mid-priced example). It was "not a deal".
  { const st = vd(18247, { marginOfSafety: 'fails', stressedProfit: -2920 }), st2 = vd(12000, { marginOfSafety: 'fails', stressedProfit: -4000 });
    ok(st.cls === 'warm' && st.vsub.endsWith(' Stress test: a 5% lower sale price, 10% higher repairs and one more month would lose about $2,920 (est.).') && st2.cls === 'warm' && /would lose about \$4,000/.test(st2.vsub) && !/Thin margin/.test(st2.vsub),
       'V7g a deal that makes money but loses under the stress test is "needs review" with the loss stated (the stronger warning replaces the thin-margin one): ' + st.vsub); }
  // (f) a strong deal must still survive the stress test; the rule of thumb no longer keeps one from being strong.
  { const strongFail = vd(60000, { marginOfSafety: 'fails', stressedProfit: -1000 }), strongOver = vd(60000, { marginOfSafety: 'strong', stressedProfit: 40000, maxOffer: -5000 }), strongIn = vd(60000, { marginOfSafety: 'strong', stressedProfit: 40000 });
    ok(strongFail.cls === 'warm' && /^Workable, but it loses money under the stress test\./.test(strongFail.vsub) && strongIn.cls === 'hot' && !/rule of thumb/.test(strongIn.vsub) && strongOver.cls === 'hot' && strongOver.vsub.endsWith('Verify ARV with comps before committing.' + RULE_NONE),
       'V7h strong still needs the stress test; over the rule of thumb a strong deal stays strong and carries the warning'); }
  ok(!/25000 \|\||\$25K floor|!survives\) \{/.test(finSrc.split('export function flipVerdict')[1].split('\nexport ')[0]), 'V7i no $25,000 test, and no stress-test gate on "not a deal", is left in the verdict');

  // V8 · independent review round 13. Finding 1: a flip SAVED under the earlier rules kept its stored class and headline on the card's
  // funding button, the copied summary and the shared page. Finding 2: the warnings showed only in the analyzer's sentence.
  // The record below is stored exactly as the earlier build stored it: profit 300,000 − 18,000 − 196,000 − 45,000 − 3,920 − 4,500 −
  // 8,333.33 − 6,000 = 18,246.67; stress 285,000 − 17,100 − 196,000 − 49,500 − 3,920 − 5,400 − 10,000 − 6,000 = −2,920; rule 165,000.
  const OLD = { id: 9001, name: 'Old Rules Fixture', type: 'flip', cls: 'pass', verdict: 'Counter at $160K — Walk Above $165,000', notes: '', date: 'Dec 20, 2026', stats: [],
    data: { type: 'flip', ask: 196000, arv: 300000, rep: 45000, hold: 5, cc1: 2, cc2: 6, carry: 900, loan: 200000, rate: 0.10, points: 0.03, self: false, target: 15000,
            cls: 'pass', verdict: 'Counter at $160K — Walk Above $165,000', profit: 18246.67, roi: 28.6, maxOffer: 165000, financed: true, marginOfSafety: 'fails', stressedProfit: -2920 } };
  const WARN_RULE = 'The price is above the 70% rule of thumb ($165,000), which leaves less cushion.', WARN_STRESS = 'Stress test: a 5% lower sale price, 10% higher repairs and one more month would lose about $2,920 (est.).';
  const lv = F.flipVerdictFromSaved(OLD.data);
  ok(lv && lv.cls === 'warm' && lv.verdict === 'Meets Your Target — Fails the Stress Test' && JSON.stringify(lv.warnings) === JSON.stringify([WARN_RULE, WARN_STRESS]) && lv.vsub.endsWith(WARN_RULE + ' ' + WARN_STRESS),
     'V8a a flip saved as "not a deal" under the earlier rules derives as "needs review" with its two warnings, as a list and in the sentence');
  ok(F.flipVerdictFromSaved({ type: 'flip', ask: 289000, arv: 365000, rep: 98000, self: true }) === null && F.flipVerdictFromSaved(null) === null, 'V8b incomplete saved inputs give null (the caller falls back to what is stored)');
  { const P8 = await import('../docs/src/js/pipeline.js'), pv = P8.liveFlipVerdict(OLD.data);
    ok(pv && pv.cls === lv.cls && pv.verdict === lv.verdict && pv.vsub === lv.vsub && P8.pctConsistent({ loanMode: 'pct', levPurchase: 85, levRehab: 100, ask: 135000, rep: 50000, loan: 164750 }) === true && P8.pctConsistent({ loanMode: 'pct', levPurchase: 85, levRehab: 100, ask: 135000, rep: 50000, loan: 150000 }) === false,
       'V8c the Pipeline badge uses that same derivation (and the same percentage-loan check)');
    ok(/\$\{live && live\.warnings && live\.warnings\.length \? live\.warnings\.map\(w => `<div class="deal-flag" role="note">\$\{escapeHtml\(w\)\}<\/div>`\)\.join\(''\)/.test(pipeSrc), 'V8d the card shows the warnings as its own small notes'); }
  { const SH = await import('../docs/src/js/share.js'), txt = SH.buildDealSummaryText(OLD);
    ok(/MEETS YOUR TARGET — FAILS THE STRESS TEST/.test(txt) && !/WALK ABOVE \$165,000|COUNTER AT/.test(txt) && txt.includes('Note: ' + WARN_RULE) && txt.includes('Note: ' + WARN_STRESS) && /70% rule price \(a rule of thumb\): \$165,000/.test(txt),
       'V8e the copied summary: today\'s headline, the two warnings as notes, no stored walk-away line');
    const neg = SH.buildDealSummaryText({ ...OLD, data: { ...OLD.data, rep: 250000, maxOffer: -40000 } });
    ok(/70% rule price \(a rule of thumb\): \$0/.test(neg) && !/\u2212\$40,000|-\$40,000/.test(neg), 'V8f a rule price below $0 is written as $0 in the summary'); }
  { const SV8 = await import('../docs/src/js/sharedView.js'), html = SV8.buildSharedDealHTML({ name: OLD.name, type: 'flip', cls: 'pass', verdict: OLD.verdict, data: OLD.data });
    ok(/<div class="deal-badge warm" style="display:inline-block">Meets Your Target — Fails the Stress Test<\/div>/.test(html) && !/Walk Above \$165,000/.test(html) && (html.match(/class="shared-warn"/g) || []).length === 2 && html.includes('would lose about $2,920 (est.).'),
       'V8g the shared page: today\'s badge and class, the two warnings under it, no stored walk-away line');
    const legacy = SV8.buildSharedDealHTML({ name: 'L', type: 'flip', cls: 'pass', verdict: 'Stored Line', data: { type: 'flip', ask: 289000, arv: 365000 } });
    ok(/<div class="deal-badge pass" style="display:inline-block">Stored Line<\/div>/.test(legacy) && !/shared-warn/.test(legacy), 'V8h a shared flip without full inputs keeps its stored badge'); }
  { const CP = await import('../docs/src/js/clearpath.js');
    const btn = CP.getPipelineFundingButtonHTML(OLD), loss = CP.getPipelineFundingButtonHTML({ ...OLD, cls: 'warm', data: { ...OLD.data, cls: 'warm', ask: 260000 } });
    ok(typeof btn === 'string' && btn.length > 0 && loss === '', 'V8i the card\'s funding button: shown for the old-rules deal that makes money, hidden for a deal that loses money even if it was stored as "needs review"'); }
  // Finding 3: the walk-away is not a stress-safe price. Saddlebrooke's (215,686) loses 287 under stress; the base fixture's (203,921) keeps 8,250.
  { const sad = F.flipNegotiationGuidance({ ask: 289000, arv: 365000, rep: 88000, hold: 5, cc1: 0.02, cc2: 0.05, carry: 2150, loan: 0, rate: 0.10, points: 0.03, self: true, target: 28000 });
    const base = F.flipNegotiationGuidance({ ask: 250000, arv: 300000, rep: 40000, hold: 6, cc1: 0.02, cc2: 0.05, carry: 1500, loan: 0, rate: 0.10, points: 0.03, self: false, target: 28000 });
    ok(sad.walkAway === 215686 && sad.walkAwayStressFails === true && F.flipNegoSentence(sad, 28000, true).endsWith('the highest price that still meets your $28,000 target. At that price the stress test would lose money (est.).')
       && base.walkAway === 203921 && base.walkAwayStressFails === false && F.flipNegoSentence(base, 28000, false).endsWith('your $28,000 target.') && far.n.walkAwayStressFails === false,
       'V8j the strategy sentence says when the stress test would lose money at the walk-away price, and only then');
    ok(mainSrc.includes("+ (sc.walkAwayStressFails ? ' At this price the stress test would lose money (est.).' : '')"), 'V8k the negotiation plan\'s walk-away line says the same'); }
  // Finding 5: no "max offer" headline or tooltip is left.
  ok(!/Counter at Max Offer/.test(finSrc) && !/max offer/i.test(pipeSrc.replace(/^\s*\/\/.*$/gm, '')) && F.flipVerdict({ profit: -1, roi: -1, target: 20000, maxOffer: 50000, marginOfSafety: 'fails', stressedProfit: -9000, self: false }).verdict === 'No Profit at This Price — Walk Away',
     'V8l a losing deal with no opening offer is headed "No Profit at This Price — Walk Away"; nothing is called a max offer');
  // Finding 8: the six faults that passed every suite, each pinned here.
  ok(flipSrc.includes("document.getElementById('fvtag').textContent   = cls === 'hot' ? 'STRONG SIGNAL' : cls === 'warm' ? 'NEEDS REVIEW' : 'NOT A DEAL';"), 'V8m the analyzer tag: strong / needs review / not a deal, by class');
  ok(rd('src/js/uwSteps.js').includes("walkAway: nego ? nego.walkAway : null, counter: nego ? nego.counter : null, ruleCeiling: nego ? nego.ruleCeiling : null };"), 'V8n the live panel takes the walk-away from the guidance (never the lower of it and the rule price)');
  ok(mainSrc.includes("    return '<p>No purchase price above $0 meets your ' + (sc ? fmt(sc.target) : '') + ' minimum-profit target under the current assumptions. Adjust the underwriting only if the numbers truly support it — otherwise walk away.</p>';"), 'V8o the plan\'s no-price message names the target, nothing else');
  ok(rd('fix-and-flip-calculator/index.html').includes('ROI is at least 15%, and the deal survives the stress test. A price above the 70% rule is flagged as a warning.') && !/must be within the 70% rule|maximum offer is positive/.test(rd('fix-and-flip-calculator/index.html')), 'V8p the landing page states the strongest verdict as the code applies it');
  ok(gt.includes("why: 'That price is your walk-away price.', ex: () => null },") && !/smaller of|lower of/.test(gt), 'V8q the Guide\'s target entry: that price IS the walk-away price');

  // V9 · the short re-check of round 13: two small leftovers and three faults that passed every suite.
  ok(rd('src/js/clearpath.js').includes("const summary = summaryFor(deal.type, liveV ? { ...deal.data, verdict: liveV.verdict } : deal.data, cfg.tag);") && rd('src/js/clearpath.js').includes("const liveV = deal.type === 'flip' ? flipVerdictFromSaved(deal.data) : null;"),
     'V9a the summary copied when the card\'s funding button is tapped carries today\'s verdict for a saved flip');
  ok(flipSrc.includes("negotiate from the ask.' + (nego.walkAwayStressFails ? ' At that walk-away price the stress test would lose money (est.).' : '')"), 'V9b the strategy line says it too when the asking price is already under the walk-away');
  // (c) the owner's under-$15,000 warning on the card, the summary and the shared page: profit 12,860, stress 8,740 (V7d's deal, saved).
  { const TH = { id: 9002, name: 'Thin Fixture', type: 'flip', cls: 'pass', verdict: 'Counter at Max Offer — Walk Away', notes: '', date: 'Dec 20, 2026', stats: [],
      data: { type: 'flip', ask: 32000, arv: 60000, rep: 10000, hold: 3, cc1: 2, cc2: 6, carry: 300, loan: 0, rate: 0.10, points: 0.03, self: false, target: 10000, cls: 'pass', profit: 12860, roi: 30, maxOffer: 32000 } };
    const THIN = 'Thin margin: under $15,000 of profit leaves little room. If the sale price, repairs or timing slip, this deal could lose money.';
    const tv = F.flipVerdictFromSaved(TH.data), SH9 = await import('../docs/src/js/share.js'), SV9 = await import('../docs/src/js/sharedView.js');
    ok(tv.cls === 'warm' && JSON.stringify(tv.warnings) === JSON.stringify([THIN]) && SH9.buildDealSummaryText(TH).includes('Note: ' + THIN)
       && SV9.buildSharedDealHTML({ name: TH.name, type: 'flip', cls: 'pass', verdict: TH.verdict, data: TH.data }).includes('>' + THIN + '</div>'), 'V9c the thin-margin warning is in the list and reaches the summary and the shared page'); }
  // (d) the walk-away stress flag uses the loan AS IT WOULD BE at the walk-away price: on percentage-financed deals it must agree with the
  //     plan's own "at the walk-away" block, which re-figures the loan there. Both answers must occur in the sample.
  { let agree = 0, yes = 0, no = 0, n = 0;
    for (const arv of [180000, 240000, 320000]) for (const repP of [0.10, 0.20, 0.30]) for (const target of [8000, 20000, 35000]) for (const hold of [4, 9]) for (const lp of [70, 90]) {
      const sdeal = { ask: Math.round(arv * 0.6), arv, rep: Math.round(arv * repP), hold, cc1: 2, cc2: 6, carry: 900, loan: 0, rate: 0.11, points: 0.03, self: false, target, loanMode: 'pct', levPurchase: lp, levRehab: 100 };
      sdeal.loan = sdeal.ask * lp / 100 + sdeal.rep;
      const sc9 = F.computeNegotiationScenario(sdeal); if (!sc9 || sc9.noWorkablePrice || !sc9.atWalkAway) continue;
      n++; const fails = sc9.atWalkAway.marginOfSafety === 'fails'; if (sc9.walkAwayStressFails === fails) agree++; if (fails) yes++; else no++;
    }
    ok(n >= 60 && agree === n && yes >= 5 && no >= 5, `V9d on ${n} percentage-financed deals the walk-away stress flag equals the plan's own figure at that price (${yes} fail, ${no} do not; ${agree} agree)`); }
  // (e) "Below Your Target at Any Price" keeps its warnings (a thin profit against a target no price can reach).
  { const bt = F.flipVerdict({ profit: 9000, roi: 12, target: 60000, maxOffer: 40000, marginOfSafety: 'tight', stressedProfit: 1500, self: false, ask: 20000, nego: far.n });
    ok(bt.verdict === 'Below Your Target at Any Price' && bt.warnings.length === 1 && bt.vsub.endsWith('otherwise walk away. Thin margin: under $15,000 of profit leaves little room. If the sale price, repairs or timing slip, this deal could lose money.'),
       'V9e a thin deal below its target keeps the thin-margin warning in the sentence and the list'); }

  // V10 · owner ruling 2026-12-25 ("Yes, tie it to my target"; register DF-SUGGEST-FLOOR, found by review round 13): DealFit's suggested
  // profit range had its own fixed $25,000 minimum. On the small deal of V7 (ARV 110,000, repairs 20,000 = 18.2% → ×1.10, 4 months → ×1.00,
  // so the percent-of-ARV figure is 12,100) it showed $22,000–$28,000 and marked the investor's own target "below DealFit range".
  { const gd = (target) => F.flipProfitGuidance({ arv: 110000, rep: 20000, hold: 4, self: false, target });
    const a = gd(15000), b = gd(30000), c = gd(8000), none = F.flipProfitGuidance({ arv: 110000, rep: 20000, hold: 4, self: false }), big = F.flipProfitGuidance({ arv: 300000, rep: 40000, hold: 6, self: false, target: 5000 });
    ok(a.investmentPoint === 15000 && a.lowRaw === 13500 && a.highRaw === 16500 && a.low === 13000 && a.high === 17000 && a.mid === 15000, 'V10a a $15,000 target on a small deal: the range is built on the target ($13,000–$17,000), no longer on $25,000');
    ok(b.investmentPoint === 25000 && b.low === 22000 && b.high === 28000 && none.investmentPoint === 25000 && none.low === 22000 && none.high === 28000 && F.FLIP_GUIDE_FLOOR === 25000, 'V10b a target of $25,000 or more, or no target given, keeps the $25,000 minimum exactly as before ($22,000–$28,000)');
    ok(near(c.investmentPoint, 12100, 1e-6) && c.low === 10000 && c.high === 14000 && c.mid === 12000, 'V10c a target under the percent-of-ARV figure: that figure leads (12,100 → $10,000–$14,000), so DealFit still suggests more than an $8,000 target');
    ok(big.investmentPoint === 34650 && F.flipProfitGuidance({ arv: 300000, rep: 40000, hold: 6, self: false }).investmentPoint === 34650, 'V10d on a larger deal the percent-of-ARV figure leads whatever the target is (34,650): unchanged');
    ok([0, -5, NaN, 'x', null].every(t => F.flipProfitGuidance({ arv: 110000, rep: 20000, hold: 4, self: false, target: t }).investmentPoint === 25000), 'V10e a missing or unusable target keeps $25,000');
    // In the plan: the V7 deal at its ask makes 21,700. Against the old range (22,000–28,000) that was "below"; against 13,000–17,000 it is "above".
    const scn = F.computeNegotiationScenario({ type: 'flip', ask: 55000, arv: 110000, rep: 20000, hold: 4, cc1: 2, cc2: 6, carry: 450, loan: 60000, rate: 0.10, points: 0.03, self: false, target: 15000 });
    ok(scn.guidance.low === 13000 && scn.guidance.high === 17000 && scn.walkAway === 61568 && scn.atWalkAway.rangeStatus === 'in' && near(scn.atWalkAway.profit, 15000, 1), 'V10f in the plan the profit at the investor\'s own walk-away price ($15,000) is INSIDE DealFit\'s range now (it was "below")');
    // Nothing but the guidance moved: the engine and the stress test for the same deal are as in V7a.
    ok(near(low.e.profit, 21700, 0.01) && near(low.s.stressedProfit, 13580, 0.01) && low.n.walkAway === 61568 && low.n.userCeiling === 61568 && low.n.ruleCeiling === 57000, 'V10g profit, stress, the rule price and the target price of that deal are unchanged');
    ok(/const floor = Number\.isFinite\(\+target\) && \+target > 0 \? Math\.min\(FLIP_GUIDE_FLOOR, Math\.max\(0, \+target - laborAllowance\)\) : FLIP_GUIDE_FLOOR;/.test(finSrc) && /flipProfitGuidance\(\{ arv: d\.arv, rep: d\.rep, hold: d\.hold, self: !!d\.self, target \}\)/.test(finSrc) && !/Math\.max\(25000,/.test(finSrc), 'V10h one place sets the minimum, and the negotiation guidance passes the target to it'); }

  // V11 · independent review round 14 (NOT READY on the first version): with Self-Renovating on, the labor allowance (5% of ARV) was added
  // on top of a minimum already equal to the target, so the range sat ABOVE every target and "Use DealFit midpoint" climbed tap after tap.
  // The range is a whole-project profit, so the target sets the minimum LESS the labor allowance. Same deal, Self-Renovating: labor 5,500.
  { const gs = (target) => F.flipProfitGuidance({ arv: 110000, rep: 20000, hold: 4, self: true, target });
    const s8 = gs(8000), s18 = gs(18000), s20 = gs(20000), s28 = gs(28000), s31 = gs(31000), sNone = F.flipProfitGuidance({ arv: 110000, rep: 20000, hold: 4, self: true });
    ok(near(s8.investmentPoint, 12100, 1e-6) && s8.low === 16000 && s8.high === 19000 && s8.mid === 18000, 'V11a Self-Renovating, target $8,000: DealFit\'s own figure leads (12,100 + 5,500 labor): $16,000–$19,000, midpoint $18,000');
    ok(s18.investmentPoint === 12500 && s18.low === 16000 && s18.high === 20000 && s18.mid === 18000, 'V11b after adopting $18,000 the midpoint is still $18,000 (it was $24,000, then $30,000, then $31,000 in the first version)');
    ok(s20.investmentPoint === 14500 && s20.low === 18000 && s20.high === 22000 && s20.mid === 20000 && s28.investmentPoint === 22500 && s28.mid === 28000, 'V11c a $20,000 or $28,000 target sits at the MIDDLE of its range ($18,000–$22,000; midpoint $28,000), not below it');
    ok(s31.investmentPoint === 25000 && s31.mid === 31000 && sNone.investmentPoint === 25000 && sNone.mid === 31000, 'V11d at or above $25,000 plus the labor allowance, or with no target, the range is as before ($25,000 + 5,500 → midpoint $31,000)');
    // "Use DealFit midpoint" must settle: after one tap the midpoint equals the target, on every deal of a wide grid, hired and self.
    let n = 0, worst = 0, below = 0;
    for (const arv of [60000, 90000, 110000, 150000, 200000, 260000, 400000]) for (const repP of [0.05, 0.15, 0.25, 0.4]) for (const hold of [3, 5, 8, 11, 14]) for (const self of [false, true]) for (let t = 1000; t <= 60000; t += 700) {
      let cur = t, taps = 0; for (; taps < 12; taps++) { const g1 = F.flipProfitGuidance({ arv, rep: arv * repP, hold, self, target: cur }); if (g1.mid === cur) break; cur = g1.mid; }
      const settled = F.flipProfitGuidance({ arv, rep: arv * repP, hold, self, target: cur }); if (cur < settled.low) below++;
      n++; if (taps > worst) worst = taps; }
    ok(n === 23800 && worst === 1 && below === 0, `V11e on ${n} deals (hired and Self-Renovating) one tap of "Use DealFit midpoint" settles it (worst ${worst}), and the adopted target is never marked below the range (${below})`);
    // When the investor's own target sets the range, the range holds the target and the screen says whose number it is.
    let led = 0, ledBelow = 0;
    for (const arv of [60000, 90000, 110000, 150000]) for (const self of [false, true]) for (let t = 9000; t <= 30000; t += 1000) { const g1 = F.flipProfitGuidance({ arv, rep: arv * 0.15, hold: 4, self, target: t }); if (F.flipGuideTargetLed(g1)) { led++; if (t < g1.low || t > g1.high) ledBelow++; } }
    ok(led > 40 && ledBelow === 0, `V11f where the target sets the range (${led} cases, hired and Self-Renovating) the target is inside it every time`);
    ok(F.flipGuideTargetLed(gs(20000)) === true && F.flipGuideTargetLed(s18) === false && F.flipGuideTargetLed(s8) === false && F.flipGuideTargetLed(s31) === false && F.flipGuideTargetLed(F.flipProfitGuidance({ arv: 110000, rep: 20000, hold: 4, self: false, target: 15000 })) === true && F.flipGuideTargetLed(null) === false,
       'V11g "the target set it" is true only when the target, not DealFit\'s figure or its $25,000 minimum, set the range (a just-adopted midpoint does not count)');
    ok(flipSrc.includes("if (flipGuideTargetLed(g)) return 'Built around your own target. DealFit\\u2019s own figure for a project this size is about ' + fmt(flipGuideOwnFigure(g)) + ' (est.).';") && flipSrc.includes("adopt.style.display = flipGuideTargetLed(g) || cur === g.mid ? 'none' : '';"),
       'V11h the form says "Built around your own target" then, names DealFit\'s own figure, and does not offer the investor their own number as DealFit\'s midpoint');
    // Re-check of round 14, note 1: adopting DealFit's OWN midpoint must not be relabelled "your own target". Self-Renovating, ARV 108,000 (labor 5,400),
    // target 40,000: DealFit's midpoint is 25,000 + 5,400 = 30,400 → $30,000. With the target then 30,000 the point is 24,600, within $500 of the $25,000 minimum.
    { const before = F.flipProfitGuidance({ arv: 108000, rep: 16000, hold: 4, self: true, target: 40000 }), after = F.flipProfitGuidance({ arv: 108000, rep: 16000, hold: 4, self: true, target: before.mid });
      ok(before.mid === 30000 && after.investmentPoint === 24600 && after.mid === 30000 && F.flipGuideTargetLed(before) === false && F.flipGuideTargetLed(after) === false, 'V11i a target that is DealFit\'s own midpoint just adopted is not called "your own target"');
      let n = 0, wrong = 0;
      for (const arv of [60000, 90000, 108000, 150000, 200000, 260000, 400000]) for (const repP of [0.05, 0.15, 0.25, 0.4]) for (const hold of [3, 5, 8, 11, 14]) for (const self of [false, true]) for (let t = 1000; t <= 60000; t += 700) {
        const g0 = F.flipProfitGuidance({ arv, rep: arv * repP, hold, self, target: t }); if (g0.mid === t || F.flipGuideTargetLed(g0)) continue;   // a tap is offered only here
        const pct0 = 0.10 * arv * g0.intensity * g0.holdMult; if (!(Math.abs(g0.investmentPoint - pct0) < 1e-6 || g0.investmentPoint === 25000)) continue;   // the range is DealFit's OWN (its figure or its minimum), so the midpoint is DealFit's
        n++; if (F.flipGuideTargetLed(F.flipProfitGuidance({ arv, rep: arv * repP, hold, self, target: g0.mid }))) wrong++; }
      ok(n > 10000 && wrong === 0, `V11j on ${n} deals where the range is DealFit's own and the button is offered, tapping it never turns the label into "your own target" (${wrong})`); }
    ok(F.flipGuideOwnFigure(gs(20000)) === 18000 && F.flipGuideOwnFigure(F.flipProfitGuidance({ arv: 110000, rep: 20000, hold: 4, self: false, target: 15000 })) === 12000, 'V11k DealFit\'s own figure named on that line: 12,100 + 5,500 labor → $18,000 Self-Renovating; 12,100 → $12,000 hired'); }
}

console.log(`uwaudit: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
