// Aspire expiry — VERIFICATION of the live mechanism (owner request 2026-12-14; nothing here changes it).
// Run: node --import ./tests/_hooks/register-stubs.mjs tests/aspireexpiry.test.mjs
// Aspire early-access members hold complimentary Investor until 2027-01-01, then revert to Free unless they buy a plan;
// accounts and saved deals are kept; nothing enrols anyone in a paid plan. This suite pins:
//   §1 the server mechanism as shipped (the forced instant, the copy into the grant, the resolver's expiry test);
//   §2 nothing in any migration or Edge Function turns a comp grant into a Stripe grant, subscription or checkout, and
//      no job or trigger acts on the expiry (owner case 4);
//   §3 how long the app's CACHED tier can outlive the server's answer (real auth.js + tiers.js on the scripted stub).
// Behaviour across the expiry instant is proven on local PostgreSQL (PGlite), not here; see
// supabase/tests/verify_ratchet_terminal_local.sql (ASPIRE EXPIRY block) and the run's scratch write-up.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rd = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0; const fails = [];
const ok = (c, label) => { if (c) pass++; else { fail++; fails.push(label); } };
const strip = (sql) => sql.split('\n').map(l => l.replace(/--.*$/, '')).join('\n');

// Every function definition in every migration, last definition wins (as the database ends up).
const MIGS = readdirSync(join(root, 'supabase/migrations')).filter(f => /^\d{4}_.*\.sql$/.test(f)).sort();
const defs = new Map();   // name → { file, body }
const allDefs = [];
for (const f of MIGS) {
  const s = strip(rd('supabase/migrations/' + f));
  const re = /create\s+(?:or\s+replace\s+)?function\s+public\.(\w+)\s*\(([\s\S]*?)\bas\s+\$(\w*)\$([\s\S]*?)\$\3\$/gi;
  let m; while ((m = re.exec(s))) { const d = { name: m[1], file: f, body: m[4] }; defs.set(m[1], d); allDefs.push(d); }
}

// ── §1 the mechanism as shipped ────────────────────────────────────────────────────────────────────────────────────
console.log('— §1 mechanism —');
const issue = defs.get('issue_comp_code'), redeem = defs.get('redeem_comp_code'), eff = defs.get('effective_tier_for'), cur = defs.get('current_tier');
ok(issue && issue.file === '0015_friendly_comp_codes.sql' && /if p_pool = 'aspire' then\s+[^;]*v_expires := timestamptz '2027-01-01T10:00:00Z';/.test(issue.body)
   && /when 'aspire' then 'investor'/.test(issue.body),
  'X1 the live issue_comp_code (' + (issue && issue.file) + ') forces every Aspire code it mints to Investor until 2027-01-01T10:00:00Z, whatever the caller passes (codes minted before 0010 keep their own end; review R1, R-3)');
ok(redeem && redeem.file === '0015_friendly_comp_codes.sql'
   && /insert into public\.entitlement_grants\s+\(user_id, tier, source, purpose, status, current_period_end, comp_code_hash\)\s+values \(v_user, v_code\.tier, 'comp',[\s\S]*?'active', v_code\.expires_at, v_hash\)/.test(redeem.body)
   && /and \(c\.expires_at is null or now\(\) < c\.expires_at\)/.test(redeem.body),
  'X2 the live redeem_comp_code copies the code\'s expiry into the grant\'s current_period_end, and refuses a code past its expiry');
ok(eff && eff.file === '0008_wave5_entitlement_grants.sql'
   && /\(g\.source = 'comp' and g\.status = 'active'\s+and \(g\.current_period_end is null or g\.current_period_end > now\(\)\)\)/.test(eff.body)
   // RE-PINNED 2026-12-22 (DF-OWNER-01, migration 0029): current_tier() is re-created there, contract-preserving. For every caller
   // without a live OWNER preview it is still exactly effective_tier_for(auth.uid()); a preview can exist only for an account in
   // owner_principals (no API role can write that table), so no customer's comp expiry is read any differently.
   && cur && cur.file === '0029_owner_customer_preview.sql' && /select coalesce\(public\.owner_preview_tier_for\(auth\.uid\(\)\),\s+public\.effective_tier_for\(auth\.uid\(\)\)\);/.test(cur.body)
   && /join public\.owner_principals o on o\.user_id = p\.user_id/.test((defs.get('owner_preview_tier_for') || {}).body || '')
   && /revoke all on table public\.owner_principals from public, anon, authenticated, service_role;/.test(rd('supabase/migrations/0029_owner_customer_preview.sql')),
  'X3 the live resolver (0008, not redefined since) counts a comp grant only while current_period_end IS NULL or > now(), at every call; current_tier() is that resolver for the caller (0029: unless the caller is an owner principal with a live preview)');
ok(/bool_or\(g\.tier = 'pro'\)/.test(eff.body) && /'starter'\)/.test(eff.body), 'X4 the tier is the best valid grant of any source, and Free (starter) when none is valid');

// ── §2 nothing paid comes from a comp grant; nothing acts on the expiry (owner case 4) ─────────────────────────────
console.log('— §2 no paid enrollment, no expiry job —');
const inserts = [];
for (const f of MIGS) {
  const s = strip(rd('supabase/migrations/' + f));
  const re = /insert\s+into\s+public\.entitlement_grants\b[\s\S]*?;/gi;
  let m; while ((m = re.exec(s))) {
    const owner = allDefs.find(d => d.file === f && d.body.includes(m[0])) || null;
    inserts.push({ file: f, fn: owner ? owner.name : '(top level)', stripe: /'stripe'/.test(m[0]), comp: /'comp'/.test(m[0]) });
  }
}
ok(inserts.length > 0 && inserts.filter(i => i.stripe).every(i => i.fn === 'apply_stripe_grant') && inserts.filter(i => !i.stripe).every(i => i.comp),
  'X5 in every migration, the only statements that create a Stripe grant are inside apply_stripe_grant; every other grant insert creates a comp grant (' + inserts.map(i => i.file.slice(0, 4) + ':' + i.fn + ':' + (i.stripe ? 'stripe' : 'comp')).join(', ') + ')');
const compTouching = [...defs.values()].filter(d => /comp_codes_v2|redemptions_v2|campaign_slots|comp_code_hash|source = 'comp'|'comp'/.test(d.body));
const stripeWrite = /insert\s+into\s+public\.(stripe_customers|stripe_events|checkout_attempts)|update\s+public\.(stripe_customers|stripe_events|checkout_attempts)|apply_stripe_grant|begin_checkout_attempt|upsert_stripe_customer/;
ok(compTouching.length >= 5 && compTouching.every(d => !stripeWrite.test(d.body)),
  'X6 no live function that reads or writes comp data writes a Stripe customer, event or checkout attempt, or calls a Stripe-side function (' + compTouching.map(d => d.name).join(', ') + ')');
ok(!MIGS.some(f => /\bcron\.schedule\b|pg_cron|create\s+extension[^;]*pg_cron/i.test(strip(rd('supabase/migrations/' + f))))
   && !MIGS.some(f => /create\s+(?:or\s+replace\s+)?trigger\b[^;]*\bon\s+public\.(entitlement_grants|comp_codes_v2|user_pipeline|user_markets)\b/i.test(strip(rd('supabase/migrations/' + f)))),
  'X7 no migration schedules a job or puts a trigger on grants, comp codes, saved deals or markets: expiry is a read-time check only');
const fnFiles = [];
const walk = (d) => { for (const e of readdirSync(join(root, d), { withFileTypes: true })) { const p = d + '/' + e.name; if (e.isDirectory()) walk(p); else if (/\.(ts|mjs|js)$/.test(e.name)) fnFiles.push(p); } };
walk('supabase/functions');
const fnSrc = fnFiles.map(p => [p, rd(p)]);
ok(fnSrc.length > 0 && fnSrc.every(([, s]) => !/comp_codes_v2|redemptions_v2|campaign_slots|redeem_comp_code|issue_comp_code|comp_code_hash|'comp'/.test(s)),
  'X8 no Edge Function reads or writes comp codes, comp redemptions or comp grants (' + fnSrc.length + ' files)');
const co = rd('supabase/functions/checkout/index.ts');
// RE-PINNED 2026-12-15 (DF-RENEWAL-GAP): one more read of the caller's own Stripe grants — was this subscription revoked?
ok((co.match(/from\('entitlement_grants'\)/g) || []).length === 2 && /from\('entitlement_grants'\)\s*\.select\('id'\)\s*\.eq\('user_id', user\.id\)\.eq\('source', 'stripe'\)/.test(co)
  && /from\('entitlement_grants'\)\.select\('id'\)\.eq\('source', 'stripe'\)\s*\.eq\('user_id', user\.id\)\.eq\('stripe_subscription_id', sub\.id\)\.eq\('status', 'revoked'\)\.limit\(1\);/.test(co),
  'X9 checkout reads grants only to refuse a second subscription, and only Stripe grants');
const mainJs = rd('docs/src/js/main.js'), html = rd('docs/index.html');
const calls = [...mainJs.matchAll(/\bstartCheckout\(/g)].length;
ok(calls === 2 && /async function startCheckout\(tierName\)/.test(mainJs) && /function continuePlanCheckout\(\)[\s\S]{0,400}startCheckout\(p\.tier\)/.test(mainJs)
   && (mainJs.match(/\bcontinuePlanCheckout\(/g) || []).length === 1
   && (html.match(/onclick="startCheckout\('(investor|pro)'\)"/g) || []).length === 2 && (html.match(/onclick="continuePlanCheckout\(\)"/g) || []).length === 1,
  'X10 the app starts a checkout only from the two Subscribe buttons or the remembered plan\'s own button (a tap each time); nothing starts one when a comp grant expires');

// ── §3 the app's cached tier (real auth.js + tiers.js, scripted stub) ──────────────────────────────────────────────
console.log('— §3 cached tier —');
globalThis.location = { search: '', href: 'https://dealfit.example/' };
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const auth = await import('../docs/src/js/auth.js');
const tiers = await import('../docs/src/js/tiers.js');
const session = { user: { id: 'u-aspire', email: 'aspire@example.com' } };
let serverTier = 'investor';
globalThis.__stubSupabase = { session, rpc: { current_tier: () => ({ data: serverTier, error: null }) } };
await auth.initAuthAndEntitlement();
ok(tiers.getActiveTier() === 'investor' && auth.entitlementStatus() === 'verified', 'X11 before the expiry the server says investor and the app shows Investor');
serverTier = 'starter';   // the expiry instant has passed on the server
ok(tiers.getActiveTier() === 'investor', 'X12 the app itself has no clock check: until its next plan check it keeps showing the cached Investor');
await globalThis.__stubAuthCallback('TOKEN_REFRESHED', session);
ok(tiers.getActiveTier() === 'starter', 'X13 the next plan check — here the SDK\'s routine token refresh — shows Free');
store.set('tier', 'investor'); serverTier = 'starter';
let release; const hanging = new Promise(r => { release = r; });
globalThis.__stubSupabase = { session, rpc: { current_tier: () => hanging.then(() => ({ data: 'starter', error: null })) } };
auth.setEntitlementTimeout(60);
const boot = auth.initAuthAndEntitlement();
await new Promise(r => setTimeout(r, 0));
const during = tiers.getActiveTier();
await boot;
ok(during === 'investor' && tiers.getActiveTier() === 'starter' && auth.entitlementStatus() === 'unverified',
  'X14 on a reload the cached Investor shows only while the first plan check is in flight, and never past its time limit: then Free (fail closed) even if the server never answers');
release(); await new Promise(r => setTimeout(r, 0));
store.set('tier', 'pro');
globalThis.__stubSupabase = { session, rpc: { current_tier: { data: null, error: { message: 'down' } } } };
auth.setEntitlementTimeout(8000);
await auth.initAuthAndEntitlement();
ok(tiers.getActiveTier() === 'starter', 'X15 a failed plan check (offline, server error) shows Free: a cached plan is never honoured without the server');
ok(/let ENTITLEMENT_TIMEOUT_MS = 8000;/.test(rd('docs/src/js/auth.js')), 'X16 the boot window is bounded by ENTITLEMENT_TIMEOUT_MS = 8000 ms');
const sdk = rd('docs/vendor/supabase-js-2.112.3.js'), client = rd('docs/src/js/supabaseClient.js');
ok(/autoRefreshToken: true/.test(client) && /[,; ]G=30\*1e3,/.test(sdk) && /,Ie=3,/.test(sdk) && /n<=Ie&&await this\._callRefreshToken\(s\.refresh_token\)/.test(sdk),
  'X17 the vendored SDK refreshes the session automatically, checking every 30 s and refreshing within 3 ticks (90 s) of the access token\'s expiry; each refresh is a plan check (TOKEN_REFRESHED)');

console.log(`\naspireexpiry: ${pass} passed, ${fail} failed`);
if (fail) { fails.forEach(f => console.log('  ✗ ' + f)); process.exit(1); }
console.log('The Aspire expiry is a read-time server check; nothing paid is created from a comp grant ✓');
