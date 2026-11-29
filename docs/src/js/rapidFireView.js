// ─── Rapid Fire any-exit v1: the screen (DOM glue only) ──────────────────────
// All numbers come from rapidFire.js (which only calls the finance.js engines).
// No top-level DOM access: main.js calls initRapidFire() once at boot, and the
// Node suites can import this module without a page.
import { parseNumOpt, escapeHtml } from './format.js';
import {
  rfInitialState, rfPath, rfSetStrategy, rfSetBrrrr, rfSetField, rfSetFinanced, rfSetOverride,
  rapidFireModel, rfCarryOver, RF_LABELS,
} from './rapidFire.js';

let _state = rfInitialState();
let _deps = { showPage: null, switchRentalView: null, refreshMask: null };
let _assumptionPath = null;           // which path's assumption list is on screen

const $ = (id) => (typeof document !== 'undefined' ? document.getElementById(id) : null);
const MAIN_FIELDS = { 'rf-price': 'price', 'rf-rep-low': 'repLow', 'rf-rep-high': 'repHigh', 'rf-arv': 'arv', 'rf-rent': 'rent' };

export function rapidFireState() { return _state; }

// Money: "$34,750", "−$715" (a real minus sign before the dollar sign).
function money(n) { const r = Math.round(n); return (r < 0 ? '−$' : '$') + Math.abs(r).toLocaleString('en-US'); }
function fmtValue(key, v) {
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
    el.addEventListener('input', () => { _state = rfSetField(_state, key, parseNumOpt(el.value) ?? null); render(); });
  }
  const list = $('rf-assumption-list');
  if (list && !list.dataset.rfWired) {
    list.dataset.rfWired = '1';
    list.addEventListener('input', (e) => {
      const t = e.target;
      if (!t || !t.dataset) return;
      const path = rfPath(_state);
      if (t.id === 'rf-financed') { _state = rfSetFinanced(_state, path, t.checked); renderAssumptions(true); renderResults(); return; }
      if (!t.dataset.rfKey) return;
      _state = rfSetOverride(_state, path, t.dataset.rfKey, parseNumOpt(t.value) ?? null);
      renderAssumptions(false); renderResults();
    });
    list.addEventListener('change', (e) => { if (e.target && e.target.dataset && e.target.dataset.rfKey) renderAssumptions(false); });   // a cleared field shows its default again
  }
}

export function openRapidFire() {
  if (_deps.showPage) _deps.showPage('rapid');
  render();
}

export function rfUiSetStrategy(strategy) { _state = rfSetStrategy(_state, strategy); render(); }
export function rfUiSetBrrrr(on) { _state = rfSetBrrrr(_state, on); render(); }

function render() {
  if (typeof document === 'undefined' || !$('page-rapid')) return;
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
  renderAssumptions(_assumptionPath !== path);
  renderResults();
}

function renderResults() {
  const m = rapidFireModel(_state);
  const box = $('rf-results');
  if (box) {
    box.innerHTML = m.results.map((r) => {
      const v = m.ready ? r.value : null;
      const range = v && v.isRange;
      const neg = v && v.low < 0 && r.key !== 'dscr';
      return '<div class="rf-card" data-rf-result="' + r.key + '">'
        + '<div class="rf-label">' + escapeHtml(r.label) + (range ? ' <span class="rf-range-tag">range</span>' : '') + '</div>'
        + '<div class="rf-value' + (neg ? ' rf-neg' : '') + '">' + escapeHtml(fmtValue(r.key, v)) + '</div>'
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
}

// Assumptions: rebuilt when the path changes; otherwise only tags and computed defaults refresh
// (never the field being typed in).
function renderAssumptions(rebuild) {
  const list = $('rf-assumption-list');
  if (!list) return;
  const path = rfPath(_state);
  const m = rapidFireModel(_state);
  const financed = !!_state.financed[path];
  if (rebuild || _assumptionPath !== path) {
    _assumptionPath = path;
    list.innerHTML =
      '<label class="rf-fin"><input type="checkbox" id="rf-financed"' + (financed ? ' checked' : '') + '> Model with financing'
      + ' <span class="rf-anote">' + escapeHtml(RF_LABELS.financing) + '. Turn off for an all-cash view.</span></label>'
      + m.assumptions.map((a) => {
        const id = 'rf-a-' + a.key;
        return '<div class="rf-arow" data-rf-row="' + a.key + '"' + (a.financed && !financed ? ' hidden' : '') + '>'
          + '<label for="' + id + '">' + escapeHtml(a.label) + '</label>'
          + '<div class="rf-ainput">' + (a.unit === '$' ? '<span class="rf-unit">$</span>' : '')
          + '<input type="text" inputmode="decimal" id="' + id + '" data-rf-key="' + a.key + '" value="' + escapeHtml(numShown(a)) + '">'
          + (a.unit !== '$' ? '<span class="rf-unit">' + escapeHtml(a.unit) + '</span>' : '') + '</div>'
          + '<span class="rf-tag" data-rf-tag="' + a.key + '">' + a.tag + '</span>'
          + (a.note ? '<div class="rf-anote">' + escapeHtml(a.note) + '</div>' : '')
          + '</div>';
      }).join('');
    return;
  }
  const active = typeof document !== 'undefined' ? document.activeElement : null;
  for (const a of m.assumptions) {
    const tag = list.querySelector('[data-rf-tag="' + a.key + '"]'); if (tag) tag.textContent = a.tag;
    const inp = list.querySelector('[data-rf-key="' + a.key + '"]');
    if (inp && inp !== active && a.tag === 'defaulted') inp.value = numShown(a);
    const row = list.querySelector('[data-rf-row="' + a.key + '"]'); if (row) row.hidden = !!(a.financed && !financed);
  }
}

// The path into the full analyzer: the matching page, these inputs, protected from market presets.
export function rfOpenFullAnalyzer() {
  const m = rapidFireModel(_state);
  if (!m.ready) return { status: 'incomplete' };
  const c = rfCarryOver(_state);
  if (_deps.showPage) _deps.showPage(c.page);
  if (c.view && _deps.switchRentalView) _deps.switchRentalView(c.view, $('subtab-' + c.view));
  for (const [id, v] of Object.entries(c.fields)) {
    const el = $(id);
    if (!el || v == null) continue;
    el.value = Math.round(v).toLocaleString('en-US');
    el.dataset.userEdited = '1';          // the investor's own number: market presets must not replace it
    delete el.dataset.autoFilled;
    if (_deps.refreshMask) _deps.refreshMask(el);
  }
  return { status: 'opened', page: c.page, view: c.view };
}
