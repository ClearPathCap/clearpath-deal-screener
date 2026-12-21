// guideTips.js — Guide mode's contextual help, one component for every calculator (owner direction 2026-12-13).
//
// Guide OFF: nothing here shows. Labels and result tiles read as ordinary text; longer explanations stay folded.
// Guide ON : the key terms in field labels and result tiles (ARV, DSCR, cap rate …) become visibly tappable. A tap opens
//            one compact sheet — what it is, how DealFit works it out, why it matters and, where DealFit has a reliable
//            figure, an example with the current deal's numbers. Closing it returns focus to the term without scrolling.
//            Longer educational paragraphs fold into "Explain" toggles instead of filling the screen.
// Read-only: the sheet reads the analyzers' last results; it never writes an input, a result, storage or the network.
// Essential warnings, units, assumptions, provenance and disclosures are not touched — only paragraphs marked as
// Guide-mode teaching (.beginner-only, .tier-desc-long, #occ-guide-hint) fold, and only while Guide is on.
import { findTerm, explainTerm } from './guideTerms.js';

const HOSTS = ['page-flip', 'page-rental', 'page-rapid', 'page-pipeline'];
const LABEL_SEL = 'label, legend, .toggle-label, .mlabel, .bl, .metric-label, .rf-label, .kv-label';
const SKIP_SEL = 'button, a, select, option, input, textarea, .gterm, .gexp, [data-no-guide]';
let _ctx = () => ({});
let _sheet = null, _returnTo = null, _queued = false;

const isOn = () => document.body && document.body.classList.contains('beginner-mode');

// The analyzer a node sits in.
export function scopeOf(node) {
  const c = (sel) => node && node.closest && node.closest(sel);
  if (c('#rental-view-str')) return 'str';
  if (c('#rental-view-ltr')) return 'ltr';
  if (c('#rental-view-brrr')) return 'brrr';
  if (c('#page-rapid')) return 'rapid';
  if (c('#page-flip') || c('#modal-maxoffer')) return 'flip';
  return '';
}

// Mark the first known term in each label-like element (text nodes only; the element's text is unchanged).
export function annotate(root) {
  if (!root || !root.querySelectorAll) return 0;
  let n = 0;
  // A label's Guide-only / Guide-off variants (<span class="beginner-only"> / "pro-only") are units of their own, so the
  // visible variant always carries its term.
  const MODE = 'span.pro-only, span.beginner-only';
  const units = [];
  for (const el of root.querySelectorAll(LABEL_SEL)) { units.push(el); el.querySelectorAll(MODE).forEach(m => units.push(m)); }
  for (const el of units) {
    const isMode = el.matches(MODE);
    const mine = (node) => { const m = node.parentElement && node.parentElement.closest(MODE); return isMode || !m || !el.contains(m); };
    if (el.closest('[data-no-guide]') || [...el.querySelectorAll('.gterm')].some(g => isMode || mine(g))) continue;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (t) => (t.parentElement && t.parentElement.closest(SKIP_SEL)) || !mine(t) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      const hit = findTerm(t.nodeValue);
      if (!hit) continue;
      const after = t.splitText(hit.index); after.splitText(hit.length);
      const span = document.createElement('span');
      span.className = 'gterm'; span.dataset.term = hit.key; span.textContent = after.nodeValue;
      after.parentNode.replaceChild(span, after);
      setTermState(span); n++;
      break;   // one term per label
    }
  }
  return n;
}

function setTermState(span) {
  // r1 L4: no aria-label — a term inside a <label> would rename the field ("Points — what is this?"); the term's own text names it.
  if (isOn()) { span.setAttribute('role', 'button'); span.setAttribute('tabindex', '0'); span.setAttribute('aria-haspopup', 'dialog'); }
  else { span.removeAttribute('role'); span.removeAttribute('tabindex'); span.removeAttribute('aria-haspopup'); }
  span.removeAttribute('aria-label');
}

// Fold the longer Guide-mode teaching paragraphs behind an "Explain" toggle (Guide ON only; Guide OFF hides them as before).
// The toggle goes INSIDE the paragraph's own box (its content moves into .gexp-inner), so the box keeps its place, its
// step in the Fix & Flip step view and its Guide-mode visibility. A box whose text is rewritten later is folded again.
let _gexpSeq = 0;
export function foldExplainers(root) {
  if (!root || !root.querySelectorAll) return 0;
  let n = 0;
  for (const el of root.querySelectorAll('.beginner-only, .tier-desc-long, #occ-guide-hint')) {
    if (/^(SPAN|BUTTON|A|LABEL|OPTION)$/.test(el.tagName) || el.closest('[data-no-guide]') || el.closest('.gexp-inner')) continue;
    if (el.querySelector('input, select, textarea, button:not(.gexp-btn), a') || el.querySelector(':scope > .gexp-btn')) continue;
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (text.length < 90) continue;   // a short hint stays as it is
    const inner = document.createElement('div'); inner.className = 'gexp-inner'; inner.id = 'gexp-' + (++_gexpSeq);
    while (el.firstChild) inner.appendChild(el.firstChild);
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'gexp-btn'; b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', inner.id);
    b.textContent = el.classList.contains('tier-desc-long') ? 'Details' : 'Explain';   // FF-14: "What’s included" wrapped onto two lines in each narrow repair tile
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); const open = !el.classList.contains('gexp-open'); el.classList.toggle('gexp-open', open); b.setAttribute('aria-expanded', String(open)); });
    el.classList.remove('gexp-open'); el.classList.add('gexp'); el.appendChild(b); el.appendChild(inner); n++;
  }
  return n;
}

function sheet() {
  if (_sheet) return _sheet;
  const s = document.createElement('div');
  s.id = 'gterm-sheet'; s.className = 'gterm-sheet'; s.hidden = true;
  s.setAttribute('role', 'dialog'); s.setAttribute('aria-modal', 'false'); s.setAttribute('aria-labelledby', 'gterm-title');
  s.innerHTML = '<div class="gterm-head"><div class="gterm-title" id="gterm-title"></div><button type="button" class="gterm-close" aria-label="Close">×</button></div>'
    + '<div class="gterm-body"><p class="gterm-def"></p><div class="gterm-row gterm-calc"><span class="gterm-k">How DealFit works it out</span><span class="gterm-v"></span></div>'
    + '<div class="gterm-row gterm-why"><span class="gterm-k">Why it matters</span><span class="gterm-v"></span></div>'
    + '<div class="gterm-row gterm-ex"><span class="gterm-k">From your last analysis</span><span class="gterm-v"></span></div>'
    + '<p class="gterm-foot">Estimates (est.), not offers or approvals. Lender limits vary by lender.</p></div>';
  s.querySelector('.gterm-close').addEventListener('click', () => closeTerm());
  // r1 L4: Escape or Tab closes the sheet and puts focus back on the term, so the keyboard carries on from where it was.
  s.addEventListener('keydown', (e) => { if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); closeTerm(); } });
  // r1 L4: focus leaving the sheet (Tab past Close) closes it, without pulling focus back.
  s.addEventListener('focusout', (e) => { if (!s.hidden && !(e.relatedTarget && s.contains(e.relatedTarget))) { const t = e.relatedTarget; if (t) { _returnTo = null; s.hidden = true; } } });
  document.body.appendChild(s);
  return (_sheet = s);
}

export function openTerm(span) {
  const key = span && span.dataset && span.dataset.term;
  const x = key && explainTerm(key, _ctx(), scopeOf(span));
  if (!x) return false;
  const s = sheet();
  s.querySelector('.gterm-title').textContent = x.title;
  s.querySelector('.gterm-def').textContent = x.def;
  const fill = (cls, v) => { const r = s.querySelector(cls); r.hidden = !v; r.querySelector('.gterm-v').textContent = v || ''; };
  fill('.gterm-calc', x.calc); fill('.gterm-why', x.why); fill('.gterm-ex', x.example);
  _returnTo = span;
  s.hidden = false; s.dataset.term = key;
  place(s, span);
  s.querySelector('.gterm-close').focus({ preventScroll: true });
  return true;
}

function place(s, span) {
  s.style.left = s.style.top = '';
  s.classList.toggle('gterm-sheet-phone', window.innerWidth < 700);
  if (window.innerWidth < 700 || !span.getBoundingClientRect) return;   // phones: a bottom sheet (CSS)
  const r = span.getBoundingClientRect(), w = s.offsetWidth, h = s.offsetHeight, m = 12;
  let left = Math.min(Math.max(m, r.left), window.innerWidth - w - m);
  let top = r.bottom + 8; if (top + h > window.innerHeight - m) top = Math.max(m, r.top - h - 8);
  s.style.left = left + 'px'; s.style.top = top + 'px';
}

export function closeTerm() {
  if (!_sheet || _sheet.hidden) return;
  _sheet.hidden = true;
  const back = _returnTo; _returnTo = null;
  if (back && back.isConnected && back.focus) back.focus({ preventScroll: true });   // back where the investor was, no scroll
}

function onClick(e) {
  const span = e.target && e.target.closest ? e.target.closest('.gterm') : null;
  if (span) {
    if (!isOn()) return;            // Guide off: an ordinary label (a label tap still focuses its field)
    e.preventDefault(); e.stopPropagation();   // no field focus, no keyboard, no label toggle
    if (_sheet && !_sheet.hidden && _returnTo === span) closeTerm(); else openTerm(span);
    return;
  }
  if (_sheet && !_sheet.hidden && !_sheet.contains(e.target)) closeTerm();
}
function onKey(e) {
  if (e.key === 'Escape' && _sheet && !_sheet.hidden) { e.preventDefault(); closeTerm(); return; }   // r1 L4: Escape wherever focus is
  const span = e.target && e.target.closest ? e.target.closest('.gterm') : null;
  if (span && isOn() && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openTerm(span); }
}

function queue() {
  if (_queued) return; _queued = true;
  (window.requestAnimationFrame || setTimeout)(() => { _queued = false; for (const id of HOSTS) { const el = document.getElementById(id); if (el) { annotate(el); foldExplainers(el); } } });
}

// Called when Guide mode is switched: terms become (un)focusable buttons; an open sheet closes when Guide goes off.
export function guideModeChanged() {
  document.querySelectorAll('.gterm').forEach(setTermState);
  if (!isOn()) closeTerm();
}

export function initGuideTips({ context } = {}) {
  if (typeof context === 'function') _ctx = context;
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', () => { if (_sheet && !_sheet.hidden && _returnTo) place(_sheet, _returnTo); });
  queue();
  if (typeof MutationObserver === 'function') {
    const mo = new MutationObserver(queue);
    for (const id of HOSTS) { const el = document.getElementById(id); if (el) mo.observe(el, { childList: true, subtree: true }); }
  }
}
