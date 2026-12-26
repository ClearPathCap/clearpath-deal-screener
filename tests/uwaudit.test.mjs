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
  ok(/strong-deal bar \(your own target is \$43,000\)/.test(v.vsub), 'E2 the $50,000 bar is named as DealFit’s and the target as the owner’s');
}
{
  const v = F.flipVerdict({ profit: 20000, roi: 10, target: 40000, maxOffer: 90000, marginOfSafety: 'tight', stressedProfit: 5000, self: false, ask: 80000, nego: null });
  // RE-PINNED 2026-12-25 (owner: "remove the $25k floor"): $20,000 of profit is no longer "not a deal" by itself, so this result is
  // "needs review"; its sentence still names the rule price and never "Max offer".
  ok(v.cls === 'warm' && /70% rule price of \$90,000/.test(v.vsub) && !/Max offer/.test(v.vsub), 'E3 the text names the rule price: ' + v.vsub);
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
  ok(live && live.verdict === want.verdict && /Walk Above \$110,516/.test(live.verdict), 'I1 saved percentage deal: the Pipeline verdict is the analyzer\u2019s (' + (live && live.verdict) + ')');
  const { loanMode, levPurchase, levRehab, ...asFixed } = rec;   // what production 384a510 (rollback) effectively reads: the stored dollar loan
  const old = P.liveFlipVerdict(asFixed);
  ok(old && /Walk Above \$108,407/.test(old.verdict), 'I2 the same record read as a fixed loan (production / rollback) keeps the old fixed-loan answer (' + (old && old.verdict) + ')');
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
      // RE-PINNED 2026-12-25 (validation wording fix): the negotiation guidance gains ONE flag, `ruleOnly` (the acquisition rule fails
      // while the investor's own target is reachable). It words the result; it is no figure. Removed here, every figure must still
      // equal production exactly.
      delete c.ruleOnly;
      for (const k of ['atCounter', 'atWalkAway']) if (c[k]) { c[k] = { ...c[k] }; delete c[k].loan; delete c[k].ltc; delete c[k].loanExceedsCost; } return c; };
    let bad = 0, n = 0;
    for (let i = 0; i < 3000; i++) {
      const arv = pick(60000, 900000, 1000), ask = pick(20000, arv, 1000), rep = pick(0, 200000, 500);
      const d = { ask, arv, rep, hold: pick(1, 24), cc1: pick(0, 6) / 100, cc2: pick(0, 10) / 100, carry: pick(0, 5000, 50), loan: rnd() < 0.5 ? 0 : pick(0, ask + rep, 1000),
                  rate: pick(0, 16, 0.25) / 100, points: pick(0, 5, 0.5) / 100, self: rnd() < 0.3, target: pick(5000, 120000, 1000) };
      const a1 = JSON.stringify(B.computeFlip(d)), b1 = JSON.stringify(strip(F.computeFlip(d)));
      const a2 = JSON.stringify(B.flipNegotiationGuidance(d)), b2 = JSON.stringify(strip(F.flipNegotiationGuidance(d)));
      const sd = { ...d, cc1: d.cc1 * 100, cc2: d.cc2 * 100 };
      const a3 = JSON.stringify(B.computeNegotiationScenario(sd)), b3 = JSON.stringify(strip(F.computeNegotiationScenario(sd)));
      const a4 = JSON.stringify(B.computeFlipStress({ ...d, financed: d.loan > 0 })), b4 = JSON.stringify(F.computeFlipStress({ ...d, financed: d.loan > 0 }));
      n++; if (a1 !== b1 || a2 !== b2 || a3 !== b3 || a4 !== b4) { bad++; if (bad < 3) console.log('  parity diff', JSON.stringify(d)); }
    }
    ok(bad === 0, `H1 ${n} random deals: computeFlip, negotiation guidance, negotiation scenario and stress test equal production (${bad} differ)`);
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

// ── §VAL · validation of 2026-12-25 (a real Jacksonville deal, reviewed independently by GPT and reconciled) ─────────────────────
// The engine reproduced every figure; one WORDING defect was found outside that deal: when repairs are more than the 70% rule allows
// but the investor's own target is reachable, the result said "no purchase price hits your target" and showed "None". Owner: "i agree
// with your wording fix". Expected figures below are hand arithmetic written for this file.
{
  const flip = (x) => { const eng = { ask: x.ask, arv: x.arv, rep: x.rep, hold: x.hold, cc1: x.cc1, cc2: x.cc2, carry: x.carry, loan: x.loan || 0, rate: x.rate ?? 0.10, points: x.points ?? 0.03, self: !!x.self };
    const e = F.computeFlip(eng), s = F.computeFlipStress({ ...eng, financed: e.financed, loan: e.loan, target: x.target }), n = F.flipNegotiationGuidance({ ...eng, target: x.target });
    return { e, s, n, v: F.flipVerdict({ profit: e.profit, roi: e.roi, target: x.target, maxOffer: e.maxOffer, marginOfSafety: s.marginOfSafety, stressedProfit: s.stressedProfit, self: eng.self, ask: eng.ask, nego: n }) }; };

  // V1 · the Jacksonville deal exactly as saved: every figure unchanged, and still "no workable price" (its $27,000 target is out of
  // reach at ANY price: the best case, a $1 purchase, leaves 242,000 − 14,520 − 1 − 192,000 − 0.02 − 3,160 − 12,140.33 = $20,178.65).
  const jax = flip({ ask: 139900, arv: 242000, rep: 192000, hold: 5, cc1: 0.02, cc2: 0.06, carry: 632, loan: 169400, rate: 0.10, points: 0.03, target: 27000 });
  ok(near(jax.e.profit, -122518.33, 0.01) && near(jax.e.cashIn, 180598.33, 0.01) && near(jax.e.roi, -67.84, 0.01) && near(jax.e.totalIn + jax.e.sellCost, 364518.33, 0.01)
     && jax.e.loanFees === 5082 && near(jax.e.loanInt, 7058.33, 0.01) && jax.e.buyCost === 2798 && jax.e.sellCost === 14520 && jax.e.holdCost === 3160 && jax.e.maxOffer === -22600
     && near(jax.s.stressedProfit, -155136, 0.01) && jax.s.marginOfSafety === 'fails', 'V1a Jacksonville: every saved figure is reproduced (profit −$122,518.33, cash $180,598.33, stress −$155,136, rule −$22,600)');
  ok(jax.n.noWorkablePrice === true && jax.n.ruleOnly === false && jax.n.userCeiling === null && jax.v.cls === 'pass' && jax.v.verdict === 'No Workable Price — Walk Away'
     && jax.v.vsub === 'Repairs exceed the 70% ARV ceiling — no purchase price hits your target. Walk away.', 'V1b Jacksonville: still "No Workable Price", with the same sentence (the target is truly out of reach): ' + jax.v.verdict);
  ok(near(F.computeFlip({ ask: 1, arv: 242000, rep: 192000, hold: 5, cc1: 0.02, cc2: 0.06, carry: 632, loan: 169400, rate: 0.10, points: 0.03 }).profit, 20178.65, 0.01), 'V1c Jacksonville: the best possible profit (a $1 price) is $20,178.65, under the $27,000 target');

  // V2 · GPT's alternative scenario: 275,000 − 22,000 − 139,900 − 165,000 − 2,798 − 6,800 − 14,116.67 − 5,775 = −81,389.67; cash 141,889.67.
  const alt = flip({ ask: 139900, arv: 275000, rep: 165000, hold: 8, cc1: 0.02, cc2: 0.08, carry: 850, loan: 192500, rate: 0.11, points: 0.03, target: 27000 });
  ok(near(alt.e.profit, -81389.67, 0.01) && near(alt.e.cashIn, 141889.67, 0.01) && near(alt.e.totalIn + alt.e.sellCost, 356389.67, 0.01) && near(alt.e.roi, -57.36, 0.01)
     && alt.n.noWorkablePrice === false && alt.n.ruleOnly === false && alt.v.verdict === 'Counter at $25K — Walk Above $27,500', 'V2 the alternative scenario is unchanged (profit −$81,389.67, cash $141,889.67; ' + alt.v.verdict + ')');

  // V3 · THE DEFECT. ARV 1,000,000, repairs 720,000 (rule 700,000 − 720,000 = −20,000), all cash, 6 months at 1,500, 2% / 6%, price 150,000:
  // profit 1,000,000 − 60,000 − 150,000 − 720,000 − 3,000 − 9,000 = 58,000. A 40,000 target works up to (1,000,000 − 60,000 − 720,000 − 9,000 − 40,000) ÷ 1.02 = 167,647.
  const edge = flip({ ask: 150000, arv: 1000000, rep: 720000, hold: 6, cc1: 0.02, cc2: 0.06, carry: 1500, target: 40000 });
  ok(edge.e.profit === 58000 && edge.e.maxOffer === -20000 && edge.n.userCeiling === 167647 && edge.n.noWorkablePrice === true && edge.n.ruleOnly === true && edge.n.walkAway === null && edge.n.counter === null,
     'V3a the rule leaves no price, the target is reachable up to $167,647: flagged as the rule failing alone (' + edge.n.userCeiling + ')');
  ok(edge.v.cls === 'pass' && edge.v.verdict === 'Fails the 70% Rule — Walk Away' && /Your \$40,000 target on its own still works up to \$167,647 \(est\.\)\.$/.test(edge.v.vsub) && /more than the 70% rule allows at any purchase price/.test(edge.v.vsub)
     && !/no purchase price hits your target/i.test(edge.v.vsub) && !/No Workable Price/.test(edge.v.verdict), 'V3b the headline names the rule and the sentence gives the price the target works up to; it no longer says the target is out of reach: ' + edge.v.vsub);
  ok(edge.s.marginOfSafety === 'fails' && near(edge.s.stressedProfit, -62500, 0.01), 'V3c its risk signals are untouched (still "not a deal", stress −$62,500)');

  // V4 · boundaries. (a) the rule at exactly $0 counts as failing: ARV 200,000, repairs 140,000, 3 months at 500, target 20,000: (200,000 − 12,000 − 140,000 − 1,500 − 20,000) ÷ 1.02 = 25,980.
  const zero = flip({ ask: 30000, arv: 200000, rep: 140000, hold: 3, cc1: 0.02, cc2: 0.06, carry: 500, target: 20000 });
  ok(zero.e.maxOffer === 0 && zero.n.ruleOnly === true && zero.n.userCeiling === 25980 && zero.v.verdict === 'Fails the 70% Rule — Walk Away' && /\$25,980/.test(zero.v.vsub), 'V4a a rule price of exactly $0 with a reachable target is the rule failing alone ($25,980)');
  // (b) one thousand dollars of rule price: the ordinary plan, walk-away at the rule price, with the target price beside it (the 12-21 wording).
  const thin = flip({ ask: 30000, arv: 200000, rep: 139000, hold: 3, cc1: 0.02, cc2: 0.06, carry: 500, target: 20000 });
  ok(thin.e.maxOffer === 1000 && thin.n.noWorkablePrice === false && thin.n.ruleOnly === false && thin.n.walkAway === 1000 && thin.n.ruleBound === true && /still works up to \$26,960/.test(F.flipNegoSentence(thin.n, 20000, false)), 'V4b a $1,000 rule price: the ordinary plan, unchanged');
  // (c) the rule passes but the target is out of reach at any price: ARV 100,000, repairs 30,000, 6 months at 1,000; a $1 price leaves 57,998.98 against a 60,000 target.
  const far = flip({ ask: 20000, arv: 100000, rep: 30000, hold: 6, cc1: 0.02, cc2: 0.06, carry: 1000, target: 60000 });
  ok(far.e.maxOffer === 40000 && far.n.userCeiling === null && far.n.noWorkablePrice === true && far.n.ruleOnly === false && far.v.verdict === 'No Workable Price — Walk Away' && /^No purchase price above \$0 meets your \$60,000 minimum-profit target/.test(far.v.vsub),
     'V4c a target no price can meet keeps "No Workable Price" and its sentence');
  // (d) self-performed work uses the 75% rule in both the headline and the sentence: 0.75 × 200,000 − 150,000 = 0.
  const selfR = flip({ ask: 20000, arv: 200000, rep: 150000, hold: 3, cc1: 0.02, cc2: 0.06, carry: 500, target: 10000, self: true });
  ok(selfR.e.maxOffer === 0 && selfR.n.ruleOnly === true && selfR.v.verdict === 'Fails the 75% Rule — Walk Away' && /more than the 75% rule allows/.test(selfR.v.vsub), 'V4d self-performed: the 75% rule is the one named');
  // (e) a call without the negotiation figures (older callers) is exactly as before.
  ok(F.flipVerdict({ profit: 58000, roi: 6.6, target: 40000, maxOffer: -20000, marginOfSafety: 'fails', stressedProfit: -62500, self: false }).vsub === 'Repairs exceed the 70% ARV ceiling — no purchase price hits your target. Walk away.', 'V4e a call without negotiation figures is unchanged');

  // V5 · the screens that repeat the sentence follow the same flag (source text; the browser run is the behaviour check).
  const flipSrc = readFileSync(join(here, '..', 'docs', 'src', 'js', 'flip.js'), 'utf8').replace(/\r\n/g, '\n'), mainSrc = readFileSync(join(here, '..', 'docs', 'src', 'js', 'main.js'), 'utf8').replace(/\r\n/g, '\n');
  ok(flipSrc.includes("const s = nego && nego.ruleOnly ? 'No purchase price passes the ' + (self ? '75' : '70') + '% rule here: repairs alone are more than it allows. Your ' + fmt(target) + ' target on its own still works up to ' + fmt(nego.userCeiling) + ' (est.).'"),
     'V5a the one-sentence strategy under the key numbers names the rule and gives the target price');
  ok(flipSrc.includes("val: nego && (!nego.noWorkablePrice || nego.ruleOnly) && nego.userCeiling != null ? fmt(nego.userCeiling) : 'None', cls: nego && nego.ruleOnly ? 'neutral' :"), 'V5b "Max price for your target" shows the price when only the rule fails, with no green or red signal');
  ok(mainSrc.includes("return (sc && sc.ruleOnly)") && mainSrc.includes("so there is no walk-away price under that rule. Your ' + fmt(sc.target) + ' target on its own still works up to ' + fmt(sc.userCeiling) + ' (est.).</p>'")
     && mainSrc.includes("? '<p>Repairs exceed the ARV ceiling — no purchase price works on this deal. Walk away.</p>'"), 'V5c the negotiation plan says the same, and keeps its old sentence when the target is out of reach too');

  // V7 · owner ruling 2026-12-25: "remove the $25k floor. the floor should be set by the investor, a warning is warranted for deals
  // that have less than $15K." A flip was "not a deal" under $25,000 of profit whatever the investor's own target. Now only a deal with
  // no profit at the asking price, one the acquisition rule leaves no price for, or one that loses money under the stress test is.
  // (a) ARV 110,000, repairs 20,000, price 55,000 (rule 77,000 − 20,000 = 57,000), 4 months at 450, loan 60,000 at 10% and 3 points:
  //     110,000 − 6,600 − 55,000 − 20,000 − 1,100 − 1,800 − 2,000 − 1,800 = 21,700. Stress: 104,500 − 6,270 − 55,000 − 22,000 − 1,100 − 2,250 − 2,500 − 1,800 = 13,580.
  const low = flip({ ask: 55000, arv: 110000, rep: 20000, hold: 4, cc1: 0.02, cc2: 0.06, carry: 450, loan: 60000, target: 15000 });
  ok(near(low.e.profit, 21700, 0.01) && near(low.s.stressedProfit, 13580, 0.01) && low.s.marginOfSafety === 'strong' && low.e.maxOffer === 57000, 'V7a figures of the low-priced flip are as worked by hand (profit $21,700, stress $13,580, rule $57,000)');
  ok(low.v.cls === 'warm' && low.v.verdict === 'Dig Deeper & Negotiate' && /^Workable, but profit \$21,700 is under DealFit’s \$50,000 strong-deal bar \(your own target is \$15,000\)\./.test(low.v.vsub) && !/Thin margin/.test(low.v.vsub) && !/\$25K floor/.test(low.v.vsub),
     'V7b $21,700 against a $15,000 target, inside the rule, strong under stress: "needs review" (it was "not a deal"), no thin-margin warning: ' + low.v.vsub);
  // (b) under $15,000: ARV 60,000, repairs 10,000, price 32,000 (the rule price), 3 months at 300, all cash: 60,000 − 3,600 − 32,000 − 10,000 − 640 − 900 = 12,860;
  //     stress 57,000 − 3,420 − 32,000 − 11,000 − 640 − 1,200 = 8,740.
  const thinD = flip({ ask: 32000, arv: 60000, rep: 10000, hold: 3, cc1: 0.02, cc2: 0.06, carry: 300, target: 10000 });
  ok(near(thinD.e.profit, 12860, 0.01) && near(thinD.s.stressedProfit, 8740, 0.01) && thinD.v.cls === 'warm'
     && / Thin margin: under \$15,000 of profit leaves little room\. If the sale price, repairs or timing slip, this deal could lose money\.$/.test(thinD.v.vsub), 'V7c $12,860 of profit: "needs review" with the thin-margin warning: ' + thinD.v.vsub);
  // (c) the warning's edge and the class's edge, on the verdict alone.
  const vd = (profit, extra = {}) => F.flipVerdict({ profit, roi: 20, target: 10000, maxOffer: 50000, marginOfSafety: 'tight', stressedProfit: 2000, self: false, ...extra });
  ok(F.FLIP_THIN_PROFIT === 15000 && !/Thin margin/.test(vd(15000).vsub) && /Thin margin/.test(vd(14999.99).vsub) && vd(15000).cls === 'warm' && vd(1).cls === 'warm' && /Thin margin/.test(vd(1).vsub), 'V7d the warning starts under $15,000 exactly; $1 of profit is still "needs review"');
  ok(vd(0).cls === 'pass' && /^At the asking price this deal makes no profit \(est\.\) before any stress test/.test(vd(0).vsub) && vd(-5000).cls === 'pass' && /loses about \$5,000 \(est\.\)/.test(vd(-5000).vsub), 'V7e no profit, or a loss, at the asking price is still "not a deal"');
  ok(vd(18247, { marginOfSafety: 'fails', stressedProfit: -2920 }).cls === 'pass' && /^Net profit goes negative under a modest stress test/.test(vd(18247, { marginOfSafety: 'fails', stressedProfit: -2920 }).vsub)
     && vd(18247, { maxOffer: 0 }).cls === 'pass', 'V7f the stress test and the acquisition rule are unchanged: either one failing is still "not a deal"');
  ok(vd(30000).vsub === 'Workable, but profit $30,000 is under DealFit’s $50,000 strong-deal bar (your own target is $10,000). Counter at or below the 70% rule price of $50,000.'
     && vd(60000, { marginOfSafety: 'strong', stressedProfit: 40000 }).cls === 'hot', 'V7g a result at $25,000 or more reads exactly as before, and the strong-deal bar is unchanged');
  ok(!/25000 \|\||\$25K floor/.test(readFileSync(join(here, '..', 'docs', 'src', 'js', 'finance.js'), 'utf8').split('export function flipVerdict')[1].split('\nexport ')[0]), 'V7h no $25,000 test or sentence is left in the verdict');

  // V6 · the full-gut holding note: one line, only when asked for; nothing else in the list changes.
  const NOTE = 'Hold period: full-gut renovations may require additional time for permits, construction and resale. Adjust your holding period accordingly.';
  const withNote = flipResultChecks({ fullGutStartHold: true }), without = flipResultChecks({});
  ok(withNote.length === 1 && withNote[0].field === 'f-hold' && withNote[0].text === NOTE && without.length === 0 && flipResultChecks({ fullGutStartHold: false }).length === 0, 'V6a the note is one line on the hold period, and absent unless the full-gut estimate is used with the starting hold period');
  ok(flipSrc.includes("return !!(r && r.dataset.autoFilled === '1' && !r.dataset.userEdited && h && !h.dataset.userEdited && (repairEstimateSnapshot(sqft) || {}).tier === 'full'); })();"),
     'V6b it is asked for only while the repair budget is still DealFit\'s full-gut estimate and the hold period has not been typed');
  ok(/<input type="number" id="f-hold" class="has-sfx" value="5" placeholder="5"/.test(readFileSync(join(here, '..', 'docs', 'index.html'), 'utf8')), 'V6c the five-month starting value is unchanged');
}

console.log(`uwaudit: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
