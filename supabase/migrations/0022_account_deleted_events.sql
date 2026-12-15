-- ───────────────────────────────────────────────────────────────────────────
-- DealFit · Account-DELETED events for CPC's CRM (outbox) — LOCAL DRAFT, wave N1125
-- NOT APPLIED ANYWHERE. Apply in the SAME session as 0016, immediately after it (0016 alone would
-- start capture with no deletion path). 0017 on its own branch; 0022 is provisional, set by integration
-- on 3.4.0. 0016 is unapplied too, so 0017–0021 may already be live when these two go in: they need neither. Contract: DEALFIT_CPC_CRM_ACCOUNT_EVENTS_CONTRACT rev 4 §5.
-- ───────────────────────────────────────────────────────────────────────────
-- Why: once an account_verified event is delivered, CPC has a contact record for the DealFit account.
-- When the account is deleted, CPC records that it was deleted, and when. It keeps its contact record
-- (privacy policy, Section 8). 0016's rows cascade away with the auth user, so nothing would tell CPC.
--
-- Design:
--   • The outbox stops cascading on the user (every foreign key from it to auth.users is dropped —
--     found in the catalog, not by an assumed name, and asserted gone; review R1-F5) and this
--     migration's trigger on auth.users does the cleanup itself, in the same transaction:
--       1. if the user had an account_verified row (in ANY state — a pending or in-flight row may
--          already have reached CPC), it is deleted (it holds the email; F8's minimization holds),
--       2. ONE account_deleted row is recorded — user id only, NO email.
--     A user who never produced an account_verified row (never signed in after confirming) has
--     nothing at CPC and produces nothing.
--   • BOTH deletion paths fire it (review R1-F4): a hard DELETE of the auth user, and a SOFT delete
--     (GoTrue's `deleteUser(id, true)` sets deleted_at). Firing twice is harmless (on conflict).
--   • FAIL-CLOSED, deliberately unlike 0016's F6: a failure here aborts the deletion (the caller sees
--     an error and can retry) instead of deleting the account without CPC learning of it. Recording one
--     small row is the only work; nothing else can fail it.
--   • The relay drains account_deleted rows like any other (same claim, lease, retry, dead-letter,
--     re-queue). The payload is dealfit.account_deleted.v1 { dealfit_user_id } (crm_event.mjs).
--   • Ordering at CPC does not matter: a deletion that arrives before its verification is recorded as
--     a tombstone and the late verification is refused there.
--   • A deleted user's account_deleted row keeps only the user id and delivery bookkeeping.
-- Default-deny as 0016: RLS on, no policies, nothing granted to anon / authenticated.
-- ───────────────────────────────────────────────────────────────────────────

do $drop_user_fk$
declare
  c record;
begin
  for c in
    select con.conname from pg_constraint con
     where con.conrelid = 'public.account_event_outbox'::regclass and con.contype = 'f' and con.confrelid = 'auth.users'::regclass
  loop
    execute format('alter table public.account_event_outbox drop constraint %I', c.conname);
  end loop;
  if exists (select 1 from pg_constraint con
              where con.conrelid = 'public.account_event_outbox'::regclass and con.contype = 'f' and con.confrelid = 'auth.users'::regclass) then
    raise exception 'DEALFIT_0022: a foreign key from account_event_outbox to auth.users remains — the deletion event would never fire';
  end if;
end
$drop_user_fk$;

alter table public.account_event_outbox alter column email drop not null;
alter table public.account_event_outbox drop constraint if exists account_event_outbox_type_chk;
alter table public.account_event_outbox add constraint account_event_outbox_type_chk
  check (event_type in ('account_verified', 'account_deleted'));
alter table public.account_event_outbox drop constraint if exists account_event_outbox_email_chk;
alter table public.account_event_outbox add constraint account_event_outbox_email_chk check (
  (event_type = 'account_verified' and email is not null and email = lower(email) and position('@' in email) > 1 and length(email) <= 320)
  or (event_type = 'account_deleted' and email is null));

create or replace function public.record_account_deleted()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- a soft delete is an UPDATE that first sets deleted_at; any other update is not a deletion
  if tg_op = 'UPDATE' and not (old.deleted_at is null and new.deleted_at is not null) then
    return new;
  end if;
  -- no exception handler: a failure aborts the deletion (fail-closed; see the header)
  with gone as (
    delete from public.account_event_outbox
     where user_id = old.id and event_type = 'account_verified'
    returning 1)
  insert into public.account_event_outbox (event_type, user_id, email, occurred_at, idempotency_key)
  select 'account_deleted', old.id, null, now(), 'dealfit:account_deleted:' || old.id::text
   where exists (select 1 from gone)
  on conflict do nothing;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
revoke all on function public.record_account_deleted() from public, anon, authenticated;

drop trigger if exists dealfit_account_deleted on auth.users;
create trigger dealfit_account_deleted
  after delete on auth.users
  for each row execute function public.record_account_deleted();
drop trigger if exists dealfit_account_soft_deleted on auth.users;
create trigger dealfit_account_soft_deleted
  after update of deleted_at on auth.users
  for each row execute function public.record_account_deleted();

-- ───────────────────────────────────────────────────────────────────────────
-- N1125 rev 5 · stuck / failed deletion sync, made visible without anyone remembering to look
-- ───────────────────────────────────────────────────────────────────────────
-- account_event_attention: the outbox rows that need someone — every DEAD row, and every account deletion not yet
-- delivered. No email column: a dead verification's address stays in the outbox table only. Service role only.
-- account_event_health(): one row of counts over that view. The relay reads it each enabled run and sends CPC a signed
-- dealfit.relay_health.v1 heartbeat (crm_event.mjs sendHealth). CPC's CRM shows a notice when a deletion has waited
-- over 24 h or is dead, or when the heartbeat stops. Read-only; changes nothing.
create or replace view public.account_event_attention with (security_invoker = true) as
  select id, event_type, status, attempts, last_status, last_error, occurred_at, created_at, next_attempt_at
    from public.account_event_outbox
   where status = 'dead' or (event_type = 'account_deleted' and status = 'pending');
revoke all on public.account_event_attention from public, anon, authenticated;
grant select on public.account_event_attention to service_role;

-- verifications_pending: registrations recorded but not yet delivered (CPC reads it to know whether its records are complete). It is counted over
-- the outbox itself — the attention view holds no pending verification.
create or replace function public.account_event_health()
returns table (deletions_pending integer, deletions_pending_over_24h integer, deletions_dead integer,
               verifications_dead integer, verifications_pending integer, oldest_deletion_pending_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select (count(*) filter (where event_type = 'account_deleted' and status = 'pending'))::integer,
         (count(*) filter (where event_type = 'account_deleted' and status = 'pending' and occurred_at < now() - interval '24 hours'))::integer,
         (count(*) filter (where event_type = 'account_deleted' and status = 'dead'))::integer,
         (count(*) filter (where event_type = 'account_verified' and status = 'dead'))::integer,
         (count(*) filter (where event_type = 'account_verified' and status = 'pending'))::integer,
         min(occurred_at) filter (where event_type = 'account_deleted' and status = 'pending')
    from public.account_event_outbox;
$$;
revoke all on function public.account_event_health() from public, anon, authenticated;
grant execute on function public.account_event_health() to service_role;

-- ───────────────────────────────────────────────────────────────────────────
-- N1125 · DELETION PRIORITY (owner decision 2026-11-25). NO HISTORICAL BACKFILL (owner decision
-- 2026-11-25): this migration creates no function that seeds the outbox from existing accounts.
-- Only 0016's trigger records a registration, so an account that verified and first signed in BEFORE 0016 was applied never
-- reaches CPC. (The withdrawn backfill_account_events lives only in branch history, commits c207c1f / 1d56e79.)
-- ───────────────────────────────────────────────────────────────────────────
-- DELETION PRIORITY without starvation. One claim (≤ 25 rows, each leased 5 minutes, SKIP LOCKED so overlapping relays never
-- share a row) takes, oldest first within each part:
--   1. due deletions, up to (limit − 5) — 20 of 25;
--   2. due other rows (verifications), filling what part 1 left — so at least 5 a run while any are due;
--   3. more due deletions, if part 2 left room (only deletions due → the whole claim is deletions).
-- A deletion therefore never waits behind a backlog (an outage's catch-up) longer than its share of runs, and a deletion flood still lets
-- at least 5 verifications through each run. Replaces 0016's id-order claim (same signature, same grant).
create or replace function public.claim_account_events(p_limit integer default 25)
returns setof public.account_event_outbox
language sql
security definer
set search_path = public
as $$
  with lim as (select greatest(1, least(p_limit, 25)) as n),
  del1 as (
    select o.id from public.account_event_outbox o
     where o.status = 'pending' and o.next_attempt_at <= now() and o.event_type = 'account_deleted'
     order by o.id
     for update skip locked
     limit (select n - least(5, n - 1) from lim)),   -- review D5-4: 20 of 25; never 0 (limit 1 → 1); monotonic in n
  oth as (
    select o.id from public.account_event_outbox o
     where o.status = 'pending' and o.next_attempt_at <= now() and o.event_type <> 'account_deleted'
     order by o.id
     for update skip locked
     limit (select n from lim) - (select count(*) from del1)),
  del2 as (
    select o.id from public.account_event_outbox o
     where o.status = 'pending' and o.next_attempt_at <= now() and o.event_type = 'account_deleted'
       and o.id not in (select id from del1)
     order by o.id
     for update skip locked
     limit (select n from lim) - (select count(*) from del1) - (select count(*) from oth))
  update public.account_event_outbox o
     set next_attempt_at = now() + interval '5 minutes'   -- lease; the relay sets the real outcome
   where o.id in (select id from del1 union all select id from oth union all select id from del2)
  returning o.*;
$$;
revoke all on function public.claim_account_events(integer) from public, anon, authenticated;
grant execute on function public.claim_account_events(integer) to service_role;
