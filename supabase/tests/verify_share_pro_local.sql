-- ─────────────────────────────────────────────────────────────────────────────
-- Hidden-address sharing is Pro on the server (migration 0027) — LOCAL-ONLY
-- suite. Run against a LOCAL stack AFTER applying 0001–0024 and 0027
-- (local_shim.sql first on a plain cluster). One transaction, ends in ROLLBACK:
-- zero persistent state. NEVER run against the live project.
--
-- Proves: a deal marked hidden gets a link only on Pro; a hidden deal is served
-- only while its owner is on Pro, and otherwise answers exactly like a revoked
-- link (the address is never shown); the link works again by itself when Pro
-- returns; an Investor's open deals share as before; Starter is refused as
-- before; grants are unchanged. verify_share_hidden_local.sql (0024's own suite,
-- a Pro owner) must still pass unchanged after 0027.
-- On a tree without 0027 this suite FAILS at P1b.
-- ─────────────────────────────────────────────────────────────────────────────
begin;
do $$
declare
  up uuid := gen_random_uuid();   -- Pro
  ui uuid := gen_random_uuid();   -- Investor
  uf uuid := gen_random_uuid();   -- Starter
  gp uuid; v jsonb; r jsonb; t_open text; t_hid text; t_late text; t_pro text; t_proopen text; gone jsonb;
  open_deal jsonb; hid_deal jsonb;
begin
  insert into auth.users (id, email) values (up, 'share-pro@example.test'), (ui, 'share-inv@example.test'), (uf, 'share-free@example.test');
  insert into public.entitlement_grants (user_id, tier, source, purpose, status) values (up, 'pro', 'comp', 'business', 'active') returning id into gp;
  insert into public.entitlement_grants (user_id, tier, source, purpose, status) values (ui, 'investor', 'comp', 'business', 'active');

  open_deal := jsonb_build_object('id', 1, 'name', '12 Open Elm St — Charlotte NC', 'type', 'flip', 'verdict', 'v', 'cls', 'hot', 'date', 'd', 'stats', jsonb_build_array(),
    'data', jsonb_build_object('addr', '12 Open Elm St, Charlotte, NC 28205', 'zip', '28205', 'city', 'Charlotte', 'state', 'NC', 'ask', 100000));
  hid_deal := jsonb_build_object('id', 2, 'name', 'Fix & Flip · Charlotte, NC', 'type', 'flip', 'verdict', 'v', 'cls', 'hot', 'date', 'd', 'stats', jsonb_build_array(),
    'data', jsonb_build_object('addr', '', 'zip', '', 'ws', true, 'city', 'Charlotte', 'state', 'NC', 'ask', 100000),
    'priv', jsonb_build_object('hidden', true, 'name', '77 Secret Pine Rd', 'addr', '77 Secret Pine Rd, Charlotte, NC 28205', 'zip', '28205'));

  -- ══ Investor ══════════════════════════════════════════════════════════════
  perform set_config('request.jwt.claim.sub', ui::text, true);
  perform public.save_pipeline(jsonb_build_array(open_deal, hid_deal, open_deal || jsonb_build_object('id', 3)));
  r := public.create_deal_share(1);
  assert r->>'ok' = 'true' and r->>'token' ~ '^[0-9a-f]{32}$', 'P1a an Investor still shares an open deal: ' || r::text;
  t_open := r->>'token';
  r := public.create_deal_share(2);
  assert r->>'ok' = 'false' and r->>'msg' = 'Hiding the address on a shared link is a Pro feature.' and not (r ? 'token'), 'P1b a hidden deal gets no link below Pro (0014 minted one): ' || r::text;
  assert (select count(*) from public.deal_share_links where user_id = ui and deal_id = 2) = 0, 'P1c and no link row was written';
  t_late := public.create_deal_share(3)->>'token';
  -- the deal is marked hidden AFTER its link exists (a changed or out-of-date copy of the app)
  perform public.save_pipeline(jsonb_build_array(open_deal, hid_deal,
    jsonb_build_object('id', 3, 'name', '12 Open Elm St — Charlotte NC', 'type', 'flip', 'verdict', 'v', 'cls', 'hot', 'date', 'd', 'stats', jsonb_build_array(),
      'data', jsonb_build_object('addr', '12 Open Elm St, Charlotte, NC 28205', 'zip', '28205', 'city', 'Charlotte', 'state', 'NC'), 'priv', jsonb_build_object('hidden', true))));
  perform set_config('request.jwt.claim.sub', '', true);
  gone := public.get_shared_deal('00000000000000000000000000000000');
  assert gone = jsonb_build_object('ok', false, 'msg', 'not_found'), 'P2a the reference answer for a link that does not exist';
  v := public.get_shared_deal(t_late);
  assert v = gone, 'P2b a hidden deal below Pro answers exactly like a missing link: ' || v::text;
  assert position('Open Elm' in v::text) = 0 and position('28205' in v::text) = 0, 'P2c and shows no address';
  v := public.get_shared_deal(t_open);
  assert v->>'ok' = 'true' and v->'deal'->>'name' = '12 Open Elm St — Charlotte NC' and v->'deal'->'data'->>'addr' = '12 Open Elm St, Charlotte, NC 28205', 'P2d the Investor''s open deal reads as before';
  -- the owner shows the address again: the link works
  perform set_config('request.jwt.claim.sub', ui::text, true);
  perform public.save_pipeline(jsonb_build_array(open_deal, hid_deal, open_deal || jsonb_build_object('id', 3)));
  perform set_config('request.jwt.claim.sub', '', true);
  assert public.get_shared_deal(t_late)->>'ok' = 'true', 'P2e un-hidden by its owner, the same link works';

  -- ══ Pro ═══════════════════════════════════════════════════════════════════
  perform set_config('request.jwt.claim.sub', up::text, true);
  perform public.save_pipeline(jsonb_build_array(open_deal, hid_deal));
  r := public.create_deal_share(2);
  assert r->>'ok' = 'true', 'P3a Pro shares a hidden deal: ' || r::text;
  t_pro := r->>'token';
  t_proopen := public.create_deal_share(1)->>'token';
  perform set_config('request.jwt.claim.sub', '', true);
  v := public.get_shared_deal(t_pro);
  assert v->>'ok' = 'true' and v->'deal'->'data'->>'addr' = '' and v->'deal'->'data'->>'ws' = 'true' and v->'deal'->>'name' = 'Fix & Flip · Charlotte, NC'
     and position('Secret Pine' in v::text) = 0, 'P3b the hidden deal is served, without its address: ' || v::text;

  -- Pro ends: the hidden link goes dark, the open one stays, nothing is revealed
  update public.entitlement_grants set status = 'ended' where id = gp;
  assert public.effective_tier_for(up) = 'starter', 'P4a the owner is no longer on Pro';
  v := public.get_shared_deal(t_pro);
  assert v = gone and position('Secret Pine' in v::text) = 0, 'P4b the hidden link answers not_found, never the address: ' || v::text;
  assert public.get_shared_deal(t_proopen)->>'ok' = 'true', 'P4c an existing link to an open deal is not affected (as before)';
  -- Pro returns: the same link works again, still hidden
  update public.entitlement_grants set status = 'active' where id = gp;
  v := public.get_shared_deal(t_pro);
  assert v->>'ok' = 'true' and v->'deal'->'data'->>'addr' = '' and position('Secret Pine' in v::text) = 0, 'P4d back on Pro, the link works and is still hidden';
  -- a move down to Investor: hidden is Pro only
  update public.entitlement_grants set tier = 'investor' where id = gp;
  assert public.get_shared_deal(t_pro) = gone, 'P4e on Investor the hidden link answers not_found';
  perform set_config('request.jwt.claim.sub', up::text, true);
  assert public.create_deal_share(2)->>'ok' = 'false', 'P4f and a new link for the hidden deal is refused';
  update public.entitlement_grants set tier = 'pro' where id = gp;

  -- ══ Starter, and grants ═══════════════════════════════════════════════════
  perform set_config('request.jwt.claim.sub', uf::text, true);
  perform public.save_pipeline(jsonb_build_array(open_deal));
  r := public.create_deal_share(1);
  assert r->>'ok' = 'false' and r->>'msg' = 'Deal sharing is an Investor feature.', 'P5a Starter is refused as before: ' || r::text;
  perform set_config('request.jwt.claim.sub', '', true);
  assert has_function_privilege('anon', 'public.get_shared_deal(text)', 'execute') and has_function_privilege('authenticated', 'public.get_shared_deal(text)', 'execute')
     and not has_function_privilege('service_role', 'public.get_shared_deal(text)', 'execute'), 'P6a get_shared_deal keeps its grants';
  assert has_function_privilege('authenticated', 'public.create_deal_share(bigint)', 'execute') and not has_function_privilege('anon', 'public.create_deal_share(bigint)', 'execute'), 'P6b create_deal_share keeps its grants';
  assert not has_function_privilege('anon', 'public.effective_tier_for(uuid)', 'execute') and not has_function_privilege('authenticated', 'public.effective_tier_for(uuid)', 'execute'), 'P6c the plan lookup stays closed to API roles';

  raise notice 'SHARE PRO: ALL ASSERTIONS PASSED';
end $$;
rollback;
