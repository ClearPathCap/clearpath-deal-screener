// 3.5.26 (owner phone walk of the free plan, 2026-12-28). Run: node tests/freewalk3526.test.mjs
// A plan with fewer regions than the stored choice showed Charlotte highlighted and "Your selected region: Memphis, TN" below it.
import { readFileSync } from 'node:fs';
let pass = 0, fail = 0;
const ok = (c, name) => { if (c) pass++; else { fail++; console.log('FAIL', name); } };
const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const load = (n) => import('../docs/src/js/tiers.js?case=' + n + '&f=.js');   // a fresh page each time: nothing has been shown yet
const reset = (tier, slot) => { store.clear(); store.set('primaryMarket', 'charlotte-nc'); store.set('market_2', 'lake-murray-sc'); store.set('market_3', 'memphis-tn'); store.set('activeSlot', String(slot)); if (tier !== 'starter') store.set('tier', tier); };

{ reset('starter', 2); const t = await load(1);
  ok(t.getActiveMarketId() === 'charlotte-nc', 'W1 a stored region the plan does not unlock is not the selected region: ' + t.getActiveMarketId());
  reset('starter', 1); ok(t.getActiveMarketId() === 'lake-murray-sc', 'W2 a stored region the plan does unlock still is');
  reset('pro', 2); ok(t.getActiveMarketId() === 'memphis-tn', 'W3 the same choice counts on a plan that unlocks it');
  ok(store.get('activeSlot') === '2', 'W4 the stored choice is never rewritten'); }

// The screen's own routine and tiers.js must give the same region through every plan change without a reload.
{ const main = src('docs/src/js/main.js'), a = main.indexOf('let _activeSlot = (() => {'), b = main.indexOf('  // Build 6 slot buttons using per-slot storage keys', a);
  ok(a > 0 && b > a, 'W5 the region routine is found');
  const page = (t) => new Function('localStorage', 'document', 'getUnlockedSlotCount', 'getMarketForSlot', 'noteActiveSlot', 'nameDefaultMarketOptions',
    main.slice(a, b) + '\n}\nreturn { render: () => { renderMarketSlots("flip-slots", "flip"); return getMarketForSlot(_activeSlot); }, tap: setActiveSlot };')(
    globalThis.localStorage, { getElementById: () => ({}) }, t.getUnlockedSlotCount, t.getMarketForSlot, t.noteActiveSlot, () => {});
  reset('pro', 2); let t = await load(2), p = page(t);
  ok(p.render() === 'memphis-tn' && t.getActiveMarketId() === 'memphis-tn', 'W6 Pro: both say Memphis');
  store.delete('tier'); ok(p.render() === 'charlotte-nc' && t.getActiveMarketId() === 'charlotte-nc', 'W7 the plan drops to Starter: both say Charlotte');
  store.set('tier', 'pro'); { const shown = p.render(); ok(shown === t.getActiveMarketId(), 'W8 the plan returns without a reload: both still agree (' + shown + ' / ' + t.getActiveMarketId() + ')'); }
  p.tap(1); ok(p.render() === 'lake-murray-sc' && t.getActiveMarketId() === 'lake-murray-sc', 'W9 a tap moves both'); }

{ const flip = src('docs/src/js/flip.js'), a = flip.indexOf("  const missing = [];\n  if (!String(addr"), b = flip.indexOf('  return { items, assumed, lead', a);
  const note = new Function('addr', 'state', 'ptype', flip.slice(a, b) + '\nreturn missingText;');
  const one = note('123 Test st.', 'NC', '');
  ok(one === 'Optional, not entered: property type. You can add it under Property details; it travels with a saved deal and a funding hand-off.', 'W10 with the place entered, only the property type is asked for: ' + one);
  ok(/A city and state can adjust the tax estimate slightly\. You can add them/.test(note('', '', '')), 'W11 with no place entered the tax hint stays');
  ok(note('1 Main', 'NC', 'SFR') === '', 'W12 nothing missing, nothing said'); }
console.log(`freewalk3526: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
