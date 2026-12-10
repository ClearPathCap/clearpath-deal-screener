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
  ok(/70% rule price \$90,000/.test(v.vsub) && !/Max offer/.test(v.vsub), 'E3 pass text names the rule price: ' + v.vsub);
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
  ok(flipResultChecks({ financed: true, carrySource: 'market', carry: 3250 }).some(c => /market estimate/.test(c.text)) && flipResultChecks({ financed: false, carrySource: 'market', carry: 3250 }).length === 0, 'G4 a market holding cost with a loan is flagged; all cash is not');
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
      for (const k of ['atCounter', 'atWalkAway']) if (c[k]) { c[k] = { ...c[k] }; delete c[k].loan; delete c[k].ltc; delete c[k].loanExceedsCost; } return c; };
    let bad = 0, n = 0;
    for (let i = 0; i < 3000; i++) {
      const arv = pick(60000, 900000, 1000), ask = pick(20000, arv, 1000), rep = pick(0, 200000, 500);
      const d = { ask, arv, rep, hold: pick(1, 24), cc1: pick(0, 6) / 100, cc2: pick(0, 10) / 100, carry: pick(0, 5000, 50), loan: rnd() < 0.5 ? 0 : pick(0, ask + rep, 1000),
                  rate: pick(0, 16, 0.25) / 100, points: pick(0, 5, 0.5) / 100, self: rnd() < 0.3, target: pick(5000, 120000, 1000) };
      const a1 = JSON.stringify(B.computeFlip(d)), b1 = JSON.stringify(strip(F.computeFlip(d)));
      const a2 = JSON.stringify(B.flipNegotiationGuidance(d)), b2 = JSON.stringify(F.flipNegotiationGuidance(d));
      const sd = { ...d, cc1: d.cc1 * 100, cc2: d.cc2 * 100 };
      const a3 = JSON.stringify(B.computeNegotiationScenario(sd)), b3 = JSON.stringify(strip(F.computeNegotiationScenario(sd)));
      const a4 = JSON.stringify(B.computeFlipStress({ ...d, financed: d.loan > 0 })), b4 = JSON.stringify(F.computeFlipStress({ ...d, financed: d.loan > 0 }));
      n++; if (a1 !== b1 || a2 !== b2 || a3 !== b3 || a4 !== b4) { bad++; if (bad < 3) console.log('  parity diff', JSON.stringify(d)); }
    }
    ok(bad === 0, `H1 ${n} random deals: computeFlip, negotiation guidance, negotiation scenario and stress test equal production (${bad} differ)`);
  }
}

console.log(`uwaudit: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
