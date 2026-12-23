// accountDeletion.js — in-app account deletion (NATIVE_READINESS §9.1). SWITCHED ON 2026-12-22; imported only by accountDeletionView.js, its sheet.
// History of the switch: built off (below); every prerequisite it lists is live (migrations 0018, 0025, 0028; the delete-account function; the
// privacy text in this same release; Clear Path Capital's receiver). The server has its own switch too: the function's secret.
//
// Native-on-330 (2026-12-14), unapplied local code. The activation sequence (NATIVE_READINESS §9.4) wires it into the
// Account sheet (a sign-in-owner change to index.html / main.js) only after migrations 0018 and 0025, the delete-account Edge
// Function, its ACCOUNT_DELETION_ENABLED secret and the privacy text are live, and then flips the switch below.
// While ACCOUNT_DELETION_ENABLED is false every action refuses before any request.
//
// The flow: confirm sheet → a FRESH email code (the existing passwordless sign-in: signInWithOtp, never creating a
// user) → verifyOtp gives a new session whose token proves the code → delete-account (server: Stripe first, then the
// user) → local sign-out (the Keychain / Keystore session in the app, localStorage on the web) → the caller's own
// sign-out path (main.js doSignOut: market slots, pending plan, reload).
export const ACCOUNT_DELETION_ENABLED = true;   // ON since the switch-on release (owner: "switch deletion on when its appropriate", 2026-12-22)
export const DELETE_FUNCTION = 'delete-account';
// The deletion code's email names the public deletion page as its redirect. Nothing ever redirects there (the email carries a code, not a
// link): the address only tells the email template that this code is for DELETING the account, so the email gets its own subject and
// wording instead of "Your DealFit sign-in code" (owner, 2026-12-23, after grabbing the sign-in code by mistake in the live test).
export const DELETION_EMAIL_REDIRECT = 'https://dealfit.clearpathcapfunding.com/delete-account.html';

// "aaron@example.com" → "a•••@example.com" (only the first character of the name is shown).
export function maskEmail(email) {
  const s = String(email || '').trim();
  const at = s.lastIndexOf('@');
  if (at < 1) return '';
  return s[0] + '•••' + s.slice(at);
}

// Draft copy (counsel to review before publication; plain words, no legal conclusions).
//   plan: 'investor' | 'pro' | null — a Stripe (web) plan, which deletion cancels now;
//   storePlan: 'app_store' | 'google_play' | null — a store subscription, which deletion does NOT cancel;
//   crmRelayActive: true only if the CPC CRM relay (N1125, migration 0022) is live, so the "record without your email"
//   sentence is true.
export function deletionCopy({ email, plan = null, storePlan = null, crmRelayActive = false } = {}) {
  const planName = plan === 'pro' ? 'Pro' : plan === 'investor' ? 'Investor' : '';
  const store = storePlan === 'app_store'
    ? { name: 'the App Store', where: 'Settings → your name → Subscriptions' }
    : storePlan === 'google_play'
      ? { name: 'Google Play', where: 'Google Play → Payments & subscriptions' }
      : null;
  const keep = ['What we keep: payment records our payment processor must keep for tax and accounting.'];
  // Owner ruling 2026-12-22 (late night): NO form of the email is kept after a deletion, not even a fingerprint. Someone who later
  // requests funding or meets Clear Path Capital another way is an ordinary new contact.
  if (crmRelayActive) keep.push('A record that this account was deleted, with no name or email address. Clear Path Capital removes the contact details it received from DealFit.');
  keep.push('A funding request you already sent to Clear Path Capital stays part of their records; ask them to delete it.');
  return {
    title: 'Delete your DealFit account?',
    intro: 'This permanently deletes your account and everything saved to it: your saved deals and notes, your market choices, '
      + 'and your share links (people you shared a deal with won’t be able to open it). This can’t be undone.',
    // Owner ruling (Aaron, 2026-12-22): no refund on deletion; a member who only cancels keeps access through the period they paid for.
    // Review round 3, B4: true for a paid plan and for a complimentary one (the app cannot tell which), and it keeps the refunds the law requires.
    plan: planName ? 'Your ' + planName + ' plan ends now. If you pay for it, you won’t be charged again, and no refund is given for the time left except where the law requires one. '
      + 'To keep a paid plan through the end of the period you paid for, cancel it instead of deleting your account.' : '',
    store: store ? 'Deleting your account doesn’t cancel a subscription bought through ' + store.name + '. Cancel it in ' + store.where + ' first.' : '',
    keep: keep.join(' '),
    code: 'To confirm, we’ll email a code to ' + maskEmail(email) + '.',
    sendCode: 'Send code',
    cancel: 'Cancel',
    confirm: 'Delete account permanently',
    done: 'Your account was deleted.',
  };
}

// Every failure message says only what is known to have happened (review R1 F3): the server answers with the stage
// it stopped at and whether billing had already changed; with no answer at all, nothing is claimed either way.
export const DELETION_NOTES = Object.freeze({ resent: 'We sent a new code. Use the newest email.' });
export const DELETION_ERRORS = Object.freeze({
  disabled: 'Account deletion isn\u2019t available yet. Nothing was changed.',
  // Review round 3, B2: after a deletion whose answer was lost, no code can be sent (the account is gone); say so.
  send: 'We couldn\u2019t send a code. If you already deleted this account, it is gone and there is nothing more to do. Otherwise check your connection and try again.',
  code: 'That code didn\u2019t work. Use the newest \u201cDealFit account deletion code\u201d email, or send a new code.',
  sendWait: 'A code was just sent. Wait a minute before sending another, and use the newest email.',
  mismatch: 'That code is for a different account. Nothing was deleted.',
  freshCode: 'That code is no longer valid for deleting your account. Send a new code and try again. Nothing was changed.',
  // Review round 3, B2: this answer also arrives when the account is already gone, so it claims nothing about the account.
  refused: 'This request didn\u2019t change anything. If you already deleted this account, it is gone. Otherwise try again.',
  unchanged: 'Your account wasn\u2019t deleted. Your plan and saved deals weren\u2019t changed. Try again in a few minutes.',
  needsSupport: 'Your billing needs a check by our team before this account can be deleted, so it wasn\u2019t deleted '
    + 'and nothing was changed. Please contact support@clearpathcapfunding.com.',
  checkoutInProgress: 'A checkout was started on your account in the last few minutes, so your account wasn\u2019t deleted '
    + 'and nothing was changed. Close any DealFit checkout page and try again in 10 minutes.',
  planCancelled: 'Your plan was cancelled, but your account wasn\u2019t deleted. Try again.',
  checkoutClosed: 'An unfinished checkout was closed, but your account wasn\u2019t deleted. Your plan wasn\u2019t changed. Try again.',
  billingUnsure: 'Your account wasn\u2019t deleted. We couldn\u2019t confirm whether your plan was cancelled. Trying again is safe.',
  planCancelledDeleteUnsure: 'Your plan was cancelled. We couldn\u2019t confirm whether your account was deleted. Check your connection, then try again.',
  unconfirmed: 'We couldn\u2019t confirm whether your account was deleted. Check your connection, then try again.',
  busy: 'Still working on it.',
});

// The message for a delete-account answer that is not { ok: true }. `body` is the parsed answer, or null when no
// answer arrived (a dropped connection, a timeout): the server may then have done anything, so nothing is claimed.
// A provider call that errors may still have taken effect (its answer lost), so:
//   • before any billing change (mode, key of the other mode, lookup, mismatch, unmatched, too many, a checkout in progress): nothing
//     changed — certain; the support message does not assume a plan exists (review R2 N5);
//   • a Stripe change failed (billing_cancel): the account was not deleted (that step never ran), the plan is unknown;
//   • prepare failed: the account was not deleted; the plan is as the counts say (those changes were confirmed);
//   • the user delete failed: whether the account still exists is unknown.
export function deletionFailureMessage(body) {
  if (!body || typeof body !== 'object') return DELETION_ERRORS.unconfirmed;
  if (body.stage) {
    const plan = Number(body.subscriptions_cancelled) > 0, checkout = Number(body.checkouts_expired) > 0;
    switch (body.stage) {
      case 'billing_mode': case 'billing_lookup': return DELETION_ERRORS.unchanged;
      case 'billing_mode_mismatch': case 'billing_unmatched': case 'billing_too_many': case 'billing_key_mode': return DELETION_ERRORS.needsSupport;
      case 'checkout_in_progress': return DELETION_ERRORS.checkoutInProgress;
      case 'billing_cancel': return DELETION_ERRORS.billingUnsure;
      case 'prepare': return plan ? DELETION_ERRORS.planCancelled : checkout ? DELETION_ERRORS.checkoutClosed : DELETION_ERRORS.unchanged;
      case 'delete': return plan ? DELETION_ERRORS.planCancelledDeleteUnsure : DELETION_ERRORS.unconfirmed;
      default: return DELETION_ERRORS.unconfirmed;
    }
  }
  if (body.error === 'not_enabled') return DELETION_ERRORS.disabled;
  if (body.error === 'fresh_code_required') return DELETION_ERRORS.freshCode;
  if (['sign_in_required', 'token_mismatch', 'confirm_required', 'method'].includes(body.error)) return DELETION_ERRORS.refused;
  return DELETION_ERRORS.unconfirmed;
}

// A small controller with no DOM: the Account sheet renders `state` and `message`.
//   deps.supabase: the app's client (supabaseClient.js); email / userId: the signed-in account;
//   deps.afterDeleted(): the app's own sign-out path, run after the local session is cleared.
//   enabled: defaults to ACCOUNT_DELETION_ENABLED (tests pass true).
export function createDeletionFlow({ supabase, email, userId, afterDeleted, enabled = ACCOUNT_DELETION_ENABLED } = {}) {
  const flow = { state: 'confirm', message: '' };
  let busy = false;
  const guard = async (fn) => {
    if (!enabled) { flow.state = 'error'; flow.message = DELETION_ERRORS.disabled; return flow; }
    if (busy) { flow.message = DELETION_ERRORS.busy; return flow; }
    busy = true;
    try { return await fn(); } finally { busy = false; }
  };
  flow.sendCode = () => guard(async () => {
    let error = null;
    const again = flow.state === 'code';   // a new code asked for from the code step
    try { ({ error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: DELETION_EMAIL_REDIRECT } })); } catch (e) { error = e; }
    // The auth server sends one code a minute per address: a second request inside that minute is not a failure to explain as one.
    if (error) { flow.message = (again && Number(error.status) === 429) ? DELETION_ERRORS.sendWait : DELETION_ERRORS.send; return flow; }
    flow.state = 'code'; flow.message = again ? DELETION_NOTES.resent : '';
    return flow;
  });
  flow.submit = (code) => guard(async () => {
    const token = String(code || '').replace(/\s+/g, '');
    if (flow.state !== 'code' || !token) { flow.message = DELETION_ERRORS.code; return flow; }
    let verified = null, error = null;
    try { ({ data: verified, error } = await supabase.auth.verifyOtp({ email, token, type: 'email' })); } catch (e) { error = e; }
    if (error || !verified || !verified.user) { flow.message = DELETION_ERRORS.code; return flow; }
    if (verified.user.id !== userId) { flow.state = 'error'; flow.message = DELETION_ERRORS.mismatch; return flow; }
    flow.state = 'deleting'; flow.message = '';
    let body = null, failed = false;
    try {
      const r = await supabase.functions.invoke(DELETE_FUNCTION, { body: { confirm: 'DELETE' } });
      body = r.data;
      if (r.error) {
        failed = true;
        try { if (r.error.context && typeof r.error.context.json === 'function') body = await r.error.context.json(); } catch { /* no body */ }
      }
    } catch { failed = true; }
    if (failed || !body || body.ok !== true) {
      flow.state = 'error';
      flow.message = deletionFailureMessage(body && typeof body === 'object' ? body : null);
      return flow;
    }
    try { await supabase.auth.signOut({ scope: 'local' }); } catch { /* the account is gone; the session is removed locally regardless */ }
    flow.state = 'done'; flow.message = deletionCopy({ email }).done;
    if (typeof afterDeleted === 'function') { try { await afterDeleted(); } catch { /* the app reloads */ } }
    return flow;
  });
  flow.cancel = () => { if (!busy) { flow.state = 'confirm'; flow.message = ''; } return flow; };
  return flow;
}
