// DF-RENEWAL-GAP · a subscriber's billing life, played through the REAL checkout, stripe-webhook and reconcile functions
// in the world of _checkoutreuse_world.mjs. The database is a parameter: the model in the suite, real SQL in the proof.
import { S, pay, live, openPages, RETURN_URL, PRICE } from './_checkoutreuse_world.mjs';

const HOUR = 3600, DAY = 24 * HOUR;
export async function renewalScenarios({ tap, send, reconcile, db, ok }) {
  S.db = db;
  let ev = 0;
  const now = () => Math.floor(Date.now() / 1000);
  const other = { pro: 'investor', investor: 'pro' };
  const fresh = async () => { S.on = null; return db.addUser(); };
  const item = (sub) => sub.items.data[0];
  const event = (type, sub, id = `evt_${++ev}`) => send(id, type, type.startsWith('invoice.') ? { object: 'invoice', parent: { subscription_details: { subscription: sub.id } } } : { id: sub.id, object: 'subscription' });
  // Time passes: everything DealFit and Stripe hold for this person moves into the past.
  const wait = async (u, sub, s) => { await db.shift(u, s); for (const p of S.pages) if (p.customer === sub?.customer) p.created -= s;   // (a page stands in for a subscription here: both name the customer)
    for (const x of S.subs) if (x.customer === sub?.customer) { item(x).current_period_end -= s; if (x.cancel_at) x.cancel_at -= s; } };
  const toEnd = (u, sub, past) => wait(u, sub, item(sub).current_period_end - now() + past);   // …until `past` seconds after the period ends
  const renews = (sub) => { item(sub).current_period_end += 30 * DAY; };                        // Stripe's side of a renewal
  const buy = async (tier = 'investor') => { const u = await fresh(); await tap(u, tier); const sub = pay(S.pages.at(-1).id); await event('customer.subscription.created', sub); return { u, sub }; };
  const free = async (u) => (await db.tier(u)) === 'starter';
  const hold = (n) => S.pages.length === n;
  // Stripe's page for a subscription, and the way back from it: the plain app, never the address that calls reconcile.
  const portal = (r, sub) => r.status === 200 && r.url === `https://billing.stripe.test/${sub.customer}` && S.portalReturn === 'https://dealfit.clearpathcapfunding.com/';
  const opens = (r, tier) => r.status === 200 && S.pages.at(-1).url === r.url && S.pages.at(-1).price === PRICE[tier];
  const none = async (u) => !(await db.attempts(u)).some(a => a.state === 'creating' || a.state === 'open');

  // §1 renewals, on time and late
  for (const tier of ['investor', 'pro']) {
    const { u, sub } = await buy(tier), n = S.pages.length;
    await toEnd(u, sub, 1);
    const gap = await db.tier(u), a = await tap(u, other[tier]), b = await tap(u, tier);
    ok(gap === tier && [a, b].every(r => r.status === 409 && r.error === 'plan_change_unavailable') && hold(n), `1 ${tier}, one second after the period ends, no event yet: still ${tier}, and neither plan can be bought (${gap}; ${a.error ?? a.url})`);
    renews(sub); const r = await event('customer.subscription.updated', sub); await event('invoice.paid', sub);
    ok(r === '200 ok' && (await db.tier(u)) === tier && (await db.grants(u)).length === 1, `1 …the renewal arrives: ${tier} goes on, on the same single grant`);
    await toEnd(u, sub, -60); const before = await db.tier(u); await wait(u, sub, 61 + 23 * HOUR); const during = await db.tier(u);
    ok(before === tier && during === tier, '1 …and the next month ends with the same grace'); }
  { const { u, sub } = await buy('investor'), n = S.pages.length;
    await toEnd(u, sub, DAY - 120); renews(sub); const inside = await db.tier(u);
    await wait(u, sub, 240); const after = await db.tier(u);
    ok(inside === 'investor' && after === 'starter', `2 a lost renewal event: the plan holds for 24 hours, then ends (${inside} → ${after})`);
    const rs = await Promise.all([tap(u, 'pro'), tap(u, 'investor'), tap(u, 'pro')]), later = await tap(u, 'pro');
    ok(rs.every(r => r.url === RETURN_URL || r.status === 429) && rs.some(r => r.url === RETURN_URL) && later.url === RETURN_URL && hold(n) && await none(u), `2 …the grace is over and Stripe still has the subscription: three taps at once and one more open no page (${rs.map(r => r.url ? 'return' : r.status).join()})`);
    const rec = await reconcile(u);
    ok(rec.reconciled === 1 && (await db.tier(u)) === 'investor' && (await db.grants(u)).length === 1, '2 …and the return address reconciles: the plan is back, on the same grant');
    const late = await event('customer.subscription.updated', sub);
    ok(/^200/.test(late) && (await db.tier(u)) === 'investor', '2 …the late event changes nothing'); }
  // §3 failed payments
  { const { u, sub } = await buy('pro'), n = S.pages.length;
    await toEnd(u, sub, HOUR); renews(sub); sub.status = 'past_due'; await event('invoice.payment_failed', sub);
    const g = (await db.grants(u))[0], t = await db.tier(u);
    ok(t === 'pro' && g.status === 'grace' && Math.abs(Date.parse(g.current_period_end) / 1000 - item(sub).current_period_end) < 2, '3 a failed renewal payment: the existing 28-day grace, not a day more on the period');
    await wait(u, sub, 28 * DAY - 120); const held = await db.tier(u); await event('invoice.payment_failed', sub); await wait(u, sub, 240);
    ok(held === 'pro' && await free(u), '3 …which still ends after 28 days, and a repeated failure does not restart it');
    const r = await tap(u, 'pro');
    ok(portal(r, sub) && hold(n) && await none(u), `3 …then a tap leads to Stripe's page for the subscription they have, not to a second one (${r.url ?? r.error})`);
    sub.status = 'unpaid'; await event('customer.subscription.updated', sub); const s = await tap(u, 'investor');
    ok(await free(u) && portal(s, sub) && hold(n), '3 …the same once Stripe marks it unpaid');
    sub.status = 'active'; await event('invoice.paid', sub);
    ok((await db.tier(u)) === 'pro', '3 …and paying there brings the plan back'); }
  { const { u, sub } = await buy('investor'), n = S.pages.length;
    await toEnd(u, sub, HOUR); renews(sub); sub.status = 'past_due'; await wait(u, sub, DAY);
    const r = await tap(u, 'investor');
    ok(await free(u) && portal(r, sub) && hold(n), '3 the failure event is lost too: a day of grace, then Free, and still no second subscription'); }
  // §4 cancellations get no grace
  for (const [name, set, ends] of [['canceled at period end (classic billing)', (s) => { s.cancel_at_period_end = true; }], ['canceled in the portal (flexible billing: cancel_at = the period end)', (s) => { s.cancel_at = item(s).current_period_end; }]]) {
    const { u, sub } = await buy('investor'); set(sub); await event('customer.subscription.updated', sub);
    await toEnd(u, sub, -60); const before = await db.tier(u); await wait(u, sub, 61);
    ok(before === 'investor' && await free(u), `4 ${name}: the plan runs to the last paid minute and not a second longer, even before Stripe's final event`);
    sub.status = 'canceled'; const fin = await event('customer.subscription.deleted', sub), r = await tap(u, 'pro');
    ok(/^200/.test(fin) && await free(u) && opens(r, 'pro') && openPages(sub.customer).length === 1, '4 …and once it is over they can subscribe again'); }
  { const { u, sub } = await buy('pro'); sub.cancel_at_period_end = true; await event('customer.subscription.updated', sub); sub.cancel_at_period_end = false; await event('customer.subscription.updated', sub);
    await toEnd(u, sub, HOUR);
    ok((await db.tier(u)) === 'pro', '4 a cancellation taken back: the grace is back too'); }
  { const { u, sub } = await buy('pro'); sub.cancel_at = item(sub).current_period_end + 6 * HOUR; await event('customer.subscription.updated', sub);
    await toEnd(u, sub, 5 * HOUR); const t = await db.tier(u); await wait(u, sub, 2 * HOUR);
    ok(t === 'pro' && await free(u), '4 set to end six hours into the next period: the grace stops there'); }
  { const { u, sub } = await buy('pro'); await wait(u, sub, 10 * DAY); sub.status = 'canceled'; await event('customer.subscription.deleted', sub);
    ok(await free(u), '4 canceled at once (a refund, for example): Free at once, mid-period'); await toEnd(u, sub, HOUR); ok(await free(u), '4 …and nothing comes back at the period end'); }
  // …and inside the 24 hours, whatever ends a plan today still ends it at once
  for (const [what, status, type] of [['canceled at once, as after a refund or a lost dispute', 'canceled', 'customer.subscription.deleted'], ['the renewal goes unpaid', 'unpaid', 'customer.subscription.updated'], ['paused', 'paused', 'customer.subscription.updated']]) {
    const { u, sub } = await buy('investor'); await toEnd(u, sub, HOUR); const before = await db.tier(u); sub.status = status; await event(type, sub);
    ok(before === 'investor' && await free(u), `4 one hour into the grace, ${what}: Free at once`); }
  { const { u, sub } = await buy('investor'); await toEnd(u, sub, HOUR); const a = await event('charge.refunded', sub), b = await event('charge.dispute.created', sub);
    ok([a, b].every(r => r === '200 ignored') && (await db.tier(u)) === 'investor', '4 a refund or a dispute on its own changes nothing, as today: the plan ends when the subscription does'); }
  { const { u, sub } = await buy('investor'); await toEnd(u, sub, HOUR); await db.revoke(u);
    const a = await free(u), n = S.pages.length, r = await tap(u, 'pro');
    ok(a && portal(r, sub) && hold(n) && await free(u) && (await db.grants(u))[0].status === 'revoked', `5 revoked by the owner inside the grace: Free at once; a tap leads to Stripe's page for the subscription, never to the reconcile that would undo it (${r.url ?? r.error})`);
    S.on = async (name) => { if (name === 'rows:entitlement_grants' && S.calls.includes('subs.list:' + sub.customer, from)) throw new Error('database down'); }; const from = S.calls.length;
    const s = await tap(u, 'pro'); S.on = null;
    ok(s.status === 502 && hold(n) && await none(u), `5 …and if our record cannot say whether it was revoked: refused (${s.status} ${s.error})`); }
  { const { u, sub } = await buy('investor'); await db.revoke(u); const n = S.pages.length, r = await tap(u, 'investor');
    ok(portal(r, sub) && hold(n) && await free(u), '5 revoked on the day it was bought: the same, whatever the paid page still says'); }
  { const { u, sub } = await buy('investor'); await db.revoke(u); sub.status = 'canceled';   // revoked, and ended at Stripe too
    const a = await tap(u, 'pro'), url = S.pages.at(-1).url, next = pay(S.pages.at(-1).id), n = S.pages.length; await event('customer.subscription.created', next); await toEnd(u, next, 2 * DAY); const r = await tap(u, 'pro');
    ok(a.url === url && next.price === PRICE.pro && r.url === RETURN_URL && hold(n), `5 an earlier revoked subscription says nothing about a new one: it can be bought, and its own answer is the return address (${r.url ?? r.error})`); }
  { const u = await fresh(); await tap(u, 'pro'); const p = S.pages.at(-1); p.status = 'complete'; await wait(u, p, 31 * 60); const n = S.pages.length, r = await tap(u, 'investor');
    ok(r.url === RETURN_URL && hold(n) && await none(u), '5 a finished page whose subscription does not exist yet (the payment is still settling): no second page'); }
  // §6 duplicate and out-of-order events
  { const { u, sub } = await buy('investor'); await toEnd(u, sub, 60); renews(sub);
    const a = await event('customer.subscription.updated', sub, 'evt_twice'), g1 = JSON.stringify(await db.grants(u)), b = await event('customer.subscription.updated', sub, 'evt_twice'), c = await event('invoice.paid', sub), g2 = await db.grants(u);
    ok(a === '200 ok' && b === '200 ok (dup)' && /^200/.test(c) && g2.length === 1 && g2[0].current_period_end === JSON.parse(g1)[0].current_period_end, '6 the same event twice, then another for the same renewal: one grant, one end date, one day of grace (never two)');
    sub.status = 'canceled'; await event('customer.subscription.deleted', sub); const d = await event('customer.subscription.updated', sub, 'evt_old');
    ok(/^200/.test(d) && await free(u), '6 an older event arriving after the end brings nothing back'); }
  // §7 what Stripe says, status by status, when our own record is behind
  for (const status of ['active', 'trialing', 'past_due', 'unpaid', 'paused', 'incomplete', 'a_status_stripe_adds_later', 'canceled', 'incomplete_expired']) {
    const { u, sub } = await buy('investor'); await toEnd(u, sub, 2 * DAY); sub.status = status; const n = S.pages.length, r = await tap(u, 'pro');
    const right = status === 'active' ? r.url === RETURN_URL && hold(n) : live(sub) ? portal(r, sub) && hold(n) : opens(r, 'pro');
    ok(right && (await none(u)) === live(sub), `7 Stripe says ${status}: ${status === 'active' ? 'the return address' : live(sub) ? 'Stripe\'s page for it' : 'over, so a new page opens'} (${r.url ?? r.error})`); }
  { const { u, sub } = await buy('investor'); await toEnd(u, sub, 2 * DAY);
    for (let i = 0; i < 120; i++) S.subs.push({ ...sub, id: `${sub.id}_old_${i}`, status: 'canceled', items: { data: [{ ...item(sub) }] } });
    const n = S.pages.length, r = await tap(u, 'pro');
    ok(r.url === RETURN_URL && hold(n), '7 a running subscription is found behind 120 finished ones'); }
  // §8 Stripe cannot say: nothing opens, and the next tap works
  for (const [what, status, down] of [['the subscription list', 'canceled', 'subs.list'], ['its page for the subscription', 'unpaid', 'portal']]) {
    const { u, sub } = await buy('investor'); await toEnd(u, sub, 2 * DAY); sub.status = status; const n = S.pages.length;
    S.on = async (name) => { if (name === down) throw new Error('Stripe is unreachable'); };
    const r = await tap(u, 'pro'); S.on = null;
    ok(r.status === 502 && !r.url && hold(n) && await none(u), `8 Stripe cannot give ${what}: refused, no page, no claim left hanging (${r.status} ${r.error})`);
    const again = await tap(u, 'pro');
    ok(status === 'canceled' ? opens(again, 'pro') : portal(again, sub), '8 …and the next tap gets its answer'); }
  { const { u, sub } = await buy('investor'); await toEnd(u, sub, 2 * DAY); sub.status = 'canceled'; const n = S.pages.length;
    S.on = async (name) => { if (name === 'subs.list' || name === 'rpc:expire_checkout_attempt') throw new Error('both are down'); };
    const a = await tap(u, 'pro'); S.on = null; const b = await tap(u, 'pro'); await wait(u, sub, 601); const c = await tap(u, 'pro');
    ok(a.status === 502 && b.status === 429 && openPages(sub.customer).length === 1 && S.pages.length === n + 1 && opens(c, 'pro'), `8 the worst case, our own database down as well so the claim stays: ten minutes later the page opens (${a.status}, ${b.status}, ${c.status})`); }
  { const u = await fresh(), n = S.pages.length, made = S.made; S.on = async (name) => { if (name === 'rpc:upsert_stripe_customer') throw new Error('database down'); };
    const a = await tap(u, 'investor'); S.on = null; const claim = await none(u), b = await tap(u, 'investor');
    ok(a.status === 502 && a.error === 'stripe_create_failed' && claim && opens(b, 'investor') && S.pages.length === n + 1 && S.made === made + 1, `8 a first purchase whose Stripe customer cannot be saved: refused before a page opens, and the next tap opens it on the same customer (${a.status} ${a.error})`);
    const sub = pay(S.pages.at(-1).id); await event('customer.subscription.created', sub); await toEnd(u, sub, 25 * HOUR); const m = S.pages.length, r = await tap(u, 'pro');
    ok(r.url === RETURN_URL && S.pages.length === m, '8 …so a month later, with the renewal event lost, that subscription is found and no second one can be bought'); }
  // §9 complimentary access is untouched
  { const u = await fresh(), soon = new Date(Date.now() + HOUR * 1e3).toISOString(); await db.comp(u, 'investor', soon);
    const t = await db.tier(u), same = await tap(u, 'investor'), up = await tap(u, 'pro');
    ok(t === 'investor' && same.status === 409 && same.error === 'already_entitled' && opens(up, 'pro'), `9 complimentary Investor: Investor is refused and Pro can be bought, as before (${same.error}; ${up.status})`);
    await db.shift(u, HOUR + 1);
    ok(await free(u), '9 …and it ends exactly at its own date: no renewal grace for complimentary access'); }
  { const { u, sub } = await buy('investor'); await db.comp(u, 'pro', null); const g = JSON.stringify((await db.grants(u)).filter(x => x.source === 'comp'));
    await toEnd(u, sub, 2 * DAY); renews(sub); await event('customer.subscription.updated', sub); await reconcile(u);
    ok((await db.tier(u)) === 'pro' && JSON.stringify((await db.grants(u)).filter(x => x.source === 'comp')) === g, '9 a complimentary grant beside a paid one is never written'); }
  ok(S.breaches.length === 0, `L throughout: never two payable pages, never two live subscriptions, never a page for a customer who already has one (${[...new Set(S.breaches)].slice(0, 4).join('; ')})`);
}
