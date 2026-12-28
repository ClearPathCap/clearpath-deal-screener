// ─── Guided underwriting: seven steps on a phone, a three-column workspace on a desktop ───────────────────────────
// Owner direction (Aaron, 2026-12-10): "Seven guided underwriting steps. Persistent context and live result feedback.
// Jump between completed steps. Preserve entered information when navigating. Minimize excessive scrolling."
// Desktop: "Navigation and completed-step summaries on the left; active underwriting inputs in the center; live
// underwriting results and economic drivers on the right." Rapid Fire stays its own single screen.
//
// A LAYER, not a rebuild: no field moves, is re-created or changes id. Each existing block of the Fix & Flip page carries
// `data-uw-step="n"`; this module shows one step at a time (CSS), draws the step list, the Back / Next bar and the live
// result panel, and reads the same fields the analyzer reads. Every value stays in its field whichever step is showing,
// so navigation never loses, clears or saves anything. The live panel is a preview through the SAME engine
// (computeFlip / computeFlipStress / flipNegotiationGuidance) with the analyzer's own reading rules; "Analyze" still
// produces the full result.
import { computeFlip, computeFlipStress, flipNegotiationGuidance, MAX_ENTRY } from './finance.js';
import { parseComma, fmt, pct } from './format.js';
import { flipZeroEntered } from './flip.js';

// Which existing block belongs to which step. Blocks are found by id, by the field an input sits in, or by class;
// the page's markup is not edited (its structure is pinned by other suites). 0 = hidden in step mode.
// Wave 2026-12-13 (DF-UX r1 I2): a loan method picked with nothing typed yet — the summary says so instead of "All cash".
function finPending() {
  const m = typeof document !== 'undefined' && document.querySelector ? document.querySelector('input[name="f-fin-method"]:checked') : null;
  return m && m.value === 'amount' ? 'Loan amount not entered — all cash for now' : m && m.value === 'pct' ? 'Percentages not entered — all cash for now' : '';
}
export const UW_STEP_MAP = Object.freeze({
  byId: { 'flip-help-on': 1, 'flip-slots': 1, 'flip-more-prop': 1, 'flip-more-repair': 3, 'flip-more-fin': 4, 'flip-more-costs': 5,
          'f-target-source': 6, 'f-target-why': 6, 'flip-guide': 6, 'flip-input-errors': 7, 'flip-results': 7 },
  byField: { 'f-ask': 2, 'f-arv': 2, 'f-rep': 3, 'f-target': 6 },
  analyzeButtons: 7,
  labels: { 'Market Regions': 1, 'Quick Look': 0, 'Refine the Analysis': 0 },
});
function tagBlocks(page) {
  const set = (el, n) => { if (el) el.dataset.uwStep = String(n); };
  for (const [id, n] of Object.entries(UW_STEP_MAP.byId)) set(document.getElementById(id), n);
  for (const [id, n] of Object.entries(UW_STEP_MAP.byField)) { const el = document.getElementById(id); set(el && el.closest ? el.closest('.field') : null, n); }
  for (const b of page.querySelectorAll('button.btn-analyze')) set(b, b.classList.contains('btn-analyze-refine') ? 0 : UW_STEP_MAP.analyzeButtons);   // one Analyze on the Results step
  for (const l of page.querySelectorAll('.slabel')) { for (const [t, n] of Object.entries(UW_STEP_MAP.labels)) if (String(l.textContent).trim().startsWith(t)) set(l, n); }
}

// The first price box holding more than the analyzer accepts (null = none).
export function tooBig() { return ['f-ask', 'f-arv', 'f-rep'].map((id) => $(id)).find((e) => e && parseComma(e.value) > MAX_ENTRY) || null; }
// The loan method picked with one of its own boxes still blank ('' = nothing is missing). A typed 0 is an answer. A blank percentage
// was counted as 0% and turned a "Needs Review" flip into a strong one (user test 2026-12-27).
export function loanLeftEmpty() {
  const m = document.querySelector('input[name="f-fin-method"]:checked'), blank = (id) => { const e = $(id); return !e || String(e.value).trim() === ''; };
  return m && m.value === 'pct' && (blank('f-lev-p') || blank('f-lev-r')) ? 'pct' : m && m.value === 'amount' && blank('f-loan') ? 'amount' : '';
}
export const LOAN_NEED = Object.freeze({ pct: 'Enter both percentages (0 if the loan does not cover one), or choose All cash to go on without a loan.', amount: 'Enter the loan amount, or choose All cash to go on without a loan.' });

// Touch screens (owner's "prevent accidental numeric concatenation"): which inputs a tap selects. Pure, so it is tested
// (5059abf §4A N5). A filled number field — numeric/decimal keypad, type=number or a currency mask — inside an analyzer,
// Rapid Fire or the Pipeline editor.
export function touchSelects(el) {
  if (!el || el.tagName !== 'INPUT' || String(el.value ?? '').trim() === '') return false;
  const numeric = el.type === 'number' || /numeric|decimal/.test((el.getAttribute && el.getAttribute('inputmode')) || '') || !!(el.hasAttribute && el.hasAttribute('data-currency'));
  return numeric && !!(el.closest && el.closest('#page-flip, #page-rental, #page-rapid, .deal-edit-form'));
}

// Final review L-2: the live result's gate, pure so it is tested — no profit while the repair budget is blank; a typed 0 counts.
export function liveBlockedBy(raw) {
  const rep = String((raw && raw['f-rep']) ?? '').trim();
  return rep === '' ? 'repairs' : null;
}

export const UW_STEPS = Object.freeze([
  { n: 1, title: 'Property & market' },
  { n: 2, title: 'Price & ARV' },
  { n: 3, title: 'Rehab' },
  { n: 4, title: 'Financing' },
  { n: 5, title: 'Timeline & holding' },
  { n: 6, title: 'Profit target' },
  { n: 7, title: 'Results' },
]);

// The analyzer's own reading rules (flip.js analyzeFlip), as a pure function of the raw field text. `zero(id)` says whether
// a zero in that field is the investor's entry (RF-P1). Returns null until price and ARV are entered.
export function flipPreview(raw, zero = () => false) {
  const t = (id) => String(raw[id] ?? '').trim();
  const zeroOr = (id, v) => (zero(id) ? 0 : v);
  const ask = parseComma(t('f-ask')), arv = parseComma(t('f-arv')), rep = parseComma(t('f-rep'));
  if (!ask || !arv) return null;
  if (ask > MAX_ENTRY || arv > MAX_ENTRY || rep > MAX_ENTRY) return null;   // the analyzer refuses these: no preview either
  const hold = +t('f-hold') || 5;
  const cc1 = zeroOr('f-cc1', +t('f-cc1') || 2) / 100, cc2 = (t('f-cc2') === '' ? 6 : zeroOr('f-cc2', +t('f-cc2') || 5)) / 100;   // the analyzer's rule
  const carry = zeroOr('f-carry', parseComma(t('f-carry')) || 900);
  const target = parseComma(t('f-target')) || 40000;
  const rate = zeroOr('f-rate', +t('f-rate') || 10) / 100, points = zeroOr('f-points', +t('f-points') || 3) / 100;
  const self = raw['self-reno'] === true || raw['self-reno'] === 'on';
  const pctMode = t('f-lev-p') !== '' || t('f-lev-r') !== '';
  const levPurchase = pctMode ? (+t('f-lev-p') || 0) : null, levRehab = pctMode ? (+t('f-lev-r') || 0) : null;
  const loan = pctMode ? 0 : (t('f-loan') === '' ? 0 : (parseComma(t('f-loan')) || 0));
  const d = { ask, arv, rep, hold, cc1, cc2, carry, loan, rate, points, self, levPurchase, levRehab };
  const e = computeFlip(d);
  const s = computeFlipStress({ ...d, loan: e.loan, financed: e.loan > 0, target });
  const nego = flipNegotiationGuidance({ ...d, target });
  return { profit: e.profit, roi: e.roi, cashIn: e.cashIn, loan: e.loan, ltc: e.ltc, holdCost: e.holdCost, sellCost: e.sellCost, finCost: e.finCost,
    stressedProfit: s.stressedProfit, target, walkAway: nego ? nego.walkAway : null, counter: nego ? nego.counter : null, ruleCeiling: nego ? nego.ruleCeiling : null };
}

const $ = (id) => (typeof document !== 'undefined' ? document.getElementById(id) : null);
const PREVIEW_IDS = ['f-ask', 'f-arv', 'f-rep', 'f-hold', 'f-cc1', 'f-cc2', 'f-carry', 'f-target', 'f-rate', 'f-points', 'f-lev-p', 'f-lev-r', 'f-loan'];
function readRaw() {
  const raw = {};
  for (const id of PREVIEW_IDS) { const el = $(id); raw[id] = el ? el.value : ''; }
  const s = $('self-reno'); raw['self-reno'] = !!(s && s.checked);
  return raw;
}
const val = (id) => String(($(id) || {}).value || '').trim();
// One-line summaries for the step list (what each step currently holds).
export function stepSummaries(v = val) {
  const money = (id) => { const n = parseComma(v(id)); return n > 0 ? fmt(n) : ''; };
  const place = [v('f-city'), v('f-state')].filter(Boolean).join(', ');
  const lp = v('f-lev-p'), lr = v('f-lev-r');
  return {
    1: place || v('f-addr') || 'Address optional',
    2: money('f-ask') && money('f-arv') ? money('f-ask') + ' · ARV ' + money('f-arv') : 'Needed',
    3: money('f-rep') || 'Needed',
    4: lp !== '' || lr !== '' ? (lp || 0) + '% of price + ' + (lr || 0) + '% of rehab' : (money('f-loan') ? money('f-loan') + ' loan' : finPending() || 'All cash'),
    5: (v('f-hold') || '5') + ' mo · ' + (money('f-carry') || '$0') + '/mo · sell ' + (v('f-cc2') || '6') + '%',
    6: money('f-target') || '$40,000',
    7: '',
  };
}
export function stepComplete(n, v = val) {
  if (n === 2) return parseComma(v('f-ask')) > 0 && parseComma(v('f-arv')) > 0;
  if (n === 3) return v('f-rep') !== '';
  return true;
}

let _active = 2, _on = false;
export function uwActiveStep() { return _active; }
export function uwGoTo(n) {
  const page = $('page-flip');
  if (!page) return;
  _active = Math.min(7, Math.max(1, +n || 1));
  page.dataset.uwActive = String(_active);
  for (const el of page.querySelectorAll('[data-uw-step]')) {
    const steps = String(el.dataset.uwStep).split(' ').map(Number);
    el.classList.toggle('uw-on', steps.includes(_active));
    if (el.tagName === 'DETAILS' && steps.includes(_active)) el.open = true;
  }
  renderNav(); renderLive();   // final review A: every step change shows the live result for the form as it is now
}
function renderNav() {
  const list = $('uw-steplist'), bar = $('uw-stepbar');
  if (!list || !bar) return;
  const sum = stepSummaries();
  const cur = UW_STEPS[_active - 1];
  const head = $('uw-current');
  if (head) head.innerHTML = '<span class="uw-cur-n">Step ' + _active + ' of 7</span> <span class="uw-cur-t">' + cur.title + '</span>';   // owner UX item 2: the current step, always named
  list.innerHTML = UW_STEPS.map(s => {
    const done = s.n !== 7 && stepComplete(s.n) && s.n < _active;
    return '<li><button type="button" class="uw-step' + (s.n === _active ? ' uw-cur' : '') + (done ? ' uw-done' : '') + '" data-uw-go="' + s.n + '"'
      + (s.n === _active ? ' aria-current="step"' : '') + ' aria-label="Step ' + s.n + ': ' + s.title + (done ? ' (done)' : '') + '"><span class="uw-num">' + s.n + '</span><span class="uw-t">' + s.title + '</span>'
      + (sum[s.n] ? '<span class="uw-sum">' + escapeText(sum[s.n]) + '</span>' : '') + '</button></li>';
  }).join('');
  { const curBtn = list.querySelector('.uw-cur'); if (curBtn && list.scrollWidth > list.clientWidth) list.scrollLeft = Math.max(0, curBtn.offsetLeft - (list.clientWidth - curBtn.offsetWidth) / 2); }   // final review D2
  const prev = UW_STEPS[_active - 2], next = UW_STEPS[_active];
  bar.innerHTML = (prev ? '<button type="button" class="uw-back" data-uw-go="' + prev.n + '">‹ ' + prev.title + '</button>' : '<span></span>')
    + '<span class="uw-pos">Step ' + _active + ' of 7</span>'
    + (next ? '<button type="button" class="uw-next" data-uw-go="' + next.n + '"' + (next.n === 7 ? ' data-uw-analyze="1"' : '') + '>' + (next.n === 7 ? 'See results' : next.title + ' ›') + '</button>' : '<span></span>');
}
function escapeText(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
export function renderLive() {
  const box = $('uw-live');
  if (!box) return;
  let p = null;
  try { p = flipPreview(readRaw(), (id) => flipZeroEntered(id)); } catch { p = null; }
  if (!p) { box.innerHTML = '<div class="uw-live-h">Live result</div><div class="uw-live-empty">' + (tooBig() ? 'One of the prices is over $100 million. Look for extra digits.' : 'Enter the price and ARV to see the deal take shape.') + '</div>'; return; }
  // Owner UX item 3: no profit or return while the repair budget is unknown. A typed $0 is an answer; a blank is not.
  if (liveBlockedBy({ 'f-rep': (($('f-rep') || {}).value) }) === 'repairs') {
    box.innerHTML = '<div class="uw-live-h">Live result</div><div class="uw-live-empty">Add the repair budget (step 3) to see profit \u2014 enter 0 if the property needs no work.</div>';
    return;
  }
  const row = (k, v, cls = '') => '<div class="uw-lr' + cls + '"><span>' + k + '</span><b>' + v + '</b></div>';
  const neg = (x) => (x < 0 ? ' uw-neg' : '');
  const fm = fmt;   // DF-FORMAT-NEG: fmt itself now writes "\u2212$X" for a negative
  box.innerHTML = '<div class="uw-live-h">Live result <span>(est.)</span></div>'
    + row('Projected profit', fm(p.profit), neg(p.profit))
    + row('Your target', fmt(p.target))
    + row('Stress-tested profit', fm(p.stressedProfit), neg(p.stressedProfit))
    + row('Return on cash', pct(p.roi))   // review r1 L2 (fix 2026-12-14): the tile's own pct, so a negative reads "\u22123.3%" here too
    + row('Cash you put in', fmt(p.cashIn))
    + (p.loan > 0 ? row('Loan', fmt(p.loan) + (p.ltc ? ' · ' + Math.round(p.ltc) + '% LTC' : '')) : row('Financing', 'All cash'))
    + row('Holding (excl. loan)', fmt(p.holdCost)) + row('Loan interest & points', fmt(p.finCost || 0)) + row('Selling costs', fmt(p.sellCost))
    + (p.walkAway ? row('Walk-away price', fmt(p.walkAway)) : row('Walk-away price', 'No workable price'))
    // 5059abf §4A N2: the analyzer's leverage check, here too — a FIXED loan above purchase plus repairs at the suggested prices.
    + (() => { const rep = parseComma(String((($('f-rep') || {}).value) || '')) || 0, pct = String((($('f-lev-p') || {}).value) || '').trim() !== '' || String((($('f-lev-r') || {}).value) || '').trim() !== '';
        const at = pct || !(p.loan > 0) ? [] : [p.counter, p.walkAway].filter(P => P > 0 && p.loan > P + rep);
        return at.length ? '<div class="uw-live-flag">Your fixed ' + fmt(p.loan) + ' loan would exceed purchase plus repairs at these prices \u2014 not a realistic loan.</div>' : ''; })()
    + '<div class="uw-live-note">A preview through DealFit’s engine. Tap “See results” for the full analysis, checks and negotiation plan.</div>';
}

// Turn the layer on. `analyze` is the page's own Analyze (main.js wrapper), run when the investor goes to Results.
export function initUwSteps({ analyze } = {}) {
  const page = $('page-flip');
  if (!page || _on) return;
  _on = true;
  tagBlocks(page);
  page.classList.add('uw-steps');
  // Desktop workspace: the app column widens only while Fix & Flip is the page showing (a body class; no :has()).
  // DF-UX UX-01: one condition for the whole desktop layout — Fix & Flip showing AND a viewport of 1024px or more — re-checked on
  // resize / zoom (matchMedia) and when the page is restored from the back-forward cache, so the CSS never mixes the two layouts.
  const mq = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(min-width: 1024px)') : null;
  const wide = () => { document.body.classList.toggle('uw-wide', page.classList.contains('active') && (!mq || mq.matches)); if (page.classList.contains('active')) uwRefresh(); };   // arriving on the page (e.g. from Rapid Fire) refreshes the live result
  wide(); if (typeof MutationObserver === 'function') new MutationObserver(wide).observe(page, { attributes: true, attributeFilter: ['class'] });
  if (mq) { if (mq.addEventListener) mq.addEventListener('change', wide); else if (mq.addListener) mq.addListener(wide); }
  if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('pageshow', wide);
  const anchor = $('flip-review-banner');
  if (anchor) anchor.insertAdjacentHTML('afterend',
    '<nav class="uw-nav" id="uw-nav" aria-label="Underwriting steps"><div class="uw-current" id="uw-current" aria-live="polite"></div><ol class="uw-steplist" id="uw-steplist"></ol></nav>'
    + '<aside class="uw-live" id="uw-live" aria-live="polite"></aside>');
  { const bar = document.createElement('div'); bar.className = 'uw-stepbar'; bar.id = 'uw-stepbar';   // at the foot of the step, above the tab bar
    const res = $('flip-results'); if (res && res.parentNode === page) page.insertBefore(bar, res); else page.appendChild(bar); }
  page.addEventListener('click', (e) => {
    const b = e.target && e.target.closest ? e.target.closest('[data-uw-go]') : null;
    if (!b) return;
    const n = +b.dataset.uwGo;
    const big = n > _active ? tooBig() : null;
    if (big) {
      const field = big.closest('.field'); let m = field && field.querySelector('.validation-msg');
      if (field && !m) { m = document.createElement('div'); m.className = 'validation-msg'; m.id = big.id + '-error'; field.appendChild(m); }
      if (m) { m.textContent = 'Over $100 million. Look for extra digits.'; big.addEventListener('input', () => { m.textContent = ''; }, { once: true }); }
      const at = +big.closest('[data-uw-step]').dataset.uwStep; if (at !== _active) uwGoTo(at);
      try { big.focus(); } catch { /* older engines */ }
      return;
    }
    // User test 2026-12-27: a loan was chosen, its boxes were left empty, and Next carried on as if the deal were all cash.
    if (n > 4 && n > _active && loanLeftEmpty()) {   // from any step: circle 3, then circle 7, used to walk around it (review round 18)
      if (_active !== 4) uwGoTo(4);
      const m = loanLeftEmpty(), note = $('f-fin-note'), first = $(m === 'amount' ? 'f-loan' : String(($('f-lev-p') || {}).value || '').trim() === '' ? 'f-lev-p' : 'f-lev-r');
      if (first && first.id === 'f-lev-r' && $('f-lev-out')) $('f-lev-out').hidden = true;   // a loan worked out from one percentage is not the answer yet
      if (note) { note.dataset.need = m; note.textContent = LOAN_NEED[m]; note.hidden = false; note.classList.add('fin-need'); note.setAttribute('role', 'alert'); }
      if (first) { try { first.focus(); } catch { /* older engines */ } if (first.scrollIntoView) first.scrollIntoView({ block: 'center' }); }
      return;
    }
    if (n === 7 && typeof analyze === 'function') { try { analyze(); } catch { /* the analyzer reports its own errors */ } }
    // Final review D1: if Analyze was refused, show the step holding the first field that needs attention (its message is there).
    const bad = n === 7 ? page.querySelector('[aria-invalid="true"], .field-error') : null;
    const holder = bad && bad.closest ? bad.closest('[data-uw-step]') : null;
    if (holder && String(holder.dataset.uwStep) !== '7' && String(holder.dataset.uwStep) !== '0') {
      uwGoTo(+String(holder.dataset.uwStep).split(' ')[0]);
      // User test 2026-12-27: the reason was written on the Results step only, so this step looked as if nothing had happened.
      const why = $(bad.id + '-issue'), field = bad.closest('.field');
      if (why && field) {
        let m = field.querySelector('.validation-msg');
        if (!m) { m = document.createElement('div'); m.className = 'validation-msg'; m.id = bad.id + '-error'; field.appendChild(m); }
        if (!m.textContent) { m.textContent = why.textContent.replace(/^\W+/, ''); bad.addEventListener('input', () => { m.textContent = ''; }, { once: true }); }
      }
      try { bad.focus({ preventScroll: false }); } catch { /* older engines */ }
      return;
    }
    uwGoTo(n);
    const top = $('uw-nav'); if (top && top.scrollIntoView) top.scrollIntoView({ block: 'start' });
  });
  let t = null;
  const live = () => { clearTimeout(t); t = setTimeout(() => { renderLive(); renderNav(); }, 120); };
  page.addEventListener('input', live); page.addEventListener('change', live);
  // Handoff 2026-12-24 F7 (owner: "Yes, build them"): a page load always opens Step 1. A reload empties the form, so resuming a
  // stored step showed "Step 7 of 7" and Analyze over an empty analyzer. (DF-UX UX-08 kept a same-tab resume until then.)
  uwGoTo(1); renderLive();
}
// After a Rapid Fire transfer or a saved-deal review: show the numbers that just arrived.
export function uwShow(n) { if (_on) { uwGoTo(n); renderLive(); } }
// Final review A: code that fills or clears the form (saved-deal review, Clear & New Deal, a Rapid Fire transfer) fires no
// input event, so it calls this — the live result and step summaries then match the form.
export function uwRefresh() { if (_on) { renderLive(); renderNav(); } }
