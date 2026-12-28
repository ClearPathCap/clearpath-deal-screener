// ─── Underwriting design wave suite — profit guidance + walk-away + counter ──
// Proves the governed v1 model (owner dispatch 2026-08-31):
//   flipProfitGuidance      §B/§C  — suggested PROJECT profit (apples-to-apples)
//   solveMaxPriceForProfit  §D     — derived-price solver over canonical computeFlip
//   flipNegotiationGuidance §D–§F  — walk-away ceiling + suggested counter
//   computeNegotiationScenario §J  — non-mutating what-if payload
//   flipVerdict §I/§G              — dynamic counter verdict + edge law
// CANONICAL LAW: no test here accepts a second profit formula — solver results
// are proven against computeFlip itself (profit(P) ≥ T and profit(P+1) < T).
// Run: node tests/dealguide.test.mjs
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const src = (rel) => readFileSync(join(here, "..", rel), "utf8");
const F = await import("data:text/javascript," + encodeURIComponent(src("docs/src/js/finance.js")));

let pass = 0, fail = 0;
const fails = [];
const ok = (label, v) => { if (v) pass++; else { fail++; fails.push(label); } };

const BASE = { arv: 300000, rep: 40000, hold: 6, cc1: 0.02, cc2: 0.05, carry: 1500,
               loan: 0, rate: 0.10, points: 0.03, self: false };

// ── §N1 · rehab-intensity boundaries (arv 300000, hold 4 → holdMult 1.00) ────
const gAt = (rep) => F.flipProfitGuidance({ arv: 300000, rep, hold: 4, self: false });
ok("N1: 9.99% rehab → 1.00", gAt(29970).intensity === 1.00);
ok("N1: exactly 10% → 1.10", gAt(30000).intensity === 1.10);
ok("N1: 19.99% → 1.10", gAt(59970).intensity === 1.10);
ok("N1: exactly 20% → 1.20", gAt(60000).intensity === 1.20);
ok("N1: exactly 30% → 1.20 (inclusive upper bound)", gAt(90000).intensity === 1.20);
ok("N1: just above 30% → 1.35", gAt(90003).intensity === 1.35);

// ── §N2 · hold-period boundaries ─────────────────────────────────────────────
const hAt = (hold) => F.flipProfitGuidance({ arv: 300000, rep: 20000, hold, self: false }).holdMult;
ok("N2: 4 months → 1.00", hAt(4) === 1.00);
ok("N2: 5 months → 1.05", hAt(5) === 1.05);
ok("N2: 6 months → 1.05", hAt(6) === 1.05);
ok("N2: 7 months → 1.15", hAt(7) === 1.15);
ok("N2: 9 months → 1.15", hAt(9) === 1.15);
ok("N2: 10 months → 1.25", hAt(10) === 1.25);
ok("N2: 12 months → 1.25", hAt(12) === 1.25);
ok("N2: 13 months → 1.35", hAt(13) === 1.35);

// ── §N3 · $25K floor ─────────────────────────────────────────────────────────
ok("N3: floor binds on a small project (10% of $100K < $25K)",
   F.flipProfitGuidance({ arv: 100000, rep: 5000, hold: 4, self: false }).investmentPoint === 25000);
ok("N3: floor does not bind when 10% ARV exceeds it",
   F.flipProfitGuidance({ arv: 300000, rep: 5000, hold: 4, self: false }).investmentPoint === 30000);

// ── §N4 · owner-labor allowance ON/OFF ───────────────────────────────────────
const gOff = F.flipProfitGuidance({ ...BASE });
const gOn  = F.flipProfitGuidance({ ...BASE, self: true });
ok("N4: labor allowance is 0 when not self-renovating", gOff.laborAllowance === 0);
ok("N4: labor allowance is exactly 5% of ARV when self-renovating", gOn.laborAllowance === 15000);

// ── §N5/§N6 · rounding + apples-to-apples project-profit presentation ────────
// Base (no labor): point 34,650 → raw 31,185 / 38,115 / 34,650.
ok("N5: low rounds DOWN to $1K", gOff.lowRaw === 31185 && gOff.low === 31000);
ok("N5: high rounds UP to $1K", gOff.highRaw === 38115 && gOff.high === 39000);
ok("N5: midpoint rounds NEAREST $1K", gOff.midRaw === 34650 && gOff.mid === 35000);
ok("N6: labor allowance shifts the WHOLE range by exactly 5% ARV (same unit as the target)",
   gOn.lowRaw - gOff.lowRaw === 15000 && gOn.highRaw - gOff.highRaw === 15000 && gOn.midRaw - gOff.midRaw === 15000);

// ── §N7 · user target below / inside / above DealFit range (model + UI law) ──
ok("N7: comparisons run against the DISPLAYED bounds (low/high present)",
   gOff.low < gOff.mid && gOff.mid < gOff.high);
const flipJs = src("docs/src/js/flip.js");
ok("N7: soft below-range state is display-only (never FAIL, never blocking)",
   /t > 0 && t < _lastGuide\.low/.test(flipJs) && !/FAIL/.test(flipJs.slice(flipJs.indexOf("fg-soft"))));
const html = src("docs/index.html");
ok("N7: soft copy matches the governed wording",
   /Below DealFit&#8217;s suggested range — thin for this project&#8217;s size and risk\./.test(html));
ok("N7: educational qualifier present, target stays user-editable",
   /DealFit estimate only\. Not a guarantee or lender requirement\./.test(html) &&
   /id="f-target"/.test(html));

// ── §N8 · user-target ceiling solve — proven against the canonical engine ────
const solveCk = (d, T, label) => {
  const P = F.solveMaxPriceForProfit(d, T);
  ok(label + " (engine-consistency: profit(P) ≥ T > profit(P+1))",
     P !== null &&
     F.computeFlip({ ...d, ask: P }).profit >= T &&
     F.computeFlip({ ...d, ask: P + 1 }).profit < T);
  return P;
};
const uc = solveCk(BASE, 28000, "N8: base fixture user-target solve");
ok("N8: base fixture ceiling is exactly $203,921", uc === 203921);

// ── §N9/§N10 · which constraint binds the walk-away ──────────────────────────
const n9 = F.flipNegotiationGuidance({ ...BASE, ask: 200000, target: 28000 });
// RE-PINNED 2026-12-25 (owner rulings of that day: the 70/75% rule and the stress test are warnings; the walk-away is the price that meets the investor's own target; "not a deal" = no profit at the asking price).
// Here the walk-away was the rule's 170,000; it is now the target price proved in N8, 203,921. The rule price is unchanged.
ok("N9: the walk-away is the target price; the rule price is reported, not applied", n9.walkAway === 203921 && n9.ruleBound === false && n9.ruleCeiling === 170000 && n9.overRule === true);
ok("N9: rule ceiling comes from the ENGINE's own maxOffer", n9.ruleCeiling === F.computeFlip({ ...BASE, ask: 1 }).maxOffer);
const n10 = F.flipNegotiationGuidance({ ...BASE, ask: 200000, target: 80000 });
ok("N10: user-target-bound — the stricter own-target ceiling wins",
   n10.userCeiling === 152941 && n10.walkAway === 152941 && n10.ruleBound === false);

// ── §N11 · asking already at/below walk-away (§G2) ───────────────────────────
// Heavy carry makes stress fail (pass class) while the ask sits under the
// user ceiling — the verdict must NOT invent a counter instruction.
const g2d = { ...BASE, carry: 15000, ask: 120000, target: 28000 };
const g2n = F.flipNegotiationGuidance(g2d);
ok("N11: askBelowWalkAway flagged", g2n.askBelowWalkAway === true && g2n.walkAway === 124509);
const g2e = F.computeFlip(g2d);
const g2s = F.computeFlipStress({ ...g2d, financed: false, target: 28000 });
const g2v = F.flipVerdict({ profit: g2e.profit, roi: g2e.roi, target: 28000, maxOffer: g2e.maxOffer,
  marginOfSafety: g2s.marginOfSafety, stressedProfit: g2s.stressedProfit, self: false, ask: 120000, nego: g2n });
// RE-PINNED 2026-12-25 (owner rulings of that day: the 70/75% rule and the stress test are warnings; the walk-away is the price that meets the investor's own target; "not a deal" = no profit at the asking price).
// This deal makes 300,000 − 15,000 − 120,000 − 40,000 − 2,400 − 90,000 = 32,600 at the ask and loses under stress: it is now
// "needs review" with the stress-test warning, and still no counter is invented (the ask is under the walk-away).
ok("N11: a deal under its walk-away that fails the stress test is 'needs review' with the warning (no counter theater)",
   g2e.profit === 32600 && g2v.cls === 'warm' && g2v.verdict === 'Meets Your Target — Fails the Stress Test' && / Stress test: a 5% lower sale price, 10% higher repairs and one more month would lose about \$[\d,]+ \(est\.\)\./.test(g2v.vsub) && !/Open near|counter at/i.test(g2v.vsub));

// ── §N12 · no workable positive price (§G1) ──────────────────────────────────
// (a) rule side: repairs exceed the ARV ceiling
const g1a = F.flipNegotiationGuidance({ ...BASE, arv: 100000, rep: 80000, ask: 90000, target: 28000 });
ok("N12a: rule-side no-workable-price flagged", g1a.noWorkablePrice === true && g1a.counter === null);
// (b) user side: target unreachable at ANY positive price
const g1b = F.flipNegotiationGuidance({ ...BASE, ask: 210000, target: 500000 });
ok("N12b: user-side no-workable-price flagged", g1b.noWorkablePrice === true && g1b.userCeiling === null);
const g1e = F.computeFlip({ ...BASE, ask: 210000 });
const g1s = F.computeFlipStress({ ...BASE, ask: 210000, financed: false, target: 500000 });
const g1v = F.flipVerdict({ profit: g1e.profit, roi: g1e.roi, target: 500000, maxOffer: g1e.maxOffer,
  marginOfSafety: g1s.marginOfSafety, stressedProfit: g1s.stressedProfit, self: false, ask: 210000, nego: g1b });
// RE-PINNED 2026-12-25 (independent review round 13), finding 7: these two deals MAKE money at the ask (22,000 and 32,000) while a $500,000 target is out of
// reach. The headline said "No Workable Price — Walk Away" beside a "needs review" tag and a funding button; it now says what the
// deal makes and that no price reaches the target. A LOSING deal keeps the old headline (uwaudit V4c2).
ok("N12: verdict names the truth — Below Your Target at Any Price",
   g1e.profit > 0 && g1v.verdict === 'Below Your Target at Any Price' &&
   /but no purchase price above \$0 meets your \$500,000 target under the current assumptions\./.test(g1v.vsub));
ok("N12: no counter is invented", g1b.counter === null && g1b.cushionDollars === null);

// ── §G1 corrective (GPT review of 3336faa) · guidance overrides EVERY grade ──
// Grade and price guidance are separate signals: the grade class survives,
// the negotiation line names the truth.
// A · HOT + unreachable target is mathematically impossible — hot requires
//     profit ≥ max($50K, target), so the ask itself satisfies the solver.
//     Lemma: a hot-classified deal can never carry noWorkablePrice.
const hotD = { ...BASE, ask: 150000, target: 28000 };  // profit(150k)=83,000 ≥ 50k, roi 41%, survives
const hotN = F.flipNegotiationGuidance(hotD);
const hotE = F.computeFlip(hotD);
const hotS = F.computeFlipStress({ ...hotD, financed: false });
const hotV = F.flipVerdict({ profit: hotE.profit, roi: hotE.roi, target: 28000, maxOffer: hotE.maxOffer,
  marginOfSafety: hotS.marginOfSafety, stressedProfit: hotS.stressedProfit, self: false, ask: 150000, nego: hotN });
ok("G1-A: hot lemma — hot profit ≥ target means the solver always succeeds",
   hotV.cls === 'hot' && hotN.noWorkablePrice === false && hotN.userCeiling >= 150000);
ok("G1-A: hot verdict untouched by the override", hotV.verdict === 'Strong Flip Play');
// B · WARM grade + unreachable target → grade stays warm, guidance says the truth.
const warmD = { ...BASE, ask: 200000, target: 500000 };  // profit 32,000: ≥25k, < hotDollar(500k), survives → warm
const warmN = F.flipNegotiationGuidance(warmD);
const warmE = F.computeFlip(warmD);
const warmS = F.computeFlipStress({ ...warmD, financed: false, target: 500000 });
const warmV = F.flipVerdict({ profit: warmE.profit, roi: warmE.roi, target: 500000, maxOffer: warmE.maxOffer,
  marginOfSafety: warmS.marginOfSafety, stressedProfit: warmS.stressedProfit, self: false, ask: 200000, nego: warmN });
ok("G1-B: the deal grade remains WARM (class + architecture untouched)", warmV.cls === 'warm');
ok("G1-B: the negotiation guidance says the target is out of reach at any price",
   warmV.verdict === 'Below Your Target at Any Price');
ok("G1-B/E: expanded copy uses the approved conditional wording",
   /^This deal makes \$32,000 at the asking price \(est\.\), but no purchase price above \$0 meets your \$500,000 target under the current assumptions\. If that profit works for you, lower your target; otherwise walk away\./.test(warmV.vsub));
// C · WARM grade + reachable target → existing Dig Deeper behavior unchanged.
const warmOkN = F.flipNegotiationGuidance({ ...BASE, ask: 200000, target: 40000 });
const warmOkS = F.computeFlipStress({ ...BASE, ask: 200000, financed: false, target: 40000 });
const warmOkV = F.flipVerdict({ profit: warmE.profit, roi: warmE.roi, target: 40000, maxOffer: warmE.maxOffer,
  marginOfSafety: warmOkS.marginOfSafety, stressedProfit: warmOkS.stressedProfit, self: false, ask: 200000, nego: warmOkN });
ok("G1-C: reachable-target warm keeps Dig Deeper & Negotiate verbatim",
   warmOkV.cls === 'warm' && warmOkV.verdict === 'Dig Deeper & Negotiate' && /Workable, but/.test(warmOkV.vsub));
// D · the no-positive-price boundary is the CANONICAL solver's, exactly.
//     profit(1) for the base fixture is 235,998.98 — one dollar of target
//     across that line flips the flag.
ok("G1-D: reachable at target = floor(profit($1))",
   F.flipNegotiationGuidance({ ...BASE, ask: 200000, target: 235998 }).noWorkablePrice === false);
ok("G1-D: unreachable one dollar above the canonical boundary",
   F.flipNegotiationGuidance({ ...BASE, ask: 200000, target: 235999 }).noWorkablePrice === true);
ok("G1-D: the boundary is computeFlip's own number, not a re-derivation",
   Math.floor(F.computeFlip({ ...BASE, ask: 1 }).profit) === 235998);
// Rule-side impossibility keeps its own precise explanation:
const ruleV = F.flipVerdict({ profit: -50000, roi: -10, target: 28000, maxOffer: -5000,
  marginOfSafety: 'fails', stressedProfit: -60000, self: false, ask: 90000,
  nego: F.flipNegotiationGuidance({ ...BASE, arv: 100000, rep: 80000, ask: 90000, target: 28000 }) });
// RE-PINNED 2026-12-25 (owner rulings of that day: the 70/75% rule and the stress test are warnings; the walk-away is the price that meets the investor's own target; "not a deal" = no profit at the asking price).
// Repairs over the rule are no longer a reason by themselves. This deal still has no workable price because its own $28,000
// target is out of reach at any price (a $1 purchase leaves 100,000 − 5,000 − 1 − 80,000 − 0.02 − 9,000 = 5,998.98), and says so.
ok("G1: repairs over the rule AND a target out of reach: the verdict names the target, not the rule",
   ruleV.verdict === 'No Workable Price — Walk Away' && /^No purchase price above \$0 meets your \$28,000 minimum-profit target/.test(ruleV.vsub) && !/Repairs exceed/.test(ruleV.vsub));

// ── §N13 · DealFit high range unattainable (§G3) ─────────────────────────────
// RE-PINNED 2026-12-25 (owner: "Yes, tie it to my target"; register DF-SUGGEST-FLOOR): the suggested range's minimum is the investor's target when that is under $25,000.
// With a $5,000 target the high bound here is 14,175 × 1.10 = 15,592.50 (it was 27,500). To keep the case this test is for (a high
// bound no price can reach), repairs are 72,000: a $1 price leaves 100,000 − 5,000 − 1 − 72,000 − 0.02 − 9,000 = 13,998.98, under 15,592.50.
// The $5,000 target still works up to (100,000 − 5,000 − 72,000 − 9,000 − 5,000) ÷ 1.02 = 8,823; the rule price is 70,000 − 72,000 = −2,000.
const g3 = F.flipNegotiationGuidance({ arv: 100000, rep: 72000, hold: 6, cc1: 0.02, cc2: 0.05,
  carry: 1500, loan: 0, rate: 0.10, points: 0.03, self: false, ask: 50000, target: 5000 });
// RE-PINNED 2026-12-25 (owner rulings of that day: the 70/75% rule and the stress test are warnings; the walk-away is the price that meets the investor's own target; "not a deal" = no profit at the asking price).
// The walk-away was the rule's 10,000; the 5,000 target works up to (100,000 − 5,000 − 60,000 − 9,000 − 5,000) ÷ 1.02 = 20,588.
ok("N13: high range unreachable → highUnachievable, walk-away kept, NO fabricated counter",
   g3.guidance.investmentPoint === 14175 && Math.abs(g3.guidance.highRaw - 15592.5) < 1e-6 && g3.highUnachievable === true && g3.counter === null && g3.walkAway === 8823 && g3.ruleCeiling === -2000 && g3.noWorkablePrice === false);

// ── §N14 · counter cushion 3–8% below walk-away BEFORE rounding ──────────────
// Base fixture: comfortable-price solve (194,004) exceeds the cushion → the
// pre-round candidate clamps to 97% of walk-away (3.0% cushion), then rounds.
ok("N14: comfortable solve is engine-consistent",
   n9.counterComfortRaw === 194004 &&
   F.computeFlip({ ...BASE, ask: 194004 }).profit >= gOff.highRaw &&
   F.computeFlip({ ...BASE, ask: 194005 }).profit < gOff.highRaw);
const preRound9  = Math.min(Math.max(n9.counterComfortRaw,  n9.walkAway * 0.92),  n9.walkAway * 0.97);
const preRound10 = Math.min(Math.max(n10.counterComfortRaw, n10.walkAway * 0.92), n10.walkAway * 0.97);
const inBand = (c, w) => (w - c) / w >= 0.0299 && (w - c) / w <= 0.0801;
ok("N14: pre-round candidate sits in the 3–8% cushion (rule-bound case)", inBand(preRound9, n9.walkAway));
ok("N14: pre-round candidate sits in the 3–8% cushion (target-bound case)", inBand(preRound10, n10.walkAway));
ok("N14: rounding never pushes the counter ABOVE the 97% bound",
   n9.counter <= n9.walkAway * 0.97 && n10.counter <= n10.walkAway * 0.97);

// ── §N15/§N16 · counter rounding increments ──────────────────────────────────
// RE-PINNED 2026-12-25 (owner rulings of that day: the 70/75% rule and the stress test are warnings; the walk-away is the price that meets the investor's own target; "not a deal" = no profit at the asking price).
// With the walk-away at 203,921 the comfortable price 194,004 already sits inside the 92–97% band (187,607 to 197,803).
ok("N15: walk-away ≥ $100K rounds the counter DOWN to $5K (194,004 → 190,000)",
   n9.counter === 190000 && n9.counter % 5000 === 0);
// RE-PINNED 2026-12-25 (owner: "Yes, tie it to my target"; register DF-SUGGEST-FLOOR): the suggested range's minimum is the investor's target when that is under $25,000.
// Here the range's point is the $15,000 target (the percent-of-ARV figure is 14,400; it was the fixed 25,000), so the high bound is 16,500
// and the comfortable price is (80,800 − 16,500) ÷ 1.02 = 63,039. That is over 97% of the walk-away (62,573.73), so the counter is 62,573
// rounded down to the $1,000 step. The ask is 70,000 here (it was 60,000) so the ask does not cap the counter.
const small = F.flipNegotiationGuidance({ arv: 120000, rep: 30000, hold: 4, cc1: 0.02, cc2: 0.05,
  carry: 800, loan: 0, rate: 0.10, points: 0.03, self: false, ask: 70000, target: 15000 });
// RE-PINNED 2026-12-25 (owner rulings of that day: the 70/75% rule and the stress test are warnings; the walk-away is the price that meets the investor's own target; "not a deal" = no profit at the asking price).
// The walk-away was the rule's 54,000; the 15,000 target works up to (120,000 − 6,000 − 30,000 − 3,200 − 15,000) ÷ 1.02 = 64,509.
// The comfortable price 52,254 is under 92% of that (59,348), so the counter is 59,348 rounded down.
ok("N16: walk-away < $100K rounds the counter DOWN to $1K (62,573 → 62,000)",
   small.walkAway === 64509 && small.ruleCeiling === 54000 && small.guidance.investmentPoint === 15000 && small.counterComfortRaw === 63039 && small.counter === 62000 && small.counter % 1000 === 0 && small.counter % 5000 !== 0);

// ── §N17 · scenario is pure: zero persistence, zero input mutation ───────────
const FROZEN = Object.freeze({ type: 'flip', ask: 289000, arv: 365000, rep: 88000, hold: 5,
  cc1: 2, cc2: 5, carry: 2150, loan: 0, rate: 0.10, points: 0.03, self: true, target: 28000 });
const SNAP = JSON.stringify(FROZEN);
const sb = F.computeNegotiationScenario(FROZEN);
ok("N17: scenario mutates NOTHING on the deal input", JSON.stringify(FROZEN) === SNAP);
const financeJs = src("docs/src/js/finance.js");
ok("N17: the model layer contains no persistence or storage calls",
   !/save_pipeline|saveDeal|localStorage|supabase/.test(financeJs));
const mainJs = src("docs/src/js/main.js");
const renderer = mainJs.slice(mainJs.indexOf('function showMaxOfferScenario'),
                              mainJs.indexOf("document.querySelectorAll('.modal-backdrop')"));
ok("N17: the renderer writes ONLY into the read-only modal body",
   /getElementById\('maxoffer-body'\)/.test(renderer) &&
   !/saveDeal|save_pipeline|requestDelete|dealEdit|localStorage|supabase\./.test(renderer));

// ── §N18 · repair provenance untouched by the wave ───────────────────────────
const pipeJs = src("docs/src/js/pipeline.js");
ok("N18: edit-path repair ownership law is byte-identical in spirit — estimator only when owned AND matching",
   /repSource = repEl\?\.dataset\?\.repOwned === 'estimator' \? 'estimator' : 'manual'/.test(pipeJs));
ok("N18: guidance code never writes the repair field",
   !/getElementById\('f-rep'\)\.value\s*=/.test(flipJs.slice(flipJs.indexOf('Design wave'))));

// ── §N19 · self-reno toggle recomputation ────────────────────────────────────
const selfOn  = F.flipNegotiationGuidance({ ...BASE, self: true,  ask: 200000, target: 28000 });
const selfOff = n9;
ok("N19: self ON moves the rule ceiling by the engine's own 75-vs-70 delta (+$15,000)",
   selfOn.ruleCeiling - selfOff.ruleCeiling === 15000 &&
   selfOn.ruleCeiling === F.computeFlip({ ...BASE, self: true, ask: 1 }).maxOffer);
ok("N19: self ON adds the labor allowance to guidance, OFF removes it",
   selfOn.guidance.laborAllowance === 15000 && selfOff.guidance.laborAllowance === 0);

// ── §N20 · Saddlebrooke acceptance fixture (§K) — canonical end-to-end ───────
const SBE = { ask: 289000, arv: 365000, rep: 88000, hold: 5, cc1: 0.02, cc2: 0.05,
              carry: 2150, loan: 0, rate: 0.10, points: 0.03, self: true, target: 28000 };
const sbBase = F.computeFlip(SBE);
ok("K: asking economics — profit −$46,780", sbBase.profit === -46780);
ok("K: asking economics — ROI −11.9%", Math.round(sbBase.roi * 10) / 10 === -11.9);
ok("K: 75% rule ceiling $185,750", sbBase.maxOffer === 185750);
const sbg = F.flipProfitGuidance(SBE);
ok("K: rehab ratio 24.1% → intensity 1.20", Math.round(sbg.rehabRatio * 1000) === 241 && sbg.intensity === 1.20);
ok("K: 5-month hold → 1.05", sbg.holdMult === 1.05);
ok("K: investment point $45,990", sbg.investmentPoint === 45990);
ok("K: owner-labor allowance $18,250", sbg.laborAllowance === 18250);
ok("K: raw range $59,641–$68,839", sbg.lowRaw === 59641 && sbg.highRaw === 68839);
ok("K: displayed range $59,000–$69,000", sbg.low === 59000 && sbg.high === 69000);
ok("K: usable midpoint $64,000 (from $64,240)", sbg.midRaw === 64240 && sbg.mid === 64000);
const sbn = F.flipNegotiationGuidance(SBE);
ok("K: user-target ceiling $215,686", sbn.userCeiling === 215686);
// RE-PINNED 2026-12-25 (owner rulings of that day: the 70/75% rule and the stress test are warnings; the walk-away is the price that meets the investor's own target; "not a deal" = no profit at the asking price).
// Saddlebrooke: the walk-away was the 75% rule's 185,750; it is now the target price above, 215,686. profit(P) = 365,000 − 18,250 − P −
// 88,000 − 0.02 P − 10,750 = 248,000 − 1.02 P. Counter: 92% of 215,686 is 198,431, over the comfortable 175,648, so 198,431 → 195,000.
ok("K: walk-away is the target price, $215,686 (the 75% rule price stays $185,750)", sbn.walkAway === 215686 && sbn.ruleBound === false && sbn.ruleCeiling === 185750 && sbn.overRule === true);
ok("K: comfortable-price solve ≈ $175,648", sbn.counterComfortRaw === 175648);
ok("K: suggested counter $195,000", sbn.counter === 195000);
ok("K: cushion $20,686 / 9.6%", sbn.cushionDollars === 20686 && Math.round(sbn.cushionPct * 10) / 10 === 9.6);
const sbs = F.computeFlipStress({ ...SBE, financed: false });
const sbv = F.flipVerdict({ profit: sbBase.profit, roi: sbBase.roi, target: 28000, maxOffer: sbBase.maxOffer,
  marginOfSafety: sbs.marginOfSafety, stressedProfit: sbs.stressedProfit, self: true, ask: 289000, nego: sbn });
ok("K: negotiation verdict line — COUNTER AT $195K — WALK ABOVE $215,686 (a loss at the ask is still 'not a deal')",
   sbv.verdict === 'Counter at $195K — Walk Above $215,686' && sbv.cls === 'pass');
// At the walk-away: 248,000 − 1.02 × 215,686 = 28,000.28 on 318,749.72 of cash (8.8%); stress 346,750 − 17,337.50 − 215,686 − 96,800 − 4,313.72 − 12,900 = −287.22.
ok("K: scenario at walk-away — profit $28,000 / ROI 8.8% / stress −$287 Fails (canonical, not hard-coded)",
   sb.atWalkAway.price === 215686 && Math.abs(sb.atWalkAway.profit - 28000.28) < 0.01 &&
   Math.round(sb.atWalkAway.roi * 10) / 10 === 8.8 &&
   Math.abs(sb.atWalkAway.stressedProfit - (-287.22)) < 0.01 && sb.atWalkAway.marginOfSafety === 'fails');
// At the counter: 248,000 − 1.02 × 195,000 = 49,100; stress 346,750 − 17,337.50 − 195,000 − 96,800 − 3,900 − 12,900 = 20,812.50 (strong: ≥ 14,000).
ok("K: scenario at counter — profit $49,100 / stress Strong",
   sb.atCounter.price === 195000 && sb.atCounter.profit === 49100 && Math.abs(sb.atCounter.stressedProfit - 20812.5) < 0.01 && sb.atCounter.marginOfSafety === 'strong');
ok("K: range status law — both prices sit below DealFit's suggested $59,000–$69,000 range",
   sb.atCounter.rangeStatus === 'below' && sb.atWalkAway.rangeStatus === 'below');
ok("K: scenario equals computeFlip at those prices — no second engine",
   sb.atWalkAway.profit === F.computeFlip({ ...SBE, ask: 215686 }).profit &&
   sb.atCounter.profit === F.computeFlip({ ...SBE, ask: 195000 }).profit);

// ── §G4 · invalid inputs → no recommendation, never NaN ──────────────────────
ok("G4: zero/invalid ARV → null guidance", F.flipProfitGuidance({ arv: 0, rep: 1, hold: 5 }) === null &&
   F.flipProfitGuidance({ arv: NaN, rep: 1, hold: 5 }) === null);
ok("G4: invalid hold → null guidance", F.flipProfitGuidance({ arv: 300000, rep: 1, hold: 0 }) === null);
ok("G4: negotiation guidance passes the null through", F.flipNegotiationGuidance({ ...BASE, hold: 0, ask: 1, target: 1 }) === null);
ok("G4: no NaN/Infinity leaks from a valid model run",
   Object.values(sbn.guidance).every(v => typeof v === 'boolean' || Number.isFinite(v)) &&
   Number.isFinite(sbn.walkAway) && Number.isFinite(sbn.counter));

// ── §I plumbing · both surfaces feed the SAME dynamic verdict law ────────────
ok("I: analyzer passes ask+nego into flipVerdict",
   /flipVerdict\(\{\s*profit, roi, target, maxOffer, marginOfSafety, stressedProfit, self, ask, nego,/.test(flipJs));
ok("I: pipeline editor passes ask+nego into flipVerdict (one law on both surfaces)",
   /flipVerdict\(\{\s*profit: eng\.profit, roi: eng\.roi, target, maxOffer: eng\.maxOffer, marginOfSafety, stressedProfit, self, ask, nego,/.test(pipeJs));
// RE-PINNED 2026-12-25 (owner rulings of that day): the old probe was a $10,000 profit, "not a deal" only because of the fixed $25,000
// floor. The legacy headline is now proved on a deal that is still "not a deal" (a loss at the ask), and the $10,000 deal is shown
// to be "needs review" whether or not it survives the stress test.
ok("I: legacy flipVerdict calls (no nego) keep the pre-wave text",
   F.flipVerdict({ profit: -10000, roi: -5, target: 40000, maxOffer: 170000,
     marginOfSafety: 'fails', stressedProfit: -25000, self: false }).verdict === 'No Profit at This Price — Walk Away' &&   // review round 13, finding 5: no figure is a "max offer" now
   F.flipVerdict({ profit: 10000, roi: 5, target: 40000, maxOffer: 170000,
     marginOfSafety: 'fails', stressedProfit: -5000, self: false }).verdict === 'Dig Deeper & Negotiate' &&
   F.flipVerdict({ profit: 10000, roi: 5, target: 40000, maxOffer: 170000,
     marginOfSafety: 'strong', stressedProfit: 5000, self: false }).verdict === 'Dig Deeper & Negotiate');
ok("I: interactive badge behavior retained from 7e9caff (button + isolation)",
   /<button type="button" class="deal-badge/.test(pipeJs) &&
   /event\.stopPropagation\(\);showMaxOfferScenario\(\$\{d\.id\}\)/.test(pipeJs));

// ── report ───────────────────────────────────────────────────────────────────
console.log(`dealguide: ${pass} passed, ${fail} failed`);
if (fail) { fails.forEach(f => console.log('  FAIL: ' + f)); process.exit(1); }
console.log('Profit-guidance / walk-away / counter law holds ✓');
