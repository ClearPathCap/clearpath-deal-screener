-- ─────────────────────────────────────────────────────────────────────────────
-- 0027 · hidden-address sharing is Pro, on the server too (owner direction, Aaron, 2026-12-22)
--
-- Hiding a deal's address on its shared link (wholesaler sharing, release 3.5.0)
-- is a Pro feature. Until now only the app checked that; the database checked
-- only that sharing itself needs Investor or Pro. A changed or out-of-date copy
-- of the app could mark a deal hidden on a lower plan and share it.
--
-- Two changes, both fail closed (the address is never shown as a result):
--   1. create_deal_share: a deal marked hidden gets a link only on Pro.
--   2. get_shared_deal: a hidden deal is served only while its owner is on Pro.
--      Otherwise the link answers 'not_found', exactly like a revoked link. It
--      works again by itself when the owner is on Pro again, or shows the deal
--      normally once the owner chooses to show the address.
-- Everything else in both functions is unchanged: create_deal_share from 0014,
-- get_shared_deal from 0024 (pinned by tests/revokesticks.test.mjs).
--
-- LOCAL proof: supabase/tests/verify_share_pro_local.sql.
-- ROLLBACK: re-run 0014's create_deal_share and 0024's get_shared_deal.
-- ─────────────────────────────────────────────────────────────────────────────
begin;

create or replace function public.create_deal_share(p_deal_id bigint)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_tier text;
  v_token text;
begin
  if v_user is null then
    return jsonb_build_object('ok', false, 'msg', 'Sign in first.');
  end if;

  v_tier := public.current_tier();
  if v_tier not in ('investor', 'pro') then
    return jsonb_build_object('ok', false, 'msg', 'Deal sharing is an Investor feature.');
  end if;

  if not exists (
    select 1
    from public.user_pipeline up,
         jsonb_array_elements(up.deals) as d
    where up.user_id = v_user
      and (d->>'id')::bigint = p_deal_id
  ) then
    return jsonb_build_object('ok', false, 'msg', 'Deal not found in your pipeline.');
  end if;

  -- 0027 · hiding the address is a Pro feature: no link for a hidden deal below Pro.
  if v_tier <> 'pro' and exists (
    select 1
    from public.user_pipeline up,
         jsonb_array_elements(up.deals) as d
    where up.user_id = v_user
      and (d->>'id')::bigint = p_deal_id
      and coalesce(d->'priv'->>'hidden', '') = 'true'
  ) then
    return jsonb_build_object('ok', false, 'msg', 'Hiding the address on a shared link is a Pro feature.');
  end if;

  insert into public.deal_share_links (user_id, deal_id)
  values (v_user, p_deal_id)
  on conflict (user_id, deal_id)
    do update set revoked_at = null
  returning token into v_token;

  return jsonb_build_object('ok', true, 'token', v_token);
end;
$$;
revoke all on function public.create_deal_share(bigint) from public, anon, authenticated, service_role;
grant execute on function public.create_deal_share(bigint) to authenticated;

create or replace function public.get_shared_deal(p_token text)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_link  record;
  v_deal  jsonb;
  v_data  jsonb;
  v_name  jsonb;
  v_addr  text;
  v_city  text;
  v_state text;
  v_item  record;
begin
  if p_token is null or length(p_token) <> 32 then
    return jsonb_build_object('ok', false, 'msg', 'not_found');
  end if;

  select user_id, deal_id into v_link
  from public.deal_share_links
  where token = p_token and revoked_at is null;
  if not found then
    return jsonb_build_object('ok', false, 'msg', 'not_found');
  end if;

  select d into v_deal
  from public.user_pipeline up,
       jsonb_array_elements(up.deals) as d
  where up.user_id = v_link.user_id
    and (d->>'id')::bigint = v_link.deal_id
  limit 1;
  if v_deal is null then
    return jsonb_build_object('ok', false, 'msg', 'not_found');
  end if;

  v_name := v_deal->'name';
  v_data := v_deal->'data';

  -- Hidden-address guard: the saved deal says its address is hidden.
  if coalesce(v_deal->'priv'->>'hidden', '') = 'true' then
    -- 0027 · hiding is a Pro feature, enforced here as well as in the app. A
    -- hidden deal whose owner is not on Pro answers like a link that does not
    -- exist: the address is never shown, and the deal is never un-hidden.
    if public.effective_tier_for(v_link.user_id) is distinct from 'pro' then
      return jsonb_build_object('ok', false, 'msg', 'not_found');
    end if;

    if v_data is null or jsonb_typeof(v_data) <> 'object' then
      v_data := '{}'::jsonb;
    end if;

    -- The street address to keep out: the one in the public analysis if a
    -- writer left it there, otherwise the one on private record.
    v_addr := lower(btrim(coalesce(nullif(btrim(coalesce(v_data->>'addr', '')), ''), v_deal->'priv'->>'addr', '')));
    if length(v_addr) >= 5 then
      for v_item in select key, value from jsonb_each(v_data) loop
        if jsonb_typeof(v_item.value) = 'string' then
          if position(v_addr in lower(v_item.value #>> '{}')) > 0 then
            v_data := jsonb_set(v_data, array[v_item.key], '""'::jsonb);
          end if;
        elsif jsonb_typeof(v_item.value) in ('object', 'array') then
          if position(v_addr in lower(v_item.value::text)) > 0 then
            v_data := jsonb_set(v_data, array[v_item.key], 'null'::jsonb);
          end if;
        end if;
      end loop;
    end if;

    -- A City box that holds street text is not a city.
    v_city := btrim(coalesce(v_data->>'city', ''));
    if v_city <> '' and v_city !~ '^[A-Za-z][A-Za-z .''’-]{1,40}$' then
      v_data := jsonb_set(v_data, array['city'], '""'::jsonb);
      v_city := '';
    end if;
    v_state := upper(btrim(coalesce(v_data->>'state', '')));

    v_data := v_data || jsonb_build_object('addr', '', 'zip', '', 'ws', true);

    v_name := to_jsonb(
      (case v_deal->>'type'
         when 'flip'   then 'Fix & Flip'
         when 'rental' then 'Short-term rental'
         when 'ltr'    then 'Long-term rental'
         when 'brrr'   then 'BRRRR'
         else 'Deal' end)
      || (case
            when v_city <> '' and v_state ~ '^[A-Z]{2}$' then ' · ' || v_city || ', ' || v_state
            when v_state ~ '^[A-Z]{2}$'                  then ' · ' || v_state
            else ' opportunity' end)
    );
  end if;

  -- Whitelist, never passthrough: notes (private negotiation intel), the raw
  -- deal id, `priv` and every account-level field stay server-side.
  return jsonb_build_object(
    'ok', true,
    'deal', jsonb_build_object(
      'name',        v_name,
      'type',        v_deal->'type',
      'verdict',     v_deal->'verdict',
      'cls',         v_deal->'cls',
      'date',        v_deal->'date',
      'updated',     v_deal->'updated',
      'marketLabel', v_deal->'marketLabel',
      'stats',       v_deal->'stats',
      'data',        v_data
    )
  );
end;
$$;
revoke all on function public.get_shared_deal(text) from public, anon, authenticated, service_role;
grant execute on function public.get_shared_deal(text) to anon, authenticated;

commit;
