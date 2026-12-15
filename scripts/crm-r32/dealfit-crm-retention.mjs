// R-32 / DF-OWNER-04 · DealFit → CPC CRM account events · the MONTHLY RETENTION RUN, DealFit's half (owner decision P13, 2026-12-15).
// It has explicit retention periods, protected records and safeguards, and nothing is removed until the owner runs it. PREPARED, NOT RUN. No secret
// in this file. It replaces dealfit-crm-retention-purge.sql, which had no count, cap, hold list or record.
//
// This script BUILDS a SQL file. It connects to nothing and removes nothing; the owner runs the file, every 28 days at most, the same day:
//   1. node scripts/crm-r32/dealfit-crm-retention.mjs plan  --holds <holds.json> --out <plan.sql>
//      npx supabase db query --linked --project-ref qbddbblhduzwcfwslbac --output-format json --file <plan.sql>        (read-only: counts + that day's line)
//   2. node scripts/crm-r32/dealfit-crm-retention.mjs apply --holds <holds.json> --operator <email> --record <new.json> --out <apply.sql>
//      … asks the owner to TYPE the line the plan printed (day, side and both counts) …
//      npx supabase db query --linked --project-ref qbddbblhduzwcfwslbac --output-format json --file <apply.sql>       (one transaction; prints what it removed)
//   Keep the command's output beside the record file. -- Write every file outside the repository: it is public.
//
// WHAT IT REMOVES (nothing else):
//   · RECORDS, 12 months after CPC took a DealFit account's deletion: that DELIVERED account_deleted outbox row (a user id and dates; no address).
//   · TELEMETRY, after 30 days: the scheduler's run history for the crm-relay job (cron.job_run_details).
// WHAT IT NEVER TOUCHES (protected, proven inside the transaction):
//   · every account_verified row, whatever its status. It is the ONLY thing that makes a later account deletion reach CPC (0022 records a
//     deletion only where it finds one); without it CPC would never learn of the deletion;
//   · every deletion CPC has not taken (pending or dead), every deletion under 12 months, and every account named in the legal-hold file;
//   · auth.users, deals, billing and every other table.
// SAFEGUARDS: the file works on the day it was built only (New York); the database re-counts and refuses unless it finds exactly the typed counts;
// at most 100 records and 10,000 history rows per run (the oldest first); it refuses if a "deleted" user is in fact a live user; one
// transaction, so any refusal removes nothing. The record holds counts only, never a user id.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve, isAbsolute } from 'node:path';

export const RECORD_MONTHS = 12;      // the same period as CPC's half (scripts/cpc-platform-account-retention.mjs)
export const TELEMETRY_DAYS = 30;
export const RECORD_CAP = 100;
export const TELEMETRY_CAP = 10000;   // about 8,900 runs a month at one every 5 minutes
const SELF = fileURLToPath(import.meta.url);
const ROOT = join(dirname(SELF), '..', '..');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// ── the one selection, used by the plan and by the removal ──
const TODAY = `(date_trunc('day', now() at time zone 'America/New_York') at time zone 'America/New_York')`;
const PAST = `o.event_type = 'account_deleted' and o.status = 'delivered' and o.delivered_at < ${TODAY} - interval '${RECORD_MONTHS} months'`;
const BATCH = (held) => `select o.id from public.account_event_outbox o where ${PAST} and o.user_id::text <> all (${held}) order by o.delivered_at, o.id limit ${RECORD_CAP}`;
const RUNS = `select d.runid from cron.job_run_details d where d.command like '%/functions/v1/crm-relay%' and d.start_time < ${TODAY} - interval '${TELEMETRY_DAYS} days' order by d.runid limit ${TELEMETRY_CAP}`;
const array = (ids) => `array[${ids.map((i) => `'${i}'`).join(', ')}]::text[]`;

export const goLine = (today, records, telemetry) => `R-32 RETENTION ${today} DEALFIT: remove ${records} deletion records and ${telemetry} telemetry rows`;

/** The legal-hold file (the same one CPC's half reads) → the held user ids. Throws on anything malformed. */
export function readHolds(text) {
  const j = JSON.parse(text);
  if (!j || typeof j !== 'object' || !Array.isArray(j.holds)) throw new Error('the holds file must be {"holds":[…]}');
  const ids = j.holds.map((h, i) => {
    if (!UUID.test(String(h?.external_id ?? ''))) throw new Error(`hold ${i + 1}: external_id must be a lower-case DealFit user id`);
    if (!String(h.reason ?? '').trim() || !String(h.placed_by ?? '').trim() || !/^\d{4}-\d{2}-\d{2}$/.test(String(h.placed_on ?? ''))) throw new Error(`hold ${i + 1}: reason, placed_by and placed_on (YYYY-MM-DD) are required`);
    return h.external_id;
  });
  if (new Set(ids).size !== ids.length) throw new Error('the holds file names an account twice');
  return ids;
}

export function planSql(holds) {
  const held = array(holds);
  return `-- R-32 retention PLAN (DealFit), read-only: counts and that day's line. Built by scripts/crm-r32/dealfit-crm-retention.mjs.
with batch as (${BATCH(held)}),
runs as (${RUNS}),
n as (select (select count(*) from batch) as records, (select count(*) from runs) as telemetry)
select n.records, n.telemetry,
       (select count(*) from public.account_event_outbox o where ${PAST} and o.user_id::text <> all (${held})) as records_due,
       (select count(*) from public.account_event_outbox o where ${PAST} and o.user_id::text <> all (${held}) and o.delivered_at < ${TODAY} - interval '${RECORD_MONTHS} months' - interval '30 days') as records_overdue,
       (select count(*) from public.account_event_outbox o where ${PAST} and o.user_id::text = any (${held})) as records_on_legal_hold,
       (select count(*) from public.account_event_outbox o where o.event_type = 'account_verified') as kept_verified_rows,
       (select count(*) from public.account_event_outbox o where o.event_type = 'account_deleted' and o.status <> 'delivered') as kept_undelivered_deletions,
       'R-32 RETENTION ' || to_char(now() at time zone 'America/New_York', 'YYYY-MM-DD') || ' DEALFIT: remove ' || n.records || ' deletion records and ' || n.telemetry || ' telemetry rows' as line_to_type
  from n;
`;
}

export function applySql({ today, records, telemetry, holds }) {
  const bad = !/^\d{4}-\d{2}-\d{2}$/.test(today) || ![records, telemetry].every(Number.isInteger) || records < 0 || records > RECORD_CAP || telemetry < 0 || telemetry > TELEMETRY_CAP
    || records + telemetry === 0 || !holds.every((h) => UUID.test(h));
  if (bad) throw new Error('the day, the counts or the holds are not usable');
  return `-- R-32 retention APPLY (DealFit) for ${today} ONLY: ${records} deletion record(s), ${telemetry} telemetry row(s). Built by scripts/crm-r32/dealfit-crm-retention.mjs after
-- the owner typed that day's line. One transaction: it removes exactly these counts or nothing.
begin;
select set_config('r32.retention', '${JSON.stringify({ today, records, telemetry, holds })}', true);
do $r32_retention$
declare
  p        jsonb   := current_setting('r32.retention')::jsonb;
  held     text[]  := array(select jsonb_array_elements_text(p -> 'holds'));
  want_r   integer := (p ->> 'records')::integer;
  want_t   integer := (p ->> 'telemetry')::integer;
  batch    bigint[];
  runs     bigint[];
  before_k text;
  n_r      integer;
  n_t      integer;
begin
  if to_char(now() at time zone 'America/New_York', 'YYYY-MM-DD') is distinct from p ->> 'today' then
    raise exception 'R32_RETENTION_REFUSED: this file was approved for %, not today', p ->> 'today' using errcode = 'check_violation';
  end if;
  batch := array(${BATCH('held')});
  if cardinality(batch) <> want_r then
    raise exception 'R32_RETENTION_REFUSED: % deletion record(s) are due, not the approved %', cardinality(batch), want_r using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.account_event_outbox o join auth.users u on u.id = o.user_id where o.id = any (batch) and u.deleted_at is null) then
    raise exception 'R32_RETENTION_REFUSED: a record marked deleted belongs to a live user (a defect to report)' using errcode = 'check_violation';
  end if;
  before_k := (select count(*)::text || ':' || coalesce(md5(string_agg(o.id::text || o.event_type, ',' order by o.id)), '-') from public.account_event_outbox o where o.id <> all (batch));
  delete from public.account_event_outbox o where o.id = any (batch) and ${PAST};
  get diagnostics n_r = row_count;
  runs := array(${RUNS});
  delete from cron.job_run_details d where d.runid = any (runs);
  get diagnostics n_t = row_count;
  if n_r <> want_r or n_t <> want_t then
    raise exception 'R32_RETENTION_REFUSED: found % record(s) and % telemetry row(s), not the approved % and %', n_r, n_t, want_r, want_t using errcode = 'check_violation';
  end if;
  -- every other outbox row is still there: above all the account_verified rows, without which a later deletion would never reach CPC
  if before_k is distinct from (select count(*)::text || ':' || coalesce(md5(string_agg(o.id::text || o.event_type, ',' order by o.id)), '-') from public.account_event_outbox o) then
    raise exception 'R32_RETENTION_REFUSED: another outbox row changed during the run; run it again' using errcode = 'check_violation';
  end if;
  perform set_config('r32.retention_result', jsonb_build_object('records', n_r, 'telemetry', n_t)::text, true);
end
$r32_retention$;
select current_setting('r32.retention_result')::jsonb as removed;
commit;
`;
}

const today = (now) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
const insideRepo = (f) => { const r = relative(ROOT, resolve(f)); return r === '' || (!r.startsWith('..') && !isAbsolute(r)); };
async function askAtTerminal(question) {
  if (!process.stdin.isTTY) return null;   // the owner types it; a pipe or an agent's shell cannot
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try { return await rl.question(question); } finally { rl.close(); }
}

export async function build({ argv, print = (s) => process.stdout.write(`${s}\n`), ask = askAtTerminal, now = () => new Date() }) {
  const arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  const refuse = (m) => { print(`REFUSED: ${m}. No file was written.`); return 3; };
  const mode = argv[0], out = arg('--out'), recordFile = arg('--record'), operator = String(arg('--operator') ?? '').trim();
  if (mode !== 'plan' && mode !== 'apply') return refuse('say plan or apply');
  let text, holds;
  try { text = readFileSync(String(arg('--holds') ?? ''), 'utf8'); } catch { return refuse('--holds <file.json> is required and must be readable (an empty list is {"holds":[]})'); }
  try { holds = readHolds(text); } catch (e) { return refuse(`the holds file is not usable: ${e.message}`); }
  if (!out || existsSync(out) || insideRepo(out)) return refuse('--out must be a new file outside this (public) repository');
  if (mode === 'plan') { writeFileSync(out, planSql(holds)); print(`wrote ${out}: a read-only count. Nothing was run.`); return 0; }
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(operator)) return refuse('--operator <email> is required');
  if (!recordFile || existsSync(recordFile) || insideRepo(recordFile)) return refuse('--record must be a new file outside this (public) repository');
  const typed = await ask('Aaron: type the line today\'s plan printed (line_to_type), exactly. Anything else stops.\n> ');
  if (typed === null) return refuse('apply needs the owner at a terminal to type the run\'s line');
  const m = /^R-32 RETENTION (\d{4}-\d{2}-\d{2}) DEALFIT: remove (\d{1,5}) deletion records and (\d{1,5}) telemetry rows$/.exec(typed);
  const day = today(now());
  if (!m || typed !== goLine(m[1], Number(m[2]), Number(m[3]))) return refuse('that is not a retention line for DealFit');
  if (m[1] !== day) return refuse(`that line is for ${m[1]}, and today is ${day} in New York: read the plan again`);
  let sql;
  try { sql = applySql({ today: day, records: Number(m[2]), telemetry: Number(m[3]), holds }); } catch (e) { return refuse(e.message); }
  const sha = (t) => createHash('sha256').update(t, 'utf8').digest('hex');
  writeFileSync(out, sql);
  writeFileSync(recordFile, JSON.stringify({ tool: 'dealfit-crm-retention', toolSha256: sha(readFileSync(SELF, 'utf8').replace(/\r\n/g, '\n')), side: 'DEALFIT', at: now().toISOString(), operator, ownerLine: typed,
    approved: { records: Number(m[2]), telemetry: Number(m[3]) }, holds: holds.length, holdsSha256: sha(text), applySqlSha256: sha(sql), stage: 'built; not run by this script' }, null, 1) + '\n');
  print(`wrote ${out} (works today, ${day}, only) and the record ${recordFile}. Nothing was run. Keep the command's output beside the record.`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === SELF) {
  build({ argv: process.argv.slice(2) }).then((c) => { process.exitCode = c; }, () => { process.stdout.write('FAILED unexpectedly.\n'); process.exitCode = 1; });
}
