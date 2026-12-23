// DF-SIGNIN-NOTICE (Aaron, 2026-12-15) · the notice about email from Clear Path Capital, where an account is created.
// Run: node tests/signinnotice.test.mjs
// PUBLISH ONLY WITH, OR AFTER, THE PRIVACY TEXT THAT COVERS IT. This suite fails if the notice disappears, changes its words,
// stops being seen before a code is asked for, or loses a working link. It is a notice: no checkbox, nothing stored.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rd = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0; const fails = [];
const ok = (c, label) => { if (c) pass++; else fails.push(label); };

const html = rd('docs/index.html').replace(/<!--[\s\S]*?-->/g, ''), css = rd('docs/src/css/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
const row = html.slice(html.indexOf('id="signin-row"'), html.indexOf('id="account-row"'));
const notice = row.match(/<p id="signin-notice" class="signin-notice">([\s\S]*?)<\/p>/)?.[1] ?? '';
const at = (s) => row.indexOf(s);

ok(notice.replace(/<[^>]+>/g, '') === 'Clear Path Capital operates DealFit and may email you about its financing and other services. You can unsubscribe anytime. See our Terms and Privacy Policy.',
  'N1 the notice is there, word for word');
ok(html.split('id="signin-notice"').length === 2 && at('id="signin-email"') > 0 && at('id="signin-notice"') > at('id="signin-email"') && at('id="signin-notice"') < at('id="signin-code-step"'),
  'N2 it is under the email field, before the code step, once');
const links = [...notice.matchAll(/<a href="([^"]+)" target="_blank" rel="noopener noreferrer">([^<]+)<\/a>/g)].map(m => m.slice(1));
ok(JSON.stringify(links) === JSON.stringify([['terms.html', 'Terms'], ['privacy.html', 'Privacy Policy']]) && (notice.match(/<a\b/g) || []).length === 2,
  'N3 both links, each in its own tab, so a typed email and the sheet stay');
for (const [file, , title] of [['terms.html', '', /Terms of Service/], ['privacy.html', '', /Privacy Policy/]])
  ok(existsSync(join(root, 'docs', file)) && title.test(rd('docs/' + file).match(/<title>([^<]*)<\/title>/)?.[1] ?? ''), `N4 docs/${file} is there and is that page`);
ok(/<input type="email" id="signin-email"[^>]* aria-describedby="signin-hint signin-notice"/.test(row), 'N5 a screen reader reads it with the email field, so also to someone who sends with Enter');
ok(/\.modal \.signin-notice\{font-size:\.875rem;color:var\(--text-2\);line-height:var\(--lh-body\);/.test(css) && /\.signin-notice a\{color:var\(--accent\);text-decoration:underline\}/.test(css),
  'N6 body-size text that follows the reader\'s own text size; the links look like links');
const rules = css.split('}').filter(r => /signin-notice/.test(r)).map(r => r.slice(r.lastIndexOf('\n') + 1));
ok(rules.length === 3 && rules.filter(r => /display|visibility|opacity|height|clip|position|overflow/.test(r.replace('line-height', ''))).join() === '.signin-focus #signin-notice{display:none!important',
  'N7 nothing hides it, except the code-only view after a code was asked for');
const js = readdirSync(join(root, 'docs/src/js')).filter(f => f.endsWith('.js')).map(f => [f, rd('docs/src/js/' + f)]);
ok(!js.some(([, t]) => /signin-notice/.test(t)), 'N8 no script touches it: nothing to switch off, nothing stored');
ok(!/type="(checkbox|radio)"/.test(row), 'N9 no checkbox');
// A code request that says shouldCreateUser: false reaches existing accounts only (account deletion's does); any other can create one.
const creators = [...js, ...readdirSync(join(root, 'docs'), { recursive: true }).map(String).filter(f => f.endsWith('.html')).map(f => [f, rd('docs/' + f)])]
  // RE-PINNED 2026-12-23: the deletion code's request also names the deletion page as its redirect (accountDeletion.js DELETION_EMAIL_REDIRECT), so its
  // email gets its own subject. It still says shouldCreateUser: false, so it still reaches existing accounts only.
  .map(([f, t]) => [f, t.replace(/\bsignInWithOtp\(\{ email, options: \{ shouldCreateUser: false, emailRedirectTo: DELETION_EMAIL_REDIRECT \} \}\)/g, '')])
  // RE-PINNED 2026-12-22 (the store-review account): reviewSignIn.js checks a PASSWORD with signInWithPassword({ email, password: pw }).
  // That call signs in an account that already has a password and can never create one, so it is not a place an account is created.
  // Exactly that one call, in that one file, is set aside; any other sign-in call anywhere still fails N10.
  .map(([f, t]) => [f, f === 'reviewSignIn.js' ? t.replace(/\bsignInWithPassword\(\{ email, password: pw \}\)/, '') : t])
  .flatMap(([f, t]) => (t.match(/\b(signInWithOtp|signUp|signInWith[A-Z]\w*|signInAnonymously)\(/g) || []).map(c => `${f} ${c})`));
ok(creators.join() === 'auth.js signInWithOtp()' && (html.match(/type="email"/g) || []).length === 1,
  'N10 this is the only place an account can be created (' + creators.join(', ') + '); a new one needs the notice too');

if (fails.length) console.log('FAILED:\n  ✗ ' + fails.join('\n  ✗ '));
console.log(`signinnotice: ${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
