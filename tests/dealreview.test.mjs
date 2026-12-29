// ─── Saved-deal review suite — "Review & Re-analyze" → "Update Saved Deal" ────
// Owner law (2026-09-05): a saved deal is a historical analysis snapshot; code
// updates never rewrite it; the user may explicitly review and re-analyze it
// with current DealFit; nothing persisted changes until the user taps Update
// Saved Deal. Executes the REAL main.js (reviewDeal, prefill, banner, Save
// wrapper), pipeline.js (review state + in-place update), storage.js, the four
// REAL analyzers (flip.js / rental.js / ltr.js / brrr.js) and finance under
// node:module hooks with a DOM stub whose 'input' events fire.
// Acceptance case: Aaron's persisted Orange Street LTR record (vacancy 5) →
// review → 7 → Analyze → current 7% numbers → Update.
// Run: node --import ./tests/_hooks/register-stubs.mjs tests/dealreview.test.mjs
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const JS = pathToFileURL(join(ROOT, 'docs', 'src', 'js') + '/').href;

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('  FAIL: ' + msg); } };
const tick = () => new Promise(r => setTimeout(r, 0));
const near = (a, b, eps = 0.01) => Math.abs(a - b) <= eps;

globalThis.__authState = { signedIn: true, email: 'qa@local.test' };
let rpcCalls = [];
globalThis.__rpc = async () => ({ data: null, error: null });
globalThis.__supabaseStub = { rpc: (name, args) => { rpcCalls.push({ name, args: JSON.parse(JSON.stringify(args ?? null)) }); return globalThis.__rpc(name, args); } };
globalThis.__tier = 'pro';
globalThis.__activeMarket = 'bridgeport-ct';
const SLOTS = ['bridgeport-ct', 'charlotte-nc'];
const LABELS = { 'bridgeport-ct': 'Bridgeport, CT', 'charlotte-nc': 'Charlotte, NC' };

const STUBS = {
  'supabaseClient.js': `export const supabase = globalThis.__supabaseStub;`,
  'auth.js': `export const entitlementStatus = () => (globalThis.__entitlementStatus || 'verified'); 
    export const isSignedIn = () => globalThis.__authState.signedIn; export const getUserId = () => globalThis.__authState.uid || '';
    export const getUserEmail = () => globalThis.__authState.email;
    const L = []; export const onAuthChange = f => L.push(f);
    globalThis.__notifyAuth = () => L.forEach(f => { try { f(); } catch {} });
    export const initAuthAndEntitlement = async () => { globalThis.__notifyAuth(); };
    export const sendOtpCode = async () => ({ ok: true, msg: '' });
    export const verifyOtpCode = async () => ({ ok: true, msg: '' });
    export const signOutAccount = async () => {};
    export const redeemServerCode = async () => ({ ok: false, msg: '' });
    export const syncEntitlement = async () => 'pro';`,
  'clearpath.js': `export const getPipelineFundingButtonHTML = () => '';
    export const maybeShowFundingButton=()=>{},handlePipelineFundingClick=()=>{},getFundingLabel=()=>'';
    export const parseCityState=()=>({}),addressHandoff=()=>({});   // Wave A · A1 import surface (real parser proven in handoffutil / addrfields)`,
  'tiers.js': `export const getActiveTier = () => globalThis.__tier;
    const SLOTS = ${JSON.stringify(SLOTS)}; const LABELS = ${JSON.stringify(LABELS)};
    export const isDevMode=()=>false,setDevTier=()=>{},setCachedTier=()=>{},devModeVisible=()=>false,
    migrateMarketStorage=()=>{},redeemCode=()=>({ok:false}),hasSelectedMarkets=()=>true,
    getMarketSlots=()=>SLOTS.slice(),getMarketForSlot=(i)=>SLOTS[i]||'',setMarketSlot=()=>{},getPrimaryMarket=()=>SLOTS[0],
    getMarket2=()=>SLOTS[1],completePrimarySelection=()=>{},recordSlotChange=()=>{},applyServerLock=()=>{},isSlotLocked=()=>false,
    slotLockedUntilDate=()=>null,slotWillLockUntilDate=()=>'',getUnlockedSlotCount=()=>2,
    isMarketUnlocked=()=>true,getMarketLabel=(x)=>LABELS[x]||x,noteActiveSlot=()=>{},getActiveMarketId=()=>globalThis.__activeMarket;`,
  'marketIntel.js': `export const fetchMarketIntel = async () => new Map();`,
  'install.js': `export const openInstall=()=>{},triggerInstall=()=>{},initInstallHint=()=>{},consumeInstallLink=()=>false,openInstallFromLink=()=>{};`,
  'share.js': `export const openShareApp=()=>{},shareDeal=()=>{};`,
  'marketSync.js': `export const hydrateMarketsOnAuth=async()=>({status:'signed-out',pulled:0,pushed:0}),
    pushMarketChange=async()=>({ok:true,local:true}), purgeForeignMarketSlots=()=>0;`,
};
registerHooks({
  resolve(spec, ctx, next) {
    const base = spec.split('/').pop();
    if (STUBS[base] && ctx.parentURL && ctx.parentURL.includes('/docs/src/js/')) return { url: 'stub:' + base, shortCircuit: true };
    return next(spec, ctx);
  },
  load(url, ctx, next) {
    if (url.startsWith('stub:')) return { format: 'module', source: STUBS[url.slice(5)], shortCircuit: true };
    if (url.startsWith('file:') && url.includes('/docs/src/js/')) return { format: 'module', source: readFileSync(fileURLToPath(url), 'utf8'), shortCircuit: true };
    return next(url, ctx);
  },
});

// ── DOM stub with working input events ───────────────────────────────────────
const elements = new Map();
const currencyEls = [];
function makeEl(id) {
  const L = {};
  return {
    id, value: '', textContent: '', innerHTML: '', style: {}, disabled: false, checked: false, dataset: {}, attrs: {}, className: '',
    parentNode: null, children: [], firstChild: null,
    classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); },
      toggle(c, f) { if (f === undefined) { this._s.has(c) ? this._s.delete(c) : this._s.add(c); } else { f ? this._s.add(c) : this._s.delete(c); } },
      contains(c) { return this._s.has(c); } },
    setAttribute(n, v) { this.attrs[n] = String(v); }, getAttribute(n) { return n in this.attrs ? this.attrs[n] : null; }, removeAttribute(n) { delete this.attrs[n]; },
    hasAttribute(n) { return n in this.attrs; },
    addEventListener(t, f) { (L[t] || (L[t] = [])).push(f); }, removeEventListener() {},
    // flip.js dispatches a real `new Event('input')` (read-only target) — tolerate both shapes.
    dispatchEvent(ev) { try { if (!ev.target) ev.target = this; } catch {} (L[ev.type] || []).forEach(f => f.call(this, ev)); return true; },
    focus() {}, blur() {}, select() {}, scrollIntoView() {}, closest() { return null; }, appendChild(c) { this.children.push(c); return c; },
    insertAdjacentElement() {}, insertAdjacentHTML() {}, before() {}, after() {}, prepend() {}, append() {}, remove() {},
    querySelector() { return null; }, querySelectorAll() { return []; }, getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0, right: 0, bottom: 0 }; },
  };
}
const el = id => { if (!elements.has(id)) elements.set(id, makeEl(id)); return elements.get(id); };
const html = readFileSync(join(ROOT, 'docs', 'index.html'), 'utf8');
for (const m of html.matchAll(/<input\b([^>]*)>/g)) {
  const attrs = m[1];
  const id = (attrs.match(/\bid="([^"]+)"/) || [])[1]; if (!id) continue;
  const e = el(id);
  const v = (attrs.match(/\bvalue="([^"]*)"/) || [])[1]; if (v !== undefined) e.value = v;
  e.defaultValue = v !== undefined ? v : '';           // the HTML value attribute, as in a browser
  if (/\bdata-currency\b/.test(attrs)) { e.attrs['data-currency'] = ''; currencyEls.push(e); }
}
// Real option lists for the selects the review touches (property type).
for (const m of html.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/g)) {
  const id = (m[1].match(/\bid="([^"]+)"/) || [])[1]; if (!id) continue;
  const e = el(id);
  e.options = [...m[2].matchAll(/<option\b([^>]*)>([^<]*)<\/option>/g)].map(o => ({ value: (o[1].match(/\bvalue="([^"]*)"/) || [])[1] ?? o[2].trim(), text: o[2].trim() }));
  if (e.options.length && !e.value) e.value = e.options[0].value;
}
globalThis.document = {
  getElementById: el,
  querySelectorAll: (sel) => sel === '[data-currency]' ? currencyEls.slice() : [],
  querySelector: () => null, createElement: t => makeEl('_' + t + '_' + Math.random()), body: makeEl('body'), documentElement: makeEl('html'),
  addEventListener() {}, removeEventListener() {}, activeElement: null,
};
globalThis.window = globalThis;
globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
globalThis.scrollTo = () => {};
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
for (const [k, val] of Object.entries({
  navigator: { userAgent: 'node', standalone: false, share: undefined, clipboard: { writeText: async () => {} } },
  location: { hash: '', search: '', href: 'http://localhost/', pathname: '/', origin: 'http://localhost' },
  history: { replaceState() {}, pushState() {} },
})) { try { Object.defineProperty(globalThis, k, { value: val, configurable: true, writable: true }); } catch {} }
globalThis.alert = () => {};
const store = new Map([['primaryMarket', 'bridgeport-ct'], ['market_2', 'charlotte-nc'], ['hasSelectedMarkets', '1'], ['activeSlot', '0']]);
globalThis.localStorage = { getItem: k => store.has(k) ? store.get(k) : null, setItem(k, v) { store.set(k, String(v)); }, removeItem(k) { store.delete(k); }, clear() { store.clear(); } };
let toasts = [];
globalThis.showToast = (m) => toasts.push(m);
globalThis.openUpgrade = () => {};
globalThis.confirm = () => true;
globalThis.open = () => null;

const typed = (id, v) => { const e = el(id); e.value = v; e.dispatchEvent({ type: 'input', isTrusted: true }); return e.value; };

const storage  = await import(JS + 'storage.js');
const pipeline = await import(JS + 'pipeline.js');
const ltr      = await import(JS + 'ltr.js');
const rental   = await import(JS + 'rental.js');
const brrr     = await import(JS + 'brrr.js');
const flip     = await import(JS + 'flip.js');
const F        = await import(JS + 'finance.js');
await import(JS + 'main.js');
await tick();

const v  = (id) => String(el(id).value);
const ue = (id) => el(id).dataset.userEdited === '1';
const snapshot = () => JSON.stringify(storage.getDeals());
const saveCalls = () => rpcCalls.filter(c => c.name === 'save_pipeline').length;

// ── Fixtures ──────────────────────────────────────────────────────────────────
// Aaron's persisted Orange Street record (read-only SELECT on user_pipeline, 2026-09-05).
const ORANGE = { id: 1788568627683, cls: 'warm', type: 'ltr', name: 'Orange Street, Bridgeport, CT', notes: '', date: 'Sep 4, 2026',
  savedAt: '2026-09-05T00:37:07.692Z', verdict: 'Dig Deeper & Negotiate', market: 'bridgeport-ct', marketLabel: 'Bridgeport, CT',
  stats: [{ l: 'DSCR', v: '1.25' }, { l: 'CoC', v: '3.6%' }, { l: 'Cash Flow', v: '$540' }],
  data: { cc: 2, pm: 8, EGI: 68400, NOI: 49984, cls: 'warm', coc: 3.594636016481197, grm: 9.026388888888889, hoa: 0, hot: false, ins: 2300,
    ltv: 75, tax: 7044, vac: 5, addr: '73 Orange Street, Bridgeport, CT 06607', band: '1-4', down: 25, dscr: 1.2526950086051216, loan: 487425,
    rate: 7.25, rent: 6000, type: 'ltr', amort: 30, capex: 5, maint: 5, price: 649900, ptype: '2–4 Unit', units: 3,
    debtYr: 39901.172796766616, points: 1, rentYr: 72000, target: 8, capRate: 7.69102938913679, downAmt: 162475,
    verdict: 'Dig Deeper & Negotiate', capexRes: 3600, insStatus: 'valid', taxStatus: 'valid', cashFlowMo: 540.2356002694487,
    cashFlowYr: 6482.827203233384, onePctRule: 0.9232189567625788, cashToClose: 180347.25, marginOfSafety: 'fails' } };
const STR = { id: 7201, name: '5 Beach Rd — Myrtle Beach', type: 'rental', verdict: 'Solid STR', cls: 'warm', notes: 'seasonal', date: 'Sep 1, 2026', savedAt: '2026-09-01T12:00:00.000Z',
  data: { type: 'rental', addr: '5 Beach Rd, Myrtle Beach, SC', price: 400000, down: 20, rent: 60000, occ: 65, mgmt: 3, pm: 10, tax: 4000, maint: 3000, furnish: 20000, tgtCoc: 6, interestRate: 0.0675,
    cashflow: 5000, coc: 5.2, capRate: 7.5, noi: 30000, debt: 25000, downAmt: 80000, grm: 6.7, dscr: 1.2 },
  stats: [{ l: 'CoC', v: '5.2%' }, { l: 'Cap', v: '7.5%' }, { l: 'Cash Flow', v: '$5,000' }] };
const BRRR = { id: 7301, name: '77 Birch St', type: 'brrr', verdict: 'Partial BRRRR — Capital Trapped or Tight', cls: 'warm', notes: '', date: 'Sep 2, 2026', savedAt: '2026-09-02T12:00:00.000Z',
  data: { type: 'brrr', addr: '77 Birch St, Charlotte, NC', price: 250000, rehab: 40000, arv: 380000, rent: 2600, units: 1, band: '1-4', contingency: 15, cc: 2, hold: 6, carry: 600,
    acqLoan: 200000, acqRate: 10, acqPoints: 2, refiLtv: 75, refiRate: 7, refiAmort: 30, reficost: 3, season: 6, vac: 5, tax: 3000, ins: 1200, hoa: 0, maint: 5, pm: 8, capex: 5, targetDscr: 1.25, ptype: 'SFR' },
  stats: [] };
const FLIP = { id: 7401, name: '412 Oak St — Lexington', type: 'flip', verdict: 'Strong Flip Candidate', cls: 'hot', notes: 'roof', date: 'Aug 30, 2026', savedAt: '2026-08-30T12:00:00.000Z',
  data: { type: 'flip', addr: '412 Oak St, Lexington SC', ask: 200000, arv: 320000, rep: 30000, hold: 5, cc1: 2, cc2: 5, carry: 900, target: 40000, sqft: 1400, self: false,
    loan: 150000, rate: 0.10, points: 0.03, repSource: 'manual', repEstimate: null, profit: 42000, roi: 17, maxOffer: 170000 },
  stats: [] };

globalThis.__rpc = async () => ({ data: null, error: null });
await storage.hydratePipeline();
await storage.saveDeals([ORANGE, STR, BRRR, FLIP]);
rpcCalls = [];
const BASELINE = snapshot();
ok(storage.getDeals().length === 4, 'S0 four saved deals seeded (LTR = Aaron\'s Orange Street record)');

// ── §A · Review & Re-analyze on Orange Street (LTR) — no analysis, no mutation ──
console.log('— §A Review & Re-analyze: LTR (Orange Street) —');
el('ltr-results').style.display = 'block';   // stale result panel from a previous analysis
const r0 = globalThis.reviewDeal(ORANGE.id);
ok(r0.status === 'reviewing' && r0.type === 'ltr', `A1 reviewDeal enters review mode (${JSON.stringify(r0)})`);
ok(pipeline.getReviewingDealId() === ORANGE.id, 'A2 pending-update state carries the deal id');
ok(el('page-rental').classList.contains('active') && el('rental-view-ltr').style.display === '', 'A3 navigated to Rentals → Long-Term');
ok(el('ltr-results').style.display === 'none' && el('ltr-funding-btn').innerHTML === '', 'A4 stale result + funding area hidden — nothing analyzed yet');
ok(ltr.getLastLtrResult() === null, 'A5 NO automatic Analyze ran');
const expectLtr = { 'l-addr': '73 Orange Street, Bridgeport, CT 06607', 'l-price': '649,900', 'l-rent': '6,000', 'l-units': '3', 'l-down': '25', 'l-vac': '5', 'l-tax': '7,044',
  'l-ins': '2,300', 'l-hoa': '0', 'l-maint': '5', 'l-pm': '8', 'l-capex': '5', 'l-rate': '7.25', 'l-amort': '30', 'l-points': '1', 'l-cc': '2', 'l-target': '8', 'l-ptype': '2–4 Unit' };
const badLtr = Object.entries(expectLtr).filter(([id, want]) => v(id) !== want).map(([id, want]) => `${id}=${v(id)}≠${want}`);
ok(badLtr.length === 0, 'A6 every persisted raw input hydrates: ' + (badLtr.join(', ') || 'all 18 match'));
ok(v('l-vac') === '5', 'A7 the stored 5% vacancy is VISIBLE for review (Orange Street acceptance step 3)');
ok(['l-price', 'l-rent', 'l-vac', 'l-down', 'l-tax', 'l-units', 'l-pm'].every(ue), 'A8 hydrated values are marked user-edited (protected)');
ok(el('l-units').dataset.band === '1-4', 'A9 band memory seeded from the saved units (band sync stays quiet)');
ok(v('ltr-deal-name') === ORANGE.name && v('ltr-notes') === '', 'A10 name + notes carried from the saved deal');
ok(el('ltr-review-banner').style.display === 'block' && /Reviewing “Orange Street, Bridgeport, CT”/.test(el('ltr-review-banner').innerHTML) && /will not change until you tap/.test(el('ltr-review-banner').innerHTML), 'A11 banner explains the law');
ok(el('ltr-save-btn').textContent === 'Update Saved Deal', 'A12 Save reads "Update Saved Deal"');
ok(snapshot() === BASELINE && saveCalls() === 0, 'A13 saved deal unchanged, zero saves');

// presets / band defaults cannot clobber the hydrated values
globalThis.switchRentalView('ltr'); globalThis.handleSlotClick(1, 'charlotte-nc'); globalThis.handleSlotClick(0, 'bridgeport-ct');
el('l-units').dispatchEvent({ type: 'input', isTrusted: true });
const badClobber = Object.entries(expectLtr).filter(([id, want]) => v(id) !== want).map(([id]) => id);
ok(badClobber.length === 0, 'A14 sub-tab re-render, market switch and a units event leave every hydrated value alone: ' + (badClobber.join(', ') || 'none moved'));
ok(snapshot() === BASELINE, 'A15 …and the snapshot is still untouched');

// ── §B · user corrects vacancy → Analyze → current numbers, still nothing persisted ──
console.log('— §B correct 5 → 7, Analyze (current DealFit) —');
typed('l-vac', '7');
globalThis.analyzeLtr();
const r7 = ltr.getLastLtrResult();
ok(r7 && r7.vac === 7 && near(r7.EGI, 66960) && near(r7.NOI, 48659.2, 0.5), `B1 current engine at 7%: EGI ${r7 && r7.EGI} / NOI ${r7 && r7.NOI && r7.NOI.toFixed(1)}`);
ok(r7 && near(r7.dscr, 1.2195, 0.001) && near(r7.coc, 2.86, 0.01) && near(r7.cashFlowYr, 5158.03, 0.5) && near(r7.cashFlowMo, 429.84, 0.5), `B2 DSCR ${r7 && r7.dscr.toFixed(3)} · CoC ${r7 && r7.coc.toFixed(2)}% · CF ${r7 && r7.cashFlowYr.toFixed(0)}/yr ${r7 && r7.cashFlowMo.toFixed(0)}/mo`);
ok(r7 && r7.verdict === 'Dig Deeper & Negotiate' && r7.cls === 'warm', 'B3 verdict: Dig Deeper & Negotiate (warm)');
ok(r7 && near(r7.cashToClose, 180347.25), 'B4 cash to close $180,347.25');
ok(snapshot() === BASELINE && saveCalls() === 0, 'B5 analyzing does NOT persist — snapshot unchanged, zero saves');
ok(pipeline.getReviewingDealId() === ORANGE.id && el('ltr-save-btn').textContent === 'Update Saved Deal', 'B6 still in review mode after Analyze');
ok(v('ltr-deal-name') === ORANGE.name, 'B7 the deal name was not overwritten by the auto-name helper');

// ── §C · Update Saved Deal — same id, provenance kept, fresh inputs + outputs ──
console.log('— §C Update Saved Deal —');
el('ltr-notes').value = 'Re-analyzed at 7% vacancy';
const upd = await globalThis.saveDeal('ltr');
ok(upd && upd.status === 'saved' && upd.mode === 'updated' && upd.id === ORANGE.id, `C1 outcome ${JSON.stringify(upd)}`);
const deals = storage.getDeals();
ok(deals.length === 4 && deals.filter(d => d.id === ORANGE.id).length === 1, 'C2 same record count — updated in place, no duplicate');
const o2 = deals.find(d => d.id === ORANGE.id);
ok(o2.data.vac === 7 && near(o2.data.EGI, 66960) && near(o2.data.NOI, 48659.2, 0.5) && near(o2.data.dscr, 1.2195, 0.001), 'C3 persisted raw inputs + derived outputs are the reviewed 7% analysis');
ok(o2.name === ORANGE.name && o2.notes === 'Re-analyzed at 7% vacancy', 'C4 name preserved; notes changed only because the user edited them');
ok(o2.date === ORANGE.date && o2.savedAt === ORANGE.savedAt && o2.market === ORANGE.market && o2.marketLabel === ORANGE.marketLabel, 'C5 original saved/created provenance preserved (date, savedAt, market stamp)');
ok(typeof o2.updated === 'string' && /\w{3} \d{1,2}, \d{4}/.test(o2.updated) && /^\d{4}-\d{2}-\d{2}T/.test(o2.updatedAt), `C6 updated / updatedAt stamped (${o2.updated})`);
ok(o2.stats.some(s => s.l === 'DSCR' && s.v === '1.22') && o2.verdict === 'Dig Deeper & Negotiate', 'C7 card stats + verdict rebaked from the fresh result');
const payload = rpcCalls.filter(c => c.name === 'save_pipeline').pop();
ok(payload && payload.args.p_deals.length === 4 && payload.args.p_deals.find(d => d.id === ORANGE.id).data.vac === 7, 'C8 ONE save_pipeline RPC carried the updated record among the untouched others');
ok(deals.filter(d => d.id !== ORANGE.id).every(d => JSON.stringify(d) === JSON.stringify(JSON.parse(BASELINE).find(x => x.id === d.id))), 'C9 the other three deals are byte-identical');
ok(pipeline.getReviewingDealId() === null && el('ltr-review-banner').style.display === 'none', 'C10 review mode ended; banner gone');
ok(el('ltr-save-btn').textContent === 'Saved ✓', 'C11 Save button follows the normal Saved ✓ path');
ok(ue('l-vac') && !ue('l-price') && !ue('l-addr') && !el('l-city').dataset.userEdited && !el('l-city').dataset.explicitBlank, 'C11b Update Saved Deal releases the PREFILL protection (price, address, City) exactly as cancel / clear do, while the vacancy the user typed in §B keeps its own (pass-3/4 correctives)');
const AFTER_UPDATE = snapshot();
pipeline.renderPipeline();
const cardHtml = el('pipeline-list').innerHTML;
ok(/Saved inputs/.test(cardHtml) && /Rent \$6,000\/mo · Vacancy 7% · Down 25% · 3 units/.test(cardHtml), 'C12 expanded card shows the saved-inputs line for the updated record');
ok(/Saved Sep 4, 2026 · Updated /.test(cardHtml), 'C13 card footer shows Saved … · Updated …');
ok(/Review &amp; Re-analyze/.test(cardHtml) && (cardHtml.match(/reviewDeal\(/g) || []).length === 4, 'C14 every card (all four types) carries Review & Re-analyze');

// ── §D · leaving review mode without updating leaves the snapshot untouched ──
console.log('— §D cancel / clear paths —');
globalThis.reviewDeal(ORANGE.id);
typed('l-vac', '9');
const cancel = globalThis.cancelDealReview('ltr');
ok(cancel.status === 'cancelled' && pipeline.getReviewingDealId() === null && el('ltr-review-banner').style.display === 'none' && el('ltr-save-btn').textContent === 'Save', 'D1 Cancel review exits the mode (banner gone, Save restored)');
ok(snapshot() === AFTER_UPDATE, 'D2 snapshot untouched after cancel');
globalThis.reviewDeal(ORANGE.id);
globalThis.clearNewDeal('ltr');
ok(pipeline.getReviewingDealId() === null && el('ltr-save-btn').textContent === 'Save' && !ue('l-vac') && !ue('l-price'), 'D3 Clear & New Deal exits the mode and releases the prefill protection');
ok(snapshot() === AFTER_UPDATE, 'D4 snapshot untouched after clear');
globalThis.reviewDeal(ORANGE.id);
globalThis.showPage('pipeline');
ok(pipeline.getReviewingDealId() === ORANGE.id && snapshot() === AFTER_UPDATE, 'D5 navigating away persists nothing (mode stays pending, snapshot untouched)');
globalThis.cancelDealReview('ltr');
// A normal new save while NOT reviewing still creates a new record (no accidental update).
globalThis.analyzeLtr(); el('ltr-deal-name').value = 'Fresh copy';
const fresh = await globalThis.saveDeal('ltr');
ok(fresh.status === 'saved' && !fresh.mode && storage.getDeals().length === 5, 'D6 outside review mode, Save still creates a new deal');
const freshId = storage.getDeals().find(d => d.name === 'Fresh copy').id;

// ── §E · STR path ────────────────────────────────────────────────────────────
console.log('— §E STR path —');
const before = snapshot();
const rs = globalThis.reviewDeal(STR.id);
ok(rs.status === 'reviewing' && el('rental-view-str').style.display === '' && el('rental-results').style.display === 'none', 'E1 STR review navigates to Short-Term, no analysis');
const expectStr = { 'v-addr': '5 Beach Rd, Myrtle Beach, SC', 'v-price': '400,000', 'v-rent': '60,000', 'v-down': '20', 'v-occ': '65', 'v-mgmt': '3', 'v-pm': '10', 'v-tax': '4,000', 'v-maint': '3,000', 'v-furnish': '20,000', 'v-target': '6', 'v-interest-rate': '6.75' };
const badStr = Object.entries(expectStr).filter(([id, want]) => v(id) !== want).map(([id, want]) => `${id}=${v(id)}≠${want}`);
ok(badStr.length === 0, 'E2 STR raw inputs hydrate: ' + (badStr.join(', ') || 'all 12 match'));
globalThis.switchRentalView('str'); globalThis.handleSlotClick(1, 'charlotte-nc'); globalThis.handleSlotClick(0, 'bridgeport-ct');
ok(v('v-occ') === '65' && v('v-rent') === '60,000' && v('v-down') === '20', 'E3 STR preset re-renders never overwrite hydrated occupancy / rent / down');
ok(rental.getLastRentalResult() === null && snapshot() === before, 'E4 no auto-analyze, nothing persisted');
typed('v-occ', '70');
globalThis.analyzeRental();
const rr = rental.getLastRentalResult();
ok(rr && rr.price === 400000 && rr.rent === 60000 && rr.occ === 70, `E5 current STR engine ran on the reviewed inputs (occ ${rr && rr.occ})`);
// Verification corrective 2026-09-06 (pre-existing since f41337c): entering a review
// used to set display:none on the funding container and nothing ever restored it,
// so the CTA never rendered again after a review until reload.
ok(el('rental-funding-btn').style.display !== 'none', 'E5b after a review + Analyze the funding container is not left display:none (it is emptied on review, never hidden)');
ok(snapshot() === before, 'E6 analyzing did not persist');
const updS = await globalThis.saveDeal('rental');
const s2 = storage.getDeals().find(d => d.id === STR.id);
ok(updS.mode === 'updated' && storage.getDeals().length === 5 && s2.data.occ === 70 && s2.name === STR.name && s2.notes === 'seasonal' && s2.savedAt === STR.savedAt && s2.updated, 'E7 STR Update Saved Deal: same id, occ 70, name/notes/savedAt kept, updated stamped');

// ── §F · BRRRR path ──────────────────────────────────────────────────────────
console.log('— §F BRRRR path —');
const beforeB = snapshot();
const rb = globalThis.reviewDeal(BRRR.id);
ok(rb.status === 'reviewing' && el('rental-view-brrr').style.display === '' && el('brrr-results').style.display === 'none', 'F1 BRRRR review navigates to the BRRRR view, no analysis');
const expectB = { 'b-addr': '77 Birch St, Charlotte, NC', 'b-price': '250,000', 'b-rehab': '40,000', 'b-arv': '380,000', 'b-rent': '2,600', 'b-units': '1', 'b-contingency': '15', 'b-cc': '2', 'b-hold': '6', 'b-carry': '600',
  'b-acqloan': '200,000', 'b-acqrate': '10', 'b-acqpoints': '2', 'b-refiltv': '75', 'b-refirate': '7', 'b-refiamort': '30', 'b-reficost': '3', 'b-season': '6', 'b-vac': '5', 'b-tax': '3,000', 'b-ins': '1,200', 'b-hoa': '0', 'b-maint': '5', 'b-pm': '8', 'b-capex': '5', 'b-targetdscr': '1.25', 'b-ptype': 'SFR' };
const badB = Object.entries(expectB).filter(([id, want]) => v(id) !== want).map(([id, want]) => `${id}=${v(id)}≠${want}`);
ok(badB.length === 0, 'F2 BRRRR raw inputs hydrate: ' + (badB.join(', ') || 'all 27 match'));
globalThis.switchRentalView('brrr'); globalThis.handleSlotClick(1, 'charlotte-nc'); globalThis.handleSlotClick(0, 'bridgeport-ct');
el('b-units').dispatchEvent({ type: 'input', isTrusted: true });
ok(v('b-rent') === '2,600' && v('b-tax') === '3,000' && v('b-arv') === '380,000' && v('b-carry') === '600' && v('b-vac') === '5', 'F3 BRRRR presets / band sync never overwrite hydrated values');
ok(brrr.getLastBrrrResult() === null && snapshot() === beforeB, 'F4 no auto-analyze, nothing persisted');
typed('b-vac', '7');
globalThis.analyzeBrrr();
const rbr = brrr.getLastBrrrResult();
ok(rbr && rbr.price === 250000 && rbr.vac === 7 && rbr.rent === 2600, `F5 current BRRRR engine ran on the reviewed inputs (vac ${rbr && rbr.vac})`);
ok(snapshot() === beforeB, 'F6 analyzing did not persist');
const updB = await globalThis.saveDeal('brrr');
const b2 = storage.getDeals().find(d => d.id === BRRR.id);
ok(updB.mode === 'updated' && storage.getDeals().length === 5 && b2.data.vac === 7 && b2.name === BRRR.name && b2.savedAt === BRRR.savedAt && b2.updated, 'F7 BRRRR Update Saved Deal: same id, vac 7, provenance kept');

// ── §G · Fix & Flip path (alongside the existing card editor) ───────────────
console.log('— §G Fix & Flip path —');
const beforeF = snapshot();
const rf = globalThis.reviewDeal(FLIP.id);
ok(rf.status === 'reviewing' && el('page-flip').classList.contains('active') && el('flip-results').style.display === 'none', 'G1 flip review navigates to Fix & Flip, no analysis');
const expectF = { 'f-addr': '412 Oak St, Lexington SC', 'f-ask': '200,000', 'f-arv': '320,000', 'f-rep': '30,000', 'f-hold': '5', 'f-cc1': '2', 'f-cc2': '5', 'f-carry': '900', 'f-target': '40,000', 'sqft': '1400', 'f-loan': '150,000', 'f-rate': '10', 'f-points': '3' };
const badF = Object.entries(expectF).filter(([id, want]) => v(id) !== want).map(([id, want]) => `${id}=${v(id)}≠${want}`);
ok(badF.length === 0, 'G2 flip raw inputs hydrate (fractions → whole percents): ' + (badF.join(', ') || 'all 13 match'));
ok(el('self-reno').checked === false && ue('f-rep') && ue('f-target') && ue('f-carry') && ue('f-hold'), 'G3 repair / target / carry / hold protected from estimator and market preset');
globalThis.handleSlotClick(1, 'charlotte-nc'); globalThis.handleSlotClick(0, 'bridgeport-ct');
ok(v('f-carry') === '900' && v('f-hold') === '5' && v('f-target') === '40,000' && v('f-rep') === '30,000', 'G4 flip preset re-render leaves hydrated carry / hold / target / repairs alone');
ok(flip.getLastFlipResult() === null && snapshot() === beforeF, 'G5 no auto-analyze, nothing persisted');
typed('f-ask', '190000');
globalThis.analyzeFlip();
const rfl = flip.getLastFlipResult();
ok(rfl && rfl.ask === 190000 && rfl.arv === 320000 && rfl.rep === 30000 && rfl.loan === 150000 && near(rfl.rate, 0.10) && near(rfl.points, 0.03), 'G6 current flip engine ran on the reviewed inputs (ask 190,000; financing intact)');
ok(snapshot() === beforeF, 'G7 analyzing did not persist');
const updF = await globalThis.saveDeal('flip');
const f2 = storage.getDeals().find(d => d.id === FLIP.id);
ok(updF.mode === 'updated' && storage.getDeals().length === 5 && f2.data.ask === 190000 && f2.name === FLIP.name && f2.notes === 'roof' && f2.savedAt === FLIP.savedAt && f2.updated, 'G8 flip Update Saved Deal: same id, ask 190,000, name/notes/savedAt kept');
ok(typeof pipeline.startDealEdit === 'function' && typeof pipeline.saveDealEdits === 'function', 'G9 the existing flip card editor is untouched (parallel entry, same persistence coordinator)');

// ── §H · source pins (same-commit law) + BRRRR user-visible spelling ─────────
console.log('— §H pins —');
const plSrc = readFileSync(join(ROOT, 'docs', 'src', 'js', 'pipeline.js'), 'utf8');
const mainSrc = readFileSync(join(ROOT, 'docs', 'src', 'js', 'main.js'), 'utf8');
const cpSrc = readFileSync(join(ROOT, 'docs', 'src', 'js', 'clearpath.js'), 'utf8');
const finSrc = readFileSync(join(ROOT, 'docs', 'src', 'js', 'finance.js'), 'utf8');
ok(/const reviewing = reviewingDealId != null \? deals\.find/.test(plSrc) && /candidate = deals\.map\(x => x\.id === reviewing\.id \? updatedDeal : x\)/.test(plSrc), 'H1 update path replaces the reviewed id in place through the same saveDeals coordinator');
ok(/\.\.\.reviewing, name, notes,/.test(plSrc) && /updatedAt: now\.toISOString\(\)/.test(plSrc), 'H2 provenance spread + updated stamps');
ok(/id:      Date\.now\(\),/.test(plSrc) && /candidate = \[deal, \.\.\.deals\]/.test(plSrc), 'H3 new-deal path unchanged');
ok(/reviewDeal\(\$\{d\.id\}\)/.test(plSrc) && /Review &amp; Re-analyze/.test(plSrc) && /savedInputsLine\(d\)/.test(plSrc), 'H4 card carries the action + saved-inputs line');
// 3.5.2 re-pin: reviewDeal gained an optional second argument (a deal opened from a shared link takes the same prefill with
// no saved deal behind it). The law is unchanged and still tested on the whole function: it never calls an analyzer.
ok(/function reviewDeal\(id, shared\)/.test(mainSrc) && !/analyzeLtr\(\)|analyzeFlip\(\)|analyzeRental\(\)|analyzeBrrr\(\)|Validated\(\)/.test(mainSrc.slice(mainSrc.indexOf('function reviewDeal(id, shared)'), mainSrc.indexOf('function exitReviewUI'))), 'H5 reviewDeal never calls an analyzer');
ok(/el\.dataset\.userEdited = '1';\s*\n\s*el\.dataset\.reviewPrefill = '1';\s*\n\s*delete el\.dataset\.autoFilled;/.test(mainSrc), 'H6 prefill marks every value user-edited (and as a PREFILL protection, pass-4 corrective)');
const htmlText = html.replace(/<!--[\s\S]*?-->/g, '');
ok(/switchRentalView\('brrr',this\)">BRRRR<\/button>/.test(htmlText) && /BRRRR Breakdown/.test(htmlText) && /e\.g\. BRRRR 77 Birch St/.test(htmlText) && !/BRRR[^R]/.test(htmlText.replace(/[a-z-]*brrr[a-z-]*/g, '')), 'H7 index.html user-visible copy says BRRRR (tab, breakdown, placeholder)');
// Re-pin (3.5.0, owner phone audit 2026-12-21, PIPE-09): the expanded card's section title is plain "BRRRR". "(Bridge → DSCR
// Refi)" was printed on an all-cash deal too, where there is no bridge loan. The spelling law (BRRRR, four Rs) is unchanged.
ok(/detailSection\('BRRRR', \[/.test(plSrc) && !/Bridge → DSCR Refi/.test(plSrc) && /'brrr' \? 'BRRRR'/.test(plSrc), 'H8 pipeline card copy says BRRRR');
ok(/'Explore BRRRR Funding'/.test(cpSrc) && /'Explore Multifamily BRRRR'/.test(cpSrc), 'H9 funding CTA says BRRRR');
ok(/"Textbook BRRRR — Capital Recycled"/.test(finSrc) && /"Partial BRRRR — Capital Trapped or Tight"/.test(finSrc) && /"BRRRR Breaks — Rework the Numbers"/.test(finSrc) && !/"[^"]*\bBRRR\b[^"]*"/.test(finSrc.split('\n').filter(l => /verdict\s*=|vsub\s*=|\+ "/.test(l)).join('\n')), 'H10 BRRRR verdict copy normalized');
ok(/brrr\.js|'brrr'/.test(mainSrc) && /switchRentalView\('brrr'/.test(htmlText), 'H11 internal brrr identifiers untouched');
// Owner decision (2026-09-05): human-facing copy in clipboard/handoff summaries,
// share text and the shared-deal page also says BRRRR; machine tokens stay.
const shareSrc = readFileSync(join(ROOT, 'docs', 'src', 'js', 'share.js'), 'utf8');
const sharedViewSrc = readFileSync(join(ROOT, 'docs', 'src', 'js', 'sharedView.js'), 'utf8');
const fundingSrc = readFileSync(join(ROOT, 'docs', 'src', 'js', 'funding.js'), 'utf8');
ok(/'DEAL SCREENER SUMMARY — BRRRR \(Bridge → DSCR Cash-Out Refi\)'/.test(cpSrc) && /lines\.push\('BRRRR ANALYSIS'\)/.test(shareSrc) && /deal\.type === 'brrr' \? 'BRRRR'/.test(sharedViewSrc),
   'H12 clipboard/handoff summary header, share text and shared-deal label say BRRRR');
ok(!/BRRR(?!R)/.test([cpSrc, shareSrc, sharedViewSrc, plSrc, finSrc].map(s => s.split('\n').filter(l => !/^\s*(\/\/|\*)/.test(l)).map(l => l.replace(/\/\/.*$/, '').replace(/BRRR_ASSUMPTIONS/g, '')).join('\n')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '')),
   'H13 no human-facing 4-R "BRRR" string literal remains in clearpath/share/sharedView/pipeline/finance');
ok(/purpose/.test(fundingSrc) && /'brrr'/.test(fundingSrc + cpSrc) && /type === 'brrr'/.test(cpSrc), 'H14 machine tokens (purpose / type "brrr") untouched');

// ── §I · adversarial-review correctives (executed probes → pins) ─────────────
console.log('— §I review correctives —');
// I1 (blocker): a stale result from ANOTHER deal must never become the update.
globalThis.cancelDealReview('ltr'); globalThis.clearNewDeal('ltr');
typed('l-price', '300000'); typed('l-rent', '3000'); typed('l-tax', '3000'); typed('l-ins', '1000');
globalThis.analyzeLtr();
ok(ltr.getLastLtrResult() && ltr.getLastLtrResult().price === 300000, 'I1a an unrelated LTR analysis is live');
const beforeI = snapshot();
globalThis.reviewDeal(ORANGE.id);
ok(ltr.getLastLtrResult() === null, 'I1b entering a review INVALIDATES the analyzer\'s last result');
const staleTry = await globalThis.saveDeal('ltr');
ok(staleTry.status === 'refused-result' && snapshot() === beforeI, `I1c Update without Analyze is refused (${staleTry.status}); snapshot untouched`);
ok(pipeline.getReviewingDealId() === ORANGE.id && el('ltr-save-btn').textContent === 'Update Saved Deal', 'I1d review still pending after the refusal');
// I2 (major): the Saved ✓ revert handler must not relabel a pending review to "Save".
el('page-rental').dispatchEvent({ type: 'input', isTrusted: true });
ok(el('ltr-save-btn').textContent === 'Update Saved Deal', 'I2 first keystroke after a previous save keeps "Update Saved Deal"');
// I3 (major): a second review of a DIFFERENT type exits the first analyzer's review UI.
globalThis.reviewDeal(STR.id);
ok(pipeline.getReviewingDealId() === STR.id && el('ltr-review-banner').style.display === 'none' && el('ltr-save-btn').textContent === 'Save' && !ue('l-vac'), 'I3 reviewing STR exits the LTR review UI and releases its protection');
globalThis.cancelDealReview('rental');
// I4 (major): deleting the reviewed deal ends the review everywhere.
globalThis.reviewDeal(freshId);
ok(pipeline.getReviewingDealId() === freshId && el('ltr-review-banner').style.display === 'block', 'I4a reviewing the throwaway deal');
pipeline.requestDelete(freshId);
const del = await pipeline.confirmDelete();
ok(del.status === 'deleted' && pipeline.getReviewingDealId() === null && el('ltr-review-banner').style.display === 'none' && el('ltr-save-btn').textContent === 'Save', `I4b delete ends the review (${del.status}); banner gone, Save restored`);
// I5 (major): pending ('missing') taxes / insurance prefill BLANK — never a fabricated $0.
const PENDING = { ...ORANGE, id: 7601, name: 'Pending expenses', data: { ...ORANGE.data, tax: 0, taxStatus: 'missing', ins: 0, insStatus: 'missing' } };
await storage.saveDeals([...storage.getDeals(), PENDING]);
globalThis.reviewDeal(7601);
ok(v('l-tax') === '' && v('l-ins') === '' && ue('l-tax') && ue('l-ins'), 'I5a missing taxes/insurance hydrate BLANK and protected');
globalThis.handleSlotClick(1, 'charlotte-nc'); globalThis.handleSlotClick(0, 'bridgeport-ct');
ok(v('l-tax') === '', 'I5b …and the market preset cannot fabricate a tax figure into them');
globalThis.analyzeLtr();
ok(ltr.getLastLtrResult().insStatus === 'missing' && ltr.getLastLtrResult().taxStatus === 'missing', 'I5c re-analysis keeps the expenses PENDING (status missing, not explicit_zero)');
globalThis.cancelDealReview('ltr');
// I6 (major): a legacy record without a field resets that field to the analyzer default.
globalThis.reviewDeal(FLIP.id);
ok(v('f-loan') === '150,000' && v('sqft') === '1400', 'I6a financed flip hydrates loan + sqft');
const LEGACY_FLIP = { ...FLIP, id: 7701, name: 'Legacy flip', data: { type: 'flip', addr: '9 Old Rd', ask: 150000, arv: 240000, rep: 20000, hold: 5, cc1: 2, cc2: 5, carry: 900, target: 40000 } };
await storage.saveDeals([...storage.getDeals(), LEGACY_FLIP]);
globalThis.reviewDeal(7701);
ok(v('f-loan') === '' && v('sqft') === '' && v('f-rate') === el('f-rate').defaultValue && v('f-points') === el('f-points').defaultValue && !ue('f-loan') && !ue('f-rate'), `I6b legacy flip resets loan/sqft/rate/points to defaults (loan "${v('f-loan')}", rate "${v('f-rate')}")`);
globalThis.cancelDealReview('flip');
// I7 (major): STR self-manage toggle runs its handler.
const STR_SELF = { ...STR, id: 7801, name: 'Self-managed STR', data: { ...STR.data, pm: 0 } };
await storage.saveDeals([...storage.getDeals(), STR_SELF]);
globalThis.reviewDeal(7801);
ok(el('self-manage-toggle').checked === true && el('self-manage-field').style.display === 'none', 'I7a pm 0 → self-managed: toggle on, PM field hidden');
globalThis.reviewDeal(STR.id);
ok(el('self-manage-toggle').checked === false && el('self-manage-field').style.display !== 'none' && v('v-pm') === '10', 'I7b pm 10 → hired: toggle off, PM field shown with 10');
// I8 (minor): STR preset no longer overwrites a hydrated 0 mgmt / down.
const STR_ZERO = { ...STR, id: 7901, name: 'No platform fee', data: { ...STR.data, mgmt: 0 } };
await storage.saveDeals([...storage.getDeals(), STR_ZERO]);
globalThis.reviewDeal(7901);
globalThis.switchRentalView('str');
ok(v('v-mgmt') === '0', `I8 a hydrated 0% platform fee survives the STR preset (got "${v('v-mgmt')}")`);
globalThis.cancelDealReview('rental');
// I9 (minor): stored 'Multifamily' maps to the 5–8 option through the band sync.
const MF = { ...ORANGE, id: 8001, name: 'Six-plex', data: { ...ORANGE.data, units: 6, ptype: 'Multifamily', band: '5-8', rent: 9500, down: 30 } };
await storage.saveDeals([...storage.getDeals(), MF]);
globalThis.reviewDeal(8001);
ok(v('l-ptype') === '5–8 Unit' && el('l-units').dataset.band === '5-8' && v('l-vac') === '5' && v('l-down') === '30', `I9 6-unit review: ptype "${v('l-ptype')}", band memory 5-8, hydrated vac/down kept`);
globalThis.cancelDealReview('ltr');
// I10 (minor): stale surfaces from a previous analysis are hidden on review.
el('flip-guide').style.display = ''; el('l-band-notice').style.display = 'block'; el('ltr-input-errors').style.display = 'block';
globalThis.reviewDeal(FLIP.id);
ok(el('flip-guide').style.display === 'none', 'I10a flip guide hidden on flip review');
globalThis.reviewDeal(ORANGE.id);
ok(el('l-band-notice').style.display === 'none' && el('ltr-input-errors').style.display === 'none', 'I10b LTR band notice + input-errors box hidden on LTR review');
// I11 (minor): cancel releases the prefill protection (pre-wave preset law resumes).
globalThis.cancelDealReview('ltr');
ok(!ue('l-vac') && !ue('l-rent') && pipeline.getReviewingDealId() === null, 'I11 cancel releases protection');
// I12: pins for the in-flight guard and the delete hook.
const plSrc2 = readFileSync(join(ROOT, 'docs', 'src', 'js', 'pipeline.js'), 'utf8');
ok(/if \(reviewingDealId === reviewing\.id\) reviewingDealId = null;/.test(plSrc2) && /if \(doomed && reviewingDealId === doomed\.id\)/.test(plSrc2), 'I12 in-flight update guard + delete hook present');

// ── §J · owner-paid utilities through the UI: form → engine → save → reopen → review ──
console.log('— §J owner-paid utilities (UI + persistence) —');
globalThis.cancelDealReview('ltr'); globalThis.clearNewDeal('ltr');
ok(v('l-util') === '0' && el('l-util').attrs['data-currency'] !== undefined, 'J1 LTR has an Owner-Paid Utilities money field defaulting to $0');
ok(v('b-util') === '0' && v('v-util') === '0', 'J2 BRRRR and STR carry the same field (shared law)');
const orange2 = { 'l-price': '649900', 'l-rent': '6000', 'l-units': '3', 'l-down': '25', 'l-vac': '7', 'l-tax': '8000', 'l-ins': '2358', 'l-hoa': '0', 'l-maint': '5', 'l-pm': '8', 'l-capex': '5', 'l-rate': '7.25', 'l-amort': '30', 'l-points': '1', 'l-cc': '2', 'l-target': '8' };
for (const [id, val] of Object.entries(orange2)) typed(id, val);
typed('l-addr', '73 Orange Street, Bridgeport, CT 06607');
globalThis.analyzeLtr();
const r0u = ltr.getLastLtrResult();
ok(r0u && r0u.util === 0 && near(r0u.NOI, 47645.2, 0.5) && r0u.dscr.toFixed(2) === '1.19', `J3 zero-utility baseline through the analyzer: NOI ${r0u && r0u.NOI.toFixed(1)}, DSCR ${r0u && r0u.dscr.toFixed(2)}`);
typed('l-util', '1200');
globalThis.analyzeLtr();
const r1u = ltr.getLastLtrResult();
ok(r1u && r1u.util === 1200 && near(r1u.NOI, 47645.2 - 1200, 0.5), `J4 utilities 1,200 → NOI ${r1u && r1u.NOI.toFixed(1)} (dollar-for-dollar through the UI)`);
ok(/Owner-paid utilities/.test(el('ltr-breakdown').innerHTML) && /\$1,200/.test(el('ltr-breakdown').innerHTML), 'J5 breakdown shows the utilities line');
el('ltr-deal-name').value = 'Orange Street — with utilities';
const su = await globalThis.saveDeal('ltr');
const savedU = storage.getDeals().find(d => d.name === 'Orange Street — with utilities');
ok(su.status === 'saved' && savedU && savedU.data.util === 1200, 'J6 save persists the raw utility input');
const payloadU = rpcCalls.filter(c => c.name === 'save_pipeline').pop().args.p_deals.find(d => d.name === 'Orange Street — with utilities');
ok(payloadU && payloadU.data.util === 1200 && near(payloadU.data.NOI, 46445.2, 0.5), 'J7 RPC payload carries util + the utilities-adjusted NOI');
pipeline.renderPipeline();
ok(/Owner-paid utilities<\/span><span class="dv">\$1,200\/yr/.test(el('pipeline-list').innerHTML) && /Utilities \$1,200\/yr/.test(el('pipeline-list').innerHTML), 'J8 expanded card shows the utilities row and the saved-inputs line');
globalThis.reviewDeal(savedU.id);
ok(v('l-util') === '1,200' && ue('l-util'), 'J9 Review & Re-analyze hydrates utilities, protected');
globalThis.handleSlotClick(1, 'charlotte-nc'); globalThis.handleSlotClick(0, 'bridgeport-ct');
ok(v('l-util') === '1,200', 'J10 market presets cannot overwrite it');
ok(snapshot().includes('"util":1200') && ltr.getLastLtrResult() === null, 'J11 review itself persists nothing and runs no analysis');
globalThis.cancelDealReview('ltr');
// A truly legacy record (saved before the field existed): no util key at all.
const ORANGE_LEGACY = { ...ORANGE, id: 8101, name: 'Legacy Orange (no utilities key)' };
delete ORANGE_LEGACY.data.util;
await storage.saveDeals([...storage.getDeals(), ORANGE_LEGACY]);
globalThis.reviewDeal(8101);
ok(v('l-util') === '0' && !ue('l-util'), `J12 a legacy record without the field hydrates the $0 default (not pending, not an error) (got "${v('l-util')}", ue=${ue('l-util')})`);
globalThis.analyzeLtr();
ok(ltr.getLastLtrResult() && ltr.getLastLtrResult().util === 0, 'J13 legacy re-analysis runs at $0 utilities');
ok(!/Pending/.test(el('lvlabel').textContent) && /Owner-paid utilities<\/span><span class="dv">\$0\/yr/.test((pipeline.renderPipeline(), el('pipeline-list').innerHTML)), 'J13b the legacy card shows Utilities $0/yr, never pending');
ok(F.ltrGuidance(savedU.data).current.util === 1200 && near(F.ltrGuidance(savedU.data).current.NOI, savedU.data.NOI, 1e-6), 'J14 pipeline guidance consumes the saved utility through the same engine');
globalThis.cancelDealReview('ltr');
const shareSrc2 = readFileSync(join(ROOT, 'docs', 'src', 'js', 'share.js'), 'utf8');
const cpSrc2 = readFileSync(join(ROOT, 'docs', 'src', 'js', 'clearpath.js'), 'utf8');
// Contract wave 2026-09-05 (owner dispatch): the CPC URL now ITEMIZES the expense
// as `annualUtilities` (LTR/BRRRR/STR; F&F untouched) — the URL-level proof lives
// in tests/handoffutil.test.mjs. This pin keeps the share/clipboard law and
// confirms the itemization is wired through the one handoff helper only.
ok(/Owner-paid utilities: ' \+ money\(data\.util\)/.test(shareSrc2) && /Owner-Paid Utilities \(annual\): \$/.test(cpSrc2) && (cpSrc2.match(/annualUtilities: utilitiesHandoff\(r\.util\)/g) || []).length === 2, 'J15 share text + clipboard summaries carry the expense; the CPC URL contract itemizes it via utilitiesHandoff (LTR/BRRRR + STR)');

// ── §K · stale-result indicator ──────────────────────────────────────────────
console.log('— §K stale result —');
globalThis.clearNewDeal('ltr');
for (const [id, val] of Object.entries(orange2)) typed(id, val);
globalThis.analyzeLtr();
const bump = (containerId) => el(containerId).dispatchEvent({ type: 'input', isTrusted: true });
ok(!el('ltr-results').classList.contains('is-stale') && el('ltr-stale').style.display === 'none', 'K1 fresh analysis is not stale');
typed('l-vac', '9'); bump('rental-view-ltr');
ok(el('ltr-results').classList.contains('is-stale') && el('ltr-stale').style.display === '', 'K2 changing a material input marks the visible result stale (notice shown)');
ok(ltr.getLastLtrResult().vac === 7 && el('ltr-results').style.display === 'block', 'K3 nothing recalculated, prior result not erased (still the 7% analysis on screen)');
const staleSave = await globalThis.saveDeal('ltr');
ok(staleSave.status === 'refused-stale', 'K4 saving a stale result is refused');
typed('l-vac', '7'); bump('rental-view-ltr');
ok(!el('ltr-results').classList.contains('is-stale'), 'K5 reverting the input by hand un-stales (signature law, not a dirty flag)');
typed('l-util', '500'); bump('rental-view-ltr');
ok(el('ltr-results').classList.contains('is-stale'), 'K6 the utilities field is a material input');
globalThis.analyzeLtr();
ok(!el('ltr-results').classList.contains('is-stale') && ltr.getLastLtrResult().util === 500, 'K7 re-Analyze clears the stale state and produces the current result');
el('l-self-manage-toggle').checked = true; el('rental-view-ltr').dispatchEvent({ type: 'change', isTrusted: true });
ok(el('ltr-results').classList.contains('is-stale'), 'K8 a toggle change marks stale too');
el('l-self-manage-toggle').checked = false; bump('rental-view-ltr');
ok(!el('ltr-results').classList.contains('is-stale'), 'K8b toggling back un-stales');
// Programmatic writers count: an UNTYPED vacancy follows the market preset, so a
// market switch after Analyze changes the form under the result.
globalThis.clearNewDeal('ltr');
delete el('l-vac').dataset.userEdited;          // a fresh session: vacancy never typed
globalThis.switchRentalView('ltr');              // Bridgeport preset fills 7
for (const [id, val] of Object.entries(orange2)) if (id !== 'l-vac') typed(id, val);
ok(v('l-vac') === '7' && !ue('l-vac'), `K9a vacancy is the market preset, not typed (got "${v('l-vac')}", ue=${ue('l-vac')})`);
globalThis.analyzeLtr();
globalThis.handleSlotClick(1, 'charlotte-nc');
ok(v('l-vac') === '5' && el('ltr-results').classList.contains('is-stale'), `K9 a market switch that rewrites an untyped input marks stale (vac now "${v('l-vac')}")`);
globalThis.handleSlotClick(0, 'bridgeport-ct');
ok(v('l-vac') === '7' && !el('ltr-results').classList.contains('is-stale'), 'K10 …and switching back un-stales');
// review-mode coexistence
globalThis.reviewDeal(savedU.id);
ok(!el('ltr-results').classList.contains('is-stale') && el('ltr-stale').style.display === 'none', 'K11 entering a review hides the result and drops the stale watch');
globalThis.analyzeLtr();
typed('l-util', '900'); bump('rental-view-ltr');
const staleUpd = await globalThis.saveDeal('ltr');
ok(staleUpd.status === 'refused-stale' && storage.getDeals().find(d => d.id === savedU.id).data.util === 1200, 'K12 Update Saved Deal is refused while stale; snapshot untouched');
globalThis.analyzeLtr();
const okUpd = await globalThis.saveDeal('ltr');
ok(okUpd.mode === 'updated' && storage.getDeals().find(d => d.id === savedU.id).data.util === 900, 'K13 after re-Analyze the update lands with the current inputs');
// other analyzers share the behaviour
globalThis.reviewDeal(STR.id); globalThis.analyzeRental();
typed('v-occ', '60'); bump('rental-view-str');
ok(el('rental-results').classList.contains('is-stale'), 'K14 STR stale');
globalThis.cancelDealReview('rental');
globalThis.reviewDeal(BRRR.id); globalThis.analyzeBrrr();
typed('b-rent', '2500'); bump('rental-view-brrr');
ok(el('brrr-results').classList.contains('is-stale'), 'K15 BRRRR stale');
globalThis.cancelDealReview('brrr');
globalThis.reviewDeal(FLIP.id); globalThis.analyzeFlip();
typed('f-ask', '195000'); bump('page-flip');
ok(el('flip-results').classList.contains('is-stale'), 'K16 flip stale');
globalThis.cancelDealReview('flip');

// ── §L · numeric-input integrity (badInput → blocking error, never a default) ──
console.log('— §L incomplete numbers —');
globalThis.clearNewDeal('ltr');
for (const [id, val] of Object.entries(orange2)) typed(id, val);
el('l-vac').value = ''; el('l-vac').validity = { badInput: true };     // what a browser reports for "7."
globalThis.analyzeLtr();
ok(ltr.getLastLtrResult() === null && el('ltr-results').style.display === 'none', 'L1 an incomplete vacancy blocks the analysis (no band default stood in)');
el('l-vac').validity = { badInput: false }; typed('l-vac', '7');
globalThis.analyzeLtr();
ok(ltr.getLastLtrResult() && ltr.getLastLtrResult().vac === 7, 'L2 completing the number lets the analysis run at the typed value');
el('l-units').validity = { badInput: true }; el('l-units').value = ''; el('l-units').dispatchEvent({ type: 'input', isTrusted: true });
ok(v('l-vac') === '7' && v('l-pm') === '8', 'L3 a half-typed unit count never fires the band-default rewrite');
el('l-units').validity = { badInput: false }; typed('l-units', '3');
globalThis.reviewDeal(STR.id);
el('v-occ').value = ''; el('v-occ').validity = { badInput: true };
globalThis.analyzeRental();
ok(rental.getLastRentalResult() === null, 'L4 STR: incomplete occupancy blocks (the old code defaulted it to 65)');
el('v-occ').validity = { badInput: false }; globalThis.cancelDealReview('rental');
globalThis.reviewDeal(FLIP.id);
el('f-hold').value = ''; el('f-hold').validity = { badInput: true };
globalThis.analyzeFlip();
ok(flip.getLastFlipResult() === null, 'L5 flip: incomplete hold blocks (the old code defaulted it to 5)');
el('f-hold').validity = { badInput: false }; globalThis.cancelDealReview('flip');
const fmtSrc2 = readFileSync(join(ROOT, 'docs', 'src', 'js', 'format.js'), 'utf8');
const mainSrc2 = readFileSync(join(ROOT, 'docs', 'src', 'js', 'main.js'), 'utf8');
ok(/export function inputIsIncomplete\(el\)/.test(fmtSrc2) && /el\.validity && el\.validity\.badInput/.test(fmtSrc2), 'L6 one shared incomplete-number detector');
ok(/initCurrencyInputs\(\);\n\/\/ User-edited guards/.test(mainSrc2) && mainSrc2.indexOf("['l-down','l-vac','l-pm'") < mainSrc2.indexOf('\nrenderAllSlots();'), 'L7 user-edited guards + currency mask are armed BEFORE the first preset render');
ok(/el\.value !== '' && el\.value !== \(el\.defaultValue == null \? '' : String\(el\.defaultValue\)\)\) el\.dataset\.userEdited = '1';/.test(mainSrc2) && /el\.dataset\.userEdited = '1';\n    \/\/ Format any pre-populated values on init/.test(fmtSrc2), 'L8 a value already differing from the HTML default at arm time is treated as the user\'s');

// ── §M · Clear & New Deal starts a genuinely fresh analyzer state ────────────
console.log('— §M Clear & New Deal —');
globalThis.cancelDealReview('ltr'); globalThis.clearNewDeal('ltr');
for (const [id, val] of Object.entries(orange2)) typed(id, val);
typed('l-vac', '9'); typed('l-pm', '10'); typed('l-util', '1200');
globalThis.analyzeLtr();
ok(ue('l-vac') && ue('l-pm') && ue('l-util') && ue('l-rent') && ltr.getLastLtrResult().vac === 9 && ltr.getLastLtrResult().pm === 10 && ltr.getLastLtrResult().util === 1200, 'M1 custom vacancy / PM / utilities typed, protected, analyzed');
typed('l-vac', '8'); el('rental-view-ltr').dispatchEvent({ type: 'input', isTrusted: true });
ok(el('ltr-results').classList.contains('is-stale'), 'M2 result went stale before the clear');
const beforeClear = snapshot();
globalThis.clearNewDeal('ltr');
ok(!ue('l-vac') && !ue('l-pm') && !ue('l-util') && !ue('l-rent') && !ue('l-tax') && !ue('l-down'), 'M3 every protection flag of the analyzer is released');
ok(v('l-pm') === '8' && v('l-util') === '0' && v('l-down') === '20' && v('l-units') === '1' && v('l-price') === '' && v('l-rent') === '1,750' && v('l-vac') === '7', `M4 fields return to defaults and the normal preset applies again (pm ${v('l-pm')}, util ${v('l-util')}, rent ${v('l-rent')}, vac ${v('l-vac')})`);
ok(!el('ltr-results').classList.contains('is-stale') && el('ltr-stale').style.display === 'none' && pipeline.getReviewingDealId() === null && el('ltr-review-banner').style.display === 'none', 'M5 stale state and review/update mode are cleared');
ok(el('l-units').dataset.band === '1-4', 'M6 band memory re-seeded from the default unit count');
globalThis.handleSlotClick(1, 'charlotte-nc');
ok(v('l-vac') === '5' && v('l-rent') === '1,757', 'M7 the next market preset can write vacancy and rent again (no prior-deal protection)');
globalThis.handleSlotClick(0, 'bridgeport-ct');
typed('l-units', '6');
ok(v('l-pm') === '9' && v('l-maint') === '8' && v('l-capex') === '6', 'M8 the next band change can write its defaults again');
typed('l-units', '1');
ok(snapshot() === beforeClear, 'M9 no saved deal was mutated by the clear');
globalThis.reviewDeal(savedU.id);
ok(v('l-util') === '900' && ue('l-util') && ue('l-vac'), 'M10 Review & Re-analyze still hydrates and protects saved values after a clear');
globalThis.handleSlotClick(1, 'charlotte-nc'); globalThis.handleSlotClick(0, 'bridgeport-ct');
ok(v('l-util') === '900', 'M11 …and presets still cannot overwrite hydrated values');
globalThis.cancelDealReview('ltr'); globalThis.clearNewDeal('ltr');
ok(!ue('l-util') && v('l-util') === '0', 'M12 clearing after a review releases the hydrated protection too');
// BRRRR + STR parity of the reset
globalThis.clearNewDeal('brrr'); typed('b-vac', '9'); typed('b-util', '600'); globalThis.clearNewDeal('brrr');
ok(!ue('b-vac') && !ue('b-util') && v('b-vac') === '5' && v('b-util') === '0', 'M13 BRRRR clear releases protection and restores defaults');
globalThis.clearNewDeal('rental'); typed('v-occ', '80'); typed('v-util', '600'); globalThis.clearNewDeal('rental');
ok(!ue('v-occ') && !ue('v-util') && v('v-util') === '0', 'M14 STR clear releases protection and restores defaults');
const mainSrc3 = readFileSync(join(ROOT, 'docs', 'src', 'js', 'main.js'), 'utf8');
ok(/function resetAnalyzerProtection\(type\)/.test(mainSrc3) && /  resetAnalyzerProtection\(type\);\n  \{ const rid = getReviewingDealId\(\);/.test(mainSrc3), 'M15 one shared reset, called from clearNewDeal before the per-type initialization');

// ── §N · adversarial-review correctives (opex wave) ─────────────────────────
console.log('— §N opex-wave correctives —');
globalThis.clearNewDeal('ltr');
for (const [id, val] of Object.entries(orange2)) typed(id, val);
globalThis.analyzeLtr();
ok(ltr.getLastLtrResult() && ltr.getLastLtrResult().vac === 7, 'N1a a good analysis is live');
el('l-units').validity = { badInput: true }; el('l-units').value = '';
globalThis.analyzeLtr();                       // validation abort — no result rendered
el('l-units').validity = { badInput: false }; el('l-units').value = '3';
el('ltr-deal-name').value = 'Abort then save';
const abortSave = await globalThis.saveDeal('ltr');
ok(abortSave.status === 'refused-result' && !storage.getDeals().some(d => d.name === 'Abort then save'), `N1 after a validation abort, Save cannot persist the PRIOR analysis (${abortSave.status})`);
// blank unit count behaves as before (falls through to the 1–4 path) — on a
// fresh form whose % fields are NOT user-typed (band defaults may write them)
globalThis.clearNewDeal('ltr');
typed('l-price', '649900'); typed('l-rent', '6000'); typed('l-tax', '8000'); typed('l-ins', '2358');
typed('l-units', '6');
ok(v('l-pm') === '9' && v('l-maint') === '8', `N2a units 6 applied the 5–8 defaults (pm ${v('l-pm')}, maint ${v('l-maint')})`);
typed('l-units', '');
ok(v('l-pm') === '8' && el('l-units').dataset.band === '1-4', `N2 a genuinely BLANK unit count resets a stale 5–8 state (pm ${v('l-pm')}) — only an incomplete entry is ignored`);
el('l-units').validity = { badInput: true };
el('l-units').dispatchEvent({ type: 'input', isTrusted: true });
ok(v('l-pm') === '8', 'N2b …and an incomplete entry still never fires the band rewrite');
el('l-units').validity = { badInput: false }; typed('l-units', '3');
// flip guide adopt-target re-runs the analysis and must not read as stale
globalThis.reviewDeal(FLIP.id); globalThis.analyzeFlip();
const tBefore = flip.getLastFlipResult().target;
el('fg-adopt').dispatchEvent({ type: 'click', isTrusted: true });
ok(flip.getLastFlipResult() && !el('flip-results').classList.contains('is-stale'), `N3 "Use DealFit midpoint" re-analyzes without a false stale state (target ${tBefore} → ${flip.getLastFlipResult().target})`);
globalThis.cancelDealReview('flip');
const cssSrc = readFileSync(join(ROOT, 'docs', 'src', 'css', 'styles.css'), 'utf8');
ok(/\.results\.is-stale \.btn-get-funding,\.results\.is-stale \.btn-action,\.results\.is-stale \.verdict-whatif,\.results\.is-stale \.whatif-link\{pointer-events:none\}/.test(cssSrc), 'N4 a stale result cannot hand off / share / open guidance until re-analyzed');
ok(F.computeLtr({ price: 100000, rentMo: 1000, vac: 7 }).vac === 7 && F.ltrGuidance({ type: 'ltr', price: 649900, rent: 6000, vac: 7, tax: 8000, ins: 2358 }).current.vac === 7, 'N5 guidance current.vac is a real number');
const mainSrc4 = readFileSync(join(ROOT, 'docs', 'src', 'js', 'main.js'), 'utf8');
ok(/else \{ clearStaleWatch\(type\); CLEAR_RESULT\[type\]\(\); \}/.test(mainSrc4) && /if \(unitsEl && unitsEl\.validity && unitsEl\.validity\.badInput\) return null;/.test(mainSrc4), 'N6 pins: abort invalidates the result; band guard is badInput-only');

// ── §O · stale-numeric lens correctives ─────────────────────────────────────
console.log('— §O stale lens correctives —');
globalThis.clearNewDeal('ltr');
for (const [id, val] of Object.entries(orange2)) typed(id, val);
typed('l-addr', '73 Orange Street, Bridgeport, CT 06607');
globalThis.analyzeLtr();
ok(el('ltr-funding-btn-trigger').disabled === false && el('lv-whatif').disabled === false, 'O1a fresh result: funding trigger + guidance affordance enabled');
typed('l-rent', '4000'); bump('rental-view-ltr');
ok(el('ltr-results').classList.contains('is-stale') && el('ltr-funding-btn-trigger').disabled === true && el('ltr-funding-btn-trigger').getAttribute('aria-disabled') === 'true' && el('lv-whatif').disabled === true, 'O1 while stale, the funding trigger and guidance affordance are DISABLED (keyboard-proof, not CSS-only)');
globalThis.analyzeLtr();
ok(!el('ltr-funding-btn-trigger').disabled && !el('lv-whatif').disabled, 'O1b re-Analyze re-enables them');
typed('l-addr', '99 Other Ave, Stamford, CT'); bump('rental-view-ltr');
ok(el('ltr-results').classList.contains('is-stale'), 'O2 an address edit marks stale (the saved record and handoff carry the Analyze-time address)');
const addrSave = await globalThis.saveDeal('ltr');
ok(addrSave.status === 'refused-stale', 'O2b …so Save is refused until re-analyzed');
typed('l-addr', '73 Orange Street, Bridgeport, CT 06607'); bump('rental-view-ltr');
ok(!el('ltr-results').classList.contains('is-stale'), 'O2c reverting the address un-stales');
const plSrc3 = readFileSync(join(ROOT, 'docs', 'src', 'js', 'pipeline.js'), 'utf8');
ok(/refused-stale, produced by the main\.js Save wrapper/.test(plSrc3), 'O3 the outcome contract comment lists refused-stale');
const mainSrc5 = readFileSync(join(ROOT, 'docs', 'src', 'js', 'main.js'), 'utf8');
ok(/u\.dataset\.band = propertyBand\(parseNumOpt\(u\.defaultValue != null \? u\.defaultValue : u\.value\)\);\n  if \(propertyBand\(parseNumOpt\(u\.value\)\) !== u\.dataset\.band\) syncBandDefaults\(p\);/.test(mainSrc5), 'O4 an early-typed unit count applies its band defaults once at init (executed in inputguard)');

// ── §P · the update path releases the A1 explicit-blank marker (pass-3 corrective) ──
console.log('— §P update-path release —');
{
  const src0 = storage.getDeals().find(d => d.id === ORANGE.id);
  const NULLREC = { ...src0, id: 990001, name: 'Cleared city/state', data: { ...src0.data, city: null, state: null } };
  await storage.saveDeals([...storage.getDeals(), NULLREC]); await tick();
  globalThis.clearNewDeal('ltr');
  globalThis.reviewDeal(990001);
  ok(el('l-city').dataset.explicitBlank === '1' && el('l-state').dataset.explicitBlank === '1' && el('l-city').value === '', 'P1 reviewing a record with explicit-null City / State sets the marker');
  globalThis.analyzeLtr();
  const updN = await globalThis.saveDeal('ltr');
  ok(updN && updN.mode === 'updated' && pipeline.getReviewingDealId() === null, `P2 Update Saved Deal lands and ends the review (${JSON.stringify(updN)})`);
  ok(!el('l-city').dataset.explicitBlank && !el('l-state').dataset.explicitBlank && !ue('l-addr') && !ue('l-price'), 'P3 …and releases BOTH the marker and the review userEdited protection — nothing leaks onto the next property screened on this form');
  ok(/if \(outcome && outcome\.mode === 'updated'\) \{ exitReviewUI\(type\); releaseReviewProtection\(type\); \}/.test(mainSrc5), 'P4 the Save wrapper releases on the update path (same law as cancel and delete-under-review)');
  // pass 4: a value the user typed DURING the review is the user's — the release must not strip it.
  globalThis.clearNewDeal('ltr');
  globalThis.reviewDeal(ORANGE.id);
  ok(el('l-vac').dataset.reviewPrefill === '1' && ue('l-vac'), 'P5 a prefilled field carries the reviewPrefill mark');
  typed('l-vac', '9');
  ok(!el('l-vac').dataset.reviewPrefill && ue('l-vac'), 'P6 a trusted keystroke clears the mark (the value is now the user\'s)');
  globalThis.analyzeLtr();
  const updT = await globalThis.saveDeal('ltr');
  ok(updT && updT.mode === 'updated' && ue('l-vac') && !ue('l-price') && !el('l-price').dataset.reviewPrefill, 'P7 after the update the typed vacancy keeps its protection; the untouched prefilled price is released');
  // pass 4: review prefill clears the marks AFTER it writes and re-runs the currency mask — a saved value never
  // lands under a stale aria-invalid / red state, whether or not the malformed text was ever analyzed.
  globalThis.clearNewDeal('ltr');
  typed('l-price', '12abc'); el('l-rent').value = ''; globalThis.analyzeLtr();
  ok(el('l-price').attrs['aria-invalid'] === 'true' && el('l-price').classList.contains('input-invalid') && el('l-rent').classList.contains('field-error'), 'P8 a malformed price (mask-flagged) and a blank rent (red, revealed)');
  globalThis.reviewDeal(ORANGE.id);
  ok(!el('l-price').attrs['aria-invalid'] && !el('l-price').classList.contains('input-invalid') && !el('l-price').classList.contains('field-error'), `P9 the prefilled price carries no aria-invalid, no mask class, no red state (value ${el('l-price').value})`);
  ok(!el('l-rent').classList.contains('field-error') && !el('l-rent').attrs['aria-invalid'], `P10 the blank-rent block is released too (value ${el('l-rent').value})`);
  globalThis.cancelDealReview('ltr');
  typed('l-price', '9x9');   // malformed, never analyzed
  globalThis.clearNewDeal('ltr');
  ok(!el('l-price').attrs['aria-invalid'] && !el('l-price').classList.contains('input-invalid') && el('l-price').value === '', 'P11 Clear & New Deal re-runs the mask on the reset value — no stale red state from text that was never analyzed');
  // pass 5: the pending-tax ('missing' status) prefill path re-runs the mask too.
  {
    const src1 = storage.getDeals().find(d => d.id === ORANGE.id);
    const PENDING = { ...src1, id: 990002, name: 'Pending tax', data: { ...src1.data, tax: null, taxStatus: 'missing' } };
    await storage.saveDeals([...storage.getDeals(), PENDING]); await tick();
    globalThis.clearNewDeal('ltr');
    typed('l-tax', '12ab');   // malformed, never analyzed
    ok(el('l-tax').classList.contains('input-invalid') && el('l-tax').attrs['aria-invalid'] === 'true', 'P12 the mask flags the junk');
    globalThis.reviewDeal(990002);
    ok(el('l-tax').value === '' && !el('l-tax').classList.contains('input-invalid') && !el('l-tax').attrs['aria-invalid'] && ue('l-tax'), 'P13 a pending-tax prefill lands blank, protected, and with NO stale mask state');
    globalThis.cancelDealReview('ltr'); globalThis.clearNewDeal('ltr');
  }
}

// ── §Q · DF-P1 quick-read provenance through the REAL review path ───────────
// Final re-verification N1 / N2 / I-b, executed on the real main.js prefill,
// keystroke guards, release and Clear & New Deal — labels only, no number.
console.log('— §Q DF-P1 quick-read provenance in a real saved-deal review —');
{
  const rowsQ = () => Object.fromEntries((el('fl-list').innerHTML.match(/<li>[\s\S]*?<\/li>/g) || []).map(li => {
    const t = li.replace(/<[^>]+>/g, '|').split('|').filter(Boolean); return [t[0], t[1]]; }));
  const FOUR = ['f-rate', 'f-points', 'f-cc1', 'f-cc2'];
  const ROW = { 'f-rate': 'Loan rate (interest-only)', 'f-points': 'Points', 'f-cc1': 'Buying costs', 'f-cc2': 'Selling costs' };
  const SAVED = 'From your saved deal', MINE = 'Your entry', DEF = 'DealFit default';
  globalThis.clearNewDeal('flip');
  globalThis.reviewDeal(FLIP.id);   // financed flip: loan 150,000; rate 10, points 3, buying 2, selling 5, hold 5 — all equal to the HTML defaults
  ok(FOUR.concat(['f-hold', 'f-loan']).every(id => el(id).dataset.reviewPrefill === '1' && ue(id)), 'Q1 the review prefill marks rate, points, buying, selling, hold and loan as saved');
  globalThis.analyzeFlip(); let r = rowsQ();
  const before = flip.getLastFlipResult();
  ok(FOUR.every(id => r[ROW[id]] === SAVED) && r['Hold period'] === SAVED && r['Loan amount'] === SAVED, 'Q2 untouched saved values read "From your saved deal" (even where they equal a default)');
  ok(!/your own entry/.test(el('fl-lead').textContent) && /from your saved deal/.test(el('fl-lead').textContent), 'Q3 the lead never calls the saved values "your own entry" (N2): ' + el('fl-lead').textContent);
  el('f-cc1').dispatchEvent({ type: 'input', isTrusted: false });
  ok(el('f-cc1').dataset.reviewPrefill === '1', 'Q4 a programmatic (untrusted) input event does not turn a saved value into the user\'s entry');
  typed('f-rate', '12'); typed('f-points', '2'); typed('f-cc1', '3'); typed('f-cc2', '6');
  ok(FOUR.every(id => !el(id).dataset.reviewPrefill && ue(id)), 'Q5 a real keystroke clears the saved-deal mark on rate, points, buying and selling (N1)');
  globalThis.analyzeFlip(); r = rowsQ();
  ok(FOUR.every(id => r[ROW[id]] === MINE), 'Q6 the retyped rate, points, buying and selling costs read "Your entry" (N1): ' + FOUR.map(id => r[ROW[id]]).join(' / '));
  ok(r['Hold period'] === SAVED && r['Loan amount'] === SAVED && r['Min Profit Target'] === SAVED, 'Q7 the values the user did not touch still read "From your saved deal"');
  ok(/either your own entry or a value from your saved deal/.test(el('fl-lead').textContent), 'Q8 the lead names both sources (N2)');
  const after = flip.getLastFlipResult();
  ok(near(after.rate, 0.12) && near(after.points, 0.02) && after.cc1 === 3 && after.cc2 === 6 && after.ask === before.ask && after.loan === before.loan, 'Q9 the analyzer used exactly the typed numbers (the guard changes labels, not inputs)');
  typed('f-rate', '10');   // I-b: the user types the default number back
  globalThis.analyzeFlip(); r = rowsQ();
  ok(r[ROW['f-rate']] === MINE, 'Q10 typing the default number (10%) during the review reads "Your entry", not the default (I-b)');
  globalThis.cancelDealReview('flip');
  ok(FOUR.every(id => ue(id)) && !ue('f-hold') && !el('f-hold').dataset.reviewPrefill, 'Q11 ending the review keeps the typed values the user\'s own and releases the untouched saved hold');
  globalThis.clearNewDeal('flip');
  ok(FOUR.concat(['f-hold']).every(id => !ue(id) && !el(id).dataset.reviewPrefill && v(id) === el(id).defaultValue), 'Q12 Clear & New Deal returns all five to unmarked defaults');
  typed('f-ask', '200000'); typed('f-arv', '320000'); typed('f-rep', '30000'); typed('f-loan', '150000');
  globalThis.analyzeFlip(); r = rowsQ();
  ok(FOUR.every(id => r[ROW[id]] === DEF) && r['Hold period'] === DEF, 'Q13 on a fresh deal the untouched defaults read "DealFit default"');
  typed('f-points', '3'); typed('f-cc2', '5');
  globalThis.analyzeFlip(); r = rowsQ();
  ok(r['Points'] === MINE && r['Selling costs'] === MINE && r[ROW['f-rate']] === DEF && r['Buying costs'] === DEF, 'Q14 a fresh deal: typing the default number reads "Your entry"; the untouched ones stay "DealFit default" (I-b)');
  globalThis.clearNewDeal('flip');
}

// ── §PB · Overnight wave 2026-11-24, Workstream B (accepted Phase 0 residual): analyzer fields filled from a
//    saved deal follow the ACCOUNT. On a switch to another account or a sign-out they are cleared (inputs,
//    result, name, notes, review) by the real main.js hideForeignAccountData, run through the auth chain.
console.log('— §PB analyzer data from a saved deal follows the account —');
{
  const A = globalThis.__authState; const signedInBefore = A.signedIn;
  const LTR_IDS = ['l-addr', 'l-city', 'l-state', 'l-price', 'l-rent', 'l-units', 'l-down', 'l-vac', 'l-tax', 'l-ins', 'l-hoa', 'l-util', 'l-maint', 'l-pm',
                   'l-capex', 'l-rate', 'l-amort', 'l-points', 'l-cc', 'l-target', 'l-ptype'];
  const snap = (ids) => Object.fromEntries(ids.map(id => [id, v(id)]));
  const seedAs = async (uid, deals) => { A.signedIn = true; A.uid = uid; await storage.hydratePipeline(); const r = await storage.saveDeals(deals); return r.ok; };
  // the oracle: what a fresh Clear & New Deal leaves on the LTR form (analyzer defaults + this market's presets)
  for (const id of LTR_IDS) { const e = el(id); if (e && e.defaultValue != null) e.value = String(e.defaultValue); }
  globalThis.clearNewDeal('ltr'); globalThis.clearNewDeal('flip');
  const FRESH = snap(LTR_IDS);
  const seeded = await seedAs('u-a', [ORANGE, STR, BRRR, FLIP]);
  globalThis.reviewDeal(ORANGE.id); globalThis.analyzeLtr();
  const REVIEWED = snap(LTR_IDS);
  const setup = seeded && !!ltr.getLastLtrResult() && REVIEWED['l-addr'] === '73 Orange Street, Bridgeport, CT 06607' && REVIEWED['l-price'] === '649,900' && v('ltr-deal-name') === ORANGE.name;
  globalThis.__notifyAuth();   // same account (token refresh / tab return)
  const keptSame = JSON.stringify(snap(LTR_IDS)) === JSON.stringify(REVIEWED) && !!ltr.getLastLtrResult() && pipeline.getReviewingDealId() === ORANGE.id;
  ok(setup && keptSame, 'PB1 setup: A reviews and analyzes Orange Street; a same-account auth event keeps the form, the result and the review');
  el('f-addr').value = '9 Elm St, Raleigh, NC 27601'; el('f-ask').value = '150,000';   // a typed-only flip form (no saved deal)
  const saves0 = saveCalls();
  A.uid = 'u-b'; globalThis.__notifyAuth();   // direct switch to B
  const AFTER = snap(LTR_IDS);
  const diff = LTR_IDS.filter(id => AFTER[id] !== FRESH[id]);
  ok(diff.length === 0, 'PB2 a direct switch A → B returns the whole LTR form to a fresh Clear & New Deal state (differs: ' + (diff.map(id => id + '=' + AFTER[id] + '≠' + FRESH[id]).join(', ') || 'none') + ')');
  const kept = LTR_IDS.filter(id => REVIEWED[id] !== FRESH[id] && AFTER[id] === REVIEWED[id]);
  ok(kept.length === 0 && ['l-addr', 'l-price', 'l-rent', 'l-tax', 'l-ins', 'l-down', 'l-units'].every(id => REVIEWED[id] !== AFTER[id] || REVIEWED[id] === FRESH[id]),
     'PB3 …no value that came from A’s saved deal remains (kept: ' + (kept.join(',') || 'none') + ')');
  ok(ltr.getLastLtrResult() === null && el('ltr-results').style.display === 'none' && pipeline.getReviewingDealId() == null && v('ltr-deal-name') === ''
     && el('ltr-save-btn').textContent === 'Save' && el('ltr-review-banner').style.display === 'none',
     'PB4 …and A’s result, deal name, review banner and "Update Saved Deal" mode are gone (nothing of A’s can be saved or handed off)');
  const sv = await pipeline.saveDeal('ltr');
  ok(/^refused/.test(sv && sv.status) && saveCalls() === saves0, 'PB5 a Save as B right after the switch is refused before any request (' + (sv && sv.status) + ')');
  // N1124 identity boundary — RE-PINNED: PB6 used to assert this typed-only form was KEPT across A → B. That was the
  // defect (A's unsaved inputs, result and notes stayed on screen as B and could be saved into B's pipeline): a form
  // typed while A was signed in is A's private in-progress work, so the switch clears it too.
  ok(v('f-addr') === '' && v('f-ask') === '' && flip.getLastFlipResult() === null, 'PB6 a form A only typed (no saved deal) is ALSO cleared on the direct switch A → B (re-pinned: keeping it was the leak)');
  // sign-out clears a reviewed deal
  globalThis.clearNewDeal('flip');
  const seededC = await seedAs('u-c', [FLIP]);
  const rv = globalThis.reviewDeal(FLIP.id);
  const flipLoaded = seededC && rv.status === 'reviewing' && v('f-addr') === '412 Oak St, Lexington SC' && v('flip-deal-name') === FLIP.name;
  A.signedIn = false; A.uid = ''; globalThis.__notifyAuth();
  ok(flipLoaded && v('f-addr') === '' && v('f-ask') === '' && v('flip-deal-name') === '' && v('flip-notes') === '' && pipeline.getReviewingDealId() == null && flip.getLastFlipResult() === null,
     'PB7 sign-out clears a reviewed saved deal (address, price, name, notes, review, result)');
  // N1124 — RE-PINNED: PB8 used to assert values typed (as A) after Clear & New Deal survive a switch to B. They are
  // A's in-progress work: cleared.
  await seedAs('u-a', [STR]); globalThis.__notifyAuth();   // A signs in (the forms were signed out: nothing to clear)
  globalThis.reviewDeal(STR.id); globalThis.clearNewDeal('rental');
  el('v-addr').value = '1 Pine Ct, Asheville, NC'; A.uid = 'u-b'; globalThis.__notifyAuth();
  ok(v('v-addr') === '', 'PB8 values A typed after Clear & New Deal are cleared on a switch to B (re-pinned: keeping them was the leak)');
  // PB10–PB13 (N1124 identity boundary): a typed-only draft follows the signed-in account it was typed under.
  A.signedIn = false; A.uid = ''; globalThis.__notifyAuth();   // sign-out: the forms are now signed-out forms
  typed('v-addr', '5 Birch Ln, Durham, NC'); typed('v-price', '275,000');   // typed while signed out (anonymous)
  await seedAs('u-b', []); globalThis.__notifyAuth();   // B signs in on this device
  ok(v('v-addr') === '5 Birch Ln, Durham, NC' && v('v-price') === '275,000', 'PB10 a draft typed while signed out is kept when an account signs in (no account’s data could be on it)');
  globalThis.__notifyAuth();   // same account again (token refresh / tab return / re-sign-in as B)
  ok(v('v-addr') === '5 Birch Ln, Durham, NC', 'PB11 a same-account auth event keeps the draft');
  A.signedIn = false; A.uid = ''; globalThis.__notifyAuth();   // B signs out (another tab, or the session ends — no reload)
  ok(v('v-addr') === '' && v('v-price') === '' && v('rental-deal-name') === '', 'PB12 sign-out clears a typed-only draft (it was typed while B was signed in)');
  // PB13: A types AND analyzes a flip (result + CPC funding CTA), then a direct switch to B
  await seedAs('u-a', []); globalThis.__notifyAuth();
  globalThis.clearNewDeal('flip');
  typed('f-addr', '88 Quill Ave, Columbia, SC'); typed('f-ask', '200,000'); typed('f-arv', '320,000'); typed('f-rep', '30,000');
  el('flip-deal-name').value = 'A private flip'; el('flip-notes').value = 'A private note';
  globalThis.analyzeFlip();
  const hadResult = !!flip.getLastFlipResult() && v('f-addr') !== '';
  const saves1 = saveCalls();
  A.uid = 'u-b'; globalThis.__notifyAuth();
  const svB = await pipeline.saveDeal('flip');
  ok(hadResult && flip.getLastFlipResult() === null && el('flip-results').style.display === 'none' && el('flip-funding-btn').innerHTML === ''
     && v('f-addr') === '' && v('f-ask') === '' && v('flip-deal-name') === '' && v('flip-notes') === '',
     'PB13 A’s unsaved flip (inputs, result, name, notes, CPC funding CTA) is gone after the switch to B');
  ok(/^refused/.test(svB && svB.status) && saveCalls() === saves1, 'PB13b a Save as B is refused before any request — nothing of A’s enters B’s pipeline (' + (svB && svB.status) + ')');
  ok(/analyzerOwner\[type\] = isSignedIn\(\) \? \(getUserId\(\) \|\| ''\) : '';/.test(mainSrc) && /function clearForeignAnalyzer\(type\) \{\s*for \(const \[fid, , kind\] of REVIEW_FIELDS\[type\]/.test(mainSrc)
     && mainSrc.indexOf('clearForeignAnalyzer(t)') < mainSrc.indexOf('if (dropForeignPipeline())'),
     'PB9 source: a review records the owning account; the pre-plan-check hook clears foreign analyzers before the pipeline drop');
  // PB14 (N1124) reload semantics, compiled from main.js source: the tab remembers (sessionStorage) the account its
  // forms were last shown under, so a browser-restored draft is kept on a same-account reload and cleared when the
  // reload finds another account or none.
  {
    const hmB = mainSrc.match(/function hideForeignAccountData\(\) \{([\s\S]*?)\r?\n\}/);
    const initM = mainSrc.match(/let formAccount = (\(\(\) => \{[\s\S]*?\}\)\(\));/);
    const initOf = (store) => new Function('formAccountStore', 'FORM_ACCOUNT_KEY', 'return ' + initM[1])(store, 'df_form_account');
    // RE-PINNED in Commercial C2 (review R1-F3, same-commit law): hideForeignAccountData now also ends a pending
    // C2 save / remembered plan when the forms leave an account (cancelResumeAndPlan) — provided here, and counted.
    let resumeCancels = 0;
    const run = (persisted, signedIn, uid) => { const cleared = []; let next = null;
      new Function('purgeForeignMarketSlots', 'renderAllSlots', 'renderGuideMarketIntel', 'getReviewingDealId', 'getDeals', 'dropForeignPipeline',
        'cancelDealReview', 'renderPipeline', 'updateAccountUI', 'document', 'analyzerOwner', 'isSignedIn', 'getUserId', 'clearForeignAnalyzer',
        'formAccount', 'setFormAccount', 'cancelResumeAndPlan', hmB[1])(() => 0, () => {}, () => {}, () => null, () => [], () => false, () => {}, () => {}, () => {},
        { getElementById: () => null }, { flip: '', rental: '', ltr: '', brrr: '' }, () => signedIn, () => uid, (t) => cleared.push(t), persisted, (u) => { next = u; }, () => { resumeCancels++; });
      return cleared.join() + '|' + next; };
    const ALL = 'flip,rental,ltr,brrr';
    ok(!!hmB && !!initM && initOf({ getItem: (k) => (k === 'df_form_account' ? 'u-a' : null) }) === 'u-a' && initOf(null) === '' && initOf({ getItem: () => { throw new Error('blocked'); } }) === '',
       'PB14a the remembered account is read from this tab’s sessionStorage at load ("" when storage is missing or blocked)');
    ok(run('u-a', true, 'u-a') === '|u-a', 'PB14b same-account reload: a restored draft is kept');
    ok(run('u-a', true, 'u-b') === ALL + '|u-b' && run('u-a', false, '') === ALL + '|', 'PB14c a reload that finds another account, or none, clears every analyzer');
    ok(run('', true, 'u-a') === '|u-a' && run('', false, '') === '|', 'PB14d a signed-out tab keeps its anonymous draft when an account signs in');
    { resumeCancels = 0; run('u-a', true, 'u-a'); run('', true, 'u-a'); const kept = resumeCancels; run('u-a', true, 'u-b'); run('u-a', false, '');
      ok(kept === 0 && resumeCancels === 2, 'PB14f (C2) leaving an account ends a pending save / remembered plan; same account or a first sign-in keeps it'); }
    ok(/formAccountStore\.setItem\(FORM_ACCOUNT_KEY, formAccount\)/.test(mainSrc) && /formAccountStore\.removeItem\(FORM_ACCOUNT_KEY\)/.test(mainSrc)
       && hmB[1].indexOf('setFormAccount(uidNow)') > hmB[1].indexOf('clearForeignAnalyzer(t)') && hmB[1].indexOf('setFormAccount(uidNow)') < hmB[1].indexOf('dropForeignPipeline()'),
       'PB14e source: the account is remembered (removed when signed out) after the clear and before the pipeline drop');
  }
  globalThis.clearNewDeal('rental'); globalThis.clearNewDeal('flip'); globalThis.clearNewDeal('ltr');
  A.signedIn = signedInBefore; A.uid = '';
}

// ── §UW · underwriting audit C1 (2026-12-10; independent review r1 H1, M1, M2) — the REAL main.js / flip.js / repair.js ─
console.log('— §UW underwriting audit C1 —');
{
  const digits = (id) => String(v(id)).replace(/[^0-9]/g, '');
  const fresh = () => { try { globalThis.cancelDealReview('flip'); } catch {} globalThis.clearNewDeal('flip'); };
  const fill = (pairs) => { for (const [id, val] of pairs) typed(id, val); };
  const A0 = { ...globalThis.__authState };
  Object.assign(globalThis.__authState, { signedIn: true, uid: 'u-uw' }); globalThis.__notifyAuth(); await tick();   // its own account, as §PB seeds
  await storage.hydratePipeline();
  const UWF = { ...FLIP, id: 9901, name: 'UW dollar-loan deal', data: { ...FLIP.data, loan: 120000 } };   // a saved deal with a fixed $120,000 loan
  const seeded = await storage.saveDeals([UWF]); await tick();
  ok(seeded.ok && storage.getDeals().some(d => d.id === 9901), 'UW0 a dollar-loan saved deal is seeded for its own account');
  // H1: percentages typed, then a dollar-loan saved deal reviewed → its loan survives and the analysis is financed.
  fresh(); fill([['f-ask', '135000'], ['f-rep', '50000'], ['f-lev-p', '85'], ['f-lev-r', '100']]);
  ok(digits('f-loan') === '164750' && el('f-loan').readOnly === true, 'UW1 percentages derive a read-only loan of $164,750');
  const rv = globalThis.reviewDeal(UWF.id);
  ok(rv && rv.status === 'reviewing' && digits('f-loan') === '120000' && el('f-loan').readOnly === false && v('f-lev-p') === '' && v('f-lev-r') === '',
     'UW2 (r1 H1) reviewing a $120,000-loan saved deal after percentages keeps its loan, editable, percentages blank (' + (rv && rv.status) + ', ' + v('f-loan') + ')');
  globalThis.analyzeFlip();
  const rH = flip.getLastFlipResult();
  ok(rH && rH.loan === 120000 && rH.financed === true && !rH.loanMode, 'UW3 (r1 H1) the reviewed deal analyzes financed at its saved loan, not all-cash');
  // L3: a dollar loan typed before trying percentages comes back when both are cleared.
  fresh(); fill([['f-ask', '135000'], ['f-rep', '50000'], ['f-loan', '120000'], ['f-lev-p', '85']]);
  const derived = digits('f-loan'); typed('f-lev-p', '');
  ok(derived === '114750' && digits('f-loan') === '120000' && el('f-loan').readOnly === false, 'UW4 (r1 L3) clearing the percentages gives back the typed $120,000 loan');
  // M1: the estimate's Undo ends when the investor types, and on Clear & New Deal.
  fresh(); el('sqft').value = '1400'; typed('f-rep', '40000'); globalThis.useRepairEstimate();
  const mid = digits('f-rep');
  ok(mid !== '40000' && el('rep-change-note').hidden === false && el('rep-undo').hidden === false && !ue('f-rep') && el('f-rep').dataset.autoFilled === '1',
     'UW5 "Use midpoint estimate" replaces $40,000 (→ $' + mid + '), confirms it with Undo, and the figure is now the estimator\u2019s (r1 L6)');
  globalThis.undoRepairEstimate();
  ok(digits('f-rep') === '40000' && ue('f-rep') && !el('f-rep').dataset.autoFilled && el('rep-undo').hidden === true, 'UW6 (r1 M2) Undo restores $40,000 AND the investor\u2019s ownership, and is then gone');
  globalThis.useRepairEstimate(); typed('f-rep', '61000');
  ok(el('rep-change-note').hidden === true && el('rep-undo').hidden === true, 'UW7 (r1 M1) typing a new figure ends the Undo');
  globalThis.undoRepairEstimate();
  ok(digits('f-rep') === '61000', 'UW8 (r1 M1) a stale Undo cannot overwrite the newer $61,000');
  globalThis.useRepairEstimate(); globalThis.clearNewDeal('flip');
  ok(el('rep-change-note').hidden === true && el('rep-undo').hidden === true, 'UW9 (r1 M1) Clear & New Deal ends the Undo');
  globalThis.undoRepairEstimate();
  ok(v('f-rep') === '', 'UW10 (r1 M1) … and it cannot write the old deal\u2019s $40,000 into the new one');
  // M2: the 1%-of-ARV warning reaches the screen through the real analyzer.
  fresh(); fill([['f-ask', '135000'], ['f-arv', '250000'], ['f-rep', '40000'], ['f-carry', '3250'], ['f-hold', '6']]);
  globalThis.analyzeFlip();
  ok(/more than 1% of ARV/.test(el('flip-input-errors').innerHTML) && /more than 1% of ARV/.test(el('flip-checks').innerHTML) && flip.getLastFlipResult(),
     'UW11 (r1 M2) the analyzer passes cost and ARV to the checks: the warning shows under Analyze and with the result, and the analysis still runs');
  // M2: select-on-focus — a DealFit value is selected; once the investor typed, it is not.
  fresh(); let sel = 0; el('f-hold').select = () => { sel++; };
  el('f-hold').dispatchEvent({ type: 'focus' }); const s1 = sel; typed('f-hold', '7'); el('f-hold').dispatchEvent({ type: 'focus' });
  ok(s1 === 1 && sel === 1, 'UW12 (r1 M2) a prefilled hold is selected on focus; after the investor types, focus leaves the caret alone');
  // M2: the plan sheet — fixed loan disclosed and flagged; percentages re-figured.
  const BENCH = [['f-ask', '135000'], ['f-arv', '230000'], ['f-rep', '50000'], ['f-hold', '8'], ['f-carry', '500'], ['f-cc1', '2'], ['f-cc2', '8'], ['f-target', '30000'], ['f-rate', '11'], ['f-points', '3']];
  fresh(); fill(BENCH.concat([['f-loan', '164750']])); globalThis.analyzeFlip(); globalThis.showMaxOfferScenario('analyzer');
  const hF = el('maxoffer-body').innerHTML;
  ok(/fixed \$164,750 at every price/.test(hF) && /not a realistic loan/.test(hF) && /109\.8% LTC/.test(hF) && />n\/a</.test(hF) && /\$108,407/.test(hF),
     'UW13 (r1 M2) fixed loan: the plan discloses it, flags 109.8% LTC at the $100,000 opening offer and shows cash / ROI as n/a');
  fresh(); fill(BENCH.concat([['f-lev-p', '85'], ['f-lev-r', '100']])); globalThis.analyzeFlip(); globalThis.showMaxOfferScenario('analyzer');
  const hP = el('maxoffer-body').innerHTML;
  ok(/\$110,516/.test(hP) && /85% of price \+ 100% of rehab/.test(hP) && !/not a realistic loan/.test(hP) && !/fixed \$/.test(hP),
     'UW14 percentages: the plan re-figures the loan (walk-away $110,516) with no fixed-loan flag');
  // L2: a programmatic Repair-cost write re-derives the percentage loan box.
  el('sqft').value = '1400'; globalThis.useRepairEstimate();
  ok(digits('f-loan') === String(Math.round(0.85 * 135000 + +digits('f-rep'))), 'UW15 (r1 L2) after "Use midpoint estimate" the derived loan follows the new repair figure (' + v('f-loan') + ')');
  // r2 survivors: a review ends another deal's Undo; a review-prefilled hold is replaced on focus (L7); Undo of an
  // estimator figure is not the investor's edit (L5).
  fresh(); el('sqft').value = '1400'; typed('f-rep', '40000'); globalThis.useRepairEstimate();
  globalThis.reviewDeal(UWF.id);
  ok(el('rep-change-note').hidden === true && el('rep-undo').hidden === true, 'UW16 (r2) opening a saved deal for review ends the previous deal\u2019s Undo');
  globalThis.undoRepairEstimate();
  ok(digits('f-rep') === '30000', 'UW17 (r2) … so Undo cannot write $40,000 over the reviewed $30,000');
  let sel2 = 0; el('f-hold').select = () => { sel2++; }; el('f-hold').dispatchEvent({ type: 'focus' });
  ok(el('f-hold').dataset.reviewPrefill === '1' && sel2 === 1, 'UW18 (r1 L7) a hold prefilled by a review is selected on focus (a tap replaces it)');
  fresh(); el('sqft').value = '1400'; globalThis.calcRepair(); delete el('f-rep').dataset.rfInvestor; delete el('f-rep').dataset.repUndone;   // Rapid Fire clears the signal before each action
  globalThis.useRepairEstimate(); globalThis.undoRepairEstimate();
  ok(!el('f-rep').dataset.repUndone, 'UW19 (r1 L5) undoing back to an estimator figure is not recorded as the investor\u2019s edit');
  fresh();
  Object.assign(globalThis.__authState, A0); globalThis.__notifyAuth(); await tick();
}

// ── DF-UI-341 (2026-12-15): "Review & Re-analyze" keeps every digit of a saved percentage ───────────────────────────────
// The stored-fraction fields (Fix & Flip rate and points, the Short-Term rate) were written back rounded to two decimals, so
// a 6.875% deal was re-analyzed at 6.88%. Real reviewDeal, real analyzers, real save.
console.log('— SP saved precision —');
{
  const A0 = { ...globalThis.__authState }, keep = JSON.parse(snapshot());
  const PF = { ...FLIP, id: 9101, name: 'Precision flip', data: { ...FLIP.data, cc1: 2.125, cc2: 5.375, rate: 7.125 / 100, points: 2.375 / 100, loan: 150000.55 } };
  const PP = { ...FLIP, id: 9102, name: 'Precision pct flip', data: { ...FLIP.data, rate: 6.875 / 100, points: 1.0625 / 100, loanMode: 'pct', levPurchase: 87.125, levRehab: 62.375, loan: (200000 * 87.125 + 30000 * 62.375) / 100 } };
  const PS = { ...STR, id: 9103, name: 'Precision STR', data: { ...STR.data, interestRate: 6.875 / 100, down: 22.5, occ: 64.25, mgmt: 3.125, pm: 10.375 } };
  const PX = { ...FLIP, id: 9104, name: 'Precision mixed', data: { ...FLIP.data, loanMode: 'pct', levPurchase: 85, levRehab: 100, loan: 123456.78 } };
  await storage.saveDeals([...keep, PF, PP, PS, PX]);
  const start = snapshot(), rec = (id) => storage.getDeals().find(d => d.id === id);
  const flipF = (d) => F.computeFlip({ ask: d.ask, arv: d.arv, rep: d.rep, hold: d.hold, cc1: d.cc1 / 100, cc2: d.cc2 / 100, carry: d.carry, loan: d.loan, rate: d.rate, points: d.points, self: false, ...(d.loanMode === 'pct' ? { levPurchase: d.levPurchase, levRehab: d.levRehab } : {}) });

  globalThis.reviewDeal(PF.id);
  ok(v('f-rate') === '7.125' && v('f-points') === '2.375' && v('f-cc1') === '2.125' && v('f-cc2') === '5.375' && v('f-loan') === '150,000.55', `SP1 a saved flip opens with every digit (rate ${v('f-rate')}, points ${v('f-points')}, loan ${v('f-loan')})`);
  ok(snapshot() === start, 'SP2 opening it changes no saved deal');
  globalThis.analyzeFlip(); let L = flip.getLastFlipResult();
  ok(L && L.rate === PF.data.rate && L.points === PF.data.points && L.loan === PF.data.loan && L.profit === flipF(PF.data).profit, 'SP3 analyzing it unchanged uses the saved rate, points and loan exactly, and gives the engine\'s own figures for them');
  await globalThis.saveDeal('flip');
  ok(rec(PF.id).data.rate === PF.data.rate && rec(PF.id).data.points === PF.data.points && rec(PF.id).data.cc1 === 2.125 && rec(PF.id).data.cc2 === 5.375, 'SP4 updating it unchanged stores the same percentages');
  globalThis.reviewDeal(PF.id); typed('f-arv', '330000'); globalThis.analyzeFlip(); await globalThis.saveDeal('flip');
  ok(rec(PF.id).data.arv === 330000 && rec(PF.id).data.rate === PF.data.rate && rec(PF.id).data.points === PF.data.points, 'SP5 editing only the ARV keeps them');
  globalThis.reviewDeal(PF.id); typed('f-rate', '6.0625'); typed('f-points', '0'); globalThis.analyzeFlip(); await globalThis.saveDeal('flip');
  ok(rec(PF.id).data.rate === 6.0625 / 100 && rec(PF.id).data.points === 0, 'SP6 an intended change to 6.0625% and 0 points is saved as typed');
  globalThis.reviewDeal(PF.id); ok(v('f-rate') === '6.0625' && v('f-points') === '0', 'SP7 and reopens as typed, zero included'); globalThis.cancelDealReview('flip');

  globalThis.reviewDeal(PP.id); globalThis.analyzeFlip(); L = flip.getLastFlipResult();
  ok(v('f-lev-p') === '87.125' && v('f-lev-r') === '62.375' && v('f-rate') === '6.875' && v('f-points') === '1.0625' && L && L.rate === PP.data.rate && L.loan === PP.data.loan && L.profit === flipF(PP.data).profit, 'SP8 a percentage-financed deal: both loan percentages, the rate and the points, and the same loan and profit');
  globalThis.cancelDealReview('flip');

  globalThis.reviewDeal(PS.id);
  ok(v('v-interest-rate') === '6.875' && v('v-down') === '22.5' && v('v-occ') === '64.25' && v('v-mgmt') === '3.125' && v('v-pm') === '10.375', `SP9 a saved Short-Term deal opens at ${v('v-interest-rate')}%, its other percentages in full`);
  globalThis.analyzeRental(); const R1 = rental.getLastRentalResult();
  const D = PS.data, S1 = F.computeStr ? F : await import(JS + 'strFinance.js');
  const want = S1.computeStr({ price: D.price, rent: D.rent, down: D.down / 100, occ: D.occ / 100, mgmt: D.mgmt / 100, pm: D.pm / 100, tax: D.tax, maint: D.maint, furnish: D.furnish, tgtCoc: D.tgtCoc, interestRate: D.interestRate, util: D.util || 0, hoa: D.hoa || 0 });
  ok(R1 && R1.interestRate === D.interestRate && near(R1.cashflow, want.cashflow, 1e-6) && near(R1.dscr, want.dscr, 1e-9), 'SP10 and re-analyzes at exactly 6.875%, with the Short-Term engine\'s own figures');
  await globalThis.saveDeal('rental'); ok(rec(PS.id).data.interestRate === D.interestRate, 'SP11 updating it unchanged stores 6.875%');

  globalThis.reviewDeal(PX.id); ok(v('f-loan') === '123,456.78' && v('f-lev-p') === '', `SP12 a mixed record (a fixed loan with leftover percentages) keeps its loan's cents (${v('f-loan')})`); globalThis.cancelDealReview('flip');
  { let bad = 0; for (const x of [0, 0.125, 3.0625, 6.99, 7.1, 7.25, 9.875, 12.34567, 33.333]) { const d = { ...FLIP, id: 9105, data: { ...FLIP.data, rate: x / 100, points: x / 100 } }; await storage.saveDeals([...storage.getDeals().filter(q => q.id !== 9105), d]); globalThis.reviewDeal(9105); if (v('f-rate') !== String(x) || v('f-points') !== String(x)) bad++; globalThis.cancelDealReview('flip'); } ok(bad === 0, 'SP13 ordinary and fractional percentages, and zero, open exactly as saved'); }
  await storage.saveDeals(keep); Object.assign(globalThis.__authState, A0);
}

// ── §RV · handoff of 2026-12-24 F2, after independent review round 11 ─────────────────────────────────────────────
// A flip saved with its OWN market (Charlotte), reviewed while the selected region is another one (Bridgeport). The result must
// not say its benchmarks come from the region, and the review must write no input the record did not carry.
console.log('— §RV a reviewed flip and its own market —');
{ const KF = { ...FLIP, id: 9101, name: '9 Elm St — Charlotte NC', data: { ...FLIP.data, addr: '9 Elm St, Charlotte, NC 28205', city: 'Charlotte', state: 'NC', dealMarket: { id: 'charlotte-nc', regionalOnly: false } } };
  const KL = { ...KF, id: 9102, name: '9 Elm St — Charlotte NC (no target)', data: { ...KF.data } }; delete KL.data.target;
  await storage.saveDeals([...storage.getDeals(), KF, KL]);
  globalThis.handleSlotClick(0, 'bridgeport-ct');
  const beforeK = snapshot();
  globalThis.reviewDeal(9101);
  ok(v('f-target') === '40,000' && v('f-hold') === '5' && v('f-carry') === '900' && v('f-rep') === '30,000' && v('f-loan') === '150,000', 'RV1 the review shows the saved figures (target, hold, carry, repairs, loan)');
  globalThis.analyzeFlip();
  const kc = String(el('flip-checks').innerHTML || '');
  ok(flip.getLastFlipResult() && !/benchmarks come from/.test(kc) && !/Bridgeport/.test(kc), 'RV2 the result does not say the benchmarks come from the selected region (got: ' + kc.replace(/<[^>]+>/g, ' ').slice(0, 120) + ')');
  ok(snapshot() === beforeK, 'RV2b reviewing and analyzing stored nothing');
  globalThis.reviewDeal(9102);
  ok(v('f-target') === '40,000' && !ue('f-target') && v('f-hold') === '5', 'RV3 a record saved without a target keeps the form default in a review; no market preset writes it (got ' + v('f-target') + ')');
  await storage.saveDeals(storage.getDeals().filter(d => d.id !== 9101 && d.id !== 9102));
}

// ── §SRC · handoff of 2026-12-24 F3 and F7 (owner: "Yes, build them") ───────────────────────────────────────────────
// F3: which inputs of a saved flip were assumed comes back in a review, stays with a figure that is not retyped, and leaves
// with a figure that is. F7: the Cancel review button empties the analyzer; the saved deal is untouched.
console.log('— §SRC saved input tags through a review; Cancel review clears —');
{ const TAGS = { rep: 'estimate', target: 'market', hold: 'default', carry: 'estimate', cc1: 'default', cc2: 'default', rate: 'default', points: 'default' };
  const TF = { ...FLIP, id: 9201, name: '5 Pine St — Lexington (tagged)', data: { ...FLIP.data, inputSrc: { ...TAGS } } };
  const OF = { ...FLIP, id: 9202, name: '5 Pine St — Lexington (older record)', data: { ...FLIP.data } };
  await storage.saveDeals([...storage.getDeals(), TF, OF]);
  const before = snapshot();
  const srcText = () => String(el('fl-list').innerHTML || '').replace(/<[^>]+>/g, ' ');
  globalThis.reviewDeal(9201); globalThis.analyzeFlip();
  const r1 = flip.getLastFlipResult();
  ok(r1 && JSON.stringify(Object.entries(r1.inputSrc || {}).sort()) === JSON.stringify(Object.entries(TAGS).sort()),
     'SRC1 a reviewed deal re-analyzed untouched keeps every tag it was saved with, and adds none (got ' + JSON.stringify(r1 && r1.inputSrc) + ')');
  ok(/Planning estimate, from your saved deal/.test(srcText()) && /DealFit default, from your saved deal/.test(srcText()) && /Market estimate, from your saved deal/.test(srcText()),
     'SRC2 the result names each carried tag and where it came from');
  ok(/plus 8 assumed inputs/.test(String(el('fl-lead').textContent || '')) && /Repair budget/.test(srcText()), 'SRC3 the lead counts them as assumed again, the repair budget included (got: ' + String(el('fl-lead').textContent || '').slice(0, 90) + ')');
  ok(/1 value comes from your saved deal/.test(String(el('fl-lead').textContent || '')), 'SRC3b the loan, which carried no tag, still reads as a saved value');
  // The investor retypes the hold period and the repair budget: those two are theirs now.
  for (const [id, val] of [['f-hold', '7'], ['f-rep', '41,000']]) { el(id).value = val; delete el(id).dataset.reviewPrefill; el(id).dataset.userEdited = '1'; }
  globalThis.analyzeFlip();
  const r2 = flip.getLastFlipResult();
  ok(r2 && r2.inputSrc && !('hold' in r2.inputSrc) && !('rep' in r2.inputSrc) && r2.inputSrc.cc1 === 'default' && r2.inputSrc.target === 'market', 'SRC4 a retyped figure loses its tag; the untouched ones keep theirs (got ' + JSON.stringify(r2 && r2.inputSrc) + ')');
  ok(snapshot() === before, 'SRC5 reviewing and analyzing stored nothing');
  // A record saved before the field existed claims nothing it cannot know.
  globalThis.reviewDeal(9202); globalThis.analyzeFlip();
  const r3 = flip.getLastFlipResult();
  ok(r3 && !('inputSrc' in r3) && /No input listed below is assumed/.test(String(el('fl-lead').textContent || '')), 'SRC6 an older record reviews as before: saved values, no invented tag (got ' + JSON.stringify(r3 && r3.inputSrc) + ')');
  // The tags leave with the review: the next deal on the form is not described by them.
  globalThis.cancelDealReview('flip'); globalThis.reviewDeal(9201); globalThis.cancelDealReview('flip'); globalThis.analyzeFlip();
  const r4 = flip.getLastFlipResult();
  ok(r4 && !/from your saved deal/.test(srcText()), 'SRC7 once the review is cancelled nothing on the form is described by the saved deal\'s tags');
  // F7: the banner's button.
  globalThis.reviewDeal(9201);
  ok(/onclick="cancelReviewAndClear\('flip'\)">Cancel review<\/button>/.test(String(el('flip-review-banner').innerHTML || '')), 'CR1 the banner\'s Cancel review button calls the clearing cancel');
  el('f-ask').value = '123,456'; delete el('f-ask').dataset.reviewPrefill;
  const out = globalThis.cancelReviewAndClear('flip');
  ok(out && out.status === 'cancelled' && out.cleared === true && pipeline.getReviewingDealId() === null, 'CR2 the review is over');
  ok(v('f-ask') === '' && v('f-arv') === '' && v('f-rep') === '' && v('f-addr') === '' && v('flip-deal-name') === '' && v('flip-notes') === '', 'CR3 the analyzer is empty: price, ARV, repairs, address, name and notes (got ask "' + v('f-ask') + '", name "' + v('flip-deal-name') + '")');
  ok(el('flip-review-banner').style.display === 'none' && el('flip-save-btn').textContent === 'Save' && !el('f-rep').dataset.reviewPrefill, 'CR4 the banner is gone, Save is Save again and no field is still marked as prefilled');
  ok(snapshot() === before, 'CR5 the saved deal was not touched');
  const stay = (() => { globalThis.reviewDeal(9201); const r = globalThis.cancelDealReview('flip'); return r.status === 'cancelled' && v('f-ask') === '200,000'; })();
  ok(stay, 'CR6 the plain cancel used by sign-out and delete still leaves the values (only the button clears)');
  globalThis.clearNewDeal('flip');
  // Review round 12, finding 1: a deal saved BEFORE the field existed, whose repair budget the estimator owned, keeps its mark
  // through Review & Re-analyze (it used to come back as repSource 'manual' with no tag, so the shared page lost the mark).
  const EF = { ...FLIP, id: 9204, name: '5 Pine St — Lexington (estimator, older)', data: { ...FLIP.data, repSource: 'estimator' } };
  await storage.saveDeals([...storage.getDeals(), EF]);
  globalThis.reviewDeal(9204); globalThis.analyzeFlip();
  const r5 = flip.getLastFlipResult();
  ok(r5 && r5.inputSrc && r5.inputSrc.rep === 'estimate' && Object.keys(r5.inputSrc).length === 1 && /Repair budget\s*Planning estimate, from your saved deal/.test(srcText()),
     'SRC8 an older estimator deal re-analyzed in a review still says its repair budget is a planning estimate, and claims nothing else (got ' + JSON.stringify(r5 && r5.inputSrc) + ')');
  el('f-rep').value = '33,000'; delete el('f-rep').dataset.reviewPrefill; el('f-rep').dataset.userEdited = '1'; globalThis.analyzeFlip();
  ok(flip.getLastFlipResult() && !('inputSrc' in flip.getLastFlipResult()), 'SRC9 once that budget is retyped it is the investor\'s own and no tag is saved');
  globalThis.cancelReviewAndClear('flip');
  // Review round 12, finding 3: the clearing cancel on another analyzer's banner (it was exercised on Fix & Flip only).
  const OL = { ...ORANGE, id: 9203, name: 'Orange copy for the clearing cancel' };
  await storage.saveDeals([...storage.getDeals(), OL]);
  const beforeL = snapshot();
  globalThis.reviewDeal(9203);
  ok(/onclick="cancelReviewAndClear\('ltr'\)">Cancel review<\/button>/.test(String(el('ltr-review-banner').innerHTML || '')) && v('l-price') !== '', 'CR7 the Long-Term banner carries the same clearing button, over a prefilled form');
  const outL = globalThis.cancelReviewAndClear('ltr');
  const rentAfter = v('l-rent'); globalThis.clearNewDeal('ltr');   // a fresh Long-Term form may show the selected market's rent estimate: the cancel must leave exactly that
  ok(outL.cleared === true && pipeline.getReviewingDealId() === null && v('l-price') === '' && rentAfter !== '6,000' && rentAfter === v('l-rent') && v('l-addr') === '' && el('ltr-review-banner').style.display === 'none' && el('ltr-save-btn').textContent === 'Save' && snapshot() === beforeL,
     'CR8 Cancel review on Long-Term ends the review and empties that analyzer; the saved deal is untouched (rent box "' + rentAfter + '", a fresh form\'s "' + v('l-rent') + '")');
  await storage.saveDeals(storage.getDeals().filter(d => ![9201, 9202, 9203, 9204].includes(d.id)));
}

console.log(`\ndealreview: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
