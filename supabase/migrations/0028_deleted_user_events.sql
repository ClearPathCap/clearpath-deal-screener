-- ─── 0028 · Stripe events for a DELETED account finish instead of failing for days (N-F2) ───
-- THE NUMBER IS FINAL (2026-12-22; it was the placeholder 0019 on product/df-webhook-deleted-user). It comes after 0017,
-- 0018 and 0026, which are first (0026 re-creates this column's CHECK with 'skipped_revoked').
-- UNAPPLIED: local PostgreSQL proofs only. It goes live together with the stripe-webhook change in the same commit, which is
-- a deployed-function change: both run on the owner's word. Apply this migration FIRST; the function then starts using it. Until the function is deployed, this
-- migration changes nothing; if the function ran without it, it would fail exactly as today (5xx, Stripe retries).
--
-- TODAY (since 0012): a subscription event whose account has been deleted reaches apply_stripe_grant, whose insert fails
-- on entitlement_grants_user_id_fkey. The webhook marks the event failed and answers 500, so Stripe retries it for
-- about three days. Nothing is created, but every deletion of a paying member leaves failing events that look like a
-- broken webhook, and they bury the one case that matters: a deleted member whose subscription is still CHARGING.
--
-- THE CHANGE: one more step, taken only when that insert fails on the missing user. finish_deleted_user_event marks the
-- event processed with one of two NEW dispositions, decided by STRIPE'S OWN status (the rule delete-account uses, review
-- DU-1), never by the normalized state:
--   'skipped_deleted_user'        canceled or incomplete_expired, the only statuses that are final at Stripe: nothing to do;
--   'deleted_user_action_needed'  ANY other status (active, past_due, unpaid, incomplete, paused, trialing, one Stripe adds
--                                 later, or none): the subscription can still charge, so someone must end it in Stripe.
--
-- OWNER ROUTINE (review DU-2): the webhook also logs an ACTION NEEDED line, but a log line notifies no one, and the 200
-- answer removes the failing deliveries Stripe used to show. So run this once a week, and after every account deletion.
-- It lists Stripe event ids (no member data). Look each one up in the Stripe Dashboard, and cancel the subscription there
-- if it has not ended. A row stays after the subscription is canceled, so note the newest processed_at you have handled.
--   select event_id, type, livemode, processed_at from public.stripe_events
--    where apply_disposition = 'deleted_user_action_needed' order by processed_at desc;
-- The DATABASE decides, not the webhook: the user must be absent from auth.users; otherwise it answers 'user_exists',
-- writes nothing, and the webhook fails the event exactly as today. It never creates, changes or reads a grant.
--
-- SCHEMA: stripe_events.apply_disposition's CHECK (0012, widened by 0026) is re-created with the two new values; the five
-- existing values and NULL stay valid, so every existing row passes. No other table, function, policy or privilege changes.
-- ROLLBACK: first run the owner query above and act on it (the rollback clears those markers). Then redeploy the previous
-- stripe-webhook, then, in one transaction: set apply_disposition to NULL where it is one of the two new values, re-create
-- 0026's CHECK, and remove the function.
begin;

alter table public.stripe_events drop constraint if exists stripe_events_apply_disposition_check;
alter table public.stripe_events
  add constraint stripe_events_apply_disposition_check
  check (apply_disposition in ('applied','noop_same_state','skipped_ended','reconciled_after_ambiguity','skipped_revoked',
                               'skipped_deleted_user','deleted_user_action_needed'));

create or replace function public.finish_deleted_user_event(
  p_event_id        text,
  p_livemode        boolean,
  p_user_id         uuid,
  p_provider_status text)
returns text language plpgsql security definer
set search_path = ''
as $$
declare
  v_disposition text;
begin
  if p_event_id is null or p_livemode is null or p_user_id is null then
    raise exception 'finish_deleted_user_event: invalid arguments';
  end if;
  -- Only an account that no longer exists qualifies. Anything else keeps its original, retryable failure.
  if exists (select 1 from auth.users u where u.id = p_user_id) then
    return 'user_exists';
  end if;
  -- Only canceled and incomplete_expired are final at Stripe. Everything else, a missing or unknown status included, can
  -- still charge and needs a person.
  v_disposition := case when p_provider_status in ('canceled','incomplete_expired')
                        then 'skipped_deleted_user' else 'deleted_user_action_needed' end;
  update public.stripe_events
     set state = 'processed', processed_at = now(), last_error = null, apply_disposition = v_disposition
   where event_id = p_event_id and livemode = p_livemode and state = 'processing';
  if not found then
    raise exception 'finish_deleted_user_event: the event is not being processed';
  end if;
  return v_disposition;
end;
$$;
revoke all on function public.finish_deleted_user_event(text, boolean, uuid, text) from public, anon, authenticated;
grant execute on function public.finish_deleted_user_event(text, boolean, uuid, text) to service_role;

commit;
