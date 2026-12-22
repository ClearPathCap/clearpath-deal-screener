// ─── Edge Function: delete-account (NATIVE_READINESS §9.1) ───────────────────
// UNAPPLIED, NEVER DEPLOYED. Written 2026-12-14 on product/native-on-330 for the in-app account deletion that both
// stores require (Apple 5.1.1(v); Google Play account-deletion policy), and for the web deletion page Play links to.
// It stays OFF even if deployed until the project secret ACCOUNT_DELETION_ENABLED is set to "true", which belongs to
// the activation sequence (NATIVE_READINESS §9.4): migrations 0018 and 0025 first, then the privacy text, then this secret.
// All decisions live in ./deletion.mjs (pure, tested in Node); this file only wires Stripe and Supabase to it.
import Stripe from 'npm:stripe@22.5.0';
import { createClient } from 'npm:@supabase/supabase-js@2.117.2';   // one exact version, like the billing functions (review round 3, A1)
import { loadConfig } from '../_shared/stripe_config.mjs';
import {
  corsHeaders, deletionEnabled, checkRequest, runDeletion, collectPages, subscriptionSearchQuery, stripeKeyMode, STRIPE_PAGE_LIMIT,
} from './deletion.mjs';

Deno.serve(async (req) => {
  const cors = corsHeaders(req.headers.get('origin') ?? '');
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json(405, { ok: false, error: 'method' });
  if (!deletionEnabled(Deno.env.toObject())) return json(503, { ok: false, error: 'not_enabled' });

  const authHeader = req.headers.get('authorization') ?? '';
  const token = authHeader.replace(/^Bearer\s+/i, '');
  const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData } = await userClient.auth.getUser();
  let body: unknown = null;
  try { body = await req.json(); } catch { body = null; }
  const refused = checkRequest({ user: userData?.user ?? null, token, body, nowS: Math.floor(Date.now() / 1000) });
  if (refused) return json(refused.status, refused.body);
  const userId = userData!.user!.id;

  const cfg = loadConfig(Deno.env.toObject());
  const stripe = new Stripe(cfg.stripeSecretKey, { apiVersion: cfg.apiVersion });
  const service = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const result = await runDeletion({
    userId,
    deps: {
      // Review R1 F1: the raw answer, error included. deletion.mjs refuses unless it is exactly "live" or "test".
      paymentConfig: async () => await service.from('payment_config').select('mode').eq('id', 1).single(),
      // Both modes: a live customer while the mode reads "test" refuses the deletion.
      customers: async (uid: string) => {
        const { data, error } = await service.from('stripe_customers').select('stripe_customer_id, mode').eq('user_id', uid);
        if (error) throw error;
        return data ?? [];
      },
      // Every Stripe grant that may still mean a charge: active / grace, and ended rows with their recorded Stripe status
      // (re-check r3 R3-1: the webhook records incomplete or unpaid as ended); deletion.mjs keeps those Stripe has not
      // ended for good. Each must belong to a subscription this run can see and cancel.
      stripeGrants: async (uid: string) => {
        const { data, error } = await service.from('entitlement_grants').select('stripe_subscription_id, livemode, status, provider_status')
          .eq('user_id', uid).eq('source', 'stripe').in('status', ['active', 'grace', 'ended']);
        if (error) throw error;
        return data ?? [];
      },
      // Re-check r3 R3-1: only the key's mode (from its prefix) reaches deletion.mjs, which refuses unless it is the
      // payment mode. The key itself is never returned or logged.
      stripeKeyMode: () => stripeKeyMode(cfg.stripeSecretKey),
      // Review R2 N1 / N2: the checkout attempts still creating or open (both modes; deletion.mjs keeps its own mode's).
      checkoutAttempts: async (uid: string) => {
        const { data, error } = await service.from('checkout_attempts').select('state, stripe_session_id, livemode, created_at')
          .eq('user_id', uid).in('state', ['creating', 'open']);
        if (error) throw error;
        return data ?? [];
      },
      // Review R2 N4: every page (starting_after), up to MAX_STRIPE_PAGES; past that the deletion refuses.
      openCheckouts: async (customer: string) =>
        (await collectPages((after?: string) => stripe.checkout.sessions.list(
          { customer, status: 'open', limit: STRIPE_PAGE_LIMIT, ...(after ? { starting_after: after } : {}) }))).map((s: { id: string }) => s.id),
      expireCheckout: async (id: string) => { await stripe.checkout.sessions.expire(id); },
      subscriptions: async (customer: string) =>
        (await collectPages((after?: string) => stripe.subscriptions.list(
          { customer, status: 'all', limit: STRIPE_PAGE_LIMIT, ...(after ? { starting_after: after } : {}) })))
          .map((s: { id: string; status: string }) => ({ id: s.id, status: s.status })),
      // Review R2 N1: every subscription Stripe holds for this user, on whichever customer: checkout stamps
      // subscription_data.metadata.dealfit_user_id on each. Search is eventually consistent (about a minute), so it only
      // ever adds a refusal; the lists above stay the source of what is cancelled.
      searchSubscriptions: async (uid: string) =>
        (await collectPages((page?: string) => stripe.subscriptions.search(
          { query: subscriptionSearchQuery(uid), limit: STRIPE_PAGE_LIMIT, ...(page ? { page } : {}) })))
          .map((s: { id: string; status: string }) => ({ id: s.id, status: s.status })),
      // Re-check r3 R3-1: every subscription created since `since` on ANY customer, every page. A list is strongly
      // consistent, so a subscription Stripe's search has not indexed yet is still here; deletion.mjs keeps the user's.
      recentSubscriptions: async (since: number) =>
        (await collectPages((after?: string) => stripe.subscriptions.list(
          { status: 'all', created: { gte: since }, limit: STRIPE_PAGE_LIMIT, ...(after ? { starting_after: after } : {}) })))
          .map((s: { id: string; status: string; metadata?: Record<string, string> | null }) =>
            ({ id: s.id, status: s.status, user: s.metadata?.dealfit_user_id ?? null })),
      // Re-check r3 R3-2: every open Checkout session created since `since` (24 hours: every payable one) on ANY
      // customer, every page; deletion.mjs expires those whose client_reference_id (set by checkout) is the user.
      recentOpenCheckouts: async (since: number) =>
        (await collectPages((after?: string) => stripe.checkout.sessions.list(
          { status: 'open', created: { gte: since }, limit: STRIPE_PAGE_LIMIT, ...(after ? { starting_after: after } : {}) })))
          .map((s: { id: string; client_reference_id?: string | null }) => ({ id: s.id, user: s.client_reference_id ?? null })),
      // The open attempt's session, read directly (no search lag).
      retrieveCheckout: async (id: string) => {
        const s = await stripe.checkout.sessions.retrieve(id);
        const sub = s.subscription;
        return { id: s.id, status: s.status, subscription: typeof sub === 'string' ? sub : sub?.id ?? null };
      },
      // REFUND_POLICY 'none' (owner decision, Aaron 2026-12-22): end the plan now, no proration credit, no final invoice.
      cancelSubscription: async (id: string) => { await stripe.subscriptions.cancel(id, { prorate: false, invoice_now: false }); },
      // Review round 3, B3: pending invoice items would be billed on the customer's next invoice; remove them (every page).
      clearPendingInvoiceItems: async (customer: string) => {
        const items = await collectPages((after?: string) => stripe.invoiceItems.list(
          { customer, pending: true, limit: STRIPE_PAGE_LIMIT, ...(after ? { starting_after: after } : {}) }));
        for (const it of items) await stripe.invoiceItems.del((it as { id: string }).id);
        return items.length;
      },
      // Review round 3, B2: true only when the account is known to be gone (a request beside this one deleted it).
      userGone: async (uid: string) => {
        const { data, error } = await service.auth.admin.getUserById(uid);
        if (data?.user) return false;
        return !!error && (error as { status?: number }).status === 404;
      },
      prepare: async (uid: string) => {
        const { error } = await service.rpc('prepare_account_deletion', { p_user: uid });
        if (error) throw error;
      },
      deleteUser: async (uid: string) => {
        const { error } = await service.auth.admin.deleteUser(uid);
        if (error) throw error;
      },
    },
  });
  return json(result.status, result.body);
});
