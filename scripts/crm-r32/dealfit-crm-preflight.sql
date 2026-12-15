-- R-32 / DF-OWNER-04 · DealFit → CPC CRM account events · ACTIVATION_SEQUENCE.md pre-flight (read-only). PREPARED, NOT RUN. No secret in this file.
-- Carried from N1125 rev 7 (activation\dealfit-preflight.sql), committed with the candidate so it is reviewed with it.
-- N1125 · PRE-FLIGHT (read-only), before anything is applied. One statement, which needs no DealFit object (review D4-1).
-- 0022's attention view uses security_invoker → Postgres 15 or later. Expect pg15_or_later = t; otherwise STOP.
select current_setting('server_version_num')::int >= 150000 as pg15_or_later, current_setting('server_version') as server_version;
