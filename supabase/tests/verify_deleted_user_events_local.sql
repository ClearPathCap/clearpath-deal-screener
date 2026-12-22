-- ───────────────────────────────────────────────────────────────────────────
-- DF-DELETED-USER-EVENTS (migration 0028) — LOCAL-ONLY
-- suite. Run against a LOCAL stack AFTER applying 0001–0024, 0026 and 0028 (with
-- local_shim.sql first on a plain cluster). One transaction, ends in ROLLBACK:
-- zero persistent state. NEVER run against the live project.
--
-- Proves: an event for an account missing from auth.users fails in apply_stripe_grant exactly as today (23503), and
-- finish_deleted_user_event then finishes it once: 'skipped_deleted_user' only for the two statuses that are final at
-- Stripe (canceled, incomplete_expired), 'deleted_user_action_needed' for every other one (active, past_due, unpaid,
-- incomplete, paused, trialing, unknown, missing; review DU-1). Stripe's redelivery is then a duplicate. For a
-- user who exists it answers 'user_exists' and writes nothing. It refuses an event that is not being processed and bad
-- arguments, creates no grant, and only service_role may run it. The CHECK accepts the four old values and the two new.
-- ───────────────────────────────────────────────────────────────────────────
begin;
do $$
declare
  gone uuid := gen_random_uuid();   -- never in auth.users: a deleted account
  k    uuid := gen_random_uuid();   -- an existing account
  d text; v_state text; v_err text; v_code text; r record; i integer := 0;
  PE timestamptz := now() + interval '30 days';
begin
  insert into auth.users (id, email) values (k, 'deleted-events-k@example.test');

  -- G: today's failure is still the first thing that happens
  assert public.claim_stripe_event('evt_g1', 'customer.subscription.deleted', true) = 'claimed', 'G0 claimed';
  begin
    perform public.apply_stripe_grant('evt_g1', gone, 'sub_g', 'cus_g', 'investor', 'canceled', 'ended', PE, true, 28, now(), false);
    raise exception 'G1 FAIL: a grant was written for a deleted account';
  exception when foreign_key_violation then
    get stacked diagnostics v_code = returned_sqlstate;
  end;
  assert v_code = '23503', 'G1 the grant insert fails on the missing user (23503)';

  -- F: the finish step, ended subscription
  d := public.finish_deleted_user_event('evt_g1', true, gone, 'canceled');
  select state, apply_disposition into r from public.stripe_events where event_id = 'evt_g1' and livemode;
  assert d = 'skipped_deleted_user' and r.state = 'processed' and r.apply_disposition = 'skipped_deleted_user',
    'F1 a canceled subscription of a deleted account finishes as skipped_deleted_user';
  assert public.claim_stripe_event('evt_g1', 'customer.subscription.deleted', true) = 'already_processed',
    'F2 Stripe''s redelivery is a duplicate: no more retries';

  perform public.claim_stripe_event('evt_g1b', 'customer.subscription.updated', true);
  assert public.finish_deleted_user_event('evt_g1b', true, gone, 'incomplete_expired') = 'skipped_deleted_user', 'F3 incomplete_expired is final too';

  -- C: every status that is not final at Stripe needs a person (DU-1), also the ones DealFit normalizes to 'ended'
  for v_state in select unnest(array['active','past_due','unpaid','incomplete','paused','trialing','some_future_status', null]) loop
    i := i + 1;
    perform public.claim_stripe_event('evt_c' || i, 'customer.subscription.updated', true);
    d := public.finish_deleted_user_event('evt_c' || i, true, gone, v_state);
    assert d = 'deleted_user_action_needed' and (select apply_disposition from public.stripe_events where event_id = 'evt_c' || i and livemode) = 'deleted_user_action_needed',
      'C1 Stripe status ' || coalesce(v_state, 'NULL') || ' on a deleted account needs action: ' || coalesce(d, 'null');
  end loop;
  assert i = 8 and (select count(*) from public.stripe_events where apply_disposition = 'deleted_user_action_needed') = 8,
    'C2 the owner query finds all eight';

  -- U: an existing user is never finished this way
  perform public.claim_stripe_event('evt_k1', 'invoice.paid', true);
  d := public.finish_deleted_user_event('evt_k1', true, k, 'canceled');
  select state, apply_disposition into r from public.stripe_events where event_id = 'evt_k1' and livemode;
  assert d = 'user_exists' and r.state = 'processing' and r.apply_disposition is null,
    'U1 a user who exists: nothing written, the webhook keeps its retryable failure';

  -- X: refusals
  begin
    perform public.finish_deleted_user_event('evt_g1', true, gone, 'canceled');
    raise exception 'X1 FAIL: a finished event was finished again';
  exception when others then
    v_err := sqlerrm;
    if position('not being processed' in v_err) = 0 then raise; end if;
  end;
  begin
    perform public.finish_deleted_user_event('evt_unknown', true, gone, 'canceled');
    raise exception 'X2 FAIL: an unclaimed event was finished';
  exception when others then
    v_err := sqlerrm;
    if position('not being processed' in v_err) = 0 then raise; end if;
  end;
  begin
    perform public.finish_deleted_user_event('evt_k1', true, null, 'canceled');
    raise exception 'X3 FAIL: a missing user id was accepted';
  exception when others then
    v_err := sqlerrm;
    if position('invalid arguments' in v_err) = 0 then raise; end if;
  end;

  -- N: no entitlement, and who may run it
  assert (select count(*) from public.entitlement_grants where user_id = gone) = 0
     and public.effective_tier_for(gone) = 'starter', 'N1 no grant exists for the deleted account';
  assert has_function_privilege('service_role', 'public.finish_deleted_user_event(text,boolean,uuid,text)', 'execute')
     and not has_function_privilege('authenticated', 'public.finish_deleted_user_event(text,boolean,uuid,text)', 'execute')
     and not has_function_privilege('anon', 'public.finish_deleted_user_event(text,boolean,uuid,text)', 'execute'),
     'N2 only service_role may run it';

  -- K: the CHECK
  for v_state in select unnest(array['applied','noop_same_state','skipped_ended','reconciled_after_ambiguity','skipped_deleted_user','deleted_user_action_needed']) loop
    update public.stripe_events set apply_disposition = v_state where event_id = 'evt_k1' and livemode;
  end loop;
  begin
    update public.stripe_events set apply_disposition = 'something_else' where event_id = 'evt_k1' and livemode;
    raise exception 'K1 FAIL: an unknown disposition was accepted';
  exception when check_violation then null;
  end;
end $$;
rollback;
