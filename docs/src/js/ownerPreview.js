// ─── DF-OWNER-01 · Customer Experience Preview (owner only) ───────────────────
// The owner sees DealFit exactly as a Starter, Investor or Pro customer does, through the REAL
// entitlement path. The server (migration 0029) holds a short-lived preview claim for the signed-in
// owner's OWN account, and current_tier() answers with it — so the unconditional entitlement sync in
// auth.js, every tier-gated screen and every server gate (market intel, market slots, deal sharing)
// behave as they do for a customer on that plan.
//
// What this module is NOT: it never decides a tier, never writes the tier cache (the entitlement sync
// in auth.js does, fed by current_tier) and holds no secret, code, flag or URL switch. It asks the
// server whether THIS account is an owner principal and renders the control only on an explicit yes;
// anything else — an error, a timeout, a malformed answer, a signed-out or different account — renders
// nothing. Hiding is not the boundary: start/end are refused by the server for every non-owner, and no
// call here can name another account. Signed out needs no switch: a private window IS the visitor view.
import { supabase } from './supabaseClient.js';
import { isSignedIn, getUserId, onAuthChange, syncEntitlement } from './auth.js';

export const PREVIEW_TIERS = Object.freeze(['starter', 'investor', 'pro']);
export const PREVIEW_MINUTES = 30;
const LABEL = Object.freeze({ starter: 'Starter (free)', investor: 'Investor', pro: 'Pro' });
const NOT_OWNER = Object.freeze({ owner: false });
const BLOCK_ID = 'owner-preview-block';
const NOTICE = 'owner-preview-notice';   // one in-flow notice under each page header while a preview is live

let _state = NOT_OWNER;
let _stateFor = '';   // the account the current state was answered for
let _seq = 0;
let _busy = false;
let _tick = null;
let _checking = false;          // a re-check (below) is in flight
let _lastCheck = -Infinity;     // when the server was last asked about this preview
let _wired = false;
const RECHECK_MIN_MS = 5000;    // at most one re-check per 5 s, however many wake-ups or taps
// A re-check read that has not answered by then is abandoned as a failed read, so a stalled connection cannot stop the
// re-checks: the next wake-up or tick asks again (the same 8 s bound auth.js puts on current_tier).
let RECHECK_TIMEOUT_MS = 8000;
export function setRecheckTimeout(ms) { RECHECK_TIMEOUT_MS = ms; }   // tests
let _deps = {
  reload: () => { try { location.reload(); } catch { /* no page */ } },
  refreshTierUI: () => {},
  now: () => Date.now(),
};

// Pure: the server's owner_preview_status answer → display state. Only an explicit `owner: true`
// counts; a preview tier is shown only when it is one of the three plans. The server already filtered
// expiry (expires_at > now()), so a live answer is trusted even if this device's clock runs ahead.
export function parseOwnerStatus(data) {
  if (!data || typeof data !== 'object' || data.owner !== true) return NOT_OWNER;
  const previewTier = PREVIEW_TIERS.includes(data.preview_tier) ? data.preview_tier : null;
  const exp = previewTier && typeof data.expires_at === 'string' ? Date.parse(data.expires_at) : NaN;
  return Object.freeze({
    owner: true,
    previewTier,
    expiresAt: previewTier && Number.isFinite(exp) ? exp : null,
    accountTier: PREVIEW_TIERS.includes(data.account_tier) ? data.account_tier : null,
  });
}

export function ownerPreviewState() { return _state; }

// Minutes left, rounded up, never negative (display only).
export function minutesLeft(expiresAt, nowMs) {
  if (!Number.isFinite(expiresAt)) return null;
  return Math.max(0, Math.ceil((expiresAt - nowMs) / 60000));
}

// Ask the server about THIS signed-in account. The answer applies only if it is still the newest
// request and the same account is still signed in (an account switch mid-flight renders nothing).
export async function refreshOwnerPreview() {
  const seq = ++_seq;
  const forUser = isSignedIn() ? getUserId() : '';
  let next = NOT_OWNER;
  if (forUser) {
    try {
      const { data, error } = await supabase.rpc('owner_preview_status');
      if (!error) next = parseOwnerStatus(data);
    } catch { /* fail closed: not an owner */ }
  }
  if (seq !== _seq) return _state;
  if (!isSignedIn() || getUserId() !== forUser) next = NOT_OWNER;
  const ended = !!(_state.previewTier && !next.previewTier);
  _state = next;
  _stateFor = next.owner ? forUser : '';
  _lastCheck = _deps.now();
  render();
  if (ended) note('The preview ended — you are back on your own plan.');
  return _state;
}

// Start (or switch) the preview. The server writes it for the caller's own account and refuses every
// non-owner; this module sets nothing locally — the app reloads and the REAL boot path re-reads the
// plan from current_tier().
export async function startOwnerPreview(tier) {
  if (!_state.owner || _busy || !PREVIEW_TIERS.includes(tier)) return { ok: false };
  _busy = true;
  note('Switching to ' + LABEL[tier] + '…');
  try {
    const { data, error } = await supabase.rpc('start_tier_preview', { p_tier: tier, p_minutes: PREVIEW_MINUTES });
    if (error || !data || data.ok !== true) {
      note(data && typeof data.msg === 'string' ? data.msg : 'Couldn’t start the preview — nothing changed.');
      return { ok: false };
    }
    _deps.reload();
    return { ok: true };
  } catch {
    note('Couldn’t reach DealFit — nothing changed.');
    return { ok: false };
  } finally { _busy = false; }
}

export async function endOwnerPreview() {
  if (!_state.owner || _busy) return { ok: false };
  _busy = true;
  note('Returning to your own plan…');
  try {
    const { data, error } = await supabase.rpc('end_tier_preview');
    if (error || !data || data.ok !== true) { note('Couldn’t end the preview — it ends by itself when the time runs out.'); return { ok: false }; }
    _deps.reload();
    return { ok: true };
  } catch {
    note('Couldn’t reach DealFit — the preview ends by itself when the time runs out.');
    return { ok: false };
  } finally { _busy = false; }
}

// Re-read the plan from the server WITHOUT reloading (an analysis in progress is kept): the same sync
// every boot runs, then the tier surfaces re-render, then the preview state is asked again.
async function resync() {
  await syncEntitlement();
  try { _deps.refreshTierUI(); } catch (e) { console.warn(e); }
  await refreshOwnerPreview();
}

const pageHidden = () => { try { return typeof document !== 'undefined' && document.visibilityState === 'hidden'; } catch { return false; } };

// The server is the boundary and reverts at once (expiry, End on another device or tab, the owner row
// removed in the SQL Editor), but an open page knows only what it last asked. So while — and only while —
// this page shows a preview, it asks again (one owner_preview_status read): on each tick while visible,
// when the page is shown or focused again, comes back online or out of the back-forward cache, and on
// every tap or change (each preview-gated action begins with one). At most one read in flight and one per
// RECHECK_MIN_MS. A customer, or an owner without a preview, never sends it. A failed read — an error, a throw, or
// no answer within RECHECK_TIMEOUT_MS — changes nothing (the next wake-up or tick asks again; an abandoned read's
// late answer is ignored); an answer that no longer matches the preview on screen re-syncs in place.
async function recheckOwnerPreview() {
  const shown = _state;
  if (!shown.previewTier || _checking || _busy) return false;
  const now = _deps.now();
  if (now - _lastCheck < RECHECK_MIN_MS) return false;
  _checking = true; _lastCheck = now;
  const seq = _seq;
  let timer = null;
  try {
    let next = null;
    try {
      const ask = (async () => {
        const { data, error } = await supabase.rpc('owner_preview_status');
        return error ? null : parseOwnerStatus(data);
      })();
      next = await Promise.race([ask, new Promise(r => { timer = setTimeout(() => r(null), RECHECK_TIMEOUT_MS); })]);
    } catch { /* unreachable: keep what is shown; the next wake-up or tick asks again */ } finally { clearTimeout(timer); }
    // A failed read, or a newer answer / an account change that got there first: nothing to do here.
    if (!next || seq !== _seq || _state !== shown) return false;
    if (next.owner && next.previewTier === shown.previewTier) {
      if (next.expiresAt !== shown.expiresAt) { _state = next; updateTimes(); }   // restarted elsewhere: same plan, new end
      return false;
    }
    await resync();
    return true;
  } finally { _checking = false; }
}

// Every 30 s while a preview is shown: at this device's expiry, re-sync in place; otherwise refresh the
// minute labels and, while the page is visible, ask the server whether the preview still stands.
async function onTick() {
  if (!_state.previewTier) return;
  if (Number.isFinite(_state.expiresAt) && _deps.now() >= _state.expiresAt) { await resync(); return; }
  updateTimes();
  if (!pageHidden()) await recheckOwnerPreview();
}

// ── DOM (built with createElement/textContent only; nothing from the server becomes markup) ─────────
function el(tag, props, kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'text') n.textContent = v;
    else if (k === 'on') n.addEventListener('click', v);
    else n.setAttribute(k, v);
  }
  for (const c of kids || []) if (c) n.appendChild(c);
  return n;
}
function drop(id) {
  const n = document.getElementById(id);
  if (n && n.dataset && n.dataset.ownerPreview === '1' && typeof n.remove === 'function') n.remove();
}
const all = (sel) => (typeof document.querySelectorAll === 'function' ? [...document.querySelectorAll(sel)] : []);
function dropNotices() {
  for (const n of all('.' + NOTICE)) if (n.dataset && n.dataset.ownerPreview === '1' && typeof n.remove === 'function') n.remove();
}
function note(msg) {
  try { const m = document.getElementById('owner-preview-msg'); if (m && m.dataset) m.textContent = msg; } catch { /* no page */ }
}

function render() {
  try {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return;
    clearInterval(_tick); _tick = null;
    if (!_state.owner) { drop(BLOCK_ID); dropNotices(); return; }
    renderBlock();
    renderNotices();
    if (_state.previewTier) _tick = setInterval(() => { onTick().catch(() => {}); }, 30000);
  } catch (e) { console.warn(e); }
}

const liveText = (mins) => 'Previewing ' + LABEL[_state.previewTier] + (mins != null ? ' · ' + mins + ' min left' : '') + ' ';
const noticeText = (mins) => 'Customer preview: ' + LABEL[_state.previewTier] + (mins != null ? ' · ' + mins + ' min left' : '');
// The 30-second tick only refreshes the minute labels — it never rebuilds the controls (focus stays put).
function updateTimes() {
  try {
    if (!_state.previewTier) return;
    const mins = minutesLeft(_state.expiresAt, _deps.now());
    const a = document.getElementById('owner-preview-live-text');
    if (a) a.textContent = liveText(mins);
    for (const n of all('.' + NOTICE + '-text')) n.textContent = noticeText(mins);
  } catch { /* no page */ }
}

function renderBlock() {
  const host = document.getElementById('account-row');
  if (!host || typeof host.appendChild !== 'function') return;
  drop(BLOCK_ID);
  const s = _state, mins = minutesLeft(s.expiresAt, _deps.now());
  const buttons = PREVIEW_TIERS.map(t => el('button', {
    type: 'button', class: 'owner-preview-btn', 'aria-pressed': String(s.previewTier === t), text: LABEL[t],
    on: () => { startOwnerPreview(t); },
  }));
  const live = s.previewTier
    ? el('div', { class: 'owner-preview-live' }, [
        el('span', { id: 'owner-preview-live-text', text: liveText(mins) }),
        el('button', { type: 'button', class: 'owner-preview-end', text: 'End preview', on: () => { endOwnerPreview(); } }),
      ])
    : null;
  const block = el('div', { id: BLOCK_ID, class: 'owner-preview', role: 'group', 'aria-labelledby': 'owner-preview-title' }, [
    el('div', { id: 'owner-preview-title', class: 'owner-preview-title', text: 'Customer Experience Preview · owner only' }),
    el('p', { class: 'owner-preview-note', text:
      'See DealFit as a customer on each plan does, for ' + PREVIEW_MINUTES + ' minutes. The server answers with that plan for your account only'
      + (s.accountTier ? ' — your real plan (' + LABEL[s.accountTier] + ') and billing do not change' : ' — your real plan and billing do not change')
      + '. Checkout and subscription management are paused while a preview is on. Saved deals, markets and share links you change are your own account’s real data. The app reloads when you switch.' }),
    el('div', { class: 'owner-preview-row' }, buttons),
    live,
    el('p', { class: 'owner-preview-note', text: 'Signed out: open DealFit in a private window — that is exactly what a visitor sees.' }),
    el('div', { id: 'owner-preview-msg', class: 'owner-preview-msg', role: 'status', 'aria-live': 'polite' }),
  ]);
  block.dataset.ownerPreview = '1';
  host.appendChild(block);
}

// While a preview is live, every page says so right under its header — in the page's own flow, so it covers nothing
// (the bottom of the screen holds the analyzer's sticky step bar and its Next button; the header row holds the plan badge).
function renderNotices() {
  dropNotices();
  if (!_state.previewTier) return;
  const mins = minutesLeft(_state.expiresAt, _deps.now());
  for (const page of all('.page')) {
    const head = typeof page.querySelector === 'function' ? page.querySelector('.header') : null;
    if (!head || !head.parentNode || typeof head.parentNode.insertBefore !== 'function') continue;
    const n = el('div', { class: NOTICE, role: 'status' }, [
      el('span', { class: NOTICE + '-text', text: noticeText(mins) }),
      el('button', { type: 'button', class: NOTICE + '-end', text: 'End preview', on: () => { endOwnerPreview(); } }),
    ]);
    n.dataset.ownerPreview = '1';
    head.parentNode.insertBefore(n, head.nextSibling);
  }
}

// Boot wiring (main.js). Runs after every auth notify — boot, sign-in/out, account switch, reconnect —
// AFTER the plan check, so the rendered state always follows the server's latest answer.
export function initOwnerPreview(deps = {}) {
  _deps = { ..._deps, ...deps };
  // Display hygiene the instant the session changes (synchronous, before the plan check, no network):
  // the control and the notices belong to the account they were answered for — a sign-out or a switch to
  // another account removes them at once and discards any answer still in flight.
  onAuthChange(() => {
    if (_state.owner && (!isSignedIn() || getUserId() !== _stateFor)) { _seq++; _state = NOT_OWNER; _stateFor = ''; render(); }
  }, { beforeEntitlement: true });
  onAuthChange(() => { refreshOwnerPreview(); });
  if (_wired) return;
  _wired = true;
  // Wake-ups that make an open page ask the server again (recheckOwnerPreview does nothing unless a
  // preview is on screen). The preview's own buttons start or end it themselves, so they need no extra read.
  const wake = (e) => {
    if (pageHidden()) return;
    try { if (e && e.target && typeof e.target.closest === 'function' && e.target.closest('[data-owner-preview="1"]')) return; } catch { /* ignore */ }
    recheckOwnerPreview().catch(() => {});
  };
  try {
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', wake);
      document.addEventListener('click', wake, true);
      document.addEventListener('change', wake, true);
    }
    const win = typeof window === 'undefined' ? null : window;
    if (win && typeof win.addEventListener === 'function') {
      for (const type of ['focus', 'pageshow', 'online']) win.addEventListener(type, wake);
    }
  } catch { /* no page */ }
}
