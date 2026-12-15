// DF-CHECKOUT-REUSE (2026-12-15, LOCAL; nothing deployed) · one payable page per user, always for the tier they tapped.
// Run: node tests/checkoutreuse.test.mjs
// Before: begin_checkout_attempt (0009) answers "reuse" for the user's open page whatever its tier, and checkout sent them
// back to it: open Pro, go back, tap Investor, and the Pro page opened. Our record also calls a page over after 30 minutes
// while Stripe keeps it payable for 24 hours, so a later tap could open a second payable page beside it.
// §A–§H play the REAL checkout function (tests/_checkoutreuse_world.mjs). §S pins what those scenarios rest on.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCheckout, modelDb, scenarios, RETURN_URL } from './_checkoutreuse_world.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rd = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0; const fails = [];
const ok = (c, label) => { if (c) pass++; else { fail++; fails.push(label); } };

await scenarios({ tap: await loadCheckout(root), db: modelDb(), ok });

const co = rd('supabase/functions/checkout/index.ts');
const migs = readdirSync(join(root, 'supabase/migrations')).filter(f => f.endsWith('.sql'));
ok(migs.filter(f => /function public\.(begin|finalize|expire)_checkout_attempt/.test(rd('supabase/migrations/' + f))).join() === '0009_wave5_stripe_runtime.sql',
  'S1 the attempt functions are still 0009\'s: the model in _checkoutreuse_world.mjs follows them (a redefinition must update it and re-run the real-SQL proof)');
ok(co.includes(`const PAID_RETURN = '${RETURN_URL}';`) && co.includes(`success_url: '${RETURN_URL}',`),
  'S2 a paid old page answers with the very address Stripe returns a paying customer to');
const ret = rd('docs/src/js/main.js').match(/function handleCheckoutReturn\(\) \{[\s\S]*?\n\}/)?.[0] ?? '';
ok(/flag !== 'success'\) return;[\s\S]*invoke\('reconcile'[\s\S]*syncEntitlement\(\)[\s\S]*refreshTierUI\(\)/.test(ret),
  'S3 …where the app reconciles with Stripe and shows the plan the account really has');
const create = co.indexOf('stripe.checkout.sessions.create('), sweep = co.indexOf('stripe.checkout.sessions.list({');
ok((co.match(/checkout\.sessions\.create\(/g) || []).length === 1 && sweep > 0 && sweep < create && !/await service\.(from|rpc)\(/.test(co.slice(sweep, create).split('\n    }\n').pop()),
  'S4 one place opens a page, and nothing stands between the look at Stripe\'s pages and that');
ok(!/expires_at/.test(co.slice(create)), 'S5 a page still keeps Stripe\'s own 24 hours: account deletion (R4-1) and the 4-day look-back rely on it');

if (fails.length) console.log('FAILED:\n  ✗ ' + fails.join('\n  ✗ '));
console.log(`checkoutreuse: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
