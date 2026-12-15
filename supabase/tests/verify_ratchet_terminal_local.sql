-- ───────────────────────────────────────────────────────────────────────────
-- DF-STRIPE-RATCHET (migration 0017) — LOCAL-ONLY
-- suite. Run against a LOCAL stack AFTER applying 0001–0016 and 0017 (with
-- local_shim.sql first on a plain cluster). One transaction, ends in ROLLBACK:
-- zero persistent state. NEVER run against the live project.
--
-- Proves: an 'ended' grant whose recorded provider status is NOT terminal at
-- Stripe (incomplete, unpaid, paused, trialing, unknown) accepts a later
-- active/grace apply, in both freshness modes and both livemodes; the ratchet
-- still holds for 'canceled', 'incomplete_expired' and a NULL status; an ended
-- row denies the plan until then; K-5 ordering is unchanged (older/equal stamp
-- → needs_refetch, unstamped mutation refused while enforced); a terminal row
-- accepts only terminal ended states (review R1, R-1: A1–A4); and complimentary
-- access is untouched: comp grants stay byte-identical and the best grant wins;
-- and the live Aspire expiry (Investor until 2027-01-01T10:00:00Z, then Free; deals
-- and markets kept; no Stripe grant or checkout created) is verified unchanged.
-- On 3.3.1 without 0017 this suite FAILS at its first assertion (N1).
-- ───────────────────────────────────────────────────────────────────────────
begin;
do $$
declare
  u uuid := gen_random_uuid();
  d text; v_status text; v_ps text; v_sa timestamptz; v_err text;
  PE timestamptz := now() + interval '30 days';
  T1 timestamptz := timestamptz '2026-12-14T12:00:01Z';
  T2 timestamptz := timestamptz '2026-12-14T12:00:02Z';
  T3 timestamptz := timestamptz '2026-12-14T12:00:03Z';
  T9 timestamptz := timestamptz '2026-12-14T12:00:09Z';
begin
  insert into auth.users (id, email) values (u, 'ratchet-local@example.test');
  assert (select freshness_enforced from public.payment_config where id = 1) = false, 'gate defaults OFF';
  assert (select mode from public.payment_config where id = 1) = 'test', 'mode defaults test';

  -- ═══ FLAG OFF (test mode) ═══════════════════════════════════════════════
  -- N1: the live defect — incomplete first, then the paid subscription.
  d := public.apply_stripe_grant(null, u, 'sInc', 'c1', 'investor', 'incomplete', 'ended', PE, false, 28, T1, false);
  assert d = 'applied', 'N1a incomplete recorded: ' || d;
  assert public.effective_tier_for(u) = 'starter', 'N1b an ended (incomplete) row grants nothing';
  d := public.apply_stripe_grant(null, u, 'sInc', 'c1', 'investor', 'active', 'active', PE, false, 28, T2, false);
  assert d = 'applied', 'N1c incomplete → active must APPLY (3.3.0 answered skipped_ended): ' || d;
  select status, provider_status into v_status, v_ps from public.entitlement_grants where stripe_subscription_id = 'sInc';
  assert v_status = 'active' and v_ps = 'active', 'N1d row is active';
  assert public.effective_tier_for(u) = 'investor', 'N1e the plan is granted';

  -- N2: unpaid → active.
  d := public.apply_stripe_grant(null, u, 'sUnp', 'c1', 'pro', 'active', 'active', PE, false, 28, T1, false);
  d := public.apply_stripe_grant(null, u, 'sUnp', 'c1', 'pro', 'unpaid', 'ended', PE, false, 28, T2, false);
  assert d = 'applied', 'N2a unpaid recorded: ' || d;
  assert public.effective_tier_for(u) = 'investor', 'N2b unpaid denies pro (investor still from sInc)';
  d := public.apply_stripe_grant(null, u, 'sUnp', 'c1', 'pro', 'active', 'active', PE, false, 28, T3, false);
  assert d = 'applied', 'N2c unpaid → active must APPLY: ' || d;
  assert public.effective_tier_for(u) = 'pro', 'N2d pro granted again';

  -- N3: paused / trialing / unknown are not terminal either.
  d := public.apply_stripe_grant(null, u, 'sPau', 'c1', 'investor', 'paused', 'ended', PE, false, 28, T1, false);
  d := public.apply_stripe_grant(null, u, 'sPau', 'c1', 'investor', 'active', 'active', PE, false, 28, T2, false);
  assert d = 'applied', 'N3a paused → active: ' || d;
  d := public.apply_stripe_grant(null, u, 'sTri', 'c1', 'investor', 'trialing', 'ended', PE, false, 28, T1, false);
  d := public.apply_stripe_grant(null, u, 'sTri', 'c1', 'investor', 'active', 'active', PE, false, 28, T2, false);
  assert d = 'applied', 'N3b trialing → active: ' || d;
  d := public.apply_stripe_grant(null, u, 'sUnk', 'c1', 'investor', 'some_future_status', 'ended', PE, false, 28, T1, false);
  d := public.apply_stripe_grant(null, u, 'sUnk', 'c1', 'investor', 'active', 'active', PE, false, 28, T2, false);
  assert d = 'applied', 'N3c unknown → active: ' || d;

  -- N4: unpaid → past_due enters a grace episode.
  d := public.apply_stripe_grant(null, u, 'sGr', 'c1', 'investor', 'unpaid', 'ended', PE, false, 28, T1, false);
  d := public.apply_stripe_grant(null, u, 'sGr', 'c1', 'investor', 'past_due', 'grace', PE, false, 28, T2, false);
  assert d = 'applied', 'N4a unpaid → grace: ' || d;
  assert (select grace_until > now() from public.entitlement_grants where stripe_subscription_id = 'sGr'), 'N4b grace episode opened';

  -- T1–T4: terminal (and unknown-provenance) rows still ratchet.
  d := public.apply_stripe_grant(null, u, 'sCan', 'c1', 'pro', 'active', 'active', PE, false, 28, T1, false);
  d := public.apply_stripe_grant(null, u, 'sCan', 'c1', 'pro', 'canceled', 'ended', PE, false, 28, T2, false);
  d := public.apply_stripe_grant(null, u, 'sCan', 'c1', 'pro', 'active', 'active', PE, false, 28, T9, false);
  assert d = 'skipped_ended', 'T1 canceled → active stays skipped_ended: ' || d;
  d := public.apply_stripe_grant(null, u, 'sCan', 'c1', 'pro', 'past_due', 'grace', PE, false, 28, T9, false);
  assert d = 'skipped_ended', 'T2 canceled → grace stays skipped_ended: ' || d;
  d := public.apply_stripe_grant(null, u, 'sExp', 'c1', 'pro', 'incomplete_expired', 'ended', PE, false, 28, T1, false);
  d := public.apply_stripe_grant(null, u, 'sExp', 'c1', 'pro', 'active', 'active', PE, false, 28, T9, false);
  assert d = 'skipped_ended', 'T3 incomplete_expired → active stays skipped_ended: ' || d;
  d := public.apply_stripe_grant(null, u, 'sNul', 'c1', 'pro', null, 'ended', PE, false, 28, T1, false);
  d := public.apply_stripe_grant(null, u, 'sNul', 'c1', 'pro', 'active', 'active', PE, false, 28, T9, false);
  assert d = 'skipped_ended', 'T4 NULL provider status keeps the 3.3.0 ratchet: ' || d;
  select status, provider_status into v_status, v_ps from public.entitlement_grants where stripe_subscription_id = 'sCan';
  assert v_status = 'ended' and v_ps = 'canceled', 'T5 the canceled row is unchanged';
  raise notice 'RATCHET FLAG-OFF: ALL ASSERTIONS PASSED';
end $$;

do $$
declare
  u uuid := gen_random_uuid();
  d text; v_status text; v_sa timestamptz; v_err text; n int;
  PE timestamptz := now() + interval '30 days';
  T1 timestamptz := timestamptz '2026-12-14T13:00:01Z';
  T2 timestamptz := timestamptz '2026-12-14T13:00:02Z';
  T3 timestamptz := timestamptz '2026-12-14T13:00:03Z';
  T4 timestamptz := timestamptz '2026-12-14T13:00:04Z';
  T9 timestamptz := timestamptz '2026-12-14T13:00:09Z';
begin
  insert into auth.users (id, email) values (u, 'ratchet-local-live@example.test');
  update public.payment_config set freshness_enforced = true, mode = 'live' where id = 1;

  -- ═══ FLAG ON (live mode) ════════════════════════════════════════════════
  -- E1: a claimed webhook event: incomplete, then active with a newer stamp.
  perform public.claim_stripe_event('evtA', 'customer.subscription.created', true);
  d := public.apply_stripe_grant('evtA', u, 'sL', 'cL', 'investor', 'incomplete', 'ended', PE, true, 28, T1, false);
  assert d = 'applied', 'E1a: ' || d;
  assert public.effective_tier_for(u) = 'starter', 'E1b ended (incomplete) denies';
  perform public.claim_stripe_event('evtB', 'invoice.paid', true);
  d := public.apply_stripe_grant('evtB', u, 'sL', 'cL', 'investor', 'active', 'active', PE, true, 28, T2, false);
  assert d = 'applied', 'E1c incomplete → active (enforced, live) must APPLY: ' || d;
  select state, apply_disposition into v_status, d from public.stripe_events where event_id = 'evtB' and livemode = true;
  assert v_status = 'processed' and d = 'applied', 'E1d the event is processed as applied';
  assert public.effective_tier_for(u) = 'investor', 'E1e live plan granted';

  -- O1–O4: ordering against a non-terminal ended row is K-5's, unchanged.
  d := public.apply_stripe_grant(null, u, 'sO', 'cL', 'pro', 'unpaid', 'ended', PE, true, 28, T3, false);
  assert d = 'applied', 'O0: ' || d;
  d := public.apply_stripe_grant(null, u, 'sO', 'cL', 'pro', 'active', 'active', PE, true, 28, T2, false);
  assert d = 'needs_refetch', 'O1 an OLDER active cannot overwrite the newer unpaid: ' || d;
  d := public.apply_stripe_grant(null, u, 'sO', 'cL', 'pro', 'active', 'active', PE, true, 28, T3, false);
  assert d = 'needs_refetch', 'O2 an EQUAL-stamp different state needs a refetch: ' || d;
  select status, state_at into v_status, v_sa from public.entitlement_grants where stripe_subscription_id = 'sO';
  assert v_status = 'ended' and v_sa = T3, 'O3 the unpaid row is untouched';
  begin
    d := public.apply_stripe_grant(null, u, 'sO', 'cL', 'pro', 'active', 'active', PE, true, 28, null, false);
    raise exception 'O4 FAIL: unstamped mutation allowed while enforced';
  exception when others then
    v_err := sqlerrm;
    if position('freshness enforcement active' in v_err) = 0 then raise; end if;
  end;
  d := public.apply_stripe_grant(null, u, 'sO', 'cL', 'pro', 'active', 'active', PE, true, 28, T4, true);
  assert d = 'reconciled_after_ambiguity', 'O5 the refetched newer active applies: ' || d;
  assert public.effective_tier_for(u) = 'pro', 'O6 pro granted';

  -- T6: terminal ratchet holds even with the newest stamp, enforced.
  d := public.apply_stripe_grant(null, u, 'sC', 'cL', 'pro', 'canceled', 'ended', PE, true, 28, T1, false);
  d := public.apply_stripe_grant(null, u, 'sC', 'cL', 'pro', 'active', 'active', PE, true, 28, T9, false);
  assert d = 'skipped_ended', 'T6 canceled → active (enforced) stays skipped_ended: ' || d;
  d := public.apply_stripe_grant(null, u, 'sX', 'cL', 'pro', 'incomplete_expired', 'ended', PE, true, 28, T1, false);
  d := public.apply_stripe_grant(null, u, 'sX', 'cL', 'pro', 'active', 'active', PE, true, 28, T9, false);
  assert d = 'skipped_ended', 'T7 incomplete_expired → active (enforced) stays skipped_ended: ' || d;

  -- F1: still exactly one apply_stripe_grant, service_role only.
  select count(*) into n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'public' and p.proname = 'apply_stripe_grant';
  assert n = 1, 'F1 one apply_stripe_grant overload';
  assert has_function_privilege('service_role', 'public.apply_stripe_grant(text,uuid,text,text,text,text,text,timestamptz,boolean,integer,timestamptz,boolean)', 'execute'), 'F2 service_role executes';
  assert not has_function_privilege('authenticated', 'public.apply_stripe_grant(text,uuid,text,text,text,text,text,timestamptz,boolean,integer,timestamptz,boolean)', 'execute'), 'F3 authenticated cannot';
  assert not has_function_privilege('anon', 'public.apply_stripe_grant(text,uuid,text,text,text,text,text,timestamptz,boolean,integer,timestamptz,boolean)', 'execute'), 'F4 anon cannot';
  raise notice 'RATCHET FLAG-ON: ALL ASSERTIONS PASSED';
end $$;

-- ═══ REVIEW R1, R-1: a terminal row accepts ONLY terminal ended states ═══
do $$
declare
  u uuid := gen_random_uuid();
  d text; d2 text; v_ps text; v_sa timestamptz;
  PE timestamptz := now() + interval '30 days';
  T1 timestamptz := timestamptz '2026-12-14T15:00:01Z';
  T2 timestamptz := timestamptz '2026-12-14T15:00:02Z';
  T3 timestamptz := timestamptz '2026-12-14T15:00:03Z';
  T4 timestamptz := timestamptz '2026-12-14T15:00:04Z';
  T5 timestamptz := timestamptz '2026-12-14T15:00:05Z';
begin
  insert into auth.users (id, email) values (u, 'ratchet-r1@example.test');
  -- A1, flag off: active → canceled → stale unpaid → stale active.
  update public.payment_config set freshness_enforced = false, mode = 'test' where id = 1;
  d := public.apply_stripe_grant(null, u, 'sA1', 'cR', 'pro', 'active', 'active', PE, false, 28, T1, false);
  d := public.apply_stripe_grant(null, u, 'sA1', 'cR', 'pro', 'canceled', 'ended', PE, false, 28, T2, false);
  d := public.apply_stripe_grant(null, u, 'sA1', 'cR', 'pro', 'unpaid', 'ended', PE, false, 28, T3, false);
  assert d = 'skipped_ended', 'A1a a stale unpaid cannot rewrite a canceled row (flag off): ' || d;
  d := public.apply_stripe_grant(null, u, 'sA1', 'cR', 'pro', 'active', 'active', PE, false, 28, T4, false);
  assert d = 'skipped_ended' and (select provider_status from public.entitlement_grants where stripe_subscription_id = 'sA1') = 'canceled'
     and public.effective_tier_for(u) = 'starter', 'A1b the canceled subscription is not entitled again (flag off): ' || d;
  -- A2, flag on over a canceled row written unstamped (flag-off era).
  d := public.apply_stripe_grant(null, u, 'sA2', 'cR', 'pro', 'active', 'active', PE, false, 28, null, false);
  d := public.apply_stripe_grant(null, u, 'sA2', 'cR', 'pro', 'canceled', 'ended', PE, false, 28, null, false);
  update public.payment_config set freshness_enforced = true where id = 1;
  d := public.apply_stripe_grant(null, u, 'sA2', 'cR', 'pro', 'unpaid', 'ended', PE, false, 28, T3, false);
  d2 := public.apply_stripe_grant(null, u, 'sA2', 'cR', 'pro', 'active', 'active', PE, false, 28, T4, false);
  select provider_status, state_at into v_ps, v_sa from public.entitlement_grants where stripe_subscription_id = 'sA2';
  assert d = 'skipped_ended' and d2 = 'skipped_ended' and v_ps = 'canceled' and v_sa is null and public.effective_tier_for(u) = 'starter',
    'A2 an unstamped canceled row keeps canceled against stale stamped unpaid then active (flag on): ' || d || '/' || d2;
  -- A3, flag on, stamped canceled row.
  d := public.apply_stripe_grant(null, u, 'sA3', 'cR', 'pro', 'active', 'active', PE, false, 28, T1, false);
  d := public.apply_stripe_grant(null, u, 'sA3', 'cR', 'pro', 'canceled', 'ended', PE, false, 28, T5, false);
  d := public.apply_stripe_grant(null, u, 'sA3', 'cR', 'pro', 'unpaid', 'ended', PE, false, 28, T3, false);
  d2 := public.apply_stripe_grant(null, u, 'sA3', 'cR', 'pro', 'active', 'active', PE, false, 28, T4, false);
  assert d = 'skipped_ended' and d2 = 'skipped_ended' and (select provider_status from public.entitlement_grants where stripe_subscription_id = 'sA3') = 'canceled',
    'A3 a stamped canceled row keeps canceled (flag on): ' || d || '/' || d2;
  -- A4: it still accepts a terminal ended state.
  d := public.apply_stripe_grant(null, u, 'sA3', 'cR', 'pro', 'incomplete_expired', 'ended', PE, false, 28, T5 + interval '1 second', false);
  assert d = 'applied' and (select provider_status from public.entitlement_grants where stripe_subscription_id = 'sA3') = 'incomplete_expired',
    'A4 a terminal row still accepts a terminal ended state: ' || d;
  raise notice 'RATCHET R-1: ALL ASSERTIONS PASSED';
end $$;

-- ═══ COMPLIMENTARY ACCESS (owner direction 2026-12-14): Stripe rows only ═══
do $$
declare
  u uuid := gen_random_uuid();   -- aspire comp + a Stripe subscription
  c uuid := gen_random_uuid();   -- comp only: generic_pro
  q uuid := gen_random_uuid();   -- comp only: qa ('qa:pro', purpose qa)
  v_code text; d text; s_u text; s_c text; s_q text;
  PE timestamptz := now() + interval '30 days';
  T1 timestamptz := timestamptz '2026-12-14T14:00:01Z';
  T2 timestamptz := timestamptz '2026-12-14T14:00:02Z';
  T3 timestamptz := timestamptz '2026-12-14T14:00:03Z';
  T4 timestamptz := timestamptz '2026-12-14T14:00:04Z';
begin
  insert into auth.users (id, email) values (u, 'ratchet-comp-a@example.test'), (c, 'ratchet-comp-b@example.test'), (q, 'ratchet-comp-c@example.test');
  update public.payment_config set freshness_enforced = true, mode = 'test' where id = 1;
  select x.code into v_code from public.issue_comp_code('aspire') x;
  perform set_config('request.jwt.claim.sub', u::text, true);
  assert (public.redeem_comp_code(v_code)) ->> 'ok' = 'true', 'C0a aspire redeemed';
  select x.code into v_code from public.issue_comp_code('generic_pro') x;
  perform set_config('request.jwt.claim.sub', c::text, true);
  assert (public.redeem_comp_code(v_code)) ->> 'ok' = 'true', 'C0b generic_pro redeemed';
  select x.code into v_code from public.issue_comp_code('qa', null, 'qa:pro') x;
  perform set_config('request.jwt.claim.sub', q::text, true);
  assert (public.redeem_comp_code(v_code)) ->> 'ok' = 'true', 'C0c qa:pro redeemed';
  perform set_config('request.jwt.claim.sub', '', true);
  s_u := (select string_agg(row_to_json(g)::text, '|' order by g.id) from public.entitlement_grants g where g.user_id = u);
  s_c := (select string_agg(row_to_json(g)::text, '|' order by g.id) from public.entitlement_grants g where g.user_id = c);
  s_q := (select string_agg(row_to_json(g)::text, '|' order by g.id) from public.entitlement_grants g where g.user_id = q);
  assert public.effective_tier_for(u) = 'investor' and public.effective_tier_for(c) = 'pro' and public.effective_tier_for(q) = 'pro', 'C0d comp tiers';

  -- C1–C4: the aspire user's Stripe Pro subscription goes incomplete → ended → active, then canceled, then a stale active.
  d := public.apply_stripe_grant(null, u, 'sCmp', 'cC', 'pro', 'incomplete', 'ended', PE, false, 28, T1, false);
  assert d = 'applied' and public.effective_tier_for(u) = 'investor', 'C1 incomplete: the comp grant keeps Investor';
  d := public.apply_stripe_grant(null, u, 'sCmp', 'cC', 'pro', 'active', 'active', PE, false, 28, T2, false);
  assert d = 'applied' and public.effective_tier_for(u) = 'pro', 'C2 incomplete → active with comp: the Stripe grant applies, the best grant (Pro) wins: ' || d;
  d := public.apply_stripe_grant(null, u, 'sCmp', 'cC', 'pro', 'active', 'active', PE, false, 28, T2 + interval '500 milliseconds', false);
  assert d = 'noop_same_state', 'C2b the same state again (newer stamp) is a noop that advances only the Stripe row''s watermark: ' || d;
  d := public.apply_stripe_grant(null, u, 'sCmp', 'cC', 'pro', 'canceled', 'ended', PE, false, 28, T3, false);
  assert d = 'applied' and public.effective_tier_for(u) = 'investor', 'C3 canceled: back to the comp grant''s Investor';
  d := public.apply_stripe_grant(null, u, 'sCmp', 'cC', 'pro', 'active', 'active', PE, false, 28, T4, false);
  assert d = 'skipped_ended' and public.effective_tier_for(u) = 'investor', 'C4 a stale active after canceled stays skipped_ended; comp Investor kept';
  assert (select string_agg(row_to_json(g)::text, '|' order by g.id) from public.entitlement_grants g where g.user_id = u and g.source = 'comp') = s_u,
    'C5 the aspire comp grant is byte-identical after every Stripe event';
  perform set_config('request.jwt.claim.sub', u::text, true);
  assert public.current_tier() = 'investor', 'C6 current_tier() resolves the best valid grant';
  perform set_config('request.jwt.claim.sub', '', true);
  -- C7: the comp-only users never changed and never gained a Stripe row.
  assert (select string_agg(row_to_json(g)::text, '|' order by g.id) from public.entitlement_grants g where g.user_id = c) = s_c
     and (select string_agg(row_to_json(g)::text, '|' order by g.id) from public.entitlement_grants g where g.user_id = q) = s_q
     and public.effective_tier_for(c) = 'pro' and public.effective_tier_for(q) = 'pro', 'C7 comp-only users (generic_pro, qa) are byte-identical';
  raise notice 'RATCHET COMP: ALL ASSERTIONS PASSED';
end $$;

-- ═══ ASPIRE EXPIRY (owner request 2026-12-14): verify the LIVE mechanism; nothing is changed ═══
-- now() is fixed inside this transaction, so the expiry is crossed by setting current_period_end relative to now().
do $$
declare
  u uuid := gen_random_uuid();   -- Aspire member: comp only
  p uuid := gen_random_uuid();   -- Aspire member with a live Stripe Pro subscription
  v_code text; v_exp timestamptz; s1 text; s2 text;
begin
  insert into auth.users (id, email) values (u, 'aspire-x1@example.test'), (p, 'aspire-x2@example.test');
  update public.payment_config set mode = 'live', freshness_enforced = true where id = 1;
  select x.code, x.expires_at into v_code, v_exp from public.issue_comp_code('aspire') x;
  perform set_config('request.jwt.claim.sub', u::text, true);
  assert (public.redeem_comp_code(v_code)) ->> 'ok' = 'true', 'X0a aspire redeemed';
  select x.code into v_code from public.issue_comp_code('aspire') x;
  perform set_config('request.jwt.claim.sub', p::text, true);
  assert (public.redeem_comp_code(v_code)) ->> 'ok' = 'true', 'X0b aspire redeemed';
  perform set_config('request.jwt.claim.sub', '', true);
  assert v_exp = timestamptz '2027-01-01T10:00:00Z'
     and (select current_period_end from public.entitlement_grants where user_id = u and source = 'comp') = timestamptz '2027-01-01T10:00:00Z',
    'X1 Aspire codes and grants end at the governed instant 2027-01-01T10:00:00Z';
  insert into public.user_pipeline (user_id, deals) values (u, '[{"id":1,"name":"Synthetic deal A"},{"id":2,"name":"Synthetic deal B"}]'::jsonb);
  insert into public.user_markets (user_id, slot_index, market_id) values (u, 0, 'dfw'), (u, 1, 'charlotte'), (u, 2, 'austin'), (u, 3, 'tampa');

  -- X2 (owner case 1): Investor before the expiry, Free after; no job or trigger involved.
  update public.entitlement_grants set current_period_end = now() + interval '1 day' where user_id = u and source = 'comp';
  assert public.effective_tier_for(u) = 'investor', 'X2a before the expiry: investor';
  s1 := (select string_agg(k || ':' || j, '|' order by k, j) from (
          select 'user' k, row_to_json(x)::text j from auth.users x where x.id = u
          union all select 'grant', (to_jsonb(g) - 'current_period_end')::text from public.entitlement_grants g where g.user_id = u
          union all select 'pipeline', row_to_json(d)::text from public.user_pipeline d where d.user_id = u
          union all select 'markets', row_to_json(m)::text from public.user_markets m where m.user_id = u) z);
  update public.entitlement_grants set current_period_end = now() - interval '1 second' where user_id = u and source = 'comp';
  assert public.effective_tier_for(u) = 'starter', 'X2b after the expiry: starter (Free)';
  perform set_config('request.jwt.claim.sub', u::text, true);
  assert public.current_tier() = 'starter', 'X2c current_tier() reads Free after the expiry';
  perform set_config('request.jwt.claim.sub', '', true);
  -- X3 (owner case 3): the account, grant (apart from the shifted instant), saved deals and markets are unchanged.
  s2 := (select string_agg(k || ':' || j, '|' order by k, j) from (
          select 'user' k, row_to_json(x)::text j from auth.users x where x.id = u
          union all select 'grant', (to_jsonb(g) - 'current_period_end')::text from public.entitlement_grants g where g.user_id = u
          union all select 'pipeline', row_to_json(d)::text from public.user_pipeline d where d.user_id = u
          union all select 'markets', row_to_json(m)::text from public.user_markets m where m.user_id = u) z);
  assert s1 = s2 and (select status from public.entitlement_grants where user_id = u and source = 'comp') = 'active',
    'X3 across the expiry the account, the grant (still status active), the saved deals and the 4 market slots are unchanged';

  -- X4 (owner case 2): with a live active Stripe Pro grant the member reads Pro after the comp expiry.
  assert public.apply_stripe_grant(null, p, 'sAspX', 'cAspX', 'pro', 'active', 'active', now() + interval '30 days', true, 28, now(), false) = 'applied', 'X4a stripe pro applied';
  update public.entitlement_grants set current_period_end = now() + interval '1 day' where user_id = p and source = 'comp';
  assert public.effective_tier_for(p) = 'pro', 'X4b before the comp expiry: pro';
  update public.entitlement_grants set current_period_end = now() - interval '1 second' where user_id = p and source = 'comp';
  assert public.effective_tier_for(p) = 'pro', 'X4 Aspire + a live active Stripe Pro grant reads pro after the comp expiry';
  assert (select count(*) from public.entitlement_grants where user_id = u and source = 'stripe') = 0
     and (select count(*) from public.checkout_attempts where user_id = u) = 0, 'X5 the expiry created no Stripe grant and no checkout for the comp-only member';
  raise notice 'ASPIRE EXPIRY: ALL ASSERTIONS PASSED';
end $$;
rollback;
