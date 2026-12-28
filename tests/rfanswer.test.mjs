// rfanswer — Rapid Fire's quick answer (owner ruling 2026-12-28: "yes, rapid fire should give a quick good/bad deal").
// The class (good / maybe / bad) must be exactly what the full analyzer's own verdict gives the same figures, judged at the high
// repair estimate; the sentence must never contradict it. The oracle below calls the engines directly, with no Rapid Fire helper.
// Run: node tests/rfanswer.test.mjs
import { readFileSync } from 'node:fs';
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
const F = await import('../docs/src/js/finance.js'), T = await import('../docs/src/js/strFinance.js'), R = await import('../docs/src/js/rapidFire.js');
const view = rd('docs/src/js/rapidFireView.js'), src = rd('docs/src/js/rapidFire.js'), html = rd('docs/index.html');
const make = (o, strategy = 'flip', brrrr = false) => { let s = R.rfInitialState(); for (const [k, v] of Object.entries(o)) s = R.rfSetField(s, k, v); return R.rfSetBrrrr(R.rfSetStrategy(s, strategy), brrrr); };

// ── the analyzers, written out: their starting figures and their verdict calls (flip.js, ltr.js, rental.js, brrr.js) ──
const flipCls = ({ price, repHigh: rep, arv }, target = 40000) => {
  const d = { ask: price, arv, rep, hold: 5, cc1: 0.02, cc2: 0.06, carry: Math.round(price * 0.0125 / 12) + 425, loan: price * 0.75, rate: 0.10, points: 0.03 };
  const m = F.computeFlip(d), s = F.computeFlipStress({ ...d, financed: true, target });
  return { m, s, cls: F.flipVerdict({ profit: m.profit, roi: m.roi, target, maxOffer: m.maxOffer, marginOfSafety: s.marginOfSafety, stressedProfit: s.stressedProfit, self: false, ask: price, nego: F.flipNegotiationGuidance({ ...d, target }) }).cls };
};
const ltrCls = ({ price, rent, repHigh }) => { const m = F.computeLtr({ price, rentMo: rent, tax: Math.round(price * 0.0125), ins: Math.round(price * 0.01), rehab: repHigh, target: 8 }); return { m, cls: F.ltrVerdict(m).cls }; };
const brrrCls = ({ price, rent, repHigh, arv }) => { const b = Math.max(price, arv), m = F.computeBrrr({ price, rehab: repHigh, arv, rent, acqLoan: price * 0.75, tax: Math.round(b * 0.0125), ins: Math.round(b * 0.01) }); return { m, cls: F.brrrVerdict(m).cls }; };
const strCls = ({ price, nightly, repHigh }) => {
  const i = { price, rent: Math.round(nightly * 365), down: 0.2, occ: 0.65, mgmt: 0.03, pm: 0.20, tax: Math.round(price * 0.0125) + Math.round(price * 0.01), maint: 3000, furnish: 15000, tgtCoc: 6, interestRate: 0.0675, util: 0, hoa: 0, rehab: repHigh, points: 0.01, cc: 0.02 };
  const m = T.computeStr(i), s = T.computeStrStress(i);
  return { m, s, cls: T.strVerdictWithStress(m, s, { tgtCoc: 6, occPct: 65, occHighPct: 60, priceForTarget: T.strPriceForTarget(i), price, money: String }).cls };
};

console.log('— §A the class is the full analyzer\'s own, over a grid —');
const seen = {}, texts = { flip: new Map(), hold: new Map(), str: new Map(), brrrr: new Map() }; let bad = [], n = 0;
const check = (path, s, want) => {
  const m = R.rapidFireModel(s), a = m.answer; n++;
  (seen[path] ||= {})[want.cls] = (seen[path][want.cls] || 0) + 1;
  if (!m.ready || !a || a.cls !== want.cls) bad.push(path + ' ' + (a && a.cls) + ' vs ' + want.cls);
  if (a) texts[path].set(a.cls + '|' + a.why.replace(/[−$\d,.%]+/g, '#'), { a, want, m });
};
for (const price of [60000, 120000, 200000, 350000, 900000]) for (const rh of [0, 15000, 40000, 90000]) {
  for (const k of [1.05, 1.2, 1.35, 1.5, 1.7, 2.2]) { const d = { price, repLow: Math.round(rh / 2), repHigh: rh, arv: Math.round((price + rh) * k / 1000) * 1000 };
    check('flip', make(d), flipCls(d));
    for (const q of [0.005, 0.0075, 0.0095, 0.012, 0.017]) { const b = { ...d, rent: Math.round(d.arv * q) }; check('brrrr', make(b, 'hold', true), brrrCls(b)); } }
  for (const q of [0.005, 0.0075, 0.0085, 0.0095, 0.0102, 0.011, 0.013, 0.02]) { const d = { price, repLow: Math.round(rh / 2), repHigh: rh, rent: Math.round(price * q) }; check('hold', make(d, 'hold'), ltrCls(d)); }
  for (const q of [0.0003, 0.0005, 0.0006, 0.00066, 0.0007, 0.0008, 0.0012]) { const d = { price, repLow: Math.round(rh / 2), repHigh: rh, nightly: Math.round(price * q) }; check('str', make(d, 'str'), strCls(d)); }
}
ok(bad.length === 0, 'A1 over ' + n + ' deals on the four paths the answer is the analyzer\'s own class' + (bad.length ? ': ' + bad.slice(0, 4).join('; ') : ''));
ok(Object.values(seen).every((c) => c.hot > 0 && c.warm > 0 && c.pass > 0) && Object.keys(seen).length === 4, 'A2 the grid reaches good, maybe and bad on every path: ' + JSON.stringify(seen));
{ const d = { price: 130000, repLow: 10000, repHigh: 20000, arv: 205000 }, m0 = R.rapidFireModel(make(d));
  const t = R.rapidFireModel(R.rfSetMarket(make(d), { id: 'x', label: 'X, SC', taxRate: 0.0125, flipTarget: 90000 }));
  ok(m0.answer.cls === flipCls(d).cls && t.answer.cls === flipCls(d, 90000).cls && /\$90,000 profit target/.test(t.answer.why), 'A3 the selected market\'s own profit target is the one judged against: ' + t.answer.why); }
{ const s = make({ price: 200000, repLow: 0, repHigh: 0, rent: 1900 }, 'hold'), cash = R.rapidFireModel(R.rfSetFinanced(s, 'hold', false)).answer;
  const m = F.computeLtr({ price: 200000, rentMo: 1900, down: 100, points: 0, tax: 2500, ins: 2000 });
  ok(cash.cls === F.ltrVerdict(m).cls && !/DSCR|loan/.test(cash.why), 'A4 all-cash is judged with no loan and the sentence names none: ' + cash.why); }

console.log('— §B the sentence never contradicts the answer —');
{ const all = Object.entries(texts).flatMap(([path, mp]) => [...mp.values()].map((x) => ({ path, ...x })));
  ok(all.every(({ a }) => a.cls !== 'pass' || /Loses|does not|no profit|no equity|nothing to refinance|only|income is low/i.test(a.why)), 'B1 every bad answer gives a bad reason (' + all.length + ' different sentences seen)');
  ok(all.every(({ a }) => a.cls !== 'hot' || !/\bLoses|would lose|does not|short \(est|under the|little room|only/.test(a.why)), 'B2 no good answer carries a bad reason');
  ok(all.every(({ a }) => a.cls !== 'warm' || /but|under|meets|only|short|Check the loan/.test(a.why)), 'B3 every maybe says what is missing');
  ok(all.every(({ a, m }) => !/NaN|undefined|Infinity|null|\$-|-\$/.test(a.why + a.other + a.basis)), 'B4 no broken figure in any sentence');
  ok(all.every(({ a }) => !/you qualify|pre-?approv|approved|guarantee|lender will|funding/i.test(a.why + a.head)), 'B5 no approval, qualification or funding language');
  ok(all.every(({ a, m }) => !a.said || m.warnings.some((w) => w.startsWith(a.said))), 'B6 a sentence that stands in for a warning stands in for one that exists: ' + all.filter(({ a, m }) => a.said && !m.warnings.some((w) => w.startsWith(a.said))).slice(0, 3).map((x) => x.path + ': ' + x.a.why + ' [' + x.a.said + ']').join(' || ')); }
{ const d = { price: 165000, repLow: 30000, repHigh: 50000, arv: 300000 }, a = R.rapidFireModel(make(d)).answer, e = flipCls(d);
  ok(a.cls === 'hot' && a.why.includes('$' + Math.round(e.m.profit).toLocaleString('en-US')) && a.head === 'Looks Like a Good Deal' && a.tag === 'STRONG SIGNAL', 'B7 the figure in the sentence is the engine\'s: ' + a.why); }

console.log('— §C repairs, typing slips and unfinished screens —');
{ const d = { price: 200000, repLow: 30000, repHigh: 50000, arv: 320000 }, a = R.rapidFireModel(make(d)).answer;
  ok(a.cls === 'warm' && a.other === 'At your low repair estimate: looks like a good deal.' && flipCls({ ...d, repHigh: 30000 }).cls === 'hot' && /at your high repair estimate, \$50,000/.test(a.basis), 'C1 judged at the high repair estimate; a different answer at the low one is said');
  const one = R.rapidFireModel(make({ ...d, repLow: 50000 })).answer; ok(one.other === '' && !/high repair/.test(one.basis), 'C2 one repair figure: no second line'); }
{ const m = R.rapidFireModel(make({ price: 140000, repLow: 20000, repHigh: 30000, arv: 2350000 })), a = m.answer;
  ok(a.cls === 'hot' && /^Check this first: ARV \$2,350,000 is more than three times/.test(a.why) && m.warnings.some((w) => /more than three times/.test(w)) && a.said && m.warnings.filter((w) => w.startsWith(a.said)).length === 1, 'C3 a joined digit is questioned before it is praised, once: ' + a.why.slice(0, 90)); }
ok(R.rapidFireModel(make({ price: 200000 })).answer === null && R.rapidFireModel(make({ price: 200000, repLow: 5, repHigh: 1, arv: 300000 })).answer === null, 'C4 no answer until the screen is complete and valid');

console.log('— §E review round 19: edges and the faults it planted —');
const ans = (o, strat, br) => R.rapidFireModel(make(o, strat, br));
{ const HEAD = { hot: 'Looks Like a Good Deal', warm: 'Could Work — Look Closer', pass: 'Looks Like a Bad Deal' }, TAG = { hot: 'STRONG SIGNAL', warm: 'NEEDS REVIEW', pass: 'NOT A DEAL' };
  const all = Object.values(texts).flatMap((mp) => [...mp.values()]);
  ok(all.every(({ a }) => a.head === HEAD[a.cls] && a.tag === TAG[a.cls]), 'E1 each class wears its own heading and tag');
  const eg = [ans({ price: 180000, repLow: 0, repHigh: 0, arv: 215000 }), ans({ price: 200000, repLow: 0, repHigh: 0, rent: 2141 }, 'hold')].map((m) => ({ a: m.answer, m }));   // the review's own examples
  ok(eg.every(({ a }) => /would lose money if things slip a little\.$/.test(a.why)), 'E2a the review\'s two examples still say it: ' + eg.map(({ a }) => a.why).join(' | '));
  const slip = [...all, ...eg].filter(({ a }) => /if things slip a little\.$/.test(a.why) && a.cls === 'warm');
  const lost = slip.filter(({ a, m }) => a.said || !m.warnings.some((w) => /^Fails the stress check \(/.test(w)));
  ok(slip.length >= 3 && !lost.length && slip.every(({ a, m }) => !a.said && m.warnings.some((w) => /^Fails the stress check \(/.test(w))), 'E2 "if things slip a little" always keeps the warning that says how much (' + slip.length + ')' + lost.slice(0, 2).map((x) => ' ' + x.a.why + ' ' + JSON.stringify(x.m.warnings))); }
{ const d = { price: 240000, repLow: 10000, repHigh: 10000, arv: 250000 }, a = ans(d).answer, e = flipCls(d);
  ok(e.m.profit < 0 && a.why === 'Loses about $' + Math.round(-e.m.profit).toLocaleString('en-US') + ' (est.) at this price.', 'E3 a loss is printed once, with no second minus: ' + a.why); }
{ const d = { price: 200000, repLow: 10000, repHigh: 10000, rent: 2800 }, a = ans(d, 'hold').answer, e = ltrCls(d);
  ok(a.cls === 'hot' && a.why.includes('about $' + Math.round(e.m.cashFlowMo).toLocaleString('en-US') + ' a month'), 'E4 the monthly figure is the month\'s: ' + a.why); }
{ const d = { price: 100000, repLow: 40000, repHigh: 40000, arv: 200000, rent: 2300 }, a = ans(d, 'hold', true).answer, e = brrrCls(d);
  ok(e.m.capitalLeft > 1 && !/all of your cash/.test(a.why) && a.why.includes('about ' + e.m.cashRecoveredPct.toFixed(1) + '% of your cash'), 'E5 "all of your cash" only when all of it comes back: ' + a.why); }
{ let bars = 0, wrong = [];   // sweep the rent a dollar at a time across every bar
  for (let rent = 1200; rent <= 3200; rent++) for (const [s, b, o] of [['hold', false, { price: 243000, repLow: 0, repHigh: 0, rent }], ['hold', true, { price: 197000, repLow: 20000, repHigh: 20000, arv: 296000, rent }], ['hold', true, { price: 314000, repLow: 20000, repHigh: 20000, arv: 471000, rent: rent + 1500 }]]) {
    const w = ans(o, s, b).answer.why; if (/just under|just short/.test(w)) bars++;
    if (/little room \(DSCR 1\.2[05]\)\. .*strong from 1\.25/.test(w) && /DSCR 1\.25\)/.test(w) || /does not cover.*DSCR 1\.0/.test(w) || /\$0 a month/.test(w) || /DSCR -|−0\.00/.test(w) || /about just/.test(w)) wrong.push(rent + ': ' + w); }
  ok(bars > 0 && !wrong.length, 'E6 a figure that only just misses a bar says so (' + bars + ' seen)' + (wrong.length ? ' ' + wrong.slice(0, 3).join(' | ') : ''));
  const neg = ans({ price: 250000, repLow: 0, repHigh: 0, rent: 500 }, 'hold').answer.why; ok(/DSCR −0\.\d\d\)/.test(neg), 'E7 a negative ratio has a true minus sign: ' + neg); }
{ const i0 = ans({ price: 120000, repLow: 5000, repHigh: 5000, rent: 1500 }, 'hold').answer.basis, s = R.rfSetOverride(make({ price: 120000, repLow: 5000, repHigh: 5000, rent: 1500 }, 'hold'), 'hold', 'ins', 1200), i1 = R.rapidFireModel(s).answer.basis;
  ok(/The full analyzer will ask for your insurance cost\.$/.test(i0) && !/insurance/.test(i1) && !/insurance/.test(ans({ price: 165000, repLow: 30000, repHigh: 50000, arv: 300000 }).answer.basis), 'E8 a rental says the analyzer will ask for insurance, until it is entered'); }
ok(/m\.warnings\.filter\(\(w\) => !\(said && w\.startsWith\(said\)\)\)/.test(view), 'E9 the screen leaves out only the one repeated warning');

console.log('— §D the screen —');
ok(html.indexOf('id="rf-verdict"') > html.indexOf('id="rf-prompt"') && html.indexOf('id="rf-verdict"') < html.indexOf('id="rf-results"') && /<div class="verdict rf-verdict" id="rf-verdict" hidden>/.test(html), 'D1 the answer sits above the figures and starts hidden');
ok(/ans\.hidden = !a;/.test(view) && /escapeHtml\(a\.why\)/.test(view) && /m\.answer\.head \+ '\. ' \+ m\.answer\.why/.test(view), 'D2 it hides with the figures, is escaped, and a screen reader hears it first');
{ const fn = src.slice(src.indexOf('function rfJudge('), src.indexOf('function rfNumberChecks('));
  ok(!/cls\s*=\s*'|cls:\s*'/.test(fn) && ['flipVerdict(', 'ltrVerdict(', 'brrrVerdict(', 'strVerdictWithStress('].every((f) => fn.includes(f)), 'D3 Rapid Fire assigns no class of its own'); }
console.log(`rfanswer: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
