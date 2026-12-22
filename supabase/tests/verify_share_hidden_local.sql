-- ─────────────────────────────────────────────────────────────────────────────
-- Shared-deal hidden-address guard — LOCAL-ONLY suite (migration 0024).
-- Run against a LOCAL stack AFTER applying 0001–0014 (or everything through
-- 0018: no later migration touches these objects) and 0024, local_shim.sql
-- first on a plain cluster. One transaction, ends in ROLLBACK — zero
-- persistent state. NEVER run against the live project.
--
-- Law under test: a saved deal marked hidden (`priv.hidden` = true) never gives
-- a link holder the street address, the ZIP, a value that repeats the address,
-- street text in the City box, the saved name, the notes or anything in
-- `priv`, WHATEVER form the deal was stored in; a correctly stored hidden deal
-- and every deal that is not hidden read exactly as under 0014.
-- ─────────────────────────────────────────────────────────────────────────────
begin;

do $$
declare
  u1 uuid := gen_random_uuid();
  v jsonb;
  t_open text; t_good text; t_leak text; t_city text; t_nocity text; t_odd text;
  k text;
begin
  insert into auth.users (id, email) values (u1, 'hidden-owner@example.test');
  insert into public.entitlement_grants (user_id, tier, source, purpose, status)
  values (u1, 'pro', 'comp', 'business', 'active');

  perform set_config('request.jwt.claim.sub', u1::text, true);
  perform public.save_pipeline(jsonb_build_array(
    -- 1 · not hidden: must read exactly as 0014 returns it
    jsonb_build_object('id', 1, 'name', '412 Test Oak St — Charlotte NC', 'type', 'flip', 'verdict', 'Strong Flip Play', 'cls', 'hot',
      'notes', 'PRIVATE note', 'date', 'Dec 21, 2026', 'marketLabel', 'Charlotte, NC',
      'stats', jsonb_build_array(jsonb_build_object('l', 'Profit', 'v', '$68,170')),
      'data', jsonb_build_object('addr', '412 Test Oak St, Charlotte, NC 28205', 'zip', '28205', 'city', 'Charlotte', 'state', 'NC', 'ask', 185000)),
    -- 2 · hidden, correctly stored by the 3.5.0 app
    jsonb_build_object('id', 2, 'name', 'Fix & Flip · Charlotte, NC', 'type', 'flip', 'verdict', 'Strong Flip Play', 'cls', 'hot',
      'notes', 'Seller: J. Doe', 'date', 'Dec 21, 2026', 'marketLabel', 'Charlotte, NC', 'stats', jsonb_build_array(),
      'data', jsonb_build_object('addr', '', 'zip', '', 'ws', true, 'city', 'Charlotte', 'state', 'NC', 'ask', 185000, 'profit', 68170),
      'priv', jsonb_build_object('hidden', true, 'name', '412 Test Oak St — Charlotte NC', 'addr', '412 Test Oak St, Charlotte, NC 28205', 'zip', '28205', 'contract', 175000)),
    -- 3 · hidden, but a writer left the open form in the public fields (address, ZIP, real name, a repeat of the address)
    jsonb_build_object('id', 3, 'name', '9 Leak Birch Lane — Memphis TN', 'type', 'ltr', 'verdict', 'Dig Deeper & Negotiate', 'cls', 'warm',
      'notes', 'private', 'date', 'Dec 21, 2026', 'marketLabel', 'Memphis, TN', 'stats', jsonb_build_array(),
      'data', jsonb_build_object('addr', '9 Leak Birch Lane, Memphis, TN 38104', 'zip', '38104', 'city', 'Memphis', 'state', 'tn', 'price', 150000,
        'label', 'Rear lot of 9 LEAK BIRCH LANE, Memphis, TN 38104', 'more', jsonb_build_object('x', 'at 9 leak birch lane, memphis, tn 38104')),
      'priv', jsonb_build_object('hidden', true)),
    -- 4 · hidden, street text typed into City, address only on private record
    jsonb_build_object('id', 4, 'name', 'Fix & Flip · 412 Maple Hollow Rd, NC', 'type', 'flip', 'verdict', 'v', 'cls', 'warm', 'date', 'd', 'stats', jsonb_build_array(),
      'data', jsonb_build_object('addr', '', 'city', '412 Maple Hollow Rd', 'state', 'NC', 'ask', 1, 'remark', 'see 88 Private Elm Way'),
      'priv', jsonb_build_object('hidden', true, 'addr', '88 Private Elm Way')),
    -- 5 · hidden, no city and no state
    jsonb_build_object('id', 5, 'name', '88 Oak Hollow Rd', 'type', 'brrr', 'verdict', 'v', 'cls', 'warm', 'date', 'd', 'stats', jsonb_build_array(),
      'data', jsonb_build_object('addr', '88 Oak Hollow Rd', 'price', 1),
      'priv', jsonb_build_object('hidden', true)),
    -- 6 · hidden, odd shapes: no data object at all, unknown type
    jsonb_build_object('id', 6, 'name', '5 Odd Shape Ct', 'type', 'other', 'verdict', 'v', 'cls', 'warm', 'date', 'd',
      'data', 'not an object', 'priv', jsonb_build_object('hidden', true, 'addr', '5 Odd Shape Ct'))
  ));

  t_open   := public.create_deal_share(1)->>'token';
  t_good   := public.create_deal_share(2)->>'token';
  t_leak   := public.create_deal_share(3)->>'token';
  t_city   := public.create_deal_share(4)->>'token';
  t_nocity := public.create_deal_share(5)->>'token';
  t_odd    := public.create_deal_share(6)->>'token';
  assert t_open ~ '^[0-9a-f]{32}$' and t_odd ~ '^[0-9a-f]{32}$', 'H0: links minted';

  perform set_config('request.jwt.claim.sub', '', true);   -- the link holder is signed out

  -- ══ 1. a deal that is not hidden reads exactly as under 0014 ═══════════════
  v := public.get_shared_deal(t_open);
  assert v->'deal'->>'name' = '412 Test Oak St — Charlotte NC', 'H1a: name unchanged';
  assert v->'deal'->'data' = jsonb_build_object('addr', '412 Test Oak St, Charlotte, NC 28205', 'zip', '28205', 'city', 'Charlotte', 'state', 'NC', 'ask', 185000), 'H1b: data unchanged, no ws flag added';
  assert v->'deal' ? 'notes' = false and v->'deal' ? 'priv' = false, 'H1c: notes and priv are not in the projection';
  assert (select count(*) from jsonb_object_keys(v->'deal')) = 9, 'H1d: exactly nine fields';

  -- ══ 2. a correctly stored hidden deal reads exactly as stored ══════════════
  v := public.get_shared_deal(t_good);
  assert v->'deal'->>'name' = 'Fix & Flip · Charlotte, NC', 'H2a: the server-built name equals the app''s neutral name';
  assert v->'deal'->'data' = jsonb_build_object('addr', '', 'zip', '', 'ws', true, 'city', 'Charlotte', 'state', 'NC', 'ask', 185000, 'profit', 68170), 'H2b: data identical to the stored hidden form';
  assert position('oak' in lower(v::text)) = 0 and position('28205' in v::text) = 0 and position('175000' in v::text) = 0 and position('doe' in lower(v::text)) = 0, 'H2c: no street, ZIP, contract price or notes anywhere in the reply';

  -- ══ 3. the open form under a hidden mark is cleaned by the server ══════════
  v := public.get_shared_deal(t_leak);
  assert position('birch' in lower(v::text)) = 0, 'H3a: the street is nowhere in the reply (address, name, repeated text, nested text)';
  assert position('38104' in v::text) = 0, 'H3b: the ZIP is nowhere in the reply';
  assert v->'deal'->>'name' = 'Long-term rental · Memphis, TN', 'H3c: a neutral name replaces the saved one (state upper-cased)';
  assert v->'deal'->'data'->>'addr' = '' and v->'deal'->'data'->>'zip' = '' and (v->'deal'->'data'->>'ws')::boolean, 'H3d: address and ZIP blank, hidden flag set for the page';
  assert v->'deal'->'data'->>'label' = '' and v->'deal'->'data'->'more' = 'null'::jsonb, 'H3e: a value repeating the address is blanked (text) or dropped (nested)';
  assert (v->'deal'->'data'->>'price')::numeric = 150000 and v->'deal'->'data'->>'city' = 'Memphis', 'H3f: the numbers and the city still travel';

  -- ══ 4. street text in City; address only on private record ═════════════════
  v := public.get_shared_deal(t_city);
  assert position('maple' in lower(v::text)) = 0, 'H4a: street text typed into City is not in the reply (name or data)';
  assert position('private elm' in lower(v::text)) = 0, 'H4b: a value repeating the PRIVATE-record address is blanked';
  assert v->'deal'->>'name' = 'Fix & Flip · NC', 'H4c: the name falls back to the state';

  -- ══ 5. no city, no state ═══════════════════════════════════════════════════
  v := public.get_shared_deal(t_nocity);
  assert v->'deal'->>'name' = 'BRRRR opportunity' and position('oak hollow' in lower(v::text)) = 0, 'H5: "… opportunity", no street';

  -- ══ 6. odd shapes never error and never leak ═══════════════════════════════
  v := public.get_shared_deal(t_odd);
  assert (v->>'ok')::boolean and v->'deal'->>'name' = 'Deal opportunity' and position('odd shape' in lower(v::text)) = 0, 'H6a: non-object data is replaced, unknown type is "Deal"';
  assert v->'deal'->'data' = jsonb_build_object('addr', '', 'zip', '', 'ws', true), 'H6b: only the blank address fields and the flag';

  -- ══ 7. the owner's Reveal (hidden mark gone) shows the address again ═══════
  perform set_config('request.jwt.claim.sub', u1::text, true);
  perform public.save_pipeline(jsonb_build_array(
    jsonb_build_object('id', 2, 'name', '412 Test Oak St — Charlotte NC', 'type', 'flip', 'verdict', 'Strong Flip Play', 'cls', 'hot', 'date', 'Dec 21, 2026',
      'data', jsonb_build_object('addr', '412 Test Oak St, Charlotte, NC 28205', 'zip', '28205', 'city', 'Charlotte', 'state', 'NC', 'ask', 185000),
      'priv', jsonb_build_object('contract', 175000))));
  perform set_config('request.jwt.claim.sub', '', true);
  v := public.get_shared_deal(t_good);
  assert v->'deal'->>'name' = '412 Test Oak St — Charlotte NC' and v->'deal'->'data'->>'addr' = '412 Test Oak St, Charlotte, NC 28205', 'H7a: revealed: the same link shows the address';
  assert position('175000' in v::text) = 0, 'H7b: the contract price stays private after the reveal';

  -- ══ 8. tokens: unchanged behaviour ═════════════════════════════════════════
  assert (public.get_shared_deal('00000000000000000000000000000000')->>'ok')::boolean = false
     and (public.get_shared_deal('short')->>'ok')::boolean = false
     and (public.get_shared_deal(null)->>'ok')::boolean = false, 'H8a: unknown, malformed and null tokens are not_found';
  assert (public.get_shared_deal(t_leak)->>'ok')::boolean = false, 'H8b: a deal no longer in the pipeline is not_found';

  -- ══ 9. privileges and volatility as 0014 set them ══════════════════════════
  assert has_function_privilege('anon', 'public.get_shared_deal(text)', 'execute')
     and has_function_privilege('authenticated', 'public.get_shared_deal(text)', 'execute')
     and not has_function_privilege('service_role', 'public.get_shared_deal(text)', 'execute'), 'H9a: executable by anon and authenticated only';
  assert (select provolatile = 's' and prosecdef from pg_proc where oid = 'public.get_shared_deal(text)'::regprocedure), 'H9b: STABLE (writes nothing), security definer';

  raise notice 'verify_share_hidden_local: ALL ASSERTIONS PASSED';
end $$;

rollback;
