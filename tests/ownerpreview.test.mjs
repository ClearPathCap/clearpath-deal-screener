// DF-OWNER-01 · Customer Experience Preview — client law + static server law.
// Run: node --import ./tests/_hooks/register-stubs.mjs tests/ownerpreview.test.mjs
//
// The REAL shipped auth.js, tiers.js and ownerPreview.js run against the scripted provider stub (tests/_hooks; no
// production seam) and a minimal DOM. The database side (owner-only enforcement, no impersonation, expiry, billing
// isolation, and the three signed-in previews matched row for row against real customers' server gates) is executed by
// supabase/tests/verify_owner_preview_local.sql on a local Postgres; §S here pins that file and migration 0017 statically.
//
//  §A  parsing the server's answer fails closed (only an explicit owner:true counts)
//  §B  signed out / non-owner / error: no RPC beyond the status read, no markup, no start/end call
//  §C  owner: the control renders only after the server says yes; start sends ONLY {p_tier, p_minutes}, then reloads
//  §D  a live preview: page notices + state come from the server; the tier comes from current_tier() only; end; expiry re-syncs
//  §E  an account switch mid-flight never shows one account's control to another
//  §F  the three signed-in views are the real entitlement state (identical to a real customer on that plan)
//  §H  an open page follows the server: removal, End or a switch elsewhere show promptly (re-check only while previewing)
//  §G  static law of the client module, main.js wiring, markup and CSS
//  §S  static law of migration 0017, its local suite and the two Edge Function refusals
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { OWNER01_MIGRATION, OWNER01_MIGRATIONS_IN_TREE } from './_owner01_repin.mjs';   // the migration's name and the tree's count: integration point (review R1 L4)
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n');

let pass = 0, fail = 0;
const fails = [];
const ok = (c, m) => { if (c) pass++; else { fail++; fails.push(m); } };

// ── browser shims (Node only) ────────────────────────────────────────────────
globalThis.location = { search: '', href: 'https://dealfit.example/', reload() {} };
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
class El {
  constructor(tag) { this.tagName = String(tag).toUpperCase(); this.children = []; this.attrs = {}; this.dataset = {}; this.textContent = ''; this.listeners = {}; this.parentNode = null; this.id = ''; }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') this.id = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  insertBefore(c, ref) { c.parentNode = this; const i = this.children.indexOf(ref); if (i < 0) this.children.push(c); else this.children.splice(i, 0, c); return c; }
  get nextSibling() { const s = this.parentNode ? this.parentNode.children : []; return s[s.indexOf(this) + 1] || null; }
  get className() { return this.attrs.class || ''; }
  querySelector(sel) { return walk(this).slice(1).find(n => n.className.split(' ').includes(sel.slice(1))) || null; }
  remove() { if (this.parentNode) { this.parentNode.children = this.parentNode.children.filter(x => x !== this); this.parentNode = null; } }
  addEventListener(t, f) { (this.listeners[t] ??= []).push(f); }
  click() { (this.listeners.click || []).forEach(f => f()); }
  closest(sel) { for (let n = this; n; n = n.parentNode) if (sel === '[data-owner-preview="1"]' && n.dataset && n.dataset.ownerPreview === '1') return n; return null; }
  get allText() { return this.textContent + this.children.map(c => c.allText).join(''); }
}
const walk = (n) => [n, ...n.children.flatMap(walk)];
const body = new El('body');
const accountRow = new El('div'); accountRow.setAttribute('id', 'account-row'); body.appendChild(accountRow);
const pages = ['flip', 'pipeline', 'guide'].map(id => { const pg = new El('div'); pg.setAttribute('id', 'page-' + id); pg.setAttribute('class', 'page');
  const h = new El('div'); h.setAttribute('class', 'header'); pg.appendChild(h); const c = new El('div'); c.setAttribute('class', 'content'); pg.appendChild(c); body.appendChild(pg); return pg; });
globalThis.document = { body, createElement: (t) => new El(t), getElementById: (id) => walk(body).find(n => n.id === id) || null,
  querySelectorAll: (sel) => walk(body).filter(n => n.className.split(' ').includes(sel.slice(1))) };
const notices = () => document.querySelectorAll('.owner-preview-notice');
const byId = (id) => document.getElementById(id);
const buttons = () => walk(byId('owner-preview-block') || new El('x')).filter(n => n.tagName === 'BUTTON');
let ticks = [];
globalThis.setInterval = (f) => { ticks.push(f); return ticks.length; };
globalThis.clearInterval = () => { ticks = []; };
const flush = () => new Promise(r => setTimeout(r, 5));
// Page events (§H): document listeners (visibility, capture-phase taps and changes) and window listeners (focus, pageshow, online).
const docOn = {}, winOn = {};
document.visibilityState = 'visible';
document.addEventListener = (t, f, capture) => { (docOn[t] ??= []).push({ f, capture: capture === true }); };
globalThis.window = { addEventListener: (t, f) => { (winOn[t] ??= []).push({ f, capture: false }); } };
const fire = (on, t, ev = {}) => (on[t] || []).forEach(l => l.f(ev));

const auth = await import('../docs/src/js/auth.js');
const tiers = await import('../docs/src/js/tiers.js');
const OP = await import('../docs/src/js/ownerPreview.js');

let reloads = 0, refreshes = 0;
let nowMs = Date.parse('2026-12-14T12:00:00Z');
const iso = (ms) => new Date(ms).toISOString();
OP.initOwnerPreview({ reload: () => { reloads++; }, refreshTierUI: () => { refreshes++; }, now: () => nowMs });

const sessionFor = (id) => ({ user: { id, email: id + '@example.test' } });
const calls = (name) => (globalThis.__stubSupabase.rpcCalls || []).filter(c => c.name === name);
const boot = async (cfg) => { globalThis.__stubSupabase = cfg; await auth.initAuthAndEntitlement(); await flush(); };
const reset = () => { reloads = 0; refreshes = 0; };

// ══ §A parse ═══════════════════════════════════════════════════════════════════
for (const bad of [null, undefined, {}, [], 'owner', { owner: false }, { owner: 'true' }, { owner: 1 }, { preview_tier: 'pro' }]) {
  ok(OP.parseOwnerStatus(bad).owner === false, 'A1 not an owner: ' + JSON.stringify(bad));
}
{ const s = OP.parseOwnerStatus({ owner: true });
  ok(s.owner === true && s.previewTier === null && s.expiresAt === null, 'A2 an owner without a preview'); }
ok(OP.parseOwnerStatus({ owner: true, preview_tier: 'platinum', expires_at: iso(nowMs + 6e4) }).previewTier === null, 'A3 an unknown plan is never shown as a preview');
{ const s = OP.parseOwnerStatus({ owner: true, preview_tier: 'investor', expires_at: '2026-12-14T12:20:00+00:00', account_tier: 'pro' });
  ok(s.previewTier === 'investor' && s.expiresAt === Date.parse('2026-12-14T12:20:00Z') && s.accountTier === 'pro', 'A4 a live preview parses (tier, expiry, real plan)'); }
ok(Object.isFrozen(OP.parseOwnerStatus({ owner: true })), 'A5 the parsed state is frozen');
ok(OP.minutesLeft(nowMs + 19 * 6e4 + 1, nowMs) === 20 && OP.minutesLeft(nowMs - 1, nowMs) === 0 && OP.minutesLeft(null, nowMs) === null, 'A6 minutes left round up, never negative');

// ══ §B signed out / non-owner / errors ═══════════════════════════════════════
await boot({ session: null, rpc: { current_tier: { data: 'pro', error: null } } });
ok(calls('owner_preview_status').length === 0 && OP.ownerPreviewState().owner === false, 'B1 signed out: no status call, not an owner');
ok(!byId('owner-preview-block') && notices().length === 0, 'B2 signed out: no preview markup at all');
ok(tiers.getActiveTier() === 'starter', 'B3 signed out is the starter view (no session = the visitor view)');

const nonOwnerRpc = { current_tier: { data: 'investor', error: null }, owner_preview_status: { data: { owner: false }, error: null },
  start_tier_preview: { data: { ok: true }, error: null }, end_tier_preview: { data: { ok: true }, error: null } };
await boot({ session: sessionFor('cust-1'), rpc: nonOwnerRpc });
ok(calls('owner_preview_status').length === 1, 'B4 boot asks the server once whether this account is an owner (after the plan check)');
{ const order = globalThis.__stubSupabase.rpcCalls.map(c => c.name);
  ok(order.indexOf('current_tier') > -1 && order.indexOf('current_tier') < order.indexOf('owner_preview_status'), 'B5 the plan check runs first; the status read never delays it'); }
ok(!byId('owner-preview-block') && notices().length === 0, 'B6 a non-owner gets no preview markup');
reset();
ok((await OP.startOwnerPreview('pro')).ok === false && (await OP.endOwnerPreview()).ok === false, 'B7 a non-owner cannot start or end a preview from the client');
ok(calls('start_tier_preview').length === 0 && calls('end_tier_preview').length === 0 && reloads === 0, 'B8 …no start/end request is even sent, nothing reloads');
ok(tiers.getActiveTier() === 'investor', 'B9 the non-owner keeps the plan the server reported');
for (const [label, rpc] of [['error', { data: null, error: { message: 'nope' } }], ['malformed', { data: 'owner', error: null }], ['owner:"true"', { data: { owner: 'true' }, error: null }]]) {
  await boot({ session: sessionFor('cust-2'), rpc: { ...nonOwnerRpc, owner_preview_status: rpc } });
  ok(!byId('owner-preview-block') && OP.ownerPreviewState().owner === false, 'B10 fail closed on a status ' + label + ': no markup');
}
await boot({ session: sessionFor('cust-3'), rpc: nonOwnerRpc, rpcThrows: false });
globalThis.__stubSupabase.rpcThrows = true;
await OP.refreshOwnerPreview();
ok(OP.ownerPreviewState().owner === false && !byId('owner-preview-block'), 'B11 fail closed when the status call throws');
globalThis.__stubSupabase.rpcThrows = false;

// ══ §C owner, no live preview ══════════════════════════════════════════════════
const ownerRpc = (over = {}) => ({ current_tier: { data: 'pro', error: null },
  owner_preview_status: { data: { owner: true, preview_tier: null, expires_at: null, account_tier: 'pro', max_minutes: 120 }, error: null },
  start_tier_preview: { data: { ok: true, preview_tier: 'investor', expires_at: iso(nowMs + 30 * 6e4) }, error: null },
  end_tier_preview: { data: { ok: true, ended: true }, error: null }, ...over });
reset();
await boot({ session: sessionFor('owner-1'), rpc: ownerRpc() });
const block = byId('owner-preview-block');
ok(!!block && block.parentNode === accountRow, 'C1 the control renders inside the signed-in account row only after the server said owner');
ok(buttons().filter(b => b.attrs.class === 'owner-preview-btn').map(b => b.textContent).join('|') === 'Starter (free)|Investor|Pro', 'C2 three plan buttons: Starter (free), Investor, Pro');
ok(notices().length === 0, 'C3 no page notice without a live preview');
ok(/owner only/i.test(block.allText) && /real plan \(Pro\) and billing do not change/.test(block.allText) && /private window/.test(block.allText)
   && /Checkout and subscription management are paused/.test(block.allText) && /your own account’s real data/.test(block.allText),
   'C4 the control says: owner only, real plan + billing unchanged, billing paused, own data is real, signed out = private window');
const tierBefore = store.get('tier');
buttons().find(b => b.textContent === 'Investor').click();
await flush();
{ const c = calls('start_tier_preview');
  ok(c.length === 1 && JSON.stringify(Object.keys(c[0].args).sort()) === '["p_minutes","p_tier"]' && c[0].args.p_tier === 'investor' && c[0].args.p_minutes === 30,
     'C5 start sends ONLY the plan and the minutes — no user id, no email, nothing that could name another account'); }
ok(reloads === 1, 'C6 a started preview reloads so the real boot path re-reads the plan from the server');
ok(store.get('tier') === tierBefore, 'C7 the module itself never writes the tier cache');
reset();
ok((await OP.startOwnerPreview('platinum')).ok === false && calls('start_tier_preview').length === 1, 'C8 an unknown plan is refused locally (no request)');
globalThis.__stubSupabase.rpc.start_tier_preview = { data: { ok: false, msg: 'Not available on this account.' }, error: null };
ok((await OP.startOwnerPreview('pro')).ok === false && reloads === 0 && byId('owner-preview-msg').textContent === 'Not available on this account.',
   'C9 a server refusal changes nothing and is shown as the server said it');
globalThis.__stubSupabase.rpc.start_tier_preview = { data: null, error: { message: 'down' } };
ok((await OP.startOwnerPreview('pro')).ok === false && reloads === 0 && /nothing changed/.test(byId('owner-preview-msg').textContent), 'C10 a failed request changes nothing');

// ══ §D a live preview ══════════════════════════════════════════════════════════
const liveRpc = (t, expMs) => ownerRpc({ current_tier: { data: t, error: null },
  owner_preview_status: { data: { owner: true, preview_tier: t, expires_at: iso(expMs), account_tier: 'pro', max_minutes: 120 }, error: null } });
reset();
await boot({ session: sessionFor('owner-1'), rpc: liveRpc('investor', nowMs + 20 * 6e4) });
ok(tiers.getActiveTier() === 'investor' && store.get('tier') === 'investor', 'D1 the previewed plan arrives the real way: current_tier → setCachedTier → getActiveTier');
{ const ns = notices();
  ok(ns.length === 3 && ns.every(n => /Customer preview: Investor · 20 min left/.test(n.allText)) && pages.every(pg => pg.children[1] === ns.find(n => n.parentNode === pg)),
     'D2 every page carries one notice right under its header, naming the preview and the minutes left'); }
ok(/Previewing Investor · 20 min left/.test(byId('owner-preview-block').allText), 'D3 the account sheet says what is being previewed');
ok(buttons().filter(b => b.attrs['aria-pressed'] === 'true').map(b => b.textContent).join() === 'Investor', 'D4 exactly the previewed plan is marked pressed');
nowMs += 5 * 6e4; ticks.forEach(f => f()); await flush();
{ const before = notices()[0]; ok(notices().every(n => /15 min left/.test(n.allText)) && /15 min left/.test(byId('owner-preview-block').allText) && notices()[0] === before, 'D5 the tick refreshes the minutes in place (same nodes)'); }
reset();
notices()[1].children.find(c => c.tagName === 'BUTTON').click(); await flush();
ok(calls('end_tier_preview').length === 1 && JSON.stringify(calls('end_tier_preview')[0].args) === undefined && reloads === 1,
   'D6 End sends no argument at all and reloads to the real plan');
// Expiry by the clock: re-sync WITHOUT a reload (an analysis in progress is kept).
reset();
await boot({ session: sessionFor('owner-1'), rpc: liveRpc('pro', nowMs + 60e3) });
ok(notices().length === 3 && tiers.getActiveTier() === 'pro', 'D7 precondition: previewing Pro');
nowMs += 2 * 6e4;
globalThis.__stubSupabase.rpc = ownerRpc({ current_tier: { data: 'starter', error: null } });   // server: preview over, real plan
const ctBefore = calls('current_tier').length;
ticks.forEach(f => f()); await flush();
ok(calls('current_tier').length === ctBefore + 1 && refreshes === 1 && reloads === 0, 'D8 at expiry the plan is re-read from the server and the tier surfaces re-render — no reload');
ok(tiers.getActiveTier() === 'starter' && notices().length === 0 && /preview ended/.test(byId('owner-preview-msg').textContent), 'D9 …the real plan is back, the notices are gone, and it says so');
// Clock skew: this device thinks it expired, the server says it is live — the server wins (the notices stay).
reset();
await boot({ session: sessionFor('owner-1'), rpc: liveRpc('investor', nowMs + 60e3) });
nowMs += 5 * 6e4;
ticks.forEach(f => f()); await flush();
ok(notices().length === 3 && tiers.getActiveTier() === 'investor', 'D10 a fast device clock never hides a preview the server still holds');

// ══ §E account switch mid-flight ═══════════════════════════════════════════════
{
  // An owner's status answer that is still in flight when another account signs in is never applied.
  let releaseA, releaseB;
  const pendA = new Promise(r => { releaseA = r; }), pendB = new Promise(r => { releaseB = r; });
  await boot({ session: sessionFor('owner-1'), rpc: ownerRpc() });
  ok(!!byId('owner-preview-block'), 'E0 precondition: the owner sees the control');
  globalThis.__stubSupabase.rpc = { ...ownerRpc(), owner_preview_status: () => pendA.then(() => ({ data: { owner: true }, error: null })) };
  const late = OP.refreshOwnerPreview();                                    // asked for owner-1
  globalThis.__stubSupabase.rpc = { current_tier: () => pendB.then(() => ({ data: null, error: null })), owner_preview_status: { data: { owner: false }, error: null } };
  const switching = globalThis.__stubAuthCallback('SIGNED_IN', sessionFor('cust-11'));   // session changes; its plan check hangs
  ok(!byId('owner-preview-block') && notices().length === 0 && OP.ownerPreviewState().owner === false,
     'E1 a switch to another account removes the control at once — before that account\'s plan check answers');
  releaseA(); await late; await flush();
  ok(!byId('owner-preview-block') && OP.ownerPreviewState().owner === false, 'E2 the owner answer that lands afterwards is discarded');
  releaseB(); await switching; await flush();
  ok(!byId('owner-preview-block') && calls('owner_preview_status').length >= 1, 'E3 the new account gets its own answer (not an owner)');
}
{
  // Sign-out while previewing: the notices and the control go at once (the server preview simply expires).
  await boot({ session: sessionFor('owner-1'), rpc: liveRpc('investor', nowMs + 10 * 6e4) });
  ok(notices().length === 3, 'E4 precondition: previewing');
  const out = globalThis.__stubAuthCallback('SIGNED_OUT', null);
  ok(notices().length === 0 && !byId('owner-preview-block'), 'E5 signing out removes the notices and the control immediately');
  await out; await flush();
  ok(tiers.getActiveTier() === 'starter', 'E6 …and the signed-out view is starter');
}

{
  // Same account, two status reads out of order: an older answer can never overwrite a newer one.
  let releaseOld;
  const pendOld = new Promise(r => { releaseOld = r; });
  await boot({ session: sessionFor('owner-1'), rpc: ownerRpc() });
  globalThis.__stubSupabase.rpc = { ...ownerRpc(), owner_preview_status: () => pendOld.then(() => ({ data: { owner: true, preview_tier: 'pro', expires_at: iso(nowMs + 6e5) }, error: null })) };
  const older = OP.refreshOwnerPreview();
  globalThis.__stubSupabase.rpc = ownerRpc();                                 // newer read: no live preview
  await OP.refreshOwnerPreview();
  releaseOld(); await older; await flush();
  ok(OP.ownerPreviewState().previewTier === null && notices().length === 0, 'E7 a stale answer that lands last never brings back an ended preview');
}

// ══ §F the views are the real entitlement state ════════════════════════════════
const snap = () => JSON.stringify({ active: tiers.getActiveTier(), cache: store.get('tier') ?? null, slots: tiers.getUnlockedSlotCount(),
  cooldown: tiers.getSlotCooldownDays(), status: auth.entitlementStatus() });
for (const t of ['starter', 'investor', 'pro']) {
  await boot({ session: sessionFor('cust-' + t), rpc: { current_tier: { data: t === 'starter' ? null : t, error: null }, owner_preview_status: { data: { owner: false }, error: null } } });
  const customer = snap();
  await boot({ session: sessionFor('owner-1'), rpc: liveRpc(t, nowMs + 10 * 6e4) });
  const owner = snap();
  ok(customer === owner, 'F1 the owner previewing ' + t + ' has exactly a real ' + t + ' customer\'s tier state (' + owner + ')');
}
await boot({ session: null, rpc: {} });
ok(tiers.getActiveTier() === 'starter' && auth.entitlementStatus() === 'signed-out' && notices().length === 0, 'F2 signed out is the plain visitor view');

// ══ §H an open page follows the server (review R1 L3) ══════════════════════════
// The server reverts at once (owner row removed, End or a switch on another device, expiry). An open page asks again — only
// while it shows a preview — when shown, focused, back online or out of the back-forward cache, on every tap or change, and on
// each visible tick; at most one read in flight and one per 5 s. A changed answer re-syncs in place; a failed read changes nothing,
// and a read that never answers is abandoned after 8 s as a failed one, so the next wake-up asks again (review R2 L1).
const statusN = () => calls('owner_preview_status').length;
const content = (i = 0) => pages[i].children.find(c => c.className === 'content');
const later = () => { nowMs += 6e4; };                                       // past the 5 s spacing between re-checks
const wakeAll = () => { fire(docOn, 'visibilitychange'); fire(winOn, 'focus'); fire(winOn, 'pageshow'); fire(winOn, 'online');
  fire(docOn, 'click', { target: content() }); fire(docOn, 'change', { target: content() }); };
ok((docOn.visibilitychange || []).length === 1 && (docOn.click || []).length === 1 && (docOn.change || []).length === 1
   && [...docOn.click, ...docOn.change].every(l => l.capture) && ['focus', 'pageshow', 'online'].every(t => (winOn[t] || []).length === 1),
   'H0 wired once: visibility, capture-phase taps and changes, focus, pageshow, online');
await boot({ session: sessionFor('cust-h'), rpc: nonOwnerRpc });
{ const n0 = statusN(); later(); wakeAll(); await flush();
  ok(statusN() === n0, 'H1 a customer: showing, focusing or tapping the page sends no extra request'); }
await boot({ session: sessionFor('owner-1'), rpc: ownerRpc() });
{ const n0 = statusN(); later(); wakeAll(); await flush();
  ok(statusN() === n0, 'H2 an owner without a preview: no extra request either'); }
// Owner row deleted in the SQL Editor while a page shows the Starter preview.
reset();
await boot({ session: sessionFor('owner-1'), rpc: liveRpc('starter', nowMs + 25 * 6e4) });
ok(tiers.getActiveTier() === 'starter' && notices().length === 3, 'H3 precondition: the owner (real plan Pro) previews Starter');
globalThis.__stubSupabase.rpc = { ...nonOwnerRpc, current_tier: { data: 'pro', error: null } };
{ const n0 = statusN(), c0 = calls('current_tier').length; later(); fire(docOn, 'visibilitychange'); await flush();
  ok(statusN() === n0 + 2 && calls('current_tier').length === c0 + 1, 'H3 showing the page again asks the server; the changed answer re-reads the plan once');
  ok(tiers.getActiveTier() === 'pro' && notices().length === 0 && !byId('owner-preview-block') && OP.ownerPreviewState().owner === false,
     'H4 …the owner row is gone: the real plan is back, the notices and the control are gone');
  ok(reloads === 0 && refreshes === 1, 'H5 …in place: the tier surfaces re-render, nothing reloads'); }
// End pressed on another device.
reset();
await boot({ session: sessionFor('owner-1'), rpc: liveRpc('investor', nowMs + 25 * 6e4) });
globalThis.__stubSupabase.rpc = ownerRpc();
later(); fire(winOn, 'focus'); await flush();
ok(tiers.getActiveTier() === 'pro' && notices().length === 0 && OP.ownerPreviewState().owner === true && OP.ownerPreviewState().previewTier === null
   && /preview ended/.test(byId('owner-preview-msg').textContent) && reloads === 0, 'H6 End on another device: focusing this page brings back the real plan and says so');
// Switched to another plan on another device.
reset();
await boot({ session: sessionFor('owner-1'), rpc: liveRpc('starter', nowMs + 25 * 6e4) });
globalThis.__stubSupabase.rpc = liveRpc('pro', nowMs + 28 * 6e4);
later(); fire(docOn, 'click', { target: content(1) }); await flush();
ok(tiers.getActiveTier() === 'pro' && notices().length === 3 && notices().every(n => /Customer preview: Pro/.test(n.allText)) && reloads === 0,
   'H7 a switch to Pro on another device: the next tap on this page (each preview-gated action starts with one) shows Pro');
// The same preview restarted elsewhere: same plan, new end — no re-sync.
reset();
await boot({ session: sessionFor('owner-1'), rpc: liveRpc('investor', nowMs + 10 * 6e4) });
later();
globalThis.__stubSupabase.rpc = liveRpc('investor', nowMs + 30 * 6e4);
{ const c0 = calls('current_tier').length, before = notices()[0]; fire(docOn, 'change', { target: content() }); await flush();
  ok(calls('current_tier').length === c0 && refreshes === 0 && notices()[0] === before && notices().every(n => /Investor · 30 min left/.test(n.allText)),
     'H8 the same preview restarted elsewhere: no re-sync; the same notices show the new end'); }
{ const n0 = statusN(); later(); fire(winOn, 'focus'); fire(docOn, 'visibilitychange'); await flush(); nowMs += 4000; fire(docOn, 'click', { target: content() }); await flush();
  ok(statusN() === n0 + 1, 'H9 several wake-ups within 5 s send one read');
  nowMs += 1000; fire(docOn, 'click', { target: content() }); await flush();
  ok(statusN() === n0 + 2, 'H10 …and the next one after 5 s asks again'); }
{ let release; const pend = new Promise(r => { release = r; });
  const live = globalThis.__stubSupabase.rpc.owner_preview_status;
  globalThis.__stubSupabase.rpc = { ...globalThis.__stubSupabase.rpc, owner_preview_status: () => pend.then(() => live) };
  const n0 = statusN(); later(); fire(winOn, 'focus'); later(); fire(winOn, 'online'); later(); fire(docOn, 'click', { target: content() });
  release(); await flush();
  ok(statusN() === n0 + 1, 'H11 one read in flight at a time'); }
// A failed or thrown read changes nothing.
reset();
await boot({ session: sessionFor('owner-1'), rpc: liveRpc('investor', nowMs + 20 * 6e4) });
globalThis.__stubSupabase.rpc = { ...liveRpc('starter', nowMs + 20 * 6e4), owner_preview_status: { data: null, error: { message: 'offline' } } };
{ const c0 = calls('current_tier').length; later(); fire(winOn, 'focus'); await flush();
  globalThis.__stubSupabase.rpcThrows = true; later(); fire(winOn, 'online'); await flush(); globalThis.__stubSupabase.rpcThrows = false;
  ok(calls('current_tier').length === c0 && refreshes === 0 && reloads === 0 && notices().length === 3 && tiers.getActiveTier() === 'investor',
     'H12 a failed or thrown re-check changes nothing (no re-sync, no reload); the next tick asks again'); }
// Hidden pages send nothing; a visible tick asks.
reset();
await boot({ session: sessionFor('owner-1'), rpc: liveRpc('investor', nowMs + 20 * 6e4) });
{ const n0 = statusN();
  document.visibilityState = 'hidden'; later(); fire(docOn, 'visibilitychange'); fire(winOn, 'focus'); ticks.forEach(f => f()); await flush();
  ok(statusN() === n0 && notices().every(n => /19 min left/.test(n.allText)), 'H13 a hidden page sends nothing — its tick only updates the minutes');
  document.visibilityState = 'visible'; fire(docOn, 'visibilitychange'); await flush();
  ok(statusN() === n0 + 1, 'H14 …and asks once when it is shown again');
  later(); ticks.forEach(f => f()); await flush();
  ok(statusN() === n0 + 2, 'H15 a visible page also asks on its 30-second tick (the display lags the server by one tick at most)'); }
{ const n0 = statusN(); later(); fire(docOn, 'click', { target: notices()[0].children[0] }); fire(docOn, 'click', { target: byId('owner-preview-block') }); await flush();
  ok(statusN() === n0, 'H16 taps on the preview\'s own controls add no read (they start or end it themselves)'); }
{ let release; const pend = new Promise(r => { release = r; });
  globalThis.__stubSupabase.rpc = { ...liveRpc('investor', nowMs + 20 * 6e4), owner_preview_status: () => pend.then(() => ({ data: { owner: false }, error: null })) };
  later(); fire(winOn, 'focus');                                              // a re-check in flight for owner-1
  globalThis.__stubSupabase.rpc = { current_tier: { data: null, error: null }, owner_preview_status: { data: { owner: false }, error: null } };
  await globalThis.__stubAuthCallback('SIGNED_OUT', null); await flush();
  const r0 = refreshes, c0 = calls('current_tier').length; release(); await flush();
  ok(refreshes === r0 && calls('current_tier').length === c0 && OP.ownerPreviewState().owner === false && notices().length === 0,
     'H17 an account change while a re-check is in flight: its late answer is discarded'); }
// At this device's expiry a hidden page still re-syncs once, so the real plan is there when it is shown again.
reset();
await boot({ session: sessionFor('owner-1'), rpc: liveRpc('pro', nowMs + 60e3) });
document.visibilityState = 'hidden'; nowMs += 2 * 6e4;
globalThis.__stubSupabase.rpc = ownerRpc({ current_tier: { data: 'starter', error: null } });
{ const c0 = calls('current_tier').length; ticks.forEach(f => f()); await flush(); document.visibilityState = 'visible';
  ok(calls('current_tier').length === c0 + 1 && tiers.getActiveTier() === 'starter' && notices().length === 0 && reloads === 0,
     'H18 at the device\'s expiry even a hidden page re-syncs once in place'); }
// A re-check read that never answers (a stalled connection) is abandoned after the bound, so it cannot stop the re-checks
// (review R2 L1). The bound is 8 s in the app (G17); here it is shortened to keep the suite fast.
{ const unhandled = []; const onUnhandled = (e) => unhandled.push(e); process.on('unhandledRejection', onUnhandled);
  OP.setRecheckTimeout(150);
  reset();
  await boot({ session: sessionFor('owner-1'), rpc: liveRpc('starter', nowMs + 25 * 6e4) });
  let answerLate; const hung = new Promise(r => { answerLate = r; });
  globalThis.__stubSupabase.rpc = { ...globalThis.__stubSupabase.rpc, owner_preview_status: () => hung };
  const n0 = statusN(), c0 = calls('current_tier').length;
  later(); fire(winOn, 'focus'); await flush();                                  // this read never answers
  later(); fire(docOn, 'click', { target: content() }); fire(winOn, 'online'); await flush();
  ok(statusN() === n0 + 1 && calls('current_tier').length === c0 && notices().length === 3,
     'H19 inside the bound a hung read is still the one in flight: wake-ups add no read and nothing changes');
  await new Promise(r => setTimeout(r, 200));                                    // past the bound
  ok(calls('current_tier').length === c0 && refreshes === 0 && reloads === 0 && notices().length === 3 && tiers.getActiveTier() === 'starter',
     'H20 past the bound the hung read is abandoned as a failed read: nothing changes');
  answerLate({ data: { owner: false }, error: null }); await flush();
  ok(calls('current_tier').length === c0 && refreshes === 0 && notices().length === 3,
     'H21 the abandoned read\'s late answer is ignored (the next wake-up asks again)');
  // The preview has ended on the server meanwhile and the connection is back.
  globalThis.__stubSupabase.rpc = { ...nonOwnerRpc, current_tier: { data: 'pro', error: null } };
  later(); fire(docOn, 'click', { target: content() }); await flush();
  ok(statusN() === n0 + 3 && calls('current_tier').length === c0 + 1 && tiers.getActiveTier() === 'pro' && notices().length === 0
     && !byId('owner-preview-block') && reloads === 0, 'H22 …so the next tap asks again and the page reverts in place');
  // A hung read that finally fails after the bound raises nothing.
  reset();
  await boot({ session: sessionFor('owner-1'), rpc: liveRpc('investor', nowMs + 25 * 6e4) });
  globalThis.__stubSupabase.rpc = { ...globalThis.__stubSupabase.rpc, owner_preview_status: () => new Promise((_, no) => setTimeout(() => no(new Error('reset by peer')), 250)) };
  later(); fire(winOn, 'focus'); await new Promise(r => setTimeout(r, 320));
  ok(unhandled.length === 0 && notices().length === 3 && tiers.getActiveTier() === 'investor' && refreshes === 0,
     'H23 a hung read that fails after the bound changes nothing and leaves no unhandled rejection');
  OP.setRecheckTimeout(8000); process.off('unhandledRejection', onUnhandled); }

// ══ §G static client law ═══════════════════════════════════════════════════════
const op = src('docs/src/js/ownerPreview.js');
const opCode = op.split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
const mainJs = src('docs/src/js/main.js');
const html = src('docs/index.html');
const css = src('docs/src/css/styles.css');
ok(!/localStorage|setCachedTier|sessionStorage|document\.cookie/.test(opCode), 'G1 the module touches no tier cache or other storage');
ok(!/innerHTML|outerHTML|insertAdjacentHTML/.test(opCode), 'G2 the module builds DOM with textContent only (nothing from the server becomes markup)');
ok(!/location\.(search|hash)|URLSearchParams|\?dev|devMode|cpcDevUnlock|CPC-DEV/i.test(opCode), 'G3 no URL switch, dev flag or client code can reach it');
ok(!/window\.\w+\s*=|Object\.assign\(window/.test(opCode), 'G4 nothing is published on window');
ok((opCode.match(/^import .*$/gm) || []).join('\n') === "import { supabase } from './supabaseClient.js';\nimport { isSignedIn, getUserId, onAuthChange, syncEntitlement } from './auth.js';",
   'G5 it imports only the Supabase client and auth (never tiers.js)');
ok(JSON.stringify([...new Set(opCode.match(/rpc\('([a-z_]+)'/g))]) === JSON.stringify(["rpc('owner_preview_status'", "rpc('start_tier_preview'", "rpc('end_tier_preview'"]),
   'G6 it calls exactly the three preview RPCs');
ok(!/p_user|user_id|@[a-z0-9-]+\.[a-z]{2,}|[0-9a-f]{8}-[0-9a-f]{4}-/i.test(opCode), 'G7 it carries no user id parameter, email or account id');
ok(!/approv|qualif|guarantee|priority|lender|loan|funding/i.test(opCode), 'G8 its copy makes no lending, approval or funding claim');
ok((mainJs.match(/from '\.\/ownerPreview\.js'/g) || []).length === 1 && /^import \{ initOwnerPreview \} from '\.\/ownerPreview\.js';/m.test(mainJs),
   'G9 main.js imports only initOwnerPreview');
ok((mainJs.match(/initOwnerPreview\(/g) || []).length === 1 && /\ninitOwnerPreview\(\{ refreshTierUI \}\);\n/.test(mainJs), 'G10 main.js wires it once, handing over only refreshTierUI');
{ const pub = mainJs.slice(mainJs.indexOf('Object.assign(window, {'));
  ok(!/OwnerPreview|tier_preview|owner_preview/.test(pub.slice(0, pub.indexOf('});'))), 'G11 no preview control is published on window'); }
ok(mainJs.indexOf('initOwnerPreview({') > mainJs.indexOf('onAuthChange(refreshTierUI);') && mainJs.indexOf('initOwnerPreview({') < mainJs.indexOf('initAuthAndEntitlement().then('),
   'G12 wired after the tier subscriber and before auth boots (so it runs after every plan check, including boot)');
ok(!/owner-preview|ownerPreview|tier_preview/.test(html), 'G13 index.html ships no preview markup (it exists only after the server says owner)');
{ const rules = css.match(/[^{}]*owner-preview[^{}]*\{[^}]*\}/g) || [];
  ok(rules.length >= 5 && rules.every(r => !/\.(nav|tabbar|appbar|header|page)\b/.test(r.split('{')[0])), 'G14 the preview CSS targets only its own nodes (no app bar, tab bar, nav, header or page rule)');
  ok(rules.every(r => !/position:(fixed|sticky|absolute)|z-index/.test(r)), 'G15 nothing in it is fixed, sticky or layered: the notices sit in the page flow and can cover no control');
  ok(rules.every(r => !/color:var\(--muted2\)|6b6b6b/i.test(r)) && /min-height:var\(--tap\)/.test(rules.join('')), 'G16 design law: no --muted2 text, 44px targets'); }
{ const authJs = src('docs/src/js/auth.js');
  ok(/^let RECHECK_TIMEOUT_MS = 8000;$/m.test(opCode) && /^let ENTITLEMENT_TIMEOUT_MS = 8000;$/m.test(authJs)
     && /Promise\.race\(\[ask, new Promise\(r => \{ timer = setTimeout\(\(\) => r\(null\), RECHECK_TIMEOUT_MS\); \}\)\]\)/.test(opCode),
     'G17 the re-check read is bounded at 8 s, the same bound auth.js puts on current_tier (review R2 L1)'); }

// ══ §S static server law ═══════════════════════════════════════════════════════
const m17 = src(OWNER01_MIGRATION);
const m17code = m17.split('\n').filter(l => !/^\s*--/.test(l)).join('\n');
const fns = [...m17code.matchAll(/create or replace function public\.(\w+)\(([^)]*)\)/g)].map(m => ({ name: m[1], args: m[2] }));
ok(JSON.stringify(fns.map(f => f.name)) === JSON.stringify(['owner_preview_tier_for', 'current_tier', 'owner_preview_status', 'start_tier_preview', 'end_tier_preview', 'owner_preview_active']),
   'S1 0017 defines exactly the six preview functions (current_tier is the only existing one it rewrites)');
ok(fns.filter(f => ['owner_preview_status', 'start_tier_preview', 'end_tier_preview', 'current_tier'].includes(f.name)).every(f => !/uuid/i.test(f.args)),
   'S2 no client-callable preview function takes a user id');
{ const bodies = m17code.split(/create or replace function /).slice(1);
  ok(bodies.length === 6 && bodies.every(b => /security definer\nset search_path = ''\n/.test(b)), 'S3 every function is SECURITY DEFINER with search_path = \'\''); }
for (const f of fns) {
  const sig = f.args.split(',').map(a => a.trim().split(/\s+/)[1]).filter(Boolean).join(', ');
  const rx = new RegExp('revoke all on function public\\.' + f.name + '\\(' + sig.replace(/[()]/g, '\\$&') + '\\) from public, anon(, authenticated, service_role)?;');
  ok(rx.test(m17code), 'S4 ' + f.name + ' revokes the default grants');
}
const grants = [...m17code.matchAll(/grant execute on function public\.(\w+)\([^)]*\) to ([a-z_, ]+);/g)].map(m => m[1] + '→' + m[2]).sort();
ok(JSON.stringify(grants) === JSON.stringify(['current_tier→authenticated', 'end_tier_preview→authenticated', 'owner_preview_active→service_role', 'owner_preview_status→authenticated', 'start_tier_preview→authenticated']),
   'S5 grants: authenticated may read status / start / end / current_tier; only service_role may ask owner_preview_active; nobody gets the resolver');
ok(/select coalesce\(public\.owner_preview_tier_for\(auth\.uid\(\)\),\n\s+public\.effective_tier_for\(auth\.uid\(\)\)\);/.test(m17code)
   && /revoke all on function public\.current_tier\(\) from public, anon;\ngrant execute on function public\.current_tier\(\) to authenticated;/.test(m17code),
   'S6 current_tier keeps its contract: preview for the owner\'s own session, else exactly effective_tier_for, same privileges as 0008');
ok(!/function public\.effective_tier_for|function public\.begin_checkout_attempt|function public\.redeem_comp_code|function public\.apply_stripe_grant/.test(m17code)
   && !/(insert into|update|delete from)\s+public\.(entitlement_grants|comp_codes_v2|campaign_slots|redemptions_v2|payment_config|stripe_\w+|checkout_attempts|entitlements)\b/.test(m17code),
   'S7 billing truth untouched: no billing/grant/comp function is redefined and no grant, code, slot, payment or Stripe row is written');
ok(!/insert into public\.owner_principals/.test(m17code) && !/create policy/.test(m17code)
   && ['owner_principals', 'tier_previews', 'tier_preview_log'].every(t => new RegExp('alter table public\\.' + t + ' enable row level security;\\nrevoke all on table public\\.' + t + ' from public, anon, authenticated, service_role;').test(m17code)),
   'S8 nothing but the owner (SQL Editor) adds an owner; the three tables have RLS, no policy and no API-role privilege');
ok(/references public\.owner_principals\(user_id\) on delete cascade/.test(m17code) && /join public\.owner_principals o on o\.user_id = p\.user_id/.test(m17code),
   'S9 a preview row can exist only for an owner principal, and is read only together with one');
ok(/expires_at <= started_at \+ interval '120 minutes'/.test(m17code) && /least\(greatest\(coalesce\(p_minutes, 30\), 5\), 120\)/.test(m17code), 'S10 short-lived: 5–120 minutes (default 30), function AND table constraint');
ok(/AUTHORED ONLY — NOT APPLIED/.test(m17), 'S11 the migration says it is authored only');
// Does this migration's SQL create, alter, drop, grant or revoke current_tier()? (S12c; review R2 L2.) Comments are ignored;
// case, double quotes and spacing are normalised away; parentheses are optional. It flags current_tier wherever a statement
// names a function — CREATE [OR REPLACE], ALTER, DROP [IF EXISTS], GRANT/REVOKE … ON FUNCTION|ROUTINE, COMMENT ON, inside a
// list, in any schema (a false alarm is loud, a miss is silent), RENAME TO current_tier, in EXECUTE'd strings — and any
// schema-wide function grant or revoke in public. A call inside a function body is a use, not a definition, and is not flagged.
const sqlCode = (s) => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ').replace(/"/g, '').toLowerCase()
  .replace(/\s+/g, ' ').replace(/ ?([.(),;]) ?/g, '$1');
const CT_NAME = '(?:\\w+\\.)?current_tier(?![\\w$])';
const CT_RX = new RegExp('\\b(?:function|routine) (?:if exists )?(?:[\\w$.]+(?:\\([^()]*\\))?,)*' + CT_NAME
  + '|\\brename to ' + CT_NAME + '|\\ball (?:functions|routines) in schema public\\b');
const touchesCurrentTier = (sql) => CT_RX.test(sqlCode(sql));
const CT_HITS = [
  'create or replace function public.current_tier()', 'CREATE OR REPLACE FUNCTION PUBLIC.CURRENT_TIER()', 'create function current_tier() returns text',
  'Create Or Replace Function "public"."current_tier"()', 'create or replace function public . current_tier ( )', 'create or replace function\n  public.current_tier\n  ()',
  'create or replace function private.current_tier()',
  'alter function public.current_tier() security invoker;', 'ALTER FUNCTION public.current_tier OWNER TO postgres;',
  'alter function public.current_tier() rename to current_tier_old;', 'alter function public.current_tier_v2() rename to current_tier;',
  'drop function public.current_tier;', 'drop function public.current_tier ;', 'DROP FUNCTION IF EXISTS "public"."current_tier" CASCADE;',
  'drop function public.other(uuid, text), public.current_tier();', 'drop routine public.current_tier;',
  'grant execute on function public.current_tier () to anon;', 'GRANT EXECUTE ON FUNCTION PUBLIC.CURRENT_TIER() TO ANON;',
  'revoke all on function public.current_tier() from authenticated;', 'grant all on routine public.current_tier to anon;',
  "comment on function public.current_tier() is 'x';", "do $$ begin execute 'drop function public.current_tier()'; end $$;",
  'revoke execute on all functions in schema public from authenticated;', 'GRANT EXECUTE ON ALL ROUTINES IN SCHEMA PUBLIC TO anon;',
];
const CT_MISSES = [
  '-- create or replace function public.current_tier()', '/* drop function public.current_tier; */',
  'create or replace function public.current_tier_v2() returns text', 'drop function public.current_tiers;',
  'create function public.f() returns text language sql as $$ select public.current_tier() $$;', '  v_tier := public.current_tier();',
  'grant execute on function public.current_tier_for(uuid) to authenticated;',
];
// S12 is the integration point (review R1 L4). The migration's final number is settled at integration; after renaming it or
// merging sibling migrations, re-run genrepin.py, which regenerates OWNER01_MIGRATION and OWNER01_MIGRATIONS_IN_TREE (and the
// hash pins). Nothing here hard-codes 0017 or 17. owner_principals may also be created by owner analytics (same DDL).
{ const files = readdirSync(join(root, 'supabase/migrations')).filter(f => f.endsWith('.sql')).sort();
  const mine = OWNER01_MIGRATION.split('/').pop(), at = files.indexOf(mine);
  ok(at > 0 && files.length === OWNER01_MIGRATIONS_IN_TREE,
     'S12 the preview migration is ' + mine + ' in a tree of ' + OWNER01_MIGRATIONS_IN_TREE + ' migrations (renumber or merge siblings → re-run genrepin.py)');
  ok(files.slice(0, at).every(f => !/tier_previews|owner_preview|tier_preview_log/.test(src('supabase/migrations/' + f))),
     'S12b no earlier migration knows the preview (append-only)');
  ok(files.filter(f => f !== mine && touchesCurrentTier(src('supabase/migrations/' + f))).join() === '0003_phase1b_market_intel_and_user_markets.sql,0005_expiring_comp_codes.sql,0008_wave5_entitlement_grants.sql',
     'S12c no other migration creates, alters, drops, grants or revokes current_tier() (only 0003, 0005, 0008 before it), so nothing can silently undo or be undone by the preview'); }
// S12c's detector, proved on every form it must catch and on what it must not (review R2 L2).
for (const sql of CT_HITS) ok(touchesCurrentTier(sql), 'S12d the S12c detector catches: ' + JSON.stringify(sql));
for (const sql of CT_MISSES) ok(!touchesCurrentTier(sql), 'S12e the S12c detector ignores: ' + JSON.stringify(sql));
const suite = src('supabase/tests/verify_owner_preview_local.sql');
ok(/^begin;$/m.test(suite) && /^rollback;\s*$/m.test(suite.slice(-40)) && /NEVER run against the live project/.test(suite), 'S13 the local suite is one transaction ending in ROLLBACK, local only');
for (const id of ['P1', 'P5', 'P8', 'N2', 'N6', 'N7', 'N11', 'N14', 'N15', 'R5', 'R6', 'R7', 'R10b', 'B1', 'B3', 'B5', 'B6', 'E6', 'E7', 'E11', 'E19', 'C1']) {
  ok(new RegExp("'" + id + ' ').test(suite), 'S14 the local suite asserts ' + id);
}
const co = src('supabase/functions/checkout/index.ts');
const at = (s, re) => { const m = re.exec(s); return m ? m.index : -1; };
const iPrev = at(co, /rpc\('owner_preview_active', \{ p_user: user\.id \}\)/);
ok(iPrev > at(co, /auth\.getUser\(\)/) && iPrev < at(co, /from\('payment_config'\)/) && iPrev < at(co, /rpc\('begin_checkout_attempt'/)
   && iPrev < at(co, /stripe\.customers\.create/) && iPrev < at(co, /stripe\.checkout\.sessions\.create/),
   'S15 checkout refuses a previewing caller after verifying the JWT and before any read or side effect');
ok(/if \(previewing === true\) return json\(423, \{ error: 'preview_active' \}\);/.test(co) && !/previewErr|if \(!previewing/.test(co),
   'S16 only an explicit true refuses — an RPC error can never block a customer\'s checkout');
const po = src('supabase/functions/portal/index.ts');
const pPrev = at(po, /rpc\('owner_preview_active', \{ p_user: userData\.user\.id \}\)/);
ok(pPrev > at(po, /auth\.getUser\(\)/) && pPrev < at(po, /from\('stripe_customers'\)/) && pPrev < at(po, /billingPortal\.sessions\.create/)
   && /if \(previewing === true\) return json\(423, \{ error: 'preview_active' \}\);/.test(po), 'S17 portal refuses a previewing caller before any subscription access');
ok(!/preview/i.test(src('supabase/functions/reconcile/index.ts') + src('supabase/functions/stripe-webhook/index.ts')), 'S18 reconcile and the Stripe webhook are untouched');

console.log(`\nownerpreview: ${pass} passed, ${fail} failed`);
if (fail) { fails.forEach(f => console.log('  ✗ ' + f)); process.exit(1); }
console.log('Customer Experience Preview law holds ✓');
