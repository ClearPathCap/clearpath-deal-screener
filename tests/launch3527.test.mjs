// 3.5.27 (review round 20 and the owner's BRRRR phone walk, 2026-12-31). Run: node --import ./tests/_hooks/register-stubs.mjs tests/launch3527.test.mjs
import { readFileSync } from 'node:fs';
let pass = 0, fail = 0;
const ok = (c, name) => { if (c) pass++; else { fail++; console.log('FAIL', name); } };
const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const main = src('docs/src/js/main.js');

// Two windows: the real listener, run with a counted render.
{ const a = main.indexOf('let _slotStorageRender = 0;'), b = main.indexOf('\n});', a) + 4;
  ok(a > 0 && b > a, 'L1 the storage listener is found');
  let fire = null, renders = 0; const mark = { textContent: 'PRO' };
  new Function('window', 'clearTimeout', 'setTimeout', 'document', 'getActiveTier', 'renderAllSlots', 'renderGuideMarketIntel', main.slice(a, b))(
    { addEventListener: (n, f) => { if (n === 'storage') fire = f; } }, () => {}, (f) => { f(); return 1; }, { querySelectorAll: (q) => (q === '.tier-badge' ? [mark] : []) }, () => 'investor', () => { renders++; }, () => {});
  const hit = (key) => { renders = 0; fire({ key }); return renders; };
  ok(hit('tier') === 1 && mark.textContent === 'INVESTOR', 'L2 a plan change in another window redraws the plan badge and the regions here');
  ok(hit('primaryMarket') === 1 && hit('market_3') === 1 && hit(null) === 1, 'L3 a region change or a cleared store still does');
  ok(hit('activeSlot') === 0 && hit('tiers') === 0 && hit('dealfit_theme') === 0, 'L4 nothing else does'); }

// main.js guards the call with typeof, so a lost import would fail in silence.
{ const imp = [...main.matchAll(/import\s*\{([^}]*)\}\s*from\s*'\.\/tiers\.js'/g)].map(m => m[1].replace(/\/\/.*$/gm, '')).join(',').split(',').map(s => s.trim());
  ok(imp.includes('noteActiveSlot'), 'L5 main.js imports noteActiveSlot from tiers.js');
  ok(/export function noteActiveSlot\(/.test(src('docs/src/js/tiers.js')), 'L6 and tiers.js exports it'); }

{ const css = src('docs/src/css/styles.css');
  ok(/\.brow \.bl\{flex:1 1 40%;min-width:0;overflow-wrap:break-word\}/.test(css) && css.indexOf('.brow .bl{flex:1 1 40%') > css.indexOf('.brow{flex-wrap:wrap}'), 'L7 a long breakdown label wraps in its own column');
  ok((css.match(/\.brow\{[^}]*flex-wrap/g) || []).length === 1, 'L8 one rule decides the wrapping of a breakdown row'); }

// Review 21: a plan that drops and comes back must bring the chosen region back, in every window, and only this window's own choice.
{ const store = new Map();
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const a = main.indexOf('let _activeSlot = (() => {'), b = main.indexOf('  // Build 6 slot buttons using per-slot storage keys', a);
  const fa = main.indexOf('function syncStaleWatch(type, result) {'), fin = 'const RESULTS_ID = {}, staleSignature = {}, formSignature = () => "s", setStaleUI = () => {}, clearStaleWatch = () => {}, CLEAR_RESULT = { page: () => {} };\n'
    + main.slice(fa, main.indexOf('\n}', fa) + 2) + '\n';
  const open = async (n) => { const t = await import('../docs/src/js/tiers.js?w=' + n + '&f=.js');
    const p = new Function('localStorage', 'document', 'getUnlockedSlotCount', 'getMarketForSlot', 'noteActiveSlot', 'nameDefaultMarketOptions',
      fin + main.slice(a, b) + '\n}\nreturn { draw: () => { renderMarketSlots("flip-slots", "flip"); return getMarketForSlot(_activeSlot); }, tap: setActiveSlot, analyze: syncStaleWatch };')(
      globalThis.localStorage, { getElementById: () => ({ style: {} }) }, t.getUnlockedSlotCount, t.getMarketForSlot, t.noteActiveSlot, () => {});
    return { tap: p.tap, analyze: p.analyze, see: () => { const shown = p.draw(), says = t.getActiveMarketId(); return shown === says ? shown : shown + ' / ' + says; } }; };
  store.set('primaryMarket', 'charlotte-nc'); store.set('market_2', 'lake-murray-sc'); store.set('market_3', 'memphis-tn'); store.set('activeSlot', '2'); store.set('tier', 'pro');
  const A = await open(1), B = await open(2);
  ok(A.see() === 'memphis-tn' && B.see() === 'memphis-tn', 'L9 both windows start on Memphis');
  store.delete('tier'); ok(A.see() === 'charlotte-nc' && B.see() === 'charlotte-nc', 'L10 the plan drops: both show the first region');
  store.set('tier', 'pro'); ok(A.see() === 'memphis-tn' && B.see() === 'memphis-tn', 'L11 the plan comes back: both return to Memphis (' + A.see() + ', ' + B.see() + ')');
  A.tap(1); ok(A.see() === 'lake-murray-sc' && B.see() === 'memphis-tn', 'L12 a tap in one window never moves the other');
  store.delete('tier'); A.see(); B.see(); B.tap(0); store.set('tier', 'pro'); ok(B.see() === 'charlotte-nc', 'L13 a region picked while the plan was down is the choice that stays');
  // Recheck 21: analyze on the region shown while the choice is locked, then sign in: the finished result keeps its region.
  store.set('activeSlot', '2'); store.delete('tier'); const C = await open(3); C.see(); C.analyze('page', null); store.set('tier', 'pro');
  ok(C.see() === 'memphis-tn', 'L15 an analysis that did not finish changes nothing');
  store.delete('tier'); C.see(); C.analyze('page', {}); store.set('tier', 'pro');
  ok(C.see() === 'charlotte-nc' && store.get('activeSlot') === '2', 'L16 the region of a finished analysis stays when the plan arrives, and the stored choice is not rewritten (' + C.see() + ')');
  A.tap(2); store.delete('market_3'); ok(A.see() === 'charlotte-nc', 'L14 a chosen region that was emptied falls back to the first'); }
console.log(`launch3527: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
