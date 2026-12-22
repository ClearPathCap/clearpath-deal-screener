// DF-REVOKE-STICKS (migration 0026) and hidden-address sharing on Pro (migration 0027): what the two files are allowed to change.
// Behaviour is proven on local PostgreSQL (supabase/tests/verify_revoke_sticks_local.sql and verify_share_pro_local.sql);
// this suite pins that each function is its live predecessor plus exactly one named addition, so nothing else moved.
// Run: node --import ./tests/_hooks/register-stubs.mjs tests/revokesticks.test.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const rd = (rel) => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('  FAIL: ' + msg); } };
const cut = (s, start, end) => { const a = s.indexOf(start); if (a < 0) return ''; const b = s.indexOf(end, a); return b < 0 ? '' : s.slice(a, b + end.length); };
const noComments = (s) => s.split('\n').map(l => l.replace(/\s*--.*$/, '')).filter(l => l.trim() !== '').join('\n');

const s17 = rd('supabase/migrations/0017_stripe_ratchet_terminal_only.sql'), s26 = rd('supabase/migrations/0026_revoke_sticks.sql');
const A = 'create or replace function public.apply_stripe_grant(', AEND = '  to service_role;';
const f17 = cut(s17, A, AEND), f26 = cut(s26, A, AEND);
const GUARD = `  if v_found and v_prev.status = 'revoked' then
    v_disposition := 'skipped_revoked';
    if p_event_id is not null then
      update public.stripe_events
         set state = 'processed', processed_at = now(), last_error = null,
             apply_disposition = v_disposition
       where event_id = p_event_id and livemode = p_livemode;
    end if;
    return v_disposition;
  end if;`;
ok(f17.length > 5000 && f26.length > f17.length, 'RS-0 both definitions were found');
ok(noComments(f26).split(GUARD).length === 2 && noComments(f26).replace(GUARD + '\n', '') === noComments(f17),
  'RS-1 apply_stripe_grant in 0026 is 0017\'s function plus exactly the revoked guard (comments aside): signature, lock, ratchet, freshness gate, write and grants are byte-identical');
const c26 = noComments(f26);
ok(c26.indexOf('pg_catalog.pg_advisory_xact_lock(') < c26.indexOf(GUARD) && c26.indexOf('  v_found := found;') < c26.indexOf(GUARD)
   && c26.indexOf(GUARD) < c26.indexOf("  if v_found and v_prev.status = 'ended'") && c26.indexOf(GUARD) < c26.indexOf('  if not v_enforced then'),
  'RS-2 the revoked guard is decided inside the lock, after the row is read, before the terminal ratchet and before the freshness gate');
ok(!/insert into|update public\.entitlement_grants|delete/i.test(GUARD) && (GUARD.match(/update public\.stripe_events/g) || []).length === 1,
  'RS-3 the guard writes nothing to the grant; it only records the event as processed');
const migs = readdirSync(join(ROOT, 'supabase', 'migrations')).filter(f => /^\d{4}_.*\.sql$/.test(f)).sort();
const definers = migs.filter(f => rd('supabase/migrations/' + f).includes(A));
ok(definers[definers.length - 1] === '0026_revoke_sticks.sql', 'RS-4 0026 is the last migration that defines apply_stripe_grant (' + definers.join(', ') + '); a later one must carry both rules');
ok(/check \(apply_disposition in \('applied','noop_same_state','skipped_ended','reconciled_after_ambiguity','skipped_revoked'\)\);/.test(s26)
   && /pg_get_constraintdef\(con\.oid\) like '%apply_disposition%'/.test(s26), 'RS-5 the disposition check is replaced by the same list plus skipped_revoked');
const restore = cut(s26, 'create or replace function public.restore_grant(p_grant uuid)', 'from public, anon, authenticated, service_role;');
ok(/set status = 'ended', revoked_at = null, grace_until = null, updated_at = now\(\)\s+where id = p_grant and status = 'revoked' and source = 'stripe';/.test(restore)
   && !/'active'|'grace'/.test(restore) && /security definer\s+set search_path = ''/.test(restore)
   && /revoke all on function public\.restore_grant\(uuid\) from public, anon, authenticated, service_role;/.test(restore) && !/grant execute on function public\.restore_grant/.test(s26),
  'RS-6 restore_grant only returns a revoked Stripe grant to ended (never active), and no API role may execute it');
ok(!/create or replace function public\.(revoke_grant|effective_tier_for|current_tier)\(/.test(s26) && /^begin;$/m.test(s26) && /^commit;\n$/m.test(s26.slice(-9)),
  'RS-7 0026 redefines nothing else and is one transaction');
for (const fn of ['stripe-webhook', 'reconcile']) {
  const t = rd('supabase/functions/' + fn + '/index.ts');
  ok(/needs_refetch/.test(t) && !/skipped_ended'\s*\)\s*throw|disp !== 'applied'\)\s*throw/.test(t), 'RS-8 ' + fn + ' treats a disposition it does not name as a logged no-op, so skipped_revoked needs no function change');
}

// ── 0027 ─────────────────────────────────────────────────────────────────────
const s14 = rd('supabase/migrations/0014_deal_share_links.sql'), s24 = rd('supabase/migrations/0024_shared_deal_hidden_guard.sql'), s27 = rd('supabase/migrations/0027_share_hidden_pro.sql');
const C = 'create or replace function public.create_deal_share(p_deal_id bigint)', CEND = 'grant execute on function public.create_deal_share(bigint) to authenticated;';
const G = 'create or replace function public.get_shared_deal(p_token text)', GEND = 'grant execute on function public.get_shared_deal(text) to anon, authenticated;';
const CADD = `  if v_tier <> 'pro' and exists (
    select 1
    from public.user_pipeline up,
         jsonb_array_elements(up.deals) as d
    where up.user_id = v_user
      and (d->>'id')::bigint = p_deal_id
      and coalesce(d->'priv'->>'hidden', '') = 'true'
  ) then
    return jsonb_build_object('ok', false, 'msg', 'Hiding the address on a shared link is a Pro feature.');
  end if;`;
const GADD = `    if public.effective_tier_for(v_link.user_id) is distinct from 'pro' then
      return jsonb_build_object('ok', false, 'msg', 'not_found');
    end if;`;
const c14 = noComments(cut(s14, C, CEND)), c27 = noComments(cut(s27, C, CEND)), g24 = noComments(cut(s24, G, GEND)), g27 = noComments(cut(s27, G, GEND));
ok(c14.length > 800 && c27.split(CADD).length === 2 && c27.replace(CADD + '\n', '') === c14, 'SP-1 create_deal_share in 0027 is 0014\'s function plus exactly the Pro check for a hidden deal');
ok(g24.length > 2500 && g27.split(GADD).length === 2 && g27.replace(GADD + '\n', '') === g24, 'SP-2 get_shared_deal in 0027 is 0024\'s function plus exactly the Pro check');
ok(g27.indexOf(GADD) > g27.indexOf("  if coalesce(v_deal->'priv'->>'hidden', '') = 'true' then") && g27.indexOf(GADD) < g27.indexOf("    v_addr := "),
  'SP-3 the check sits at the top of the hidden branch, before any field is prepared: a deal that is not hidden never reaches it');
ok(c27.indexOf(CADD) > c27.indexOf("'Deal not found in your pipeline.'") && c27.indexOf(CADD) < c27.indexOf('insert into public.deal_share_links'), 'SP-4 a refused hidden deal writes no link row');
ok((migs.filter(f => rd('supabase/migrations/' + f).includes(G)).pop()) === '0027_share_hidden_pro.sql' && (migs.filter(f => rd('supabase/migrations/' + f).includes(C)).pop()) === '0027_share_hidden_pro.sql',
  'SP-5 0027 is the last definition of both share functions');
ok(rd('docs/src/js/sharedView.js').includes('if (error || !data || !data.ok || !data.deal) { fail(); return; }'), 'SP-6 the shared page already treats a refused link as unavailable');
for (const v of ['verify_revoke_sticks_local.sql', 'verify_share_pro_local.sql']) {
  const t = rd('supabase/tests/' + v);
  ok(/^begin;$/m.test(t) && /\nrollback;\n$/.test(t) && /ALL ASSERTIONS PASSED/.test(t) && /NEVER run against the live project/.test(t), 'LV ' + v + ' is one rolled-back transaction, local only');
}

console.log(`\nrevokesticks: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
