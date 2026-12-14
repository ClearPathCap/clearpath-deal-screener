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
import { initPlatform } from './platform.js';          // native-readiness: in the app, links open in the in-app browser and Back works here too
import { AUTH_LINK_PARAMS } from './signinCode.js';

const money = (v) => (v == null ? '—' : fmt(v));
const perc  = (v) => (v == null ? '—' : pct(v));

// Pure renderer, exported for the Node suite. Returns the content HTML for a
// whitelisted deal projection (never called with owner-private fields — the
// server already stripped them).
export function buildSharedDealHTML(deal) {
  const d = deal.data || {};
  const badgeCls = ['hot', 'warm', 'pass'].includes(deal.cls) ? deal.cls : 'warm';
  const typeLabel = deal.type === 'flip' ? 'Fix & Flip'
    : deal.type === 'ltr' ? 'Long-Term Rental' : deal.type === 'brrr' ? 'BRRRR' : 'Short-Term Rental';

  const rows = deal.type === 'flip' ? [
    ['Asking price', money(d.ask)],
    ['After Repair Value (ARV)', money(d.arv)],
    ['Repair budget', d.rep != null ? money(d.rep) + (d.self ? ' (self-perform)' : '') : '—'],
    ['Hold period', d.hold ? d.hold + ' months' : '—'],
    ['Buying costs / Selling costs', (d.cc1 ?? '?') + '% / ' + (d.cc2 ?? '?') + '%'],
    ['Carrying cost/mo', money(d.carry)],
    ...(sharedFixedLoanFlag(d) ? [['Leverage check', '<span class="neg">' + sharedFixedLoanFlag(d) + '</span>']] : []),   // C2 §4A M2: the analyzer's flag travels with the deal
    ['Financing', (d.loanMode === 'pct' && d.loan > 0 && Math.abs((+d.ask || 0) * (Number.isFinite(d.levPurchase) ? d.levPurchase : 0) / 100 + (+d.rep || 0) * (Number.isFinite(d.levRehab) ? d.levRehab : 0) / 100 - d.loan) < 1) ? (Number.isFinite(d.levPurchase) ? d.levPurchase : 0) + '% of price + ' + (Number.isFinite(d.levRehab) ? d.levRehab : 0) + '% of rehab = ' + money(d.loan) + ' loan (est.)'   /* final review B: percentages only when they reproduce the stored loan */
      : d.loan > 0 ? money(d.loan) + ' fixed loan' : 'All cash'],   // 2026-12-10: the deal's financing mode travels with it
    // Track C: same presentation helper as the app — signal, not new math.
    ['Net profit (est.)', `<span class="${flipProfitClass(d.profit, d.target)}">${money(d.profit)}</span>`],
    ['Cash-on-Cash ROI (est.)', perc(d.roi)],
    ['Max offer (' + (d.self ? '75' : '70') + '% rule)', money(d.maxOffer)],
    ['Total project cost incl. selling costs (est.)',
      (d.totalIn != null && d.sellCost != null) ? fmt(d.totalIn + d.sellCost) : '—'],
  ] : [
    // Non-flip types share the compact headline set the pipeline card shows.
    ['Price', money(d.price)],
    ...(d.dscr != null ? [['DSCR (est.)', Number(d.dscr).toFixed(2)]] : []),
    ...(d.coc  != null ? [['Cash-on-cash (est.)', perc(d.coc)]] : []),
    ...(d.cashFlowMo != null ? [['Cash flow (est.)', money(d.cashFlowMo) + '/mo']] : []),
    ...(d.cashflow   != null ? [['Cash flow (est.)', money(d.cashflow) + '/yr']] : []),
  ];

  const stats = Array.isArray(deal.stats) && deal.stats.length
    ? `<div class="deal-stats" style="margin:10px 0 2px">${deal.stats.map(s =>
        `<div class="deal-stat"><div class="dsl">${escapeHtml(String(s.l ?? ''))}</div><div class="dsv">${escapeHtml(String(s.v ?? ''))}</div></div>`).join('')}</div>`
    : '';

  return `
    <div class="shared-tag">Shared deal — read-only</div>
    <div class="shared-card">
      <div class="shared-name">${escapeHtml(String(deal.name ?? 'Deal'))}</div>
      <div class="shared-sub">${typeLabel}${d.addr ? ' · ' + escapeHtml(String(d.addr)) : ''}${placeLine(d, deal)}</div>
      <div class="deal-badge ${badgeCls}" style="display:inline-block">${escapeHtml(String(deal.verdict ?? ''))}</div>
      ${stats}
      <div class="detail-section" style="margin-top:12px">
        ${rows.map(([l, v]) => `<div class="detail-row"><span class="dl">${l}</span><span class="dv">${v}</span></div>`).join('')}
      </div>
      <div class="shared-sub" style="margin:10px 0 0">Saved ${escapeHtml(String(deal.date ?? ''))}${deal.updated ? ' · Updated ' + escapeHtml(String(deal.updated)) : ''}</div>
    </div>
    <a class="shared-cta" href="index.html">Analyze your own deals free with DealFit</a>
  `;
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
