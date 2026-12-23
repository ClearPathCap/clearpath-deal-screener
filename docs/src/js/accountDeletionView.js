// accountDeletionView.js — the Account sheet's "Delete account" entry and its confirmation sheet (the DOM side of
// accountDeletion.js). Nothing here runs while ACCOUNT_DELETION_ENABLED is false: the entry stays hidden, the sheet
// cannot open, and a "?delete=1" link does nothing.
//
// The flow is accountDeletion.js's: confirm → a fresh email code → delete on the server → local sign-out → the app's own
// sign-out path. This file only shows what that flow says; it decides nothing.
//
// One request at a time, and its answer is always read (independent review 2026-12-22, finding B1): from the tap on
// "Send code" or "Delete account permanently" until the server has answered, the sheet says it is working, every control
// in it is disabled, Cancel does nothing, and the sheet is marked required, so a backdrop tap, Back and Escape leave it
// open (the app's own rule for a required sheet). A second request cannot start beside the first.
import { ACCOUNT_DELETION_ENABLED, createDeletionFlow, deletionCopy } from './accountDeletion.js';

const SHEET = 'modal-delete-account';
const ACCOUNT_SHEET = 'modal-upgrade';   // the sheet the "Delete account" entry sits in
const INTENT_KEY = 'dealfit.deleteIntent';   // set by "?delete=1" (the web deletion page's link) until the sheet opens once
let deps = null, flow = null, working = null;   // working: null | 'sending' | 'deleting'
const $ = (id) => document.getElementById(id);
const show = (id, on) => { const el = $(id); if (el) el.hidden = !on; };
const text = (id, t) => { const el = $(id); if (el) { el.textContent = t || ''; el.hidden = !t; } };

// What the sheet shows for a flow state. Pure, so the tests read it without a browser.
//   work: null, 'sending' (a code is being sent) or 'deleting' (from the tap on Delete until the server answered).
export function deletionSheetView(state, message, work = null) {
  const busy = !!work || state === 'deleting';
  return {
    confirm: state === 'confirm',
    code: state === 'code' || state === 'deleting',
    busy,
    done: state === 'done',
    closeOnly: !busy && (state === 'done' || state === 'error'),
    message: work === 'sending' ? 'Sending your code…' : busy ? 'Deleting your account…' : (message || ''),
  };
}

function setRequired(on) {
  const m = $(SHEET); if (!m || !m.dataset) return;
  if (on) m.dataset.required = 'true'; else delete m.dataset.required;
}

function render() {
  if (!deps || !flow) return;
  const c = deletionCopy({ email: deps.email(), plan: deps.paidPlan(), crmRelayActive: true });
  text('del-title', c.title); text('del-intro', c.intro); text('del-plan', c.plan); text('del-keep', c.keep); text('del-code-note', c.code);
  const v = deletionSheetView(flow.state, flow.message, working);
  show('del-step-confirm', v.confirm); show('del-step-code', v.code); show('del-step-close', v.closeOnly);
  for (const id of ['del-send-btn', 'del-confirm-btn', 'del-cancel-1', 'del-cancel-2', 'del-code', 'del-resend-btn']) { const b = $(id); if (b) b.disabled = v.busy; }
  const msg = $('del-msg'); if (msg) msg.textContent = v.message;
}

function takeIntent(clear) {
  try { const on = sessionStorage.getItem(INTENT_KEY) === '1'; if (on && clear) sessionStorage.removeItem(INTENT_KEY); return on; } catch { return false; }
}

export function openDeleteAccount(enabled = ACCOUNT_DELETION_ENABLED) {
  if (!enabled || !deps || !deps.signedIn()) return false;
  takeIntent(true);
  if (working) return true;                       // a request is running: the same sheet is still open and stays as it is
  flow = createDeletionFlow({ supabase: deps.supabase, email: deps.email(), userId: deps.userId(), afterDeleted: deps.afterDeleted, enabled });
  const code = $('del-code'); if (code) code.value = '';
  render();
  // The entry sits IN the account sheet, and two sheets share one layer: opened on top of it, this sheet landed underneath and the
  // tap looked dead (found in the owner's live test, 2026-12-22). One sheet at a time: the account sheet closes first.
  try { deps.closeModal(ACCOUNT_SHEET); } catch { /* not open, or no such sheet: nothing to close */ }
  deps.openModal(SHEET);
  return true;
}

export function closeDeleteAccount() {
  if (working) return false;                      // never dismissed while a request is running: its answer must be read
  flow = null;
  setRequired(false);
  if (deps) deps.closeModal(SHEET);
  return true;
}

async function run(kind, fn) {
  if (!flow || working) return false;             // one request at a time
  working = kind; setRequired(true); render();    // drawn BEFORE the request starts
  try { await fn(); } catch { /* the flow reports its own failures; nothing is claimed here */ }
  working = null; setRequired(false); render();
  return true;
}

export async function deleteAccountSendCode() {
  const ran = await run('sending', () => flow.sendCode());
  // Focus the code field only AFTER the sheet is unlocked again (re-check round 4: a disabled field cannot take focus).
  if (ran && flow && flow.state === 'code') { const code = $('del-code'); if (code && typeof code.focus === 'function') code.focus(); }
  return ran;
}

export function deleteAccountConfirm() {
  const code = $('del-code');
  return run('deleting', () => flow.submit(code ? code.value : ''));
}

// deps: { supabase, email(), userId(), signedIn(), paidPlan(), openModal(id), closeModal(id), afterDeleted() }
export function initAccountDeletion(d, enabled = ACCOUNT_DELETION_ENABLED) {
  deps = d;
  if (!enabled) return false;
  // The link is read once and then removed from the address (review round 9, L2): a reload, or the next person to sign in on this tab,
  // must not get the sheet again. The intent itself is single use (takeIntent).
  try {
    const q = new URLSearchParams(location.search);
    if (q.get('delete') === '1') {
      sessionStorage.setItem(INTENT_KEY, '1');
      q.delete('delete'); const rest = q.toString();
      history.replaceState(history.state, '', location.pathname + (rest ? '?' + rest : '') + location.hash);   // the entry's own state stays: the view stack's Back-button marker lives there (re-check round 10, N1)
    }
  } catch { /* no storage: the entry in the sheet still works */ }
  // The entry sits inside #account-row, which the sign-in code shows only to a signed-in account, so switching it on is
  // enough. A "?delete=1" visitor gets the sheet as soon as that row appears (signed in already, or right after sign-in).
  // The sign-in code itself is not touched: this only watches the row it shows.
  show('delete-account-row', true);
  const row = $('account-row');
  const tryIntent = () => { try { if (deps.signedIn() && takeIntent(false)) openDeleteAccount(enabled); } catch { /* the entry still works */ } };
  if (row && typeof MutationObserver === 'function') new MutationObserver(tryIntent).observe(row, { attributes: true, attributeFilter: ['style'] });
  tryIntent();
  return true;
}

// A visitor who came by the deletion link and is NOT signed in (review round 9, L3): true until the sheet has opened once. main.js asks
// once sign-in state is known, and then opens the sign-in sheet with one line saying why.
export function deleteIntentPending(enabled = ACCOUNT_DELETION_ENABLED) { return !!enabled && takeIntent(false); }

// Tests only: forget the module's state between cases.
export function _resetDeletionViewForTests() { deps = null; flow = null; working = null; }
