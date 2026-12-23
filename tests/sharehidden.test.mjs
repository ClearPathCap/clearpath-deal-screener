// ─── Migration 0024 · shared-deal hidden-address guard (2026-12-21) ─────────────────────────────────────────────────
// The database-side half of wholesaler sharing. The app stores a hidden deal without its address (wholesale.js); this
// migration makes get_shared_deal refuse the address whenever the saved deal is marked hidden, whatever form it was
// stored in. Its behaviour is proven on a real PostgreSQL by supabase/tests/verify_share_hidden_local.sql (local only).
// This suite pins what can be pinned without a database: the migration replaces ONE function, writes nothing, keeps the
// nine-field reply and its grants, and builds the neutral name by the same rule as the app.
// Run: node --import ./tests/_hooks/register-stubs.mjs tests/sharehidden.test.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { GUARD0024_FILES, guard0024Only } from './_guard0024.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (rel) => readFileSync(join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + m); } };

const MIG = 'supabase/migrations/0024_shared_deal_hidden_guard.sql', PROOF = 'supabase/tests/verify_share_hidden_local.sql';
const sql = src(MIG), code = sql.replace(/^\s*--.*$/gm, ''), m14 = src('supabase/migrations/0014_deal_share_links.sql'), proof = src(PROOF);

ok(Object.keys(GUARD0024_FILES).every((f) => guard0024Only(ROOT, f)), 'G1 the migration and its proof are byte-identical to their pins');
ok((code.match(/create or replace function/g) || []).length === 1 && /create or replace function public\.get_shared_deal\(p_token text\)\s+returns jsonb\s+language plpgsql stable security definer\s+set search_path = ''/.test(code),
   'G2 it re-creates exactly one function, get_shared_deal, still STABLE, security definer, empty search_path');
ok(!/\b(insert|update|delete|truncate|alter|drop|create table|create policy|create index)\b/i.test(code.replace(/create or replace function/g, '')), 'G3 it writes nothing and changes no table, policy or index');
ok(/revoke all on function public\.get_shared_deal\(text\) from public, anon, authenticated, service_role;\s+grant execute on function public\.get_shared_deal\(text\) to anon, authenticated;\s*$/.test(code)
   && m14.includes('revoke all on function public.get_shared_deal(text) from public, anon, authenticated, service_role;\ngrant execute on function public.get_shared_deal(text) to anon, authenticated;'),
   'G4 the grants are 0014\'s own, word for word');
const FIELDS = ['name', 'type', 'verdict', 'cls', 'date', 'updated', 'marketLabel', 'stats', 'data'];
const reply = code.slice(code.lastIndexOf("'deal', jsonb_build_object("));
ok(FIELDS.every((k) => new RegExp("'" + k + "',\\s+(v_deal->'" + k + "'|v_name|v_data)").test(reply)) && (reply.match(/^\s+'[a-zA-Z]+',\s+/gm) || []).length === FIELDS.length
   && !/'notes'|'priv',/.test(reply), 'G5 the reply is still exactly the nine fields; notes and priv are not among them');
// The lookup (token, link, deal) is 0014's, byte for byte: only what is RETURNED changed.
const lookup = (s) => s.slice(s.indexOf('if p_token is null or length(p_token) <> 32 then'), s.indexOf("return jsonb_build_object('ok', false, 'msg', 'not_found');\n  end if;\n\n  --", s.indexOf('if v_deal is null then')));
const l14 = lookup(m14.slice(m14.indexOf('create or replace function public.get_shared_deal'))), l24 = lookup(sql.slice(sql.indexOf('create or replace function public.get_shared_deal')));
ok(l14.length > 400 && l24.startsWith(l14.slice(0, l14.indexOf('if v_deal is null then'))), 'G6 the token and deal lookup is 0014\'s, unchanged');
ok(/if coalesce\(v_deal->'priv'->>'hidden', ''\) = 'true' then/.test(code) && (code.match(/v_deal->'priv'/g) || []).length === 2, 'G7 the guard acts only on a deal marked hidden, and reads priv only for that mark and the address to keep out');
ok(/v_data := v_data \|\| jsonb_build_object\('addr', '', 'zip', '', 'ws', true\);/.test(code), 'G8 address and ZIP are blanked and the page\'s hidden flag is set');

// The neutral name: same labels, same city rule, same shapes as the app (wholesale.js).
const ws = await import(pathToFileURL(join(ROOT, 'docs', 'src', 'js', 'wholesale.js')).href), wsSrc = src('docs/src/js/wholesale.js');
const labels = { flip: 'Fix & Flip', rental: 'Short-term rental', ltr: 'Long-term rental', brrr: 'BRRRR' };
ok(Object.entries(labels).every(([t, l]) => new RegExp("when '" + t + "'\\s+then '" + l.replace('&', '&') + "'").test(code) && ws.neutralDealName({ type: t, data: {} }) === l + ' opportunity') && /else 'Deal' end\)/.test(code)
   && ws.neutralDealName({ type: 'x', data: {} }) === 'Deal opportunity', 'G9 the four type labels and the fallback are the app\'s');
ok(code.includes("v_city !~ '^[A-Za-z][A-Za-z .''’-]{1,40}$'") && wsSrc.includes("/^[A-Za-z][A-Za-z .'\\u2019-]{1,40}$/"), 'G10 one rule for what counts as a city, in the database and in the app');
ok(/when v_city <> '' and v_state ~ '\^\[A-Z\]\{2\}\$' then ' · ' \|\| v_city \|\| ', ' \|\| v_state/.test(code) && /when v_state ~ '\^\[A-Z\]\{2\}\$'\s+then ' · ' \|\| v_state/.test(code) && /else ' opportunity' end\)/.test(code)
   && ws.neutralDealName({ type: 'flip', data: { city: 'Charlotte', state: 'nc' } }) === 'Fix & Flip · Charlotte, NC' && ws.neutralDealName({ type: 'flip', data: { city: '412 Maple Rd', state: 'NC' } }) === 'Fix & Flip · NC',
   'G11 "Type · City, ST", "Type · ST" or "Type opportunity", as the app builds it');

// The local proof: one transaction that leaves nothing behind, never for the live project, and it covers each promise.
ok(/^begin;$/m.test(proof) && /^rollback;\s*$/m.test(proof) && !/^commit;/m.test(proof) && /NEVER run against the live project/.test(proof), 'G12 the proof is one transaction ending in ROLLBACK and says never to run it live');
ok(['H1b', 'H2a', 'H2b', 'H3a', 'H3b', 'H3c', 'H4a', 'H4b', 'H5', 'H6a', 'H7a', 'H7b', 'H8a', 'H9a', 'H9b'].every((id) => proof.includes("'" + id + ':')), 'G13 the proof asserts every promise of the migration header');
ok(readdirSync(join(ROOT, 'supabase', 'migrations')).filter((f) => /^00(19|2\d)/.test(f)).sort().join(',') === '0022_account_deleted_events.sql,0024_shared_deal_hidden_guard.sql,0025_account_deletion.sql,0026_revoke_sticks.sql,0027_share_hidden_pro.sql,0028_deleted_user_events.sql,0029_owner_customer_preview.sql' && !/get_shared_deal|deal_shares/.test(readFileSync(join(ROOT, 'supabase', 'migrations', '0029_owner_customer_preview.sql'), 'utf8')), 'G14 after 0018 the repository holds exactly 0022, 0024, 0025, 0026, 0027, 0028 and 0029 (0029 is the owner-only preview and names neither get_shared_deal nor the share table; 0025 is the unapplied account-deletion support and does not name get_shared_deal; 0028 does not name get_shared_deal; re-pinned 2026-12-22: 0027 re-creates get_shared_deal as 0024\'s function plus the Pro check, pinned by tests/revokesticks SP-2; 0019 to 0021, 0023 and 0025 belong to other, unreleased work)');

console.log(`sharehidden: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
