// DF-CHECKOUT-REUSE · the world for tests/checkoutreuse.test.mjs: the REAL supabase/functions/checkout/index.ts (Node
// strips its types) with a fake Stripe in TEST-MODE shapes and a supabase-js stand-in. No network, no account, no money.
// The scenarios take their database as a parameter: the suite uses modelDb(), a small model of 0009's attempt rules; the
// same scenarios were also run on a local PostgreSQL with the real migrations (the branch's write-up).
// DF-RENEWAL-GAP (2026-12-15) extends it: subscriptions, the portal, and the REAL stripe-webhook and reconcile functions
// (loadBilling), with 0008's plan check and 0017's grant rule in the model. Its scenarios: _renewalgap_scenarios.mjs.
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';

const DAY = 86400, nowS = () => Math.floor(Date.now() / 1000);
const copy = (o) => JSON.parse(JSON.stringify(o));
export const PRICE = { investor: 'price_inv', pro: 'price_pro' };
export const RETURN_URL = 'https://dealfit.clearpathcapfunding.com/?checkout=success';

// ── Stripe ──────────────────────────────────────────────────────────────────────────────────────────────────────
// S.on(name, id) runs inside every call (Stripe's, 'rpc:<fn>', 'rows:<table>'), before it takes effect: a scenario can act there (the customer pays, another
// tap arrives) or throw (Stripe is down). Two laws are watched at every page creation and payment; a breach is recorded.
export const S = { pages: [], subs: [], customers: new Map(), made: 0, calls: [], breaches: [], on: null, loseNextPage: false, db: null, clock: 0 };
export const live = (s) => !['canceled', 'incomplete_expired'].includes(s.status);
export const openPages = (customer) => S.pages.filter(p => p.customer === customer && p.status === 'open');
const watch = (customer, what) => {
  if (openPages(customer).length > 1) S.breaches.push(`${what}: ${openPages(customer).length} payable pages at once`);
  if (S.subs.filter(s => s.customer === customer && live(s)).length > 1) S.breaches.push(`${what}: two live subscriptions`);
};
const call = async (name, id = '') => { S.calls.push(id ? `${name}:${id}` : name); await new Promise(r => setImmediate(r)); if (S.on) await S.on(name, id); };
const shape = (p, expand) => { const o = copy({ ...p, url: p.status === 'open' ? p.url : null });
  if (expand && o.subscription) o.subscription = copy(S.subs.find(s => s.id === o.subscription)); return o; };
const page = (id) => { const p = S.pages.find(x => x.id === id); if (!p) throw new Error(`No such checkout.session: ${id}`); return p; };
class FakeStripe {
  constructor(key) { if (!String(key).startsWith('sk_test_')) throw new Error('test mode only'); }
  customers = { create: async (params, opts) => { await call('customers.create');
    const k = opts.idempotencyKey; if (!S.customers.has(k)) S.customers.set(k, { id: `cus_${++S.made}` }); return copy(S.customers.get(k)); } };
  checkout = { sessions: {
    create: async (params, opts) => { await call('create', params.line_items[0].price);
      const again = S.pages.find(p => p.key === opts.idempotencyKey); if (again) return shape(again);
      const paying = S.subs.some(s => s.customer === params.customer && live(s));
      const p = { id: `cs_test_${S.pages.length + 1}`, key: opts.idempotencyKey, customer: params.customer, price: params.line_items[0].price, status: 'open',
        created: nowS(), subscription: null, meta: params.subscription_data?.metadata ?? {}, success_url: params.success_url, url: `https://checkout.stripe.test/${S.pages.length + 1}` };
      S.pages.push(p); watch(p.customer, `create ${p.price}`);
      if (paying) S.breaches.push(`create ${p.price}: a page opened for a customer who already pays`);
      if (S.loseNextPage) { S.loseNextPage = false; throw new Error('connection lost after Stripe created the page'); }
      return shape(p); },
    retrieve: async (id) => { await call('retrieve', id); return shape(page(id)); },
    expire: async (id) => { await call('expire', id); const p = page(id);
      if (p.status !== 'open') throw new Error(`This Checkout Session is not in an expireable state: ${p.status}`);   // Stripe: only an open one
      p.status = 'expired'; return shape(p); },
    list: (params) => ({ async *[Symbol.asyncIterator]() {                       // the SDK's auto-paging list
      let after = null;
      for (;;) { await call('list', params.customer);
        const all = S.pages.filter(p => (!params.customer || p.customer === params.customer) && (!params.status || p.status === params.status) && p.created >= (params.created?.gte ?? 0)).reverse();
        const from = after ? all.findIndex(p => p.id === after) + 1 : 0, chunk = all.slice(from, from + (params.limit ?? 10)).map(p => shape(p, params.expand?.includes('data.subscription')));
        for (const p of chunk) { after = p.id; yield p; }
        if (from + chunk.length >= all.length || !chunk.length) return; } } }),
  } };
  // The SDK's list promise: await it for the first page (as reconcile does), or iterate every page (as checkout does).
  subscriptions = {
    retrieve: async (id) => { await call('subs.retrieve', id); return dated(copy(S.subs.find(s => s.id === id) ?? fail(`No such subscription: ${id}`))); },
    list: (params) => { const read = async (after) => { await call('subs.list', params.customer);
        const all = S.subs.filter(s => (!params.customer || s.customer === params.customer) && (params.status === 'all' || (params.status ? s.status === params.status : s.status !== 'canceled'))).reverse();
        const from = after ? all.findIndex(s => s.id === after) + 1 : 0, data = all.slice(from, from + (params.limit ?? 10)).map(copy);
        return dated({ data, has_more: from + data.length < all.length }); };
      return { then: (a, b) => read(null).then(a, b), async *[Symbol.asyncIterator]() { for (let after = null; ;) { const r = await read(after); for (const s of r.data) { after = s.id; yield s; } if (!r.has_more) return; } } }; },
  };
  billingPortal = { sessions: { create: async (params) => { await call('portal', params.customer); S.portalReturn = params.return_url; return { url: `https://billing.stripe.test/${params.customer}` }; } } };
  webhooks = { constructEventAsync: async (raw, sig, secret) => { if (sig !== 'sig-ok' || secret !== 'whsec_local') throw new Error('bad signature'); return JSON.parse(raw); } };
}
const fail = (m) => { throw new Error(m); };
// Stripe's own response Date, which the webhook stamps its writes with (K-5); S.clock keeps every event a second apart.
const dated = (o) => Object.defineProperty(o, 'lastResponse', { enumerable: false, value: { headers: new Headers({ date: new Date(Date.now() + S.clock * 1000).toUTCString() }) } });
// The customer pays an open page: Stripe completes it and starts the subscription.
export function pay(id) { const p = page(id); if (p.status !== 'open') return null;
  const sub = { id: `sub_${S.subs.length + 1}`, object: 'subscription', customer: p.customer, price: p.price, status: 'active', livemode: false, metadata: p.meta,
    cancel_at_period_end: false, cancel_at: null, items: { data: [{ price: { id: p.price }, current_period_end: nowS() + 30 * DAY }] } };
  S.subs.push(sub); p.status = 'complete'; p.subscription = sub.id; watch(p.customer, `pay ${p.price}`); return sub; }

// ── the database: 0009's attempt rules, the grants the guard reads, the customer map ────────────────────────────
export function modelDb() {
  const t = { attempts: [], grants: [], customers: [], config: [{ id: 1, mode: 'test', checkout_enabled: true, allowlist: [] }] };
  let n = 0;
  const ahead = (iso) => !!iso && Date.parse(iso) > Date.now();
  const paid = (g) => g.source === 'stripe' && ((g.status === 'active' && ahead(g.current_period_end)) || (g.status === 'grace' && ahead(g.grace_until)));
  const valid = (u) => t.grants.filter(g => g.user_id === u && (paid(g) || (g.source === 'comp' && g.status === 'active' && (g.current_period_end === null || ahead(g.current_period_end)))));
  const events = new Map(), FINAL = ['canceled', 'incomplete_expired'];
  const rpc = {
    begin_checkout_attempt: ({ p_user, p_tier }) => {
      const rank = (x) => ({ pro: 2, investor: 1 }[x] ?? 0), eff = valid(p_user).map(g => g.tier).sort((a, b) => rank(b) - rank(a))[0] ?? 'starter';
      if (rank(p_tier) <= rank(eff)) return { outcome: 'refused_same_tier', effective_tier: eff };
      const mine = t.attempts.filter(a => a.user_id === p_user && ['creating', 'open'].includes(a.state)), now = Date.now();
      for (const a of mine) if ((a.state === 'creating' && a.created < now - 600e3) || (a.state === 'open' && a.expires < now)) a.state = 'expired';
      const held = mine.find(a => ['creating', 'open'].includes(a.state));
      if (!held) { const a = { id: `att_${++n}`, user_id: p_user, tier: p_tier, state: 'creating', session: null, created: now, expires: now + 1800e3 }; t.attempts.push(a); return { outcome: 'claimed', attempt_id: a.id }; }
      return held.state === 'open' && held.session ? { outcome: 'reuse', attempt_id: held.id, session_id: held.session, tier: held.tier } : { outcome: 'busy' }; },
    finalize_checkout_attempt: ({ p_attempt, p_session_id }) => { const a = t.attempts.find(x => x.id === p_attempt && x.state === 'creating'); if (!a) throw new Error('not in creating state'); a.state = 'open'; a.session = p_session_id; return null; },
    expire_checkout_attempt: ({ p_attempt }) => { const a = t.attempts.find(x => x.id === p_attempt && ['creating', 'open'].includes(x.state)); if (a) a.state = 'expired'; return null; },
    claim_stripe_event: ({ p_event_id }) => { const s = events.get(p_event_id); if (s === 'processed') return 'already_processed'; events.set(p_event_id, 'processing'); return 'claimed'; },
    fail_stripe_event: ({ p_event_id }) => { events.set(p_event_id, 'failed'); return null; },
    apply_stripe_grant: (a) => { let g = t.grants.find(x => x.stripe_subscription_id === a.p_subscription_id); if (a.p_event_id) events.set(a.p_event_id, 'processed');
      if (g && g.status === 'ended' && (!g.provider_status || FINAL.includes(g.provider_status)) && !(a.p_normalized === 'ended' && FINAL.includes(a.p_provider_status))) return 'skipped_ended';
      const until = a.p_normalized !== 'grace' ? null : g?.status === 'grace' ? g.grace_until : new Date(Date.now() + a.p_grace_days * DAY * 1e3).toISOString();
      if (!g) { g = { id: `g_${++n}`, user_id: a.p_user_id, source: 'stripe', livemode: a.p_livemode, stripe_subscription_id: a.p_subscription_id }; t.grants.push(g); }
      Object.assign(g, { tier: a.p_tier, status: a.p_normalized, provider_status: a.p_provider_status, current_period_end: a.p_period_end, grace_until: until });
      for (const x of t.attempts) if (x.user_id === a.p_user_id && x.tier === a.p_tier && ['creating', 'open'].includes(x.state)) x.state = 'completed';
      return 'applied'; },
    upsert_stripe_customer: ({ p_user, p_mode, p_customer_id }) => { t.customers.push({ user_id: p_user, mode: p_mode, stripe_customer_id: p_customer_id }); return null; },
  };
  return {
    rpc: async (fn, p) => rpc[fn](p),
    rows: async (table, where, or) => ({ payment_config: t.config, entitlement_grants: t.grants, stripe_customers: t.customers }[table])
      .filter(r => where.every(([c, v]) => r[c] === v) && (!or || paid(r))),
    addUser: async () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
    attempts: async (u) => t.attempts.filter(a => a.user_id === u).map(a => ({ tier: a.tier, state: a.state, session: a.session })),
    age: async (u, min) => { for (const a of t.attempts) if (a.user_id === u) { a.created -= min * 60e3; a.expires -= min * 60e3; } },
    // what the webhook does with a paid page: the grant, and every live attempt of that tier completed
    tier: async (u) => { const g = valid(u); return g.some(x => x.tier === 'pro') ? 'pro' : g.length ? 'investor' : 'starter'; },
    grants: async (u) => copy(t.grants.filter(g => g.user_id === u)),
    comp: async (u, tier, until) => { t.grants.push({ id: `g_${++n}`, user_id: u, tier, source: 'comp', status: 'active', current_period_end: until }); },
    revoke: async (u) => { for (const g of t.grants) if (g.user_id === u) g.status = 'revoked'; },
    // time passes for one user: everything stored moves into the past
    shift: async (u, s) => { const back = (iso) => iso && new Date(Date.parse(iso) - s * 1e3).toISOString();
      for (const g of t.grants) if (g.user_id === u) { g.current_period_end = back(g.current_period_end); g.grace_until = back(g.grace_until); }
      for (const a of t.attempts) if (a.user_id === u) { a.created -= s * 1e3; a.expires -= s * 1e3; } },
    land: async (u, sub, tier) => { t.grants.push({ id: `g_${++n}`, user_id: u, tier, source: 'stripe', livemode: false, status: 'active', current_period_end: new Date(Date.now() + 30 * DAY * 1e3).toISOString() });
      for (const a of t.attempts) if (a.user_id === u && a.tier === tier && ['creating', 'open'].includes(a.state)) a.state = 'completed'; },
  };
}
// supabase-js: { data, error }, never a throw. S.on sees 'rpc:<fn>'; throwing there is a database error.
function createClient(url, key, opts = {}) {
  const who = (opts.global?.headers?.Authorization ?? '').replace(/^Bearer user:/, '');
  const guard = async (f) => { try { return { data: await f(), error: null }; } catch (e) { return { data: null, error: { message: e.message } }; } };
  return {
    auth: { getUser: async () => (who ? { data: { user: { id: who, email: 'synthetic@example.test' } }, error: null } : { data: { user: null }, error: { message: 'no session' } }) },
    rpc: (fn, p) => guard(async () => { await call(`rpc:${fn}`); return S.db.rpc(fn, p); }),
    from: (table) => { const where = []; let or = null;
      const run = (one) => guard(async () => { await call(`rows:${table}`); const r = await S.db.rows(table, where, or); if (one === 'single' && r.length !== 1) throw new Error('rows'); return one ? (r[0] ?? null) : r; });
      const q = { select: () => q, eq: (c, v) => { where.push([c, v]); return q; }, or: (x) => { or = x; return q; }, limit: () => q,
        single: () => run('single'), maybeSingle: () => run('maybe'), then: (a, b) => run(null).then(a, b) };
      return q; },
  };
}

// ── loading the real function ──────────────────────────────────────────────────────────────────────────────────
globalThis.__CHECKOUT_WORLD = { FakeStripe, createClient };
// supabase-js by its exact version (DF-FN-PIN, tests/functionpins), and as the earlier source asks for it, for control runs.
const SUPABASE = ['checkoutworld:supabase', 'export const createClient = globalThis.__CHECKOUT_WORLD.createClient;'];
const VIRTUAL = { 'npm:stripe@22.5.0': ['checkoutworld:stripe', 'export default globalThis.__CHECKOUT_WORLD.FakeStripe;'],
  'npm:@supabase/supabase-js@2.117.2': SUPABASE, 'npm:@supabase/supabase-js@2': SUPABASE };
registerHooks({
  resolve: (spec, ctx, next) => (VIRTUAL[spec] ? { url: VIRTUAL[spec][0], format: 'module', shortCircuit: true } : next(spec, ctx)),
  load: (url, ctx, next) => { const v = Object.values(VIRTUAL).find(x => x[0] === url);
    if (v) return { format: 'module', source: v[1], shortCircuit: true };
    return url.endsWith('.ts') ? { format: 'module', source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), 'utf8')), shortCircuit: true } : next(url, ctx); },
});
const ENV = { STRIPE_SECRET_KEY: 'sk_test_local', STRIPE_WEBHOOK_SECRET: 'whsec_local', PRICE_INVESTOR_MONTHLY: PRICE.investor, PRICE_PRO_MONTHLY: PRICE.pro,
  SUPABASE_URL: 'http://127.0.0.1:1', SUPABASE_ANON_KEY: 'anon-local', SUPABASE_SERVICE_ROLE_KEY: 'service-local' };
async function loadFunction(root, name) {
  let handler = null;
  globalThis.Deno = { serve: (h) => { handler = h; }, env: { toObject: () => ({ ...ENV }), get: (k) => ENV[k] } };
  await import(pathToFileURL(join(root, `supabase/functions/${name}/index.ts`)).href);
  return async (req) => { try { return await handler(req); } catch { return new Response('{"error":"unhandled"}', { status: 500 }); } };   // as Deno.serve answers a throw
}
// The webhook and reconcile, as Stripe and the app call them.
export async function loadBilling(root) {
  const webhook = await loadFunction(root, 'stripe-webhook'), reconcile = await loadFunction(root, 'reconcile');
  return {
    send: async (id, type, object) => { S.clock++; const res = await webhook(new Request('https://local.invalid/functions/v1/stripe-webhook', { method: 'POST', headers: { 'stripe-signature': 'sig-ok' },
      body: JSON.stringify({ id, object: 'event', type, livemode: false, data: { object } }) })); return `${res.status} ${await res.text()}`; },
    reconcile: async (user) => { S.clock++; const res = await reconcile(new Request('https://local.invalid/functions/v1/reconcile', { method: 'POST', headers: { authorization: `Bearer user:${user}` } })); return { status: res.status, ...(await res.json()) }; },
  };
}
export async function loadCheckout(root) {
  const serve = await loadFunction(root, 'checkout');
  return async (user, tier) => { const res = await serve(new Request('https://local.invalid/functions/v1/checkout', { method: 'POST',
    headers: { authorization: `Bearer user:${user}`, 'content-type': 'application/json' }, body: JSON.stringify({ tier }) }));
    return { status: res.status, ...(await res.json()) }; };
}

// ── scenarios ──────────────────────────────────────────────────────────────────────────────────────────────────
// ok(condition, label). `rounds` = how many random sequences §H plays.
export async function scenarios({ tap, db, ok, rounds = 40 }) {
  S.db = db;
  const other = { pro: 'investor', investor: 'pro' };
  const pageOf = (r) => S.pages.find(p => p.url === r.url) ?? null;
  const count = (re, from = 0) => S.calls.slice(from).filter(c => re.test(c)).length;
  const is = (r, tier) => r.status === 200 && pageOf(r)?.price === PRICE[tier] && pageOf(r).status === 'open';
  const openOf = (u) => S.pages.filter(p => p.user === u && p.status === 'open');
  // every page remembers its user, so a scenario can look at one person's pages
  const go = async (u, tier) => { const n = S.pages.length; const r = await tap(u, tier); for (const p of S.pages.slice(n)) p.user ??= u; return r; };
  const age = async (u, min) => { await db.age(u, min); for (const p of S.pages) if (p.user === u) p.created -= min * 60; };
  const down = (...names) => { S.on = async (name) => { if (names.includes(name)) throw new Error('Stripe is unreachable'); }; };
  const states = async (u) => (await db.attempts(u)).map(a => `${a.tier}:${a.state}`).join(' ');
  const fresh = async () => { S.on = null; return db.addUser(); };

  // §A same tier: exactly as before
  for (const tier of ['investor', 'pro']) {
    const u = await fresh(), a = await go(u, tier), from = S.calls.length, b = await go(u, tier);
    ok(is(a, tier) && b.url === a.url && b.status === 200 && count(/^create/, from) === 0 && count(/^expire/, from) === 0 && (await states(u)) === `${tier}:open`,
      `A ${tier} → ${tier}: the same open page comes back; nothing is closed or created`);
  }
  // §B the other tier, both directions, and back again
  for (const tier of ['pro', 'investor']) {
    const u = await fresh(), a = await go(u, tier), b = await go(u, other[tier]);
    ok(is(b, other[tier]) && S.pages.find(p => p.url === a.url)?.status === 'expired' && openOf(u).length === 1 && (await states(u)) === `${tier}:expired ${other[tier]}:open`,
      `B ${tier} → ${other[tier]}: the ${tier} page is closed at Stripe, its attempt expired, and the ${other[tier]} page opens (${b.status} ${pageOf(b)?.price ?? b.error ?? b.url})`);
    const c = await go(u, tier), d = await go(u, tier);
    ok(is(c, tier) && c.url !== a.url && d.url === c.url && openOf(u).length === 1, `B ${tier} → ${other[tier]} → ${tier}: a fresh ${tier} page, then reused; one payable page`);
  }
  // §C the old page is already paid, and the webhook has not arrived
  for (const [first, second] of [['pro', 'investor'], ['investor', 'pro'], ['investor', 'investor'], ['pro', 'pro']]) {
    const u = await fresh(), a = await go(u, first), sub = pay(pageOf(a).id), n = S.pages.length;
    const b = await go(u, second), c = await go(u, second);
    ok([b, c].every(r => r.status === 200 && r.url === RETURN_URL) && S.pages.length === n && (await states(u)) === `${first}:open`,
      `C ${first} paid, then ${second} (twice): the paid page's own return address, which reconciles and shows the plan; no second purchase; the attempt waits for the webhook (${b.status} ${b.url ?? b.error})`);
    await db.land(u, sub, first);
    const d = await go(u, 'investor');
    ok(d.status === 409 && d.error === 'plan_change_unavailable' && (await states(u)) === `${first}:completed`, `C …and once the webhook lands, the paid guard answers as before (${d.error})`);
  }
  { // paid in the instant before the close
    const u = await fresh(), a = await go(u, 'pro'), n = S.pages.length; let sub = null;
    S.on = async (name) => { if (name === 'expire' && !sub) sub = pay(pageOf(a)?.id ?? S.pages.find(p => p.user === u).id); };
    const b = await go(u, 'investor');
    ok(sub && b.url === RETURN_URL && S.pages.length === n, 'C paid in the instant before the close: Stripe refuses to close it, so no second page opens');
  }
  // §D Stripe cannot close the old page: fail closed, and the next tap works
  { const u = await fresh(), a = await go(u, 'pro'), n = S.pages.length; down('expire');
    const b = await go(u, 'investor');
    ok(b.status === 429 && b.error === 'attempt_in_flight' && S.pages.length === n && pageOf(a)?.status === 'open' && (await states(u)) === 'pro:open', `D the page stays open: no second page, nothing changed (${b.status} ${b.error})`);
    S.on = null; const c = await go(u, 'investor');
    ok(is(c, 'investor') && openOf(u).length === 1, 'D …and the next tap closes it and opens the right page'); }
  { const u = await fresh(), a = await go(u, 'pro'), n = S.pages.length; down('expire', 'retrieve');
    const b = await go(u, 'investor'), s = await go(u, 'pro');
    ok([b, s].every(r => r.status === 502 && r.error && !r.url) && S.pages.length === n && pageOf(a)?.status === 'open' && (await states(u)) === 'pro:open', `D Stripe unreachable: an explicit refusal for either tier, nothing changed (${b.status} ${b.error})`); }
  // §E retries: a crash between closing the page and recording it
  for (const tier of ['investor', 'pro']) {
    const u = await fresh(), a = await go(u, 'pro'); S.on = async (name) => { if (name === 'rpc:expire_checkout_attempt') throw new Error('database down'); };
    const b = await go(u, 'investor'); S.on = null;
    ok(b.status === 429 && openOf(u).length === 0 && S.pages.find(p => p.url === a.url)?.status === 'expired', 'E closed at Stripe but not recorded: refused, no page open');
    const c = await go(u, tier);
    ok(is(c, tier) && openOf(u).length === 1, `E …then a tap on ${tier} starts fresh (${c.status} ${c.error ?? ''})`); }
  // §F our record calls a page over after 30 minutes; at Stripe it is payable for 24 hours
  for (const [first, second] of [['pro', 'investor'], ['investor', 'pro'], ['pro', 'pro']]) {
    const u = await fresh(), a = await go(u, first); await age(u, 31);
    const b = await go(u, second);
    ok(is(b, second) && b.url !== a.url && S.pages.find(p => p.url === a.url)?.status === 'expired' && openOf(u).length === 1, `F ${first}, 31 minutes later ${second}: the old page is closed at Stripe before the new one opens`); }
  for (const second of ['investor', 'pro']) {
    const u = await fresh(), a = await go(u, 'pro'); await age(u, 31); pay(pageOf(a).id); const n = S.pages.length;
    const b = await go(u, second), c = await go(u, second);
    ok([b, c].every(r => r.url === RETURN_URL) && S.pages.length === n && !/creating|open/.test(await states(u)), `F paid after 31 minutes, webhook still out, then ${second}: no second purchase, and no attempt left hanging`); }
  { const u = await fresh(), a = await go(u, 'pro'); await age(u, 23 * 60); const b = await go(u, 'investor');
    ok(is(b, 'investor') && S.pages.find(p => p.url === a.url)?.status === 'expired' && openOf(u).length === 1, 'F a page opened 23 hours ago, still payable at Stripe, is closed too'); }
  { const u = await fresh(), a = await go(u, 'pro'); pay(pageOf(a).id); await age(u, 3.9 * 24 * 60); const n = S.pages.length, b = await go(u, 'investor');
    ok(b.url === RETURN_URL && S.pages.length === n, 'F paid, and Stripe still retrying the webhook almost 4 days after the page opened: no second purchase'); }
  { const u = await fresh(); await go(u, 'pro'); await age(u, 31); const n = S.pages.length; down('expire');
    const b = await go(u, 'investor');
    ok(b.status === 429 && S.pages.length === n && !/creating|open/.test(await states(u)), `F an old page Stripe cannot close: no new page, our claim released (${b.status} ${b.error})`); }
  { const u = await fresh(); await go(u, 'pro'); await age(u, 31); const n = S.pages.length; down('list');
    const b = await go(u, 'investor');
    ok(b.status === 502 && S.pages.length === n && !/creating|open/.test(await states(u)), `F Stripe cannot list the pages: no new page, our claim released (${b.status} ${b.error})`); }
  { const u = await fresh(), a = await go(u, 'pro'), sub = pay(pageOf(a).id); await age(u, 31); sub.status = 'canceled';
    const b = await go(u, 'investor');
    ok(is(b, 'investor'), 'F a page whose subscription has since ended blocks nothing'); }
  { const u = await fresh(); S.loseNextPage = true; const a = await go(u, 'pro'), b = await go(u, 'investor');
    ok(a.status === 502 && is(b, 'investor') && openOf(u).length === 1, 'F a page Stripe created while the connection dropped is closed on the next tap'); }
  { const u = await fresh(), a = await go(u, 'pro'), c = S.pages.find(p => p.url === a.url); await age(u, 60);
    for (let i = 0; i < 130; i++) S.pages.push({ ...c, id: `cs_old_${c.id}_${i}`, key: `old_${c.id}_${i}`, status: 'expired', created: c.created + 1 + i });
    const b = await go(u, 'investor');
    ok(is(b, 'investor') && c.status === 'expired', 'F the open page is found behind 130 newer ones (every page of Stripe\'s list is read)'); }
  { const u = await fresh(), a = await go(u, 'pro'); await age(u, 31); S.customers.delete(`cust-test-${u}`); const n = S.pages.length, m = S.made; down('rows:stripe_customers');   // Stripe forgets an idempotency key after a day
    const b = await go(u, 'investor');
    ok(b.status === 502 && S.pages.length === n && S.made === m && pageOf(a)?.status === 'open' && !/creating|open/.test(await states(u)), `F the customer lookup fails: no second Stripe customer, so no page that 3b could not see (${b.status} ${b.error})`); }
  { const u = await fresh(), v = await fresh(), a = await go(u, 'pro'); await go(v, 'investor'); await go(v, 'pro');
    ok(pageOf(a)?.status === 'open', 'F nobody else\'s page is ever touched'); }
  // §G races
  { const u = await fresh(), rs = await Promise.all([go(u, 'pro'), go(u, 'investor'), go(u, 'pro')]);
    ok(rs.filter(r => r.status === 200).length === 1 && rs.filter(r => r.status === 429).length === 2 && openOf(u).length === 1, `G three first taps at once: one page, the others are told one is starting (${rs.map(r => r.status).join()})`); }
  { const u = await fresh(); await go(u, 'pro');
    const rs = await Promise.all([go(u, 'investor'), go(u, 'investor'), go(u, 'pro')]);
    const ended = await go(u, 'investor');
    ok(rs.every(r => r.status === 200 || r.status === 429) && is(ended, 'investor') && openOf(u).length === 1, `G two switches and a same-tier tap at once, then Investor: one payable page, the right one (${rs.map(r => r.status).join()})`); }
  { const u = await fresh(), a = await go(u, 'pro'); let nested = null;   // another tap wins between our close and our claim
    S.on = async (name) => { if (name === 'rpc:expire_checkout_attempt' && !nested) { nested = 'running'; const on = S.on; S.on = null; await db.rpc('expire_checkout_attempt', { p_attempt: (await db.rpc('begin_checkout_attempt', { p_user: u, p_tier: 'investor' })).attempt_id, p_reason: 'expired' }); nested = await go(u, 'pro'); S.on = on; } };
    const b = await go(u, 'investor'); S.on = null;
    ok(!!nested && is(nested, 'pro') && b.status === 429 && openOf(u).length === 1 && S.pages.find(p => p.url === a.url).status === 'expired', `G another tap opened its page first: ours stands down instead of closing in circles (${b.status} ${b.error})`); }
  // §H random sequences: taps (some at once), payments, waits, lost connections and outages. The two laws hold throughout.
  let seed = 20261215; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const odds = []; let pagesMade = 0, paidCount = 0;
  for (let i = 0; i < rounds; i++) {
    const u = await fresh(), n0 = S.pages.length; let sub = null, bought = null;
    const buy = () => { const p = openOf(u)[0]; if (p && !sub) { sub = pay(p.id); bought = p.price === PRICE.pro ? 'pro' : 'investor'; } };
    for (let k = 0; k < 8; k++) {
      S.on = async (name) => { if (/^(expire|retrieve|list|create|subs\.list|rpc:(expire|finalize))/.test(name)) { const x = rnd(); if (x < 0.06) throw new Error('outage'); if (x > 0.97) { for (const p of S.pages.slice(n0)) p.user ??= u; buy(); } } };
      const t1 = rnd() < 0.5 ? 'pro' : 'investor', at = rnd();
      if (at < 0.08) S.loseNextPage = true;
      const rs = await Promise.all(rnd() < 0.3 ? [go(u, t1), go(u, other[t1])] : [go(u, t1)]);
      S.on = null; S.loseNextPage = false;
      for (const p of S.pages.slice(n0)) p.user ??= u;
      for (const r of rs) if (!(r.url ? r.url === RETURN_URL ? !!sub : !!pageOf(r) : [409, 429, 502, 500].includes(r.status))) odds.push(`${r.status} ${r.error ?? r.url}`);
      if (openOf(u).length > 1) odds.push(`${openOf(u).length} pages open`);
      const y = rnd(); if (y < 0.12) buy(); else if (y < 0.3) await age(u, 31);
    }
    if (sub) { paidCount++; await db.land(u, sub, bought); const r = await go(u, other[bought]); if (r.error !== 'plan_change_unavailable') odds.push(`after the webhook: ${r.error ?? r.url}`); }
    else { await age(u, 11); const r = await go(u, 'investor'); if (!is(r, 'investor')) odds.push(`no outage, no page: ${r.status} ${r.error}`); }
    pagesMade += S.pages.length - n0;
  }
  ok(odds.length === 0, `H ${rounds} random sequences (${pagesMade} pages, ${paidCount} purchases): every answer is a right one, and the next calm tap works (${[...new Set(odds)].slice(0, 3).join('; ')})`);
  ok(S.breaches.length === 0, `H in every scenario above: never two payable pages, never two live subscriptions, never a page for a customer who already pays (${[...new Set(S.breaches)].slice(0, 4).join('; ')}${S.breaches.length ? `; ${S.breaches.length} in all` : ''})`);
}
