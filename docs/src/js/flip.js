// ─── Fix & Flip analyzer ──────────────────────────────────────────────────────

import { fmt, pct, cClass, buildMetrics, buildRows, parseComma, renderInputIssues, inputIsIncomplete, isMalformedCurrency } from './format.js';
import { FLIP_MARKETS, ALL_MARKETS, LTR_MARKETS } from './markets.js';
import { holdingEstimate, HOLD_ITEM_LABELS } from './propertyTax.js';
import { suggestMarket } from './dealMarket.js';
import { RF_TAX_FALLBACK_PCT } from './rapidFire.js';
import { updateRepairRangesForMarket, repairEstimateSnapshot, clearRepairNote } from './repair.js';
import { maybeShowFundingButton } from './clearpath.js';
import { showBottomLine } from './bottomLine.js';
import { cleanInputSrc } from './dealStats.js';   // handoff 2026-12-24 F3: which inputs were assumed travels with the saved deal
import { flipGuideTargetLed, flipGuideOwnFigure } from './finance.js';   // review round 14: the suggested range says when the investor's own target set it
import { computeFlip, computeFlipStress, flipVerdict, mosLabel, validateInputs, flipProfitClass,
         flipNegotiationGuidance, flipDecisionFigures, flipNegoSentence } from './finance.js';

// ─── Regional fallback defaults (Task 3) ──────────────────────────────────────
const FLIP_REGIONAL_DEFAULTS = {
  'Southeast':    { medianArv: 310000, arvRuleLow: 0.65, arvRuleHigh: 0.69, repairLow: 38, repairHigh: 82,  holdPctLow: 0.0055, holdPctHigh: 0.0082 },
  'South Central':{ medianArv: 285000, arvRuleLow: 0.65, arvRuleHigh: 0.69, repairLow: 38, repairHigh: 82,  holdPctLow: 0.0060, holdPctHigh: 0.0090 },
  'Midwest':      { medianArv: 240000, arvRuleLow: 0.67, arvRuleHigh: 0.71, repairLow: 33, repairHigh: 75,  holdPctLow: 0.0055, holdPctHigh: 0.0080 },
  'Mountain West':{ medianArv: 380000, arvRuleLow: 0.64, arvRuleHigh: 0.68, repairLow: 40, repairHigh: 88,  holdPctLow: 0.0058, holdPctHigh: 0.0088 },
  'Pacific':      { medianArv: 550000, arvRuleLow: 0.61, arvRuleHigh: 0.65, repairLow: 52, repairHigh: 115, holdPctLow: 0.0058, holdPctHigh: 0.0090 },
  'Northeast':    { medianArv: 310000, arvRuleLow: 0.64, arvRuleHigh: 0.68, repairLow: 42, repairHigh: 90,  holdPctLow: 0.0060, holdPctHigh: 0.0090 },
};
const FLIP_NATIONAL_DEFAULT = FLIP_REGIONAL_DEFAULTS['Southeast'];

// Exported (pre-push ruling): the Pipeline editor's legacy estimator adoption
// resolves a deal's saved market through THIS one canonical resolver — exact
// flip data, else regional fallback, else Southeast — never a second copy.
export function getFlipMarket(slug) {
  if (FLIP_MARKETS[slug]) return FLIP_MARKETS[slug];
  const entry  = ALL_MARKETS.find(m => m.id === slug);
  const region = entry?.region || 'Southeast';
  return FLIP_REGIONAL_DEFAULTS[region] || FLIP_NATIONAL_DEFAULT;
}

// Derive monthly carry cost from market data
function flipCarry(m) {
  const r50 = v => Math.round(v / 50) * 50;
  const low  = r50(Math.max(900,  m.medianArv * (m.holdPctLow  || 0.006)));
  const high = r50(Math.max(1500, m.medianArv * (m.holdPctHigh || 0.009)));
  return Math.round((low + high) / 2 / 50) * 50;
}
// RF-P2 (Dan, 2026-12-01): the holding cost this analyzer starts from for a market (the resolver above,
// regional fallback included, and this formula), exported once so Rapid Fire shows the same figure. It is
// never a second copy of the formula; setFlipPreset is unchanged.
export function flipCarryForMarket(slug) { return flipCarry(getFlipMarket(slug)); }
// Owner direction 2026-12-10: the holding cost no longer comes from the MARKET's median value (flipCarry above stays only
// as the formula older releases used). It is this property's own non-loan costs: investment-property tax on the price
// (propertyTax.js — the property's jurisdiction, never the market's state) + insurance + utilities + upkeep.
// The market only supplies a fallback tax rate when the property's own jurisdiction has no DealFit data.
export function flipHoldMarket(slug) {
  if (!slug) return null;
  const entry = ALL_MARKETS.find(x => x.id === slug);
  const name = String((entry && entry.name) || (FLIP_MARKETS[slug] && FLIP_MARKETS[slug].name) || '').trim();
  return name ? { name, taxRate: LTR_MARKETS[slug] ? LTR_MARKETS[slug].taxRate : null } : null;
}
export function flipHoldingFor({ slug = null, price = 0, city = '', state = '', regionalOnly = false, units } = {}) {
  const mk = flipHoldMarket(slug);
  return holdingEstimate({ state, city, value: price, market: mk && regionalOnly ? { ...mk, taxRate: null } : mk, fallbackPct: RF_TAX_FALLBACK_PCT, units });   // C2 §4A L2: a locked market's own rate is not used
}
// The four itemized inputs. Each holds DealFit's estimate until the investor types in it; the total in Monthly hold
// cost is their sum while the investor has not typed a total of their own.
export const HOLD_ITEM_IDS = Object.freeze({ tax: 'f-h-tax', ins: 'f-h-ins', util: 'f-h-util', misc: 'f-h-misc' });
let _holdEst = null;
export function getFlipHoldEstimate() { return _holdEst; }
// While a saved deal is under review its holding cost is the deal's own — even a legacy record with no holding cost keeps
// the fallback it always had. DealFit never re-estimates a saved deal; the estimate is shown for reference only.
let _holdFrozen = false;
export function setFlipHoldingFrozen(v) { _holdFrozen = !!v; }
// True while Monthly hold cost still shows the estimate DealFit wrote (so focusing it selects it — a tap never appends).
export function flipCarryIsEstimate() {
  const el = document.getElementById('f-carry');
  return !!el && !(el.dataset && (el.dataset.holdTyped || el.dataset.reviewPrefill)) && _presetText['f-carry'] != null && String(el.value).trim() === _presetText['f-carry'];
}
function holdItemsNow(est) {
  const out = {};
  for (const [k, id] of Object.entries(HOLD_ITEM_IDS)) {
    const el = document.getElementById(id);
    const typed = !!(el && el.dataset && el.dataset.userEdited);   // the investor's item, even cleared (blank = $0), is never rewritten
    out[k] = typed ? (parseComma(el.value) || 0) : (est.items[k] == null ? 0 : est.items[k]);
    if (el && !typed) el.value = est.items[k] == null ? '' : Number(est.items[k]).toLocaleString('en-US');
  }
  return out;
}
// Recompute the estimate from the price, city, state and market on screen; write the total into Monthly hold cost unless
// the investor typed a total (or a reviewed saved deal's figure is in place); show what it is made of.
export function refreshFlipHolding() {
  const carryEl = document.getElementById('f-carry');
  if (!carryEl) return null;
  const v = (id) => (document.getElementById(id)?.value || '').trim();
  const est = flipHoldingFor({ slug: _presetMarket ? _presetMarket.slug : null, price: parseComma(v('f-ask')) || 0, city: v('f-city'), state: v('f-state'), regionalOnly: !!(_dealMarket && _dealMarket.regionalOnly), units: parseInt(v('f-units'), 10) || undefined });   // DF-TAX-PLANNING: units unknown = 1–2
  est.basis = parseComma(v('f-ask')) || 0;
  _holdEst = est;
  const items = holdItemsNow(est);
  const total = items.tax + items.ins + items.util + items.misc;
  // Written only into a field that is blank or still holds the estimate DealFit wrote last: a figure anyone else put there
  // (the investor, a reviewed saved deal, Rapid Fire's carried entry) is never replaced.
  const cur = String(carryEl.value).trim();
  // Owned = a total the investor typed (holdTyped: a trusted keystroke, main.js), a reviewed saved deal's figure, Rapid Fire's
  // carried entry, or any value DealFit did not write. A generic "user edited" scan of the field is not ownership.
  const d = carryEl.dataset || {};
  const owned = _holdFrozen || !!d.holdTyped || !!d.reviewPrefill || !!d.rfCarried || !(cur === '' || cur === _presetText['f-carry']);
  if (!owned) {
    carryEl.value = total.toLocaleString('en-US');
    _presetText['f-carry'] = carryEl.value;
  }
  renderHoldingBreakdown(est, items, total, owned);
  return est;
}
// The itemized holding cost the result used, saved with the deal only while Monthly hold cost IS that sum.
function holdItemsSaved(carry) {
  if (!_holdEst) return {};
  const el = document.getElementById('f-carry');
  if (!el || el.dataset.userEdited) return {};
  const items = {};
  for (const [k, id] of Object.entries(HOLD_ITEM_IDS)) { const x = document.getElementById(id); items[k] = x ? (parseComma(x.value) || 0) : 0; }
  if (items.tax + items.ins + items.util + items.misc !== Math.round(carry)) return {};
  const t = _holdEst.tax;
  return { carryItems: { ...items, taxSource: t ? t.method : 'none', ...(t && t.place ? { taxPlace: t.place } : {}) } };
}
// FF-10 (owner audit 2026-12-21): with no city or state entered, the note asks for them rather than saying DealFit has no data.
function noPlaceEntered() { const g = id => String((document.getElementById(id) || {}).value || '').trim(); return !g('f-city') && !g('f-state'); }
function carryEl0Saved() { const el = document.getElementById('f-carry'); return !!(el && el.dataset && el.dataset.reviewPrefill); }
function renderHoldingBreakdown(est, items, total, owned) {
  const box = document.getElementById('f-carry-est');
  if (!box) return;
  const t = est.tax;
  const typedItem = Object.values(HOLD_ITEM_IDS).some(id => { const el = document.getElementById(id); return el && el.dataset && el.dataset.userEdited; });
  // Owner UX item 4 (2026-12-10): the items and their total lead; how DealFit estimated them is one tap away.
  // DF-UX UX-14: a reviewed saved deal says which figures are the deal's own and which are today's estimate (never used).
  const saved = owned && (carryEl0Saved() || _holdFrozen);
  const savedItems = saved && Object.values(HOLD_ITEM_IDS).every(id => { const el = document.getElementById(id); return el && el.dataset && el.dataset.reviewPrefill; });
  const carryNow = parseComma((document.getElementById('f-carry') || {}).value) || 0;
  const status = saved
    ? (savedItems ? 'Saved with this deal — these figures are used. DealFit does not re-estimate a saved deal.'
       : 'This deal’s saved total, ' + fmt(carryNow) + '/mo, is used. The lines below are today’s estimate for reference only — they are not this deal’s figures.')
    : owned ? 'Your total is used; DealFit’s estimate is below for reference.'
    : typedItem ? 'Your itemized figures (estimates where you have not entered one).' : 'Planning estimate for this property — tap “Edit individual monthly expenses” to change any line.';
  const rows = Object.keys(HOLD_ITEM_IDS).map(k => '<div class="hold-row"><span>' + escapeText(HOLD_ITEM_LABELS[k]) + '</span><b>' + fmt(items[k]) + '/mo</b></div>').join('')
    + '<div class="hold-row hold-total"><span>' + (saved && !savedItems ? 'Today’s estimate (not used)' : owned ? 'DealFit’s estimate (not used — your total is)' : 'Total (excludes loan interest and points)') + '</span><b>' + fmt(total) + '/mo</b></div>'   // FF-06: with the investor's own total in force, this line is named as DealFit's estimate
    + (savedItems && est.items ? '<div class="hold-row hold-today"><span>Today’s estimate for this property (not used)</span><b>' + fmt(Object.values(est.items).reduce((a, x) => a + (x || 0), 0)) + '/mo</b></div>' : '')
    + (t && t.brief ? '<div class="hold-taxline">' + escapeText((saved ? 'Today’s property tax basis: ' : 'Property tax: ') + t.brief) + '</div>' : '');   // DF-UX UX-06: jurisdiction, rate, source and year in one line
  const basis = t && est.basis > 0 ? 'Taxes are on the ' + fmt(est.basis) + ' purchase price — a purchase is reassessed, so the seller’s bill does not carry over. ' : '';   // C2 §4A L1
  const detail = (t ? basis + t.text + ' ' : '') + 'Insurance, utilities and upkeep are DealFit planning placeholders, not verified property expenses — replace them with your quotes.';
  const flag = t && t.flag ? '<div class="hold-flag hold-flag-line">' + escapeText(t.method === 'market' && t.flag === 'likely-understated' ? 'The tax line may be low for an investment property here.' : t.method === 'state-planning' ? 'The tax line uses the ' + t.planning.label + ' — a planning figure, not this property’s own bill.' : noPlaceEntered() ? 'Add the property’s city and state for a local tax estimate.' : 'DealFit has no local tax data for this place yet — the tax line is a placeholder.') + '</div>' : '';
  box.innerHTML = '<div class="hold-head">' + escapeText(status) + '</div><div class="hold-rows">' + rows + '</div>' + flag
    + '<button type="button" class="hold-src-toggle" aria-expanded="false" onclick="const s=this.nextElementSibling;s.hidden=!s.hidden;this.setAttribute(\'aria-expanded\',String(!s.hidden));this.textContent=s.hidden?\'How DealFit estimated these\':\'Hide\'">How DealFit estimated these</button>'
    + '<div class="hold-src" hidden>' + escapeText(detail) + '</div>';
  box.style.display = '';
}
// RF-P1 (Dan / GPT D2–D3, 2026-12-02): a valid explicit zero means zero for the five zero-valid inputs (holding cost,
// buying %, selling %, loan rate, points). Blank, malformed and non-zero text keep the `||` fallbacks exactly as before,
// and hold and the Min Profit Target are unchanged. A parser's fallback 0 ("", "abc", "0a") is never an explicit zero.
export const FLIP_ZERO_OK = Object.freeze(['f-carry', 'f-cc1', 'f-cc2', 'f-rate', 'f-points']);
export function isExplicitZero(v) { return /^[+-]?(?:0+(?:\.0*)?|\.0+)$/.test(String(v ?? '').replace(/[\s$,]/g, '')); }
// RF-P1 legacy-zero correction (Quinn / GPT, 2026-12-02) + 7j: a zero counts as ENTERED only with positive provenance —
// the field's `zeroEntered` mark, set by a real keystroke in that field (main.js), by a review of a record whose optional
// `zeroEntered` list names it, or by Rapid Fire carrying the investor's entered holding cost. Any other zero (a legacy
// saved zero, or a value a browser restored after reload / history) keeps 6dc029e's fallback. A fresh form clears it.
export const FLIP_ZERO_KEY = Object.freeze({ 'f-carry': 'carry', 'f-cc1': 'cc1', 'f-cc2': 'cc2', 'f-rate': 'rate', 'f-points': 'points' });
export function flipZeroEntered(id) { const el = document.getElementById(id); return !!el && isExplicitZero(el.value) && !!(el.dataset && el.dataset.zeroEntered); }
export function markFlipLegacyZeros(data) {
  const entered = data && Array.isArray(data.zeroEntered) ? data.zeroEntered : [];
  for (const id of FLIP_ZERO_OK) {
    const el = document.getElementById(id);
    if (!el || !el.dataset) continue;
    const key = FLIP_ZERO_KEY[id];
    if (data && data[key] != null && isExplicitZero(el.value) && entered.includes(key)) el.dataset.zeroEntered = '1';
    else delete el.dataset.zeroEntered;
  }
}
const zeroOr = (id, v) => (flipZeroEntered(id) ? 0 : v);

let lastFlipResult = null;
// DF-P1 quick read provenance. `_presetText` is the exact text the last market
// preset produced for the hold cost and Min Profit Target: a field is labelled a
// market estimate only while it still holds that text (review M2 — a sticky
// "a preset ran once" flag mislabelled the HTML defaults after the market went
// away). `_adoptedTarget` is the target text "Use DealFit midpoint" wrote; it
// is dropped whenever the analyzer resets or a saved deal is reviewed.
let _presetText = { 'f-carry': null, 'f-target': null };
// Underwriting audit 2026-12-10: the market the last preset came from ({ slug, name, state }), so a result can say when
// the property's address is in a different place from the market behind its holding cost and profit target.
let _presetMarket = null;
let _adoptedTarget = null;
// Handoff 2026-12-24 F3: the tags of the saved (or shared) deal now on the form. Read only for a field that still holds its
// review prefill, so a figure the investor retypes is theirs again. Set by reviewDeal, emptied when the review ends.
let _savedSrc = {};
export function setFlipSavedSources(m) { _savedSrc = cleanInputSrc(m); }

export function getLastFlipResult() { return lastFlipResult; }
// Saved-deal review: entering a review invalidates the last result so an
// "Update Saved Deal" without a fresh Analyze is refused (never a stale result).
export function clearLastFlipResult() { lastFlipResult = null; _adoptedTarget = null; }

// Per-deal market (owner direction 2026-12-10): the market chosen for THIS deal, or null (the selected region slot).
// { id, name, region, regionalOnly } from dealMarket.js dealMarketPlan; regionalOnly = the plan has no market-specific data
// for it, so the deal uses that market's REGIONAL figures — never another market's.
let _dealMarket = null;
export function setFlipDealMarket(plan) { _dealMarket = plan || null; }
export function getFlipDealMarket() { return _dealMarket; }

export function setFlipPreset(slug, el, { regionalOnly = false } = {}) {
  if (el) el.classList.add('active');
  const m      = regionalOnly ? (FLIP_REGIONAL_DEFAULTS[(ALL_MARKETS.find(x => x.id === slug) || {}).region] || FLIP_NATIONAL_DEFAULT) : getFlipMarket(slug);
  const target = Math.max(10000, Math.round((m.medianArv || 300000) * 0.09 / 1000) * 1000);
  _presetText = { 'f-carry': _presetText['f-carry'], 'f-target': target.toLocaleString() };   // the holding estimate's own record is refreshHolding's
  { const entry = ALL_MARKETS.find(x => x.id === slug); const nm = String((entry && entry.name) || m.name || '').replace(/\s*⚠.*$/, '').trim();
    _presetMarket = nm ? { slug, name: nm, state: (nm.match(/\b([A-Z]{2})$/) || [])[1] || null } : null; }

  // Saved-deal review / user-edited law (2026-09-05): a hold or carry the user
  // typed — or a reviewed saved deal prefilled — is never overwritten by the
  // market preset. Untouched fields keep following the market as before.
  const holdEl = document.getElementById('f-hold');
  if (holdEl && !holdEl.dataset.userEdited) holdEl.value = 5;
  refreshFlipHolding();   // owner direction 2026-12-10: this property's own costs, never the market median's

  // Task 3: only auto-update target if user hasn't manually edited it this session
  const targetEl = document.getElementById('f-target');
  if (targetEl && !targetEl.dataset.userEdited) {
    targetEl.value = target.toLocaleString();
  }

  // Task 2: update repair scope card ranges for this market
  updateRepairRangesForMarket(m);

  const e = document.getElementById('f-carry');
  if (e) e.dispatchEvent(new Event('input'));
  refreshFlipSummaries();
}

export function analyzeFlip() {
  try { refreshFlipHolding(); } catch { /* sliced test pages */ }   // 2026-12-10: the holding estimate follows the price / address on screen
  const addr   = document.getElementById('f-addr').value.trim();
  const ask    = parseComma(document.getElementById('f-ask').value);
  const arv    = parseComma(document.getElementById('f-arv').value);
  const rep    = parseComma(document.getElementById('f-rep').value);
  const hold   = +document.getElementById('f-hold').value || 5;
  const cc1    = zeroOr('f-cc1', +document.getElementById('f-cc1').value || 2) / 100;
  const cc2Raw = String(document.getElementById('f-cc2').value ?? '').trim();
  const cc2    = (cc2Raw === '' ? 6 : zeroOr('f-cc2', +cc2Raw || 5)) / 100;   // final review C: a blank field is the 6% planning default; a legacy saved 0 keeps its 5% fallback
  const carry  = zeroOr('f-carry', parseComma(document.getElementById('f-carry').value) || 900);
  const target = parseComma(document.getElementById('f-target').value) || 40000;
  const sqft   = +document.getElementById('sqft').value || 0;
  const self   = document.getElementById('self-reno').checked;
  // Wave A · A4: optional property facts (handoff only). Blank stays unknown — no
  // default is ever assumed, stored or serialized; the flip math ignores both.
  const ptypeEl = document.getElementById('f-ptype');
  const ptype   = ptypeEl && ptypeEl.value ? String(ptypeEl.value).trim() : null;
  const unitsEl = document.getElementById('f-units');
  const units   = unitsEl && unitsEl.value !== '' && unitsEl.value != null ? +unitsEl.value : null;
  if (!ask || !arv) { return; } // validation handled by wrapper in main.js

  // Financing model (opt-in, estimates only). Blank loan = all-cash view: numbers
  // are unchanged and the metric is honestly labeled "Price / ARV" (the old code
  // mislabeled price-to-ARV as LTV). Enter a loan and we model true LTV/LTC,
  // interest-only carry + points, and leveraged cash-on-cash ROI.
  const loanRaw = (document.getElementById('f-loan')?.value || '').trim();
  const rate    = zeroOr('f-rate', +document.getElementById('f-rate')?.value   || 10) / 100;
  const points  = zeroOr('f-points', +document.getElementById('f-points')?.value ||  3) / 100;
  // Audit 2026-12-10: "% of purchase / % of rehab" financing. Either box filled = percentage form; the loan is derived
  // from this price and rehab (and from every price the negotiation plan tests). Both blank = the dollar loan as before.
  const levPEl = document.getElementById('f-lev-p'), levREl = document.getElementById('f-lev-r');
  const levPRaw = levPEl ? String(levPEl.value).trim() : '', levRRaw = levREl ? String(levREl.value).trim() : '';
  const pctMode = levPRaw !== '' || levRRaw !== '' || inputIsIncomplete(levPEl) || inputIsIncomplete(levREl);
  const levPurchase = pctMode ? (+levPRaw || 0) : null, levRehab = pctMode ? (+levRRaw || 0) : null;
  const loan     = pctMode ? (ask * levPurchase + rep * levRehab) / 100 : loanRaw === '' ? 0 : (parseComma(loanRaw) || 0);
  const financed = loan > 0;

  // B2: validate pre-compute — out-of-range inputs abort (no compute, no HOT, no funnel).
  // flip reads cc/rate/points as fractions, so multiply back to whole numbers for the check.
  // Numeric-input integrity: a half-typed number field blocks instead of a default.
  const incomplete = (id) => inputIsIncomplete(document.getElementById(id));
  const vErr = validateInputs('flip', {
    ask, rep, loan, price: ask,
    cc1: incomplete('f-cc1') ? NaN : cc1 * 100, cc2: incomplete('f-cc2') ? NaN : cc2 * 100,
    rate: incomplete('f-rate') ? NaN : rate * 100, points: incomplete('f-points') ? NaN : points * 100,
    hold: incomplete('f-hold') ? NaN : hold, holdTyped: (document.getElementById('f-hold')?.value ?? ''), sqft: incomplete('sqft') ? NaN : sqft, carry, arv, target,
    ...(pctMode ? { levPurchase: incomplete('f-lev-p') ? NaN : levPurchase, levRehab: incomplete('f-lev-r') ? NaN : levRehab } : {}),
    ...(units == null && !incomplete('f-units') ? {} : { units: incomplete('f-units') ? NaN : units }),   // A4: validated only when supplied
  });
  if (renderInputIssues('flip', vErr.errors, vErr.warnings)) {
    document.getElementById('flip-results').style.display = 'none';
    const fb = document.getElementById('flip-funding-btn'); if (fb) fb.innerHTML = '';
    return;
  }

  // UX wave: the base math is the canonical engine in finance.js — the same
  // function the stress test and the Pipeline editor run — so nothing here can
  // drift from a recomputed saved deal.
  const { buyCost, sellCost, holdCost, loanInt, loanFees, finCost,
          cashIn, totalIn, profit, roi, maxOffer, ltvVal, ltvLabel, ltc } =
    computeFlip({ ask, arv, rep, hold, cc1, cc2, carry, loan, rate, points, self });   // `loan` is already the percentage loan when percentages are entered
  const ratePct  = (rate * 100).toFixed(2).replace(/\.?0+$/, '');
  const pointsPct = (points * 100).toFixed(2).replace(/\.?0+$/, '');

  // Verdict & Risk Framework: HOT needs a dollar floor (≥ max($50K, target)), an
  // ROI bar (≥15%), AND to survive a stress test (ARV −5%, rehab +10%, +1 month).
  const { stressedProfit, marginOfSafety } = computeFlipStress({
    ask, arv, rep, cc1, cc2, carry, hold, financed, loan, rate, points, target,
  });
  // Design wave: derived negotiation guidance around the same canonical
  // engine — powers the dynamic counter verdict, the guidance block by the
  // Min Profit Target, and the what-if detail. Educational; never overrides
  // the user's own target.
  const nego = flipNegotiationGuidance({ ask, arv, rep, hold, cc1, cc2, carry, loan, rate, points, self, target, levPurchase, levRehab });
  const { cls, verdict, vsub } = flipVerdict({
    profit, roi, target, maxOffer, marginOfSafety, stressedProfit, self, ask, nego,
  });
  const mos = mosLabel(marginOfSafety);
  refreshFlipGuide(nego, target);
  const carryEl0 = document.getElementById('f-carry');
  // DF-UX UX-02: the negotiation prices at which the entered FIXED loan would exceed purchase plus repairs.
  const fixedLoanAt = financed && !pctMode && nego ? [['opening offer', nego.counter], ['walk-away price', nego.walkAway]].filter(([, P]) => P > 0 && loan > P + rep).map(([w, P]) => ({ w, P, loan, ltc: loan / (P + rep) * 100 })) : [];
  // 2026-12-25: the full-gut hold note. True only while the repair budget is still the estimator's full-gut figure and the hold period is
  // DealFit's starting value (a typed hold period, or a reviewed saved deal's, is the person's own).
  const fullGutStartHold = (() => { const r = document.getElementById('f-rep'), h = document.getElementById('f-hold');
    return !!(r && r.dataset.autoFilled === '1' && !r.dataset.userEdited && h && !h.dataset.userEdited && (repairEstimateSnapshot(sqft) || {}).tier === 'full'); })();
  renderFlipChecks(flipResultChecks({
    fullGutStartHold,
    warnings: vErr.warnings, financed, carrySource: _presetText['f-carry'] != null && carryEl0 && String(carryEl0.value).trim() === _presetText['f-carry'] && !carryEl0.dataset.userEdited ? 'estimate' : 'other',
    taxEstimate: _holdEst ? _holdEst.tax : null,
    fixedLoanAt,
    // Handoff 2026-12-24 F2 (review round 11): a deal with its own market is checked against THAT market. A reviewed deal restores its
    // market without re-reading the selected region's preset, so after a fresh load the note named the region (Charlotte) for a
    // Jacksonville deal. No input is written here.
    carry, market: _dealMarket && _dealMarket.name ? { slug: _dealMarket.id, name: _dealMarket.name, state: (String(_dealMarket.name).match(/\b([A-Z]{2})$/) || [])[1] || null } : _presetMarket,
    city: (document.getElementById('f-city')?.value || '').trim(), state: (document.getElementById('f-state')?.value || '').trim(),
  }));

  document.getElementById('flip-verdict').className = 'verdict ' + cls;
  document.getElementById('fvtag').textContent   = cls === 'hot' ? 'STRONG SIGNAL' : cls === 'warm' ? 'NEEDS REVIEW' : 'NOT A DEAL';
  document.getElementById('fvlabel').textContent = verdict;
  document.getElementById('fvsub').textContent   = vsub + (cls === 'hot' && marginOfSafety === 'tight' ? ' Strong signal, thin cushion.' : '')
    + (fixedLoanAt.length ? ' At the ' + fixedLoanAt.map(x => x.w).join(' and the ') + ' your fixed ' + fmt(loan) + ' loan would be more than the purchase plus repairs, so those price scenarios are hypothetical under this financing — this result at the asking price stands.' : '');   // DF-UX UX-02

  // Track D → design wave: the verdict is explorable — a NON-MUTATING
  // negotiation plan (counter, walk-away, both scenarios). Offered whenever the
  // guidance exists; the modal itself explains the no-workable-price case honestly.
  const whatifBtn = document.getElementById('fv-whatif');
  if (whatifBtn) {
    if (nego || maxOffer > 0) {   // 2026-12-25: the plan no longer depends on the rule of thumb leaving a price
      whatifBtn.style.display = '';
      whatifBtn.textContent = (nego && !nego.noWorkablePrice && nego.counter !== null && ask > nego.walkAway)
        ? 'Plan it: counter ' + fmt(nego.counter) + ' · walk above ' + fmt(nego.walkAway) + (fixedLoanAt.length ? ' (hypothetical with your fixed loan)' : '') + ' →'
        : 'Open your negotiation plan →';
    } else {
      whatifBtn.style.display = 'none';
    }
  }
  // DF-UX UX-07: the negotiation strategy in one sentence, right after the key numbers; the full plan opens from it.
  { const box = document.getElementById('flip-nego'), txt = document.getElementById('flip-nego-text');
    if (box && txt) {
      const s = !nego || nego.noWorkablePrice ? 'No purchase price meets your ' + fmt(target) + ' target under these assumptions — walk away unless the numbers truly change.'
        : ask <= nego.walkAway ? 'The asking price is already at or below your walk-away price (' + fmt(nego.walkAway) + ') — negotiate from the ask.' + (nego.walkAwayStressFails ? ' At that walk-away price the stress test would lose money (est.).' : '')   // re-check 13, note 2
        : flipNegoSentence(nego, target, self);
      txt.textContent = s + (fixedLoanAt.length ? ' Your fixed loan would exceed purchase plus repairs at those prices, so they are hypothetical under this financing.' : '');
      box.style.display = nego || maxOffer > 0 ? '' : 'none';
    } }

  document.getElementById('flip-metrics').innerHTML = buildMetrics([
    // Track C: profit signal scales with the user's own Min Profit Target —
    // display law only, verdict math untouched.
    { label: 'Projected profit', val: fmt(profit),   cls: flipProfitClass(profit, target), est: true },
    // DF-UX UX-07: projected profit, stressed profit and the investor's own target lead the results.
    { label: 'Stress-tested profit', val: fmt(stressedProfit), cls: stressedProfit < 0 ? 'bad' : stressedProfit < target ? 'warn' : 'good', est: true },
    // FF-05: the target on one line, "met" / "$X short" as a small line under it (it used to wrap onto three lines).
    { label: 'Your target', val: fmt(target), cls: 'neutral', sub: profit >= target ? 'Met' : fmt(target - profit) + ' short', subCls: profit >= target ? 'good' : 'bad' },
    { label: '<span class="pro-only">ROI</span><span class="beginner-only">Cash-on-Cash ROI</span>', val: pct(roi), cls: cClass(roi, 15, 10), est: true },
    { label: 'Margin of Safety', val: mos.label, cls: mos.cls },
    // Underwriting audit 2026-12-10: the rule-of-thumb figure is named as one, and the price that actually clears the
    // user's own target sits beside it — never a heuristic presented as the viable ceiling.
    { label: 'Max price for your target', val: nego && !nego.noWorkablePrice && nego.userCeiling != null ? fmt(nego.userCeiling) : 'None', cls: nego && !nego.noWorkablePrice && nego.userCeiling >= ask ? 'good' : 'bad', est: true },
    // 2026-12-25 (owner: "Yes, warning only"): the rule of thumb is a cross-check. A price above it gets one small amber line here.
    { label: (self ? '75' : '70') + '% rule price', val: fmt(Math.max(0, maxOffer)),  cls: 'neutral', est: true, ...(ask - maxOffer > 0.5 ? { sub: maxOffer > 0 ? 'Your price is above it' : 'Repairs alone exceed it', subCls: 'warn' } : {}) },
    { label: ltvLabel,     val: pct(ltvVal),    cls: financed ? cClass(75 - ltvVal, 15, 5) : 'neutral', est: true },
  ]);

  const decision = flipDecisionFigures({ totalIn, profit, cc2 });
  document.getElementById('flip-breakdown').innerHTML = buildRows([
    { l: 'Purchase price',                                    v: fmt(ask) },
    { l: 'Repair costs' + (self ? ' (self-perform)' : ''),   v: fmt(rep) },
    { l: 'Buying costs (' + Math.round(cc1 * 100) + '%)',    v: fmt(buyCost) },
    { l: 'Carrying costs (' + hold + ' mo, non-loan)',        v: fmt(holdCost) },
    ...(financed ? [
      { l: pctMode ? 'Loan (est.) — ' + levPurchase + '% of purchase + ' + levRehab + '% of rehab' : 'Loan (est.) — fixed amount', v: fmt(Math.round(loan)) },
      { l: 'Loan interest (est., ' + hold + ' mo @ ' + ratePct + '%)', v: fmt(loanInt) },
      { l: 'Points (est., ' + pointsPct + '%)',                 v: fmt(loanFees) },
    ] : []),
    { l: 'Selling costs (' + Math.round(cc2 * 100) + '%)',    v: fmt(sellCost) },
    ...(financed ? [{ l: 'LTC (loan ÷ cost)', v: (Math.round(ltc * 10) / 10) + '%' }] : []),
    // D-1 UX wave finding 7: this figure EXCLUDES selling costs (it is the cash
    // you are into the project before resale), while the Pipeline's total adds
    // selling costs back. The old labels ('Total cash (all-cash)' vs 'Total
    // all-in') read as a contradiction on the same deal; both are now named by
    // what they actually are. Formulas untouched.
    { l: financed ? 'Cash invested (before resale)' : 'Cash required before resale', v: fmt(cashIn) },
    // All cash: the total project cost IS the cash required and return on cost IS the ROI above, so they are not repeated.
    ...(financed ? [{ l: 'Total project cost (before selling)', v: fmt(decision.totalProjectCost) }] : []),
    { l: 'Break-even resale price (est.)', v: decision.breakEvenResale != null ? fmt(Math.round(decision.breakEvenResale)) : '—' },
    ...(financed ? [{ l: 'Return on total cost (est.)', v: decision.returnOnCost != null ? pct(decision.returnOnCost) : '—' }] : []),
    { l: 'Net profit', v: fmt(profit), tot: true, color: 'var(--' + ({ good: 'accent', warn: 'warn', bad: 'danger' })[flipProfitClass(profit, target)] + ')' },
    { l: 'Stress-test profit (ARV −5%, rehab +10%, +1mo)', v: fmt(stressedProfit), color: stressedProfit < 0 ? 'var(--danger)' : stressedProfit < target ? 'var(--warn)' : 'var(--accent)' },
    // Audit 2026-12-10: a positive stressed profit can still miss the investor's own target — say so in words.
    ...(stressedProfit >= 0 && stressedProfit < target ? [{ l: 'Under stress: still a profit, but under your target by', v: fmt(target - stressedProfit), color: 'var(--warn)' }] : []),   // FF-07: "survives a stress test" and "$X short" read as a contradiction; one plain line
  ]);

  // Pipeline-edit corrective (defect 1): serialize the repair PROVENANCE the
  // analyzer has always tracked in DOM state. 'estimator' iff the value on
  // screen is still the estimator's autofill (same law as select-on-focus).
  // The snapshot rides along whenever sqft allows one — for estimator-owned
  // deals it powers the editor's governed self↔hired swap; for manual deals it
  // powers an explicit "use estimator midpoint" without recomputation drift.
  const repFieldEl = document.getElementById('f-rep');
  const repOwnedByEstimator = !!(repFieldEl && repFieldEl.dataset.autoFilled === '1'
                                 && !repFieldEl.dataset.userEdited);

  const zeroEntered = FLIP_ZERO_OK.filter(flipZeroEntered).map(id => FLIP_ZERO_KEY[id]);   // RF-P1 legacy-zero correction: the zeros the investor entered
  lastFlipResult = {
    type: 'flip', addr, ask, arv, rep, hold,
    ptype, units,                 // A4: null when the user left them unknown (never SFR / 1)
    city: (document.getElementById('f-city')?.value || '').trim() || null,     // A1: structured, user-editable
    state: (document.getElementById('f-state')?.value || '').trim() || null,
    cc1: +document.getElementById('f-cc1').value,
    cc2: +document.getElementById('f-cc2').value,
    carry, target, sqft, self,
    ...(zeroEntered.length ? { zeroEntered } : {}),   // optional field-level provenance; absent when no zero was entered
    repSource: repOwnedByEstimator ? 'estimator' : 'manual',
    repEstimate: repairEstimateSnapshot(sqft),
    loan, rate, points, financed, finCost, loanInt, loanFees, cashIn, ltc,
    ...(pctMode ? { loanMode: 'pct', levPurchase, levRehab } : {}),
    ...(holdItemsSaved(carry)),
    ...(_dealMarket ? { dealMarket: { id: _dealMarket.id, regionalOnly: !!_dealMarket.regionalOnly } } : {}),   // 2026-12-10: optional; absent = the selected region (every older record)   // 2026-12-10: optional itemized holding cost; absent when the investor typed a total (and in every older record)   // audit 2026-12-10: optional; absent = the fixed dollar loan (every older record)
    profit, roi, ltv: ltvVal, ltvLabel, maxOffer, buyCost, sellCost, holdCost, totalIn,
    marginOfSafety, stressedProfit,
    verdict, cls,
    hot: cls === 'hot',
  };
  showBottomLine('flip', lastFlipResult);   // 3.5.4: loan, cash, monthly cost and what is left, in plain words

  // DF-P1: preliminary quick read — the exact values this run used, each with
  // its source. Display only; nothing here feeds the verdict or the record.
  const fieldRaw = (id) => { const x = document.getElementById(id); return x ? String(x.value ?? '') : ''; };
  const fieldDefault = (id) => { const x = document.getElementById(id); return x && x.defaultValue != null ? String(x.defaultValue) : ''; };
  const flag = (id, k) => { const x = document.getElementById(id); return !!(x && x.dataset && x.dataset[k]); };
  const FL_IDS = ['f-hold', 'f-cc1', 'f-cc2', 'f-carry', 'f-target', 'f-rate', 'f-points'];
  const flModel = flipFirstLookModel({
    used: { hold, cc1: cc1 * 100, cc2: cc2 * 100, carry, target, rate: rate * 100, points: points * 100, loan, rep, self, financed, levPurchase, levRehab },
    raw: Object.fromEntries(FL_IDS.map(id => [id, fieldRaw(id)])),
    defaults: Object.fromEntries(FL_IDS.map(id => [id, fieldDefault(id)])),
    userEdited: Object.fromEntries(FL_IDS.map(id => [id, flag(id, 'userEdited')])),
    // A saved-deal review prefill marks fields userEdited (to protect them from
    // presets) AND reviewPrefill; a real keystroke clears reviewPrefill.
    prefilled: Object.fromEntries(FL_IDS.concat(['f-loan', 'self-reno', 'f-lev-p', 'f-lev-r', 'f-rep']).map(id => [id, flag(id, 'reviewPrefill')])),
    savedSrc: _savedSrc,   // F3: a prefilled figure keeps the tag its saved deal carried
    legacyZero: Object.fromEntries(FL_IDS.map(id => [id, !flag(id, 'zeroEntered')])),   // RF-P1 / 7j: a zero without positive entry provenance
    // Rapid Fire carry-over: a loan made from its DEFAULT loan percent is a DealFit default, not the user's entry.
    assumedLoan: flag('f-loan', 'rfDefault'),
    presetText: _presetText,
    adoptedTarget: _adoptedTarget,
    repSource: lastFlipResult.repSource,
    cls,
    addr, state: lastFlipResult.state, ptype,
    shared: (() => { const b = document.getElementById('flip-review-banner'); return !!(b && b.dataset && b.dataset.shared); })(),   // 3.5.5
  });
  // F3: the record keeps which of its inputs were assumed (never the investor's own entries), so a review and the shared page can say so.
  { const tags = {}; for (const i of flModel.items) if (i.assumed) tags[i.key] = i.src;
    const kept = cleanInputSrc(tags); if (Object.keys(kept).length) lastFlipResult.inputSrc = kept; }
  renderFlipFirstLook(flModel);
  refreshFlipSummaries();

  const r = document.getElementById('flip-results');
  r.style.display = 'block';
  r.scrollIntoView({ behavior: 'smooth', block: 'start' });

  maybeShowFundingButton(lastFlipResult);
}

// ─── Underwriting audit 2026-12-10 · "Check these inputs" with every result ──
// Pure: the notes a result carries about inputs that may be making it misleading. Display only — the analysis has
// already run with exactly the numbers on screen; nothing here changes a number, a verdict or a saved deal.
export function flipResultChecks({ warnings = [], financed = false, carrySource = 'other', carry = 0, market = null, city = '', state = '', taxEstimate = null, fixedLoanAt = [], fullGutStartHold = false }) {
  const out = warnings.map(w => ({ field: w.field, text: w.label + ': ' + w.message }));
  // Validation of 2026-12-25 (GPT closeout relayed by the owner): the hold period starts at 5 months for every flip. When the repair
  // budget is DealFit's full-gut estimate and the person has not typed a hold period, one line says so. Nothing is changed or blocked.
  if (fullGutStartHold) out.push({ field: 'f-hold', text: 'Hold period: full-gut renovations may require additional time for permits, construction and resale. Adjust your holding period accordingly.' });
  if (market && market.name) {
    const st = String(state || '').trim().toUpperCase(), ct = String(city || '').trim();
    const nameLc = market.name.toLowerCase();
    const otherState = !!(st && market.state && st !== market.state);
    const otherCity = !otherState && !!ct && !nameLc.includes(ct.toLowerCase());
    const sug = ct && st ? suggestMarket({ city: ct, state: st, type: 'flip' }) : null;
    const nearest = !!(sug && market.slug && sug.id === market.slug);   // 2026-12-10: the property's own metro market is the right one
    if ((otherState || otherCity) && !nearest) out.push({ field: 'f-target', text: 'Market: the profit target and market benchmarks come from ' + market.name + ', but this property is in '
      + (ct ? ct + (st ? ', ' + st : '') : st) + '. Check them, or pick the market nearest the property. Property tax follows the property\u2019s own location.' });
  }
  // C1 §4A M2: a fixed dollar loan larger than the whole cost at the suggested prices is flagged on the result itself.
  if (fixedLoanAt.length) out.push({ field: 'f-loan', text: 'Loan: your fixed ' + fmt(fixedLoanAt[0].loan) + ' loan stays the same at every price, so at the ' + fixedLoanAt.map(x => x.w + ' (' + fmt(x.P) + ', ' + Math.round(x.ltc) + '% of cost)').join(' and the ')
    + ' it would exceed purchase plus repairs \u2014 not a realistic loan. Use "% of price / % of rehab" financing to see the deal re-figured at each price.' });
  if (carrySource === 'estimate' && taxEstimate && taxEstimate.flag) out.push({ field: 'f-carry', text: 'Monthly hold cost: the property-tax part is '
    + (taxEstimate.method === 'market' && taxEstimate.flag === 'likely-understated' ? 'likely LOW for an investment property' : taxEstimate.method === 'state-planning' ? 'a planning rate, not this property’s own bill' : 'a rough placeholder')
    + ' \u2014 ' + taxEstimate.text });
  return out;
}
function renderFlipChecks(list) {
  const box = document.getElementById('flip-checks');
  if (!box) return;
  if (!list.length) { box.style.display = 'none'; box.innerHTML = ''; return; }
  box.innerHTML = '<div class="fc-title">Check these inputs</div><ul>' + list.map(c => '<li>' + escapeText(c.text) + '</li>').join('') + '</ul>';
  box.style.display = '';
}

// ─── DF-P1 mobile quick read ─────────────────────────────────────────────────
// Pure: which inputs behind a flip result were the user's own, and which were
// assumed. `used` holds the values analyzeFlip actually computed with (whole
// percents); `raw` the field text. A blank or zero field that the analyzer's
// fallback replaced is reported as the DealFit default it became — never as
// the user's entry. Changes no number and no verdict.
const FL_SRC = { entry: 'Your entry', adopted: 'DealFit suggestion you adopted', saved: 'From your saved deal', market: 'Market estimate', default: 'DealFit default', estimate: 'Planning estimate' };
// Not counted as assumptions: the user's own entry or adopted choice, and a
// saved deal's value (its origin is unknown — the lead asks the user to confirm it).
const FL_NOT_ASSUMED = new Set(['entry', 'adopted', 'saved']);
export function flipFirstLookModel({ used, raw = {}, defaults = {}, userEdited = {}, prefilled = {}, legacyZero = {}, presetText = {}, adoptedTarget = null, assumedLoan = false, repSource, cls, addr, state, ptype, shared = false, savedSrc = {} }) {
  // 3.5.5: `shared` = the form was filled from a shared link, so a prefilled value is the SENDER's: "the shared deal".
  const savedDeal = shared ? 'the shared deal' : 'your saved deal';
  const pctTxt = (v) => (Math.round(v * 100) / 100) + '%';
  const FL_KEY = { 'f-target': 'target', 'f-hold': 'hold', 'f-carry': 'carry', 'f-cc1': 'cc1', 'f-cc2': 'cc2', 'f-rate': 'rate', 'f-points': 'points' };
  const carried = new Set();   // F3: inputs whose tag came with the saved deal
  const sourceOf = (id, { marketDriven = false } = {}) => {
    const r = String(raw[id] ?? '').trim();
    if (!(FLIP_ZERO_OK.includes(id) && isExplicitZero(r) && !legacyZero[id]) && (r === '' || !(parseComma(r) > 0))) return 'default';       // the analyzer's `||` fallback stood in (RF-P1: never for an entered zero; a legacy saved zero keeps the fallback)
    if (id === 'f-target' && adoptedTarget != null && r === String(adoptedTarget)) return 'adopted';
    if (prefilled[id]) { const t = savedSrc[FL_KEY[id]]; if (t) { carried.add(FL_KEY[id]); return t; } return 'saved'; }   // review prefill: never claimed as typed; F3: it keeps the tag it was saved with
    if (userEdited[id]) return 'entry';
    if (marketDriven && presetText[id] != null && r === String(presetText[id])) return 'market';
    return r === String(defaults[id] ?? '') ? 'default' : 'entry';
  };
  const items = [];
  const add = (key, label, value, src) => items.push({ key, label, value, src, source: src === 'saved' && shared ? 'From the shared deal' : carried.has(key) ? FL_SRC[src] + ', from ' + savedDeal : FL_SRC[src], assumed: !FL_NOT_ASSUMED.has(src) });
  if (repSource === 'estimator') add('rep', 'Repair budget', fmt(used.rep), 'estimate');
  else if (prefilled['f-rep'] && savedSrc.rep === 'estimate') { carried.add('rep'); add('rep', 'Repair budget', fmt(used.rep), 'estimate'); }   // F3: a saved estimator budget stays a planning estimate in review
  add('target', 'Min Profit Target', fmt(used.target), sourceOf('f-target', { marketDriven: true }));
  add('hold', 'Hold period', used.hold + ' mo', sourceOf('f-hold'));
  { const cs = sourceOf('f-carry', { marketDriven: true });   // 2026-12-10: the holding cost DealFit writes is this property's planning estimate
    add('carry', 'Monthly hold cost (excl. loan)', fmt(used.carry) + '/mo', cs === 'market' ? 'estimate' : cs); }
  add('cc1', 'Buying costs', pctTxt(used.cc1), sourceOf('f-cc1'));
  add('cc2', 'Selling costs', pctTxt(used.cc2), sourceOf('f-cc2'));
  // Independent review L2: a saved deal's loan and self-renovating toggle read
  // "From your saved deal", like every other prefilled value. L3 (law §5): every
  // loan figure carries "(est.)".
  if (used.financed) {
    add('loan', 'Loan amount', fmt(Math.round(used.loan)) + (used.levPurchase != null ? ' (' + used.levPurchase + '% of purchase + ' + used.levRehab + '% of rehab)' : '') + ' (est.)', used.levPurchase != null ? (prefilled['f-lev-p'] || prefilled['f-lev-r'] ? 'saved' : 'entry') : prefilled['f-loan'] ? (savedSrc.loan ? (carried.add('loan'), savedSrc.loan) : 'saved') : assumedLoan ? 'default' : 'entry');   // review r1 L4: a percentage loan is the percentages' source
    add('rate', 'Loan rate (interest-only)', pctTxt(used.rate) + ' (est.)', sourceOf('f-rate'));
    add('points', 'Points', pctTxt(used.points) + ' (est.)', sourceOf('f-points'));
  } else {
    add('fin', 'Financing', 'All cash — no loan cost', 'default');
  }
  if (used.self) add('self', 'Self-renovating labor', 'Yes — the rule price uses 75% of ARV', prefilled['self-reno'] ? 'saved' : 'entry');
  const assumed = items.filter(i => i.assumed).length;
  const saved = items.filter(i => i.src === 'saved').length;
  const entries = items.filter(i => i.src === 'entry' || i.src === 'adopted').length;
  const parts = [];
  if (cls === 'hot' && assumed > 0) parts.push('This strong signal relies partly on assumed inputs — confirm them before relying on it.');
  // Re-verification N2: with no assumption, the lead names where the listed
  // values came from — the user's entries, the saved deal, or both — and never
  // calls a saved-deal value the user's own entry.
  const noneAssumed = saved === 0 ? 'Every input listed below is your own entry.'
    : entries > 0 ? 'No input listed below is assumed: each is either your own entry or a value from ' + savedDeal + '.'
    : 'No input listed below is assumed: each comes from ' + savedDeal + '.';
  parts.push(assumed > 0
    ? 'Preliminary: built from your numbers plus ' + assumed + ' assumed input' + (assumed === 1 ? '' : 's') + ' (marked below). Replace any assumption with your own figure and analyze again.'
    : noneAssumed + ' The result is still an estimate — verify ARV with comps and repairs with bids.');
  if (saved > 0) parts.push(saved + ' value' + (saved === 1 ? ' comes' : 's come') + ' from ' + savedDeal + ' — confirm ' + (saved === 1 ? 'it still applies' : 'they still apply') + '.');
  if (cls === 'pass') parts.push('Nothing required is missing: this verdict reflects the economics of the numbers shown, not missing information.');
  const missing = [];
  if (!String(addr || '').trim()) missing.push('property address');
  if (!String(state || '').trim()) missing.push('state');
  if (!String(ptype || '').trim()) missing.push('property type');
  const missingText = missing.length
    ? 'Optional, not entered: ' + missing.join(', ') + '.' + (missing.includes('state') ? ' A city and state can adjust the tax estimate slightly.' : '') + ' You can add ' + (missing.length === 1 ? 'it' : 'them') + ' under Property details; ' + (missing.length === 1 ? 'it travels' : 'they travel')
      + ' with a saved deal and a funding hand-off.'
    : '';
  return { items, assumed, lead: parts.join(' '), missingText };
}

function renderFlipFirstLook(model) {
  const box = document.getElementById('flip-firstlook');
  if (!box) return;
  const lead = document.getElementById('fl-lead');
  if (lead) lead.textContent = model.lead;
  const list = document.getElementById('fl-list');
  if (list) list.innerHTML = model.items.map(i =>
    '<li><span class="fl-k">' + escapeText(i.label) + '<span class="fl-src' + (i.assumed ? ' assumed' : '') + '">' + escapeText(i.source) + '</span></span>' +
    '<span class="fl-v">' + escapeText(i.value) + '</span></li>').join('');
  const miss = document.getElementById('fl-missing');
  if (miss) miss.textContent = model.missingText;
  box.style.display = '';
}
function escapeText(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

// Pure: the one-line summary each collapsed section shows, from field text.
// Mirrors the analyzer's own fallbacks so a collapsed line never shows a value
// the analysis would not use.
export function flipSectionSummaries(v) {
  const num = (s, d, k) => { if (FLIP_ZERO_OK.includes('f-' + k) && !(v.legacyZero && v.legacyZero[k]) && isExplicitZero(s)) return 0; const n = parseComma(String(s ?? '')); return n > 0 ? n : d; };   // RF-P1: an entered zero shows as 0; a legacy saved zero shows the fallback the analyzer uses
  // Independent review L1: a half-typed number field (`validity.badInput`, e.g.
  // "5e") reads as '' in the DOM; the summary must say it needs a number, never
  // show the fallback Analyze would refuse to use.
  const bad = v.badInput || {};
  const sqft = bad.sqft ? 0 : num(v.sqft, 0);
  // A malformed dollar entry blocks Analyze, so the summary must not present
  // a parse of it ("12a" → $12) as a valid amount (browser check finding 1).
  const loanBad = isMalformedCurrency(String(v.loan ?? ''));
  const carryBad = isMalformedCurrency(String(v.carry ?? ''));
  const loan = loanBad || String(v.loan ?? '').trim() === '' ? 0 : (parseComma(v.loan) || 0);
  const street = String(v.addr || '').split(',')[0].trim();
  const st = String(v.state || '').trim().toUpperCase();
  const cityNm = String(v.city || '').trim();
  const part = (key, d, txt, badTxt) => bad[key] ? badTxt : txt(num(v[key], d, key));
  return {
    repair: (v.self ? 'Self-renovating labor' : 'Hired labor')
      + (bad.sqft ? ' · square footage needs a number'
        : sqft ? ' · ' + sqft.toLocaleString('en-US') + ' sf' + (v.tier ? ' · ' + v.tier + ' estimate' : '') : ''),
    fin: (v.levP != null && String(v.levP).trim() !== '') || (v.levR != null && String(v.levR).trim() !== '')
      ? 'Loan ' + (+v.levP || 0) + '% of purchase + ' + (+v.levR || 0) + '% of rehab · ' + part('rate', 10, n => n + '%', 'rate needs a number') + ' · ' + part('points', 3, n => n + ' pts', 'points need a number') + ' (est.)'
      : loanBad ? 'Loan amount needs a valid dollar amount'
      : loan > 0
      ? fmt(loan) + ' loan · ' + part('rate', 10, n => n + '%', 'rate needs a number') + ' · '
        + part('points', 3, n => n + ' pts', 'points need a number') + ' (est.)'
      : 'All-cash view — no loan cost modeled',
    costs: part('hold', 5, n => n + ' mo hold', 'hold needs a number') + ' · '
      + (carryBad ? 'monthly cost needs a valid amount' : fmt(num(v.carry, 900, 'carry')) + '/mo')
      + ' · ' + part('cc1', 2, n => 'buy ' + n + '%', 'buy % needs a number')
      + ' · ' + part('cc2', 5, n => 'sell ' + n + '%', 'sell % needs a number'),
    prop: street ? street + (cityNm ? ', ' + cityNm : '') + (st ? ', ' + st : '') : 'Address not entered',   // FF-04: street, city and state
  };
}

export function refreshFlipSummaries() {
  if (typeof document === 'undefined' || !document.getElementById) return;
  const val = (id) => { const x = document.getElementById(id); return x ? x.value : ''; };
  const badIn = (id) => inputIsIncomplete(document.getElementById(id));
  const s = flipSectionSummaries({
    badInput: { sqft: badIn('sqft'), rate: badIn('f-rate'), points: badIn('f-points'), hold: badIn('f-hold'), cc1: badIn('f-cc1'), cc2: badIn('f-cc2') },
    self: !!document.getElementById('self-reno')?.checked, sqft: val('sqft'),
    loan: val('f-loan'), rate: val('f-rate'), points: val('f-points'), levP: val('f-lev-p'), levR: val('f-lev-r'),
    hold: val('f-hold'), carry: val('f-carry'), cc1: val('f-cc1'), cc2: val('f-cc2'),
    legacyZero: Object.fromEntries(FLIP_ZERO_OK.map(id => [FLIP_ZERO_KEY[id], !document.getElementById(id)?.dataset?.zeroEntered])),   // RF-P1 legacy-zero correction / 7j
    addr: val('f-addr'), city: val('f-city'), state: val('f-state'),
    tier: (document.querySelector && document.querySelector('#page-flip .repair-tiers .tier.active .tier-name')?.textContent) || '',
  });
  for (const [k, text] of Object.entries(s)) {
    const x = document.getElementById('flip-sum-' + k);
    if (x) x.textContent = text;
  }
}

// The route from the quick read to the complete analysis: open every
// collapsed section and bring the first one into view.
export function openFlipDetails() {
  if (typeof document === 'undefined' || !document.querySelectorAll) return;
  const sections = [...document.querySelectorAll('#page-flip details.more-section')];
  sections.forEach(d => { d.open = true; });
  const first = sections[0];
  if (first) {
    const reduced = typeof matchMedia === 'function' && !!matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (typeof first.scrollIntoView === 'function') first.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    const sum = first.querySelector && first.querySelector('summary');
    if (sum && typeof sum.focus === 'function') { try { sum.focus({ preventScroll: true }); } catch { sum.focus(); } }
  }
}

export function resetFlip() {
  { const fl = document.getElementById('flip-firstlook'); if (fl) fl.style.display = 'none'; }
  { const fc = document.getElementById('flip-checks'); if (fc) { fc.style.display = 'none'; fc.innerHTML = ''; } }
  clearRepairNote();   // review r1 M1
  // DF-P1 (browser check finding 3): the suggested-profit box describes the
  // last analysis; after a reset it would describe a deal no longer on the
  // form and push the primary Analyze below the first phone screen.
  { const g = document.getElementById('flip-guide'); if (g) g.style.display = 'none'; _lastGuide = null; }
  _adoptedTarget = null;
  document.getElementById('flip-results').style.display = 'none';
  document.getElementById('flip-notes').value = '';
  document.getElementById('flip-funding-btn').innerHTML = '';
  lastFlipResult = null;
}

// ─── Design wave · DealFit profit guidance block (by the Min Profit Target) ──
// EDUCATIONAL only: shows DealFit's suggested project-profit range for this
// project's size, rehab exposure, hold and owner labor — in the SAME unit as
// the user's target. It never overrides the target; the user can voluntarily
// adopt the midpoint, which simply sets the field and re-runs the canonical
// analysis. Hidden until a valid analysis produces guidance (§G4).
let _lastGuide = null;

function guideBasisLine(g) {
  // Review round 14, note 3: when the investor's own target is what set the range, the ARV / rehab / hold line no longer described it.
  if (flipGuideTargetLed(g)) return 'Built around your own target. DealFit\u2019s own figure for a project this size is about ' + fmt(flipGuideOwnFigure(g)) + ' (est.).';
  const arvK = g.arv >= 1000 ? '$' + Math.round(g.arv / 1000) + 'K' : fmt(g.arv);
  return 'Based on: ' + arvK + ' ARV · ' + Math.round(g.rehabRatio * 100) + '% rehab intensity · '
    + g.hold + '-month hold' + (g.laborAllowance > 0 ? ' · self-renovating' : '');
}

function updateGuideSoftState() {
  const soft = document.getElementById('fg-soft');
  if (!soft || !_lastGuide) return;
  const t = parseComma(document.getElementById('f-target')?.value || '') || 0;
  soft.style.display = (t > 0 && t < _lastGuide.low) ? '' : 'none';
}

function refreshFlipGuide(nego) {
  const box = document.getElementById('flip-guide');
  if (!box) return;
  const g = nego && nego.guidance;
  if (!g) { box.style.display = 'none'; _lastGuide = null; return; }
  _lastGuide = g;
  box.style.display = '';
  document.getElementById('fg-range').textContent = fmt(g.low) + '–' + fmt(g.high) + ' (est.)';
  const labor = document.getElementById('fg-labor');
  if (labor) {
    labor.style.display = g.laborAllowance > 0 ? '' : 'none';
    if (g.laborAllowance > 0) labor.textContent =
      'Includes about ' + fmt(Math.round(g.laborAllowance)) + ' of owner-labor allowance (est.)';
  }
  const basis = document.getElementById('fg-basis');
  if (basis) basis.textContent = guideBasisLine(g);
  const adopt = document.getElementById('fg-adopt');
  if (adopt) { adopt.textContent = 'Use DealFit midpoint: ' + fmt(g.mid);
    // Nothing to adopt when the range is the investor's own target, or when the midpoint already IS their target (re-check 14, note 2).
    const cur = parseComma(document.getElementById('f-target')?.value || '') || 0;
    adopt.style.display = flipGuideTargetLed(g) || cur === g.mid ? 'none' : ''; }
  updateGuideSoftState();
}

// Voluntary adoption (§E): the midpoint becomes the user's new Min Profit
// Target and the normal canonical recalculation follows. Nothing else changes.
export function adoptDealFitTarget() {
  if (!_lastGuide) return;
  const t = document.getElementById('f-target');
  if (!t) return;
  t.value = _lastGuide.mid.toLocaleString();
  _adoptedTarget = t.value;          // DF-P1: the quick read names this the user's adopted DealFit suggestion
  t.dataset.dfAdopted = '1';         // RF-P1 H2: the adoption succeeded (Rapid Fire's action protection marks only on this)
  analyzeFlip();
}

if (typeof document !== 'undefined' && document.getElementById) {
  const t = document.getElementById('f-target');
  if (t && t.addEventListener) t.addEventListener('input', updateGuideSoftState);
  const a = document.getElementById('fg-adopt');
  if (a && a.addEventListener) a.addEventListener('click', adoptDealFitTarget);
  // DF-P1: keep each collapsed section's summary line current as the user edits.
  const page = document.getElementById('page-flip');
  if (page && page.addEventListener) {
    page.addEventListener('input', refreshFlipSummaries);
    page.addEventListener('change', refreshFlipSummaries);
    page.addEventListener('click', refreshFlipSummaries);   // repair-tier cards change on click only
  }
  refreshFlipSummaries();
}
