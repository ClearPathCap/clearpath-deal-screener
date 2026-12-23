// DF-COMP-SLOT-FK (2026-12-15, LOCAL; nothing applied or deployed) · migration 0018, its final number (DF-BILLING-INT: one
// transaction, activated after 0017).
// Run: node tests/compslotfk.test.mjs
// Pins that 0018 changes exactly one thing: campaign_slots_grant_fk (0008) clears the slot's pointer (ON DELETE SET NULL)
// instead of blocking the delete of a user who redeemed a business comp code. Behaviour is proven on a local PostgreSQL
// by supabase/tests/verify_comp_slot_fk_local.sql (which fails on 3.3.1 at F1); this suite guards the text, its
// independence from every other pending migration, and that nothing else in supabase/ changed.
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WEBHOOK, deletedUserOnly } from './_deleteduser_repin.mjs';   // migration 0028: the webhook with that re-pin's three edits undone
import { owner01Only } from './_owner01_repin.mjs';   // DF-OWNER-01 (migration 0029): checkout and portal with that re-pin's one inserted refusal undone
import { checkoutReuseOnly } from './_checkoutreuse_repin.mjs';   // DF-CHECKOUT-REUSE (2026-12-15)
import { R32_FILES, r32Only } from './_r32_pins.mjs';
import { guard0024Only } from './_guard0024.mjs';   // migration 0024: pinned, applied only by the owner   // release 3.4.2: the CRM relay / migration byte pins

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rd = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0; const fails = [];
const ok = (c, label) => { if (c) pass++; else { fail++; fails.push(label); } };

const M18 = 'supabase/migrations/0018_campaign_slot_grant_fk.sql';
const PROOF = 'supabase/tests/verify_comp_slot_fk_local.sql';
const src = rd(M18);
const code = src.split('\n').map(l => l.replace(/--.*$/, '')).join('\n').trim();   // SQL without comments
const stmts = code.split(';').map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean);

// ── K1: what 0018 says about itself ─────────────────────────────────────────────────────────────────────────────────
ok(/NUMBER 0018 IS FINAL/.test(src) && /UNAPPLIED until the owner's production GO/.test(src) && /It applies ALONE/.test(src),
  'K1 0018 says its number is final, that it is unapplied until the owner\'s GO, and that it applies alone');

// ── K2: exactly the two statements, nothing else ────────────────────────────────────────────────────────────────────
ok(JSON.stringify(stmts) === JSON.stringify([
  'begin',
  'alter table public.campaign_slots drop constraint if exists campaign_slots_grant_fk',
  'alter table public.campaign_slots add constraint campaign_slots_grant_fk foreign key (grant_id) references public.entitlement_grants(id) on delete set null',
  'commit',
]), 'K2 0018 is exactly, in one transaction (review F-1): drop campaign_slots_grant_fk if it exists, then re-add it ON DELETE SET NULL (no other statement)');
ok(!/\b(insert|update|delete from|truncate|create|grant|revoke|drop table|drop function|policy|cascade|deferrable)\b/i.test(code.replace(/drop constraint if exists campaign_slots_grant_fk/, '').replace(/on delete set null/, '')),
  'K2b no data change, no new object, no grant, policy, cascade or deferrability change');

// ── K3: it replaces 0008's constraint and keeps everything else of it ───────────────────────────────────────────────
const src08 = rd('supabase/migrations/0008_wave5_entitlement_grants.sql');
ok(/alter table public\.campaign_slots\n  add constraint campaign_slots_grant_fk\n  foreign key \(grant_id\) references public\.entitlement_grants\(id\);/.test(src08),
  'K3 0008 defines campaign_slots_grant_fk as grant_id → entitlement_grants(id) with no ON DELETE action (the bug)');
const migs = readdirSync(join(root, 'supabase', 'migrations')).filter(f => /^\d{4}_.*\.sql$/.test(f)).sort();
const touching = migs.filter(f => rd('supabase/migrations/' + f).includes('campaign_slots_grant_fk'));
ok(JSON.stringify(touching) === JSON.stringify(['0008_wave5_entitlement_grants.sql', '0018_campaign_slot_grant_fk.sql']),
  'K3b only 0008 and 0018 name the constraint, so 0018 is its last definition (' + touching.join(', ') + ')');

// ── K4: independent of every other pending migration ────────────────────────────────────────────────────────────────
ok(!/apply_stripe_grant|effective_tier_for|current_tier|redeem_comp_code|issue_comp_code|prepare_account_deletion|account_deleted|comp_codes_v2|redemptions_v2|checkout_attempts|payment_config/.test(code),
  'K4 0018 names no function and no table but campaign_slots and entitlement_grants: independent of the ratchet (0017), the native deletion work and the CRM event');
// RE-PINNED 2026-12-21: the list gains 0024 (the shared-deal hidden-address guard), pinned byte for byte. It re-creates one read-only
// function and names nothing this migration (0018) touches, so K4's independence holds unchanged.
// RE-PINNED 2026-12-22: the list gains 0026 (a revoked plan stays revoked) and 0027 (hidden-address sharing is Pro on the server). 0026 re-creates
// apply_stripe_grant with one guard and adds restore_grant; 0027 re-creates the two share functions. Neither names the campaign slot, the comp
// codes or the foreign key this migration (0018) changes (pinned by tests/revokesticks.test.mjs), so K4's independence holds unchanged.
// RE-PINNED 2026-12-22: the list gains 0029 (DF-OWNER-01, the owner-only preview: three new tables, current_tier() re-created with one
// coalesce). It creates or changes no campaign slot, comp code, grant or foreign key (pinned by tests/ownerpreview.test.mjs), so K4 holds.
ok(JSON.stringify(migs.filter(f => f >= '0017')) === JSON.stringify(['0017_stripe_ratchet_terminal_only.sql', '0018_campaign_slot_grant_fk.sql', '0022_account_deleted_events.sql', '0024_shared_deal_hidden_guard.sql', '0025_account_deletion.sql', '0026_revoke_sticks.sql', '0027_share_hidden_pro.sql', '0028_deleted_user_events.sql', '0029_owner_customer_preview.sql'])
  && r32Only(root, 'supabase/migrations/0022_account_deleted_events.sql') && guard0024Only(root, 'supabase/migrations/0024_shared_deal_hidden_guard.sql'),
  'K4b after 0016 come exactly 0017 (the ratchet), 0018, and since release 3.4.2 the pinned, unapplied 0022 (0019 to 0021 belong to other, unreleased work)');

// ── K5: the SQL proof asserts the behaviour (condition and label pinned) ────────────────────────────────────────────
const proof = rd(PROOF);
const PINS = [
  "assert v_def.confdeltype = 'n', 'F1 campaign_slots_grant_fk must be ON DELETE SET NULL",
  "and v_def.cols = array['grant_id']::name[] and v_def.target = 'entitlement_grants',",
  "raise exception 'D1 deleting slot redeemers must succeed (3.3.1 fails on campaign_slots_grant_fk): %', sqlerrm;",
  "assert v_slot.state = 'redeemed' and v_slot.grant_id is null and v_slot.current_code_hash = ha,",
  "assert (select redeemed_count from public.comp_codes_v2 where code_hash = ha) = 1,",
  "assert v_counts_after = v_counts, 'D6 slot counts by pool and state are unchanged: ' || v_counts_after;",
  "assert (select s::text from public.campaign_slots s where s.current_code_hash = hk) = v_keep::text,",
  "assert (select grant_id from public.campaign_slots where current_code_hash = hk) = gk,",
];
ok(PINS.every(p => proof.split(p).length === 2) && /^begin;\n/m.test(proof) && /\nrollback;\n?$/.test(proof) && /NEVER run against the live project/.test(proof),
  'K5 verify_comp_slot_fk_local.sql pins F1/F2, the delete (D1), the cleared pointer on the same spent code (D3/D4), unchanged slot counts (D6), the kept user\'s slot (D7) and revoke (R1); one transaction, ROLLBACK, local only');

// ── K6: nothing else changed against 3.3.1 ──────────────────────────────────────────────────────────────────────────
const BASE = 'a3be5b11175180376b314a56d174c6a031dba635';
let haveBase = true;
try { execFileSync('git', ['-C', root, 'cat-file', '-e', BASE + '^{commit}'], { stdio: 'ignore' }); } catch { haveBase = false; }
if (haveBase) {
  const show = (p) => { try { return execFileSync('git', ['-C', root, 'show', BASE + ':' + p], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).replace(/\r\n/g, '\n'); } catch { return null; } };
  const sameMigs = migs.filter(f => f < '0017').every(f => show('supabase/migrations/' + f) === rd('supabase/migrations/' + f));
  ok(sameMigs && show(M18) === null && show(PROOF) === null, 'K6 migrations 0001–0016 are byte-identical to 3.3.1, and 0018 and its proof are new');
  const listed = execFileSync('git', ['-C', root, 'ls-tree', '-r', '--name-only', BASE, '--', 'supabase/functions'], { encoding: 'utf8' }).split('\n').filter(Boolean);
  ok(listed.length > 0 && listed.every(f => show(f) === rd(f) || (f === WEBHOOK && deletedUserOnly(f, () => rd(f), () => show(f))) || checkoutReuseOnly(f, () => rd(f), () => show(f)) || owner01Only(f, () => rd(f), () => show(f)) || (Object.hasOwn(R32_FILES, f) && r32Only(root, f))), 'K6b no Edge Function or shared module changed (DF-CHECKOUT-REUSE\'s and DF-RENEWAL-GAP\'s later edits undone; release 3.4.2\'s CRM relay only at its pinned bytes): the fix needs no function deploy');
} else console.log('K6 skipped: base commit not in this clone');

console.log(`\ncompslotfk: ${pass} passed, ${fail} failed`);
if (fail) { fails.forEach(f => console.log('  ✗ ' + f)); process.exit(1); }
console.log('Deleting a comp-code redeemer no longer fails on the campaign slot ✓');
