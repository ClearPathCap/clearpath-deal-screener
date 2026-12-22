// accountDeletionView.js — the Account sheet's "Delete account" entry and its confirmation sheet (the DOM side of
// accountDeletion.js). Nothing here runs while ACCOUNT_DELETION_ENABLED is false: the entry stays hidden, the sheet
// cannot open, and a "?delete=1" link does nothing.
//
// The flow is accountDeletion.js's: confirm → a fresh email code → delete on the server → local sign-out → the app's own
// sign-out path. This file only shows what that flow says; it decides nothing.
import { ACCOUNT_DELETION_ENABLED, createDeletionFlow, deletionCopy } from './accountDeletion.js';

const SHEET = 'modal-delete-account';
const INTENT_KEY = 'dealfit.deleteIntent';   // set by "?delete=1" (the web deletion page's link) until the sheet opens once
let deps = null, flow = null;
const $ = (id) => document.getElementById(id);
const show = (id, on) => { const el = $(id); if (el) el.hidden = !on; };
const text = (id, t) => { const el = $(id); if (el) { el.textContent = t || ''; el.hidden = !t; } };

// What the sheet shows for a flow state. Pure, so the tests read it without a browser.
export function deletionSheetView(state, message) {
  return {
    confirm: state === 'confirm',
    code: state === 'code' || state === 'deleting',
    busy: state === 'deleting',
    done: state === 'done',
    closeOnly: state === 'done' || state === 'error',
    message: message || (state === 'deleting' ? 'Deleting your account…' : ''),
  };
}

function render() {
  if (!deps || !flow) return;
  const c = deletionCopy({ email: deps.email(), plan: deps.paidPlan(), crmRelayActive: true });
  text('del-title', c.title); text('del-intro', c.intro); text('del-plan', c.plan); text('del-keep', c.keep); text('del-code-note', c.code);
  const v = deletionSheetView(flow.state, flow.message);
  show('del-step-confirm', v.confirm); show('del-step-code', v.code); show('del-step-close', v.closeOnly);
  for (const id of ['del-send-btn', 'del-confirm-btn']) { const b = $(id); if (b) b.disabled = v.busy; }
  const msg = $('del-msg'); if (msg) msg.textContent = v.message;
}

function takeIntent(clear) {
  try { const on = sessionStorage.getItem(INTENT_KEY) === '1'; if (on && clear) sessionStorage.removeItem(INTENT_KEY); return on; } catch { return false; }
}

export function openDeleteAccount(enabled = ACCOUNT_DELETION_ENABLED) {
  if (!enabled || !deps || !deps.signedIn()) return false;
  takeIntent(true);
  flow = createDeletionFlow({ supabase: deps.supabase, email: deps.email(), userId: deps.userId(), afterDeleted: deps.afterDeleted, enabled });
  const code = $('del-code'); if (code) code.value = '';
  render();
  deps.openModal(SHEET);
  return true;
}

export function closeDeleteAccount() {
  if (flow && flow.state === 'deleting') return;   // never dismissed mid-deletion: the result must be read
  flow = null;
  if (deps) deps.closeModal(SHEET);
}

export async function deleteAccountSendCode() {
  if (!flow) return;
  await flow.sendCode(); render();
  if (flow && flow.state === 'code') { const code = $('del-code'); if (code) code.focus(); }
}

export async function deleteAccountConfirm() {
  if (!flow) return;
  const code = $('del-code');
  const pending = flow.submit(code ? code.value : '');
  render();                       // shows "Deleting your account…" while the server works
  await pending; render();
}

// deps: { supabase, email(), userId(), signedIn(), paidPlan(), openModal(id), closeModal(id), afterDeleted() }
export function initAccountDeletion(d, enabled = ACCOUNT_DELETION_ENABLED) {
  deps = d;
  if (!enabled) return false;
  try { if (new URLSearchParams(location.search).get('delete') === '1') sessionStorage.setItem(INTENT_KEY, '1'); } catch { /* no storage: the entry in the sheet still works */ }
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
