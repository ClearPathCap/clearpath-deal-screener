// ─── Formatting helpers ───────────────────────────────────────────────────────

// DF-FORMAT-NEG (owner review, 2026-12-14): one rule for every money figure. Round the size, then sign it, so a negative reads
// "\u2212$7,355" everywhere. It read "$-7,354" on tiles and "\u2212$7,355" in the live panel: Math.round sends halves up, so a negative
// half-dollar rounded differently on each screen. Positive figures are unchanged.
export function fmt(n) { const r = Math.round(Math.abs(n)); return (n < 0 && r !== 0 ? '\u2212$' : '$') + r.toLocaleString(); }
// DF-FORMAT-NEG: a negative percentage takes the same minus sign as money ("\u221241.6%" beside "\u2212$36,584"); display only.
export function pct(n) { const r = Math.round(n * 10) / 10; return (r < 0 ? '\u2212' + (-r) : r) + '%'; }
export function cClass(v, good, ok) { return v >= good ? 'good' : v >= ok ? 'warn' : 'bad'; }

// ─── Comma-formatted currency input helper ────────────────────────────────────
// Apply to inputs that should show commas as user types.
// Usage: <input oninput="fmtCurrencyInput(this)">
// Read raw value: parseComma(el.value)

// Strip $, all whitespace (incl. non-breaking space), commas; normalize figure/en/em
// dashes and the Unicode minus to ASCII '-' (so a real negative still reaches B2 validation).
function normalizeNumericString(v) {
  return String(v ?? '')
    .replace(/[‒–—−]/g, '-') // ‒ – — − → -
    .replace(/[$,\s ]/g, '');               // $  ,  spaces  NBSP → removed
}

// Required-style read. Finite number; 0 when empty/unparseable.
// Preserves the existing flip.js contract (blank rep → 0; `|| default` fallbacks still fire).
export function parseComma(v) {
  const n = parseFloat(normalizeNumericString(v));
  return Number.isFinite(n) ? n : 0;
}

// Optional-style read for fields that must fall through to finance.js defaults.
// undefined when empty/unparseable (so `inp.x == null` applies the default); finite number otherwise.
export function parseNumOpt(v) {
  const s = normalizeNumericString(v);
  if (s === '') return undefined;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : undefined;
}

// ─── F-3: decimal-aware currency mask ────────────────────────────────────────
// Money fields accept ordinary currency syntax: optional $, commas and spaces as
// grouping, ONE decimal point, cents capped at two digits. The mask never deletes
// a decimal separator ("1,200.00" can no longer collapse into "120,000"), and
// malformed input (letters, dashes, a second dot) is flagged in place — never
// reshaped into a plausible number. Values are decimal-preserving by design:
// parseComma/parseNumOpt already read "1,200.50" as 1200.5 (shipblocker B3) and
// every engine consumes floats; displays round at the render layer only.
function stripCurrencyNoise(v) {
  return String(v ?? '').replace(/[$,\s ]/g, '');
}

export function isMalformedCurrency(v) {
  const s = stripCurrencyNoise(v);
  if (s === '') return false;                 // blank is not malformed — required/optional rules decide
  return s === '.' || !/^\d*\.?\d*$/.test(s); // digits with at most one decimal point
}

// Canonical {display, value, malformed} for a currency field. Pure — unit-tested
// in Node; fmtCurrencyInput is the thin DOM wrapper around it.
export function currencyMaskValue(raw) {
  const s = stripCurrencyNoise(raw);
  if (s === '') return { display: '', value: null, malformed: false };
  if (isMalformedCurrency(s)) return { display: String(raw), value: null, malformed: true };
  const dot = s.indexOf('.');
  const int = dot === -1 ? s : s.slice(0, dot);
  const dec = dot === -1 ? undefined : s.slice(dot + 1, dot + 3); // cents cap: 2 digits
  const intFmt = (int === '' ? 0 : parseInt(int, 10)).toLocaleString();
  const display = dec === undefined ? intFmt : intFmt + '.' + dec;
  const value = parseFloat((int === '' ? '0' : int) + (dec ? '.' + dec : ''));
  return { display, value, malformed: false };
}

export function fmtCurrencyInput(el) {
  const r = currencyMaskValue(el.value);
  const wrap = el.closest ? el.closest('.field') : null;
  let msg = wrap ? wrap.querySelector('.currency-msg') : null;
  if (r.malformed) {
    // Junk stays visible and flagged — it must never become credible decision data.
    el.classList.add('input-invalid');
    el.setAttribute('aria-invalid', 'true');
    if (!msg && wrap) {
      msg = document.createElement('div');
      msg.className = 'currency-msg';
      wrap.appendChild(msg);
    }
    if (msg) msg.textContent = 'Not a valid dollar amount';
    return;
  }
  el.classList.remove('input-invalid');
  el.removeAttribute('aria-invalid');
  if (msg) msg.textContent = '';
  el.value = r.display;
}

// Numeric-input integrity (2026-09-05): an <input type="number"> holding text the
// browser cannot parse ("7.", "7,") reports value '' and validity.badInput. The
// analyzers read such a field as NaN so validateInputs blocks the run instead of
// a default silently standing in. Node harnesses stub `validity` to exercise it.
export function inputIsIncomplete(el) {
  return !!(el && el.validity && el.validity.badInput);
}

export function initCurrencyInputs() {
  document.querySelectorAll('[data-currency]').forEach(el => {
    // A value already differing from the HTML default before this module ran
    // (fast typing on a slow load, browser form restore) is the user's — protect
    // it from the presets that render right after init.
    if (el.value !== '' && el.value !== (el.defaultValue == null ? '' : String(el.defaultValue))) el.dataset.userEdited = '1';
    // Format any pre-populated values on init
    if (el.value) fmtCurrencyInput(el);
    el.addEventListener('input', (e) => {
      // LIVE INPUT-BINDING DEFECT (Orange Street, 2026-09-04): a dollar value the
      // user typed was never marked userEdited, so the market presets
      // (setLtrPreset / setBrrrPreset, re-run on every slot re-render: sub-tab
      // switch, market hydration, slot click, Clear & New Deal) silently replaced
      // a typed monthly rent / tax with the market default. Only a REAL keystroke
      // marks the field — programmatic .value writes fire no event, and the one
      // synthetic re-format dispatch (flip.js → f-carry) is untrusted by design.
      if (!e || e.isTrusted) { el.dataset.userEdited = '1'; delete el.dataset.reviewPrefill; }   // a real keystroke during a review makes the value the user's own (pass-4 corrective)
      fmtCurrencyInput(el);
    });
  });
}

export function escapeHtml(s) {
  return (s || '').replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

export function buildMetrics(items) {
  return items.map(m =>
    // 3.5.0 audit: `est` marks a computed loan / return figure "(est.)" (GEN-07); `sub` is a short second line under the value (FF-05).
    `<div class="metric${m.wide ? ' metric-wide' : ''}"><div class="mlabel">${m.label}${m.est ? ' <span class="mest">(est.)</span>' : ''}</div><div class="mval ${m.cls}">${m.val}</div>${m.sub ? `<div class="msub ${m.subCls || ''}">${m.sub}</div>` : ''}</div>`
  ).join('');
}

// LTR-02 / BRR-03 (owner phone audit 2026-12-21): a two-part verdict ("Strong Rental — Clears Every DealFit Bar") filled three
// or four large lines on a phone. Its first part is the headline and the rest a smaller line. textContent keeps the whole
// verdict, unchanged, for every non-browser reader; "Bar" (in-house wording) reads "Check" in the smaller line.
export function setVerdictLabel(el, verdict) {
  if (!el) return;
  el.textContent = verdict;
  const v = String(verdict == null ? '' : verdict), i = v.indexOf(' \u2014 ');
  if (i < 0 || typeof el.innerHTML !== 'string') return;
  el.innerHTML = '<span class="vhead">' + escapeHtml(v.slice(0, i)) + '</span><span class="vtail">' + escapeHtml(v.slice(i + 3).replace(/\bBar\b/, 'Check')) + '</span>';
}

export function buildRows(rows) {
  return rows.map(r =>
    `<div class="brow ${r.tot ? 'tot' : ''}"><span class="bl">${r.l}</span><span class="bv" style="${r.color ? 'color:' + r.color : ''}">${r.v}</span></div>`
  ).join('');
}

// ─── Wave A · A6 (2026-09-06): first blocking field navigation ───────────────
// Owner/GPT ruling (live Android defect: Analyze tapped with a required field
// missing above the viewport — nothing visibly happened). When Analyze is
// blocked, the FIRST blocking field is scrolled into a useful position, focused
// (without a second scroll), given accessible invalid semantics
// (aria-invalid + aria-describedby → its visible message), and announced through
// one polite live region per analyzer. Exactly one reveal per run; no other
// input is ever written. Shared by both error paths: the required / malformed
// loop in main.js and the range / incomplete path below.
const _marked = new Map();   // prefix → Set of elements carrying our aria marks
function ensureLiveRegion(prefix) {
  let r = document.getElementById(prefix + '-a11y-status');
  if (!r && typeof document.createElement === 'function') {
    r = document.createElement('div');
    r.id = prefix + '-a11y-status';
    r.className = 'sr-only';
    if (r.setAttribute) { r.setAttribute('role', 'status'); r.setAttribute('aria-live', 'polite'); }
    const anchor = document.getElementById(prefix + '-results');
    anchor?.parentNode?.insertBefore?.(r, anchor);
  }
  return r || null;
}
// `msgId` names the visible message element: `<field>-error` for the required /
// malformed path (main.js), `<field>-issue` for the range / incomplete rows below —
// two namespaces, so one field can never end up with two elements of one id.
export function revealBlockingField(fieldId, message, prefix, msgId = fieldId + '-error') {
  const el = document.getElementById(fieldId);
  if (!el) return false;
  if (typeof el.setAttribute === 'function') {
    el.setAttribute('aria-invalid', 'true');
    if (document.getElementById(msgId)) el.setAttribute('aria-describedby', msgId);
  }
  if (prefix) {
    if (!_marked.has(prefix)) _marked.set(prefix, new Set());
    _marked.get(prefix).add(el);
    const live = ensureLiveRegion(prefix);
    if (live) live.textContent = message || 'Please correct the highlighted field.';
  }
  openSectionOf(el);
  const reduced = typeof matchMedia === 'function' && !!matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
  if (typeof el.focus === 'function') { try { el.focus({ preventScroll: true }); } catch { el.focus(); } }
  return true;
}
// Every blocking field of a run is tracked here (not only the one revealed), so a
// later clear releases the red field state and message from all of them
// (verification corrective, pass 4).
export function markBlockingField(el, prefix) {
  if (!el || !prefix) return;
  if (!_marked.has(prefix)) _marked.set(prefix, new Set());
  _marked.get(prefix).add(el);
  openSectionOf(el);   // DF-P1: every blocking field is visible, not only the one revealed
}
// DF-P1: a blocking field inside a collapsed <details> section (the Fix & Flip
// "Refine the Analysis" sections) cannot be seen or focused — open its section.
// No-op for fields outside a <details> (every other analyzer).
export function openSectionOf(el) {
  if (!el || typeof el.closest !== 'function') return;
  const section = el.closest('details');
  if (section && !section.open) section.open = true;
}
// A valid run clears the marks of the previous blocked run (and the announcement).
export function clearBlockingMarks(prefix) {
  const set = _marked.get(prefix);
  if (set) {
    for (const el of set) {
      // A currency field whose VALUE is still malformed keeps the mask's own
      // aria-invalid (fmtCurrencyInput owns it). Decided by value, not by the
      // mask's class: Clear & New Deal and review prefill write values with no
      // input event, so the class can be stale — a valid value must never stay
      // aria-invalid because of it (verification corrective, pass 3).
      const isCurrency = typeof el.hasAttribute === 'function' && el.hasAttribute('data-currency');
      const stillMalformed = isCurrency && isMalformedCurrency(el.value);
      if (!stillMalformed) {
        el.removeAttribute?.('aria-invalid');
        if (isCurrency && el.classList && el.classList.remove) el.classList.remove('input-invalid');
        // …and the mask's own message, which only fmtCurrencyInput rewrites — a
        // programmatic value write would otherwise leave "Not a valid dollar
        // amount" under a blank or valid field (verification corrective, pass 4).
        if (isCurrency) { const wrap = typeof el.closest === 'function' ? el.closest('.field') : null; const cm = wrap && typeof wrap.querySelector === 'function' ? wrap.querySelector('.currency-msg') : null; if (cm) cm.textContent = ''; }
      }
      el.removeAttribute?.('aria-describedby');
      // The reveal's visible marks go with the aria ones: the red field state and
      // the "Required — enter …" message that validateRequiredFields re-derives on
      // every run (a prefilled review field must not keep last run's message).
      if (el.classList && el.classList.remove) el.classList.remove('field-error');
      const msg = el.id ? document.getElementById(el.id + '-error') : null;
      if (msg && msg.className === 'validation-msg') msg.textContent = '';
    }
    set.clear();
  }
  const live = document.getElementById(prefix + '-a11y-status');
  if (live) live.textContent = '';
}

// ─── Inline input errors / warnings (B2) ──────────────────────────────────────
// Renders blocking errors + soft warnings into a box above `<prefix>-results`
// (created on first use). Returns true when there is at least one blocking error
// (caller aborts compute). Pure-DOM; safe to leave unused in Node (document only
// touched when called). A6: each error row carries `<field>-error` so the field's
// aria-describedby can point at it, and the first blocking field is revealed.
export function renderInputIssues(prefix, errors, warnings) {
  let box = document.getElementById(prefix + '-input-errors');
  if (!box) {
    box = document.createElement('div');
    box.id = prefix + '-input-errors';
    box.className = 'input-errors';
    const anchor = document.getElementById(prefix + '-results');
    anchor?.parentNode?.insertBefore(box, anchor);
  }
  clearBlockingMarks(prefix);   // A6: marks describe THIS run only (the rows below are rebuilt, so old describedby targets are gone)
  const e = (errors || []).map(x => `<div class="input-error" id="${x.field}-issue">⚠ ${x.label}: ${x.message}</div>`).join('');
  const w = (warnings || []).map(x => `<div class="input-warn">• ${x.label}: ${x.message}</div>`).join('');
  box.innerHTML = e + w;
  box.style.display = (e || w) ? 'block' : 'none';
  if (errors && errors.length > 0) {
    errors.forEach(x => openSectionOf(document.getElementById(x.field)));   // DF-P1: every erroring field's section opens
    revealBlockingField(errors[0].field, `${errors[0].label}: ${errors[0].message}`, prefix, errors[0].field + '-issue');   // A6: one reveal, the first error
    return true;   // blocked
  }
  return false;
}
