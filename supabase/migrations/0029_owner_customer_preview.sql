-- ───────────────────────────────────────────────────────────────────────────
-- DealFit · DF-OWNER-01 · 0029: Customer Experience Preview (owner only).
--
-- AUTHORED ONLY — NOT APPLIED. Applying it is the owner's step (see the
-- activation sequence in the DF-OWNER-01 write-up). Run after 0001–0028. (Authored 2026-12-14 as 0017 on release
-- 3.3.0; renumbered 0029 on 2026-12-22, SQL unchanged: current_tier() is still exactly as 0008 left it.)
--
-- What it is: the owner can see DealFit exactly as a Starter, Investor or Pro
-- customer does, through the REAL entitlement path. A short-lived preview claim
-- is held on the server for the signed-in owner's OWN account; current_tier()
-- answers with it, so every server gate that already reads current_tier()
-- (get_market_intel, set_user_market, create_deal_share) and the app's
-- unconditional entitlement sync (auth.js → current_tier → setCachedTier)
-- behave exactly as they do for a customer on that plan.
--
-- Laws implemented here:
--   · OWNER-ONLY, SERVER-ENFORCED. Only accounts in public.owner_principals may
--     hold a preview. That table has no policy and no API-role privilege: rows
--     are added by the owner in the SQL Editor, never by any function or client.
--   · NO IMPERSONATION. No preview function takes a user id: every write is keyed
--     to auth.uid(). A preview row can exist only for an owner principal (foreign
--     key), and is read only together with a live owner_principals row — removing
--     an owner voids their preview at once.
--   · SHORT-LIVED. 5–120 minutes (default 30), enforced by the function AND by a
--     table constraint. An expired row is ignored; nothing needs to clean it up.
--   · NO BILLING CHANGE. effective_tier_for() — the resolver checkout,
--     begin_checkout_attempt and the Stripe paths use — is NOT changed and never
--     reads a preview. No grant, comp code, slot, Stripe or payment_config row is
--     written. The checkout and portal Edge Functions additionally refuse to act
--     while the caller's preview is on (owner_preview_active, service_role only).
--   · NO NEW CUSTOMER DATA. Only owner actions are logged (tier_preview_log). A
--     refused call by anyone else writes nothing.
--
-- current_tier() is rewritten CONTRACT-PRESERVING: same name, signature, return
-- type, privileges. For everyone who is not an owner principal with an unexpired
-- preview it returns exactly public.effective_tier_for(auth.uid()), as 0008 did.
--
-- SECURITY DEFINER posture (Wave 5 pin 4): SET search_path = '' and fully
-- qualified names on every function; Supabase's default EXECUTE grants revoked
-- explicitly, then only the intended role is granted.
--
-- Rollback (documentation; forward-fix is the house rule), in ONE new migration:
--   1. RESTORE current_tier() to its 0008 definition (body
--      `select public.effective_tier_for(auth.uid());`, same grants). NEVER
--      drop current_tier(): get_market_intel, set_user_market,
--      create_deal_share and every app's plan check call it — dropping it
--      would cut every paid customer to Starter features until restored.
--   2. Drop the FIVE preview functions defined below other than current_tier:
--      owner_preview_status, start_tier_preview, end_tier_preview,
--      owner_preview_active, then owner_preview_tier_for last.
--   3. Drop tier_preview_log and tier_previews. Drop owner_principals ONLY if
--      no other feature uses it (owner analytics, DF-OWNER-02/03, shares it).
-- Instant kill switch instead: `delete from public.owner_principals;` (voids
-- every preview at once — and removes owner analytics access if that is live).
-- ───────────────────────────────────────────────────────────────────────────

-- ── owner_principals: who may preview ────────────────────────────────────────
-- Filled ONLY by the owner in the SQL Editor (see the activation sequence). No
-- function in this migration or any earlier one writes it. A row here is, in
-- effect, UNLIMITED use of every plan on that account (a preview can be
-- restarted at will) and — if owner analytics (DF-OWNER-02/03) is live, which
-- uses this same table — access to owner analytics too. Exactly one row: the
-- owner. Verify after inserting that it holds one row with the expected id.
create table if not exists public.owner_principals (
  user_id  uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default now(),
  note     text
);
alter table public.owner_principals enable row level security;
-- No policies. No API role may read or write it, RLS or not.
revoke all on table public.owner_principals from public, anon, authenticated, service_role;

-- ── tier_previews: at most one live preview per owner, never per customer ────
create table if not exists public.tier_previews (
  user_id    uuid primary key references public.owner_principals(user_id) on delete cascade,
  tier       text not null check (tier in ('starter','investor','pro')),
  started_at timestamptz not null default now(),
  expires_at timestamptz not null,
  constraint tier_previews_short_lived
    check (expires_at > started_at and expires_at <= started_at + interval '120 minutes')
);
alter table public.tier_previews enable row level security;
revoke all on table public.tier_previews from public, anon, authenticated, service_role;

-- ── tier_preview_log: the owner's own preview actions (append-only) ──────────
-- Keyed to the account, not to owner_principals, so the record outlives a
-- removed owner role. Only start/end functions below write it, only for owners.
create table if not exists public.tier_preview_log (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  action     text not null check (action in ('start','end')),
  tier       text check (tier in ('starter','investor','pro')),
  expires_at timestamptz,
  at         timestamptz not null default now()
);
alter table public.tier_preview_log enable row level security;
revoke all on table public.tier_preview_log from public, anon, authenticated, service_role;

-- ── owner_preview_tier_for: internal resolver (no API role may call it) ──────
-- The live preview tier of an OWNER, or NULL. Joins owner_principals at read
-- time: a removed owner has no preview even if a row were left behind.
create or replace function public.owner_preview_tier_for(p_user uuid)
returns text language sql stable security definer
set search_path = ''
as $$
  select p.tier
    from public.tier_previews p
    join public.owner_principals o on o.user_id = p.user_id
   where p.user_id = p_user
     and p.expires_at > now();
$$;
revoke all on function public.owner_preview_tier_for(uuid) from public, anon, authenticated, service_role;

-- ── current_tier(): contract-preserving rewrite ──────────────────────────────
-- A live owner preview wins for the owner's own session; everyone else, and the
-- owner without a live preview, gets effective_tier_for() exactly as in 0008.
-- auth.uid() NULL (signed out) → no preview, effective_tier_for(NULL) = 'starter'.
create or replace function public.current_tier()
returns text language sql stable security definer
set search_path = ''
as $$
  select coalesce(public.owner_preview_tier_for(auth.uid()),
                  public.effective_tier_for(auth.uid()));
$$;
revoke all on function public.current_tier() from public, anon;
grant execute on function public.current_tier() to authenticated;

-- ── owner_preview_status(): may THIS account preview, and is it previewing? ──
-- Answers about the caller only. A non-owner learns one bit about itself
-- ({"owner": false}) and nothing else; nothing is written or logged.
create or replace function public.owner_preview_status()
returns jsonb language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_tier text;
  v_exp  timestamptz;
begin
  if v_user is null
     or not exists (select 1 from public.owner_principals o where o.user_id = v_user) then
    return jsonb_build_object('owner', false);
  end if;
  select p.tier, p.expires_at into v_tier, v_exp
    from public.tier_previews p
   where p.user_id = v_user and p.expires_at > now();
  return jsonb_build_object(
    'owner', true,
    'preview_tier', v_tier,                                  -- null = no live preview
    'expires_at', v_exp,
    'account_tier', public.effective_tier_for(v_user),       -- the owner's real plan, unchanged
    'max_minutes', 120);
end;
$$;
revoke all on function public.owner_preview_status() from public, anon, authenticated, service_role;
grant execute on function public.owner_preview_status() to authenticated;

-- ── start_tier_preview(): owner-only, own account only, short-lived ──────────
-- No user parameter exists: the preview is written for auth.uid() and nobody
-- else. Starting again replaces the owner's previous preview (one row per owner).
create or replace function public.start_tier_preview(p_tier text, p_minutes integer default 30)
returns jsonb language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_user    uuid := auth.uid();
  v_minutes integer;
  v_exp     timestamptz;
begin
  if v_user is null then
    return jsonb_build_object('ok', false, 'msg', 'Sign in first.');
  end if;
  if not exists (select 1 from public.owner_principals o where o.user_id = v_user) then
    -- Uniform refusal; no write, no log (a customer's call is not recorded).
    return jsonb_build_object('ok', false, 'msg', 'Not available on this account.');
  end if;
  if p_tier is null or p_tier not in ('starter','investor','pro') then
    return jsonb_build_object('ok', false, 'msg', 'Unknown plan.');
  end if;

  v_minutes := least(greatest(coalesce(p_minutes, 30), 5), 120);
  v_exp     := now() + make_interval(mins => v_minutes);

  insert into public.tier_previews (user_id, tier, started_at, expires_at)
  values (v_user, p_tier, now(), v_exp)
  on conflict (user_id) do update
     set tier = excluded.tier, started_at = excluded.started_at, expires_at = excluded.expires_at;

  insert into public.tier_preview_log (user_id, action, tier, expires_at)
  values (v_user, 'start', p_tier, v_exp);

  return jsonb_build_object('ok', true, 'preview_tier', p_tier, 'expires_at', v_exp);
end;
$$;
revoke all on function public.start_tier_preview(text, integer) from public, anon, authenticated, service_role;
grant execute on function public.start_tier_preview(text, integer) to authenticated;

-- ── end_tier_preview(): back to the owner's real plan at once ────────────────
create or replace function public.end_tier_preview()
returns jsonb language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_tier text;
begin
  if v_user is null then
    return jsonb_build_object('ok', false, 'msg', 'Sign in first.');
  end if;
  if not exists (select 1 from public.owner_principals o where o.user_id = v_user) then
    return jsonb_build_object('ok', false, 'msg', 'Not available on this account.');
  end if;
  delete from public.tier_previews p where p.user_id = v_user returning p.tier into v_tier;
  if v_tier is not null then
    insert into public.tier_preview_log (user_id, action, tier) values (v_user, 'end', v_tier);
  end if;
  return jsonb_build_object('ok', true, 'ended', v_tier is not null);
end;
$$;
revoke all on function public.end_tier_preview() from public, anon, authenticated, service_role;
grant execute on function public.end_tier_preview() to authenticated;

-- ── owner_preview_active(): for the checkout / portal Edge Functions only ────
-- Read-only. service_role only: the functions refuse a billing action while the
-- caller (identified by its verified JWT) has a live preview.
create or replace function public.owner_preview_active(p_user uuid)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select public.owner_preview_tier_for(p_user) is not null;
$$;
revoke all on function public.owner_preview_active(uuid) from public, anon, authenticated, service_role;
grant execute on function public.owner_preview_active(uuid) to service_role;
