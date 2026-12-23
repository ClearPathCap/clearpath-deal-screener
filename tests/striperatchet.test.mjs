// DF-STRIPE-RATCHET (2026-12-14, LOCAL; nothing applied or deployed) · migration 0017, its final number (DF-BILLING-INT,
// 2026-12-15: one transaction, activated first, then 0018).
// Run: node tests/striperatchet.test.mjs
// Pins that 0017 re-creates public.apply_stripe_grant as 0012's function BYTE FOR BYTE except one condition: the
// ended-ratchet holds only while the recorded provider_status is terminal at Stripe ('canceled', 'incomplete_expired')
// or NULL. Behaviour is proven on a local PostgreSQL by supabase/tests/verify_ratchet_terminal_local.sql (which fails
// on 3.3.0 at N1c); this suite guards the text so no other K-3/K-5 rule can drift.
import { readFileSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WEBHOOK, deletedUserOnly } from './_deleteduser_repin.mjs';   // migration 0028: the webhook with that re-pin's three edits undone
import { owner01Only } from './_owner01_repin.mjs';   // DF-OWNER-01 (migration 0029): checkout and portal with that re-pin's one inserted refusal undone
import { checkoutReuseOnly } from './_checkoutreuse_repin.mjs';   // DF-CHECKOUT-REUSE (2026-12-15)
import { NORMALIZATION } from '../supabase/functions/_shared/stripe_normalize.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rd = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0; const fails = [];
const ok = (c, label) => { if (c) pass++; else { fail++; fails.push(label); } };

const M17 = 'supabase/migrations/0017_stripe_ratchet_terminal_only.sql';
const M12 = 'supabase/migrations/0012_k5_freshness_ordering.sql';
const raw17 = rd(M17), src12 = rd(M12);
const src17 = raw17.replace(/\n\ncommit;\n$/, '\n');   // the file's closing COMMIT (R2b) is not part of the function block
const CREATE = 'create or replace function public.apply_stripe_grant(';
const fnOf = (s) => s.slice(s.indexOf(CREATE));
const OLD = "  -- Terminal-ended ratchet: BOTH modes, ALL callers (declared exception).\n" +
  "  if v_found and v_prev.status = 'ended' and p_normalized in ('active','grace') then\n";
const NEW = "  -- Terminal-ended ratchet: BOTH modes, ALL callers (declared exception).\n" +
  "  -- 0017: it guards a row Stripe ended for good (canceled, incomplete_expired;\n" +
  "  -- or an unknown NULL status), and such a row then accepts ONLY another\n" +
  "  -- terminal ended state. A row ended with a non-terminal status (incomplete,\n" +
  "  -- unpaid, ...) is not ratcheted. See the file header.\n" +
  "  if v_found and v_prev.status = 'ended'\n" +
  "     and (v_prev.provider_status is null\n" +
  "          or v_prev.provider_status in ('canceled','incomplete_expired'))\n" +
  "     and (p_normalized <> 'ended'\n" +
  "          or p_provider_status is null\n" +
  "          or p_provider_status not in ('canceled','incomplete_expired')) then\n";

// ── R1–R3: what the file is ───────────────────────────────────────────────────────────────────────────────────────
ok(/NUMBER 0017 IS FINAL/.test(src17) && /UNAPPLIED\n-- until the owner's production GO/.test(src17),
  'R1 0017 says its number is final, and that it is unapplied until the owner\'s GO');
const head = src17.slice(0, src17.indexOf(CREATE));
ok(src17.split(CREATE).length === 2 && head.split('\n').every(l => l === '' || l.startsWith('--') || l === 'begin;'),
  'R2 0017 is one create-or-replace of apply_stripe_grant; everything before it is comment and BEGIN (no drop, no alter, no data change)');
ok((raw17.match(/^begin;$/gm) || []).length === 1 && (raw17.match(/^commit;$/gm) || []).length === 1 && raw17.endsWith('\n\ncommit;\n') && raw17.indexOf('\nbegin;\n') < raw17.indexOf(CREATE),
  'R2b 0017 runs in one transaction: BEGIN before the function, COMMIT as its last statement (review F-1)');
ok(!/\bdrop\s+function\b/i.test(src17) && !/\balter\s+table\b/i.test(src17) && !/^\s*(insert|update|delete)\b/im.test(head),
  'R3 no drop function, no alter table, no data statement');

// ── R4: byte for byte 0012's function except the ratchet condition ──────────────────────────────────────────────────
ok(fnOf(src12).split(OLD).length === 2 && fnOf(src17) === fnOf(src12).replace(OLD, () => NEW),
  'R4 0017\'s function block (body, revoke and grant) equals 0012\'s byte for byte with ONLY the ratchet condition changed');
ok(fnOf(src17).includes("revoke all on function public.apply_stripe_grant(text, uuid, text, text, text, text, text, timestamptz, boolean, integer, timestamptz, boolean)\n  from public, anon, authenticated;")
   && fnOf(src17).includes("grant execute on function public.apply_stripe_grant(text, uuid, text, text, text, text, text, timestamptz, boolean, integer, timestamptz, boolean)\n  to service_role;"),
  'R4b same 12-argument signature; service_role only');

// ── R5: the terminal set is Stripe's, and nothing else ratchets ────────────────────────────────────────────────────
const TERMINAL = ['canceled', 'incomplete_expired'];   // Stripe: the only statuses documented as terminal
const cond = NEW.slice(NEW.indexOf('  if v_found'));
const named = [...cond.matchAll(/'([a-z_]+)'/g)].map(m => m[1]).filter(s => !['ended', 'active', 'grace'].includes(s));
ok(JSON.stringify(named) === JSON.stringify([...TERMINAL, ...TERMINAL]) && /v_prev\.provider_status is null/.test(cond)
   && /and \(v_prev\.provider_status is null\s+or v_prev\.provider_status in \('canceled','incomplete_expired'\)\)\s+and \(p_normalized <> 'ended'\s+or p_provider_status is null\s+or p_provider_status not in \('canceled','incomplete_expired'\)\) then/.test(cond),
  'R5 the ratchet guards a row whose stored status is canceled, incomplete_expired or NULL, and lets through only an ended apply with a terminal status (review R1, R-1): the same two names on both sides');
const endedStatuses = Object.keys(NORMALIZATION).filter(k => NORMALIZATION[k].normalized === 'ended');
ok(TERMINAL.every(s => endedStatuses.includes(s)) && JSON.stringify(endedStatuses.filter(s => !TERMINAL.includes(s)).sort()) === JSON.stringify(['incomplete', 'paused', 'trialing', 'unpaid']),
  'R5b every other status the normalizer ends (incomplete, unpaid, paused, trialing) no longer ratchets');
ok(['incomplete', 'unpaid', 'paused', 'trialing'].every(s => NORMALIZATION[s].entitled === false) && NORMALIZATION.active.normalized === 'active' && NORMALIZATION.past_due.normalized === 'grace',
  'R5c entitlement is unchanged: those statuses still normalize to ended (no plan) until Stripe reports active / past_due');

// ── R6: the ratchet stays the first decision inside the lock ───────────────────────────────────────────────────────
const f17 = fnOf(src17);
const iLock = f17.indexOf('pg_catalog.pg_advisory_xact_lock('), iRat = f17.indexOf("  if v_found and v_prev.status = 'ended'"), iGate = f17.indexOf('  if not v_enforced then');
ok(iLock > 0 && iLock < iRat && iRat < iGate, 'R6 the ratchet is still decided inside the K-3 lock and before the freshness gate');

// ── R7: 0017 is the last definition in this tree ──────────────────────────────────────────────────────────────────
const migs = readdirSync(join(root, 'supabase', 'migrations')).filter(f => /^\d{4}_.*\.sql$/.test(f)).sort();
const definers = migs.filter(f => rd('supabase/migrations/' + f).includes(CREATE));
// RE-PINNED 2026-12-22 (DF-REVOKE-STICKS): 0026 redefines apply_stripe_grant and carries this rule whole. tests/revokesticks RS-1 pins that 0026's
// function is 0017's plus exactly the revoked guard, so every R-check above, read from 0017, holds for the live definition too.
ok(JSON.stringify(definers.slice(-2)) === JSON.stringify(['0017_stripe_ratchet_terminal_only.sql', '0026_revoke_sticks.sql']) && migs.filter(f => f.startsWith('0017')).length === 1,
  'R7 0017, then 0026 (the same function plus the revoked guard), are the last migrations that define apply_stripe_grant here (' + definers.join(', ') + '); any later redefinition must carry this rule');

// ── R10: Stripe rows only — complimentary access is never read or written (owner direction 2026-12-14) ─────────────
const code17 = f17.split('\n').map(l => l.replace(/--.*$/, '')).join('\n');   // SQL without comments
ok((code17.match(/\bentitlement_grants\b/g) || []).length === 4 && /v_prev public\.entitlement_grants%rowtype;/.test(code17)
   && /select \* into v_prev from public\.entitlement_grants g\s+where g\.stripe_subscription_id = p_subscription_id\s+and g\.livemode = p_livemode and g\.source = 'stripe';/.test(code17)
   && /update public\.entitlement_grants\s+set state_at = p_state_at, updated_at = now\(\)\s+where id = v_prev\.id;/.test(code17)
   && /insert into public\.entitlement_grants as g[\s\S]*?values \(p_user_id, p_tier, 'stripe', 'business',[\s\S]*?on conflict \(livemode, stripe_subscription_id\) where source = 'stripe'\s+do update/.test(code17),
  'R10 apply_stripe_grant names entitlement_grants only in its row type and three statements, each confined to Stripe rows: the read (source = \'stripe\'), the watermark update (that row\'s id), the insert (source \'stripe\'; conflict arbiter WHERE source = \'stripe\')');
ok(!/\bdelete\b/i.test(code17) && !/'comp'|\bcomp_codes_v2\b|\bredemptions_v2\b|\bcampaign_slots\b|\bcomp_code_hash\b|\bpurpose\s*=|\brevoked?\b(?!\s+all on function)/i.test(code17.replace(/revoke all on function/g, ''))
   && !/effective_tier_for|current_tier|redeem_comp_code|issue_comp_code|revoke_grant/.test(code17),
  'R10b no delete, no comp grant, comp code, redemption, campaign slot, purpose or revoke, and the tier resolvers are not redefined');
ok(/COMPLIMENTARY ACCESS IS UNTOUCHED/.test(src17), 'R10c the header states that complimentary access is untouched');

// ── R8: nothing else changed against 3.3.0 ─────────────────────────────────────────────────────────────────────────
const BASE = '42c1f072ed32c3b02b05ff73934be5c3c3dab7a8';
let haveBase = true;
try { execFileSync('git', ['-C', root, 'cat-file', '-e', BASE + '^{commit}'], { stdio: 'ignore' }); } catch { haveBase = false; }
if (haveBase) {
  const show = (p) => { try { return execFileSync('git', ['-C', root, 'show', BASE + ':' + p], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).replace(/\r\n/g, '\n'); } catch { return null; } };
  const sameMigs = migs.filter(f => f < '0017').every(f => show('supabase/migrations/' + f) === rd('supabase/migrations/' + f));
  const fnFiles = ['_shared/stripe_normalize.mjs', '_shared/stripe_response.mjs', '_shared/stripe_config.mjs', 'stripe-webhook/index.ts', 'reconcile/index.ts', 'checkout/index.ts', 'portal/index.ts'];
  // RE-PINNED 2026-12-15: DF-CHECKOUT-REUSE and DF-RENEWAL-GAP edit two files on top; their exact edits undone, both are still 3.3.0's.
  const sameFns = fnFiles.map(f => 'supabase/functions/' + f).every(f => show(f) === rd(f) || (f === WEBHOOK && deletedUserOnly(f, () => rd(f), () => show(f))) || checkoutReuseOnly(f, () => rd(f), () => show(f))
    // RE-PINNED 2026-12-22 (DF-OWNER-01): checkout and portal each gain ONE inserted refusal for an owner who is previewing; undone, they are the base (or the base plus the pinned checkout-reuse edits).
    || owner01Only(f, () => rd(f), () => show(f)));
  ok(sameMigs && show(M17) === null, 'R8 migrations 0001–0016 are byte-identical to 3.3.0 (and 3.3.1) and 0017 is new');
  ok(sameFns, 'R8b no Edge Function or shared module changed (DF-CHECKOUT-REUSE\'s and DF-RENEWAL-GAP\'s later edits undone): the fix needs no function deploy');
} else console.log('R8 skipped: base commit not in this clone');

// ── R9: the local SQL proof is present and covers the cases ───────────────────────────────────────────────────────
const sql = rd('supabase/tests/verify_ratchet_terminal_local.sql');
// Review R1, R-2: pin each assertion's CONDITION with its label, so weakening an assertion (e.g. `assert true, 'N1c …'`)
// turns this red; each pinned text must occur exactly once.
const PINNED = [
  "assert d = 'applied', 'N1c incomplete → active must APPLY",
  "assert d = 'applied', 'N2c unpaid → active must APPLY",
  "assert d = 'skipped_ended', 'T1 canceled → active stays skipped_ended",
  "assert d = 'skipped_ended', 'T3 incomplete_expired → active stays skipped_ended",
  "assert d = 'skipped_ended', 'T4 NULL provider status keeps the 3.3.0 ratchet",
  "assert d = 'needs_refetch', 'O1 an OLDER active cannot overwrite the newer unpaid",
  "assert d = 'needs_refetch', 'O2 an EQUAL-stamp different state needs a refetch",
  "    raise exception 'O4 FAIL: unstamped mutation allowed while enforced';\n  exception when others then\n    v_err := sqlerrm;\n    if position('freshness enforcement active' in v_err) = 0 then raise; end if;",
  "assert d = 'skipped_ended', 'T6 canceled → active (enforced) stays skipped_ended",
  "assert d = 'skipped_ended', 'T7 incomplete_expired → active (enforced) stays skipped_ended",
  "assert d = 'skipped_ended', 'A1a a stale unpaid cannot rewrite a canceled row (flag off)",
  "assert d = 'skipped_ended' and (select provider_status from public.entitlement_grants where stripe_subscription_id = 'sA1') = 'canceled'\n     and public.effective_tier_for(u) = 'starter', 'A1b the canceled subscription is not entitled again (flag off)",
  "assert d = 'skipped_ended' and d2 = 'skipped_ended' and v_ps = 'canceled' and v_sa is null and public.effective_tier_for(u) = 'starter',\n    'A2 an unstamped canceled row keeps canceled",
  "assert d = 'skipped_ended' and d2 = 'skipped_ended' and (select provider_status from public.entitlement_grants where stripe_subscription_id = 'sA3') = 'canceled',\n    'A3 a stamped canceled row keeps canceled",
  "assert d = 'applied' and public.effective_tier_for(u) = 'pro', 'C2 incomplete → active with comp",
  "= s_u,\n    'C5 the aspire comp grant is byte-identical after every Stripe event'",
  "and public.effective_tier_for(c) = 'pro' and public.effective_tier_for(q) = 'pro', 'C7 comp-only users (generic_pro, qa) are byte-identical'",
  "assert public.effective_tier_for(u) = 'starter', 'X2b after the expiry: starter (Free)'",
  "assert s1 = s2 and (select status from public.entitlement_grants where user_id = u and source = 'comp') = 'active',\n    'X3 across the expiry",
  "assert public.effective_tier_for(p) = 'pro', 'X4 Aspire + a live active Stripe Pro grant reads pro after the comp expiry'",
];
const unpinned = PINNED.filter(s => sql.split(s).length !== 2);
ok(unpinned.length === 0 && /^begin;/m.test(sql) && /^rollback;\s*$/m.test(sql),
  'R9 supabase/tests/verify_ratchet_terminal_local.sql asserts (condition and label pinned, review R2) N1/N2, the terminal cases, NULL, K-5 ordering, R-1 A1–A3, complimentary access and the Aspire expiry, in one rolled-back transaction' + (unpinned.length ? ' — not found: ' + unpinned.map(s => s.slice(0, 50)).join(' | ') : ''));

console.log(`\nstriperatchet: ${pass} passed, ${fail} failed`);
if (fail) { fails.forEach(f => console.log('  ✗ ' + f)); process.exit(1); }
console.log('The ended-ratchet holds only for terminal Stripe states ✓');
