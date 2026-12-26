// ─── The three headline figures of a saved deal (Pipeline card and shared page) ──────────────────────────────────────
// 3.5.0 (owner phone audit 2026-12-21, PIPE-02 / PIPE-03 / PIPE-06 / PIPE-09 / SHARE-02): one builder for both screens, so
// a figure has ONE name everywhere, spelled out ("Cash-on-cash", never "CoC"; "Cash left in deal", never "Cap Left"), and
// both screens print money through the shared formatter. Cards used to print the text baked at save time, so a deal saved
// before the formatter fix still showed "$-12,912". Presentation only: no figure is computed here.
import { fmt, pct } from './format.js';
import { flipProfitClass } from './finance.js';

const fin = (v) => typeof v === 'number' && Number.isFinite(v);

// BRRRR: a negative "cash left" is cash that came back out at the refinance, which is good news: say so, without a minus.
export function cashLeftStat(capitalLeft) {
  return capitalLeft < 0 ? { l: 'Cash back out', v: fmt(-capitalLeft), cls: 'good' } : { l: 'Cash left in deal', v: fmt(capitalLeft) };
}

// Aspire 05 (2026-12-26): the cash a refinance returns has ONE name on every screen ("Cash out at refinance"; the calculator
// used a second name for it). A refinance that does not cover the purchase loan and its own costs returns nothing: the
// shortfall is cash the investor brings, shown as a plain amount under its own name, never as a negative "cash out".
// Months as every screen prints them: a whole number as it is, a part month to one decimal (4.5), never rounded to another month.
export const moText = (n) => String(Math.round(n * 10) / 10);
// A shortfall under 50 cents rounds to $0 and is not one.
export const refiNeedsCash = (cashOut) => fin(cashOut) && cashOut <= -0.5;
export function refiCashStat(cashOut) {
  return refiNeedsCash(cashOut) ? { l: 'Cash needed at refinance', v: fmt(-cashOut), cls: 'bad', needed: true } : { l: 'Cash out at refinance', v: fmt(cashOut) };
}
// "Cash recovered" beside it: a share of the cash invested that came back. When cash is needed at the refinance none came
// back, and a negative percentage says nothing an investor can use.
// With none of the investor's own cash in the deal before the refinance (a purchase loan at or above the all-in cost) there is
// nothing to recover a share of: "n/a", never "0%" beside cash that came back out.
export const noCashIn = (r) => fin(r.cashInvested) && r.cashInvested <= 0;
export function cashRecoveredText(r) {
  return refiNeedsCash(r.cashOut) ? 'None' : noCashIn(r) ? 'n/a' : pct(r.cashRecoveredPct);
}

export function buildDealStats(type, r) {
  if (type === 'flip') return [
    // Track C: display-law class, scaled by the user's own Min Profit Target.
    { l: 'Profit', v: fmt(r.profit), cls: flipProfitClass(r.profit, r.target) },
    // P2-2: this figure is the cash-on-cash return, not a generic ROI. The value and the formula behind it are untouched.
    { l: 'Cash-on-Cash ROI', v: pct(r.roi) },
    { l: r.ltvLabel || 'LTV', v: pct(r.ltv) },
  ];
  if (type === 'ltr') return [
    { l: 'DSCR',         v: r.dscr != null ? r.dscr.toFixed(2) : 'n/a' },
    { l: 'Cash-on-cash', v: pct(r.coc) },
    { l: 'Cash flow/mo', v: fmt(r.cashFlowMo) },
  ];
  if (type === 'brrr') return [
    { l: 'DSCR',           v: r.dscr != null ? r.dscr.toFixed(2) : 'n/a' },
    cashLeftStat(r.capitalLeft),
    refiNeedsCash(r.cashOut) ? (({ l, v, cls }) => ({ l, v, cls }))(refiCashStat(r.cashOut)) : { l: 'Cash recovered', v: cashRecoveredText(r) },
  ];
  return [
    { l: 'Cash-on-cash', v: pct(r.coc) },
    { l: 'Cap rate',     v: pct(r.capRate) },
    { l: 'Cash flow/yr', v: fmt(r.cashflow) },
  ];
}

// The three tiles of a deal that is WAITING on taxes or insurance, for the Pipeline card and the shared page alike (the shared
// page used to show the tiles stored when the deal was saved: a DSCR worked out with no insurance). Every Long-Term and
// Short-Term headline figure depends on those expenses. BRRRR: the DSCR does; its two refinance figures do not, unless there
// are months rented before the refinance, whose rent waits on the same expenses. `stored` = the text saved with a legacy record.
export function pendingDealStats(type, data, stored) {
  if (type === 'ltr') return [{ l: 'DSCR', v: 'Pending' }, { l: 'Cash-on-cash', v: 'Pending' }, { l: 'Cash flow/mo', v: 'Pending' }];
  if (type === 'rental') return [{ l: 'Cash-on-cash', v: 'Pending' }, { l: 'Cap rate', v: 'Pending' }, { l: 'Cash flow/yr', v: 'Pending' }];
  const x = data || {}, rest = freshDealStats('brrr', x);
  if (x.waitMonths > 0 && rest) return [{ l: 'DSCR', v: 'Pending' }, ...rest.slice(1).map((s) => (s.l === 'Cash needed at refinance' ? s : { l: s.l === 'Cash back out' ? cashLeftStat(1).l : s.l, v: 'Pending' }))];
  return [{ l: 'DSCR', v: 'Pending' }, ...(rest ? rest.slice(1) : (Array.isArray(stored) ? stored.slice(1) : []))];
}

// The same three figures re-read from the saved analysis at display time, or null when the saved record does not hold them
// (a legacy record): the caller then falls back to the text stored with the deal.
const NEEDS = { flip: ['profit', 'roi', 'ltv'], ltr: ['coc', 'cashFlowMo'], brrr: ['capitalLeft', 'cashRecoveredPct'], rental: ['coc', 'capRate', 'cashflow'] };
export function freshDealStats(type, data) {
  const need = NEEDS[type], x = data || {};
  if (!need || !need.every((k) => fin(x[k]))) return null;
  try { return buildDealStats(type, x); } catch { return null; }
}

// ─── Which inputs of a saved Fix & Flip were not the investor's own figure (handoff 2026-12-24 F3; owner: "Yes, build them") ───
// Optional `inputSrc` on a flip record, written by the analyzer: { rep: 'estimate', target: 'market', hold: 'default', … }.
// Only inputs that were ASSUMED when the deal was analyzed are listed. An absent key says nothing, and neither does a record
// saved before the field existed. Presentation only: no figure is computed from it.
export const INPUT_SRC_LABEL = { market: 'Market estimate', default: 'DealFit default', estimate: 'Planning estimate' };
const INPUT_SRC_KEYS = ['rep', 'target', 'hold', 'carry', 'cc1', 'cc2', 'loan', 'rate', 'points'];
// A stored value is untrusted shape: only the known inputs with a known tag come back.
export function cleanInputSrc(m) {
  const out = {};
  if (m && typeof m === 'object' && !Array.isArray(m)) {
    for (const k of INPUT_SRC_KEYS) if (Object.hasOwn(m, k) && typeof m[k] === 'string' && Object.hasOwn(INPUT_SRC_LABEL, m[k])) out[k] = m[k];
  }
  return out;
}
// After an edit outside the analyzer (the Pipeline card's editor): a tag stays only while its figure is still the one it described.
export function keptInputSrc(oldData, newData) {
  const src = cleanInputSrc(oldData && oldData.inputSrc), out = {};
  for (const k of Object.keys(src)) if (oldData[k] === (newData || {})[k]) out[k] = src[k];
  return out;
}
// The repair budget of a saved flip: tagged by the field above, or (every record since the estimator kept ownership) by repSource.
export function repIsEstimate(d) { return !!d && (cleanInputSrc(d.inputSrc).rep === 'estimate' || d.repSource === 'estimator'); }
