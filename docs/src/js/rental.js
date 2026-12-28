// ─── STR / Rental analyzer ────────────────────────────────────────────────────

import { fmt, pct, cClass, buildMetrics, buildRows, parseComma, parseNumOpt, renderInputIssues, inputIsIncomplete, setVerdictLabel } from './format.js';
import { STR_MARKETS, ALL_MARKETS } from './markets.js';
import { maybeShowFundingButton } from './clearpath.js';
import { validateInputs, plausibilityWarnings, mosLabel } from './finance.js';
import { computeStr, computeStrStress, strPriceForTarget, strVerdictWithStress, STR_STRESS_TEXT } from './strFinance.js';
import { taxStatus, strExpensePresentation } from './insuranceReadiness.js';
import { showBottomLine, showAssumed } from './bottomLine.js';

// ─── Regional STR fallback defaults (Task 3) ──────────────────────────────────
const STR_REGIONAL_DEFAULTS = {
  'Southeast':    { revLow: 28000, revHigh: 48000, occLow: 0.42, occHigh: 0.60, adrLow: 220, adrHigh: 360 },
  'South Central':{ revLow: 26000, revHigh: 46000, occLow: 0.40, occHigh: 0.58, adrLow: 200, adrHigh: 340 },
  'Midwest':      { revLow: 22000, revHigh: 38000, occLow: 0.35, occHigh: 0.52, adrLow: 180, adrHigh: 300 },
  'Mountain West':{ revLow: 38000, revHigh: 68000, occLow: 0.46, occHigh: 0.64, adrLow: 280, adrHigh: 460 },
  'Pacific':      { revLow: 42000, revHigh: 78000, occLow: 0.46, occHigh: 0.64, adrLow: 310, adrHigh: 510 },
  'Northeast':    { revLow: 32000, revHigh: 58000, occLow: 0.38, occHigh: 0.55, adrLow: 260, adrHigh: 420 },
};
const STR_NATIONAL_DEFAULT = STR_REGIONAL_DEFAULTS['Southeast'];

// True when we have city-level STR data (directly or via a "-str" sibling slug)
export function hasCityStrData(slug) {
  return !!(STR_MARKETS[slug] || STR_MARKETS[slug + '-str']);
}

function getStrMarket(slug) {
  if (STR_MARKETS[slug]) return STR_MARKETS[slug];
  if (STR_MARKETS[slug + '-str']) return STR_MARKETS[slug + '-str']; // city data under a -str sibling
  const entry  = ALL_MARKETS.find(m => m.id === slug);
  const region = entry?.region || 'Southeast';
  return STR_REGIONAL_DEFAULTS[region] || STR_NATIONAL_DEFAULT;
}

// DF-RF-STR (2026-12-14): the starting figures this analyzer takes from a market — the occupancy it sets (the midpoint of
// the market's range, exactly as setRentalPreset sets it) and the nightly-rate range — so Rapid Fire's Short-Term path
// starts from the same figures. City data where DealFit holds it, else the region's estimate, as setRentalPreset.
export function strMarketStart(slug) {
  const m = getStrMarket(slug);
  return { occPct: Math.round(((m.occLow || 0.55) + (m.occHigh || 0.65)) / 2 * 100),
           adrLow: m.adrLow ?? null, adrHigh: m.adrHigh ?? null, city: hasCityStrData(slug) };
}

// STR-07: the top of the market's own occupancy range for the deal's market (whole percent), or null when unknown — used
// only to call out an entered occupancy above it. main.js sets the slug whenever a market preset is applied.
let _strMarketSlug = null;
function strOccHighPct() { if (!_strMarketSlug) return null; const m = getStrMarket(_strMarketSlug); return m && m.occHigh ? Math.round(m.occHigh * 100) : null; }

let lastRentalResult = null;

export function getLastRentalResult() { return lastRentalResult; }
// Saved-deal review: entering a review invalidates the last result so an
// "Update Saved Deal" without a fresh Analyze is refused (never a stale result).
export function clearLastRentalResult() { lastRentalResult = null; }

export function setRentalPreset(slug, el) {
  if (el) el.classList.add('slot-active');
  _strMarketSlug = slug || null;
  // Set occupancy from market data (midpoint of low/high range) — DF-RF-STR: one helper, shared with Rapid Fire
  const occ = strMarketStart(slug).occPct;
  const occEl = document.getElementById('v-occ');
  if (occEl && !occEl.dataset.userEdited) occEl.value = occ;   // user-edited law (2026-09-05)
  // Keep other fields at their current values if already set, or use defaults
  const down = document.getElementById('v-down');
  if (!down.dataset.userEdited && (!down.value || +down.value === 0)) down.value = 20;   // user-edited law
  const mgmt = document.getElementById('v-mgmt');
  if (!mgmt.dataset.userEdited && (!mgmt.value || +mgmt.value === 0)) mgmt.value = 3;    // user-edited law
}

export function analyzeRental() {
  const addr    = document.getElementById('v-addr').value.trim();
  const price   = parseComma(document.getElementById('v-price').value);
  // 3.5.0 (pre-release walk-through): a BLANK box uses DealFit's starting figure; a typed 0 is the investor's 0 (it used to
  // be replaced by the default: 0% down was analyzed as 20% down while the box still showed 0).
  const blankOr = (id, d) => { const e = document.getElementById(id); const s = e ? String(e.value).trim() : ''; const n = +s; return s === '' || !Number.isFinite(n) ? d : n; };
  const down    = blankOr('v-down', 20) / 100;
  const rent    = parseComma(document.getElementById('v-rent').value);
  const occ     = (+document.getElementById('v-occ').value || 65) / 100;
  const mgmt    = blankOr('v-mgmt', 3) / 100;
  const selfManage = document.getElementById('self-manage-toggle')?.checked;
  const pm      = selfManage ? 0 : blankOr('v-pm', 20) / 100;   // STR-11: DealFit's short-term starting fee is 20%
  const taxRaw  = parseNumOpt(document.getElementById('v-tax').value); // F-6: blank ≠ 0
  const tax     = taxRaw ?? 0;
  const maint   = parseComma(document.getElementById('v-maint').value);
  const furnish = parseComma(document.getElementById('v-furnish').value);
  const util    = parseComma(document.getElementById('v-util')?.value || '0') || 0;   // owner-paid utilities (annual $)
  const hoa     = parseComma(document.getElementById('v-hoa')?.value || '0') || 0;    // HOA (monthly $) — Wave A · A2; $0 default = confirmed no HOA
  const tgtCoc  = blankOr('v-target', 6);
  // 3.5.0 (owner phone audit 2026-12-21): repairs, loan points and closing costs count in the cash invested (RF-10, STR-15).
  // A blank repairs box is none. Points / closing: a blank box uses DealFit's starting figures (1 / 2, as Long-Term); a saved
  // deal from before these fields existed reviews with 0 / 0, so it reproduces.
  const pctOr = (id, d) => { const e = document.getElementById(id); const s = e ? String(e.value).trim() : ''; return s === '' ? d : +s; };
  const rehab   = parseComma(document.getElementById('v-rehab')?.value || '0') || 0;
  const pointsPct = pctOr('v-points', 1), ccPct = pctOr('v-cc', 2);
  // Item 14: editable interest rate field — default 6.75%
  // A BLANK field still uses the 6.75% default; an explicitly entered 0% is the
  // user's rate and is used as 0% (it used to be silently replaced by 6.75%).
  // A half-typed entry reads NaN and is blocked by validateInputs below.
  const rateRaw = document.getElementById('v-interest-rate')?.value;
  const interestRate = (rateRaw == null || String(rateRaw).trim() === '' ? 6.75 : +rateRaw) / 100;
  // Wave A · A4: optional property facts (handoff only). Blank stays unknown — no
  // default is ever assumed, stored or serialized; the STR math ignores both.
  const ptypeEl = document.getElementById('v-ptype');
  const ptype   = ptypeEl && ptypeEl.value ? String(ptypeEl.value).trim() : null;
  const unitsEl = document.getElementById('v-units');
  const units   = unitsEl && unitsEl.value !== '' && unitsEl.value != null ? +unitsEl.value : null;
  if (!price || !rent) { return; } // empty-required handled by main.js wrapper

  // B2 (STR): validate pre-compute — out-of-range inputs abort (no compute, no "Strong
  // STR", no funnel). STR % fields are whole numbers, so read the RAW values (pre /100).
  // Numeric-input integrity: a half-typed number reads as NaN → blocking error.
  const numRaw = (id) => { const e = document.getElementById(id); return inputIsIncomplete(e) ? NaN : +(e ? e.value : 0); };
  const strRaw = {
    price,
    revenue: rent,
    down:  numRaw('v-down'),
    occ:   numRaw('v-occ'),
    mgmt:  numRaw('v-mgmt'),
    pm:    selfManage ? 0 : numRaw('v-pm'),
    rate:  numRaw('v-interest-rate'),
    tgtCoc: numRaw('v-target'),
    tax: taxRaw, maint, furnish, hoa, util, rehab, points: numRaw('v-points'), cc: numRaw('v-cc'),
    ...(units == null && !inputIsIncomplete(unitsEl) ? {} : { units: inputIsIncomplete(unitsEl) ? NaN : units }),   // A4: validated only when supplied
  };
  const { errors: strErrors } = validateInputs('str', strRaw);
  if (renderInputIssues('rental', strErrors, [])) {
    document.getElementById('rental-results').style.display = 'none';
    const fb = document.getElementById('rental-funding-btn'); if (fb) fb.innerHTML = '';
    return;
  }

  // F-6: the combined "Taxes + insurance" field follows the blank-is-unknown rule.
  // One field cannot distinguish missing taxes from missing insurance, so a blank
  // pends as ONE combined expense state (no meaning silently picked); an explicit
  // $0 computes as a real value. Math + verdict live in strFinance.js (pure,
  // unit-tested) — extracted verbatim, zero behavior change.
  const tStat = taxStatus(taxRaw);
  const strP = strExpensePresentation(tStat); // non-null → Pending overlay

  const strIn = { price, rent, down, occ, mgmt, pm, tax, maint, furnish, tgtCoc, interestRate, util, hoa, rehab, points: pointsPct / 100, cc: ccPct / 100 };
  const base = computeStr(strIn);
  const { effRent, platformFee, pmFee, noi, capRate, downAmt, loan, debt, cashflow, dscr, coc, grm, pointsAmt, closingAmt } = base;
  // STR-07 (owner ruling 2026-12-21): every short-term result carries the stress test; STR-14: a miss names the price that works.
  const stress = computeStrStress(strIn);
  const priceForTarget = strPriceForTarget(strIn);
  const occHighPct = strOccHighPct();
  const { verdict, vsub, cls } = strVerdictWithStress(base, stress, { tgtCoc, occPct: Math.round(occ * 100), occHighPct, priceForTarget, price, money: fmt });
  const mos = mosLabel(stress.marginOfSafety);
  const rateDisplay = (interestRate * 100).toFixed(2).replace(/\.?0+$/, '') + '%';

  // Wave A · D3 (owner/GPT ruling 2026-09-06): a pending analysis (blank taxes +
  // insurance) is rendered as PENDING — a neutral tile with an explicit marker —
  // never as a warm-looking verdict. Funding eligibility still follows the
  // computed class (unchanged law; the thresholds are untouched).
  const verdictEl = document.getElementById('rental-verdict');
  verdictEl.className = 'verdict ' + (strP ? 'pending' : cls);
  if (verdictEl.setAttribute) verdictEl.setAttribute('data-pending', strP ? '1' : '0');
  document.getElementById('rvtag').textContent   = strP ? strP.tag : cls === 'hot' ? 'STRONG SIGNAL' : cls === 'warm' ? 'NEEDS REVIEW' : 'NOT A DEAL';
  setVerdictLabel(document.getElementById('rvlabel'), strP ? strP.label : verdict);
  document.getElementById('rvsub').textContent   = strP ? strP.sub : vsub;

  document.getElementById('rental-metrics').innerHTML = buildMetrics([
    { label: 'Cash-on-Cash',     val: strP ? strP.pendingText : pct(coc),       cls: strP ? 'warn' : cClass(coc, tgtCoc, tgtCoc * 0.75), est: true },
    { label: 'Cap Rate',         val: strP ? strP.pendingText : pct(capRate),   cls: strP ? 'warn' : cClass(capRate, 6, 4.5), est: true },
    { label: 'Annual Cash Flow', val: strP ? strP.pendingText : fmt(cashflow),  cls: strP ? 'warn' : cClass(cashflow, 6000, 0), est: true },
    { label: 'DSCR',             val: strP ? strP.pendingText : (debt > 0 ? dscr.toFixed(2) : 'n/a'), cls: strP ? 'warn' : dscr >= 1.25 ? 'good' : dscr >= 1.0 ? 'warn' : 'bad', est: true },
    // STR-07: the stress test and its grade, full width so no tile sits alone
    { label: 'Stress test', val: strP ? strP.pendingText : mos.label, cls: strP ? 'warn' : mos.cls, wide: true,
      sub: strP ? '' : 'Cash flow ' + fmt(stress.stressedCashflow) + ' a year (est.) with ' + STR_STRESS_TEXT },
  ]);

  // GEN-08: one minus sign everywhere (format.js fmt), instead of an en dash typed in front of a positive figure.
  const neg = (n) => fmt(-Math.abs(n));
  const breakdownRows = [
    { l: 'Potential revenue (100% occ.)',                                   v: fmt(rent) },
    { l: 'Booked revenue (' + Math.round(occ * 100) + '% occ.)',           v: fmt(effRent) },
    { l: 'Platform fees (Airbnb/VRBO)',                                     v: neg(platformFee) },
    { l: 'Property manager' + (pm > 0 ? ' (' + Math.round(pm * 100) + '%)' : ' (you manage it)'), v: pm > 0 ? neg(pmFee) : '$0' },
    { l: 'Taxes + insurance' + (strP ? ' (not entered)' : ''),             v: strP ? '— pending' : neg(tax) },
    { l: 'Maintenance',                                                    v: neg(maint) },
    ...(util > 0 ? [{ l: 'Owner-paid utilities', v: neg(util) }] : []),
    ...(hoa > 0 ? [{ l: 'HOA (' + fmt(hoa) + '/mo)', v: neg(hoa * 12) }] : []),   // Wave A · A2: annualized once, shown when positive (LTR law)
    { l: 'Net operating income',                                           v: strP ? strP.pendingText : fmt(noi) },
    { l: 'Annual debt service (est., ' + rateDisplay + ', 30-year loan)',        v: neg(debt) },
    { l: 'Net cash flow (annual)', v: strP ? strP.pendingText : fmt(cashflow), tot: true, color: strP ? '' : (cashflow >= 0 ? 'var(--accent)' : 'var(--danger)') },
    { l: 'Net cash flow (monthly)',                                        v: strP ? strP.pendingText : fmt(cashflow / 12) },
    { l: 'DSCR (NOI ÷ debt service)',                                      v: strP ? strP.pendingText : (debt > 0 ? dscr.toFixed(2) : 'n/a') },
    // STR-13: the gross rent multiplier row is gone — it divided the price by revenue at 100% occupancy, so it never moved with occupancy.
    // STR-10 / STR-15 / RF-10: what the cash-on-cash figure is measured on, line by line.
    { l: 'Down payment (' + Math.round(down * 100) + '%)',                  v: fmt(price * down) },
    ...(furnish > 0 ? [{ l: 'Furnishing / setup, one-time', v: fmt(furnish) }] : []),
    ...(rehab > 0 ? [{ l: 'Repairs / make-ready, one-time', v: fmt(rehab) }] : []),
    ...(pointsAmt + closingAmt > 0 ? [{ l: 'Points (est., ' + pointsPct + '% of the loan) + closing costs (' + ccPct + '% of the price)', v: fmt(pointsAmt + closingAmt) }] : []),
    { l: 'Cash invested',                                                   v: fmt(downAmt), tot: true },
    // Shown only when cash-on-cash misses the target and a lower price would reach it (review finding: it printed a price ABOVE the
    // price entered when the target was already met and something else held the deal back).
    ...(!strP && priceForTarget != null && coc < tgtCoc && priceForTarget < price ? [{ l: 'Price where cash-on-cash reaches ' + tgtCoc + '%', v: fmt(priceForTarget) }] : []),
  ];
  document.getElementById('rental-breakdown').innerHTML = buildRows(breakdownRows);

  lastRentalResult = {
    type: 'rental', addr, price,
    ptype, units,                 // A4: null when the user left them unknown (never SFR / 1)
    city: (document.getElementById('v-city')?.value || '').trim() || null,     // A1: structured, user-editable
    state: (document.getElementById('v-state')?.value || '').trim() || null,
    // 3.5.2 (review of the bottom line): the record keeps the figures the analysis USED. A blank Down payment box ran at 20%
    // and a blank Occupancy box at 65%, but the record kept 0, so a review of that deal re-ran it at a typed 0.
    down:         blankOr('v-down', 20),
    rent,
    occ:          +document.getElementById('v-occ').value || 65,
    loan:         price - price * down,
    mgmt:         +document.getElementById('v-mgmt').value,
    pm:           selfManage ? 0 : +document.getElementById('v-pm').value,
    tax, taxStatus: tStat, maint, furnish, util, hoa, tgtCoc, interestRate,
    rehab, points: pointsPct, cc: ccPct,   // 3.5.0: whole percents, like Long-Term's record
    cashflow, coc, capRate, noi, debt, downAmt, grm, dscr,
    marginOfSafety: stress.marginOfSafety, stressedCashflow: stress.stressedCashflow, priceForTarget,
    verdict, cls,
    hot: cls === 'hot',
  };
  showBottomLine('rental', lastRentalResult);   // 3.5.4: loan, cash, monthly cost and what is left, in plain words
  showAssumed('rental');

  const r = document.getElementById('rental-results');
  r.style.display = 'block';
  r.scrollIntoView({ behavior: 'smooth', block: 'start' });

  maybeShowFundingButton(lastRentalResult);

  // Post-compute soft warnings (non-blocking): DSCR/cap plausibility + a rent-to-price
  // sanity check, appended to the same inline box.
  const strWarn = plausibilityWarnings(lastRentalResult);
  const monthlyEquiv = rent / 12; // potential monthly-equivalent revenue
  if (price > 0 && monthlyEquiv > 0) {
    const ratio = (monthlyEquiv / price) * 100;
    if (ratio > 3)   strWarn.push({ field: 'rent', label: 'Revenue', message: 'looks high for the price — double-check this number.' });
    if (ratio < 0.3) strWarn.push({ field: 'rent', label: 'Revenue', message: 'looks low for the price — double-check this number.' });
  }
  renderInputIssues('rental', [], strWarn);
}

export function resetRental() {
  document.getElementById('rental-results').style.display = 'none';
  document.getElementById('rental-notes').value = '';
  document.getElementById('rental-funding-btn').innerHTML = '';
  lastRentalResult = null;
}
