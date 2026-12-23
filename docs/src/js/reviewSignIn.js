// The store-review account's sign-in (2026-12-22). App Store and Google Play reviewers cannot receive the emailed code, so ONE
// dedicated account signs in with a password. Law:
//   · No universal bypass. The password step appears only when the typed address is the review account's, recognised by a
//     SHA-256 of the address, so this public source never names it. Every other address keeps the emailed code, unchanged.
//   · The server decides. This only asks Supabase to check the password; a wrong one signs nobody in. No account but the
//     review account has a password at all.
//   · Nothing in the sign-in functions changes (auth.js and main.js's code flow are untouched): this module adds its own
//     small step under the email field and calls nothing of theirs except the one "after sign-in" step main.js hands it.
export const REVIEW_EMAIL_SHA256 = 'c88aaf886f44bf1bf8bade50f2a73b15c6f45a41a06a9b93c1fcdfe6cd491551';
const norm = (e) => String(e == null ? '' : e).trim().toLowerCase();
export async function sha256Hex(text) {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
// Is this the review account's address? False for anything else, and when hashing is unavailable. `hash` is the review
// address's SHA-256 (the tests pass their own, for an invented address, so the real address is nowhere in this repository).
export async function isReviewEmail(email, hash = (deps && deps.hash) || REVIEW_EMAIL_SHA256) {
  const e = norm(email);
  if (e.length < 6 || e.length > 320 || e.indexOf('@') < 1 || !/^[0-9a-f]{64}$/.test(String(hash))) return false;
  try { return (await sha256Hex(e)) === hash; } catch { return false; }
}

let deps = null, busy = false, seq = 0;
const $ = (id) => { try { return document.getElementById(id); } catch { return null; } };
const say = (msg, ok) => { try { if (deps && typeof deps.say === 'function') deps.say(msg, ok); } catch { /* no page */ } };
// The step is built on first need, right under the email row (no markup in index.html).
function step() {
  let b = $('review-signin');
  if (b) return b;
  const row = $('signin-email-step');
  if (!row || !row.parentNode) return null;
  b = document.createElement('div'); b.id = 'review-signin'; b.className = 'redeem-row review-signin'; b.style.display = 'none';
  const label = document.createElement('label'); label.className = 'sr-only'; label.htmlFor = 'review-password'; label.textContent = 'Password';
  const input = document.createElement('input'); input.type = 'password'; input.id = 'review-password'; input.autocomplete = 'current-password'; input.placeholder = 'Password'; input.maxLength = 128;
  const btn = document.createElement('button'); btn.type = 'button'; btn.id = 'review-signin-btn'; btn.className = 'btn-redeem btn-redeem-fixed'; btn.textContent = 'Sign in';
  btn.addEventListener('click', () => { reviewSignIn(); });
  input.addEventListener('keydown', (ev) => { if (ev && ev.key === 'Enter') reviewSignIn(); });
  b.appendChild(label); b.appendChild(input); b.appendChild(btn);
  row.parentNode.insertBefore(b, row.nextSibling);
  return b;
}
// Shown only while the email field holds the review address; the password is cleared whenever it is hidden.
export async function reviewEmailChanged() {
  const my = ++seq;
  const yes = await isReviewEmail($('signin-email') && $('signin-email').value);
  if (my !== seq) return yes;                       // a later keystroke decides
  const b = yes ? step() : $('review-signin');
  if (b) { b.style.display = yes ? '' : 'none'; if (!yes) { const p = $('review-password'); if (p) p.value = ''; } }
  return yes;
}
export async function reviewSignIn() {
  if (busy) return { status: 'busy' };
  busy = true;                                                                  // before any await: a double tap sends one request
  const btn = $('review-signin-btn');
  try {
    const email = norm($('signin-email') && $('signin-email').value), pw = ($('review-password') && $('review-password').value) || '';
    if (!(await isReviewEmail(email))) {                                        // never for any other address, whatever is on the page
      const b0 = $('review-signin'), p0 = $('review-password');               // (the field can change without a keystroke: autofill, a script)
      if (b0) b0.style.display = 'none'; if (p0) p0.value = '';
      return { status: 'refused' };
    }
    if (!pw) { say('Enter the password.', false); return { status: 'empty' }; }
    if (!deps || !deps.supabase) return { status: 'unavailable' };
    if (btn) btn.disabled = true;
    say('Signing in…', true);
    let res;
    try { res = await deps.supabase.auth.signInWithPassword({ email, password: pw }); }
    catch (e) { res = { error: e }; }
    const p = $('review-password'); if (p) p.value = '';                    // never left in the page, right or wrong
    if (res && !res.error && res.data && res.data.session) {
      const b = $('review-signin'); if (b) b.style.display = 'none';
      say('', true);
      try { if (typeof deps.afterSignIn === 'function') deps.afterSignIn(); } catch (e) { try { console.warn(e); } catch {} }
      return { status: 'signed-in' };
    }
    // Supabase answers a wrong password with a 400; anything else (no answer, a thrown request, a server error) is not the password's fault.
    const wrong = !!(res && res.error && Number(res.error.status) === 400);
    say(wrong ? 'That password didn’t work.' : 'Sign-in didn’t go through. Check your connection and try again.', false);
    return { status: wrong ? 'failed' : 'unreachable' };
  } finally { busy = false; if (btn) btn.disabled = false; }
}
// d: { supabase, say(msg, ok), afterSignIn(), hash? }. Returns false when the page has no sign-in field.
export function initReviewSignIn(d) {
  deps = d || null;
  const e = $('signin-email');
  if (!e || typeof e.addEventListener !== 'function') return false;
  e.addEventListener('input', () => reviewEmailChanged());      // each returns the check's own promise (the page ignores it; the tests wait on it)
  e.addEventListener('change', () => reviewEmailChanged());
  return true;
}
export function _resetReviewSignInForTests() { deps = null; busy = false; seq = 0; }
