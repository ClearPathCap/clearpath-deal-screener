-- ─────────────────────────────────────────────────────────────────────────────
-- 0024 · shared-deal hidden-address guard (DealFit 3.5.x, owner ruling 2026-12-21)
--
-- Wholesaler sharing (release 3.5.0) hides a deal's street address from its
-- shared link. The app does that by STORING a hidden deal with a neutral name
-- and no address in `data`, the real ones in a private `priv` key that the
-- link never returns. That rests on every copy of the app writing the hidden
-- form. One that does not (an out-of-date copy left open on another device, or
-- any later defect) could leave the address in the public fields while the
-- deal is still marked hidden.
--
-- This migration makes the SERVER the last line: when the saved deal is marked
-- hidden (`priv.hidden` = true), get_shared_deal never returns
--   · the street address or the ZIP (`data.addr`, `data.zip` are blanked),
--   · any other value of the analysis that repeats the street address,
--   · a City box that holds anything but a city name,
--   · the saved name: a neutral name is built here from the deal type and the
--     cleaned city / state, by the same rule as the app (wholesale.js
--     neutralDealName), so a correctly stored deal reads exactly as before.
-- A deal that is not marked hidden is returned exactly as migration 0014
-- returns it. Nothing is written: the function stays STABLE and read-only.
--
-- NOT in this migration (stated so nobody assumes it): the Pro-plan check for
-- hiding stays in the app; and a writer whose copy predates the hide can still
-- drop the hidden mark itself (the app's own pre-save check covers that for
-- every 3.5.0 copy).
--
-- Replaces ONE function. No table, policy, grant or other function changes.
-- Rollback: run the get_shared_deal block of 0014_deal_share_links.sql again.
-- ─────────────────────────────────────────────────────────────────────────────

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
