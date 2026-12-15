// DF-CHECKOUT-REUSE, DF-RENEWAL-GAP and DF-FN-PIN (2026-12-15) · RE-PIN of four billing files for every suite that pins them byte for
// byte (designsystem E1, native E7, signinsheet F1, striperatchet R8b, compslotfk K6b). GENERATED from the real diff against
// 3193738 (LF); regenerate, never hand-edit. Why they changed:
//   checkout/index.ts: begin_checkout_attempt (0009) answers "reuse" for the user's open page whatever its tier, and checkout
//     sent them back to it, so a tap on Investor opened Pro. Now it closes the other page at Stripe first, and asks Stripe for
//     this customer's pages and subscriptions before it opens one (law: tests/checkoutreuse, tests/renewalgap).
//   _shared/stripe_normalize.mjs: a subscription Stripe will renew keeps its plan for 24 hours past the period end, while
//     the renewal event is on its way; one that is set to end does not (Aaron, 2026-12-15; law: tests/renewalgap).
//   checkout, stripe-webhook and reconcile: the supabase-js import names one exact version (law: tests/functionpins).
// Undo exactly these edits, each occurring once; what is left must be the base text. No other file under supabase/ changed.
export const CHECKOUT = 'supabase/functions/checkout/index.ts';
export const CHECKOUT_REUSE_SWAPS = {
 "supabase/functions/checkout/index.ts": [
  [
   "import Stripe from 'npm:stripe@22.5.0';\nimport { createClient } from 'npm:@supabase/supabase-js@2.117.2';\nimport { loadConfig } from '../_shared/stripe_config.mjs';",
   "import Stripe from 'npm:stripe@22.5.0';\nimport { createClient } from 'npm:@supabase/supabase-js@2';\nimport { loadConfig } from '../_shared/stripe_config.mjs';"
  ],
  [
   "\n// DF-CHECKOUT-REUSE: one payable page per user, always for the tier they tapped.\n// A paid page's own return address: the app reconciles with Stripe there and shows the plan the account really has.\nconst PAID_RETURN = 'https://dealfit.clearpathcapfunding.com/?checkout=success';\n// How far back a page can still matter: payable for 24 hours (Stripe's default), and once paid, Stripe retries the\n// webhook that tells us for 3 days.\nconst PAGE_WINDOW_S = 4 * 86400;\n// Stripe's two final subscription states. In any other, the subscription exists and can still charge.\nconst SUB_OVER = ['canceled', 'incomplete_expired'];\n// The answer an old page forces, or null to go on. Only 'expired' goes on: Stripe closed that page for good. 'complete'\n// is paid or being paid. Anything else may still be payable, so no second page opens.\nconst pageStops = (status: string | null) =>\n  status === 'expired' ? null : status === 'complete' ? json(200, { url: PAID_RETURN }) : json(429, { error: 'attempt_in_flight' });\n\nDeno.serve(async (req) => {",
   "\nDeno.serve(async (req) => {"
  ],
  [
   "  //    gate → same-tier law → one live attempt per user).\n  // DF-CHECKOUT-REUSE: 'reuse' names the user's open attempt WHATEVER its tier. Same tier: the same page, as before.\n  // Otherwise close that page at Stripe first, then expire the attempt and claim again. Stripe settles every race: it\n  // closes only an open page, and a closed page can never be paid.\n  const closePage = async (id: string) => {\n    try { return (await stripe.checkout.sessions.expire(id)).status; }\n    catch { return (await stripe.checkout.sessions.retrieve(id)).status; }   // not closed: what is it now?\n  };\n  let begin;\n  for (let pass = 1; ; pass++) {\n    const { data, error } = await service.rpc('begin_checkout_attempt', { p_user: user.id, p_tier: tier });\n    if (error) return json(500, { error: 'attempt_begin_failed' });\n    begin = data;\n    if (begin.outcome !== 'reuse') break;\n    try {\n      if (begin.tier === tier) {\n        const existing = await stripe.checkout.sessions.retrieve(begin.session_id);\n        if (existing.url && existing.status === 'open') return json(200, { url: existing.url });\n      }\n      if (pass === 2) return json(429, { error: 'attempt_in_flight' });   // another tap opened its page first\n      const stop = pageStops(await closePage(begin.session_id));\n      if (stop) return stop;   // the attempt stays: the webhook completes it, or the next tap closes it\n    } catch {\n      return json(502, { error: 'stripe_unavailable' });\n    }\n    await service.rpc('expire_checkout_attempt', { p_attempt: begin.attempt_id, p_reason: 'expired' });\n  }\n",
   "  //    gate → same-tier law → one live attempt per user).\n  const { data: begin, error: beginErr } = await service.rpc('begin_checkout_attempt', {\n    p_user: user.id, p_tier: tier,\n  });\n  if (beginErr) return json(500, { error: 'attempt_begin_failed' });\n"
  ],
  [
   "      return json(409, { error: 'already_entitled', effective_tier: begin.effective_tier });\n    case 'busy':",
   "      return json(409, { error: 'already_entitled', effective_tier: begin.effective_tier });\n    case 'reuse':\n      { // Converge on the existing open session.\n        const existing = await stripe.checkout.sessions.retrieve(begin.session_id);\n        if (existing?.url && existing.status === 'open') return json(200, { url: existing.url });\n        // Stale on Stripe's side: expire our attempt; caller retries fresh.\n        await service.rpc('expire_checkout_attempt', { p_attempt: begin.attempt_id, p_reason: 'expired' });\n        return json(409, { error: 'retry' });\n      }\n    case 'busy':"
  ],
  [
   "    // step 1b from the same payment_config row this request already gated on.\n    const { data: mapped, error: mapErr } = await service.from('stripe_customers')\n      .select('stripe_customer_id').eq('user_id', user.id).eq('mode', mode).maybeSingle();\n    if (mapErr) throw new Error('customer_lookup_failed');   // a second customer would hide the first one's pages (3b)\n    let customerId = mapped?.stripe_customer_id;",
   "    // step 1b from the same payment_config row this request already gated on.\n    const { data: mapped } = await service.from('stripe_customers')\n      .select('stripe_customer_id').eq('user_id', user.id).eq('mode', mode).maybeSingle();\n    let customerId = mapped?.stripe_customer_id;"
  ],
  [
   "      customerId = customer.id;\n      const { error: saveErr } = await service.rpc('upsert_stripe_customer', { p_user: user.id, p_mode: mode, p_customer_id: customerId });\n      if (saveErr) throw new Error('customer_save_failed');   // unsaved, a later 3b and 3c would not see what is bought on it\n    }\n\n    // 3b. DF-CHECKOUT-REUSE: our record calls a page over after 30 minutes, but Stripe keeps it payable for 24 hours, and\n    // one just paid may not have reached us. So Stripe is asked for this customer's pages before another opens: an open\n    // one is closed first; a finished one that has no subscription yet is still being paid, and ends the request. Once\n    // it has one, 3c decides by that.\n    for await (const page of stripe.checkout.sessions.list({\n      customer: customerId, created: { gte: Math.floor(Date.now() / 1000) - PAGE_WINDOW_S }, limit: 100,\n    })) {\n      const paying = page.status === 'complete' && !page.subscription;\n      const stop = page.status === 'open' ? pageStops(await closePage(page.id)) : paying ? pageStops('complete') : null;\n      if (stop) {\n        await service.rpc('expire_checkout_attempt', { p_attempt: begin.attempt_id, p_reason: 'expired' });\n        return stop;\n      }\n    }\n\n    // 3c. DF-RENEWAL-GAP: one subscription per customer. Our record can lag behind Stripe (a renewal, a lost webhook), so\n    // Stripe has the last word before a page opens. An active one gets a paid page's answer: the app reconciles there, and\n    // the plan comes back. Any other that is not over (past due, unpaid, paused…) goes to Stripe's own page for it, where\n    // the customer can pay or cancel: never a second one beside it. So does one whose plan the owner revoked: reconcile\n    // would undo that. If Stripe or our record cannot say, the catch below refuses.\n    for await (const sub of stripe.subscriptions.list({ customer: customerId, status: 'all', limit: 100 })) {\n      if (SUB_OVER.includes(sub.status)) continue;\n      const { data: revoked, error: revokedErr } = await service.from('entitlement_grants').select('id').eq('source', 'stripe')\n        .eq('user_id', user.id).eq('stripe_subscription_id', sub.id).eq('status', 'revoked').limit(1);\n      if (revokedErr) throw new Error('grant_lookup_failed');\n      const url = sub.status === 'active' && !revoked.length ? PAID_RETURN : (await stripe.billingPortal.sessions.create({\n        customer: customerId, return_url: 'https://dealfit.clearpathcapfunding.com/',\n      })).url;\n      await service.rpc('expire_checkout_attempt', { p_attempt: begin.attempt_id, p_reason: 'expired' });\n      return json(200, { url });\n    }",
   "      customerId = customer.id;\n      await service.rpc('upsert_stripe_customer', { p_user: user.id, p_mode: mode, p_customer_id: customerId });\n    }"
  ]
 ],
 "supabase/functions/_shared/stripe_normalize.mjs": [
  [
   "\n// ── renewal grace: 24 hours (DF-RENEWAL-GAP; Aaron, 2026-12-15) ──────────────\n// Stripe renews at the period end and tells us a little later. Until then the\n// stored end was already past: a paying subscriber fell to Free and could buy a\n// second plan.\n// THE STORED DATE MEANS \"ACCESS THROUGH\", NOT STRIPE'S PERIOD END: for a paid\n// grant, entitlement_grants.current_period_end is a day past the period when\n// Stripe will renew the subscription. Never show it, or bill by it. Its readers\n// (0008's plan check, checkout's paid guard, 0017's same-state test, 0021's\n// paying count) only ask whether it is ahead of an instant, or unchanged. It\n// depends on the subscription alone, so webhook and reconcile write the same.\n// Nothing extra once an end is scheduled, in either of\n// Stripe's two ways: cancel_at_period_end, or cancel_at (the portal's way under\n// flexible billing; a later date caps the day). Both must be plainly unset for\n// the full day. Only 'active' comes here: past_due has its own grace_until, and\n// an ended state denies the plan whatever the date.\nexport const RENEWAL_GRACE_S = 24 * 3600;\nexport function accessEndIso(subscription, periodEndIso) {\n  const end = Date.parse(periodEndIso) / 1000;\n  const { cancel_at_period_end: atPeriodEnd, cancel_at: at } = subscription;\n  const stop = atPeriodEnd !== false ? end : at === null ? Infinity : typeof at === 'number' ? at : end;\n  return new Date(Math.max(end, Math.min(end + RENEWAL_GRACE_S, stop)) * 1000).toISOString();\n}\n\n// ── price → tier (server-controlled; client-supplied values never trusted) ───",
   "\n// ── price → tier (server-controlled; client-supplied values never trusted) ───"
  ],
  [
   "      p_normalized: norm.normalized,\n      p_period_end: !period.ok ? null\n        : norm.normalized === 'active' ? accessEndIso(subscription, period.periodEndIso) : period.periodEndIso,\n      p_livemode: subscription.livemode === true,",
   "      p_normalized: norm.normalized,\n      p_period_end: period.ok ? period.periodEndIso : null,\n      p_livemode: subscription.livemode === true,"
  ]
 ],
 "supabase/functions/stripe-webhook/index.ts": [
  [
   "import Stripe from 'npm:stripe@22.5.0';\nimport { createClient } from 'npm:@supabase/supabase-js@2.117.2';\nimport { loadConfig } from '../_shared/stripe_config.mjs';",
   "import Stripe from 'npm:stripe@22.5.0';\nimport { createClient } from 'npm:@supabase/supabase-js@2';\nimport { loadConfig } from '../_shared/stripe_config.mjs';"
  ]
 ],
 "supabase/functions/reconcile/index.ts": [
  [
   "import Stripe from 'npm:stripe@22.5.0';\nimport { createClient } from 'npm:@supabase/supabase-js@2.117.2';\nimport { loadConfig } from '../_shared/stripe_config.mjs';",
   "import Stripe from 'npm:stripe@22.5.0';\nimport { createClient } from 'npm:@supabase/supabase-js@2';\nimport { loadConfig } from '../_shared/stripe_config.mjs';"
  ]
 ]
};
export function checkoutReuseUndo(text, path = CHECKOUT) {   // null unless every edit occurs exactly once
  for (const [now, was] of CHECKOUT_REUSE_SWAPS[path]) { if (text.split(now).length !== 2) return null; text = text.replace(now, () => was); }
  return text;
}
// Is `path` one of the four files, differing from its base by exactly these edits? read() and show() give its text now and then.
export const checkoutReuseOnly = (path, read, show) => Object.hasOwn(CHECKOUT_REUSE_SWAPS, path) && checkoutReuseUndo(read().replace(/\r\n/g, '\n'), path) === show();
