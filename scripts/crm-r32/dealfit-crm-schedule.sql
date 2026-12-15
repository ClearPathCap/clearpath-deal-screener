-- R-32 / DF-OWNER-04 · DealFit → CPC CRM account events · ACTIVATION_SEQUENCE.md step 9 (pg_cron every 5 minutes; the bearer read from Vault at each run). PREPARED, NOT RUN. No secret in this file.
-- Carried from N1125 rev 7 (activation\dealfit-schedule.sql), committed with the candidate so it is reviewed with it.
-- Schedules crm-relay every 5 minutes (pg_cron + pg_net). Step 9 of the R-32 sequence (N1125 rev 7 called it step 6).
-- Run with:  npx supabase db query --linked --project-ref qbddbblhduzwcfwslbac --file scripts/crm-r32/dealfit-crm-schedule.sql
-- Needs the Vault secret 'crm_relay_invoke_secret' (CPC scripts/cpc-r32-set-secrets.ps1, step 5). The bearer is read from Vault at each run, never
-- written here. If `create extension` is refused for this role, enable Cron (and pg_net) in the dashboard, then re-run.
-- NOT VERIFIED here (no Supabase access from this session): whether the Edge runtime keeps running a function after pg_net stops
-- waiting. The timeout below (290 s) is above the relay's worst case (25 rows × 10 s), so pg_net waits for the whole run.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobid) from cron.job where jobname = 'dealfit-crm-relay';   -- idempotent re-run
select cron.schedule(
  'dealfit-crm-relay',
  '*/5 * * * *',
  $job$
  select net.http_post(
    url := 'https://qbddbblhduzwcfwslbac.supabase.co/functions/v1/crm-relay',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'crm_relay_invoke_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 290000);
  $job$
);

-- checks (read-only): the job, then its runs after ≥ 5 minutes
select jobid, jobname, schedule, active from cron.job where jobname = 'dealfit-crm-relay';
-- select status, return_message, start_time from cron.job_run_details
--  where jobid = (select jobid from cron.job where jobname = 'dealfit-crm-relay') order by start_time desc limit 5;
-- undo:  select cron.unschedule('dealfit-crm-relay');
