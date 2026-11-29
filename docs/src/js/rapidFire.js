// ─── Rapid Fire any-exit v1: the adapter (pure; no DOM) ──────────────────────
// Dan's build handoff, 2026-11-29 (Aaron approved v1 on a live call). One phone
// screen screens a deal as a Fix & Flip, a Hold, or a Hold with refinance
// (BRRRR) — and every number comes from the EXISTING engines in finance.js:
// computeFlip / computeFlipStress, computeLtr, computeBrrr. This file only maps
// Rapid Fire's few inputs plus labeled defaults onto those engines, runs the
// selected path once at repair-low and once at repair-high, and shapes three
// results. It holds NO formula of its own (tests/rapidfire pins that).
//
// Ranges: a result shows a low–high range only when the engine's value moves
// with the repair estimate; otherwise it is one value.
// Never invented: a missing ARV or rent is a prompt, never a default.
// Never automatic: BRRRR is on only when the investor ticks it.
// Compliance: illustrative modeling only — no lender pricing, no CPC referral
// gates (90% LTC / 70% ARV) used as loan amounts, no "you qualify" language.
import { computeFlip, computeFlipStress, computeLtr, computeBrrr, plausibilityWarnings } from './finance.js';

export const RF_LABELS = {
  ltv:        'DealFit illustrative modeling assumption',
  rate:       'Assumed interest rate, not a market quote',
  dscrTarget: 'DealFit screening target, not a universal lender requirement',
  financing:  'Illustrative financing scenario',
  notQuote:   'not a lender quote',
  taxIns:     'Preliminary estimate — enter actual to firm up',
  noCarry:    'Pre-rental carrying costs (holding costs while you rehab) are not included.',
};
export const RF_DSCR_TARGET = 1.25;       // shown as a screening target only
export const RF_FLIP_TARGET = 40000;      // the analyzer's default Min profit target; sets the stress check's "strong" bar

// Assumptions per path, in the units the investor sees (whole-number percent, $, months, years).
// `basis` defaults (taxes / insurance) are computed from the deal and labeled preliminary.
export const RF_ASSUMPTIONS = {
  flip: [
    { key: 'loanPct',    label: 'Loan amount (% of purchase)',          unit: '%',  def: 75,   note: RF_LABELS.ltv, financed: true },
    { key: 'rate',       label: 'Interest rate (interest-only)',         unit: '%',  def: 10,   note: RF_LABELS.rate, financed: true },
    { key: 'points',     label: 'Loan points',                           unit: '%',  def: 3,    financed: true },
    { key: 'buyCost',    label: 'Purchase costs (% of purchase)',        unit: '%',  def: 2 },
    { key: 'holdMonths', label: 'Hold time',                             unit: 'mo', def: 5 },
    { key: 'carry',      label: 'Holding cost per month',                unit: '$',  def: 900 },
    { key: 'sellCost',   label: 'Selling costs (% of ARV)',              unit: '%',  def: 5 },
  ],
  hold: [
    { key: 'loanPct',  label: 'Loan amount (% of purchase)',  unit: '%',  def: 80,   note: RF_LABELS.ltv, financed: true },
    { key: 'rate',     label: 'Interest rate',                unit: '%',  def: 7.25, note: RF_LABELS.rate, financed: true },
    { key: 'points',   label: 'Loan points',                  unit: '%',  def: 1,    financed: true },
    { key: 'amort',    label: 'Loan term',                    unit: 'yr', def: 30,   financed: true },
    { key: 'closing',  label: 'Closing costs (% of purchase)', unit: '%', def: 2 },
    { key: 'vac',      label: 'Vacancy',                      unit: '%',  def: 5 },
    { key: 'pm',       label: 'Property management',          unit: '%',  def: 8 },
    { key: 'maint',    label: 'Maintenance',                  unit: '%',  def: 5 },
    { key: 'capex',    label: 'CapEx reserve',                unit: '%',  def: 5 },
    { key: 'tax',      label: 'Property taxes (per year)',    unit: '$',  basis: { pct: 1.5, of: 'price' }, note: RF_LABELS.taxIns },
    { key: 'ins',      label: 'Insurance (per year)',         unit: '$',  basis: { pct: 1.0, of: 'price' }, note: RF_LABELS.taxIns },
  ],
  brrrr: [
    { key: 'acqPct',      label: 'Purchase loan (% of purchase)',        unit: '%',  def: 75,  note: RF_LABELS.ltv, financed: true },
    { key: 'acqRate',     label: 'Purchase loan rate (interest-only)',   unit: '%',  def: 10,  note: RF_LABELS.rate, financed: true },
    { key: 'acqPoints',   label: 'Purchase loan points',                 unit: '%',  def: 2,   financed: true },
    { key: 'buyCost',     label: 'Purchase costs (% of purchase)',       unit: '%',  def: 2 },
    { key: 'holdMonths',  label: 'Rehab time',                           unit: 'mo', def: 6 },
    { key: 'carry',       label: 'Holding cost per month',               unit: '$',  def: 600 },
    { key: 'contingency', label: 'Rehab contingency',                    unit: '%',  def: 15 },
    { key: 'refiLtv',     label: 'Refinance loan (% of ARV)',            unit: '%',  def: 75,  note: RF_LABELS.ltv },
    { key: 'refiRate',    label: 'Refinance rate',                       unit: '%',  def: 7,   note: RF_LABELS.rate },
    { key: 'refiAmort',   label: 'Refinance term',                       unit: 'yr', def: 30 },
    { key: 'refiCost',    label: 'Refinance costs (% of new loan)',      unit: '%',  def: 3 },
    { key: 'vac',         label: 'Vacancy',                              unit: '%',  def: 5 },
    { key: 'pm',          label: 'Property management',                  unit: '%',  def: 8 },
    { key: 'maint',       label: 'Maintenance',                          unit: '%',  def: 5 },
    { key: 'capex',       label: 'CapEx reserve',                        unit: '%',  def: 5 },
    { key: 'tax',         label: 'Property taxes (per year)',            unit: '$',  basis: { pct: 1.5, of: 'max' }, note: RF_LABELS.taxIns },
    { key: 'ins',         label: 'Insurance (per year)',                 unit: '$',  basis: { pct: 1.0, of: 'max' }, note: RF_LABELS.taxIns },
  ],
};

// ── State: one object; switching strategy or the BRRRR box never clears a field ──
export function rfInitialState() {
  return {
    strategy: 'flip', brrrr: false,
    price: null, repLow: null, repHigh: null, arv: null, rent: null,
    financed: { flip: true, hold: true, brrrr: true },
    overrides: { flip: {}, hold: {}, brrrr: {} },
  };
}
export function rfPath(state) { return state.strategy === 'hold' ? (state.brrrr ? 'brrrr' : 'hold') : 'flip'; }
export function rfSetStrategy(state, strategy) { return { ...state, strategy: strategy === 'hold' ? 'hold' : 'flip' }; }
export function rfSetBrrrr(state, on) { return { ...state, brrrr: !!on }; }
const FIELDS = ['price', 'repLow', 'repHigh', 'arv', 'rent'];
export function rfSetField(state, key, value) {
  if (!FIELDS.includes(key)) return state;
  const v = value == null || value === '' || !Number.isFinite(+value) ? null : +value;
  return { ...state, [key]: v };          // only this field changes — ARV and rent never overwrite each other
}
export function rfSetFinanced(state, path, on) { return { ...state, financed: { ...state.financed, [path]: !!on } }; }
export function rfSetOverride(state, path, key, value) {
  const o = { ...(state.overrides[path] || {}) };
  if (value == null || value === '' || !Number.isFinite(+value)) delete o[key]; else o[key] = +value;
  return { ...state, overrides: { ...state.overrides, [path]: o } };
}

// The assumptions in force for a path: each with its value and whether the investor entered it.
export function rfAssumptions(state, path = rfPath(state)) {
  const o = state.overrides[path] || {};
  const price = state.price || 0, arv = state.arv || 0;
  return RF_ASSUMPTIONS[path].map((a) => {
    let def = a.def;
    if (a.basis) def = Math.round((a.basis.pct / 100) * (a.basis.of === 'max' ? Math.max(price, arv) : price));
    const entered = Object.prototype.hasOwnProperty.call(o, a.key);
    return { ...a, def, value: entered ? o[a.key] : def, tag: entered ? 'entered' : 'defaulted' };
  });
}
const valuesOf = (list) => Object.fromEntries(list.map((a) => [a.key, a.value]));

// What the selected path still needs. Repairs: one value is a single estimate; low > high is an error.
export function rfMissing(state, path = rfPath(state)) {
  const need = [];
  if (!(state.price > 0)) need.push('price');
  if (state.repLow == null && state.repHigh == null) need.push('repairs');
  if ((path === 'flip' || path === 'brrrr') && !(state.arv > 0)) need.push('arv');
  if ((path === 'hold' || path === 'brrrr') && !(state.rent > 0)) need.push('rent');
  return need;
}
export const RF_PROMPTS = {
  price:   'Enter the purchase price.',
  repairs: 'Enter a repair estimate (low and high; enter 0 if none).',
  arv:     'Enter the ARV (after-repair value).',
  rent:    'Enter the monthly rent to see Hold results.',
  order:   'Repair low must not be higher than repair high.',
};

// Result shells, so the screen always shows the same three cards per path.
export const RF_RESULT_LABELS = {
  flip:  [['profit', 'Estimated net profit'], ['cash', 'Total project cash required'], ['loan', 'Illustrative loan amount']],
  hold:  [['cashflow', 'Estimated monthly cash flow'], ['cash', 'Total initial cash required (incl. repairs)'], ['dscr', 'Estimated DSCR']],
  brrrr: [['left', 'Capital left in after refinance'], ['before', 'Capital required before refinance'], ['cashflow', 'Post-refinance monthly cash flow']],
};

const pair = (lo, hi) => {
  const a = Math.min(lo, hi), b = Math.max(lo, hi);
  return { low: a, high: b, isRange: Math.round(a) !== Math.round(b) };
};
const single = (v) => ({ low: v, high: v, isRange: false });

// ── Engine runs (the only places numbers are made) ──
export function rfRunFlip(state, rep) {
  const a = valuesOf(rfAssumptions(state, 'flip'));
  const financed = !!state.financed.flip;
  const loan = financed ? state.price * (a.loanPct / 100) : 0;
  const inp = { ask: state.price, arv: state.arv, rep, hold: a.holdMonths, cc1: a.buyCost / 100, cc2: a.sellCost / 100,
                carry: a.carry, loan, rate: a.rate / 100, points: a.points / 100 };
  return { m: computeFlip(inp), inp, financed, loan };
}
export function rfRunHold(state) {
  const a = valuesOf(rfAssumptions(state, 'hold'));
  const financed = !!state.financed.hold;
  const inp = { price: state.price, rentMo: state.rent, down: financed ? 100 - a.loanPct : 100, rate: a.rate, points: financed ? a.points : 0,
                amort: a.amort, cc: a.closing, vac: a.vac, pm: a.pm, maint: a.maint, capex: a.capex, tax: a.tax, ins: a.ins };
  return { m: computeLtr(inp), inp, financed };
}
export function rfRunBrrrr(state, rep) {
  const a = valuesOf(rfAssumptions(state, 'brrrr'));
  const financed = !!state.financed.brrrr;
  const inp = { price: state.price, rehab: rep, arv: state.arv, rent: state.rent, acqLoan: financed ? state.price * (a.acqPct / 100) : 0,
                acqRate: a.acqRate, acqPoints: a.acqPoints, cc: a.buyCost, hold: a.holdMonths, carry: a.carry, contingency: a.contingency,
                refiLtv: a.refiLtv, refiRate: a.refiRate, refiAmort: a.refiAmort, reficost: a.refiCost,
                vac: a.vac, pm: a.pm, maint: a.maint, capex: a.capex, tax: a.tax, ins: a.ins };
  return { m: computeBrrr(inp), inp, financed };
}

// ── The model the screen renders ──
export function rapidFireModel(state) {
  const path = rfPath(state);
  const assumptions = rfAssumptions(state, path);
  const shell = RF_RESULT_LABELS[path].map(([key, label]) => ({ key, label, value: null, note: '' }));
  const need = rfMissing(state, path);
  const lo0 = state.repLow == null ? state.repHigh : state.repLow;
  const hi0 = state.repHigh == null ? state.repLow : state.repHigh;
  const errors = lo0 != null && hi0 != null && lo0 > hi0 ? ['order'] : [];
  const base = { path, assumptions, financed: !!state.financed[path], flags: [], warnings: [] };
  if (need.length || errors.length) {
    return { ...base, ready: false, need, errors, prompts: [...errors, ...need].map((k) => RF_PROMPTS[k]), results: shell };
  }
  const repLow = lo0, repHigh = hi0;
  const res = shell.map((r) => ({ ...r }));
  const at = (key) => res.find((r) => r.key === key);
  const warnings = [], flags = [];

  if (path === 'flip') {
    const L = rfRunFlip(state, repLow), H = rfRunFlip(state, repHigh);
    at('profit').value = pair(H.m.profit, L.m.profit);
    at('cash').value = pair(L.m.cashIn, H.m.cashIn);
    at('loan').value = single(L.loan);
    at('loan').note = L.financed ? RF_LABELS.financing + ' · ' + RF_LABELS.notQuote : 'All-cash view: no loan modeled';
    const s = computeFlipStress({ ...H.inp, financed: H.financed, target: RF_FLIP_TARGET });
    if (H.m.profit < 0) warnings.push('Loses money at your high repair estimate.');
    if (s.marginOfSafety === 'fails') warnings.push('Fails the stress check (ARV −5%, repairs +10%, one extra month).');
    else if (s.marginOfSafety === 'tight') warnings.push('Thin margin under stress (ARV −5%, repairs +10%, one extra month).');
  } else if (path === 'hold') {
    const R = rfRunHold(state);
    at('cashflow').value = single(R.m.cashFlowMo);
    at('cashflow').note = 'After vacancy, management, maintenance, CapEx reserve, taxes and insurance';
    at('cash').value = pair(R.m.cashToClose + repLow, R.m.cashToClose + repHigh);
    at('dscr').value = R.m.dscr == null ? null : single(R.m.dscr);
    at('dscr').note = R.m.dscr == null ? 'All-cash view: no debt to cover' : 'Target ' + RF_DSCR_TARGET.toFixed(2) + ' — ' + RF_LABELS.dscrTarget;
    flags.push(RF_LABELS.noCarry);
    if (R.m.dscr != null && R.m.dscr < 1.0) warnings.push('Rent does not cover the modeled debt (DSCR below 1.00).');
    else if (R.m.dscr != null && R.m.dscr < RF_DSCR_TARGET) warnings.push('Below the ' + RF_DSCR_TARGET.toFixed(2) + ' DSCR screening target.');
    if (R.m.cashFlowMo < 0) warnings.push('Negative monthly cash flow.');
    if (R.m.marginOfSafety === 'fails') warnings.push('Fails the stress check (rent −5%, vacancy +3 pts, rate +0.5%).');
    for (const w of plausibilityWarnings(R.m)) warnings.push(w.label + ' ' + w.message);
  } else {
    const L = rfRunBrrrr(state, repLow), H = rfRunBrrrr(state, repHigh);
    at('left').value = pair(L.m.capitalLeft, H.m.capitalLeft);
    at('before').value = pair(L.m.cashInvested, H.m.cashInvested);
    at('cashflow').value = single(L.m.cashFlowMo);
    at('cashflow').note = 'After the refinance payment, vacancy, management, maintenance, CapEx reserve, taxes and insurance';
    if (L.m.dscr != null && L.m.dscr < 1.0) warnings.push('Rent does not cover the refinance payment (DSCR below 1.00).');
    if (L.m.cashFlowMo < 0) warnings.push('Negative cash flow after the refinance.');
    if (H.m.marginOfSafety === 'fails') warnings.push('Fails the stress check (ARV −5%, rent −5%).');
  }
  return { ...base, ready: true, need: [], errors: [], prompts: [], results: res, warnings, flags, repLow, repHigh };
}

// The full analyzer's fields for this path (carry-over). Repairs carry the HIGH estimate (conservative).
export function rfCarryOver(state) {
  const path = rfPath(state);
  const rep = state.repHigh == null ? state.repLow : state.repHigh;
  if (path === 'flip') return { page: 'flip', view: null, fields: { 'f-ask': state.price, 'f-arv': state.arv, 'f-rep': rep } };
  if (path === 'hold') return { page: 'rental', view: 'ltr', fields: { 'l-price': state.price, 'l-rent': state.rent } };
  return { page: 'rental', view: 'brrr', fields: { 'b-price': state.price, 'b-rehab': rep, 'b-arv': state.arv, 'b-rent': state.rent } };
}
