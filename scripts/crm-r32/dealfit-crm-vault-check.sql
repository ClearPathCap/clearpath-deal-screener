-- R-32 / DF-OWNER-04 · DealFit → CPC CRM account events · ACTIVATION_SEQUENCE.md pre-flight (expect 0) and step 5 read-back (expect 1), read-only. PREPARED, NOT RUN. No secret in this file.
-- Independent re-check r2 (L1): the scheduler's bearer in Supabase Vault, counted by NAME only — the value is never selected. It needs
-- only Vault, which the project has before anything of R-32 is applied: NOT 0016 / 0022 (step 8). So it runs at pre-flight (0: no
-- earlier bearer; otherwise stop for Aaron) and right after step 5's secrets script (1). dealfit-crm-verify.sql repeats it from step 8.
-- Run with:  npx supabase db query --linked --project-ref qbddbblhduzwcfwslbac --file scripts/crm-r32/dealfit-crm-vault-check.sql
select count(*) as vault_bearer_present from vault.secrets where name = 'crm_relay_invoke_secret';   -- pre-flight 0; after step 5: 1
