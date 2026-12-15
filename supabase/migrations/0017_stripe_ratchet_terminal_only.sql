-- ─── 0017 · DF-STRIPE-RATCHET: the ended-ratchet holds only for TERMINAL Stripe states ──
-- NUMBER 0017 IS FINAL (2026-12-15, for activation on release 3.3.1). It
-- activates first, then 0018 (campaign_slot_grant_fk); each applies alone. Every
-- other pending branch that used 0017-0019 locally (CRM, owner preview, native
-- account deletion, owner analytics) renumbers at its own integration. UNAPPLIED
-- until the owner's production GO: local PostgreSQL proofs only.
--
-- ONE TRANSACTION: this file opens with BEGIN and ends with COMMIT, so an error
-- anywhere changes nothing. Run the whole file once, by itself, in the SQL editor.
--
-- DEFECT (live in 3.3.0). stripe_normalize.mjs maps the provider statuses
-- incomplete, unpaid, paused, trialing and any unknown status to normalized
-- 'ended' (no entitlement; correct). 0012's ended-ratchet then answered
-- 'skipped_ended' to EVERY later active/grace apply for that subscription —
-- both modes, every caller (stripe-webhook, reconcile). At Stripe only
-- 'canceled' and 'incomplete_expired' are terminal: 'incomplete' becomes
-- 'active' once the first payment completes (for example after customer
-- authentication), and 'unpaid' becomes 'active' once the latest invoice is
-- paid. So a subscription that any webhook fetch saw while still 'incomplete'
-- stayed 'ended' after the user paid: they paid and never got the plan.
--
-- FIX. The ratchet now guards only a row that Stripe ended for good: its
-- RECORDED provider_status is terminal ('canceled', 'incomplete_expired') or
-- NULL (provenance unknown: every apply_stripe_grant write records a status,
-- so a NULL can only come from a manual write; it keeps 3.3.0's protection).
-- Such a row accepts ONLY another terminal ended state ('ended' with a
-- terminal provider_status). Every other apply, whether active, grace or an
-- 'ended' carrying a non-terminal status such as 'unpaid', answers
-- 'skipped_ended', so a stale non-terminal fetch can never rewrite the
-- recorded terminal status and open the way for a later 'active' (independent
-- review R1, finding R-1; stricter than 3.3.0, which let such an 'ended' apply
-- rewrite the status, harmlessly there because every ended row was ratcheted).
-- An ended row with a NON-terminal provider_status is not ratcheted: it
-- accepts a later active/grace apply THROUGH THE UNCHANGED K-5 RULES below.
-- Everything else is 0012's function byte for byte: the K-3 advisory lock, the
-- freshness_enforced gate, the identical/watermark rule, needs_refetch on an
-- equal or older stamp, the hard boundary refusing unstamped mutations while
-- enforced, the grace episode, the disposition vocabulary, the checkout-attempt
-- completion, and the signature and grants.
--
-- ENTITLEMENT IS UNCHANGED. An 'ended' row still denies the plan
-- (effective_tier_for counts only active/grace rows) until a fresher
-- active/grace state for that subscription is applied. Stripe does not
-- consider an incomplete or unpaid subscription paid, so the plan waits for it.
--
-- COMPLIMENTARY ACCESS IS UNTOUCHED. The function reads and writes Stripe rows
-- only: the previous-state read is filtered to source = 'stripe'; its one
-- UPDATE of entitlement_grants targets that row's id; its one INSERT writes
-- source 'stripe', and the ON CONFLICT arbiter is the partial unique index
-- WHERE source = 'stripe' (a comp row has no subscription id and no livemode,
-- so it can never be the conflicting row). No comp grant (any pool: aspire,
-- generic_investor, generic_pro, qa; any purpose), comp code, redemption or
-- campaign slot is read or written, and effective_tier_for / current_tier are
-- not redefined: comp grants entitle exactly as before, and the tier is still
-- the best valid grant of either source.
--
-- ORDERING. freshness_enforced = TRUE: a stale 'active' fetched before a newer
-- non-terminal 'ended' gets needs_refetch and cannot overwrite it.
-- freshness_enforced = FALSE (pre-K-5 semantics, declared NOT K-5-safe): a
-- stale 'active' committing after a newer unpaid/incomplete row can now
-- overwrite it, the same pre-K-5 race that already exists between active and
-- grace; the next event for the subscription, or reconcile, converges it.
-- Terminal rows are protected in BOTH modes by the ratchet itself, which runs
-- before any ordering: they accept only terminal ended states, so neither a
-- stale 'active' nor a stale non-terminal 'ended' can reach them.
--
-- NO EDGE FUNCTION CHANGE, NO DATA CHANGE. create or replace on the SAME
-- 12-argument signature (no drop, no overload); the revoke/grant lines are
-- 0012's, restated (idempotent). Rows already stuck as 'ended' with a
-- non-terminal provider_status are not rewritten here: they converge on the
-- next webhook event for that subscription or a reconcile call.
--
-- ROLLBACK: re-run 0012's create-or-replace block (from its committed text, in
-- one transaction: rollback_0017.sql in the activation package);
-- the old ratchet returns. Rows applied in between reflect Stripe's state.

begin;

create or replace function public.apply_stripe_grant(
  p_event_id        text,
  p_user_id         uuid,
  p_subscription_id text,
  p_customer_id     text,
  p_tier            text,
  p_provider_status text,
  p_normalized      text,
  p_period_end      timestamptz,
  p_livemode        boolean,
  p_grace_days      integer,
  p_state_at        timestamptz default null,
  p_after_refetch   boolean default false)
returns text language plpgsql security definer
set search_path = ''
as $$
declare
  v_prev public.entitlement_grants%rowtype;
  v_found boolean;
  v_identical boolean;
  v_enforced boolean;
  v_disposition text;
  v_write_stamp timestamptz;
begin
  if p_normalized not in ('active','grace','ended') then
    raise exception 'apply_stripe_grant: unexpected normalized state %', p_normalized;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
            pg_catalog.hashtext('stripe_grant:' || p_livemode::text || ':' || p_subscription_id));

  select coalesce(freshness_enforced, false) into v_enforced
    from public.payment_config where id = 1;
  v_enforced := coalesce(v_enforced, false);

  select * into v_prev from public.entitlement_grants g
   where g.stripe_subscription_id = p_subscription_id
     and g.livemode = p_livemode and g.source = 'stripe';
  v_found := found;

  -- Terminal-ended ratchet: BOTH modes, ALL callers (declared exception).
  -- 0017: it guards a row Stripe ended for good (canceled, incomplete_expired;
  -- or an unknown NULL status), and such a row then accepts ONLY another
  -- terminal ended state. A row ended with a non-terminal status (incomplete,
  -- unpaid, ...) is not ratcheted. See the file header.
  if v_found and v_prev.status = 'ended'
     and (v_prev.provider_status is null
          or v_prev.provider_status in ('canceled','incomplete_expired'))
     and (p_normalized <> 'ended'
          or p_provider_status is null
          or p_provider_status not in ('canceled','incomplete_expired')) then
    v_disposition := 'skipped_ended';
    if p_event_id is not null then
      update public.stripe_events
         set state = 'processed', processed_at = now(), last_error = null,
             apply_disposition = v_disposition
       where event_id = p_event_id and livemode = p_livemode;
    end if;
    return v_disposition;
  end if;

  if not v_enforced then
    -- ═ FLAG OFF: pre-K-5 ordering semantics (declared NOT K-5-safe). No
    --   identical shortcut, no ordering, and the write NEVER establishes or
    --   advances state_at (v_write_stamp = NULL; update coalesces to the
    --   existing value, which after a rollback simply freezes old stamps).
    v_write_stamp := null;
  else
    if v_found then
      v_identical := v_prev.tier = p_tier
                 and v_prev.status = p_normalized
                 and v_prev.provider_status is not distinct from p_provider_status
                 and v_prev.current_period_end is not distinct from p_period_end
                 and v_prev.stripe_customer_id is not distinct from p_customer_id;

      if v_identical then
        -- Approved Issue-1 watermark: strictly newer stamped-identical advances.
        if p_state_at is not null
           and (v_prev.state_at is null or p_state_at > v_prev.state_at) then
          update public.entitlement_grants
             set state_at = p_state_at, updated_at = now()
           where id = v_prev.id;
        end if;
        v_disposition := case when p_after_refetch then 'reconciled_after_ambiguity'
                              else 'noop_same_state' end;
        if p_event_id is not null then
          update public.stripe_events
             set state = 'processed', processed_at = now(), last_error = null,
                 apply_disposition = v_disposition
           where event_id = p_event_id and livemode = p_livemode;
        end if;
        return v_disposition;
      end if;

      -- Materially different:
      if p_state_at is null then
        -- Hard boundary: no legacy mutating caller after activation —
        -- regardless of whether the stored row is stamped or NULL-stamped.
        raise exception 'freshness enforcement active: unstamped apply refused for subscription %', p_subscription_id;
      end if;
      if v_prev.state_at is not null and p_state_at <= v_prev.state_at then
        return 'needs_refetch';
      end if;
      -- stored state_at NULL → the legitimate stamped call bootstraps it below.
    else
      if p_state_at is null then
        -- Hard boundary: an unstamped INSERT is a legacy mutation too.
        raise exception 'freshness enforcement active: unstamped insert refused for subscription %', p_subscription_id;
      end if;
    end if;
    v_write_stamp := p_state_at;
  end if;

  insert into public.entitlement_grants as g
        (user_id, tier, source, purpose, status, provider_status,
         current_period_end, grace_until, livemode,
         stripe_customer_id, stripe_subscription_id, state_at)
  values (p_user_id, p_tier, 'stripe', 'business', p_normalized, p_provider_status,
          p_period_end,
          case when p_normalized = 'grace'
               then now() + make_interval(days => p_grace_days) end,
          p_livemode, p_customer_id, p_subscription_id, v_write_stamp)
  on conflict (livemode, stripe_subscription_id) where source = 'stripe'
  do update
     set tier               = excluded.tier,
         status             = excluded.status,
         provider_status    = excluded.provider_status,
         current_period_end = excluded.current_period_end,
         grace_until        = case
                                when p_normalized = 'grace' and v_prev.status is distinct from 'grace'
                                  then now() + make_interval(days => p_grace_days)
                                when p_normalized = 'grace'
                                  then g.grace_until
                                else null
                              end,
         livemode           = excluded.livemode,
         stripe_customer_id = excluded.stripe_customer_id,
         state_at           = coalesce(excluded.state_at, g.state_at),
         updated_at         = now();

  v_disposition := case when p_after_refetch then 'reconciled_after_ambiguity' else 'applied' end;

  if p_event_id is not null then
    update public.stripe_events
       set state = 'processed', processed_at = now(), last_error = null,
           apply_disposition = v_disposition
     where event_id = p_event_id and livemode = p_livemode;
  end if;

  update public.checkout_attempts
     set state = 'completed'
   where user_id = p_user_id and tier = p_tier and livemode = p_livemode
     and state in ('creating','open');

  return v_disposition;
end;
$$;
revoke all on function public.apply_stripe_grant(text, uuid, text, text, text, text, text, timestamptz, boolean, integer, timestamptz, boolean)
  from public, anon, authenticated;
grant execute on function public.apply_stripe_grant(text, uuid, text, text, text, text, text, timestamptz, boolean, integer, timestamptz, boolean)
  to service_role;

commit;
