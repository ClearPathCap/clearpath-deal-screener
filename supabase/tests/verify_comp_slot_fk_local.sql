-- ───────────────────────────────────────────────────────────────────────────
-- DF-COMP-SLOT-FK (migration 0018) — LOCAL-ONLY
-- suite. Run against a LOCAL stack AFTER applying 0001–0016 and 0018 (with
-- local_shim.sql first on a plain cluster). One transaction, ends in ROLLBACK:
-- zero persistent state. NEVER run against the live project.
--
-- Proves: campaign_slots_grant_fk now clears the slot's pointer (ON DELETE SET
-- NULL) with everything else as in 0008; deleting a user who redeemed a
-- business comp code (aspire, generic_investor, generic_pro) succeeds, removes
-- that user's grants and redemptions, and leaves the slot 'redeemed' on the
-- same spent code with a NULL pointer; every other user's slot, grant and tier
-- is untouched; slot counts by state are unchanged; revoking a grant (an UPDATE)
-- leaves its slot pointer alone.
-- On 3.3.1 without 0018 this suite FAILS at its first assertion (F1).
-- ───────────────────────────────────────────────────────────────────────────
begin;
do $$
declare
  a uuid := gen_random_uuid();   -- aspire redeemer, deleted
  b uuid := gen_random_uuid();   -- generic_investor redeemer, deleted
  c uuid := gen_random_uuid();   -- generic_pro redeemer, deleted
  k uuid := gen_random_uuid();   -- aspire redeemer, kept
  v_code text; v_def record; v_slot public.campaign_slots%rowtype; v_keep public.campaign_slots%rowtype;
  v_counts text; v_counts_after text;
  ha text; hk text; gk uuid;
begin
  -- F: the constraint itself
  select c2.confdeltype, c2.confupdtype, c2.condeferrable, c2.confmatchtype,
         (select array_agg(attname order by attnum) from pg_attribute where attrelid = c2.conrelid and attnum = any (c2.conkey)) as cols,
         c2.confrelid::regclass::text as target
    into v_def
    from pg_constraint c2
   where c2.conname = 'campaign_slots_grant_fk' and c2.conrelid = 'public.campaign_slots'::regclass;
  assert v_def.confdeltype = 'n', 'F1 campaign_slots_grant_fk must be ON DELETE SET NULL (3.3.1 has NO ACTION): ' || coalesce(v_def.confdeltype::text, 'missing');
  assert v_def.confupdtype = 'a' and v_def.condeferrable = false and v_def.confmatchtype = 's'
     and v_def.cols = array['grant_id']::name[] and v_def.target = 'entitlement_grants',
     'F2 everything else is 0008''s: grant_id → entitlement_grants, update NO ACTION, not deferrable, MATCH SIMPLE';
  assert (select count(*) from pg_constraint where conrelid = 'public.campaign_slots'::regclass and contype = 'f') = 2,
     'F3 campaign_slots still has exactly its two foreign keys (current_code_hash, grant_id)';

  -- S: four users each redeem a business comp code, consuming a slot
  insert into auth.users (id, email) values (a, 'slotfk-a@example.test'), (b, 'slotfk-b@example.test'),
                                            (c, 'slotfk-c@example.test'), (k, 'slotfk-k@example.test');
  select x.code into v_code from public.issue_comp_code('aspire') x;
  perform set_config('request.jwt.claim.sub', a::text, true);
  assert (public.redeem_comp_code(v_code)) ->> 'ok' = 'true', 'S1a aspire redeemed by A';
  select x.code into v_code from public.issue_comp_code('generic_investor', now() + interval '30 days') x;
  perform set_config('request.jwt.claim.sub', b::text, true);
  assert (public.redeem_comp_code(v_code)) ->> 'ok' = 'true', 'S1b generic_investor redeemed by B';
  select x.code into v_code from public.issue_comp_code('generic_pro') x;
  perform set_config('request.jwt.claim.sub', c::text, true);
  assert (public.redeem_comp_code(v_code)) ->> 'ok' = 'true', 'S1c generic_pro redeemed by C';
  select x.code into v_code from public.issue_comp_code('aspire') x;
  perform set_config('request.jwt.claim.sub', k::text, true);
  assert (public.redeem_comp_code(v_code)) ->> 'ok' = 'true', 'S1d aspire redeemed by K';
  perform set_config('request.jwt.claim.sub', '', true);

  select g.comp_code_hash into ha from public.entitlement_grants g where g.user_id = a;
  select g.comp_code_hash, g.id into hk, gk from public.entitlement_grants g where g.user_id = k;
  select * into v_keep from public.campaign_slots s where s.current_code_hash = hk;
  assert (select count(*) from public.campaign_slots s
           where s.state = 'redeemed' and s.grant_id in (select id from public.entitlement_grants where user_id in (a, b, c, k))) = 4,
     'S2 four slots are redeemed and point at their grants';
  select string_agg(pool || ':' || state || '=' || n, ',' order by pool, state) into v_counts
    from (select pool, state, count(*) n from public.campaign_slots group by 1, 2) t;

  -- D: deleting each slot redeemer now succeeds
  begin
    delete from auth.users where id in (a, b, c);
  exception when foreign_key_violation then
    raise exception 'D1 deleting slot redeemers must succeed (3.3.1 fails on campaign_slots_grant_fk): %', sqlerrm;
  end;
  assert (select count(*) from auth.users where id in (a, b, c)) = 0, 'D1 the three users are deleted';
  assert (select count(*) from public.entitlement_grants where user_id in (a, b, c)) = 0
     and (select count(*) from public.redemptions_v2 where user_id in (a, b, c)) = 0,
     'D2 their grants and redemptions are gone (the existing cascades)';
  select * into v_slot from public.campaign_slots s where s.current_code_hash = ha;
  assert v_slot.state = 'redeemed' and v_slot.grant_id is null and v_slot.current_code_hash = ha,
     'D3 the deleted user''s slot stays redeemed on the same code, with its pointer cleared';
  assert (select redeemed_count from public.comp_codes_v2 where code_hash = ha) = 1,
     'D4 the spent code stays spent (redeemed_count 1)';
  assert (select count(*) from public.campaign_slots where state = 'redeemed' and grant_id is null) = 3,
     'D5 exactly the three deleted users'' slots lost their pointer';
  select string_agg(pool || ':' || state || '=' || n, ',' order by pool, state) into v_counts_after
    from (select pool, state, count(*) n from public.campaign_slots group by 1, 2) t;
  assert v_counts_after = v_counts, 'D6 slot counts by pool and state are unchanged: ' || v_counts_after;
  assert (select s::text from public.campaign_slots s where s.current_code_hash = hk) = v_keep::text,
     'D7 the kept user''s slot is byte-identical';
  assert public.effective_tier_for(k) = 'investor', 'D8 the kept user is still Investor';

  -- R: revoking a grant is an UPDATE: the slot keeps its pointer
  perform public.revoke_grant(gk);
  assert (select grant_id from public.campaign_slots where current_code_hash = hk) = gk,
     'R1 revoke_grant leaves the slot pointer alone (only a delete clears it)';
end $$;
rollback;
