// ─── Pipeline: saved deals, render, expand, filter, delete ───────────────────

import { fmt, pct, escapeHtml, parseComma } from './format.js';
import { buildDealStats as dealStats, freshDealStats, cashLeftStat } from './dealStats.js';
import { keptInputSrc } from './dealStats.js';   // handoff 2026-12-24 F3
import { isAddressHidden, neutralDealName, wholesaleFee, buyerPrice, applyWholesaleChoice, sheetStartsHidden, sheetPending, repairsOf, ownsRepairs } from './wholesale.js';
import { bottomLineHTML } from './bottomLine.js';   // 3.5.2: the plain-words bottom line (loan, cash, monthly cost, what is left)
import { getDeals, saveDeals, hydratePipeline, pipelineLoadState, pipelineLoadFailure, PIPELINE_ALLOWANCE } from './storage.js';
import { serverUnreachable } from './connectivity.js';
import { stateHtml, skeletonHtml } from './states.js';   // design-system wave: one empty/loading/error component

// Mobile Phase 0: a failed mutation caused by no connection says so — and says
// exactly what did NOT happen. The await-then-commit law is unchanged.
const offlineNow = (res) => !!(res && res.offline) || serverUnreachable();
const SAVE_OFFLINE = 'No connection — this deal was NOT saved. Your inputs are still on screen; save again once you’re back online.';
import { isSignedIn } from './auth.js';
import { getLastFlipResult, getFlipMarket, isExplicitZero } from './flip.js';
import { repairEstimateSnapshotFor } from './repair.js';
import { getLastRentalResult } from './rental.js';
import { getLastLtrResult } from './ltr.js';
import { getLastBrrrResult } from './brrr.js';
import { getPipelineFundingButtonHTML } from './clearpath.js';
import { getActiveTier, getActiveMarketId, getMarketLabel } from './tiers.js';
import { pendingSave, RESUME_SAVED_MSG, sameAnalysis } from './resumeIntent.js';
import { ALL_MARKETS } from './markets.js';
import { resultInsuranceStatus, resultTaxStatus, pendingPresentationFor } from './insuranceReadiness.js';
import { computeFlip, computeFlipStress, flipVerdict, validateInputs, flipProfitClass,
         flipNegotiationGuidance, flipLoanFor } from './finance.js';

// Local modal helpers — avoids circular dep with main.js
// Track A2: modals must go through the central lock-aware helpers (body
// scroll-lock + restore + scroll reset). window.openModal is published by
// main.js; the bare-class fallback keeps Node test harnesses working.
const openModal  = id => (window.openModal  || (i => document.getElementById(i).classList.add('active')))(id);
const closeModal = id => (window.closeModal || (i => document.getElementById(i).classList.remove('active')))(id);

let pipelineFilter = 'all';
let pendingDeleteId = null;

// ─── Save ─────────────────────────────────────────────────────────────────────

// Wave A1 save outcome contract: resolves to {status} where status is exactly one
// of refused-auth | refused-result | refused-cap | refused-busy |
// saved | save-failed (save-failed adds failureClass:'auth'|'stale'|'other' —
// 'stale' is the UX-wave silent-wipe guard: hydration unproven, nothing written,
// recover by rehydrate + retry). Success
// feedback fires ONLY after the durable server write confirms (await-then-commit).
// (+ refused-stale, produced by the main.js Save wrapper BEFORE this layer when the
// visible analysis no longer matches the form — stale-result law, 2026-09-05)
// ─── Saved-deal review (owner law 2026-09-05) ────────────────────────────────
// A saved deal is a historical analysis snapshot. Code updates never rewrite
// it; the user may explicitly review and re-analyze it with current DealFit,
// and nothing persisted changes until the user taps "Update Saved Deal". This
// module holds only the pending-review identity — the analyzer prefill, the
// protection of prefilled values, and the banner are DOM glue in main.js.
// While a review is pending, saveDeal() replaces THAT record in place.
let reviewingDealId = null;
export function getReviewingDealId() { return reviewingDealId; }
export function beginDealReview(id) {
  const deal = getDeals().find(d => d.id === id);
  if (!deal) return null;
  reviewingDealId = id;
  return deal;
}
export function endDealReview() { reviewingDealId = null; }
// main.js registers the UI exit here so a delete of the reviewed deal ends the
// review everywhere (pipeline.js owns persistence, not the analyzer DOM).
let reviewEndedHook = null;
export function onDealReviewEnded(fn) { reviewEndedHook = fn; }
// 3.5.2: main.js is told when a NEW deal has been saved from an analyzer (a form filled from a shared link ends its
// "Shared with you" state there). Never called for an update of a saved deal.
let newDealSavedHook = null;
export function onNewDealSaved(fn) { newDealSavedHook = fn; }

// Compact "why does this saved result have these numbers" line for the
// EXPANDED card only — the analyzer's materially important RAW inputs, never
// derived outputs. The collapsed card stays as it is.
function savedInputsLine(d) {
  const x = d.data || {};
  const money = (v) => (v != null && Number.isFinite(+v)) ? fmt(+v) : null;
  const pctOf = (v) => (v != null && Number.isFinite(+v)) ? (+v) + '%' : null;
  let parts;
  if (d.type === 'ltr') {
    parts = [money(x.rent) && 'Rent ' + money(x.rent) + '/mo', pctOf(x.vac) && 'Vacancy ' + pctOf(x.vac),
             pctOf(x.down) && 'Down ' + pctOf(x.down), (+x.units > 1) && (+x.units) + ' units',
             (+x.util > 0) && 'Utilities ' + money(x.util) + '/yr'];
  } else if (d.type === 'brrr') {
    parts = [money(x.price) && 'Price ' + money(x.price), money(x.rehab) && 'Rehab ' + money(x.rehab),
             money(x.arv) && 'ARV ' + money(x.arv), money(x.rent) && 'Rent ' + money(x.rent) + '/mo', pctOf(x.vac) && 'Vacancy ' + pctOf(x.vac),
             (+x.util > 0) && 'Utilities ' + money(x.util) + '/yr'];
  } else if (d.type === 'rental') {
    parts = [money(x.rent) && 'Rent ' + money(x.rent) + '/yr', pctOf(x.occ) && 'Occupancy ' + pctOf(x.occ), pctOf(x.down) && 'Down ' + pctOf(x.down),
             (+x.util > 0) && 'Utilities ' + money(x.util) + '/yr', (+x.hoa > 0) && 'HOA ' + money(x.hoa) + '/mo'];
  } else {
    parts = [money(x.ask) && 'Ask ' + money(x.ask), money(x.arv) && 'ARV ' + money(x.arv),
             money(x.rep) && 'Repairs ' + money(x.rep), (+x.hold > 0) && (+x.hold) + ' mo hold'];
  }
  parts = parts.filter(Boolean);
  if (!parts.length) return '';
  return `<div class="saved-inputs"><span class="si-label">Saved inputs</span><span class="si-values">${parts.join(' · ')}</span></div>`;
}

// Commercial C1: the default name for a deal saved with a blank name field.
const DEAL_TYPE_LABEL = { flip: 'Flip', ltr: 'Long-term rental', rental: 'Short-term rental', brrr: 'BRRRR' };
export function defaultDealName(type, when) {
  const label = DEAL_TYPE_LABEL[type] ? DEAL_TYPE_LABEL[type] + ' deal' : 'Deal';
  let stamp = '';
  try {
    stamp = when.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  } catch { stamp = ''; }
  return stamp ? label + ' · ' + stamp : label;
}

// Review R1-F2 (Commercial C2): the stale-save / stale-delete / stale-edit retries re-load the pipeline
// here; main.js subscribes so a save waiting for this account's pipeline is re-checked on ANY load.
const _onReloaded = [];
export function onPipelineReloaded(fn) { if (typeof fn === 'function') _onReloaded.push(fn); }
function reloadPipeline() {
  return hydratePipeline().then(() => {
    try { renderPipeline(); } catch (e) { console.warn(e); }   // review R2-N6: never skips the subscribers
    for (const f of _onReloaded) { try { f(); } catch (e) { console.warn(e); } }
  }).catch(() => {});
}

// The analysis currently on screen for an analyzer (null before the first Analyze).
export function currentResultFor(type) {
  return type === 'flip' ? getLastFlipResult()
    : type === 'ltr'  ? getLastLtrResult()
    : type === 'brrr' ? getLastBrrrResult()
    : getLastRentalResult();
}

// opts.resume (Commercial C2): the pending save noted before sign-in (resumeIntent.js), finished
// by main.js after this tab's sign-in. It may only ADD that exact analysis as a NEW deal under its
// fixed id: it never updates a reviewed deal, never runs on a different analysis, and a second
// attempt for an id already in the pipeline is a no-op (no duplicate).
// PIPE-08: the saved deal this analyzer's form still holds, or null. It is the deal last saved (or updated) from this form
// in this visit, while the form still shows the same property address and the same deal name. A different name, a
// different address, a cleared form or a deleted deal all mean "a new deal". Never while a pipeline review is pending.
let lastSaved = null;   // { type, id }
const FORM_PREFIX = { flip: 'f', rental: 'v', ltr: 'l', brrr: 'b' };
export function savedDealFor(type) {
  if (!lastSaved || lastSaved.type !== type || reviewingDealId != null || typeof document === 'undefined') return null;
  const prev = getDeals().find(d => d && d.id === lastSaved.id);
  if (!prev || prev.type !== type) return null;
  const val = (id) => { const el = document.getElementById(id); return el ? String(el.value || '').trim() : ''; };
  const name = val(type + '-deal-name'), addr = val(FORM_PREFIX[type] + '-addr');
  // Both must tie the form to that deal: the same non-blank address AND the same name. Anything else saves a new deal, as
  // 3.4.2 did (pre-release review: a blank address matched on the name alone and could overwrite a different property).
  if (!addr || addr !== String((prev.data && prev.data.addr) || '').trim()) return null;
  if (!name || name !== prev.name) return null;
  return prev;
}

export async function saveDeal(type, opts = {}) {
  const resume = opts && opts.resume ? opts.resume : null;
  // Pipeline requires a free account (Option A) — anonymous users can analyze a
  // deal and request funding, but SAVING prompts sign-in / account creation.
  if (!isSignedIn()) {
    // C2: remember WHICH analysis this tap meant to save, so it can finish after sign-in.
    if (!resume) pendingSave.note(type, currentResultFor(type));
    window.showToast && window.showToast('Create a free account to save deals');
    window.openUpgrade && window.openUpgrade('save');
    return { status: 'refused-auth' };
  }

  const nameId  = type + '-deal-name';
  const notesId = type + '-notes';
  const result = currentResultFor(type);
  if (resume && (resume.type !== type || resume.result !== result)) return { status: 'refused-changed' };
  if (!result) { alert('Analyze the deal first, then save.'); return { status: 'refused-result' }; }

  const deals = getDeals();
  const notes = document.getElementById(notesId).value.trim();
  let candidate, onOk;
  // Saved-deal review law (2026-09-05): while this analyzer is reviewing a saved
  // deal, Save means "Update Saved Deal" — replace THAT record in place: same id,
  // provenance kept (date / savedAt / market stamp), name + notes from the form,
  // the reviewed raw inputs + fresh derived outputs, updated stamps. No
  // duplicate, and nothing else in the pipeline moves.
  // PIPE-08 (owner phone audit 2026-12-21): the deal just saved from this form is updated in place as well, instead of a
  // second Save making a duplicate (savedDealFor below: same property, same name; rename it to keep both).
  const reviewing = reviewingDealId != null ? deals.find(d => d.id === reviewingDealId) : (!resume ? savedDealFor(type) : null);
  if (resume && reviewingDealId != null) return { status: 'refused-review' };
  // R3-N8: a deal already holding the fixed id is a repeat only if it is this analysis; otherwise the
  // resume saves under a fresh id that no deal holds (ids stay unique — delete/edit key on them).
  const idClash = resume ? deals.find(d => d && d.id === resume.dealId) : null;
  if (idClash && sameAnalysis(idClash.data, result)) return { status: 'saved', mode: 'already' };

  // Commercial C1: a blank name no longer stops the save with a browser alert (a dead end on
  // the way to the first saved deal). Updating a reviewed deal keeps its saved name; a new deal
  // gets a dated default name. The form field is NOT written, so a save that is refused below
  // leaves the form exactly as it was (identity boundary, dealreview PB13).
  // 'refused-name' stays for saveDealEdits only.
  const typedName = document.getElementById(nameId).value.trim();
  const name = typedName
    || (reviewing && reviewing.type === type && reviewing.name)
    || defaultDealName(type, new Date());
  if (reviewing && reviewing.type === type) {
    const now = new Date();
    // An update made straight from the form (PIPE-08, no pipeline review) re-stamps the market the analysis used, as a new
    // save does; a pipeline review keeps the stamp it was saved with (unchanged).
    const formMarket = reviewingDealId == null ? (result && result.dealMarket ? (result.dealMarket.regionalOnly ? null : result.dealMarket.id) : getActiveMarketId()) : undefined;
    const updatedDeal = {
      ...reviewing, name, notes,
      ...(formMarket !== undefined ? { market: formMarket || null, marketLabel: formMarket ? getMarketLabel(formMarket) : null } : {}),
      verdict: result.verdict, cls: result.cls,
      data: result, stats: buildDealStats(type, result),
      updatedAt: now.toISOString(),
      updated:   now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    };
    candidate = deals.map(x => x.id === reviewing.id ? updatedDeal : x);
    onOk = () => {
      // Only THIS review ends — a newer review started while the RPC was in
      // flight keeps its pending state.
      if (reviewingDealId === reviewing.id) reviewingDealId = null;
      lastSaved = { type, id: reviewing.id };
      window.showToast && window.showToast('Saved deal updated');
      return { status: 'saved', mode: 'updated', id: reviewing.id };
    };
  } else {
    // Wave 5 (§18-1): capacity is a UNIFORM allowance on every tier — an
    // anti-abuse bound, never a paid differentiator. Tier-blind by design.
    if (deals.length >= PIPELINE_ALLOWANCE) {
      window.showToast && window.showToast(`Your pipeline is full (${PIPELINE_ALLOWANCE} deals) — delete a deal you're done with to save a new one`, 4200);
      return { status: 'refused-cap' };
    }
    // UX wave finding 3 (retention rule): stamp the market this deal was
    // underwritten against AT SAVE TIME. The user's active region can change later
    // (or sync in from another device) without rewriting what this analysis meant.
    // Additive fields — legacy deals without them render fine.
    // 2026-12-10: a Fix & Flip deal with its own market is stamped with that market — or none when it used regional figures.
    const marketId = result && result.dealMarket ? (result.dealMarket.regionalOnly ? null : result.dealMarket.id) : getActiveMarketId();
    const deal  = {
      id:      Date.now(),
      name,
      type,
      verdict: result.verdict,
      cls:     result.cls,
      notes,
      date:    new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
      savedAt: new Date().toISOString(),
      market:      marketId || null,
      marketLabel: marketId ? getMarketLabel(marketId) : null,
      data:    result,
      stats:   buildDealStats(type, result),
    };
    if (resume) deal.id = idClash ? Math.max(Date.now(), ...deals.map(d => Number(d && d.id) || 0)) + 1 : resume.dealId;   // C2: fixed id — a repeat is a no-op, never a duplicate
    candidate = [deal, ...deals];
    onOk = () => {
      // Keep fields intact — only show brief confirmation (Section 5g)
      if (!resume) lastSaved = { type, id: deal.id };   // a save finished after sign-in keeps its own repeat guard (C2 fixed id)
      window.showToast && window.showToast(resume ? RESUME_SAVED_MSG : 'Deal saved to pipeline');
      try { if (newDealSavedHook) newDealSavedHook(type); } catch { /* the save itself has succeeded */ }
      return { status: 'saved' };
    };
  }

  // Immutable candidate — the cache is committed by storage only on RPC success.
  const res = await saveDeals(candidate);

  if (res.ok) return onOk();
  if (res.reason === 'busy') {
    window.showToast && window.showToast('Another pipeline update is in progress.');
    return { status: 'refused-busy' };
  }
  if (res.reason === 'auth') {
    window.showToast && window.showToast('Your session has expired — sign in again to save this deal.', 4200);
    window.openUpgrade && window.openUpgrade('save');
    return { status: 'save-failed', failureClass: 'auth' };
  }
  if (res.reason === 'stale') {
    // Silent-wipe guard fired: the server was never heard this session, so a
    // wholesale replace could have erased real deals. Honest + recoverable:
    // nothing changed, a fresh hydrate is kicked off, the user just retries.
    window.showToast && window.showToast(offlineNow(res) ? SAVE_OFFLINE : "Couldn't verify your saved pipeline with the server — nothing was changed. Retry in a moment.", 4200);
    reloadPipeline();
    return { status: 'save-failed', failureClass: 'stale' };
  }
  window.showToast && window.showToast(offlineNow(res) ? SAVE_OFFLINE : "Couldn't save this deal — connection or server problem. Try again.", 4200);
  return { status: 'save-failed', failureClass: 'other' };
}

// ─── Delete ───────────────────────────────────────────────────────────────────

export function requestDelete(id, e) {
  if (e) e.stopPropagation();
  pendingDeleteId = id;
  const deal = getDeals().find(d => d.id === id);
  if (deal) {
    document.getElementById('delete-deal-text').textContent =
      'You\'re about to permanently delete "' + deal.name + '". This cannot be undone.';
  }
  openModal('modal-delete');
}

// Wave A1 delete outcome contract: resolves to {status} where status is exactly
// one of refused-auth | refused-busy | deleted | delete-failed (delete-failed adds
// failureClass:'auth'|'stale'|'other'; 'stale' = silent-wipe guard, see saveDeal).
// The row stays visible until persistence succeeds —
// a failed delete never removes it optimistically.
export async function confirmDelete() {
  // Entry auth gate (defense in depth — the signed-out UI can't reach this).
  if (!isSignedIn()) {
    pendingDeleteId = null;
    closeModal('modal-delete');
    window.showToast && window.showToast('Sign in to update your pipeline');
    window.openUpgrade && window.openUpgrade('save');
    return { status: 'refused-auth' };
  }
  // No pending delete = stale/duplicate invocation of an already-settled request.
  if (pendingDeleteId == null) return { status: 'refused-busy' };

  const doomed = getDeals().find(d => d.id === pendingDeleteId);
  const candidate = getDeals().filter(d => d.id !== pendingDeleteId);
  const res = await saveDeals(candidate);

  if (res.ok) {
    // Deleting the deal under review ends that review (nothing to update anymore).
    if (doomed && reviewingDealId === doomed.id) { reviewingDealId = null; if (reviewEndedHook) reviewEndedHook(doomed.type); }
    pendingDeleteId = null;
    closeModal('modal-delete');
    renderPipeline();
    window.showToast && window.showToast('Deal deleted');
    return { status: 'deleted' };
  }
  if (res.reason === 'busy') {
    // Keep the row AND the pending id so the user can retry once the lock clears.
    window.showToast && window.showToast('Another pipeline update is in progress.');
    return { status: 'refused-busy' };
  }
  pendingDeleteId = null;
  closeModal('modal-delete');
  if (res.reason === 'auth') {
    window.showToast && window.showToast('Your session has expired — sign in again to update your pipeline.', 4200);
    window.openUpgrade && window.openUpgrade('save');
    return { status: 'delete-failed', failureClass: 'auth' };
  }
  if (res.reason === 'stale') {
    window.showToast && window.showToast(offlineNow(res) ? 'No connection — nothing was deleted. The deal is still in your pipeline.' : "Couldn't verify your saved pipeline with the server — nothing was deleted. Retry in a moment.", 4200);
    reloadPipeline();
    return { status: 'delete-failed', failureClass: 'stale' };
  }
  window.showToast && window.showToast(offlineNow(res) ? 'No connection — nothing was deleted. The deal is still in your pipeline.' : "Couldn't delete this deal — connection or server problem. It's still in your pipeline.", 4200);
  return { status: 'delete-failed', failureClass: 'other' };
}

// ─── Filter ───────────────────────────────────────────────────────────────────

export function filterPipeline(f, el) {
  pipelineFilter = f;
  document.querySelectorAll('.filter-pill').forEach(p => p.classList.remove('active'));
  el.classList.add('active');
  renderPipeline();
}

// ─── Toggle expand/collapse ───────────────────────────────────────────────────

export function toggleDeal(id) {
  const card = document.querySelector('.deal-card[data-id="' + id + '"]');
  if (!card) return;
  card.classList.toggle('expanded');
}

// ─── Render ───────────────────────────────────────────────────────────────────

export function renderPipeline() {
  const list = document.getElementById('pipeline-list');
  // ACCT-09 (owner phone audit 2026-12-21): no filter buttons above a locked, empty pipeline.
  { const fr = document.getElementById('pipeline-filters'); if (fr && fr.style) fr.style.display = isSignedIn() ? '' : 'none'; }

  // Pipeline is account-scoped (Option A): signed-out users see a sign-in prompt,
  // not a deal list. Analyzing deals and Get Funding stay login-free elsewhere.
  if (!isSignedIn()) {
    // Design-system wave: the shared state component. Its action wraps inside the
    // column, closing the 4px overflow the nowrap .btn-redeem caused at 375px.
    list.innerHTML = stateHtml({ kind: 'empty', icon: '🔒', title: 'Your pipeline lives with your free account',
      body: 'Sign in or create one to save deals and track them across all your devices.',
      action: { label: 'Sign in / Create free account', onclick: "openUpgrade('save')" } });
    return;
  }

  // Mobile Phase 0: an unloaded pipeline is never shown as an empty one.
  const loadState = pipelineLoadState();
  if (loadState === 'loading') {
    list.innerHTML = skeletonHtml({ cards: 3, label: 'Loading your saved deals…' });
    return;
  }
  if (loadState === 'failed') {
    list.innerHTML = stateHtml({ kind: 'error', icon: '📡', title: 'Couldn’t load your saved deals',
      body: (pipelineLoadFailure() === 'server' ? 'DealFit’s server returned an error' : 'No connection to DealFit’s server') + '. Nothing was changed; your deals stay with your account.',
      action: { label: 'Retry', kind: 'secondary', onclick: 'retryConnection()' } });
    return;
  }

  // PIPE-01 (owner phone audit 2026-12-21: "no filter for long-term rental/holds or BRRR"): one filter per deal type.
  const all = getDeals();
  let deals = all;
  if (['flip', 'rental', 'ltr', 'brrr'].includes(pipelineFilter)) deals = deals.filter(d => d.type === pipelineFilter);
  else if (pipelineFilter === 'hot')    deals = deals.filter(d => d.cls === 'hot');

  if (!deals.length && all.length) {
    list.innerHTML = stateHtml({ kind: 'empty', icon: '📋', title: 'No saved deals match this filter',
      body: 'Tap All to see every deal in your pipeline.' });
    return;
  }
  if (!deals.length) {
    list.innerHTML = stateHtml({ kind: 'empty', icon: '📋', title: 'No deals saved yet',
      body: 'Analyze a property and tap Save to build your pipeline.' });
    return;
  }
  list.innerHTML = deals.map(d => buildDealCard(d)).join('');
}

function dealRegionLabel(type) {
  return type === 'flip' ? 'Fix & Flip'
    : type === 'ltr'  ? 'Long-Term Rental'
    : type === 'brrr' ? 'BRRRR'
    : 'Short-Term Rental';
}

// Card stat row (3 headline metrics) per analyzer type.
// 3.5.0: the builder lives in dealStats.js, shared with the read-only shared page (one name per figure on both screens).
function buildDealStats(type, r) { return dealStats(type, r); }

// Phase A: render-time Pending overlay for saved LTR/BRRR deals with unresolved
// insurance ('missing' or 'explicit_zero'). Cards bake verdict/cls/stats at SAVE
// time, so gating must happen at render — this also covers legacy saved deals
// (resultInsuranceStatus falls back on insMissing / coerced ins:0).
function unresolvedInsPresentation(type, data) {
  const insSt = resultInsuranceStatus(data || {});
  const tSt = resultTaxStatus(data || {}); // F-5/F-6: blank expenses pend saved cards too
  return pendingPresentationFor(type, tSt, insSt);
}

// Pending card stats when insurance is unresolved. Every LTR headline stat
// (DSCR/CoC/Cash Flow) is insurance-dependent; BRRR keeps its refi-math stats
// (Cap Left / Recovered) and pends only DSCR.
function pendingDealStats(d) {
  if (d.type === 'ltr') return [
    { l: 'DSCR', v: 'Pending' }, { l: 'Cash-on-cash', v: 'Pending' }, { l: 'Cash flow/mo', v: 'Pending' },
  ];
  if (d.type === 'rental') return [ // F-6: cash-on-cash, cap rate and cash flow are all expense-dependent
    { l: 'Cash-on-cash', v: 'Pending' }, { l: 'Cap rate', v: 'Pending' }, { l: 'Cash flow/yr', v: 'Pending' },
  ];
  // BRRRR: only DSCR waits on insurance; the two refinance figures are re-read from the saved analysis (3.5.0, same names).
  const rest = freshDealStats('brrr', d.data || {});
  return [
    { l: 'DSCR', v: 'Pending' },
    ...(rest ? rest.slice(1) : (Array.isArray(d.stats) ? d.stats.slice(1) : [])),
  ];
}

// Wave 2026-12-13 (owner observation: saved-deal region names differed from the selections and tax notes on screen). What a
// saved deal's benchmarks were, read from its own record — display only, nothing is rewritten. A deal saved on regional
// figures (its market was not in the plan) used to show no market at all, or "saved before regions were recorded".
export function savedBenchmarkLabel(deal) {
  const dm = deal && deal.data && deal.data.dealMarket;
  if (dm && dm.id) {
    const name = getMarketLabel(dm.id);
    if (!dm.regionalOnly) return name;
    const m = ALL_MARKETS.find(x => x.id === dm.id);
    return (deal.type === 'rental' ? 'DealFit\u2019s defaults' : ((m && m.region) || 'Southeast') + ' regional figures') + ' (' + name + ' chosen; not one of the plan\u2019s regions when saved)';
  }
  return deal && deal.marketLabel ? deal.marketLabel : '';
}
function detailSection(title, rows) {
  return `<div class="detail-section"><div class="detail-title">${title}</div>${
    rows.filter(Boolean).map(r => `<div class="detail-row"><span class="dl">${r.l}</span><span class="dv">${r.v}</span></div>`).join('')
  }</div>`;
}

function buildLtrDetail(d, deal) {
  const pend = unresolvedInsPresentation('ltr', d) != null;
  // Parity corrective: the same isolated guidance action the flip detail
  // carries — never while income is pending (the verdict itself is pending).
  // Wave A · A10 (2026-09-06): ltrGuidance needs BOTH a price and a rent basis
  // (finance.js: `if (!(inp.price > 0) || !(inp.rentMo > 0)) return null`), so
  // the affordance is offered only when the modal can actually open — never an
  // actionable control that does nothing.
  const guide = (deal && !pend && d.price > 0 && d.rent > 0)
    ? `<button class="whatif-link" onclick="event.stopPropagation();showMaxOfferScenario(${deal.id})">See what to dig into →</button>`
    : '';
  return guide + detailSection('Long-Term Rental (DSCR)', [
    (d.city || d.state) ? { l: 'Location', v: escapeHtml([d.city, d.state].filter(Boolean).join(', ')) } : null,   // A1
    { l: 'Purchase price',    v: d.price != null ? fmt(d.price) : '—' },
    { l: 'Monthly rent',      v: d.rent != null ? fmt(d.rent) : '—' },
    { l: 'Down payment',      v: d.down != null ? d.down + '%' : '—' },
    { l: 'Owner-paid utilities', v: fmt(d.util || 0) + '/yr' },
    { l: 'NOI',               v: pend ? 'Pending' : (d.NOI != null ? fmt(d.NOI) : '—') },
    { l: 'DSCR',              v: pend ? 'Pending' : (d.dscr != null ? d.dscr.toFixed(2) : 'n/a') },
    { l: 'Cap rate',          v: pend ? 'Pending' : (d.capRate != null ? pct(d.capRate) : '—') },
    { l: 'Cash-on-cash',      v: pend ? 'Pending' : (d.coc != null ? pct(d.coc) : '—') },
    { l: 'Monthly cash flow', v: pend ? 'Pending' : (d.cashFlowMo != null ? fmt(d.cashFlowMo) : '—') },
    { l: 'Loan / LTV',        v: (d.loan != null ? fmt(d.loan) : '—') + (d.ltv != null ? ' · ' + pct(d.ltv) : '') },
    { l: 'Cash to close',     v: d.cashToClose != null ? fmt(d.cashToClose) : '—' },
  ]);
}

function buildBrrrDetail(d) {
  // PIPE-09 (owner phone audit 2026-12-21): a plain title (an all-cash deal is not a "bridge" deal), one name for the cash
  // left in the deal (the analyzer's), and the utilities row with the rental rows instead of between the loan rows.
  const left = cashLeftStat(d.capitalLeft != null ? d.capitalLeft : 0);
  return detailSection('BRRRR', [
    (d.city || d.state) ? { l: 'Location', v: escapeHtml([d.city, d.state].filter(Boolean).join(', ')) } : null,   // A1
    { l: 'Purchase price',            v: d.price != null ? fmt(d.price) : '—' },
    { l: 'Rehab (incl. contingency)', v: d.rehabTotal != null ? fmt(d.rehabTotal) : '—' },
    { l: 'ARV',                       v: d.arv != null ? fmt(d.arv) : '—' },
    { l: 'All-in cost',               v: d.allInCost != null ? fmt(d.allInCost) : '—' },
    { l: 'Refinance loan',            v: d.refiLoan != null ? fmt(d.refiLoan) : '—' },
    { l: 'Cash out at refinance',     v: d.cashOut != null ? fmt(d.cashOut) : '—' },
    { l: left.l,                      v: d.capitalLeft != null ? left.v : '—' },
    { l: 'Cash recovered',            v: d.cashRecoveredPct != null ? pct(d.cashRecoveredPct) : '—' },
    { l: 'DSCR',                      v: unresolvedInsPresentation('brrr', d) ? 'Pending' : (d.dscr != null ? d.dscr.toFixed(2) : 'n/a') },
    { l: 'Monthly cash flow',         v: unresolvedInsPresentation('brrr', d) ? 'Pending' : (d.cashFlowMo != null ? fmt(d.cashFlowMo) : '—') },
    { l: 'Owner-paid utilities',      v: fmt(d.util || 0) + '/yr' },
  ]);
}

// ─── Render-time canonical verdict (stale-badge corrective) ──────────────────
// LIVE DEFECT: the badge printed the verdict STRING persisted at save time, so
// a deal saved before the guidance wave kept showing "Counter at Max Offer —
// Walk Away" while the negotiation modal (which derives fresh) already knew
// "Counter at $175K — Walk Above $185,750". The badge now re-derives the
// CURRENT verdict from the saved underwriting inputs through the same
// canonical chain the analyzer runs — computeFlip → computeFlipStress →
// flipNegotiationGuidance → flipVerdict — at render time. Nothing is written
// back to the record (stored text remains underwriting history); legacy or
// incomplete data falls back to the stored text unchanged. No second finance
// formula exists here. Exported for the Node suites.
// C2 §4A M2 (residual): the same leverage check the analyzer shows, for the Pipeline card. A FIXED dollar loan larger than
// purchase plus repairs at the suggested opening offer or walk-away price is not a realistic loan; percentage deals re-figure
// their loan at each price and are never flagged here. Returns the sentence, or ''.
export function fixedLoanFlag(data) {
  try {
    if (!data || data.type !== 'flip' || !(+data.loan > 0) || pctConsistent(data)) return '';
    const eng = { ask: data.ask, arv: data.arv, rep: data.rep || 0, hold: data.hold, cc1: (data.cc1 ?? 2) / 100, cc2: (data.cc2 ?? 5) / 100, carry: data.carry,
      loan: data.loan, rate: data.rate ?? 0.10, points: data.points ?? 0.03, self: !!data.self, target: data.target };
    const nego = flipNegotiationGuidance(eng);
    if (!nego) return '';
    const at = [['opening offer', nego.counter], ['walk-away price', nego.walkAway]].filter(([, P]) => P > 0 && data.loan > P + (data.rep || 0));
    if (!at.length) return '';
    return 'Fixed ' + fmt(data.loan) + ' loan: at the ' + at.map(([w, P]) => w + ' (' + fmt(P) + ', ' + Math.round(data.loan / (P + (data.rep || 0)) * 100) + '% of cost)').join(' and the ')
      + ' it would exceed purchase plus repairs \u2014 not a realistic loan.';
  } catch { return ''; }
}
export function liveFlipVerdict(data) {
  try {
    const eng = {
      ask: data.ask, arv: data.arv, rep: data.rep, hold: data.hold,
      cc1: (data.cc1 ?? 2) / 100, cc2: (data.cc2 ?? 5) / 100, carry: data.carry,
      loan: data.loan || 0, rate: data.rate ?? 0.10, points: data.points ?? 0.03,
      self: !!data.self, target: data.target,
      // Audit 2026-12-10: a deal saved with percentage financing re-derives exactly as the analyzer analyzed it.
      levPurchase: pctConsistent(data) && Number.isFinite(data.levPurchase) ? data.levPurchase : null, levRehab: pctConsistent(data) && Number.isFinite(data.levRehab) ? data.levRehab : null,   // C1 §4A L5
    };
    if (![eng.ask, eng.arv, eng.rep, eng.hold, eng.carry].every(Number.isFinite)) return null;
    const nego = flipNegotiationGuidance(eng);
    if (!nego) return null;
    const e = computeFlip(eng);
    const s = computeFlipStress({ ...eng, loan: e.loan, financed: e.loan > 0, target: nego.target });
    return flipVerdict({
      profit: e.profit, roi: e.roi, target: nego.target, maxOffer: e.maxOffer,
      marginOfSafety: s.marginOfSafety, stressedProfit: s.stressedProfit,
      self: eng.self, ask: eng.ask, nego,
    });
  } catch { return null; }
}

function buildDealCard(d) {
  const data       = d.data || {};
  // Phase A: unresolved-insurance overlay for the stored badge/stats (LTR/BRRR only).
  const insP       = unresolvedInsPresentation(d.type, data);
  // Stale-badge corrective: the ONE header badge (visible collapsed AND
  // expanded) shows the current canonical signal when derivable; the stored
  // verdict/cls remain the fallback and the persisted record is untouched.
  const live       = (d.type === 'flip' && !insP) ? liveFlipVerdict(data) : null;
  // Wave A · D3: a pending STR card wears the neutral PENDING badge (LTR / BRRRR keep
  // the Phase A warm overlay — not in the ruling).
  const badgeCls   = live ? live.cls : (insP ? (d.type === 'rental' ? 'pending' : 'warm') : d.cls);
  const badgeText  = live ? live.verdict : (insP ? insP.tag : d.verdict);
  // PIPE-02: the three figures are re-read from the saved analysis (dealStats.js), so every card uses the same names and
  // the same minus sign; the text stored with a legacy deal is only the fallback.
  const cardStats  = insP ? pendingDealStats(d) : (freshDealStats(d.type, data) || d.stats);
  const hiddenAddr = isAddressHidden(d);
  // Track C at render time: legacy deals have no baked class — derive it live
  // for flip cards (never while an insurance/tax pend overlay is active).
  const shownStats = (d.type === 'flip' && !insP && data.profit != null && cardStats.length)
    ? [{ ...cardStats[0], cls: flipProfitClass(data.profit, data.target) }, ...cardStats.slice(1)]
    : cardStats;
  const address    = (data.addr ? `<div class="deal-address">${escapeHtml(data.addr)}</div>` : '')
    + (hiddenAddr ? '<div class="deal-address ws-chip">Address hidden on your shared link</div>' : '');
  const detailRows = d.type === 'flip' ? buildFlipDetail(data, d)
    : d.type === 'ltr'  ? buildLtrDetail(data, d)
    : d.type === 'brrr' ? buildBrrrDetail(data)
    : buildRentalDetail(data);
  const notesBlock = d.notes
    ? `<div class="detail-section"><div class="detail-title">Notes</div><div class="detail-notes">${escapeHtml(d.notes)}</div></div>`
    : '';

  return `
    <div class="deal-card" data-id="${d.id}">
      <div class="deal-header" onclick="toggleDeal(${d.id})">
        <div class="deal-card-top">
          <div style="flex:1;min-width:0">
            <div class="deal-name">${escapeHtml(d.name)}</div>
            ${address}
            <div class="deal-region">${dealRegionLabel(d.type)}</div>
          </div>
          ${((d.type === 'flip' && !insP && data.maxOffer > 0) || (d.type === 'ltr' && !insP && data.price > 0 && data.rent > 0))
            /* LIVE DEFECT FIX: the verdict badge was an inert div inside the
               header's toggleDeal delegation, so tapping "COUNTER AT MAX
               OFFER" only expanded the card. A verdict with a governed
               guidance scenario is a real button: native Enter/Space
               activation, and stopPropagation so activation never reaches the
               card toggle. Parity corrective: LTR joins flip (DealFit
               Guidance); STR/BRRR have no guidance model yet and stay inert
               divs — a button that opens nothing would be worse. */
            ? `<button type="button" class="deal-badge ${badgeCls} badge-action" aria-haspopup="dialog"
                 title="${d.type === 'ltr' ? 'See what to dig into' : 'See this deal at DealFit&#8217;s max offer'}"
                 onclick="event.stopPropagation();showMaxOfferScenario(${d.id})">${badgeText}</button>`
            : `<div class="deal-badge ${badgeCls}">${badgeText}</div>`}
          ${(() => { const fl = d.type === 'flip' ? fixedLoanFlag(data) : ''; return fl ? `<div class="deal-flag" role="note">${escapeHtml(fl)}</div>` : ''; })()}
        </div>
        <div class="deal-stats">
          ${shownStats.map(s => `<div class="deal-stat"><div class="dsl">${s.l}</div><div class="dsv${s.cls ? ' ' + s.cls : ''}">${s.v}</div></div>`).join('')}
        </div>
        <div class="deal-footer">
          <div class="deal-date">Saved ${d.date}${d.updated ? ' · Updated ' + d.updated : ''}</div>
          <button class="card-delete-btn" onclick="event.stopPropagation();requestDelete(${d.id},event)" title="Delete deal">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="15" height="15"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
          </button>
        </div>
        <svg class="expand-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>
      </div>
      <div class="deal-detail">
        ${bottomLineHTML(d.type, data, !!insP)}
        ${savedInputsLine(d)}
        ${detailRows}
        ${notesBlock}
        ${getPipelineFundingButtonHTML(d)}
        <div class="detail-actions review-row">
          <button class="btn-action" onclick="event.stopPropagation();reviewDeal(${d.id})" title="Prefill the analyzer with this deal's saved inputs">Review &amp; Re-analyze</button>
        </div>
        <div class="detail-actions">
          ${d.type === 'flip' ? `<button class="btn-action" onclick="event.stopPropagation();startDealEdit(${d.id})">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>
            Edit
          </button>` : ''}
          ${(getActiveTier() === 'investor' || getActiveTier() === 'pro')
            ? `<button class="btn-action" onclick="event.stopPropagation();shareDeal(${d.id})">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>
            Share
          </button>`
            : `<button class="btn-action" onclick="event.stopPropagation();openUpgrade('general')" title="Deal sharing is an Investor feature">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
            Share · Investor
          </button>`}
          <button class="btn-action danger" onclick="requestDelete(${d.id}, event)">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
            Delete
          </button>
        </div>
        ${wholesaleBlockHTML(d)}
      </div>
    </div>
  `;
}

// ─── Edit-in-place (UX wave finding 1) ───────────────────────────────────────
// The Pipeline is the WORKING deal record — seller price drops, the GC's bid
// replaces the planning estimate, hold slips a month — so a saved deal must be
// editable where it lives instead of forcing a new save per adjustment.
//
// ARCHITECTURAL LAW (dispatch, verbatim intent): there is ONE Fix & Flip
// engine. This editor recomputes through the SAME canonical functions the
// analyzer uses — computeFlip / computeFlipStress / flipVerdict in finance.js —
// so an edited saved deal and a freshly analyzed one can never disagree.
// Flip-only this wave: flip was the analyzer without a pure engine (that gap is
// what this wave closed); LTR/BRRR/STR already have pure engines and follow in
// a later wave.
//
// Units at the boundary (the saved schema is uneven by history): saved cc1/cc2
// are WHOLE numbers, saved rate/points are FRACTIONS. The form shows all four
// as percentages; conversion happens exactly once, here.

// One deal in edit at a time; entering edit on another card re-renders first.
let editingDealId = null;

const peField = (card, key) => card ? card.querySelector(`[data-pe="${key}"]`) : null;
// Rate and points are stored as fractions (0.07125) and shown as percents (7.125). Twelve significant digits drop only the
// arithmetic's own noise, never a digit the investor entered; a percent left as shown keeps the stored fraction itself.
const savedPct = (f) => +(f * 100).toPrecision(12);
const pctBack  = (w, f) => typeof f === 'number' && w === savedPct(f) ? f : w / 100;
const peNum   = (card, key, fallback) => {
  const el = peField(card, key);
  const v = el ? parseComma(el.value) : NaN;
  return Number.isFinite(v) && el.value.trim() !== '' ? v : fallback;
};

// Defect-2 corrective: the deal's market association must be EDITABLE, never
// inferred. Options come from the canonical catalog (sorted by label); an
// already-stamped id not in the catalog (custom/retired region) is preserved as
// its own option so opening the editor can never silently drop it.
function buildMarketOptions(currentId) {
  const opts = ALL_MARKETS
    .map(m => ({ id: m.id, label: getMarketLabel(m.id) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  if (currentId && !opts.some(o => o.id === currentId)) {
    opts.unshift({ id: currentId, label: getMarketLabel(currentId) });
  }
  return opts.map(o =>
    `<option value="${escapeHtml(o.id)}"${o.id === currentId ? ' selected' : ''}>${escapeHtml(o.label)}</option>`
  ).join('');
}

// ─── 2026-12-10 owner direction · the editor keeps a deal's financing MODE ─────────────────────────────────────────
// A deal financed by percentage stays financed by percentage when its price, rehab or anything else is edited: the loan
// is re-derived from the percentages. Only the explicit switch below changes the mode (to a fixed dollar loan, or back).
// C1 §4A L5: a record's percentages are honoured only while its stored loan IS what they give at its stored price and
// rehab. An older release (384a510) can edit a percentage deal with a fixed loan and keep the keys; such a mixed record is
// read as the fixed dollar loan it was last computed with.
export function pctConsistent(data) {
  if (!data || data.loanMode !== 'pct' || !Number.isFinite(data.levPurchase) && !Number.isFinite(data.levRehab)) return false;
  const derived = (+data.ask || 0) * (Number.isFinite(data.levPurchase) ? data.levPurchase : 0) / 100 + (+data.rep || 0) * (Number.isFinite(data.levRehab) ? data.levRehab : 0) / 100;
  return Math.abs(derived - (+data.loan || 0)) < 1;
}
function peFinanceHTML(data, money) {
  const isPct = pctConsistent(data);
  const lp = Number.isFinite(data.levPurchase) ? data.levPurchase : '', lr = Number.isFinite(data.levRehab) ? data.levRehab : '';
  return `
      <div class="pe-fin" data-pe-finmode="${isPct ? 'pct' : 'fixed'}">
        <div class="field-row pe-fin-pct"${isPct ? '' : ' style="display:none"'}>
          <div class="field"><label>Loan % of price</label>
            <div class="input-wrap"><input type="number" step="any" inputmode="decimal" class="has-sfx" data-pe="levP" value="${lp}"><span class="sfx">%</span></div></div>
          <div class="field"><label>Loan % of rehab</label>
            <div class="input-wrap"><input type="number" step="any" inputmode="decimal" class="has-sfx" data-pe="levR" value="${lr}"><span class="sfx">%</span></div></div>
        </div>
        <div class="field-row pe-fin-fixed"${isPct ? ' style="display:none"' : ''}>
          <div class="field"><label>Loan amount <span>(blank = all-cash)</span></label>
            <div class="input-wrap"><span class="pfx">$</span><input type="text" inputmode="numeric" class="has-pfx" data-pe="loan" value="${data.loan ? money(data.loan) : ''}"></div></div>
        </div>
        <div class="field-hint pe-fin-note">${isPct ? 'Financed by percentage: the loan is re-figured from price and rehab when you change them.' : 'A fixed dollar loan: it stays the same if you change the price or rehab.'}</div>
        <button type="button" class="pe-fin-switch" onclick="peSwitchFinMode(this)">${isPct ? 'Use a fixed dollar loan instead' : 'Finance by percentage instead'}</button>
      </div>`;
}
// The explicit mode change. Percentage → dollar fills the dollar box with the loan the percentages give right now.
export function peSwitchFinMode(btn) {
  const box = btn && btn.closest ? btn.closest('.pe-fin') : null;
  const card = btn && btn.closest ? btn.closest('.deal-edit-form') : null;
  if (!box) return;
  const toPct = box.dataset.peFinmode !== 'pct';
  const q = (sel) => (card || box).querySelector(sel);
  if (!toPct) {
    const num = (k) => { const el = q('[data-pe="' + k + '"]'); return el ? (parseComma(el.value) || 0) : 0; };
    const f = (k) => { const el = q('[data-pe="' + k + '"]'); return el && String(el.value).trim() !== '' ? +el.value : null; };
    const { loan } = flipLoanFor({ ask: num('ask'), rep: num('rep'), levPurchase: f('levP'), levRehab: f('levR') });
    const loanEl = q('[data-pe="loan"]'); if (loanEl) loanEl.value = loan > 0 ? Math.round(loan).toLocaleString() : '';
  }
  box.dataset.peFinmode = toPct ? 'pct' : 'fixed';
  const show = (cls, on) => { const el = box.querySelector(cls); if (el) el.style.display = on ? '' : 'none'; };
  show('.pe-fin-pct', toPct); show('.pe-fin-fixed', !toPct);
  const note = box.querySelector('.pe-fin-note');
  if (note) note.textContent = toPct ? 'Financed by percentage: the loan is re-figured from price and rehab when you change them.' : 'A fixed dollar loan: it stays the same if you change the price or rehab.';
  btn.textContent = toPct ? 'Use a fixed dollar loan instead' : 'Finance by percentage instead';
}

function buildFlipEditForm(d) {
  const data = d.data || {};
  const money = (v) => v != null && Number.isFinite(+v) ? (+v).toLocaleString() : '';
  const ratePct   = data.rate   != null ? savedPct(data.rate)   : 10;
  const pointsPct = data.points != null ? savedPct(data.points) : 3;

  // Ownership at form open. Persisted ownership wins; a legacy deal (nothing
  // persisted) recovers DealFit control ONLY on an exact match against the
  // governed current estimate for its own saved context — else manual.
  const isLegacy = data.repSource !== 'estimator' && data.repSource !== 'manual';
  let owned = data.repSource === 'estimator' ? 'estimator' : 'manual';
  if (isLegacy && data.sqft && d.market) {
    const est = repairEstimateSnapshotFor(data.sqft, getFlipMarket(d.market));
    if (est && data.rep === (data.self ? est.selfMid : est.hiredMid)) owned = 'estimator';
  }
  return `
    <div class="detail-section deal-edit-form">
      <div class="detail-title">Edit Deal</div>
      <div class="field full"><label>Deal name</label>
        <input type="text" data-pe="name" value="${escapeHtml(d.name)}"></div>
      <div class="field-row">
        <div class="field"><label>Asking price</label>
          <div class="input-wrap"><span class="pfx">$</span><input type="text" inputmode="numeric" class="has-pfx" data-pe="ask" value="${money(data.ask)}"></div></div>
        <div class="field"><label>ARV</label>
          <div class="input-wrap"><span class="pfx">$</span><input type="text" inputmode="numeric" class="has-pfx" data-pe="arv" value="${money(data.arv)}"></div></div>
      </div>
      <div class="field-row">
        <div class="field"><label>Repair costs</label>
          <div class="input-wrap"><span class="pfx">$</span><input type="text" inputmode="numeric" class="has-pfx" data-pe="rep"
            data-rep-owned="${owned}" data-rep-legacy="${isLegacy && owned !== 'estimator' ? '1' : ''}"
            oninput="this.dataset.repOwned='manual';this.dataset.repLegacy='';dealEditRepTouched(${d.id})" value="${money(data.rep)}"></div>
          <div class="field-hint" data-pe="rephint">${repHintHTML(d.id, owned)}</div>
        </div>
        <div class="field"><label>Hold (months)</label>
          <div class="input-wrap"><input type="number" data-pe="hold" value="${data.hold ?? 5}"><span class="sfx">mo</span></div></div>
      </div>
      <div class="field-row">
        <div class="field"><label>Buying costs %</label>
          <div class="input-wrap"><input type="number" step="any" class="has-sfx" data-pe="cc1" oninput="if (event.isTrusted) this.dataset.zeroTyped='1'" value="${data.cc1 ?? 2}"><span class="sfx">%</span></div></div>
        <div class="field"><label>Selling costs %</label>
          <div class="input-wrap"><input type="number" step="any" class="has-sfx" data-pe="cc2" oninput="if (event.isTrusted) this.dataset.zeroTyped='1'" value="${data.cc2 ?? 5}"><span class="sfx">%</span></div></div>
      </div>
      <div class="field-row">
        <div class="field"><label>Carrying cost / mo</label>
          <div class="input-wrap"><span class="pfx">$</span><input type="text" inputmode="numeric" class="has-pfx" data-pe="carry" oninput="if (event.isTrusted) this.dataset.zeroTyped='1'" value="${money(data.carry)}"></div></div>
        <div class="field"><label>Min profit target</label>
          <div class="input-wrap"><span class="pfx">$</span><input type="text" inputmode="numeric" class="has-pfx" data-pe="target" value="${money(data.target)}"></div></div>
      </div>
      ${peFinanceHTML(data, money)}
      <div class="field-row">
        <div class="field"><label>Square footage</label>
          <div class="input-wrap"><input type="text" inputmode="numeric" data-pe="sqft" value="${data.sqft ? (+data.sqft).toLocaleString() : ''}"></div></div>
      </div>
      <div class="field-row">
        <div class="field"><label>Interest rate %</label>
          <div class="input-wrap"><input type="number" step="any" class="has-sfx" data-pe="rate" oninput="if (event.isTrusted) this.dataset.zeroTyped='1'" value="${ratePct}"><span class="sfx">%</span></div></div>
        <div class="field"><label>Points %</label>
          <div class="input-wrap"><input type="number" step="any" class="has-sfx" data-pe="points" oninput="if (event.isTrusted) this.dataset.zeroTyped='1'" value="${pointsPct}"><span class="sfx">%</span></div></div>
      </div>
      <div class="toggle-row deal-edit-toggle">
        <div><div class="toggle-label">Self-Renovating</div>
        <div class="toggle-sub">Only if you perform the renovation labor yourself</div></div>
        <label class="toggle"><input type="checkbox" data-pe="self" onchange="dealEditSelfToggled(${d.id})" ${data.self ? 'checked' : ''}><div class="toggle-track"></div></label>
      </div>
      <div class="field full"><label>Underwritten in <span>(market/region)</span></label>
        <select data-pe="market" onchange="dealEditMarketChanged(${d.id})">
          <option value="">— No region —</option>
          ${buildMarketOptions(d.market)}
        </select>
        ${!d.market ? (data.dealMarket && data.dealMarket.id ? `<div class="field-hint">Saved with ${escapeHtml(savedBenchmarkLabel(d))}.</div>` : `<div class="field-hint">This deal was saved before regions were recorded — pick the market it was underwritten against. The deal keeps it even if your active market changes later.</div>`) : ''}
      </div>
      <div class="field full"><label>Notes <span>(optional)</span></label>
        <textarea data-pe="notes">${escapeHtml(d.notes || '')}</textarea></div>
      <div class="detail-actions deal-edit-actions">
        <button class="btn-action" onclick="event.stopPropagation();cancelDealEdit(${d.id})">Cancel</button>
        <button class="btn-action primary" onclick="event.stopPropagation();saveDealEdits(${d.id})">Save Changes</button>
      </div>
      <div class="redeem-msg" data-pe="msg"></div>
    </div>
  `;
}

// Defect-1 corrective: the self toggle inside the editor. THE OWNERSHIP LAW:
//   estimator-owned  → swap to the OTHER governed midpoint from the deal's
//                      frozen underwriting snapshot (numbers the real estimator
//                      produced — no recomputation, no band drift);
//   user-owned       → the dollar amount is the user's; never touch it
//                      (downstream math still reacts to `self` at Save, e.g.
//                      the 75%/70% max-offer rule — that is the engine's law);
//   legacy/unknown   → no snapshot exists; never mutate anything.
// ─── Repair-budget ownership (FINAL RULING) ──────────────────────────────────
// Two user-facing states, no internal jargon:
//   DEALFIT ESTIMATE  — the budget is DealFit-controlled: Self-Renovating and
//                       region changes update it LIVE through the one governed
//                       estimator (current sqft + explicitly selected market via
//                       the canonical resolver). No Save needed to see it move.
//   MANUAL            — the instant the user types a number it is theirs:
//                       toggles and region changes never overwrite it. The
//                       "Use DealFit estimate" action is the explicit way back.
// Legacy deals (no persisted ownership) recover DealFit control ONLY when the
// saved value EXACTLY equals the governed current estimate for the deal's own
// context (sqft + explicitly saved/selected market + self state) — never
// approximate, never from the deal name.

// The estimate for the CURRENT editor context (form values first, saved deal
// as fallback). Null when square footage is missing.
function editorFreshEstimate(card, deal) {
  const sqft = peNum(card, 'sqft', deal?.data?.sqft ?? 0) || 0;
  if (!sqft) return null;
  const mktEl = peField(card, 'market');
  const marketId = mktEl ? (mktEl.value || null) : (deal?.market ?? null);
  return repairEstimateSnapshotFor(sqft, marketId ? getFlipMarket(marketId) : null);
}

// Plain-English state line under the Repair Costs field (ruled copy).
function repHintHTML(dealId, owned) {
  return owned === 'estimator'
    ? 'DealFit estimate — updates with renovation mode'
    : `Manual repair budget · <a href="#" class="rep-action" onclick="dealEditUseEstimate(${dealId});return false;">Use DealFit estimate</a>`;
}
function setRepHint(card, dealId, owned) {
  const hint = peField(card, 'rephint');
  if (hint) hint.innerHTML = repHintHTML(dealId, owned);
}

export function dealEditSelfToggled(id) {
  const deal = getDeals().find(d => d.id === id);
  const card = document.querySelector('.deal-card[data-id="' + id + '"]');
  const repEl = peField(card, 'rep');
  if (!repEl || repEl.dataset.repOwned !== 'estimator') return;   // manual: protected
  const est = editorFreshEstimate(card, deal);
  if (!est) return;
  const mid = peField(card, 'self')?.checked ? est.selfMid : est.hiredMid;
  if (Number.isFinite(+mid)) repEl.value = (+mid).toLocaleString();
}

// Region change inside the editor: DealFit-controlled budgets follow the new
// region through the canonical resolver; manual budgets are untouched. A pure
// legacy value (no persisted ownership, user hasn't typed) may RECOVER DealFit
// control here — exact match only — the moment enough context exists.
export function dealEditMarketChanged(id) {
  const deal = getDeals().find(d => d.id === id);
  const card = document.querySelector('.deal-card[data-id="' + id + '"]');
  const repEl = peField(card, 'rep');
  if (!repEl) return;
  const est = editorFreshEstimate(card, deal);
  if (repEl.dataset.repOwned === 'estimator') {
    if (!est) return;
    const mid = peField(card, 'self')?.checked ? est.selfMid : est.hiredMid;
    if (Number.isFinite(+mid)) repEl.value = (+mid).toLocaleString();
    return;
  }
  if (repEl.dataset.repLegacy === '1' && est) {
    const current = parseComma(repEl.value) || 0;
    const mid = peField(card, 'self')?.checked ? est.selfMid : est.hiredMid;
    if (current === mid) {                                  // EXACT match only
      repEl.dataset.repOwned = 'estimator';
      setRepHint(card, id, 'estimator');
    }
  }
}

// Typing in the field makes the number the user's — refresh the state line.
export function dealEditRepTouched(id) {
  const card = document.querySelector('.deal-card[data-id="' + id + '"]');
  setRepHint(card, id, 'manual');
}

// "Use DealFit estimate" — the explicit hand-back. Computes the governed
// CURRENT estimate (form sqft + selected market + current self state), replaces
// the manual number, and restores live DealFit control immediately.
export function dealEditUseEstimate(id) {
  const deal = getDeals().find(d => d.id === id);
  const card = document.querySelector('.deal-card[data-id="' + id + '"]');
  const repEl = peField(card, 'rep');
  if (!repEl || !deal) return;
  const msgEl = peField(card, 'msg');
  const est = editorFreshEstimate(card, deal);
  if (!est) {
    if (msgEl) { msgEl.textContent = 'Enter square footage first — the estimator needs it.'; msgEl.className = 'redeem-msg err'; }
    return;
  }
  if (msgEl) { msgEl.textContent = ''; msgEl.className = 'redeem-msg'; }
  const mid = peField(card, 'self')?.checked ? est.selfMid : est.hiredMid;
  if (!Number.isFinite(+mid)) return;
  repEl.value = (+mid).toLocaleString();
  repEl.dataset.repOwned = 'estimator';
  repEl.dataset.repLegacy = '';
  setRepHint(card, id, 'estimator');
}

export function startDealEdit(id) {
  const deal = getDeals().find(d => d.id === id);
  if (!deal || deal.type !== 'flip') return;
  if (editingDealId !== null && editingDealId !== id) renderPipeline();  // close any other edit
  editingDealId = id;
  const card = document.querySelector('.deal-card[data-id="' + id + '"]');
  if (!card) return;
  const detail = card.querySelector('.deal-detail');
  if (!detail) return;
  detail.innerHTML = buildFlipEditForm(deal);
  card.classList.add('expanded');
}

// Cancel restores the prior saved values with ZERO mutation: nothing was
// written anywhere, so a full re-render from the untouched cache is the proof.
export function cancelDealEdit(id) {
  editingDealId = null;
  renderPipeline();
  const card = document.querySelector('.deal-card[data-id="' + id + '"]');
  if (card) card.classList.add('expanded');
}

// Save recalculates through the canonical engine, rebakes verdict/cls/stats,
// and persists via the SAME saveDeals coordinator every other mutation uses —
// busy lock, auth gate, await-then-commit, and whole-array semantics (which is
// what carries every other deal, canary included, forward intact).
export async function saveDealEdits(id) {
  const deals = getDeals();
  const deal  = deals.find(d => d.id === id);
  if (!deal || deal.type !== 'flip') return { status: 'not-found' };
  const card = document.querySelector('.deal-card[data-id="' + id + '"]');
  const msgEl = peField(card, 'msg');
  const say = (t) => { if (msgEl) { msgEl.textContent = t; msgEl.className = 'redeem-msg err'; } };

  const name = (peField(card, 'name')?.value || '').trim();
  if (!name) { say('Give this deal a name.'); return { status: 'refused-name' }; }

  const old = deal.data || {};
  const ask    = peNum(card, 'ask',    old.ask);
  const arv    = peNum(card, 'arv',    old.arv);
  const rep    = peNum(card, 'rep',    old.rep ?? 0);
  const hold   = peNum(card, 'hold',   old.hold ?? 5) || 5;
  const cc1W   = peNum(card, 'cc1',    old.cc1 ?? 2);      // whole numbers in the form
  const cc2W   = peNum(card, 'cc2',    old.cc2 ?? 5);
  // RF-P1 legacy-zero correction (Quinn / GPT, 2026-12-02): a zero is the investor's entry only when typed in this editor
  // or already listed in the record's optional `zeroEntered`; a stored zero without that provenance keeps 6dc029e's math.
  const oldEntered = Array.isArray(old.zeroEntered) ? old.zeroEntered : [];
  const zeroOwn = (k) => { const el = peField(card, k); return !!el && isExplicitZero(el.value) && (!!(el.dataset && el.dataset.zeroTyped) || oldEntered.includes(k)); };
  const carry  = zeroOwn('carry') ? 0 : peNum(card, 'carry',  old.carry ?? 900) || 900;   // RF-P1 (D2): an entered $0 is $0, as in the analyzer
  const target = peNum(card, 'target', old.target ?? 40000) || 40000;
  const sqft   = peNum(card, 'sqft',   old.sqft ?? 0) || 0;
  const rateW  = peNum(card, 'rate',   old.rate != null ? savedPct(old.rate) : 10);
  const pointsW= peNum(card, 'points', old.points != null ? savedPct(old.points) : 3);
  const loanEl = peField(card, 'loan');
  const finBox = card && card.querySelector ? card.querySelector('.pe-fin') : null;
  const pctMode = finBox ? finBox.dataset.peFinmode === 'pct' : pctConsistent(old);   // 2026-12-10: only the explicit switch changes the mode
  const levOf = (k, fallback) => { const el = peField(card, k); if (!el) return fallback; const t = String(el.value).trim(); return t === '' ? null : +t; };
  const levPurchase = pctMode ? levOf('levP', Number.isFinite(old.levPurchase) ? old.levPurchase : null) : null;
  const levRehab    = pctMode ? levOf('levR', Number.isFinite(old.levRehab) ? old.levRehab : null) : null;
  const loan   = pctMode ? 0 : (loanEl && loanEl.value.trim() !== '' ? (parseComma(loanEl.value) || 0) : 0);
  const self   = !!peField(card, 'self')?.checked;
  const notes  = (peField(card, 'notes')?.value || '').trim();

  if (!ask || !arv) { say('Asking price and ARV are required.'); return { status: 'invalid' }; }
  if (pctMode && levPurchase == null && levRehab == null) { say('Enter the loan percentages, or switch to a fixed dollar loan.'); return { status: 'invalid' }; }
  const vErr = validateInputs('flip', { ask, rep, loan, price: ask, cc1: cc1W, cc2: cc2W, rate: rateW, points: pointsW, ...(pctMode ? { levPurchase, levRehab } : {}) });
  if (vErr.errors.length) { say(vErr.errors[0].label + ' ' + vErr.errors[0].message); return { status: 'invalid' }; }

  // ONE canonical engine — identical calls to the analyzer's.
  const cc1 = cc1W / 100, cc2 = cc2W / 100, rate = pctBack(rateW, old.rate), points = pctBack(pointsW, old.points);
  const zeroEntered = Object.entries({ carry, cc1: cc1W, cc2: cc2W, rate: rateW, points: pointsW }).filter(([k, v]) => v === 0 && zeroOwn(k)).map(([k]) => k);
  // 2026-12-10 owner direction (supersedes C1's keep-only-if-unchanged rule): a percentage deal stays a percentage deal
  // through every edit — price, rehab, anything — and its loan, verdict and stress are computed WITH the percentages,
  // exactly as the analyzer and the live badge do. Only the explicit switch makes it a dollar loan.
  const keepPct = pctMode;
  const lev = keepPct ? { levPurchase, levRehab } : {};
  const eng = computeFlip({ ask, arv, rep, hold, cc1, cc2, carry, loan, rate, points, self, ...lev });
  const { stressedProfit, marginOfSafety } = computeFlipStress({
    ask, arv, rep, cc1, cc2, carry, hold, financed: eng.financed, loan: eng.loan, rate, points, target,
  });
  // Design wave: same derived negotiation guidance as the analyzer, so an
  // edited deal re-derives the SAME dynamic counter verdict — one law.
  const nego = flipNegotiationGuidance({ ask, arv, rep, hold, cc1, cc2, carry, loan, rate, points, self, target, ...lev });
  const { cls, verdict } = flipVerdict({
    profit: eng.profit, roi: eng.roi, target, maxOffer: eng.maxOffer, marginOfSafety, stressedProfit, self, ask, nego,
  });

  // Defect-1: persist repair ownership. 'estimator' ONLY when the field still
  // carries estimator ownership AND the dollar equals the snapshot's midpoint
  // for the chosen self state — anything else is the user's number now. A
  // snapshot adopted THIS session (legacy adoption, pre-push ruling) outranks
  // the stored one and is what gets persisted; otherwise the stored snapshot
  // rides forward as underwriting history.
  const repEl = peField(card, 'rep');
  const repSource = repEl?.dataset?.repOwned === 'estimator' ? 'estimator' : 'manual';
  const est = repSource === 'estimator' ? editorFreshEstimate(card, deal) : old.repEstimate;

  // Defect-2: the deal's market association comes from the EXPLICIT selector —
  // never from the active market, never from name/address text. A missing
  // selector (defensive) preserves the existing association unchanged.
  const mktEl = peField(card, 'market');
  const market = mktEl ? (mktEl.value || null) : (deal.market ?? null);

  const newData = {
    ...old,                       // preserves addr and any legacy extras untouched by the form
    type: 'flip', ask, arv, rep, hold,
    repSource,
    ...(est ? { repEstimate: est } : {}),   // an adopted snapshot persists; absent stays absent

    cc1: cc1W, cc2: cc2W,         // schema convention: whole numbers
    carry, target, sqft, self,
    loan: keepPct ? eng.loan : loan, rate, points,           // schema convention: fractions; a percentage deal stores the derived loan
    financed: eng.financed, finCost: eng.finCost, loanInt: eng.loanInt, loanFees: eng.loanFees,
    cashIn: eng.cashIn, ltc: eng.ltc,
    profit: eng.profit, roi: eng.roi, ltv: eng.ltvVal, ltvLabel: eng.ltvLabel, maxOffer: eng.maxOffer,
    buyCost: eng.buyCost, sellCost: eng.sellCost, holdCost: eng.holdCost, totalIn: eng.totalIn,
    marginOfSafety, stressedProfit, verdict, cls, hot: cls === 'hot',
  };
  if (zeroEntered.length) newData.zeroEntered = zeroEntered; else delete newData.zeroEntered;   // RF-P1: optional provenance, never left stale
  // Handoff 2026-12-24 F3: a figure changed in this editor is the investor's now, so its "assumed" tag goes; an untouched one keeps
  // its tag; a repair budget the estimator owns is a planning estimate.
  { const tags = keptInputSrc(old, newData); if (repSource === 'estimator') tags.rep = 'estimate'; else if (rep !== old.rep) delete tags.rep;
    if (Object.keys(tags).length) newData.inputSrc = tags; else delete newData.inputSrc; }
  // The mode the form was saved in: percentages (kept or chosen) or a dollar loan (kept or chosen).
  if (keepPct) { newData.loanMode = 'pct'; newData.levPurchase = levPurchase; newData.levRehab = levRehab; }
  else { delete newData.loanMode; delete newData.levPurchase; delete newData.levRehab; }
  const updatedDeal = {
    ...deal, name, notes,
    verdict, cls,
    market,
    marketLabel: market ? getMarketLabel(market) : null,
    data: newData,
    stats: buildDealStats('flip', newData),
    updatedAt: new Date().toISOString(),
    updated:   new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
  };

  const candidate = deals.map(x => x.id === id ? updatedDeal : x);
  const res = await saveDeals(candidate);
  if (res.ok) {
    editingDealId = null;
    window.showToast && window.showToast('Deal updated');
    renderPipeline();
    const c2 = document.querySelector('.deal-card[data-id="' + id + '"]');
    if (c2) c2.classList.add('expanded');
    return { status: 'saved' };
  }
  if (res.reason === 'busy') { say('Another pipeline update is in progress.'); return { status: 'refused-busy' }; }
  if (res.reason === 'auth') { say('Your session has expired — sign in again.'); return { status: 'save-failed', failureClass: 'auth' }; }
  if (res.reason === 'stale') {
    say(offlineNow(res) ? 'No connection — your changes were NOT saved. Try again once you’re back online.' : "Couldn't verify your saved pipeline with the server — nothing was changed. Retry in a moment.");
    reloadPipeline();
    return { status: 'save-failed', failureClass: 'stale' };
  }
  say(offlineNow(res) ? 'No connection — your changes were NOT saved. Try again once you’re back online.' : "Couldn't save changes — connection or server problem. Try again.");
  return { status: 'save-failed', failureClass: 'other' };
}

function buildFlipDetail(d, deal) {
  const rows = [
    ...((d.city || d.state) ? [{ l: 'Location', v: escapeHtml([d.city, d.state].filter(Boolean).join(', ')) }] : []),   // A1
    ...(d.ptype ? [{ l: 'Property type', v: escapeHtml(String(d.ptype)) }] : []),   // A4: only when the user supplied it
    ...(d.units > 0 ? [{ l: 'Units', v: String(Math.round(d.units)) }] : []),
    { l: 'Asking price',           v: d.ask  != null ? fmt(d.ask)  : '—' },
    { l: 'After Repair Value (ARV)', v: d.arv != null ? fmt(d.arv)  : '—' },
    { l: 'Repair budget',          v: d.rep  != null ? fmt(d.rep) + (d.self ? ' (self-perform)' : '') : '—' },
    { l: 'Hold period',            v: d.hold ? d.hold + ' months' : '—' },
    { l: 'Buying costs / Selling costs', v: (d.cc1 || '?') + '% / ' + (d.cc2 || '?') + '%' },
    { l: 'Carrying cost/mo',       v: d.carry != null ? fmt(d.carry) : '—' },
    { l: 'Square footage',         v: d.sqft  ? d.sqft.toLocaleString() + ' sqft' : '—' },
    // Finding 3 retention rule: the market this analysis was underwritten
    // against, stamped at save time — the active region moving later (or
    // syncing in from another device) never rewrites it. Legacy deals lack it.
    ...(savedBenchmarkLabel(deal) ? [{ l: 'Underwritten in', v: escapeHtml(savedBenchmarkLabel(deal)) }] : []),   // wave 2026-12-13: a deal on regional figures says so
  ];
  const metrics = [
    { l: 'Net profit',             v: d.profit   != null ? fmt(d.profit)   : '—',
      cls: d.profit != null ? flipProfitClass(d.profit, d.target) : null },
    // P2-2: same figure, same formula — named precisely on the expanded surface too.
    { l: 'Cash-on-Cash ROI',       v: d.roi      != null ? pct(d.roi)      : '—' },
    // Handoff 2026-12-24 F4 + F5: the same figure under the same name as the result and the shared page. The rule price never shows
    // below $0 (the result's own floor), and the ratio is named for what it divides: the loan, or the price when there is no loan.
    { l: (d.self ? '75' : '70') + '% rule price', v: d.maxOffer != null ? fmt(Math.max(0, d.maxOffer)) : '—' },
    { l: d.ltvLabel || (+d.loan > 0 ? 'Loan / ARV' : 'Price / ARV'), v: d.ltv != null ? pct(d.ltv) : '—' },
    // UX wave finding 7: this row ADDS selling costs to totalIn (which excludes
    // them), while the analyzer's cash row excludes them — the two looked
    // contradictory under generic names. Named by what it actually is; math unchanged.
    { l: 'Total project cost (incl. selling costs)', v: (d.totalIn != null && d.sellCost != null) ? fmt(d.totalIn + d.sellCost) : '—' },
  ];
  return `
    <div class="detail-section">
      <div class="detail-title">Property &amp; Inputs</div>
      ${rows.map(r => `<div class="detail-row"><span class="dl">${r.l}</span><span class="dv">${r.v}</span></div>`).join('')}
    </div>
    <div class="detail-section">
      <div class="detail-title">Key Numbers</div>
      ${metrics.map(r => `<div class="detail-row"><span class="dl">${r.l}</span><span class="dv${r.cls ? ' ' + r.cls : ''}">${r.v}</span></div>`).join('')}
    </div>
    ${deal && d.maxOffer > 0 ? `<button class="whatif-link" onclick="event.stopPropagation();showMaxOfferScenario(${deal.id})">Plan the counter & walk-away →</button>` : ''}
  `;
}

function buildRentalDetail(d) {
  const pend = unresolvedInsPresentation('rental', d) != null; // F-6: blank taxes+insurance pends
  const rows = [
    ...((d.city || d.state) ? [{ l: 'Location', v: escapeHtml([d.city, d.state].filter(Boolean).join(', ')) }] : []),   // A1
    ...(d.ptype ? [{ l: 'Property type', v: escapeHtml(String(d.ptype)) }] : []),   // A4: only when the user supplied it
    ...(d.units > 0 ? [{ l: 'Units', v: String(Math.round(d.units)) }] : []),
    { l: 'Purchase price',         v: d.price   != null ? fmt(d.price)  : '—' },
    { l: 'Down payment',           v: d.down    ? d.down + '%'          : '—' },
    { l: 'Gross annual rent',      v: d.rent    != null ? fmt(d.rent)   : '—' },
    { l: 'Occupancy',              v: d.occ     != null ? d.occ + '%'   : '—' },
    { l: 'Platform fee (Airbnb/VRBO)', v: d.mgmt  != null ? d.mgmt + '%'  : '—' },
    { l: 'Property manager',       v: d.pm      != null ? d.pm + '%'    : '—' },
    { l: 'Taxes + insurance',      v: pend ? 'Pending' : (d.tax != null ? fmt(d.tax) : '—') },
    { l: 'Maintenance',            v: d.maint   != null ? fmt(d.maint)  : '—' },
    { l: 'Owner-paid utilities',   v: fmt(d.util || 0) + '/yr' },
    { l: 'HOA',                    v: d.hoa != null ? fmt(d.hoa) + '/mo' : '—' },   // Wave A · A2 (legacy records: —)
    { l: 'Furnishing (one-time)',  v: d.furnish != null ? fmt(d.furnish): '—' },
    ...(d.rehab > 0 ? [{ l: 'Repairs / make-ready', v: fmt(d.rehab) }] : []),   // 3.5.0: only on deals that carry them
  ];
  const metrics = [
    { l: 'NOI',                    v: pend ? 'Pending' : (d.noi      != null ? fmt(d.noi)      : '—') },
    { l: 'Cap rate',               v: pend ? 'Pending' : (d.capRate  != null ? pct(d.capRate)  : '—') },
    { l: 'Annual debt service',    v: d.debt     != null ? fmt(d.debt)     : '—' },
    { l: 'Annual cash flow',       v: pend ? 'Pending' : (d.cashflow != null ? fmt(d.cashflow) : '—') },
    { l: 'Cash-on-cash',           v: pend ? 'Pending' : (d.coc      != null ? pct(d.coc)      : '—') },
    { l: 'Total cash in',          v: d.downAmt  != null ? fmt(d.downAmt)  : '—' },
    ...(d.marginOfSafety != null && !pend ? [{ l: 'Stress test', v: d.stressedCashflow != null ? fmt(d.stressedCashflow) + '/yr if things go worse' : '—' }] : []),
  ];
  return `
    <div class="detail-section">
      <div class="detail-title">Property &amp; Inputs</div>
      ${rows.map(r => `<div class="detail-row"><span class="dl">${r.l}</span><span class="dv">${r.v}</span></div>`).join('')}
    </div>
    <div class="detail-section">
      <div class="detail-title">Key Numbers</div>
      ${metrics.map(r => `<div class="detail-row"><span class="dl">${r.l}</span><span class="dv${r.cls ? ' ' + r.cls : ''}">${r.v}</span></div>`).join('')}
    </div>
  `;
  // Parity sweep (2026-09-04): a flip-only "Plan the counter" line had been
  // pasted here referencing an undeclared `deal` — a ReferenceError for every
  // saved STR card that blanked the whole pipeline render. STR has no
  // governed guidance model, so the correct surface is none, not a dead button.
}

// ─── Wholesaler sharing (owner rulings 2026-12-21; wholesale.js holds the rules) ─────────────────────────────────────
// Second ruling, after the owner's phone check of 3.5.0: "a whole separate button that says share as a wholesaler. When
// sharing users should get a pop-up to share or hide the address. And include a field to enter a price for the buyer that
// will show the wholesaler estimated profits." So Share stays the ordinary share, and a Pro member's card has ONE more
// button, "Share as a wholesaler". It opens one sheet: hide or show the street address, the price for the buyer, the
// member's own contract price (private) and the profit between the two. A deal whose address is hidden says so on the
// card and keeps its one "Reveal the address" button (shown whatever the plan, so a hidden deal can always be revealed).
function wholesaleBlockHTML(d) {
  const pro = getActiveTier() === 'pro', hidden = isAddressHidden(d);
  if (!hidden && !pro) {
    return '';   // no upsell line: for an Investor member the plans sheet offers no way to change plan yet, so it was a dead end
  }
  const fee = wholesaleFee(d);
  const feeLine = fee
    ? `<div class="ws-fee${fee.fee < 0 ? ' neg' : ''}">Your profit (est.): <strong>${fmt(fee.fee)}</strong> · buyer’s price ${fmt(fee.buyer)} less your contract ${fmt(fee.contract)}${fee.repairs > 0 ? ' and repairs ' + fmt(fee.repairs) : ''}. Only you see this.</div>`
    : '';
  const open = pro
    ? `<button type="button" class="btn-action ws-open" onclick="event.stopPropagation();wsOpen(${d.id})">Share as a wholesaler</button>`
    : '';
  if (!hidden) return `<div class="ws-box" onclick="event.stopPropagation()">${feeLine}${open}</div>`;
  // 3.5.2 (owner phone check): ONE button. A Pro member shows the address from the sheet ("Show it"); the card's own Reveal
  // button is kept only for a member who is no longer on Pro, so a hidden deal can always be revealed.
  return `<div class="ws-box on" onclick="event.stopPropagation()">
      <div class="ws-title">Wholesale share</div>
      <div class="ws-line">Anyone with your link sees <strong>${escapeHtml(neutralDealName(d))}</strong> and the numbers. The address is hidden${pro ? '. To show it, tap Share as a wholesaler, then Show it.' : ' until you reveal it.'}</div>
      ${feeLine}
      ${pro ? open : `<button type="button" class="btn-action ws-reveal" onclick="wsReveal(${d.id}, this)">Reveal the address</button>`}
    </div>`;
}
async function wsSave(id, change, okMsg, opts) {
  const deals = getDeals(), cur = deals.find(x => x.id === id);
  if (!cur) return false;
  const res = await saveDeals(deals.map(x => x.id === id ? change(x) : x), opts);
  if (res.ok) { if (okMsg) window.showToast && window.showToast(okMsg); renderPipeline(); const c = document.querySelector('.deal-card[data-id="' + id + '"]'); if (c) c.classList.add('expanded'); return true; }
  window.showToast && window.showToast(res.reason === 'busy' ? 'Another pipeline update is in progress.' : "Couldn't save that change — nothing was changed. Try again.", 4200);
  return false;
}
// Two taps: revealing shows the address to everyone who already holds the link, and that cannot be taken back.
export function wsReveal(id, btn) {
  if (btn && btn.dataset.armed !== '1') {
    btn.dataset.armed = '1'; btn.textContent = 'Tap again: everyone with the link will see the address'; btn.classList.add('armed');
    // The second tap must follow soon: an armed button left on screen would reveal on a stray tap minutes later.
    setTimeout(() => { if (btn.dataset.armed === '1') { delete btn.dataset.armed; btn.textContent = 'Reveal the address'; btn.classList.remove('armed'); } }, 6000);
    return Promise.resolve(false);
  }
  return wsSave(id, (x) => applyWholesaleChoice(x, { hide: false, contract: x.priv && x.priv.contract }), 'Address is now shown on your shared link', { revealId: id });
}

// The sheet. Built here (not in index.html) and closed through the same lock-aware helpers as every other sheet.
const wsModal = { open: (i) => (window.openModal || ((x) => document.getElementById(x).classList.add('active')))(i),
                  close: (i) => (window.closeModal || ((x) => document.getElementById(x).classList.remove('active')))(i) };
const wsNum = (v) => { const n = parseComma(String(v == null ? '' : v)); return Number.isFinite(n) && n > 0 ? n : 0; };
const wsFmtIn = (n) => (n > 0 ? Math.round(n).toLocaleString('en-US') : '');
// A figure reads with its commas once its box is left. Self-contained on purpose: leaving a box must change nothing else on
// the sheet, because the tap that takes the focus away is usually the tap on the sheet's button (a rewritten button loses it).
const WS_TIDY = "var n=parseFloat(String(this.value).replace(/[^0-9.]/g,''));if(n>0)this.value=Math.round(n).toLocaleString('en-US')";
const wsSet = (el, prop, v) => { if (el && el[prop] !== v) el[prop] = v; };
function wsSheetEl() {
  let el = document.getElementById('modal-ws-share');
  if (el) return el;
  el = document.createElement('div');
  el.className = 'modal-backdrop'; el.id = 'modal-ws-share';
  el.innerHTML = '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-ws-share-title"><h3 id="modal-ws-share-title">Share as a wholesaler</h3><div id="ws-share-body"></div></div>';
  el.addEventListener('click', (e) => { if (e.target === el) wsClose(); });
  document.body.appendChild(el);
  return el;
}
export function wsSheetHTML(d, note) {
  // 3.5.2 (owner phone check, "should this autofill based on the deal?"): with no contract price on record the box starts at
  // the deal's own price, so the profit reads $0 until the price for the buyer is raised. It is only a starting figure: it is
  // not saved unless the member changes a price (wholesale.js sheetPending, `contractAuto`).
  const hide = sheetStartsHidden(d), price = buyerPrice(d), contract = d.priv && d.priv.contract > 0 ? d.priv.contract : price;
  const opt = (h, title, sub) => `<button type="button" role="radio" class="ws-opt${h === hide ? ' on' : ''}" aria-checked="${h === hide}" data-ws-hide="${h ? 1 : 0}" onclick="wsPick(this)"><strong>${title}</strong><span>${sub}</span></button>`;
  return `${note ? `<div class="ws-note" role="status">${escapeHtml(note)}</div>` : ''}
    <div class="ws-q" id="ws-q">Street address on your link</div>
    <div class="ws-choice" role="radiogroup" aria-labelledby="ws-q">
      ${opt(true, 'Hide it', 'Buyers see “' + escapeHtml(neutralDealName(d)) + '”')}
      ${opt(false, 'Show it', 'Buyers see the full address')}
    </div>
    <div class="ws-warn" id="ws-warn" role="note" style="display:none"></div>
    <div class="ws-row">
      <label for="ws-buyer">Price for your buyer</label>
      <input type="text" id="ws-buyer" inputmode="numeric" autocomplete="off" placeholder="e.g. 215,000" value="${wsFmtIn(price)}" oninput="wsRecalc()" onblur="${WS_TIDY}">
    </div>
    <div class="ws-hint" id="ws-hint"></div>
    <div class="ws-row">
      <label for="ws-contract">Your contract price <span>(private, never on the link)</span></label>
      <input type="text" id="ws-contract" inputmode="numeric" autocomplete="off" placeholder="e.g. 200,000" value="${wsFmtIn(contract)}" oninput="wsRecalc(true)" onblur="${WS_TIDY}">
    </div>
    ${repairsOf(d) > 0 ? `<label class="ws-check" for="ws-own-repairs"><input type="checkbox" id="ws-own-repairs"${ownsRepairs(d) ? ' checked' : ''} onchange="wsRecalc()"><span>I am paying for the repairs (${fmt(repairsOf(d))})</span></label>` : ''}
    <div class="ws-fee" id="ws-profit"></div>
    <div class="modal-actions">
      <button type="button" class="btn-cancel" onclick="wsClose()">Close</button>
      <button type="button" class="btn-confirm accent" id="ws-go" onclick="wsGo(${d.id})">Share link</button>
    </div>`;
}
let wsOpenId = null;
export function wsOpen(id, note, keepBuyer) {
  if (getActiveTier() !== 'pro') { window.openUpgrade && window.openUpgrade('general'); return false; }
  const d = getDeals().find(x => x.id === id);
  if (!d) return false;
  wsSheetEl();
  wsOpenId = id;
  const body = document.getElementById('ws-share-body');
  body.innerHTML = wsSheetHTML(d, note);
  delete body.dataset.contractTyped;
  if (d.priv && d.priv.contract > 0) delete body.dataset.contractAuto; else body.dataset.contractAuto = '1';
  if (keepBuyer > 0) { const bEl = document.getElementById('ws-buyer'); if (bEl) bEl.value = wsFmtIn(keepBuyer); }   // a price still waiting to be re-run stays typed
  wsModal.open('modal-ws-share');
  wsRecalc();
  return true;
}
export function wsClose() { wsOpenId = null; if (document.getElementById('modal-ws-share')) wsModal.close('modal-ws-share'); }
export function wsPick(btn) {
  const group = btn && btn.parentNode; if (!group) return;
  for (const b of group.querySelectorAll('.ws-opt')) { const on = b === btn; b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); }
  wsRecalc();
}
function wsForm() {
  const on = document.querySelector('#ws-share-body .ws-opt.on'), body = document.getElementById('ws-share-body');
  return { hide: !on || on.dataset.wsHide === '1', buyer: wsNum((document.getElementById('ws-buyer') || {}).value), contract: wsNum((document.getElementById('ws-contract') || {}).value),
           contractAuto: !!(body && body.dataset.contractAuto && !body.dataset.contractTyped), ownRepairs: !!(document.getElementById('ws-own-repairs') || {}).checked };
}
// Live: the profit line, the plain-words note on what the button will do, and the button's own label.
export function wsRecalc(contractTyped) {
  const d = wsOpenId != null ? getDeals().find(x => x.id === wsOpenId) : null, body = document.getElementById('ws-share-body');
  if (!d || !body) return;
  if (contractTyped) body.dataset.contractTyped = '1';
  // The contract box starts at the deal's own price (wsSheetHTML). When the member marks the deal up for a buyer, that
  // starting figure is their contract price and is saved with the re-run, unless they typed one themselves.
  const f = wsForm(), p = sheetPending(d, f);
  const profit = document.getElementById('ws-profit'), hint = document.getElementById('ws-hint'), warn = document.getElementById('ws-warn'), go = document.getElementById('ws-go');
  if (profit) {
    wsSet(profit, 'className', 'ws-fee' + (p.profit != null && p.profit < 0 ? ' neg' : ''));
    const html = p.profit == null ? 'Enter your contract price to see your profit. It stays private.'
      : 'Your profit (est.): <strong>' + fmt(p.profit) + '</strong>' + (p.spread < 0 ? '. Your contract price is above the buyer’s price: check it.'
        : p.repairs > 0 ? ' · the buyer’s price less your contract price and ' + fmt(p.repairs) + ' of repairs. The link still shows the repairs as the buyer’s cost.'
        : p.profit === 0 ? '. Raise the price for your buyer to add your fee.' : ' · the buyer’s price less your contract price. Only you see this.');
    if (profit.dataset.html !== html) { profit.dataset.html = html; profit.innerHTML = html; }
  }
  wsSet(hint, 'textContent', p.rerun ? 'DealFit will run this deal again at ' + fmt(p.buyer) + ' so your buyer sees their own numbers. Only the price changes: taxes, insurance, costs and any dollar loan stay as you saved them.' : 'This is the price on the link. Your buyer’s numbers, repairs included, are run at this price.');
  if (warn) { wsSet(warn.style, 'display', p.reveal ? '' : 'none'); wsSet(warn, 'textContent', p.reveal ? 'Everyone who already has this link will see the address. That cannot be taken back.' : ''); }
  // A reveal is named on the button and is its own tap (it cannot be taken back); it is never folded into a re-run.
  if (go) { wsSet(go, 'disabled', false); wsSet(go, 'textContent', p.reveal ? 'Show the address' : (p.rerun ? 'Update the numbers' : (p.save ? 'Save' : 'Share link'))); }
}
// The one button: save what changed; run the deal again when the buyer's price changed; share when nothing is waiting.
// A share is always its own tap, so the phone's share sheet opens straight from that tap.
export async function wsGo(id) {
  const d = getDeals().find(x => x.id === id), go = document.getElementById('ws-go');
  if (!d) { wsClose(); return false; }
  if (getActiveTier() !== 'pro') { wsClose(); window.openUpgrade && window.openUpgrade('general'); return false; }
  const f = wsForm(), p = sheetPending(d, f);
  if (!p.rerun && !p.save) { wsClose(); return window.shareDeal ? window.shareDeal(id) : false; }
  if (go) { go.disabled = true; go.textContent = 'Saving…'; }
  if (p.save) {
    const ok = await wsSave(id, (x) => applyWholesaleChoice(x, { hide: f.hide, contract: p.contract, ownRepairs: p.ownRepairs }), '', p.reveal ? { revealId: id } : undefined);
    if (!ok) { if (wsOpenId === id) wsRecalc(); return false; }
  }
  if (wsOpenId !== id) return false;   // the sheet was closed, or another deal's was opened, while the save was on its way: stop here
  // The note states what is now on record (a save from an out-of-date copy keeps a deal hidden: storage.js), never the wish.
  if (!p.rerun || p.reveal) { const now = getDeals().find(x => x.id === id); wsOpen(id, now && isAddressHidden(now) ? 'Saved. The street address is hidden on your link.' : 'Saved. The street address is shown on your link.', p.rerun ? p.buyer : 0); return true; }
  wsClose();
  const r = window.wsRerunDeal ? await window.wsRerunDeal(id, p.buyer) : { ok: false };
  if (r && r.ok) {
    const now = getDeals().find(x => x.id === id), c = document.querySelector('.deal-card[data-id="' + id + '"]');
    if (c) c.classList.add('expanded');
    wsOpen(id, 'Numbers updated at ' + fmt(p.buyer) + (now && now.verdict ? '. Result: ' + now.verdict + '.' : '.') + ' This is what your buyer will see.');
    return true;
  }
  // One message, and only where none was given: a refused save has already said why (main.js saveDeal).
  if (r && r.why === 'inputs') window.showToast && window.showToast('Check the marked fields, tap Analyze, then Update Saved Deal. Then share it from your Pipeline.', 6000);
  else if (r && r.why === 'review') window.showToast && window.showToast('You are part-way through reviewing another deal. Update or cancel it first, then try again.', 6000);
  return false;
}
