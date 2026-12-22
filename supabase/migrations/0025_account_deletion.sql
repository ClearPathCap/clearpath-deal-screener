-- ─── 0025 · In-app account deletion support (NATIVE_READINESS §9.1) ──────────
-- UNAPPLIED. Written 2026-12-14 on product/native-on-330 and proven only on a LOCAL in-process PostgreSQL
-- (PGlite) after migrations 0001–0016. Never apply it to the production project without the owner's GO and
-- the activation sequence in NATIVE_READINESS §9.4.
-- NUMBER 0025 was set on 2026-12-22, when the native work was merged onto release 3.5.6: this file was 0018 on
-- product/native-on-330, and main had taken 0017, 0018, 0022 and 0024. Only this header changed; the SQL is the same.
-- The local proof above was not repeated on top of main's 0017–0024.
--
-- Schema dependencies: public.campaign_slots and public.entitlement_grants (0008), public.comp_redeem_failures
-- (0015), and the Supabase roles. It does NOT need 0016, 0018 or 0022 to apply. Activation order is separate:
--   • the delete-account function also needs 0018 (the campaign-slot foreign-key fix; it was 0019 on the native
--     branch) for any user whose comp code consumed a campaign slot — without it that user's delete fails,
--     safely, on the foreign key;
--   • wherever the CPC CRM relay (N1125) runs, its 0022 trigger (0017 on its own branch) must exist before any user
--     is deleted, so the deletion is recorded for CPC. That is an activation-order rule, not a schema dependency.
--
-- prepare_account_deletion(p_user): the rows that name a user WITHOUT a foreign key, removed before the Admin API
-- deletes the auth user (whose cascade removes every other user table). Today that is only the redeem-throttle
-- ledger comp_redeem_failures (0015). Service role only; idempotent; the result carries counts only (no personal
-- data), for the function's log.
create or replace function public.prepare_account_deletion(p_user uuid)
returns jsonb language plpgsql security definer
set search_path = ''
as $$
declare
  v_failures integer;
  v_slots    integer;
begin
  if p_user is null then
    raise exception 'prepare_account_deletion: p_user is required';
  end if;
  delete from public.comp_redeem_failures where user_id = p_user;
  get diagnostics v_failures = row_count;
  select count(*) into v_slots
    from public.campaign_slots s
    join public.entitlement_grants g on g.id = s.grant_id
   where g.user_id = p_user;
  return jsonb_build_object('comp_redeem_failures_removed', v_failures, 'campaign_slots_to_unlink', v_slots);
end;
$$;
revoke all on function public.prepare_account_deletion(uuid) from public, anon, authenticated, service_role;
grant execute on function public.prepare_account_deletion(uuid) to service_role;
