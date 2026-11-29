// ─── Rapid Fire any-exit v1: the screen (DOM glue only) ──────────────────────
// All numbers come from rapidFire.js (which only calls the finance.js engines).
// No top-level DOM access: main.js calls initRapidFire() once at boot, and the
// Node suites can import this module without a page.
import { escapeHtml } from './format.js';
import {
  rfInitialState, rfPath, rfSetStrategy, rfSetBrrrr, rfSetField, rfSetFinanced, rfSetOverride,
  rapidFireModel, rfCarryOver, rfReadMoney, rfReadNumber, rfValueClass, rfClearBad, RF_LABELS,
  rfSetMarket, rfExpenseAction, rfSameDeal, rfDealSig,
} from './rapidFire.js';

let _state = rfInitialState();
let _deps = { showPage: null, switchRentalView: null, refreshMask: null, back: null, getMarket: null, clearDeal: null };
const _lastCarry = { flip: null, ltr: null, brrr: null };   // what Rapid Fire's last carry wrote into each analyzer
const LOAN_FIELD = { flip: 'f-loan', brrr: 'b-acqloan' };
const PRICE_FIELD = { flip: 'f-ask', ltr: 'l-price', brrr: 'b-price' };
let _assumptionPath = null;           // which path (and market) the assumption list on screen was built for
let _statusTimer = 0;

const $ = (id) => (typeof document !== 'undefined' ? document.getElementById(id) : null);
const MAIN_FIELDS = { 'rf-price': 'price', 'rf-rep-low': 'repLow', 'rf-rep-high': 'repHigh', 'rf-arv': 'arv', 'rf-rent': 'rent' };

export function rapidFireState() { return _state; }

// Money: "$34,750", "−$715" (a real minus sign before the dollar sign).
function money(n) { const r = Math.round(n); return (r < 0 ? '−$' : '$') + Math.abs(r).toLocaleString('en-US'); }
export function rfFormatValue(key, v) {
  if (v == null) return '—';
  const one = (x) => key === 'dscr' ? x.toFixed(2) : money(x) + (key === 'cashflow' ? '/mo' : '');
  return v.isRange ? one(v.low) + ' – ' + one(v.high) : one(v.low);
}
function numShown(a) { return a.unit === '$' ? Math.round(a.value).toLocaleString('en-US') : String(a.value); }

export function initRapidFire(deps = {}) {
  _deps = { ..._deps, ...deps };
  if (typeof document === 'undefined') return;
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
}
function hideNote(type) { const n = $('rf-carried-' + type); if (n) { n.hidden = true; n.textContent = ''; } }

// Clear & New Deal and a saved-deal review (main.js) end Rapid Fire's hold on that analyzer: its line
// goes, its deal no longer counts as Rapid Fire's last carry, and a default-loan mark is dropped (review L3/L4).
export function rfForgetCarry(type) {
  hideNote(type);
  if (type in _lastCarry) _lastCarry[type] = null;
  const loan = LOAN_FIELD[type] && $(LOAN_FIELD[type]);
  if (loan) delete loan.dataset.rfDefault;
}

// The app's selected market, read fresh on every render (sign-in can hydrate markets at any time).
function syncMarket() {
  let mk = null;
  try { mk = _deps.getMarket ? _deps.getMarket() : null; } catch { mk = null; }
  _state = rfSetMarket(_state, mk);
}

export function openRapidFire() {
  if (_deps.showPage) _deps.showPage('rapid');
  render();
}
// The on-screen Back (iOS standalone has no Back gesture): the view stack's own step back when there is
// one, otherwise Fix & Flip.
export function rfBack() {
  if (_deps.back && _deps.back()) return;
  if (_deps.showPage) _deps.showPage('flip');
}

export function rfUiSetStrategy(strategy) { _state = rfSetStrategy(_state, strategy); render(); }
export function rfUiSetBrrrr(on) { _state = rfSetBrrrr(_state, on); render(); }

function render() {
  if (typeof document === 'undefined' || !$('page-rapid')) return;
  syncMarket();
  const path = rfPath(_state);
  const isHold = _state.strategy === 'hold';
  const rFlip = $('rf-s-flip'), rHold = $('rf-s-hold');
  if (rFlip) rFlip.checked = !isHold;
  if (rHold) rHold.checked = isHold;
  const bWrap = $('rf-brrrr-wrap'); if (bWrap) bWrap.hidden = !isHold;
  const bBox = $('rf-brrrr'); if (bBox) bBox.checked = !!_state.brrrr;
  const arvF = $('rf-arv-field'); if (arvF) arvF.hidden = !(path === 'flip' || path === 'brrrr');
  const rentF = $('rf-rent-field'); if (rentF) rentF.hidden = !(path === 'hold' || path === 'brrrr');
  const swap = arvF && arvF.parentNode; if (swap && swap.classList) swap.classList.toggle('rf-one', path !== 'brrrr');
  for (const [id, key] of Object.entries(MAIN_FIELDS)) {
    const el = $(id); if (!el) continue;
    if ((_state.invalid || {})[key]) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
  }
  renderAssumptions(_assumptionPath !== assumptionKey());
  renderResults();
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
    const items = m.ready ? [...m.warnings.map((w) => ['warn', w]), ...m.flags.map((f) => ['flag', f])] : [];
    warn.innerHTML = items.map(([k, t]) => '<li class="rf-' + k + '">' + escapeHtml(t) + '</li>').join('');
    warn.hidden = items.length === 0;
  }
  const full = $('rf-full'); if (full) full.disabled = !m.ready;
  const fullNote = $('rf-full-note');
  if (fullNote) fullNote.textContent = rfCarryOver(_state).note + ' The full analyzer uses its own assumptions.';
  // Review L1: one short, settled summary for screen readers instead of re-announcing every card per keystroke.
  const status = $('rf-status');
  if (status) {
    clearTimeout(_statusTimer);
    const text = m.ready ? m.results.map((r) => r.label + ': ' + rfFormatValue(r.key, r.value)).join('. ') + '.' : '';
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
      + m.assumptions.map((a) => {
        const id = 'rf-a-' + a.key;
        const desc = 'rf-t-' + a.key + (a.note ? ' rf-n-' + a.key : '') + ' rf-e-' + a.key;
        return '<div class="rf-arow" data-rf-row="' + a.key + '"' + (a.financed && !financed ? ' hidden' : '') + '>'
          + '<label for="' + id + '">' + escapeHtml(a.label) + '</label>'
          + '<div class="rf-ainput">' + (a.unit === '$' ? '<span class="rf-unit">$</span>' : '')
          + '<input type="text" inputmode="decimal" id="' + id + '" data-rf-key="' + a.key + '" data-rf-unit="' + escapeHtml(a.unit) + '" value="' + escapeHtml(numShown(a)) + '" aria-describedby="' + desc + '">'
          + (a.unit !== '$' ? '<span class="rf-unit">' + escapeHtml(a.unit) + '</span>' : '') + '</div>'
          + '<span class="rf-tag" id="rf-t-' + a.key + '" data-rf-tag="' + a.key + '">' + a.tag + '</span>'
          + (a.note ? '<div class="rf-anote" id="rf-n-' + a.key + '">' + escapeHtml(a.note) + '</div>' : '')
          + '<div class="rf-aerr" id="rf-e-' + a.key + '" data-rf-err="' + a.key + '" hidden></div>'
          + '</div>';
      }).join('');
    return;
  }
  const active = typeof document !== 'undefined' ? document.activeElement : null;
  for (const a of m.assumptions) {
    const tag = list.querySelector('[data-rf-tag="' + a.key + '"]'); if (tag) tag.textContent = a.bad ? 'not applied' : a.tag;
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

// The path into the full analyzer. Review M1: the values are written FIRST, then the page and sub-view
// switch (so market presets see the new price / ARV), then each field announces the change so a result
// already on that page is marked stale instead of sitting next to new inputs.
// Corrective pass (Dan, 2026-11-29; review M1/M2): if the analyzer holds a DIFFERENT deal (rfSameDeal),
// its own Clear & New Deal runs first — no previous deal's tax, insurance, address, loan or pending
// saved-deal review stays next to the new numbers — and the page says what typed figures were cleared.
// On the same deal, tax and insurance follow rfExpenseAction. An estimate is never written as an entered
// figure, and a default loan is marked so it never reads "Your entry".
export function rfOpenFullAnalyzer() {
  const m = rapidFireModel(_state);
  if (!m.ready) return { status: 'incomplete' };
  const c = rfCarryOver(_state);
  const num = (el) => { if (!el) return null; const r = rfReadMoney(el.value); return r.invalid ? null : r.value; };
  const typed = (id) => { const el = $(id); return el && el.dataset.userEdited && String(el.value || '').trim() !== '' ? el.value : null; };
  const prev = {};
  for (const id of Object.keys(c.fields)) prev[id] = num($(id));
  const before = {};
  for (const id of Object.keys(c.expenses)) {
    const el = $(id);
    if (el) before[id] = { present: String(el.value || '').trim() !== '', userEdited: !!el.dataset.userEdited,
                           arvChanged: c.arvField ? num($(c.arvField)) !== _state.arv : false };
  }
  const sd = rfSameDeal(c, prev, _lastCarry[c.type], _state);
  const lost = [];
  if (!sd.same) {
    for (const [id, key] of Object.entries(c.expenses)) { const v = typed(id); if (v) lost.push((key === 'tax' ? 'tax $' : 'insurance $') + v); }
    const addr = $(c.type === 'flip' ? 'f-addr' : c.type === 'ltr' ? 'l-addr' : 'b-addr');
    if (addr && String(addr.value || '').trim() !== '') lost.push('address');
    if (_deps.clearDeal) _deps.clearDeal(c.type);
    for (const id of Object.keys(c.expenses)) if (before[id]) before[id] = { present: false };   // Clear & New Deal emptied them
  }
  const written = [], cleared = [], kept = [], keptTyped = [];
  const put = (el, v, own) => {
    el.value = v === '' ? '' : Math.round(v).toLocaleString('en-US');
    if (own && v !== '') el.dataset.userEdited = '1'; else delete el.dataset.userEdited;
    delete el.dataset.autoFilled; delete el.dataset.reviewPrefill;
    if (_deps.refreshMask) _deps.refreshMask(el);
  };
  for (const [id, v] of Object.entries(c.fields)) {
    const el = $(id);
    if (!el || v == null) continue;
    const assumed = !!(c.assumed && c.assumed[id]);
    put(el, v, !assumed);                 // the investor's own number: market presets must not replace it
    if (assumed) el.dataset.rfDefault = '1'; else delete el.dataset.rfDefault;
    written.push(el);
  }
  for (const [id, key] of Object.entries(c.expenses)) {
    const el = $(id);
    if (!el || !before[id]) continue;
    const act = rfExpenseAction(_state, key, before[id]);
    if (act.action === 'write') { put(el, act.value, true); written.push(el); }
    else if (act.action === 'clear') { put(el, '', false); cleared.push(el); }
    else { kept.push(el); const v = typed(id); if (v && act.action === 'keep') keptTyped.push((key === 'tax' ? 'tax $' : 'insurance $') + v); }
  }
  const notes = [];
  const list = (a) => a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a.join('');
  // Closure N2: say it for every new deal, name the typed figures, and mention tax only where the analyzer has it.
  if (!sd.same) notes.push('New deal: Clear & New Deal reset the previous numbers here' + (lost.length ? ', including your ' + list(lost) : '') + '.'
    + (Object.keys(c.expenses).length ? ' Enter this property\u2019s tax and insurance; until then the analyzer estimates the tax or shows it Pending.' : ''));
  if (keptTyped.length) notes.push('Same deal: kept your ' + list(keptTyped) + '. If this is a different property, use Clear & New Deal.');
  if (c.pageNote) notes.push(c.pageNote);
  const note = $('rf-carried-' + c.type);
  if (note) { note.textContent = notes.join(' '); note.hidden = notes.length === 0; }
  _lastCarry[c.type] = { sig: rfDealSig(_state), wrote: { ...c.fields } };
  if (_deps.showPage) _deps.showPage(c.page);
  if (c.view && _deps.switchRentalView) _deps.switchRentalView(c.view, $('subtab-' + c.view));
  for (const el of [...written, ...cleared]) { try { el.dispatchEvent(new Event('input', { bubbles: true })); } catch {} }
  return { status: 'opened', page: c.page, view: c.view, newDeal: !sd.same, lost, keptTyped, fields: written.map((e) => e.id), cleared: cleared.map((e) => e.id), kept: kept.map((e) => e.id) };
}
