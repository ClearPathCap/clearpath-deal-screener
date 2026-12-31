// ─── App entry — page nav, toast, modal, init ─────────────────────────────────

import { analyzeFlip, setFlipPreset, resetFlip, getLastFlipResult, clearLastFlipResult,
         refreshFlipSummaries, openFlipDetails, flipCarryForMarket, FLIP_ZERO_OK, flipZeroEntered, markFlipLegacyZeros } from './flip.js';
import { analyzeRental, setRentalPreset, resetRental, clearLastRentalResult, getLastRentalResult, strMarketStart } from './rental.js';
import { analyzeLtr, setLtrPreset, resetLtr, getLastLtrResult, clearLastLtrResult, ltrVacancyPct } from './ltr.js';
import { analyzeBrrr, setBrrrPreset, resetBrrr, clearLastBrrrResult, getLastBrrrResult } from './brrr.js';
import { setRepairTier, calcRepair, useRepairEstimate,
         onSelfRenoToggle, updateRepairRangesForMarket,
         repairFieldShouldSelectOnFocus }                            from './repair.js';
import { saveDeal as _saveDeal, renderPipeline,
         filterPipeline, toggleDeal,
         requestDelete, confirmDelete,
         startDealEdit, cancelDealEdit, saveDealEdits,
         dealEditSelfToggled, dealEditUseEstimate,
         dealEditMarketChanged, dealEditRepTouched,
         beginDealReview, endDealReview, getReviewingDealId, onDealReviewEnded, onNewDealSaved } from './pipeline.js';
import { openShareApp, shareDeal }                                   from './share.js';
import { initViewStack, recordPage, recordSheetOpen, recordSheetClose, haptic } from './viewstack.js';   // design-system wave: History-API view stack
import { stateHtml }                                               from './states.js';      // design-system wave: one empty/loading/error component
import { initSheetFocus, sheetOpened, sheetClosed }               from './sheetfocus.js';  // design-system wave (a11y): focus moves into, stays in and returns from sheets
import { openInstall, triggerInstall, initInstallHint }             from './install.js';
import { consumeInstallLink, openInstallFromLink }                   from './install.js';   // business-card ?install=1
import { consumeToolLink }                                            from './toolLink.js';  // public tool pages: /?tool=<name>
import { ALL_MARKETS as PICKER_ALL, STR_MARKETS, FLIP_MARKETS, LTR_MARKETS } from './markets.js';
import { initCurrencyInputs, fmtCurrencyInput, parseComma, parseNumOpt, isMalformedCurrency, fmt, pct, escapeHtml, revealBlockingField, clearBlockingMarks, markBlockingField } from './format.js';
import { propertyBand, BAND_RULES,
         computeNegotiationScenario, flipProfitClass, mosLabel,
         ltrGuidance }                                                from './finance.js';
import { loanOverArvText } from './finance.js';   // handoff 2026-12-24 F1 (its own line: dealparity D5 pins the line above)
import { handlePipelineFundingClick, parseCityState }               from './clearpath.js';
import { hydrateMarketsOnAuth, pushMarketChange, purgeForeignMarketSlots } from './marketSync.js';
import {
  getActiveTier,
  hasSelectedMarkets, getMarketSlots,
  getMarketForSlot, setMarketSlot,
  getPrimaryMarket, getMarket2,
  completePrimarySelection, recordSlotChange, applyServerLock,
  isSlotLocked, slotLockedUntilDate, slotWillLockUntilDate,
  getUnlockedSlotCount, getMarketLabel,   // wave 2026-12-13: isMarketUnlocked counted held slots beyond the plan; main.js planHasMarket replaces it
  getActiveMarketId,
  noteActiveSlot,
  migrateMarketStorage,
  redeemCode,
} from './tiers.js';
import {
  initAuthAndEntitlement, onAuthChange, syncEntitlement,
  sendOtpCode, verifyOtpCode, signOutAccount, redeemServerCode,
  isSignedIn, getUserEmail, getUserId, entitlementStatus,
} from './auth.js';
import { initConnectivity, retryNow } from './connectivity.js';
import { normalizeOtp, extractOtp, looksComplete, shouldAutoVerify, readAuthLink, stripAuthLink, hasAuthLinkParams,
         AUTH_LINK_ENABLED, readPending, writePending, clearPending, resendWaitSeconds,
         looksLikeEmail, codeSentMessage, PASTE_NO_CODE_MSG, sessionLinkKind, LINK_NOT_USED_MSG } from './signinCode.js';   // overnight A   // Mobile Phase 0: truthful offline states
import { supabase } from './supabaseClient.js';
import { initA11y } from './a11y.js';   // native-readiness: keyboard activation for role="button" rows
import { initPlatform, openPaymentPage, paymentsInApp, NATIVE_PAYMENT_MESSAGE } from './platform.js';   // native-readiness: web unchanged; the app's shell seam
import { canStepBack, topSheet } from './viewstack.js';   // native-readiness: Android Back reads the view stack's model (kept below the engine imports)
import { AUTH_LINK_PARAMS } from './signinCode.js';   // native-readiness: an app deep link carries the same sign-in link parameters a browser visit would
import { fetchMarketIntel } from './marketIntel.js';
import { initGuideTips, guideModeChanged } from './guideTips.js';   // wave 2026-12-13: Guide mode = tappable terms + one compact explanation sheet
import { initRapidFire, openRapidFire, rfUiSetStrategy, rfUiSetBrrrr, rfUiSetStrMode, rfOpenFullAnalyzer, rfBack, rfForgetCarry, rfConfirmReplace, rfCancelReplace } from './rapidFireView.js';   // Rapid Fire any-exit v1: one screen over the existing engines
import { hydratePipeline, clearPipelineCache, getDeals, dropForeignPipeline,
         pipelineLoadState, PIPELINE_ALLOWANCE } from './storage.js';
import { currentResultFor, onPipelineReloaded } from './pipeline.js';
import { pendingSave, createPlanIntent, saveResumeDecision,
         RESUME_DROP_MSG, RESUME_WAIT_MSG, RESUME_SAVED_MSG } from './resumeIntent.js';   // Commercial C2: finish the task that needed sign-in
import { undoRepairEstimate, refreshUseEstimateLabel, clearRepairNote } from './repair.js';
import { refreshFlipHolding, HOLD_ITEM_IDS, setFlipHoldingFrozen, setFlipDealMarket, getFlipDealMarket, flipCarryIsEstimate, getFlipMarket } from './flip.js';
import { setFlipSavedSources } from './flip.js';   // handoff 2026-12-24 F3 (its own line: the lines above are pinned)
import { suggestMarket, dealMarketPlan, METRO_PLACES } from './dealMarket.js';
import { initUwSteps, touchSelects, uwRefresh, uwShow } from './uwSteps.js';
import { peSwitchFinMode, pctConsistent } from './pipeline.js';
import { estimateInvestmentTax, holdingEstimate } from './propertyTax.js';
import { RF_TAX_FALLBACK_PCT } from './rapidFire.js';   // underwriting audit C1 (kept below the engine imports: dealparity D5 reads the first 2,600 characters)
import { stateOptions, toStateCode, stateName, zipFromAddress, cleanZip, cleanCounty, locationStatus, countiesFor, placeSuggestions, splitCityState, countySuggestion, zipCountyLookup, zipCountyData, loadZipCounty, addressGuess, nearPlace } from './location.js';   // DF-LOCATION (owner direction 2026-12-10)
import { savedDealFor, wsReveal, wsOpen, wsClose, wsPick, wsRecalc, wsGo } from './pipeline.js';   // 3.5.0: update-in-place label and wholesaler sharing (kept off the first import block, which dealparity D5 measures)
import { TAX_JURISDICTIONS } from './propertyTax.js';
import { initAccountDeletion, openDeleteAccount, closeDeleteAccount, deleteAccountSendCode, deleteAccountConfirm, deleteIntentPending } from './accountDeletionView.js';   // account deletion: inert until ACCOUNT_DELETION_ENABLED
import { initInsPlan, refreshInsPlan } from './insPlan.js';   // 3.5.7: one-tap insurance planning figure (Long-Term, BRRRR)
import { initReviewSignIn } from './reviewSignIn.js';   // the store-review account's password step (appears for that one address only)
import { initOwnerPreview } from './ownerPreview.js';   // DF-OWNER-01: owner-only Customer Experience Preview (server-verified; renders nothing for anyone else)
import * as CPZ from './clearpath.js';   // DF-LOCATION: zipState — a ZIP is filled only when it agrees with the parsed state (namespace: test stubs of clearpath.js may lack it)

// ─── Toast ────────────────────────────────────────────────────────────────────

// Re-check r2 N1 / r3 N3 (fix 2026-12-14): the E-1 market notice would otherwise be replaced at once by the save confirmation.
// It is carried ONLY into that confirmation ("Signed in — deal saved to your pipeline"), once, within 15 seconds. Any other
// message (a refusal, "Link copied", "Inputs changed") leaves it untouched, and it expires unused if the save never confirms.
var _toastCarry = null;   // var: set from renderMarketSlots, which can run before this line
export function showToast(msg, ms = 2200) {
  const t = document.getElementById('toast');
  if (_toastCarry && Date.now() >= _toastCarry.until) _toastCarry = null;
  if (_toastCarry && msg === RESUME_SAVED_MSG) { const c = _toastCarry; _toastCarry = null; msg = msg + '. ' + c.text; ms = Math.max(ms, 6500); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove('show'), ms);
}
window.showToast = showToast;

// ─── Guide Mode (Guide = "on" / "off") ────────────────────────────────────────

function migrateGuideMode() {
  // Standardise on "on" / "off" — migrate old "beginner" / "pro" values
  const raw = localStorage.getItem('guideMode');
  if (raw === 'beginner') localStorage.setItem('guideMode', 'on');
  else if (raw === 'pro')  localStorage.setItem('guideMode', 'off');
  // Remove the old beginner_mode key if present
  localStorage.removeItem('beginner_mode');
}

function initGuideMode() {
  // User test 2026-12-27: a first-time visitor met "ARV" with the plain-English notes off and nothing saying they exist. A new
  // visitor starts with Help on; anyone who has used DealFit on this device keeps what they had.
  let mode = localStorage.getItem('guideMode');
  if (!mode) { mode = localStorage.getItem('primaryMarket') || localStorage.getItem('onboardingSkipped') ? 'off' : 'on'; localStorage.setItem('guideMode', mode); }
  const isOn = mode === 'on';
  if (isOn) {
    document.body.classList.add('beginner-mode');
  } else {
    document.body.classList.remove('beginner-mode');
  }
  document.querySelectorAll('.beginner-toggle-input').forEach(t => { t.checked = isOn; });
  try { guideModeChanged(); } catch { /* sliced test pages */ }
}

function toggleGuideMode(checked) {
  if (checked) {
    localStorage.setItem('guideMode', 'on');
    document.body.classList.add('beginner-mode');
  } else {
    localStorage.setItem('guideMode', 'off');
    document.body.classList.remove('beginner-mode');
  }
  document.querySelectorAll('.beginner-toggle-input').forEach(t => { t.checked = checked; });
  updateOccHint();
  try { guideModeChanged(); } catch { /* sliced test pages */ }
}

// ─── Carrying cost total ──────────────────────────────────────────────────────

function updateCarryTotal() {
  const carry = parseComma(document.getElementById('f-carry').value);
  const hold  = +document.getElementById('f-hold').value  || 0;
  const row   = document.getElementById('carry-total-row');
  const txt   = document.getElementById('carry-total-text');
  const lbl   = document.getElementById('hold-cost-label');
  if ((carry || flipZeroEntered('f-carry')) && hold) {   // RF-P1 (D2): an entered $0 shows as $0 (a legacy saved $0 keeps 6dc029e's display)
    const total = carry * hold;
    // Cost-first, in white (so it doesn't get lost in the gray); the math dimmed in parens.
    txt.innerHTML = '<span style="color:#fff;font-weight:600">$' + total.toLocaleString() + '</span> ($' + carry.toLocaleString() + '/mo × ' + hold + ' mo)';
    row.style.display = 'block';
    if (lbl) lbl.style.display = 'block';
  } else {
    row.style.display = 'none';
    if (lbl) lbl.style.display = 'none';
  }
}

// ─── Occupancy hint (item 12) ─────────────────────────────────────────────────

function updateOccHint() {
  const hint = document.getElementById('occ-guide-hint');
  if (hint) {
    const occ = +document.getElementById('v-occ')?.value || 65;
    const nights = Math.round(occ / 100 * 365);
    hint.textContent = `The percentage of nights your property is booked over a year. A ${occ}% rate means roughly ${nights} nights booked. DealFit starts at 65%; picking a market sets it to the middle of that market's range in DealFit's data, unless you've changed it. Your gross rent estimate assumes this rate.`;
  }
  updateEffRevHint();   // keep the booked-revenue preview in sync
}

// Show the effective (booked) revenue so the occupancy discount is never hidden.
// Guards against the "pasted AirDNA revenue + occupancy < 100%" double-discount.
function updateEffRevHint() {
  const hint = document.getElementById('eff-rev-hint');
  if (!hint) return;
  const rent = parseComma(document.getElementById('v-rent')?.value || '');
  const occ  = +document.getElementById('v-occ')?.value || 0;
  if (!rent || !occ) { hint.style.display = 'none'; return; }
  hint.textContent = occ >= 100
    ? 'Using your full-potential figure at 100% occupancy.'
    : '≈ $' + Math.round(rent * occ / 100).toLocaleString() + ' booked revenue at ' + occ + '% occupancy (your entry × occupancy).';
  hint.style.display = 'block';
}

// ─── Self-manage toggle (STR) ─────────────────────────────────────────────────

function updateSelfManage() {
  const toggle  = document.getElementById('self-manage-toggle');
  const field   = document.getElementById('self-manage-field');
  const pmInput = document.getElementById('v-pm');
  const label   = document.getElementById('self-manage-label');
  if (toggle.checked) {
    field.style.display = 'none';
    pmInput.value = 0;
    label.textContent = 'I manage it myself';   // STR-06: the label names what ON means and never changes
  } else {
    field.style.display = 'block';
    // STR-11 (owner phone audit 2026-12-21): a short-term manager's fee is far above a long-term manager's 8%; DealFit starts at 20%.
    if (!pmInput.value || +pmInput.value === 0) pmInput.value = 20;
    label.textContent = 'I manage it myself';
  }
}
// DF-PM-TOGGLE (owner review, 2026-12-14): Long-Term and BRRRR follow Short-Term's pattern. The label says whether a manager is
// hired, and the fee field hides while self-managing (the engines already use 0% then). Switching back to a hired manager
// after a saved 0% leaves the field blank, so DealFit's starting fee applies, as Short-Term restores its 8%.
function updateSelfManageFor(p) {
  const t = document.getElementById(p + '-self-manage-toggle'), f = document.getElementById(p + '-pm-field');
  const l = document.getElementById(p + '-self-manage-label'), pm = document.getElementById(p + '-pm');
  if (!t || !f || !l) return;
  f.style.display = t.checked ? 'none' : '';
  if (!t.checked && pm && String(pm.value).trim() !== '' && +pm.value === 0) pm.value = '';
  l.textContent = 'I manage it myself';   // STR-06: static — it names what ON means
  const note = document.getElementById(p + '-pm-note'); if (note && note.style) note.style.display = t.checked ? 'none' : '';
}

// ─── Save deal ────────────────────────────────────────────────────────────────

// Pure outcome→button mapping (Wave A1): the success state is reachable ONLY
// from a confirmed 'saved' status. label:null means "restore the pre-save label".
function saveButtonUI(status) {
  return status === 'saved'
    ? { label: 'Saved ✓', saved: true }
    : { label: null, saved: false };
}

async function saveDeal(type, opts) {
  // Review R1-F1 / R2-N2 (Commercial C2): the person's own Save tap on the SAME analyzer supersedes a
  // waiting resume — it is never also finished later. A Save on another analyzer leaves it waiting.
  // (Signed out, pipeline.js notes this tap as the new pending save.)
  if (!(opts && opts.resume) && pendingSave.peek()?.type === type) cancelResume();
  // Stale-result law: a result that no longer matches the form is never saved
  // or used to update a snapshot — analyze again first.
  if (isStale(type)) { showToast('Inputs changed — analyze again before saving'); return { status: 'refused-stale' }; }
  const btn = document.getElementById(type + '-save-btn');
  // Never restore a stale success/busy label — a re-save that fails must not
  // resurrect 'Saved ✓' from a previous save.
  const originalLabel = (btn && btn.textContent !== 'Saved ✓' && btn.textContent !== 'Saving…')
    ? btn.textContent : 'Save';
  const originalDisabled = btn ? btn.disabled : false;
  if (btn) { btn.textContent = 'Saving…'; btn.disabled = true; btn.classList.remove('saved'); }

  let outcome;
  try {
    outcome = await _saveDeal(type, opts);
  } catch (e) {
    // Unexpected failure — pipeline.js owns expected-path feedback; never leave
    // the button disabled or stuck on 'Saving…' (finally below restores it).
    console.warn('Save failed unexpectedly:', e);
  } finally {
    if (btn) {
      const ui = saveButtonUI(outcome && outcome.status);
      btn.disabled = originalDisabled;
      btn.textContent = ui.label == null ? originalLabel : ui.label;
      btn.classList.toggle('saved', ui.saved);
    }
  }

  // Saved-deal review: a successful "Update Saved Deal" ends review mode — the
  // banner goes, and the button follows the normal Saved ✓ → Save path below.
  // Verification corrective, pass 3 (2026-09-06): ending the review here must
  // release the prefill protection exactly as cancel and delete-under-review do.
  // Left in place, the review's userEdited / explicitBlank marks froze City /
  // State (and every other prefilled field) on the NEXT property screened on
  // this form — a Myrtle Beach address kept the previous deal's "Charlotte, NC"
  // into the saved record and the CPC handoff. The values stay on the form; they
  // simply stop being under review.
  if (outcome && outcome.mode === 'updated') { exitReviewUI(type); releaseReviewProtection(type); }

  // Existing revert-on-input behavior — armed only after a genuine success.
  if (outcome && outcome.status === 'saved') {
    const page = document.getElementById('page-' + (type === 'flip' ? 'flip' : 'rental'));
    const handler = () => {
      // A pending review keeps its "Update Saved Deal" label on the first keystroke.
      if (btn) { btn.textContent = reviewPendingFor(type) ? 'Update Saved Deal' : 'Save'; btn.classList.remove('saved'); }
      page.removeEventListener('input', handler);
      page.removeEventListener('change', handler);
    };
    page.addEventListener('input', handler);
    page.addEventListener('change', handler);
  }
  return outcome;
}

// PIPE-08 (owner phone audit 2026-12-21): while a form still holds the deal just saved from it, its Save button reads
// "Update Saved Deal" (pipeline.js savedDealFor decides: same property, same name); a new name or address makes it "Save"
// again. One document-level listener, after the page's own; saveDeal() above is untouched.
function relabelSaveButtons() {
  ['flip', 'rental', 'ltr', 'brrr'].forEach((type) => {
    const btn = document.getElementById(type + '-save-btn');
    if (!btn || btn.disabled || btn.classList.contains('saved')) return;
    const want = (reviewPendingFor(type) || savedDealFor(type)) ? 'Update Saved Deal' : 'Save';
    if ((btn.textContent === 'Save' || btn.textContent === 'Update Saved Deal') && btn.textContent !== want) btn.textContent = want;
  });
}
// GEN-01 (owner phone audit 2026-12-21): there was no way to tell a stale saved copy of the app from a current one. The
// running version is printed in small print at the foot of the Guide, read from the same version.json the release ships.
function showAppVersion() {
  const el = document.getElementById('app-version');
  if (!el || typeof fetch !== 'function') return;
  fetch('version.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((v) => {
    if (v && /^\d+\.\d+\.\d+$/.test(String(v.version))) el.textContent = 'DealFit ' + v.version + (v.released ? ' · ' + v.released : '');
  }).catch(() => {});
}
// GEN-05 (owner phone audit 2026-12-21): "Market for this deal" showed "Your selected market region" without saying which.
// The first option now names it ("Your selected region: Myrtle Beach, SC"). Display text only: the option's value stays empty,
// so which market a deal uses is decided exactly as before.
function nameDefaultMarketOptions() {
  let label = '';
  try { const id = getActiveMarketId(); label = id ? String(getMarketLabel(id) || '') : ''; } catch { label = ''; }
  const text = label ? 'Your selected region: ' + label : 'Your selected market region';
  for (const p of ['f', 'v', 'l', 'b']) {
    const sel = document.getElementById(p + '-deal-market'), first = sel && sel.querySelector ? sel.querySelector('option[value=""]') : null;
    if (first && first.textContent !== text) first.textContent = text;
  }
}
if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('DOMContentLoaded', showAppVersion);
  document.addEventListener('focusin', nameDefaultMarketOptions);
  document.addEventListener('pointerdown', nameDefaultMarketOptions, true);
  setTimeout(nameDefaultMarketOptions, 1500);
  if (document.readyState && document.readyState !== 'loading') showAppVersion();
  document.addEventListener('input', relabelSaveButtons);
  document.addEventListener('change', relabelSaveButtons);
}

// ─── Saved-deal review: "Review & Re-analyze" (owner law 2026-09-05) ─────────
// A saved deal is a historical snapshot. This flow prefills the RIGHT analyzer
// with every persisted raw input, protects those values from market presets,
// band defaults and estimator auto-fill (dataset.userEdited), carries the deal
// id / name / notes as pending-update state, and then STOPS: the user reviews
// the inputs and presses the normal Analyze button. Only the explicit "Update
// Saved Deal" tap (the Save button while a review is pending) replaces the
// snapshot. Nothing runs or persists automatically — an old record can be
// internally coherent yet hold an input the user never intended (Orange
// Street: stored vacancy 5, intended 7), so the number must be seen and
// corrected BEFORE current DealFit runs.
//
// Adversarial-review correctives (same wave): entering a review INVALIDATES the
// analyzer's last result (so Update without Analyze is refused, never a stale
// result persisted); a new review exits every other analyzer's review UI; a
// missing/legacy field resets to the analyzer's default instead of inheriting
// leftover form state; pending ('missing') taxes/insurance prefill BLANK (never
// a fabricated $0); toggles run their handlers; stale surfaces are hidden; the
// band sync runs once so ptype/labels/defaults match the saved unit count.
const REVIEW_VIEW = { flip: null, rental: 'str', ltr: 'ltr', brrr: 'brrr' };
const RESULTS_ID  = { flip: 'flip-results', rental: 'rental-results', ltr: 'ltr-results', brrr: 'brrr-results' };
const FUNDING_ID  = { flip: 'flip-funding-btn', rental: 'rental-funding-btn', ltr: 'ltr-funding-btn', brrr: 'brrr-funding-btn' };
const SELF_ID     = { flip: 'self-reno', rental: 'self-manage-toggle', ltr: 'l-self-manage-toggle', brrr: 'b-self-manage-toggle' };
const CLEAR_RESULT = { flip: clearLastFlipResult, rental: clearLastRentalResult, ltr: clearLastLtrResult, brrr: clearLastBrrrResult };

// Per-analyzer field map: [formId, storedKey, kind, statusKey?]. kinds — '$'
// money · 'n' number · 't' text · 'x100' stored fraction → whole percent ·
// 'sel' select · '$0' / 'n0' blank when zero (blank loan = all-cash, blank sqft
// = no estimator) · 'pm' management % (0 means self-managed → the toggle).
// statusKey (taxes / insurance): a stored 'missing' status prefills BLANK —
// pending stays pending; a fabricated $0 would silently change the verdict.
const REVIEW_FIELDS = {
  flip: [['f-addr','addr','t'], ['f-ask','ask','$'], ['f-arv','arv','$'], ['f-rep','rep','$'], ['f-hold','hold','n'],
         ['f-cc1','cc1','n'], ['f-cc2','cc2','n'], ['f-carry','carry','$'], ['f-target','target','$'], ['sqft','sqft','n0'],
         ['f-loan','loan','$0'], ['f-rate','rate','x100'], ['f-points','points','x100'],
         ['f-lev-p','levPurchase','n'], ['f-lev-r','levRehab','n'],   // a saved 0% comes back as 0, an answer (2026-12-27: a blank is asked for)
           // audit 2026-12-10: percentage financing (blank on older records)
         ['f-ptype','ptype','sel'], ['f-units','units','n0'],   // A4: optional facts — a record without them resets to blank
         ['f-city','city','t'], ['f-state','state','t'],
         ['f-county','county','t'], ['f-zip','zip','t']],   // DF-LOCATION: optional; blank when the record lacks them        // A1: structured City / State (blank when the record lacks them)
  ltr:  [['l-addr','addr','t'], ['l-city','city','t'], ['l-state','state','t'], ['l-county','county','t'], ['l-zip','zip','t'], ['l-price','price','$'], ['l-rent','rent','$'], ['l-units','units','n'], ['l-down','down','n'],
         ['l-vac','vac','n'], ['l-tax','tax','$','taxStatus'], ['l-ins','ins','$','insStatus'], ['l-hoa','hoa','$'], ['l-util','util','$'], ['l-maint','maint','n'],
         ['l-pm','pm','pm'], ['l-capex','capex','n'], ['l-rate','rate','n'], ['l-amort','amort','n'], ['l-points','points','n'],
         ['l-cc','cc','n'], ['l-target','target','n'], ['l-ptype','ptype','sel'],
         ['l-rehab','rehab','$0']],   // 3.5.0 RF-10: optional repairs (blank on older records)
  rental: [['v-addr','addr','t'], ['v-city','city','t'], ['v-state','state','t'], ['v-county','county','t'], ['v-zip','zip','t'], ['v-price','price','$'], ['v-rent','rent','$'], ['v-down','down','n'], ['v-occ','occ','n'],
           ['v-mgmt','mgmt','n'], ['v-pm','pm','pm'], ['v-tax','tax','$','taxStatus'], ['v-maint','maint','$'], ['v-util','util','$'], ['v-hoa','hoa','$'], ['v-furnish','furnish','$'],
           ['v-target','tgtCoc','n'], ['v-interest-rate','interestRate','x100'],
           ['v-rehab','rehab','$0'], ['v-points','points','n'], ['v-cc','cc','n'],   // 3.5.0: cash-invested inputs (a record from before them reviews with 0 / 0 / 0 — see reviewLegacyStr)
           ['v-ptype','ptype','sel'], ['v-units','units','n0']],   // A4: optional facts — a record without them resets to blank
  brrr: [['b-addr','addr','t'], ['b-city','city','t'], ['b-state','state','t'], ['b-county','county','t'], ['b-zip','zip','t'], ['b-price','price','$'], ['b-rehab','rehab','$'], ['b-arv','arv','$'], ['b-rent','rent','$'],
         ['b-units','units','n'], ['b-contingency','contingency','n'], ['b-cc','cc','n'], ['b-hold','hold','n'], ['b-carry','carry','$'],
         ['b-acqloan','acqLoan','$0'], ['b-acqrate','acqRate','n'], ['b-acqpoints','acqPoints','n'], ['b-refiltv','refiLtv','n'],
         ['b-refirate','refiRate','n'], ['b-refiamort','refiAmort','n'], ['b-reficost','reficost','n'], ['b-season','season','n'],
         ['b-vac','vac','n'], ['b-tax','tax','$','taxStatus'], ['b-ins','ins','$','insStatus'], ['b-hoa','hoa','$'], ['b-util','util','$'], ['b-maint','maint','n'],
         ['b-pm','pm','pm'], ['b-capex','capex','n'], ['b-targetdscr','targetDscr','n'], ['b-ptype','ptype','sel']],
};

// Writes ONE saved value into its form field and protects it. Returns false when
// the record has nothing usable for this field — the caller then resets the
// field to the analyzer's own default (never leftover state from another deal).
function reviewSetField(id, value, kind, status) {
  const el = document.getElementById(id);
  if (!el) return false;
  // A1: a record that EXPLICITLY carries null for City / State (the user cleared
  // it before saving) hydrates blank AND stays protected, so the address
  // auto-fill can never resurrect a value the user removed. A record without
  // the key at all (pre-A1) resets unprotected below, as every other field.
  // `reviewPrefill` marks a protection the PREFILL set (as opposed to one the user
  // set by typing during the review); a trusted keystroke clears it, and the
  // release at the end of the review honours the difference (pass-4 corrective).
  if (value === null && /-(city|state)$/.test(id)) { el.value = ''; el.dataset.explicitBlank = '1'; el.dataset.reviewPrefill = '1'; delete el.dataset.userEdited; delete el.dataset.autoFilled; return true; }
  delete el.dataset.explicitBlank;   // any other value, or a different record, releases a marker left by an earlier review (verification corrective, pass 2)
  if (status === 'missing') {          // pending taxes / insurance: blank, and protected from presets
    el.value = ''; el.dataset.userEdited = '1'; el.dataset.reviewPrefill = '1'; delete el.dataset.autoFilled; refreshMask(el); return true;
  }
  if (kind === 'sel') {
    if (value == null || value === '') return false;
    const opts = el.options ? [...el.options].map(o => o.value) : null;
    if (opts && !opts.includes(String(value))) return false;
    el.value = String(value);
    return true;
  }
  if (value == null || (kind !== 't' && !Number.isFinite(+value))) return false;
  if (kind === 't' && el.tagName === 'SELECT') setStateField(el, value);   // DF-LOCATION: the State picker never drops a saved value
  else if (kind === 't')    el.value = String(value);
  else if (kind === '$')    el.value = (+value).toLocaleString('en-US');
  else if (kind === '$0')   el.value = +value > 0 ? (+value).toLocaleString('en-US') : '';
  else if (kind === 'n0')   el.value = +value > 0 ? String(+value) : '';
  else if (kind === 'x100') el.value = String(+(+value * 100).toPrecision(12));   // every digit the investor saved (7.125, not 7.13); only arithmetic noise goes
  else if (kind === 'pm')   { if (!(+value > 0)) return false; el.value = String(+value); }
  else                      el.value = String(+value);
  // Protected from every programmatic writer (market presets, band defaults,
  // estimator auto-fill) until the review ends or the user clears the form.
  el.dataset.userEdited = '1';
  el.dataset.reviewPrefill = '1';
  delete el.dataset.autoFilled;
  if (id === 'v-rent' && typeof syncNightly === 'function') syncNightly();   // sliced test pages run this routine alone
  refreshMask(el);
  return true;
}
// A programmatic value write fires no input event, so the currency mask never
// re-evaluates: malformed text the user abandoned would keep its red class,
// aria-invalid and "Not a valid dollar amount" under the value just written.
// Re-run the mask after every such write (verification corrective, pass 4).
function refreshMask(el) {
  if (el && typeof el.hasAttribute === 'function' && el.hasAttribute('data-currency')) fmtCurrencyInput(el);
}
// A field the saved record does not carry starts from the analyzer's default
// (the HTML value attribute, or blank) and stays unprotected.
function reviewResetField(id, kind) {
  const el = document.getElementById(id);
  if (!el) return;
  delete el.dataset.explicitBlank;   // a record without the key resets fully unprotected (verification corrective, pass 2)
  delete el.dataset.reviewPrefill;
  if (kind === 'sel') {
    // A4: an OPTIONAL select (one that offers a blank "Not specified" option)
    // resets to unknown; the LTR / BRRRR type selects have no blank option and
    // keep their current value exactly as before.
    const opts = el.options ? [...el.options].map(o => o.value) : null;
    if (opts && opts.includes('')) el.value = '';
    return;
  }
  el.value = el.defaultValue != null ? String(el.defaultValue) : '';
  delete el.dataset.userEdited;
  delete el.dataset.autoFilled;
  refreshMask(el);
}

const reviewPrefilledIds = { flip: [], rental: [], ltr: [], brrr: [] };
// Overnight wave 2026-11-24 (Workstream B, the accepted Phase 0 residual): the account whose
// SAVED deal an analyzer form now holds ('' = the form holds only what was typed on this device).
// Set when a saved deal is opened for review; it stays set after the review ends (the values stay
// on the form) and is cleared only by Clear & New Deal. On a switch to another account, or sign-out,
// hideForeignAccountData() clears every analyzer owned by a different account: inputs, result,
// deal name, notes and review mode — so the previous account's private figures are never shown,
// saved into the new account, or carried into a CPC handoff.
const analyzerOwner = { flip: '', rental: '', ltr: '', brrr: '' };
// N1124 identity boundary: a TYPED-ONLY form (never a saved deal) has no owner above, yet whatever
// was typed while an account was signed in is that account's private in-progress work. So the tab
// also remembers the signed-in account its analyzer forms were last shown under ('' = signed out).
// When that account changes — a direct switch, a sign-out, or a reload that finds another account
// or none — every analyzer is cleared. A same-account reload keeps its draft, and a signed-out draft
// is kept on sign-in (it was typed while no account's data could be on the form). sessionStorage:
// this tab only, survives a reload (a browser may restore typed values on reload).
const FORM_ACCOUNT_KEY = 'df_form_account';
const formAccountStore = (() => { try { return window.sessionStorage; } catch { return null; } })();
let formAccount = (() => { try { return (formAccountStore && formAccountStore.getItem(FORM_ACCOUNT_KEY)) || ''; } catch { return ''; } })();
function setFormAccount(uid) {
  formAccount = uid || '';
  try { if (!formAccountStore) return; if (formAccount) formAccountStore.setItem(FORM_ACCOUNT_KEY, formAccount); else formAccountStore.removeItem(FORM_ACCOUNT_KEY); } catch { /* memory still holds it */ }
}

// Is a review pending for THIS analyzer (the deal still exists and is of this type)?
function reviewPendingFor(type) {
  const rid = getReviewingDealId();
  if (rid == null) return false;
  const d = getDeals().find(x => x.id === rid);
  return !!d && d.type === type;
}

// 3.5.2: `shared` is a deal opened from a shared link (openSharedDeal below). It takes the same prefill, with no saved deal
// behind it: nothing is under review, the name and notes start blank, and Save saves a NEW deal for the person looking at it.
function reviewDeal(id, shared) {
  if (shared) endDealReview();
  const deal = shared || beginDealReview(id);
  if (!deal) return { status: 'not-found' };
  const type = deal.type;
  if (!REVIEW_FIELDS[type]) { endDealReview(); return { status: 'unsupported' }; }
  rfForgetCarry(type);        // Rapid Fire (review L3/L4): a reviewed deal is not Rapid Fire's carry
  const data = deal.data || {};
  // 0. One review at a time: every analyzer leaves review UI, this one restarts clean.
  for (const t of Object.keys(REVIEW_FIELDS)) { exitReviewUI(t); releaseReviewProtection(t); }
  // 3.5.5: the "Shared with you" mark goes on BEFORE the prefill, because the notes written during it read the mark.
  if (shared) { const sb = document.getElementById(type + '-review-banner'); if (sb && sb.dataset) sb.dataset.shared = '1'; }
  // 1. Navigate to the right analyzer FIRST — its market presets render here,
  //    so the prefill below is the last writer.
  if (type === 'flip') {
    showPage('flip', document.querySelector('.nav-btn[data-tab="flip"]'));
  } else {
    showPage('rental', document.querySelector('.nav-btn[data-tab="rental"]'));
    switchRentalView(REVIEW_VIEW[type], document.getElementById('subtab-' + REVIEW_VIEW[type]));
  }
  // 2. Nothing is analyzed until the user presses Analyze: hide every stale
  //    surface AND invalidate the analyzer's last result, so "Update Saved Deal"
  //    without a fresh Analyze is refused ("Analyze the deal first") instead of
  //    persisting a result that belongs to some other deal.
  CLEAR_RESULT[type]();
  clearStaleWatch(type);
  const hide = (elId, wipe) => { const e = document.getElementById(elId); if (!e) return; e.style.display = 'none'; if (wipe) { e.innerHTML = ''; } };
  hide(RESULTS_ID[type]); hide(type + '-input-errors', true);
  // Verification corrective 2026-09-06 (pre-existing since f41337c): the funding
  // container used to get display:none here and NOTHING ever restored it, so
  // after a review the CTA never rendered again until reload. The results panel
  // (restored by the analyzer) hides it; an emptied container is invisible anyway.
  { const fb = document.getElementById(FUNDING_ID[type]); if (fb) fb.innerHTML = ''; }
  if (type === 'flip') hide('flip-guide');
  if (type === 'ltr' || type === 'brrr') { const n = document.getElementById(type === 'ltr' ? 'l-band-notice' : 'b-band-notice'); if (n) { n.style.display = 'none'; n.innerHTML = ''; n.className = 'band-notice'; } }
  // 3. Prefill EVERY persisted raw input and protect it; anything the record
  //    lacks resets to the analyzer default.
  const filled = [];
  if (type === 'flip' && typeof resetLoanMode === 'function') resetLoanMode();   // review r1 H1: the saved loan is written into a plain dollar box
  // Handoff 2026-12-24 F3: which of its inputs were assumed comes back with the deal. A record saved before the field existed
  // whose repair budget the estimator owned (repSource) is a planning estimate too (review round 12: its mark was lost on Update).
  if (type === 'flip' && typeof setFlipSavedSources === 'function') setFlipSavedSources({ ...(data.inputSrc && typeof data.inputSrc === 'object' && !Array.isArray(data.inputSrc) ? data.inputSrc : {}), ...(data.repSource === 'estimator' ? { rep: 'estimate' } : {}) });
  for (const [fid, key, kind, statusKey] of REVIEW_FIELDS[type]) {
    if (reviewSetField(fid, data[key], kind, statusKey ? data[statusKey] : undefined)) filled.push(fid);
    else reviewResetField(fid, kind);
  }
  // 3.5.0 (owner phone audit 2026-12-21, STR-15): a Short-Term deal saved before points and closing costs existed was analyzed
  // without them. It reviews at 0 / 0 (protected, editable), so its saved result reproduces instead of silently changing.
  if (type === 'rental' && data.points == null && data.cc == null) for (const fid of ['v-points', 'v-cc']) { if (reviewSetField(fid, 0, 'n')) filled.push(fid); }
  if (type === 'flip') markFlipLegacyZeros(data);   // RF-P1 legacy-zero correction: a stored zero without entry provenance keeps 6dc029e's fallback
  analyzerOwner[type] = isSignedIn() ? (getUserId() || '') : '';   // B: this form now holds this account's saved deal
  reviewPrefilledIds[type] = filled;
  // A6: the rows wiped above were describedby targets — release the marks AFTER
  // the prefill, so the value-based mask rule judges the saved values rather
  // than the malformed text the user abandoned (verification corrective, pass 4).
  clearBlockingMarks(type === 'rental' ? 'rental' : type);
  // A1: a record without the structured keys (pre-Wave-A) resets City / State
  // unprotected; derive them from the prefilled address as the parser would on a
  // keystroke (the address is written programmatically, so no event fires). Fields
  // the record filled or explicitly blanked are protected and stay as prefilled
  // (verification corrective, pass 5).
  autofillAddressComponents({ flip: 'f', rental: 'v', ltr: 'l', brrr: 'b' }[type]);
  const selfEl = document.getElementById(SELF_ID[type]);
  if (selfEl) selfEl.checked = type === 'flip' ? !!data.self : (data.pm === 0);
  if (selfEl && type === 'flip' && selfEl.dataset) selfEl.dataset.reviewPrefill = '1';   // DF-P1: the quick read labels it "From your saved deal" until the user toggles it
  if (type === 'rental') updateSelfManage();                       // PM field/label follow the toggle
  if ((type === 'ltr' || type === 'brrr') && typeof updateSelfManageFor === 'function') updateSelfManageFor(type === 'ltr' ? 'l' : 'b');   // DF-PM-TOGGLE: the same for Long-Term / BRRRR
  if (type === 'flip') { onSelfRenoToggle(); calcRepair(); updateCarryTotal(); refreshFlipSummaries(); }   // repair UI + carry total (f-rep protected); DF-P1 section summaries show the saved values
  if (type === 'flip' && typeof refreshFinNote === 'function') refreshFinNote();   // audit 2026-12-10: a reviewed deal's financing form (dollar or percentages)
  if (type === 'flip' && typeof clearRepairNote === 'function') clearRepairNote();   // review r1 M1: another deal's estimate Undo never carries over
  if (type === 'flip' && typeof refreshFlipHolding === 'function') {   // 2026-12-10: the saved holding cost stands (no silent re-underwriting)
    const ci = data && data.carryItems;
    for (const [k, id] of Object.entries({ tax: 'f-h-tax', ins: 'f-h-ins', util: 'f-h-util', misc: 'f-h-misc' })) {
      const el = document.getElementById(id); if (!el) continue;
      delete el.dataset.userEdited; delete el.dataset.reviewPrefill;
      if (ci && Number.isFinite(+ci[k])) { el.value = (+ci[k]).toLocaleString('en-US'); el.dataset.userEdited = '1'; el.dataset.reviewPrefill = '1'; } else el.value = '';
    }
    { const dmk = data && data.dealMarket, s = document.getElementById('f-deal-market');   // 2026-12-10: the deal's own market choice comes back with it
      if (typeof setFlipDealMarket === 'function') setFlipDealMarket(dmk && dmk.id && typeof dealMarketPlan === 'function' ? withSavedMarket(dealMarketPlan({ id: dmk.id, unlocked: !dmk.regionalOnly && planHasMarket(dmk.id) }), dmk) : null);   // wave 2026-12-13: + what it was saved with
      if (s) { s.value = dmk && dmk.id ? dmk.id : ''; s.dataset.chosen = '1'; }   // a reviewed deal keeps its own market (or the region it was saved with)
      try { refreshDealMarketNote(); } catch { /* sliced test pages */ } }   // wave 2026-12-13: the note describes THIS deal as saved
    if (data && data.loanMode === 'pct' && typeof pctConsistent === 'function' && !pctConsistent(data)) {   // C1 §4A L5: a mixed record is its fixed loan
      for (const id of ['f-lev-p', 'f-lev-r']) { const el = document.getElementById(id); if (el) { el.value = ''; delete el.dataset.userEdited; delete el.dataset.reviewPrefill; } }
      { const l = document.getElementById('f-loan'); if (l && +data.loan > 0) l.value = (+data.loan).toLocaleString('en-US'); }
      if (typeof refreshFinNote === 'function') refreshFinNote();
    }
    if (typeof setFlipHoldingFrozen === 'function') setFlipHoldingFrozen(true);   // the saved deal's figures stand
    try { holdReplacedNote(''); } catch { /* sliced test pages */ }
    { const c = document.getElementById('f-carry'); if (c && String(c.value).trim() === '') c.value = '900'; }
    if (typeof uwRefresh === 'function') uwRefresh();   // final review A: the live result shows the reviewed deal   // a record with no holding cost keeps the $900 it always had (the old form default), never an estimate
    refreshFlipHolding();
  }
  if ((type === 'ltr' || type === 'brrr' || type === 'rental') && typeof rentalDM === 'function' && typeof dealMarketPlan === 'function') {   // 2026-12-10: the deal's own market choice comes back with it
    const dmk = data && data.dealMarket, s = document.getElementById({ ltr: 'l', brrr: 'b', rental: 'v' }[type] + '-deal-market');
    rentalDM()[type] = dmk && dmk.id ? withSavedMarket(dealMarketPlan({ id: dmk.id, unlocked: !dmk.regionalOnly && planHasMarket(dmk.id) }), dmk) : null;   // wave 2026-12-13: + what it was saved with
    if (s) { s.value = dmk && dmk.id ? dmk.id : ''; s.dataset.chosen = '1'; }
    try { refreshRentalMarketNote(type); } catch { /* sliced test pages */ }   // wave 2026-12-13: the note describes THIS deal as saved
  }
  if ((type === 'ltr' || type === 'brrr' || type === 'rental') && typeof refreshRentalTax === 'function') { try { refreshRentalTax(type); } catch { /* sliced test pages */ } }   // notes say the saved figures are the deal's own
  if (type === 'ltr' || type === 'brrr') {
    // One band sync from the SAVED unit count: property-type select (stored
    // 'Multifamily' → the 5–8 / 9+ option), rent label, live 9+ hint, band
    // defaults for any unprotected field, and the band memory for later edits.
    const unitsEl = document.getElementById(type === 'ltr' ? 'l-units' : 'b-units');
    if (unitsEl) delete unitsEl.dataset.band;
    syncBandDefaults(type === 'ltr' ? 'l' : 'b');
  }
  // 4. Carry identity — name and notes stay the saved ones unless the user edits them.
  const nameEl = document.getElementById(type + '-deal-name');
  if (nameEl) { nameEl.value = shared ? '' : (deal.name || ''); nameEl.dataset.autoName = ''; }
  const notesEl = document.getElementById(type + '-notes');
  if (notesEl) notesEl.value = shared ? '' : (deal.notes || '');
  // 5. Banner + Save → "Update Saved Deal".  6. Wait for the user.
  const banner = document.getElementById(type + '-review-banner');
  if (banner) {
    banner.innerHTML = `<strong>Reviewing “${escapeHtml(deal.name || '')}”</strong> — review the saved inputs, then analyze with current DealFit. Your saved deal will not change until you tap <strong>Update Saved Deal</strong>. <button type="button" class="review-cancel" onclick="cancelReviewAndClear('${type}')">Cancel review</button>`;
    if (shared) { banner.innerHTML = '<strong>Shared with you.</strong> These are the sender’s numbers. Change anything, then tap Analyze. Nothing here is saved unless you save it.'; if (banner.dataset) banner.dataset.shared = '1'; }
    banner.style.display = 'block';
  }
  const btn = document.getElementById(type + '-save-btn');
  if (btn && !shared) { btn.textContent = 'Update Saved Deal'; btn.classList.remove('saved'); }
  window.scrollTo(0, 0);
  try { refreshLocation({ flip: 'f', rental: 'v', ltr: 'l', brrr: 'b' }[type]); } catch { /* sliced test pages */ }   // DF-LOCATION: the note follows the prefilled location
  return shared ? { status: 'shared', type, filled: filled.length } : { status: 'reviewing', id, type, filled: filled.length };
}

// Leave review mode on one analyzer. The snapshot was never touched; the form
// keeps its values.
function exitReviewUI(type) {
  const banner = document.getElementById(type + '-review-banner');
  if (banner) { banner.style.display = 'none'; banner.innerHTML = ''; if (banner.dataset) delete banner.dataset.shared; }
  const btn = document.getElementById(type + '-save-btn');
  if (btn && btn.textContent === 'Update Saved Deal') btn.textContent = 'Save';
}
// Cancel: the values stay on the form but stop being "under review" — the
// pre-wave preset law applies to them again.
function cancelDealReview(type) {
  endDealReview();
  exitReviewUI(type);
  releaseReviewProtection(type);
  return { status: 'cancelled' };
}
// Handoff 2026-12-24 F7 (owner: "Yes, build them"): the Cancel review BUTTON also empties the analyzer. Left on the form, the
// reviewed deal's numbers, with any edits made during the review, read as a fresh entry with nothing to say where they came from.
// clearNewDeal releases the protections and opens Step 1; the saved deal is never touched. (cancelDealReview alone still leaves the
// values: the account-switch and delete paths rely on that.)
function cancelReviewAndClear(type) {
  cancelDealReview(type);
  clearNewDeal(type);
  try { window.scrollTo(0, 0); } catch { /* not in a browser */ }
  return { status: 'cancelled', cleared: true };
}
function releaseReviewProtection(type) {
  // Ending or cancelling a review releases the protections the PREFILL set —
  // userEdited and the A1 explicitBlank marker (verification corrective, pass 2)
  // — and hands City / State back to the parser (dataset.autoFilled), so the
  // next address edit either re-fills them from a confident parse or WITHDRAWS
  // them: a retired record's "Charlotte, NC" never rides onto the next property,
  // its saved record or the CPC handoff (verification corrective, pass 4). A
  // field the user retyped during the review (a trusted keystroke cleared its
  // reviewPrefill mark) keeps its own userEdited — the user's value always wins.
  for (const fid of reviewPrefilledIds[type] || []) {
    const el = document.getElementById(fid); if (!el) continue;
    if (el.dataset.reviewPrefill) {
      delete el.dataset.userEdited; delete el.dataset.explicitBlank;
      if (/-(city|state)$/.test(fid)) { if (el.value) el.dataset.autoFilled = '1'; else delete el.dataset.autoFilled; }
      else if (el.value) el.dataset.fromSaved = el.value;   // review round 18: the box still holds the saved deal's figure, not DealFit's (bottomLine.js showAssumed)
    }
    delete el.dataset.reviewPrefill;
  }
  reviewPrefilledIds[type] = [];
  if (type === 'flip') { const s = document.getElementById('self-reno'); if (s && s.dataset) delete s.dataset.reviewPrefill; }   // DF-P1
  if (type === 'flip' && typeof setFlipSavedSources === 'function') setFlipSavedSources(null);   // F3: the tags leave with the review
}
// 3.5.1 "Share as a wholesaler": the buyer's price was changed in the sheet, so the saved deal is run again at that price
// through the SAME steps a person takes by hand (Review & Re-analyze, Analyze, Update Saved Deal). Nothing is recalculated
// off-screen. If the analyzer refuses the inputs, the person is left on it, in review, to finish by hand.
const WS_PRICE_FIELD = { flip: 'f-ask', rental: 'v-price', ltr: 'l-price', brrr: 'b-price' };
async function wsRerunDeal(id, price) {
  // Another deal part-way through a review is never dropped for this (its unsaved edits would be lost, review finding).
  const rid = getReviewingDealId();
  if (rid != null && rid !== id) return { ok: false, at: 'pipeline', why: 'review' };
  const r = reviewDeal(id);
  if (!r || r.status !== 'reviewing') return { ok: false, at: 'pipeline', why: 'missing' };
  const el = document.getElementById(WS_PRICE_FIELD[r.type]);
  if (!el || !(price > 0)) return { ok: false, at: 'analyzer', why: 'inputs' };
  el.value = Math.round(price).toLocaleString('en-US');
  el.dispatchEvent(new Event('input', { bubbles: true }));
  ({ flip: analyzeFlipValidated, rental: analyzeRentalValidated, ltr: analyzeLtrValidated, brrr: analyzeBrrrValidated })[r.type]();
  if (!currentResultFor(r.type)) return { ok: false, at: 'analyzer', why: 'inputs' };
  const s = await saveDeal(r.type);
  if (!s || s.status !== 'saved') return { ok: false, at: 'analyzer', why: 'save' };
  showPage('pipeline', document.querySelector('.nav-btn[data-tab="pipeline"]'));
  return { ok: true };
}
// Deleting the deal under review ends the review (pipeline.js owns the delete).
onDealReviewEnded((type) => { if (type) { exitReviewUI(type); releaseReviewProtection(type); } });
// 3.5.2: a form filled from a shared link (reviewDeal's `shared`) leaves that state when its deal is saved as the visitor's
// own or the form is cleared: the banner goes and the prefill protection is released, exactly as at the end of a review
// (left in place it froze City / State on the next property typed into the form; review, 2026-12-22).
// The state is the mark on the form's own banner (set in reviewDeal, removed in exitReviewUI): no module state to keep in step.
function endSharedForm(type) { const b = document.getElementById(type + '-review-banner'); if (!b || !b.dataset || !b.dataset.shared) return; exitReviewUI(type); releaseReviewProtection(type); }
onNewDealSaved(endSharedForm);

// ─── Stale-result indicator (owner law 2026-09-05) ───────────────────────────
// After a successful Analyze, changing any material underwriting input marks
// the visible analysis STALE: nothing is recalculated silently, the prior
// result is not erased, and a notice makes it obvious the numbers reflect the
// prior inputs. Pressing Analyze clears the state. The truth is a SIGNATURE of
// the form taken at Analyze time, so programmatic writers (market presets,
// band defaults, the repair estimator) count too, and reverting a change by
// hand un-stales the result. Shared by all four analyzers; coexists with
// Review & Re-analyze (a review hides the result and drops the watch; an
// Analyze inside a review re-arms it; Save / Update refuse while stale).
const STALE_FIELDS = Object.fromEntries(Object.entries(REVIEW_FIELDS).map(([t, rows]) =>
  [t, rows.map(r => r[0]).concat(SELF_ID[t] ? [SELF_ID[t]] : [])]));   // address included: the saved record + handoff carry it
const staleSignature = { flip: null, rental: null, ltr: null, brrr: null };   // null = no watch armed
const _presetMarket = { flip: null, rental: null, ltr: null, brrr: null };    // C2 T1: the market whose preset each analyzer last applied
const DEAL_MARKET_SELECT = { flip: 'f-deal-market', rental: 'v-deal-market', ltr: 'l-deal-market', brrr: 'b-deal-market' };   // owner UX item 8: changing the deal's market stales its result
function formSignature(type) {
  const dmSel = typeof DEAL_MARKET_SELECT !== 'undefined' ? DEAL_MARKET_SELECT[type] : null;   // sliced test pages lack it
  return (STALE_FIELDS[type] || []).concat(dmSel ? [dmSel] : []).map(id => {
    const e = document.getElementById(id);
    if (!e) return '';
    // value AND checked for every field — toggles count, and a stub without a
    // `type` still signs correctly.
    return String(e.value) + '|' + (e.checked ? '1' : '0');
  }).join('');
}
function setStaleUI(type, on) {
  const res = document.getElementById(RESULTS_ID[type]);
  if (res) res.classList.toggle('is-stale', !!on);
  // DF-UX UX-05: while Fix & Flip shows a result (current or stale) the result itself carries the one recalculation action
  // ("Update results" in the stale notice), so the separate Analyze button above is not repeated.
  if (type === 'flip') { const pg = document.getElementById('page-flip'); if (pg && pg.classList) pg.classList.toggle('uw-has-result', staleSignature.flip != null && !!res && res.style.display !== 'none'); }
  const note = document.getElementById(type + '-stale');
  if (note) note.style.display = on ? '' : 'none';
  // The prior-input analysis must not be handed off or explored from the
  // keyboard either: disable the funding trigger + guidance affordance
  // (re-rendered / re-enabled by the next Analyze).
  for (const id of [type + '-funding-btn-trigger', type === 'flip' ? 'fv-whatif' : type === 'ltr' ? 'lv-whatif' : null]) {
    if (!id) continue;
    const b = document.getElementById(id);
    if (!b) continue;
    b.disabled = !!on;
    if (on) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled');
  }
}
function isStale(type) { return staleSignature[type] != null && formSignature(type) !== staleSignature[type]; }
function refreshStale(type) { if (staleSignature[type] == null) return; setStaleUI(type, isStale(type)); }
function refreshStaleAll() { for (const t of Object.keys(staleSignature)) refreshStale(t); }
function clearStaleWatch(type) { staleSignature[type] = null; setStaleUI(type, false); }
// Called by the validated Analyze wrappers: arm the watch on a rendered result,
// drop it when the analysis did not run (validation abort, 9+ referral).
function syncStaleWatch(type, result) {
  const res = document.getElementById(RESULTS_ID[type]);
  const shown = !!result && !!res && res.style.display !== 'none';
  if (shown) { staleSignature[type] = formSignature(type); setStaleUI(type, false);
    if (typeof _chosenSlot !== 'undefined') _chosenSlot = _activeSlot; }   // 3.5.27 (recheck 21): the region analyzed on is the choice, so signing in never swaps it under a finished result
  else { clearStaleWatch(type); CLEAR_RESULT[type](); }   // no rendered result → nothing saveable either
}
for (const [type, containerId] of Object.entries({ flip: 'page-flip', rental: 'rental-view-str', ltr: 'rental-view-ltr', brrr: 'rental-view-brrr' })) {
  const c = document.getElementById(containerId);
  if (!c) continue;
  c.addEventListener('input',  () => refreshStale(type));
  c.addEventListener('change', () => refreshStale(type));
}
// The flip guide's "Use DealFit midpoint" re-runs the analysis itself (flip.js
// adoptDealFitTarget, registered first); re-sign after it so the fresh result is
// not read as stale.
const fgAdopt = document.getElementById('fg-adopt');
if (fgAdopt) fgAdopt.addEventListener('click', () => syncStaleWatch('flip', getLastFlipResult()));

// ─── Wave A · A1: structured City / State, auto-filled from the address ──────
// Owner/GPT ruling 2026-09-06. The address stays free text; the City and State
// inputs beside it are what the CPC handoff sends. They are filled from the
// hardened parser ONLY while the user has not touched them (a trusted keystroke
// — including clearing the field — marks them userEdited and they are never
// written again until Clear & New Deal or a review prefill), and only with a
// confident parse (prefer blank over wrong). An auto-filled value is re-derived
// on every address edit, and withdrawn when the address stops parsing.
const ADDRESS_PREFIXES = ['f', 'v', 'l', 'b'];
function autofillAddressComponents(prefix) {
  const addr = document.getElementById(prefix + '-addr'), city = document.getElementById(prefix + '-city'), state = document.getElementById(prefix + '-state');
  if (!addr || !city || !state) return;
  const parsed = parseCityState(addr.value || '');
  const fill = (el, v) => {
    if (el.dataset.userEdited || el.dataset.explicitBlank) return;   // the user's own value (or clearing, this session or in the saved record) always wins
    if (v) { el.value = v; el.dataset.autoFilled = '1'; }
    else if (el.dataset.autoFilled) { el.value = ''; delete el.dataset.autoFilled; }   // withdraw a stale auto-fill only
  };
  fill(city, parsed.city || '');
  fill(state, parsed.state || '');
  const zip = document.getElementById(prefix + '-zip');
  if (zip) { const z = parsed.state ? zipFromAddress(addr.value || '') : ''; const zs = z && CPZ.zipState ? CPZ.zipState(z) : null; fill(zip, z && (!zs || zs === parsed.state) ? z : ''); }   // DF-LOCATION: only from a confident parse (never a bare trailing number), and only when the ZIP agrees with the state
}
function wireAddressComponents(prefix) {
  const addr = document.getElementById(prefix + '-addr'), city = document.getElementById(prefix + '-city'), state = document.getElementById(prefix + '-state');
  if (!addr || !city || !state) return;
  const markUser = (el) => (e) => { if (!e || e.isTrusted) { el.dataset.userEdited = '1'; delete el.dataset.autoFilled; delete el.dataset.explicitBlank; delete el.dataset.reviewPrefill; } };
  city.addEventListener('input', markUser(city));
  state.addEventListener('input', markUser(state));
  for (const id of [prefix + '-county', prefix + '-zip']) { const el = document.getElementById(id); if (el) el.addEventListener('input', markUser(el)); }
  // A real keystroke in the ADDRESS during a saved-deal review hands a City / State
  // the review PREFILL owns back to the parser: the pair was derived from the address
  // being replaced, and left protected it froze "Charlotte, NC" under a Myrtle Beach
  // address into the result, the record and the CPC handoff (verification corrective,
  // pass 5). A City the user typed (no reviewPrefill mark) and an explicit blank
  // carried by the record (no userEdited mark) are untouched — the user's own wins.
  const releasePrefillOwned = (e) => {
    if (e && !e.isTrusted) return;
    delete addr.dataset.reviewPrefill;   // a retyped address is the user's own, like any other field
    for (const el of [city, state, document.getElementById(prefix + '-zip')].filter(Boolean)) {
      if (el.dataset.reviewPrefill && el.dataset.userEdited) { delete el.dataset.userEdited; delete el.dataset.reviewPrefill; if (el.value) el.dataset.autoFilled = '1'; }
    }
  };
  addr.addEventListener('input',  (e) => { releasePrefillOwned(e); autofillAddressComponents(prefix); });
  addr.addEventListener('change', (e) => { releasePrefillOwned(e); autofillAddressComponents(prefix); });
  // A value already present before this module ran (form restore, fast typing) is the user's.
  for (const el of [city, state]) if (el.value !== '') el.dataset.userEdited = '1';
  if (addr.value) autofillAddressComponents(prefix);
}
ADDRESS_PREFIXES.forEach(wireAddressComponents);

// ─── Clear & New Deal law (owner decision 2026-09-05) ────────────────────────
// "Clear & New Deal" starts a GENUINELY fresh analyzer state: the previous
// deal's user-protection must not survive the clear. Every field of the
// analyzer drops its userEdited / autoFilled marks and returns to its HTML
// default (the per-type clear below still blanks its own fields and owns the
// toggles/selects); the band memory is re-seeded from the default unit count.
// The normal new-deal initialization that follows — per-type values, market
// preset, repair estimator — then applies exactly as on first load. This never
// forces a preset by itself; it only restores preset eligibility.
function resetAnalyzerProtection(type) {
  const ids = (REVIEW_FIELDS[type] || []).map(r => r[0]).concat(SELF_ID[type] ? [SELF_ID[type]] : []);
  for (const id of ids) {
    const el = document.getElementById(id);
    if (!el) continue;
    delete el.dataset.userEdited;
    delete el.dataset.autoFilled;
    delete el.dataset.explicitBlank;   // A1: a cleared City / State from a reviewed record is released with the rest
    delete el.dataset.reviewPrefill;
    delete el.dataset.fromSaved;
    delete el.dataset.zeroEntered;     // RF-P1 legacy-zero correction / 7j: a fresh form carries no entry provenance
    if (el.type === 'checkbox' || el.tagName === 'SELECT' || el.options) continue;   // per-type clear owns these
    if (/addr$/.test(id)) continue;                                                  // per-type clear blanks the address
    el.value = el.defaultValue != null ? String(el.defaultValue) : '';
    refreshMask(el);
  }
  const unitsEl = document.getElementById(type === 'ltr' ? 'l-units' : type === 'brrr' ? 'b-units' : '');
  if (unitsEl) unitsEl.dataset.band = propertyBand(parseNumOpt(unitsEl.value));
}

// ─── Clear & New Deal ─────────────────────────────────────────────────────────

// B: every field a saved deal can fill returns to the analyzer default (not just the identifying
// ones Clear & New Deal resets), then Clear & New Deal clears the result, name, notes and review mode
// and re-applies the market presets.
function clearForeignAnalyzer(type) {
  for (const [fid, , kind] of REVIEW_FIELDS[type] || []) reviewResetField(fid, kind);
  clearNewDeal(type);
}

function clearNewDeal(type) {
  rfForgetCarry(type);        // Rapid Fire: a cleared form drops its "from Rapid Fire" line
  if (typeof rentalDM === 'function' && type in rentalDM()) { rentalDM()[type] = null; const s = document.getElementById({ ltr: 'l', brrr: 'b', rental: 'v' }[type] + '-deal-market'); if (s) { s.value = ''; delete s.dataset.chosen; } }   // 2026-12-10: a new deal starts on the selected region
  analyzerOwner[type] = '';   // B: a cleared form holds no account's saved deal
  // Saved-deal review: clearing the form ends a pending review for THIS
  // analyzer (the snapshot was never touched) and releases the prefill
  // protection so market presets and band defaults apply to the next deal.
  if (typeof endSharedForm === 'function') endSharedForm(type);   // 3.5.2 (sliced test pages run this routine alone)
  releaseReviewProtection(type);
  clearStaleWatch(type);
  resetAnalyzerProtection(type);
  { const rid = getReviewingDealId(); const rd = rid != null ? getDeals().find(d => d.id === rid) : null; if (rid != null && (!rd || rd.type === type)) cancelDealReview(type); }
  if (type === 'flip') {
    if (typeof resetLoanMode === 'function') resetLoanMode();   // review r1 H1
    ['f-addr','f-city','f-state','f-county','f-zip','f-ask','f-arv','f-rep','sqft','f-lev-p','f-lev-r'].forEach(id => {
      const el = document.getElementById(id);
      if (el) { el.value = ''; delete el.dataset.userEdited; delete el.dataset.autoFilled; }
    });
    document.getElementById('f-hold').value   = 5;
    document.getElementById('f-cc1').value    = 2;
    document.getElementById('f-cc2').value    = 6;   // owner decision 2026-12-10: 6% planning default
    document.getElementById('f-carry').value  = '';   // 2026-12-10: refreshed below to this property's estimate
    ['f-hold','f-carry'].forEach(id => { const el = document.getElementById(id); if (el) { delete el.dataset.userEdited; delete el.dataset.holdTyped; } });
    // Task 3: clear user-edited flag so renderMarketSlots resets target to market default
    const targetEl = document.getElementById('f-target');
    if (targetEl) { delete targetEl.dataset.userEdited; targetEl.value = '40,000'; }
    document.getElementById('self-reno').checked = false; // item 7: default unchecked (70% rule)
    { const s = document.getElementById('self-reno'); if (s.dataset) delete s.dataset.reviewPrefill; }   // DF-P1
    { const s = document.getElementById('f-ptype'); if (s) s.value = ''; const u = document.getElementById('f-units'); if (u) u.value = ''; }   // A4: unknown again
    resetFlip();
    { const s = document.getElementById('f-deal-market'); if (s) { s.value = ''; delete s.dataset.chosen; } if (typeof setFlipDealMarket === 'function') setFlipDealMarket(null); }   // 2026-12-10: a new deal starts on the selected region
    renderMarketSlots('flip-slots', 'flip');
    if (typeof refreshDealMarketNote === 'function') { try { refreshDealMarketNote(); } catch { /* sliced test pages */ } }
    const btn = document.getElementById('flip-save-btn');
    if (btn) { btn.textContent = 'Save'; btn.classList.remove('saved'); }
    document.getElementById('flip-deal-name').value = '';
    document.getElementById('flip-notes').value     = '';
    calcRepair();
    for (const id of ['f-h-tax', 'f-h-ins', 'f-h-util', 'f-h-misc']) { const el = document.getElementById(id); if (el) { el.value = ''; delete el.dataset.userEdited; delete el.dataset.reviewPrefill; } }   // 2026-12-10: the itemized holding inputs go with the deal
    if (typeof setFlipHoldingFrozen === 'function') setFlipHoldingFrozen(false);   // a fresh form is no saved deal
    try { holdReplacedNote(''); } catch { /* sliced test pages */ }
    if (typeof refreshFlipHolding === 'function') refreshFlipHolding();   // 2026-12-10: the fresh form's holding cost is this property's estimate
    if (typeof uwRefresh === 'function') uwRefresh();   // final review A: the live result empties with the form
    if (typeof uwShow === 'function') uwShow(1);   // DF-UX UX-08: a new deal starts at Step 1
    updateCarryTotal();
    if (typeof refreshFinNote === 'function') refreshFinNote();   // audit 2026-12-10: percentage financing cleared → the loan box is editable again
    refreshFlipSummaries();   // DF-P1: collapsed section summaries follow the cleared form
  } else if (type === 'ltr') {
    ['l-addr','l-city','l-state','l-county','l-zip','l-price','l-rent','l-tax','l-ins'].forEach(id => {
      const el = document.getElementById(id);
      if (el) { el.value = ''; delete el.dataset.userEdited; delete el.dataset.autoFilled; }
    });
    const lt = document.getElementById('l-self-manage-toggle'); if (lt) { lt.checked = false; if (typeof updateSelfManageFor === 'function') updateSelfManageFor('l'); }
    resetLtr();
    renderMarketSlots('ltr-slots', 'ltr');
    const btn = document.getElementById('ltr-save-btn');
    if (btn) { btn.textContent = 'Save'; btn.classList.remove('saved'); }
    const dn = document.getElementById('ltr-deal-name'); if (dn) dn.value = '';
  } else if (type === 'brrr') {
    ['b-addr','b-city','b-state','b-county','b-zip','b-price','b-rehab','b-arv','b-rent','b-acqloan','b-tax','b-ins'].forEach(id => {
      const el = document.getElementById(id);
      if (el) { el.value = ''; delete el.dataset.userEdited; delete el.dataset.autoFilled; }
    });
    const bt = document.getElementById('b-self-manage-toggle'); if (bt) { bt.checked = false; if (typeof updateSelfManageFor === 'function') updateSelfManageFor('b'); }
    resetBrrr();
    renderMarketSlots('brrr-slots', 'brrr');
    const btn = document.getElementById('brrr-save-btn');
    if (btn) { btn.textContent = 'Save'; btn.classList.remove('saved'); }
    const dn = document.getElementById('brrr-deal-name'); if (dn) dn.value = '';
  } else {
    ['v-addr','v-city','v-state','v-county','v-zip','v-price','v-rent'].forEach(id => {
      const el = document.getElementById(id);
      if (el) { el.value = ''; delete el.dataset.userEdited; delete el.dataset.autoFilled; }
    });
    { const o = document.getElementById('v-occ'); if (o) delete o.dataset.userEdited; }
    document.getElementById('v-down').value          = 20;
    document.getElementById('v-occ').value            = 65;
    document.getElementById('v-mgmt').value           = 3;
    document.getElementById('v-pm').value             = 0;
    document.getElementById('v-tax').value            = '5,500';
    document.getElementById('v-maint').value          = '3,000';
    document.getElementById('v-furnish').value        = '15,000';
    { const h = document.getElementById('v-hoa'); if (h) h.value = '0'; }   // Wave A · A2: explicit $0 default (confirmed no HOA)
    { const s = document.getElementById('v-ptype'); if (s) s.value = ''; const u = document.getElementById('v-units'); if (u) u.value = ''; }   // A4: unknown again
    document.getElementById('v-target').value         = 6;
    document.getElementById('v-interest-rate').value  = 6.75;
    document.getElementById('self-manage-toggle').checked = false; // default: hired PM
    updateSelfManage();
    resetRental();
    renderMarketSlots('rental-slots', 'rental');
    const btn = document.getElementById('rental-save-btn');
    if (btn) { btn.textContent = 'Save'; btn.classList.remove('saved'); }
    document.getElementById('rental-deal-name').value = '';
    document.getElementById('rental-notes').value     = '';
    const hint = document.getElementById('rent-range-hint');
    if (hint) hint.style.display = 'none';
    if (typeof syncNightly === 'function') syncNightly();
  }
  // A6: a fresh deal starts with no validation state — marks, live region and the
  // range/incomplete error box all go. Runs AFTER the values above are reset so
  // the value-based mask rule in clearBlockingMarks sees the fresh values, not
  // the malformed text the user just abandoned (verification correctives, pass 2 + 3).
  { const prefix = type === 'rental' ? 'rental' : type; clearBlockingMarks(prefix); const box = document.getElementById(prefix + '-input-errors'); if (box) { box.innerHTML = ''; box.style.display = 'none'; } }
  try { refreshLocation({ flip: 'f', rental: 'v', ltr: 'l', brrr: 'b' }[type]); } catch { /* sliced test pages */ }   // DF-LOCATION: a cleared form shows the empty-location hint
}

// ─── Picker market list (flip+str only, derived from full ALL_MARKETS) ────────

const _pickerEligible = PICKER_ALL.filter(m =>
  m.types && (m.types.includes('flip') || m.types.includes('str') || m.types.includes('ltr'))
);
// De-dupe "City ST" twins: when a base slug and its "-str" sibling are both
// eligible (e.g. charleston-sc + charleston-sc-str render as two identical
// rows), keep only the base — getStrMarket()/the hint resolve its -str data.
const _eligibleIds = new Set(_pickerEligible.map(m => m.id));
const PICKER_MARKETS = _pickerEligible.filter(m =>
  !(m.id.endsWith('-str') && _eligibleIds.has(m.id.slice(0, -4)))
);

// Helper: strip state code from display name for slot button
// "Charlotte NC" → "Charlotte" | "West Palm Beach FL" → "West Palm Beach"
function slotDisplayName(fullName) {
  const clean = fullName.replace(/\s*⚠.*$/, '').trim(); // strip ⚠️ if present
  const parts = clean.split(' ');
  return parts.slice(0, -1).join(' ') || clean; // strip last word (state code)
}

// ─── Active slot state (tracks which slot drives analysis; persisted) ─────────

let _activeSlot = (() => {
  const v = parseInt(localStorage.getItem('activeSlot'), 10);
  return Number.isInteger(v) && v >= 0 && v < 6 ? v : 0;
})();
// 3.5.27 (review 21): the region the person chose in THIS window. A plan that drops shows the first region; when the plan comes
// back (a preview ends, a plan check recovers) the choice returns by itself. Kept per window: a tap in another one never moves this one.
let _chosenSlot = _activeSlot;

function setActiveSlot(i) {
  _activeSlot = _chosenSlot = i;
  if (typeof noteActiveSlot === 'function') noteActiveSlot(i);
  try { localStorage.setItem('activeSlot', String(i)); } catch {}
}

// ─── Market slot rendering — 6-slot 3+3 grid ─────────────────────────────────

function renderMarketSlots(containerId, tabType) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const unlocked = getUnlockedSlotCount();

  // Guard a restored/stale active slot: must be unlocked AND populated, else
  // fall back to the primary (slot 0) so the highlight/presets are never wrong.
  _activeSlot = _chosenSlot < unlocked && getMarketForSlot(_chosenSlot) ? _chosenSlot : 0;
  if (typeof noteActiveSlot === 'function') noteActiveSlot(_activeSlot);   // 3.5.26: labels, deal names and saved deals follow the region shown here
  if (typeof nameDefaultMarketOptions === 'function') nameDefaultMarketOptions();

  // Build 6 slot buttons using per-slot storage keys
  const html = [];
  for (let i = 0; i < 6; i++) {
    const marketId = getMarketForSlot(i);

    if (i < unlocked) {
      if (marketId) {
        const fullLabel = getMarketLabel(marketId);   // "Charlotte, NC" format
        const cityOnly  = slotDisplayName(fullLabel.replace(', ', ' ')); // "Charlotte NC" → "Charlotte"
        const isActive  = (i === _activeSlot);
        const slotClass = isActive ? 'slot-active' : 'slot-filled';
        html.push(`<button class="market-slot ${slotClass}" onclick="handleSlotClick(${i},'${marketId}')" data-slot="${i}" title="${fullLabel}">${cityOnly}</button>`);
      } else {
        const placeholder = i === 0 ? 'Pick Market' : 'Region ' + (i + 1);
        html.push(`<button class="market-slot slot-empty" onclick="handleSlotClick(${i},'')" data-slot="${i}">${placeholder}</button>`);
      }
    }
    // Design-system wave (banked UX item 3, upsell timing): slots the plan does
    // not unlock are no longer drawn as locked tiles. A starter used to meet four
    // "🔒 Region" tiles before using the product at all.
  }
  // One quiet line instead, and only after the visitor has run a first analysis.
  // It opens the same region upgrade path the locked tiles did (handleLockedSlot).
  // Review finding 9: an account whose plan no longer unlocks a slot that still
  // holds a market (a downgrade) sees the line at once — the markets are not lost.
  if (unlocked < 6) {
    let heldBeyond = false;
    for (let i = unlocked; i < 6; i++) if (getMarketForSlot(i)) { heldBeyond = true; break; }
    html.push(`<button type="button" class="slot-more" onclick="handleLockedSlot(${unlocked + 1})"${hasAnalyzedOnce() || heldBeyond ? '' : ' hidden'}>More regions with ${getActiveTier() === 'investor' ? 'Pro' : 'Investor'}</button>`);
  }

  container.innerHTML = html.join('');
  if (typeof syncDealMarketsToPlan === 'function') syncDealMarketsToPlan();   // wave 2026-12-13: a deal's market status follows the plan as it is now

  // Auto-load the active slot's preset on render
  const activeId = getMarketForSlot(_activeSlot);
  // Commercial C2 device-test finding T1 (2026-11-25): a re-render for the SAME market (sign-in's market
  // hydration, a sub-tab switch, a re-tap of the active slot) used to re-run the preset, which late-fills a
  // still-empty, untyped field from a value typed since (LTR/BRRR tax = price or ARV × the market rate). That
  // silently made a live result stale, so the save waiting for sign-in was refused ("Inputs changed").
  // While a result is live (its stale watch is armed) and the market has not changed, the preset is not
  // re-applied: the inputs behind the result the person is looking at stay as they were. A different market,
  // Clear & New Deal (clears the watch first) and every render without a live result behave as before.
  if (!activeId) _presetMarket[tabType] = null;   // no market: the next one is always applied
  // C2 exact-final r2 E-1 (fix 2026-12-14): while a save waits for sign-in on THIS analyzer, a market change that the sign-in
  // brings (a tool-link visitor with no market, or a device market that differs from the account's) also keeps the analysed
  // inputs. The new market is adopted without applying its preset, so the waiting save is not refused as "Inputs changed".
  let resumeHolds = false;
  try { resumeHolds = !!activeId && _resumeArmed && staleSignature[tabType] != null && pendingSave.peek()?.type === tabType; } catch { resumeHolds = false; }   // _resumeArmed is declared further down
  const keepInputs = !!activeId && staleSignature[tabType] != null && (_presetMarket[tabType] === activeId || resumeHolds);
  if (activeId && keepInputs) {
    if (resumeHolds && _presetMarket[tabType] !== activeId) {   // E-1: the market is adopted; its preset is not applied
      // Review r1 L1 (fix 2026-12-14): the waiting save keeps the figures the person analysed, so it must also keep the market
      // those figures came from (none, when they were DealFit's defaults). The live result carries it as its dealMarket, which the
      // save stamps (pipeline.js), instead of the market the sign-in brought. Same object, so the resume's identity check holds.
      const prev = _presetMarket[tabType];
      try { const r = currentResultFor(tabType); if (r && !r.dealMarket) { r.dealMarket = prev ? { id: prev, regionalOnly: false } : { id: null, regionalOnly: true }; e1Kept().add(r); } } catch { /* no live result */ }
      _presetMarket[tabType] = activeId;
      const note = getMarketLabel(activeId) + ' is now your selected market. This deal keeps the figures you analysed, not ' + getMarketLabel(activeId) + '’s estimates.';
      _toastCarry = { text: note, until: Date.now() + 15000 };   // re-check r2 N1: the save confirmation that follows carries it
      try { if (typeof showToast === 'function') showToast(note, 5200); } catch { /* sliced test pages */ }
    }
    const el = container.querySelector('[data-slot="' + _activeSlot + '"]');
    if (el) el.classList.add(tabType === 'flip' ? 'active' : 'slot-active');   // what the preset call would add
    if (tabType === 'rental') updateRentRangeHint(activeId);                    // display only
  } else if (activeId) {
    _presetMarket[tabType] = activeId;
    const el = container.querySelector('[data-slot="' + _activeSlot + '"]');
    if (tabType === 'flip') {
      { const dm = typeof getFlipDealMarket === 'function' ? getFlipDealMarket() : null;   // 2026-12-10: a market chosen for this deal wins over the slot
        if (dm) setFlipPreset(dm.id, el, { regionalOnly: dm.regionalOnly }); else setFlipPreset(activeId, el); }
    } else if (tabType === 'ltr') {
      { const dm = typeof rentalDM === 'function' ? rentalDM().ltr : null; if (dm) setLtrPreset(dm.id, el, { regionalOnly: dm.regionalOnly }); else setLtrPreset(activeId, el); }   // 2026-12-10 per-deal market
      if (typeof refreshRentalTax === 'function') refreshRentalTax('ltr');
    } else if (tabType === 'brrr') {
      { const dm = typeof rentalDM === 'function' ? rentalDM().brrr : null; if (dm) setBrrrPreset(dm.id, el, { regionalOnly: dm.regionalOnly }); else setBrrrPreset(activeId, el); }   // 2026-12-10 per-deal market
      if (typeof refreshRentalTax === 'function') refreshRentalTax('brrr');
    } else {
      { const dm = typeof rentalDM === 'function' ? rentalDM().rental : null;   // 2026-12-10 per-deal market: a market without plan data keeps DealFit's defaults (STR has no regional figures)
        if (!(dm && dm.regionalOnly)) { setRentalPreset(dm ? dm.id : activeId, el); updateRentRangeHint(dm ? dm.id : activeId); } }
    }
  } else if (tabType === 'flip') {
    // M-1: the repair estimator's ranges are module state in repair.js, and the
    // ONLY writer was setFlipPreset — reachable just now, inside `if (activeId)`.
    // So updateRepairRangesForMarket's own `else { _ranges = DEFAULT_RANGES }`
    // branch was unreachable whenever the active market went away: clear the
    // slot, or lose it to a tier downgrade or sign-out that locks it while slot 0
    // is empty, and the chips read "Pick Market" while the estimator kept serving
    // the departed market's bands — and kept auto-filling Repair Costs from them.
    // Calling it with null on the empty path makes that reset reachable.
    updateRepairRangesForMarket(null);
  }
}

// First-analysis marker for upsell timing — app-feature copy only (more market
// regions); nothing about funding, loan access or terms depends on it.
function hasAnalyzedOnce() {
  try { return localStorage.getItem('df.analyzedOnce') === '1'; } catch { return false; }
}
function markAnalyzedOnce(result) {
  if (!result || hasAnalyzedOnce()) return;
  try { localStorage.setItem('df.analyzedOnce', '1'); } catch {}
  document.querySelectorAll('.slot-more').forEach(b => { b.hidden = false; });
}

// Render the shared market slots into every analyzer's container (hidden ones are
// guarded). Keeps the active-market highlight + presets in sync across all tabs.
function renderAllSlots() {
  renderMarketSlots('flip-slots',   'flip');
  renderMarketSlots('rental-slots', 'rental');
  renderMarketSlots('ltr-slots',    'ltr');
  renderMarketSlots('brrr-slots',   'brrr');
  refreshStaleAll();   // presets may have rewritten inputs after an Analyze
}

// ─── Slot click handler — Task 5 logic ───────────────────────────────────────

function handleSlotClick(slotIndex, currentMarketId) {
  const tier = getActiveTier();

  // LOCKED slot (3–6) — open upgrade modal
  // (Handled via handleLockedSlot, but guard here in case)

  // EMPTY slot — open picker with no confirmation
  if (!currentMarketId) {
    openMarketPicker(slotIndex, false);
    return;
  }

  // POPULATED + NOT ACTIVE → silently switch active market, show toast, no popup
  if (slotIndex !== _activeSlot) {
    setActiveSlot(slotIndex);
    const label = getMarketLabel(currentMarketId);
    renderAllSlots();
    showToast('Switched to ' + label);
    return;
  }

  // POPULATED + ALREADY ACTIVE → replace flow
  // Track E: replacing an OCCUPIED slot always warns first — Pro included.
  // This is an accidental-change guard, NOT a cooldown/cap: Pro keeps
  // unlimited switching, and switching BETWEEN configured slots above stays
  // the instant fade. Saved deals keep their own underwritten region.
  if (tier === 'pro') {
    const label = getMarketLabel(currentMarketId);
    const msgEl = document.getElementById('market-confirm-text');
    if (msgEl) msgEl.textContent =
      `Replace ${label}? Choosing another region will replace this market slot. ` +
      `Deals already underwritten in ${label} will keep their saved region.`;
    const confirmBtn = document.querySelector('#modal-market-confirm .btn-confirm');
    if (confirmBtn) confirmBtn.textContent = 'Choose another region';
    _pendingSlotChange = slotIndex;
    openModal('modal-market-confirm');
    return;
  }

  // Check if currently locked from a recent change
  // Wave A · A7 (owner/GPT ruling 2026-09-06): the copy states the actual
  // entitlement law — a wait between changes to a USED slot (starter 30 d /
  // investor 14 d / pro none), the slot counts (2 / 4 / 6), and the fact that an
  // upgrade re-evaluates the current lock under the new tier (server
  // set_user_market and client isSlotLocked both read the cooldown from the
  // CURRENT tier at evaluation time). App features only — never funding treatment.
  if (isSlotLocked(slotIndex)) {
    slotLockedToast(slotIndex);
    return;
  }

  // Show cooldown confirmation before replacing this slot's market
  const willLockUntil = slotWillLockUntilDate();
  const msgEl = document.getElementById('market-confirm-text');
  if (msgEl) {
    msgEl.textContent = tier === 'investor'
      ? `Changing this Market Region starts a 14-day wait before this slot can change again — your next change opens ${willLockUntil}. Pro removes the wait and gives you 6 region slots. Upgrading re-checks this lock under your new plan. Continue?`
      : `Changing this Market Region starts a 30-day wait before this slot can change again — your next change opens ${willLockUntil}. Investor shortens the wait to 14 days and gives you 4 region slots; Pro removes the wait and gives you 6. Upgrading re-checks this lock under your new plan. Continue?`;
  }
  const confirmBtn2 = document.querySelector('#modal-market-confirm .btn-confirm');
  if (confirmBtn2) confirmBtn2.textContent = 'Continue';
  _pendingSlotChange = slotIndex;
  openModal('modal-market-confirm');
}

let _pendingSlotChange = -1;

// A7 locked-slot copy, shared by the local check above and the server refusal
// path in pickerSelectMarket (A9) so both read the same lock date.
function slotLockedToast(slotIndex) {
  const tier = getActiveTier();
  const lockedUntil = slotLockedUntilDate(slotIndex);
  showToast(tier === 'investor'
    ? `This slot is locked until ${lockedUntil}. Pro removes the wait.`
    : `This slot is locked until ${lockedUntil}. Investor shortens the wait to 14 days; Pro removes it.`);
}

function confirmMarketChange() {
  closeModal('modal-market-confirm');
  if (_pendingSlotChange < 0) return;
  openMarketPicker(_pendingSlotChange, false, true /* isChange */);
}

// ─── Locked slot click ────────────────────────────────────────────────────────

function handleLockedSlot(slotNumber) {
  configureUpgradeModal('region');
  openModal('modal-upgrade');
}

// ─── Market picker ─ input lives in header, only #picker-results is replaced ──

let _pickerSlot      = 0;
let _pickerIsChange  = false;
let _pickerIsFirst   = false;
let _pickerState     = null;
let _pickerStateMap  = null;   // lazy-built once

function openMarketPicker(slotIndex, isFirstLaunch, isChange = false) {
  _pickerSlot     = slotIndex;
  _pickerIsFirst  = isFirstLaunch;
  _pickerIsChange = isChange;
  _pickerState    = null;

  const backdrop  = document.getElementById('modal-market-picker');
  const cancelRow = document.getElementById('picker-cancel-row');
  const search    = document.getElementById('picker-search');

  const cancelBtn = document.getElementById('picker-cancel-btn');
  if (isFirstLaunch) {
    backdrop.dataset.required = 'true';
    if (cancelRow) cancelRow.style.display = 'flex';   // always escapable — never brick the app
    if (cancelBtn) cancelBtn.textContent = 'Skip for now — pick a market later';
    _pickerSetTitle('Where do you invest?', PICKER_INTRO);
  } else {
    delete backdrop.dataset.required;
    if (cancelRow) cancelRow.style.display = 'flex';
    if (cancelBtn) cancelBtn.textContent = 'Cancel';
    _pickerSetTitle('Choose a State');
  }

  if (search) search.value = '';

  const map = getPickerStateMap();
  _pickerRenderStateList(Object.keys(map).sort());
  openModal('modal-market-picker');
}

// Dismiss the picker. On first launch, remember the skip so onboarding doesn't
// re-gate every load — the analyzer just uses regional defaults until a market
// is chosen from the slots.
function pickerCancel() {
  if (_pickerIsFirst) localStorage.setItem('onboardingSkipped', '1');
  closeModal('modal-market-picker');
}

// ─── Helper: extract state code from market name ("Charlotte NC" → "NC") ──────
function marketStateCode(m) {
  const clean = m.name.replace(/\s*⚠.*$/, '').trim();
  return clean.split(' ').pop();
}

// ─── Helper: display name for picker market items ─────────────────────────────
function pickerMarketDisplay(m) {
  return m.name.replace(/\s*⚠.*$/, '').trim();
}

// ─── Lazy-built state map ─────────────────────────────────────────────────────
function getPickerStateMap() {
  if (_pickerStateMap) return _pickerStateMap;
  const map = {};
  PICKER_MARKETS.forEach(m => {
    const state = marketStateCode(m);
    if (!state || state.length !== 2 || !/^[A-Z]{2}$/.test(state)) return;
    if (!map[state]) map[state] = [];
    map[state].push(m);
  });
  Object.values(map).forEach(arr =>
    arr.sort((a, b) => pickerMarketDisplay(a).localeCompare(pickerMarketDisplay(b)))
  );
  _pickerStateMap = map;
  return map;
}

// User test 2026-12-27: the first screen asked a question before saying what the app is for.
var PICKER_INTRO = 'DealFit helps you judge whether a flip or a rental is worth it before you buy. Pick your state to start with local numbers. You can change it later (on the free plan, once every 30 days).';
function _pickerSetTitle(text, intro) {
  const nav = document.getElementById('picker-nav');
  if (nav) nav.innerHTML = `<div class="picker-title" id="picker-headline">${text}</div>${intro ? `<p class="picker-intro">${intro}</p>` : ''}`;
}
function _pickerSetBack(code) {
  const nav = document.getElementById('picker-nav');
  if (nav) nav.innerHTML = `<button class="picker-back" onclick="pickerBack()">&#8592; Back</button><div class="picker-title" id="picker-headline">${stateName(code) ? stateName(code) + ' (' + code + ')' : code}</div>`;   // DF-UX UX-09: full state name   // keeps the sheet's aria-labelledby target (a11y review r2)
}

// DF-UX UX-09: each state row reads "South Carolina (SC)" with its market count; states sort by full name.
function _pickerStateRows(codes) {
  const map = getPickerStateMap();
  return codes.slice().sort((a, b) => (stateName(a) || a).localeCompare(stateName(b) || b)).map(code => {
    const count = map[code].length;
    return `<div class="picker-item picker-state-btn" role="button" tabindex="0" onclick="pickerSelectState('${code}')"><div><div class="picker-item-label">${stateName(code) ? stateName(code) + ' (' + code + ')' : code}</div><div class="picker-item-sub">${count} market${count === 1 ? '' : 's'}</div></div><div class="picker-item-arrow">&#8250;</div></div>`;
  }).join('');
}
function _pickerRenderStateList(codes) {
  const list = document.getElementById('picker-results');
  if (!list) return;
  if (!codes.length) { list.innerHTML = '<div class="picker-item disabled"><div class="picker-item-label">No results found</div></div>'; return; }
  list.innerHTML = _pickerStateRows(codes);
}
function _pickerRenderMarkets(markets) {
  const list = document.getElementById('picker-results');
  if (!list) return;
  list.innerHTML = markets.map(m =>
    `<div class="picker-item" role="button" tabindex="0" onclick="pickerSelectMarket('${m.id}')"><div class="picker-item-label">${pickerMarketDisplay(m)}</div><div class="picker-item-arrow">&#10003;</div></div>`
  ).join('');
}
function _pickerRenderSearchResults(markets, stateCodes = []) {
  const list = document.getElementById('picker-results');
  if (!list) return;
  list.innerHTML = _pickerStateRows(stateCodes) + markets
    .sort((a, b) => pickerMarketDisplay(a).localeCompare(pickerMarketDisplay(b)))
    .map(m =>
      `<div class="picker-item" role="button" tabindex="0" onclick="pickerSelectMarket('${m.id}')"><div><div class="picker-item-label">${pickerMarketDisplay(m)}</div><div class="picker-item-sub">${stateName(marketStateCode(m)) || marketStateCode(m)}</div></div><div class="picker-item-arrow">&#10003;</div></div>`
    ).join('');
}

// ─── Search — ONLY #picker-results is replaced; input element never touched ──
function pickerSearch(query) {
  const q   = query.trim().toUpperCase();
  const map = getPickerStateMap();

  if (!q) {
    _pickerSetTitle(_pickerIsFirst ? 'Where do you invest?' : 'Choose a State', _pickerIsFirst ? PICKER_INTRO : '');
    _pickerRenderStateList(Object.keys(map).sort());
    return;
  }

  // 1. Exact 2-letter state code
  if (q.length === 2 && map[q]) {
    _pickerSetBack(q);
    _pickerRenderMarkets(map[q]);
    return;
  }

  // 2. Full state name (DF-UX UX-09): "Texas", "south car" — an exact name opens that state; a partial one lists matching states
  //    above any matching markets. Then the market name substring (2+ chars only — prevents single-letter flood).
  if (q.length >= 2) {
    const exact = toStateCode(q);
    if (exact && q.length > 2 && map[exact]) { _pickerSetBack(exact); _pickerRenderMarkets(map[exact]); return; }
    const nameStates = Object.keys(map).filter(s => (stateName(s) || '').toUpperCase().includes(q));
    const cityMatches = PICKER_MARKETS.filter(m => pickerMarketDisplay(m).toUpperCase().includes(q));
    if (cityMatches.length > 0 || nameStates.length > 0) {
      _pickerSetTitle('Search Results');
      _pickerRenderSearchResults(cityMatches, nameStates);
      return;
    }
  }

  // 3. State code prefix — narrows state list, no flat market dump
  const stateMatches = Object.keys(map).filter(s => s.startsWith(q)).sort();
  if (stateMatches.length > 0) {
    _pickerSetTitle(_pickerIsFirst ? 'Where do you invest?' : 'Choose a State', _pickerIsFirst ? PICKER_INTRO : '');
    _pickerRenderStateList(stateMatches);
    return;
  }

  // 4. No match
  const list = document.getElementById('picker-results');
  if (list) list.innerHTML = '<div class="picker-item disabled"><div class="picker-item-label">No results found</div></div>';
}


function pickerSelectState(stateCode) {
  _pickerState = stateCode;
  _pickerSetBack(stateCode);
  _pickerRenderMarkets(getPickerStateMap()[stateCode] || []);
  const search = document.getElementById('picker-search');
  if (search) search.value = '';
}

async function pickerSelectMarket(marketId) {
  closeModal('modal-market-picker');

  // UX wave finding 3: signed in, the SERVER is asked first — its tier-cap and
  // cooldown answer is the authority, and only ok:true commits locally, so two
  // devices can never fork. Signed out, pushMarketChange resolves ok:true
  // without any network and the flow below is byte-identical to the old one.
  const slot = _pickerIsFirst ? 0 : _pickerSlot;
  const res = await pushMarketChange(slot, marketId);
  if (!res.ok) {
    // Wave A · A9: a server cooldown refusal carries lockedUntil — mirror it into
    // the local clock (another device's lock becomes visible here) and say so
    // with the same copy the local check uses.
    if (res.lockedUntil) { applyServerLock(slot, res.lockedUntil); if (isSlotLocked(slot)) { slotLockedToast(slot); return; } }
    showToast(res.msg || 'That market change isn\'t available right now.');
    return;
  }

  if (_pickerIsFirst) {
    // First launch — always slot 0
    completePrimarySelection(marketId);
    setActiveSlot(0);
    renderAllSlots();
    renderGuideMarketIntel();   // item 4: keep Guide intel in sync with selected regions
    return;
  }

  // Adding or changing any slot
  if (_pickerIsChange) {
    // Wave A · A9: a same-market re-pick is a server no-op ("No change.") and
    // must not start a local cooldown either; a real change mirrors the server's
    // lockedUntil when it sent one (signed in), else starts the local clock.
    const previous = getMarketForSlot(_pickerSlot);
    if (previous && previous !== marketId) {
      if (res.lockedUntil) applyServerLock(_pickerSlot, res.lockedUntil);
      else recordSlotChange(_pickerSlot); // start cooldown clock
    }
  }
  setMarketSlot(_pickerSlot, marketId);
  // Make the newly set slot active
  setActiveSlot(_pickerSlot);
  renderAllSlots();
  renderGuideMarketIntel();     // item 4: regenerate region intel

  const label = getMarketLabel(marketId);
  showToast(_pickerIsChange
    ? `Market updated to ${label}`
    : `${label} added as Region ${_pickerSlot + 1}`
  );
}

function pickerBack() {
  _pickerState = null;
  const search = document.getElementById('picker-search');
  if (search) search.value = '';
  _pickerSetTitle(_pickerIsFirst ? 'Where do you invest?' : 'Choose a State', _pickerIsFirst ? PICKER_INTRO : '');
  _pickerRenderStateList(Object.keys(getPickerStateMap()).sort());
}

// ─── Nightly rate → yearly revenue (user test 2026-12-27) ─────────────────────
// The yearly box stays the one the analysis reads and a saved deal keeps. Typing a nightly rate writes rate × 365 into it;
// typing in the yearly box (or a deal, a review or a cleared form changing it) empties the nightly one, so the two never disagree.
function initNightlyRate() {
  const night = document.getElementById('v-night'), year = document.getElementById('v-rent');
  if (!night || !year || !night.addEventListener) return;
  let writing = false, ours = false;
  night.addEventListener('input', () => {
    const n = parseComma(night.value);
    if (String(night.value).trim() === '' && !ours) return;   // emptied: the yearly figure this box wrote goes with it (re-check 18, note 1)
    writing = true; ours = String(night.value).trim() !== '';
    year.value = n > 0 ? Math.round(n * 365).toLocaleString('en-US') : ''; year.dataset.userEdited = '1'; delete year.dataset.reviewPrefill;
    year.dispatchEvent(new Event('input', { bubbles: true }));
    writing = false;
  });
  year.addEventListener('input', () => { if (!writing) { night.value = ''; ours = false; } });
  document.getElementById('page-rental')?.addEventListener('focusin', syncNightly);
  document.getElementById('page-rental')?.addEventListener('click', syncNightly);
}
// A saved deal, a Rapid Fire transfer or a cleared form just wrote the yearly box: a nightly rate that no longer matches it goes.
function syncNightly() {
  const night = document.getElementById('v-night'), year = document.getElementById('v-rent');
  if (night && year && night.value && Math.round(parseComma(night.value) * 365) !== (parseComma(year.value) || 0)) night.value = '';
}

// ─── Rent range hint ──────────────────────────────────────────────────────────

function updateRentRangeHint(slug) {
  const hint = document.getElementById('rent-range-hint');
  if (!hint) return;
  const m = STR_MARKETS[slug] || STR_MARKETS[slug + '-str'];   // city data, incl. -str sibling
  if (m && m.revLow && m.revHigh) {
    // STR-04 (owner phone audit 2026-12-21): the market's range is BOOKED revenue (after occupancy), but this box asks for the
    // figure at 100% occupancy. Shown bare under the box, it led a user to type the booked figure and have occupancy cut it
    // again (about half the market's own number). The hint now says which is which and gives the 100%-occupancy equivalent.
    const occMid = ((m.occLow || 0.55) + (m.occHigh || 0.65)) / 2, k = (n) => '$' + Math.round(n / 1000) + 'k';
    hint.textContent = 'DealFit’s market estimate of booked revenue: ' + k(m.revLow) + ' – ' + k(m.revHigh) + ' a year, after occupancy. This box takes the 100%-occupancy figure: about '
      + k(m.revLow / occMid) + ' – ' + k(m.revHigh / occMid) + ' at this market’s ' + Math.round(occMid * 100) + '% occupancy.';
    hint.style.display = 'block';
  } else {
    // No city-level STR data — say so rather than silently showing a regional average as city data
    hint.textContent = 'No city-level STR data yet — presets shown are a regional estimate.';
    hint.style.display = 'block';
  }
}

function setRentalPresetWithHint(type, el) {
  if (!el) return;
  setRentalPreset(type, el);
  updateRentRangeHint(type);
}

// ─── Validation ───────────────────────────────────────────────────────────────

function validateRequiredFields(type) {
  const fields = type === 'flip'
    ? [{ id: 'f-ask', label: 'asking price' }, { id: 'f-arv', label: 'ARV' }, { id: 'f-rep', label: 'repair costs' }]
    : type === 'ltr'
    ? [{ id: 'l-price', label: 'purchase price' }, { id: 'l-rent', label: 'monthly rent' }]
    : type === 'brrr'
    ? [{ id: 'b-price', label: 'purchase price' }, { id: 'b-rehab', label: 'rehab budget' }, { id: 'b-arv', label: 'ARV' }, { id: 'b-rent', label: 'monthly rent' }]
    : [{ id: 'v-price', label: 'purchase price' }, { id: 'v-rent', label: 'potential annual revenue' }];

  let valid = true;
  // A6: the FIRST blocking field in document order gets revealed (scroll, focus,
  // aria, announcement) — see revealBlockingField. `earlier` keeps document order
  // when the DOM can tell us; the required loop already runs in form order.
  const prefix = type === 'rental' ? 'rental' : type;
  clearBlockingMarks(prefix);   // A6: aria marks describe THIS run only — a field that passed loses last run's marks
  // …and so do the visible range / incomplete rows of the previous run: if THIS
  // run blocks here, the analyzer never reaches renderInputIssues to rebuild them.
  { const box = document.getElementById(prefix + '-input-errors'); if (box) { box.innerHTML = ''; box.style.display = 'none'; } }
  let first = null;
  // `a` is earlier than `b` when b FOLLOWS a: node.compareDocumentPosition(other)
  // describes OTHER relative to NODE, so a.compareDocumentPosition(b) & FOLLOWING
  // is set exactly when b comes after a. (Verification corrective 2026-09-06: the
  // first cut had the operands swapped and revealed the LAST field.)
  const earlier = (a, b) => (a && a.el && typeof a.el.compareDocumentPosition === 'function' && typeof Node !== 'undefined'
    ? !!(a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING) : false);
  const noteBlocking = (el, message) => { markBlockingField(el, prefix); const c = { el, id: el.id, message }; if (!first || earlier(c, first)) first = c; };   // every blocking field is tracked (pass-4 corrective), one is revealed
  fields.forEach(f => {
    const el  = document.getElementById(f.id);
    if (!el) return;
    const val  = el.value.trim();
    const wrap = el.closest('.field');
    let msg    = wrap ? wrap.querySelector('.validation-msg') : null;
    if (!msg && wrap) {
      msg = document.createElement('div');
      msg.className = 'validation-msg';
      msg.id = f.id + '-error';   // A6: the field's aria-describedby target
      wrap.appendChild(msg);
    }
    if (msg && !msg.id) msg.id = f.id + '-error';
    // Final review D1: a typed $0 repair budget is an answer (the property needs no work), not a missing figure.
    const zeroRepairs = f.id === 'f-rep' && /^\$?\s*0+(?:\.0+)?$/.test(val.replace(/,/g, ''));
    if (!val || (parseComma(val) === 0 && !zeroRepairs)) {
      el.classList.add('field-error');
      if (msg) msg.textContent = 'Required — enter ' + f.label;
      noteBlocking(el, 'Required — enter ' + f.label);
      valid = false;
      // STR-09 (owner phone audit 2026-12-21): the red mark and "Required" clear as soon as the box holds a figure, not at the
      // next Analyze (the message used to sit under a filled box, stacked with the other notes).
      if (el.dataset && !el.dataset.reqWatch && el.addEventListener) { el.dataset.reqWatch = '1';
        el.addEventListener('input', () => { if (!el.classList.contains('field-error') || !(parseComma(el.value.trim()) > 0)) return;
          el.classList.remove('field-error'); el.removeAttribute('aria-invalid');
          const w = el.closest('.field'), m = w ? w.querySelector('.validation-msg') : null; if (m && /^Required/.test(m.textContent)) m.textContent = '';
          // Handoff 2026-12-24 F6: the polite status region announced this field's message and kept it after the box was filled.
          const live = document.getElementById(prefix + '-a11y-status'); if (live && live.textContent === 'Required — enter ' + f.label) live.textContent = ''; }); }
    } else {
      el.classList.remove('field-error');
      if (msg) msg.textContent = '';
    }
  });

  // F-3: malformed money input blocks the analysis with a visible message — it is
  // never silently normalized into a plausible number (required OR optional field).
  const CURRENCY_CONTAINERS = { flip: 'page-flip', rental: 'rental-view-str', ltr: 'rental-view-ltr', brrr: 'rental-view-brrr' };
  const box = document.getElementById(CURRENCY_CONTAINERS[type] || '');
  if (box) {
    box.querySelectorAll('[data-currency]').forEach(el => {
      const wrap = el.closest('.field');
      let msg = wrap ? wrap.querySelector('.validation-msg') : null;
      if (!isMalformedCurrency(el.value)) {
        // Clear a stale malformed flag once the field is corrected (required-list
        // fields are managed by the loop above; don't fight its message).
        if (!fields.some(f => f.id === el.id)) {
          el.classList.remove('field-error');
          if (msg && msg.textContent === 'Enter a valid dollar amount') msg.textContent = '';
        }
        return;
      }
      el.classList.add('field-error');
      if (!msg && wrap) {
        msg = document.createElement('div');
        msg.className = 'validation-msg';
        msg.id = el.id + '-error';   // A6
        wrap.appendChild(msg);
      }
      if (msg && !msg.id) msg.id = el.id + '-error';
      if (msg) msg.textContent = 'Enter a valid dollar amount';
      noteBlocking(el, 'Enter a valid dollar amount');
      valid = false;
    });
  }
  // A6: exactly one reveal per blocked run; a valid run clears the previous marks.
  if (!valid && first) revealBlockingField(first.id, first.message, prefix);
  else if (valid) clearBlockingMarks(prefix);
  return valid;
}

// ─── Deal-name auto-default (UX wave finding 2) ──────────────────────────────
// "Save This Deal" defaults to "<street> — <region>" from data already typed
// (e.g. "417 Saddlebrooke Rd — Lake Murray"). Street only — the pipeline card
// already shows the full address, and long names wrap badly on phones. The
// field stays fully editable, and once the user customizes it we never
// overwrite: dataset.autoName records the last value WE wrote, so "current
// value === our last write" is the only state we'll replace.
// Parity corrective (live LTR test, 2026-09-04): the region now comes FROM THE
// ADDRESS when the user typed one ("73 Orange Street, Bridgeport, CT 06607" →
// "73 Orange Street — Bridgeport CT"); the active market remains the fallback
// for a street-only address. A property in Bridgeport must not be named after
// a South Carolina market slot. ZIP codes are dropped from the region.
export function maybeDefaultDealName(nameFieldId, addrFieldId) {
  const nameEl = document.getElementById(nameFieldId);
  const addrEl = document.getElementById(addrFieldId);
  if (!nameEl || !addrEl) return;
  const current = nameEl.value.trim();
  if (current && current !== nameEl.dataset.autoName) return;   // user-customized — hands off
  const street = (addrEl.value || '').split(',')[0].trim();
  if (!street) return;
  const fromAddr = (addrEl.value || '').split(',').slice(1).map(s => s.trim()).filter(Boolean)
    .join(' ').replace(/\s*\b\d{5}(?:-\d{4})?\b\s*$/, '').trim();
  // Wave 2026-12-13 (owner observation: saved-deal names differed from the selections on screen — a Rock Hill, SC deal was
  // saved as "… — Columbia", the selected region's city). The property's own City / State fields come first, then the
  // address, then the market chosen for this deal; the selected region only when nothing says where the property is.
  const pre = String(addrFieldId).split('-')[0];
  const fv = (k) => ((document.getElementById(pre + '-' + k) || {}).value || '').trim();
  const fromFields = [fv('city'), fv('state').toUpperCase()].filter(Boolean).join(' ');
  const dm = pre === 'f' ? (typeof getFlipDealMarket === 'function' ? getFlipDealMarket() : null)
    : (typeof rentalDM === 'function' ? rentalDM()[{ v: 'rental', l: 'ltr', b: 'brrr' }[pre]] : null);
  const marketId = (dm && dm.id) || getActiveMarketId();
  const region = fromFields || fromAddr || (marketId ? slotDisplayName(getMarketLabel(marketId).replace(', ', ' ')) : '');
  const auto = region ? street + ' — ' + region : street;
  nameEl.value = auto;
  nameEl.dataset.autoName = auto;
}

function analyzeFlipValidated() {
  if (validateRequiredFields('flip')) {
    analyzeFlip();
    syncStaleWatch('flip', getLastFlipResult());
    markAnalyzedOnce(getLastFlipResult());
    maybeDefaultDealName('flip-deal-name', 'f-addr');
  }
}

// Parity corrective: the same shared helper serves every analyzer — the LTR /
// STR / BRRR save rows were never wired to it (the live Orange Street test
// forced a hand-typed name).
function analyzeRentalValidated() {
  if (validateRequiredFields('rental')) {
    analyzeRental();
    syncStaleWatch('rental', getLastRentalResult());
    markAnalyzedOnce(getLastRentalResult());
    maybeDefaultDealName('rental-deal-name', 'v-addr');
  }
}

function analyzeLtrValidated() {
  if (validateRequiredFields('ltr')) {
    analyzeLtr();
    syncStaleWatch('ltr', getLastLtrResult());
    markAnalyzedOnce(getLastLtrResult());
    maybeDefaultDealName('ltr-deal-name', 'l-addr');
  }
}
function analyzeBrrrValidated() {
  if (validateRequiredFields('brrr')) {
    analyzeBrrr();
    syncStaleWatch('brrr', getLastBrrrResult());
    markAnalyzedOnce(getLastBrrrResult());
    maybeDefaultDealName('brrr-deal-name', 'b-addr');
  }
}

// Rentals sub-toggle: swap the STR / LTR / BRRR sub-views and render that view's
// (shared) market slots so presets prefill into the visible form.
function switchRentalView(view, btn) {
  ['str', 'ltr', 'brrr'].forEach(v => {
    const el = document.getElementById('rental-view-' + v);
    if (el) el.style.display = v === view ? '' : 'none';
  });
  document.querySelectorAll('#page-rental .sub-tab').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  if (view === 'ltr')       renderMarketSlots('ltr-slots',    'ltr');
  else if (view === 'brrr') renderMarketSlots('brrr-slots',   'brrr');
  else                      renderMarketSlots('rental-slots', 'rental');
  refreshStaleAll();
}

// ─── Self-reno toggle — recalc + re-run analysis (item 9) ────────────────────

function updateSelfReno() {
  { const s = document.getElementById('self-reno'); if (s && s.dataset) delete s.dataset.reviewPrefill; }   // DF-P1: a user toggle makes it their entry
  onSelfRenoToggle();
  // Re-run full flip analysis if results are already showing (item 9)
  if (getLastFlipResult()) analyzeFlipValidated();
}

// ─── Navigation ───────────────────────────────────────────────────────────────

// Design-system wave: the tab bar owns the active state (aria-current for
// assistive tech), and every switch is a History entry (viewstack.js) so Back
// returns to the previous tab. A caller that passes no button (tool links,
// review flows, Back itself) still lights the matching tab.
function showPage(id, btn) {
  const prev = currentPageId(), prevY = window.scrollY || 0;
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => { b.classList.remove('active'); if (b.removeAttribute) b.removeAttribute('aria-current'); });
  document.getElementById('page-' + id).classList.add('active');
  const tab = btn || (document.querySelector && document.querySelector('.nav-btn[data-tab="' + id + '"]'));
  if (tab) { tab.classList.add('active'); if (tab.setAttribute) tab.setAttribute('aria-current', 'page'); }
  if (id === 'pipeline') renderPipeline();
  if (prev !== id) { recordPage(id, prevY); haptic(); }
  window.scrollTo(0, 0);
}
function currentPageId() {
  const p = document.querySelector && document.querySelector('.page.active');
  return p && p.id ? p.id.replace(/^page-/, '') : 'flip';
}

// ─── Modals ───────────────────────────────────────────────────────────────────
// Track A2 (real external-user onboarding blocker): iOS Safari had THREE
// interacting failures in the auth/plan modal — (1) no body-scroll lock, so
// the page behind rubber-banded and fought the modal for every swipe; (2) the
// modal was sized in large-viewport vh, putting "Not now" beyond the visible
// dynamic viewport under collapsed browser chrome; (3) scrollTop persisted
// across opens, so a reopened modal started mid-content. The law now:
//   · opening ANY modal position-fixes the body at its current scroll (the
//     one true iOS body lock) and remembers the offset;
//   · closing the LAST open modal restores the exact page scroll position;
//   · every open resets the modal's own scrollTop to 0 — one scrolling
//     surface, always starting at the top (P1-B's account-first order intact);
//   · sizing/sticky-footer fixes live in CSS (dvh + sticky .modal-actions).
let _scrollLockY = 0;
let _openModalCount = 0;

function openModal(id)  {
  const el = document.getElementById(id);
  if (!el) return;
  if (!el.classList.contains('active')) {
    if (_openModalCount === 0) {
      _scrollLockY = window.scrollY || 0;
      const b = document.body.style;
      b.position = 'fixed'; b.top = (-_scrollLockY) + 'px';
      b.left = '0'; b.right = '0'; b.width = '100%';
    }
    _openModalCount++;
    recordSheetOpen(id);                        // design-system wave: Back / Escape close the top sheet
  }
  el.classList.add('active');
  const surface = el.querySelector('.modal, .modal-picker');
  if (surface) surface.scrollTop = 0;           // no stale scroll on reopen
  sheetOpened(el, id);                          // design-system wave (a11y): focus moves into the sheet
}
// Commercial C2 state (declared before closeModal, which reads it; law in resumeIntent.js).
const planIntent = createPlanIntent((() => { try { return window.sessionStorage; } catch { return null; } })());
const PLAN_NAME = { investor: 'Investor', pro: 'Pro' };
let _resumeArmed = false, _resumeRunning = false, _resumeWarned = false, _closingForResume = false, _resumeUid = '', _planArmed = false;

function closeModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  const wasOpen = el.classList.contains('active');
  if (wasOpen) {
    _openModalCount = Math.max(0, _openModalCount - 1);
    if (_openModalCount === 0) {
      const b = document.body.style;
      b.position = ''; b.top = ''; b.left = ''; b.right = ''; b.width = '';
      window.scrollTo(0, _scrollLockY);         // page returns exactly where it was
    }
  }
  el.classList.remove('active');
  if (wasOpen && id === 'modal-upgrade' && !_closingForResume) {   // Commercial C2
    if (!isSignedIn()) cancelResume();
    planIntent.cancel(); _planArmed = false;
  }
  if (wasOpen) sheetClosed(el, id);             // design-system wave (a11y): focus returns to the opener
  if (wasOpen) recordSheetClose(id);            // design-system wave: consumes this sheet's History entry
}

// ─── What-if / DealFit Guidance modal (NON-MUTATING, ONE renderer) ────────────
// One renderer, entry points by ref: 'analyzer' (live Fix & Flip result),
// 'analyzer:ltr' (live LTR result), or a saved deal id — the deal's own type
// picks the content. Flip renders the negotiation plan from canonical
// computeFlip via computeNegotiationScenario. LTR renders DealFit Guidance from
// canonical computeLtr via ltrGuidance: which of the EXISTING verdict's bars
// pass or fail, and the single-lever price / rent / down payment that would
// return the same verdict lender-ready — the existing law explained, not a new
// advice system. Nothing is written to the form, the result, or the saved deal;
// closing simply closes. Flip edge law: §G1 no-workable-price and
// repairs-exceed-ceiling get honest copy, §G2 shows the ceiling educationally
// when the ask is already at/below it, §G3 never fabricates a counter when
// DealFit's high range is unreachable.
function showMaxOfferScenario(ref) {
  // Analyzer results always carry their type; saved deals carry type at the
  // DEAL level (legacy data blobs may not), so each path checks its own field.
  let data = null, type = null;
  if (ref === 'analyzer') {
    const r = getLastFlipResult();
    if (r && r.type === 'flip') { data = r; type = 'flip'; }
  } else if (ref === 'analyzer:ltr') {
    const r = getLastLtrResult();
    if (r && r.type === 'ltr') { data = r; type = 'ltr'; }
  } else {
    const deal = getDeals().find(x => x.id === ref && (x.type === 'flip' || x.type === 'ltr'));
    if (deal) { data = deal.data; type = deal.type; }
  }
  if (!data) return;
  const body = document.getElementById('maxoffer-body');
  if (!body) return;
  const html = type === 'ltr' ? renderLtrGuidanceHTML(data) : renderFlipPlanHTML(data);
  if (html == null) return;
  const h3   = document.querySelector('#modal-maxoffer h3');
  const note = document.querySelector('#modal-maxoffer .maxoffer-note');
  if (h3)   h3.textContent   = type === 'ltr' ? 'What to Dig Into' : 'Your Negotiation Plan';
  if (note) note.textContent = type === 'ltr'
    ? 'Why this verdict landed where it did, and what would move it. Nothing is saved — your deal and analysis stay exactly as they are.'
    : 'Where to open and where to walk. Nothing is saved — your deal and analysis stay exactly as they are.';
  body.innerHTML = html;
  openModal('modal-maxoffer');
}

const planRow = (l, v, cls) => `<div class="detail-row"><span class="dl">${l}</span><span class="dv${cls ? ' ' + cls : ''}">${v}</span></div>`;
// UX corrective: plan sections must scan as distinct blocks — dedicated
// heading class (divider + spacing + brighter weight) instead of the muted
// in-card detail-title.
const planTitle = (t) => `<div class="plan-sec-title">${t}</div>`;

function renderFlipPlanHTML(data) {
  const sc = computeNegotiationScenario(data);
  const row = planRow, title = planTitle;
  // Audit 2026-12-10: every scenario names its loan, flags leverage that cannot be real, and says plainly when a
  // positive stressed profit still misses the investor's own target.
  const scenarioRows = (a) => {
    const pCls = flipProfitClass(a.profit, sc.target);
    const mos  = mosLabel(a.marginOfSafety);
    const range = a.rangeStatus === 'in' ? 'Inside DealFit range'
      : a.rangeStatus === 'above' ? 'Above DealFit range' : 'Below DealFit range';
    const stressTxt = fmt(Math.round(a.stressedProfit)) + (a.stressedProfit >= 0 && a.stressedProfit < sc.target ? ' — ' + fmt(Math.round(sc.target - a.stressedProfit)) + ' short of your target' : '');
    const out = [];
    // DF-UX UX-02: under a fixed loan larger than purchase plus rehab the scenario is HYPOTHETICAL — the math stays, but no
    // green, PASS or "Inside" signal may suggest it is a viable deal.
    const hypo = !!a.loanExceedsCost, noGreen = (c) => hypo && c === 'good' ? '' : c;
    if (hypo) out.push('<div class="plan-flag bad plan-hypo">Hypothetical — not realistic under the financing you entered. The figures below show the math only.</div>');
    if (a.loan > 0) {
      out.push(row('Loan (est.)' + (sc.loanMode === 'pct' ? ' — ' + sc.levPurchase + '% of price + ' + sc.levRehab + '% of rehab' : ' — fixed'), fmt(Math.round(a.loan)) + ' · ' + (Math.round(a.ltc * 10) / 10) + '% LTC', a.loanExceedsCost ? 'bad' : ''));
      if (a.loanExceedsCost) out.push('<div class="plan-flag bad">At this price the ' + fmt(Math.round(a.loan)) + ' loan is more than the purchase plus rehab (' + (Math.round(a.ltc * 10) / 10) + '% of cost). That is not a realistic loan, so the cash and ROI figures below are not meaningful. Enter your financing as percentages to re-figure the loan at each price.</div>');
    }
    out.push(
      row('Projected profit' + (hypo ? ' (hypothetical)' : ''), fmt(a.profit), noGreen(pCls)),
      row('Cash invested', a.loanExceedsCost ? 'n/a' : fmt(Math.round(a.cashIn))),
      row('Cash-on-Cash ROI', a.loanExceedsCost ? 'n/a' : pct(a.roi), a.loanExceedsCost ? '' : pCls),
      row('Total project cost (incl. selling costs)', fmt(Math.round(a.totalProject))),
      row('Your Min Profit Target', a.targetMet ? (hypo ? 'Met on paper only — not under this financing' : 'PASS') : 'FAIL — ' + fmt(sc.target - a.profit) + ' short', a.targetMet ? noGreen('good') : 'bad'),
      row('DealFit suggested range', range, a.rangeStatus === 'below' ? 'warn' : noGreen('good')),
      row('Stress-test profit (ARV −5%, rehab +10%, +1mo)', stressTxt, a.stressedProfit < 0 ? 'bad' : a.stressedProfit < sc.target ? 'warn' : noGreen('good')),
      row('Margin of safety', hypo ? 'Not graded (hypothetical)' : mos.label, noGreen(mos.cls)),   // wave 2026-12-13 (DF-UX r1 I5)
    );
    return out.join('');
  };
  if (!sc || sc.noWorkablePrice) {
    // 2026-12-25 (owner: "Yes, warning only"): the rule of thumb leaving no price is no longer a reason; only an unreachable target is.
    return '<p>No purchase price above $0 meets your ' + (sc ? fmt(sc.target) : '') + ' minimum-profit target under the current assumptions. Adjust the underwriting only if the numbers truly support it — otherwise walk away.</p>';
  }
  const g = sc.guidance;
  const ruleName = (data.self ? '75' : '70') + '% rule price';
  const price = (name, val, why, key) => '<div class="plan-price' + (key ? ' pp-key' : '') + '"><div class="pp-head"><span class="pp-name">' + name + '</span><span class="pp-val">' + val + '</span></div><div class="pp-why">' + why + '</div></div>';
  const parts = [row('Current ask', fmt(sc.originalAsk))];
  // The prices, in the order an investor uses them, each with what it is (audit 2026-12-10, item 5). 2026-12-25: the walk-away price IS
  // the max price for the target now, so the two are one line; the rule of thumb is a cross-check, not a limit.
  parts.push(title('Your prices'));
  const ladder = [];
  if (sc.counter !== null && !sc.askBelowWalkAway) ladder.push(price('Opening offer', fmt(sc.counter), 'Where to start. It leaves ' + fmt(sc.cushionDollars) + ' of room to move up before your walk-away price.', false));
  ladder.push(price('Walk-away price', fmt(sc.walkAway), 'The most to pay: the highest price that still leaves your ' + fmt(sc.target) + ' Min Profit Target, with every cost in this analysis' + (sc.loanMode === 'pct' ? ' and the loan re-figured at that price.' : sc.loanMode === 'fixed' ? ' and your loan held at ' + fmt(Math.round(sc.loanAtAsk)) + '.' : '.') + (sc.walkAwayStressFails ? ' At this price the stress test would lose money (est.).' : ''), !(sc.atWalkAway && sc.atWalkAway.loanExceedsCost)));   // wave 2026-12-13 (I5): no accent border on a hypothetical walk-away
  ladder.push(price(ruleName.charAt(0).toUpperCase() + ruleName.slice(1), fmt(Math.max(0, sc.ruleCeiling)), (data.self ? '75' : '70') + '% of ARV minus repairs. A conservative rule of thumb many investors use. DealFit shows it as a cross-check: a price above it leaves less cushion.', false));
  parts.push('<div class="plan-ladder">' + ladder.join('') + '</div>');
  if (sc.loanMode === 'fixed') parts.push('<div class="plan-flag">Your loan is a fixed ' + fmt(Math.round(sc.loanAtAsk)) + ' at every price in this plan. At a lower price the same loan covers more of the cost; enter your financing as percentages to re-figure it at each price.</div>');
  if (sc.askBelowWalkAway) {
    parts.push('<p style="margin:10px 0 0">The asking price is already at or below your walk-away price — negotiate from the ask; no counter is required.</p>');
  } else if (sc.counter === null) {
    parts.push('<p style="margin:10px 0 0">DealFit&#8217;s suggested project-profit range is not achievable under current assumptions, so no comfortable opening offer is suggested. Your walk-away price above still holds.</p>');
  }
  // DF-UX UX-03: the two scenarios sit side by side on a wide screen (stacked on phones) so the same rows compare across.
  const cols = [];
  if (sc.atCounter && !sc.askBelowWalkAway && sc.counter !== null) cols.push('<div class="plan-col">' + title('At the opening offer — ' + fmt(sc.counter)) + scenarioRows(sc.atCounter) + '</div>');
  if (sc.atWalkAway) cols.push('<div class="plan-col">' + title('At the walk-away price — ' + fmt(sc.walkAway)) + scenarioRows(sc.atWalkAway) + '</div>');
  if (cols.length) parts.push('<div class="plan-cols' + (cols.length === 2 ? ' plan-cols-2' : '') + '">' + cols.join('') + '</div>');
  parts.push(title('Your numbers vs DealFit'));
  parts.push(row('Your Min Profit Target', fmt(sc.target)));
  parts.push(row('DealFit suggested project profit', fmt(g.low) + '–' + fmt(g.high) + ' (est.)'));
  if (g.laborAllowance > 0) parts.push(row('Owner-labor allowance (est.)', fmt(Math.round(g.laborAllowance))));
  // Audit 2026-12-10, item 6: where the strong-deal bar comes from, and how it differs from the investor's target.
  parts.push('<p style="margin:10px 0 0;font-size:12.5px">Your target sets your prices. The grade is separate: DealFit calls a flip a strong signal only at ' + fmt(sc.strongBar) + ' profit or more ($50,000 or your target, whichever is higher), at least 15% ROI, and a stress test that stays positive.</p>');
  parts.push('<p style="margin:10px 0 0;font-size:11px">DealFit estimate only. Not a guarantee, an offer, or a lender requirement — sellers accept or reject on their own terms.</p>');
  return parts.join('');
}

// LTR Guidance — product parity with the flip plan through the SAME governed
// approach: the bars are ltrVerdict's own gates (ltrGates), the levers are
// canonical computeLtr solves whose predicate IS ltrVerdict. No new thresholds.
function renderLtrGuidanceHTML(data) {
  const g = ltrGuidance(data);
  if (!g) return null;
  const row = planRow, title = planTitle;
  const c = g.current, gates = g.gates;
  const dscrTxt = c.dscr === null ? 'n/a (all-cash)' : c.dscr.toFixed(2);
  const okCls = (ok) => ok ? 'good' : 'bad';
  const mark  = (ok) => ok ? 'PASS' : 'FAIL';
  const stressLaw = c.band === '5-8'
    ? 'rent −5%, one-vacant-unit vacancy, rate +0.5%'
    : 'rent −5%, vacancy +3pts, rate +0.5%';
  const parts = [];
  parts.push(row('DealFit verdict', g.verdict, g.cls === 'hot' ? 'good' : g.cls === 'warm' ? 'warn' : 'bad'));
  parts.push(title('The bars this verdict checks'));
  parts.push(row('Debt coverage — DSCR ≥ 1.00', dscrTxt + ' · ' + mark(gates.coversDebt), okCls(gates.coversDebt)));
  if (gates.floorOk !== null) {
    parts.push(row('Small-multifamily floor — DSCR ≥ ' + gates.smallMfFloor.toFixed(2), dscrTxt + ' · ' + mark(gates.floorOk), okCls(gates.floorOk)));
  }
  parts.push(row('Strong-verdict bar — DSCR ≥ ' + gates.hotDscr.toFixed(2), dscrTxt + ' · ' + mark(gates.dscrOk), okCls(gates.dscrOk)));
  const cashOk = gates.dollarOk || gates.cocOk;
  parts.push(row('Cash-flow bar — ' + fmt(gates.dollarBar) + '/yr or CoC ≥ ' + gates.target + '%',
    fmt(Math.round(c.cashFlowYr)) + '/yr · CoC ' + pct(c.coc) + ' · ' + mark(cashOk), okCls(cashOk)));
  parts.push(row('Positive monthly cash flow', fmt(Math.round(c.cashFlowMo)) + '/mo · ' + mark(gates.cfPositive), okCls(gates.cfPositive)));
  const sDscr = c.stressedDscr === null ? 'n/a' : c.stressedDscr.toFixed(2);
  parts.push(row('Stress test (' + stressLaw + ')',
    'DSCR ' + sDscr + ' · ' + fmt(Math.round(c.stressedCfMo)) + '/mo · ' + mark(gates.survives), okCls(gates.survives)));
  if (g.isHot) {
    parts.push('<p style="margin:10px 0 0">Every bar clears as underwritten — this deal reaches DealFit&#8217;s strongest verdict under its existing rules.</p>');
  } else {
    parts.push(title('What moves it'));
    parts.push(row('Negotiate price to', g.levers.price != null ? '≤ ' + fmt(g.levers.price) : 'No price clears every bar', g.levers.price != null ? 'good' : 'bad'));
    parts.push(row('Or raise rent to', g.levers.rent != null ? '≥ ' + fmt(g.levers.rent) + '/mo' : 'Not reachable', g.levers.rent != null ? 'good' : 'bad'));
    parts.push(row('Or put down', g.levers.down != null ? '≥ ' + g.levers.down + '%' : 'Not reachable at ≤ 100%', g.levers.down != null ? 'good' : 'bad'));
    parts.push('<p style="margin:10px 0 0">Each lever on its own would bring this deal to <strong>' + (g.hotLabel || 'the strongest verdict') + '</strong> under DealFit&#8217;s existing rules. Real negotiations usually move more than one.</p>');
  }
  parts.push('<p style="margin:10px 0 0;font-size:11px">These are DealFit&#8217;s own verdict rules applied to your inputs — estimates only, not lender requirements, an approval, or an offer.</p>');
  return parts.join('');
}

document.querySelectorAll('.modal-backdrop').forEach(m => {
  m.addEventListener('click', e => {
    // Through closeModal, never a bare class removal — otherwise the body
    // lock leaks and the page stays frozen after a backdrop dismiss.
    if (e.target === m && !m.dataset.required) closeModal(m.id);
  });
});

// ─── Upgrade modal — context-aware + tier-aware (item 3) ─────────────────────

// The paid framing sentence. It carries the compliance-load-bearing clause
// ("Request financing on any DealFit plan.", Aaron 2026-12-22) and must accompany the plan cards in
// BOTH modal views — as the subhead when the plans lead, and as the plans'
// lead-in when the free account leads.
const PAID_PLANS_LEAD =
  'Paid plans add local benchmarks for more of your markets. Cancel any time and keep the plan to the end of the month you paid for. Request financing on any DealFit plan.';

// D-1 P1-B — state→presentation mapping for the one shared modal, in the style
// of authChipUI: pure, no DOM, exhaustively testable.
//
// THE DEFECT: every signed-out route into this modal (header Sign in, the Save
// gate, the Pipeline CTA) opened on the Investor/Pro pitch, leaving the free
// email field and Send code below the fold. A visitor who came to make a FREE
// account had to scroll past two Subscribe buttons to find one.
//
// THE LAW: signed out → the free account is the primary action and its controls
// lead; the paid cards keep every price, badge and action, below. Signed in →
// the paid-plan-first upgrade experience is untouched, and no redundant sign-in
// form is inserted (the sign-in row is already hidden when signed in).
//
// `trigger` still selects the signed-in headline. Signed out it does not: the
// headline's job there is to say a free account exists, which no trigger-
// specific upsell line does.
export function upgradeModalLayout(signedIn, trigger) {
  // Wave 5: the 'cap' trigger is gone — pipeline capacity is a uniform
  // allowance on every tier (§18-1), never a reason to upsell.
  const headlines = {
    region: 'Market data for 4 markets, not 2',   // owner-approved wording 2026-12-10 (every plan can analyze a deal in any market)
    save:   'Never lose a deal you\'ve already found',
    general:'Upgrade Your Plan',
  };
  if (!signedIn) {
    return {
      accountFirst: true,
      title:     'Sign in or create a free account',
      // DF-SIGNIN-SHEET: one line on what the account is for; "how" is the hint under the field.
      subhead:   'Save the deals you analyze and pick them up on any device.',
      plansLead: PAID_PLANS_LEAD,
    };
  }
  return {
    accountFirst: false,
    title:     headlines[trigger] || headlines.general,
    subhead:   PAID_PLANS_LEAD,
    plansLead: '',
  };
}

// Applies the layout's ordering to the real DOM. Moves the node rather than
// restyling it, so focus order and screen-reader order match what is painted
// (see the CSS note). Every step is optional-guarded: three test harnesses load
// this module against flat element stubs with no tree, and configuring the
// modal must never throw there.
function applyAccountPriority(accountFirst) {
  const shell = document.getElementById('upgrade-modal-body');
  if (shell?.classList?.toggle) shell.classList.toggle('account-first', !!accountFirst);

  const account = document.getElementById('account-block');
  const parent  = account?.parentNode;
  // DF-SIGNIN-SHEET: signed out, the account goes above the whole plans group (the "Compare paid
  // plans" control, the funding lead-in, the cards) — the first anchor that sits in the same tree.
  const anchor  = accountFirst
    ? ['upgrade-plans-toggle', 'upgrade-plans-lead', 'upgrade-compare']
        .map(id => document.getElementById(id)).find(n => n && parent && n.parentNode === parent)
    : document.getElementById('redeem-block');     // back to its authored slot
  if (!parent || !anchor || !account || typeof parent.insertBefore !== 'function') return;
  if (anchor.parentNode !== parent) return;        // unexpected tree — leave it alone
  if (account.nextSibling === anchor) return;      // already in place
  parent.insertBefore(account, anchor);
}

// DF-SIGNIN-SHEET — signed out, the paid plans (funding lead-in + cards) are folded behind one
// quiet control so the free account is the sheet's one primary action. CSS does the hiding
// (.account-first:not(.plans-open)); signed in the control is hidden and the plans always show.
function setPaidPlansOpen(open) {
  const shell = document.getElementById('upgrade-modal-body');
  if (shell?.classList?.toggle) shell.classList.toggle('plans-open', !!open);
  const t = document.getElementById('upgrade-plans-toggle');
  if (t?.setAttribute) t.setAttribute('aria-expanded', open ? 'true' : 'false');
}
function togglePaidPlans() {
  const shell = document.getElementById('upgrade-modal-body');
  setPaidPlansOpen(!shell?.classList?.contains('plans-open'));
}
// A re-configured sheet can hide the control that had focus (a signed-out Subscribe folds the
// plans; a finished sign-in hides the code box). Focus then goes to the sheet itself — never to a
// text field, which would raise the phone keyboard — so Tab starts again from the top.
function keepSheetFocus() {
  try {
    const sheet = document.getElementById('upgrade-modal-body');
    const a = document.activeElement;
    if (!sheet || !a || a === sheet || typeof sheet.contains !== 'function' || !sheet.contains(a)) return;
    if (typeof a.getClientRects === 'function' && a.getClientRects().length > 0) return;
    if (!sheet.hasAttribute('tabindex')) sheet.setAttribute('tabindex', '-1');
    sheet.focus({ preventScroll: true });
  } catch {}
}

// trigger: 'region' | 'save' | 'cap' | 'general'
let _lastUpgradeTrigger = 'general';

// ─── Commercial C2 — resume the task that needed sign-in ─────────────────────
// See resumeIntent.js for the law. Only a sign-in completed in THIS tab arms a resume
// (another tab's sign-in, a restored session or a token refresh never does).
// (state declared above closeModal, which reads it)

function cancelResume() { pendingSave.cancel(); _resumeArmed = false; _resumeUid = ''; }
function cancelResumeAndPlan() { cancelResume(); planIntent.cancel(); _planArmed = false; }

function armResumeAfterSignIn() {
  _resumeArmed = !!pendingSave.peek();
  _resumeUid = _resumeArmed ? (getUserId() || '') : '';   // review R1-F3: finished only for THIS account
  _resumeWarned = false;
  // Review R1-F5: the remembered plan is offered only after a sign-in in this tab.
  _planArmed = !!planIntent.peek();
  if (!_resumeArmed) { if (_planArmed) refreshSheetAfterSignIn(); return; }
  // Back to the analysis the person was saving — no plan pitch in this moment.
  _closingForResume = true;
  try { closeModal('modal-upgrade'); } finally { _closingForResume = false; }
  resumeAfterSignIn();
}

async function resumeAfterSignIn() {
  if (!_resumeArmed || _resumeRunning) return;
  const intent = pendingSave.peek();
  if (!intent) { _resumeArmed = false; return; }
  const d = saveResumeDecision(intent, {
    signedIn: isSignedIn(), loadState: pipelineLoadState(), uid: getUserId() || '', armedUid: _resumeUid,
    currentResult: currentResultFor(intent.type), owner: analyzerOwner[intent.type] || '',
    reviewing: getReviewingDealId() != null, deals: getDeals(), allowance: PIPELINE_ALLOWANCE,
  });
  if (d.action === 'wait') {   // the account's pipeline is still loading (or unreachable): try on the next load
    if (d.reason === 'unreachable' && !_resumeWarned) { _resumeWarned = true; showToast(RESUME_WAIT_MSG, 4200); }
    return;
  }
  cancelResume();   // single use, before any await
  if (d.action === 'drop') {
    if (d.reason === 'account') { planIntent.cancel(); _planArmed = false; return; }   // another account now: say nothing to it
    showToast(RESUME_DROP_MSG[d.reason] || RESUME_DROP_MSG.owned, 4200); return;
  }
  _resumeRunning = true;
  let out = null;
  try { out = await saveDeal(intent.type, { resume: intent }); }
  finally { _resumeRunning = false; }
  // Optional offers only AFTER the save is confirmed: a plan chosen before sign-in.
  // Review R2-N1: same gate as the sheet — a plan check that is not 'verified' gets no sheet at all
  // (the remembered plan stays; the late entitlement refresh offers it in an open sheet once verified).
  // Review D-D1: never open the offer over another open sheet (focus trap / aria-modal). The remembered plan
  // then waits for the next time the person opens the plan sheet (configureUpgradeModal applies the same gates).
  if (out && out.status === 'saved' && _planArmed && entitlementStatus() === 'verified' && planIntent.peek() && _openModalCount === 0) openUpgrade('plan');
}

// The remembered plan's button: a further explicit tap is the only thing that starts checkout.
function continuePlanCheckout() {
  const p = _planArmed ? planIntent.peek() : null;
  planIntent.cancel(); _planArmed = false;
  if (!p || !isSignedIn()) { configureUpgradeModal(_lastUpgradeTrigger); return { status: 'none' }; }
  startCheckout(p.tier);
  return { status: 'checkout', tier: p.tier };
}

function renderPlanContinue(plan) {
  const box = document.getElementById('upgrade-continue');
  const btn = document.getElementById('upgrade-continue-btn');
  if (box) box.style.display = plan ? '' : 'none';
  if (btn && plan) btn.textContent = 'Continue to ' + PLAN_NAME[plan.tier] + ' checkout';
}
// Review R1 (re-verification): the code-only view belongs to a PENDING code. Every way of opening the
// sheet configures it here (openUpgrade, the locked market slot, the tier badge), so with no code
// pending (expired after 15 minutes, or never sent) it always starts from the email step.
function resetStaleCodeStep() {
  if (isSignedIn() || readPending(_signinStore) || _sendInFlight) return;
  if (codeStepOpen()) showRedeemMsg(document.getElementById('signin-msg'), { ok: true, msg: '' });
  closeCodeStep();
  const codeInput = document.getElementById('signin-code'); if (codeInput) codeInput.value = '';
}
function configureUpgradeModal(trigger) {
  _lastUpgradeTrigger = trigger || 'general';
  resetStaleCodeStep();
  const tier      = getActiveTier();
  const title     = document.getElementById('upgrade-modal-title');
  const subhead   = document.getElementById('upgrade-subhead');
  const plansLead = document.getElementById('upgrade-plans-lead');
  const compare   = document.getElementById('upgrade-compare');
  const colInv    = document.getElementById('upgrade-col-investor');
  const colPro    = document.getElementById('upgrade-col-pro');
  const proFeat   = document.getElementById('upgrade-pro-features');
  const topNote   = document.getElementById('upgrade-toptier-note');
  const manageBtn = document.getElementById('manage-sub-btn');

  const layout = upgradeModalLayout(isSignedIn(), trigger);

  if (title)   title.textContent   = layout.title;
  if (subhead) subhead.textContent = layout.subhead;
  if (plansLead) {
    plansLead.textContent   = layout.plansLead;
    plansLead.style.display = layout.plansLead ? '' : 'none';
  }

  // Reset visibility defaults
  renderPlanContinue(null);   // Commercial C2: the remembered-plan button shows only when it applies
  if (compare) compare.style.display = '';
  if (colInv)  colInv.style.display = '';
  if (colPro)  colPro.style.display = '';
  if (topNote) topNote.style.display = 'none';
  if (manageBtn) manageBtn.style.display = 'none';   // paid tiers only (R4A3A)

  applyAccountPriority(layout.accountFirst);
  // DF-SIGNIN-SHEET: signed out, every open starts with the plans folded, except a tap on a paid
  // feature (trigger 'region', "Upgrade to Unlock"), which came for the plans (review L1).
  setPaidPlansOpen(_lastUpgradeTrigger === 'region');

  // Signed out, the tier branches below cannot apply: they describe YOUR plan,
  // and there is no account to hold one. Returning here also means a stale tier
  // cache can never stand a signed-out visitor in front of "You're on Investor"
  // with no way to sign in. The plan cards stay visible — available, below.
  if (!isSignedIn()) return;

  if (tier === 'pro' || tier === 'investor') planIntent.cancel();   // C2: a paid account has nothing to continue to
  const plan = (tier === 'pro' || tier === 'investor' || !_planArmed || entitlementStatus() !== 'verified') ? null : planIntent.peek();
  if (plan) {
    renderPlanContinue(plan);
    if (title)   title.textContent = 'Continue to ' + PLAN_NAME[plan.tier] + ' checkout';
    if (subhead) subhead.textContent = 'You picked ' + PLAN_NAME[plan.tier] + ' before signing in. Nothing is charged until you confirm on the secure checkout page.';
    // DF-C2-PLAN-FUNDING-LINE (2026-11-27): the subhead now speaks to the remembered plan, so the funding
    // sentence moves to the plans' lead-in and still sits with the plan cards and the checkout button.
    if (plansLead) { plansLead.textContent = PAID_PLANS_LEAD; plansLead.style.display = ''; }
  }

  if (tier === 'pro') {
    // Already top tier — nothing to sell
    if (compare) compare.style.display = 'none';
    if (topNote) { topNote.style.display = 'block'; topNote.textContent = 'You\'re on Pro — every feature is unlocked.'; }
    if (manageBtn) manageBtn.style.display = '';
    if (title)   title.textContent = 'You\'re on Pro';
    if (subhead) subhead.textContent = '';
    return;
  }

  if (tier === 'investor') {
    // LAUNCH BLOCKER (paid→paid): with Portal plan switching deferred
    // (Amendment 1), a second Checkout creates a SECOND Stripe subscription,
    // not a switch — the server refuses (plan_change_unavailable) and the UI
    // offers no actionable paid CTA on any paid tier. The server remains the
    // authority; this is UX/defense-in-depth only.
    if (compare) compare.style.display = 'none';
    if (topNote) { topNote.style.display = 'block'; topNote.textContent = 'You\'re on Investor — plan changes aren\'t available yet.'; }
    if (manageBtn) manageBtn.style.display = '';
    if (title)   title.textContent = 'You\'re on Investor';
    if (subhead) subhead.textContent = '';
    return;
  }
}

// ─── Checkout — trusted server path (Wave 5) ─────────────────────────────────
// The client names an abstract tier and receives a Stripe-hosted URL — or a
// refusal. Nothing here grants entitlement: paid state exists only when the
// server writes a grant and current_tier() reports it after a sync. While the
// payment gate is closed (pre-launch), the server refuses and the UI says so.

// Safe transport diagnostic (R1 stabilization): a pre-fetch failure used to
// vanish into one generic toast with zero evidence. Log ONLY name/message/
// status — never tokens, headers, session objects, bodies, or identifiers.
export function functionsFailureSummary(op, error) {
  return {
    op,
    kind: error?.context?.status != null ? 'http' : 'transport',
    name: typeof error?.name === 'string' ? error.name : typeof error,
    message: String(error?.message ?? error ?? 'unknown').slice(0, 200),
    status: typeof error?.context?.status === 'number' ? error.context.status : null,
  };
}
function logFunctionsFailure(op, error) {
  try { console.error('[dealfit] functions failure', functionsFailureSummary(op, error)); }
  catch { /* diagnostics must never break the flow */ }
}

// App-only payments (release prep, native). payments.js is loaded ONLY here, inside the two
// if (!paymentsInApp()) guards, so the web never requests it. Every adapter is refused until the
// owner enables one. The server is the only source of a tier: an adapter may hand a store proof to
// a server function and then re-read the tier — it never sets one.
const PAYMENT_DEPS = {
  invoke: (name, body) => supabase.functions.invoke(name, { body }),
  sync: () => syncEntitlement().then(() => refreshTierUI()),
  isSignedIn: () => isSignedIn(),
};
async function appPayment(op, tier) {
  try { const m = await import('./payments.js'); const r = await m.nativePayment(op, tier, PAYMENT_DEPS); if (r.status === 'opened') armPlanRecheck(); return r.message; }
  catch { return NATIVE_PAYMENT_MESSAGE; }
}
// 2026-12-22: the app sent the person to the web to buy or manage a plan. Each time they come back to the app, read the plan
// from the server again, so a plan bought on the web shows without restarting the app. The server stays the only source of a tier.
let _planRecheckArmed = false;
function armPlanRecheck() {
  if (_planRecheckArmed) return;
  _planRecheckArmed = true;
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && isSignedIn()) PAYMENT_DEPS.sync().catch(() => {}); });
}
async function startCheckout(tierName) {
  if (!paymentsInApp()) { showToast(await appPayment('purchase', tierName)); return; }   // native-readiness: no Stripe checkout request from the app; the app's adapter (refused until enabled) answers
  if (!isSignedIn()) {
    planIntent.note(tierName);   // Commercial C2: remembered through sign-in; never a charge by itself
    openUpgrade('general'); showToast('Sign in first — your plan attaches to your account.'); return;
  }
  showToast('Opening secure checkout…');
  try {
    const { data, error } = await supabase.functions.invoke('checkout', { body: { tier: tierName } });
    if (error || !data) {
      // Refusals are server-truth; render them honestly. The body's error code
      // outranks the bare status: two distinct 409 refusals exist
      // (already_entitled vs plan_change_unavailable).
      const ctx = error?.context;
      let code = null;
      try { code = (await ctx.clone().json())?.error ?? null; } catch { /* non-JSON or no body */ }
      if (code === 'plan_change_unavailable') { showToast('Plan changes aren\'t available yet.'); return; }
      if (ctx?.status === 403) { showToast('Checkout isn\'t open yet — paid plans are coming soon.'); return; }
      if (ctx?.status === 409) { showToast('You already have this tier on your account.'); return; }
      if (ctx?.status === 429) { showToast('One moment — a checkout is already starting.'); return; }
      logFunctionsFailure('checkout', error);
      showToast('Checkout is unavailable right now. Nothing was charged.');
      return;
    }
    if (data.url) { if (openPaymentPage(data.url)) return; showToast(NATIVE_PAYMENT_MESSAGE); return; }
    logFunctionsFailure('checkout', { name: 'MalformedResponse', message: 'success response carried no url' });
    showToast('Checkout is unavailable right now. Nothing was charged.');
  } catch (e) {
    logFunctionsFailure('checkout', e);
    showToast('Checkout is unavailable right now. Nothing was charged.');
  }
}

// Stripe-hosted Customer Portal (owner decision #7 RESOLVED: Portal = YES for
// launch — payment methods + period-end cancellation; plan switching stays
// off). One activation = one portal invocation; a comp-only paid tier has no
// stripe_customers mapping and gets the truthful no_subscription answer.
async function manageSubscription() {
  if (!paymentsInApp()) { showToast(await appPayment('manage', null)); return; }   // native-readiness: no Stripe portal request from the app; the app's adapter (refused until enabled) answers
  if (manageSubscription._busy) return;
  manageSubscription._busy = true;
  try {
    const { data, error } = await supabase.functions.invoke('portal', { body: {} });
    if (!error && data?.url) { if (openPaymentPage(data.url)) return; showToast(NATIVE_PAYMENT_MESSAGE); return; }
    let code = null;
    try { code = (await error?.context?.clone()?.json())?.error ?? null; } catch { /* non-JSON or no body */ }
    if (code === 'no_subscription') { showToast('We couldn’t find a paid subscription linked to this account. A complimentary plan has nothing to manage.'); return; }
    if (error) logFunctionsFailure('portal', error);
  } catch (e) { logFunctionsFailure('portal', e); }
  finally { manageSubscription._busy = false; }
  showToast('Subscription management isn\'t available yet.');
}

// What to say after checkout (DF-RENEWAL-GAP reviews L-2, N-2, N-3, M-1, M-2; the words are Aaron's, 2026-12-15): it follows the
// plan this account shows now, never that a payment arrived. Someone who was on Investor and still is may have paid for Pro,
// and it may still be on its way.
// `signedOut` is true only when the sign-in client says so without an error: a failed refresh is not a sign-out.
// The longer messages stay up long enough to read on a phone.
export function checkoutReturnToast(now, before, signedOut) {
  if (signedOut) return ['You’re signed out. Sign in to view your subscription.', 6500];
  if (now === 'starter') return ['Your subscription may still be processing. Please check again in a moment.', 6500];
  if (now === 'investor') return before === 'investor'
    ? ['Your Investor plan is active. If you’ve upgraded to Pro, please allow a moment for your account to update.', 6500] : ['Welcome to DealFit Investor! Your plan is active.'];
  return ['Your Pro plan is active.'];
}

// Checkout return (success/cancel redirect): a TRIGGER only, never proof of
// payment — reconcile reads authoritative Stripe state server-side and repairs
// the grant if the webhook write was lost; the UI then re-syncs from the server.
function handleCheckoutReturn() {
  let flag = null;
  try { flag = new URLSearchParams(location.search).get('checkout'); } catch { return; }
  if (!flag) return;
  try { history.replaceState(null, '', location.pathname); } catch {}
  if (flag === 'cancel') { showToast('Checkout canceled — nothing was charged.'); return; }
  if (flag !== 'success') return;
  const before = getActiveTier();   // the plan this app last showed: the one held before checkout
  showToast('Finalizing your plan…');
  supabase.functions.invoke('reconcile', { body: {} })
    .then((r) => { if (r?.error) logFunctionsFailure('reconcile', r.error); })
    .catch((e) => { logFunctionsFailure('reconcile', e); })
    .then(() => syncEntitlement())
    .then(() => supabase.auth.getSession().then(({ data, error }) => !error && !data?.session, () => false))
    .then((signedOut) => { refreshTierUI(); showToast(...checkoutReturnToast(getActiveTier(), before, signedOut)); })
    .catch((e) => { logFunctionsFailure('checkout-return', e); showToast('Payment received — your plan will appear after the next sign-in.'); });
}

// A link from the iPhone app's plans sheet (payments.js externalPlansUrl): "?plan=investor" or "?plan=pro". It only
// REMEMBERS the plan and opens the plans sheet. Signed in, the sheet offers "Continue to checkout" for that plan; signed
// out, it asks for sign-in first and offers the plan afterwards (the existing remembered-plan path). A checkout still
// starts only from a tap. The link carries no identity. The app never receives it (platform.js deepLinkTarget drops it).
function readPlanLink() {
  let want = null;
  try { want = new URLSearchParams(location.search).get('plan'); } catch { return null; }
  if (want !== 'investor' && want !== 'pro') return null;
  try { history.replaceState(null, '', location.pathname); } catch {}
  return want;
}
function handlePlanLink() {
  if (!planLink || _openModalCount !== 0) return;
  planIntent.note(planLink);
  // Review round 5, owner note: the link carries no identity, so the plan goes to whichever account signs in here.
  if (!isSignedIn()) { openUpgrade('general'); showToast('Sign in with the email you use for DealFit. Your plan attaches to that account.', 6500); return; }
  _planArmed = true;
  openUpgrade('plan');
}

// ─── Header tier badge — tappable, 5-tap dev trigger (items 3, 7) ────────────

function initTierBadge() {
  const badges = document.querySelectorAll('.tier-badge');
  let tapCount = 0;
  let tapTimer = null;

  badges.forEach(badge => {
    const tier = getActiveTier();
    badge.textContent = tier === 'pro' ? 'PRO' : tier === 'investor' ? 'INVESTOR' : 'STARTER';

    badge.addEventListener('click', () => {
      // Wave 5 (SR-3): the 5-tap dev panel is gone — the badge just opens the
      // upgrade/account modal.
      configureUpgradeModal('general');
      openModal('modal-upgrade');
    });
  });
}

// ─── Redeem-code handler (called from the Upgrade modal) ─────────────────────

function showRedeemMsg(msgEl, result) {
  if (!msgEl) return;
  msgEl.textContent = result.msg || '';
  msgEl.className = 'redeem-msg ' + (result.ok ? 'ok' : 'err');
}

async function redeemTierCode() {
  const input = document.getElementById('redeem-code-input');
  const msgEl = document.getElementById('redeem-msg');
  const raw = input ? input.value : '';

  // Owner-only DEV code is handled client-side; everything else goes server-side.
  const local = redeemCode(raw);
  if (!local.deferToServer) {
    showRedeemMsg(msgEl, local);
    if (local.ok) setTimeout(() => location.reload(), 850);
    return;
  }

  showRedeemMsg(msgEl, { ok: true, msg: 'Checking…' });
  const result = await redeemServerCode(raw);
  showRedeemMsg(msgEl, result);
  if (result.ok) {
    // Let the confirmation register, then reload so all tier-gated UI rebuilds.
    setTimeout(() => location.reload(), 850);
  }
}

// ─── Account: magic-link sign-in / sign-out ──────────────────────────────────

// Overnight wave 2026-11-24, Workstream A — the emailed-code step, made usable on the phone
// that receives the email (owner-observed: switching apps and typing ~3 digits at a time):
//   • a pasted or autofilled code is cleaned to its digits and verified on arrival (once);
//   • typing waits for Enter / Verify (the code length is a provider setting);
//   • the step survives the phone unloading the page while the person reads their email
//     (sessionStorage, this tab only, email + time only, 15 minutes);
//   • "Send a new code" (with the provider's cooldown) and "Use a different email";
//   • one verification at a time; the same failed code is never re-sent automatically;
//   • actionable messages (signinCode.js friendlyAuthError) in a polite live region.
const _signinStore = (() => { try { return window.sessionStorage; } catch { return null; } })();
let _verifyInFlight = false, _sendInFlight = false, _lastTriedCode = '', _codePrevLen = 0, _resendTick = 0, _codeSentAt = 0;
let _pendingAuthLink = null;
let _linkNotice = null;   // a Supabase sign-in link was opened here (session or error) — explained, never used
let _sendGen = 0;   // review R3: bumped by "Use a different email"; a send from an older generation is ignored

// iPhone UAT follow-up (owner, real iPhone + Gmail): the code step owns the sheet while a code is
// pending — the email box, the plan cards and the "Have a code?" box are hidden, so the only
// field on screen is the code box (and iOS has no email field to offer contacts for).
function setSigninFocus(on) {
  on = !!on && !isSignedIn();   // review R2: a signed-in sheet never shows the code-only view
  const shell = document.getElementById('upgrade-modal-body');
  if (shell?.classList?.toggle) shell.classList.toggle('signin-focus', !!on);
  const title = document.getElementById('signin-code-title'); if (title) title.hidden = !on;
  const emailStep = document.getElementById('signin-email-step'); if (emailStep) emailStep.style.display = on ? 'none' : '';
}
// After a sign-in completes with the sheet open, its heading still said "Sign in or create a free
// account" above "Signed in as …" (the sheet was configured only when it opened). Re-configure it for
// the signed-in state once the session is in place — now, or on the auth refresh that follows.
// Review R6: on EVERY signed-in refresh while the sheet is open (a late or failed plan check changes it too).
function refreshSheetAfterSignIn() {
  if (!isSignedIn()) return;   // the auth refresh that follows calls this again via updateAccountUI
  if (document.getElementById('modal-upgrade')?.classList?.contains('active')) { configureUpgradeModal(_lastUpgradeTrigger); keepSheetFocus(); }
}
function codeStepOpen() {
  const codeStep = document.getElementById('signin-code-step');
  return !!codeStep && codeStep.style.display !== 'none';
}
function closeCodeStep() {
  clearInterval(_resendTick);
  const codeStep = document.getElementById('signin-code-step'); if (codeStep) codeStep.style.display = 'none';
  const help = document.getElementById('signin-code-help'); if (help) help.style.display = 'none';
  setSigninFocus(false);
}

function showCodeStep(email, sentAt) {
  const codeStep = document.getElementById('signin-code-step');
  if (codeStep) codeStep.style.display = '';
  setSigninFocus(true);
  const help = document.getElementById('signin-code-help');
  if (help) help.style.display = '';
  const to = document.getElementById('signin-sent-to');
  if (to) to.textContent = email || '';
  _codeSentAt = sentAt || Date.now();
  renderResendState();
  clearInterval(_resendTick);
  _resendTick = setInterval(() => { if (renderResendState() === 0) clearInterval(_resendTick); }, 1000);
}
function renderResendState() {
  const btn = document.getElementById('signin-resend');
  const wait = resendWaitSeconds(_codeSentAt);
  if (btn) {
    btn.textContent = wait > 0 ? 'Send a new code (' + wait + 's)' : 'Send a new code';
    if (wait > 0) btn.setAttribute('aria-disabled', 'true'); else btn.removeAttribute('aria-disabled');
  }
  return wait;
}

async function sendSignInCode() {
  if (_sendInFlight) return;
  const emailEl = document.getElementById('signin-email');
  const email = (emailEl?.value || '').trim();
  const msgEl = document.getElementById('signin-msg');
  const input = document.getElementById('signin-code');
  if (!looksLikeEmail(email)) { showRedeemMsg(msgEl, { ok: false, msg: 'Enter your email address, then tap Send code.' }); emailEl?.focus(); return; }
  // N24 review F4: the resend cooldown applies to "Send code" too, for the address a code was just sent to.
  const pend = readPending(_signinStore);
  const wait = pend && pend.email.toLowerCase() === email.toLowerCase() ? resendWaitSeconds(pend.sentAt) : 0;
  if (wait > 0) {   // nothing is sent; the person goes (back) to the code step for the code already on its way
    showCodeStep(pend.email, pend.sentAt); input?.focus();
    showRedeemMsg(msgEl, { ok: true, msg: 'A code was just sent to ' + email + '. Enter it here — you can send a new one in ' + wait + 's.' });
    return;
  }
  _sendInFlight = true;
  const gen = ++_sendGen;
  const wasOnCodeStep = codeStepOpen(), prevSentAt = _codeSentAt;
  // iPhone: iOS Safari moves the keyboard to a field only when focus() runs INSIDE the tap — never
  // after a network round trip (which is why the keyboard used to stay on the email box and offer
  // contacts and saved addresses). So the code step opens and takes focus now, before the request.
  if (input) { input.value = ''; _codePrevLen = 0; }
  showCodeStep(email, Date.now());
  input?.focus();
  showRedeemMsg(msgEl, { ok: true, msg: 'Sending your code to ' + email + '…' });
  let result;
  try { result = await sendOtpCode(email); } finally { _sendInFlight = false; }
  if (isSignedIn()) { clearPending(_signinStore); closeCodeStep(); return; }   // review R2: signed in meanwhile (an earlier code)
  if (gen !== _sendGen) return;                                              // review R3: the person moved on to another email
  if (result.ok) {
    const now = Date.now();
    writePending(_signinStore, email, now);
    _lastTriedCode = '';
    showCodeStep(email, now);
    showRedeemMsg(msgEl, { ok: true, msg: codeSentMessage(email) });
  } else if (wasOnCodeStep && readPending(_signinStore)) {
    // a failed RESEND keeps the step: the earlier code may still be valid
    _codeSentAt = prevSentAt; renderResendState();
    showRedeemMsg(msgEl, result);
  } else {
    closeCodeStep();
    showRedeemMsg(msgEl, result);
    emailEl?.focus();
  }
}
async function resendSignInCode() {
  if (resendWaitSeconds(_codeSentAt) > 0) return;
  await sendSignInCode();
}
function changeSignInEmail() {
  _sendGen++;   // review R3: a send still in flight for the old address no longer reopens its code step
  clearPending(_signinStore);
  closeCodeStep();
  const input = document.getElementById('signin-code'); if (input) input.value = '';
  _lastTriedCode = ''; _codePrevLen = 0;
  showRedeemMsg(document.getElementById('signin-msg'), { ok: true, msg: '' });
  const em = document.getElementById('signin-email'); if (em) { em.focus(); em.select?.(); }
}

async function verifySignInCode(opts = {}) {
  if (_verifyInFlight) return { status: 'busy' };
  const email = document.getElementById('signin-email')?.value;
  const input = document.getElementById('signin-code');
  const code  = normalizeOtp(input?.value);
  if (input && input.value !== code) input.value = code;
  if (opts.auto && (code === _lastTriedCode || !looksComplete(code))) return { status: 'skipped' };
  const msgEl = document.getElementById('signin-msg');
  const btn = document.getElementById('signin-verify-btn');
  _verifyInFlight = true; _lastTriedCode = code;
  if (btn) btn.setAttribute('aria-disabled', 'true');
  showRedeemMsg(msgEl, { ok: true, msg: 'Verifying…' });
  let result;
  try { result = await verifyOtpCode(email, code); }
  finally { _verifyInFlight = false; if (btn) btn.removeAttribute('aria-disabled'); }
  showRedeemMsg(msgEl, result);
  if (result.ok) {   // onAuthChange → refreshTierUI → updateAccountUI flips to signed-in
    clearPending(_signinStore); clearInterval(_resendTick);
    if (input) input.value = '';
    _lastTriedCode = ''; _codePrevLen = 0;
    refreshSheetAfterSignIn();
    armResumeAfterSignIn();   // Commercial C2: finish the save this sign-in was for
  } else if (input) { input.focus(); try { input.select(); } catch {} }
  return { status: result.ok ? 'signed-in' : 'failed' };
}

// The field's own paste (press and hold → Paste): the copied text is used only to find the code. It
// is never stored or logged; only the extracted digits are ever sent, to verify.
function applyPastedCode(text) {
  const input = document.getElementById('signin-code');
  if (!input) return;
  const { code, confident, found } = extractOtp(text);
  if (!code || (!found && /[A-Za-z]/.test(text))) { showRedeemMsg(document.getElementById('signin-msg'), { ok: false, msg: PASTE_NO_CODE_MSG }); return; }
  // N24 review F2: a complete code replaces the field; a PARTIAL paste goes in at the caret
  // (digits already typed are kept), then the whole field is cleaned.
  let next;
  if (looksComplete(code)) next = code;
  else {
    const v = input.value || '';
    const s = input.selectionStart ?? v.length, en = input.selectionEnd ?? v.length;
    next = normalizeOtp(v.slice(0, s) + code + v.slice(en));
  }
  input.value = next; _codePrevLen = next.length;
  try { input.setSelectionRange(next.length, next.length); } catch {}
  if (!looksComplete(next)) return;
  // N24 review F3: verify by itself only when the paste was unambiguous.
  if (confident || !looksComplete(code)) verifySignInCode({ auto: true });
  else showRedeemMsg(document.getElementById('signin-msg'), { ok: true, msg: 'The pasted text had more than one number. Check this is the code from your email, then tap Verify.' });
}

// A complete code that arrives in one step (paste, the keyboard / OS suggestion, a drop)
// verifies by itself; anything else is cleaned to digits and waits for Enter / Verify.
function wireSigninCodeField() {
  const input = document.getElementById('signin-code');
  if (!input || input.dataset.wired) return;
  input.dataset.wired = '1';
  input.addEventListener('paste', (e) => {
    const text = e.clipboardData && e.clipboardData.getData('text');
    if (text == null) return;
    e.preventDefault();   // the field only ever receives digits
    applyPastedCode(text);
  });
  input.addEventListener('input', (e) => {
    const before = _codePrevLen;
    const code = normalizeOtp(input.value);
    if (code !== input.value) input.value = code;
    _codePrevLen = code.length;
    if (shouldAutoVerify({ inputType: e.inputType, prevLength: before, value: code })) verifySignInCode({ auto: true });
  });
}

// The page came back (the phone unloaded it while the person read the email): reopen the
// code step for the email the code went to.
function resumePendingSignIn() {
  if (isSignedIn()) { clearPending(_signinStore); return false; }
  const p = readPending(_signinStore);
  if (!p) return showLinkNotice();
  openUpgrade('general');   // first: opening the sheet refreshes the account block
  const em = document.getElementById('signin-email'); if (em) em.value = p.email;
  showCodeStep(p.email, p.sentAt);
  showRedeemMsg(document.getElementById('signin-msg'), { ok: true, msg: 'Enter the code we emailed to ' + p.email + ' — press and hold the box to paste it.' });
  document.getElementById('signin-code')?.focus();
  return true;
}

// A Supabase sign-in link (e.g. {{ .ConfirmationURL }} in an email template) was opened here. Its token
// was removed unused (detectSessionInUrl is off); say how to sign in instead of leaving the visitor
// silently signed out. Nothing is shown to someone who is already signed in.
function showLinkNotice() {
  const kind = _linkNotice; _linkNotice = null;
  if (!kind || isSignedIn()) return false;
  openUpgrade('general');
  showRedeemMsg(document.getElementById('signin-msg'), { ok: false, msg: LINK_NOT_USED_MSG });
  return true;
}

// Emailed sign-in LINK (prepared; inert until the Supabase template links to /?auth_th=…).
// The token leaves the address bar at once; it is spent only when the person taps the button,
// never on load (mail-system link scanners open links).
function takeAuthLinkFromUrl() {
  const href = (typeof location !== 'undefined' && location && location.href) || '';
  if (!href || !hasAuthLinkParams(href)) return;
  _linkNotice = sessionLinkKind(href);
  try { history.replaceState(history.state, '', stripAuthLink(href)); } catch {}   // always removed
  if (!AUTH_LINK_ENABLED) return;   // N24 review F1: switched off until the owner activates it
  const link = readAuthLink(href);
  if (link) _pendingAuthLink = link;
}
function showPendingAuthLink() {
  if (!_pendingAuthLink) return false;
  openUpgrade('general');
  const step = document.getElementById('signin-link-step');
  if (step) step.style.display = '';
  document.getElementById('signin-link-btn')?.focus();
  return true;
}
async function finishLinkSignIn() {
  if (!_pendingAuthLink || _verifyInFlight) return { status: 'none' };
  const link = _pendingAuthLink; _pendingAuthLink = null;   // single attempt: the token is single-use
  const step = document.getElementById('signin-link-step'); if (step) step.style.display = 'none';
  const msgEl = document.getElementById('signin-msg');
  _verifyInFlight = true;
  showRedeemMsg(msgEl, { ok: true, msg: 'Signing you in…' });
  let result;
  try { result = await verifyOtpCode('', '', { tokenHash: link.tokenHash, type: link.type }); } finally { _verifyInFlight = false; }
  showRedeemMsg(msgEl, result);
  if (result.ok) { clearPending(_signinStore); refreshSheetAfterSignIn(); armResumeAfterSignIn(); }
  return { status: result.ok ? 'signed-in' : 'failed' };
}

async function doSignOut() {
  await signOutAccount();
  try { purgeForeignMarketSlots(''); } catch (e) { console.warn(e); }   // E2: no account's server-held markets stay on a signed-out device (R3: never blocks the reload)
  cancelResumeAndPlan();   // Commercial C2: nothing carries past a sign-out
  updateAccountUI();
  location.reload();
}

function updateAccountUI() {
  const signedIn = isSignedIn();
  const signinRow = document.getElementById('signin-row');
  const accountRow = document.getElementById('account-row');
  if (signinRow)  signinRow.style.display  = signedIn ? 'none' : '';
  if (accountRow) accountRow.style.display = signedIn ? '' : 'none';
  const emailEl = document.getElementById('account-email');
  if (emailEl) emailEl.textContent = getUserEmail();
  // Mobile Phase 0: the plan check could not reach the server — premium stays off (fail closed); say why.
  const planNote = document.getElementById('account-plan-unverified');
  if (planNote) planNote.hidden = !(signedIn && entitlementStatus() === 'unverified');
  // Reset the sign-in steps when signed out (back to the email step) — but NOT while a code
  // is pending for this tab (overnight A browser finding: any auth refresh, or reopening the
  // sheet, used to hide the code field the person was about to fill).
  if (!signedIn && !readPending(_signinStore) && !_sendInFlight) {
    closeCodeStep();
    const codeInput = document.getElementById('signin-code');
    if (codeInput) codeInput.value = '';
  }
  if (signedIn) { const help = document.getElementById('signin-code-help'); if (help) help.style.display = 'none'; setSigninFocus(false); refreshSheetAfterSignIn(); }
}

// ── Wave A1 auth chip (util-bar) ─────────────────────────────────────────────
// Pure state→presentation mapping. `init` (ready=false) shows a neutral chip and
// no action until the first auth resolution completes — isSignedIn()===false is
// NOT evidence that initialization finished. Never exposes the email.
function authChipUI(ready, signedIn) {
  if (!ready) return { label: '…', aria: 'Checking sign-in status', action: null };
  return signedIn
    ? { label: 'Signed in', aria: 'Account — signed in', action: 'account' }
    : { label: 'Sign in',  aria: 'Sign in',              action: 'signin' };
}

let _authReady = false;

function renderAuthChip() {
  const chip = document.getElementById('auth-chip');
  if (!chip) return;
  const ui = authChipUI(_authReady, isSignedIn());
  chip.textContent = ui.label;
  chip.setAttribute('aria-label', ui.aria);
}

function handleAuthChipClick() {
  const ui = authChipUI(_authReady, isSignedIn());
  if (!ui.action) return;   // init state: inert until auth readiness resolves
  // Both views live in the existing upgrade modal's account block — signed-out
  // shows the sign-in row, signed-in shows the account row (updateAccountUI).
  openUpgrade(ui.action === 'account' ? 'general' : 'save');
}

// Re-render every tier-dependent surface after the server tier resolves (boot)
// or after sign-in/out — without re-binding the badge's tap listener.
function refreshTierUI() {
  const t = getActiveTier();
  const label = t === 'pro' ? 'PRO' : t === 'investor' ? 'INVESTOR' : 'STARTER';
  document.querySelectorAll('.tier-badge').forEach(b => { b.textContent = label; });
  applyTierToUI();
  renderAllSlots();
  renderGuideMarketIntel();
  updateAccountUI();
  renderAuthChip();
}

// Wave 5 (SR-3): the dev-mode banner and its indicator are gone with Dev Mode
// itself. The nav-lock invariants (tests/layout.test.mjs) are re-pinned in the
// same commit: the .dev-mode-banner element, its CSS offset rule, and the JS
// toggle no longer exist — the nav is unconditionally top:0.

// ─── Apply tier to UI ─────────────────────────────────────────────────────────

function applyTierToUI() {
  const tier      = getActiveTier();
  const unlockAll = (tier === 'investor' || tier === 'pro');
  document.querySelectorAll('.locked-overlay').forEach(el => {
    el.style.display = unlockAll ? 'none' : '';
  });
  document.querySelectorAll('.locked-content').forEach(el => {
    el.style.filter = unlockAll ? 'none' : '';
    el.style.opacity = unlockAll ? '1' : '';
  });
}

// ─── Region-keyed Guide intel (item 4) ───────────────────────────────────────

// Open the upgrade modal with a given trigger (used by generated intel blocks)
function openUpgrade(trigger) {
  configureUpgradeModal(trigger || 'general');   // resets a stale code step (review R1)
  openModal('modal-upgrade');
  keepSheetFocus();                              // DF-SIGNIN-SHEET: never leave focus on a now-hidden control
}

function _kFmt(v) { return '$' + Math.round(v / 1000) + 'k'; }

// Build the intel HTML for a single market slug. Free numbers come from the bundle;
// premium notes/sources come from `intel` (the server's get_market_intel row, or
// null) — already tier-gated server-side, so editing localStorage can't unlock them.
function buildRegionIntel(slug, tier, intel) {
  const flip   = FLIP_MARKETS[slug];
  const str    = STR_MARKETS[slug];
  const ltr    = LTR_MARKETS[slug];
  const label  = getMarketLabel(slug);            // "Charlotte, NC"
  if (!flip && !str && !ltr) return '';
  const isPro  = tier === 'pro';                  // for the depth tag only
  const note   = txt => txt ? `<div class="gi-note">${txt}</div>` : '';  // server already gated by tier

  const rows = [];

  if (flip) {
    rows.push(`<div class="guide-item"><div class="gi-label">Median ARV · Days on market</div><div class="gi-val">$${Math.round(flip.medianArv / 1000)}k · ${flip.dom} days</div>${note(intel && intel.rehab_note)}</div>`);
    // GUIDE-02 / GUIDE-03 / GUIDE-06 (owner phone audit 2026-12-21): say how these two market ranges relate to the calculator's
    // own figures (the Guide said 62–66% where the tool uses 70%, and $2,350–$3,400 a month where the tool pre-filled $546),
    // and write the unit one way ("/sqft").
    rows.push(`<div class="guide-item"><div class="gi-label">Disciplined offer (ARV rule)</div><div class="gi-val">${Math.round(flip.arvRuleLow * 100)}–${Math.round(flip.arvRuleHigh * 100)}% of ARV − repairs</div><div class="gi-note">What disciplined buyers in this market tend to pay, for reference. The calculator's quick rule stays at 70% (75% if you do the work yourself).</div></div>`);
    rows.push(`<div class="guide-item"><div class="gi-label">Mid rehab (hired-out)</div><div class="gi-val">$${flip.repairLow}–${flip.repairHigh}/sqft</div></div>`);
    rows.push(`<div class="guide-item"><div class="gi-label">Typical monthly hold</div><div class="gi-val">$${flip.monthlyHoldLow.toLocaleString()}–$${flip.monthlyHoldHigh.toLocaleString()}</div><div class="gi-note">A rough market-wide range, sized from the median resale value. The calculator works out your own property's holding cost and shows loan cost on its own line, so the two will differ.</div></div>`);
  }

  // STR viability — free numbers from STR_MARKETS; analyst note from the server.
  if (str) {
    rows.push(`<div class="guide-item"><div class="gi-label">STR potential</div><div class="gi-val">${_kFmt(str.revLow)}–${_kFmt(str.revHigh)}/yr · ${Math.round(str.occLow * 100)}–${Math.round(str.occHigh * 100)}% occ.</div>${note(intel && (intel.benchmark_note || intel.regulatory_note))}</div>`);
  } else if (intel && intel.str_viability) {
    rows.push(`<div class="guide-item"><div class="gi-label">STR potential</div><div class="gi-val">${intel.str_viability}${intel.str_rev_low ? ' · ' + _kFmt(intel.str_rev_low) + '–' + _kFmt(intel.str_rev_high) + '/yr' : ''}</div></div>`);
  }

  // Long-term rental — free numbers from LTR_MARKETS; analyst note from the server (Pro).
  if (ltr) {
    // DF-2026-10-25-01: most LTR_MARKETS entries carry no capRate — show the cap clause only when the market has one
    // (never "NaN% cap"); rent and vacancy render as before.
    const hasCap = Number.isFinite(ltr.capRate);
    rows.push(`<div class="guide-item"><div class="gi-label">Long-term rent (2BR)${hasCap ? ' · cap rate' : ''}</div><div class="gi-val">$${Math.round(ltr.rent2br).toLocaleString()}/mo${hasCap ? ` · ${(ltr.capRate * 100).toFixed(1)}% cap` : ''} · ${Math.round(ltr.vacancyRate * 100)}% vac.</div>${note(intel && intel.ltr_note)}</div>`);
  }

  // Source link — the server returns source_url / ltr_source_url only for Pro.
  const src = intel && (intel.source_url || intel.ltr_source_url);
  if (src) rows.push(`<div class="guide-item"><div class="gi-label">Source</div><div class="gi-note"><a class="hint-link" href="${src}" target="_blank" rel="noopener">${new URL(src).hostname.replace('www.', '')}</a></div></div>`);

  // Pro gets a richer header tag so the added depth is legible
  const depthTag = isPro
    ? '<span class="intel-depth pro">Pro · full intel</span>'
    : (tier === 'investor' ? '<span class="intel-depth">Investor · benchmarks</span>' : '');

  const cityOnly = label.split(',')[0];
  return `
    <div class="locked-section">
      <div class="locked-content">
        <div class="guide-section">
          <h3>${label} Market Intel ${depthTag}</h3>
          ${rows.join('')}
        </div>
      </div>
      <div class="locked-overlay">
        <div class="locked-overlay-inner">
          <div class="locked-icon">🔒</div>
          <div class="locked-label">${cityOnly} Intel</div>
          <div class="locked-msg">Investor unlocks your market benchmarks · Pro adds analyst notes &amp; sources</div>
          <button class="locked-upgrade-btn" onclick="openUpgrade('region')">Upgrade to Unlock</button>
        </div>
      </div>
    </div>`;
}

// Wave 5 (SR-1, launch-blocking compliance): the old ladder sold preferential
// funding treatment as a paid benefit. That violates the product law — paid
// tiers buy DealFit APPLICATION FEATURES ONLY; Starter, Investor, and Pro
// receive identical CPC Get Funding pathway, routing, and review treatment.
// The replacement states that law to every tier; tests/tierlaw.test.mjs pins
// the prohibited-claim sweep across the whole shipped bundle.
function buildFundingLadderHTML(tier) {
  const rung = (key, name, lines) => {
    const active = key === tier;
    return `<div class="ladder-rung${active ? ' active' : ''}">
      <div class="ladder-tier">${name}${active ? ' <span class="ladder-you">you</span>' : ''}</div>
      <div class="ladder-text">${lines}</div>
    </div>`;
  };
  return `
    <div class="guide-section">
      <h3>How Funding Works</h3>
      <p class="gi-note" style="margin-bottom:10px">The funding button works the same on every tier — free, Investor, and Pro all reach Clear Path Capital the same way, with the same review. Paid tiers add DealFit app features, never funding treatment.</p>
      ${rung('starter', 'Starter — Free', 'Analyze deals, save your pipeline, and submit to Clear Path Capital — at no cost.')}
      ${rung('investor', 'Investor', 'Everything in Starter, plus server-verified quantitative market intel for your regions and one-tap deal-summary sharing.')}
      ${rung('pro', 'Pro', 'Everything in Investor, plus the full analyst layer — notes and sources for every market you track.')}
    </div>`;
}

// Investor-only "Upgrade to Pro" card — the Pro delta is app features only (SR-1).
function buildInvestorUpgradeCTA() {
  return `
    <div class="guide-pro-cta">
      <div class="gpc-eyebrow">You're on Investor</div>
      <div class="gpc-title">Pro adds the full analyst layer</div>
      <ul class="gpc-list">
        <li>All 6 of your markets (vs 4)</li>
        <li>Full analyst notes &amp; sources for every market — not just the numbers</li>
      </ul>
      <button class="btn-redeem gpc-btn" onclick="openUpgrade('general')">See Pro</button>
    </div>`;
}

let _guideRenderToken = 0;
async function renderGuideMarketIntel() {
  const container = document.getElementById('guide-market-intel');
  if (!container) return;
  const token = ++_guideRenderToken;
  const tier  = getActiveTier();
  // Wave 2026-12-13 (§7): the plan's own regions only — a slot held beyond the plan's count (after a downgrade) is listed,
  // not rendered with its benchmarks; Pro: all six.
  const nSlots = getUnlockedSlotCount();
  const slugs = [], held = [];
  for (let i = 0; i < 6; i++) { const m = getMarketForSlot(i); if (m) (i < nSlots ? slugs : held).push(m); }

  const paint = (intelMap, detailsUnavailable = false) => {
    let html;
    if (!slugs.length) {
      // Design-system wave: the shared empty state (states.js), same guidance copy.
      html = stateHtml({ kind: 'empty', icon: '📍', title: 'No market regions yet',
        body: 'Pick a market region on the Fix &amp; Flip or Rentals tab to see its benchmarks here.' });
    } else {
      html = slugs.map(s => buildRegionIntel(s, tier, intelMap && intelMap.get(s))).filter(Boolean).join('');
      // Mobile Phase 0: say so when the paid details could not load — the numbers above are
      // DealFit's built-in benchmarks, never a cached or "refreshed" copy of the details.
      if (detailsUnavailable) html += '<div class="gi-offline" role="status">Premium market details couldn’t load — no connection to DealFit’s server. The benchmarks shown are DealFit’s built-in figures.</div>';
    }
    if (held.length) html += '<p class="gi-note">Held outside your plan: ' + held.map(m => escapeHtml(getMarketLabel(m))).join(', ') + '. Your plan includes ' + nSlots + ' market regions.</p>';   // wave 2026-12-13
    // Investor sees what Pro adds; the funding ladder is shown to everyone.
    if (tier === 'investor') html += buildInvestorUpgradeCTA();
    html += buildFundingLadderHTML(tier);
    container.innerHTML = html;
    applyTierToUI();  // re-apply lock state to the freshly generated locked sections
  };

  paint(null);  // free numbers immediately — no blank flash while the depth loads

  // Premium depth (analyst notes/sources) for investor/pro — fetched + tier-gated
  // server-side. A render token drops a stale fetch if a newer render started.
  if (slugs.length && (tier === 'investor' || tier === 'pro')) {
    const intelMap = await fetchMarketIntel(slugs);
    if (token !== _guideRenderToken) return;
    if (intelMap.size) paint(intelMap);
    else if (intelMap.unavailable) paint(null, true);
  }
}

// ─── First-launch onboarding — gate on primaryMarket (Task 3) ────────────────

function initOnboarding() {
  // Business-card ?install=1 visit: "Get the App" owns this visit; the market
  // picker waits for the next one (nothing is stored, so it simply reappears).
  if (installLinkVisit) return;
  // Overnight A (browser finding): a visit that is finishing a sign-in (an emailed link, or a
  // code sent from this tab) is about that; the picker would cover the sign-in step. It waits
  // for the next visit (nothing is stored, so it simply reappears).
  if (_pendingAuthLink || _linkNotice || readPending(_signinStore)) return;
  // Commercial C1: a visitor who came from a public tool page (/?tool=) asked for that analyzer;
  // the first-launch picker would cover it before any value. The inline "Pick Market" chip stays,
  // and the picker simply reappears on the next plain visit (nothing is stored).
  if (toolLink) return;
  if (deleteLinkVisit) return;   // the public deletion page's link: the picker waits for a plain visit
  if (planLink) return;     // 2026-12-22: a visitor sent by the app's plans sheet asked for the plans; the picker waits for a plain visit
  if (sharedOpen) return;   // 3.5.2: a visitor who opened a shared deal asked to see that deal; the picker waits for a plain visit
  if (localStorage.getItem('primaryMarket') || localStorage.getItem('onboardingSkipped')) return;
  openMarketPicker(0, true /* isFirstLaunch */);
}

// ─── Expose globals (called from inline HTML onclick handlers) ────────────────

Object.assign(window, {
  // nav
  showPage,
  // Mobile Phase 0: read-only reconnect (plan check, saved deals, markets)
  retryConnection: retryNow,
  // modals
  openModal,
  closeModal,
  pickerCancel,
  // flip
  analyzeFlip: analyzeFlipValidated,
  // DF-P1: Quick read → the full analysis. FF-08 (owner audit 2026-12-21): in the guided steps the input sections are hidden on the
  // results step, so the button did nothing there; it now opens Step 4, the first step whose figures DealFit assumed.
  openFlipDetails: () => { const pg = document.getElementById('page-flip'); if (pg && pg.classList.contains('uw-steps')) { uwShow(4); try { window.scrollTo(0, 0); } catch { /* no window */ } } else openFlipDetails(); },
  setFlipPreset,
  resetFlip,
  // rental
  analyzeRental: analyzeRentalValidated,
  setRentalPreset: setRentalPresetWithHint,
  resetRental,
  // rental sub-views: Long-Term (LTR / DSCR) + BRRR
  switchRentalView,
  analyzeLtr: analyzeLtrValidated,
  setLtrPreset,
  resetLtr,
  analyzeBrrr: analyzeBrrrValidated,
  setBrrrPreset,
  resetBrrr,
  // Wave 5 (SR-3): the subscription-tier branch of setTier is GONE — no
  // window-exposed control may mutate paid display state. Rehab-cost tiers
  // (Light/Mid/Full, repair.js) are unrelated to subscriptions and keep their
  // setter under an unambiguous name.
  // Stale-result law: estimator writes count as input changes.
  setRepairTier: (name, el) => { setRepairTier(name, el); refreshStale('flip'); },
  startCheckout,
  continuePlanCheckout,
  // Rapid Fire any-exit v1 (2026-11-29)
  openRapidFire,
  rfSetStrategy: rfUiSetStrategy,
  rfSetBrrrr: rfUiSetBrrrr,
  rfSetStrMode: rfUiSetStrMode,   // DF-RF-STR
  rfOpenFullAnalyzer,
  rfBack,
  rfConfirmReplace,
  rfCancelReplace,
  togglePaidPlans,          // DF-SIGNIN-SHEET: the signed-out "Compare paid plans" control
  manageSubscription,
  calcRepair,
  useRepairEstimate: (...a) => { const r = useRepairEstimate(...a); refreshStale('flip'); refreshFinNote(); return r; },
  undoRepairEstimate: (...a) => { const r = undoRepairEstimate(...a); refreshStale('flip'); refreshFinNote(); return r; },
  updateSelfReno,
  // pipeline
  saveDeal: (type, ...a) => { attachRentalDealMarket(type); attachLocationExtras(type); return saveDeal(type, ...a); },   // DF-LOCATION: county / ZIP ride on the saved result   // 2026-12-10: a rental deal keeps the market chosen for it
  renderPipeline,
  filterPipeline,
  toggleDeal,
  wsReveal, wsOpen, wsClose, wsPick, wsRecalc, wsGo, wsRerunDeal,
  requestDelete,
  confirmDelete,
  // pipeline edit-in-place (UX wave) — canonical-engine recompute lives in pipeline.js
  startDealEdit,
  cancelDealEdit,
  saveDealEdits,
  peSwitchFinMode,   // 2026-12-10: the editor's explicit financing-mode switch
  reviewDeal,
  cancelDealReview,
  cancelReviewAndClear,   // handoff 2026-12-24 F7: the banner's Cancel review button
  // repair-provenance corrective: governed self-toggle swap + explicit estimator re-adopt
  dealEditSelfToggled,
  dealEditUseEstimate,
  // Track D: non-mutating max-offer what-if (analyzer + pipeline entry points)
  showMaxOfferScenario,
  dealEditMarketChanged,
  dealEditRepTouched,
  // share
  openShareApp,
  shareDeal,
  // install
  openInstall,
  triggerInstall,
  // guide mode
  toggleGuideMode,
  // UX helpers
  updateCarryTotal,
  updateSelfManage,
  updateSelfManageFor,
  updateOccHint,
  updateEffRevHint,
  clearNewDeal,
  // market slots
  handleSlotClick,
  handleLockedSlot,
  // market picker (2-step)
  pickerSearch,
  pickerSelectState,
  pickerSelectMarket,
  pickerBack,
  confirmMarketChange,
  // upgrade — Wave 5: real checkout via the trusted server path (SR-4)
  redeemTierCode,
  sendSignInCode,
  verifySignInCode,
  resendSignInCode,
  changeSignInEmail,
  finishLinkSignIn,
  signOutAccount: doSignOut,
  openDeleteAccount, closeDeleteAccount, deleteAccountSendCode, deleteAccountConfirm,
  openUpgrade,
  // auth chip (Wave A1) — pure mappers exposed for the executable test suite
  handleAuthChipClick,
  authChipUI,
  saveButtonUI,
  // D-1 P1-B signed-out modal priority — same pure-mapper contract
  upgradeModalLayout,
  // pipeline funding (clearpath)
  handlePipelineFundingClick,
});

// ─── Init ─────────────────────────────────────────────────────────────────────

// Migrations must run first — before any storage reads
migrateMarketStorage();   // marketSlots[] → primaryMarket / market_2
migrateGuideMode();       // "beginner"/"pro" → "on"/"off"

// Read (and strip) the business-card ?install=1 deep link before anything that
// could open a modal or a toast consults it.
const installLinkVisit = consumeInstallLink();

initInstallHint();
initGuideMode();
initCurrencyInputs();
// User-edited guards for the % / number fields — armed BEFORE the first preset
// render so (a) a keystroke that landed before this module ran is recognised
// as the user's (value already differs from the HTML default) and (b) every
// later keystroke marks the field. Programmatic writes never fire 'input'.
// DF-P1 (re-verification N1): the flip rate, points and buying / selling costs
// are listed too, so a keystroke during a saved-deal review makes them the
// user's own in the quick read. No preset or default writer reads their marks.
['l-down','l-vac','l-pm','l-maint','l-capex','l-rate','b-contingency','b-hold','b-refiltv','v-util','b-vac','b-pm','b-maint','b-capex','f-hold','f-rate','f-points','f-cc1','f-cc2','v-occ','v-down','v-mgmt'].forEach(id => {
  const el = document.getElementById(id);
  if (!el) return;
  if (el.value !== '' && el.value !== (el.defaultValue == null ? '' : String(el.defaultValue))) el.dataset.userEdited = '1';
  el.addEventListener('input', (e) => { el.dataset.userEdited = '1'; if (!e || e.isTrusted) delete el.dataset.reviewPrefill; });   // a real keystroke during a review makes the value the user's own (pass-4 corrective)
});
// RF-P1 legacy-zero correction: a real keystroke in one of the five zero-valid Flip fields makes its value the investor's
// own entry, so a zero typed over a legacy saved zero is honored. Programmatic writes fire no trusted input.
FLIP_ZERO_OK.forEach(id => { const el = document.getElementById(id); if (el) el.addEventListener('input', (e) => { if (e && e.isTrusted) el.dataset.zeroEntered = '1'; }); });
initTierBadge();
handleCheckoutReturn();   // Wave 5: checkout return is a sync TRIGGER, never entitlement
applyTierToUI();
initRapidFire({ showPage, switchRentalView, refreshMask, back: () => { if (!canStepBack()) return false; history.back(); return true; },
  // Tax default: the market the analyzers use (renderMarketSlots' guard: an unlocked, populated active slot, else slot 0 — review L1),
  // its LTR tax data, else the flat fallback. Each transfer starts a new draft with the analyzer's own Clear & New Deal;
  // `reviewing` names a pending saved-deal review in that analyzer (the transfer asks first, and never saves).
  // RF-P2 (Dan, 2026-12-01): the same market also supplies the Flip holding cost and the LTR vacancy the full
  // analyzers start from, through their own helpers (regional fallback included); the tax rate is unchanged.
  getMarket: () => { const slot = _activeSlot < getUnlockedSlotCount() && getMarketForSlot(_activeSlot) ? _activeSlot : 0; const id = getMarketForSlot(slot);
                     return id ? { id, label: getMarketLabel(id), taxRate: LTR_MARKETS[id]?.taxRate, vacPct: ltrVacancyPct(id),
                                  // RF-P1 F1 (fix 2026-12-14): the profit target the Fix & Flip analyzer starts this market with (setFlipPreset's rule)
                                  flipTarget: (() => { try { const m = getFlipMarket(id); return Math.max(10000, Math.round(((m && m.medianArv) || 300000) * 0.09 / 1000) * 1000); } catch { return null; } })(),
                                  // DF-RF-STR: the occupancy and nightly range the Short-Term analyzer starts this market with (rental.js strMarketStart)
                                  str: (() => { try { return strMarketStart(id); } catch { return null; } })() } : null; },
  // RF-07: Fix & Flip opens on its last input step ("Profit target"), with every carried figure filled and Results one tap away.
  afterOpen: (type) => { if (type === 'flip' && typeof uwShow === 'function') { uwShow(6); try { window.scrollTo(0, 0); } catch { /* not in a browser */ } } syncNightly(); },
  clearDeal: (type) => clearNewDeal(type), openModal, closeModal,
  reviewing: (type) => { const rid = getReviewingDealId(); const d = rid != null ? getDeals().find(x => x.id === rid) : null; return d && d.type === type ? (d.name || 'this saved deal') : null; } });   // Rapid Fire: wires its own fields (after the currency masks); no work until opened
initNightlyRate();
renderAllSlots();
try { initUwSteps({ analyze: () => (window.analyzeFlip || analyzeFlip)() }); } catch (e) { console.warn('Guided steps unavailable:', e); }   // 2026-12-10: seven guided steps / desktop workspace
renderGuideMarketIntel();   // item 4: build region intel from selected markets
// Public tool pages (/risk-evaluation/ and the calculator pages) link in as
// /?tool=<name>: open that analyzer and strip the parameter. Nothing is
// prefilled, stored or opened as a modal; an unknown name is ignored. The
// first-launch market picker also waits for the next plain visit (Commercial C1).
// The public deletion page's link (/?delete=1): the visit is about that, so the first-launch market picker waits (review round 9, L3).
// Read here, before anything rewrites the address; accountDeletionView.js keeps the intent and removes the parameter.
const deleteLinkVisit = (() => { try { return new URLSearchParams(location.search).get('delete') === '1'; } catch { return false; } })();
const planLink = readPlanLink();   // 2026-12-22: a "?plan=" link from the iPhone app's plans sheet
const toolLink = consumeToolLink();
if (toolLink) {
  showPage(toolLink.page, document.querySelector('.nav-btn[data-tab="' + toolLink.page + '"]'));
  if (toolLink.view) switchRentalView(toolLink.view, document.getElementById('subtab-' + toolLink.view));
}
takeAuthLinkFromUrl();   // overnight A: an emailed sign-in token never lingers in the address bar (and the picker waits)
// Design-system wave: the History-API view stack starts AFTER the URL clean-ups
// above (each replaces the entry) and a tool link's page choice (which becomes
// the root entry), and BEFORE anything can open a sheet.
initViewStack({
  showPage: (id) => showPage(id),
  closeModal: (id) => closeModal(id),
  currentPage: currentPageId,
  isRequired: (id) => { const m = document.getElementById(id); return !!(m && m.dataset && m.dataset.required); },
});
initSheetFocus();   // design-system wave (a11y): Tab stays inside the top open sheet
// Native-readiness wave: inside the Capacitor app only (a no-op on the web) —
// Android Back steps the view stack above, links open in the in-app browser,
// deep links map to a bundled page, status bar and keyboard are configured.
try {
  initPlatform({
    canStepBack,
    requiredSheetOpen: () => { const t = topSheet(); const m = t && document.getElementById(t); return !!(m && m.dataset && m.dataset.required); },
    authParams: AUTH_LINK_PARAMS,
  });
} catch (e) { console.warn(e); }   // never stops the boot below
try { initA11y(); } catch (e) { console.warn(e); }
// Design-system wave (review finding 6): ltr.js and brrr.js (protected engine
// files, unchanged this wave) still write the Title Case 'Monthly Rent' into the
// rent label on every analysis. Keep the label sentence case without touching
// them: when that exact legacy string appears, it is re-cased in place. Display
// copy only — no value, band or calculation is read or written.
if (typeof MutationObserver !== 'undefined') {
  ['l-rent-label', 'b-rent-label'].forEach(id => {
    const lab = document.getElementById(id);
    if (!lab) return;
    new MutationObserver(() => { if (lab.textContent === 'Monthly Rent') lab.textContent = 'Monthly rent'; })
      .observe(lab, { childList: true, characterData: true, subtree: true });
  });
}
// 3.5.2 (owner phone check 2026-12-22: "we should allow the sharee to analyze the deal. It should not come through blank"):
// the shared page's button leaves the deal's saved inputs in this tab's session storage (sharedView.js); they are read ONCE
// here, put into the right analyzer through the same prefill a saved-deal review uses, and analyzed. Inputs only: a shared
// link carries no owner notes, and a deal shared with its address hidden carries no street or ZIP. Nothing is saved.
const SHARED_KEY = 'dealfit.openShared';
function takeSharedDeal() {
  let raw = null;
  try { raw = window.sessionStorage.getItem(SHARED_KEY); if (raw != null) window.sessionStorage.removeItem(SHARED_KEY); } catch { return null; }
  if (!raw || raw.length > 20000) return null;
  let o; try { o = JSON.parse(raw); } catch { return null; }
  if (!o || typeof o.type !== 'string' || !Object.prototype.hasOwnProperty.call(REVIEW_FIELDS, o.type) || !o.data || typeof o.data !== 'object' || Array.isArray(o.data)) return null;
  return { type: o.type, data: o.data };
}
function openSharedDeal(o) {
  const r = reviewDeal(null, { id: null, type: o.type, name: '', notes: '', data: o.data });
  if (!r || r.status !== 'shared') return false;
  try { ({ flip: analyzeFlipValidated, rental: analyzeRentalValidated, ltr: analyzeLtrValidated, brrr: analyzeBrrrValidated })[o.type](); } catch (e) { console.warn('Shared deal could not be analyzed:', e); }
  try { window.scrollTo(0, 0); } catch {}
  return true;
}
// Taken here, before the first-launch picker decides; opened at the very end of this file, once every form is fully set up
// (the State pickers are filled last, and a form touched after Analyze would mark the result out of date).
const sharedOpen = toolLink ? null : (() => { try { return takeSharedDeal(); } catch { return null; } })();
initOnboarding();
openInstallFromLink();      // business-card QR: open "Get the App" after load

// Server-side entitlement: read the user's real tier on load (and again on any
// sign-in/out), then refresh every tier-gated surface. The synchronous render
// above paints from the cached tier for speed; this corrects it from the server.
onAuthChange(refreshTierUI);
onAuthChange(syncPipelineOnAuth);
onAuthChange(syncMarketsOnAuth);   // UX wave finding 3: market slots follow the account
// DF-OWNER-01: after every plan check, ask the server whether THIS account is an owner principal; only an
// explicit yes shows the preview control (account sheet) and, while a preview is on, the preview pill.
initOwnerPreview({ refreshTierUI });
// Lane-5 R7 + O1: on a direct account switch (or a boot with another account's slots on the
// device) hide the other account's data BEFORE the plan check, which may be slow, fail or
// never return: its server-held market slots, its saved deals (and a review of one) and its
// email on the account line. Synchronous, no network write: purge + re-render only.
onAuthChange(hideForeignAccountData, { beforeEntitlement: true });
function hideForeignAccountData() {
  if (purgeForeignMarketSlots() > 0) { renderAllSlots(); renderGuideMarketIntel(); }
  // B: an analyzer holding another account's saved deal is cleared (before its pipeline goes, so a
  // review of that deal is cancelled through the normal path). The same account keeps its forms.
  const uidNow = isSignedIn() ? (getUserId() || '') : '';
  // N1124 identity boundary: the forms were last shown to a different signed-in account → clear
  // every analyzer, typed-only drafts included (inputs, result, name, notes, review mode).
  const leftAccount = !!formAccount && formAccount !== uidNow;
  if (leftAccount) cancelResumeAndPlan();   // review R1-F3: nothing pending carries to another account
  for (const t of Object.keys(analyzerOwner)) {
    if (leftAccount || (analyzerOwner[t] && analyzerOwner[t] !== uidNow)) { try { clearForeignAnalyzer(t); } catch (e) { console.warn(e); analyzerOwner[t] = ''; } }
  }
  setFormAccount(uidNow);
  const rid = getReviewingDealId();
  const reviewedType = rid != null ? (getDeals().find(d => d.id === rid) || {}).type : null;
  if (dropForeignPipeline()) {
    if (reviewedType) cancelDealReview(reviewedType);
    if (document.getElementById('page-pipeline')?.classList.contains('active')) renderPipeline();
  }
  updateAccountUI();
}
// Lane-5 R1b: another tab may purge or pull the shared market slots (localStorage) while this
// tab's own sync changes nothing; re-render from storage so this page never keeps showing a
// value that storage no longer holds. Display only: no network write, no sync.
// 3.5.27 (review 20): the plan (`tier`) too. A plan change in another window can lock the region shown here.
let _slotStorageRender = 0;
window.addEventListener('storage', (e) => {
  if (e.key !== null && !/^(tier|primaryMarket|market_\d|slotChangeDates|marketSlotFrom_\d)$/.test(e.key)) return;
  clearTimeout(_slotStorageRender);
  _slotStorageRender = setTimeout(() => { renderAllSlots(); renderGuideMarketIntel(); }, 50);
  document.querySelectorAll('.tier-badge').forEach(b => { b.textContent = getActiveTier().toUpperCase(); });
});
// Wave A1 (auth chip readiness): the boot promise is the proven completion
// boundary — it resolves only after the initial getSession() settled, the auth
// subscription is wired, and the first entitlement sync + notify ran. Until
// then the chip stays in its neutral init state; no timers, no guessing.
initConnectivity();   // Mobile Phase 0: banner + online/visibility retry wiring, before the first server call settles
wireSigninCodeField();
initAuthAndEntitlement().then(() => {
  _authReady = true;
  renderAuthChip();
  if (!showPendingAuthLink()) resumePendingSignIn();   // overnight A
  handlePlanLink();   // 2026-12-22: a "?plan=" link from the iPhone app, once sign-in state is known
  // The deletion link, signed out: say what to do. Signed in, accountDeletionView.js has already opened its sheet.
  if (deleteLinkVisit && !isSignedIn() && deleteIntentPending() && _openModalCount === 0) { openUpgrade('general'); showToast('Sign in to delete your account.', 6500); }
});

// Keep the (account-scoped) pipeline in step with auth: pull it from the server on
// sign-in / session restore, drop it on sign-out. Re-render if the pipeline tab is
// open so it reflects the change without a manual nav.
async function syncPipelineOnAuth() {
  if (isSignedIn()) await hydratePipeline();
  else clearPipelineCache();
  if (document.getElementById('page-pipeline')?.classList.contains('active')) {
    renderPipeline();
  }
  resumeAfterSignIn();   // Commercial C2: a save waiting for this account's pipeline
}
onPipelineReloaded(resumeAfterSignIn);   // review R1-F2: …and after a retry's re-load too

// UX wave finding 3: pull the account's market slots down (and push local-only
// slots up) whenever auth resolves, then re-render every slot surface. Sign-out
// keeps unattributed local-only slots (signed-out users keep the existing local
// behavior), but E2: an account's server-held slots are cleared on sign-out or a
// switch (hydrateMarketsOnAuth purges them first, signed in or out). Runs after
// refreshTierUI in the onAuthChange chain, so the server-side tier caps that
// set_user_market applies match the tier the UI just resolved.
async function syncMarketsOnAuth(_session, ctx) {
  // Lane-5 R1a: hide another account's server-held slots in the PAGE at once — before the
  // read below, which may be slow, hang or fail — not only when the sync settles.
  if (purgeForeignMarketSlots() > 0) { renderAllSlots(); renderGuideMarketIntel(); }
  // F7: push local-only slots only when auth says THIS notify may (boot, or a genuine
  // sign-in); a tab-visible SIGNED_IN, token refresh or reconnect pulls only.
  const res = await hydrateMarketsOnAuth({ push: !!(ctx && ctx.marketPush) });
  // E2: a purge of another account's slots re-renders whatever the sync's outcome.
  if (res.purged > 0 || (res.status === 'synced' && (res.pulled > 0 || res.pushed > 0))) {
    renderAllSlots();            // M-1 stays correct: the empty path resets ranges
    renderGuideMarketIntel();
  }
}

// Task 3: track when user manually edits the Min Profit Target
document.getElementById('f-target')?.addEventListener('input', () => {
  document.getElementById('f-target').dataset.userEdited = '1';
});
updateOccHint();
updateSelfManage();       // initialise PM field to DealFit's starting fee (default: hired manager)
updateSelfManageFor('l'); updateSelfManageFor('b');   // DF-PM-TOGGLE

// Track manual edits to f-rep so auto-fill stops overriding
const repField = document.getElementById('f-rep');
if (repField) {
  repField.addEventListener('input', () => {
    repField.dataset.userEdited = '1';
    delete repField.dataset.autoFilled;
    refreshUseEstimateLabel(+(document.getElementById('repair-est')?.dataset?.mid || 0));   // audit 2026-12-10: the button names what it would replace
    clearRepairNote();   // review r1 M1: a figure typed now ends the estimate's Undo
  });
  // P2-1: while the value on screen is still the estimator's, focusing the field
  // offers it up for replacement instead of parking a caret mid-number. A pointer
  // press fires focus BEFORE it places the caret, so that one release would
  // collapse the selection we just made — suppress exactly that release, never a
  // later one, so a second click still positions the caret normally.
  let selectOnRelease = false;
  repField.addEventListener('focus', () => {
    repField.classList.remove('auto-filled');
    if (!repairFieldShouldSelectOnFocus(repField.dataset)) return;
    selectOnRelease = true;
    try { repField.select(); } catch { /* older engines: caret stays put */ }
  });
  repField.addEventListener('mouseup', e => {
    if (!selectOnRelease) return;
    selectOnRelease = false;
    e.preventDefault();
  });
  repField.addEventListener('blur', () => { selectOnRelease = false; });
}

// ─── Underwriting audit 2026-12-10 · prefilled numbers are replaced, not appended to ─
// A phone tap parks the caret wherever the finger lands, so a digit typed into a prefilled "5" became 65 or 56 (the
// Rock Hill hold). While a field still holds the value DealFit put there (the investor has not typed in it), focusing
// it selects the whole value so the next keystroke replaces it — the same law as Repair Costs above (P2-1). Once the
// investor has typed in a field, focusing it never selects; their caret stays where they put it.
for (const id of ['f-hold', 'f-carry', 'f-target', 'f-rate', 'f-points', 'f-cc1', 'f-cc2', 'f-h-tax', 'f-h-ins', 'f-h-util', 'f-h-misc']) {   // C2: the itemized holding inputs too
  const el = document.getElementById(id);
  if (!el) continue;
  let selectOnRelease = false;
  el.addEventListener('focus', () => {
    const dfEstimate = id === 'f-carry' && typeof flipCarryIsEstimate === 'function' && flipCarryIsEstimate();   // C2: DealFit's holding estimate is replaced, not appended to
    // C1 §4A L6: on a touch screen a tap cannot place the caret precisely, so a filled number is always selected — the next digit
    // replaces it, never joins it (the owner's "prevent accidental numeric concatenation"). With a mouse, the investor's caret stays.
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    if (!dfEstimate && !(coarse && String(el.value).trim() !== '') && ((el.dataset.userEdited && !el.dataset.reviewPrefill) || String(el.value).trim() === '')) return;   // a saved deal's prefilled value is replaced too (review r1 L7)
    selectOnRelease = true;
    try { el.select(); } catch { /* older engines: caret stays put */ }
  });
  el.addEventListener('mouseup', e => { if (!selectOnRelease) return; selectOnRelease = false; e.preventDefault(); });
  el.addEventListener('blur', () => { selectOnRelease = false; });
}
// C2 §4A F1: on a touch screen EVERY filled number field (price, ARV, repairs, square feet, loan, percentages, rents — every
// analyzer and Rapid Fire) is selected when tapped, so the next digit replaces it and can never join it ("135,000" + 7 was
// 1,350,007). With a mouse the investor's caret stays where they put it.
if (typeof document !== 'undefined' && document.addEventListener) {
  let releaseFor = null;
  const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  document.addEventListener('focusin', (e) => {
    const el = e.target;
    if (!coarse() || !touchSelects(el)) return;
    releaseFor = el;
    try { el.select(); } catch { /* number inputs in older engines */ }
  });
  // 5059abf §4A N1: a tap on a field that already has focus selects it too (a phone cannot place the caret precisely).
  document.addEventListener('touchend', (e) => {
    const el = e.target;
    if (!coarse() || el !== document.activeElement || !touchSelects(el)) return;
    e.preventDefault();   // keep the selection the tap would otherwise collapse
    try { el.select(); } catch { /* number inputs in older engines */ }
  }, { passive: false });
  document.addEventListener('mouseup', (e) => { if (releaseFor && e.target === releaseFor) { e.preventDefault(); releaseFor = null; } }, true);
  document.addEventListener('focusout', () => { releaseFor = null; });
}
// ─── 2026-12-10 owner direction · the Flip holding cost follows THIS property ────────────────────────────────────
// Price, address, city or state change → the itemized estimate (investment-property tax for the property's own
// jurisdiction + insurance, utilities, upkeep placeholders) is recomputed; the total is written only while the
// investor has not typed a total of their own. Typing in an item hands the total back to the items (the investor
// chose to itemize). Nothing here touches a reviewed saved deal's total.
{
  const refreshHold = () => { try { refreshFlipHolding(); updateCarryTotal(); } catch { /* sliced test pages */ } };
  for (const id of ['f-ask', 'f-addr', 'f-city', 'f-state', 'f-units']) {   // DF-TAX-PLANNING: f-units (DC Class 1B tier)
    const el = document.getElementById(id);
    if (el) { el.addEventListener('input', refreshHold); el.addEventListener('change', refreshHold); }
  }
  for (const id of Object.values(typeof HOLD_ITEM_IDS !== 'undefined' ? HOLD_ITEM_IDS : {})) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.addEventListener('input', (e) => {
      if (e && !e.isTrusted) return;
      el.dataset.userEdited = '1'; delete el.dataset.reviewPrefill;
      const c = document.getElementById('f-carry');
      // Wave 2026-12-13 (DF-UX r1 L1): a saved deal's own total is about to be replaced by the four lines — say so, once.
      if (c && c.dataset.reviewPrefill && String(c.value).trim() !== '') {
        const est = Object.values(HOLD_ITEM_IDS).filter(i => i !== id && !(document.getElementById(i)?.dataset.userEdited)).length;
        holdReplacedNote('Your saved monthly total of $' + String(c.value).replace(/^\$/, '') + ' is replaced by these four lines' + (est ? ' — ' + est + ' of them ' + (est === 1 ? 'is' : 'are') + ' today’s estimate' + (est === 1 ? '' : 's') + '; type your own figures to replace them' : '') + '.');
      }
      if (c) { delete c.dataset.userEdited; delete c.dataset.reviewPrefill; delete c.dataset.zeroEntered; delete c.dataset.holdTyped; delete c.dataset.rfCarried; c.value = ''; }
      // DF-UX UX-14: typing an item during a saved-deal review is the investor's deliberate change — the total becomes the sum of
      // the items (before, the frozen review left the total blank and the analysis silently fell back to $900).
      if (typeof setFlipHoldingFrozen === 'function') setFlipHoldingFrozen(false);
      refreshHold();
    });
  }
  const carryEl = document.getElementById('f-carry');
  if (carryEl) carryEl.addEventListener('input', (e) => { if (!e || e.isTrusted) { carryEl.dataset.holdTyped = '1'; try { holdReplacedNote(''); } catch {}   /* r1 L6 */ try { refreshFlipHolding(); } catch {} } });   // the investor's own total; breakdown says "your total is used"
}
// One line under the holding-cost lines (DF-UX r1 L1); '' hides it.
function holdReplacedNote(text) {
  let n = document.getElementById('f-hold-replaced');
  if (!n) { const host = document.getElementById('f-h-misc'); const row = host && host.closest ? (host.closest('.field-row') || host.closest('.field')) : null; if (!row || !text) return;
    n = document.createElement('div'); n.id = 'f-hold-replaced'; n.className = 'field-hint hold-replaced'; n.setAttribute('role', 'status'); row.insertAdjacentElement('afterend', n); }
  n.textContent = text; n.hidden = !text;
}
// Wave 2026-12-13 (DF-TAX-AUDIT (b)): a property type and a unit count that disagree get one plain line (never blocking, never a
// change to either field): "2–4 Unit" with 1 unit, or a single-unit type with 2 or more.
function unitTypeNote(p) {
  const t = document.getElementById(p + '-ptype'), u = document.getElementById(p + '-units');
  if (!t || !u) return;
  const n = parseInt(u.value, 10), ty = t.value;
  const R = { SFR: [1, 1], Condo: [1, 1], Townhome: [1, 1], '2–4 Unit': [2, 4], '5–8 Unit': [5, 8], '9+ Unit': [9, Infinity] }[ty];   // r1 L7: every range
  const msg = R && Number.isFinite(n) && n >= 1 && (n < R[0] || n > R[1]) ? 'Property type is ' + ty + ' but Units is ' + n + ' — check the property type and unit count; rent, vacancy and tax rules follow the units.' : '';
  let el = document.getElementById(p + '-units-note');
  if (!el && msg) { const f = u.closest ? u.closest('.field') : null; if (!f) return; el = document.createElement('div'); el.id = p + '-units-note'; el.className = 'field-hint units-note'; el.setAttribute('role', 'status'); f.appendChild(el); }
  if (el) { el.textContent = msg; el.hidden = !msg; }
}
for (const p of ['f', 'v', 'l', 'b']) for (const sfx of ['-ptype', '-units']) { const el = document.getElementById(p + sfx); if (el) { el.addEventListener('change', () => { try { unitTypeNote(p); } catch {} }); el.addEventListener('input', () => { try { unitTypeNote(p); } catch {} }); } }
// ─── 2026-12-10 owner direction · per-deal market (Fix & Flip) ──────────────────────────────────────────────────────
// The property's city / state suggests the nearest supported market; the investor chooses in "Market for this deal".
// A market the plan holds market data for (one of the investor's region slots, or Pro) supplies its own benchmarks; any
// other supplies its REGION's figures, which every plan has — so a locked slot never forces another market's numbers onto
// a deal, and paid market data stays paid. Property tax follows the property's own county either way.
function fillDealMarketSelect() {
  const sel = document.getElementById('f-deal-market');
  if (!sel || sel.dataset.filled) return;
  const opts = PICKER_ALL.filter(m => (m.types || []).includes('flip')).map(m => [m.id, String(m.name).replace(/\s*\u26a0.*$/, '').trim()]).sort((a, b) => a[1].localeCompare(b[1]));
  for (const [id, name] of opts) { const o = document.createElement('option'); o.value = id; o.textContent = name; sel.appendChild(o); }
  sel.dataset.filled = '1';
}
// ─── Wave 2026-12-13 · market regions, one truth (owner observation: Charlotte shown as a selected region yet described as
// "not one of your plan's market regions"). The per-deal market's status was worked out once, when it was applied, and never
// again — so adding the market to a region afterwards (or the plan resolving at sign-in) left the old status on screen.
// Now: a market is the plan's only while it sits in a slot the plan unlocks (Pro: every market; a slot held beyond the plan's
// count after a downgrade is not). After every slot render the deal markets follow the plan as it is NOW — re-applied at once
// while no result is on screen; while one is, its figures stand (no silent change under a result or a waiting save) and the
// note says what changed and offers the switch. A reviewed saved deal states what it was saved with. One wording for every
// analyzer, canonical "City, ST" labels, and a fallback to the selected region is always said, never silent.
function planHasMarket(id) {
  if (!id) return false;
  if (getActiveTier() === 'pro') return true;
  const n = getUnlockedSlotCount();
  for (let i = 0; i < n; i++) if (getMarketForSlot(i) === id) return true;
  return false;
}
function withSavedMarket(plan, dmk) { if (plan && dmk) plan.saved = { regionalOnly: !!dmk.regionalOnly }; return plan; }
function mktLabel(id) { try { return getMarketLabel(id); } catch { return String(id || ''); } }
function sameCityName(a, b) { const n = (x) => String(x || '').toLowerCase().replace(/^(city|town) of /, '').replace(/[^a-z]/g, ''); return !!n(a) && n(a) === n(b); }
// The note for a deal market `dm` (or none). Returns { text, offer } — offer = a market id whose benchmarks can be switched on.
function dealMarketSentences({ dm, s, city, st, slotId, reviewing, live, defaultsWord = '', figures = 'benchmarks' }) {
  const parts = []; let offer = null;
  const name = dm ? mktLabel(dm.id) : '';
  const fallback = dm ? (defaultsWord || (dm.region || 'Southeast') + ' regional figures') : '';
  const where = city && st ? city + ', ' + st : '';
  if (dm && reviewing && dm.saved) {
    parts.push('This saved deal was analyzed with ' + (dm.saved.regionalOnly ? fallback + ' (' + name + ' was not one of your plan\u2019s market regions when it was saved)' : name + ' ' + figures) + '.');
    if (dm.saved.regionalOnly && planHasMarket(dm.id)) parts.push(name + ' is one of your regions now; a new analysis of this property can use its ' + figures + '.');
  } else if (dm) {
    if (dm.auto) parts.push('Using ' + name + (s && s.how === 'metro' && where ? ', the nearest supported market to ' + where : '') + ' for this deal \u2014 change it above if you prefer.');
    if (dm.regionalOnly && live && planHasMarket(dm.id)) { parts.push('The results on screen use ' + fallback + '. ' + name + ' is one of your plan\u2019s market regions now.'); offer = dm.id; }
    else if (dm.regionalOnly) parts.push(name + ' is not one of your plan\u2019s market regions, so this deal uses ' + fallback + ' \u2014 never another market\u2019s.');
    else if (live && !planHasMarket(dm.id)) parts.push('The results on screen use ' + name + ' ' + figures + ', which are no longer in your plan\u2019s market regions; analyzing again uses ' + (defaultsWord || (dm.region || 'Southeast') + ' regional figures') + '.');
    else if (!dm.auto) parts.push('This deal uses ' + name + ' ' + figures + '.');
  }
  const using = dm ? dm.id : slotId;
  if (!reviewing && s && s.id !== using) parts.push('Nearest supported market to ' + where + ': ' + mktLabel(s.id) + (s.how === 'metro' ? ' (same metro area)' : '') + '. Choose it above to use its ' + figures + ' for this deal.');
  else if (!dm && !s && where && slotId) {
    const slotName = mktLabel(slotId);
    if (!(slotName.endsWith(', ' + st) && sameCityName(city, slotName.replace(/,\s*[A-Z]{2}$/, ''))))
      parts.push('DealFit has no market for ' + where + ', so this deal uses your selected region, ' + slotName + ' \u2014 pick a closer market above if there is one, and treat these ' + figures + ' as approximate.');
  } else if (!dm && !slotId && (city || st)) parts.push('No market region is selected, so this deal uses DealFit\u2019s default ' + figures + '.');
  if (city || st || dm) parts.push('Property tax follows the property\u2019s own location, whatever market you choose.');
  return { text: parts.join(' '), offer };
}
// A small action under the note: "Use Charlotte, NC benchmarks" (only when the plan now has the market and a result is on screen).
function dealMarketUseButton(note, offer, onUse) {
  let b = note.nextElementSibling;
  if (!b || !b.classList || !b.classList.contains('dm-use')) { if (!offer) return; b = document.createElement('button'); b.type = 'button'; b.className = 'dm-use'; note.insertAdjacentElement('afterend', b); }
  b.hidden = !offer;
  if (offer) { b.textContent = 'Use ' + mktLabel(offer) + ' benchmarks'; b.onclick = (e) => { e.preventDefault(); onUse(); }; }
}
var _dmSyncQueued = false;   // var: renderMarketSlots runs at start-up before this part of the module is reached
function syncDealMarketsToPlan() {
  if (_dmSyncQueued) return; _dmSyncQueued = true;
  Promise.resolve().then(() => {
    _dmSyncQueued = false;
    const reviewing = typeof getReviewingDealId === 'function' && getReviewingDealId() != null;
    const stale = (dm) => !!dm && !!dm.regionalOnly !== !planHasMarket(dm.id);
    try { const dm = getFlipDealMarket(); if (!reviewing && staleSignature.flip == null && stale(dm)) applyDealMarket(dm.id, { auto: !!dm.auto }); else refreshDealMarketNote(); } catch { /* sliced test pages */ }
    for (const t of ['ltr', 'brrr', 'rental']) {
      try { const dm = rentalDM()[t]; if (!reviewing && staleSignature[t] == null && stale(dm)) setRentalDealMarket(t, dm.id, !!dm.auto); else refreshRentalMarketNote(t); } catch { /* sliced test pages */ }
    }
  });
}
function refreshDealMarketNote() {
  const note = document.getElementById('f-market-note'), sel = document.getElementById('f-deal-market');
  if (!note) return;
  const v = (id) => (document.getElementById(id)?.value || '').trim();
  const city = v('f-city'), st = v('f-state').toUpperCase();
  const s = suggestMarket({ city, state: st, type: 'flip' });
  const reviewing = typeof getReviewingDealId === 'function' && getReviewingDealId() != null;
  // Owner UX item 7 (2026-12-10): the property's own market is the default for THIS deal — applied automatically until the
  // investor picks one in "Market for this deal" (and never during a saved-deal review, whose market is the deal's own).
  if (sel && sel.dataset.chosen !== '1' && !reviewing) {
    const cur = getFlipDealMarket();
    const want = s ? s.id : null;
    if ((cur ? cur.id : null) !== want && (want || (cur && cur.auto))) { sel.value = want || ''; applyDealMarket(want, { auto: true }); return; }
  }
  const dm = getFlipDealMarket();
  const r = dealMarketSentences({ dm, s, city, st, slotId: getActiveMarketId(), reviewing, live: staleSignature.flip != null });
  note.textContent = r.text;
  dealMarketUseButton(note, r.offer, () => { if (sel) { sel.value = r.offer; sel.dataset.chosen = '1'; } _presetMarket.flip = null; applyDealMarket(r.offer); try { refreshStale('flip'); } catch {} });   // r1 L2: the benchmarks are applied, not only named; a result they change is marked out of date
  if (sel && !dm && sel.value) sel.value = '';
}
function applyDealMarket(id, { auto = false } = {}) {
  const plan = id ? dealMarketPlan({ id, unlocked: planHasMarket(id) }) : null;
  if (plan && auto) plan.auto = true;
  setFlipDealMarket(plan);
  try { renderMarketSlots('flip-slots', 'flip'); } catch { /* sliced test pages */ }
  try { refreshFlipHolding(); updateCarryTotal(); refreshDealMarketNote(); } catch { /* sliced test pages */ }
}
{
  fillDealMarketSelect();
  const sel = document.getElementById('f-deal-market');
  if (sel) sel.addEventListener('change', () => { sel.dataset.chosen = '1'; applyDealMarket(sel.value); });   // the investor's own choice stops the automatic default
  for (const id of ['f-addr', 'f-city', 'f-state']) { const el = document.getElementById(id); if (el) { el.addEventListener('input', () => { try { refreshDealMarketNote(); } catch {} }); el.addEventListener('change', () => { try { refreshDealMarketNote(); } catch {} }); } }
}
// ─── 2026-12-10 owner direction · per-deal market on the rental analyzers (Long-Term, BRRRR, Short-Term) ─────────────
// Same law as Fix & Flip: the property suggests the nearest supported market; the investor chooses; a market the plan has
// no data for supplies its region's figures (Short-Term: DealFit's defaults), never another market's. Tax follows the property.
var _rdm;   // var: renderMarketSlots runs at start-up before this part of the module is reached
function rentalDM() { return _rdm || (_rdm = { ltr: null, brrr: null, rental: null }); }
const RENTAL_DM_P = { ltr: 'l', brrr: 'b', rental: 'v' };
const RENTAL_DM_TYPE = { ltr: 'ltr', brrr: 'ltr', rental: 'str' };
const RENTAL_SLOTS = { ltr: 'ltr-slots', brrr: 'brrr-slots', rental: 'rental-slots' };
// Re-check r4 N4 (fix 2026-12-14): a result whose market E-1 kept through a sign-in (the market its figures came from, or none)
// keeps it on a later manual Save too; only a per-deal market the person chooses replaces it. Held in memory, never stored.
// Re-check r5 N5: a per-deal market chosen on such a result (even on a Save that is then refused) is undone when the person
// clears the choice: the E-1 market is remembered at the first pick and restored. Held in memory, never stored.
var _e1KeptSet = null;   // var: renderMarketSlots can run before this line
var _e1OrigMap = null;
function e1Kept() { return _e1KeptSet || (_e1KeptSet = new WeakSet()); }
function e1Orig() { return _e1OrigMap || (_e1OrigMap = new WeakMap()); }
function attachRentalDealMarket(type) {
  const dm = rentalDM()[type];
  const r = type === 'ltr' ? getLastLtrResult() : type === 'brrr' ? getLastBrrrResult() : type === 'rental' ? getLastRentalResult() : null;
  if (!r) return;
  if (dm) { if (e1Kept().has(r) && !e1Orig().has(r)) e1Orig().set(r, r.dealMarket); r.dealMarket = { id: dm.id, regionalOnly: !!dm.regionalOnly }; }
  else if (e1Orig().has(r)) { const o = e1Orig().get(r); if (o) r.dealMarket = o; else delete r.dealMarket; }
  else if (!e1Kept().has(r)) delete r.dealMarket;
}
function refreshRentalMarketNote(type) {
  const p = RENTAL_DM_P[type], note = document.getElementById(p + '-market-note');
  if (!note) return;
  const v = (id) => (document.getElementById(id)?.value || '').trim();
  const city = v(p + '-city'), st = v(p + '-state').toUpperCase();
  const s = suggestMarket({ city, state: st, type: RENTAL_DM_TYPE[type] });
  const sel = document.getElementById(p + '-deal-market');
  const reviewing = typeof getReviewingDealId === 'function' && getReviewingDealId() != null;
  if (sel && sel.dataset.chosen !== '1' && !reviewing) {   // owner UX item 7: the property's market by default
    const cur = rentalDM()[type], want = s ? s.id : null;
    if ((cur ? cur.id : null) !== want && (want || (cur && cur.auto))) { sel.value = want || ''; setRentalDealMarket(type, want, true); return; }
  }
  const dm = rentalDM()[type];
  const r = dealMarketSentences({ dm, s, city, st, slotId: getActiveMarketId(), reviewing, live: staleSignature[type] != null,
    defaultsWord: type === 'rental' ? 'DealFit\u2019s defaults' : '', figures: type === 'rental' ? 'figures' : 'benchmarks' });
  note.textContent = r.text;
  dealMarketUseButton(note, r.offer, () => { if (sel) { sel.value = r.offer; sel.dataset.chosen = '1'; } _presetMarket[type] = null; setRentalDealMarket(type, r.offer, false); try { refreshStale(type); } catch {} });   // r1 L2
}
function setRentalDealMarket(type, id, auto) {
  const plan = id ? dealMarketPlan({ id, unlocked: planHasMarket(id) }) : null;
  if (plan && auto) plan.auto = true;
  rentalDM()[type] = plan;
  try { renderMarketSlots(RENTAL_SLOTS[type], type); } catch { /* sliced test pages */ }
  try { refreshRentalTax(type); refreshRentalMarketNote(type); } catch { /* sliced test pages */ }
}
function injectRentalMarketSelects() {
  for (const [type, p] of Object.entries(RENTAL_DM_P)) {
    const st = document.getElementById(p + '-state'), ln = document.getElementById(p + '-loc-note');
    const row = ln && ln.parentElement ? ln.parentElement : st && st.closest ? st.closest('.field-row') : null;   // DF-LOCATION: below County / ZIP
    if (!row || document.getElementById(p + '-deal-market')) continue;
    const box = document.createElement('div'); box.className = 'field full';
    const opts = PICKER_ALL.filter(m => (m.types || []).includes(RENTAL_DM_TYPE[type])).map(m => [m.id, String(m.name).replace(/\s*\u26a0.*$/, '').trim()]).sort((a, b) => a[1].localeCompare(b[1]));
    box.innerHTML = '<label for="' + p + '-deal-market">Market for this deal</label><select id="' + p + '-deal-market"><option value="">Your selected market region</option>'
      + opts.map(([id, name]) => '<option value="' + id + '">' + name.replace(/[&<>"]/g, '') + '</option>').join('') + '</select><div class="field-hint" id="' + p + '-market-note" aria-live="polite"></div>';
    row.insertAdjacentElement('afterend', box);
    const sel = box.querySelector('select');
    sel.addEventListener('change', () => { sel.dataset.chosen = '1'; setRentalDealMarket(type, sel.value, false); });
    for (const id of [p + '-addr', p + '-city', p + '-state']) { const el = document.getElementById(id); if (el) { el.addEventListener('input', () => { try { refreshRentalMarketNote(type); } catch {} }); el.addEventListener('change', () => { try { refreshRentalMarketNote(type); } catch {} }); } }
  }
}
try { injectRentalMarketSelects(); } catch (e) { console.warn('Rental market choice unavailable:', e); }
// ─── 2026-12-10 owner direction · investment-property tax on the rental analyzers ──────────────────────────────
// Long-Term: annual tax on the purchase price. BRRRR: annual tax on the after-repair value (the county re-appraises the
// finished property), and the rehab-period holding cost = tax on the purchase price + insurance, utilities and upkeep
// placeholders (never loan costs; the bridge loan is modeled separately). Short-Term keeps its combined "Taxes +
// insurance" field and gets the tax estimate as a note. Each figure is filled only while the investor has not entered
// their own (a reviewed saved deal's figures are theirs) and always says where it came from. The jurisdiction is the
// property's own city / state; the market only supplies a fallback rate in the same state.
// REN-01 / STR-01 (owner phone audit 2026-12-21): a tax or holding note is ONE short line, with the reasoning one tap away
// ("How DealFit estimated this"), as Fix & Flip's holding card already does. It used to be up to 20 lines in a half-width
// column, in amber, on a blank form. `full` is the complete sentence exactly as before: textContent keeps it for non-browser
// readers (the Node suites read it); in the browser the folded markup below replaces it. An opened note stays open.
function foldNote(note, full, short, detail) {
  if (!note) return;
  const wasOpen = !!(note.querySelector && note.querySelector('.tn-detail:not([hidden])'));
  note.textContent = full || '';
  if (!full || !short) return;
  note.innerHTML = '<span class="tn-short">' + escapeHtml(short) + '</span>' + (detail
    ? ' <button type="button" class="hold-src-toggle tn-toggle" aria-expanded="' + wasOpen + '" onclick="const d=this.nextElementSibling;d.hidden=!d.hidden;this.setAttribute(\'aria-expanded\',String(!d.hidden));this.textContent=d.hidden?\'How DealFit estimated this\':\'Hide\'">' + (wasOpen ? 'Hide' : 'How DealFit estimated this') + '</button>'
      + '<div class="hold-src tn-detail"' + (wasOpen ? '' : ' hidden') + '>' + escapeHtml(detail) + '</div>' : '');
}
function rentalTaxSpec() {   // a function (hoisted): presets run before this part of the module is reached
  return {
    ltr:  { p: 'l', tax: 'l-tax', basis: ['l-price'], basisLabel: 'purchase price (a purchase is reassessed; the seller\u2019s bill does not carry over)' },
    brrr: { p: 'b', tax: 'b-tax', basis: ['b-arv', 'b-price'], basisLabel: 'after-repair value (the finished property is reassessed)', carry: 'b-carry' },
    rental: { p: 'v', tax: null, basis: ['v-price'], basisLabel: 'purchase price (a purchase is reassessed; the seller\u2019s bill does not carry over)', noteOnly: 'v-tax' },
  };
}
function rentalMarketFor(type) {
  const dm = typeof rentalDM === 'function' ? rentalDM()[type] : null;
  const id = (dm && dm.id) || _presetMarket[type] || getActiveMarketId();
  const m = id && LTR_MARKETS[id];
  return m ? { name: m.name, taxRate: dm && dm.regionalOnly ? null : m.taxRate } : null;   // C2 §4A L2: a locked market's own rate is not shown
}
function refreshRentalTax(type) {
  const f = rentalTaxSpec()[type];
  if (!f) return;
  if (typeof refreshInsPlan === 'function') refreshInsPlan(type);   // 3.5.7: the insurance offer follows the same events as the tax note (typeof: sliced test pages)
  // 3.5.5: on a form filled from a shared link the prefilled figures are the SENDER's, so the notes say "the shared deal"
  // (owner phone check 2026-12-22: a visitor with no saved deal read "From your saved deal").
  const sb = document.getElementById(type + '-review-banner'), fromSaved = 'From ' + (sb && sb.dataset && sb.dataset.shared ? 'the shared deal' : 'your saved deal');
  const val = (id) => (document.getElementById(id)?.value || '').trim();
  const money = (id) => parseComma(val(id)) || 0;
  const value = f.basis.map(money).find(x => x > 0) || 0;
  const t = estimateInvestmentTax({ state: val(f.p + '-state'), city: val(f.p + '-city'), value, market: rentalMarketFor(type), fallbackPct: RF_TAX_FALLBACK_PCT, units: parseInt(val(f.p + '-units'), 10) || 1 });   // DF-TAX-AUDIT: TN two or more rental units
  const show = (noteId, owned, saved, est, unit) => {
    const note = document.getElementById(noteId);
    if (!note) return;
    if (!t) { note.textContent = ''; note.classList.remove('hold-flag'); return; }
    const full = owned
      ? (saved ? fromSaved + ' \u2014 DealFit does not re-estimate it. ' : 'Your figure \u2014 not verified by DealFit. ') + (est != null ? 'DealFit\u2019s estimate for this property: $' + est.toLocaleString('en-US') + unit + '.' : '')
      : 'Estimated' + (est != null ? ' $' + est.toLocaleString('en-US') + unit : '') + ' on the ' + f.basisLabel + '. ' + t.text;
    const noPlace = !val(f.p + '-city') && !val(f.p + '-state');
    foldNote(note, full, owned ? full
      : est == null ? (noPlace ? 'Add the property\u2019s city and state, and a price, for a local tax estimate.' : 'Enter a price for a tax estimate.')
      : 'Estimated $' + est.toLocaleString('en-US') + unit + '.' + (noPlace ? ' Add the property\u2019s city and state for a local figure.' : ''),
      owned ? '' : full);
    note.classList.toggle('hold-flag', !owned && !!t.flag && est != null && !noPlace);
  };
  if (f.tax) {
    const el = document.getElementById(f.tax);
    if (el) {
      const owned = !!el.dataset.userEdited;
      if (!owned && t && t.annual != null) { el.value = t.annual.toLocaleString('en-US'); refreshMask(el); }
      show(f.tax + '-note', owned, !!el.dataset.reviewPrefill, t ? t.annual : null, '/yr');
    }
  } else if (f.noteOnly) {
    // C2 §4A F2: Short-Term's one "Taxes + insurance" field now takes this property's investment-property tax plus DealFit's
    // preliminary insurance (1% of the price a year, Rapid Fire's own assumption) while the investor has not entered their own.
    const el = document.getElementById(f.noteOnly), note = document.getElementById(f.noteOnly + '-note');
    const insPct = 1.0, ins = value > 0 ? Math.round(value * insPct / 100) : 0;
    const owned = !!(el && el.dataset.userEdited);
    if (el && !owned && t && t.annual != null && value > 0) { el.value = (t.annual + ins).toLocaleString('en-US'); refreshMask(el); }
    const lead = owned ? (el.dataset.reviewPrefill ? fromSaved + ' \u2014 DealFit does not re-estimate it. ' : 'Your figure \u2014 not verified by DealFit. ') + 'DealFit\u2019s estimate: ' : 'Estimated: ';
    const fullS = t && t.annual != null ? lead
      + 'property tax $' + t.annual.toLocaleString('en-US') + '/yr on the ' + f.basisLabel + ' + insurance $' + ins.toLocaleString('en-US') + '/yr (preliminary, ' + insPct + '% of the price \u2014 get a quote). ' + t.text : '';
    const noPlaceS = !val(f.p + '-city') && !val(f.p + '-state');
    foldNote(note, fullS, fullS ? lead + 'tax $' + t.annual.toLocaleString('en-US') + ' + insurance $' + ins.toLocaleString('en-US') + ' a year.' + (noPlaceS && !owned ? ' Add the property\u2019s city and state for a local figure.' : '') : '', fullS);
    if (note) note.classList.toggle('hold-flag', !owned && !!(t && t.flag) && !noPlaceS);
  }
  if (f.carry) {
    const el = document.getElementById(f.carry);
    if (el) {
      const h = holdingEstimate({ state: val(f.p + '-state'), city: val(f.p + '-city'), value: money('b-price'), market: rentalMarketFor(type), fallbackPct: RF_TAX_FALLBACK_PCT, units: parseInt(val(f.p + '-units'), 10) || 1 });   // §4A F5
      const owned = !!el.dataset.userEdited;
      if (!owned && money('b-price') > 0) { el.value = h.total.toLocaleString('en-US'); refreshMask(el); }
      const note = document.getElementById(f.carry + '-note');
      if (note) {
        const it = h.items;
        const parts = 'property tax $' + (it.tax || 0).toLocaleString('en-US') + ' + insurance $' + it.ins + ' + utilities $' + it.util + ' + lawn, security & misc. $' + it.misc + ' a month';
        const fullC = owned ? (el.dataset.reviewPrefill ? fromSaved + '. ' : 'Your figure. ') + 'DealFit\u2019s estimate: $' + h.total.toLocaleString('en-US') + '/mo (' + parts + ').'
          : (money('b-price') > 0 ? 'Estimated for this property, excluding the bridge loan: ' + parts + '. Insurance, utilities and upkeep are placeholders \u2014 use your quotes.' : '');
        foldNote(note, fullC, owned ? (el.dataset.reviewPrefill ? fromSaved + '. ' : 'Your figure. ') + 'DealFit\u2019s estimate: $' + h.total.toLocaleString('en-US') + '/mo.'
          : 'Estimated $' + h.total.toLocaleString('en-US') + '/mo for tax, insurance, utilities and upkeep (no loan costs).', fullC);
        note.classList.remove('hold-flag');   // REN-01: an estimate is not a warning; the detail says what is a placeholder
      }
    }
  }
}
try { initInsPlan(); } catch (e) { console.warn('Insurance planning figure unavailable:', e); }
// The store-review account signs in with a password (reviewSignIn.js). Everyone else keeps the emailed code; nothing above changes.
try {
  initReviewSignIn({
    supabase,
    say: (msg, ok) => showRedeemMsg(document.getElementById('signin-msg'), { ok: !!ok, msg }),
    afterSignIn: () => { refreshSheetAfterSignIn(); },   // no resume is armed: the review account has nothing to finish
  });
} catch (e) { console.warn('Review sign-in unavailable:', e); }
// Account deletion (inert until ACCOUNT_DELETION_ENABLED). After the server deletes the account the app takes its own sign-out path.
try {
  initAccountDeletion({
    supabase, email: getUserEmail, userId: getUserId, signedIn: isSignedIn,
    paidPlan: () => { const t = getActiveTier(); return t === 'pro' || t === 'investor' ? t : null; },
    openModal, closeModal,
    afterDeleted: async () => { try { purgeForeignMarketSlots(''); } catch (e) { console.warn(e); } cancelResumeAndPlan(); updateAccountUI(); location.reload(); },
  });
} catch (e) { console.warn('Account deletion unavailable:', e); }
for (const [type, f] of Object.entries(rentalTaxSpec())) {
  const ids = [f.p + '-addr', f.p + '-city', f.p + '-state', f.p + '-units', ...f.basis, ...(f.carry ? ['b-price'] : []), ...(f.tax ? [f.tax] : []), ...(f.carry ? [f.carry] : []), ...(f.noteOnly ? [f.noteOnly] : [])];
  for (const id of new Set(ids)) {
    const el = document.getElementById(id);
    if (el) { el.addEventListener('input', () => { try { refreshRentalTax(type); } catch {} }); el.addEventListener('change', () => { try { refreshRentalTax(type); } catch {} }); }
  }
}
// Financing: rate and points are only used once a loan amount is entered — say so beside them, and dim them until then.
// Percentage financing (audit 2026-12-10): while either percentage box holds a value, the loan amount is DERIVED from the
// price and rehab on screen — shown in the loan box, read-only, with the formula beside it. Clearing both returns the box
// to a typed dollar amount.
function refreshFinNote() {
  const loan = document.getElementById('f-loan'), note = document.getElementById('f-fin-note');
  if (!loan || !note) return;
  const lp = document.getElementById('f-lev-p'), lr = document.getElementById('f-lev-r'), out = document.getElementById('f-lev-out');
  const pct = !!(lp && lr) && (String(lp.value).trim() !== '' || String(lr.value).trim() !== '');
  if (pct) {
    const ask = parseComma(document.getElementById('f-ask')?.value || '') || 0, rep = parseComma(document.getElementById('f-rep')?.value || '') || 0;
    const p = +lp.value || 0, r = +lr.value || 0, l = Math.round((ask * p + rep * r) / 100);
    if (!loan.readOnly) loan.dataset.levTyped = loan.value;   // the dollar loan to give back if both percentages are cleared (review r1 L3)
    loan.value = l > 0 ? l.toLocaleString('en-US') : '';
    loan.dataset.levDerived = loan.value;
    loan.readOnly = true; if (loan.classList) loan.classList.add('lev-derived');
    if (out) { out.hidden = false; out.textContent = 'Purchase ' + money0(ask) + ' × ' + p + '% = ' + money0(Math.round(ask * p / 100)) + ' · Repairs ' + money0(rep) + ' × ' + r + '% = ' + money0(Math.round(rep * r / 100)) + ' · Total loan (est.) = ' + money0(l) + '. In your negotiation plan it moves with the price.'; }   // DF-UX UX-04: the arithmetic, shown
  } else {
    if (loan.readOnly) {
      loan.readOnly = false;
      // Review r1 H1: only a box this function filled is given back (to the dollar loan typed before, or blank); a value
      // written since — a saved deal's loan — is never wiped.
      if (loan.dataset.levDerived != null && loan.value === loan.dataset.levDerived) loan.value = loan.dataset.levTyped || '';
    }
    delete loan.dataset.levDerived; delete loan.dataset.levTyped;
    if (loan.classList) loan.classList.remove('lev-derived');
    if (out) out.hidden = true;
  }
  const none = String(loan.value).trim() === '' || !(parseComma(loan.value) > 0);
  note.hidden = !none;
  { const w = document.getElementById('f-loan-warn');   // handoff 2026-12-24 F1: a loan above the ARV is named here, before Analyze
    if (w) { const arvEl = document.getElementById('f-arv'), typingArv = !!arvEl && document.activeElement === arvEl;   // a half-typed ARV never flashes the note (review round 11, note 7)
      const L = Math.round(parseComma(loan.value) || 0), A = parseComma(arvEl?.value || '') || 0; const over = L > 0 && A > 0 && L > A;
      if (!typingArv || !over) { const t = over ? 'Loan: ' + loanOverArvText(L, A) : ''; if (w.textContent !== t) w.textContent = t; w.hidden = !over;
        if (over) { if (loan.setAttribute) loan.setAttribute('aria-describedby', 'f-loan-warn'); loan.dataset.loanWarn = '1'; }
        else if (loan.dataset.loanWarn) { if (loan.removeAttribute) loan.removeAttribute('aria-describedby'); delete loan.dataset.loanWarn; } } } }
  const derived = pct ? 'pct' : none ? null : 'amount';   // the fields decide; with no numbers yet, the method the investor picked stands
  if (derived) _finChosen = derived;
  // Wave 2026-12-13 (DF-UX r1 I2 / r2 N1): a loan method picked with nothing typed yet is analyzed as all cash — say so, and
  // say what to enter, instead of the plain all-cash line (the method and the summary used to disagree).
  const m0 = derived || _finChosen || 'cash', half = pct && (String(lp.value).trim() === '' || String(lr.value).trim() === ''), need = (none || half) && !!note.dataset && note.dataset.need === m0;   // Next was refused here (uwSteps.js): its message stands until a figure or another choice
  if (!need) { if (note.dataset) delete note.dataset.need; if (note.classList) note.classList.remove('fin-need'); if (note.removeAttribute) note.removeAttribute('role'); }
  if (need) note.hidden = false;
  if (none && !need) { const m = m0;
    note.textContent = m === 'amount' ? 'Enter the loan amount — until you do, this deal is analyzed as all cash.'
      : m === 'pct' ? 'Enter the percentages to estimate the loan — until you do, this deal is analyzed as all cash.'
      : 'All-cash view: the rate and points below are not used until you enter a loan amount or percentages.'; }
  finMethodSync(derived || _finChosen || 'cash', none ? 0 : parseComma(loan.value));
  for (const id of ['f-rate', 'f-points']) { const f = document.getElementById(id); const fld = f && typeof f.closest === 'function' ? f.closest('.field') : null; if (fld && fld.classList) fld.classList.toggle('fin-unused', none); }
}
// ─── DF-UX UX-04 (2026-12-11): three funding methods over the same fields ─────────────────────────────────────────────
// The method is READ from the fields (single source of truth), so a saved deal, Rapid Fire's transfer and Clear & New Deal
// all show the right method with no extra state. Choosing a method only clears the other method's boxes (kept in memory
// for this session, so switching back restores what the investor typed). Engine, loanMode and explicit zeros: unchanged.
function money0(n) { return '$' + Math.round(+n || 0).toLocaleString('en-US'); }   // a declaration: refreshFinNote may run before this line
var _finStash = { loan: '', p: '', r: '' };   // var: resetLoanMode may run before this line
var _finChosen = null;   // var: hoisted, so refreshFinNote can run before this line
function finMethodSync(mode, loanAmt) {
  for (const r of document.querySelectorAll('input[name="f-fin-method"]')) { r.checked = r.value === mode; const l = r.closest ? r.closest('.fin-opt') : null; if (l && l.classList) l.classList.toggle('is-on', r.checked); }
  const show = (id, on) => { const el = document.getElementById(id); if (el) el.hidden = !on; };
  show('f-fin-amount-row', mode === 'amount');   // under percentages the loan is written below the two boxes (f-lev-out): a box appearing above them moved the next tap (user test 2026-12-27)
  show('f-fin-pct-row', mode === 'pct');
  // FF-13 (owner audit 2026-12-21): the two loan explainers belong to the loan fields; in the all-cash view they were two
  // "Explain" links stacked with nothing between them.
  show('f-fin-explain', mode === 'pct'); show('f-fin-modes-note', mode !== 'cash');
  const pts = document.getElementById('f-pts-out'), pe = document.getElementById('f-points'), re = document.getElementById('f-rate');
  if (pts) {
    const pp = pe && String(pe.value).trim() !== '' ? +pe.value : NaN;
    pts.hidden = mode === 'cash' || !(loanAmt > 0) || !Number.isFinite(pp);
    if (!pts.hidden) pts.textContent = pp + ' point' + (pp === 1 ? '' : 's') + ' on ' + money0(loanAmt) + ' = ' + money0(loanAmt * pp / 100) + ' at closing'   // wave 2026-12-13: the definition lives in the Points term (Guide on); the dollars stay
      + (re && String(re.value).trim() !== '' ? '. Interest at ' + re.value + '% (interest-only) is about ' + money0(loanAmt * (+re.value) / 100 / 12) + ' a month.' : '.');
  }
}
function chooseFinMethod(mode) {
  const loan = document.getElementById('f-loan'), lp = document.getElementById('f-lev-p'), lr = document.getElementById('f-lev-r');
  if (!loan || !lp || !lr) return;
  const fire = (el) => el.dispatchEvent(new Event('input', { bubbles: true }));
  if (mode !== 'pct' && (String(lp.value).trim() !== '' || String(lr.value).trim() !== '')) { _finStash.p = lp.value; _finStash.r = lr.value; lp.value = ''; lr.value = ''; fire(lp); fire(lr); }
  if (mode === 'cash' && String(loan.value).trim() !== '') { if (!loan.readOnly) _finStash.loan = loan.value; loan.value = ''; fire(loan); }
  if (mode === 'amount' && !loan.readOnly && String(loan.value).trim() === '' && _finStash.loan) { loan.value = _finStash.loan; fire(loan); }
  // DF-UX review r1 F2: choosing percentages while a typed dollar loan is on screen (a Rapid Fire transfer, a reopened deal)
  // keeps that loan in memory and clears the box, so the choice holds instead of the fields snapping back to 'amount'.
  if (mode === 'pct' && !loan.readOnly && String(loan.value).trim() !== '') { _finStash.loan = loan.value; loan.value = ''; fire(loan); }
  if (mode === 'pct' && String(lp.value).trim() === '' && String(lr.value).trim() === '' && (_finStash.p || _finStash.r)) { lp.value = _finStash.p; lr.value = _finStash.r; fire(lp); fire(lr); }
  _finChosen = mode; refreshFinNote();   // the chosen method shows even before a number is typed
  // User test 2026-12-27: the boxes this choice opens sat behind the button bar. Bring them into view (focus stays on the radios).
  if (mode !== 'cash') { const box = (mode === 'pct' ? lp : loan).closest('.field-row'); if (box && box.scrollIntoView) box.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  // DF-UX review r1 L2: focus stays on the method radios, so arrow keys keep moving between methods.
}
if (typeof window !== 'undefined') window.chooseFinMethod = chooseFinMethod;   // the radios call it inline (no ids: they mirror the loan fields, they are not deal data)
for (const id of ['f-rate', 'f-points']) document.getElementById(id)?.addEventListener('input', refreshFinNote);
// ─── DF-UX UX-11 → wave 2026-12-13: the key figures' explanations now live in the one Guide component ─────────────────
// (guideTerms.js / guideTips.js): with Guide on, a tile or breakdown label's term is tappable and opens the shared sheet —
// the same wording UX-11 used, plus the calculation, why it matters and the deal's own figures. Guide off: plain labels.
// Read-only: the context below hands the sheet the analyzers' LAST results; nothing is written.
try {
  initGuideTips({ context: () => ({ flip: getLastFlipResult(), ltr: getLastLtrResult(), brrr: getLastBrrrResult(), rental: getLastRentalResult() }) });
} catch (e) { console.warn('Guide tips unavailable:', e); }
// The loan box is a plain dollar field again before a saved deal or a cleared form writes into it (review r1 H1).
function resetLoanMode() {
  const loan = document.getElementById('f-loan');
  if (!loan) return;
  loan.readOnly = false; delete loan.dataset.levDerived; delete loan.dataset.levTyped;
  if (loan.classList) loan.classList.remove('lev-derived');
  _finChosen = null; if (_finStash) _finStash.loan = _finStash.p = _finStash.r = '';   // DF-UX UX-04: a cleared form or a reviewed deal shows its own method
}
for (const id of ['f-loan', 'f-lev-p', 'f-lev-r', 'f-ask', 'f-rep', 'sqft', 'f-arv']) document.getElementById(id)?.addEventListener('input', refreshFinNote);   // f-arv: the loan-over-ARV note follows the ARV too
document.getElementById('f-arv')?.addEventListener('blur', refreshFinNote);   // …once the ARV box is left (it waits while the ARV is being typed)
document.getElementById('page-flip')?.addEventListener('click', (e) => { if (e && e.target && e.target.closest && e.target.closest('#f-fin-method')) return; refreshFinNote(); });   // DF-UX UX-04: a method click is handled by its own change   // scope cards and estimator buttons write Repair costs in code (review r1 L2)
document.getElementById('page-flip')?.addEventListener('change', refreshFinNote);
refreshFinNote();

// ─── Multifamily band sync (LTR + BRRR) ───────────────────────────────────────
// Unit count drives the financing band: 1–4 standard DSCR, 5–8 small-multifamily
// DSCR (tighter LTV + higher reserve defaults), 9+ commercial (manual review). When
// the band changes, refresh the band-derived % fields to that band's defaults — but
// never clobber a field the user has explicitly edited (programmatic .value writes
// don't fire 'input', so they stay "default"; user typing marks it edited).
// + f-hold / v-occ (2026-09-05): the flip and STR presets now honour the same
// user-edited law for the fields they used to overwrite unconditionally.
// DF-UX UX-12 (2026-12-11): a single-unit property type fills a BLANK Units field with 1 (Fix & Flip and Short-Term, whose
// Units start blank). It never touches a count the investor typed; a later multi-unit type clears only the 1 it filled itself.
const ONE_UNIT_TYPES = new Set(['SFR', 'Condo', 'Townhome']);
function unitsFromType(prefix) {
  const t = document.getElementById(prefix + '-ptype'), u = document.getElementById(prefix + '-units');
  if (!t || !u) return;
  const filled = u.dataset && u.dataset.unitsFromType === '1';
  if (ONE_UNIT_TYPES.has(t.value)) { if (u.value === '' || filled) { u.value = '1'; u.dataset.unitsFromType = '1'; u.dispatchEvent(new Event('input', { bubbles: true })); u.dataset.unitsFromType = '1'; } }
  else if (filled) { u.value = ''; delete u.dataset.unitsFromType; u.dispatchEvent(new Event('input', { bubbles: true })); }
}
for (const p of ['f', 'v']) {
  const t = document.getElementById(p + '-ptype'), u = document.getElementById(p + '-units');
  if (t) t.addEventListener('change', () => unitsFromType(p));
  if (u) u.addEventListener('input', (e) => { if (!e || e.isTrusted) delete u.dataset.unitsFromType; });   // the investor's own count is theirs
}
function syncBandDefaults(prefix) {
  const unitsEl = document.getElementById(prefix + '-units');
  // Numeric-input integrity: a half-typed or blank unit count is not a band change.
  if (unitsEl && unitsEl.validity && unitsEl.validity.badInput) return null;
  const band = propertyBand(unitsEl ? parseNumOpt(unitsEl.value) : undefined);
  const rentLabel = document.getElementById(prefix + '-rent-label');
  if (rentLabel) rentLabel.textContent = band === '5-8' ? 'Total gross monthly rent (all units)' : 'Monthly rent';

  // (a) Property-type auto-sync — a 5+ unit deal can never honestly sit on SFR / 2–4.
  // 5–8 → "5–8 Unit", 9+ → "9+ Unit" (re-asserted on every units change). For 1–4,
  // only reset a STALE "5–8 Unit"/"9+ Unit" left over from a higher count; otherwise
  // leave the user's SFR/2–4/Condo/Townhome choice (unit count doesn't pick type in 1–4).
  const ptypeEl = document.getElementById(prefix + '-ptype');
  if (ptypeEl) {
    if (band === '5-8') ptypeEl.value = '5–8 Unit';
    else if (band === '9plus') ptypeEl.value = '9+ Unit';
    else if (ptypeEl.value === '5–8 Unit' || ptypeEl.value === '9+ Unit') ptypeEl.value = '2–4 Unit';
  }

  // (b) Live 9+ hint before Analyze. Marked with its own class so it only ever clears
  // its OWN live hint — never a post-Analyze banner (analyzeLtr/Brrr write here too).
  const notice = document.getElementById(prefix + '-band-notice');
  if (notice) {
    if (band === '9plus') {
      notice.style.display = 'block';
      notice.className = 'band-notice band-notice-warn band-live-hint';
      notice.innerHTML = '9+ units — commercial multifamily, manual CPC review on submit.';
    } else if (notice.classList.contains('band-live-hint')) {
      notice.style.display = 'none';
      notice.innerHTML = '';
      notice.className = 'band-notice';
    }
  }

  const rules = BAND_RULES[band];
  if (!rules) return band;                          // 9+ has no calculator defaults
  // LIVE INPUT-BINDING DEFECT (Orange Street, 2026-09-04): this refresh ran on
  // EVERY units keystroke, not only on a band change — so typing "3" into a
  // 1-unit form (still band 1–4) rewrote a market-preset vacancy (Tampa 7%) to
  // the generic band default (5%) before Analyze, and the result was computed
  // at 5% while the form later showed 7% again. Band-derived defaults are now
  // (re)applied ONLY when the band actually changes; within a band, the unit
  // count never touches the % fields. The last synced band is remembered on the
  // units element (seeded at init below) so the first keystroke is band-aware.
  if (unitsEl && unitsEl.dataset.band === band) return band;
  if (unitsEl) unitsEl.dataset.band = band;
  const fields = prefix === 'l'
    ? { down: rules.down, vac: rules.vac, pm: rules.pm, maint: rules.maint, capex: rules.capex }
    : { vac: rules.vac, pm: rules.pm, maint: rules.maint, capex: rules.capex };   // BRRR has no down field
  for (const [suf, val] of Object.entries(fields)) {
    const el = document.getElementById(prefix + '-' + suf);
    if (el && !el.dataset.userEdited) el.value = val;
  }
  return band;
}
['l','b'].forEach(p => {
  const u = document.getElementById(p + '-units');
  if (!u) return;
  // Seed the remembered band from the initial unit count so a same-band edit
  // (1 → 3) is a no-op and only a real crossing (4 → 5, 8 → 9, back) refreshes.
  u.dataset.band = propertyBand(parseNumOpt(u.defaultValue != null ? u.defaultValue : u.value));
  if (propertyBand(parseNumOpt(u.value)) !== u.dataset.band) syncBandDefaults(p);   // early-typed 5–8 count gets its band defaults (userEdited respected)
  u.addEventListener('input', () => syncBandDefaults(p));
});

// ─── DF-LOCATION (owner direction 2026-12-10) · where the property is ──────────────────────────────────────────────
// State is a picker (no address needed); County, City, ZIP and Address stay optional. The note under them says how
// complete the location is and never blocks an analysis. County suggestions are the counties DealFit holds tax data
// for in the chosen state (any county may be typed). The "Market for this deal" list puts the property's own state's
// markets first — a suggestion, never a choice made for the investor. Location, tax jurisdiction, market benchmarks and
// plan entitlements stay separate (location.js / propertyTax.js / dealMarket.js / tiers.js). Rapid Fire asks for none of it.
function setStateField(el, value) {
  const code = toStateCode(value);
  if (code || !value) { el.value = code; return; }
  const raw = String(value);   // a saved value DealFit cannot read is kept, shown as saved — never silently dropped
  if (![...(el.options || [])].some(o => o.value === raw) && document.createElement) {
    const o = document.createElement('option'); o.value = raw; o.textContent = raw + ' (as saved)'; el.appendChild(o);
  }
  el.value = raw;
}
const LOC_PREFIXES = ['f', 'v', 'l', 'b'];
const LOC_DEAL_MARKET = { f: 'f-deal-market', v: 'v-deal-market', l: 'l-deal-market', b: 'b-deal-market' };
function fillStatePicker(el) {
  if (!el || el.tagName !== 'SELECT' || el.dataset.filled || !document.createElement) return;
  for (const [v, t] of stateOptions('').slice(1)) { const o = document.createElement('option'); o.value = v; o.textContent = t; el.appendChild(o); }
  el.dataset.filled = '1';
}
function groupMarketSelect(sel, st) {
  if (!sel || !sel.querySelectorAll || sel.dataset.groupedFor === (st || '')) return;
  const keep = sel.value;
  const opts = [...sel.querySelectorAll('option')];
  const first = opts.find(o => o.value === ''), rest = opts.filter(o => o.value !== '');
  const inSt = st ? rest.filter(o => String(o.textContent).trim().endsWith(' ' + st)) : [];
  for (const g of [...sel.querySelectorAll('optgroup')]) g.remove();
  if (first) sel.appendChild(first);
  if (inSt.length) {
    const g1 = document.createElement('optgroup'); g1.label = 'In ' + stateName(st); inSt.forEach(o => g1.appendChild(o)); sel.appendChild(g1);
    const g2 = document.createElement('optgroup'); g2.label = 'All other markets'; rest.filter(o => !inSt.includes(o)).forEach(o => g2.appendChild(o)); sel.appendChild(g2);
  } else rest.forEach(o => sel.appendChild(o));
  sel.value = keep; sel.dataset.groupedFor = st || '';
}
// Places DealFit already knows (tax jurisdictions, markets, mapped metro places) — suggestions only, built once.
var _knownPlaces;
function knownPlaces() {
  if (_knownPlaces) return _knownPlaces;
  const out = [];
  for (const j of TAX_JURISDICTIONS) if (j.city) out.push({ city: j.city, state: j.state });
  for (const m of PICKER_ALL) { const n = String(m.name || '').replace(/\s*\u26a0.*$/, '').trim(), mm = n.match(/^(.+?)\s+([A-Z]{2})$/); if (mm && !/\b(Region|Metro|County|Area)\b/.test(mm[1])) out.push({ city: mm[1], state: mm[2] }); }
  for (const [st, places] of Object.entries(METRO_PLACES)) for (const k of Object.keys(places)) out.push({ city: k.replace(/\b[a-z]/g, (x) => x.toUpperCase()), state: st });
  return (_knownPlaces = out);
}
// r1 M2: one line under County, shown only while County is blank: which county DealFit's tax rate for the city belongs to, and
// a "Use … County" action. It says when the data covers only part of the city. Nothing is written until the investor taps.
function countySuggest(p, s, co) {
  const blank = String(co.value).trim() === '';
  const sug = s.city && s.state ? countySuggestion(s.state, s.city, TAX_JURISDICTIONS) : null;
  // DF-COUNTY-TAX (fix 2026-12-14): the ZIP's county from Census 2020 data, when the ZIP lies in one county. Loaded on first use.
  let zc = null;
  if (blank && s.zip) {
    const data = typeof zipCountyData === 'function' ? zipCountyData() : null;
    if (data) zc = zipCountyLookup(data, s.zip, s.state);
    else if (typeof loadZipCounty === 'function') loadZipCounty().then((d) => { if (d) { try { refreshLocation(p); } catch { /* sliced test pages */ } } });
  }
  const want = (sug && blank) || zc ? { ...(sug && blank ? sug : {}), zc } : null;
  let el = document.getElementById(p + '-county-sug');
  if (!el && !want) return;
  if (!el) { const f = co.closest ? co.closest('.field') : null; if (!f) return; el = document.createElement('div'); el.id = p + '-county-sug'; el.className = 'field-hint county-sug'; el.setAttribute('aria-live', 'polite');
    const row = f.closest ? f.closest('.field-row') : null;   // wave r2 N5: below the County / ZIP row, full width
    if (row && row.insertAdjacentElement) row.insertAdjacentElement('afterend', el); else f.appendChild(el); }
  el.hidden = !want;
  if (!want) { el.textContent = ''; delete el.dataset.key; return; }
  // Rebuild only when the suggestion changes: a refresh between a tap's press and release (the City box losing focus fires
  // "change") would otherwise replace the button under the finger and swallow the tap.
  const key = s.state + '|' + s.city + '|' + want.county + '|' + want.partial + '|' + (zc ? zc.zip + ':' + zc.fill : '');
  if (el.dataset.key === key) return;
  el.dataset.key = key;
  const fillBtn = (fill, label) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'dm-use'; b.textContent = 'Use ' + label;
    b.addEventListener('click', (e) => { e.preventDefault(); co.value = fill; co.dispatchEvent(new Event('input', { bubbles: true })); co.dispatchEvent(new Event('change', { bubbles: true })); });
    return b; };
  const zcText = zc ? 'ZIP ' + zc.zip + ' lies in ' + zc.name + ', ' + zc.state + ' (U.S. Census 2020 ZIP-area data; a suggestion, not a tax determination).' : '';
  if (!want.county) {   // ZIP only: no city rate to explain
    el.textContent = zcText + ' If that is right: ';
    el.appendChild(fillBtn(zc.fill, zc.name));
    return;
  }
  if (zc && zc.fill.toLowerCase() !== String(want.county).toLowerCase()) {   // the ZIP and the city's rate name different counties: offer both
    el.textContent = zcText + ' DealFit’s tax rate for ' + s.city + ' is the ' + want.county + ' County rate. Which county is the property in? ';
    el.appendChild(fillBtn(zc.fill, zc.name)); el.appendChild(document.createTextNode(' ')); el.appendChild(fillBtn(want.county, want.county + ' County'));
    return;
  }
  el.textContent = (zc ? zcText + ' ' : '') + 'DealFit’s tax rate for ' + s.city + ' is the ' + want.county + ' County rate' + (want.partial ? ' (its data covers only part of ' + s.city + ', which spans more than one county)' : '') + '. If the property is in ' + want.county + ' County: ';
  el.appendChild(fillBtn(want.county, want.county + ' County'));
}
// "Rock Hill, SC" chosen from the suggestions → City "Rock Hill" and State SC (an explicit choice, so it sets the state).
function applyCityChoice(p) {
  const city = document.getElementById(p + '-city'), state = document.getElementById(p + '-state');
  const cs = city && splitCityState(city.value);
  if (!cs) return false;
  city.value = cs.city;
  if (state && state.value !== cs.state) { state.value = cs.state; state.dispatchEvent(new Event('change', { bubbles: true })); }
  city.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}
function refreshLocation(p) {
  const v = (id) => (document.getElementById(id)?.value || '').trim();
  const s = locationStatus({ state: v(p + '-state'), county: v(p + '-county'), city: v(p + '-city'), zip: v(p + '-zip') });
  const note = document.getElementById(p + '-loc-note');
  const zs = s.zip && CPZ.zipState ? CPZ.zipState(s.zip) : null;
  const zipMsg = v(p + '-zip') && !s.zip ? 'A ZIP has 5 digits.' : zs && s.state && zs !== s.state ? 'ZIP ' + s.zip + ' is in ' + zs + ', not ' + s.state + ' — check the State or ZIP.' : '';
  if (note) note.textContent = [s.note, zipMsg].filter(Boolean).join(' ');
  const dl = document.getElementById(p + '-county-list');
  if (dl && dl.dataset.st !== s.state) { dl.innerHTML = countiesFor(s.state, TAX_JURISDICTIONS).map(c => '<option value="' + escapeHtml(c) + '">').join(''); dl.dataset.st = s.state; }
  // Wave 2026-12-13 (owner direction §5): city suggestions filtered by the chosen state ("City, ST" across states while none
  // is chosen). The county is a SUGGESTION the investor confirms (independent review r1 M2): never filled on its own, never
  // saved unless chosen — a city can span counties, and DealFit never infers a tax jurisdiction from an ambiguous location.
  const cl = document.getElementById(p + '-city-list');
  if (cl && cl.dataset.st !== s.state) { cl.innerHTML = placeSuggestions(s.state, knownPlaces()).map(c => '<option value="' + escapeHtml(c) + '">').join(''); cl.dataset.st = s.state; }
  const co = document.getElementById(p + '-county');
  if (co) { try { countySuggest(p, s, co); } catch { /* sliced test pages */ } }

  try { groupMarketSelect(document.getElementById(LOC_DEAL_MARKET[p]), s.state); } catch { /* sliced test pages */ }
  try { locSuggest(p); } catch { /* sliced test pages */ }
  // LOC-03 (owner phone audit 2026-12-21): with a state but no county and no ZIP, say how to get a county suggestion.
  if (note && s.state && !s.county && !v(p + '-zip') && s.city) note.textContent = [note.textContent, 'Add the ZIP and DealFit will suggest the county.'].filter(Boolean).join(' ');
}
// LOC-01 / LOC-04 / LOC-05 (owner phone audit 2026-12-21): a one-tap City / State suggestion under the City / State row. The
// boxes are still never filled on a guess (location.js addressGuess / nearPlace only offer); a tap is the investor's own entry.
function locSuggest(p) {
  const addr = document.getElementById(p + '-addr'), city = document.getElementById(p + '-city'), state = document.getElementById(p + '-state');
  if (!addr || !city || !state || !city.closest) return;
  let host = document.getElementById(p + '-loc-sug');
  const cv = (city.value || '').trim(), sv = (state.value || '').trim();
  let offer = null;
  if (!cv && !sv) { const g = addressGuess(addr.value); if (g) offer = { city: g.city, state: g.state, typo: false }; }
  else if (cv && sv) { const n = nearPlace(cv, placeSuggestions(sv, knownPlaces())); if (n) offer = { city: n, state: sv, typo: true }; }
  if (!host && !offer) return;
  if (!host) { const row = city.closest('.field-row'); if (!row || !row.insertAdjacentElement) return;
    host = document.createElement('div'); host.id = p + '-loc-sug'; host.className = 'field-hint county-sug loc-sug'; host.setAttribute('aria-live', 'polite'); row.insertAdjacentElement('afterend', host); }
  host.hidden = !offer;
  if (!offer) { host.textContent = ''; delete host.dataset.key; return; }
  const key = offer.city + '|' + offer.state + '|' + offer.typo;
  if (host.dataset.key === key) return;   // unchanged: keep the button under the finger
  host.dataset.key = key;
  host.textContent = offer.typo ? 'Did you mean ' + offer.city + '? ' : 'Is this ' + offer.city + ', ' + offer.state + '? ';
  const b = document.createElement('button'); b.type = 'button'; b.className = 'dm-use'; b.textContent = 'Use ' + offer.city + (offer.typo ? '' : ', ' + offer.state);
  b.addEventListener('click', (e) => { e.preventDefault();
    city.value = offer.city; city.dataset.userEdited = '1'; delete city.dataset.autoFilled; delete city.dataset.explicitBlank;
    if (!offer.typo) { setStateField(state, offer.state); state.dataset.userEdited = '1'; delete state.dataset.autoFilled; delete state.dataset.explicitBlank; state.dispatchEvent(new Event('change', { bubbles: true })); }
    city.dispatchEvent(new Event('input', { bubbles: true })); city.dispatchEvent(new Event('change', { bubbles: true })); });
  host.appendChild(b);
}
for (const p of LOC_PREFIXES) {
  try {
    fillStatePicker(document.getElementById(p + '-state'));
    for (const id of ['-addr', '-city', '-state', '-county', '-zip']) {
      const el = document.getElementById(p + id);
      if (el) { el.addEventListener('input', () => { try { refreshLocation(p); } catch {} }); el.addEventListener('change', () => { try { refreshLocation(p); } catch {} }); }
    }
    { const c = document.getElementById(p + '-city'); if (c) { c.addEventListener('change', () => { try { applyCityChoice(p); } catch {} }); c.addEventListener('input', (e) => { if (e && e.inputType === 'insertReplacementText') { try { applyCityChoice(p); } catch {} } }); } }
    refreshLocation(p);
  } catch (e) { console.warn('Location fields unavailable:', e); }
}
// The optional County and ZIP the investor entered, stamped on the result being saved (absent when blank, so an older
// record keeps its exact shape). The engines never read them; the saved deal, the review prefill and the handoff can.
function attachLocationExtras(type) {
  const p = { flip: 'f', rental: 'v', ltr: 'l', brrr: 'b' }[type];
  const r = type === 'flip' ? getLastFlipResult() : type === 'ltr' ? getLastLtrResult() : type === 'brrr' ? getLastBrrrResult() : type === 'rental' ? getLastRentalResult() : null;
  if (!p || !r) return;
  const g = (id) => (document.getElementById(id)?.value || '').trim();
  const county = cleanCounty(g(p + '-county')), zip = cleanZip(g(p + '-zip'));
  if (county) r.county = county; else delete r.county;
  if (zip) r.zip = zip; else delete r.zip;
}
// 3.5.2: the shared deal taken above opens now that every form is ready (see takeSharedDeal).
if (sharedOpen) setTimeout(() => { try { openSharedDeal(sharedOpen); } catch (e) { console.warn('Shared deal unavailable:', e); } }, 0);
