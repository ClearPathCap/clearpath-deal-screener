// ─── Wave 5 · single Stripe-state normalization authority ────────────────────
// Pure ESM, no Deno/Node APIs: imported by BOTH the stripe-webhook and
// reconcile Edge Functions (one transition logic, never two competing
// entitlement authorities) AND by the Node test suite directly.
//
// Governing table: DEALFIT_WAVE5_AS_BUILT_IMPLEMENTATION_SPEC_v1.md §3.
// Vocabulary: normalized ∈ active | grace | ended  (+ 'revoked' exists only as
// a manual owner action on grants — no provider state maps to it).
// Unknown provider states FAIL CLOSED (ended + anomaly).
// trialing: no trials at Wave-5 launch → fail closed + anomaly (pin 7).
// paused: no pause feature at launch → fail closed + anomaly (pin 8).

export const NORMALIZATION = Object.freeze({
  active:              { normalized: 'active', entitled: true,  anomaly: false },
  past_due:            { normalized: 'grace',  entitled: true,  anomaly: false }, // per grace rule only
  trialing:            { normalized: 'ended',  entitled: false, anomaly: true  },
  paused:              { normalized: 'ended',  entitled: false, anomaly: true  },
  incomplete:          { normalized: 'ended',  entitled: false, anomaly: false },
  incomplete_expired:  { normalized: 'ended',  entitled: false, anomaly: false },
  unpaid:              { normalized: 'ended',  entitled: false, anomaly: false },
  canceled:            { normalized: 'ended',  entitled: false, anomaly: false },
});

export function normalizeProviderStatus(providerStatus) {
  const known = NORMALIZATION[providerStatus];
  if (known) return { providerStatus, ...known };
  // Unknown/unrecognized: fail closed, flag for diagnosis.
  return { providerStatus: String(providerStatus), normalized: 'ended', entitled: false, anomaly: true };
}

// ── billing-period contract under the PINNED API version ─────────────────────
// Pinned: 2025-03-31.basil (see stripe_config.mjs). Under this version billing
// periods live on SUBSCRIPTION ITEMS, not the subscription object — do not
// read subscription.current_period_end. DealFit's invariant: exactly ONE
// recurring item per subscription (checkout always creates one line item).
// A violation is an anomaly and fails closed.
export function derivePeriodEnd(subscription) {
  const items = subscription?.items?.data;
  if (!Array.isArray(items) || items.length !== 1) {
    return { ok: false, anomaly: `expected exactly 1 subscription item, got ${Array.isArray(items) ? items.length : 'none'}` };
  }
  const end = items[0]?.current_period_end;
  if (typeof end !== 'number' || !Number.isFinite(end) || end <= 0) {
    return { ok: false, anomaly: 'subscription item has no numeric current_period_end' };
  }
  return { ok: true, periodEndIso: new Date(end * 1000).toISOString() };
}

// ── renewal grace: 24 hours (DF-RENEWAL-GAP; Aaron, 2026-12-15) ──────────────
// Stripe renews at the period end and tells us a little later. Until then the
// stored end was already past: a paying subscriber fell to Free and could buy a
// second plan.
// THE STORED DATE MEANS "ACCESS THROUGH", NOT STRIPE'S PERIOD END: for a paid
// grant, entitlement_grants.current_period_end is a day past the period when
// Stripe will renew the subscription. Never show it, or bill by it. Its readers
// (0008's plan check, checkout's paid guard, 0017's same-state test, 0021's
// paying count) only ask whether it is ahead of an instant, or unchanged. It
// depends on the subscription alone, so webhook and reconcile write the same.
// Nothing extra once an end is scheduled, in either of
// Stripe's two ways: cancel_at_period_end, or cancel_at (the portal's way under
// flexible billing; a later date caps the day). Both must be plainly unset for
// the full day. Only 'active' comes here: past_due has its own grace_until, and
// an ended state denies the plan whatever the date.
export const RENEWAL_GRACE_S = 24 * 3600;
export function accessEndIso(subscription, periodEndIso) {
  const end = Date.parse(periodEndIso) / 1000;
  const { cancel_at_period_end: atPeriodEnd, cancel_at: at } = subscription;
  const stop = atPeriodEnd !== false ? end : at === null ? Infinity : typeof at === 'number' ? at : end;
  return new Date(Math.max(end, Math.min(end + RENEWAL_GRACE_S, stop)) * 1000).toISOString();
}

// ── price → tier (server-controlled; client-supplied values never trusted) ───
export function tierForPrice(priceId, cfg) {
  if (priceId && priceId === cfg.priceInvestorMonthly) return 'investor';
  if (priceId && priceId === cfg.priceProMonthly) return 'pro';
  return null; // unknown price: fail closed upstream
}

// ── one subscription → one grant transition (shared webhook/reconcile) ───────
// Returns the argument set for public.apply_stripe_grant, or {ok:false}.
export function mapSubscriptionToGrant(subscription, cfg) {
  const norm = normalizeProviderStatus(subscription?.status);
  const period = derivePeriodEnd(subscription);
  const items = subscription?.items?.data;
  const priceId = Array.isArray(items) && items.length === 1 ? items[0]?.price?.id : null;
  const tier = tierForPrice(priceId, cfg);
  if (!tier) {
    return { ok: false, anomaly: `unknown or ambiguous price for subscription ${subscription?.id}` };
  }
  if (!period.ok && norm.normalized !== 'ended') {
    // A live/grace subscription whose period cannot be derived fails closed.
    return { ok: false, anomaly: period.anomaly };
  }
  return {
    ok: true,
    anomaly: norm.anomaly ? `provider_status=${norm.providerStatus} fails closed at launch` : null,
    args: {
      p_subscription_id: subscription.id,
      p_customer_id: typeof subscription.customer === 'string' ? subscription.customer : subscription?.customer?.id ?? null,
      p_tier: tier,
      p_provider_status: norm.providerStatus,
      p_normalized: norm.normalized,
      p_period_end: !period.ok ? null
        : norm.normalized === 'active' ? accessEndIso(subscription, period.periodEndIso) : period.periodEndIso,
      p_livemode: subscription.livemode === true,
      p_grace_days: cfg.graceMaxDays,
    },
  };
}
