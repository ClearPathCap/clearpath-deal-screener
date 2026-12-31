// ─── 3.5.0 · owner phone audit of 3.4.2 (2026-12-21) ─────────────────────────
// Aaron audited every screen of 3.4.2 on an iPhone and banked the findings (FF-, STR-, REN-, LTR-, BRR-, RF-, LOC-, PIPE-,
// SHARE-, GUIDE-, ACCT-, GEN-). This suite pins the behaviour each fix adds, by running the real modules where they are
// pure and by source where the behaviour lives in the page. No verdict threshold changes unless a section says so.
// Run: node --import ./tests/_hooks/register-stubs.mjs tests/audit350.test.mjs
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const JS = pathToFileURL(join(ROOT, 'docs', 'src', 'js') + '/').href;
const src = (rel) => readFileSync(join(ROOT, rel), 'utf8');
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('  FAIL: ' + msg); } };
const html = src('docs/index.html'), css = src('docs/src/css/styles.css');

const fin = await import(JS + 'finance.js');
const fmtMod = await import(JS + 'format.js');

// ── §FF · Fix & Flip ─────────────────────────────────────────────────────────
{ // FF-03 / FF-09: Aaron's test deal. Price 185,000 · ARV 340,000 · repairs 60,000 · fixed loan 160,000 at 10% / 3 pts · 5 months
  // at 700 · buy 2% · sell 6% · target 38,000. The walk-away price is unchanged (the lower of the 70% rule price and the price
  // that still meets the target); the sentence now names the rule and adds the price the target still works up to.
  // RE-PINNED 2026-12-25 (owner: "Yes, warning only", reversing his 12-21 "keep the 70% rule"): on this same deal the walk-away is
  // now the price that meets his target, 202,581 (it was the rule's 178,000); the rule price is unchanged and is a warning, since
  // the 185,000 ask is above it. The opening offer follows the new walk-away: 92% of it is over the ask, so it is the ask.
  const d = { ask: 185000, arv: 340000, rep: 60000, hold: 5, cc1: 0.02, cc2: 0.06, carry: 700, loan: 160000, rate: 0.10, points: 0.03, self: false, target: 38000 };
  const n = fin.flipNegotiationGuidance(d);
  ok(n.walkAway === 202581 && n.ruleBound === false && n.userCeiling === 202581 && Math.round(n.ruleCeiling) === 178000 && n.overRule === true && n.counter === 185000, 'FF-03a walk-away 202,581 (the target price), rule price 178,000 unchanged and exceeded by the ask, opening 185,000 (' + [n.walkAway, n.ruleCeiling, n.counter].join(' / ') + ')');
  ok(fin.flipNegoSentence(n, 38000, false) === 'Open at $185,000 and walk away above $202,581, the highest price that still meets your $38,000 target.' && fin.flipRuleNote({ ask: d.ask, maxOffer: n.ruleCeiling, self: false }) === ' The price is above the 70% rule of thumb ($178,000), which leaves less cushion.',
     'FF-03b the sentence gives the target price; the rule is its own warning sentence: ' + fin.flipNegoSentence(n, 38000, false));
  // A target so high that it, not the rule, is the limit: no rule is named and no second sentence is added.
  const hi = fin.flipNegotiationGuidance({ ...d, ask: 215000, target: 90000 });
  ok(hi.ruleBound === false && /^Open at \$[\d,]+ and walk away above \$[\d,]+, the highest price that still meets your \$90,000 target\.$/.test(fin.flipNegoSentence(hi, 90000, false)), 'FF-03c when the target is the limit the sentence says so and names no rule: ' + fin.flipNegoSentence(hi, 90000, false));
  ok(/75% rule of thumb/.test(fin.flipRuleNote({ ask: d.ask, maxOffer: n.ruleCeiling, self: true })) && /^Walk away above \$202,581, the highest price/.test(fin.flipNegoSentence({ ...n, counter: null }, 38000, true)), 'FF-03d self-renovating: the warning names the 75% rule; with no governed opening offer the sentence starts at the walk-away price');
  ok(/DealFit shows it as a cross-check, not a limit: when your price is above it, the result says so, because there is less cushion\./.test(html) && !/the walk-away price is the lower of/.test(html) && /Your walk-away price is the price that still meets your profit target\./.test(src('docs/src/js/guideTerms.js')),
     'FF-09 the help text says what DealFit now does: the rule is a cross-check, the walk-away is the target price');
}
{ // FF-05 / GEN-07: tiles take a short second line and an "(est.)" mark; a tile without them is unchanged.
  const plain = fmtMod.buildMetrics([{ label: 'DSCR', val: '1.43', cls: 'good' }]);
  ok(plain === '<div class="metric"><div class="mlabel">DSCR</div><div class="mval good">1.43</div></div>', 'FF-05a a tile with no sub-line and no est mark is byte-identical to before');
  const rich = fmtMod.buildMetrics([{ label: 'Your target', val: '$38,000', cls: 'neutral', sub: '$12,667 short', subCls: 'bad' }, { label: 'Projected profit', val: '$25,333', cls: 'warn', est: true }]);
  ok(/<div class="mval neutral">\$38,000<\/div><div class="msub bad">\$12,667 short<\/div>/.test(rich) && /Projected profit <span class="mest">\(est\.\)<\/span>/.test(rich), 'FF-05b the target figure stands alone with "short" beneath it; a computed figure is marked (est.)');
}
{ const flip = src('docs/src/js/flip.js'), main = src('docs/src/js/main.js');
  ok(/owned \? 'DealFit’s estimate \(not used — your total is\)'/.test(flip), 'FF-06 with the investor\'s own monthly total in force, the list\'s total line is named as DealFit\'s estimate');
  ok(/noPlaceEntered\(\) \? 'Add the property’s city and state for a local tax estimate\.'/.test(flip) && !/DealFit has no tax data for this place\./.test(flip), 'FF-10 with no city or state entered the note asks for them; it no longer says DealFit has no tax data');
  ok(/prop: street \? street \+ \(cityNm \? ', ' \+ cityNm : ''\) \+ \(st \? ', ' \+ st : ''\)/.test(flip) && /addr: val\('f-addr'\), city: val\('f-city'\), state: val\('f-state'\)/.test(flip), 'FF-04 the property summary shows street, city and state');
  ok(/'Under stress: still a profit, but under your target by'/.test(flip), 'FF-07 one plain line for a stressed profit that is positive but under the target');
  ok(/show\('f-fin-explain', mode === 'pct'\); show\('f-fin-modes-note', mode !== 'cash'\);/.test(main) && /id="f-fin-modes-note"/.test(html) && /\.field-hint\[hidden\]\{display:none!important\}/.test(css), 'FF-13 the two loan explainers hide with the loan fields in the all-cash view');
  ok(/#page-flip\.uw-steps:not\(\[data-uw-active="1"\]\) #guc-entry\{display:none\}/.test(css), 'FF-12 the ground-up card shows on Step 1 only (owner ruling: show it once)');
  ok(/\.uw-steps details\.more-section\.uw-on > summary::after\{content:none\}/.test(css) && /\.uw-stepbar\{bottom:calc\(var\(--tabbar-h\) \+ var\(--safe-bottom\)\)/.test(css), 'FF-01 / FF-02 no collapse sign on a step\'s header; the step bar sits on the tab bar');
  ok(/\.field label span\.gterm,/.test(css), 'GEN-03 a tap-for-definition word keeps its label\'s weight');
}

// ── §STR · Short-term rental math (owner rulings in the audit) ───────────────
const strf = await import(JS + 'strFinance.js');
{ // Aaron's audit deal: 200 Test Shore Dr, Myrtle Beach — 420,000 · 80,000 at 100% · 20% down · 3% platform · 8% manager · 10,616
  // taxes + insurance · 3,000 maintenance · 15,000 furnishing · 6.75%. Hand-checked in the audit: NOI 57,584, cash flow 31,433, DSCR 2.20.
  const i = { price: 420000, rent: 80000, down: 0.2, occ: 1, mgmt: 0.03, pm: 0.08, tax: 10616, maint: 3000, furnish: 15000, tgtCoc: 6, interestRate: 0.0675, util: 0, hoa: 0 };
  const b = strf.computeStr(i);
  ok(Math.round(b.noi) === 57584 && Math.round(b.cashflow) === 31433 && b.dscr.toFixed(2) === '2.20' && Math.round(b.downAmt) === 99000 && Math.round(b.coc * 10) / 10 === 31.8,
     'STR-a a caller that passes no repairs / points / closing gets exactly the 3.4.2 figures (audit deal: NOI 57,584 · cash flow 31,433 · DSCR 2.20 · cash 99,000 · 31.8%)');
  const z = strf.computeStr({ ...i, rehab: 0, points: 0, cc: 0 });
  ok(z.cashflow === b.cashflow && z.downAmt === b.downAmt && z.coc === b.coc && z.verdict === b.verdict, 'STR-b zeros for the three new inputs are identical to leaving them out');
  const c = strf.computeStr({ ...i, rehab: 25000, points: 0.01, cc: 0.02 });
  ok(c.cashflow === b.cashflow && c.noi === b.noi && c.dscr === b.dscr && Math.round(c.downAmt) === 99000 + 25000 + 3360 + 8400 && c.coc < b.coc,
     'STR-15 / RF-10 repairs, points (1% of the 336,000 loan) and closing (2% of the price) change ONLY the cash invested and cash-on-cash: 99,000 → 135,760');
  // STR-07: the stress test
  ok(JSON.stringify(strf.STR_STRESS) === JSON.stringify({ occPts: 0.05, revenue: 0.95, costs: 1.10, ratePts: 0.005, strongDscr: 1.15 }), 'STR-07a the haircuts: occupancy −5 points, nightly rate −5%, costs +10%, rate +0.5 point; strong at stressed DSCR 1.15');
  const s = strf.computeStrStress(i);
  const hand = strf.computeStr({ ...i, occ: 0.95, rent: 76000, tax: 10616 * 1.1, maint: 3300, interestRate: 0.0725 });
  ok(Math.abs(s.stressedCashflow - hand.cashflow) < 1e-6 && s.marginOfSafety === 'strong' && s.stressedDscr > 1.15, 'STR-07b the stressed run is computeStr on the haircut inputs (audit deal at 100% occupancy still strong under stress)');
  const j = { ...i, occ: 0.51, pm: 0, points: 0.01, cc: 0.02 };   // Aaron's second run: 51% occupancy, self-managed
  const bj = strf.computeStr(j), sj = strf.computeStrStress(j);
  ok(Math.round(bj.cashflow) === -191 && bj.dscr.toFixed(2) === '0.99' && sj.marginOfSafety === 'fails' && sj.stressedCashflow < bj.cashflow, 'STR-07c the 51% run: cash flow −191, DSCR 0.99 (as audited), and it fails the stress test');
  const tight = strf.computeStrStress({ ...i, occ: 0.70 });
  ok(tight.marginOfSafety === 'tight' && tight.stressedCashflow >= 0 && tight.stressedDscr < 1.15, 'STR-07d positive under stress but with stressed DSCR under 1.15 is "tight"');
  ok(strf.computeStrStress({ ...i, down: 1, occ: 0.4 }).stressedDscr === null && strf.computeStrStress({ ...i, down: 1, occ: 0.4 }).marginOfSafety === 'strong', 'STR-07e all cash and still positive under stress: strong, no DSCR');
  // STR-14: the price that meets the target
  const p = strf.strPriceForTarget(j);
  ok(p % 1000 === 0 && strf.computeStr({ ...j, price: p }).coc >= 6 && strf.computeStr({ ...j, price: p + 1000 }).coc < 6 && p < 420000, 'STR-14a the target price is the highest $1,000 step that still meets the 6% target (' + p + ')');
  ok(strf.strPriceForTarget({ ...j, rent: 1000 }) === null, 'STR-14b no price meets the target when revenue cannot carry the fixed costs: null');
  const money = (n) => (n < 0 ? '\u2212' : '') + '$' + Math.round(Math.abs(n)).toLocaleString('en-US');
  const ctx = { tgtCoc: 6, occPct: 51, occHighPct: 63, priceForTarget: p, price: 420000, money };
  const v = strf.strVerdictWithStress(bj, sj, ctx);
  ok(v.cls === 'pass' && v.verdict === 'Loses Money — Misses Your Target' && v.vsub === 'Cash-on-cash of \u22120.2% misses your 6% target. Cash-on-cash reaches your 6% target at about ' + money(p) + ' (est.), with every other figure as entered.'
     && !/significantly/.test(v.vsub), 'STR-14c a near miss reads "Misses Your Target", names the price that works and no longer says "negotiate price down significantly": ' + v.vsub);
  ok(strf.strVerdictWithStress({ ...bj, dscr: 0.5 }, sj, ctx).verdict === 'Loses Money — Walk Away' && strf.strVerdictWithStress({ ...bj, cashflow: 100 }, sj, ctx).verdict === 'Thin Margins — Misses Your Target', 'STR-14d a deal far from covering its debt still reads "Walk Away"');
  // A deal that is Strong at the investor's numbers but loses money under stress is not shown as Strong.
  const k = { price: 250000, rent: 57000, down: 0.2, occ: 0.65, mgmt: 0.03, pm: 0.20, tax: 5500, maint: 3000, furnish: 15000, tgtCoc: 6, interestRate: 0.0675, util: 0, hoa: 0, rehab: 0, points: 0.01, cc: 0.02 };
  const bk = strf.computeStr(k), sk = strf.computeStrStress(k), vk = strf.strVerdictWithStress(bk, sk, { ...ctx, occPct: 65, occHighPct: null, priceForTarget: strf.strPriceForTarget(k), price: 250000 });
  ok(bk.cls === 'hot' && sk.marginOfSafety === 'fails' && vk.cls === 'warm' && vk.verdict === 'Dig Deeper & Negotiate' && /but it loses money under a modest stress test \(occupancy \u22125 points, revenue \u22125%, costs \+10%, rate \+0\.5% → \u2212\$[\d,]+ a year\)/.test(vk.vsub),
     'STR-07f computeStr\'s own class is unchanged (hot); read with the stress test it is shown as "Dig Deeper": ' + vk.vsub.slice(0, 90));
  const strong = strf.strVerdictWithStress(b, s, { ...ctx, occPct: 100, priceForTarget: null });
  ok(strong.cls === 'hot' && strong.verdict === 'Strong STR Play' && / Survives a stress test \(occupancy \u22125 points, revenue \u22125%, costs \+10%, rate \+0\.5%\)\./.test(strong.vsub)
     && /^Check the occupancy first: 100% is above this market’s usual range \(up to 63%\), and every figure below depends on it\. /.test(strong.vsub), 'STR-07g a strong deal says it survives the stress test, and an occupancy above the market\'s own range is the FIRST thing said');
  ok(!/usual range/.test(strf.strVerdictWithStress(b, s, { ...ctx, occPct: 60, priceForTarget: null }).vsub) && !/usual range/.test(strf.strVerdictWithStress(b, s, { ...ctx, occPct: 100, occHighPct: null, priceForTarget: null }).vsub), 'STR-07h no call-out inside the range, or when the market range is unknown');
}
{ const rental = src('docs/src/js/rental.js'), main = src('docs/src/js/main.js');
  ok(/const stress = computeStrStress\(strIn\);/.test(rental) && /strVerdictWithStress\(base, stress, \{ tgtCoc, occPct: Math\.round\(occ \* 100\), occHighPct, priceForTarget, price, money: fmt \}\)/.test(rental)
     && /\{ label: 'Stress test', val: strP \? strP\.pendingText : mos\.label, cls: strP \? 'warn' : mos\.cls, wide: true,/.test(rental), 'STR-07i the Short-Term screen runs the stress test on every analysis and shows its grade in a full-width tile');
  ok(!/Gross rent multiplier/.test(rental) && /\{ l: 'Cash invested',\s+v: fmt\(downAmt\), tot: true \}/.test(rental) && /'Furnishing \/ setup, one-time'/.test(rental), 'STR-13 / STR-10 the gross rent multiplier row is gone; the cash invested is listed line by line');
  ok(/pmInput\.value = 20;/.test(main) && /selfManage \? 0 : blankOr\('v-pm', 20\) \/ 100/.test(rental), 'STR-11 the Short-Term starting manager fee is 20% (form and analyzer fallback agree)');
  ok(/<span class="self-manage-label" id="self-manage-label">I manage it myself<\/span>/.test(html) && (main.match(/'I manage it myself'/g) || []).length === 3 && !/Hired property manager — /.test(html + main),
     'STR-06 the manager switch has one fixed label naming what ON means, on all three rental screens');
  ok(/id="v-rehab"[^>]*placeholder="e\.g\. 5,000" data-currency/.test(html) && /id="v-points"[^>]*value="1"/.test(html) && /id="v-cc"[^>]*value="2"/.test(html) && /id="l-rehab"[^>]*data-currency/.test(html)
     && /\['v-rehab','rehab','\$0'\], \['v-points','points','n'\], \['v-cc','cc','n'\]/.test(main) && /\['l-rehab','rehab','\$0'\]/.test(main), 'RF-10 / STR-15 the new inputs are on the forms and saved with the deal');
  ok(/if \(type === 'rental' && data\.points == null && data\.cc == null\) for \(const fid of \['v-points', 'v-cc'\]\) \{ if \(reviewSetField\(fid, 0, 'n'\)\) filled\.push\(fid\); \}/.test(main), 'STR-15b a Short-Term deal saved before points / closing existed reviews at 0 / 0, so its saved result reproduces');
  ok(/'DealFit’s market estimate of booked revenue: '/.test(main) && /This box takes the 100%-occupancy figure: about /.test(main) && !/'Estimated range: \$'/.test(main), 'STR-04 the revenue hint says the market range is booked revenue and gives the 100%-occupancy equivalent');
  ok(/function foldNote\(note, full, short, detail\)/.test(main) && (main.match(/foldNote\(note, full/g) || []).length >= 3 && /class="hold-src-toggle tn-toggle"/.test(main), 'REN-01 / STR-01 tax and holding notes are one short line with the reasoning one tap away');
  ok(!/~\d/.test(html.replace(/<!--[\s\S]*?-->/g, '')) && !/~\d/.test(main.replace(/^\s*\/\/.*$/gm, '').replace(/\/\/ .*$/gm, '')), 'STR-02 no "~" before a number in visible text (the app\'s font draws it as a dot)');
  ok(!/🌙|🏠|🔄/.test(html), 'GEN-04 no emoji on the rental tabs');
}
{ // RF-10: Long-Term counts optional repairs in the cash invested, and nothing else moves.
  const i = { price: 200000, rentMo: 2300, units: 1, down: 20, vac: 8, tax: 2200, ins: 1050, hoa: 0, util: 0, maint: 5, pm: 8, capex: 5, rate: 7.25, amort: 30, points: 1, cc: 2, target: 8 };
  const a = fin.computeLtr(i), b = fin.computeLtr({ ...i, rehab: 30000 });
  ok(Math.round(a.NOI) === 18731 && Math.round(a.cashFlowYr) === 4253 && a.dscr.toFixed(2) === '1.43' && Math.round(a.cashToClose) === 45600 && Math.round(a.coc * 10) / 10 === 9.3,
     'LTR-a Aaron\'s Memphis deal is unchanged with no repairs (NOI 18,731 · cash flow 4,253 · DSCR 1.43 · cash 45,600 · 9.3%)');
  ok(b.NOI === a.NOI && b.cashFlowYr === a.cashFlowYr && b.dscr === a.dscr && b.marginOfSafety === a.marginOfSafety && Math.round(b.cashToClose) === 75600 && b.coc < a.coc && b.rehab === 30000,
     'RF-10 30,000 of repairs raises the cash invested to 75,600 and lowers cash-on-cash; income, DSCR and the stress grade do not move');
}
{ const brrr = src('docs/src/js/brrr.js'), ltr = src('docs/src/js/ltr.js');
  ok(!/arvEl\.value = Math\.round\(m\.flip\.medianArv\)/.test(brrr) && /' median value: \$' \+ Math\.round\(m\.flip\.medianArv\)\.toLocaleString\(\) \+ '\. Enter this property’s own ARV\.'/.test(brrr) && /id="b-arv-hint"/.test(html),
     'BRR-01 picking a market no longer writes its median value into the ARV box; it is shown as a hint');
  ok(/const leftCls = m\.capitalLeft <= 0\.25 \* capInvested \? 'good' : m\.capitalLeft <= 0\.5 \* capInvested \? 'warn' : 'bad';/.test(brrr) && /\{ l: 'Cash left in deal', v: fmt\(m\.capitalLeft\), tot: true, color: leftColor \}/.test(brrr)
     && /\{ label: 'Cash Left In Deal',   val: fmt\(m\.capitalLeft\),      cls: leftCls, est: true \}/.test(brrr), 'BRR-02 one colour rule for the cash left in the deal, on the tile and in the breakdown');
  ok(/\{ l: 'Rehab \+ contingency \(' \+ cont \+ '%\)',     v: fmt\(m\.rehabTotal\) \}/.test(brrr) && !/'–' \+ fmt\(/.test(brrr + ltr + src('docs/src/js/rental.js')), 'BRR-04 / GEN-08 costs that add up to a total are plain amounts; no en dash typed in front of a figure anywhere in the rental screens');
  const el = { textContent: '', innerHTML: '' };
  fmtMod.setVerdictLabel(el, 'Strong Rental — Clears Every DealFit Bar');
  ok(el.textContent === 'Strong Rental — Clears Every DealFit Bar' && el.innerHTML === '<span class="vhead">Strong Rental</span><span class="vtail">Clears Every DealFit Check</span>', 'LTR-02 / BRR-03 a two-part verdict shows a headline and a smaller line; its text is unchanged');
  const one = { textContent: '', innerHTML: '' }; fmtMod.setVerdictLabel(one, 'Strong STR Play');
  ok(one.textContent === 'Strong STR Play' && one.innerHTML === '', 'LTR-02b a one-part verdict is left as text');
  ok(/'See why this deal is strong →'/.test(ltr) && /\{ l: 'Stress test',\s+v: insP \? insP\.pendingText : mos\.label \}/.test(ltr) && /wide: true,\n\s+sub: insP \? '' : \(band === '5-8'/.test(ltr), 'LTR-01 / LTR-03 / LTR-04 plain wording, a short stress row, and a full-width fifth tile');
}
{ const rf = await import(JS + 'rapidFire.js'), view = src('docs/src/js/rapidFireView.js');
  ok(/function tagText\(tag\) \{ return tag === 'defaulted' \? 'assumed' : tag; \}/.test(view) && !/>defaulted</.test(html), 'RF-01 an untouched assumption is tagged "assumed", not "defaulted"');
  const D = Object.fromEntries(rf.RF_ASSUMPTIONS.str.map((a) => [a.key, a.def]));
  ok(D.pm === 20 && D.points === 1 && D.closing === 2, 'RF: Rapid Fire\'s Short-Term starting figures follow the analyzer (manager 20%, points 1%, closing 2%)');
  let s = rf.rfSetStrategy(rf.rfInitialState(), 'hold'); for (const [k, v] of Object.entries({ price: 200000, repLow: 30000, repHigh: 50000, rent: 2000 })) s = rf.rfSetField(s, k, v);
  const c = rf.rfCarryOver(s);
  ok(c.fields['l-rehab'] === 50000 && c.pageNote === 'From Rapid Fire: your high repair estimate ($50,000) is in Repairs / make-ready below.' && !/no repair field/.test(src('docs/src/js/rapidFire.js')),
     'RF-10 Rapid Fire carries the high repair estimate into the rental analyzers; nothing says "no repair field" any more');
}

// ── §LOC · location entry ────────────────────────────────────────────────────
{ const loc = await import(JS + 'location.js'), cp = await import(JS + 'clearpath.js'), main = src('docs/src/js/main.js');
  // The hardened address parser is untouched: a spelled-out one-word state with no ZIP still fills nothing (prefer blank over wrong).
  ok(JSON.stringify(cp.parseCityState('300 test Greenwood Ave, Memphis, Tennessee')) === '{}' && JSON.stringify(cp.parseCityState('400 Test Birch st. Indianapolis, IN')) === '{}'
     && JSON.stringify(cp.parseCityState('100 Test Lane, Charlotte, NC')) === JSON.stringify({ city: 'Charlotte', state: 'NC' }), 'LOC-a the address parser itself is unchanged (Aaron\'s two addresses still fill nothing; "…, Charlotte, NC" still fills)');
  ok(JSON.stringify(loc.addressGuess('300 test Greenwood Ave, Memphis, Tennessee')) === JSON.stringify({ city: 'Memphis', state: 'TN' }), 'LOC-01 a spelled-out state with no ZIP is OFFERED: "Is this Memphis, TN?"');
  ok(JSON.stringify(loc.addressGuess('400 Test Birch st. Indianapolis, IN')) === JSON.stringify({ city: 'Indianapolis', state: 'IN' }) && JSON.stringify(loc.addressGuess('6001 South Kings Hwy Myrtle Beach, SC 29575')) === JSON.stringify({ city: 'Myrtle Beach', state: 'SC' }),
     'LOC-05 no comma before the city: the words after the street suffix are offered as the city');
  ok([ '318 Greenwood Ave, Washington', '1234 Main St, Apt B, Washington', '55 Main St, Media, Delaware County, Pennsylvania', '12 Oak Ct, FL', 'no state here', '', '77 Birch St Indianapolis IN', '9 Elm St, Dallas' ].every((a) => loc.addressGuess(a) === null),
     'LOC-b nothing is offered without a state at the end, for a unit or county line, or with no plausible city');
  const P = ['Indianapolis', 'Fort Wayne', 'Evansville', 'Carmel', 'Fishers'];
  ok(loc.nearPlace('Indianapilis', P) === 'Indianapolis' && loc.nearPlace('Fort Wane', P) === 'Fort Wayne' && loc.nearPlace('Carmal', P) === 'Carmel', 'LOC-04 a city one or two letters off a known place is offered: "Did you mean Indianapolis?"');
  ok(loc.nearPlace('Indianapolis', P) === null && loc.nearPlace('indianapolis', P) === null && loc.nearPlace('Indy', P) === null && loc.nearPlace('Bloomington', P) === null && loc.nearPlace('Carmex', ['Carmel', 'Carmen']) === null,
     'LOC-c no offer for a correct name, a short name, an unknown city, or a name equally close to two places');
  ok(/function locSuggest\(p\)/.test(main) && /if \(!cv && !sv\) \{ const g = addressGuess\(addr\.value\);/.test(main) && /else if \(cv && sv\) \{ const n = nearPlace\(cv, placeSuggestions\(sv, knownPlaces\(\)\)\);/.test(main)
     && /city\.value = offer\.city; city\.dataset\.userEdited = '1';/.test(main), 'LOC-d the form only OFFERS (both boxes blank → from the address; both filled → a near miss); a tap writes it as the investor\'s own entry');
  ok(/'Add the ZIP and DealFit will suggest the county\.'/.test(main), 'LOC-03 with a city and state but no county or ZIP, the note says how to get a county suggestion');
  ok(['f', 'v', 'l', 'b'].every((p) => new RegExp('id="' + p + '-zip"[^>]*autocomplete="off"').test(html) && new RegExp('<select id="' + p + '-state" autocomplete="off">').test(html) && new RegExp('id="' + p + '-addr"[^>]*autocomplete="off"').test(html)),
     'LOC-06 the property\'s address, state and ZIP no longer ask the phone for the user\'s own contact address');
  ok(/el\.dataset\.reqWatch = '1';/.test(main) && /if \(m && \/\^Required\/\.test\(m\.textContent\)\) m\.textContent = '';/.test(main), 'STR-09 a "Required" mark clears as soon as the box holds a figure');
}

// ── §PIPE · pipeline cards, filters, update-in-place ─────────────────────────
{ const ds = await import(JS + 'dealStats.js'), pl = src('docs/src/js/pipeline.js'), main = src('docs/src/js/main.js');
  const brrr = ds.buildDealStats('brrr', { dscr: 1.31, capitalLeft: -12912, cashRecoveredPct: 108.4 });
  ok(brrr[1].l === 'Cash back out' && brrr[1].v === '$12,912' && brrr[1].cls === 'good' && brrr[2].l === 'Cash recovered', 'PIPE-03 cash that came back out at the refinance is named as good news, with no minus sign ("Cash back out $12,912", never "Cap Left $-12,912")');
  ok(ds.buildDealStats('brrr', { dscr: 1.1, capitalLeft: 23527, cashRecoveredPct: 61 })[1].l === 'Cash left in deal' && /\{ l: 'Cash left in deal', v: fmt\(m\.capitalLeft\)/.test(src('docs/src/js/brrr.js')), 'PIPE-09 one name for the figure on the card and in the analyzer: "Cash left in deal"');
  const ltr = ds.buildDealStats('ltr', { dscr: 1.2, coc: 6.4, cashFlowMo: -475 }), str = ds.buildDealStats('rental', { coc: -3.1, capRate: 5.2, cashflow: -46780 });
  ok(ltr.map((s) => s.l).join('|') === 'DSCR|Cash-on-cash|Cash flow/mo' && str.map((s) => s.l).join('|') === 'Cash-on-cash|Cap rate|Cash flow/yr', 'PIPE-06 rental cards spell their figures out (no "CoC", no "Cap")');
  ok(ltr[2].v === '\u2212$475' && str[2].v === '\u2212$46,780' && str[0].v === '\u22123.1%', 'PIPE-02 negative money on a card is "\u2212$475", never "$-475"');
  ok(ds.freshDealStats('brrr', { capitalLeft: -12912, cashRecoveredPct: 108.4, dscr: 1.31 })[1].v === '$12,912' && ds.freshDealStats('ltr', { coc: 5 }) === null && ds.freshDealStats('flip', null) === null,
     'PIPE-02b a card re-reads its figures from the saved analysis, so a deal saved before the formatter fix prints correctly; a record without the figures falls back to its stored text');
  ok(/const cardStats  = insP \? pendingDealStats\(d\) : \(freshDealStats\(d\.type, data\) \|\| d\.stats\);/.test(pl), 'PIPE-02c the card uses the fresh figures and keeps the pend overlay first');
  ok(["filterPipeline('all',this)\">All<", "filterPipeline('flip',this)\">Flip<", "filterPipeline('rental',this)\">Short-term<", "filterPipeline('ltr',this)\">Long-term<", "filterPipeline('brrr',this)\">BRRRR<", "filterPipeline('hot',this)\">Strong only<"].every((t) => html.includes(t))
     && /\['flip', 'rental', 'ltr', 'brrr'\]\.includes\(pipelineFilter\)\) deals = deals\.filter\(d => d\.type === pipelineFilter\)/.test(pl) && /No saved deals match this filter/.test(pl),
     'PIPE-01 one filter per deal type (Flip, Short-term, Long-term, BRRRR) plus All and Strong only; an empty filter says so instead of "No deals saved yet"');
  ok(/#page-pipeline>\.header\+div,#page-guide>\.header\+div\{padding-left:0!important;padding-right:0!important\}/.test(css), 'PIPE-05 Pipeline and Field Guide use the same page margin as the calculators');
  ok(/\.save-row input\[type=text\]\{flex:1 1 100%\}/.test(css) && /\.save-row \.btn-save\{flex:1 1 100%\}/.test(css), 'PIPE-07 the deal name has its own full line; the Save button sits beneath it');
  ok(/export function savedDealFor\(type\)/.test(pl) && /if \(!addr \|\| addr !== String\(\(prev\.data && prev\.data\.addr\) \|\| ''\)\.trim\(\)\) return null;/.test(pl) && /if \(!name \|\| name !== prev\.name\) return null;/.test(pl)
     && /: \(!resume \? savedDealFor\(type\) : null\);/.test(pl) && /function relabelSaveButtons\(\)/.test(main),
     'PIPE-08 a second Save from the same form (same property, same name) updates the deal just saved instead of duplicating it; a new name or address saves a new deal');
}

// ── §WS · wholesaler sharing (owner ruling 2026-12-21) ───────────────────────
{ const ws = await import(JS + 'wholesale.js'), sv = await import(JS + 'sharedView.js'), sh = await import(JS + 'share.js');
  const FIELDS = ['name', 'type', 'verdict', 'cls', 'date', 'updated', 'marketLabel', 'stats', 'data'];   // migration 0014 get_shared_deal, exactly
  const mig = src('supabase/migrations/0014_deal_share_links.sql');
  ok(FIELDS.every((k) => new RegExp("'" + k + "',\\s+v_deal->'" + k + "'").test(mig)) && (mig.match(/v_deal->'/g) || []).length === FIELDS.length && !/v_deal->'priv'|v_deal->'notes'/.test(mig),
     'WS-0 the share link returns exactly nine fields of the saved deal; `priv` and `notes` are not among them (the design depends on this)');
  const own = { id: 7, name: '412 Test Oak St — Charlotte NC', type: 'flip', verdict: 'Strong Flip Play', cls: 'hot', notes: 'Seller: J. Doe, 412 Test Oak St', date: 'Dec 21, 2026', marketLabel: 'Charlotte, NC',
    stats: [], data: { type: 'flip', addr: '412 Test Oak St, Charlotte, NC 28205', city: 'Charlotte', state: 'NC', zip: '28205', ask: 185000, arv: 340000, rep: 60000, profit: 68170, roi: 26.5, ltv: 54.4, target: 38000, hold: 5, cc1: 2, cc2: 6, carry: 546, loan: 0, self: false, maxOffer: 178000, totalIn: 251430, sellCost: 20400 } };
  ok(ws.toStored(own) === own && ws.toOwner(own) === own && !ws.isAddressHidden(own), 'WS-1 a deal that is not hidden passes through storage untouched (the very same object)');
  const hid = ws.setContractPrice(ws.hideAddress(own), 175000), stored = ws.toStored(hid);
  const link = JSON.stringify(Object.fromEntries(FIELDS.map((k) => [k, stored[k]])));
  ok(stored.name === 'Fix & Flip · Charlotte, NC' && stored.data.addr === '' && stored.data.zip === '' && stored.data.ws === true && stored.priv.addr === own.data.addr && stored.priv.name === own.name,
     'WS-2 hidden: stored with a neutral name and no address or ZIP in the analysis; the real name and address sit in the private part');
  ok(!/oak/i.test(link) && !/28205/.test(link) && !/175000/.test(link) && !/priv/.test(link) && !/J\. Doe/.test(link) && /"city":"Charlotte"/.test(link) && /"ask":185000/.test(link),
     'WS-3 what a link holder can receive has no street, no ZIP, no contract price and no notes; it still has the city and every number');
  const back = ws.toOwner(stored);
  ok(back.name === own.name && back.data.addr === own.data.addr && back.data.zip === '28205' && back.data.ws === undefined && JSON.stringify(ws.toStored(back)) === JSON.stringify(stored) && ws.toStored(stored) === stored,
     'WS-4 the owner reads the deal back with the real name and address; saving it again stores the same hidden form (round trip)');
  const fee = ws.wholesaleFee(back);
  ok(fee.buyer === 185000 && fee.contract === 175000 && fee.fee === 10000 && ws.wholesaleFee(own) === null, 'WS-5 the fee is the buyer\'s price (the analysis) less the private contract price');
  const shown = ws.revealAddress(back);
  ok(!ws.isAddressHidden(shown) && ws.toStored(shown) === shown && shown.name === own.name && shown.data.addr === own.data.addr && shown.priv.contract === 175000 && shown.priv.addr === undefined,
     'WS-6 one action reveals it: the deal is stored like any other again (address on the link), the private contract price stays private');
  // An out-of-date copy of the app on another device typed the address back into the stored form: it is hidden again on the next save.
  const stale = { ...stored, data: { ...stored.data, addr: '412 Test Oak St, Charlotte, NC 28205' } }, fixed = ws.toStored(stale);
  ok(fixed.data.addr === '' && fixed.priv.addr === own.data.addr && fixed.priv.name === own.name && fixed.name === 'Fix & Flip · Charlotte, NC', 'WS-7 an address typed back into a hidden deal is hidden again on save, and the real name on record is kept');
  ok(ws.neutralDealName({ type: 'brrr', data: { city: 'Memphis', state: 'tn' } }) === 'BRRRR · Memphis, TN' && ws.neutralDealName({ type: 'ltr', data: {} }) === 'Long-term rental opportunity', 'WS-8 the neutral name is the deal type and the city, or "… opportunity" when there is no city');
  const st = src('docs/src/js/storage.js'), shs = src('docs/src/js/share.js'), pl = src('docs/src/js/pipeline.js');
  ok(/export function getDeals\(\) \{ return _cache\.map\(toOwner\); \}/.test(st) && /snapshot = guarded\.map\(toStored\);/.test(st),
     'WS-9 storage applies the rule on EVERY write and read (one place for every save path)');
  // 3.5.1 re-pin: a deal handled through the wholesaler sheet but shown with its address also shares without the owner's notes.
  ok(/const deal = isAddressHidden\(own\) \? \{ \.\.\.toStored\(own\), notes: '' \} : \(wsDeal \? \{ \.\.\.own, notes: '' \} : own\);/.test(shs) && /const wsDeal = !!\(own\.priv && \(own\.priv\.contract > 0 \|\| own\.priv\.shown === true\)\);/.test(shs), 'WS-10 everything a share sends is built from the buyer-facing form, without the owner\'s notes');
  const msg = sh.buildShareMessage(stored, 'https://x/shared.html?d=1'), sum = sh.buildDealSummaryText({ ...stored, notes: '' });
  ok(!/oak/i.test(msg) && /Fix & Flip · Charlotte, NC/.test(msg) && !/oak/i.test(sum) && !/📍/.test(sum), 'WS-11 the text message and the copied summary carry the neutral name and no address');
  const page = sv.buildSharedDealHTML(JSON.parse(link).name ? JSON.parse(link) : {});
  ok(!/oak/i.test(page) && /The sender has not shared the street address yet/.test(page) && /Price to you/.test(page) && !/Asking price/.test(page) && /\$68,170/.test(page) && /26\.5%/.test(page),
     'WS-12 the buyer\'s page: no address, one line saying so, "Price to you", and the likely profit in dollars and percent');
  const open = sv.buildSharedDealHTML(Object.fromEntries(FIELDS.map((k) => [k, shown[k]])));
  ok(/412 Test Oak St, Charlotte, NC 28205/.test(open) && !/has not shared the street address/.test(open) && /Asking price/.test(open), 'WS-13 after the reveal the same link shows the address');
  // 3.5.1 re-pin: the Pro test reads `!pro` since the card gained its "Share as a wholesaler" button (same rule: a member who is
  // not on Pro sees nothing unless the deal is already hidden, and then only the Reveal button).
  ok(/if \(!hidden && !pro\) \{\n    return '';/.test(pl) && !/Hide the address on your shared link · Pro/.test(pl) && /if \(getActiveTier\(\) !== 'pro'\) \{ window\.openUpgrade/.test(pl) && /btn\.dataset\.armed !== '1'/.test(pl) && /Wholesaler sharing: send the numbers first, reveal the address when you choose/.test(html),
     'WS-14 hiding is a Pro feature (a hidden deal can always be revealed, on any plan); revealing takes two taps; the Pro plan names the feature');
}

// ── §SHARE · the read-only page ──────────────────────────────────────────────
{ const sv = await import(JS + 'sharedView.js');
  const brrr = sv.buildSharedDealHTML({ name: 'B', type: 'brrr', verdict: 'Strong BRRRR', cls: 'hot', date: 'Nov 17, 2026', stats: [{ l: 'Cap Left', v: '$-12,912' }],
    data: { price: 120000, rehabTotal: 33000, arv: 220000, allInCost: 153000, refiLoan: 165000, cashOut: 165000, capitalLeft: -12912, cashRecoveredPct: 108.4, dscr: 1.31, cashFlowMo: 412, rent: 1850, ins: 1400, insStatus: 'entered', tax: 1900, taxStatus: 'entered' } });
  ok(/Cash back out/.test(brrr) && /\$12,912/.test(brrr) && !/\$-12,912/.test(brrr) && !/Cap Left/.test(brrr) && /After Repair Value \(ARV\)/.test(brrr) && /Rehab incl\. contingency/.test(brrr) && /Monthly rent/.test(brrr) && /Cash out at refinance/.test(brrr)
     && (brrr.match(/DSCR/g) || []).length === 1, 'SHARE-02 a shared BRRRR shows its own inputs and results (ARV, rehab, rent, refinance), fresh figure names, and DSCR once, not twice');
  const str = sv.buildSharedDealHTML({ name: 'S', type: 'rental', verdict: 'Thin', cls: 'warm', date: 'Dec 21, 2026', stats: [], data: { price: 400000, rent: 60000, occ: 60, down: 25, coc: 4.2, capRate: 5.1, cashflow: 4100, noi: 20400, debt: 16300, downAmt: 118000, stressedCashflow: -2200, tax: 3000, taxStatus: 'entered', ins: 2000, insStatus: 'entered' } });
  ok(/Gross rent at full occupancy/.test(str) && /Occupancy used/.test(str) && /Stress-test cash flow \(est\.\)/.test(str) && /\u2212\$2,200\/yr/.test(str), 'SHARE-02b a shared short-term rental shows rent, occupancy and the stress test');
}

// ── §GUIDE / §ACCT / §RF / §GEN · smaller items ──────────────────────────────
{ const main = src('docs/src/js/main.js'), pl = src('docs/src/js/pipeline.js'), rf = src('docs/src/js/rapidFire.js'), rfv = src('docs/src/js/rapidFireView.js');
  ok(/The calculator's quick rule stays at 70% \(75% if you do the work yourself\)\./.test(main) && /The calculator works out your own property's holding cost and shows loan cost on its own line, so the two will differ\./.test(main),
     'GUIDE-02 / GUIDE-03 the Guide\'s market ranges say how they relate to the calculator\'s own figures');
  ok(/\$\{flip\.repairLow\}–\$\{flip\.repairHigh\}\/sqft/.test(main) && /The 70% rule \(also called MAO, maximum allowable offer\)/.test(html), 'GUIDE-06 the Guide writes the unit one way and leads with the calculator\'s name for the rule');
  ok(/<nav class="guide-jump" aria-label="Guide sections">/.test(html) && ['g-arv', 'g-repairs', 'g-formulas', 'g-intel', 'g-lending', 'g-risk'].every((id) => html.includes('<h3 id="' + id + '">') && html.includes("getElementById('" + id + "').scrollIntoView")),
     'GUIDE-05 six jump links at the top of the Guide, each to a section that exists');
  ok(/#page-guide \.guide-section>p\{font-size:12px/.test(css), 'GUIDE-04 the Guide\'s intro paragraphs use the Guide\'s small body size');
  ok(/<p class="app-version" id="app-version"/.test(html) && /fetch\('version\.json', \{ cache: 'no-store' \}\)/.test(main) && /el\.textContent = 'DealFit ' \+ v\.version/.test(main), 'GEN-01 the running version is printed at the foot of the Guide, from version.json');
  ok(/const text = label \? 'Your selected region: ' \+ label : 'Your selected market region';/.test(main) && /first\.textContent !== text\) first\.textContent = text;/.test(main), 'GEN-05 "Market for this deal" names the selected region (text only; the option\'s value stays empty)');
  ok(/<span class="signin-junk">Not there in a minute\? Check your junk or spam folder\.<\/span>/.test(html), 'ACCT-01 the code step says to check junk or spam');
  ok(/#account-email\{text-transform:none;letter-spacing:0;overflow-wrap:anywhere\}/.test(css) && !/<strong id="account-email"><\/strong> · /.test(html), 'ACCT-04 the signed-in email is in normal case and wraps; no stray dot before Sign out');
  ok(/for="redeem-code-input">Have a promo code\?<\/label>/.test(html), 'ACCT-05 the redeem box says "promo code"');
  ok(/fr\.style\.display = isSignedIn\(\) \? '' : 'none';/.test(pl), 'ACCT-09 no filter buttons above a locked pipeline');
  ok(/if \(_deps\.afterOpen\) \{ try \{ _deps\.afterOpen\(c\.type\); \}/.test(rfv) && /afterOpen: \(type\) => \{ if \(type === 'flip' && typeof uwShow === 'function'\) \{ uwShow\(6\);/.test(main), 'RF-07 Rapid Fire opens Fix & Flip on its last input step, not step 1');
  ok(/\.rf-fin input\{width:20px;height:20px;accent-color:var\(--accent\)/.test(css), 'RF-05 both Rapid Fire checkboxes are the app\'s green');
  ok(/if this has two or more rental units, Tennessee taxes it as commercial property: about 60% more/.test(rf), 'RF-12 the Tennessee caveat reads as a condition');
  // The compliance sentence on the plans sheet is NOT changed by this build (ACCT-02 is an owner decision).
  ok(/Request financing on any DealFit plan\./.test(main), 'ACCT-02 (re-pinned 3.5.8, Aaron 2026-12-22) the plans sentence is the adopted one');
}

// ── §BRR-06 · the funding request carries both loans ─────────────────────────
{ const fu = await import(JS + 'funding.js'), cp = src('docs/src/js/clearpath.js');
  const url = fu.buildCpcUrl({ pp: 120000, rehab: 33000, arv: 220000, loan: 165000, purpose: 'brrr', exit: 'brrr', acqLoan: 120000, acqRate: 10, acqPoints: 2 });
  const q = new URL(url).searchParams;
  ok(q.get('loan') === '165000' && q.get('acqLoan') === '120000' && q.get('acqRate') === '10' && q.get('acqPoints') === '2' && q.get('purpose') === 'brrr',
     'BRR-06a a BRRRR request carries the purchase loan (amount, rate, points) beside the refinance; `loan` is still the refinance');
  const none = new URL(fu.buildCpcUrl({ pp: 120000, rehab: 33000, arv: 220000, loan: 165000, purpose: 'brrr', exit: 'brrr' })).searchParams;
  ok(!none.has('acqLoan') && !none.has('acqRate') && !none.has('acqPoints'), 'BRR-06b an all-cash purchase sends none of the three keys (the link is the 3.4.2 link)');
  ok(/\.\.\.\(r\.acqLoan > 0 \? \{ acqLoan: Math\.round\(r\.acqLoan\), acqRate: r\.acqRate, acqPoints: r\.acqPoints \} : \{\}\),/.test(cp) && (cp.match(/acqLoan: Math\.round/g) || []).length === 1,
     'BRR-06c only the BRRRR branch adds them, and only when a purchase loan was entered');
}

// ── §REVIEW · fixes from the pre-release reviews (2026-12-21) ────────────────
{ const strf = await import(JS + 'strFinance.js'), loc = await import(JS + 'location.js'), rental = src('docs/src/js/rental.js'), brrr = src('docs/src/js/brrr.js');
  // Long-Term guidance must use the repairs the analysis used (it said "Strong Rental" where the analyzer said "Dig Deeper").
  const deal = { price: 90000, rent: 1100, units: 1, down: 25, vac: 5, tax: 1500, ins: 900, hoa: 0, util: 0, maint: 5, pm: 0, capex: 5, rate: 7.5, amort: 30, points: 1, cc: 2, target: 8, rehab: 15000 };
  const withRehab = fin.computeLtr(fin.ltrEngineInput(deal)), without = fin.computeLtr(fin.ltrEngineInput({ ...deal, rehab: 0 }));
  ok(fin.ltrEngineInput(deal).rehab === 15000 && withRehab.cashToClose - without.cashToClose === 15000 && withRehab.coc < without.coc, 'RV-1 the Long-Term guidance recomputes WITH the deal\'s repairs (cash to close +15,000, lower cash-on-cash)');
  // A typed 0 is 0; only a blank box takes the starting figure.
  ok(/const down    = blankOr\('v-down', 20\) \/ 100;/.test(rental) && /const mgmt    = blankOr\('v-mgmt', 3\) \/ 100;/.test(rental) && /const tgtCoc  = blankOr\('v-target', 6\);/.test(rental)
     && /return s === '' \|\| !Number\.isFinite\(n\) \? d : n;/.test(rental) && !/\|\| 20\) \/ 100/.test(rental), 'RV-2 short-term: a typed 0 (down payment, platform fee, manager, target) is used as 0; only a blank box takes DealFit\'s starting figure');
  // The price sentence claims only what it computes, and only when cash-on-cash misses the target.
  const met = strf.strVerdictWithStress({ cls: 'warm', verdict: 'x', vsub: 'Base.', coc: 6.4, dscr: 1.1, debt: 1, cashflow: 1 }, { marginOfSafety: 'tight', stressedCashflow: 10 }, { tgtCoc: 6, occPct: 60, occHighPct: null, priceForTarget: 250000, price: 250500, money: (n) => '$' + n });
  ok(!/reaches your/.test(met.vsub) && !/No purchase price/.test(met.vsub), 'RV-3 no "reaches your target at" sentence when cash-on-cash already meets the target');
  ok(/priceForTarget != null && coc < tgtCoc && priceForTarget < price \?/.test(rental) && /30-year loan/.test(rental) && /% of the loan\) \+ closing costs \(/.test(rental), 'RV-4 the breakdown shows the target price only on a miss, names the 30-year term, and says what points and closing are a percent of');
  ok(/m\.capitalLeft < 0 \? \{ label: 'Cash Back Out', val: fmt\(-m\.capitalLeft\), cls: 'good', est: true \}/.test(brrr), 'RV-5 the BRRRR analyzer names cash that came back out, as the Pipeline card does');
  const G = (a) => JSON.stringify(loc.addressGuess(a));
  ok(G('100 Main St St Louis, MO') === '{"city":"St Louis","state":"MO"}' && G('100 Elm Ave St Paul, MN') === '{"city":"St Paul","state":"MN"}' && G('7 Elm St Terrace Park, OH') === '{"city":"Terrace Park","state":"OH"}'
     && G('1 Peachtree St NE Atlanta, GA') === '{"city":"Atlanta","state":"GA"}' && G('5 Main St, Toronto, ON, CA') === 'null', 'RV-6 the city offer handles "St" as Saint, a directional before the city, and never offers a two-letter code as a city');
  ok(loc.nearPlace('Clayton', ['Layton']) === null && loc.nearPlace('Indianapilis', ['Indianapolis']) === 'Indianapolis', 'RV-7 a correctly typed town that differs from a known one in its FIRST letter gets no "did you mean"');
}

// ── §REVIEW-2 · wholesaler and shared-page fixes from the pre-release reviews ──
{ const ws = await import(JS + 'wholesale.js'), sv = await import(JS + 'sharedView.js');
  const FIELDS = ['name', 'type', 'verdict', 'cls', 'date', 'updated', 'marketLabel', 'stats', 'data'];
  const pub = (d) => JSON.stringify(Object.fromEntries(FIELDS.map((k) => [k, d[k]])));
  // Street text typed into the City box never reaches the neutral name or the public analysis.
  const a = ws.toStored(ws.hideAddress({ id: 1, name: 'X', type: 'flip', data: { addr: '412 Maple Hollow Rd', city: '412 Maple Hollow Rd, Charlotte', state: 'NC', ask: 1 } }));
  const b = ws.toStored(ws.hideAddress({ id: 2, name: 'Y', type: 'flip', data: { addr: '', city: '412 Maple Hollow Rd', state: 'NC', ask: 1 } }));
  ok(!/maple/i.test(pub(a)) && !/maple/i.test(pub(b)) && a.name === 'Fix & Flip · NC' && b.name === 'Fix & Flip · NC', 'RV-8 a street typed into City is not in the buyer-facing name or analysis: ' + a.name + ' / ' + b.name);
  ok(ws.toOwner(a).data.city === '412 Maple Hollow Rd, Charlotte' && ws.toOwner(b).data.city === '412 Maple Hollow Rd', 'RV-9 the owner still sees what they typed in City');
  // Address equal to the city: the city is blanked in public and comes back for the owner (it used to be lost).
  const c = ws.toStored(ws.hideAddress({ id: 3, name: 'Z', type: 'flip', data: { addr: 'Myrtle Beach', city: 'Myrtle Beach', state: 'SC', ask: 1 } })), co = ws.toOwner(c);
  ok(c.data.city === '' && co.data.city === 'Myrtle Beach' && co.data.addr === 'Myrtle Beach' && JSON.stringify(ws.toStored(co)) === JSON.stringify(c), 'RV-10 whatever the hide blanks at the top level is restored for the owner, and the round trip is stable');
  const n = ws.toStored(ws.hideAddress({ id: 4, name: 'N', type: 'ltr', data: { addr: '9 Birch Lane', city: 'Memphis', state: 'TN', price: 1, more: { label: 'Lot at 9 BIRCH LANE rear', list: ['9 birch lane'] } } }));
  ok(!/birch/i.test(pub(n)) && n.name === 'Long-term rental · Memphis, TN', 'RV-11 nested text that repeats the address is blanked too');
  ok(ws.revealAddress(co).priv === undefined, 'RV-12 revealing removes every private copy (nothing left in priv when there is no contract price)');
  // Shared page: values of the saved analysis are never printed as markup.
  const evil = '<img src=x onerror=alert(1)>';
  const h1 = sv.buildSharedDealHTML({ name: 'A', type: 'ltr', verdict: 'v', cls: 'warm', date: 'd', stats: [], data: { price: 1, down: evil } });
  const h2 = sv.buildSharedDealHTML({ name: 'A', type: 'rental', verdict: 'v', cls: 'warm', date: 'd', stats: [], data: { price: 1, down: evil, occ: evil } });
  const h3 = sv.buildSharedDealHTML({ name: 'A', type: 'flip', verdict: 'v', cls: 'warm', date: 'd', stats: [], data: { ask: 1, hold: evil, cc1: evil, cc2: evil } });
  ok(![h1, h2, h3].some((h) => h.includes('<img')) && h1.includes('&lt;img'), 'RV-13 the shared page escapes down payment, occupancy, hold and cost percents');
}

// ── §REVIEW-3 · a stale tab cannot un-hide; Share waits for the save ─────────
{ const st = src('docs/src/js/storage.js'), pl = src('docs/src/js/pipeline.js'), shs = src('docs/src/js/share.js');
  ok(/async function keepServerHidden\(list, revealId\)/.test(st) && /const guarded = Date\.now\(\) - _syncedAt > FRESH_MS \? await keepServerHidden\(list, opts && opts\.revealId\) : list;/.test(st) && /const FRESH_MS = 15000;/.test(st)
     && /if \(!s \|\| d\.id === revealId \|\| isAddressHidden\(d\)\) return d;/.test(st), 'RV-14 before a save from a copy older than 15 seconds the server\'s pipeline is read, and a deal hidden there stays hidden unless this save is the owner\'s own reveal');
  // 3.5.1 re-pin: the reveal is passed in exactly two places, both the owner's own deliberate act on a deal that is hidden:
  // the card's two-tap Reveal button, and the sheet's Save after "Show it" was picked (the sheet warns first, `p.reveal`).
  ok(/'Address is now shown on your shared link', \{ revealId: id \}\);/.test(pl) && /'', p\.reveal \? \{ revealId: id \} : undefined\);/.test(pl) && (pl.match(/revealId/g) || []).length === 2
     && /reveal: hidden && !f\.hide/.test(src('docs/src/js/wholesale.js')), 'RV-15 only the Reveal button and the sheet\'s own "Show it" pass the reveal, and only for a deal that is hidden');
  ok(/if \(pipelineSaveInFlight\(\)\) \{ window\.showToast && window\.showToast\('Still saving your last change\. Tap Share again in a moment\.'/.test(shs), 'RV-16 Share waits while a change (a hide above all) is still on its way to the server');
  ok(/setTimeout\(\(\) => \{ if \(btn\.dataset\.armed === '1'\) \{ delete btn\.dataset\.armed;/.test(pl), 'RV-17 an armed Reveal button disarms itself after a few seconds');
  ok(/\.shared-card \.detail-row \.dv\{white-space:nowrap\}/.test(src('docs/shared.html')), 'RV-18 on the shared page a figure is never split from its minus sign');
}

// ── §RELEASE · the label ─────────────────────────────────────────────────────
{ const v = JSON.parse(src('docs/version.json'));
  // 3.5.9 (Aaron 2026-12-22, "Yes, publish"): the web half of the iPhone plans link, the owner preview (migration 0029, applied), the
  // store-review account's password step, and account deletion still switched off.
  // 3.5.10 (Aaron 2026-12-22, "switch deletion on when its appropriate"): account deletion switched on, with the privacy and terms text
  // and the public deletion page.
  // 3.5.11: the deletion sheet opened UNDER the account sheet (found in the owner's live test); it now closes the account sheet first.
  // 3.5.12 (Aaron 2026-12-23, "yes, give the deletion its own subject line"): the deletion code asks for its own email, and the code step can send a new one.
  // 3.5.13 (Aaron's Android test, 2026-12-23): in the Android app the bottom controls sat under the phone's button bar; the page now reads the bar height the app shell supplies.
  // 3.5.14 (Aaron's Android passes, 2026-12-23): a long market name wraps; the shared and legal pages cover the phone's bars; Sign out no longer sits over Delete account.
  // 3.5.15 (2026-12-24): Inter typeface (owner: "B, Inter"), the handoff fixes F1 F2 F4 F5 F6, the BRRRR purchase-loan note, the
  // Manage-subscription wording, and the two short-term hand-off keys Clear Path's funding form reads since 2026-12-24
  // 3.5.16 (2026-12-24, later the same day): numbers in Inter, saved input tags on Fix & Flip deals (F3), Cancel review clears and a page
  // load opens Step 1 (F7), Text message and WhatsApp in the deal share sheet (F8), and the answers to independent review round 12
  // 3.5.17 (2026-12-25): the shared link reads as an investment property (card title, wide picture, message cue without "in DealFit")
  // 3.5.18 (2026-12-25, later the same day): the link card's picture is the layout the owner chose ("Real estate deal analysis")
  // 3.5.19 (2026-12-25): the card's green line reads INVESTMENT PROPERTY
  // 3.5.20 (2026-12-25, evening): the flip law of that day. DealFit warns and the investor decides: no fixed profit floor, the 70% rule
  // and the stress test are warnings, "not a deal" means no profit at the asking price; plus the validation wording and hold note
  // 3.5.21 (2026-12-25, late): DealFit's suggested profit range takes its minimum from the investor's own target when that is lower
  // 3.5.22 (2026-12-26): the BRRRR refinance corrections of the Aspire 05 review (cash needed at refinance, no infinite return, one name, seasoning counted)
  // 3.5.23 (2026-12-26): the follow-up wave: needing cash at the refinance is Needs Review, not "not a deal"; the hand-off note, the no-cash-in case and the shared page of a waiting deal read consistently
  // 3.5.24 (2026-12-27): the first-time user test: help on for new visitors, plainer words, the assumed rent named, a Bottom Line that adds up
  // 3.5.25 (2026-12-28): Rapid Fire gives a quick answer: good, maybe or bad, and why
  // 3.5.26 (2026-12-28): the owner's free-plan walk: one answer to "which region", and no hint to add a city and state already entered
  // 3.5.27 (2026-12-31): two windows agree on the region after a plan change; a breakdown amount stays on its label's line
  ok(v.version === '3.5.27' && /^2026-12-(2\d|3[01])$/.test(v.released), 'REL-1 this build is labelled 3.5.27 with its release day: ' + v.version + ' ' + v.released);
}

// ── §358 · launch wording (Aaron 2026-12-22, adopting the launch direction: plans sentence, rate hints, "(est.)", the note on a
//    result with no funding button, and the Terms summary and hidden-address sentence) ─────────────────────────────────────────────
{
  const mn = src("docs/src/js/main.js"), cp = src("docs/src/js/clearpath.js"), terms = src("docs/terms.html");
  const LEAD = "Paid plans add local benchmarks for more of your markets. Cancel any time and keep the plan to the end of the month you paid for. Request financing on any DealFit plan.";
  ok(html.includes(">" + LEAD + "</p>") && mn.includes("\x27" + LEAD + "\x27;") && !/funding stays free/i.test(html + mn + terms),
     "358-1 the plans sentence reads \"Request financing on any DealFit plan.\" in the page and in the sign-in sheet, and the old clause is gone");
  const RATE = "Rates and costs are planning estimates. Actual lender terms may vary.";
  ok(html.split(RATE).length - 1 === 3 && html.includes("DealFit starts at 10%, modelled interest-only. " + RATE) && html.includes("DealFit starts at 6.75%. " + RATE)
     && html.includes("DealFit starts at 7.25%. " + RATE) && !/DSCR rates run about/.test(html) && /id="l-rate" class="has-sfx" value="7\.25"/.test(html),
     "358-2 the three rate hints name DealFit\x27s own starting rate and say rates are planning estimates; no hint states a market rate");
  ok(/l: \x27Points \(est\., \x27 \+ pointsPct/.test(src("docs/src/js/rental.js")) && /l: \x27Purchase loan paid off \(est\.\)\x27/.test(src("docs/src/js/brrr.js")),
     "358-3 the two calculated loan rows that lacked it carry (est.)");
  ok(/insStatus, insPlan: usingInsPlan\(\x27ltr\x27\), hoa:/.test(src("docs/src/js/ltr.js")) && /Insurance \(annual\x27 \+ \(r\.insPlan \? \x27, planning figure, est\.\x27 : \x27\x27\) \+ \x27\): \x27/.test(cp),
     "358-4 the funding summary marks a planning insurance figure as (est.), and only a planning figure");
  ok(/export const RESULT_NOTE = \x27Results reflect your assumptions\. Actual costs, financing terms and returns may differ\.\x27;/.test(cp)
     && /if \(!shouldShowFunding\(result\)\) \{\s+\/\/[^\n]*\n\s+container\.innerHTML = \x27<div class="result-note"[^\x27]*\x27 \+ RESULT_NOTE \+ \x27<\/div>\x27;\s+return;/.test(cp),
     "358-5 a result with no funding button keeps one estimate line");
  ok(/Effective Date: December 22, 2026/.test(terms) && terms.includes("<strong>In short:</strong> DealFit provides investment analysis and planning tools. Results depend on the information and assumptions used. Financing is separate from DealFit subscriptions.")
     && terms.includes("Hidden-address sharing is intended to limit the property location information displayed in a shared link. Recipients may still identify a property from other information.")
     && terms.indexOf("Hidden-address sharing") > terms.indexOf("<h2>9. Sharing and Export</h2>") && terms.indexOf("Hidden-address sharing") < terms.indexOf("<h2>10.") && !/<script/i.test(terms),
     "358-6 the Terms carry the short summary at the top and the hidden-address sentence in section 9, dated the publication day");
}

// ── §357 · the one-tap insurance planning figure (owner ruling 2026-12-22: "so a beginner can keep moving forward") ─────────────────
{
  const ip = await import(pathToFileURL(join(ROOT, 'docs/src/js/insPlan.js')).href);
  const rf = src('docs/src/js/rapidFire.js'), html = src('docs/index.html'), ltr = src('docs/src/js/ltr.js'), brrr = src('docs/src/js/brrr.js'), mn = src('docs/src/js/main.js');
  ok(ip.INS_PLAN_PCT === 1 && /key: 'ins',\s+label: 'Insurance \(per year\)',\s+unit: '\$',\s+basis: \{ pct: 1\.0, of: 'price' \}/.test(rf) && /key: 'ins',\s+label: 'Insurance \(per year\)',\s+unit: '\$',\s+basis: \{ pct: 1\.0, of: 'max' \}/.test(rf),
     '357-1 the planning figure is Rapid Fire\'s own preliminary insurance: 1% a year, of the price (Long-Term) or the higher of price and ARV (BRRRR)');
  ok(ip.insPlanFigure(['200,000']) === 2000 && ip.insPlanFigure(['150,000', '240,000']) === 2400 && ip.insPlanFigure(['', '']) === 0 && ip.insPlanFigure(['abc']) === 0 && ip.insPlanFigure(['199,950']) === 2000,
     '357-2 the figure is 1% of the largest basis, rounded to the dollar, and nothing without a price');
  const st = ip.insPlanState;
  ok(st('', undefined, 2000).mode === 'offer' && st('', undefined, 0).mode === 'none' && st('  ', '2000', 2000).mode === 'offer',
     '357-3 a blank box with a price is OFFERED the figure; DealFit never fills Insurance by itself, and a blank box with no price is offered nothing');
  ok(st('2,000', '2000', 2000).mode === 'using' && st('2,000', '2000', 2500).figure === 2500 && st('1,850', '2000', 2000).mode === 'none' && st('1,850', undefined, 2000).mode === 'none' && st('0', undefined, 2000).mode === 'none',
     '357-4 after the tap the note says it is DealFit\'s figure; any other figure in the box, an entered $0 included, is the investor\'s and is never replaced or relabelled');
  ok(st('2,000', '2000', 2000, true).mode === 'none', '357-5 a reviewed saved deal\'s insurance is the saved figure, never treated as a planning figure');
  ok(ip.insPlanNoteText('ltr', st('', undefined, 2000)) === 'No quote yet? Use $2,000 a year (est.)' && /\(est\.\): 1% of the price a year\. Replace it with your quote/.test(ip.insPlanNoteText('ltr', st('2,000', '2000', 2000)))
     && /1% of the higher of price and after-repair value a year/.test(ip.insPlanNoteText('brrr', st('2,400', '2400', 2400))) && ip.insPlanNoteText('ltr', st('1,850', undefined, 2000)) === '',
     '357-6 every wording of the figure carries "(est.)" and says where it comes from; the investor\'s own figure gets no note');
  // A small stand-in for the two fields, the note and the verdict.
  const mk = () => ({ value: '', dataset: {}, hidden: false, innerHTML: '', textContent: '', ls: {}, addEventListener(t, fn) { (this.ls[t] = this.ls[t] || []).push(fn); }, removeAttribute() {},
    insertAdjacentElement(_w, el) { els[el.id] = el; } });
  const els = { 'l-ins': mk(), 'l-price': mk(), 'l-ins-note': mk(), 'ltr-verdict': mk() };
  let runs = 0;
  const g = globalThis, keepD = g.document, keepW = g.window;
  g.document = { getElementById: (id) => els[id] || null, createElement: () => mk() }; g.window = { analyzeLtr: () => { runs++; } };
  try {
    els['l-price'].value = '200,000';
    ip.refreshInsPlan('ltr');
    const offered = /class="hold-src-toggle ins-plan-use">No quote yet\? Use \$2,000 a year \(est\.\)<\/button>/.test(els['l-ins-note'].innerHTML) && els['l-ins'].value === '';
    ip.showInsPlanOffer('ltr', true);
    const box = els['ltr-ins-plan'];
    const boxOn = !!box && box.hidden === false && /Use DealFit\u2019s planning figure: \$2,000 a year \(est\.\)/.test(box.innerHTML);
    box.ls.click[0]({ target: { closest: () => ({}) } });
    ok(offered && boxOn && els['l-ins'].value === '2,000' && els['l-ins'].dataset.planFigure === '2000' && runs === 1 && box.hidden === true && ip.usingInsPlan('ltr')
       && /DealFit\u2019s planning figure \(est\.\)/.test(els['l-ins-note'].textContent),
       '357-7 the offer sits under the box and under a Pending verdict; one tap writes the figure, re-runs the analysis and takes the offer away');
    els['l-price'].value = '250,000'; ip.refreshInsPlan('ltr');
    const follows = els['l-ins'].value === '2,500';
    els['l-ins'].value = '1,850'; ip.refreshInsPlan('ltr');
    ok(follows && els['l-ins'].dataset.planFigure === undefined && !ip.usingInsPlan('ltr') && els['l-ins-note'].textContent === '' && ip.useInsPlan('ltr') === false && els['l-ins'].value === '1,850',
       '357-8 the planning figure follows the price while it is DealFit\'s; once the investor types a figure it is theirs and a tap can never write over it');
    els['l-ins'].value = ''; els['l-ins'].dataset.planFigure = '2500'; els['l-price'].value = ''; ip.refreshInsPlan('ltr');
    ok(els['l-ins'].dataset.planFigure === undefined && els['l-ins'].value === '' && els['l-ins-note'].textContent === '' && ip.useInsPlan('ltr') === false, '357-9 a cleared form drops the figure, the note and the offer');
  } finally { g.document = keepD; g.window = keepW; }
  { // Review of f326541 (2026-12-22): a tap under the box with a result on screen re-runs it; the verdict offer follows the price.
    const mk2 = () => ({ value: '', dataset: {}, hidden: false, innerHTML: '', textContent: '', style: {}, ev: [], ls: {}, addEventListener(t, fn) { (this.ls[t] = this.ls[t] || []).push(fn); }, removeAttribute() {},
      dispatchEvent(e) { this.ev.push(e.type + ':' + e.isTrusted); }, insertAdjacentElement(_w, el) { e2[el.id] = el; } });
    const e2 = { 'b-ins': mk2(), 'b-price': mk2(), 'b-arv': mk2(), 'b-ins-note': mk2(), 'brrr-verdict': mk2(), 'brrr-results': mk2() };
    let runs2 = 0; const g2 = globalThis, kd = g2.document, kw = g2.window;
    g2.document = { getElementById: (id) => e2[id] || null, createElement: () => mk2() }; g2.window = { analyzeBrrr: () => { runs2++; } };
    try {
      e2['b-price'].value = '150,000'; e2['b-arv'].value = '240,000'; e2['brrr-results'].style.display = 'block';
      ip.showInsPlanOffer('brrr', true);
      const before = /\$2,400 a year/.test(e2['brrr-ins-plan'].innerHTML);
      e2['b-arv'].value = '300,000'; ip.refreshInsPlan('brrr');
      const follows = /\$3,000 a year \(est\.\)/.test(e2['brrr-ins-plan'].innerHTML) && e2['b-ins'].value === '';
      const tapped = ip.useInsPlan('brrr');   // the small offer under the box, no re-run asked for
      ok(before && follows && tapped && e2['b-ins'].value === '3,000' && runs2 === 1 && e2['b-ins'].ev.join() === 'input:false' && e2['brrr-ins-plan'].hidden === true,
         '357-12 the offer under the verdict follows the price; a tap under the box tells the form it changed and re-runs a result that is on screen');
      e2['b-ins'].value = ''; delete e2['b-ins'].dataset.planFigure; e2['brrr-results'].style.display = 'none'; runs2 = 0;
      ok(ip.useInsPlan('brrr') === true && runs2 === 0, '357-13 with no result on screen the tap only fills the box');
    } finally { g2.document = kd; g2.window = kw; }
  }
  ok(/id="l-ins-note" aria-live="polite"/.test(html) && /id="b-ins-note" aria-live="polite"/.test(html)
     && /showInsPlanOffer\('ltr', insStatus === INS_MISSING\);/.test(ltr) && /showInsPlanOffer\('brrr', insStatus === 'missing'\);/.test(brrr) && /usingInsPlan\('ltr'\) \? ' \(planning figure, est\.\)'/.test(ltr)
     && /try \{ initInsPlan\(\); \}/.test(mn) && /if \(typeof refreshInsPlan === 'function'\) refreshInsPlan\(type\);/.test(mn) && /refreshInsPlan\('ltr'\);/.test(ltr) && /refreshInsPlan\('brrr'\);/.test(brrr),
     '357-10 both forms carry the note line, both result screens make the offer, and the Long-Term breakdown labels the figure as a planning figure');
  const ir = src('docs/src/js/insuranceReadiness.js');
  ok(/if \(ins == null\) return INS_MISSING;/.test(ir) && /label: 'Add Insurance to Finish the Answer'/.test(ir) && !/insPlan/.test(ir),
     '357-11 a blank Insurance box is still unknown and still Pending: the readiness rules are untouched');
}

// ── §356 · the banked list, reviewed with a beginner's eye (owner, 2026-12-22: "less is more") ───────────────────────
// Most banked rows were already fixed. Four small things survived the review and are pinned here.
{ const rfv = src('docs/src/js/rapidFireView.js'), mn = src('docs/src/js/main.js'), sh = src('docs/shared.html'), css = src('docs/src/css/styles.css');
  // Re-pinned 2026-12-28 (owner: "yes, rapid fire should give a quick good/bad deal"): the one plain line became a full answer that
  // says good, maybe or bad and why. The old line could have stood under a "Needs Review", so it is gone (tests/rfanswer).
  ok(!/RF_ALL_CLEAR|No warning signs/.test(rfv) && !/rf-ok/.test(rfv + css) && /id="rf-verdict"/.test(src('docs/index.html')), '356-1 Rapid Fire: every finished screen carries an answer, so the "no warning signs" line is gone');
  ok((mn.match(/'Where do you invest\?'/g) || []).length === 4 && !/Choose Your Primary Market/.test(mn), '356-2 the first-launch sheet asks "Where do you invest?" in place of "Choose Your Primary Market"');
  ok(/<link rel="apple-touch-icon" href="icons\/icon-192\.png">/.test(sh) && /<meta name="robots" content="noindex, nofollow">/.test(sh), '356-3 the shared page has a touch icon for the phone\'s share sheet, and is still not indexed');
  const labels = [['rental.js', /'Annual debt service \(est\., ' \+ rateDisplay \+ ', 30-year loan\)'/], ['ltr.js', /'Annual debt service \(est\., ' \+ rateDisp \+ '\)'/],
    ['brrr.js', /'Purchase loan interest \+ points \(est\.\)'/], ['brrr.js', /'New loan at ' \+ refiLtvPct \+ '% of ARV \(est\.\)'/], ['brrr.js', /'Annual debt service \(est\., refinance, ' \+ refiRate \+ '\)'/],
    ['flip.js', /'Loan interest \(est\., ' \+ hold \+ ' mo @ ' \+ ratePct \+ '%\)'/], ['flip.js', /'Points \(est\., ' \+ pointsPct \+ '%\)'/]];
  ok(labels.every(([f, re]) => re.test(src('docs/src/js/' + f))), '356-4 the seven loan rows of the result breakdowns are marked (est.), like every other loan figure');
}

// ── §355 · two small corrections from the owner's phone check (2026-12-22) ───────────────────────────────────────────
{ const fl = await import(JS + 'flip.js'), fund = await import(JS + 'funding.js');
  const mn = src('docs/src/js/main.js'), fls = src('docs/src/js/flip.js'), cps = src('docs/src/js/clearpath.js');
  // (1) A visitor who opened a shared deal has no saved deal: the prefilled figures are the sender's.
  const args = { used: { hold: 5, cc1: 2, cc2: 6, carry: 700, target: 38000, rate: 10, points: 3, loan: 0, rep: 60000, self: false, financed: false },
    raw: { 'f-target': '38000', 'f-hold': '5', 'f-carry': '700', 'f-cc1': '2', 'f-cc2': '6' }, defaults: {}, userEdited: {},
    prefilled: { 'f-target': true, 'f-hold': true, 'f-carry': true, 'f-cc1': true, 'f-cc2': true }, cls: 'hot', addr: 'a', state: 'NC', ptype: 'SFR' };
  const mine = fl.flipFirstLookModel(args), theirs = fl.flipFirstLookModel({ ...args, shared: true });
  ok(mine.items.filter((i) => i.src === 'saved').every((i) => i.source === 'From your saved deal') && /come from your saved deal/.test(mine.lead)
     && theirs.items.filter((i) => i.src === 'saved').length === 5 && theirs.items.filter((i) => i.src === 'saved').every((i) => i.source === 'From the shared deal')
     && /come from the shared deal — confirm they still apply\./.test(theirs.lead) && !/your saved deal/.test(theirs.lead + JSON.stringify(theirs.items)),
     '355-1 Fix & Flip quick read: a value prefilled from a shared link reads "From the shared deal"; a saved-deal review still reads "From your saved deal"');
  ok(/fromSaved = 'From ' \+ \(sb && sb\.dataset && sb\.dataset\.shared \? 'the shared deal' : 'your saved deal'\);/.test(mn) && (mn.match(/fromSaved \+ '/g) || []).length === 4 && !/'From your saved deal/.test(mn.slice(mn.indexOf('function refreshRentalTax(type) {'), mn.indexOf('function refreshRentalTax(type) {') + 6000))
     && /shared: \(\(\) => \{ const b = document\.getElementById\('flip-review-banner'\); return !!\(b && b\.dataset && b\.dataset\.shared\); \}\)\(\)/.test(fls),
     '355-2 the rental taxes and holding notes say the same, read from the form\'s own "Shared with you" mark');
  ok(/releaseReviewProtection\(t\); \}\n  \/\/ 3\.5\.5[^\n]*\n  if \(shared\) \{ const sb = document\.getElementById\(type \+ '-review-banner'\); if \(sb && sb\.dataset\) sb\.dataset\.shared = '1'; \}/.test(mn),
     '355-2b the mark is set before the prefill writes those notes (found on a phone-size run: the long-term taxes note was written first)');
  // (2) Square footage rides on the Fix & Flip funding link (the Clear Path form reads `sqft` since 2026-12-22).
  const url = fund.buildCpcUrl({ pp: 185000, rehab: 60000, arv: 340000, sqft: 1400, purpose: 'flip', exit: 'sale' });
  ok(/[?&]sqft=1400(&|#)/.test(url) && !/sqft/.test(fund.buildCpcUrl({ pp: 185000, purpose: 'flip' })) && !/tier|plan=/.test(url), '355-3 the funding link carries sqft only when it is given (and still no plan)');
  ok(/sqft:    Number\.isFinite\(\+r\.sqft\) && \+r\.sqft >= 1 \? Math\.round\(\+r\.sqft\) : undefined,/.test(cps) && (cps.match(/\bsqft:/g) || []).length === 1, '355-4 only Fix & Flip sends it, as a positive whole number, and never as 0');
  // The rule itself, lifted from the hand-off builder's own line and run (the builder is not exported).
  { const m = cps.match(/sqft:    (Number\.isFinite\(\+r\.sqft\) && \+r\.sqft >= 1 \? Math\.round\(\+r\.sqft\) : undefined),/), rule = m ? new Function('r', 'return ' + m[1]) : () => 'missing';
    ok(rule({ sqft: 1400.4 }) === 1400 && rule({ sqft: 0 }) === undefined && rule({ sqft: 'abc' }) === undefined && rule({}) === undefined && rule({ sqft: -5 }) === undefined && rule({ sqft: '1,400' }) === undefined,
       '355-5 a flip hands off 1400 for 1,400.4 sq ft and nothing for 0, a negative, text or a blank'); }
}

// ── §BL2 · the bottom line on the analyzer result screens (owner, 2026-12-22: "Yes, add it") ─────────────────────────
{ const bl = await import(JS + 'bottomLine.js');
  for (const [file, type, v] of [['flip.js', 'flip', 'lastFlipResult'], ['rental.js', 'rental', 'lastRentalResult'], ['ltr.js', 'ltr', 'lastLtrResult'], ['brrr.js', 'brrr', 'lastBrrrResult']]) {
    const s = src('docs/src/js/' + file);
    ok(new RegExp("  \\};\\n  showBottomLine\\('" + type + "', " + v + "\\);").test(s) && (s.match(/showBottomLine\(/g) || []).length === 1 && /import \{ showBottomLine(?:, showAssumed)? \} from '\.\/bottomLine\.js';/.test(s),
       'BL2-1 ' + type + ': the block is drawn once, straight after the result is recorded, from that same record');
  }
  // A tiny stand-in page: the tiles element, and a document that can make one more element after it.
  const made = []; const tiles = { insertAdjacentElement: (where, el) => { made.push([where, el]); } };
  const saveDoc = globalThis.document;
  const boxes = {};
  globalThis.document = { getElementById: (id) => (id === 'ltr-metrics' ? tiles : boxes[id] || null), createElement: () => { const el = { innerHTML: '' }; return el; } };
  try {
    bl.showBottomLine('ltr', { price: 200000, loan: 160000, cashToClose: 45600, EGI: 24000, cashFlowYr: 3600, debtYr: 12000, cashFlowMo: 300, tax: 2400, ins: 1500 });
    ok(made.length === 1 && made[0][0] === 'afterend' && made[0][1].id === 'ltr-bottom-line' && /Bottom line/.test(made[0][1].innerHTML) && /\$1,700/.test(made[0][1].innerHTML), 'BL2-2 on first use the block is placed right after the headline tiles and filled in');
    boxes['ltr-bottom-line'] = made[0][1];
    bl.showBottomLine('ltr', { price: 250000, loan: 200000 });
    ok(made.length === 1 && /\$200,000/.test(boxes['ltr-bottom-line'].innerHTML) && !/\$1,700/.test(boxes['ltr-bottom-line'].innerHTML), 'BL2-3 a new analysis rewrites the same block (never a second one)');
    bl.showBottomLine('flip', { ask: 1, profit: 1 });   // no tiles element for this type on the stand-in page
    globalThis.document = { getElementById: () => { throw new Error('boom'); } };
    bl.showBottomLine('ltr', {});
    ok(made.length === 1, 'BL2-4 a page without the tiles, or one that fails, is left alone: the result screen never breaks because of the block');
  } finally { globalThis.document = saveDoc; }
  ok(bl.bottomLinePending('ltr', { price: 1, tax: 2400, ins: 1500 }) === false && bl.bottomLinePending('ltr', { price: 1, taxStatus: 'missing', insStatus: 'missing' }) === true && bl.bottomLinePending('flip', { ask: 1 }) === false,
     'BL2-5 "Pending" follows the same taxes / insurance rule the result and the card use');
}

// ── §WS4 · who pays for the repairs (owner ruling 2026-12-22) ────────────────────────────────────────────────────────
// "if the wholesaler plans to repair it then it would count against the wholesaler. if the next buyer will be repairing to fix
// and flip it, then it would not count against the wholesaler ... its typically not the wholesaler that does the repairs."
{ const ws = await import(JS + 'wholesale.js'), pl = src('docs/src/js/pipeline.js');
  const FIELDS = ['name', 'type', 'verdict', 'cls', 'date', 'updated', 'marketLabel', 'stats', 'data'];
  const flip = { id: 5, name: 'F', type: 'flip', data: { addr: '412 Test Oak St', city: 'Charlotte', state: 'NC', ask: 200000, rep: 100000 } };
  ok(ws.repairsOf(flip) === 100000 && ws.repairsOf({ type: 'ltr', data: { rehab: 12000 } }) === 12000 && ws.repairsOf({ type: 'rental', data: {} }) === 0 && ws.repairsOf({ type: 'brrr', data: { rehab: 30000, rehabTotal: 33000 } }) === 33000,
     'WS4-1 the repairs are the deal\'s own repair budget, whatever the strategy calls it');
  const off = ws.sheetPending(flip, { hide: true, buyer: 200000, contract: 200000 });
  ok(off.profit === 0 && off.repairs === 0 && off.ownRepairs === false, 'WS4-2 by default the repairs are the buyer\'s cost: $200,000 to the buyer on a $200,000 contract is a profit of $0, whatever the rehab');
  const on = ws.sheetPending(flip, { hide: true, buyer: 200000, contract: 200000, ownRepairs: true });
  ok(ws.sheetPending(flip, { hide: true, buyer: 200000, contract: 200000, contractAuto: true, ownRepairs: true }).contract === 200000 && ws.sheetPending(flip, { hide: true, buyer: 200000, contract: 200000, contractAuto: true }).contract === 0,
     'WS4-3b ticking the box saves the starting contract figure with it, so the card shows the same profit as the sheet');
  ok(on.profit === -100000 && on.repairs === 100000 && on.spread === 0 && on.save === true, 'WS4-3 when the member is paying for them, the repairs come out of the profit: the same deal reads -$100,000');
  const saved = ws.applyWholesaleChoice(flip, { hide: true, contract: 200000, ownRepairs: true }), fee = ws.wholesaleFee(saved);
  const link = JSON.stringify(Object.fromEntries(FIELDS.map((k) => [k, ws.toStored(saved)[k]])));
  ok(saved.priv.ownRepairs === true && fee.fee === -100000 && fee.repairs === 100000 && !/ownRepairs|priv/.test(link) && ws.sheetPending(saved, { hide: true, buyer: 200000, contract: 200000, ownRepairs: true }).save === false,
     'WS4-4 the choice is saved with the private part of the deal (never on a link) and the card\'s profit line uses it');
  const back = ws.applyWholesaleChoice(saved, { hide: true, contract: 200000, ownRepairs: false }), kept = ws.applyWholesaleChoice(saved, { hide: false, contract: 200000 });
  ok(back.priv.ownRepairs === undefined && ws.wholesaleFee(back).fee === 0 && kept.priv.ownRepairs === true, 'WS4-5 unticking it puts the repairs back with the buyer; the card\'s own Reveal leaves the choice as it is');
  const none = { id: 6, type: 'ltr', data: { price: 200000 }, priv: { ownRepairs: true, contract: 180000 } };
  ok(ws.ownsRepairs(none) === false && ws.wholesaleFee(none).fee === 20000, 'WS4-6 a deal with no repair budget has nothing to count');
  ok(/\$\{repairsOf\(d\) > 0 \? `<label class="ws-check" for="ws-own-repairs"><input type="checkbox" id="ws-own-repairs"\$\{ownsRepairs\(d\) \? ' checked' : ''\} onchange="wsRecalc\(\)"><span>I am paying for the repairs \(\$\{fmt\(repairsOf\(d\)\)\}\)<\/span><\/label>` : ''\}/.test(pl)
     && /The link still shows the repairs as the buyer’s cost\./.test(pl) && /contract: p\.contract, ownRepairs: p\.ownRepairs \}\)/.test(pl), 'WS4-7 the sheet asks with one tick box, shown only when the deal has repairs, and says the link still shows them as the buyer\'s cost');
}

// ── §BL · the bottom line (owner phone check of 3.5.1, 2026-12-22) ───────────────────────────────────────────────────
// "there needs to be an easy to understand bottom line. total funding requested, total cash to close, monthly cost ...
// what this will cost me and what my profit range would look like."
{ const bl = await import(JS + 'bottomLine.js'), sv = await import(JS + 'sharedView.js'), { fmt } = await import(JS + 'format.js');
  const row = (rows, re) => rows.find((r) => re.test(r.l)) || {};
  const ltr = bl.bottomLine('ltr', { price: 200000, loan: 160000, cashToClose: 45600, EGI: 24000, cashFlowYr: 3600, debtYr: 12000, cashFlowMo: 300 });
  ok(ltr.length === 4 && row(ltr, /^Loan needed/).v === '$160,000' && row(ltr, /^Cash to close/).v === '$45,600' && row(ltr, /^Monthly cost/).v === '$1,700' && /loan payment \$1,000 \+ taxes, insurance, upkeep and reserves \$700/.test(row(ltr, /^Monthly cost/).sub)
     && row(ltr, /^Left over each month/).v === '$300' && /\$3,600 a year/.test(row(ltr, /^Left over/).sub), 'BL-1 long-term: loan, cash to close, monthly cost (rent collected less what is left) split into loan payment and the rest, and what is left');
  const str = bl.bottomLine('rental', { price: 400000, down: 25, loan: 300000, downAmt: 120000, furnish: 15000, rent: 80000, occ: 50, noi: 28000, debt: 24000, cashflow: 4000, stressedCashflow: -2000 });
  ok(row(str, /^Loan needed/).v === '$300,000' && row(str, /^Cash you need/).v === '$120,000' && /furnishing/.test(row(str, /^Cash you need/).sub) && row(str, /^Monthly cost/).v === '$3,000' && /loan payment \$2,000 \+ .* \$1,000/.test(row(str, /^Monthly cost/).sub)
     && row(str, /^Left over each year/).v === '$4,000' && row(str, /^Left over/).sub === 'about $333 a month; ' + fmt(-2000) + ' a year if things go worse', 'BL-2 short-term: the same four answers, with the stress-test figure as the low end of the range');
  const flip = bl.bottomLine('flip', { ask: 100000, profit: 30000, loan: 80000, cashIn: 50000, carry: 500, hold: 4, loanInt: 2000, stressedProfit: 12000 });
  ok(row(flip, /^Loan needed/).v === '$80,000' && row(flip, /^Cash you need/).v === '$50,000' && row(flip, /^Monthly cost while you hold it/).v === '$1,000' && /holding costs \$500 \+ loan interest \$500, for 4 months/.test(row(flip, /^Monthly cost/).sub)
     && row(flip, /^Profit when it sells/).v === '$30,000' && row(flip, /^Profit/).sub === '$12,000 if things go worse' && row(bl.bottomLine('flip', { ask: 1, profit: 1, loan: 0 }), /^Loan needed/).v === 'None, all cash',
     'BL-3 fix and flip: loan, cash, monthly cost while it is held (holding plus interest), and the profit with its stress-test low end');
  const brrr = bl.bottomLine('brrr', { price: 120000, acqLoan: 0, cashInvested: 160000, refiLoan: 150000, capitalLeft: -5000, refiDebtYr: 12000, cashFlowMo: 200 });
  ok(brrr.length === 5 && row(brrr, /^Loan to buy and repair/).v === 'None, all cash' && row(brrr, /^Cash you need before the refinance/).v === '$160,000' && row(brrr, /^Refinance loan/).v === '$150,000' && /\$5,000 comes back to you/.test(row(brrr, /^Refinance loan/).sub)
     && row(brrr, /^Loan payment after the refinance/).v === '$1,000 a month' && row(brrr, /^Left over each month/).v === '$200', 'BL-4 BRRRR: both loans, the cash before the refinance, the payment after it and what is left');
  // Review of 6f24b30 (2026-12-22): a short-term record saved before 3.5.2 kept 0 for a Down payment or Occupancy box left
  // blank, though the analysis ran at 20% and 65%. The bottom line never guesses the loan from such a record, and uses the
  // analysis's own occupancy rule; from 3.5.2 the record keeps the figures the analysis used, and the loan.
  const old = bl.bottomLine('rental', { price: 400000, down: 0, downAmt: 95000, rent: 80000, occ: 0, noi: 32000, debt: 25000, cashflow: 7000 });
  ok(!old.some((r) => /^Loan needed/.test(r.l)) && row(old, /^Monthly cost/).v === '$3,750' && row(bl.bottomLine('rental', { price: 400000, down: 20 }), /^Loan needed/).v === '$320,000',
     'BL-2b an older short-term record with a blank down payment shows no guessed loan, and a blank occupancy is read as the 65% the analysis used');
  { const rs = src('docs/src/js/rental.js');
    ok(/down:         blankOr\('v-down', 20\),/.test(rs) && /occ:          \+document\.getElementById\('v-occ'\)\.value \|\| 65,/.test(rs) && /loan:         price - price \* down,/.test(rs), 'BL-2c a short-term deal is saved with the down payment, occupancy and loan its analysis used'); }
  ok(/the full price and closing costs/.test(row(bl.bottomLine('ltr', { price: 100000, loan: 0, cashToClose: 102000, EGI: 12000, cashFlowYr: 6000, debtYr: 0, cashFlowMo: 500 }), /^Cash to close/).sub)
     && row(bl.bottomLine('ltr', { price: 100000, loan: 0, cashToClose: 102000, EGI: 12000, cashFlowYr: 6000, debtYr: 0, cashFlowMo: 500 }), /^Monthly cost/).sub === 'taxes, insurance, upkeep and reserves', 'BL-1b an all-cash long-term deal is not described as having a loan payment');
  ok(row(bl.bottomLine('brrr', { price: 200000, acqLoan: 220000, cashInvested: 49000, refiLoan: 210000, cashOut: -16300, capitalLeft: 65300 }), /^Cash you need before/).sub === 'plus $16,300 more at the refinance', 'BL-4b BRRRR: cash still due at the refinance is stated');
  const pend = bl.bottomLine('ltr', { price: 1, loan: 1, cashToClose: 1, EGI: 1, cashFlowYr: 1, debtYr: 1, cashFlowMo: 1 }, true);
  ok(row(pend, /^Monthly cost/).v === 'Pending' && row(pend, /^Left over/).v === 'Pending' && row(pend, /^Loan needed/).v === '$1', 'BL-5 figures that wait on taxes or insurance read "Pending", as on the card');
  ok(bl.bottomLine('ltr', {}).length === 0 && bl.bottomLine('flip', { ask: 'x' }).length === 0 && bl.bottomLineHTML('rental', null) === '' && bl.bottomLine('ltr', { price: 1, loan: 1 }).length === 1,
     'BL-6 a record that lacks a figure leaves that row out; a record with none shows no block (nothing is invented)');
  const html = bl.bottomLineHTML('ltr', { price: 200000, loan: 160000, cashToClose: 45600 });
  ok(/<div class="bl-title">Bottom line<\/div>/.test(html) && (html.match(/\(est\.\)/g) || []).length === 2 && /Estimates from this analysis, not a loan offer\. Final terms come from the lender\./.test(html), 'BL-7 every figure is marked (est.) and the block says it is not a loan offer');
  ok(!bl.bottomLineHTML('flip', { ask: 1, profit: 1, loan: 0, carry: 1, hold: 2, cashIn: 1, loanInt: '<img>' }).includes('<img'), 'BL-8 nothing from a saved record is printed as markup');
  const page = sv.buildSharedDealHTML({ name: 'L', type: 'ltr', verdict: 'v', cls: 'hot', date: 'd', stats: [], data: { price: 200000, loan: 160000, cashToClose: 45600, EGI: 24000, cashFlowYr: 3600, debtYr: 12000, cashFlowMo: 300, tax: 1, ins: 1 } });
  ok(/Bottom line/.test(page) && /\$1,700/.test(page) && /\$\{bottomLineHTML\(d\.type, data, !!insP\)\}\n        \$\{savedInputsLine\(d\)\}/.test(src('docs/src/js/pipeline.js')), 'BL-9 the same block is on the shared page and at the top of the open Pipeline card');
}

// ── §WS3 · the wholesaler sheet after the owner's phone check of 3.5.1 ───────────────────────────────────────────────
{ const ws = await import(JS + 'wholesale.js'), pl = src('docs/src/js/pipeline.js');
  const ltr = { id: 9, name: 'N', type: 'ltr', data: { addr: '300 Test Greenwood Ave', city: 'Memphis', state: 'TN', price: 200000 } };
  const a0 = ws.sheetPending(ltr, { hide: true, buyer: 200000, contract: 200000, contractAuto: true });
  ok(a0.profit === 0 && a0.contract === 0 && a0.save === true && a0.rerun === false, 'WS3-1 the contract box starts at the deal\'s price (profit $0); that starting figure is shown but is not saved by itself');
  const hid = ws.applyWholesaleChoice(ltr, { hide: true, contract: a0.contract });
  ok(hid.priv.contract === undefined && ws.sheetPending(hid, { hide: true, buyer: 200000, contract: 200000, contractAuto: true }).save === false, 'WS3-2 once the hide is saved, the untouched starting figure leaves nothing waiting: the button shares');
  const a1 = ws.sheetPending(hid, { hide: true, buyer: 215000, contract: 200000, contractAuto: true });
  ok(a1.rerun === true && a1.save === true && a1.contract === 200000 && a1.profit === 15000, 'WS3-3 marking the deal up for a buyer makes the old price the contract price, saved with the re-run; profit is the difference');
  ok(ws.sheetPending(hid, { hide: true, buyer: 200000, contract: 180000, contractAuto: false }).contract === 180000 && ws.sheetPending(ws.applyWholesaleChoice(ltr, { hide: true, contract: 180000 }), { hide: true, buyer: 200000, contract: 180000, contractAuto: true }).save === false,
     'WS3-4 a typed contract price is saved as typed; a saved one is never treated as a starting figure');
  ok(/\$\{pro \? open : `<button type="button" class="btn-action ws-reveal" onclick="wsReveal\(\$\{d\.id\}, this\)">Reveal the address<\/button>`\}/.test(pl) && /To show it, tap Share as a wholesaler, then Show it\./.test(pl),
     'WS3-5 a hidden deal\'s card has ONE button: Share as a wholesaler for a Pro member, Reveal the address only for a member no longer on Pro');
  ok(/contract = d\.priv && d\.priv\.contract > 0 \? d\.priv\.contract : price;/.test(pl) && /Raise the price for your buyer to add your fee\./.test(pl) && /Your buyer’s numbers, repairs included, are run at this price\./.test(pl),
     'WS3-6 the sheet says where a wholesaler\'s profit comes from (the price difference) and that repairs sit in the buyer\'s numbers');
}

// ── §OPEN · a shared deal opens filled in, not blank (owner phone check, 2026-12-22) ─────────────────────────────────
{ const svs = src('docs/src/js/sharedView.js'), mn = src('docs/src/js/main.js');
  ok(/<a class="shared-cta" href="index\.html" data-open-deal="1">Run this deal yourself in DealFit, free<\/a>/.test(svs)
     && /window\.sessionStorage\.setItem\('dealfit\.openShared', JSON\.stringify\(\{ type: data\.deal\.type, data: data\.deal\.data \|\| \{\} \}\)\)/.test(svs) && (svs.match(/sessionStorage/g) || []).length === 1,
     'OPEN-1 the shared page hands over only the deal type and its saved inputs (what the page already received), in this tab\'s session storage');
  ok(/raw = window\.sessionStorage\.getItem\(SHARED_KEY\); if \(raw != null\) window\.sessionStorage\.removeItem\(SHARED_KEY\);/.test(mn) && /if \(!raw \|\| raw\.length > 20000\) return null;/.test(mn)
     && /if \(!o \|\| typeof o\.type !== 'string' \|\| !Object\.prototype\.hasOwnProperty\.call\(REVIEW_FIELDS, o\.type\) \|\| !o\.data \|\| typeof o\.data !== 'object' \|\| Array\.isArray\(o\.data\)\) return null;/.test(mn), 'OPEN-2 the app reads it once, removes it, and ignores anything that is not a known deal type with an inputs object');
  const rd = mn.slice(mn.indexOf('function reviewDeal(id, shared)'), mn.indexOf('function exitReviewUI'));
  ok(/if \(shared\) endDealReview\(\);\n  const deal = shared \|\| beginDealReview\(id\);/.test(rd) && /nameEl\.value = shared \? '' : \(deal\.name \|\| ''\)/.test(rd) && /notesEl\.value = shared \? '' : \(deal\.notes \|\| ''\)/.test(rd)
     && /if \(btn && !shared\) \{ btn\.textContent = 'Update Saved Deal';/.test(rd) && /return shared \? \{ status: 'shared', type, filled: filled\.length \}/.test(rd) && /Nothing here is saved unless you save it\./.test(rd),
     'OPEN-3 it takes the same prefill as a saved-deal review with no saved deal behind it: nothing under review, name and notes blank, Save saves a new deal');
  ok(/const sharedOpen = toolLink \? null : /.test(mn) && /if \(sharedOpen\) return;/.test(mn) && /\nif \(sharedOpen\) setTimeout\(\(\) => \{ try \{ openSharedDeal\(sharedOpen\); \}/.test(mn) && mn.trimEnd().endsWith("}, 0);"),
     'OPEN-4 it opens after every form is set up (last line of the file), and the first-launch picker does not cover it');
  const pls = src('docs/src/js/pipeline.js');
  ok(/function endSharedForm\(type\) \{ const b = document\.getElementById\(type \+ '-review-banner'\); if \(!b \|\| !b\.dataset \|\| !b\.dataset\.shared\) return; exitReviewUI\(type\); releaseReviewProtection\(type\); \}\nonNewDealSaved\(endSharedForm\);/.test(mn) && /  if \(typeof endSharedForm === 'function'\) endSharedForm\(type\);[^\n]*\n  releaseReviewProtection\(type\);\n  clearStaleWatch\(type\);/.test(mn)
     && /try \{ if \(newDealSavedHook\) newDealSavedHook\(type\); \} catch/.test(pls) && (pls.match(/newDealSavedHook\(type\)/g) || []).length === 1 && /if \(banner\.dataset\) banner\.dataset\.shared = '1'; \}/.test(rd) && /if \(banner\.dataset\) delete banner\.dataset\.shared; \}/.test(mn),
     'OPEN-5 the "Shared with you" state ends when the visitor saves the deal as their own or clears the form (banner gone, City / State released), and never on an update of a saved deal');
}

// ── §WS2 · "Share as a wholesaler" (owner ruling after the 3.5.0 phone check, 2026-12-21) ────────────────────────────
{ const ws = await import(JS + 'wholesale.js');
  const FIELDS = ['name', 'type', 'verdict', 'cls', 'date', 'updated', 'marketLabel', 'stats', 'data'];
  const ltr = { id: 9, name: '300 Test Greenwood Ave — Memphis TN', type: 'ltr', verdict: 'Strong Rental', cls: 'hot', date: 'Dec 21, 2026', stats: [],
    data: { addr: '300 Test Greenwood Ave, Memphis, Tennessee', city: 'Memphis', state: 'TN', zip: '38104', price: 200000, rent: 2300, down: 20 } };
  const flip = { id: 8, type: 'flip', name: 'A', data: { ask: 185000, price: 1 } };
  ok(ws.buyerPrice(ltr) === 200000 && ws.buyerPrice(flip) === 185000 && ws.buyerPrice({ type: 'brrr', data: {} }) === 0 && ws.buyerPrice(null) === 0,
     'WS2-1 the price on a link is the price the saved analysis used (asking price for a flip, price for the rest)');
  ok(ws.sheetStartsHidden(ltr) === true, 'WS2-2 the sheet opens on "Hide it" for a deal never shared this way (hiding can be undone, showing cannot)');
  const p0 = ws.sheetPending(ltr, { hide: true, buyer: 200000, contract: 0 });
  ok(p0.save === true && p0.rerun === false && p0.reveal === false && p0.profit === null && p0.buyer === 200000, 'WS2-3 first use: the hide is waiting to be saved, nothing is re-run, no profit without a contract price');
  const hid = ws.applyWholesaleChoice(ltr, { hide: true, contract: 180000 }), stored = ws.toStored(hid);
  const link = JSON.stringify(Object.fromEntries(FIELDS.map((k) => [k, stored[k]])));
  ok(ws.isAddressHidden(hid) && hid.priv.contract === 180000 && hid.priv.shown === undefined && stored.name === 'Long-term rental · Memphis, TN' && !/greenwood/i.test(link) && !/38104/.test(link) && !/180000/.test(link) && !/priv|shown/.test(link) && /"price":200000/.test(link),
     'WS2-4 one save hides the address and records the private contract price; neither the street, the ZIP nor the contract price can reach a link');
  const p1 = ws.sheetPending(hid, { hide: true, buyer: 200000, contract: 180000 });
  ok(p1.save === false && p1.rerun === false && p1.profit === 20000 && ws.sheetStartsHidden(hid) === true, 'WS2-5 nothing waiting: the button shares; profit is the buyer\'s price less the contract price');
  const p2 = ws.sheetPending(hid, { hide: true, buyer: 215000, contract: 180000 });
  ok(p2.rerun === true && p2.buyer === 215000 && p2.profit === 35000 && ws.sheetPending(hid, { hide: true, buyer: 0, contract: 180000 }).rerun === false && ws.sheetPending(hid, { hide: true, buyer: 0, contract: 180000 }).buyer === 200000,
     'WS2-6 a different buyer\'s price means the deal is run again at that price; a blank price keeps the saved one');
  const p3 = ws.sheetPending(hid, { hide: false, buyer: 200000, contract: 180000 }), p4 = ws.sheetPending(ltr, { hide: false, buyer: 200000, contract: 0 });
  ok(p3.reveal === true && p3.save === true && p4.reveal === false && p4.save === true, 'WS2-7 "Show it" on a hidden deal is a reveal (warned, then saved); on a deal that was never hidden it is only a remembered choice');
  const shown = ws.applyWholesaleChoice(ws.toOwner(stored), { hide: false, contract: 180000 });
  ok(!ws.isAddressHidden(shown) && shown.priv.shown === true && shown.priv.contract === 180000 && shown.priv.addr === undefined && shown.name === ltr.name && shown.data.addr === ltr.data.addr && ws.toStored(shown) === shown
     && ws.sheetStartsHidden(shown) === false && ws.sheetPending(shown, { hide: false, buyer: 200000, contract: 180000 }).save === false,
     'WS2-8 showing the address stores the deal like any other and is remembered, so the sheet does not quietly hide it again');
  const again = ws.applyWholesaleChoice(shown, { hide: true, contract: 0 });
  ok(ws.isAddressHidden(again) && again.priv.shown === undefined && again.priv.contract === undefined, 'WS2-9 hiding again clears the remembered "show"; a blank contract price removes it');
  const pl = src('docs/src/js/pipeline.js'), mn = src('docs/src/js/main.js');
  ok(/class="btn-action ws-open" onclick="event\.stopPropagation\(\);wsOpen\(\$\{d\.id\}\)">Share as a wholesaler<\/button>/.test(pl) && !/Wholesaling\?/.test(pl) && !/ws-link/.test(pl + src('docs/src/css/styles.css'))
     && /const open = pro\n    \? /.test(pl), 'WS2-10 the card has one separate "Share as a wholesaler" button for a Pro member; the green text link is gone');
  ok(/opt\(true, 'Hide it', /.test(pl) && /opt\(false, 'Show it', /.test(pl) && /<label for="ws-buyer">Price for your buyer<\/label>/.test(pl) && /Your contract price <span>\(private, never on the link\)<\/span>/.test(pl)
     && /Everyone who already has this link will see the address\. That cannot be taken back\./.test(pl), 'WS2-11 the sheet asks hide or show, the price for the buyer and the private contract price, and warns before a reveal');
  ok(/wsSet\(go, 'textContent', p\.reveal \? 'Show the address' : \(p\.rerun \? 'Update the numbers' : \(p\.save \? 'Save' : 'Share link'\)\)\);/.test(pl) && /if \(!p\.rerun && !p\.save\) \{ wsClose\(\); return window\.shareDeal \? window\.shareDeal\(id\) : false; \}/.test(pl)
     && (pl.match(/window\.shareDeal\(id\)/g) || []).length === 1, 'WS2-12 the link is shared only when nothing is waiting to be saved or re-run, and always from its own tap');
  ok(/if \(getActiveTier\(\) !== 'pro'\) \{ wsClose\(\); window\.openUpgrade/.test(pl) && /if \(getActiveTier\(\) !== 'pro'\) \{ window\.openUpgrade && window\.openUpgrade\('general'\); return false; \}/.test(pl), 'WS2-13 the sheet and its button are Pro only');
  ok(/if \(rid != null && rid !== id\) return \{ ok: false, at: 'pipeline', why: 'review' \};\n  const r = reviewDeal\(id\);\n  if \(!r \|\| r\.status !== 'reviewing'\) return/.test(mn) && /\(\{ flip: analyzeFlipValidated, rental: analyzeRentalValidated, ltr: analyzeLtrValidated, brrr: analyzeBrrrValidated \}\)\[r\.type\]\(\);\n  if \(!currentResultFor\(r\.type\)\) return \{ ok: false, at: 'analyzer', why: 'inputs' \};\n  const s = await saveDeal\(r\.type\);/.test(mn)
     && /wsReveal, wsOpen, wsClose, wsPick, wsRecalc, wsGo, wsRerunDeal,/.test(mn), 'WS2-14 a new buyer\'s price is run through the same steps as Review & Re-analyze, Analyze and Update Saved Deal; nothing is recalculated off-screen');
  ok(/now && isAddressHidden\(now\) \? 'Saved\. The street address is hidden on your link\.'/.test(pl), 'WS2-15 the confirmation states what is on record after the save');
  ok(/onblur="\$\{WS_TIDY\}"/.test(pl) && !/onblur="wsRecalc/.test(pl) && /const wsSet = \(el, prop, v\) => \{ if \(el && el\[prop\] !== v\) el\[prop\] = v; \};/.test(pl),
     'WS2-16 leaving a price box rewrites nothing else on the sheet (found on a phone-size run: a button rewritten mid-tap lost the tap)');
  // Independent review of a331e32 (2026-12-22): four corrections.
  ok(/if \(!p\.rerun \|\| p\.reveal\) \{ const now = /.test(pl) && /p\.rerun \? p\.buyer : 0\); return true; \}/.test(pl), 'WS2-17 a reveal is its own tap and is never folded into a re-run; a price still waiting stays typed');
  ok(/if \(wsOpenId !== id\) return false;/.test(pl), 'WS2-18 closing the sheet while a save is on its way stops the re-run');
  ok(/Only the price changes: taxes, insurance, costs and any dollar loan stay as you saved them\./.test(pl), 'WS2-19 the sheet says in plain words that a re-run changes the price only');
  ok(/if \(r && r\.why === 'inputs'\) window\.showToast/.test(pl) && /why: 'save' \};/.test(mn) && /You are part-way through reviewing another deal\./.test(pl), 'WS2-20 a deal part-way through a review is never dropped for a re-run, and a refused save is not talked over');
}

// ── §HO · handoff of 2026-12-24 (a live Fix & Flip entry on production: a Jacksonville full-gut flip) ─────────────────────────
{ const pl = src('docs/src/js/pipeline.js'), sv = src('docs/src/js/sharedView.js'), mn = src('docs/src/js/main.js');
  // F1: 85% of the price + 100% of the repairs gave a loan of 128.5% of the ARV with no note anywhere.
  const base = { ask: 139900, rep: 192000, price: 139900, arv: 242000, cc1: 2, cc2: 6, rate: 10, points: 3, hold: 5, holdTyped: '5', carry: 632 };
  const over = fin.validateInputs('flip', { ...base, loan: 310915, levPurchase: 85, levRehab: 100 });
  const w = over.warnings.find(x => x.field === 'f-loan');
  ok(over.errors.length === 0 && !!w && w.label === 'Loan' && w.message === fin.loanOverArvText(310915, 242000) && /^\$310,915 is more than the ARV \(\$242,000\), more than the finished property would be worth \u2014 check the loan or its percentages, the ARV and the repair budget\.$/.test(w.message) && !/lender/i.test(w.message),
    'HO-F1a a loan above the ARV is named on the result (it still runs: the loan is within purchase plus repairs)');
  ok(!fin.validateInputs('flip', { ...base, loan: 169400 }).warnings.some(x => x.field === 'f-loan') && !fin.validateInputs('flip', { ...base, loan: 242000 }).warnings.some(x => x.field === 'f-loan'),
    'HO-F1b a loan at or below the ARV carries no such note');
  ok(fin.validateInputs('flip', { ...base, loan: 331901 }).errors.some(x => x.field === 'f-loan'), 'HO-F1c a loan above purchase plus repairs still blocks, as before');
  // No positive verdict is possible in that state: the loan cannot exceed purchase + repairs, so a loan above the ARV means the cost is above the ARV.
  let positive = 0, seen = 0;
  for (const arv of [120000, 242000, 400000]) for (const askF of [0.4, 0.7, 1.0]) for (const repF of [0.3, 0.8, 1.2]) for (const lf of [1.01, 1.3]) {
    const ask = Math.round(arv * askF), rep = Math.round(arv * repF), loan = Math.round(arv * lf);
    if (loan > ask + rep) continue;   // that state is refused before any result
    const d = { ask, arv, rep, hold: 5, cc1: 0.02, cc2: 0.06, carry: 600, loan, rate: 0.10, points: 0.03, self: false, target: 25000 };
    const c = fin.computeFlip(d), st = fin.computeFlipStress({ ...d, financed: true }), nego = fin.flipNegotiationGuidance(d);
    const v = fin.flipVerdict({ profit: c.profit, roi: c.roi, target: d.target, maxOffer: c.maxOffer, marginOfSafety: st.marginOfSafety, stressedProfit: st.stressedProfit, self: false, ask, nego });
    seen++; if (c.profit >= 0 || v.cls === 'hot' || v.cls === 'warm') positive++;
  }
  ok(seen >= 8 && positive === 0, 'HO-F1d with a loan above the ARV the profit is negative and the verdict is never a positive one (' + seen + ' cases, ' + positive + ' positive)');
  // Review round 11: the step note is tied to the loan box and is not a live region (the result's own check announces); it waits while the ARV is typed.
  ok(/<div class="field-hint fin-warn" id="f-loan-warn" hidden><\/div>/.test(html) && /const over = L > 0 && A > 0 && L > A;/.test(mn) && /'Loan: ' \+ loanOverArvText\(L, A\)/.test(mn)
    && /typingArv = !!arvEl && document\.activeElement === arvEl/.test(mn) && /if \(loan\.setAttribute\) loan\.setAttribute\('aria-describedby', 'f-loan-warn'\); loan\.dataset\.loanWarn = '1';/.test(mn) && /getElementById\('f-arv'\)\?\.addEventListener\('blur', refreshFinNote\)/.test(mn)
    && /\['f-loan', 'f-lev-p', 'f-lev-r', 'f-ask', 'f-rep', 'sqft', 'f-arv'\]/.test(mn), 'HO-F1e the Financing step says the same sentence before Analyze, and follows the ARV as well as the loan');
  // F2: after a fresh load, a reviewed deal named the selected region as the source of its benchmarks.
  // Review round 11 finding 1: no preset is re-read in a review (it could write an unprotected target); the check reads the deal's own market.
  { const fl = src('docs/src/js/flip.js');
    ok(/market: _dealMarket && _dealMarket\.name \? \{ slug: _dealMarket\.id, name: _dealMarket\.name, state: /.test(fl) && !/renderMarketSlots\('flip-slots', 'flip'\); \} catch \{ \/\* sliced test pages \*\/ \}\n    try \{ holdReplacedNote/.test(mn) && !/Re-read them for the deal's market/.test(mn),
      'HO-F2 a deal with its own market is checked against that market, and a review re-reads no preset (tests/dealreview RV1-RV3 run it)'); }
  ok(fin.validateInputs('flip', { ...base, loan: 242000.25 }).warnings.every(x => x.field !== 'f-loan') && fin.validateInputs('flip', { ...base, loan: 242000.6 }).warnings.some(x => x.field === 'f-loan' && /^\$242,001 is more than the ARV \(\$242,000\)/.test(x.message)),
    'HO-F1g the result compares the rounded loan, as the Financing step shows it: 242,000.25 against 242,000 is not "more than"');
  // F4 + F5: one figure, one name, in the result, on the pipeline card and on the shared page.
  ok(/% rule price', v: d\.maxOffer != null \? fmt\(Math\.max\(0, d\.maxOffer\)\) : /.test(pl) && /% rule price', d\.maxOffer != null \? money\(Math\.max\(0, d\.maxOffer\)\) : /.test(sv) && !/Max offer \(/.test(sv),
    'HO-F4 the rule price has one name and never shows below $0 on the card or the shared page (the result already floors it)');
  ok(/\{ l: d\.ltvLabel \|\| \(\+d\.loan > 0 \? 'Loan \/ ARV' : 'Price \/ ARV'\), v: /.test(pl) && !/LTV at asking/.test(pl), 'HO-F5 the card names the ratio as the result does: Loan / ARV, or Price / ARV with no loan');
  // The corner F1 left untested: a BRRRR purchase loan above the all-in cost or above the ARV is named (a note; nothing is blocked).
  { const pw = (m) => fin.plausibilityWarnings(m).filter(x => x.field === 'b-acqloan');
    ok(pw({ acqLoan: 200000, allInCost: 160000, arv: 220000, dscr: 1.2, capRate: 8 }).length === 1 && /more than the all-in cost \(\$160,000\), which makes the cash invested negative/.test(pw({ acqLoan: 200000, allInCost: 160000, arv: 220000 })[0].message)
      && pw({ acqLoan: 230000, allInCost: 260000, arv: 220000 }).length === 1 && /more than the ARV \(\$220,000\), more than the finished property would be worth/.test(pw({ acqLoan: 230000, allInCost: 260000, arv: 220000 })[0].message) && !/lender/i.test(pw({ acqLoan: 230000, allInCost: 260000, arv: 220000 })[0].message)
      && pw({ acqLoan: 150000, allInCost: 160000, arv: 220000 }).length === 0 && pw({ dscr: 1.3, capRate: 7 }).length === 0,
      'HO-F1f a BRRRR purchase loan above the all-in cost, or above the ARV, carries a note; a normal loan and a long-term result carry none'); }
  // F6: the polite status region no longer keeps "Required — enter …" after the box is filled.
  ok(/if \(live && live\.textContent === 'Required \u2014 enter ' \+ f\.label\) live\.textContent = '';/.test(mn), 'HO-F6 filling a required box also clears its message from the status region');
}

// ── §HO2 · the four items the owner approved on 2026-12-24 ("Yes, build them"): numbers in Inter, F3, F7, F8 ──────────────
{ const ds = await import(JS + 'dealStats.js'), fl = await import(JS + 'flip.js'), sv = await import(JS + 'sharedView.js'), sh = await import(JS + 'share.js');
  const css = src('docs/src/css/styles.css'), shs = src('docs/src/js/share.js'), uw = src('docs/src/js/uwSteps.js'), mn = src('docs/src/js/main.js'), pl = src('docs/src/js/pipeline.js');
  // Numbers in Inter
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '');
  ok(/--mono:'Inter',system-ui,sans-serif;/.test(rules) && !/DM Mono/.test(rules) && !/monospace/.test(rules), 'NUM1 numbers are set in Inter; no rule asks for DM Mono or a monospaced face');
  ok(/\nbody,input,select,textarea,button\{font-variant-numeric:tabular-nums\}/.test(rules.replace(/\r/g, '')), 'NUM2 figures are tabular on the page and in form controls, so columns of money still line up');
  ok(!/dm-mono/.test(src('docs/vendor/fonts.css')) && !/dm-mono/i.test(src('docs/vendor/VENDOR_MANIFEST.json').replace(/formerly[^"]*/g, '')), 'NUM3 no DM Mono file is bundled or listed');
  // F3 helpers
  ok(JSON.stringify(ds.cleanInputSrc({ rep: 'estimate', hold: 'default', target: 'market', addr: 'default', cc1: 'entry', cc2: '<b>', rate: ['default'], points: null, loan: 'toString' })) === '{"rep":"estimate","target":"market","hold":"default"}',
     'F3-1 only known inputs with a known tag are kept (unknown key, unknown tag, markup, a non-string and a prototype name are dropped)');
  ok(JSON.stringify(ds.cleanInputSrc(null)) === '{}' && JSON.stringify(ds.cleanInputSrc('x')) === '{}' && JSON.stringify(ds.cleanInputSrc(['default'])) === '{}', 'F3-2 a missing or malformed field is no tags');
  const oldD = { rep: 30000, hold: 5, cc1: 2, cc2: 5, carry: 900, inputSrc: { rep: 'estimate', hold: 'default', cc1: 'default', carry: 'estimate' } };
  ok(JSON.stringify(ds.keptInputSrc(oldD, { ...oldD, hold: 7, carry: 1200 })) === '{"rep":"estimate","cc1":"default"}', 'F3-3 after a card edit a changed figure loses its tag and an unchanged one keeps it');
  ok(JSON.stringify(ds.keptInputSrc({ rep: 1 }, { rep: 1 })) === '{}' && ds.repIsEstimate({ repSource: 'estimator' }) && ds.repIsEstimate({ inputSrc: { rep: 'estimate' } }) && !ds.repIsEstimate({ repSource: 'manual' }) && !ds.repIsEstimate(null),
     'F3-4 a record with no tags gains none; a repair budget is an estimate by its tag or by the estimator owning it');
  ok(/const tags = keptInputSrc\(old, newData\); if \(repSource === 'estimator'\) tags\.rep = 'estimate'; else if \(rep !== old\.rep\) delete tags\.rep;/.test(pl) && /if \(Object\.keys\(tags\)\.length\) newData\.inputSrc = tags; else delete newData\.inputSrc;/.test(pl),
     'F3-5 the Pipeline card editor keeps, drops or sets the tags and never leaves a stale field');
  // F3 model
  const D = { 'f-hold': '5', 'f-cc1': '2', 'f-cc2': '5', 'f-carry': '900', 'f-target': '40,000', 'f-rate': '10', 'f-points': '3' };
  const args = { used: { hold: 5, cc1: 2, cc2: 5, carry: 900, target: 40000, rate: 10, points: 3, loan: 150000, rep: 30000, self: false, financed: true }, raw: { ...D }, defaults: D, userEdited: {}, presetText: {}, repSource: 'manual', cls: 'warm', addr: 'a', state: 'SC', ptype: 'SFR',
    prefilled: { 'f-hold': true, 'f-cc1': true, 'f-cc2': true, 'f-carry': true, 'f-target': true, 'f-rate': true, 'f-points': true, 'f-loan': true, 'f-rep': true } };
  const plain = fl.flipFirstLookModel(args), it = (m, k) => m.items.find(i => i.key === k);
  ok(plain.assumed === 0 && !it(plain, 'rep') && it(plain, 'hold').source === 'From your saved deal', 'F3-6 without saved tags a review reads as before: saved values, none assumed, no repair line');
  const tagged = fl.flipFirstLookModel({ ...args, savedSrc: { hold: 'default', rep: 'estimate', target: 'market', loan: 'default' } });
  ok(it(tagged, 'hold').src === 'default' && it(tagged, 'hold').assumed && it(tagged, 'hold').source === 'DealFit default, from your saved deal' && it(tagged, 'rep').source === 'Planning estimate, from your saved deal'
     && it(tagged, 'target').source === 'Market estimate, from your saved deal' && it(tagged, 'loan').src === 'default' && it(tagged, 'cc1').source === 'From your saved deal' && tagged.assumed === 4,
     'F3-7 with saved tags each tagged figure is assumed again and says so; an untagged one stays a saved value');
  const retyped = fl.flipFirstLookModel({ ...args, savedSrc: { hold: 'default', rep: 'estimate' }, prefilled: { ...args.prefilled, 'f-hold': false, 'f-rep': false }, userEdited: { 'f-hold': true }, raw: { ...D, 'f-hold': '7' } });
  ok(it(retyped, 'hold').src === 'entry' && !it(retyped, 'rep'), 'F3-8 a figure retyped in the review is the investor\'s own entry; its saved tag is not used');
  ok(/'DealFit default, from the shared deal'/.test(JSON.stringify(fl.flipFirstLookModel({ ...args, shared: true, savedSrc: { hold: 'default' } }).items.map(i => i.source)).replace(/"/g, "'")), 'F3-9 a form filled from a shared link names the shared deal');
  // F3 shared page
  const flipDeal = (data) => ({ name: 'F', type: 'flip', verdict: 'x', cls: 'warm', date: 'Dec 24, 2026', data: { ask: 139900, arv: 242000, rep: 192000, hold: 5, cc1: 2, cc2: 6, carry: 632, loan: 169400, profit: -122518, roi: -67.8, maxOffer: -22600, totalIn: 335478, sellCost: 14520, target: 27000, ...data } });
  const pTag = sv.buildSharedDealHTML(flipDeal({ inputSrc: { rep: 'estimate', hold: 'default', cc1: 'default', cc2: 'default', carry: 'estimate', rate: 'default', points: 'default', target: 'market' } }));
  ok(/Repair budget<\/span><span class="dv">\$192,000 <span class="src-tag">Planning estimate<\/span>/.test(pTag) && /5 months <span class="src-tag">DealFit default<\/span>/.test(pTag) && /\$632 <span class="src-tag">Planning estimate<\/span>/.test(pTag),
     'F3-10 the shared page marks the repair budget, the hold period and the carrying cost');
  ok(/2% \/ 6% <span class="src-tag">DealFit default<\/span>/.test(pTag) && (pTag.match(/class="src-tag"/g) || []).length === 4, 'F3-11 buying and selling costs share one tag when both are defaults; four tags in all');
  ok(/class="src-note">A tagged figure was DealFit’s estimate or starting value when this deal was analyzed, not a number the sender entered\./.test(pTag), 'F3-12 one line under the figures says what a tag means');
  ok(!/Market estimate/.test(pTag) && !/Loan rate|Points/.test(pTag), 'F3-13 the shared page still shows no profit target, rate or points (owner: not on the shared page)');
  const pOld = sv.buildSharedDealHTML(flipDeal({}));
  ok(!/src-tag/.test(pOld) && !/src-note/.test(pOld), 'F3-14 a deal with no tags shows none and no note');
  const pEst = sv.buildSharedDealHTML(flipDeal({ repSource: 'estimator' }));
  ok(/\$192,000 <span class="src-tag">Planning estimate<\/span>/.test(pEst) && (pEst.match(/class="src-tag"/g) || []).length === 1 && /src-note/.test(pEst), 'F3-15 a deal saved before the field, whose repair budget the estimator owned, is still marked');
  const pMix = sv.buildSharedDealHTML(flipDeal({ inputSrc: { cc1: 'default' } }));
  ok(/2% <span class="src-tag">DealFit default<\/span> \/ 6%<\/span>/.test(pMix), 'F3-16 only the buying cost tagged: the tag sits beside it');
  const pBad = sv.buildSharedDealHTML(flipDeal({ inputSrc: { rep: '<img src=x onerror=1>', hold: 'DEFAULT', extra: 'default' } }));
  ok(!/src-tag/.test(pBad) && !/<img/.test(pBad), 'F3-17 a tampered field puts nothing on the page');
  ok(!/src-tag/.test(sv.buildSharedDealHTML({ name: 'R', type: 'rental', verdict: 'x', cls: 'warm', date: 'd', data: { price: 400000, rent: 90000, occ: 65, inputSrc: { rep: 'estimate', hold: 'default' } } })), 'F3-18 the rental pages carry no tags (the field is Fix & Flip only)');
  ok(/\.src-tag\{[^}]*text-transform:uppercase;color:var\(--warn\);white-space:nowrap\}/.test(css) && /\.src-note\{/.test(css), 'F3-19 the tag and its note are styled');
  const sum = sh.buildDealSummaryText({ name: 'F', type: 'flip', verdict: 'x', data: flipDeal({ repSource: 'estimator' }).data });
  ok(/Repairs: \$192,000 \(planning estimate\)/.test(sum) && !/planning estimate/.test(sh.buildDealSummaryText({ name: 'F', type: 'flip', verdict: 'x', data: flipDeal({ repSource: 'manual' }).data })), 'F3-20 the copied summary says the same about the repair budget');
  ok(/setFlipSavedSources\(\{ \.\.\.\(data\.inputSrc && typeof data\.inputSrc === 'object' && !Array\.isArray\(data\.inputSrc\) \? data\.inputSrc : \{\}\), \.\.\.\(data\.repSource === 'estimator' \? \{ rep: 'estimate' \} : \{\}\) \}\);/.test(mn) && /setFlipSavedSources\(null\);/.test(mn),
     'F3-21 a review hands the saved tags to the analyzer (an older estimator budget included, review round 12) and takes them back when it ends');
  // F7
  ok(/onclick="cancelReviewAndClear\('\$\{type\}'\)">Cancel review<\/button>/.test(mn) && /function cancelReviewAndClear\(type\) \{\r?\n  cancelDealReview\(type\);\r?\n  clearNewDeal\(type\);/.test(mn) && /\n  cancelReviewAndClear,/.test(mn.replace(/\r/g, '')), 'F7-1 the Cancel review button ends the review and clears the form');
  ok(/\n  uwGoTo\(1\); renderLive\(\);\n\}/.test(uw.replace(/\r/g, '')) && !/sessionStorage/.test(uw), 'F7-2 a page load opens Step 1; no step is stored');
  // F8
  const code = shs.split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');   // whole-line comments out (a URL holds // too)
  ok(/name: 'Text message', desc: 'Copies a ready-to-send message\. Paste it into your texting app',\s+action: \(\) => \{ const done = /.test(code) && /navigator\.clipboard\.writeText\(fullMsg\)/.test(code), 'F8-1 the deal share sheet offers a text message: it copies the ready-to-send message');
  ok(/name: 'WhatsApp', desc: 'Pick the contact in WhatsApp',\s+href: 'https:\/\/wa\.me\/\?text=' \+ encodeURIComponent\(fullMsg\),/.test(code), 'F8-2 and WhatsApp, with the same message');
  ok(!/sms:/.test(code), 'F8-3 the sms: protocol is still nowhere in the share code (it dead-ends on a Windows desktop)');
  const order = [...code.slice(code.indexOf('export async function shareDeal')).matchAll(/name: '([^']+)'/g)].map(m => m[1]);
  // Review round 12, finding 3: everything this sheet sends is built from `deal` (the hidden-address form of the record when the address is
  // hidden), never from `own`. After the line that makes `deal`, `own` may appear once only: to word the Copy Share Link row.
  { const body = shs.slice(shs.indexOf('const deal = isAddressHidden(own)'), shs.indexOf("openModal('modal-share-deal')")).split('\n').slice(1).filter(l => !/^\s*\/\//.test(l)).join('\n');
    const owns = body.match(/\bown\b/g) || [];
    ok(owns.length === 1 && /desc: isAddressHidden\(own\) \?/.test(body) && /: buildDealSummaryText\(deal\) \+ '\\n\\nAnalyzed with DealFit: ' \+ APP_URL;/.test(body) && /buildShareMessage\(deal, url\)/.test(body) && /writeText\(buildDealSummaryText\(deal\)/.test(body),
       'F8-5 the link message, the no-link summary and the copied summary are all built from the address-safe deal (' + owns.length + ' other use of the owner record)'); }
  ok(/Promise\.resolve\(navigator\.clipboard\.writeText\(fullMsg\)\)\.then\(\(\) => done\(true\), \(\) => done\(false\)\)/.test(shs) && /Couldn’t copy the message\. Use Copy Share Link instead\./.test(shs), 'F8-6 Text message says "copied" only after the copy; a refused copy says so');
  ok(/class="share-opt accent" role="button" tabindex="0" onkeydown="if\(event\.key==='Enter'\|\|event\.key===' '\)\{event\.preventDefault\(\);this\.click\(\);\}"/.test(shs) && /\.share-opt:focus-visible\{outline:2px solid var\(--accent\)/.test(css), 'F8-7 a row that acts can be reached and pressed from the keyboard, with a visible focus ring');
  ok(order.join('|') === 'Copy Share Link|Text message|WhatsApp|Email|Copy Deal Summary', 'F8-4 the sheet reads: link, text, WhatsApp, email, summary (' + order.join('|') + ')');
}

console.log(`audit350: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
