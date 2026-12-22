-- ─────────────────────────────────────────────────────────────────────────────
-- 0026 · a revoked paid plan stays revoked (DF-REVOKE-STICKS; owner rule, Aaron, 2026-12-22)
--
-- THE DEFECT (found 2026-12-15, live through 0017). revoke_grant() marks a
-- grant 'revoked', but the next Stripe event for that subscription, or the next
-- reconcile, wrote Stripe's status straight over it: apply_stripe_grant only
-- protected rows that Stripe itself had ended for good. A plan the owner had
-- removed came back by itself. Complimentary grants were never affected (no
-- Stripe event touches them).
--
-- THE RULE. "A revoked grant stays revoked until explicitly restored by the
-- owner. Restoration requires valid current billing state; no stale event may
-- restore it."
--   1. apply_stripe_grant: a row whose status is 'revoked' is never written.
--      The event is recorded as processed with disposition 'skipped_revoked', so
--      Stripe does not retry it. Everything else in the function is 0017's,
--      byte for byte (pinned by tests/revokesticks.test.mjs).
--   2. restore_grant(p_grant): owner only, Stripe grants only. It does NOT
--      give the plan back. It returns the row to 'ended', clears revoked_at and
--      stamps the row with the time of the restore, so that with freshness
--      enforced only a read of Stripe made AFTER the restore can change it. The
--      plan returns only when a webhook or reconcile then reads the subscription
--      at Stripe and finds it active or in grace (ask the member to tap Upgrade,
--      or wait for the next Stripe event: an event that was skipped while the
--      plan was revoked is not replayed). If Stripe ended the subscription for
--      good in the meantime, 0017's terminal ratchet applies as soon as that
--      state is read, and the row stays ended.
--   3. revoke_grant and restore_grant take the same per-subscription lock as
--      apply_stripe_grant before they write a Stripe grant. A revoke that lands
--      while an event for that subscription is being applied now waits for it
--      and is written after it, so the event cannot put the plan back
--      (independent review 2026-12-22, finding 1). revoke_grant is otherwise
--      0008's function: same result, same errors, same privileges, and
--      complimentary grants take no lock.
--   4. stripe_events.apply_disposition accepts the new value.
--
-- NOT CHANGED: complimentary grants, effective_tier_for, the K-3 lock key, the
-- K-5 freshness gate, the terminal ratchet, every Edge Function (the webhook
-- logs a disposition it does not name and answers 200; reconcile counts it as
-- reconciled). A NEW subscription the same person buys later is a new grant and
-- is not affected by an old revoke. Revoking does not stop Stripe charging:
-- cancel the subscription at Stripe as well when the member should not pay.
--
-- LOCAL proof: supabase/tests/verify_revoke_sticks_local.sql.
-- ROLLBACK: re-run 0017's function body and 0008's revoke_grant; drop restore_grant;
-- the wider CHECK must stay once any event was recorded as skipped_revoked.
-- ─────────────────────────────────────────────────────────────────────────────
begin;

-- 1. The disposition column accepts 'skipped_revoked'. The column check from 0012
--    has a generated name; drop whichever check names the column, then add ours.
do $$
declare c record;
begin
  for c in
    select con.conname
      from pg_catalog.pg_constraint con
      join pg_catalog.pg_class rel on rel.oid = con.conrelid
      join pg_catalog.pg_namespace n on n.oid = rel.relnamespace
     where n.nspname = 'public' and rel.relname = 'stripe_events' and con.contype = 'c'
       and pg_catalog.pg_get_constraintdef(con.oid) like '%apply_disposition%'
  loop
    execute pg_catalog.format('alter table public.stripe_events drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.stripe_events add constraint stripe_events_apply_disposition_check
  check (apply_disposition in ('applied','noop_same_state','skipped_ended','reconciled_after_ambiguity','skipped_revoked'));

-- 2. apply_stripe_grant: 0017's function with the revoked guard added.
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

  -- 0026 · A revoked grant stays revoked (owner rule, 2026-12-22). revoke_grant()
  -- is the owner removing a plan; no Stripe event, webhook or reconcile, may
  -- write over it. Only restore_grant() lifts it. First decision inside the lock.
  if v_found and v_prev.status = 'revoked' then
    v_disposition := 'skipped_revoked';
    if p_event_id is not null then
      update public.stripe_events
         set state = 'processed', processed_at = now(), last_error = null,
             apply_disposition = v_disposition
       where event_id = p_event_id and livemode = p_livemode;
    end if;
    return v_disposition;
  end if;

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

-- 3. revoke_grant: 0008's function, plus the per-subscription lock for a Stripe grant.
create or replace function public.revoke_grant(p_grant uuid)
returns void language plpgsql security definer
set search_path = ''
as $$
declare
  v_sub  text;
  v_live boolean;
begin
  select g.stripe_subscription_id, g.livemode into v_sub, v_live
    from public.entitlement_grants g
   where g.id = p_grant and g.source = 'stripe';
  if v_sub is not null then
    perform pg_catalog.pg_advisory_xact_lock(
              pg_catalog.hashtext('stripe_grant:' || v_live::text || ':' || v_sub));
  end if;
  update public.entitlement_grants
     set status = 'revoked', revoked_at = now(), updated_at = now()
   where id = p_grant and status <> 'revoked';
  if not found then raise exception 'grant % not found or already revoked', p_grant; end if;
end;
$$;
revoke all on function public.revoke_grant(uuid) from public, anon, authenticated, service_role;

-- 4. restore_grant: the owner lifts a revoke. The plan itself returns only from
--    a read of Stripe made after the restore, at the next webhook or reconcile.
create or replace function public.restore_grant(p_grant uuid)
returns void language plpgsql security definer
set search_path = ''
as $$
declare
  v_sub  text;
  v_live boolean;
begin
  select g.stripe_subscription_id, g.livemode into v_sub, v_live
    from public.entitlement_grants g
   where g.id = p_grant and g.source = 'stripe';
  if v_sub is not null then
    perform pg_catalog.pg_advisory_xact_lock(
              pg_catalog.hashtext('stripe_grant:' || v_live::text || ':' || v_sub));
  end if;
  update public.entitlement_grants
     set status = 'ended', revoked_at = null, grace_until = null, state_at = now(), updated_at = now()
   where id = p_grant and status = 'revoked' and source = 'stripe';
  if not found then raise exception 'grant % is not a revoked Stripe grant', p_grant; end if;
end;
$$;
revoke all on function public.restore_grant(uuid) from public, anon, authenticated, service_role;

commit;
