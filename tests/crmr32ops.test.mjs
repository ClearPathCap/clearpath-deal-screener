// ─── R-32 / DF-OWNER-04 · the DealFit operator files of the CRM activation (scripts/crm-r32), pinned (2026-12-14) ────────────────────
// Independent review R1 (L2): every script the activation sequence runs is committed with the candidate and reviewed with it. These
// files run only by hand, at activation, on Aaron's GO; nothing in docs/ or supabase/ loads them. This suite pins what keeps them safe:
// the read-only files write nothing; each step's check needs only what exists at that step (re-check r2 L1: the Vault read-back of
// step 5 is its own file); the rollback drops only the verification trigger and names the undo that keeps 0022's deletion-first claim
// (r2 L2); the schedule reads its bearer from Vault and runs at most every 15 minutes; the monthly retention run (P13) removes only
// delivered deletion rows over 12 months and the relay job's run history over 30 days, on the owner's typed line; the builder applies nothing and refuses bytes other than the reviewed 0016 / 0022; no file holds a secret.
// Re-check r2 (L4): each file is also pinned by sha256 — a change to any of them re-pins here AND in ACTIVATION_SEQUENCE.md's file table,
// and goes back to review. The files are EXECUTED, in activation order, on PGlite by CPC's scripts/cpc-r32-pg-behaviours.mjs (B11).
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { R32_FILES } from './_r32_pins.mjs';
import { RECORD_CAP, RECORD_MONTHS, TELEMETRY_CAP, TELEMETRY_DAYS, applySql, build, goLine, planSql } from '../scripts/crm-r32/dealfit-crm-retention.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const D = join(root, 'scripts', 'crm-r32');
const src = (f) => readFileSync(join(D, f), 'utf8').replace(/\r\n/g, '\n');
const code = (t) => t.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n').replace(/--.*$/gm, '');   // SQL without comments
const flat = (t) => code(t).replace(/\s+/g, ' ').trim();
const stmts = (t) => code(t).split(';').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
const psCode = (t) => t.replace(/<#[\s\S]*?#>/g, '').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
let pass = 0, fail = 0; const fails = [];
const ok = (cond, name) => { if (cond) pass++; else { fail++; fails.push(name); } };

// sha256 of the reviewed bytes (LF). The same values are in ACTIVATION_SEQUENCE.md "Files this sequence runs".
// RE-PINNED for df-integration-340 (layer 5): six of the seven name migration 0017, now 0022; nothing else in them changed (the builder
// also pins the renumbered file's sha256). RE-PINNED on release 3.4.2: comments only in the capture stop and the retention builder, and the
// builder's pin of 0022. ACTIVATION_SEQUENCE.md's file table lists the same values.
const OPS_SHA = {
  'dealfit-crm-build-apply.ps1': 'b321dfaace6a6f467aeb7d6770d59747bc2827821560300047bc14e72b9ac656',
  'dealfit-crm-capture-rollback.sql': '9a438045ee97da73e103a857af3513a939d45ce7436c09ac36051076b2e0e1d4',
  'dealfit-crm-preflight.sql': '894f30a0099b65e847a68b68ee788adccc72b9ddbfa9c5a901363f42ca986be3',
  'dealfit-crm-retention.mjs': '638d3633999c70a22c773d645b3bb59f6ce7c1b6ee8fdccf1f8c8aa2491a29d5',
  'dealfit-crm-schedule.sql': 'a853a50435ef7ac629bfb9cc5c29eb0ff91284875bc1646db4219e1205b03aa4',
  'dealfit-crm-vault-check.sql': '007224fe3751a7c461d243ebfb3a41aead915ccb4de9cb7b0260a9b245f155f5',
  'dealfit-crm-verify.sql': 'e13ee751d7ea2fd61f5fb01197f606a9052d594e5649a6f3e3f534d6d9651335',
};
const FILES = Object.keys(OPS_SHA);
ok(JSON.stringify(readdirSync(D).sort()) === JSON.stringify(FILES), 'O1 scripts/crm-r32 holds exactly the seven reviewed operator files');
const sha = (f) => createHash('sha256').update(readFileSync(join(root, f), 'utf8').replace(/\r\n/g, '\n'), 'utf8').digest('hex');
for (const f of FILES) ok(sha(`scripts/crm-r32/${f}`) === OPS_SHA[f], `O0 ${f} is the reviewed bytes (sha256 ${OPS_SHA[f].slice(0, 12)}…)`);

const WRITES = /\b(insert|update|delete|drop|alter|create|grant|revoke|truncate|comment\s+on|perform|select\s+cron\.|select\s+net\.|set\s+role|do)\b/i;
for (const f of ['dealfit-crm-preflight.sql', 'dealfit-crm-verify.sql', 'dealfit-crm-vault-check.sql']) ok(!WRITES.test(code(src(f))), `O2 ${f} is read-only (no write statement)`);

// L1 — each step's check needs only what exists at that step
const VAULT = "select count(*) as vault_bearer_present from vault.secrets where name = 'crm_relay_invoke_secret'";
const vc = src('dealfit-crm-vault-check.sql');
ok(JSON.stringify(stmts(vc)) === JSON.stringify([VAULT]),
  'O3 step 5\'s Vault read-back is ONE statement that counts the bearer by NAME (never its value) and reads nothing but vault.secrets — it runs before 0016 / 0022');
ok(!/decrypted/.test(vc) && !/\b(public|auth|cron|net)\./.test(code(vc)), 'O3a the Vault check touches no R-32 object and no decrypted value');
const ver = src('dealfit-crm-verify.sql');
ok(stmts(ver).length === 9 && stmts(ver)[8] === VAULT && !/decrypted_secret/.test(ver), 'O3b verify (step 8 on) has nine statements and re-counts the Vault bearer by name last');
ok(/^select current_setting\('server_version_num'\)::int >= 150000 as pg15_or_later/.test(stmts(ver)[0]) && /public\.account_event_outbox/.test(stmts(ver)[1]),
  'O3c verify needs 0016 / 0022 from its second statement on — so the sequence runs it at step 8, never at step 5');
ok(JSON.stringify(stmts(src('dealfit-crm-preflight.sql'))) === JSON.stringify([stmts(ver)[0]]), 'O3d pre-flight is the version check alone (it needs no DealFit object)');
// re-check r2 L4 (verify's privilege checks blanked survived) and I5 (claim / requeue EXECUTE): every client role, every object
for (const role of ['anon', 'authenticated']) {
  for (const [fn, obj, priv] of [['has_table_privilege', 'public.account_event_outbox', 'SELECT'], ['has_table_privilege', 'public.account_event_attention', 'SELECT'],
    ['has_function_privilege', 'public.account_event_health()', 'EXECUTE'], ['has_function_privilege', 'public.claim_account_events(integer)', 'EXECUTE'],
    ['has_function_privilege', 'public.requeue_account_event(bigint)', 'EXECUTE']]) {
    ok(flat(ver).includes(`${fn}('${role}', '${obj}', '${priv}')`), `O3e verify checks ${role} ${priv} on ${obj}`);
  }
}
ok(stmts(ver).some((s) => s === "select tgname from pg_trigger where tgrelid = 'auth.users'::regclass and tgname in ('dealfit_account_verified', 'dealfit_account_deleted', 'dealfit_account_soft_deleted') order by 1")
  && stmts(ver).some((s) => /^select count\(\*\) as fks_to_auth_users from pg_constraint where conrelid = 'public\.account_event_outbox'::regclass and contype = 'f' and confrelid = 'auth\.users'::regclass$/.test(s))
  && stmts(ver).includes("select relrowsecurity from pg_class where oid = 'public.account_event_outbox'::regclass")
  && stmts(ver).includes('select * from public.account_event_health()'),
  'O3f verify reads the three triggers, the FKs to auth.users, RLS and the health counts');

// L2 — the capture rollback, and the undo that keeps 0022's deletion-first claim
const rbSrc = src('dealfit-crm-capture-rollback.sql');
const rb = stmts(rbSrc);
ok(rb.length === 2 && /^drop trigger if exists dealfit_account_verified on auth\.users$/i.test(rb[0]) && /^select tgname from pg_trigger/i.test(rb[1]),
  'O4 the capture rollback executes ONE drop — the verification trigger — and a check; the deletion triggers are dropped only in comments');
ok(/re-apply the builder's file/.test(rbSrc) && /0016 THEN 0022 in ONE transaction/.test(rbSrc) && /NEVER re-run 0016 alone/.test(rbSrc)
  && !/reversible by re-running 0016/.test(rbSrc), 'O4a its undo re-applies 0016 THEN 0022 (the builder\'s file), never 0016 alone (which would undo the deletion-first claim)');

const sch = src('dealfit-crm-schedule.sql');
ok(/'\*\/5 \* \* \* \*'/.test(sch), 'O5 the relay runs every 5 minutes (CPC needs 15 or less)');
ok(/\(select decrypted_secret from vault\.decrypted_secrets where name = 'crm_relay_invoke_secret'\)/.test(sch) && !/Bearer [A-Za-z0-9_-]{20,}/.test(sch),
  'O6 the bearer is read from Vault at each run; no literal bearer');
ok(/timeout_milliseconds := (\d+)/.test(sch) && Number(sch.match(/timeout_milliseconds := (\d+)/)[1]) >= 25 * 10_000,
  'O7 pg_net waits longer than the relay\'s worst case (25 rows × 10 s)');
ok(/url := 'https:\/\/qbddbblhduzwcfwslbac\.supabase\.co\/functions\/v1\/crm-relay'/.test(sch), 'O8 the schedule calls only the crm-relay function');

// P13 (owner, 2026-12-15): the monthly retention run. The builder is EXECUTED on PGlite by CPC's scripts/cpc-r32-pg-behaviours.mjs (B14).
{
  const HELD = '0000000c-0000-4000-8000-00000000000c';
  const plan = planSql([HELD]), apply = applySql({ today: '2027-12-04', records: 3, telemetry: 720, holds: [HELD] });
  ok(RECORD_MONTHS === 12 && TELEMETRY_DAYS === 30 && RECORD_CAP === 100 && TELEMETRY_CAP === 10000, 'O9 the periods and caps: 12 months, 30 days, 100 records, 10,000 scheduler rows');
  ok(JSON.stringify([...apply.matchAll(/delete from ([a-z_.]+)/g)].map((m) => m[1])) === JSON.stringify(['public.account_event_outbox', 'cron.job_run_details'])
    && /delete from public\.account_event_outbox o where o\.id = any \(batch\) and o\.event_type = 'account_deleted' and o\.status = 'delivered' and o\.delivered_at < /.test(apply)
    && /\/functions\/v1\/crm-relay/.test(apply), 'O9a it removes only DELIVERED deletion rows over 12 months and the relay job\'s own old run history');
  ok(!WRITES.test(code(plan)) && /line_to_type/.test(plan) && plan.includes(HELD), 'O9b the plan is read-only, honours the hold list and prints the line to type');
  ok(/^begin;$/m.test(apply) && /^commit;$/m.test(apply) && /was approved for %, not today/.test(apply) && /not the approved %/.test(apply) && /belongs to a live user/.test(apply) && /another outbox row changed/.test(apply),
    'O9c one transaction that refuses another day, other counts, a live user or any other changed row');
  const throws = (o) => { try { applySql({ today: '2027-12-04', records: 3, telemetry: 720, holds: [], ...o }); return false; } catch { return true; } };
  ok(throws({ records: 101 }) && throws({ telemetry: 10001 }) && throws({ records: 0, telemetry: 0 }) && throws({ records: -1 }) && throws({ holds: ["x'); drop table t; --"] }) && throws({ today: "x" }),
    'O9d over the cap, zero, negative or malformed input builds no file');
  ok(goLine('2027-12-04', 3, 720) === 'R-32 RETENTION 2027-12-04 DEALFIT: remove 3 deletion records and 720 telemetry rows', 'O9e the owner\'s line names the day, the side and both counts');
  const said = []; const code_ = await build({ argv: ['apply', '--holds', 'no-such-file.json'], print: (s) => said.push(s) });
  ok(code_ === 3 && /--holds/.test(said[0]), 'O9f no hold list, no file');
  const t = src('dealfit-crm-retention.mjs').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  ok(/if \(!process\.stdin\.isTTY\) return null;/.test(t) && !/child_process|\bfetch\(|createClient|process\.env/.test(t), 'O9g the line is typed at a terminal, and the builder runs nothing, connects to nothing and reads no credential');
}

const ps = src('dealfit-crm-build-apply.ps1'), psx = psCode(ps);
ok(!/\b(npx|supabase\s+db|vercel|Invoke-WebRequest|Invoke-RestMethod|curl)\b/i.test(psx), 'O10 the builder calls no service (it only writes the file)');
ok(ps.includes(`"supabase/migrations/0022_account_deleted_events.sql"  = "${R32_FILES['supabase/migrations/0022_account_deleted_events.sql']}"`)
  && sha('supabase/migrations/0022_account_deleted_events.sql') === R32_FILES['supabase/migrations/0022_account_deleted_events.sql'],
  'O11 the builder pins 0022 to the same reviewed sha256 as the byte guards (tests/_r32_pins.mjs), and the tree matches it');
ok(ps.includes(`"supabase/migrations/0016_account_verified_events.sql" = "${sha('supabase/migrations/0016_account_verified_events.sql')}"`),
  'O12 the builder pins 0016 to the bytes in this tree');
ok(/throw "REFUSED: \$f at \$Commit is/.test(psx) && /"begin;`n"/.test(psx) && /"commit;`n"/.test(psx), 'O13 the builder refuses other bytes and wraps both in ONE transaction');
ok(/REFUSED: write -Out outside the repository/.test(psx), 'O14 the built file (production SQL) is never written into the repository');
// re-check r2 L4 (the builder's commit-id check removed survived): a commit id only, checked before git is run
const commitCheck = psx.indexOf(`if ($Commit -notmatch '^[0-9a-f]{7,40}$') { throw "REFUSED: -Commit must be a commit id" }`);
ok(commitCheck > 0 && commitCheck < psx.indexOf('Start-Process'), 'O14a the builder refuses anything but a hex commit id (no ref, no injection) before git runs');

for (const f of FILES) {
  const t = src(f);
  ok(!/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/.test(t) && !/\b(sk|rk|whsec)_(live|test)_[A-Za-z0-9]{8,}/.test(t) && !/service_role_key\s*[:=]/i.test(t)
    && !/postgres(ql)?:\/\/[^\s'"]*:[^\s'"@]+@/i.test(t), `O15 ${f} holds no token, key or connection string`);
}
ok(FILES.every((f) => /R-32 \/ DF-OWNER-04/.test(src(f)) && /NOT RUN/.test(src(f))), 'O16 every file says what it is and that it is not run by the candidate');

console.log(`\ncrmr32ops: ${pass} passed, ${fail} failed`);
if (fail) { fails.forEach((f) => console.log('  ✗ ' + f)); process.exit(1); }
console.log('R-32 operator files hold ✓');
