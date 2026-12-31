// 3.5.27 (review round 20 and the owner's BRRRR phone walk, 2026-12-31). Run: node tests/launch3527.test.mjs
import { readFileSync } from 'node:fs';
let pass = 0, fail = 0;
const ok = (c, name) => { if (c) pass++; else { fail++; console.log('FAIL', name); } };
const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const main = src('docs/src/js/main.js');

// Two windows: the real listener, run with a counted render.
{ const a = main.indexOf('let _slotStorageRender = 0;'), b = main.indexOf('\n});', a) + 4;
  ok(a > 0 && b > a, 'L1 the storage listener is found');
  let fire = null, renders = 0;
  new Function('window', 'clearTimeout', 'setTimeout', 'renderAllSlots', 'renderGuideMarketIntel', main.slice(a, b))(
    { addEventListener: (n, f) => { if (n === 'storage') fire = f; } }, () => {}, (f) => { f(); return 1; }, () => { renders++; }, () => {});
  const hit = (key) => { renders = 0; fire({ key }); return renders; };
  ok(hit('tier') === 1, 'L2 a plan change in another window redraws the regions here');
  ok(hit('primaryMarket') === 1 && hit('market_3') === 1 && hit(null) === 1, 'L3 a region change or a cleared store still does');
  ok(hit('activeSlot') === 0 && hit('tiers') === 0 && hit('dealfit_theme') === 0, 'L4 nothing else does'); }

// main.js guards the call with typeof, so a lost import would fail in silence.
{ const imp = [...main.matchAll(/import\s*\{([^}]*)\}\s*from\s*'\.\/tiers\.js'/g)].map(m => m[1].replace(/\/\/.*$/gm, '')).join(',').split(',').map(s => s.trim());
  ok(imp.includes('noteActiveSlot'), 'L5 main.js imports noteActiveSlot from tiers.js');
  ok(/export function noteActiveSlot\(/.test(src('docs/src/js/tiers.js')), 'L6 and tiers.js exports it'); }

{ const css = src('docs/src/css/styles.css');
  ok(/\.brow \.bl\{flex:1 1 55%;min-width:0\}/.test(css) && css.indexOf('.brow .bl{flex:1 1 55%') > css.indexOf('.brow{flex-wrap:wrap}'), 'L7 a long breakdown label wraps in its own column'); }
console.log(`launch3527: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
