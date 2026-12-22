// ─── delete-account · pure logic (NATIVE_READINESS §9.1) ─────────────────────
// UNAPPLIED, NEVER DEPLOYED (written 2026-12-14 on product/native-on-330; local Node tests only:
// tests/accountdeletion.test.mjs). Pure ESM with injected dependencies, so Deno (index.ts) and Node tests share it.
//
// The order is fixed and fail-closed:
//   0. the function is OFF unless the project secret ACCOUNT_DELETION_ENABLED is exactly "true";
//   1. the caller is the signed-in user, and the access token proves an email code verified in the last 5 minutes
//      (amr method "otp"); the body says {"confirm":"DELETE"};
//   2. the payment mode must be read cleanly: payment_config answers with no error and a mode of exactly "live" or
//      "test". Anything else refuses (review R1 F1: a failed read used to fall back to "test", so a live customer was
//      never looked up, the user was deleted and the live subscription kept charging). The Stripe key must be of that
//      same mode (sk_/rk_ then live_/test_), or the deletion refuses before any read (re-check r3 R3-1: a key of the
//      other mode sees none of this mode's objects, and its search answers empty instead of failing);
//   3. billing is READ before anything is changed: every Stripe customer DealFit has MAPPED to the user (both modes),
//      the user's checkout attempts that are still creating or open, the open Checkout sessions and every subscription
//      (all pages) of the current mode's mapped customers, Stripe's own search for subscriptions carrying the user's id
//      (checkout stamps subscription_data.metadata.dealfit_user_id on every one, whichever customer it sits on), every
//      subscription created in the last hour on ANY customer (a list, so no search lag; those carrying the user's id
//      count as search hits, R3-1), every open Checkout session created in the last 24 hours on ANY customer (those
//      whose client_reference_id is the user are expired with the others, R3-2), the Checkout session of an open
//      attempt, and every Stripe grant that may still mean a charge: active, grace, or ended while Stripe's recorded
//      status is not terminal (the webhook records incomplete, unpaid, paused and trialing as ended; R3-1). It refuses,
//      changing nothing:
//        • if a live customer, a live grant that may still mean a charge, or a live checkout attempt exists while the
//          mode is "test";
//        • if a checkout is being created right now (an attempt in "creating" for 10 minutes or less);
//        • if any subscription that can still charge is not among the subscriptions listed for the mapped customers
//          (a grant's, Stripe search's, the recent list's, or an open attempt's completed session's): this run could
//          not cancel it (review R2 N1: a customer that checkout failed to map, before the webhook has granted the plan);
//        • if a Stripe list has more than MAX_STRIPE_PAGES pages (review R2 N4; the two account-wide lists hold one
//          hour of subscriptions and one day of open sessions for the whole account, far below 1,000 at DealFit's scale);
//   4. billing is then changed: every open Checkout session is expired (a purchase completing after the account is
//      gone would charge a person with no account) and every subscription that is not already ended is cancelled
//      immediately (review R2 N3: only canceled / incomplete_expired are left alone, so a status Stripe adds later is
//      cancelled too, or refuses if Stripe will not cancel it). Any Stripe failure stops here: the account is NOT
//      deleted;
//   5. prepare_account_deletion(user) (migration 0025) removes the rows that name the user without a foreign key;
//   6. the Admin API deletes the auth user; every user table cascades (proven on local Postgres). This needs the
//      campaign-slot foreign-key fix (migration 0018) for any user whose comp code consumed a campaign slot.
// Retrying after any failure is safe: each step is idempotent. Results never carry the email or any deal data.
//
// After a paid account is deleted, Stripe sends customer.subscription.deleted (and may send later events) for it. The
// deployed stripe-webhook cannot record them (the user is gone: apply_stripe_grant fails on its foreign key), marks the
// event failed and answers 500, so Stripe retries it for about 3 days. Nothing is recreated (review R1 F2,
// NATIVE_READINESS §9.4); an operator should expect those failures.
//
// The one window this function cannot close (review R2 N2, NATIVE_READINESS §9.1a): a Checkout session opened in
// another tab or device AFTER the read phase, before the user is deleted (normally a second or two), or by a checkout
// call that had already passed its sign-in check. That session stays payable until Stripe expires it (24 hours: checkout
// sets no expiry). If it is paid, Stripe starts a subscription for a deleted user; every webhook event for it fails the
// same way as above and is retried for about 3 days, and nothing is recreated. The subscription carries
// metadata.dealfit_user_id, so an operator finds it by that id and cancels it. A session opened BEFORE the deletion is
// expired whichever customer it sits on (the 24-hour list covers every payable one; re-check r3 R3-2).
//
// The Stripe key: the project has one (STRIPE_SECRET_KEY), which sees only its own mode's objects, and it must be of the
// payment mode (step 2). In "test" mode a live object is therefore invisible to Stripe here; only DealFit's own rows can
// show one, so a live customer row, a live grant that may still mean a charge or a live checkout attempt refuses. What
// stays invisible in "test" mode is a live subscription DealFit holds NO row for (no mapped customer, no grant of any
// state, no open attempt): see NATIVE_READINESS §9.1a "Residual".

export const FRESH_CODE_MAX_AGE_S = 300;
export const PUBLIC_ORIGIN = 'https://dealfit.clearpathcapfunding.com';
// The web origin plus the Capacitor shells' origins (iOS capacitor://localhost; Android https://localhost with
// androidScheme "https"). The other Edge Functions admit only the web origin (NATIVE_READINESS §5.3).
export const ALLOWED_ORIGINS = Object.freeze([PUBLIC_ORIGIN, 'capacitor://localhost', 'https://localhost']);
// Subscription states after which Stripe never charges again. Every other state is cancelled, including one Stripe adds
// later (review R2 N3: an allow-list would see such a subscription and leave it charging).
export const TERMINAL_STATUSES = Object.freeze(['canceled', 'incomplete_expired']);
export const isCancellable = (status) => !TERMINAL_STATUSES.includes(status);
// Stripe answers 100 objects a page. Every page is read (review R2 N4); past MAX_STRIPE_PAGES the deletion refuses
// (409 billing_too_many) rather than act on part of the picture. One user never has that many.
export const STRIPE_PAGE_LIMIT = 100;
export const MAX_STRIPE_PAGES = 10;
// begin_checkout_attempt (migration 0009) treats a "creating" attempt older than 10 minutes as abandoned; a younger one
// may be about to open a Checkout session, so the deletion waits for it (review R2 N2). At exactly 10 minutes both
// still treat it as live (re-check r3 R3-3; the database and this function use their own clocks).
export const CHECKOUT_CREATING_FRESH_S = 600;
// Re-check r3 R3-1: subscriptions created in the last hour are read with a LIST (strongly consistent), so Stripe's search
// lag (under a minute normally) cannot hide a new one; older ones are long searchable.
export const RECENT_SUBSCRIPTION_WINDOW_S = 3600;
// Re-check r3 R3-2: checkout sets no expires_at, so a Checkout session is payable for Stripe's default 24 hours; every
// open session created in that window is read.
export const OPEN_CHECKOUT_WINDOW_S = 86400;
// Refund policy on deletion: OWNER DECISION, Aaron 2026-12-22: no refund. The cancellation issues no refund and no
// proration credit: the plan simply ends now and is never charged again. (A member who only cancels keeps access
// through the paid period; that is the Stripe portal's period-end cancellation, not this function.)
export const REFUND_POLICY = 'none';

export function deletionEnabled(env) {
  return !!env && env.ACCOUNT_DELETION_ENABLED === 'true';
}

export function corsHeaders(origin) {
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : PUBLIC_ORIGIN;
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

// The JWT payload, without verifying it: the caller has ALREADY been verified by auth.getUser() with the same token,
// and the subject must match that user. Returns null on any malformed input.
export function decodeJwtPayload(jwt) {
  try {
    const parts = String(jwt || '').split('.');
    if (parts.length !== 3 || !parts[1]) return null;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const text = typeof atob === 'function' ? atob(pad) : Buffer.from(pad, 'base64').toString('binary');
    const json = decodeURIComponent(Array.from(text, c => '%' + c.charCodeAt(0).toString(16).padStart(2, '0')).join(''));
    const p = JSON.parse(json);
    return p && typeof p === 'object' && !Array.isArray(p) ? p : null;
  } catch { return null; }
}

// Fresh-code proof: an amr entry {method: "otp", timestamp} no older than maxAge seconds and not in the future
// (60 s clock skew allowed). [U] Supabase's live claim shape is to be confirmed on the project before activation;
// anything else fails closed.
export function freshOtp(payload, nowS, maxAgeS = FRESH_CODE_MAX_AGE_S) {
  if (!payload || !Array.isArray(payload.amr)) return { ok: false, reason: 'no_amr' };
  const ts = payload.amr
    .filter(e => e && typeof e === 'object' && e.method === 'otp' && Number.isFinite(Number(e.timestamp)))
    .map(e => Number(e.timestamp));
  if (!ts.length) return { ok: false, reason: 'no_code_sign_in' };
  const newest = Math.max(...ts);
  if (newest > nowS + 60) return { ok: false, reason: 'future_timestamp' };
  if (nowS - newest > maxAgeS) return { ok: false, reason: 'code_too_old' };
  return { ok: true, ageS: Math.max(0, nowS - newest) };
}

// The payment mode from the payment_config read ({ data, error }, as supabase-js answers): 'live' or 'test' only when
// the read succeeded and the row says exactly that; null otherwise (refuse).
export function resolvePaymentMode(res) {
  if (!res || res.error || !res.data) return null;
  const m = res.data.mode;
  return m === 'live' || m === 'test' ? m : null;
}

// Every page of a Stripe list or search. fetchPage(cursor) answers one page as Stripe does: a list
// ({ object: 'list', data, has_more }; the next cursor is the last id, sent as starting_after) or a search
// ({ object: 'search_result', data, has_more, next_page }; the cursor is next_page, sent as page). A malformed page
// throws (the caller refuses); more than maxPages pages throws an error whose code is 'billing_too_many'.
export async function collectPages(fetchPage, maxPages = MAX_STRIPE_PAGES) {
  const all = [];
  let cursor;
  for (let page = 0; page < maxPages; page++) {
    const res = await fetchPage(cursor);
    if (!res || !Array.isArray(res.data) || typeof res.has_more !== 'boolean') throw new Error('stripe_page_shape');
    all.push(...res.data);
    if (!res.has_more) return all;
    cursor = res.object === 'search_result' ? res.next_page : (res.data.length ? res.data[res.data.length - 1].id : null);
    if (typeof cursor !== 'string' || !cursor) throw new Error('stripe_page_cursor');
  }
  const e = new Error('stripe_too_many');
  e.code = 'billing_too_many';
  throw e;
}

// The mode of a Stripe secret key from its documented prefix: sk_ (full access) or rk_ (restricted), then live_ or
// test_. Anything else is null (refuse). Only the mode leaves this function; the key is never returned or logged.
export function stripeKeyMode(key) {
  const m = /^(?:sk|rk)_(live|test)_./.exec(typeof key === 'string' ? key : '');
  return m ? m[1] : null;
}

// A Stripe grant that may still mean a charge (re-check r3 R3-1): active or grace, or ended while Stripe's recorded
// status is not terminal. The webhook records incomplete, unpaid, paused and trialing as "ended" (no plan), yet Stripe
// can still charge them; a NULL status is unknown, so it counts too.
export const grantMayCharge = (g) => !!g && (g.status === 'active' || g.status === 'grace'
  || (g.status === 'ended' && isCancellable(g.provider_status)));

// Stripe's search query for the user's subscriptions (review R2 N1). The id is the verified caller's UUID; anything else
// throws, so nothing but a UUID is ever placed in the query.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function subscriptionSearchQuery(userId) {
  if (typeof userId !== 'string' || !UUID_RE.test(userId)) throw new Error('bad_user_id');
  return "metadata['dealfit_user_id']:'" + userId + "'";
}

const refuse = (status, stage, done, extra = {}) => ({ status, body: { ok: false, stage,
  billing_changed: done.subscriptions_cancelled > 0 || done.checkouts_expired > 0, ...done, ...extra } });

// Steps 2–6 with injected effects:
//   deps.paymentConfig() → { data: { mode }, error };
//   deps.customers(userId) → [{ stripe_customer_id, mode }…] in BOTH modes;
//   deps.checkoutAttempts(userId) → [{ state, stripe_session_id, livemode, created_at }…] in "creating" / "open", both modes;
//   deps.openCheckouts(customerId) → [session id…]; deps.subscriptions(customerId) → [{ id, status }…] (every page);
//   deps.searchSubscriptions(userId) → [{ id, status }…]: Stripe's search by metadata.dealfit_user_id (every page);
//   deps.stripeKeyMode() → 'live' | 'test' | null: the mode of the Stripe key (stripeKeyMode);
//   deps.recentSubscriptions(sinceS) → [{ id, status, user }…]: every subscription created at or after sinceS, any
//     customer (every page); user is its metadata.dealfit_user_id or null;
//   deps.recentOpenCheckouts(sinceS) → [{ id, user }…]: every open Checkout session created at or after sinceS, any
//     customer (every page); user is its client_reference_id or null;
//   deps.retrieveCheckout(sessionId) → { id, status, subscription };
//   deps.stripeGrants(userId) → [{ stripe_subscription_id, livemode, status, provider_status }…] (source 'stripe';
//     active, grace or ended);
//   deps.expireCheckout(id); deps.cancelSubscription(id); deps.prepare(userId); deps.deleteUser(userId).
// nowMs is the clock for the age of a "creating" checkout attempt and for the two recent windows. Returns
// { status, body } for the HTTP answer.
async function runDeletionOnce({ userId, deps, nowMs = Date.now() }) {
  const done = { checkouts_expired: 0, subscriptions_cancelled: 0, invoice_items_removed: 0 };
  // 2. the payment mode, fail closed; the Stripe key must be of that mode (re-check r3 R3-1)
  let mode = null;
  try { mode = resolvePaymentMode(await deps.paymentConfig()); } catch { mode = null; }
  if (!mode) return refuse(502, 'billing_mode', done);
  let keyMode = null;
  try { keyMode = deps.stripeKeyMode(); } catch { keyMode = null; }
  if (keyMode !== mode) return refuse(500, 'billing_key_mode', done);
  const live = mode === 'live';
  const nowS = Math.floor(nowMs / 1000);
  // 3. read everything first; refuse, changing nothing, on any doubt
  const checkouts = [], subs = [], sessions = [], customers = [];
  let grants, found, recent, recentCheckouts;
  try {
    const rows = (await deps.customers(userId)) || [];
    if (rows.some(r => !r || (r.mode !== 'live' && r.mode !== 'test') || !r.stripe_customer_id)) return refuse(502, 'billing_lookup', done);
    if (!live && rows.some(r => r.mode === 'live')) return refuse(409, 'billing_mode_mismatch', done);
    // Review R2 N1 / N2: checkout attempts that are still creating or open (at most one per mode: ca_one_live_attempt).
    const attempts = (await deps.checkoutAttempts(userId)) || [];
    if (attempts.some(a => !a || typeof a.livemode !== 'boolean' || (a.state !== 'creating' && a.state !== 'open'))) return refuse(502, 'billing_lookup', done);
    if (!live && attempts.some(a => a.livemode === true)) return refuse(409, 'billing_mode_mismatch', done);
    const mine = attempts.filter(a => a.livemode === live);
    for (const a of mine) {
      if (a.state === 'creating') {
        const at = Date.parse(a.created_at);
        if (!Number.isFinite(at) || nowMs - at <= CHECKOUT_CREATING_FRESH_S * 1000) return refuse(409, 'checkout_in_progress', done);
      } else if (typeof a.stripe_session_id !== 'string' || !a.stripe_session_id) {
        return refuse(409, 'billing_unmatched', done);
      }
    }
    for (const r of rows.filter(r => r.mode === mode)) {
      customers.push(r.stripe_customer_id);
      for (const s of (await deps.openCheckouts(r.stripe_customer_id)) || []) checkouts.push(s);
      for (const sub of (await deps.subscriptions(r.stripe_customer_id)) || []) if (sub && sub.id) subs.push(sub);
    }
    found = [...((await deps.searchSubscriptions(userId)) || [])];
    // Re-check r3 R3-1 / R3-2: the two account-wide lists (strongly consistent; read in full, then filtered by user).
    recent = (await deps.recentSubscriptions(nowS - RECENT_SUBSCRIPTION_WINDOW_S)) || [];
    recentCheckouts = (await deps.recentOpenCheckouts(nowS - OPEN_CHECKOUT_WINDOW_S)) || [];
    for (const a of mine) if (a.state === 'open') sessions.push(await deps.retrieveCheckout(a.stripe_session_id));
    grants = (await deps.stripeGrants(userId)) || [];
  } catch (e) {
    if (e && e.code === 'billing_too_many') return refuse(409, 'billing_too_many', done);
    return refuse(502, 'billing_lookup', done);
  }
  const userOk = (x) => x.user === null || typeof x.user === 'string';
  if (!Array.isArray(recent) || !Array.isArray(recentCheckouts) || found.some(s => !s || !s.id) || sessions.some(s => !s || !s.id)
      || recent.some(s => !s || typeof s.id !== 'string' || !s.id || typeof s.status !== 'string' || !userOk(s))
      || recentCheckouts.some(c => !c || typeof c.id !== 'string' || !c.id || !userOk(c))) return refuse(502, 'billing_lookup', done);
  // Subscriptions created in the last hour carrying the user's id count as search hits (no search lag).
  for (const s of recent) if (s.user === userId) found.push({ id: s.id, status: s.status });
  const seen = new Set(subs.map(s => s.id));
  if (grants.some(g => grantMayCharge(g) && g.livemode === true && !live)) return refuse(409, 'billing_mode_mismatch', done);
  if (grants.some(g => grantMayCharge(g) && g.livemode === live && !seen.has(g.stripe_subscription_id))) return refuse(409, 'billing_unmatched', done);
  // Review R2 N1: a subscription Stripe holds for this user that can still charge, on a customer DealFit never mapped.
  if (found.some(s => isCancellable(s.status) && !seen.has(s.id))) return refuse(409, 'billing_unmatched', done);
  // Re-check r3 R3-2: the user's open Checkout sessions on any customer are expired with the others.
  for (const c of recentCheckouts) if (c.user === userId && !checkouts.includes(c.id)) checkouts.push(c.id);
  // The open attempt's own session (Stripe answers this one at once; its search can lag by about a minute): still open
  // → expired with the others; paid → its subscription must be one this run cancels; expired → nothing to do.
  for (const s of sessions) {
    if (s.status === 'open') { if (!checkouts.includes(s.id)) checkouts.push(s.id); }
    else if (s.status === 'complete') { if (typeof s.subscription !== 'string' || !seen.has(s.subscription)) return refuse(409, 'billing_unmatched', done); }
    else if (s.status !== 'expired') return refuse(409, 'billing_unmatched', done);
  }
  // 4. change billing
  try {
    for (const s of checkouts) { await deps.expireCheckout(s); done.checkouts_expired++; }
    for (const sub of subs) if (isCancellable(sub.status)) { await deps.cancelSubscription(sub.id); done.subscriptions_cancelled++; }
    // Review round 3 (2026-12-22), B3. After an immediate cancel Stripe stops collecting that subscription's open and draft
    // invoices by itself, but a pending invoice item stays on the customer and "can be billed on another invoice" (Stripe's
    // words). Remove them for each of the member's customers in this mode, AFTER the cancels. Idempotent; a failure
    // keeps the account, and trying again is safe.
    if (typeof deps.clearPendingInvoiceItems === 'function') {
      for (const c of customers) done.invoice_items_removed += Number(await deps.clearPendingInvoiceItems(c)) || 0;
    }
  } catch {
    return refuse(502, 'billing_cancel', done);
  }
  // 5–6. the data
  try { await deps.prepare(userId); } catch { return refuse(500, 'prepare', done); }
  try { await deps.deleteUser(userId); } catch { return refuse(500, 'delete', done); }
  return { status: 200, body: { ok: true, ...done } };
}

// Review round 3 (2026-12-22), B2: two requests at once. Billing stays safe either way, but the request that loses must not
// answer "your account wasn't deleted" when the other one deleted it. After ANY refusal, ask whether the account still
// exists (deps.userGone(userId) → true only when the user is known to be gone); if it is gone, the truthful answer is success.
// A failure of that check changes nothing: the refusal stands.
export async function runDeletion(args) {
  const r = await runDeletionOnce(args);
  if (r.status === 200) return r;
  let gone = false;
  try { gone = !!args && !!args.deps && typeof args.deps.userGone === 'function' && (await args.deps.userGone(args.userId)) === true; } catch { gone = false; }
  return gone ? { status: 200, body: { ok: true, already_deleted: true } } : r;
}

// The whole request after CORS, method and the enable switch: who is calling, is the code fresh, is the intent explicit.
export function checkRequest({ user, token, body, nowS }) {
  if (!user || !user.id) return { status: 401, body: { ok: false, error: 'sign_in_required' } };
  const payload = decodeJwtPayload(token);
  if (!payload || payload.sub !== user.id) return { status: 401, body: { ok: false, error: 'token_mismatch' } };
  const fresh = freshOtp(payload, nowS);
  if (!fresh.ok) return { status: 403, body: { ok: false, error: 'fresh_code_required', reason: fresh.reason } };
  if (!body || body.confirm !== 'DELETE') return { status: 400, body: { ok: false, error: 'confirm_required' } };
  return null;
}
