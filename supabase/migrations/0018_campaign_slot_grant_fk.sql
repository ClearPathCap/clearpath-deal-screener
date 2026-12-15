-- ─── 0018 · Campaign-slot pointer no longer blocks deleting a user (production bug fix) ───
-- NUMBER 0018 IS FINAL (2026-12-15, for activation on release 3.3.1, right after 0017). It applies ALONE: before or
-- after 0017, and with or without any account-deletion work. Same two statements as product/native-on-330's 0019, which
-- that branch drops at its integration. Every other pending branch renumbers at its own integration.
-- UNAPPLIED until the owner's production GO: proven only on a LOCAL in-process PostgreSQL (PGlite).
--
-- ONE TRANSACTION (independent review F-1): this file opens with BEGIN and ends with COMMIT. Run separately, a user
-- delete landing between the DROP and the ADD could leave a dangling pointer, the ADD would fail, and the table would
-- keep no grant_id constraint at all; in one transaction that delete waits, or everything rolls back. Run the whole file
-- once, by itself, in the SQL editor.
--
-- THE BUG (pre-existing, live in 3.3.1): campaign_slots.grant_id references entitlement_grants(id) through
-- campaign_slots_grant_fk (0008) with no ON DELETE action. Deleting a user whose comp code consumed a campaign slot
-- cascades that user's grants away (entitlement_grants.user_id ON DELETE CASCADE) while the slot still points at one,
-- so the whole delete fails on the foreign key — through the Admin API, the Supabase Dashboard or SQL alike. Today
-- that blocks a support-handled deletion of every user who redeemed a business comp code (aspire, generic_investor,
-- generic_pro); it would equally block any in-app deletion.
--
-- THE FIX: clear the pointer instead (ON DELETE SET NULL). The slot keeps state 'redeemed' and its credential (a real
-- redemption consumed it; slot counts are an owner decision by construction), the spent code stays spent, and nothing
-- else changes: same constraint name, column, target, deferrability (not deferrable), update rule (no action) and match
-- rule (simple). No data changes when it is applied: every existing pointer already satisfies the constraint.
--
-- Dependencies: public.campaign_slots and public.entitlement_grants (0008) only. No function, policy, grant or other
-- table is touched; independent of 0016 and 0017 and of every pending migration. Re-applying it is harmless.
--
-- ROLLBACK (only if ever needed; in ONE transaction: rollback_0018.sql in the activation package): the same two
-- statements with 0008's original clause, i.e.
--   begin;
--   alter table public.campaign_slots drop constraint if exists campaign_slots_grant_fk;
--   alter table public.campaign_slots add constraint campaign_slots_grant_fk
--     foreign key (grant_id) references public.entitlement_grants(id);
--   commit;
-- A pointer this fix cleared is NULL, which the original constraint also accepts.
begin;
alter table public.campaign_slots drop constraint if exists campaign_slots_grant_fk;
alter table public.campaign_slots
  add constraint campaign_slots_grant_fk
  foreign key (grant_id) references public.entitlement_grants(id) on delete set null;
commit;
