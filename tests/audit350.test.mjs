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
  const d = { ask: 185000, arv: 340000, rep: 60000, hold: 5, cc1: 0.02, cc2: 0.06, carry: 700, loan: 160000, rate: 0.10, points: 0.03, self: false, target: 38000 };
  const n = fin.flipNegotiationGuidance(d);
  ok(Math.round(n.walkAway) === 178000 && n.ruleBound === true && n.userCeiling === 202581 && n.counter === 170000, 'FF-03a the figures are the engine\'s own and unchanged: walk-away 178,000 (rule), target ceiling 202,581, opening 170,000 (' + [n.walkAway, n.userCeiling, n.counter].join(' / ') + ')');
  ok(fin.flipNegoSentence(n, 38000, false) === 'Open at $170,000 and walk away above $178,000 (70% rule). Your $38,000 target still works up to $202,581.', 'FF-03b the sentence names the rule and the price the target still works up to: ' + fin.flipNegoSentence(n, 38000, false));
  // A target so high that it, not the rule, is the limit: no rule is named and no second sentence is added.
  const hi = fin.flipNegotiationGuidance({ ...d, ask: 215000, target: 90000 });
  ok(hi.ruleBound === false && /^Open at \$[\d,]+ and walk away above \$[\d,]+, the highest price that still meets your \$90,000 target\.$/.test(fin.flipNegoSentence(hi, 90000, false)), 'FF-03c when the target is the limit the sentence says so and names no rule: ' + fin.flipNegoSentence(hi, 90000, false));
  ok(/\(75% rule\)\./.test(fin.flipNegoSentence({ ...n, counter: null }, 38000, true)) && /^Walk away above /.test(fin.flipNegoSentence({ ...n, counter: null }, 38000, true)), 'FF-03d self-renovating names the 75% rule; with no governed opening offer the sentence starts at the walk-away price');
  ok(!/not your ceiling/.test(html) && !/not your ceiling/.test(src('docs/src/js/guideTerms.js')) && /the walk-away price is the lower of this and the max price for your target/.test(html), 'FF-09 the help text no longer calls the rule "not your ceiling"; it states the walk-away rule DealFit applies');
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

console.log(`audit350: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
