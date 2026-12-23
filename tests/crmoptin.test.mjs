// ─── R-32 / DF-OWNER-04 · no DealFit path records or claims a marketing consent ──────────────────────────────────────────────────────
// DealFit asks for no marketing choice: not at registration, at sign-in or with a plan purchase. So the only consent value any path may
// carry is false. How Clear Path Capital may email people is in the privacy policy (Section 8), not in this code. This suite proves:
//   · the CRM relay's events carry `marketing_consent: false` (a literal), whatever the outbox row holds; a deletion carries none;
//   · no migration defines a consent / opt-in / marketing / product-update column, table or function;
//   · registration (0016's trigger) and deletion (0022's) record only the five outbox fields;
//   · a plan purchase collects the terms of service only — never Stripe's promotions (marketing) consent — and no billing function
//     records or infers an opt-in;
//   · the client's sign-in sends no metadata, and no client file carries a marketing / product-update opt-in.
// Independent re-check r4 (L9): a NAME can always be spelled differently, so two inventories below do not depend on names — every on/off control
// in the client (checkbox, radio, switch) and every migration with its sha256. A new control, a newly pre-ticked one, or a new or edited
// migration fails here until a person has looked at it, answered "does this set or imply a marketing consent?" and added it to the list.
// Re-check r5 (I23) named other ROUTES to the same end; they are listed too: every drop-down, no hidden field, no pressed-button switch outside
// a11y.js, every server function file, and the exact fields of the Stripe checkout session. Stated limit: a listed function that is edited is
// checked by name only (M10), so a change to one is still the reviewer's to read.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildEvent } from '../supabase/functions/_shared/crm_event.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(join(root, f), 'utf8').replace(/\r\n/g, '\n');
const sqlCode = (t) => t.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n').replace(/--.*$/gm, '');
const jsCode = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.replace(/(^|[^:'"`\\])\/\/.*$/, '$1')).join('\n');
let pass = 0, fail = 0; const fails = [];
const ok = (cond, name) => { if (cond) pass++; else { fail++; fails.push(name); } };
// a name or phrase that could carry a marketing opt-in, in any case and with any separator (the financing model's "opt-in loan" wording is about
// loans: the hyphenated word alone is looked for only where no loan text lives). The inventories below are the real guard; this is the first one.
const OPTIN_ID = new RegExp(['marketing[-_ ]?(consent|opt|pref|ok|allowed|status|e?mails?)', 'e?mail[-_ ]?marketing', 'product[-_ ]?updates?', 'news[-_ ]?letter', 'email[-_ ]?opt[-_ ]?in', 'opt_in', 'optin',
  'opted[-_ ]?in', 'promotions?[-_ ]?consent', 'consent[-_ ]?(wording|text|version|at)\\b', 'consented[-_ ]?at', '(wants|accepts?|allows?)[-_ ]?marketing', '(e-?mail|send|text)\\s+me\\b[^<.]{0,60}\\b(updates?|news|offers?|tips|deals)\\b'].join('|'), 'i');

// ── 1 · the relay's events ──
const U = '0000000a-0000-4000-8000-00000000000a';
const base = { event_type: 'account_verified', user_id: U, email: 'Riley.Opt@Example.test', occurred_at: '2026-12-14T12:00:00Z', idempotency_key: `dealfit:account_verified:${U}` };
const CLAIMS = [{}, { marketing_consent: true }, { product_updates: true }, { marketing_opt_in: true, consented_at: '2026-12-14T12:00:00Z', consent_wording: 'Yes, send me updates' },
  { opt_in: 'yes' }, { plan: 'pro', tier: 'pro', stripe_customer: 'cus_test', subscription_status: 'active' }, { marketing_consent: 'true', newsletter: 1 }];
const KEYS = ['schema', 'event_id', 'occurred_at', 'source', 'classification', 'marketing_consent', 'account'];
for (const [i, extra] of CLAIMS.entries()) {
  const ev = buildEvent({ ...base, ...extra });
  ok(ev.marketing_consent === false && JSON.stringify(Object.keys(ev)) === JSON.stringify(KEYS) && JSON.stringify(Object.keys(ev.account)) === JSON.stringify(['dealfit_user_id', 'email']),
    `M1.${i + 1} a registration event says marketing_consent: false and carries exactly the contract's keys, whatever the row claims (${JSON.stringify(extra)})`);
}
const del = buildEvent({ event_type: 'account_deleted', user_id: U, email: null, occurred_at: '2026-12-14T12:00:00Z', idempotency_key: `dealfit:account_deleted:${U}`, marketing_consent: true, product_updates: true });
ok(!('marketing_consent' in del) && JSON.stringify(Object.keys(del)) === JSON.stringify(['schema', 'event_id', 'occurred_at', 'source', 'classification', 'account']),
  'M2 a deletion event carries no consent field at all');
const ce = jsCode(read('supabase/functions/_shared/crm_event.mjs'));
ok((ce.match(/marketing_consent/g) || []).length === 1 && /\bmarketing_consent: false,/.test(ce), 'M3 crm_event.mjs names marketing_consent once, as the literal false — no path computes it');
ok(!OPTIN_ID.test(jsCode(read('supabase/functions/crm-relay/index.ts'))),
  'M4 the relay function never sets, overrides or reads a consent field (it sends buildEvent\'s body as built)');

// ── 2 · the database ──
const migs = readdirSync(join(root, 'supabase', 'migrations')).filter((f) => f.endsWith('.sql')).sort();
const migHits = migs.filter((f) => OPTIN_ID.test(sqlCode(read(`supabase/migrations/${f}`))));
ok(migs.length >= 17 && migHits.length === 0, `M5 no migration defines a consent / opt-in / marketing / product-update column, table or function (${migHits.join(', ')})`);
const insertCols = (t) => [...sqlCode(t).matchAll(/insert into public\.account_event_outbox \(([^)]*)\)/gi)].map((m) => m[1].replace(/\s+/g, ' ').trim());
ok(JSON.stringify(insertCols(read('supabase/migrations/0016_account_verified_events.sql'))) === JSON.stringify(['event_type, user_id, email, occurred_at, idempotency_key']),
  'M6 registration (0016\'s trigger) records only the five outbox fields — no consent');
ok(JSON.stringify(insertCols(read('supabase/migrations/0022_account_deleted_events.sql'))) === JSON.stringify(['event_type, user_id, email, occurred_at, idempotency_key']),
  'M7 deletion (0022\'s trigger) records only the same five fields');

// r4 L9: the inventory. Adding a migration? Read it for anything that records or defaults a marketing consent, then add its name and sha256 (LF).
// A migration already in this list is never edited (CLAUDE.md: append-only).
const MIGRATIONS = {
  '0001_phase1_entitlements.sql': '9cddd506d37cc613643e95ae159bbb1f160157c129b161ab34d8ca4cb3166056',
  '0002_redeem_function.sql': 'd5b2cc68aef1633826b304587be53024f8e09336de2d2557c6672b1a40aec9b8',
  '0003_phase1b_market_intel_and_user_markets.sql': '67f9ee87b85ea63f4827feb6eaee8d523890d8dcadad8433b2ba6b2f9abbbba4',
  '0004_seed_market_premium.sql': 'ed1d43ed41f885bad1e7df3936621376ec8cb979026596b7654aef4fb33859db',
  '0005_expiring_comp_codes.sql': '64f5bb617e9afee3a13ea03cbfc9535600e322bc0f6adb2ba2d114a45799cd8d',
  '0006_user_pipeline.sql': '4a7f7c4f55336e40752f5e0261287687533b8ca94a65c13361875edace6b64cf',
  '0007_ltr_market_premium.sql': 'cf3e474a76c3556afcf9fb78fcc3b34da6ee78f2c82bb3e47d114c4f789a41be',
  '0008_wave5_entitlement_grants.sql': '7d09663355097aa25257905a6f531c0733b1898d1e40c9e6410d00086d79acef',
  '0009_wave5_stripe_runtime.sql': '984c3f29c185b3ea2ad79264542c6b5e2b14dd2aabc71c98af4f459c8d056c2b',
  '0010_k1_aspire_hardening.sql': 'b279bd8716fe5f8e8d15e497d7a87fb2514eb3773ac1546618438dc288956f7a',
  '0011_k3_webhook_concurrency_hardening.sql': 'f7f603c08a2b97daee95bd2da76ab645db40ef8d90c8d3e546030e81594eea54',
  '0012_k5_freshness_ordering.sql': '11fffccd4002489bb398bd47a56f2f949fea003f1711f3d5ade96bd02ce5f030',
  '0013_k2_generic_comp_expiry.sql': 'ebf69bd484da39b74c36db2467d596a1ab5b34b595070ff2ce030c9cd0d3dcbe',
  '0014_deal_share_links.sql': '8c8dbcf55069e2fe761000ba7a4ed8dd6a77463cad2f6d47fa6c6f9de50cbbe7',
  '0015_friendly_comp_codes.sql': 'bd66a233090af3513fd8731104fe379d02cbf092d81bad82f6adb0a4e549246a',
  '0016_account_verified_events.sql': '6b31d37a919fbc004cb52331ebf1fd2fa069405acbe9a5bf5e25c18e650c66e2',
  // release 3.4.2: 0017, 0018 and 0022 are the only ones after 0016 here. Two billing fixes and the deletion event: none records a consent.
  '0017_stripe_ratchet_terminal_only.sql': '7fba91560cf6d1abbdd85837357f081557fa31016d40897379d09dca49d169b5',
  '0018_campaign_slot_grant_fk.sql': '42f35211ed77da157417ef43df13505df808de1eb93520a6b300b4b53beffe1d',
  '0022_account_deleted_events.sql': '85de0afa670b3da83a03e1905376b2019ac5e766e7809c9660b13e62b1e85d1d',
  // 2026-12-21: 0024 re-creates the read-only share function (get_shared_deal) so a deal marked hidden never returns its address.
  // Reviewed for marketing consent: it reads the saved pipeline and writes nothing, so it records no consent.
  '0024_shared_deal_hidden_guard.sql': '41720f932ab7c1fd56c0450ffda3ed69e61a73ff7807b0eb59df8243e808cd61',
  // 2026-12-22 (unapplied): 0025 adds prepare_account_deletion, which deletes the user's redeem-throttle rows and counts their campaign
  // slots. Reviewed for marketing consent: it adds no column or table and writes nothing else, so it records no consent.
  '0025_account_deletion.sql': '4cb4059c65214539ebf97ccfc667d44a9595ad3403d0115d30e8724bbe88ac35',
  // 2026-12-22: 0026 (a revoked plan stays revoked: apply_stripe_grant skips a revoked row; revoke_grant and restore_grant lock) and 0027 (hidden-address sharing
  // needs Pro in create_deal_share and get_shared_deal). Reviewed for marketing consent: billing and share-link rules only; neither reads or
  // writes an account event, an email preference or a consent, so neither records one.
  '0026_revoke_sticks.sql': '5c2f193afbb4f6ed6dbdd0e973883085c26f2de8a01921b9d8d35c2f022ca6f1',
  // 2026-12-22: 0028 finishes Stripe events for a deleted account (one function over stripe_events and a wider CHECK). Reviewed for
  // marketing consent: it reads auth.users only to see that the account is gone and writes only stripe_events, so it records no consent.
  '0028_deleted_user_events.sql': 'cf922f2fff9018ff372a3ef1651b00139d1421a6d486ae03c3a9b8fe15a8c611',
  '0027_share_hidden_pro.sql': '082b473fefa782ca8e3f51ab85486a3dee6228383cb965b101d9d4e8c82c2858',
  // 2026-12-22: 0029 (DF-OWNER-01, the owner-only Customer Experience Preview: owner_principals, tier_previews, tier_preview_log and
  // current_tier() with one coalesce). Reviewed for marketing consent: it stores owner account ids and the owner's own preview actions only;
  // it reads or writes no account event, email, email preference or consent, so it records none.
  '0029_owner_customer_preview.sql': '0b80df6c96c7ecffb97933c8225efdf1578ca441f24385bea7fe10282c06b024',
};
const filesNow = readdirSync(join(root, 'supabase', 'migrations')).sort();
const shaOf = (f) => createHash('sha256').update(read(`supabase/migrations/${f}`), 'utf8').digest('hex');
const newMigs = filesNow.filter((f) => !(f in MIGRATIONS)), goneMigs = Object.keys(MIGRATIONS).filter((f) => !filesNow.includes(f)), editedMigs = filesNow.filter((f) => f in MIGRATIONS && shaOf(f) !== MIGRATIONS[f]);
ok(newMigs.length + goneMigs.length + editedMigs.length === 0, `M5a the migrations are exactly the reviewed ones — review for marketing consent, then list it (new: ${newMigs.join(', ') || '—'}; missing: ${goneMigs.join(', ') || '—'}; edited: ${editedMigs.join(', ') || '—'})`);

// ── 3 · a plan purchase never collects or infers marketing consent ──
const co = jsCode(read('supabase/functions/checkout/index.ts'));
ok((co.match(/consent_collection/g) || []).length === 1 && /consent_collection: \{ terms_of_service: 'required' \},/.test(co) && !/promotions/.test(co),
  'M8 checkout collects the terms of service only — never Stripe\'s promotions (marketing) consent');
ok([...co.matchAll(/metadata: \{([^}]*)\}/g)].every((m) => m[1].trim() === 'dealfit_user_id: user.id'), 'M9 checkout\'s Stripe metadata carries the DealFit user id only');
// the checkout session's own fields: a new one (custom_fields, custom_text, optional_items …) could ask for, or imply, a marketing consent
const topKeys = (t) => { const keys = []; let depth = 0, fresh = true; for (const m of t.matchAll(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`|[{[(]|[}\])]|,|\.\.\.|[A-Za-z_$][\w$]*/g)) { const x = m[0];
  if (/^[{[(]$/.test(x)) depth++; else if (/^[}\])]$/.test(x)) { if (--depth < 0) break; } else if (x === ',' ) { if (!depth) fresh = true; } else if (!depth && fresh) { keys.push(x.replace(/^['"]|['"]$/g, '')); fresh = false; } } return keys; };
const SESSION = ['mode', 'customer', 'client_reference_id', 'line_items', 'success_url', 'cancel_url', 'subscription_data', 'consent_collection'];
const sess = co.split('checkout.sessions.create({');
ok(sess.length === 2 && JSON.stringify(topKeys(sess[1])) === JSON.stringify(SESSION), `M9a the Stripe checkout session has exactly the reviewed fields — check a new one for a marketing consent, then list it (${sess.length === 2 ? topKeys(sess[1]).join(', ') : 'no single session'})`);
const FUNCTIONS = ['_shared/crm_event.mjs', '_shared/stripe_config.mjs', '_shared/stripe_normalize.mjs', '_shared/stripe_response.mjs', 'checkout/index.ts', 'crm-relay/index.ts',
  // RE-PINNED 2026-12-22: the list gains the undeployed, switched-off delete-account function (two files). Reviewed for marketing consent: it
  // reads the payment mode, the user's Stripe customers, grants and checkout attempts, expires and cancels in Stripe, calls
  // prepare_account_deletion and deletes the auth user. It creates no checkout session, sets no Stripe metadata, sends no CRM event and
  // stores nothing about the person, so it records no consent.
  'delete-account/deletion.mjs', 'delete-account/index.ts', 'portal/index.ts', 'reconcile/index.ts', 'stripe-webhook/index.ts'];
const tree = (d, pre = '') => readdirSync(d).flatMap((n) => statSync(join(d, n)).isDirectory() ? tree(join(d, n), `${pre}${n}/`) : [`${pre}${n}`]);
const fnNow = tree(join(root, 'supabase', 'functions')).sort();
ok(JSON.stringify(fnNow) === JSON.stringify(FUNCTIONS), `M9b the server function files are exactly the reviewed ones — check a new one for a marketing consent, then list it (new: ${fnNow.filter((f) => !FUNCTIONS.includes(f)).join(', ') || '—'}; missing: ${FUNCTIONS.filter((f) => !fnNow.includes(f)).join(', ') || '—'})`);
const BILLING = ['checkout', 'portal', 'reconcile', 'stripe-webhook'];
for (const fn of BILLING) {
  const dir = join(root, 'supabase', 'functions', fn);
  const files = readdirSync(dir).filter((f) => /\.(ts|mjs|js)$/.test(f));
  ok(files.length > 0 && files.every((f) => !OPTIN_ID.test(jsCode(read(`supabase/functions/${fn}/${f}`)))), `M10 the ${fn} function records or infers no marketing opt-in`);
}

// ── 4 · the client ──
const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : /\.(js|mjs)$/.test(n) ? [p] : []; });
const clientFiles = [join(root, 'docs', 'index.html'), join(root, 'docs', 'shared.html'), ...walk(join(root, 'docs', 'src'))];   // the legal pages may describe an opt-in; they cannot take one (M11a)
const clientHits = clientFiles.filter((p) => OPTIN_ID.test(p.endsWith('.html') ? readFileSync(p, 'utf8') : jsCode(readFileSync(p, 'utf8')))).map((p) => p.slice(root.length + 1));
ok(clientHits.length === 0, `M11 no client file carries a marketing / product-update opt-in, flag or checkbox (${clientHits.join(', ')})`);
// r4 L9: the inventory of on/off controls, from every page and script the site serves. Adding one? Check that it neither sets nor implies a marketing
// consent, and is not pre-ticked if it is a consent of any kind, then add its line: file | type | what identifies it | ticked at load.
const CONTROLS = [
  'docs/index.html | checkbox | class=beginner-toggle-input | off', 'docs/index.html | checkbox | class=beginner-toggle-input | off',   // Guide mode, twice
  'docs/index.html | checkbox | id=b-self-manage-toggle | off', 'docs/index.html | checkbox | id=l-self-manage-toggle | off', 'docs/index.html | checkbox | id=rf-brrrr | off',
  'docs/index.html | checkbox | id=self-manage-toggle | off', 'docs/index.html | checkbox | id=self-reno | off',
  'docs/index.html | radio | id=rf-s-flip | on', 'docs/index.html | radio | id=rf-s-hold | off', 'docs/index.html | radio | id=rf-s-str | off',   // Rapid Fire: Fix & Flip, Hold or (3.4.0) Short-Term
  'docs/index.html | radio | id=rf-str-mode-nightly | on', 'docs/index.html | radio | id=rf-str-mode-monthly | off',   // 3.4.0 Rapid Fire Short-Term: how the rent is entered, a nightly rate or a monthly figure
  'docs/index.html | radio | name=f-fin-method value=amount | off', 'docs/index.html | radio | name=f-fin-method value=cash | off', 'docs/index.html | radio | name=f-fin-method value=pct | off',
  'docs/src/js/pipeline.js | checkbox | data-pe=self | computed',           // the saved deal's own self-renovate / self-manage answer
  'docs/src/js/pipeline.js | checkbox | id=ws-own-repairs | computed',      // 3.5.3 wholesaler sheet: "I am paying for the repairs" (a private profit figure; reviewed: not a consent, nothing is sent)
  'docs/src/js/rapidFireView.js | checkbox | id=rf-financed | computed',    // "Model with financing"
];
const served = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? (n === 'vendor' ? [] : served(p)) : /\.(html?|js|mjs)$/.test(n) ? [p] : []; });
const attr = (tag, a) => (tag.match(new RegExp(`\\b${a}\\s*=\\s*\\\\?["']?([^"'\\s>\\\\]+)`, 'i')) || [])[1];
const SELECTS = ['b-ptype', 'b-state', 'f-deal-market', 'f-ptype', 'f-state', 'l-ptype', 'l-state', 'v-ptype', 'v-state'].map((i) => `docs/index.html | id=${i}`)   // state, market and property type
  .concat(['docs/src/js/main.js | id=(computed)', 'docs/src/js/pipeline.js | data-pe=market']);                                                                  // the deal's market, per calculator and in the editor
const found = [], selects = [], odd = []; let typed = 0, other = [];
for (const p of served(join(root, 'docs'))) {
  const f = p.slice(root.length + 1).replace(/\\/g, '/');
  const t = f.endsWith('.js') || f.endsWith('.mjs') ? jsCode(readFileSync(p, 'utf8')) : readFileSync(p, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  // however one is made — markup, el.type = '…', { type: '…' }, setAttribute('type', '…') — but not code that only reads a type (=== or a [type=…] selector)
  typed += (t.match(/(^|[^\[\w])type\s*(?:=(?!=)|:|\\?["']\s*,)\s*\\?["']?(checkbox|radio)\b/gim) || []).length;
  if (/\brole\s*=\s*\\?["']?(switch|checkbox|menuitemcheckbox)/i.test(t)) other.push(f);
  for (const tag of t.match(/<select\b[^>]*>/gi) || []) { const id = attr(tag, 'id'), pe = attr(tag, 'data-pe'); selects.push(`${f} | ${/\bid\s*=/.test(tag) ? `id=${id && /^[\w-]+$/.test(id) ? id : '(computed)'}` : pe ? `data-pe=${pe}` : 'unnamed'}`); }
  if (/(^|[^\[\w])type\s*(?:=(?!=)|:|\\?["']\s*,)\s*\\?["']?hidden\b/im.test(t)) odd.push(`${f}: a hidden field`);
  // a11y.js marks which choice button is active; ownerPreview.js (DF-OWNER-01, read for this list) marks which plan the OWNER is previewing — no consent
  if (/aria-pressed/i.test(t) && !['docs/src/js/a11y.js', 'docs/src/js/ownerPreview.js'].includes(f)) odd.push(`${f}: a pressed-button switch`);
  if (/\[\s*['"`]type['"`]\s*\]\s*=(?!=)/.test(t)) odd.push(`${f}: a type set as ['type']`);
  for (const m of t.matchAll(/\.type\s*=(?!=)\s*([^;,\n]{0,40})/g)) if (!/^['"][a-z-]+['"]\s*$/i.test(m[1])) odd.push(`${f}: a type that is not a plain word (${m[1].trim()})`);
  if (/createElement\(\s*['"`]select/i.test(t)) odd.push(`${f}: a drop-down built in script`);
  for (const tag of t.match(/<input\b[^>]*>/gi) || []) {
    const type = attr(tag, 'type'); if (!/^(checkbox|radio)$/i.test(type || '')) continue;
    const id = attr(tag, 'id'), name = attr(tag, 'name'), pe = attr(tag, 'data-pe');
    const who = id ? `id=${id}` : name ? `name=${name} value=${attr(tag, 'value')}` : pe ? `data-pe=${pe}` : `class=${attr(tag, 'class')}`;
    const ticked = /\?\s*'\s?checked'/.test(tag) ? 'computed' : /\bchecked\b/i.test(tag.replace(/this\.checked/g, '')) ? 'on' : 'off';
    found.push(`${f} | ${type.toLowerCase()} | ${who} | ${ticked}`);
  }
}
const sorted = (a) => [...a].sort(), extra = [...found]; for (const c of CONTROLS) { const i = extra.indexOf(c); if (i >= 0) extra.splice(i, 1); }
ok(JSON.stringify(sorted(found)) === JSON.stringify(sorted(CONTROLS)), `M11a the client's on/off controls are exactly the reviewed ones — check for a marketing consent, then list it (new or changed: ${extra.join('; ') || '—'}; found ${found.length}, listed ${CONTROLS.length})`);
ok(typed === CONTROLS.length && other.length === 0, `M11b no on/off control is built another way — a typed element, setAttribute or role="switch" (${typed} typed, ${CONTROLS.length} listed; ${other.join(', ') || 'no role'})`);
ok(JSON.stringify(sorted(selects)) === JSON.stringify(sorted(SELECTS)), `M11c the client's drop-downs are exactly the reviewed ones — check a new one for a marketing consent, then list it (new: ${selects.filter((x) => !SELECTS.includes(x)).join('; ') || '—'}; found ${selects.length}, listed ${SELECTS.length})`);
ok(odd.length === 0, `M11d no hidden field, pressed-button switch, script-built drop-down or disguised control type (${odd.join('; ') || 'none'})`);
const auth = jsCode(read('docs/src/js/auth.js'));
ok((auth.match(/signInWithOtp\(/g) || []).length === 1 && /options: \{ shouldCreateUser: true \}/.test(auth) && !/\bdata:\s*\{/.test(auth),
  'M12 sign-in sends no metadata (no consent can ride along with registration)');

console.log(`\ncrmoptin: ${pass} passed, ${fail} failed`);
if (fail) { fails.forEach((f) => console.log('  ✗ ' + f)); process.exit(1); }
console.log('R-32 holds ✓ (no DealFit path records or claims a marketing consent)');
