// ─── Repair cost estimator ────────────────────────────────────────────────────

// Fallback ranges used before a market is loaded
const DEFAULT_RANGES = {
  light: { selfLow: 12, selfHigh: 22, hiredLow: 18, hiredHigh: 35 },
  mid:   { selfLow: 28, selfHigh: 48, hiredLow: 42, hiredHigh: 70 },
  full:  { selfLow: 60, selfHigh: 95, hiredLow: 90, hiredHigh: 130 },
};

// Current market-specific ranges — replaced when active market changes
let _ranges = DEFAULT_RANGES;
let currentTierName = 'mid';

// ─── Derive all three scope ranges from a FLIP_MARKETS entry ─────────────────
function computeRangesForMarket(market) {
  const lo = market.repairLow;
  const hi = market.repairHigh;
  return {
    light: {
      hiredLow:  Math.round(lo * 0.35),
      hiredHigh: Math.round(lo * 0.65),
      selfLow:   Math.round(lo * 0.22),
      selfHigh:  Math.round(lo * 0.40),
    },
    mid: {
      hiredLow:  lo,
      hiredHigh: hi,
      selfLow:   Math.round(lo * 0.62),
      selfHigh:  Math.round(hi * 0.62),
    },
    full: {
      // Full-gut starts where Mid tops out so the three scope tiers step up
      // monotonically (no Mid/Full overlap).
      hiredLow:  hi,
      hiredHigh: Math.round(hi * 1.45),
      selfLow:   Math.round(hi * 0.62),
      selfHigh:  Math.round(hi * 0.90),
    },
  };
}

// ─── Called from setFlipPreset when the active market slot changes ────────────
export function updateRepairRangesForMarket(market) {
  if (market && market.repairLow && market.repairHigh) {
    _ranges = computeRangesForMarket(market);
  } else {
    _ranges = DEFAULT_RANGES;
  }
  calcRepair(); // re-render tier labels + estimated range with new data
}

export function getCurrentTier() {
  return { name: currentTierName, ..._ranges[currentTierName] };
}

export function setRepairTier(name, el) {
  document.querySelectorAll('.tier').forEach(t => t.classList.remove('active'));
  el.classList.add('active');
  currentTierName = name;
  calcRepair();
  updateRepairTierRangeLabels();
}

// ─── Update the $/sf label on each scope card ─────────────────────────────────
function updateRepairTierRangeLabels() {
  const self    = document.getElementById('self-reno')?.checked;
  const tierEls = document.querySelectorAll('.tier');
  const names   = ['light', 'mid', 'full'];
  tierEls.forEach((el, i) => {
    const t = names[i];
    const r = _ranges[t];
    if (!t || !r) return;
    const rangeEl = el.querySelector('.tier-range');
    if (rangeEl) {
      const low  = self ? r.selfLow  : r.hiredLow;
      const high = self ? r.selfHigh : r.hiredHigh;
      rangeEl.textContent = '$' + low + '–' + high + '/sf';
    }
  });
}

export function calcRepair() {
  const sqft = +document.getElementById('sqft').value;
  const self = document.getElementById('self-reno')?.checked;
  const r    = _ranges[currentTierName];
  if (!r) return;

  const low  = self ? r.selfLow  : r.hiredLow;
  const high = self ? r.selfHigh : r.hiredHigh;

  // Always update scope card labels
  updateRepairTierRangeLabels();

  if (!sqft) {
    document.getElementById('repair-result').style.display = 'none';
    document.getElementById('use-est-btn').style.display   = 'none';
    return;
  }

  const rLow  = Math.round(sqft * low  / 1000) * 1000;
  const rHigh = Math.round(sqft * high / 1000) * 1000;
  document.getElementById('repair-est').textContent = '$' + rLow.toLocaleString() + ' – $' + rHigh.toLocaleString();
  document.getElementById('repair-est').dataset.mid = String(Math.round((sqft * (low + high) / 2) / 1000) * 1000);
  document.getElementById('repair-result').style.display = 'flex';
  document.getElementById('use-est-btn').style.display   = 'block';

  // Auto-fill repair costs field with midpoint (unless user-edited)
  const repField = document.getElementById('f-rep');
  const mid = Math.round((sqft * (low + high) / 2) / 1000) * 1000;
  if (repField && !repField.dataset.userEdited) {
    const was = repField.value;
    const wasEstimator = repField.dataset.autoFilled === '1';   // C1 §4A L4: replacing the estimator's own figure (a keystroke ago) is not a change from the investor's
    repField.value = mid.toLocaleString();
    repField.dataset.autoFilled = '1';
    repField.classList.add('auto-filled');
    // Underwriting audit 2026-12-10: Repair costs sits in Quick Look, off screen from here — say when this changed it.
    if (was !== repField.value) showRepairNote('Repair costs ' + (String(was).trim() && !wasEstimator ? 'changed from $' + was + ' to $' : 'set to $') + repField.value + ' (planning midpoint).', null);
  }
  refreshUseEstimateLabel(mid);
}

// ─── Underwriting audit 2026-12-10 · visible, undoable estimator writes ─────
// The estimator writes Repair costs, which sits in Quick Look above this card. Every write it makes is now confirmed
// here in words, and the one the investor asks for ("Use midpoint estimate") can be undone back to the exact value and
// ownership it replaced. The button says what it will replace when the field holds the investor's own figure.
let _repUndo = null;
function showRepairNote(text, undo) {
  const box = document.getElementById('rep-change-note');
  const msg = document.getElementById('rep-change-text');
  const btn = document.getElementById('rep-undo');
  _repUndo = undo;
  if (!box || !msg) return;
  msg.textContent = text;
  if (btn) btn.hidden = !undo;
  box.hidden = false;
}
// Review r1 M1: the note and its Undo describe one change on one deal — a typed figure, Clear & New Deal or a saved-deal
// review ends them.
export function clearRepairNote() {
  _repUndo = null;
  const box = document.getElementById('rep-change-note'); if (box) box.hidden = true;
  const btn = document.getElementById('rep-undo'); if (btn) btn.hidden = true;
}
export function refreshUseEstimateLabel(mid) {
  const btn = document.getElementById('use-est-btn');
  const rep = document.getElementById('f-rep');
  if (!btn || !rep) return;
  const own = !!rep.dataset.userEdited && String(rep.value).trim() !== '';
  btn.textContent = own ? 'Replace your $' + rep.value + ' with the $' + mid.toLocaleString() + ' midpoint' : '\u2191 Use midpoint estimate in calculator';
}
export function undoRepairEstimate() {
  const u = _repUndo;
  const repField = document.getElementById('f-rep');
  if (!u || !repField) return;
  repField.value = u.value;
  for (const k of ['userEdited', 'autoFilled', 'rfCarried', 'rfInvestor']) { if (u.flags[k] === undefined) delete repField.dataset[k]; else repField.dataset[k] = u.flags[k]; }   // 5059abf §4A N4: every mark exactly as it was
  if (repField.classList) { if (u.flags.autoFilled === '1') repField.classList.add('auto-filled'); else repField.classList.remove('auto-filled'); }
  if (u.flags.userEdited === '1' && (u.flags.rfCarried !== '1' || u.flags.rfInvestor === '1')) repField.dataset.repUndone = '1';   // N4: a figure Rapid Fire carried (and the investor never touched) is not their edit
  else if (u.flags.autoFilled === '1') delete repField.dataset.rfInvestor;   // C2 §4A L3: the figure is the estimator's again, not the investor's   // Rapid Fire's success signal: only giving back the investor's OWN figure is their edit (review r1 L5)
  showRepairNote('Repair costs restored to ' + (String(u.value).trim() ? '$' + u.value : 'blank') + '.', null);
  refreshUseEstimateLabel(+String(document.getElementById('repair-est')?.dataset?.mid || 0) || 0);
}

// Called when self-reno toggle changes
export function onSelfRenoToggle() {
  const repField = document.getElementById('f-rep');
  if (repField && repField.dataset.autoFilled === '1') {
    delete repField.dataset.userEdited;
    calcRepair();
  } else {
    calcRepair();
  }
}

// ─── P2-1 · is the Repair Costs value still the estimator's, not the user's? ──
// The field is currency-formatted, so a caret landing anywhere and new digits
// being typed CONCATENATES rather than replaces: an estimator-filled 7,800 with
// 55,000 typed after it reformats to 7,800,055,000. When the value on screen is
// still the estimator's, focusing it should offer it up for replacement.
//
// The two flags are the whole law, and they are already mutually exclusive by
// construction: calcRepair only auto-fills while `userEdited` is unset, and the
// first real keystroke sets `userEdited` and clears `autoFilled` (main.js). Both
// are checked anyway so the rule reads as its own statement — once the user has
// taken ownership of this field, focusing it never selects, and an intentionally
// positioned caret is left exactly where it was put.
export function repairFieldShouldSelectOnFocus(dataset) {
  return dataset?.autoFilled === '1' && !dataset?.userEdited;
}

// ─── Pipeline-edit corrective (defect 1) · estimator snapshot ────────────────
// The analyzer's repair-ownership state (dataset.autoFilled / userEdited) is
// runtime DOM state — it was never serialized, so a saved deal could not say
// whether its repair budget was the estimator's or the user's, and the Pipeline
// editor could not honor the difference. This snapshot captures, AT UNDERWRITING
// TIME, both governed midpoints (self-perform and hired) for the active scope
// tier and market ranges — the same formula useRepairEstimate/calcRepair use.
// A saved deal carrying it can swap self↔hired in the editor with numbers the
// REAL estimator produced, frozen exactly like the deal's market stamp; band
// recalibrations later never silently rewrite saved economics.
export function repairEstimateSnapshot(sqft) {
  const r = _ranges[currentTierName];
  if (!r || !sqft) return null;
  const mid = (lo, hi) => Math.round((sqft * (lo + hi) / 2) / 1000) * 1000;
  return {
    tier: currentTierName,
    selfMid:  mid(r.selfLow,  r.selfHigh),
    hiredMid: mid(r.hiredLow, r.hiredHigh),
  };
}

// Same governed math for an ARBITRARY context — the Pipeline editor's explicit
// legacy adoption (final pre-push ruling): a deal saved before provenance
// existed can adopt an estimator snapshot computed from ITS OWN square footage
// and ITS OWN market, through the same range derivation and midpoint formula
// the analyzer uses. `market` is a flip-market object (or null → the governed
// no-market DEFAULT_RANGES); tier defaults to the estimator's default scope
// (Mid — the card the analyzer ships active). Never called implicitly.
export function repairEstimateSnapshotFor(sqft, market, tier = 'mid') {
  if (!sqft) return null;
  const ranges = (market && market.repairLow && market.repairHigh)
    ? computeRangesForMarket(market)
    : DEFAULT_RANGES;
  const r = ranges[tier];
  if (!r) return null;
  const mid = (lo, hi) => Math.round((sqft * (lo + hi) / 2) / 1000) * 1000;
  return { tier, selfMid: mid(r.selfLow, r.selfHigh), hiredMid: mid(r.hiredLow, r.hiredHigh) };
}

export function useRepairEstimate() {
  const sqft = +document.getElementById('sqft').value;
  const self = document.getElementById('self-reno')?.checked;
  const r    = _ranges[currentTierName];
  if (!r) return;
  const low  = self ? r.selfLow  : r.hiredLow;
  const high = self ? r.selfHigh : r.hiredHigh;
  const mid  = Math.round((sqft * (low + high) / 2) / 1000) * 1000;
  const repField = document.getElementById('f-rep');
  if (!repField) return;
  // C1 §4A M1: Rapid Fire's capture listener lifts `autoFilled` before this runs; its record of the prior flag is used then.
  const rfPrior = String(repField.dataset.rfPriorSignal || '');
  const priorAuto = repField.dataset.autoFilled !== undefined ? repField.dataset.autoFilled : (rfPrior.startsWith('autoFilled:') ? rfPrior.slice(11) : undefined);
  const prior = { value: repField.value, flags: { userEdited: repField.dataset.userEdited, autoFilled: priorAuto, rfCarried: repField.dataset.rfCarried, rfInvestor: repField.dataset.rfInvestor } };   // N4: Rapid Fire's marks too
  repField.value = mid.toLocaleString();
  repField.dataset.autoFilled = '1';
  delete repField.dataset.userEdited;   // review r1 L6: the figure is now the estimator's (Undo gives the investor's back)
  repField.classList.add('auto-filled');
  repField.addEventListener('input', () => {
    repField.classList.remove('auto-filled');
    delete repField.dataset.autoFilled;
  }, { once: true });
  showRepairNote(String(prior.value).trim() && prior.value !== repField.value
    ? 'Repair costs changed from $' + prior.value + ' to $' + repField.value + ' (planning midpoint).'
    : 'Repair costs set to $' + repField.value + ' (planning midpoint).', prior);
  if (repField.classList) { repField.classList.remove('rep-flash'); void repField.offsetWidth; repField.classList.add('rep-flash'); }
}
