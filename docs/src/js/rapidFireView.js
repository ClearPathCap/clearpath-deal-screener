// ─── Rapid Fire any-exit v1: the screen (DOM glue only) ──────────────────────
// All numbers come from rapidFire.js (which only calls the finance.js engines).
// No top-level DOM access: main.js calls initRapidFire() once at boot, and the
// Node suites can import this module without a page.
import { escapeHtml } from './format.js';
import {
  rfInitialState, rfPath, rfSetStrategy, rfSetBrrrr, rfSetField, rfSetFinanced, rfSetOverride,
  rapidFireModel, rfCarryOver, rfReadMoney, rfReadNumber, rfValueClass, rfClearBad, RF_LABELS,
  rfSetMarket, rfExpenseCarry, rfAssumptionCarry, RF_FULL_NOTE_END, rfSetStrMode, rfAssumptions, rfStrHint,
} from './rapidFire.js';

let _state = rfInitialState();
let _deps = { showPage: null, switchRentalView: null, refreshMask: null, back: null, getMarket: null, clearDeal: null,
              reviewing: null, openModal: null, closeModal: null };
// What Rapid Fire's last transfer into each analyzer carried, and the analyzer's whole form right after it.
// DF-RF-STR: 'rental' is the Short-Term analyzer — its saved-deal type, Clear & New Deal key and review key (main.js).
const _lastCarry = { flip: null, ltr: null, brrr: null, rental: null };
const FORM = { flip: 'page-flip', ltr: 'rental-view-ltr', brrr: 'rental-view-brrr', rental: 'rental-view-str' };
const ANALYZER_NAME = { flip: 'Fix & Flip', ltr: 'Long-Term Rental', brrr: 'BRRRR', rental: 'Short-Term Rental' };
let _pendingTransfer = false;
const LOAN_FIELD = { flip: 'f-loan', brrr: 'b-acqloan' };
const PRICE_FIELD = { flip: 'f-ask', ltr: 'l-price', brrr: 'b-price', rental: 'v-price' };
let _assumptionPath = null;           // which path (and market) the assumption list on screen was built for
let _statusTimer = 0;
let _openedFrom = 'card';             // 'card' (Fix & Flip's card), 'rental' (the Rentals card, ordinary entry) or 'return' (back from a transfer)
let _returnY = 0;                     // Rapid Fire's scroll position at the last transfer, restored by the Rentals card's return

const $ = (id) => (typeof document !== 'undefined' ? document.getElementById(id) : null);
const MAIN_FIELDS = { 'rf-price': 'price', 'rf-rep-low': 'repLow', 'rf-rep-high': 'repHigh', 'rf-arv': 'arv', 'rf-rent': 'rent',
                      'rf-nightly': 'nightly', 'rf-str-rev': 'strRev' };

export function rapidFireState() { return _state; }

// Money: "$34,750", "−$715" (a real minus sign before the dollar sign).
function money(n) { const r = Math.round(Math.abs(n)); return (n < 0 && r !== 0 ? '\u2212$' : '$') + r.toLocaleString('en-US'); }   // DF-FORMAT-NEG: one rounding rule
export function rfFormatValue(key, v) {
  if (v == null) return '—';
  const one = (x) => key === 'dscr' ? x.toFixed(2) : money(x) + (key === 'cashflow' ? '/mo' : key === 'cashflowYr' ? '/yr' : '');
  return v.isRange ? one(v.low) + ' – ' + one(v.high) : one(v.low);
}
function numShown(a) { return a.unit === '$' ? Math.round(a.value).toLocaleString('en-US') : String(a.value); }
// DF-RF-STR: the annual cash flow reads "/yr" (the Short-Term analyzer's own annual figure; no division is made here).

export function initRapidFire(deps = {}) {
  _deps = { ..._deps, ...deps };
  if (typeof document === 'undefined') return;
  watchSheet();   // RF-P1 H1
  for (const [id, key] of Object.entries(MAIN_FIELDS)) {
    const el = $(id);
    if (!el || el.dataset.rfWired) continue;
    el.dataset.rfWired = '1';
    el.addEventListener('input', () => {
      const r = rfReadMoney(el.value);          // the app's F-3 rule: "250k", "-5000", "1e5" are invalid, never a number
      _state = rfSetField(_state, key, r.value, r.invalid);
      render();
    });
  }
  // DF-RF-STR: occupancy sits beside the nightly rate on the screen, but it is the Short-Term path's occupancy assumption
  // (default the market's starting figure, else 65%), read and bounded exactly like every assumption row.
  const occ = $('rf-occ');
  if (occ && !occ.dataset.rfWired) {
    occ.dataset.rfWired = '1';
    occ.addEventListener('input', () => { const r = rfReadNumber(occ.value, '%'); _state = rfSetOverride(_state, 'str', 'occ', r.value, r.invalid); renderOcc(false); renderResults(); });
    occ.addEventListener('change', () => renderOcc(true));   // a cleared field shows its default again
  }
  const list = $('rf-assumption-list');
  if (list && !list.dataset.rfWired) {
    list.dataset.rfWired = '1';
    list.addEventListener('input', (e) => {
      const t = e.target;
      if (!t || !t.dataset) return;
      const path = rfPath(_state);
      if (t.id === 'rf-financed') { _state = rfSetFinanced(_state, path, t.checked); renderAssumptions(false); renderResults(); return; }   // review M3: never rebuilt, focus stays
      if (!t.dataset.rfKey) return;
      const r = rfReadNumber(t.value, t.dataset.rfUnit);
      _state = rfSetOverride(_state, path, t.dataset.rfKey, r.value, r.invalid);
      renderAssumptions(false); renderResults();
    });
    list.addEventListener('change', (e) => { if (e.target && e.target.dataset && e.target.dataset.rfKey) renderAssumptions(false, true); });   // a cleared field shows its default again
  }
  // A carried loan that came from Rapid Fire's default percent reads as a DealFit default until the
  // investor types in that field (a real keystroke only; the carry-over's own events are untrusted).
  for (const id of ['f-loan', 'b-acqloan']) {
    const el = $(id);
    if (!el || el.dataset.rfAssumedWired) continue;
    el.dataset.rfAssumedWired = '1';
    el.addEventListener('input', (e) => { if (!e || e.isTrusted) delete el.dataset.rfDefault; });
  }
  // An analyzer's "from Rapid Fire" line goes when the investor types a new price there.
  // Closure N3: on BRRRR, typing a rehab amount answers the "$0 repairs" line too.
  for (const [type, id] of [...Object.entries(PRICE_FIELD), ['brrr', 'b-rehab']]) {
    const el = $(id);
    if (!el || el.dataset.rfCarryWired) continue;
    el.dataset.rfCarryWired = '1';
    el.addEventListener('input', (e) => { if (!e || e.isTrusted) hideNote(type); });
  }
  // §4A F1 (Dan, 2026-11-30): every deal control the investor changes in an analyzer is recorded, whatever
  // the field. One listener per analyzer form sees each real keystroke, paste, cleared value, select choice
  // or checkbox tap (a trusted 'input' / 'change'). Market presets, the address parser's auto-fill, Clear &
  // New Deal and Rapid Fire's own transfer write in code (no event, or an untrusted one), so they never count.
  for (const [type, id] of Object.entries(FORM)) {
    const root = $(id);
    if (!root || !root.addEventListener || (root.dataset && root.dataset.rfInvestorWired)) continue;
    if (root.dataset) root.dataset.rfInvestorWired = '1';
    root.addEventListener('input', markInvestor, true);
    root.addEventListener('change', markInvestor, true);
    root.addEventListener('click', (e) => markAction(type, root, e), true);
    root.addEventListener('click', settleAction);   // RF-P1 H2: after the action ran
  }
}
function markInvestor(e) {
  const t = e && e.target;
  if (!e.isTrusted || !t || !t.id || !t.dataset || !/^(INPUT|SELECT|TEXTAREA)$/.test(String(t.tagName || '').toUpperCase())) return;
  t.dataset.rfInvestor = '1';
}
// §4A investor-action protection (Dan, 2026-11-30): an analyzer button the investor taps to adopt a DealFit
// suggestion writes its field in code (no input event), so the field is recorded here as the investor's own
// value, exactly as if typed. The same delegated listener sees every real activation: a touch tap, a mouse
// click, or Enter / Space on the button (each a trusted 'click'). Navigation, disclosure, Analyze, Save, the
// funding hand-offs, market presets and the repair scope cards are not edits and are not listed
// (action-to-field audit: tests/rapidfire.test.mjs §M, M19–M25).
export const RF_FIELD_ACTIONS = Object.freeze({
  flip: Object.freeze({ 'fg-adopt': 'f-target', 'use-est-btn': 'f-rep', 'rep-undo': 'f-rep' }),   // "Use DealFit midpoint", "Use midpoint estimate", its Undo (audit 2026-12-10)
  ltr: Object.freeze({}),
  brrr: Object.freeze({}),
  rental: Object.freeze({}),   // DF-RF-STR: the Short-Term analyzer has no button that writes a deal field in code
});
// RF-P1 H2 (Dan / GPT, 2026-12-02): the field becomes the investor's only when the action SUCCEEDS. Each action
// writes its own success signal: "Use DealFit midpoint" sets dfAdopted (flip.js adoptDealFitTarget), "Use midpoint
// estimate" sets autoFilled (repair.js useRepairEstimate). The signal is cleared just before the action runs (this
// capture listener) and read just after it (the form's bubble listener, settleAction), so a hidden, disabled or
// unavailable button, or an action that returns without writing, marks nothing and leaves the field as it was, while
// a successful selection that happens to equal the value already there still counts.
const RF_ACTION_SIGNAL = Object.freeze({ 'fg-adopt': 'dfAdopted', 'use-est-btn': 'autoFilled', 'rep-undo': 'repUndone' });
let _pendingAction = null;
function actionAvailable(n) {
  if (n.disabled || n.hidden || (n.getAttribute && n.getAttribute('aria-disabled') === 'true')) return false;
  if (n.style && n.style.display === 'none') return false;
  if (typeof n.getClientRects === 'function' && n.getClientRects().length === 0) return false;   // not rendered (a hidden ancestor)
  return true;
}
function markAction(type, root, e) {
  if (!e || !e.isTrusted) return;
  const acts = RF_FIELD_ACTIONS[type] || {};
  for (let n = e.target; n && n !== root; n = n.parentNode) {
    if (!n.id || !(n.id in acts)) continue;
    const field = $(acts[n.id]);
    if (!field || !field.dataset || !actionAvailable(n)) return;
    settleAction();
    const signal = RF_ACTION_SIGNAL[n.id];
    _pendingAction = { field, signal, prior: field.dataset[signal] };
    if (field.dataset[signal] !== undefined) field.dataset.rfPriorSignal = signal + ':' + field.dataset[signal];   // C1 §4A M1: the action may need the flag it had (Undo's provenance)
    delete field.dataset[signal];
    if (typeof setTimeout === 'function') setTimeout(settleAction, 0);   // settles even if the bubble listener never runs
    return;
  }
}
function settleAction() {
  const p = _pendingAction;
  if (!p) return;
  _pendingAction = null;
  delete p.field.dataset.rfPriorSignal;
  if (p.field.dataset[p.signal]) p.field.dataset.rfInvestor = '1';
  else if (p.prior !== undefined) p.field.dataset[p.signal] = p.prior;
}
function formControls(type) {
  const root = $(FORM[type]);
  return root ? [...root.querySelectorAll('input, select, textarea')].filter((el) => el.id) : [];
}
// RF-01 (owner phone audit 2026-12-21): the tag beside an untouched assumption read "defaulted" — in lending, a loan gone bad.
// It now reads "assumed". The model's own tag value is unchanged.
function tagText(tag) { return tag === 'defaulted' ? 'assumed' : tag; }
function hideNote(type) { const n = $('rf-carried-' + type); if (n) { n.hidden = true; n.textContent = ''; } }

// Clear & New Deal and a saved-deal review (main.js) end Rapid Fire's hold on that analyzer: its line
// goes, its form no longer counts as Rapid Fire's untouched last transfer, and a default-loan mark is dropped.
export function rfForgetCarry(type) {
  hideNote(type);
  if (type in _lastCarry) _lastCarry[type] = null;
  const loan = LOAN_FIELD[type] && $(LOAN_FIELD[type]);
  if (loan) delete loan.dataset.rfDefault;
  if (type in FORM) for (const el of formControls(type)) if (el.dataset) { delete el.dataset.rfInvestor; delete el.dataset.rfCarried; }   // the investor's edits (and Rapid Fire's marks) went with the form
}

// The app's selected market, read fresh on every render (sign-in can hydrate markets at any time).
function syncMarket() {
  let mk = null;
  try { mk = _deps.getMarket ? _deps.getMarket() : null; } catch { mk = null; }
  _state = rfSetMarket(_state, mk);
}

// The Rapid Fire card at the top of Fix & Flip (openRapidFire()) and of Rentals (openRapidFire('rental')).
// Rentals access (Dan, 2026-12-01; Aaron's 2026-11-30 direction): the Rentals card is always there, on every
// sub-view and for every account. While a rental analyzer holds a Rapid Fire transfer it is that analyzer's way back (the
// reviewed return, rfReturn); otherwise it is an ordinary entry, and Back returns to Rentals as it was left.
export function openRapidFire(from) {
  if (from === 'rental' && (_lastCarry.ltr || _lastCarry.brrr || _lastCarry.rental)) { rfReturn(); return; }
  _openedFrom = from === 'rental' ? 'rental' : 'card';
  if (_deps.showPage) _deps.showPage('rapid');
  render();
}
// The on-screen Back (iOS standalone has no Back gesture): the view stack's own step back when there is
// one, otherwise the page whose card opened Rapid Fire (Fix & Flip or Rentals). Navigation hotfix (Dan,
// 2026-11-30): when Rapid Fire was reached as the way back from a transfer, the entry below it is that
// analyzer, so Back goes straight to Fix & Flip (where Rapid Fire lives) instead of bouncing into it again.
export function rfBack() {
  if (_openedFrom !== 'return' && _deps.back && _deps.back()) return;
  const home = _openedFrom === 'rental' ? 'rental' : 'flip';
  _openedFrom = 'card';
  if (_deps.showPage) _deps.showPage(home);
}
// Navigation hotfix (Dan, 2026-11-30; Aaron's live iPhone test of 0ee767a): after "Open the full analyzer"
// the rental analyzer had no way back to Rapid Fire — the installed iPhone app has no browser Back or edge
// swipe, so only the bottom Fix & Flip tab and the card got out. The Rentals card now returns while Rentals
// holds a Rapid Fire transfer. Navigation only: Rapid Fire's inputs, strategy and assumptions stay as they
// are, the analyzer keeps its numbers, nothing is cleared or saved, and nothing asks. (Fix & Flip's own way
// back is the Rapid Fire card at the top of that page.)
export function rfReturn() {
  _openedFrom = 'return';
  if (_deps.showPage) _deps.showPage('rapid');
  render();
  if (typeof window !== 'undefined' && window.scrollTo) window.scrollTo(0, _returnY || 0);   // where the investor left Rapid Fire
}

export function rfUiSetStrategy(strategy) { _state = rfSetStrategy(_state, strategy); render(); }
export function rfUiSetStrMode(mode) { _state = rfSetStrMode(_state, mode); render(); }   // DF-RF-STR
export function rfUiSetBrrrr(on) { _state = rfSetBrrrr(_state, on); render(); }

function render() {
  if (typeof document === 'undefined' || !$('page-rapid')) return;
  syncMarket();
  const path = rfPath(_state);
  const isHold = _state.strategy === 'hold', isStr = path === 'str';
  const rFlip = $('rf-s-flip'), rHold = $('rf-s-hold'), rStr = $('rf-s-str');
  if (rFlip) rFlip.checked = !isHold && !isStr;
  if (rHold) rHold.checked = isHold;
  if (rStr) rStr.checked = isStr;
  const bWrap = $('rf-brrrr-wrap'); if (bWrap) bWrap.hidden = !isHold;
  const bBox = $('rf-brrrr'); if (bBox) bBox.checked = !!_state.brrrr;
  const arvF = $('rf-arv-field'); if (arvF) arvF.hidden = !(path === 'flip' || path === 'brrrr');
  const rentF = $('rf-rent-field'); if (rentF) rentF.hidden = !(path === 'hold' || path === 'brrrr');
  const swap = arvF && arvF.parentNode; if (swap && swap.classList) { swap.classList.toggle('rf-one', path !== 'brrrr'); swap.hidden = isStr; }
  // DF-RF-STR: the Short-Term inputs — a nightly rate with occupancy, or gross monthly revenue (both kept when switching).
  const strBox = $('rf-str-fields'); if (strBox) strBox.hidden = !isStr;
  const monthly = _state.strMode === 'monthly';
  const mN = $('rf-str-mode-nightly'), mM = $('rf-str-mode-monthly');
  if (mN) mN.checked = !monthly;
  if (mM) mM.checked = monthly;
  const nRow = $('rf-str-nightly-row'); if (nRow) nRow.hidden = monthly;
  const rRow = $('rf-str-rev-row'); if (rRow) rRow.hidden = !monthly;
  const hint = $('rf-nightly-hint'); if (hint) { const h = rfStrHint(_state); hint.textContent = h || ''; hint.hidden = !h; }
  renderOcc(false);
  for (const [id, key] of Object.entries(MAIN_FIELDS)) {
    const el = $(id); if (!el) continue;
    if ((_state.invalid || {})[key]) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
  }
  renderAssumptions(_assumptionPath !== assumptionKey());
  renderResults();
}
// DF-RF-STR: the occupancy field beside the nightly rate — the same value, tag, note and "not applied" message as an
// assumption row. The field being typed in is never rewritten, unless `settle` after the investor leaves it.
function renderOcc(settle) {
  const el = $('rf-occ');
  if (!el) return;
  const a = rfAssumptions(_state, 'str').find((x) => x.key === 'occ');
  const active = typeof document !== 'undefined' ? document.activeElement : null;
  if (a.tag === 'defaulted' && !a.bad && (el !== active || settle)) el.value = numShown(a);
  if (a.bad) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
  const tag = $('rf-occ-tag'); if (tag) tag.textContent = a.bad ? 'not applied' : tagText(a.tag);
  const note = $('rf-occ-note'); if (note && note.textContent !== (a.note || '')) note.textContent = a.note || '';
  const err = $('rf-occ-err');
  if (err) { err.hidden = !a.bad; err.textContent = a.bad ? 'Enter a number from ' + a.bounds[0] + ' to ' + a.bounds[1] + '. Using the default until then.' : ''; }
}
// The assumption list is rebuilt when the path or the market changes (the tax row's label follows the market).
function assumptionKey() { return rfPath(_state) + '|' + ((_state.market && _state.market.id) || ''); }

function renderResults() {
  const m = rapidFireModel(_state);
  const box = $('rf-results');
  if (box) {
    box.innerHTML = m.results.map((r) => {
      const v = m.ready ? r.value : null;
      const range = v && v.isRange;
      const cls = rfValueClass(r.key, v);
      return '<div class="rf-card" data-rf-result="' + r.key + '">'
        + '<div class="rf-label">' + escapeHtml(r.label) + (range ? ' <span class="rf-range-tag">range</span>' : '') + '</div>'
        + '<div class="rf-value' + (cls ? ' ' + cls : '') + '">' + escapeHtml(rfFormatValue(r.key, v)) + '</div>'
        + (m.ready && r.note ? '<div class="rf-note">' + escapeHtml(r.note) + '</div>' : '')
        + '</div>';
    }).join('');
  }
  // Owner ruling 2026-12-28: the quick answer, above the figures. Its class comes from the full analyzer's own verdict (rapidFire.js rfAnswer).
  const ans = $('rf-verdict');
  if (ans) {
    const a = m.answer;
    ans.hidden = !a;
    ans.className = 'verdict rf-verdict' + (a ? ' ' + a.cls : '');
    ans.innerHTML = a ? '<div class="vtag">' + escapeHtml(a.tag) + '</div><div class="vlabel">' + escapeHtml(a.head) + '</div><p class="rf-why">' + escapeHtml(a.why) + '</p>'
      + (a.other ? '<p class="rf-why">' + escapeHtml(a.other) + '</p>' : '') + '<p class="rf-basis">' + escapeHtml(a.basis) + '</p>' : '';
  }
  const prompt = $('rf-prompt');
  if (prompt) { prompt.textContent = m.ready ? '' : m.prompts[0] || ''; prompt.hidden = m.ready; }
  const rng = $('rf-range-note');
  if (rng) {
    const showRange = m.ready && m.repLow !== m.repHigh;
    rng.hidden = !showRange;
    rng.textContent = showRange ? 'Ranges run your repair estimate from ' + money(m.repLow) + ' to ' + money(m.repHigh) + '.' : '';
  }
  const warn = $('rf-warnings');
  if (warn) {
    // The answer above says good, maybe or bad and why, so the 3.5.6 "no warning signs" line is gone (it could stand under a maybe)
    // and the one warning that would only repeat the answer's own sentence is left out.
    const said = m.answer && m.answer.said;
    const items = m.ready ? [...m.warnings.filter((w) => !(said && w.startsWith(said))).map((w) => ['warn', w]), ...m.flags.map((f) => ['flag', f])] : [];
    warn.innerHTML = items.map(([k, t]) => '<li class="rf-' + k + '">' + escapeHtml(t) + '</li>').join('');
    warn.hidden = items.length === 0;
  }
  const full = $('rf-full'); if (full) full.disabled = !m.ready;
  const fullNote = $('rf-full-note');
  if (fullNote) { const c = rfCarryOver(_state); fullNote.textContent = c.note; void RF_FULL_NOTE_END; }   // RF-02 (owner phone audit 2026-12-21): one line saying what carries over; it ran to six lines of fine print
  // Review L1: one short, settled summary for screen readers instead of re-announcing every card per keystroke.
  const status = $('rf-status');
  if (status) {
    clearTimeout(_statusTimer);
    const text = m.ready ? m.answer.head + '. ' + m.answer.why + ' ' + m.results.map((r) => r.label + ': ' + rfFormatValue(r.key, r.value)).join('. ') + '.' : '';
    _statusTimer = setTimeout(() => { status.textContent = text; }, 900);
  }
}

// Assumptions: rebuilt when the path changes; otherwise only tags, messages and computed defaults refresh
// (never the field being typed in, unless `settle` after the investor leaves it).
function renderAssumptions(rebuild, settle = false) {
  const list = $('rf-assumption-list');
  if (!list) return;
  const path = rfPath(_state);
  let m = rapidFireModel(_state);
  const financed = !!_state.financed[path];
  if (rebuild || _assumptionPath !== assumptionKey()) {
    _assumptionPath = assumptionKey();
    _state = rfClearBad(_state, path);          // closure L-a: a rebuilt list never shows an error next to the default it uses
    list.innerHTML =
      '<label class="rf-fin"><input type="checkbox" id="rf-financed"' + (financed ? ' checked' : '') + ' aria-describedby="rf-fin-note"> Model with financing</label>'
      + '<p class="rf-anote" id="rf-fin-note">' + escapeHtml(RF_LABELS.financing) + '. Turn off for an all-cash view.</p>'
      + m.assumptions.filter((a) => !(path === 'str' && a.key === 'occ')).map((a) => {   // DF-RF-STR: occupancy is on the screen itself
        const id = 'rf-a-' + a.key;
        const desc = 'rf-t-' + a.key + (a.note ? ' rf-n-' + a.key : '') + ' rf-e-' + a.key;
        return '<div class="rf-arow" data-rf-row="' + a.key + '"' + (a.financed && !financed ? ' hidden' : '') + '>'
          + '<label for="' + id + '">' + escapeHtml(a.label) + '</label>'
          + '<div class="rf-ainput">' + (a.unit === '$' ? '<span class="rf-unit">$</span>' : '')
          + '<input type="text" inputmode="decimal" id="' + id + '" data-rf-key="' + a.key + '" data-rf-unit="' + escapeHtml(a.unit) + '" value="' + escapeHtml(numShown(a)) + '" aria-describedby="' + desc + '">'
          + (a.unit !== '$' ? '<span class="rf-unit">' + escapeHtml(a.unit) + '</span>' : '') + '</div>'
          + '<span class="rf-tag" id="rf-t-' + a.key + '" data-rf-tag="' + a.key + '">' + tagText(a.tag) + '</span>'
          + (a.note ? '<div class="rf-anote" id="rf-n-' + a.key + '">' + escapeHtml(a.note) + '</div>' : '')
          + '<div class="rf-aerr" id="rf-e-' + a.key + '" data-rf-err="' + a.key + '" hidden></div>'
          + '</div>';
      }).join('');
    return;
  }
  const active = typeof document !== 'undefined' ? document.activeElement : null;
  for (const a of m.assumptions) {
    if (path === 'str' && a.key === 'occ') continue;   // DF-RF-STR: renderOcc
    const tag = list.querySelector('[data-rf-tag="' + a.key + '"]'); if (tag) tag.textContent = a.bad ? 'not applied' : tagText(a.tag);
    const nt = $('rf-n-' + a.key); if (nt && a.note && nt.textContent !== a.note) nt.textContent = a.note;   // RF-P1 H8: the note follows entered / defaulted
    const err = list.querySelector('[data-rf-err="' + a.key + '"]');
    if (err) { err.hidden = !a.bad; err.textContent = a.bad ? 'Enter a number from ' + a.bounds[0] + ' to ' + a.bounds[1].toLocaleString('en-US') + '. Using the default until then.' : ''; }
    const inp = list.querySelector('[data-rf-key="' + a.key + '"]');
    if (inp) {
      if (a.bad) inp.setAttribute('aria-invalid', 'true'); else inp.removeAttribute('aria-invalid');
      if (a.tag === 'defaulted' && !a.bad && (inp !== active || settle)) inp.value = numShown(a);
    }
    const row = list.querySelector('[data-rf-row="' + a.key + '"]'); if (row) row.hidden = !!(a.financed && !financed);
  }
}

// ── The transfer into the full analyzer (Aaron, live call 2026-11-29 18:31, via Dan) ──
// No "same deal" guess of any kind; property identity is never inferred from financial inputs:
//  1. EVERY transfer starts a fresh analysis: that analyzer's own Clear & New Deal runs first, so nothing
//     from a previous deal (tax, insurance, address, loan or result) carries over.
//  2. Before that wipes unsaved analyzer content (any control the investor changed, any detail typed, or what a saved deal filled), or
//     ends an active saved-deal review, the investor confirms. Cancel changes nothing. The analyzer exactly
//     as Rapid Fire's last transfer left it holds nothing of the investor's, so it is replaced without asking.
//  3. A saved deal is never modified or deleted: ending a review only stops it (the record is untouched);
//     this module never saves.
// Order (review M1): values are written FIRST, then the page and sub-view switch, then each written field
// announces the change, so the market presets and stale watch see the new numbers.
function formSnapshot(type) {
  if (!$(FORM[type])) return '';
  return formControls(type)
    .map((el) => el.id + '=' + (el.type === 'checkbox' || el.type === 'radio' ? (el.checked ? '1' : '0') : el.value)
      + (el.dataset.userEdited ? '*' : '') + (el.dataset.reviewPrefill ? '#' : '') + (el.dataset.rfInvestor ? '!' : '')).join('|');
}
// Property details the investor typed (F-1, Dan 2026-11-29): these fields carry no "user-edited" mark when
// typed, so they are judged by value. An address counts when it is not empty; a City / State counts unless
// the address parser auto-filled it; a property type, unit count or (Fix & Flip) square footage counts when
// it differs from the form's own HTML default. Automatic defaults never ask.
const DETAILS = {
  flip: ['f-addr', 'f-city', 'f-state', 'f-ptype', 'f-units', 'sqft'],
  ltr:  ['l-addr', 'l-city', 'l-state', 'l-ptype', 'l-units'],
  brrr: ['b-addr', 'b-city', 'b-state', 'b-ptype', 'b-units'],
  rental: ['v-addr', 'v-city', 'v-state', 'v-county', 'v-zip', 'v-ptype', 'v-units'],   // DF-RF-STR (its County and ZIP are typed details too)
};
function htmlDefault(el) {
  if (el.tagName === 'SELECT') {
    const opts = [...(el.options || [])];
    const o = opts.find((x) => x.defaultSelected) || opts[0];
    return o ? String(o.value) : '';
  }
  return el.defaultValue == null ? '' : String(el.defaultValue);
}
function detailEntered(el) {
  const v = String(el.value ?? '').trim();
  if (v === '') return false;
  if (/-(city|state)$/.test(el.id)) return !(el.dataset && el.dataset.autoFilled);
  return v !== htmlDefault(el).trim();
}
function hasUserContent(type) {
  const root = $(FORM[type]);
  if (!root) return false;
  if ((DETAILS[type] || []).some((id) => { const el = $(id); return !!el && detailEntered(el); })) return true;
  return [...root.querySelectorAll('input, select, textarea')].some((el) =>
    (el.dataset && (el.dataset.rfInvestor || (el.dataset.userEdited && !el.dataset.rfCarried) || el.dataset.reviewPrefill || el.dataset.explicitBlank))   // F1: rfInvestor = any control the investor changed; a number Rapid Fire carried is not theirs until they change it
    || (/-(deal-name|notes)$/.test(el.id) && String(el.value || '').trim() !== ''));
}
// §4A F2 (Dan, 2026-11-30): the new draft also returns every select to its HTML default (the LTR / BRRRR
// property type; Clear & New Deal itself is unchanged), so no previous deal's choice survives a transfer.
function freshSelects(type) {
  for (const el of formControls(type)) {
    if (String(el.tagName || '').toUpperCase() !== 'SELECT') continue;
    el.value = htmlDefault(el);
    if (el.dataset) { delete el.dataset.userEdited; delete el.dataset.reviewPrefill; delete el.dataset.rfInvestor; }
  }
}
export function rfOpenFullAnalyzer(opts = {}) {
  const m = rapidFireModel(_state);
  if (!m.ready) return { status: 'incomplete' };
  const c = rfCarryOver(_state);
  const last = _lastCarry[c.type];
  const reviewing = _deps.reviewing ? _deps.reviewing(c.type) : null;
  const untouched = !!last && !reviewing && last.snap === formSnapshot(c.type);   // still exactly Rapid Fire's last transfer
  if (!opts.confirmed && (reviewing || (!untouched && hasUserContent(c.type)))) {   // rule 2
    const txt = $('rf-replace-text');
    if (txt) txt.textContent = (reviewing
      ? 'This ends your review of \u201c' + reviewing + '\u201d in ' + ANALYZER_NAME[c.type] + ' without changing the saved deal. '
      : 'The ' + ANALYZER_NAME[c.type] + ' analyzer holds details you entered. ')
      + 'Starting a new analysis there replaces them; anything you haven\u2019t saved will be lost. Saved deals are never changed.';
    _pendingTransfer = true;
    if (_deps.openModal) _deps.openModal('modal-rf-replace');
    return { status: 'confirm', reviewing: !!reviewing };
  }
  if (_deps.clearDeal) _deps.clearDeal(c.type);                  // rule 1: a new draft (ends a review; saves nothing)
  freshSelects(c.type);                                            // F2: the property type starts at its default too
  // DF-RF-STR: owner-paid utilities start at the form's own HTML default in Rapid Fire's new draft. Clear & New Deal already
  // restores it (main.js resetAnalyzerProtection); this keeps the transfer's figures matching the screen by itself.
  for (const id of c.fresh || []) { const el = $(id); if (el) { el.value = htmlDefault(el); if (el.dataset) { delete el.dataset.userEdited; delete el.dataset.reviewPrefill; delete el.dataset.rfInvestor; delete el.dataset.rfCarried; } } }
  const written = [];
  const put = (el, v, own, exact = false) => {
    el.value = v === '' ? '' : exact ? String(v) : Math.round(v).toLocaleString('en-US');   // RF-P2: `exact` keeps an entered percent such as 5.5 as typed
    if (own && v !== '') { el.dataset.userEdited = '1'; el.dataset.rfCarried = '1'; } else { delete el.dataset.userEdited; delete el.dataset.rfCarried; }   // rfCarried: Rapid Fire's own mark, not the investor's
    delete el.dataset.autoFilled; delete el.dataset.reviewPrefill;
    if (_deps.refreshMask) _deps.refreshMask(el);
  };
  for (const [id, v] of Object.entries(c.fields)) {
    const el = $(id);
    if (!el || v == null) continue;
    const assumed = !!(c.assumed && c.assumed[id]);
    put(el, v, !assumed, !!(c.exactFields && c.exactFields[id]));   // the investor's own number: market presets must not replace it (DF-RF-STR: a percent is written as is)
    if (assumed) el.dataset.rfDefault = '1'; else delete el.dataset.rfDefault;
    written.push(el);
  }
  for (const [id, v] of Object.entries(rfExpenseCarry(_state))) { const el = $(id); if (el) { put(el, v, true); written.push(el); } }
  for (const [id, a] of Object.entries(rfAssumptionCarry(_state))) { const el = $(id); if (el) { put(el, a.value, true, a.exact); el.dataset.zeroEntered = '1'; written.push(el); } }   // RF-P2: an entered holding cost / vacancy only (7j: the investor's own entry)
  _returnY = (typeof window !== 'undefined' && window.scrollY) || 0;   // read before the page changes (showPage scrolls to the top)
  navigate(c);
  for (const el of written) { try { el.dispatchEvent(new Event('input', { bubbles: true })); } catch {} }
  // DF-RF-STR: a switch the analyzer uses to hold a value (Short-Term: self-managed = a 0% manager), turned on through its own
  // handler (an untrusted change event: the analyzer's own code runs, and it is not counted as the investor's edit).
  for (const [id, on] of Object.entries(c.toggles || {})) {
    const el = $(id); if (!el) continue;
    el.checked = !!on;
    if (el.dataset) el.dataset.rfCarried = '1';
    try { el.dispatchEvent(new Event('change', { bubbles: true })); } catch {}
  }
  const note = $('rf-carried-' + c.type);
  if (note) { note.textContent = c.pageNote || ''; note.hidden = !c.pageNote; }
  _lastCarry[c.type] = { snap: formSnapshot(c.type) };
  return { status: 'opened', page: c.page, view: c.view, fields: written.map((e) => e.id) };
}
function navigate(c) {
  if (_deps.showPage) _deps.showPage(c.page);
  if (c.view && _deps.switchRentalView) _deps.switchRentalView(c.view, $('subtab-' + c.view));
  // RF-07 (owner phone audit 2026-12-21): the analyzer opens where the carried figures leave off, not at its first step.
  if (_deps.afterOpen) { try { _deps.afterOpen(c.type); } catch { /* the analyzer still opens */ } }
}
// The confirmation sheet's two answers. Cancel closes it and changes nothing.
// RF-P1 H1 (Dan / GPT, 2026-12-02): the pending transfer is taken BEFORE the sheet closes, and every other way the
// sheet is dismissed (Keep, Escape, Back, the backdrop — each removes its "active" class through main.js closeModal)
// drops it at once (watchSheet). A confirmation also counts only while the sheet is actually open, so a stale one
// can never start a transfer.
export function rfConfirmReplace() {
  const armed = _pendingTransfer && !(_sheet && !_sheet.classList.contains('active'));
  _pendingTransfer = false;
  if (_deps.closeModal) _deps.closeModal('modal-rf-replace');
  if (!armed) return { status: 'none' };
  return rfOpenFullAnalyzer({ confirmed: true });
}
let _sheet = null;
function watchSheet() {
  const s = $('modal-rf-replace');
  if (!s || s === _sheet || !s.classList || typeof MutationObserver !== 'function') return;
  _sheet = s;
  new MutationObserver(() => { if (!s.classList.contains('active')) _pendingTransfer = false; }).observe(s, { attributes: true, attributeFilter: ['class'] });
}
export function rfCancelReplace() {
  _pendingTransfer = false;
  if (_deps.closeModal) _deps.closeModal('modal-rf-replace');
  return { status: 'cancelled' };
}
