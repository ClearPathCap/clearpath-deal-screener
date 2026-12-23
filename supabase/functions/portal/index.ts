// ─── Wave 5 · Edge Function: portal ───────────────────────────────────────────
// OWNER DECISION #7 RESOLVED: Customer Portal = YES for DealFit launch
// (payment-method management ON, period-end cancellation ON, plan switching
// OFF per Amendment 1). Deployed; reached from the paid-tier modal's
// "Manage subscription" control via manageSubscription().
// Portal provider configuration must match owner decision #8 (plan-change /
// proration policy) — do not inherit Stripe Dashboard defaults silently.
import Stripe from 'npm:stripe@22.5.0';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { loadConfig } from '../_shared/stripe_config.mjs';

const CORS = {
  'Access-Control-Allow-Origin': 'https://dealfit.clearpathcapfunding.com',
  // R1 attempt-2 fix: same required allow-header set as checkout (see there).
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'method' });

  const cfg = loadConfig(Deno.env.toObject());
  const stripe = new Stripe(cfg.stripeSecretKey, { apiVersion: cfg.apiVersion });
  const service = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const authHeader = req.headers.get('authorization') ?? '';
  const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user) return json(401, { error: 'sign_in_required' });

  // DF-OWNER-01: no subscription change from inside an owner's Customer Experience Preview (see checkout).
  const { data: previewing } = await service.rpc('owner_preview_active', { p_user: userData.user.id });
  if (previewing === true) return json(423, { error: 'preview_active' });

  try {
    const { data: cfgRow } = await service.from('payment_config').select('mode').eq('id', 1).single();
    const mode = cfgRow?.mode === 'live' ? 'live' : 'test';
    const { data: mapped } = await service.from('stripe_customers')
      .select('stripe_customer_id').eq('user_id', userData.user.id).eq('mode', mode).maybeSingle();
    if (!mapped?.stripe_customer_id) return json(404, { error: 'no_subscription' });

    const session = await stripe.billingPortal.sessions.create({
      customer: mapped.stripe_customer_id,
      return_url: 'https://dealfit.clearpathcapfunding.com/',
    });
    return json(200, { url: session.url });
  } catch (e) {
    return json(502, { error: 'portal_failed', detail: String(e).slice(0, 200) });
  }
});
