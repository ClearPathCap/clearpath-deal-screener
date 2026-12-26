// ─── Read-only shared-deal viewer (UX wave finding 5) ────────────────────────
// Loaded ONLY by shared.html. Fetches the whitelisted deal projection through
// the anon-executable get_shared_deal RPC (migration 0014) and renders it with
// the app's own styles. Deliberately owns NO mutation path, no owner controls,
// no auth flow — a recipient views the deal without an account, full stop.
// Live semantics: every load shows the owner's latest SAVED state.

import { supabase } from './supabaseClient.js';
import { isNetworkFailure } from './connectivity.js';
import { fmt, pct, escapeHtml } from './format.js';
import { flipProfitClass, flipNegotiationGuidance } from './finance.js';
import { flipVerdictFromSaved } from './finance.js';   // review round 13: a shared flip's badge by today's rules
import { freshDealStats, cleanInputSrc, repIsEstimate, INPUT_SRC_LABEL, refiCashStat, pendingDealStats } from './dealStats.js';
import { bottomLineHTML } from './bottomLine.js';   // 3.5.2: the same plain-words bottom line as the Pipeline card
import { resultInsuranceStatus, resultTaxStatus, pendingPresentationFor } from './insuranceReadiness.js';
import { initPlatform } from './platform.js';          // native-readiness: in the app, links open in the in-app browser and Back works here too
import { AUTH_LINK_PARAMS } from './signinCode.js';

const money = (v) => (v == null ? '—' : fmt(v));
const esc = (v) => escapeHtml(String(v));   // a saved analysis is the link owner's own JSON: never printed as markup
const perc  = (v) => (v == null ? '—' : pct(v));

// Pure renderer, exported for the Node suite. Returns the content HTML for a
// whitelisted deal projection (never called with owner-private fields — the
// server already stripped them).
export function buildSharedDealHTML(deal) {
  const d = deal.data || {};
  // Review round 13, findings 1 and 2: a flip's badge is re-derived from the shared inputs (the stored class and text are the
  // fallback), and its warnings are shown under it.
  const liveFlip = deal.type === 'flip' ? flipVerdictFromSaved(d) : null;
  // Follow-up wave 2026-12-26: a deal that is waiting on taxes or insurance says so here, as its owner's card does. The page
  // used to show the verdict and tiles stored when the deal was saved (a DSCR worked out with no insurance) above a bottom
  // line that read "Pending".
  const pendP = sharedPendingPresentation(deal.type, d);
  const badgeCls = liveFlip ? liveFlip.cls : pendP ? (deal.type === 'rental' ? 'pending' : 'warm') : (['hot', 'warm', 'pass'].includes(deal.cls) ? deal.cls : 'warm');
  const typeLabel = deal.type === 'flip' ? 'Fix & Flip'
    : deal.type === 'ltr' ? 'Long-Term Rental' : deal.type === 'brrr' ? 'BRRRR' : 'Short-Term Rental';

  // Handoff 2026-12-24 F3: a figure that was DealFit's estimate or starting value when the deal was analyzed says so here.
  const src = deal.type === 'flip' ? { ...cleanInputSrc(d.inputSrc), ...(repIsEstimate(d) ? { rep: 'estimate' } : {}) } : {};
  const tag = (k) => (src[k] ? ' <span class="src-tag">' + INPUT_SRC_LABEL[src[k]] + '</span>' : '');
  const tagged = ['rep', 'hold', 'cc1', 'cc2', 'carry'].some(k => src[k]);
  const rows = deal.type === 'flip' ? [
    [d.ws === true ? 'Price to you' : 'Asking price', money(d.ask)],
    ['After Repair Value (ARV)', money(d.arv)],
    ['Repair budget', d.rep != null ? money(d.rep) + (d.self ? ' (self-perform)' : '') + tag('rep') : '—'],
    ['Hold period', d.hold ? esc(d.hold) + ' months' + tag('hold') : '—'],
    ['Buying costs / Selling costs', esc(d.cc1 ?? '?') + '%' + (src.cc1 !== src.cc2 ? tag('cc1') : '') + ' / ' + esc(d.cc2 ?? '?') + '%' + tag('cc2')],
    ['Carrying cost/mo', money(d.carry) + tag('carry')],
    ...(sharedFixedLoanFlag(d) ? [['Leverage check', '<span class="neg">' + sharedFixedLoanFlag(d) + '</span>']] : []),   // C2 §4A M2: the analyzer's flag travels with the deal
    ['Financing', (d.loanMode === 'pct' && d.loan > 0 && Math.abs((+d.ask || 0) * (Number.isFinite(d.levPurchase) ? d.levPurchase : 0) / 100 + (+d.rep || 0) * (Number.isFinite(d.levRehab) ? d.levRehab : 0) / 100 - d.loan) < 1) ? (Number.isFinite(d.levPurchase) ? d.levPurchase : 0) + '% of price + ' + (Number.isFinite(d.levRehab) ? d.levRehab : 0) + '% of rehab = ' + money(d.loan) + ' loan (est.)'   /* final review B: percentages only when they reproduce the stored loan */
      : d.loan > 0 ? money(d.loan) + ' fixed loan' : 'All cash'],   // 2026-12-10: the deal's financing mode travels with it
    // Track C: same presentation helper as the app — signal, not new math.
    ['Net profit (est.)', `<span class="${flipProfitClass(d.profit, d.target)}">${money(d.profit)}</span>`],
    ['Cash-on-Cash ROI (est.)', perc(d.roi)],
    [(d.self ? '75' : '70') + '% rule price', d.maxOffer != null ? money(Math.max(0, d.maxOffer)) : '—'],   // handoff 2026-12-24 F4: the result's name and its $0 floor; a reader never sees a negative price
    ['Total project cost incl. selling costs (est.)',
      (d.totalIn != null && d.sellCost != null) ? fmt(d.totalIn + d.sellCost) : '—'],
  ] : sharedRentalRows(deal.type, d);

  // SHARE-02 (owner phone audit 2026-12-21): the three headline figures come from the same builder as the Pipeline card
  // (dealStats.js), re-read from the saved analysis, so the names and the minus sign match the app; the rows below never
  // repeat them. The text stored with the deal is the fallback for a legacy record.
  const fresh = pendP ? pendingDealStats(deal.type, d, deal.stats) : freshDealStats(deal.type, d);
  const tiles = fresh || (Array.isArray(deal.stats) ? deal.stats : []);
  const stats = tiles.length
    ? `<div class="deal-stats" style="margin:10px 0 2px">${tiles.map(s =>
        `<div class="deal-stat"><div class="dsl">${escapeHtml(String(s.l ?? ''))}</div><div class="dsv${s.cls ? ' ' + escapeHtml(String(s.cls)) : ''}">${escapeHtml(String(s.v ?? ''))}</div></div>`).join('')}</div>`
    : '';
  // Wholesaler sharing (owner ruling 2026-12-21): a deal shared with its address hidden says so, in one line. The address
  // is not in what this page received at all (wholesale.js), so there is nothing here to uncover.
  const hidden = d.ws === true;
  const hiddenLine = hidden ? '<div class="shared-hidden" role="note">The sender has not shared the street address yet. Ask them for it when you are ready to move forward.</div>' : '';

  return `
    <div class="shared-tag">Shared deal — read-only</div>
    <div class="shared-card">
      <div class="shared-name">${escapeHtml(String(deal.name ?? 'Deal'))}</div>
      ${hidden ? hiddenLine : `<div class="shared-sub">${typeLabel}${d.addr ? ' · ' + escapeHtml(String(d.addr)) : ''}${placeLine(d, deal)}</div>`}
      <div class="deal-badge ${badgeCls}" style="display:inline-block">${escapeHtml(String((liveFlip ? liveFlip.verdict : pendP ? pendP.tag : deal.verdict) ?? ''))}</div>
      ${liveFlip && liveFlip.warnings.length ? liveFlip.warnings.map(w => `<div class="shared-warn" role="note" style="font-size:12px;line-height:1.45;color:var(--warn);margin-top:8px">${escapeHtml(w)}</div>`).join('') : ''}
      ${stats}
      ${bottomLineHTML(deal.type, d, sharedPending(deal.type, d))}
      <div class="detail-section" style="margin-top:12px">
        ${rows.map(([l, v]) => `<div class="detail-row"><span class="dl">${l}</span><span class="dv">${v}</span></div>`).join('')}
      </div>
      ${tagged ? '<div class="src-note">A tagged figure was DealFit’s estimate or starting value when this deal was analyzed, not a number the sender entered. Confirm it before relying on the result.</div>' : ''}
      <div class="shared-sub" style="margin:10px 0 0">Saved ${escapeHtml(String(deal.date ?? ''))}${deal.updated ? ' · Updated ' + escapeHtml(String(deal.updated)) : ''}</div>
    </div>
    <a class="shared-cta" href="index.html" data-open-deal="1">Run this deal yourself in DealFit, free</a>
  `;
}

// SHARE-02: a rental deal's own key inputs and results, per deal type, so a partner or buyer can judge it from this page.
// The three headline figures sit in the tiles above and are not repeated here. Figures that wait on taxes or insurance
// print "Pending", exactly as the Pipeline card does.
function sharedPendingPresentation(type, d) {
  try { return pendingPresentationFor(type, resultTaxStatus(d), resultInsuranceStatus(d)) || null; } catch { return null; }
}
function sharedPending(type, d) { return !!sharedPendingPresentation(type, d); }
function sharedRentalRows(type, d) {
  const pend = sharedPending(type, d), P = (v) => (pend ? 'Pending' : v), has = (v) => v != null && v !== '';
  const priceLabel = d.ws === true ? 'Price to you' : 'Price';
  if (type === 'ltr') return [
    [priceLabel, money(d.price)],
    ...(has(d.rent) ? [['Monthly rent', money(d.rent)]] : []),
    ...(d.rehab > 0 ? [['Repairs / make-ready', money(d.rehab)]] : []),
    ...(has(d.down) ? [['Down payment', esc(d.down) + '%']] : []),
    ...(has(d.loan) ? [['Loan (est.)', money(d.loan) + (d.ltv != null ? ' · ' + perc(d.ltv) + ' LTV' : '')]] : []),
    ...(has(d.NOI) ? [['Net operating income (est.)', P(money(d.NOI) + '/yr')]] : []),
    ...(has(d.capRate) ? [['Cap rate (est.)', P(perc(d.capRate))]] : []),
    ...(has(d.cashToClose) ? [['Cash to close (est.)', money(d.cashToClose)]] : []),
  ];
  if (type === 'brrr') return [
    [priceLabel, money(d.price)],
    ...(has(d.rehabTotal) ? [['Rehab incl. contingency', money(d.rehabTotal)]] : []),
    ...(has(d.arv) ? [['After Repair Value (ARV)', money(d.arv)]] : []),
    ...(has(d.allInCost) ? [['All-in cost (est.)', money(d.allInCost)]] : []),
    ...(has(d.refiLoan) ? [['Refinance loan (est.)', money(d.refiLoan)]] : []),
    ...(has(d.cashOut) ? [[refiCashStat(+d.cashOut).l + ' (est.)', money(Math.abs(+d.cashOut))]] : []),   // Aspire 05: a shortfall is cash needed, never a negative "cash out"
    ...(has(d.rent) ? [['Monthly rent', money(d.rent)]] : []),
    ...(has(d.cashFlowMo) ? [['Cash flow after refinance (est.)', P(money(d.cashFlowMo) + '/mo')]] : []),
  ];
  return [
    [priceLabel, money(d.price)],
    ...(has(d.rent) ? [['Gross rent at full occupancy', money(d.rent) + '/yr']] : []),
    ...(has(d.occ) ? [['Occupancy used', esc(d.occ) + '%']] : []),
    ...(d.rehab > 0 ? [['Repairs / make-ready', money(d.rehab)]] : []),
    ...(d.furnish > 0 ? [['Furnishing (one-time)', money(d.furnish)]] : []),
    ...(has(d.down) ? [['Down payment', esc(d.down) + '%']] : []),
    ...(has(d.noi) ? [['Net operating income (est.)', P(money(d.noi) + '/yr')]] : []),
    ...(has(d.debt) ? [['Loan payments (est.)', money(d.debt) + '/yr']] : []),
    ...(has(d.downAmt) ? [['Total cash in (est.)', money(d.downAmt)]] : []),
    ...(has(d.stressedCashflow) ? [['Stress-test cash flow (est.)', P(money(d.stressedCashflow) + '/yr')]] : []),
  ];
}

// Wave 2026-12-13: where the property is (its own City / State, when the address does not already say it) and, separately,
// whose benchmarks the analysis used — a market label is never presented as the property's location.
function placeLine(d, deal) {
  const st = String(d.state || '').trim().toUpperCase(), ci = String(d.city || '').trim();
  const place = ci && /^[A-Z]{2}$/.test(st) ? ci + ', ' + st : '';
  const addr = String(d.addr || '');
  const showPlace = place && !addr.toLowerCase().includes(ci.toLowerCase());
  const ml = deal.marketLabel ? String(deal.marketLabel) : '';
  return (showPlace ? ' · ' + escapeHtml(place) : '') + (ml && ml !== place ? (place ? ' · Benchmarks: ' : ' · ') + escapeHtml(ml) : '');
}

async function load() {
  const loading = document.getElementById('shared-loading');
  const missing = document.getElementById('shared-missing');
  const content = document.getElementById('shared-content');
  const token = new URLSearchParams(location.search).get('d') || '';
  const fail = () => { loading.style.display = 'none'; missing.style.display = 'block'; };
  // Mobile Phase 0: "could not reach the server" is not "this link is invalid".
  const offline = () => {
    loading.style.display = 'none';
    const o = document.getElementById('shared-offline');
    if (!o) { fail(); return; }
    o.style.display = 'block';
    const b = document.getElementById('shared-retry');
    if (b && !b.dataset.wired) { b.dataset.wired = '1'; b.addEventListener('click', () => { o.style.display = 'none'; loading.style.display = ''; load(); }); }
  };
  if (!/^[0-9a-f]{32}$/.test(token)) { fail(); return; }
  try {
    const { data, error, status } = await supabase.rpc('get_shared_deal', { p_token: token });
    if (error && isNetworkFailure(error, status)) { offline(); return; }
    if (error || !data || !data.ok || !data.deal) { fail(); return; }
    content.innerHTML = buildSharedDealHTML(data.deal);
    // 3.5.2 (owner phone check): the button opens the analyzer with THIS deal's inputs filled in, not a blank form. Only
    // what this page already received is handed over (type and saved inputs), through this tab's session storage; the app
    // reads it once (main.js openSharedDeal). If the browser refuses the storage, the app simply opens blank as before.
    const cta = content.querySelector('[data-open-deal]');
    if (cta) cta.addEventListener('click', () => { try { window.sessionStorage.setItem('dealfit.openShared', JSON.stringify({ type: data.deal.type, data: data.deal.data || {} })); } catch { /* opens blank */ } });
    loading.style.display = 'none';
    content.style.display = 'block';
  } catch (e) { if (isNetworkFailure(e)) offline(); else fail(); }
}

if (typeof document !== 'undefined' && document.getElementById('shared-loading')) {
  try { initPlatform({ canStepBack: () => false, requiredSheetOpen: () => false, authParams: AUTH_LINK_PARAMS }); } catch {}
  load();
}

// C2 §4A M2 (residual): the fixed-loan leverage check for a shared Fix & Flip deal (same rule as the analyzer and Pipeline card).
function sharedFixedLoanFlag(d) {
  try {
    if (!d || !(+d.loan > 0)) return '';
    const derived = (+d.ask || 0) * (Number.isFinite(d.levPurchase) ? d.levPurchase : 0) / 100 + (+d.rep || 0) * (Number.isFinite(d.levRehab) ? d.levRehab : 0) / 100;
    if (d.loanMode === 'pct' && Math.abs(derived - d.loan) < 1) return '';
    const nego = flipNegotiationGuidance({ ask: d.ask, arv: d.arv, rep: d.rep || 0, hold: d.hold, cc1: (d.cc1 ?? 2) / 100, cc2: (d.cc2 ?? 5) / 100, carry: d.carry, loan: d.loan, rate: d.rate ?? 0.10, points: d.points ?? 0.03, self: !!d.self, target: d.target });
    if (!nego) return '';
    const at = [['opening offer', nego.counter], ['walk-away price', nego.walkAway]].filter(([, P]) => P > 0 && d.loan > P + (d.rep || 0));
    return at.length ? 'The fixed loan would exceed purchase plus repairs at the ' + at.map(([w]) => w).join(' and the ') + ' \u2014 not a realistic loan (est.).' : '';
  } catch { return ''; }
}
