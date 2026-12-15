-- R-32 / DF-OWNER-04 · DealFit → CPC CRM account events · ACTIVATION_SEQUENCE.md step 8 onward check (read-only). PREPARED, NOT RUN. No secret in this file.
-- Carried from N1125 rev 7 (activation\dealfit-verify.sql), committed with the candidate so it is reviewed with it.
-- Needs 0016 + 0022 (step 8): before them it stops at the second statement ("account_event_outbox" does not exist) — by design. The
-- step 5 Vault read-back is its own file, dealfit-crm-vault-check.sql, which needs only Vault (independent re-check r2, L1).
-- Run with:  npx supabase db query --linked --project-ref qbddbblhduzwcfwslbac --output-format json --file scripts/crm-r32/dealfit-crm-verify.sql
-- Expected values in the comments. The first statement is also pre-flight's version check (review D3-4: 0022's view uses
-- security_invoker, which needs Postgres 15 or later).
select current_setting('server_version_num')::int >= 150000 as pg15_or_later, current_setting('server_version') as server_version;  -- t
select has_table_privilege('anon', 'public.account_event_outbox', 'SELECT') as anon_outbox,                    -- f
       has_table_privilege('anon', 'public.account_event_attention', 'SELECT') as anon_view,                   -- f
       has_function_privilege('anon', 'public.account_event_health()', 'EXECUTE') as anon_health,              -- f
       has_function_privilege('anon', 'public.claim_account_events(integer)', 'EXECUTE') as anon_claim,        -- f
       has_function_privilege('anon', 'public.requeue_account_event(bigint)', 'EXECUTE') as anon_requeue;     -- f
select tgname from pg_trigger
 where tgrelid = 'auth.users'::regclass
   and tgname in ('dealfit_account_verified', 'dealfit_account_deleted', 'dealfit_account_soft_deleted')
 order by 1;                                                                                                     -- 3 rows
select count(*) as fks_to_auth_users from pg_constraint
 where conrelid = 'public.account_event_outbox'::regclass and contype = 'f' and confrelid = 'auth.users'::regclass;  -- 0
select relrowsecurity from pg_class where oid = 'public.account_event_outbox'::regclass;                        -- t
select has_table_privilege('authenticated', 'public.account_event_outbox', 'SELECT') as auth_outbox,            -- f
       has_table_privilege('authenticated', 'public.account_event_attention', 'SELECT') as auth_view,           -- f
       has_function_privilege('authenticated', 'public.account_event_health()', 'EXECUTE') as auth_health,      -- f
       has_function_privilege('authenticated', 'public.claim_account_events(integer)', 'EXECUTE') as auth_claim, -- f
       has_function_privilege('authenticated', 'public.requeue_account_event(bigint)', 'EXECUTE') as auth_requeue; -- f
select * from public.account_event_health();               -- step 8: all 0 / null (no backfill). Steps 10–11: what the CRM shows.
select event_type, status, count(*), max(created_at) from public.account_event_outbox group by 1, 2 order by 1, 2;   -- step 8: no rows
-- the scheduler's bearer exists in Vault (a count only; the value is never selected) — set at step 5, re-confirmed here
select count(*) as vault_bearer_present from vault.secrets where name = 'crm_relay_invoke_secret';   -- 1
