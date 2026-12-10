// Guided underwriting steps (owner direction 2026-12-10) — layer checks.
// Run: node --import ./tests/_hooks/register-stubs.mjs tests/uwsteps.test.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const page = readFileSync(join(here, '..', 'docs', 'index.html'), 'utf8');
const S = await import('../docs/src/js/uwSteps.js');
const F = await import('../docs/src/js/finance.js');
let pass = 0, fail = 0;
const ok = (c, n) => { if (c) pass++; else { fail++; console.log('FAIL', n); } };
const near = (a, b) => Math.abs(a - b) < 1e-6;
const flip = page.slice(page.indexOf('id="page-flip"'), page.indexOf('id="flip-results"') + 200);
// S1 every step 1–7 has blocks, and the step list is the owner's seven.
const M = S.UW_STEP_MAP;
const stepsUsed = [...Object.values(M.byId), ...Object.values(M.byField), M.analyzeButtons, ...Object.values(M.labels)];
ok([1, 2, 3, 4, 5, 6, 7].every(n => stepsUsed.includes(n)) && S.UW_STEPS.length === 7 && S.UW_STEPS.map(s => s.title).join('|') === 'Property & market|Price & ARV|Rehab|Financing|Timeline & holding|Profit target|Results', 'S1 seven steps, each with its blocks');
// S2 every Fix & Flip input is a mapped field or sits inside a mapped block (no field is unreachable in step mode).
{ const ids = [...flip.matchAll(/<(?:input|select)\b[^>]*\bid="([^"]+)"/g)].map(m => m[1]).filter(id => !/^rf-/.test(id));
  const blocks = Object.keys(M.byId).map(id => { const a = flip.indexOf('id="' + id + '"'); const tag = flip.lastIndexOf('<', a); const name = flip.slice(tag + 1).match(/^\w+/)[0];
    const close = name === 'details' ? flip.indexOf('</details>', a) : a + 1; return [a, close]; });
  const bad = ids.filter(id => { if (id in M.byField) return false; const i = flip.indexOf('id="' + id + '"'); return !blocks.some(([a, b]) => i > a && i < b); });
  ok(bad.length === 0 && ids.length >= 20, 'S2 every input is a mapped field or inside a mapped block (' + ids.length + ' inputs; ' + (bad.join(',') || 'none outside') + ')'); }
// S3 the page markup is unchanged by the layer (no attribute, anchor or moved field in index.html).
ok((page.match(/id="f-ask"/g) || []).length === 1 && !/data-uw-step|uw-anchor/.test(page), 'S3 index.html carries no step markup; fields stay single and in place');
// S4 the live preview uses the analyzer's reading rules and the same engine (Rock Hill, 85% / 100%).
{ const raw = { 'f-ask': '135,000', 'f-arv': '230,000', 'f-rep': '50,000', 'f-hold': '8', 'f-cc1': '2', 'f-cc2': '8', 'f-carry': '500', 'f-target': '30,000', 'f-rate': '11', 'f-points': '3', 'f-lev-p': '85', 'f-lev-r': '100', 'f-loan': '' };
  const p = S.flipPreview(raw);
  const e = F.computeFlip({ ask: 135000, arv: 230000, rep: 50000, hold: 8, cc1: 0.02, cc2: 0.08, carry: 500, rate: 0.11, points: 0.03, levPurchase: 85, levRehab: 100 });
  const g = F.flipNegotiationGuidance({ ask: 135000, arv: 230000, rep: 50000, hold: 8, cc1: 0.02, cc2: 0.08, carry: 500, rate: 0.11, points: 0.03, levPurchase: 85, levRehab: 100, target: 30000 });
  ok(near(p.profit, e.profit) && Math.round(p.profit) === 2876 && p.loan === 164750 && Math.round(p.walkAway) === Math.round(g.walkAway) && Math.round(p.walkAway) === 110516,
     'S4 preview = engine: profit $2,876, loan $164,750, walk-away $110,516 (Aaron\'s benchmark)'); }
// S5 the analyzer's fallbacks: blanks read as 5 months / 2% / 5% / $900 / $40,000 / 10% / 3 pts; an entered zero only with provenance.
{ const p = S.flipPreview({ 'f-ask': '200,000', 'f-arv': '320,000', 'f-rep': '30,000' });
  const e = F.computeFlip({ ask: 200000, arv: 320000, rep: 30000, hold: 5, cc1: 0.02, cc2: 0.06, carry: 900 });   // final review C: blank selling = 6%
  const z = S.flipPreview({ 'f-ask': '200,000', 'f-arv': '320,000', 'f-rep': '30,000', 'f-carry': '0' }, id => id === 'f-carry');
  ok(near(p.profit, e.profit) && p.target === 40000 && near(z.holdCost, 0) && S.flipPreview({ 'f-ask': '', 'f-arv': '320,000' }) === null,
     'S5 blanks follow the analyzer\'s fallbacks (selling 6%); an entered $0 holding cost is honoured; no price → no preview'); }
// S6 summaries and completion read the fields.
{ const v = (id) => ({ 'f-ask': '135,000', 'f-arv': '230,000', 'f-rep': '', 'f-city': 'Rock Hill', 'f-state': 'SC', 'f-lev-p': '85', 'f-lev-r': '100', 'f-hold': '8', 'f-carry': '715', 'f-cc2': '8', 'f-target': '30,000' }[id] || '');
  const s = S.stepSummaries(v);
  ok(s[1] === 'Rock Hill, SC' && s[2] === '$135,000 · ARV $230,000' && s[3] === 'Needed' && s[4] === '85% of price + 100% of rehab' && s[5] === '8 mo · $715/mo · sell 8%' && s[6] === '$30,000'
     && S.stepComplete(2, v) && !S.stepComplete(3, v), 'S6 step summaries and completion');
}
// S7 Rapid Fire stays its own single screen: the layer never touches the Rapid Fire page or its card.
ok(!/rf-entry[^>]*data-uw-step/.test(page) && !/page-rapid[^>]*uw-/.test(page), 'S7 Rapid Fire untouched (its card shows on every step)');
// S8 (final review L-2) the live result is withheld while repairs are blank; a typed 0 is an answer.
ok(S.liveBlockedBy({ 'f-rep': '' }) === 'repairs' && S.liveBlockedBy({ 'f-rep': '  ' }) === 'repairs' && S.liveBlockedBy({ 'f-rep': '0' }) === null && S.liveBlockedBy({ 'f-rep': '50,000' }) === null,
   'S8 no live profit while the repair budget is blank; "0" and a figure are answers');
// S9 (final review D1) Analyze accepts a typed $0 repair budget, and a refused Analyze on Results shows the step that needs attention.
{ const mainSrc = readFileSync(join(here, '..', 'docs', 'src', 'js', 'main.js'), 'utf8'), stepsSrc = readFileSync(join(here, '..', 'docs', 'src', 'js', 'uwSteps.js'), 'utf8');
  const zeroRe = /^\$?\s*0+(?:\.0+)?$/;
  ok(/const zeroRepairs = f\.id === 'f-rep' && \/\^\\\$\?\\s\*0\+\(\?:\\\.0\+\)\?\$\/\.test\(val\.replace\(\/,\/g, ''\)\);/.test(mainSrc) && /\(parseComma\(val\) === 0 && !zeroRepairs\)/.test(mainSrc)
     && ['0', '$0', '0.00', '0,000'.replace(/,/g, '')].every(v => zeroRe.test(v)) && !zeroRe.test('') && !zeroRe.test('10')
     && /querySelector\('\[aria-invalid="true"\], \.field-error'\)/.test(stepsSrc), 'S9 a typed $0 repair budget passes the required check; a refused Analyze jumps to the blocking step'); }
// S10 (final review A, D) the live result follows every change: each step change re-renders it, and the code paths that fill or
// clear the form without input events (review, Clear & New Deal, arriving from Rapid Fire) call uwRefresh; the repair gate is wired.
{ const mainSrc = readFileSync(join(here, '..', 'docs', 'src', 'js', 'main.js'), 'utf8'), stepsSrc = readFileSync(join(here, '..', 'docs', 'src', 'js', 'uwSteps.js'), 'utf8');
  ok(/renderNav\(\); renderLive\(\);/.test(stepsSrc) && /export function uwRefresh\(\) \{ if \(_on\) \{ renderLive\(\); renderNav\(\); \} \}/.test(stepsSrc)
     && (mainSrc.match(/if \(typeof uwRefresh === 'function'\) uwRefresh\(\);/g) || []).length === 2 && /if \(page\.classList\.contains\('active'\)\) uwRefresh\(\);/.test(stepsSrc)
     && /if \(liveBlockedBy\(\{ 'f-rep': /.test(stepsSrc), 'S10 the live result re-renders on step changes, after a review or Clear & New Deal and on arrival; the repair gate is wired'); }
// S11 (final review C) a blank Selling costs field reads as the 6% default in the preview, as in the analyzer; a typed 5 stays 5.
{ const a = S.flipPreview({ 'f-ask': '200,000', 'f-arv': '320,000', 'f-rep': '30,000', 'f-cc2': '' }), b = S.flipPreview({ 'f-ask': '200,000', 'f-arv': '320,000', 'f-rep': '30,000', 'f-cc2': '6' }), c = S.flipPreview({ 'f-ask': '200,000', 'f-arv': '320,000', 'f-rep': '30,000', 'f-cc2': '5' });
  ok(Math.abs(a.sellCost - 19200) < 1e-6 && Math.abs(a.profit - b.profit) < 1e-6 && Math.abs(c.sellCost - 16000) < 1e-6, 'S11 blank selling = 6% ($19,200 on $320,000); a typed 5% stays 5%'); }
console.log(`uwsteps: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
