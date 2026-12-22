-- ─────────────────────────────────────────────────────────────────────────────
-- DF-REVOKE-STICKS (migration 0026) — LOCAL-ONLY suite. Run against a LOCAL
-- stack AFTER applying 0001–0024 and 0026 (with local_shim.sql first on a plain
-- cluster). One transaction, ends in ROLLBACK: zero persistent state.
-- NEVER run against the live project.
--
-- Proves: a revoked Stripe grant is never written by apply_stripe_grant, in both
-- freshness modes, for a webhook event (recorded processed, 'skipped_revoked'),
-- a reconcile call, a refetch call and a terminal state; the member reads no
-- plan while revoked; restore_grant returns the row to 'ended' and gives no plan
-- by itself; the plan returns only from a later apply; a subscription Stripe
-- ended for good stays ended after a restore; restore_grant refuses comp grants
-- and rows that are not revoked; no API role may execute it; a NEW subscription
-- for the same person is unaffected; complimentary grants are untouched;
-- revoke_grant keeps its result, errors and privileges. (That a revoke waits for
-- an apply in flight cannot be shown on one connection: it is pinned by source in
-- tests/revokesticks RS-9, the same lock key as apply_stripe_grant.)
-- On a tree without 0026 this suite FAILS at R1c.
-- ─────────────────────────────────────────────────────────────────────────────
begin;
do $$
declare
  u uuid := gen_random_uuid();
  w uuid := gen_random_uuid();
  g uuid; gc uuid; d text; v_status text; v_ps text; v_err text; v_n integer; v_before text;
  PE timestamptz := now() + interval '30 days';
  T1 timestamptz := timestamptz '2026-12-22T12:00:01Z';
  T2 timestamptz := timestamptz '2026-12-22T12:00:02Z';
  T3 timestamptz := timestamptz '2026-12-22T12:00:03Z';
  T4 timestamptz := timestamptz '2026-12-22T12:00:04Z';
begin
  insert into auth.users (id, email) values (u, 'revoke-local@example.test'), (w, 'revoke-local-2@example.test');
  assert (select freshness_enforced from public.payment_config where id = 1) = false, 'gate defaults OFF';

  -- ═══ FLAG OFF (test mode) ═══════════════════════════════════════════════
  d := public.apply_stripe_grant(null, u, 'sRev', 'c1', 'investor', 'active', 'active', PE, false, 28, T1, false);
  assert d = 'applied' and public.effective_tier_for(u) = 'investor', 'R1a an active subscription gives the plan: ' || d;
  select id into g from public.entitlement_grants where stripe_subscription_id = 'sRev' and livemode = false;
  perform public.revoke_grant(g);
  assert public.effective_tier_for(u) = 'starter', 'R1b a revoked grant gives no plan';

  -- The live defect: the next event for the same subscription.
  insert into public.stripe_events (event_id, livemode, type) values ('evtR1', false, 'customer.subscription.updated');
  d := public.apply_stripe_grant('evtR1', u, 'sRev', 'c1', 'investor', 'active', 'active', PE, false, 28, T2, false);
  assert d = 'skipped_revoked', 'R1c the next Stripe event must not write over a revoke (0017 answered applied): ' || d;
  select status into v_status from public.entitlement_grants where id = g;
  assert v_status = 'revoked' and public.effective_tier_for(u) = 'starter', 'R1d the row is still revoked and the plan still off: ' || v_status;
  select state, apply_disposition into v_status, d from public.stripe_events where event_id = 'evtR1' and livemode = false;
  assert v_status = 'processed' and d = 'skipped_revoked', 'R1e the event is recorded processed, so Stripe does not retry it: ' || v_status || '/' || coalesce(d, 'null');

  -- reconcile (no event id), a refetch call, a tier change and a terminal state: all skipped.
  assert public.apply_stripe_grant(null, u, 'sRev', 'c1', 'investor', 'active', 'active', PE, false, 28, T3, false) = 'skipped_revoked', 'R2a reconcile';
  assert public.apply_stripe_grant(null, u, 'sRev', 'c1', 'pro', 'active', 'active', PE, false, 28, T3, true) = 'skipped_revoked', 'R2b refetch, other tier';
  assert public.apply_stripe_grant(null, u, 'sRev', 'c1', 'investor', 'past_due', 'grace', PE, false, 28, T3, false) = 'skipped_revoked', 'R2c grace';
  assert public.apply_stripe_grant(null, u, 'sRev', 'c1', 'investor', 'canceled', 'ended', PE, false, 28, T3, false) = 'skipped_revoked', 'R2d a terminal state does not un-revoke either';
  select status, provider_status, tier into v_status, v_ps, d from public.entitlement_grants where id = g;
  assert v_status = 'revoked' and v_ps = 'active' and d = 'investor', 'R2e nothing on the row moved: ' || v_status || '/' || v_ps || '/' || d;
  assert (select revoked_at is not null from public.entitlement_grants where id = g), 'R2f revoked_at kept';

  -- A NEW subscription for the same person is a new grant.
  assert public.apply_stripe_grant(null, u, 'sNew', 'c1', 'pro', 'active', 'active', PE, false, 28, T3, false) = 'applied', 'R3a a new subscription applies';
  assert public.effective_tier_for(u) = 'pro', 'R3b and gives its plan';
  assert (select status from public.entitlement_grants where id = g) = 'revoked', 'R3c the revoked grant stays revoked beside it';
  delete from public.entitlement_grants where stripe_subscription_id = 'sNew';

  -- restore_grant: lifts the revoke, gives nothing by itself.
  perform public.restore_grant(g);
  select status into v_status from public.entitlement_grants where id = g;
  assert v_status = 'ended' and (select revoked_at is null from public.entitlement_grants where id = g), 'R4a restore returns the row to ended: ' || v_status;
  assert public.effective_tier_for(u) = 'starter', 'R4b restore alone gives no plan';
  d := public.apply_stripe_grant(null, u, 'sRev', 'c1', 'investor', 'active', 'active', PE, false, 28, T4, false);
  assert d = 'applied' and public.effective_tier_for(u) = 'investor', 'R4c the plan returns from Stripe''s current state: ' || d;

  -- restore refuses what is not a revoked Stripe grant.
  begin perform public.restore_grant(g); v_err := null; exception when others then v_err := sqlerrm; end;
  assert v_err like '%is not a revoked Stripe grant%', 'R5a restore refuses a grant that is not revoked: ' || coalesce(v_err, 'no error');
  begin perform public.restore_grant(gen_random_uuid()); v_err := null; exception when others then v_err := sqlerrm; end;
  assert v_err like '%is not a revoked Stripe grant%', 'R5b restore refuses an unknown grant';

  -- Stripe ended it for good while revoked: after a restore it stays ended.
  perform public.revoke_grant(g);
  perform public.restore_grant(g);
  assert public.apply_stripe_grant(null, u, 'sRev', 'c1', 'investor', 'canceled', 'ended', PE, false, 28, T4, false) = 'applied', 'R6a the canceled state is read after the restore';
  assert public.apply_stripe_grant(null, u, 'sRev', 'c1', 'investor', 'active', 'active', PE, false, 28, now(), false) = 'skipped_ended', 'R6b and 0017''s terminal ratchet then holds';
  assert public.effective_tier_for(u) = 'starter', 'R6c no plan';

  -- ═══ FLAG ON (live mode) ════════════════════════════════════════════════
  update public.payment_config set freshness_enforced = true, mode = 'live' where id = 1;
  assert public.apply_stripe_grant(null, w, 'sLive', 'c2', 'pro', 'active', 'active', PE, true, 28, T1, false) = 'applied', 'R7a live active';
  select id into g from public.entitlement_grants where stripe_subscription_id = 'sLive' and livemode = true;
  assert public.effective_tier_for(w) = 'pro', 'R7b live plan';
  perform public.revoke_grant(g);
  insert into public.stripe_events (event_id, livemode, type) values ('evtR7', true, 'invoice.paid');
  assert public.apply_stripe_grant('evtR7', w, 'sLive', 'c2', 'pro', 'active', 'active', PE + interval '30 days', true, 28, T2, false) = 'skipped_revoked', 'R7c a newer stamped renewal does not un-revoke';
  assert public.apply_stripe_grant(null, w, 'sLive', 'c2', 'pro', 'active', 'active', PE, true, 28, T1, false) = 'skipped_revoked', 'R7d an older stamp is skipped too, never needs_refetch';
  assert public.apply_stripe_grant(null, w, 'sLive', 'c2', 'pro', 'active', 'active', PE, true, 28, null, false) = 'skipped_revoked', 'R7e an unstamped call is skipped, not refused';
  select state, apply_disposition into v_status, d from public.stripe_events where event_id = 'evtR7' and livemode = true;
  assert v_status = 'processed' and d = 'skipped_revoked' and public.effective_tier_for(w) = 'starter', 'R7f recorded, no plan';
  perform public.restore_grant(g);
  assert public.effective_tier_for(w) = 'starter', 'R8a restored, still no plan';
  assert (select state_at >= now() - interval '1 minute' from public.entitlement_grants where id = g), 'R8a2 the restore stamps the row with its own time';
  assert public.apply_stripe_grant(null, w, 'sLive', 'c2', 'pro', 'active', 'active', PE, true, 28, T1, false) = 'needs_refetch', 'R8b a stamp no newer than the stored one cannot restore the plan (K-5 unchanged)';
  assert public.apply_stripe_grant(null, w, 'sLive', 'c2', 'pro', 'active', 'active', PE, true, 28, T3, false) = 'needs_refetch', 'R8b2 a read made after the old stamp but BEFORE the restore cannot restore the plan either (review finding 4)';
  assert public.effective_tier_for(w) = 'starter', 'R8c still no plan';
  assert public.apply_stripe_grant(null, w, 'sLive', 'c2', 'pro', 'active', 'active', PE, true, 28, now() + interval '1 second', true) = 'reconciled_after_ambiguity', 'R8d a read made after the restore gives the plan back';
  assert public.effective_tier_for(w) = 'pro', 'R8e plan back from current state';
  update public.payment_config set freshness_enforced = false, mode = 'test' where id = 1;

  -- ═══ revoke_grant keeps 0008's behaviour ═════════════════════════════════
  select id into g from public.entitlement_grants where stripe_subscription_id = 'sLive' and livemode = true;
  perform public.revoke_grant(g);
  begin perform public.revoke_grant(g); v_err := null; exception when others then v_err := sqlerrm; end;
  assert v_err like '%not found or already revoked%', 'R12a a second revoke raises as before: ' || coalesce(v_err, 'no error');
  begin perform public.revoke_grant(gen_random_uuid()); v_err := null; exception when others then v_err := sqlerrm; end;
  assert v_err like '%not found or already revoked%', 'R12b an unknown grant raises as before';
  assert not has_function_privilege('anon', 'public.revoke_grant(uuid)', 'execute') and not has_function_privilege('authenticated', 'public.revoke_grant(uuid)', 'execute')
     and not has_function_privilege('service_role', 'public.revoke_grant(uuid)', 'execute'), 'R12c no API role may revoke a grant, as before';

  -- ═══ complimentary grants are not touched ═══════════════════════════════
  insert into public.entitlement_grants (user_id, tier, source, purpose, status)
  values (u, 'investor', 'comp', 'business', 'active') returning id into gc;
  select md5(row_to_json(e)::text) into v_before from public.entitlement_grants e where id = gc;
  perform public.revoke_grant(gc);
  begin perform public.restore_grant(gc); v_err := null; exception when others then v_err := sqlerrm; end;
  assert v_err like '%is not a revoked Stripe grant%', 'R9a restore_grant refuses a complimentary grant: ' || coalesce(v_err, 'no error');
  assert (select status from public.entitlement_grants where id = gc) = 'revoked', 'R9b it stays revoked';

  -- ═══ privileges and the column check ════════════════════════════════════
  assert not has_function_privilege('anon', 'public.restore_grant(uuid)', 'execute')
     and not has_function_privilege('authenticated', 'public.restore_grant(uuid)', 'execute')
     and not has_function_privilege('service_role', 'public.restore_grant(uuid)', 'execute'), 'R10a no API role may restore a grant';
  assert has_function_privilege('service_role', 'public.apply_stripe_grant(text, uuid, text, text, text, text, text, timestamptz, boolean, integer, timestamptz, boolean)', 'execute')
     and not has_function_privilege('authenticated', 'public.apply_stripe_grant(text, uuid, text, text, text, text, text, timestamptz, boolean, integer, timestamptz, boolean)', 'execute'), 'R10b apply_stripe_grant keeps its grants';
  select count(*) into v_n from pg_catalog.pg_constraint con join pg_catalog.pg_class rel on rel.oid = con.conrelid
   where rel.relname = 'stripe_events' and con.contype = 'c' and pg_catalog.pg_get_constraintdef(con.oid) like '%apply_disposition%';
  assert v_n = 1, 'R11a exactly one check on apply_disposition: ' || v_n;
  begin update public.stripe_events set apply_disposition = 'bogus' where event_id = 'evtR1'; v_err := null; exception when check_violation then v_err := 'refused'; end;
  assert v_err = 'refused', 'R11b an unknown disposition is still refused';

  raise notice 'REVOKE STICKS: ALL ASSERTIONS PASSED';
end $$;
rollback;
