// ─── The bottom line of a saved deal (Pipeline card and shared page) ─────────────────────────────────────────────────
// 3.5.2 (owner phone check 2026-12-22): "I cannot plainly see how much this deal would cost me ... there needs to be an
// easy to understand bottom line. total funding requested, total cash to close, monthly cost ... what this will cost me
// and what my profit range would look like." One short block, the same four answers for every strategy, in plain words:
// the loan, the cash, the monthly cost, and what is left. Presentation only: every figure is re-read from the saved
// analysis or is simple arithmetic on figures saved with it (never a new estimate), and every one is marked "(est.)".
// A record that lacks a figure leaves that row out. Pure: no DOM, no network.
import { fmt, escapeHtml } from './format.js';
import { moText } from './dealStats.js';
import { resultInsuranceStatus, resultTaxStatus, pendingPresentationFor } from './insuranceReadiness.js';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);
const r0 = (v) => Math.round(v);

// `pending`: the analysis is waiting on taxes or insurance (the card prints "Pending" for the figures that depend on them).
export function bottomLine(type, data, pending) {
  const d = data || {}, rows = [], P = !!pending;
  const add = (l, v, sub) => rows.push(sub ? { l, v, sub } : { l, v });
  if (type === 'flip') {
    if (!fin(d.ask) || !fin(d.profit)) return [];
    add('Loan needed (est.)', d.loan > 0 ? fmt(d.loan) : 'None, all cash');
    if (fin(d.cashIn)) add('Cash you need (est.)', fmt(d.cashIn), d.loan > 0 ? 'your part of the purchase and repairs, plus costs until it sells' : 'the purchase, the repairs and the costs until it sells');
    if (fin(d.carry) && d.hold > 0) {
      const int = fin(d.loanInt) && d.loanInt > 0 ? d.loanInt / d.hold : 0;
      add('Monthly cost while you hold it (est.)', fmt(r0(d.carry + int)), (int > 0 ? 'holding costs ' + fmt(r0(d.carry)) + ' + loan interest ' + fmt(r0(int)) + ', for ' : 'holding costs, for ') + r0(d.hold) + ' months');
    }
    add('Profit when it sells (est.)', fmt(d.profit), fin(d.stressedProfit) && d.stressedProfit !== d.profit ? fmt(d.stressedProfit) + ' if things go worse' : '');
    return rows;
  }
  if (type === 'ltr') {
    if (!fin(d.price) || !fin(d.loan)) return [];
    add('Loan needed (est.)', d.loan > 0 ? fmt(d.loan) : 'None, all cash');
    if (fin(d.cashToClose)) add('Cash to close (est.)', fmt(d.cashToClose), (d.loan > 0 ? 'down payment, loan and closing costs' : 'the full price and closing costs') + (d.rehab > 0 ? ', repairs' : ''));
    // User test 2026-12-27: rent less monthly cost did not equal what is left, because the allowance for empty months was not shown.
    if (fin(d.EGI) && fin(d.rentYr) && d.rentYr > 0) add('Rent to count on (est.)', fmt(r0(d.EGI / 12)), fmt(r0(d.rentYr / 12)) + ' a month' + (d.rentYr - d.EGI > 0.5 ? ', less ' + fmt(r0((d.rentYr - d.EGI) / 12)) + ' set aside for empty months' : ''));
    if (fin(d.EGI) && fin(d.cashFlowYr) && fin(d.debtYr)) {
      const out = (d.EGI - d.cashFlowYr) / 12, pay = d.debtYr / 12;
      add('Monthly cost (est.)', P ? 'Pending' : fmt(r0(out)), P ? 'waiting on taxes or insurance' : (pay > 0 ? 'loan payment ' + fmt(r0(pay)) + ' + taxes, insurance, upkeep and reserves ' + fmt(r0(out - pay)) : 'taxes, insurance, upkeep and reserves'));
    }
    if (fin(d.cashFlowMo)) add('Left over each month (est.)', P ? 'Pending' : fmt(r0(d.cashFlowMo)), P ? '' : fmt(r0(d.cashFlowMo * 12)) + ' a year, after every cost above');
    return rows;
  }
  if (type === 'brrr') {
    if (!fin(d.price) || !fin(d.refiLoan)) return [];
    add('Loan to buy and repair (est.)', d.acqLoan > 0 ? fmt(d.acqLoan) : 'None, all cash');
    // When the refinance does not cover the first loan and its costs, the rest is cash too: say so (review, 2026-12-22).
    // Aspire 05 (owner ruling 2026-12-26: count the rent): when the seasoning is longer than the rehab, the months in between
    // are rental months and their cash flow is inside this figure. Say so, with the assumption it rests on. Only a deal
    // analyzed since then carries `waitMonths`; an earlier one counted none and gets no such line.
    // Review round 16: a surplus is income and gets its own row below; it is never taken off this figure, which is cash that
    // must be on hand before any rent arrives. Only interest the rent does not cover is inside it.
    const w = fin(d.waitMonths) && d.waitMonths > 0 && fin(d.preRefiCashFlow) ? d.waitMonths : 0;
    const cf = w ? d.preRefiCashFlow : 0;
    const span = moText(w) + (moText(w) === '1' ? ' month' : ' months') + ' before the refinance', assume = 'assumes renting starts when the rehab is done';
    const waited = w && cf <= -0.5 ? 'including ' + fmt(-cf) + ' the rent does not cover in the ' + span + '; ' + assume : '';
    const more = fin(d.cashOut) && d.cashOut <= -0.5 ? 'plus ' + fmt(-d.cashOut) + ' more at the refinance' : '';
    const cashP = P && w > 0;   // that rent waits on taxes and insurance, and so does every cash figure it feeds
    // Follow-up wave 2026-12-26: a purchase loan at or above the whole cost means none of the investor's own cash is needed
    // before the refinance. Say so; this row used to print a negative amount of cash "needed".
    const none = d.cashInvested <= 0 ? 'the purchase loan covers the whole cost' : '';
    if (fin(d.cashInvested)) add('Cash you need before the refinance (est.)', cashP ? 'Pending' : none ? 'None' : fmt(d.cashInvested), cashP ? 'waiting on taxes or insurance' : [none, more, waited].filter(Boolean).join('; '));
    if (w && cf > -0.5) add('Rental cash flow before the refinance (est.)', cashP ? 'Pending' : fmt(cf), cashP ? 'waiting on taxes or insurance' : 'in the ' + span + '; ' + assume);
    add('Refinance loan (est.)', fmt(d.refiLoan), cashP ? '' : fin(d.capitalLeft) ? (d.capitalLeft < 0 ? fmt(-d.capitalLeft) + ' comes back to you beyond what you put in' : fmt(d.capitalLeft) + ' of your cash stays in the deal') : '');
    if (fin(d.refiDebtYr)) add('Loan payment after the refinance (est.)', fmt(r0(d.refiDebtYr / 12)) + ' a month');
    if (fin(d.cashFlowMo)) add('Left over each month (est.)', P ? 'Pending' : fmt(r0(d.cashFlowMo)), P ? 'waiting on taxes or insurance' : 'after empty months, the loan payment, taxes, insurance, upkeep and reserves');
    return rows;
  }
  // Short-term rental
  if (!fin(d.price)) return [];
  // The loan the analysis used. A record saved before 3.5.2 has no `loan`, and its `down` is 0 both for a typed 0 and for a
  // box left blank (which the analysis ran at 20%): that row is left out for such a record, never guessed (review, 2026-12-22).
  const loan = fin(d.loan) ? d.loan : (d.down > 0 ? d.price * (1 - d.down / 100) : null);
  if (loan != null) add('Loan needed (est.)', loan > 0 ? fmt(r0(loan)) : 'None, all cash');
  if (fin(d.downAmt)) add('Cash you need (est.)', fmt(d.downAmt), 'down payment' + (d.furnish > 0 ? ', furnishing' : '') + (d.rehab > 0 ? ', repairs' : '') + ' and any loan and closing costs');
  if (fin(d.rent) && fin(d.occ) && fin(d.noi) && fin(d.debt)) {
    const occ = d.occ > 0 ? d.occ : 65;   // the analysis's own rule for a blank occupancy box (rental.js)
    const run = (d.rent * occ / 100 - d.noi) / 12, pay = d.debt / 12;
    add('Income to count on (est.)', fmt(r0(d.rent * occ / 1200)), 'a month, booked ' + r0(occ) + '% of the time');
    add('Monthly cost (est.)', P ? 'Pending' : fmt(r0(run + pay)), P ? 'waiting on taxes' : (pay > 0 ? 'loan payment ' + fmt(r0(pay)) + ' + ' : '') + 'fees, taxes, upkeep and other running costs' + (pay > 0 ? ' ' + fmt(r0(run)) : ''));
  }
  if (fin(d.cashflow)) add('Left over each year (est.)', P ? 'Pending' : fmt(r0(d.cashflow)), P ? '' : 'about ' + fmt(r0(d.cashflow / 12)) + ' a month' + (fin(d.stressedCashflow) ? '; ' + fmt(r0(d.stressedCashflow)) + ' a year if things go worse' : ''));
  return rows;
}

export function bottomLineHTML(type, data, pending) {
  let rows; try { rows = bottomLine(type, data, pending); } catch { rows = []; }
  if (!rows.length) return '';
  return `<div class="bl-box"><div class="bl-title">Bottom line</div>${rows.map((r) =>
    `<div class="bl-row"><div class="bl-top"><span class="bl-l">${escapeHtml(String(r.l))}</span><span class="bl-v">${escapeHtml(String(r.v))}</span></div>${r.sub ? `<div class="bl-sub">${escapeHtml(String(r.sub))}</div>` : ''}</div>`).join('')}
    <div class="bl-foot">Estimates from this analysis, not a loan offer. Final terms come from the lender.</div></div>`;
}

// 3.5.4 (owner, 2026-12-22: "Yes, add it"): the same block on the four analyzer result screens, right under the headline
// figures, so the answers are there before a deal is saved. Called by each analyzer once its result exists. The block's
// own container is made on first use (no markup of its own in index.html). Never throws: a result screen must not fail
// because of it.
export function bottomLinePending(type, data) {
  try { return !!pendingPresentationFor(type, resultTaxStatus(data), resultInsuranceStatus(data)); } catch { return false; }
}
// User test 2026-12-27: a BRRRR was called "Not a deal" on a rent the person never typed and never saw. The figures still at DealFit's
// starting value are named next to the answer, the rent first. Screen only: nothing is stored and no figure changes.
const MONEY = (v) => fmt(Number(String(v).replace(/,/g, '')) || 0);
const MANAGE = (p) => (v) => { const t = document.getElementById(p + 'self-manage-toggle'); return t && t.checked ? '' : v + '% for a manager'; };
const FILLED_IN = {
  ltr: [['l-vac', (v) => v + '% for empty months'], ['l-down', (v) => v + '% down'], ['l-rate', (v) => 'a ' + v + '% loan rate'], ['l-pm', MANAGE('l-')], ['l-maint', (v) => v + '% upkeep'], ['l-capex', (v) => v + '% for big repairs']],
  brrr: [['b-contingency', (v) => v + '% extra on the repairs'], ['b-hold', (v) => v + ' months of work'], ['b-refiltv', (v) => 'a refinance loan of ' + v + '% of the value'], ['b-pm', MANAGE('b-')], ['b-maint', (v) => v + '% upkeep'], ['b-capex', (v) => v + '% for big repairs']],
  rental: [['v-occ', (v) => 'booked ' + v + '% of the time'], ['v-down', (v) => v + '% down'], ['v-tax', (v) => MONEY(v) + ' a year for taxes and insurance'], ['v-maint', (v) => MONEY(v) + ' for upkeep'], ['v-util', (v) => MONEY(v) + ' for utilities you pay']],
};
export function showAssumed(type, rent) {
  try {
    const card = document.getElementById(type + '-verdict'), id = type + '-rent-source';
    if (!card || !card.insertAdjacentElement) return;
    const mine = (e) => !!(e && e.dataset && (e.dataset.userEdited || (e.dataset.fromSaved && e.dataset.fromSaved === e.value))),   // typed, or left by a saved deal
      box = type === 'ltr' ? document.getElementById('l-rent') : type === 'brrr' ? document.getElementById('b-rent') : null;
    const rentAssumed = !!box && !mine(box) && fin(rent) && rent > 0;
    const rest = (FILLED_IN[type] || []).map(([i, say]) => { const e = document.getElementById(i); return e && !mine(e) && String(e.value).trim() !== '' ? say(String(e.value).trim()) : ''; }).filter(Boolean);
    let line = document.getElementById(id);
    if (!line) { if (!rentAssumed && !rest.length) return; line = document.createElement('p'); line.id = id; line.className = 'rent-source'; card.insertAdjacentElement('afterend', line); }
    line.hidden = !rentAssumed && !rest.length;
    if (line.classList) line.classList.toggle('is-rent', rentAssumed);
    line.textContent = (rentAssumed ? 'This uses ' + fmt(rent) + ' a month in rent, DealFit\u2019s starting figure for your market. You did not enter it. ' : '')
      + (rest.length ? 'DealFit ' + (rentAssumed ? 'also ' : '') + 'filled in: ' + rest.join(', ') + '. Check the boxes above and change any that differ. ' : '');
    if (!rentAssumed) return;
    const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Enter the rent';
    b.addEventListener('click', () => { box.scrollIntoView({ block: 'center' }); box.focus({ preventScroll: true }); if (box.select) box.select(); });
    line.appendChild(b);
  } catch { /* the result screen stands without it */ }
}
export function showBottomLine(type, data) {
  try {
    if (typeof document === 'undefined') return;
    const tiles = document.getElementById(type + '-metrics');
    if (!tiles) return;
    let box = document.getElementById(type + '-bottom-line');
    if (!box) {
      if (!document.createElement || !tiles.insertAdjacentElement) return;
      box = document.createElement('div'); box.id = type + '-bottom-line';
      tiles.insertAdjacentElement('afterend', box);
    }
    box.innerHTML = bottomLineHTML(type, data, bottomLinePending(type, data));
  } catch { /* the result screen stands without it */ }
}
