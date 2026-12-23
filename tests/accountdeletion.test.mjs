// In-app account deletion (native-on-330, 2026-12-14, LOCAL; nothing deployed or applied) — regression suite.
// Run: node --import ./tests/_hooks/register-stubs.mjs tests/accountdeletion.test.mjs
//
//   §A the delete-account decisions (supabase/functions/delete-account/deletion.mjs): off unless enabled, CORS for
//      the web and the app shells, a fresh email-code proof, explicit intent, and the fixed fail-closed order
//      Stripe → prepare → delete with no personal data in any answer;
//   §B the Deno entry (index.ts) only wires Stripe / Supabase to those decisions;
//   §C migration 0025 (unapplied; 0018 before the 2026-12-22 integration): the campaign-slot foreign key and the service-role-only prepare function; every
//      earlier migration is untouched. Its behaviour on a real PostgreSQL is proven separately (local PGlite, see
//      NATIVE_READINESS §9.1);
//   §D the client flow (docs/src/js/accountDeletion.js) is inert and unimported, and — enabled only inside this
//      test — drives the REAL vendored SDK through the exact requests, on an in-process fake network.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { owner01Only } from './_owner01_repin.mjs';   // DF-OWNER-01 (migration 0029; checkout and portal with one inserted refusal each)
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { register } from 'node:module';
// The vendored SDK is loaded as an ES module through the same test-only hook tests/native.test.mjs uses (no network).
register(new URL('./_hooks/realclient-loader.mjs', import.meta.url));

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const src = (rel) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0; const fails = [];
const ok = (v, label) => { if (v) pass++; else { fail++; fails.push(label); } };

const D = await import('../supabase/functions/delete-account/deletion.mjs');
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jwt = (payload) => b64u({ alg: 'HS256', typ: 'JWT' }) + '.' + b64u(payload) + '.sig';
const NOW = 1797000000;
const UID = '11111111-1111-4111-8111-111111111111';

// ─── §A decisions ────────────────────────────────────────────────────────────
console.log('— §A delete-account decisions —');
ok(!D.deletionEnabled({}) && !D.deletionEnabled({ ACCOUNT_DELETION_ENABLED: '1' }) && !D.deletionEnabled({ ACCOUNT_DELETION_ENABLED: 'TRUE' }) && !D.deletionEnabled(null)
  && D.deletionEnabled({ ACCOUNT_DELETION_ENABLED: 'true' }), 'A1 the function is OFF unless the secret is exactly "true" (a deployed copy stays inert)');
const cw = D.corsHeaders('https://dealfit.clearpathcapfunding.com'), ci = D.corsHeaders('capacitor://localhost'), ca = D.corsHeaders('https://localhost'), ce = D.corsHeaders('https://evil.example');
ok(cw['Access-Control-Allow-Origin'] === 'https://dealfit.clearpathcapfunding.com' && ci['Access-Control-Allow-Origin'] === 'capacitor://localhost'
  && ca['Access-Control-Allow-Origin'] === 'https://localhost' && ce['Access-Control-Allow-Origin'] === 'https://dealfit.clearpathcapfunding.com' && cw.Vary === 'Origin',
  'A2 CORS admits the web origin and the two Capacitor origins, echoes only those, and answers anyone else with the web origin');
ok(/POST, OPTIONS/.test(cw['Access-Control-Allow-Methods']) && /authorization/.test(cw['Access-Control-Allow-Headers']), 'A2 POST/OPTIONS with the same allow-headers as checkout / portal');
const p1 = D.decodeJwtPayload(jwt({ sub: UID, amr: [{ method: 'otp', timestamp: NOW }], email: 'é@example.test' }));
ok(p1 && p1.sub === UID && p1.email === 'é@example.test', 'A3 the JWT payload decodes (base64url, UTF-8)');
ok(D.decodeJwtPayload('') === null && D.decodeJwtPayload('a.b') === null && D.decodeJwtPayload('a.!!!.c') === null && D.decodeJwtPayload('x.' + b64u([1, 2]) + '.y') === null,
  'A3 malformed tokens decode to null (never throw)');
const fo = (amr, now = NOW) => D.freshOtp({ amr }, now);
ok(fo([{ method: 'otp', timestamp: NOW - 30 }]).ok === true, 'A4 an email code verified 30 s ago is fresh');
ok(fo([{ method: 'otp', timestamp: NOW - 299 }]).ok === true && fo([{ method: 'otp', timestamp: NOW - 301 }]).reason === 'code_too_old', 'A4 the window is 5 minutes (299 s fresh, 301 s too old)');
ok(fo([{ method: 'otp', timestamp: NOW - 3600 }, { method: 'otp', timestamp: NOW - 10 }]).ok === true, 'A4 the NEWEST code sign-in counts');
ok(fo([{ method: 'password', timestamp: NOW }]).reason === 'no_code_sign_in' && fo([{ method: 'oauth', timestamp: NOW }]).ok === false && fo([{ method: 'magiclink', timestamp: NOW }]).ok === false,
  'A4 only an email code ("otp") counts — not a password, OAuth or magic link');
ok(D.freshOtp({}, NOW).reason === 'no_amr' && D.freshOtp(null, NOW).ok === false && fo([{ method: 'otp' }]).ok === false && fo([{ method: 'otp', timestamp: 'x' }]).ok === false,
  'A4 a missing amr or timestamp fails closed');
ok(fo([{ method: 'otp', timestamp: NOW + 120 }]).reason === 'future_timestamp' && fo([{ method: 'otp', timestamp: NOW + 30 }]).ok === true, 'A4 a timestamp more than 60 s in the future is refused (clock skew allowed)');
const fresh = jwt({ sub: UID, amr: [{ method: 'otp', timestamp: NOW - 5 }] });
const cr = (o) => D.checkRequest({ user: { id: UID }, token: fresh, body: { confirm: 'DELETE' }, nowS: NOW, ...o });
ok(cr({}) === null, 'A5 signed in + fresh code + {"confirm":"DELETE"} → accepted');
ok(cr({ user: null }).status === 401 && cr({ token: jwt({ sub: 'someone-else', amr: [{ method: 'otp', timestamp: NOW }] }) }).body.error === 'token_mismatch' && cr({ token: 'junk' }).status === 401,
  'A5 no user, or a token whose subject is not the caller → 401');
ok(cr({ token: jwt({ sub: UID, amr: [{ method: 'otp', timestamp: NOW - 900 }] }) }).status === 403 && cr({ token: jwt({ sub: UID, amr: [{ method: 'otp', timestamp: NOW - 900 }] }) }).body.error === 'fresh_code_required',
  'A5 an old session (no fresh code) → 403 fresh_code_required');
ok(cr({ body: null }).status === 400 && cr({ body: { confirm: 'delete' } }).status === 400 && cr({ body: { confirm: true } }).body.error === 'confirm_required', 'A5 the intent must be exactly {"confirm":"DELETE"}');

// runDeletion with recorded effects. Re-pinned 2026-12-14 (review R1 F1): the payment mode is read (and refused unless
// clean), and every Stripe READ happens before any Stripe WRITE, so the order strings changed. Re-pinned again
// 2026-12-14 (review R2 N1/N2): the checkout attempts and Stripe's search by the user's id are read too ("attempts",
// "search"; "session" when an attempt is open), so the order strings gained those reads.
const mk = (over = {}) => {
  const log = [];
  const deps = {
    paymentConfig: async () => { log.push(['mode']); if (over.modeThrows) throw new Error('db'); return over.config ?? { data: { mode: over.mode ?? 'live' }, error: null }; },
    customers: async (u) => { log.push(['customers', u]); if (over.customersThrow) throw new Error('db'); return over.customers ?? [{ stripe_customer_id: 'cus_1', mode: 'live' }]; },
    checkoutAttempts: async (u) => { log.push(['attempts', u]); if (over.attemptsThrow) throw new Error('db'); return over.attempts ?? []; },
    openCheckouts: async (c) => { log.push(['openCheckouts', c]); if (over.listFails === c) throw new Error('stripe'); return over.checkouts ?? ['cs_open']; },
    subscriptions: async (c) => { log.push(['subs', c]); if (over.subsThrow) throw over.subsThrow; return over.subs ?? [{ id: 'sub_a', status: 'active' }, { id: 'sub_old', status: 'canceled' }, { id: 'sub_t', status: 'trialing' }]; },
    searchSubscriptions: async (u) => { log.push(['search', u]); if (over.searchThrows) throw new Error('stripe'); return over.search ?? [{ id: 'sub_a', status: 'active' }]; },
    // Re-check r3: the key's mode (not an I/O call, so not logged), and the two account-wide recent lists.
    stripeKeyMode: () => { if (over.keyModeThrows) throw new Error('cfg'); return 'keyMode' in over ? over.keyMode : (over.mode ?? 'live'); },
    recentSubscriptions: async (since) => { log.push(['recentSubs', since]); if (over.recentThrows) throw over.recentThrows; return over.recent ?? []; },
    recentOpenCheckouts: async (since) => { log.push(['recentCheckouts', since]); if (over.recentCsThrows) throw over.recentCsThrows; return over.recentCs ?? []; },
    retrieveCheckout: async (id) => { log.push(['session', id]); if (over.sessionThrows) throw new Error('stripe'); return over.session ?? { id, status: 'expired', subscription: null }; },
    stripeGrants: async (u) => { log.push(['grants', u]); return over.grants ?? [{ stripe_subscription_id: 'sub_a', livemode: true, status: 'active' }]; },
    expireCheckout: async (id) => { log.push(['expire', id]); if (over.expireFails) throw new Error('stripe'); },
    cancelSubscription: async (id) => { log.push(['cancel', id]); if (over.cancelFails === id) throw new Error('stripe'); },
    prepare: async (u) => { log.push(['prepare', u]); if (over.prepareFails) throw new Error('db'); },
    deleteUser: async (u) => { log.push(['delete', u]); if (over.deleteFails) throw new Error('auth'); },
  };
  return { log, deps };
};
const WRITES = ['expire', 'cancel', 'prepare', 'delete', 'items'];
const wrote = (log) => log.some(x => WRITES.includes(x[0]));
// Review round 3 (2026-12-22): B3 pending invoice items, B2 the duplicate request.
{
  const a = mk({ customers: [{ stripe_customer_id: 'cus_1', mode: 'live' }, { stripe_customer_id: 'cus_2', mode: 'live' }, { stripe_customer_id: 'cus_t', mode: 'test' }] });
  a.deps.clearPendingInvoiceItems = async (c) => { a.log.push(['items', c]); return c === 'cus_1' ? 2 : 0; };
  const r = await D.runDeletion({ userId: UID, deps: a.deps });
  const tail = a.log.map(x => x[0] + (x[0] === 'items' ? ':' + x[1] : '')).join('>');
  ok(r.status === 200 && r.body.invoice_items_removed === 2 && /cancel>items:cus_1>items:cus_2>prepare>delete$/.test(tail) && !/items:cus_t/.test(tail),
    'A6b pending invoice items are removed for each of the member\'s customers in the payment mode, after the cancels and before the account is touched (' + tail.split('>').slice(-6).join('>') + ')');
  const b = mk(); b.deps.clearPendingInvoiceItems = async () => { b.log.push(['items']); throw new Error('stripe'); };
  const rb = await D.runDeletion({ userId: UID, deps: b.deps });
  ok(rb.status === 502 && rb.body.stage === 'billing_cancel' && !b.log.some(x => x[0] === 'prepare' || x[0] === 'delete'), 'A6c if removing them fails the account is kept (billing_cancel; trying again is safe)');
  const c = mk({ cancelFails: 'sub_a' }); let asked = 0; c.deps.userGone = async (u) => { asked++; return u === UID; };
  const rc = await D.runDeletion({ userId: UID, deps: c.deps });
  ok(rc.status === 200 && JSON.stringify(rc.body) === JSON.stringify({ ok: true, already_deleted: true }) && asked === 1, 'A6d B2: a request that fails while the account is already gone (another request deleted it) answers success, not "wasn\'t deleted"');
  const d = mk({ cancelFails: 'sub_a' }); d.deps.userGone = async () => false;
  const e = mk({ cancelFails: 'sub_a' }); e.deps.userGone = async () => { throw new Error('auth'); };
  const f = mk(); let askedOk = 0; f.deps.userGone = async () => { askedOk++; return true; };
  ok((await D.runDeletion({ userId: UID, deps: d.deps })).body.stage === 'billing_cancel' && (await D.runDeletion({ userId: UID, deps: e.deps })).body.stage === 'billing_cancel'
     && (await D.runDeletion({ userId: UID, deps: f.deps })).body.already_deleted === undefined && askedOk === 0,
    'A6e the refusal stands while the account still exists or the check itself fails, and a successful deletion never asks');
}
{
  const { log, deps } = mk();
  const r = await D.runDeletion({ userId: UID, deps });
  const order = log.map(x => x[0]).join('>');
  ok(r.status === 200 && r.body.ok === true && r.body.subscriptions_cancelled === 2 && r.body.checkouts_expired === 1, 'A6 success: open checkout expired, two live subscriptions cancelled, user deleted');
  // Re-pinned (re-check r3 R3-1/R3-2): two more READS, the account-wide recent subscriptions and recent open sessions,
  // between the search and the grants; still every read before the first write.
  ok(order === 'mode>customers>attempts>openCheckouts>subs>search>recentSubs>recentCheckouts>grants>expire>cancel>cancel>prepare>delete', 'A6 the order is fixed: mode, every billing READ, then the billing changes, then prepare, then the user (' + order + ')');
  ok(!log.some(x => x[0] === 'cancel' && x[1] === 'sub_old'), 'A6 an already-cancelled subscription is left alone');
  ok(!JSON.stringify(r.body).includes('@') && Object.keys(r.body).sort().join() === 'checkouts_expired,invoice_items_removed,ok,subscriptions_cancelled' && r.body.invoice_items_removed === 0, 'A6 the answer carries counts only (no email, no ids); re-pinned 2026-12-22: it gained invoice_items_removed (review round 3, B3)');
}
// Review R1 F1 — the payment mode must be read cleanly; any doubt refuses and touches nothing (these fail on aae6409,
// which took a `mode` argument and fell back to "test").
ok(D.resolvePaymentMode({ data: { mode: 'live' }, error: null }) === 'live' && D.resolvePaymentMode({ data: { mode: 'test' }, error: null }) === 'test'
  && [null, undefined, {}, { data: null, error: null }, { data: { mode: 'live' }, error: { message: 'x' } }, { data: { mode: 'LIVE' }, error: null },
      { data: { mode: null }, error: null }, { data: { mode: 'staging' }, error: null }, { data: {}, error: null }].every(x => D.resolvePaymentMode(x) === null),
  'A11 resolvePaymentMode: exactly "live" or "test" from a clean read; an error, no row, or any other value → null');
for (const [over, label] of [
  [{ config: { data: null, error: { message: 'connection reset' } } }, 'the payment_config read errors'],
  [{ config: { data: null, error: null } }, 'payment_config has no row'],
  [{ config: { data: { mode: 'staging' }, error: null } }, 'the mode is neither live nor test'],
  [{ modeThrows: true }, 'the read throws'],
]) {
  const { log, deps } = mk(over);
  const r = await D.runDeletion({ userId: UID, deps });
  ok(r.status === 502 && r.body.stage === 'billing_mode' && r.body.billing_changed === false && log.map(x => x[0]).join() === 'mode',
    'A11 F1: when ' + label + ', the deletion is refused (502 billing_mode) before any customer, Stripe or data call');
}
{
  // No grant at all (e.g. a purchase whose webhook has not landed yet): the live customer row alone must refuse.
  const { log, deps } = mk({ mode: 'test', customers: [{ stripe_customer_id: 'cus_live', mode: 'live' }], grants: [] });
  const r = await D.runDeletion({ userId: UID, deps });
  ok(r.status === 409 && r.body.stage === 'billing_mode_mismatch' && r.body.billing_changed === false && !wrote(log) && !log.some(x => x[0] === 'openCheckouts' || x[0] === 'subs'),
    'A12 F1: a LIVE Stripe customer while the mode reads "test" refuses on its own (no grant needed) and changes nothing (the live plan cannot be cancelled with this run)');
}
{
  const { log, deps } = mk({ mode: 'test', customers: [], grants: [{ stripe_subscription_id: 'sub_L', livemode: true, status: 'active' }] });
  const r = await D.runDeletion({ userId: UID, deps });
  ok(r.status === 409 && r.body.stage === 'billing_mode_mismatch' && !wrote(log), 'A13 F1: an active LIVE Stripe grant while the mode reads "test" refuses, even with no customer row');
}
{
  const { log, deps } = mk({ grants: [{ stripe_subscription_id: 'sub_elsewhere', livemode: true, status: 'grace' }] });
  const r = await D.runDeletion({ userId: UID, deps });
  ok(r.status === 409 && r.body.stage === 'billing_unmatched' && r.body.billing_changed === false && !wrote(log),
    'A14 F1: an active / grace grant whose subscription is not among the subscriptions this run can see refuses, changing nothing');
}
{
  const { log, deps } = mk({ customers: [{ stripe_customer_id: 'cus_1', mode: 'live' }, { stripe_customer_id: 'cus_2', mode: 'live' }], listFails: 'cus_2' });
  const r = await D.runDeletion({ userId: UID, deps });
  ok(r.status === 502 && r.body.stage === 'billing_lookup' && r.body.billing_changed === false && !wrote(log),
    'A15 every Stripe read happens before any write: a listing error on the second customer leaves the first customer\'s billing untouched');
}
{
  const { log, deps } = mk({ customers: [{ stripe_customer_id: 'cus_t', mode: 'test' }], grants: [{ stripe_subscription_id: 'sub_t0', livemode: false, status: 'active' }], subs: [], checkouts: [], search: [] });
  const r = await D.runDeletion({ userId: UID, deps });
  ok(r.status === 200 && !log.some(x => x[0] === 'openCheckouts' || x[0] === 'subs'), 'A16 in live mode, a TEST-mode customer or grant (which can never charge) is not a reason to refuse');
  const bad = mk({ customers: [{ stripe_customer_id: 'cus_x', mode: 'other' }] });
  const rb = await D.runDeletion({ userId: UID, deps: bad.deps });
  ok(rb.status === 502 && rb.body.stage === 'billing_lookup' && !wrote(bad.log), 'A16 a customer row with an unknown mode refuses');
}
{
  const { log, deps } = mk({ cancelFails: 'sub_t' });
  const r = await D.runDeletion({ userId: UID, deps });
  ok(r.status === 502 && r.body.stage === 'billing_cancel' && r.body.billing_changed === true && r.body.subscriptions_cancelled === 1 && !log.some(x => x[0] === 'prepare' || x[0] === 'delete'),
    'A7 a Stripe change failure stops BEFORE any data is touched; the answer reports the changes already confirmed (one plan cancelled)');
}
{
  const { log, deps } = mk({ expireFails: true });
  const r = await D.runDeletion({ userId: UID, deps });
  ok(r.status === 502 && r.body.stage === 'billing_cancel' && !log.some(x => x[0] === 'cancel' || x[0] === 'delete'), 'A7 a checkout that cannot be expired stops the deletion too');
}
{
  const { log, deps } = mk({ customersThrow: true });
  const r = await D.runDeletion({ userId: UID, deps });
  ok(r.status === 502 && r.body.stage === 'billing_lookup' && r.body.billing_changed === false && !wrote(log), 'A7 a failed customer lookup stops before Stripe (billing unchanged)');
}
{
  const { log, deps } = mk({ deleteFails: true });
  const r = await D.runDeletion({ userId: UID, deps });
  ok(r.status === 500 && r.body.stage === 'delete' && r.body.billing_changed === true && log.some(x => x[0] === 'prepare'), 'A8 a failed user delete answers 500 with billing_changed and the counts');
  const again = mk({ subs: [{ id: 'sub_a', status: 'canceled' }], checkouts: [] });
  const r2 = await D.runDeletion({ userId: UID, deps: again.deps });
  ok(r2.status === 200 && r2.body.subscriptions_cancelled === 0, 'A8 the retry is safe: nothing is cancelled twice (the grant\'s subscription is seen, already cancelled), and the delete completes');
}
{
  const { log, deps } = mk({ customers: [], grants: [], search: [] });
  const r = await D.runDeletion({ userId: UID, deps });
  // Re-pinned (re-check r3): a free account is also checked against the two account-wide recent lists.
  ok(r.status === 200 && log.map(x => x[0]).join('>') === 'mode>customers>attempts>search>recentSubs>recentCheckouts>grants>prepare>delete', 'A9 a free account (no Stripe customer, attempt, subscription or grant) goes straight to prepare and delete');
  const p = mk({ prepareFails: true });
  const rp = await D.runDeletion({ userId: UID, deps: p.deps });
  ok(rp.status === 500 && rp.body.stage === 'prepare' && rp.body.billing_changed === true && !p.log.some(x => x[0] === 'delete'), 'A9 a failed prepare never deletes the user (and reports the billing already changed)');
}
// Re-pinned 2026-12-14 (review R2 N3): an allow-list of cancellable states became the two terminal states.
ok(D.TERMINAL_STATUSES.join() === 'canceled,incomplete_expired' && D.CANCELLABLE === undefined && D.REFUND_POLICY === 'none' && D.FRESH_CODE_MAX_AGE_S === 300,
  'A10 the terminal subscription states, the 5-minute window and the no-refund policy (owner ruling 2026-12-22) are pinned');

// ─── Review R2 (dd05ad9) notes N1–N4: each of these fails on dd05ad9 ─────────
const LIVE_NO_GRANT = { checkouts: [], subs: [{ id: 'sub_m', status: 'active' }], grants: [] };
{
  // N1: a live charging subscription on a customer stripe_customers never mapped, before its grant exists. dd05ad9
  // answered 200 and deleted the user with sub_r1 still charging.
  const { log, deps } = mk({ ...LIVE_NO_GRANT, search: [{ id: 'sub_m', status: 'active' }, { id: 'sub_r1', status: 'active' }] });
  const r = await D.runDeletion({ userId: UID, deps });
  ok(r.status === 409 && r.body.stage === 'billing_unmatched' && r.body.billing_changed === false && !wrote(log) && log.some(x => x[0] === 'search' && x[1] === UID),
    'A17 N1: a subscription Stripe finds by the user\'s id that is not on a mapped customer (and has no grant yet) refuses, changing nothing');
  for (const st of ['past_due', 'unpaid', 'trialing', 'incomplete', 'paused', 'a_status_stripe_adds_later']) {
    const m = mk({ ...LIVE_NO_GRANT, search: [{ id: 'sub_r1', status: st }] });
    const rs = await D.runDeletion({ userId: UID, deps: m.deps });
    ok(rs.status === 409 && rs.body.stage === 'billing_unmatched' && !wrote(m.log), 'A17 N1: an unmapped subscription in "' + st + '" refuses too');
  }
  const t = mk({ ...LIVE_NO_GRANT, search: [{ id: 'sub_r1', status: 'canceled' }, { id: 'sub_r2', status: 'incomplete_expired' }, { id: 'sub_m', status: 'active' }] });
  const rt = await D.runDeletion({ userId: UID, deps: t.deps });
  ok(rt.status === 200 && rt.body.subscriptions_cancelled === 1 && t.log.filter(x => x[0] === 'cancel').map(x => x[1]).join() === 'sub_m',
    'A17 N1: an ended subscription found by search, or one already listed for a mapped customer, does not refuse; only listed ones are cancelled');
  const e = mk({ ...LIVE_NO_GRANT, searchThrows: true });
  const re = await D.runDeletion({ userId: UID, deps: e.deps });
  ok(re.status === 502 && re.body.stage === 'billing_lookup' && !wrote(e.log), 'A17 N1: a Stripe search error refuses (502 billing_lookup), changing nothing');
  const f = mk({ ...LIVE_NO_GRANT, customers: [], search: [{ id: 'sub_r1', status: 'active' }] });
  const rf = await D.runDeletion({ userId: UID, deps: f.deps });
  ok(rf.status === 409 && rf.body.stage === 'billing_unmatched' && !wrote(f.log), 'A17 N1: with no mapped customer at all, a charging subscription Stripe holds for the user still refuses');
}
ok(D.subscriptionSearchQuery(UID) === "metadata['dealfit_user_id']:'" + UID + "'"
  && ["x' OR status:'active", '', null, UID + ' ', 'not-a-uuid'].every(v => { try { D.subscriptionSearchQuery(v); return false; } catch { return true; } }),
  'A18 N1: the search query is checkout\'s own stamp (metadata dealfit_user_id) and only ever carries a UUID');
{
  // N1 without the search lag: an open attempt's session, read directly.
  const att = [{ state: 'open', stripe_session_id: 'cs_att', livemode: true, created_at: '2026-12-14T00:00:00Z' }];
  const paid = mk({ ...LIVE_NO_GRANT, search: [], attempts: att, session: { id: 'cs_att', status: 'complete', subscription: 'sub_unmapped' } });
  const rp = await D.runDeletion({ userId: UID, deps: paid.deps });
  ok(rp.status === 409 && rp.body.stage === 'billing_unmatched' && !wrote(paid.log) && paid.log.some(x => x[0] === 'session' && x[1] === 'cs_att'),
    'A19 N1: an open attempt whose session was PAID onto a subscription this run cannot see refuses (no search lag: the session is read directly)');
  const covered = mk({ ...LIVE_NO_GRANT, search: [], attempts: att, session: { id: 'cs_att', status: 'complete', subscription: 'sub_m' } });
  const rc = await D.runDeletion({ userId: UID, deps: covered.deps });
  ok(rc.status === 200 && rc.body.subscriptions_cancelled === 1, 'A19 a paid session whose subscription is listed for a mapped customer is cancelled with it (webhook not landed yet)');
  const open = mk({ ...LIVE_NO_GRANT, search: [], attempts: att, session: { id: 'cs_att', status: 'open', subscription: null } });
  const ro = await D.runDeletion({ userId: UID, deps: open.deps });
  ok(ro.status === 200 && ro.body.checkouts_expired === 1 && open.log.some(x => x[0] === 'expire' && x[1] === 'cs_att'),
    'A19 an open attempt\'s session that is still payable is expired with the others, even when its customer is not mapped');
  const both = mk({ ...LIVE_NO_GRANT, checkouts: ['cs_att'], search: [], attempts: att, session: { id: 'cs_att', status: 'open', subscription: null } });
  const rb2 = await D.runDeletion({ userId: UID, deps: both.deps });
  ok(rb2.status === 200 && rb2.body.checkouts_expired === 1, 'A19 a session both listed and attempted is expired once');
  const odd = mk({ ...LIVE_NO_GRANT, search: [], attempts: [{ state: 'open', stripe_session_id: null, livemode: true }] });
  const rodd = await D.runDeletion({ userId: UID, deps: odd.deps });
  ok(rodd.status === 409 && rodd.body.stage === 'billing_unmatched' && !wrote(odd.log), 'A19 an open attempt with no session id refuses (cannot be checked)');
  const st = mk({ ...LIVE_NO_GRANT, search: [], attempts: att, session: { id: 'cs_att', status: 'something_else', subscription: null } });
  const rst = await D.runDeletion({ userId: UID, deps: st.deps });
  ok(rst.status === 409 && !wrote(st.log), 'A19 a session in an unknown state refuses');
  const se = mk({ ...LIVE_NO_GRANT, search: [], attempts: att, sessionThrows: true });
  const rse = await D.runDeletion({ userId: UID, deps: se.deps });
  ok(rse.status === 502 && rse.body.stage === 'billing_lookup' && !wrote(se.log), 'A19 a session read error refuses (502 billing_lookup)');
  const at = mk({ ...LIVE_NO_GRANT, attemptsThrow: true });
  const rat = await D.runDeletion({ userId: UID, deps: at.deps });
  ok(rat.status === 502 && rat.body.stage === 'billing_lookup' && !wrote(at.log) && !at.log.some(x => x[0] === 'openCheckouts'), 'A19 a checkout_attempts read error refuses before any Stripe call');
}
{
  // N2: a checkout being created right now (begin_checkout_attempt claimed, session not open yet).
  const NOW_MS = Date.parse('2026-12-14T12:00:00Z');
  const creating = (ageS, livemode = true) => [{ state: 'creating', stripe_session_id: null, livemode, created_at: new Date(NOW_MS - ageS * 1000).toISOString() }];
  const c1 = mk({ ...LIVE_NO_GRANT, attempts: creating(30) });
  const r1 = await D.runDeletion({ userId: UID, deps: c1.deps, nowMs: NOW_MS });
  ok(r1.status === 409 && r1.body.stage === 'checkout_in_progress' && r1.body.billing_changed === false && !wrote(c1.log) && !c1.log.some(x => x[0] === 'openCheckouts' || x[0] === 'search'),
    'A20 N2: a checkout created 30 s ago (still "creating") refuses before any Stripe call: its session could open after the read');
  const c2 = mk({ ...LIVE_NO_GRANT, search: [], attempts: creating(599) });
  ok((await D.runDeletion({ userId: UID, deps: c2.deps, nowMs: NOW_MS })).body.stage === 'checkout_in_progress', 'A20 N2: up to 10 minutes old it still refuses');
  const c2b = mk({ ...LIVE_NO_GRANT, search: [], attempts: creating(600) });
  ok((await D.runDeletion({ userId: UID, deps: c2b.deps, nowMs: NOW_MS })).body.stage === 'checkout_in_progress', 'A20 r3 R3-3: at exactly 10 minutes it still refuses, as begin_checkout_attempt still says busy');
  const c3 = mk({ ...LIVE_NO_GRANT, search: [], attempts: creating(601) });
  ok((await D.runDeletion({ userId: UID, deps: c3.deps, nowMs: NOW_MS })).status === 200, 'A20 N2: after 10 minutes it is abandoned (as begin_checkout_attempt treats it) and does not block');
  const c4 = mk({ ...LIVE_NO_GRANT, search: [], attempts: [{ state: 'creating', livemode: true, created_at: 'not a time' }] });
  ok((await D.runDeletion({ userId: UID, deps: c4.deps, nowMs: NOW_MS })).body.stage === 'checkout_in_progress', 'A20 N2: an unreadable creation time refuses');
  const c5 = mk({ ...LIVE_NO_GRANT, search: [], attempts: creating(30, false) });
  ok((await D.runDeletion({ userId: UID, deps: c5.deps, nowMs: NOW_MS })).status === 200, 'A20 in live mode a TEST checkout attempt (it can never charge) does not block');
  const c6 = mk({ mode: 'test', customers: [], grants: [], search: [], attempts: [{ state: 'open', stripe_session_id: 'cs_L', livemode: true, created_at: '2026-12-14T00:00:00Z' }] });
  const r6 = await D.runDeletion({ userId: UID, deps: c6.deps, nowMs: NOW_MS });
  ok(r6.status === 409 && r6.body.stage === 'billing_mode_mismatch' && !wrote(c6.log) && !c6.log.some(x => x[0] === 'session'),
    'A20 a LIVE checkout attempt while the mode reads "test" refuses (the test key cannot see it)');
  const c7 = mk({ ...LIVE_NO_GRANT, attempts: [{ state: 'completed', livemode: true }] });
  ok((await D.runDeletion({ userId: UID, deps: c7.deps, nowMs: NOW_MS })).body.stage === 'billing_lookup', 'A20 an attempt row in any other state than creating / open (not what was asked for) refuses');
}
{
  // N3: everything but the two terminal states is cancelled, including a status Stripe adds later.
  const { log, deps } = mk({ checkouts: [], grants: [], search: [], subs: [{ id: 's1', status: 'paused' }, { id: 's2', status: 'incomplete' }, { id: 's3', status: 'a_status_stripe_adds_later' },
    { id: 's4', status: 'canceled' }, { id: 's5', status: 'incomplete_expired' }, { id: 's6', status: 'unpaid' }] });
  const r = await D.runDeletion({ userId: UID, deps });
  ok(r.status === 200 && log.filter(x => x[0] === 'cancel').map(x => x[1]).join() === 's1,s2,s3,s6' && D.isCancellable(undefined) === true,
    'A21 N3: every subscription not canceled / incomplete_expired is cancelled, a status Stripe adds later included');
}
{
  // N4: every page, and a refusal past the cap.
  const pages = (n, kind) => async (cursor) => {
    const i = cursor ? Number(String(cursor).replace(/\D/g, '')) : 0;
    const data = [{ id: (kind === 'search' ? 'r' : 'o') + (i + 1) }];
    return kind === 'search' ? { object: 'search_result', data, has_more: i + 1 < n, next_page: i + 1 < n ? 'pg' + (i + 1) : null }
      : { object: 'list', data, has_more: i + 1 < n };
  };
  const seenCursors = [];
  const listAll = await D.collectPages(async (c) => { seenCursors.push(c); return pages(3, 'list')(c); });
  ok(listAll.map(x => x.id).join() === 'o1,o2,o3' && seenCursors.join() === ',o1,o2', 'A22 N4: a list is read to the end, each page after the last id (starting_after)');
  const srch = []; const searchAll = await D.collectPages(async (c) => { srch.push(c); return pages(3, 'search')(c); });
  ok(searchAll.map(x => x.id).join() === 'r1,r2,r3' && srch.join() === ',pg1,pg2', 'A22 N4: a search is read to the end through next_page');
  let tooMany = null; try { await D.collectPages(pages(11, 'list')); } catch (e) { tooMany = e; }
  ok(tooMany && tooMany.code === 'billing_too_many' && (await D.collectPages(pages(10, 'list'))).length === 10, 'A22 N4: ten pages (1,000 objects) are read; an eleventh refuses');
  let bad = 0; for (const p of [null, { data: null, has_more: false }, { data: [], has_more: 'no' }, { object: 'search_result', data: [{ id: 'x' }], has_more: true, next_page: null }, { object: 'list', data: [], has_more: true }]) {
    try { await D.collectPages(async () => p); } catch (e) { if (e.code !== 'billing_too_many') bad++; }
  }
  ok(bad === 5, 'A22 N4: a malformed page, or a "more" with no cursor, throws (the deletion refuses)');
  const { log, deps } = mk({ subsThrow: Object.assign(new Error('stripe_too_many'), { code: 'billing_too_many' }) });
  const r = await D.runDeletion({ userId: UID, deps });
  ok(r.status === 409 && r.body.stage === 'billing_too_many' && r.body.billing_changed === false && !wrote(log), 'A22 N4: past the page cap the deletion refuses (409 billing_too_many), changing nothing');
}
// ─── Independent re-check r3 (R3-1, R3-2, R3-3) ────────────────────────────────
{
  // R3-1: the key must be of the payment mode (a key of the other mode sees nothing, and its search answers empty).
  ok(['sk_live_x1', 'rk_live_x1'].every(k => D.stripeKeyMode(k) === 'live') && ['sk_test_x1', 'rk_test_x1'].every(k => D.stripeKeyMode(k) === 'test')
    && ['pk_live_x1', 'sk_live_', 'SK_LIVE_x1', 'sk_x1', 'whsec_x1', '', ' sk_live_x1', null, undefined, 42].every(k => D.stripeKeyMode(k) === null),
    'A23 R3-1 stripeKeyMode: sk_/rk_ then live_/test_ (Stripe\'s documented prefixes); anything else is unknown');
  for (const [over, label] of [[{ mode: 'live', keyMode: 'test' }, 'a test key while the mode is live'], [{ mode: 'test', keyMode: 'live', customers: [], grants: [] }, 'a live key while the mode is test'],
    [{ keyMode: null }, 'an unrecognised key'], [{ keyModeThrows: true }, 'the key check throws']]) {
    const { log, deps } = mk(over);
    const r = await D.runDeletion({ userId: UID, deps });
    ok(r.status === 500 && r.body.stage === 'billing_key_mode' && r.body.billing_changed === false && log.map(x => x[0]).join() === 'mode' && !/sk_|rk_/.test(JSON.stringify(r.body)),
      'A23 R3-1: ' + label + ' refuses (500 billing_key_mode) after the mode read and before any other read; the answer carries no key');
  }
}
{
  // R3-1: subscriptions created in the last hour, on any customer, are read with a list (no search lag).
  const NOW_MS = Date.parse('2026-12-14T12:00:00Z');
  const base = { ...LIVE_NO_GRANT, search: [] };
  const a = mk({ ...base, recent: [{ id: 'sub_new', status: 'active', user: UID }] });
  const ra = await D.runDeletion({ userId: UID, deps: a.deps, nowMs: NOW_MS });
  ok(ra.status === 409 && ra.body.stage === 'billing_unmatched' && !wrote(a.log), 'A24 R3-1: the user\'s subscription created in the last hour on an unmapped customer refuses, though search has not indexed it');
  ok(a.log.find(x => x[0] === 'recentSubs')[1] === NOW_MS / 1000 - 3600 && D.RECENT_SUBSCRIPTION_WINDOW_S === 3600, 'A24 R3-1: the window is the last hour (created ≥ now − 3600 s)');
  const missed = [];
  for (const st of ['incomplete', 'past_due', 'unpaid', 'paused', 'trialing', 'a_status_stripe_adds_later']) {
    const m = mk({ ...base, recent: [{ id: 'sub_new', status: st, user: UID }] });
    if ((await D.runDeletion({ userId: UID, deps: m.deps, nowMs: NOW_MS })).body.stage !== 'billing_unmatched' || wrote(m.log)) missed.push(st);
  }
  ok(missed.length === 0, 'A24 R3-1: any status that can still charge refuses (incomplete, past_due, unpaid, paused, trialing, a future status)' + (missed.length ? ' — missed ' + missed.join() : ''));
  const t = mk({ ...base, recent: [{ id: 'sub_x', status: 'canceled', user: UID }, { id: 'sub_y', status: 'incomplete_expired', user: UID }] });
  ok((await D.runDeletion({ userId: UID, deps: t.deps, nowMs: NOW_MS })).status === 200, 'A24 R3-1: an ended (canceled / incomplete_expired) recent subscription does not block');
  const o = mk({ ...base, recent: [{ id: 'sub_other', status: 'active', user: '22222222-2222-4222-8222-222222222222' }, { id: 'sub_anon', status: 'active', user: null }] });
  const ro = await D.runDeletion({ userId: UID, deps: o.deps, nowMs: NOW_MS });
  ok(ro.status === 200 && !o.log.some(x => x[0] === 'cancel' && /sub_other|sub_anon/.test(x[1])), 'A24 R3-1: another user\'s (or an unmarked) recent subscription is ignored and never touched');
  const s = mk({ ...base, recent: [{ id: 'sub_m', status: 'active', user: UID }] });
  const rs = await D.runDeletion({ userId: UID, deps: s.deps, nowMs: NOW_MS });
  ok(rs.status === 200 && s.log.filter(x => x[0] === 'cancel').map(x => x[1]).join() === 'sub_m', 'A24 R3-1: the user\'s recent subscription on a mapped customer is cancelled once (the lists decide what is cancelled)');
  let bad = 0;
  for (const rec of [[{ id: '', status: 'active', user: UID }], [{ id: 'x', status: 1, user: UID }], [{ id: 'x', status: 'active', user: 5 }], [null], [{ id: 'x', status: 'active' }]]) {
    const m = mk({ ...base, recent: rec }); const r = await D.runDeletion({ userId: UID, deps: m.deps, nowMs: NOW_MS });
    if (r.status === 502 && r.body.stage === 'billing_lookup' && !wrote(m.log)) bad++;
  }
  for (const over of [{ recent: { id: 'x' } }, { recentCs: 'cs_x' }]) {
    const m = mk({ ...base, ...over }); const r = await D.runDeletion({ userId: UID, deps: m.deps, nowMs: NOW_MS });
    if (r.status === 502 && r.body.stage === 'billing_lookup' && !wrote(m.log)) bad++;
  }
  ok(bad === 7, 'A24 R3-1: a malformed recent-list entry, or an answer that is not a list, refuses (502 billing_lookup), changing nothing');
  const e1 = mk({ ...base, recentThrows: new Error('stripe') });
  const e2 = mk({ ...base, recentThrows: Object.assign(new Error('stripe_too_many'), { code: 'billing_too_many' }) });
  ok((await D.runDeletion({ userId: UID, deps: e1.deps, nowMs: NOW_MS })).body.stage === 'billing_lookup' && (await D.runDeletion({ userId: UID, deps: e2.deps, nowMs: NOW_MS })).body.stage === 'billing_too_many' && !wrote(e1.log) && !wrote(e2.log),
    'A24 R3-1: a recent-list error refuses (502); more than 10 pages refuses (409 billing_too_many)');
}
{
  // R3-2: open Checkout sessions created in the last 24 hours on any customer; the user's are expired with the others.
  const NOW_MS = Date.parse('2026-12-14T12:00:00Z');
  const base = { ...LIVE_NO_GRANT, search: [], checkouts: ['cs_mapped'] };
  const a = mk({ ...base, recentCs: [{ id: 'cs_unmapped', user: UID }, { id: 'cs_mapped', user: UID }, { id: 'cs_other', user: '22222222-2222-4222-8222-222222222222' }, { id: 'cs_none', user: null }] });
  const ra = await D.runDeletion({ userId: UID, deps: a.deps, nowMs: NOW_MS });
  ok(ra.status === 200 && a.log.filter(x => x[0] === 'expire').map(x => x[1]).join() === 'cs_mapped,cs_unmapped' && ra.body.checkouts_expired === 2,
    'A25 R3-2: the user\'s payable session on an unmapped customer is expired too (each session once); another user\'s or an unmarked one is never touched');
  ok(a.log.find(x => x[0] === 'recentCheckouts')[1] === NOW_MS / 1000 - 86400 && D.OPEN_CHECKOUT_WINDOW_S === 86400, 'A25 R3-2: the window is Stripe\'s default session lifetime, 24 hours (checkout sets no expiry)');
  let bad = 0;
  for (const rec of [[{ id: '', user: UID }], [{ id: 'cs', user: 3 }], [null], [{ id: 'cs' }]]) {
    const m = mk({ ...base, recentCs: rec }); const r = await D.runDeletion({ userId: UID, deps: m.deps, nowMs: NOW_MS });
    if (r.status === 502 && r.body.stage === 'billing_lookup' && !wrote(m.log)) bad++;
  }
  const e = mk({ ...base, recentCsThrows: new Error('stripe') });
  ok(bad === 4 && (await D.runDeletion({ userId: UID, deps: e.deps, nowMs: NOW_MS })).body.stage === 'billing_lookup' && !wrote(e.log),
    'A25 R3-2: a malformed entry or a list error refuses (502 billing_lookup), changing nothing');
  const f = mk({ ...base, recentCs: [{ id: 'cs_unmapped', user: UID }], expireFails: true });
  const rf = await D.runDeletion({ userId: UID, deps: f.deps, nowMs: NOW_MS });
  ok(rf.status === 502 && rf.body.stage === 'billing_cancel' && !f.log.some(x => x[0] === 'prepare' || x[0] === 'delete'), 'A25 R3-2: if Stripe will not expire it, the account is kept (502 billing_cancel)');
}
{
  // R3-1: a grant the webhook recorded as ENDED while Stripe's status is not terminal can still charge.
  const NOW_MS = Date.parse('2026-12-14T12:00:00Z');
  const base = { ...LIVE_NO_GRANT, search: [] };
  ok(['incomplete', 'unpaid', 'paused', 'trialing', null, undefined].every(ps => D.grantMayCharge({ status: 'ended', provider_status: ps }))
    && ['canceled', 'incomplete_expired'].every(ps => !D.grantMayCharge({ status: 'ended', provider_status: ps }))
    && D.grantMayCharge({ status: 'active' }) && D.grantMayCharge({ status: 'grace' }) && !D.grantMayCharge({ status: 'revoked' }) && !D.grantMayCharge(null),
    'A26 R3-1 grantMayCharge: active, grace, or ended with a non-terminal (or unknown) Stripe status');
  for (const ps of ['incomplete', 'unpaid']) {
    const m = mk({ ...base, grants: [{ stripe_subscription_id: 'sub_hidden', livemode: true, status: 'ended', provider_status: ps }] });
    const r = await D.runDeletion({ userId: UID, deps: m.deps, nowMs: NOW_MS });
    ok(r.status === 409 && r.body.stage === 'billing_unmatched' && !wrote(m.log), 'A26 R3-1: an ENDED (' + ps + ') grant whose subscription is not on a mapped customer refuses (re-check r3 N1-5: the webhook landed and closed the attempt)');
  }
  const t = mk({ ...base, grants: [{ stripe_subscription_id: 'sub_old1', livemode: true, status: 'ended', provider_status: 'canceled' }, { stripe_subscription_id: 'sub_old2', livemode: true, status: 'ended', provider_status: 'incomplete_expired' }] });
  ok((await D.runDeletion({ userId: UID, deps: t.deps, nowMs: NOW_MS })).status === 200, 'A26 R3-1: ended grants that Stripe ended for good (canceled / incomplete_expired) do not block');
  const s = mk({ ...base, grants: [{ stripe_subscription_id: 'sub_m', livemode: true, status: 'ended', provider_status: 'incomplete' }] });
  const rs = await D.runDeletion({ userId: UID, deps: s.deps, nowMs: NOW_MS });
  ok(rs.status === 200 && s.log.filter(x => x[0] === 'cancel').map(x => x[1]).join() === 'sub_m', 'A26 R3-1: an ended (incomplete) grant on a mapped customer is cancelled through the list and the account deleted');
  const tm = mk({ mode: 'test', customers: [], search: [], grants: [{ stripe_subscription_id: 'sub_L', livemode: true, status: 'ended', provider_status: 'incomplete' }] });
  const rtm = await D.runDeletion({ userId: UID, deps: tm.deps, nowMs: NOW_MS });
  ok(rtm.status === 409 && rtm.body.stage === 'billing_mode_mismatch' && !wrote(tm.log), 'A26 R3-1 (re-check r3 T3): in test mode a LIVE ended (incomplete) grant refuses: the test key cannot see that subscription');
  const tm2 = mk({ mode: 'test', customers: [], search: [], grants: [{ stripe_subscription_id: 'sub_L', livemode: true, status: 'ended', provider_status: 'canceled' }] });
  ok((await D.runDeletion({ userId: UID, deps: tm2.deps, nowMs: NOW_MS })).status === 200, 'A26 R3-1: in test mode a live grant Stripe ended for good does not block');
}

// ─── §B the Deno entry ───────────────────────────────────────────────────────
console.log('— §B index.ts wiring —');
const ix = src('supabase/functions/delete-account/index.ts');
const ixCode = ix.split('\n').map(l => l.replace(/(^|\s)\/\/.*$/, '')).join('\n');
ok(/from '\.\/deletion\.mjs'/.test(ix) && /deletionEnabled\(Deno\.env\.toObject\(\)\)/.test(ix) && ix.indexOf('deletionEnabled(') < ix.indexOf('auth.getUser()'),
  'B1 the enable switch is checked before anything else is read');
ok(ix.indexOf('checkRequest(') < ix.indexOf("SUPABASE_SERVICE_ROLE_KEY") && ix.indexOf('checkRequest(') < ix.indexOf('new Stripe('), 'B2 caller, fresh code and intent are checked before the service role or Stripe is touched');
ok(/service\.auth\.admin\.deleteUser\(uid\)/.test(ix) && /service\.rpc\('prepare_account_deletion', \{ p_user: uid \}\)/.test(ix), 'B3 the user is deleted through the Admin API after prepare_account_deletion');
ok(/stripe\.subscriptions\.cancel\(id, \{ prorate: false, invoice_now: false \}\)/.test(ix) && /stripe\.checkout\.sessions\.expire\(id\)/.test(ix) && /status: 'open'/.test(ix),
  'B4 Stripe: open checkouts are expired, subscriptions cancelled now with no proration or final invoice');
ok(!/console\.(log|info|warn|error)/.test(ix) && !/\.email\b/.test(ix) && !/\.(insert|update|upsert|delete)\(/.test(ixCode.replace(/admin\.deleteUser/g, '')),
  'B5 nothing is logged, no email is read, and no table is written directly (the cascade does it)');
ok(/loadConfig\(Deno\.env\.toObject\(\)\)/.test(ix) && /'npm:stripe@22\.5\.0'/.test(ix) && src('supabase/functions/portal/index.ts').includes("'npm:stripe@22.5.0'"), 'B6 the same pinned Stripe SDK and config loader as the deployed functions');
ok(/global: \{ headers: \{ Authorization: authHeader \} \}/.test(ix) && /SUPABASE_ANON_KEY/.test(ix), 'B7 the caller is resolved with the anon key and the caller\'s own token (as portal does)');
// Review R1 F1: the payment_config answer reaches deletion.mjs whole (error included); no local fallback to "test".
ok(/paymentConfig: async \(\) => await service\.from\('payment_config'\)\.select\('mode'\)\.eq\('id', 1\)\.single\(\),/.test(ixCode)
  && !/\? 'live' : 'test'/.test(ixCode) && !/cfgRow/.test(ixCode) && !/\bmode,\s*\n\s*deps:/.test(ixCode) && /runDeletion\(\{\s*userId,\s*deps: \{/.test(ixCode),
  'B8 F1: the payment_config read is handed to deletion.mjs unchanged (its error included); index.ts has no "test" fallback and passes no mode of its own');
ok(/from\('stripe_customers'\)\.select\('stripe_customer_id, mode'\)\.eq\('user_id', uid\);/.test(ixCode)
  && /from\('entitlement_grants'\)\.select\('stripe_subscription_id, livemode, status, provider_status'\)\s*\.eq\('user_id', uid\)\.eq\('source', 'stripe'\)\.in\('status', \['active', 'grace', 'ended'\]\);/.test(ixCode)
  && (ixCode.match(/if \(error\) throw error;/g) || []).length === 5,
  'B9 F1: customers are read in BOTH modes and every Stripe grant that may still mean a charge is read (re-pinned for r3 R3-1: ended rows too, with their Stripe status; deletion.mjs keeps the non-terminal ones); every read error throws (refuses) (re-pinned for R2: five reads)');
// Review R2 N1 / N2 / N4 wiring.
ok(/stripe\.subscriptions\.search\(\s*\{ query: subscriptionSearchQuery\(uid\), limit: STRIPE_PAGE_LIMIT, \.\.\.\(page \? \{ page \} : \{\}\) \}\)/.test(ixCode)
  && /searchSubscriptions: async \(uid: string\) =>\s*\(await collectPages\(/.test(ixCode),
  'B10 N1: Stripe is searched for the user\'s subscriptions by checkout\'s own metadata stamp, every page');
ok(/from\('checkout_attempts'\)\.select\('state, stripe_session_id, livemode, created_at'\)\s*\.eq\('user_id', uid\)\.in\('state', \['creating', 'open'\]\);/.test(ixCode)
  && /retrieveCheckout: async \(id: string\) => \{\s*const s = await stripe\.checkout\.sessions\.retrieve\(id\);/.test(ixCode),
  'B10 N1/N2: the creating / open checkout attempts are read, and an open attempt\'s session is read directly');
// Re-pinned (re-check r3): four lists now — the mapped customers' sessions and subscriptions, and the two account-wide
// recent lists (R3-1, R3-2) — each through collectPages with starting_after.
// Re-pinned 2026-12-22 (review round 3, B3): a fifth paged list, the customer's pending invoice items.
ok((ixCode.match(/collectPages\(\(after\?: string\) => stripe\.(checkout\.sessions|subscriptions|invoiceItems)\.list\(/g) || []).length === 5
  && (ixCode.match(/limit: STRIPE_PAGE_LIMIT, \.\.\.\(after \? \{ starting_after: after \} : \{\}\)/g) || []).length === 5
  && !/limit: 100\b/.test(ixCode) && !/\.list\([^)]*\)\)\.data/.test(ixCode),
  'B10 N4: every Stripe list is read page by page (starting_after) through collectPages; no single-page read remains');
ok(/clearPendingInvoiceItems: async \(customer: string\) => \{/.test(ixCode) && /stripe\.invoiceItems\.del\(/.test(ixCode) && /userGone: async \(uid: string\) => \{\s+const \{ data, error \} = await service\.auth\.admin\.getUserById\(uid\);\s+if \(data\?\.user\) return false;\s+return !!error && \(error as \{ status\?: number \}\)\.status === 404;/.test(ixCode)
     && /from 'npm:@supabase\/supabase-js@2\.117\.2'/.test(ixCode), 'A6f the function supplies both steps, treats only a 404 as "gone", and names one exact Supabase library version (review A1)');
// Re-check r3 R3-1 / R3-2 wiring.
ok(/stripeKeyMode: \(\) => stripeKeyMode\(cfg\.stripeSecretKey\),/.test(ixCode) && (ixCode.match(/stripeSecretKey/g) || []).length === 2
  && !/console\./.test(ixCode),
  'B11 R3-1: only the key\'s mode reaches deletion.mjs (stripeKeyMode of the configured key); the key is used nowhere else and never logged');
ok(/recentSubscriptions: async \(since: number\) =>\s*\(await collectPages\(\(after\?: string\) => stripe\.subscriptions\.list\(\s*\{ status: 'all', created: \{ gte: since \}, limit: STRIPE_PAGE_LIMIT,/.test(ixCode)
  && /\(\{ id: s\.id, status: s\.status, user: s\.metadata\?\.dealfit_user_id \?\? null \}\)/.test(ixCode),
  'B11 R3-1: the recent subscriptions are listed account-wide (no customer filter), all statuses, created ≥ since, every page; each carries its metadata.dealfit_user_id');
ok(/recentOpenCheckouts: async \(since: number\) =>\s*\(await collectPages\(\(after\?: string\) => stripe\.checkout\.sessions\.list\(\s*\{ status: 'open', created: \{ gte: since \}, limit: STRIPE_PAGE_LIMIT,/.test(ixCode)
  && /\(\{ id: s\.id, user: s\.client_reference_id \?\? null \}\)/.test(ixCode),
  'B11 R3-2: the recent open Checkout sessions are listed account-wide, created ≥ since, every page; each carries its client_reference_id');

// ─── §C migrations 0025 (deletion support) and 0018 (campaign-slot fix) ───────
// Re-pinned 2026-12-14 (review R1): the production campaign-slot fix is split out of the deletion migration into its own
// self-contained migration, so it can be considered and applied on its own.
// RE-PINNED 2026-12-22 (native work merged onto release 3.5.6; the numbers are settled): deletion support is renumbered
// 0018 → 0025, the next number after main's highest (0024), with its SQL unchanged. This branch's 0019 campaign-slot fix is
// dropped: main already ships the same two statements as 0018_campaign_slot_grant_fk.sql (in one transaction; its own pins
// are tests/compslotfk), so C2 and C4 now read main's file. C5's base moves from release 3.3.0 to release 3.5.6 for the
// same reason: against 3.3.0, supabase/ now also holds main's 0017–0024 work, which other suites pin.
console.log('— §C migrations 0025 (unapplied) + 0018 (main\'s campaign-slot fix) —');
const migs = readdirSync(join(root, 'supabase/migrations')).filter(f => f.endsWith('.sql')).sort();
// RE-PINNED 2026-12-22 (a631bfd merged in): 0026 and 0027 (a revoked plan stays revoked; hidden-address sharing is Pro) now follow 0025.
// Neither names prepare_account_deletion or the campaign slots (their own pins: tests/revokesticks), so C2 to C4 are unchanged.
// RE-PINNED 2026-12-22 (DF-OWNER-01 on the main line): 0029, the owner-only preview, now follows 0028. It names neither prepare_account_deletion
// nor the campaign slots, and its three tables reference accounts ON DELETE CASCADE, so deleting an account is not blocked by it.
ok(migs.slice(-5).join() === '0025_account_deletion.sql,0026_revoke_sticks.sql,0027_share_hidden_pro.sql,0028_deleted_user_events.sql,0029_owner_customer_preview.sql'
  && !/prepare_account_deletion|campaign_slot/.test(src('supabase/migrations/0029_owner_customer_preview.sql')) && (src('supabase/migrations/0029_owner_customer_preview.sql').match(/references (auth\.users\(id\)|public\.owner_principals\(user_id\)) on delete cascade/g) || []).length === 3 && migs.filter(f => /account_deletion|campaign_slot_grant_fk/.test(f)).join() === '0018_campaign_slot_grant_fk.sql,0025_account_deletion.sql',
  'C1 0025 is followed only by 0026, 0027, 0028 and 0029 (whose account references all cascade), and there is exactly one deletion-support migration and one campaign-slot fix (main\'s 0018)');
const sqlCode = (f) => src('supabase/migrations/' + f).replace(/--[^\n]*/g, '');
const stmts = (c) => (c.match(/^\s*(delete from|update|insert into|alter table|drop|truncate|create table|create or replace function|create function|grant|revoke)\s+[\w.]+/gim) || []).map(s => s.trim().replace(/\s+/g, ' '));
const m18code = sqlCode('0025_account_deletion.sql'), m19code = sqlCode('0018_campaign_slot_grant_fk.sql');   // names kept from the branch: m18code = deletion support, m19code = the slot fix
ok(/alter table public\.campaign_slots drop constraint if exists campaign_slots_grant_fk;/.test(m19code)
  && /add constraint campaign_slots_grant_fk\s+foreign key \(grant_id\) references public\.entitlement_grants\(id\) on delete set null;/.test(m19code),
  'C2 0018: the campaign-slot pointer is cleared (ON DELETE SET NULL) instead of blocking the delete');
ok(JSON.stringify(stmts(m19code)) === JSON.stringify(['alter table public.campaign_slots', 'alter table public.campaign_slots'])
  && !/comp_redeem_failures|prepare_account_deletion|account_event|0016|0017|auth\./.test(m19code),
  'C2 0018 is self-contained: only that one constraint, nothing from 0015–0017, deletion support or the CRM migrations (applies on its own after 0008)');
ok(/create or replace function public\.prepare_account_deletion\(p_user uuid\)\s+returns jsonb language plpgsql security definer\s+set search_path = ''/.test(m18code)
  && /revoke all on function public\.prepare_account_deletion\(uuid\) from public, anon, authenticated, service_role;\s*grant execute on function public\.prepare_account_deletion\(uuid\) to service_role;/.test(m18code),
  'C3 0025: prepare_account_deletion is security definer with an empty search_path, executable by service_role only');
ok(/delete from public\.comp_redeem_failures where user_id = p_user;/.test(m18code)
  && JSON.stringify(stmts(m18code)) === JSON.stringify(['create or replace function public.prepare_account_deletion', 'delete from public.comp_redeem_failures', 'revoke all', 'grant execute'])
  && !/alter table|campaign_slots_grant_fk/.test(m18code),
  'C4 0025 only adds that function, which deletes only the user\'s throttle rows (no table or constraint is altered)');
ok(!/state\s*=/.test(m18code + m19code) && !/auth\.users/.test(m18code + m19code), 'C4 slot states are never changed and auth.users is never touched by SQL (the Admin API deletes the user)');
let haveBase = false; try { execFileSync('git', ['-C', root, 'cat-file', '-e', '21c8325^{commit}'], { stdio: 'ignore' }); haveBase = true; } catch {}
if (haveBase) {
  const changed = execFileSync('git', ['-C', root, 'diff', '--name-status', '21c8325', '--', 'supabase'], { encoding: 'utf8' }).split('\n').filter(Boolean);
  const untracked = execFileSync('git', ['-C', root, 'ls-files', '--others', '--exclude-standard', '--', 'supabase'], { encoding: 'utf8' }).split('\n').filter(Boolean).map(f => 'A\t' + f);
  const all = changed.concat(untracked);
  // Re-pinned 2026-12-22 (review round 3, A2): the webhook's comment names migration 0028 (it said 0019). That one word is the
  // only difference from the base; tests/webhookdeleted and the byte guards pin the rest of the file.
  const hookNow = src('supabase/functions/stripe-webhook/index.ts'), hookBase = execFileSync('git', ['-C', root, 'show', '21c8325:supabase/functions/stripe-webhook/index.ts'], { encoding: 'utf8' }).replace(/\r\n/g, '\n');
  const hookOnlyComment = hookNow.split('migration 0028 lists those events').length === 2 && hookNow.replace('migration 0028 lists those events', () => 'migration 0019 lists those events') === hookBase;
  // Re-pinned 2026-12-22 (DF-OWNER-01): supabase/ may also differ by exactly that re-pin (tests/_owner01_repin.mjs): migration 0029 and its
  // local-only suite as new pinned files, and ONE inserted refusal in each of checkout and portal.
  const showBase = (p) => { try { return execFileSync('git', ['-C', root, 'show', '21c8325:' + p], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).replace(/\r\n/g, '\n'); } catch { return null; } };
  const ownerOk = (l) => { const p = l.slice(2); return /^[AM]\t/.test(l) && owner01Only(p, () => src(p), () => showBase(p)); };
  ok(all.length > 0 && all.every(l => /^A\t(supabase\/migrations\/0025_account_deletion\.sql|supabase\/functions\/delete-account\/(index\.ts|deletion\.mjs))$/.test(l) || (l === 'M\tsupabase/functions/stripe-webhook/index.ts' && hookOnlyComment) || ownerOk(l)),
    'C5 against release 3.5.8 plus the database fixes and the deleted-account events change (21c8325) supabase/ only GAINS the three new files, and the webhook differs by one comment word; every migration and other function is byte-identical (' + all.join(' | ') + ')');
} else ok(true, 'C5 skipped: 21c8325 not in this clone');

// ─── §D the client flow ──────────────────────────────────────────────────────
// The public deletion page (Google Play requires one). Pinned whole: a changed word is a reviewed change.
ok(createHash('sha256').update(src('docs/delete-account.html'), 'utf8').digest('hex') === '22c136842f725167da03db708e898949279107fe4158ffe7c9e5ba2838ced190', 'D0 docs/delete-account.html is the reviewed page, byte for byte');
{ const pg = src('docs/delete-account.html');
  ok(/<a href="\.\/\?delete=1">Open DealFit to delete my account<\/a>/.test(pg) && /Delete account permanently/.test(pg) && /support@clearpathcapfunding\.com/.test(pg) && /href="privacy\.html"/.test(pg) && /href="terms\.html"/.test(pg)
     && !/<script|<form|<input/i.test(pg) && /a record that the account was deleted, with no name or email address/.test(pg) && /an opt-out you gave Clear Path Capital separately/.test(pg),
    'D0b the page links into the app\'s own deletion flow, gives the email fallback, runs no script and collects nothing, and names what is kept'); }
console.log('— §D client flow —');
const AD = await import('../docs/src/js/accountDeletion.js');
// RE-PINNED at the switch-on (owner, 2026-12-22: "switch deletion on when its appropriate"; Clear Path's receiver reported live and the
// privacy text ships in the same release, tests/release342 R6b). The client switch is ON. The server keeps its own switch (the
// function's secret, A1). What "off" does is still proven below by passing false, so a future switch-off needs no new code.
ok(AD.ACCOUNT_DELETION_ENABLED === true && /^export const ACCOUNT_DELETION_ENABLED = true;/m.test(src('docs/src/js/accountDeletion.js')), 'D1 the client switch is ON (since the switch-on release)');
// RE-PINNED 2026-12-22 (owner direction: build account deletion for the store launch; it stays OFF until Clear Path's side is live and
// Aaron says so). The flow is now WIRED but inert: accountDeletion.js is imported only by accountDeletionView.js (the sheet), and that
// only by main.js. While the switch above is false the entry stays hidden, the sheet cannot open and "?delete=1" does nothing (D1c-D1e).
const importers = [...readdirSync(join(root, 'docs/src/js')).filter(f => f.endsWith('.js') && f !== 'accountDeletion.js').map(f => 'docs/src/js/' + f), 'docs/index.html', 'docs/shared.html']
  .filter(f => /accountDeletion\.js/.test(src(f)));
ok(JSON.stringify(importers) === JSON.stringify(['docs/src/js/accountDeletionView.js']), 'D1b only the sheet module imports accountDeletion.js (' + importers.join(', ') + ')');
{ const viewUsers = [...readdirSync(join(root, 'docs/src/js')).filter(f => f.endsWith('.js') && f !== 'accountDeletionView.js').map(f => 'docs/src/js/' + f), 'docs/index.html', 'docs/shared.html'].filter(f => /(from\s+|import\s*\(\s*)['"]\.\/accountDeletionView\.js['"]/.test(src(f)) || /src="[^"]*accountDeletionView\.js/.test(src(f)));   // a static import, a dynamic import() or a script tag (re-check round 4, Y18)
  const html = src('docs/index.html'), view = src('docs/src/js/accountDeletionView.js'), mainJs = src('docs/src/js/main.js');
  ok(JSON.stringify(viewUsers) === JSON.stringify(['docs/src/js/main.js']), 'D1b2 only main.js imports the sheet module (' + viewUsers.join(', ') + ')');
  ok(/<div id="delete-account-row" class="del-entry" hidden>/.test(html) && html.indexOf('id="delete-account-row"') > html.indexOf('<div id="account-row" style="display:none">') && html.indexOf('id="delete-account-row"') < html.indexOf('id="redeem-block"'),
    'D1c the entry ships hidden, inside the signed-in row of the Account sheet');
  ok(/if \(!enabled\) return false;\n  \/\/ The link is read once and then removed from the address/.test(view) && /export function openDeleteAccount\(enabled = ACCOUNT_DELETION_ENABLED\) \{\n  if \(!enabled \|\| !deps \|\| !deps\.signedIn\(\)\) return false;/.test(view),
    'D1d switched off, start-up returns before it shows the entry or reads the link, and the sheet refuses to open');
  const V = await import('../docs/src/js/accountDeletionView.js');
  ok(V.initAccountDeletion({ signedIn: () => true }, false) === false && V.openDeleteAccount(false) === false, 'D1e run for real with the switch passed as off: start-up does nothing and the sheet does not open, even for a signed-in account');
  // RE-WRITTEN 2026-12-22 (independent review round 3, finding B1: the earlier D1f and D1g read the source and passed while the sheet
  // misbehaved). The sheet module now runs for real against a small fake page: what it shows, what can be pressed, and how many
  // requests can be in flight.
  ok(JSON.stringify(V.deletionSheetView('confirm', '')) === JSON.stringify({ confirm: true, code: false, busy: false, done: false, closeOnly: false, message: '' })
     && V.deletionSheetView('code', '', 'deleting').busy === true && V.deletionSheetView('code', '', 'deleting').message === 'Deleting your account…' && V.deletionSheetView('code', 'x', 'deleting').closeOnly === false
     && V.deletionSheetView('confirm', '', 'sending').message === 'Sending your code…' && V.deletionSheetView('error', 'x').closeOnly === true && V.deletionSheetView('error', 'x', 'deleting').closeOnly === false,
    'D1f the sheet shows one step at a time, and while a request runs it says so and offers no Close');
  ok(/afterDeleted: async \(\) => \{ try \{ purgeForeignMarketSlots\(''\); \} catch \(e\) \{ console\.warn\(e\); \} cancelResumeAndPlan\(\); updateAccountUI\(\); location\.reload\(\); \},/.test(mainJs),
    'D1g after a deletion the app takes its own sign-out steps (market slots, pending plan, reload)');
  { const SHEET = 'modal-delete-account', realDoc = globalThis.document, els = {};
    const el = (id) => (els[id] ||= { hidden: false, textContent: '', disabled: false, value: '', dataset: {}, focused: 0, focusedWhileDisabled: 0, focus() { this.focused++; if (this.disabled) this.focusedWhileDisabled++; } });
    globalThis.document = { getElementById: el };
    const tick = () => new Promise(r => setTimeout(r, 0));
    const world = (answer) => { const w = { opened: [], closed: [], log: [], invokes: 0, after: 0, release: null };
      w.supabase = { auth: { signInWithOtp: async () => ({ error: null }), verifyOtp: async () => ({ data: { user: { id: 'u1' } }, error: null }), signOut: async () => ({}) },
        functions: { invoke: () => { w.invokes++; return new Promise(r => { w.release = () => r(answer); }); } } };
      w.deps = { supabase: w.supabase, email: () => 'aaron@example.com', userId: () => 'u1', signedIn: () => true, paidPlan: () => null,
        openModal: (id) => { w.opened.push(id); w.log.push('open:' + id); }, closeModal: (id) => { if (id === SHEET) w.closed.push(id); w.log.push('close:' + id); }   /* w.closed: closes of the deletion sheet itself */, afterDeleted: async () => { w.after++; } };
      return w; };
    try {
      // a deletion that succeeds
      let w = world({ data: { ok: true, checkouts_expired: 0, subscriptions_cancelled: 0, invoice_items_removed: 0 }, error: null });
      V._resetDeletionViewForTests(); for (const k of Object.keys(els)) delete els[k];
      ok(V.initAccountDeletion(w.deps, true) === true && el('delete-account-row').hidden === false && V.openDeleteAccount(true) === true && w.opened.join() === SHEET
         && el('del-step-confirm').hidden === false && el('del-step-code').hidden === true && el('del-step-close').hidden === true && /a•••@example\.com/.test(el('del-code-note').textContent),
        'D1h switched on, the entry shows and the sheet opens on its confirm step');
      // Found in the owner's live test (2026-12-22): the entry sits in the account sheet and both sheets share one layer, so this sheet opened
      // UNDER it and the tap looked dead. The account sheet must close first, every time the sheet opens.
      ok(w.log.join() === 'close:modal-upgrade,open:' + SHEET, 'D1h2 opening the sheet first closes the account sheet it was opened from (one sheet at a time): ' + w.log.join());
      { const w2 = world({ data: { ok: true }, error: null }); const d2 = { ...w2.deps, closeModal: () => { throw new Error('no such sheet'); } };
        V._resetDeletionViewForTests(); V.initAccountDeletion(d2, true);
        ok(V.openDeleteAccount(true) === true && w2.opened.join() === SHEET, 'D1h3 if closing the account sheet fails, the deletion sheet still opens');
        V._resetDeletionViewForTests(); V.initAccountDeletion(w.deps, true); w.opened.length = 0; w.log.length = 0; V.openDeleteAccount(true); }
      await V.deleteAccountSendCode();
      ok(el('del-step-code').hidden === false && el('del-step-confirm').hidden === true && el('del-confirm-btn').disabled === false && !el(SHEET).dataset.required, 'D1i after the code is sent the sheet shows the code step, and nothing is locked');
      ok(el('del-code').focused === 1 && el('del-code').focusedWhileDisabled === 0, 'D1i2 the code field takes the keyboard focus once it is enabled again (re-check round 4)');
      el('del-code').value = '123456';
      const pending = V.deleteAccountConfirm();
      ok(el('del-msg').textContent === 'Deleting your account…' && el('del-confirm-btn').disabled === true && el('del-cancel-2').disabled === true && el('del-code').disabled === true && el(SHEET).dataset.required === 'true',
        'D1j B1 case 1: from the tap on Delete the sheet says it is working, every control is disabled and the sheet is marked required (no backdrop, Back or Escape dismissal)');
      ok(V.closeDeleteAccount() === false && w.closed.length === 0, 'D1k B1 case 2: Cancel during a deletion does nothing');
      await tick(); await tick();
      ok(w.invokes === 1 && V.openDeleteAccount(true) === true && w.opened.length === 1 && (await V.deleteAccountConfirm()) === false && (await V.deleteAccountSendCode()) === false && w.invokes === 1,
        'D1l B1 case 3: while a request runs, opening the sheet again or tapping again starts nothing (one request in flight)');
      ok(el('del-msg').textContent === 'Deleting your account…' && el(SHEET).dataset.required === 'true', 'D1l2 and the sheet is still working and still required');
      w.release(); await pending;
      ok(w.after === 1 && el('del-msg').textContent === 'Your account was deleted.' && !el(SHEET).dataset.required && el('del-step-close').hidden === false && el('del-step-code').hidden === true,
        'D1m when the server answers, the result is shown, the app takes its sign-out path, and the sheet can be closed');
      // a deletion that stops half-way: its message must be seen
      w = world({ data: { ok: false, stage: 'prepare', subscriptions_cancelled: 1, checkouts_expired: 0 }, error: null });
      V._resetDeletionViewForTests(); for (const k of Object.keys(els)) delete els[k];
      V.initAccountDeletion(w.deps, true); V.openDeleteAccount(true); await V.deleteAccountSendCode(); el('del-code').value = '123456';
      const p2 = V.deleteAccountConfirm(); await tick(); await tick();
      ok(V.closeDeleteAccount() === false, 'D1n a half-way stop cannot be dismissed before its answer arrives');
      w.release(); await p2;
      ok(el('del-msg').textContent === AD.DELETION_ERRORS.planCancelled && w.after === 0 && el('del-step-close').hidden === false && el('del-step-code').hidden === true && V.closeDeleteAccount() === true && w.closed.join() === SHEET,
        'D1o a half-way stop is shown ("Your plan was cancelled, but your account wasn\u2019t deleted"), nothing signs out, and only then can the sheet be closed');
      // already deleted by another request: the server answers ok with already_deleted
      w = world({ data: { ok: true, already_deleted: true }, error: null });
      V._resetDeletionViewForTests(); for (const k of Object.keys(els)) delete els[k];
      V.initAccountDeletion(w.deps, true); V.openDeleteAccount(true); await V.deleteAccountSendCode(); el('del-code').value = '1';
      const p3 = V.deleteAccountConfirm(); await tick(); await tick(); w.release(); await p3;
      ok(el('del-msg').textContent === 'Your account was deleted.' && w.after === 1, 'D1p B2: when another request already deleted the account, this one says it was deleted');
    } finally { globalThis.document = realDoc; V._resetDeletionViewForTests(); }
    // The public page's link, "?delete=1" (review round 9, L2 and L3), run for real against a stand-in address bar and tab storage.
    { const realLoc = Object.getOwnPropertyDescriptor(globalThis, 'location'), realHist = Object.getOwnPropertyDescriptor(globalThis, 'history'), realSS = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
      const put = (k, v) => Object.defineProperty(globalThis, k, { configurable: true, writable: true, value: v });
      const restore = (k, d) => { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; };
      const MARK = { dfView: 7 };   // stands for the Back-button marker the view stack keeps in the history entry
      const mk = (search, hash = '') => { const loc = { pathname: '/', search, hash }, store = new Map(), hist = [], states = [];
        put('location', loc); put('history', { state: MARK, replaceState: (a, b, u) => { states.push(a); hist.push(u); const i = u.indexOf('?'), h = u.indexOf('#'); loc.search = i < 0 ? '' : u.slice(i, h < 0 ? undefined : h); } });
        put('sessionStorage', { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) });
        globalThis.document = { getElementById: () => null }; return { loc, store, hist, states }; };
      try {
        let signedIn = false; const opened = [];
        const d = { signedIn: () => signedIn, supabase: {}, email: () => 'a@example.test', userId: () => UID, paidPlan: () => null, openModal: (id) => opened.push(id), closeModal: () => {}, afterDeleted: () => {} };
        let w = mk('?delete=1&tool=flip', '#part'); V._resetDeletionViewForTests();
        ok(V.initAccountDeletion(d, true) === true && w.hist.length === 1 && w.hist[0] === '/?tool=flip#part' && w.loc.search === '?tool=flip' && V.deleteIntentPending(true) === true && opened.length === 0,
          'D1q the deletion link is read once and removed from the address (another parameter stays); signed out, nothing opens and the intent waits');
        ok(w.states.length === 1 && w.states[0] === MARK, 'D1q2 removing the parameter keeps the history entry\'s own state (the Back-button marker) and the fragment (re-check round 10, N1)');
        ok(V.deleteIntentPending(true) === true && V.deleteIntentPending(true) === true, 'D1q3 asking whether a deletion is waiting does not use the intent up');
        ok(V.deleteIntentPending(false) === false, 'D1q … and with the switch passed as off there is no intent to act on');
        signedIn = true; const first = V.openDeleteAccount(true);
        ok(first === true && V.deleteIntentPending(true) === false, 'D1r once the sheet has opened the intent is used up: a reload or the next sign-in on this tab does not reopen it');
        w = mk('?delete=2'); V._resetDeletionViewForTests(); V.initAccountDeletion(d, true);
        ok(w.hist.length === 0 && V.deleteIntentPending(true) === false, 'D1s any other value is ignored and the address is left alone');
        w = mk('?delete=1'); V._resetDeletionViewForTests(); V.initAccountDeletion(d, false);
        ok(w.hist.length === 0 && w.store.size === 0, 'D1t with the switch passed as off the link is neither read nor removed');
      } finally { restore('location', realLoc); restore('history', realHist); restore('sessionStorage', realSS); globalThis.document = realDoc; V._resetDeletionViewForTests(); } }
    ok(/const deleteLinkVisit = \(\(\) => \{ try \{ return new URLSearchParams\(location\.search\)\.get\('delete'\) === '1'; \} catch \{ return false; \} \}\)\(\);\nconst planLink = readPlanLink\(\);/.test(mainJs)
       && /if \(deleteLinkVisit\) return;/.test(mainJs) && /if \(deleteLinkVisit && !isSignedIn\(\) && deleteIntentPending\(\) && _openModalCount === 0\) \{ openUpgrade\('general'\); showToast\('Sign in to delete your account\.', 6500\); \}/.test(mainJs),
      'D1u main.js: a deletion-link visit skips the first-visit market picker, and a signed-out visitor gets the sign-in sheet with one line saying why (never over another sheet)');
  }
  ok((html.match(/id="modal-delete-account"/g) || []).length === 1 && /<div class="modal" role="dialog" aria-modal="true" aria-labelledby="del-title">/.test(html) && /id="del-code"[^>]*autocomplete="one-time-code"/.test(html)
     && /<div id="del-msg" class="redeem-msg" role="status" aria-live="polite"><\/div>/.test(html), 'D1h the sheet is a titled modal dialog with a one-time-code field and a spoken status line'); }
ok(AD.maskEmail('aaron@example.com') === 'a•••@example.com' && AD.maskEmail('x') === '' && AD.maskEmail('') === '' && AD.maskEmail('@x.com') === '', 'D2 the code line shows only a masked email');
const c0 = AD.deletionCopy({ email: 'aaron@example.com' }), cP = AD.deletionCopy({ email: 'a@b.co', plan: 'pro', storePlan: 'app_store' }), cC = AD.deletionCopy({ email: 'a@b.co', crmRelayActive: true });
ok(c0.plan === '' && c0.store === '' && /saved deals and notes, your market choices/.test(c0.intro) && /can’t be undone/.test(c0.intro) && /a•••@example\.com/.test(c0.code),
  'D3 the confirm copy says what is deleted, that it is permanent, and where the code goes');
// Re-pinned 2026-12-22 (owner ruling: no refund on deletion; cancelling instead keeps access through the paid period): the plan line now says both.
// Re-pinned 2026-12-22 (review round 3, B4): the plan line is true for a paid plan and for a complimentary one, and it keeps the refunds the law requires.
ok(cP.plan === 'Your Pro plan ends now. If you pay for it, you won’t be charged again, and no refund is given for the time left except where the law requires one. To keep a paid plan through the end of the period you paid for, cancel it instead of deleting your account.' && /doesn’t cancel a subscription bought through the App Store/.test(cP.store), 'D3 a web plan ends now; a store subscription is NOT cancelled by deletion and the copy says where to cancel it');
// Re-pinned 2026-12-22, late night (owner ruling: no form of the email is kept after a deletion, not even a fingerprint; the sheet
// must not promise that the address is never emailed again, because nothing is kept to enforce that).
ok(!/Clear Path Capital removes/.test(c0.keep) && /A record that this account was deleted, with no name or email address\. Clear Path Capital removes the contact details it received from DealFit\./.test(cC.keep)
   && !/fingerprint|never emails|hash/i.test(cC.keep + c0.keep) && /payment processor must keep/.test(c0.keep) && /ask them to delete it/.test(c0.keep),
  'D3 the Clear Path sentence appears only when the CRM relay is live; it says no name or email is kept and promises nothing that needs one');
const allCopy = JSON.stringify([c0, cP, cC, AD.DELETION_ERRORS]);
ok(!/anonym|approv|qualif|lend(er|ing)|guarantee/i.test(allCopy) && (allCopy.match(/refund/gi) || []).length === 1 && /no refund is given for the time left except where the law requires one/.test(allCopy), 'D3 no "anonymous" claim (a hashed email is not anonymous), no lending or approval words; the only mention of a refund is that none is given except where the law requires one (owner ruling 2026-12-22; review round 3, B4)');
ok(/If you already deleted this account, it is gone/.test(AD.DELETION_ERRORS.send) && /If you already deleted this account, it is gone/.test(AD.DELETION_ERRORS.refused) && !/wasn\u2019t deleted/.test(AD.DELETION_ERRORS.refused)
  && AD.deletionFailureMessage({ ok: false, error: 'sign_in_required' }) === AD.DELETION_ERRORS.refused,
  'D3b review round 3, B2: the two answers that also arrive once the account is gone no longer say it was not deleted');

// Inert while disabled: not one request.
const reqs = [];
let fnAnswer = { status: 200, body: { ok: true, checkouts_expired: 0, subscriptions_cancelled: 1 } };
let verifyUser = UID, verifyFails = false;
const nowS = () => Math.floor(Date.now() / 1000);
const fakeFetch = async (input, init = {}) => {
  const url = String(input && input.url ? input.url : input);
  const headers = new Headers(init.headers || (input && input.headers) || {});
  const body = init.body ? String(init.body) : '';
  reqs.push({ method: init.method || 'GET', path: new URL(url).pathname + new URL(url).search, auth: headers.get('authorization'), body });
  const j = (status, obj) => new Response(obj === null ? null : JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });
  const p = new URL(url).pathname;
  if (p === '/auth/v1/otp') return j(200, {});
  if (p === '/auth/v1/verify') {
    if (verifyFails) return j(403, { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' });
    const t = nowS();
    return j(200, { access_token: jwt({ sub: verifyUser, aud: 'authenticated', role: 'authenticated', exp: t + 3600, iat: t, amr: [{ method: 'otp', timestamp: t }] }),
      token_type: 'bearer', expires_in: 3600, expires_at: t + 3600, refresh_token: 'r-fresh', user: { id: verifyUser, aud: 'authenticated', email: 'aaron@example.com' } });
  }
  if (p === '/functions/v1/delete-account') {
    if (fnAnswer.throws) throw new TypeError('Failed to fetch');   // the connection dropped: no answer at all
    if (fnAnswer.raw) return new Response(fnAnswer.raw, { status: fnAnswer.status, headers: { 'content-type': 'text/html' } });
    return j(fnAnswer.status, fnAnswer.body);
  }
  if (p === '/auth/v1/logout') return new Response(null, { status: 401 });
  if (p === '/auth/v1/user') return j(200, { id: verifyUser, email: 'aaron@example.com' });
  return j(404, {});
};
const mem = new Map();
const storage = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => { mem.set(k, String(v)); }, removeItem: k => { mem.delete(k); } };
const { createClient } = await import('../docs/vendor/supabase-js-2.112.3.js');
const sb = createClient('http://127.0.0.1:9', 'sb_publishable_test_only_not_a_key', {
  auth: { storage, storageKey: 'sb-test-auth-token', persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: fakeFetch },
});
await sb.auth.initialize?.();
const off = AD.createDeletionFlow({ supabase: sb, email: 'aaron@example.com', userId: UID, enabled: false });   // the switch passed as off (it is on by default since the switch-on)
await off.sendCode(); await off.submit('123456');
ok(reqs.length === 0 && off.state === 'error' && off.message === AD.DELETION_ERRORS.disabled, 'D4 with the switch passed as OFF, sending a code and submitting make no request at all');

let after = 0;
const flow = AD.createDeletionFlow({ supabase: sb, email: 'aaron@example.com', userId: UID, enabled: true, afterDeleted: () => { after++; } });
await flow.sendCode();
const otpReq = reqs.find(r => r.path.startsWith('/auth/v1/otp'));
ok(flow.state === 'code' && otpReq && JSON.parse(otpReq.body).email === 'aaron@example.com' && JSON.parse(otpReq.body).create_user === false,
  'D5 "Send code" sends the existing email code with create_user:false (never creates an account)');
// 2026-12-23 (the owner grabbed his sign-in code by mistake in the live test): the request names the public deletion page as its redirect, which
// is how the email template knows to say "account deletion code". Nothing redirects there: the email carries a code, not a link.
ok(AD.DELETION_EMAIL_REDIRECT === 'https://dealfit.clearpathcapfunding.com/delete-account.html' && new URL('http://x' + otpReq.path).searchParams.get('redirect_to') === AD.DELETION_EMAIL_REDIRECT,
  'D5b the code request names the deletion page as its redirect, so the email is the deletion one (' + otpReq.path.slice(0, 40) + '…)');
ok(/Your DealFit account deletion code/.test(src('docs/index.html')) && /Your sign-in code won&rsquo;t work here\./.test(src('docs/index.html')), 'D5c the code step names the email to use and says the sign-in code will not work');
await flow.submit(' 123 456 ');
const vReq = reqs.find(r => r.path.startsWith('/auth/v1/verify'));
const fReq = reqs.find(r => r.path === '/functions/v1/delete-account');
ok(vReq && JSON.parse(vReq.body).token === '123456' && JSON.parse(vReq.body).type === 'email', 'D6 the typed code (spaces removed) is verified as an email code');
const fTok = fReq && fReq.auth && fReq.auth.replace(/^Bearer /, '');
const fPayload = D.decodeJwtPayload(fTok);
ok(fReq && fReq.method === 'POST' && JSON.parse(fReq.body).confirm === 'DELETE' && fPayload && fPayload.sub === UID && D.freshOtp(fPayload, nowS()).ok,
  'D7 delete-account is called with {"confirm":"DELETE"} and the FRESH session\'s token, which passes the server\'s own fresh-code check');
const order = reqs.map(r => r.path.split('?')[0]).filter(p => p !== '/auth/v1/user');
ok(order.join('>') === '/auth/v1/otp>/auth/v1/verify>/functions/v1/delete-account>/auth/v1/logout', 'D8 request order: code → verify → delete-account → local sign-out (' + order.join('>') + ')');
ok(flow.state === 'done' && flow.message === 'Your account was deleted.' && after === 1 && mem.size === 0,
  'D8 after deletion the local session is gone (the logout answer 401 still clears it), and the app\'s own sign-out path runs once');

// Failure paths
const reset = () => { reqs.length = 0; mem.clear(); };
reset(); verifyFails = true;
const f2 = AD.createDeletionFlow({ supabase: sb, email: 'aaron@example.com', userId: UID, enabled: true });
await f2.sendCode(); await f2.submit('000000');
ok(f2.state === 'code' && f2.message === AD.DELETION_ERRORS.code && !reqs.some(r => r.path === '/functions/v1/delete-account'), 'D9 a wrong or expired code stays on the code step and never calls delete-account');
verifyFails = false;
reset(); verifyUser = '22222222-2222-4222-8222-222222222222';
const f3 = AD.createDeletionFlow({ supabase: sb, email: 'aaron@example.com', userId: UID, enabled: true });
await f3.sendCode(); await f3.submit('123456');
ok(f3.state === 'error' && f3.message === AD.DELETION_ERRORS.mismatch && !reqs.some(r => r.path === '/functions/v1/delete-account'), 'D10 a code that signs in a DIFFERENT account never deletes anything');
verifyUser = UID;
// Re-pinned 2026-12-14 (review R1 F3): each failure point has its own, true message. No message says "nothing was
// removed"; with no answer at all, nothing is claimed either way.
const E = AD.DELETION_ERRORS;
for (const [ans, msg, label] of [
  [{ status: 502, body: { ok: false, stage: 'billing_mode', billing_changed: false, checkouts_expired: 0, subscriptions_cancelled: 0 } }, E.unchanged, 'payment mode unreadable: nothing changed'],
  [{ status: 409, body: { ok: false, stage: 'billing_mode_mismatch', billing_changed: false } }, E.needsSupport, 'a live plan this run cannot cancel: support'],
  [{ status: 409, body: { ok: false, stage: 'billing_unmatched', billing_changed: false } }, E.needsSupport, 'a subscription this run cannot see (R2 N1): support'],
  [{ status: 409, body: { ok: false, stage: 'billing_too_many', billing_changed: false } }, E.needsSupport, 'more Stripe objects than the cap (R2 N4): support'],
  [{ status: 409, body: { ok: false, stage: 'checkout_in_progress', billing_changed: false } }, E.checkoutInProgress, 'a checkout being created (R2 N2): wait and retry'],
  [{ status: 500, body: { ok: false, stage: 'billing_key_mode', billing_changed: false } }, E.needsSupport, 'the Stripe key is of the other mode (r3 R3-1): support'],
  [{ status: 502, body: { ok: false, stage: 'billing_cancel', billing_changed: false, subscriptions_cancelled: 0 } }, E.billingUnsure, 'a Stripe change failed: plan state unknown'],
  [{ status: 500, body: { ok: false, stage: 'prepare', billing_changed: true, subscriptions_cancelled: 1, checkouts_expired: 0 } }, E.planCancelled, 'plan cancelled, account kept'],
  [{ status: 500, body: { ok: false, stage: 'prepare', billing_changed: true, subscriptions_cancelled: 0, checkouts_expired: 1 } }, E.checkoutClosed, 'only an open checkout closed'],
  [{ status: 500, body: { ok: false, stage: 'delete', billing_changed: true, subscriptions_cancelled: 1 } }, E.planCancelledDeleteUnsure, 'plan cancelled, delete unconfirmed'],
  [{ status: 500, body: { ok: false, stage: 'delete', billing_changed: false, subscriptions_cancelled: 0 } }, E.unconfirmed, 'delete unconfirmed'],
  [{ status: 503, body: { ok: false, error: 'not_enabled' } }, E.disabled, 'server switch off'],
  [{ status: 403, body: { ok: false, error: 'fresh_code_required', reason: 'code_too_old' } }, E.freshCode, 'code no longer fresh'],
  [{ throws: true }, E.unconfirmed, 'the connection dropped (no answer)'],
  [{ status: 502, raw: '<html>Bad gateway</html>' }, E.unconfirmed, 'a gateway error page (no JSON)'],
]) {
  reset(); fnAnswer = ans; let ran = 0;
  const f = AD.createDeletionFlow({ supabase: sb, email: 'aaron@example.com', userId: UID, enabled: true, afterDeleted: () => { ran++; } });
  await f.sendCode(); await f.submit('123456');
  ok(f.state === 'error' && f.message === msg && ran === 0 && !reqs.some(r => r.path.startsWith('/auth/v1/logout')), 'D11 ' + label + ': the message says exactly what is known, and the app does not sign out');
}
ok(!Object.values(E).some(m => /nothing was removed/i.test(m)) && !/nothing was removed/i.test(src('docs/src/js/accountDeletion.js')), 'D13 F3: no message claims "nothing was removed"');
ok(/wasn’t deleted/.test(E.billingUnsure) && /couldn’t confirm whether your plan/.test(E.billingUnsure) && /couldn’t confirm whether your account was deleted/.test(E.unconfirmed)
  && /couldn’t confirm whether your account was deleted/.test(E.planCancelledDeleteUnsure) && !/wasn’t deleted/.test(E.unconfirmed + E.planCancelledDeleteUnsure),
  'D13 F3: after a Stripe change fails the plan is "not confirmed"; after the user delete fails the account is "not confirmed" (an error can hide a change that happened)');
ok(['billing_mode', 'billing_lookup'].every(s => AD.deletionFailureMessage({ stage: s, billing_changed: false }) === E.unchanged)
  && AD.deletionFailureMessage({ stage: 'billing_unmatched', billing_changed: false }) === E.needsSupport
  && AD.deletionFailureMessage({ stage: 'something_new', billing_changed: false }) === E.unconfirmed && AD.deletionFailureMessage({ ok: false }) === E.unconfirmed
  && AD.deletionFailureMessage(null) === E.unconfirmed && AD.deletionFailureMessage({ error: 'token_mismatch' }) === E.refused,
  'D13 every server stage maps to its message; an unknown stage or shape claims nothing');
ok(!/your plan|cancel/i.test(E.needsSupport) && /wasn’t deleted/.test(E.needsSupport) && /nothing was changed/.test(E.needsSupport) && /support@clearpathcapfunding\.com/.test(E.needsSupport)
  && /wasn’t deleted/.test(E.checkoutInProgress) && /nothing was changed/.test(E.checkoutInProgress) && /10 minutes/.test(E.checkoutInProgress),
  'D14 R2 N5: the support message no longer assumes a plan exists; a checkout in progress says to wait 10 minutes (both: not deleted, nothing changed)');
fnAnswer = { status: 200, body: { ok: true } };
reset();
const f4 = AD.createDeletionFlow({ supabase: sb, email: 'aaron@example.com', userId: UID, enabled: true });
await f4.submit('123456');
ok(f4.message === AD.DELETION_ERRORS.code && reqs.length === 0, 'D12 submitting before a code was sent makes no request');
const f5 = AD.createDeletionFlow({ supabase: sb, email: 'aaron@example.com', userId: UID, enabled: true });
const pA = f5.sendCode(); const pB = f5.sendCode(); await pA; await pB;
ok(reqs.filter(r => r.path.startsWith('/auth/v1/otp')).length === 1, 'D12 one operation at a time (a double tap sends one code)');

// A new code from the code step (2026-12-23): it asks again, says so, and a request inside the auth server's one-minute limit is named as that.
{ reqs.length = 0; const f6 = AD.createDeletionFlow({ supabase: sb, email: 'aaron@example.com', userId: UID, enabled: true });
  await f6.sendCode(); const first = f6.message; await f6.sendCode();
  ok(first === '' && f6.state === 'code' && f6.message === AD.DELETION_NOTES.resent && reqs.filter(r => r.path.startsWith('/auth/v1/otp')).length === 2, 'D13 "Send a new code" sends another code and says to use the newest email');
  const limited = { auth: { signInWithOtp: async () => ({ error: { status: 429, message: 'rate limit' } }) } };
  const f8 = AD.createDeletionFlow({ supabase: limited, email: 'aaron@example.com', userId: UID, enabled: true }); await f8.sendCode();
  ok(f8.state !== 'code' && f8.message === AD.DELETION_ERRORS.send, 'D13b a FIRST request that is refused is still reported as not sent (never as "just sent")');
  const f9 = AD.createDeletionFlow({ supabase: { auth: { signInWithOtp: (() => { let n = 0; return async () => (n++ === 0 ? { error: null } : { error: { status: 429 } }); })() } }, email: 'aaron@example.com', userId: UID, enabled: true });
  await f9.sendCode(); await f9.sendCode();
  ok(f9.state === 'code' && f9.message === AD.DELETION_ERRORS.sendWait, 'D13c a second request inside the one-minute limit says to wait and to use the newest email; the code step stays');
  const html2 = src('docs/index.html'), view2 = src('docs/src/js/accountDeletionView.js');
  ok(/<button type="button" class="signin-link del-link" id="del-resend-btn" onclick="deleteAccountSendCode\(\)">Send a new code<\/button>/.test(html2) && html2.indexOf('id="del-resend-btn"') > html2.indexOf('id="del-step-code"') && html2.indexOf('id="del-resend-btn"') < html2.indexOf('id="del-step-close"')
     && /\['del-send-btn', 'del-confirm-btn', 'del-cancel-1', 'del-cancel-2', 'del-code', 'del-resend-btn'\]/.test(view2),
    'D13d the code step has a "Send a new code" control, and it is disabled with the others while a request runs'); }

console.log(`\naccountdeletion: ${pass} passed, ${fail} failed`);
if (fail) { fails.forEach(f => console.log('  ✗ ' + f)); }
process.exit(fail ? 1 : 0);
