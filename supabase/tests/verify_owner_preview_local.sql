-- ───────────────────────────────────────────────────────────────────────────
-- DF-OWNER-01 · Customer Experience Preview — LOCAL-ONLY suite (migration 0029).
-- Run against a LOCAL Postgres (supabase/tests/local_shim.sql first) AFTER
-- applying 0001–0029. One transaction, ends in ROLLBACK — zero persistent state.
-- NEVER run against the live project.
--
-- Law under test:
--   §P  privilege posture: owner-only server enforcement, no API-role table
--       access, definer hygiene, no user-id parameter on any preview writer.
--   §N  a non-owner (or a signed-out caller) cannot start, end, see or hold a
--       preview, cannot change any tier, and leaves no trace.
--   §R  the four views are REAL entitlements: an owner previewing Starter,
--       Investor or Pro gets exactly what a real customer on that plan gets from
--       every server gate (current_tier, get_market_intel, set_user_market slot
--       limits, create_deal_share) — compared row for row against real
--       customers holding real grants. Signed out = no session = 'starter'.
--   §B  billing truth is untouched: effective_tier_for() and
--       begin_checkout_attempt() never see a preview; no grant row is written.
--   §E  short-lived: minutes clamped 5–120, table constraint, expiry and owner
--       removal revert to the real plan at once; end_tier_preview works.
--   §C  current_tier() is contract-preserving for everyone without a preview.
-- ───────────────────────────────────────────────────────────────────────────
begin;

do $$
declare
  o_free uuid := gen_random_uuid();   -- owner principal, real plan Starter (no grants)
  o_pro  uuid := gen_random_uuid();   -- owner principal, real plan Pro (comp grant)
  c_free uuid := gen_random_uuid();   -- real customer, Starter
  c_inv  uuid := gen_random_uuid();   -- real customer, Investor (comp grant)
  c_pro  uuid := gen_random_uuid();   -- real customer, Pro (comp grant)
  x      uuid := gen_random_uuid();   -- non-owner who tries everything
  v      jsonb;
  v2     jsonb;
  t      text;
  real_u uuid;
  n      integer;
  denied boolean;
  mk     text[] := array['charleston-sc', 'augusta-ga', 'columbia-sc'];
  intel_o jsonb; intel_r jsonb;
  slots_o text;  slots_r text;
  share_o boolean; share_r boolean;
  grants_before integer;
  fn     text;
begin
  insert into auth.users (id, email) values
    (o_free, 'owner-free@example.test'), (o_pro, 'owner-pro@example.test'),
    (c_free, 'cust-free@example.test'),  (c_inv, 'cust-inv@example.test'),
    (c_pro, 'cust-pro@example.test'),    (x, 'not-owner@example.test');

  -- Real grants, the same shape verify_grants_local / verify_share_local use.
  insert into public.entitlement_grants (user_id, tier, source, purpose, status) values
    (c_inv, 'investor', 'comp', 'business', 'active'),
    (c_pro, 'pro',      'comp', 'business', 'active'),
    (o_pro, 'pro',      'comp', 'business', 'active');

  -- The owner's SQL-Editor step (activation): name the owner principals.
  insert into public.owner_principals (user_id, note) values (o_free, 'local owner A'), (o_pro, 'local owner B');

  -- One saved deal (id 501) in every pipeline, so create_deal_share can be compared.
  foreach real_u in array array[o_free, o_pro, c_free, c_inv, c_pro, x] loop
    perform set_config('request.jwt.claim.sub', real_u::text, true);
    perform public.save_pipeline(jsonb_build_array(jsonb_build_object(
      'id', 501, 'name', 'Synthetic deal', 'type', 'flip', 'data', jsonb_build_object('ask', 100000))));
  end loop;

  -- ══ §P privilege posture ═══════════════════════════════════════════════════
  foreach fn in array array['public.owner_preview_status()', 'public.start_tier_preview(text, integer)',
                            'public.end_tier_preview()', 'public.current_tier()'] loop
    assert not has_function_privilege('anon', fn, 'execute'), 'P1 anon cannot execute ' || fn;
    assert has_function_privilege('authenticated', fn, 'execute'), 'P2 authenticated can execute ' || fn;
  end loop;
  foreach fn in array array['public.owner_preview_tier_for(uuid)', 'public.owner_preview_active(uuid)',
                            'public.effective_tier_for(uuid)'] loop
    assert not has_function_privilege('anon', fn, 'execute'), 'P3 anon cannot execute ' || fn;
    assert not has_function_privilege('authenticated', fn, 'execute'), 'P3 authenticated cannot execute ' || fn;
  end loop;
  assert has_function_privilege('service_role', 'public.owner_preview_active(uuid)', 'execute'),
    'P4 service_role (Edge Functions) can ask whether a caller is previewing';
  foreach fn in array array['public.owner_preview_tier_for(uuid)', 'public.owner_preview_status()',
                            'public.start_tier_preview(text, integer)', 'public.end_tier_preview()'] loop
    assert not has_function_privilege('service_role', fn, 'execute'), 'P4 service_role cannot execute ' || fn;
  end loop;
  foreach t in array array['owner_principals', 'tier_previews', 'tier_preview_log'] loop
    foreach fn in array array['anon', 'authenticated', 'service_role'] loop
      assert not has_table_privilege(fn, 'public.' || t, 'select')
         and not has_table_privilege(fn, 'public.' || t, 'insert')
         and not has_table_privilege(fn, 'public.' || t, 'update')
         and not has_table_privilege(fn, 'public.' || t, 'delete'), 'P5 ' || fn || ' has no privilege on ' || t;
    end loop;
    assert (select c.relrowsecurity from pg_class c where c.oid = ('public.' || t)::regclass), 'P6 RLS on ' || t;
    assert not exists (select 1 from pg_policy p where p.polrelid = ('public.' || t)::regclass), 'P6 no policy on ' || t;
  end loop;
  -- Definer hygiene on every new or rewritten function.
  select count(*) into n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'public'
     and p.proname in ('owner_preview_tier_for', 'current_tier', 'owner_preview_status',
                       'start_tier_preview', 'end_tier_preview', 'owner_preview_active')
     and p.prosecdef and p.proconfig @> array['search_path=""'];
  assert n = 6, 'P7 all six functions are SECURITY DEFINER with search_path = '''' (got ' || n || ')';
  -- No impersonation by construction: nothing a client may call takes a user id.
  select count(*) into n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'public'
     and p.proname in ('owner_preview_status', 'start_tier_preview', 'end_tier_preview', 'current_tier')
     and 'uuid'::regtype = any (p.proargtypes::oid[]::regtype[]);
  assert n = 0, 'P8 no client-callable preview function has a uuid (user) parameter';

  -- ══ §N non-owner and signed-out callers ════════════════════════════════════
  perform set_config('request.jwt.claim.sub', x::text, true);
  v := public.owner_preview_status();
  assert v = '{"owner": false}'::jsonb, 'N1 a non-owner learns only owner=false about itself';
  foreach t in array array['starter', 'investor', 'pro'] loop
    v := public.start_tier_preview(t, 30);
    assert (v->>'ok')::boolean = false, 'N2 a non-owner cannot start a ' || t || ' preview';
  end loop;
  v := public.end_tier_preview();
  assert (v->>'ok')::boolean = false, 'N3 a non-owner cannot end a preview';
  assert public.current_tier() = 'starter', 'N4 the non-owner''s plan is unchanged (starter)';
  assert not exists (select 1 from public.tier_previews where user_id = x), 'N5 no preview row for a non-owner';
  assert not exists (select 1 from public.tier_preview_log where user_id = x), 'N6 a refused call writes no log row (no new customer data)';
  -- The same refusals for a non-owner with a REAL paid plan: still nothing.
  perform set_config('request.jwt.claim.sub', c_inv::text, true);
  v := public.start_tier_preview('pro', 30);
  assert (v->>'ok')::boolean = false and public.current_tier() = 'investor', 'N7 a paying customer cannot preview Pro; their real plan stands';
  v := public.start_tier_preview('starter', 30);
  assert (v->>'ok')::boolean = false and public.current_tier() = 'investor', 'N7b …nor change their own plan down';
  -- Signed out.
  perform set_config('request.jwt.claim.sub', '', true);
  v := public.owner_preview_status();
  assert v = '{"owner": false}'::jsonb, 'N8 signed out: owner=false';
  v := public.start_tier_preview('pro', 30);
  assert (v->>'ok')::boolean = false, 'N9 signed out: no preview';
  assert public.current_tier() = 'starter', 'N10 signed out: current_tier is starter (the signed-out view)';
  -- Direct table writes from the API role are refused (privilege, not just RLS).
  perform set_config('request.jwt.claim.sub', x::text, true);
  denied := false;
  begin
    execute 'set local role authenticated';
    insert into public.tier_previews (user_id, tier, expires_at) values (x, 'pro', now() + interval '10 minutes');
  exception when insufficient_privilege then denied := true;
  end;
  execute 'reset role';
  assert denied, 'N11 authenticated cannot insert a preview row directly';
  denied := false;
  begin
    execute 'set local role authenticated';
    insert into public.owner_principals (user_id) values (x);
  exception when insufficient_privilege then denied := true;
  end;
  execute 'reset role';
  assert denied, 'N12 authenticated cannot make itself an owner';
  denied := false;
  begin
    execute 'set local role authenticated';
    perform 1 from public.tier_previews;
  exception when insufficient_privilege then denied := true;
  end;
  execute 'reset role';
  assert denied, 'N13 authenticated cannot read anyone''s preview rows';
  denied := false;
  begin
    execute 'set local role authenticated';
    perform public.owner_preview_active(o_free);
  exception when insufficient_privilege then denied := true;
  end;
  execute 'reset role';
  assert denied, 'N14 authenticated cannot ask about another account''s preview';
  -- Even the table itself refuses a preview for a non-owner (foreign key): never another account.
  denied := false;
  begin
    insert into public.tier_previews (user_id, tier, expires_at) values (c_free, 'pro', now() + interval '10 minutes');
  exception when foreign_key_violation then denied := true;
  end;
  assert denied, 'N15 a preview row can exist only for an owner principal (FK), even for a superuser';

  -- ══ §R the three signed-in views equal real entitlements ══════════════════
  select count(*) into grants_before from public.entitlement_grants;
  foreach t in array array['starter', 'investor', 'pro'] loop
    real_u := case t when 'starter' then c_free when 'investor' then c_inv else c_pro end;

    perform set_config('request.jwt.claim.sub', o_free::text, true);
    v := public.start_tier_preview(t, 30);
    assert (v->>'ok')::boolean and v->>'preview_tier' = t, 'R1 owner starts a ' || t || ' preview';
    v2 := public.owner_preview_status();
    assert v2->>'preview_tier' = t and v2->>'account_tier' = 'starter' and (v2->>'owner')::boolean,
      'R2 status names the preview (' || t || ') and the owner''s real plan (starter)';
    assert public.current_tier() = t, 'R3 current_tier answers the preview (' || t || ')';

    -- Owner side of every server gate.
    select coalesce(jsonb_agg(to_jsonb(r) order by r.market_id), '[]'::jsonb) into intel_o from public.get_market_intel(mk) r;
    select string_agg((public.set_user_market(s, 'charleston-sc')->>'ok'), ',' order by s) into slots_o from generate_series(0, 5) s;
    share_o := (public.create_deal_share(501)->>'ok')::boolean;

    -- The real customer on that plan.
    perform set_config('request.jwt.claim.sub', real_u::text, true);
    assert public.current_tier() = t, 'R4 the real ' || t || ' customer resolves ' || t;
    select coalesce(jsonb_agg(to_jsonb(r) order by r.market_id), '[]'::jsonb) into intel_r from public.get_market_intel(mk) r;
    select string_agg((public.set_user_market(s, 'charleston-sc')->>'ok'), ',' order by s) into slots_r from generate_series(0, 5) s;
    share_r := (public.create_deal_share(501)->>'ok')::boolean;

    assert intel_o = intel_r, 'R5 get_market_intel is identical to a real ' || t || ' customer';
    assert slots_o = slots_r, 'R6 set_user_market slot limits are identical to a real ' || t || ' customer (' || slots_o || ' vs ' || slots_r || ')';
    assert share_o = share_r, 'R7 create_deal_share is identical to a real ' || t || ' customer';

    -- Nobody else moved.
    perform set_config('request.jwt.claim.sub', c_free::text, true);
    assert public.current_tier() = 'starter', 'R8 another account is untouched by the owner''s ' || t || ' preview';
  end loop;
  -- Spot-check the gates are really distinguishing (not trivially equal).
  perform set_config('request.jwt.claim.sub', c_free::text, true);
  assert not exists (select 1 from public.get_market_intel(mk)), 'R9a starter gets no market intel';
  perform set_config('request.jwt.claim.sub', c_inv::text, true);
  assert exists (select 1 from public.get_market_intel(mk) r where r.source_url is null)
     and not exists (select 1 from public.get_market_intel(mk) r where r.source_url is not null), 'R9b investor gets numbers, no analyst sources';
  perform set_config('request.jwt.claim.sub', c_pro::text, true);
  assert exists (select 1 from public.get_market_intel(mk) r where r.source_url is not null), 'R9c pro gets analyst sources';
  -- A Pro owner previews Starter: the paid data is really withheld, server-side.
  perform set_config('request.jwt.claim.sub', o_pro::text, true);
  v := public.start_tier_preview('starter', 30);
  assert public.current_tier() = 'starter', 'R10a a Pro owner previewing Starter resolves starter';
  assert not exists (select 1 from public.get_market_intel(mk)), 'R10b …and the server withholds Pro and Investor data';
  assert (public.create_deal_share(501)->>'ok')::boolean = false, 'R10c …and refuses sharing, as for any Starter customer';

  -- ══ §B billing truth untouched ═════════════════════════════════════════════
  assert public.effective_tier_for(o_pro) = 'pro', 'B1 the Pro owner''s billing-side tier stays pro while previewing starter';
  perform set_config('request.jwt.claim.sub', o_free::text, true);
  v := public.start_tier_preview('pro', 30);
  assert public.current_tier() = 'pro' and public.effective_tier_for(o_free) = 'starter',
    'B2 a Starter owner previewing Pro is still starter to billing';
  select count(*) into n from public.entitlement_grants;
  assert n = grants_before, 'B3 no preview wrote, changed or removed an entitlement grant';
  assert not exists (select 1 from public.entitlement_grants where user_id = o_free), 'B4 the Starter owner holds no grant at all';
  update public.payment_config set checkout_enabled = true where id = 1;   -- local only; rolled back
  v := public.begin_checkout_attempt(o_pro, 'investor');
  assert v->>'outcome' = 'refused_same_tier' and v->>'effective_tier' = 'pro',
    'B5 checkout sees the Pro owner''s REAL plan, not the Starter preview';
  v := public.begin_checkout_attempt(o_free, 'investor');
  assert v->>'outcome' = 'claimed', 'B6 checkout sees the Starter owner as starter, not the Pro preview';
  assert public.owner_preview_active(o_free) and public.owner_preview_active(o_pro) and not public.owner_preview_active(c_pro),
    'B7 owner_preview_active is true exactly for owners with a live preview (Edge Functions refuse then)';

  -- ══ §E short-lived, expiry, removal, end ═══════════════════════════════════
  perform set_config('request.jwt.claim.sub', o_free::text, true);
  v := public.start_tier_preview('investor', 1);
  assert (v->>'expires_at')::timestamptz = now() + interval '5 minutes', 'E1 minutes are clamped up to 5';
  v := public.start_tier_preview('investor', 100000);
  assert (v->>'expires_at')::timestamptz = now() + interval '120 minutes', 'E2 minutes are clamped down to 120';
  v := public.start_tier_preview('investor', null);
  assert (v->>'expires_at')::timestamptz = now() + interval '30 minutes', 'E3 default is 30 minutes';
  select count(*) into n from public.tier_previews where user_id = o_free;
  assert n = 1, 'E4 one preview row per owner (a new start replaces the old one)';
  v := public.start_tier_preview('platinum', 30);
  assert (v->>'ok')::boolean = false and public.current_tier() = 'investor', 'E5 an unknown plan is refused and changes nothing';
  denied := false;
  begin
    update public.tier_previews set expires_at = started_at + interval '3 hours' where user_id = o_free;
  exception when check_violation then denied := true;
  end;
  assert denied, 'E6 the table itself refuses a preview longer than 120 minutes';
  -- Expiry: an expired row is ignored at once (no cleanup job needed).
  update public.tier_previews set started_at = now() - interval '61 minutes', expires_at = now() - interval '1 minute'
   where user_id = o_free;
  assert public.current_tier() = 'starter', 'E7 an expired preview reverts to the real plan';
  assert public.owner_preview_status()->'preview_tier' = 'null'::jsonb, 'E8 status shows no live preview after expiry';
  assert not public.owner_preview_active(o_free), 'E9 billing guard sees no preview after expiry';
  -- Removing the owner role voids a live preview immediately.
  perform set_config('request.jwt.claim.sub', o_pro::text, true);
  assert public.current_tier() = 'starter', 'E10 precondition: the Pro owner is previewing starter';
  delete from public.owner_principals where user_id = o_pro;
  assert public.current_tier() = 'pro', 'E11 removing the owner principal restores the real plan at once';
  v := public.start_tier_preview('investor', 30);
  assert (v->>'ok')::boolean = false and public.owner_preview_status() = '{"owner": false}'::jsonb,
    'E12 a removed owner can no longer preview';
  -- end_tier_preview.
  perform set_config('request.jwt.claim.sub', o_free::text, true);
  v := public.start_tier_preview('pro', 30);
  assert public.current_tier() = 'pro', 'E13 precondition: previewing pro';
  v := public.end_tier_preview();
  assert (v->>'ok')::boolean and (v->>'ended')::boolean, 'E14 end_tier_preview ends the live preview';
  assert public.current_tier() = 'starter', 'E15 …and the owner is back on the real plan';
  v := public.end_tier_preview();
  assert (v->>'ok')::boolean and not (v->>'ended')::boolean, 'E16 ending twice is harmless';
  select count(*) into n from public.tier_preview_log where user_id not in (o_free, o_pro);
  assert n = 0, 'E17 the log holds owner actions only';
  select count(*) into n from public.tier_preview_log where user_id = o_free and action = 'end';
  assert n = 1, 'E18 one end is logged (the second end ended nothing)';
  -- Defense in depth: the FK already makes an orphan preview impossible; plant one with FK triggers off
  -- (superuser, local only) and prove the resolver still ignores a preview that has no owner behind it.
  execute 'set local session_replication_role = replica';
  insert into public.tier_previews (user_id, tier, expires_at) values (c_free, 'pro', now() + interval '10 minutes');
  execute 'set local session_replication_role = origin';
  perform set_config('request.jwt.claim.sub', c_free::text, true);
  assert public.current_tier() = 'starter' and not public.owner_preview_active(c_free),
    'E19 a preview row without an owner principal behind it grants nothing';
  delete from public.tier_previews where user_id = c_free;

  -- ══ §C contract preserved for everyone without a preview ══════════════════
  foreach real_u in array array[c_free, c_inv, c_pro, x, o_free, o_pro] loop
    perform set_config('request.jwt.claim.sub', real_u::text, true);
    assert public.current_tier() = public.effective_tier_for(real_u),
      'C1 current_tier() = effective_tier_for() for ' || real_u;
  end loop;

  raise notice 'verify_owner_preview_local: all assertions passed';
end $$;

rollback;
