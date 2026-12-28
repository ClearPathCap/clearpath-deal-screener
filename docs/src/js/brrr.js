// ─── BRRR analyzer (Bridge acquisition → DSCR cash-out refi) ──────────────────
// Two-phase: flip-style acquisition + LTR-style DSCR hold, joined by a cash-out
// refinance. Reuses the SAME tested income engine as LTR (finance.js → computeBrrr
// → incomeBlock). Reads both FLIP_MARKETS (ARV/carry) and LTR_MARKETS (rent) for
// prefills. Mirrors ltr.js/rental.js conventions: b-* IDs, lastBrrrResult.

import { fmt, pct, cClass, buildMetrics, buildRows, parseNumOpt, renderInputIssues, inputIsIncomplete, setVerdictLabel } from './format.js';
import { computeBrrr, brrrVerdict, mosLabel, validateInputs, plausibilityWarnings, propertyBand, BAND_RULES } from './finance.js';
import { FLIP_MARKETS, LTR_MARKETS, BRRR_ASSUMPTIONS, ALL_MARKETS } from './markets.js';
import { maybeShowFundingButton, addressHandoff } from './clearpath.js';
import { buildCpcUrl } from './funding.js';
import { insuranceStatus, taxStatus, incomePresentation } from './insuranceReadiness.js';
import { ltrRegionalFor } from './ltr.js';
import { showBottomLine, showRentSource } from './bottomLine.js';
import { refiCashStat, cashRecoveredText, moText, noCashIn } from './dealStats.js';
import { showInsPlanOffer, refreshInsPlan } from './insPlan.js';   // 3.5.7: one-tap insurance planning figure

const elv = id => document.getElementById(id);
function numOpt(id) { const el = elv(id); if (!el) return undefined; if (inputIsIncomplete(el)) return NaN; return parseNumOpt(el.value); }

function getBrrrMarket(slug) {
  const entry  = ALL_MARKETS.find(m => m.id === slug);
  const region = entry?.region || 'Southeast';
  return {
    flip: FLIP_MARKETS[slug] || null,
    ltr:  LTR_MARKETS[slug]  || null,
    region,
  };
}

let lastBrrrResult = null;
export function getLastBrrrResult() { return lastBrrrResult; }
// Saved-deal review: entering a review invalidates the last result so an
// "Update Saved Deal" without a fresh Analyze is refused (never a stale result).
export function clearLastBrrrResult() { lastBrrrResult = null; }

export function setBrrrPreset(slug, el, { regionalOnly = false } = {}) {
  if (el) el.classList.add('slot-active');
  // 2026-12-10 per-deal market: without plan data for this market, its region's rent and no market ARV (never another market's).
  const m = regionalOnly ? { flip: null, ltr: ltrRegionalFor(slug), region: (ALL_MARKETS.find(x => x.id === slug) || {}).region || 'Southeast' } : getBrrrMarket(slug);
  const arvEl  = elv('b-arv');
  const rentEl = elv('b-rent');
  const carryEl = elv('b-carry');
  const taxEl  = elv('b-tax');
  // BRR-01 (owner phone audit 2026-12-21): the market's MEDIAN value is no longer written into the ARV box. It looked like a
  // figure for this property, and left in it put the whole result on a market average. It is shown as a hint instead.
  const arvHint = elv('b-arv-hint');
  if (arvHint) { const nm = (ALL_MARKETS.find(x => x.id === slug) || {}).name || 'This market';
    arvHint.textContent = m.flip?.medianArv ? nm + ' median value: $' + Math.round(m.flip.medianArv).toLocaleString() + '. Enter this property’s own ARV.' : ''; }
  void arvEl;
  if (rentEl && m.ltr?.rent2br && !rentEl.dataset.userEdited) rentEl.value = Math.round(m.ltr.rent2br).toLocaleString();
  // 2026-12-10 owner direction: the rehab-period holding cost is no longer a share of the market's median value and the
  // tax is no longer the market's average rate. main.js refreshes both from this property (investment-property tax for
  // its own jurisdiction; holding = tax on the price + insurance, utilities, upkeep placeholders; no loan costs).
  void carryEl; void taxEl;
}

export function analyzeBrrr() {
  const price = numOpt('b-price');
  const rehab = numOpt('b-rehab');
  const arv   = numOpt('b-arv');
  const rent  = numOpt('b-rent');
  const units = numOpt('b-units');
  const band  = propertyBand(units);

  // Rent label reflects the band (small-multifamily rent is total across all units).
  const rentLabel = elv('b-rent-label');
  if (rentLabel) rentLabel.textContent = band === '5-8' ? 'Total gross monthly rent (all units)' : 'Monthly Rent';
  const notice = elv('b-band-notice');
  if (notice) { notice.style.display = 'none'; notice.innerHTML = ''; notice.className = 'band-notice'; }

  // 9+ units = commercial: a referral, not a calculator. Skip analysis entirely.
  if (band === '9plus') {
    showBrrrManualReview(units, { price, addr: elv('b-addr')?.value.trim() || '', ptype: elv('b-ptype')?.value || 'Multifamily',
      city: (elv('b-city')?.value || '').trim() || null, state: (elv('b-state')?.value || '').trim() || null });   // A1
    return;
  }

  if (!price || !rehab || !arv || !rent) return; // validation handled in main.js

  const selfManage = elv('b-self-manage-toggle')?.checked;
  const input = {
    addr: elv('b-addr')?.value.trim() || '',
    price, rehab, arv, rent,
    units,
    contingency: numOpt('b-contingency'),
    cc:    numOpt('b-cc'),
    hold:  numOpt('b-hold'),
    carry: numOpt('b-carry'),
    acqLoan:   numOpt('b-acqloan'),
    acqRate:   numOpt('b-acqrate'),
    acqPoints: numOpt('b-acqpoints'),
    refiLtv:   numOpt('b-refiltv'),
    refiRate:  numOpt('b-refirate'),
    refiAmort: numOpt('b-refiamort'),
    reficost:  numOpt('b-reficost'),
    season:    numOpt('b-season'),
    vac:   numOpt('b-vac'),
    tax:   numOpt('b-tax'),
    ins:   numOpt('b-ins'),
    hoa:   numOpt('b-hoa'),
    util:  numOpt('b-util'),     // owner-paid utilities (annual $)
    maint: numOpt('b-maint'),
    pm:    numOpt('b-pm'),
    selfManage,
    capex: numOpt('b-capex'),
    targetDscr: numOpt('b-targetdscr'),
    // Handoff sends "Multifamily" for 5+ units so it lands on CPC's "Multifamily"
    // option (CPC has no "5–8 Unit"). Display stays the "5–8 Unit" label for the user.
    ptype: (units >= 5) ? 'Multifamily' : (elv('b-ptype')?.value || 'SFR'),
  };

  // B2: validate pre-compute — out-of-range inputs abort (no compute, no HOT, no funnel).
  const { errors, warnings } = validateInputs('brrr', input);
  if (renderInputIssues('brrr', errors, warnings)) {
    const r = elv('brrr-results'); if (r) r.style.display = 'none';
    const btn = elv('brrr-funding-btn'); if (btn) btn.innerHTML = '';
    return;
  }

  const m = computeBrrr(input);
  renderInputIssues('brrr', [], warnings.concat(plausibilityWarnings(m)));
  const { cls, verdict, vsub } = brrrVerdict(m);
  const dscrText = m.dscr === null ? 'n/a' : m.dscr.toFixed(2);
  // Aspire 05 (2026-12-26): with none of the investor's cash left in the deal there is nothing to divide by, so a
  // cash-on-cash return does not apply. It used to print an infinity sign, even beside a negative annual cash flow.
  const cocText  = m.postRefiCoC === Infinity ? (noCashIn(m) ? 'n/a (none of your cash is in the deal)' : 'n/a (all cash recovered)') : pct(m.postRefiCoC);
  const refiCash = refiCashStat(m.cashOut);
  const waited   = m.waitMonths > 0;   // months rented between the end of the rehab and the refinance (seasoning longer than the rehab)
  const refiRate = (input.refiRate == null ? 7.0 : input.refiRate) + '%';
  const refiLtvPct = input.refiLtv == null ? 75 : input.refiLtv;
  const cont = input.contingency == null ? 15 : input.contingency;
  const capexPct = input.capex == null ? BAND_RULES[band].capex : input.capex;

  // Seasoning warning chip (non-blocking).
  const seasonWarn = (input.season != null && input.season < (BRRR_ASSUMPTIONS.seasoningMonthsLow || 6));

  // Phase A three-state insurance model ('missing' | 'explicit_zero' | 'valid'):
  // both unresolved states are NOT lender-ready and present Pending, with distinct
  // borrower-facing language. Shared decisions live in insuranceReadiness.js.
  // F-5 widens the gate to property taxes: blank taxes pend (unknown, not $0);
  // an explicit $0 tax entry computes normally per the ruled spec.
  const insStatus = insuranceStatus(input.ins);
  const tStat = taxStatus(input.tax);
  const insP = incomePresentation(tStat, insStatus); // null when income-ready → normal verdict

  // The rent before the refinance depends on taxes and insurance, so while those are missing the cash figures it feeds wait too.
  const cashPend = !!insP && waited;

  elv('brrr-verdict').className = 'verdict ' + (insP ? 'warm' : cls);
  elv('bvtag').textContent   = insP ? insP.tag : cls === 'hot' ? 'STRONG SIGNAL' : cls === 'warm' ? 'NEEDS REVIEW' : 'NOT A DEAL';
  setVerdictLabel(elv('bvlabel'), insP ? insP.label : verdict);
  elv('bvsub').textContent   = insP
    ? insP.sub
    : vsub + (cls === 'hot' && m.marginOfSafety === 'tight' ? ' Strong signal, thin cushion.' : '') + (seasonWarn ? '  ⚠ Seasoning is under 6 months — confirm what your refinance lender requires.' : '');

  const capInvested = m.cashInvested || 1;
  const mos = mosLabel(m.marginOfSafety);
  // BRR-02: ONE colour rule for the cash still in the deal, on the tile and in the breakdown (it was green on one, red on the
  // other, and praised in the verdict). Less left in is better: a quarter or less = good, half or less = caution, more = poor.
  const leftCls = m.capitalLeft <= 0.25 * capInvested ? 'good' : m.capitalLeft <= 0.5 * capInvested ? 'warn' : 'bad';
  const leftColor = { good: 'var(--accent)', warn: 'var(--warn)', bad: 'var(--danger)' }[leftCls];
  elv('brrr-metrics').innerHTML = buildMetrics([
    { label: 'DSCR (after refinance)', val: insP ? insP.pendingText : dscrText, cls: insP ? 'warn' : m.dscr === null ? 'good' : m.dscr >= 1.25 ? 'good' : m.dscr >= 1.0 ? 'warn' : 'bad', est: true },
    // 3.5.0 (walk-through): "Cash left in deal −$42" in green read as a loss; a negative is cash that came back out.
    cashPend ? { label: 'Cash Left In Deal', val: insP.pendingText, cls: 'warn', est: true }
      : m.capitalLeft < 0 ? { label: 'Cash Back Out', val: fmt(-m.capitalLeft), cls: 'good', est: true }
      : { label: 'Cash Left In Deal',   val: fmt(m.capitalLeft),      cls: leftCls, est: true },
    refiCash.needed ? { label: 'Cash Needed at Refinance', val: refiCash.v, cls: 'bad', est: true }
      : cashPend ? { label: 'Cash Recovered', val: insP.pendingText, cls: 'warn', est: true }
      : noCashIn(m) ? { label: 'Cash Recovered', val: 'n/a', cls: '', est: true }   // none of the investor's own cash is in the deal: nothing to recover a share of
      : { label: 'Cash Recovered',      val: pct(m.cashRecoveredPct), cls: cClass(m.cashRecoveredPct, 75, 40), est: true },
    { label: 'Monthly Cash Flow',   val: insP ? insP.pendingText : fmt(m.cashFlowMo),       cls: insP ? 'warn' : cClass(m.cashFlowMo, 150, 0), est: true },
    { label: 'Stress test',         val: insP ? insP.pendingText : mos.label,               cls: insP ? 'warn' : mos.cls, wide: true, sub: insP ? '' : 'ARV −5%, rent −5%' },
  ]);

  // BRR-04 / GEN-08: costs are plain amounts that add up to the total; a minus sign (one kind, from fmt) only where money
  // comes off a positive figure.
  const neg = (n) => fmt(-Math.abs(n));
  const rows = [
    { l: '— Buy and renovate —', v: '', tot: true },
    { l: 'Purchase price',                          v: fmt(m.price) },
    { l: 'Rehab + contingency (' + cont + '%)',     v: fmt(m.rehabTotal) },
    { l: 'Purchase costs (' + (input.cc == null ? 2 : input.cc) + '%)', v: fmt(m.purchCosts) },
    { l: 'Holding costs (' + (input.hold == null ? 6 : input.hold) + ' mo)', v: fmt(m.carryTotal) },
    ...(m.acqLoan > 0 ? [{ l: 'Purchase loan interest + points (est.)', v: fmt(m.acqInterest + m.acqFees) }] : []),
    { l: 'All-in cost', v: fmt(m.allInCost), tot: true },
    // Aspire 05: the months between the end of the rehab and the refinance are rental months that still carry the purchase
    // loan. Their cash flow is its own block: it is not refinance cash and not recovered capital. It assumes renting starts
    // when the rehab is done, and the block's title says so.
    ...(waited ? [
      { l: '— Renting before the refinance (' + moText(m.waitMonths) + ' mo, from the end of the rehab) —', v: '', tot: true },
      { l: 'Rent after operating costs and reserve (est.)', v: cashPend ? insP.pendingText : fmt(m.preRefiRent) },
      ...(m.preRefiInterest > 0 ? [{ l: 'Purchase loan interest, those months (est.)', v: neg(m.preRefiInterest) }] : []),
      { l: 'Rental cash flow before the refinance (est.)', v: cashPend ? insP.pendingText : fmt(m.preRefiCashFlow), tot: true },
    ] : []),
    // A surplus there is income and stays on its own line; only interest the rent does not cover is added to the cash invested.
    !cashPend && noCashIn(m) ? { l: 'Cash invested (the purchase loan covers the whole cost)', v: 'None' }   // never a negative amount "invested"
    : { l: m.preRefiShortfall > 0 ? 'Cash invested (with the ' + fmt(m.preRefiShortfall) + ' the rent does not cover)' : m.acqLoan > 0 ? 'Cash invested (all-in cost − purchase loan)' : 'Cash invested', v: cashPend ? insP.pendingText : fmt(m.cashInvested) },
    { l: '— Refinance —', v: '', tot: true },
    { l: 'ARV',                                     v: fmt(m.arv) },
    { l: 'New loan at ' + refiLtvPct + '% of ARV (est.)',  v: fmt(m.refiLoan) },
    { l: 'Refinance costs (' + (input.reficost == null ? 3 : input.reficost) + '%)', v: neg(m.refiCosts) },
    ...(m.acqPayoff > 0 ? [{ l: 'Purchase loan paid off (est.)', v: neg(m.acqPayoff) }] : []),
    refiCash.needed ? { l: refiCash.l + ' (est.)', v: refiCash.v, color: 'var(--danger)' } : { l: refiCash.l + ' (est.)', v: refiCash.v },
    cashPend ? { l: 'Cash left in deal', v: insP.pendingText, tot: true }
      : m.capitalLeft < 0 ? { l: 'Cash back out (more than you put in)', v: fmt(-m.capitalLeft), tot: true, color: leftColor }
      : { l: 'Cash left in deal', v: fmt(m.capitalLeft), tot: true, color: leftColor },
    { l: 'Cash recovered',                          v: cashPend ? insP.pendingText : cashRecoveredText(m) },
    { l: 'Equity created (ARV − all-in cost)',      v: fmt(m.equityCreated) },
    { l: '— Rental, after the refinance —', v: '', tot: true },
    ...((input.util || 0) > 0 ? [{ l: 'Owner-paid utilities', v: neg(input.util) }] : []),
    { l: 'Net operating income',                    v: insP ? insP.pendingText : fmt(m.NOI) },
    { l: 'Annual debt service (est., refinance, ' + refiRate + ')', v: neg(m.refiDebtYr) },
    { l: 'CapEx reserve (' + capexPct + '%, after NOI)', v: neg(m.capexRes) },
    { l: 'Net cash flow (annual)', v: insP ? insP.pendingText : fmt(m.cashFlowYr), tot: true, color: insP ? '' : (m.cashFlowYr >= 0 ? 'var(--accent)' : 'var(--danger)') },
    { l: 'DSCR (NOI ÷ refinance debt)',             v: insP ? insP.pendingText : dscrText },
    { l: 'Cap rate (NOI ÷ all-in cost)',            v: insP ? insP.pendingText : pct(m.capRate) },
    { l: 'Cash-on-cash after refinance',            v: insP ? insP.pendingText : cocText },
    { l: 'Stress test (ARV −5%, rent −5%)',         v: insP ? insP.pendingText : mos.label },
  ];
  elv('brrr-breakdown').innerHTML = buildRows(rows);

  lastBrrrResult = {
    type: 'brrr', addr: input.addr,
    city: (elv('b-city')?.value || '').trim() || null,     // A1: structured, user-editable
    state: (elv('b-state')?.value || '').trim() || null,
    units: units || null, band,
    price: m.price, rehab, arv: m.arv,
    contingency: cont, cc: input.cc == null ? 2 : input.cc, hold: input.hold == null ? 6 : input.hold,
    carry: input.carry == null ? 600 : input.carry, acqLoan: m.acqLoan,
    acqRate: input.acqRate == null ? 10 : input.acqRate, acqPoints: input.acqPoints == null ? 2 : input.acqPoints,
    refiLtv: refiLtvPct, refiRate: input.refiRate == null ? 7.0 : input.refiRate, refiAmort: input.refiAmort == null ? 30 : input.refiAmort,
    reficost: input.reficost == null ? 3 : input.reficost, season: input.season == null ? 6 : input.season,
    rent, vac: input.vac == null ? BAND_RULES[band].vac : input.vac, tax: input.tax || 0, taxStatus: tStat, ins: input.ins || 0, insStatus, hoa: input.hoa || 0, util: input.util || 0,
    maint: input.maint == null ? BAND_RULES[band].maint : input.maint, pm: selfManage ? 0 : (input.pm == null ? BAND_RULES[band].pm : input.pm),
    capex: capexPct, ptype: input.ptype,
    // Aspire 05: the months rented before the refinance and their cash flow (absent on a deal saved earlier, which counted none)
    monthsToRefi: m.monthsToRefi, waitMonths: m.waitMonths, preRefiRent: m.preRefiRent, preRefiInterest: m.preRefiInterest, preRefiCashFlow: m.preRefiCashFlow, preRefiShortfall: m.preRefiShortfall,
    rehabTotal: m.rehabTotal, allInCost: m.allInCost, cashInvested: m.cashInvested,
    refiLoan: m.refiLoan, refiCosts: m.refiCosts, cashOut: m.cashOut, capitalLeft: m.capitalLeft,
    cashRecoveredPct: m.cashRecoveredPct, equityCreated: m.equityCreated,
    NOI: m.NOI, refiDebtYr: m.refiDebtYr, capexRes: m.capexRes, cashFlowYr: m.cashFlowYr, cashFlowMo: m.cashFlowMo,
    dscr: m.dscr, capRate: m.capRate, postRefiCoC: m.postRefiCoC, ltv: m.refiLTVactual / 100,
    marginOfSafety: m.marginOfSafety,
    verdict, cls, hot: cls === 'hot',
  };
  showBottomLine('brrr', lastBrrrResult);   // 3.5.4: loan, cash, monthly cost and what is left, in plain words
  showRentSource('brrr', lastBrrrResult.rent);
  showInsPlanOffer('brrr', insStatus === 'missing');   // 3.5.7: Pending on a blank Insurance box → one tap to keep going

  const r = elv('brrr-results');
  r.style.display = 'block';
  r.scrollIntoView({ behavior: 'smooth', block: 'start' });

  maybeShowFundingButton(lastBrrrResult);

  // Small-multifamily info banner (5–8): rent is all-units; one vacant unit is a
  // meaningful vacancy hit on the post-refi hold. Non-blocking.
  if (band === '5-8' && notice) {
    const vacOneUnit = units > 0 ? (Math.round((100 / units) * 10) / 10) : null;
    notice.style.display = 'block';
    notice.className = 'band-notice band-notice-info';
    notice.innerHTML =
      '<strong>Small multifamily (' + units + ' units).</strong> Rent above is total gross across all units. '
      + (vacOneUnit != null ? 'One vacant unit in a ' + units + '-unit building ≈ ' + vacOneUnit + '% vacancy — ' : '')
      + 'verify rent roll, leases, and stabilized occupancy.';
  }
}

// 9+ units → commercial-review referral (not a calculator). Routes the scenario to
// Clear Path with band=9plus so it lands in manual/commercial review, never rejected.
function showBrrrManualReview(units, info) {
  const r = elv('brrr-results'); if (r) r.style.display = 'none';
  const fb = elv('brrr-funding-btn'); if (fb) fb.innerHTML = '';
  const notice = elv('b-band-notice');
  if (!notice) return;
  notice.style.display = 'block';
  notice.className = 'band-notice band-notice-warn';
  notice.innerHTML =
    '<div class="band-notice-title">9+ unit multifamily — commercial review</div>'
    + '<div class="band-notice-body">A ' + (units || '9+') + '-unit building is financed as a commercial multifamily deal, not a standard BRRRR/DSCR loan. DealFit doesn\'t auto-screen it — submit through Clear Path Capital and we\'ll route it to the right lender.</div>'
    + '<button class="btn-get-funding" id="b-manual-review-btn" type="button"><span class="funding-btn-label">Submit for Review</span></button>'
    + '<div style="font-size:11px;color:#9aa4b2;margin-top:6px;line-height:1.45">Estimate only — not a loan offer, approval, or guarantee of terms. Business-purpose, non-owner-occupied investment property only. Clear Path Capital is a broker; final terms come from the lender.</div>';
  const btn = elv('b-manual-review-btn');
  if (btn) btn.addEventListener('click', () => {
    const deal = {
      pp: info.price ? Math.round(info.price) : undefined,
      addr: info.addr || undefined,
      ...addressHandoff(info),   // A1: the 9+ referral carries the same structured City / State as every other handoff
      units: units || undefined, band: '9plus',
      ptype: 'Multifamily', purpose: 'brrr', exit: 'brrr', // always MF for 9+ handoff
    };
    window.open(buildCpcUrl(deal), '_blank', 'noopener');
    if (window.showToast) window.showToast('Opening Clear Path for commercial multifamily review.');
  });
}

export function resetBrrr() {
  const r = elv('brrr-results');
  if (r) r.style.display = 'none';
  const notes = elv('brrr-notes'); if (notes) notes.value = '';
  const btn = elv('brrr-funding-btn'); if (btn) btn.innerHTML = '';
  const notice = elv('b-band-notice'); if (notice) { notice.style.display = 'none'; notice.innerHTML = ''; }
  lastBrrrResult = null;
  refreshInsPlan('brrr');   // 3.5.7: a cleared form drops the planning-figure note
}
