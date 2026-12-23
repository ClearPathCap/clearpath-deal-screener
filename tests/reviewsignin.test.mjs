// The store-review account's password sign-in step (docs/src/js/reviewSignIn.js, 2026-12-22).
// Run: node --import ./tests/_hooks/register-stubs.mjs tests/reviewsignin.test.mjs
// Law: the step exists only for the ONE review address (recognised by a SHA-256, never named in this repository); every other
// address keeps the emailed code and the page is not touched for it; the server decides the password; a wrong or right
// password is never left in the page; nothing in the sign-in functions changes.
// The real review address is NOT in this file (independent review round 7, L1): the tests hand the module the hash of an
// invented address. Nothing here waits on a timer for the module's address check (round 7, M1): every step awaits the
// check's own promise.
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (rel) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0; const fails = [];
const ok = (v, label) => { if (v) pass++; else { fail++; fails.push(label); } };

// ── a small stand-in page ────────────────────────────────────────────────────
function mkEl(tag) {
  return { tagName: tag, children: [], style: {}, listeners: {}, value: '', disabled: false, parentNode: null,
    get nextSibling() { const p = this.parentNode; if (!p) return null; const i = p.children.indexOf(this); return p.children[i + 1] || null; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
    insertBefore(c, before) { c.parentNode = this; const i = before ? this.children.indexOf(before) : -1; if (i < 0) this.children.push(c); else this.children.splice(i, 0, c); return c; },
    fire(t, ev) { return Promise.all((this.listeners[t] || []).map(fn => fn(ev || {}))); } };   // resolves when every listener's own work is done
}
function mkPage() {
  const all = [];
  const doc = { createElement: (t) => { const e = mkEl(t); all.push(e); return e; }, getElementById: (id) => all.find(e => e.id === id) || null };
  const sheet = doc.createElement('div'), row = doc.createElement('div'), email = doc.createElement('input'), after = doc.createElement('p'), msg = doc.createElement('div');
  row.id = 'signin-email-step'; email.id = 'signin-email'; after.id = 'signin-hint'; msg.id = 'signin-msg';
  sheet.appendChild(row); row.appendChild(email); sheet.appendChild(after); sheet.appendChild(msg);
  return { doc, sheet, row, email, after, all };
}
const sha = (t) => createHash('sha256').update(t).digest('hex');
const TEST = 'store-reviewer@example.test', TEST_HASH = sha(TEST);   // an invented address; the module is told its hash

const R = await import('../docs/src/js/reviewSignIn.js');
const code = src('docs/src/js/reviewSignIn.js'), codeOnly = code.replace(/^\s*\/\/.*$/gm, '');

// ── §V1 which address ────────────────────────────────────────────────────────
console.log('— §V1 the one address —');
ok(R.REVIEW_EMAIL_SHA256 === 'c88aaf886f44bf1bf8bade50f2a73b15c6f45a41a06a9b93c1fcdfe6cd491551', 'V1 the review address is pinned by its SHA-256 (changing which account is the review account re-pins this line)');
ok(!/@[a-z0-9-]+\.[a-z]{2,}/i.test(codeOnly) && !/atob\(|fromCharCode|decodeURI|unescape\(/.test(codeOnly) && (codeOnly.match(/\.join\(/g) || []).length === 1 && /padStart\(2, '0'\)\)\.join\(''\)/.test(codeOnly),
  'V1 the served module holds no address and assembles none (its one join is the hash\'s hex)');
ok(await R.sha256Hex('abc') === sha('abc') && await R.sha256Hex(TEST) === TEST_HASH, 'V1 the module\'s hash is SHA-256');
ok(await R.isReviewEmail(TEST, TEST_HASH) && await R.isReviewEmail('  ' + TEST.toUpperCase() + ' ', TEST_HASH), 'V1 the review address is recognised, whatever its case or outer spaces');
for (const e of ['', null, undefined, 'a@b.co', 'reviewer@example.test', TEST + 'x', 'x' + TEST, TEST.replace('@', ' @'), TEST.replace('store', 'stоre'), TEST.replace('.test', '.TEST.'), 'x'.repeat(400) + '@a.co', 12345, {}]) {
  ok((await R.isReviewEmail(e, TEST_HASH)) === false, 'V1 not the review address: ' + JSON.stringify(typeof e === 'string' ? e.slice(0, 40) : e));
}
ok((await R.isReviewEmail(TEST)) === false, 'V1 the invented test address is not the real review address (the default hash is the pinned one)');
for (const h of ['', 'abc', null, TEST_HASH.toUpperCase(), TEST_HASH + '0']) ok((await R.isReviewEmail(TEST, h === null ? 'x' : h)) === false, 'V1 a malformed hash recognises nobody: ' + JSON.stringify(String(h).slice(0, 12)));
{ const desc = Object.getOwnPropertyDescriptor(globalThis, 'crypto'); let threw = false, got = true;
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: { subtle: { digest: async () => { throw new Error('no crypto'); } } } });
  try { got = await R.isReviewEmail(TEST, TEST_HASH); } catch { threw = true; }
  Object.defineProperty(globalThis, 'crypto', desc);
  ok(got === false && !threw, 'V1 when hashing is unavailable nobody is the review account, and nothing throws (fail closed)'); }

// ── §V2 the step on the page ─────────────────────────────────────────────────
console.log('— §V2 the step —');
const realDoc = globalThis.document;
const type = async (P, v, ev = 'input') => { P.email.value = v; await P.email.fire(ev); };
try {
  { // an ordinary visitor: the page is never touched
    const P = mkPage(); globalThis.document = P.doc; R._resetReviewSignInForTests();
    const calls = [], says = [];
    ok(R.initReviewSignIn({ hash: TEST_HASH, supabase: { auth: { signInWithPassword: async (a) => { calls.push(a); return { data: { session: {} }, error: null }; } } }, say: (m, o) => says.push([m, o]), afterSignIn: () => calls.push('after') }) === true, 'V2 the step wires itself to the email field');
    const n0 = P.all.length;
    for (const v of ['p', 'person@example.com', 'reviewer@example.test']) await type(P, v);
    ok(P.all.length === n0 && !P.doc.getElementById('review-signin') && P.sheet.children.length === 3, 'V2 for any other address nothing is added to the page (no password field exists)');
    const r = await R.reviewSignIn();
    ok(r.status === 'refused' && calls.length === 0 && says.length === 0, 'V2 the sign-in function itself refuses any other address, before any request or message');
    // the review address: the step appears right under the email row
    await type(P, TEST);
    const b = P.doc.getElementById('review-signin'), pw = P.doc.getElementById('review-password'), btn = P.doc.getElementById('review-signin-btn');
    ok(b && b.style.display === '' && P.sheet.children.indexOf(b) === P.sheet.children.indexOf(P.row) + 1, 'V2 for the review address the step appears directly under the email row');
    ok(pw && pw.type === 'password' && pw.autocomplete === 'current-password' && btn && btn.textContent === 'Sign in' && btn.type === 'button', 'V2 it is one password field and one Sign in button');
    const e0 = await R.reviewSignIn();
    ok(e0.status === 'empty' && calls.length === 0, 'V2 an empty password sends nothing');
    // the address changes by typing: hidden, and a typed password is cleared
    pw.value = 'typed'; await type(P, TEST + 'x');
    ok(b.style.display === 'none' && pw.value === '', 'V2 when the address changes the step hides and the typed password is cleared');
    // back to the review address: one step, not two
    await type(P, TEST, 'change');
    ok(P.all.filter(e => e.id === 'review-signin').length === 1 && b.style.display === '', 'V2 the step is built once and shown again');
    // the field changes WITHOUT an event (autofill, a script): the tap is refused, and the stale step and password go (round 7, L4)
    pw.value = 'typed'; P.email.value = 'someone@else.example';
    const r2 = await R.reviewSignIn();
    ok(r2.status === 'refused' && calls.length === 0 && b.style.display === 'none' && pw.value === '', 'V2 a tap after the address changed silently is refused, sends nothing, hides the step and clears the password');
    // right password
    await type(P, TEST); pw.value = 'right-one';
    const good = await R.reviewSignIn();
    ok(good.status === 'signed-in' && calls.length === 2 && calls[0].email === TEST && calls[0].password === 'right-one' && Object.keys(calls[0]).sort().join() === 'email,password' && calls[1] === 'after',
      'V2 the password goes to Supabase with the review address and nothing else, then main.js\'s after-sign-in step runs');
    ok(pw.value === '' && b.style.display === 'none' && btn.disabled === false, 'V2 after signing in the password is cleared and the step is hidden');
  }
  { // wrong password, no connection, a double tap
    const P = mkPage(); globalThis.document = P.doc; R._resetReviewSignInForTests();
    let mode = 'wrong', inFlight = 0, maxFlight = 0, after = 0; const says = [];
    const gate = () => new Promise(r => setTimeout(r, 0));   // only to keep a request "in flight"; nothing waits on it for the address check
    R.initReviewSignIn({ hash: TEST_HASH, supabase: { auth: { signInWithPassword: async () => { inFlight++; maxFlight = Math.max(maxFlight, inFlight); await gate(); inFlight--;
      if (mode === 'throw') throw new Error('network');
      if (mode === 'nosession') return { data: { session: null }, error: null };
      if (mode === 'server') return { data: null, error: { status: 500, message: 'unexpected' } };
      if (mode === 'offline') return { data: null, error: { status: 0, message: 'Failed to fetch' } };
      return { data: null, error: { status: 400, message: 'Invalid login credentials' } }; } } }, say: (m, o) => says.push([m, o]), afterSignIn: () => after++ });
    await type(P, TEST);
    const pw = P.doc.getElementById('review-password');
    pw.value = 'guess';
    const w = await R.reviewSignIn();
    ok(w.status === 'failed' && pw.value === '' && after === 0 && says[says.length - 1][0] === 'That password didn’t work.' && says[says.length - 1][1] === false, 'V2 a wrong password: not signed in, one plain message, the password is cleared, no after-sign-in step');
    for (mode of ['throw', 'nosession', 'server', 'offline']) {
      pw.value = 'guess';
      const r = await R.reviewSignIn();
      ok(r.status === 'unreachable' && pw.value === '' && after === 0 && /didn’t go through/.test(says[says.length - 1][0]) && !/password/i.test(says[says.length - 1][0]), 'V2 ' + mode + ': not signed in, and it is not called a wrong password (round 7, L3)');
    }
    mode = 'wrong'; pw.value = 'guess';
    const [a, b2] = await Promise.all([R.reviewSignIn(), R.reviewSignIn()]);
    ok([a.status, b2.status].sort().join() === 'busy,failed' && maxFlight === 1, 'V2 a double tap sends one request');
  }
  { // the latest keystroke decides, however slowly an earlier check answers (round 7, L2)
    const desc = Object.getOwnPropertyDescriptor(globalThis, 'crypto'), real = globalThis.crypto; const waits = [];
    Object.defineProperty(globalThis, 'crypto', { configurable: true, value: { subtle: { digest: (alg, data) => new Promise((res) => { waits.push(() => real.subtle.digest(alg, data).then(res)); }) } } });
    try {
      const P = mkPage(); globalThis.document = P.doc; R._resetReviewSignInForTests();
      R.initReviewSignIn({ hash: TEST_HASH, supabase: { auth: { signInWithPassword: async () => ({ data: null, error: { status: 400 } }) } }, say: () => {} });
      P.email.value = TEST; const first = P.email.fire('input');          // check 1: the review address (answers LAST)
      P.email.value = 'other@example.test'; const second = P.email.fire('input');   // check 2: another address (answers first)
      await waits[1](); await second; await waits[0](); await first;
      const b = P.doc.getElementById('review-signin');
      ok(!b || b.style.display === 'none', 'V2 an earlier, slower check for the review address cannot bring the step back after the address changed');
      waits.length = 0;
      P.email.value = 'other@example.test'; const third = P.email.fire('input');
      P.email.value = TEST; const fourth = P.email.fire('input');
      await waits[1](); await fourth; await waits[0](); await third;
      const b3 = P.doc.getElementById('review-signin');
      ok(b3 && b3.style.display === '', 'V2 … and an earlier, slower check for another address cannot hide the step for the review address');
    } finally { Object.defineProperty(globalThis, 'crypto', desc); }
  }
  { // no sign-in field on the page (the shared-deal page, tests): nothing happens
    globalThis.document = { getElementById: () => null, createElement: () => { throw new Error('must not build'); } }; R._resetReviewSignInForTests();
    ok(R.initReviewSignIn({ hash: TEST_HASH }) === false && (await R.reviewEmailChanged()) === false && (await R.reviewSignIn()).status === 'refused', 'V2 on a page without the sign-in field nothing is wired, built or sent');
  }
} finally { globalThis.document = realDoc; R._resetReviewSignInForTests(); }

// ── §V3 the rest of the app ──────────────────────────────────────────────────
console.log('— §V3 the app around it —');
const main = src('docs/src/js/main.js'), html = src('docs/index.html');
const users = readdirSync(join(root, 'docs/src/js')).filter(f => f.endsWith('.js') && f !== 'reviewSignIn.js' && /from '\.\/reviewSignIn\.js'|import\(['"]\.\/reviewSignIn\.js/.test(src('docs/src/js/' + f)));
ok(JSON.stringify(users) === JSON.stringify(['main.js']) && (main.match(/\binitReviewSignIn\(/g) || []).length === 1, 'V3 only main.js loads the module, and starts it once');
ok(!/^import /m.test(code) && !/localStorage|sessionStorage|fetch\(|verifyOtp|signInWithOtp|setCachedTier|location\b|cookie/.test(codeOnly) && (codeOnly.match(/signInWithPassword/g) || []).length === 1,
  'V3 the module imports nothing, stores nothing, sets no plan and makes exactly one kind of request: a password check by Supabase');
ok(!/updateUser|signUp|resetPassword|setSession|\.admin\b|exchangeCode|signInAnonymously/.test(codeOnly) && (codeOnly.match(/\.auth\./g) || []).length === 1,
  'V3 the module can neither create an account nor set or reset a password: its only auth call is the password check (round 7, L2)');
ok((codeOnly.match(/console\.\w+\(/g) || []).join() === 'console.warn(' && /console\.warn\(e\)/.test(codeOnly) && !/console\.\w+\([^)]*(pw|password|email)/i.test(codeOnly) && !/say\([^)]*\bpw\b/.test(codeOnly),
  'V3 the password and the address are never written to the console or to a message (round 7, L2)');
ok(/hash = \(deps && deps\.hash\) \|\| REVIEW_EMAIL_SHA256/.test(code) && !/hash/.test(main.slice(main.indexOf('initReviewSignIn({'), main.indexOf('initReviewSignIn({') + 400)),
  'V3 main.js hands the module no hash: in the app the review address is the pinned one');
ok(!/review-signin|review-password|type="password"/.test(html) && !/signInWithPassword/.test(main + src('docs/src/js/auth.js')), 'V3 index.html has no password field, and neither main.js nor auth.js can sign anyone in with a password');
ok(/afterSignIn: \(\) => \{ refreshSheetAfterSignIn\(\); \},/.test(main) && !/afterSignIn: [^\n]*armResumeAfterSignIn/.test(main), 'V3 after a review sign-in main.js only refreshes the sheet; it arms no resume (commercialc2 S3: only a code sign-in does)');
ok(/No password\. We'll email you a code to sign in\./.test(html), 'V3 the sheet still tells everyone else there is no password');
{ const found = ((code + src('tests/reviewsignin.test.mjs')).match(/[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || []);
  ok(found.length > 0 && found.every(e => sha(e.trim().toLowerCase()) !== R.REVIEW_EMAIL_SHA256), 'V3 no address written in the module or in this test file is the real review address (' + found.length + ' checked against the pinned hash)'); }

console.log(`\nreviewsignin: ${pass} passed, ${fail} failed`);
if (fail) { fails.forEach(f => console.log('  ✗ ' + f)); process.exit(1); }
