// ─── Share: app + deal ────────────────────────────────────────────────────────

import { fmt, pct } from './format.js';
import { getDeals, pipelineSaveInFlight } from './storage.js';
import { toStored, isAddressHidden } from './wholesale.js';
import { repIsEstimate } from './dealStats.js';   // handoff 2026-12-24 F3
import { flipVerdictFromSaved } from './finance.js';   // review round 13: a saved flip's headline by today's rules
import { supabase } from './supabaseClient.js';
import { noteServerResult, serverUnreachable } from './connectivity.js';
import { resultInsuranceStatus, resultTaxStatus, pendingPresentationFor } from './insuranceReadiness.js';
import { canShare, share as platformShare, isNative, PUBLIC_ORIGIN } from './platform.js';   // native-readiness: the OS share sheet on the web AND in the app

// NOTE: Phase 1 will hard-code APP_URL to the deployed domain.
// Wave 5 (SR-7 testability): guard the top-level `location` read so the pure
// summary builder below is importable by the Node test suite.
// Native-readiness: inside the app location.href is the bundle (capacitor://localhost/…,
// https://localhost/…), which opens nothing for a recipient — links point at the site.
const APP_URL = isNative() ? PUBLIC_ORIGIN + '/' : (typeof location !== 'undefined' ? location.href : '').split('#')[0];

// Local modal helpers
// Track A2: modals must go through the central lock-aware helpers (body
// scroll-lock + restore + scroll reset). window.openModal is published by
// main.js; the bare-class fallback keeps Node test harnesses working.
const openModal  = id => (window.openModal  || (i => document.getElementById(i).classList.add('active')))(id);
const closeModal = id => (window.closeModal || (i => document.getElementById(i).classList.remove('active')))(id);

// ─── Share app ────────────────────────────────────────────────────────────────

// UX-wave hardening ruling 2: the app-level share follows the same governed
// behavior as the deal path — the OS share sheet where supported, and a clean
// fallback (WhatsApp / Email / Copy Link) everywhere else. The sms: protocol
// and its phone-number prompt are gone from this path too, so no share surface
// can reach the Windows "Open Pick an app?" dead end.
export async function openShareApp() {
  const msg = 'Check out DealFit by Clear Path Capital — it analyzes real estate deals in seconds: ' + APP_URL;
  if (canNativeShare()) {
    try {
      await platformShare({ title: 'DealFit by Clear Path Capital',
        text: 'Check out DealFit by Clear Path Capital — it analyzes real estate deals in seconds.', url: APP_URL });
      return;
    } catch { /* dismissed or rejected payload — offer the fallback */ }
  }
  const opts = [
    {
      icon: shareIconSVG('whatsapp'), name: 'WhatsApp', desc: 'Share via WhatsApp',
      href: 'https://wa.me/?text=' + encodeURIComponent(msg),
    },
    {
      icon: shareIconSVG('email'), name: 'Email', desc: 'Email this app to someone',
      href: 'mailto:?subject=' + encodeURIComponent('DealFit by Clear Path Capital') + '&body=' + encodeURIComponent(msg),
    },
    {
      icon: shareIconSVG('copy'), name: 'Copy Link', desc: 'Paste anywhere',
      action: () => { navigator.clipboard.writeText(APP_URL); window.showToast && window.showToast('Link copied'); closeModal('modal-share-app'); },
    },
  ];

  document.getElementById('share-app-options').innerHTML = opts.map((o, i) => renderShareOpt(o, i, 'app')).join('');
  window._shareAppOpts = opts;
  openModal('modal-share-app');
}

// ─── Share deal (UX wave finding 5) ──────────────────────────────────────────
// PROVEN: the old flow led with an sms: protocol — on desktop Windows/Chrome
// that dead-ends in an "Open Pick an app?" dialog, and on mobile it bypassed
// the OS share sheet's contact picker. The redesign:
//   A. navigator.share environments → the OS share sheet directly (Messages,
//      recent contacts, Mail — whatever the OS exposes). No contacts access.
//   B. everywhere else → a clean fallback: Copy Share Link / Text message (copies the message) / WhatsApp / Email /
//      Copy Deal Summary. The sms: protocol is GONE from the deal path.
// The message is concise opportunity copy carrying a deal-specific read-only
// link (server-minted opaque token, migration 0014) instead of the analysis
// dump; the recipient views the deal without an account.

// Where the read-only viewer lives, derived the same guarded way as APP_URL.
const SHARE_VIEW_URL = APP_URL.replace(/[^/]*$/, '') + 'shared.html';

// Pure message builder (exported for tests). With a url: the full opportunity
// message. Without (native share carries the url separately): the same copy
// with the tap cue — recipients were opening the text and stopping because
// nothing told them the link IS the deal. "Tap", not "Click": these arrive in
// Messages on a phone. Region comes from the market stamped on the deal at
// save time; legacy deals without one just omit it.
export function buildShareMessage(d, url) {
  // Wave 2026-12-13: the property's own City / State come first — a market's label names the benchmarks used, not where the
  // property is (a Rock Hill, SC deal on Charlotte benchmarks was shared as an opportunity "in Charlotte, NC").
  const x = (d && d.data) || {}, st = String(x.state || '').trim().toUpperCase(), ci = String(x.city || '').trim();
  const place = ci && /^[A-Z]{2}$/.test(st) ? ci + ', ' + st : d.marketLabel;
  const region = place ? ' in ' + place : '';
  const lines = ['Potential investment opportunity' + region, '', d.name];
  // Owner request 2026-12-25: the cue no longer leans on the name "DealFit", which means nothing to someone who has never
  // heard of it. It says what the link holds and that opening it asks for nothing.
  if (url) lines.push('', 'See the numbers here. Free to view, no sign-up:', url);
  else lines.push('', 'Tap the link to see the numbers. Free to view, no sign-up.');
  return lines.join('\n');
}

export async function shareDeal(id) {
  // 3.5.0 wholesaler sharing: everything a share SENDS (the message, its title, the email subject, the summary text) is built
  // from the deal as the link holder will see it. For a deal whose address is hidden that is the neutral name with no
  // address (wholesale.js toStored); every other deal is unchanged.
  // A change still on its way to the server (a hide above all) must land before a link goes out.
  if (pipelineSaveInFlight()) { window.showToast && window.showToast('Still saving your last change. Tap Share again in a moment.', 3200); return; }
  const own = getDeals().find(d => d.id === id);
  if (!own) return;
  // The owner's notes ride on the summary text; on a hidden-address deal they stay home (they often name the street or seller).
  // 3.5.1: the same for any deal handled through "Share as a wholesaler" (a private contract price on record, or the address
  // shown from that sheet): the notes of a wholesaler's deal are their own working notes, whatever the address choice.
  const wsDeal = !!(own.priv && (own.priv.contract > 0 || own.priv.shown === true));
  const deal = isAddressHidden(own) ? { ...toStored(own), notes: '' } : (wsDeal ? { ...own, notes: '' } : own);

  // Mint (or re-fetch — idempotent) the deal's opaque share link.
  let url = null;
  try {
    const { data, error, status } = await supabase.rpc('create_deal_share', { p_deal_id: id });
    noteServerResult('share', { ok: !error, error, status });
    if (!error && data && data.ok && data.token) url = SHARE_VIEW_URL + '?d=' + data.token;
  } catch (e) { noteServerResult('share', { error: e }); /* link unavailable — fall back to summary sharing below */ }

  // A. Native share sheet — the OS owns contact/app selection.
  if (canNativeShare() && url) {
    try {
      await platformShare({ title: deal.name, text: buildShareMessage(deal, null), url });
      return;
    } catch { /* user dismissed the sheet, or payload rejected — offer the fallback */ }
  }

  // B. Fallback (desktop, no navigator.share, or no link): no sms: anywhere.
  const fullMsg = url
    ? buildShareMessage(deal, url)
    : buildDealSummaryText(deal) + '\n\nAnalyzed with DealFit: ' + APP_URL;
  if (!url) window.showToast && window.showToast(serverUnreachable() ? 'No connection — a share link can’t be made right now, so this shares the summary text instead.' : 'Share link unavailable right now — sharing the summary instead.');
  const opts = [
    url ? {
      icon: shareIconSVG('copy'), name: 'Copy Share Link', desc: isAddressHidden(own) ? 'A read-only view. The address is hidden' : 'A read-only view of this deal',
      action: () => { navigator.clipboard.writeText(url); window.showToast && window.showToast('Share link copied'); closeModal('modal-share-deal'); },
    } : null,
    // Handoff 2026-12-24 F8 (owner: "Yes, build them"): a deal can go out by text or WhatsApp from this sheet too. Text copies the
    // ready-to-send message for the person's own texting app: the sms: protocol stays out of this path (on a Windows desktop it
    // dead-ends in "Pick an app", UX wave finding 5), and a phone reaches Messages through the share sheet above.
    {
      icon: shareIconSVG('copy'), name: 'Text message', desc: 'Copies a ready-to-send message. Paste it into your texting app',
      // Review round 12: copying is all this row does, so it says "copied" only once the copy has happened.
      action: () => { const done = (ok) => { window.showToast && window.showToast(ok ? 'Message copied. Paste it into your texting app.' : 'Couldn’t copy the message. Use Copy Share Link instead.', 3200); closeModal('modal-share-deal'); };
        try { Promise.resolve(navigator.clipboard.writeText(fullMsg)).then(() => done(true), () => done(false)); } catch { done(false); } },
    },
    {
      icon: shareIconSVG('whatsapp'), name: 'WhatsApp', desc: 'Pick the contact in WhatsApp',
      href: 'https://wa.me/?text=' + encodeURIComponent(fullMsg),
    },
    {
      icon: shareIconSVG('email'), name: 'Email', desc: 'Send to your partner or lender',
      href: 'mailto:?subject=' + encodeURIComponent('Deal: ' + deal.name) + '&body=' + encodeURIComponent(fullMsg),
    },
    {
      icon: shareIconSVG('copy'), name: 'Copy Deal Summary', desc: 'Full analysis text, paste in any app',
      action: () => { navigator.clipboard.writeText(buildDealSummaryText(deal) + (url ? '\n\nView the deal: ' + url : '')); window.showToast && window.showToast('Summary copied'); closeModal('modal-share-deal'); },
    },
  ].filter(Boolean);

  document.getElementById('share-deal-options').innerHTML = opts.map((o, i) => renderShareOpt(o, i, 'deal')).join('');
  window._shareDealOpts = opts;
  openModal('modal-share-deal');
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

// Wave 5 · SR-7: every analyzer type gets its own honest branch. The baseline
// version branched only `flip` vs everything-else-as-STR, so LTR and BRRR deals
// shared as "SHORT-TERM RENTAL ANALYSIS" with `undefined% occ.` — reachable by
// any Investor/Pro sharing a saved LTR/BRRR deal. Exported for the Node suite
// (tests/share.test.mjs); pure — no DOM/location access.
export function buildDealSummaryText(d) {
  const data  = d.data || {};
  // Phase A: unresolved insurance on LTR/BRRR deals — the shared text must not
  // expose finite insurance-dependent values or the positive verdict headline.
  const insStatus     = resultInsuranceStatus(data);
  const taxSt         = resultTaxStatus(data); // F-5/F-6: blank expenses pend shared text
  const pendP         = pendingPresentationFor(d.type, taxSt, insStatus);
  const unresolvedIns = !!pendP;
  // Review round 13, finding 1: a flip's headline is re-derived from its saved inputs (the stored text is the fallback), so a deal
  // saved under earlier rules does not send an old walk-away line beside today's figures. Its warnings follow the figures (finding 2).
  const liveFlip      = d.type === 'flip' ? flipVerdictFromSaved(data) : null;
  const headline      = pendP ? pendP.tag : String(liveFlip ? liveFlip.verdict : d.verdict).toUpperCase();
  // Never let a missing field print as "undefined" in someone's message thread.
  const money = (v) => (v == null ? 'n/a' : fmt(v));
  const perc  = (v) => (v == null ? 'n/a' : pct(v));
  const dscrS = (v) => (v == null ? 'n/a' : Number(v).toFixed(2));
  const pend  = (s, v) => (unresolvedIns ? 'Pending' : s(v));
  const lines = ['🏠 ' + d.name + ' — ' + headline];
  if (data.addr) lines.push('📍 ' + data.addr);
  lines.push('');
  if (d.type === 'flip') {
    lines.push('FIX & FLIP ANALYSIS');
    lines.push((data.ws === true ? 'Price to you: ' : 'Asking: ') + money(data.ask) + '  |  ARV: ' + money(data.arv));
    lines.push('Repairs: ' + money(data.rep) + (data.self ? ' (self-perform)' : '') + (repIsEstimate(data) ? ' (planning estimate)' : ''));
    { const d = data; lines.push('Financing: ' + ((d.loanMode === 'pct' && d.loan > 0 && Math.abs((+d.ask || 0) * (Number.isFinite(d.levPurchase) ? d.levPurchase : 0) / 100 + (+d.rep || 0) * (Number.isFinite(d.levRehab) ? d.levRehab : 0) / 100 - d.loan) < 1) ? (Number.isFinite(d.levPurchase) ? d.levPurchase : 0) + '% of price + ' + (Number.isFinite(d.levRehab) ? d.levRehab : 0) + '% of rehab = ' + money(d.loan) + ' loan (est.)' : d.loan > 0 ? money(d.loan) + ' fixed loan' : 'All cash')); }   // 2026-12-10: the financing mode travels with the deal
    lines.push('Profit: ' + money(data.profit) + '  |  ROI: ' + perc(data.roi));
    lines.push((data.self ? '75' : '70') + '% rule price (a rule of thumb): ' + money(Math.max(0, data.maxOffer)));   // 2026-12-25: a cross-check, not the max offer; never below $0
    if (liveFlip) for (const w of liveFlip.warnings) lines.push('Note: ' + w);
  } else if (d.type === 'ltr') {
    // Every LTR headline stat is insurance-dependent (matches pendingDealStats).
    lines.push('LONG-TERM RENTAL (DSCR) ANALYSIS');
    if (data.price != null) lines.push('Price: ' + money(data.price));
    lines.push('DSCR: ' + pend(dscrS, data.dscr));
    lines.push('Cash-on-cash: ' + pend(perc, data.coc));
    lines.push('Cash flow: ' + pend(money, data.cashFlowMo) + '/mo');
    if (data.util > 0) lines.push('Owner-paid utilities: ' + money(data.util) + '/yr');
  } else if (d.type === 'brrr') {
    // BRRR keeps its refi math; only DSCR is insurance-dependent (matches
    // pendingDealStats).
    lines.push('BRRRR ANALYSIS');
    if (data.price != null) lines.push('Price: ' + money(data.price));
    lines.push('DSCR: ' + pend(dscrS, data.dscr));
    const cashWaits = data.waitMonths > 0;   // Aspire 05: with months rented before the refinance, the cash figures wait on taxes and insurance too
    // Review round 16: cash that came back out keeps its own name here too (a rewrite had printed it as a negative "cash left").
    lines.push(cashWaits && unresolvedIns ? 'Cash left in deal: Pending' : data.capitalLeft < 0 ? 'Cash back out: ' + money(-data.capitalLeft) : 'Cash left in deal: ' + money(data.capitalLeft));   // PIPE-09: the analyzer's name
    // Aspire 05: a refinance that needs cash says so in dollars; a negative "cash recovered" told the reader nothing.
    lines.push(data.cashOut <= -0.5 ? 'Cash needed at refinance: ' + money(-data.cashOut) : 'Cash recovered: ' + (data.cashInvested <= 0 ? 'n/a' : cashWaits ? pend(perc, data.cashRecoveredPct) : perc(data.cashRecoveredPct)));
    if (cashWaits && Number.isFinite(data.preRefiCashFlow)) lines.push('Rental cash flow before the refinance (' + (Math.round(data.waitMonths * 10) / 10) + ' mo, assumes renting starts when the rehab is done): ' + pend(money, data.preRefiCashFlow));
    if (data.util > 0) lines.push('Owner-paid utilities: ' + money(data.util) + '/yr');
  } else {
    lines.push('SHORT-TERM RENTAL ANALYSIS');
    lines.push('Price: ' + money(data.price) + '  |  Down: ' + (data.down == null ? 'n/a' : data.down + '%'));
    lines.push('Gross rent: ' + money(data.rent) + ' @ ' + (data.occ == null ? 'n/a' : data.occ + '%') + ' occ.');
    lines.push('Cash flow: ' + pend(money, data.cashflow) + '/yr');
    lines.push('Cash-on-cash: ' + pend(perc, data.coc) + '  |  Cap rate: ' + pend(perc, data.capRate));
    if (data.util > 0) lines.push('Owner-paid utilities: ' + money(data.util) + '/yr');
    if (data.hoa > 0) lines.push('HOA: ' + money(data.hoa) + '/mo');   // Wave A · A2
  }
  if (d.notes) { lines.push(''); lines.push('Notes: ' + d.notes); }
  return lines.join('\n');
}

function renderShareOpt(o, i, kind) {
  if (o.href) {
    return `<a class="share-opt" href="${o.href}" target="_blank" rel="noopener">
      <div class="share-icon">${o.icon}</div>
      <div class="share-info"><div class="share-name">${o.name}</div><div class="share-desc">${o.desc}</div></div>
    </a>`;
  }
  // Review round 12: a row that acts (copy) is a button to a keyboard and a screen reader, as the link rows already are links.
  return `<div class="share-opt accent" role="button" tabindex="0" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click();}" onclick="(window._share${kind === 'app' ? 'App' : 'Deal'}Opts[${i}].action())">
    <div class="share-icon">${o.icon}</div>
    <div class="share-info"><div class="share-name">${o.name}</div><div class="share-desc">${o.desc}</div></div>
  </div>`;
}

// Web: navigator.share exactly as before; app: the Share plugin (platform.js).
function canNativeShare() { return canShare(); }

// UX-wave hardening ruling 2: promptPhoneAndSend (the sms: launcher) is GONE —
// both share paths now route through the OS share sheet or the clean fallbacks
// above. The OS, not DealFit, owns contact and messaging-app selection.

function shareIconSVG(type) {
  const icons = {
    native:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13"/></svg>',
    whatsapp: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M17.5 14.4c-.3-.2-1.8-.9-2.1-1-.3-.1-.5-.2-.7.2s-.8 1-1 1.2c-.2.2-.4.2-.7.1-2-.9-3.4-3.1-3.5-3.2-.1-.3 0-.5.1-.6l.5-.6c.1-.2.2-.3.3-.5s0-.4 0-.5c-.1-.1-.7-1.6-.9-2.2-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5 0-.8.3s-1 1-1 2.5 1 2.9 1.2 3.1c.1.2 2 3.1 4.9 4.4 2.9 1.2 2.9.8 3.4.7.5-.1 1.7-.7 1.9-1.4.2-.6.2-1.2.2-1.3-.1-.1-.3-.2-.5-.3z"/><path d="M12 2C6.5 2 2 6.5 2 12c0 1.7.4 3.3 1.2 4.7L2 22l5.4-1.4C8.7 21.5 10.3 22 12 22c5.5 0 10-4.5 10-10S17.5 2 12 2zm0 18c-1.5 0-3-.4-4.3-1.2l-.3-.2-3.2.8.9-3.1-.2-.3C4.1 14.7 3.7 13.4 3.7 12 3.7 7.4 7.4 3.7 12 3.7c4.6 0 8.3 3.7 8.3 8.3 0 4.6-3.7 8-8.3 8z"/></svg>',
    email:    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2zM22 6l-10 7L2 6"/></svg>',
    copy:     '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  };
  return icons[type] || '';
}
