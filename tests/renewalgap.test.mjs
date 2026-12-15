// DF-RENEWAL-GAP (2026-12-15, LOCAL; nothing deployed) · a renewal never costs a subscriber their plan, or buys a second one.
// Run: node tests/renewalgap.test.mjs
// Before: the plan check counts a paid grant only until its stored period end, and Stripe tells us about a renewal a little
// after that. In between, a paying subscriber was Free, and could buy a second subscription.
// Now (Aaron, 2026-12-15): 24 hours of grace for a subscription Stripe will renew, none for one that is set to end; and
// checkout asks Stripe for the customer's subscriptions before it opens a page.
// §1–§9 play a subscriber's billing life through the REAL checkout, webhook and reconcile functions. §D is the date rule,
// §S what it rests on.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadBilling, loadCheckout, modelDb } from './_checkoutreuse_world.mjs';
import { renewalScenarios } from './_renewalgap_scenarios.mjs';
import { accessEndIso, mapSubscriptionToGrant, NORMALIZATION, RENEWAL_GRACE_S } from '../supabase/functions/_shared/stripe_normalize.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rd = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0; const fails = [];
const ok = (c, label) => { if (c) pass++; else { fail++; fails.push(label); } };

await renewalScenarios({ tap: await loadCheckout(root), ...(await loadBilling(root)), db: modelDb(), ok });

// ── §D the date ─────────────────────────────────────────────────────────────────────────────────────────────────
const END = 1798797600, H = 3600, iso = (s) => new Date(s * 1000).toISOString();
const extra = (fields) => Date.parse(accessEndIso({ cancel_at_period_end: false, cancel_at: null, ...fields }, iso(END))) / 1000 - END;
ok(RENEWAL_GRACE_S === 24 * H && extra({}) === 24 * H, 'D1 a subscription Stripe will renew: exactly 24 hours past its period end');
ok(extra({ cancel_at_period_end: true }) === 0 && extra({ cancel_at: END }) === 0 && extra({ cancel_at: END - 5 * 24 * H }) === 0, 'D2 set to end at or before the period end, either way Stripe records it: nothing');
ok(extra({ cancel_at: END + 6 * H }) === 6 * H && extra({ cancel_at: END + 40 * 24 * H }) === 24 * H, 'D3 set to end later: the grace never runs past that date, and never past 24 hours');
ok([undefined, null, 'false', 0].every(v => extra({ cancel_at_period_end: v }) === 0) && [undefined, '', '1798797600', false].every(v => extra({ cancel_at: v }) === 0), 'D4 Stripe does not plainly say it will renew: nothing');
const cfg = { priceInvestorMonthly: 'p', priceProMonthly: 'q', graceMaxDays: 28 };
const stored = (status) => mapSubscriptionToGrant({ id: 's', status, customer: 'c', livemode: true, cancel_at_period_end: false, cancel_at: null, items: { data: [{ price: { id: 'p' }, current_period_end: END }] } }, cfg).args.p_period_end;
ok(Object.keys(NORMALIZATION).concat('new_status').every(s => stored(s) === iso(s === 'active' ? END + 24 * H : END)), 'D5 only "active" gets it: every other Stripe status keeps its own date');

// ── §S what it rests on ─────────────────────────────────────────────────────────────────────────────────────────
const files = (dir) => readdirSync(join(root, dir), { recursive: true }).map(f => `${dir}/${String(f).replaceAll('\\', '/')}`).filter(f => /\.(ts|mjs|js|html)$/.test(f));
const readers = [...files('supabase/functions'), ...files('docs')].filter(f => !f.startsWith('docs/vendor/') && /current_period_end/.test(rd(f).replace(/\/\/[^\n]*/g, ''))).sort();
ok(readers.join() === 'supabase/functions/_shared/stripe_normalize.mjs,supabase/functions/checkout/index.ts' && /current_period_end\.gt\.\$\{nowIso\}/.test(rd('supabase/functions/checkout/index.ts')),
  'S1 the stored date is only ever compared with now: nothing shows it to anyone as a billing date (' + readers.join(', ') + ')');
const resolver = rd('supabase/migrations/0008_wave5_entitlement_grants.sql');
ok(/g\.source = 'stripe' and g\.status = 'active'\s+and g\.current_period_end is not null and g\.current_period_end > now\(\)/.test(resolver) && /g\.source = 'comp' and g\.status = 'active'\s+and \(g\.current_period_end is null or g\.current_period_end > now\(\)\)/.test(resolver),
  'S2 the plan check itself is 0008\'s, for paid and complimentary grants alike: no migration was needed');
const co = rd('supabase/functions/checkout/index.ts'), subs = co.indexOf('stripe.subscriptions.list('), open = co.indexOf('stripe.checkout.sessions.create(');
ok(subs > co.indexOf('stripe.checkout.sessions.list({') && subs < open && (co.match(/subscriptions\.list\(/g) || []).length === 1, 'S3 the order: close old pages, ask for subscriptions, then open a page. A page paid in between would already be closed');

if (fails.length) console.log('FAILED:\n  ✗ ' + fails.join('\n  ✗ '));
console.log(`renewalgap: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
