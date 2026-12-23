// DF-DELETED-USER-EVENTS (N-F2, 2026-12-15, LOCAL; nothing applied or deployed) · migration 0028 (number final since 2026-12-22; fixed at
// activation) and the stripe-webhook change that uses it. Run: node tests/webhookdeleted.test.mjs
// Today an event for a DELETED account fails on the missing user and Stripe retries it for about three days. Pins that
// the new step only finishes such events (the database checks the user is really gone), marks every subscription that is
// not final at Stripe as needing action (review DU-1), keeps every other failure as before, and changes nothing else. Behaviour is proven by
// supabase/tests/verify_deleted_user_events_local.sql and, end to end, by the scratch harness (real index.ts on PGlite).
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DELETED_NEW_SHA, WEBHOOK, WEBHOOK_EDITS, webhookUndo } from './_deleteduser_repin.mjs';
import { owner01Only } from './_owner01_repin.mjs';   // DF-OWNER-01 (migration 0029): checkout and portal with that re-pin's one inserted refusal undone

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rd = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0; const fails = [];
const ok = (c, label) => { if (c) pass++; else { fail++; fails.push(label); } };
const M19 = 'supabase/migrations/0028_deleted_user_events.sql', PROOF = 'supabase/tests/verify_deleted_user_events_local.sql';
const src = rd(M19), hook = rd(WEBHOOK), proof = rd(PROOF);
const code = src.split('\n').map(l => l.replace(/--.*$/, '')).join('\n');

// ── D1–D4: the migration ──────────────────────────────────────────────────────────────────────────────────────────
ok(/THE NUMBER IS FINAL/.test(src) && /0026, which are first/.test(src) && /UNAPPLIED: local PostgreSQL proofs only/.test(src) && /Apply this migration FIRST/.test(src),
  'D1 0028 says its number is final, that 0026 comes first, that it is unapplied, and that it goes before the function deploy');
ok((code.match(/^begin;$/gm) || []).length === 1 && (code.match(/^commit;$/gm) || []).length === 1 && code.trim().endsWith('commit;'), 'D1b one transaction');
const check = (code.match(/check \(apply_disposition in \(([^)]*)\)\)/) || [])[1] || '';
ok(JSON.stringify([...check.matchAll(/'([a-z_]+)'/g)].map(m => m[1])) === JSON.stringify(['applied', 'noop_same_state', 'skipped_ended', 'reconciled_after_ambiguity', 'skipped_revoked', 'skipped_deleted_user', 'deleted_user_action_needed']),
  'D2 the CHECK keeps the five dispositions of 0012 and 0026 and adds exactly skipped_deleted_user and deleted_user_action_needed');
ok(/v_disposition := case when p_provider_status in \('canceled','incomplete_expired'\)\s+then 'skipped_deleted_user' else 'deleted_user_action_needed' end;/.test(code) && !/p_normalized/.test(code),
  'D2b only canceled and incomplete_expired are final; every other Stripe status, unknown or missing included, needs action (DU-1)');
ok(/select event_id, type, livemode, processed_at from public\.stripe_events\n--    where apply_disposition = 'deleted_user_action_needed' order by processed_at desc;/.test(src) && /once a week, and after every account deletion/.test(src),
  'D2c the owner routine lists the Stripe event ids and says how often to run it (DU-2)');
ok(/if exists \(select 1 from auth\.users u where u\.id = p_user_id\) then\s+return 'user_exists';/.test(code)
  && code.indexOf("return 'user_exists'") < code.indexOf('update public.stripe_events')
  && /where event_id = p_event_id and livemode = p_livemode and state = 'processing';\s+if not found then/.test(code),
  'D3 the database decides: only a user absent from auth.users, only an event being processed; otherwise nothing is written');
ok(/revoke all on function public\.finish_deleted_user_event\(text, boolean, uuid, text\) from public, anon, authenticated;/.test(code)
  && /grant execute on function public\.finish_deleted_user_event\(text, boolean, uuid, text\) to service_role;/.test(code)
  && (code.match(/security definer\s+set search_path = ''/g) || []).length === 1
  && !/entitlement_grants|comp_codes|campaign_slots|checkout_attempts|apply_stripe_grant\(/.test(code),
  'D4 security definer, empty search_path, service_role only; it never touches a grant, code, slot or checkout');

// ── W1–W5: the webhook ────────────────────────────────────────────────────────────────────────────────────────────
ok(WEBHOOK_EDITS.length === 3 && webhookUndo(hook) !== null, 'W1 the webhook differs by exactly three edits, each occurring once');
// RE-PINNED 2026-12-22: the base is the reviewed database-fix commit a631bfd (release 3.5.8 plus 0026 and 0027), which this change sits on.
const BASE = 'a631bfd83c7c926048a9e65655fa4fe4de078b99';
let haveBase = true; try { execFileSync('git', ['-C', root, 'cat-file', '-e', BASE + '^{commit}'], { stdio: 'ignore' }); } catch { haveBase = false; }
const show = (p) => { try { return execFileSync('git', ['-C', root, 'show', BASE + ':' + p], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).replace(/\r\n/g, '\n'); } catch { return null; } };
if (haveBase) {
  ok(webhookUndo(hook) === show(WEBHOOK), 'W1b undoing them gives the deployed webhook byte for byte');
  const fns = execFileSync('git', ['-C', root, 'ls-tree', '-r', '--name-only', BASE, '--', 'supabase/functions'], { encoding: 'utf8' }).split('\n').filter(Boolean);
  ok(fns.length > 5 && fns.filter(f => f !== WEBHOOK).every(f => show(f) === rd(f) || owner01Only(f, () => rd(f), () => show(f))), 'W1c no other Edge Function or shared module changed (reconcile, _shared; checkout and portal only by DF-OWNER-01\'s one pinned refusal each, re-pinned 2026-12-22)');
  const migs = readdirSync(join(root, 'supabase', 'migrations')).filter(f => /^\d{4}_.*\.sql$/.test(f)).sort();
  // 2026-12-22: 0025 (the unapplied account-deletion support) was added after this base; it is pinned by tests/accountdeletion and tests/crmoptin.
  ok(migs.filter(f => f < '0028' && f !== '0025_account_deletion.sql').every(f => show('supabase/migrations/' + f) === rd('supabase/migrations/' + f)) && show(M19) === null, 'W1d every earlier migration is byte-identical to the base (0025 aside, which is new); 0028 is new');
} else console.log('W1b–W1d skipped: base commit not in this clone');
ok(/if \(err\.code !== '23503'\) return false;/.test(hook) && /if \(finErr\) throw new Error/.test(hook)
  && (hook.match(/await finishedForDeletedUser\((?:applyErr, mapped|reErr, remapped)\.args\.p_provider_status\)/g) || []).length === 2
  && /p_user_id: userId, p_provider_status: providerStatus,/.test(hook),
  'W2 only a foreign-key failure reaches the finish step, at both apply sites, with Stripe\'s OWN status (DU-1)');
ok((hook.match(/\{ status: 200 \}/g) || []).length === 5 && (hook.match(/return new Response\('ok \(deleted account\)', \{ status: 200 \}\)/g) || []).length === 2
  && /throw new Error\(`apply: \$\{applyErr\.message\}`\);/.test(hook) && /throw new Error\(`apply\(refetch\): \$\{reErr\.message\}`\);/.test(hook),
  'W3 200 only after the database finished the event; every other failure still throws to fail_stripe_event + 500');
ok(/if \(fin === 'deleted_user_action_needed'\) console\.error\(`ACTION NEEDED: no DealFit account for this subscription, and Stripe has not ended it; end it in Stripe \(event \$\{event\.id\}\)`\);/.test(hook),
  'W4 a subscription that needs action logs an error naming the event (no user id)');
ok(!/console\.(log|error|warn)\([^)]*userId/.test(hook), 'W5 no user id is logged');

// ── P1: the SQL proof, and the pinned bytes ──────────────────────────────────────────────────────────────────────
const PINS = [
  "assert v_code = '23503', 'G1 the grant insert fails on the missing user (23503)';",
  "assert d = 'skipped_deleted_user' and r.state = 'processed' and r.apply_disposition = 'skipped_deleted_user',",
  "'F2 Stripe''s redelivery is a duplicate: no more retries';",
  "select unnest(array['active','past_due','unpaid','incomplete','paused','trialing','some_future_status', null]) loop",
  "assert d = 'deleted_user_action_needed' and (select apply_disposition from public.stripe_events where event_id = 'evt_c' || i and livemode) = 'deleted_user_action_needed',",
  "assert public.finish_deleted_user_event('evt_g1b', true, gone, 'incomplete_expired') = 'skipped_deleted_user', 'F3 incomplete_expired is final too';",
  "assert d = 'user_exists' and r.state = 'processing' and r.apply_disposition is null,",
  "'N2 only service_role may run it';",
];
ok(PINS.every(x => proof.split(x).length === 2) && /^begin;\n/m.test(proof) && /\nrollback;\n?$/.test(proof), 'P1 the SQL proof pins today\'s failure, both dispositions, the duplicate redelivery, the existing user and the privilege, in one rolled-back transaction');
const sha = (t) => createHash('sha256').update(t, 'utf8').digest('hex');
ok(Object.entries(DELETED_NEW_SHA).every(([f, h]) => sha(rd(f)) === h) && Object.keys(DELETED_NEW_SHA).length === 2, 'P2 the guards pin both new files to these exact bytes');

console.log(`\nwebhookdeleted: ${pass} passed, ${fail} failed`);
if (fail) { fails.forEach(f => console.log('  ✗ ' + f)); process.exit(1); }
console.log('Stripe events for a deleted account finish instead of retrying for days ✓');
