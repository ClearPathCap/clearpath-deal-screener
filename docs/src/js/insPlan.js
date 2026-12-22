// ─── Insurance planning figure, one tap (3.5.7) ────────────────────────────────
// Owner ruling (Aaron, 2026-12-22): "add the one tap insurance estimate option so a
// beginner can keep moving forward". It amends the earlier rule that only an entered
// insurance figure counts, and only this far: on Long-Term and BRRRR a blank
// Insurance box is still unknown and the analysis still says Pending. DealFit never
// fills the box by itself. It OFFERS its planning figure (Rapid Fire's own
// preliminary assumption: 1% of the price a year; BRRRR, of the higher of price and
// after-repair value) and writes it only when the investor taps.
//
// After the tap the box holds an ordinary figure, so every later step treats it as
// entered; the note under the box says it is DealFit's until they type their own.
// The state lives on the field (dataset.planFigure = the number written), so a
// reset, a reviewed saved deal or a typed figure ends it without being told.
export const INS_PLAN_PCT = 1.0;

const SPEC = {
  ltr:  { ins: 'l-ins', basis: ['l-price'],          run: 'analyzeLtr',  of: 'the price' },
  brrr: { ins: 'b-ins', basis: ['b-price', 'b-arv'], run: 'analyzeBrrr', of: 'the higher of price and after-repair value' },
};
const num = (s) => { const n = parseFloat(String(s == null ? '' : s).replace(/[^0-9.]/g, '')); return Number.isFinite(n) ? n : 0; };
const usd = (n) => '$' + n.toLocaleString('en-US');

// 1% a year of the largest basis figure; 0 when there is no price yet.
export function insPlanFigure(basisValues) {
  const b = Math.max(0, ...(basisValues || []).map(num));
  return b > 0 ? Math.round(b * INS_PLAN_PCT / 100) : 0;
}

// What the note under the box says. `mark` is the figure DealFit last wrote; `locked` is a reviewed saved deal's own figure.
//   offer : the box is blank and there is a price        → one tap fills it
//   using : the box still holds the figure DealFit wrote → say so
//   none  : the investor's own figure, or nothing to offer
export function insPlanState(value, mark, figure, locked) {
  const v = String(value == null ? '' : value).trim();
  if (mark && !locked && v !== '' && num(v) === num(mark)) return { mode: 'using', figure: figure > 0 ? figure : num(mark) };
  if (v === '' && figure > 0) return { mode: 'offer', figure };
  return { mode: 'none', figure: 0 };
}

export function insPlanNoteText(type, st) {
  const s = SPEC[type];
  if (!s || !st) return '';
  if (st.mode === 'offer') return 'No quote yet? Use ' + usd(st.figure) + ' a year (est.)';
  if (st.mode === 'using') return 'DealFit\u2019s planning figure (est.): ' + INS_PLAN_PCT + '% of ' + s.of + ' a year. Replace it with your quote when you have one.';
  return '';
}

function parts(type) {
  const s = SPEC[type];
  if (!s || typeof document === 'undefined') return null;
  const el = document.getElementById(s.ins);
  if (!el || !el.dataset) return null;
  const figure = insPlanFigure(s.basis.map((id) => { const b = document.getElementById(id); return b ? b.value : ''; }));
  return { s, el, figure, note: document.getElementById(s.ins + '-note'), st: insPlanState(el.value, el.dataset.planFigure, figure, !!el.dataset.reviewPrefill) };
}
const offerHTML = (figure) => '<button type="button" class="btn-secondary ins-plan-btn">No insurance quote yet? Use DealFit\u2019s planning figure: ' + usd(figure) + ' a year (est.)</button>';
function write(el, figure) { el.value = figure.toLocaleString('en-US'); el.dataset.planFigure = String(figure); }

// True while the Insurance box holds the figure DealFit wrote (the result's breakdown says so).
export function usingInsPlan(type) {
  try { const p = parts(type); return !!p && p.st.mode === 'using'; } catch { return false; }
}

export function refreshInsPlan(type) {
  try {
    const p = parts(type);
    if (!p) return;
    if (p.st.mode !== 'using') delete p.el.dataset.planFigure;
    else if (p.figure > 0 && num(p.el.value) !== p.figure) write(p.el, p.figure);   // the price moved: the planning figure follows it
    if (p.note) {
      const text = insPlanNoteText(type, p.st);
      if (p.st.mode === 'offer') p.note.innerHTML = '<button type="button" class="hold-src-toggle ins-plan-use">' + text + '</button>';
      else p.note.textContent = text;
    }
    const box = document.getElementById(type + '-ins-plan');
    if (box && p.st.mode !== 'offer') { box.hidden = true; box.innerHTML = ''; }
    else if (box && !box.hidden) box.innerHTML = offerHTML(p.figure);   // review of f326541: the offer under the verdict follows the price, so it never shows one amount and writes another
  } catch { /* the form stands without the offer */ }
}

// The tap. Never writes over a figure that is there. A result on screen is re-analyzed, from either offer.
export function useInsPlan(type, rerun) {
  try {
    const p = parts(type);
    if (!p || p.st.mode !== 'offer') return false;
    write(p.el, p.figure);
    delete p.el.dataset.userEdited; delete p.el.dataset.reviewPrefill;
    p.el.removeAttribute && p.el.removeAttribute('aria-invalid');
    refreshInsPlan(type);
    // Review of f326541: the write must count as a change to the form, or a result already on screen stays "Pending" with no
    // prompt. The event is not trusted, so no listener takes the figure for a typed one.
    try { if (typeof Event === 'function' && p.el.dispatchEvent) p.el.dispatchEvent(new Event('input', { bubbles: true })); } catch { /* older engines: the re-run below still happens */ }
    const res = document.getElementById(type + '-results');
    const showing = !!(res && res.style && res.style.display === 'block');
    if ((rerun || showing) && typeof window !== 'undefined' && typeof window[p.s.run] === 'function') window[p.s.run]();
    return true;
  } catch { return false; }
}

// On a result that is Pending because Insurance is blank: the same one tap, right under the verdict, then re-analyze.
export function showInsPlanOffer(type, missing) {
  try {
    const p = parts(type);
    const verdict = p && document.getElementById(type + '-verdict');
    if (!verdict) return;
    let box = document.getElementById(type + '-ins-plan');
    const on = !!missing && p.st.mode === 'offer';
    if (!box) {
      if (!on || !document.createElement || !verdict.insertAdjacentElement) return;
      box = document.createElement('div'); box.id = type + '-ins-plan'; box.className = 'ins-plan-offer';
      verdict.insertAdjacentElement('afterend', box);
      box.addEventListener('click', (e) => { if (e.target && e.target.closest && e.target.closest('button')) useInsPlan(type, true); });
    }
    box.hidden = !on;
    box.innerHTML = on ? offerHTML(p.figure) : '';
  } catch { /* the result stands without the offer */ }
}

// Wire the two forms once (main.js). A typed figure is the investor's from the first keystroke.
export function initInsPlan() {
  if (typeof document === 'undefined') return;
  for (const type of Object.keys(SPEC)) {
    const s = SPEC[type], el = document.getElementById(s.ins), note = document.getElementById(s.ins + '-note');
    if (!el) continue;
    const typed = (e) => { if (!e || e.isTrusted) delete el.dataset.planFigure; refreshInsPlan(type); };
    el.addEventListener('input', typed); el.addEventListener('change', typed);
    for (const id of s.basis) {
      const b = document.getElementById(id);
      if (b) { b.addEventListener('input', () => refreshInsPlan(type)); b.addEventListener('change', () => refreshInsPlan(type)); }
    }
    if (note) note.addEventListener('click', (e) => { if (e.target && e.target.closest && e.target.closest('.ins-plan-use')) useInsPlan(type); });
    refreshInsPlan(type);
  }
}
