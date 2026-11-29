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
import { currencyMaskValue } from './format.js';

// Money fields read through the app's own F-3 currency rule: "250k", "-5000", "1e5" or a second
// decimal point are INVALID (a prompt), never silently normalized into a plausible number.
export function rfReadMoney(raw) {
  const m = currencyMaskValue(raw);
  if (m.malformed) return { value: null, invalid: true };
  return { value: m.value == null ? null : m.value, invalid: false };
}
// Assumption fields: a plain non-negative decimal (commas only as thousands separators in $ fields).
export function rfReadNumber(raw, unit) {
  const s = String(raw ?? '').trim();
  if (s === '') return { value: null, invalid: false };
  const t = unit === '$' ? s.replace(/[$,\s]/g, '') : s;
  if (!/^\d*\.?\d+$|^\d+\.$/.test(t)) return { value: null, invalid: true };
  return { value: parseFloat(t), invalid: false };
}
// Bounds for assumption overrides (the analyzers' validateInputs ranges where they exist).
const RF_BOUNDS = { '%': [0, 100], 'mo': [0, 60], 'yr': [1, 40], '$': [0, 10000000] };
const RATE_KEYS = ['rate', 'acqRate', 'refiRate'], POINT_KEYS = ['points', 'acqPoints'];
export function rfBounds(key, unit) {
  if (RATE_KEYS.includes(key)) return [0, 30];
  if (POINT_KEYS.includes(key)) return [0, 15];
  return RF_BOUNDS[unit] || [0, 1e9];
}
export const RF_FIELD_LABELS = { price: 'Purchase price', repLow: 'Repairs, low', repHigh: 'Repairs, high', arv: 'ARV', rent: 'Monthly rent' };

export const RF_LABELS = {
  ltv:        'DealFit illustrative modeling assumption',
  rate:       'Assumed interest rate, not a market quote',
  dscrTarget: 'DealFit screening target, not a universal lender requirement',
  financing:  'Illustrative financing scenario',
  notQuote:   'not a lender quote',
  taxIns:     'Preliminary estimate — enter actual to firm up',
  noCarry:    'Pre-rental carrying costs (holding costs while you rehab) are not included.',
};
// Property-tax fallback (Dan, 2026-11-29): the ONE place the flat rate lives, as a whole-number percent.
// Used only when no market is selected or the selected market has no tax data. Aaron is choosing between
// 1.5 and 1.25; changing it is this one line.
export const RF_TAX_FALLBACK_PCT = 1.5;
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
    { key: 'tax',      label: 'Property taxes (per year)',    unit: '$',  basis: { tax: true, of: 'price' }, note: RF_LABELS.taxIns },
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
    { key: 'tax',         label: 'Property taxes (per year)',            unit: '$',  basis: { tax: true, of: 'max' }, note: RF_LABELS.taxIns },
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
    market: null,                                      // the selected market's tax data (rfSetMarket); null = none selected
    invalid: {},                                       // main fields holding a malformed entry
    badOverrides: { flip: {}, hold: {}, brrrr: {} },   // assumption entries that are malformed or out of range (not applied)
  };
}
export function rfPath(state) { return state.strategy === 'hold' ? (state.brrrr ? 'brrrr' : 'hold') : 'flip'; }
export function rfSetStrategy(state, strategy) { return { ...state, strategy: strategy === 'hold' ? 'hold' : 'flip' }; }
export function rfSetBrrrr(state, on) { return { ...state, brrrr: !!on }; }
const FIELDS = ['price', 'repLow', 'repHigh', 'arv', 'rent'];
// `invalid` true = the investor typed something that is not a dollar amount: the field counts as empty
// AND the screen says so (never a number).
export function rfSetField(state, key, value, invalid = false) {
  if (!FIELDS.includes(key)) return state;
  const v = invalid || value == null || value === '' || !Number.isFinite(+value) ? null : +value;
  const inv = { ...(state.invalid || {}) };
  if (invalid) inv[key] = true; else delete inv[key];
  return { ...state, [key]: v, invalid: inv };      // only this field changes — ARV and rent never overwrite each other
}
// Closure L-a: when a path's assumption list is shown afresh, entries that were rejected (not applied) are
// dropped, so every row shows the value actually in force.
export function rfClearBad(state, path) { return { ...state, badOverrides: { ...(state.badOverrides || {}), [path]: {} } }; }
export function rfSetFinanced(state, path, on) { return { ...state, financed: { ...state.financed, [path]: !!on } }; }
// An override is applied only when it is a valid number inside its bounds; otherwise it is recorded as
// bad (shown on its row) and the default stays in force.
export function rfSetOverride(state, path, key, value, invalid = false) {
  const o = { ...(state.overrides[path] || {}) };
  const bad = { ...((state.badOverrides || {})[path] || {}) };
  const a = (RF_ASSUMPTIONS[path] || []).find((x) => x.key === key);
  delete o[key]; delete bad[key];
  if (invalid) bad[key] = true;
  else if (value != null && value !== '' && Number.isFinite(+value)) {
    const [lo, hi] = rfBounds(key, a ? a.unit : '');
    if (+value < lo || +value > hi) bad[key] = true; else o[key] = +value;
  }
  return { ...state, overrides: { ...state.overrides, [path]: o }, badOverrides: { ...(state.badOverrides || {}), [path]: bad } };
}

// The selected market (the app's active market; Rapid Fire adds no picker of its own). `taxRate` is the
// market row's annual rate as a fraction (markets.js LTR_MARKETS); anything else means "no tax data".
export function rfSetMarket(state, market) {
  if (!market || !market.id) return { ...state, market: null };
  const r = +market.taxRate;
  const taxPct = market.taxRate != null && Number.isFinite(r) && r > 0 && r < 0.1 ? Math.round(r * 10000) / 100 : null;
  return { ...state, market: { id: String(market.id), label: String(market.label || market.id), taxPct } };
}
// The rate behind the property-tax default, with its label: the selected market's data, or the flat
// fallback, saying which and why.
export function rfTaxRate(state) {
  const mk = state.market;
  if (mk && mk.taxPct != null) return { pct: mk.taxPct, source: 'market', label: 'Tax rate: ' + mk.label + ' data' };
  return { pct: RF_TAX_FALLBACK_PCT, source: 'fallback',
           label: 'Tax rate: flat estimate (' + (mk ? 'no tax data for ' + mk.label : 'no market selected') + ')' };
}

// The assumptions in force for a path: each with its value and whether the investor entered it.
export function rfAssumptions(state, path = rfPath(state)) {
  const o = state.overrides[path] || {};
  const price = state.price || 0, arv = state.arv || 0;
  const tr = rfTaxRate(state);
  return RF_ASSUMPTIONS[path].map((a) => {
    let def = a.def, note = a.note;
    if (a.basis) {
      const pct = a.basis.tax ? tr.pct : a.basis.pct;
      def = Math.round((pct / 100) * (a.basis.of === 'max' ? Math.max(price, arv) : price));
      if (a.basis.tax) note = tr.label + ' · ' + pct + '% of ' + (a.basis.of === 'max' ? 'the higher of purchase price and ARV' : 'purchase price') + ' · ' + a.note;
    }
    const entered = Object.prototype.hasOwnProperty.call(o, a.key);
    const bad = !!(((state.badOverrides || {})[path] || {})[a.key]);
    const [lo, hi] = rfBounds(a.key, a.unit);
    return { ...a, def, note, value: entered ? o[a.key] : def, tag: entered ? 'entered' : 'defaulted', bad, bounds: [lo, hi] };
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
  invalid: 'Not a valid dollar amount — use numbers only (for example 250,000).',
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
  const relevant = ['price', 'repLow', 'repHigh', ...(path !== 'hold' ? ['arv'] : []), ...(path !== 'flip' ? ['rent'] : [])];
  const invalidFields = relevant.filter((k) => (state.invalid || {})[k]);
  const errors = [...(invalidFields.length ? ['invalid'] : []), ...(lo0 != null && hi0 != null && lo0 > hi0 ? ['order'] : [])];
  const base = { path, assumptions, financed: !!state.financed[path], flags: [], warnings: [], invalidFields };
  if (need.length || errors.length) {
    const prompts = [...errors, ...need].map((k) => k === 'invalid'
      ? invalidFields.map((f) => RF_FIELD_LABELS[f]).join(', ') + ': ' + RF_PROMPTS.invalid
      : RF_PROMPTS[k]);
    return { ...base, ready: false, need, errors, prompts, results: shell };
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
    at('loan').note = L.loan > 0 ? RF_LABELS.financing + ' · ' + RF_LABELS.notQuote : 'All-cash view: no loan modeled';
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
    if (Math.min(L.m.capitalLeft, H.m.capitalLeft) < 0) at('left').note = 'Below $0 means the refinance returns more cash than you put in.';
    if (L.m.dscr != null && L.m.dscr < 1.0) warnings.push('Rent does not cover the refinance payment (DSCR below 1.00).');
    if (L.m.cashFlowMo < 0) warnings.push('Negative cash flow after the refinance.');
    if (H.m.marginOfSafety === 'fails') warnings.push('Fails the stress check (ARV −5%, rent −5%): the rent must still cover the refinance payment and the refinance must return at least half the cash invested.');
  }
  return { ...base, ready: true, need: [], errors: [], prompts: [], results: res, warnings, flags, repLow, repHigh };
}

// The full analyzer's fields for this path (carry-over). Repairs carry the HIGH estimate (conservative).
// Flip carries the illustrative loan and BRRRR the illustrative purchase loan (blank = the analyzer's
// all-cash view), so the full analyzer's financing matches the screen the investor just read and never
// keeps a previous deal's loan. `assumed` marks a loan that came from Rapid Fire's DEFAULT loan percent:
// it is written, but it must read as a DealFit default, never as the investor's own entry.
// `type` is the analyzer (Clear & New Deal's name for it); `expenses` names its tax and insurance fields.
// A value of '' clears that field.
export function rfCarryOver(state) {
  const path = rfPath(state);
  const rep = state.repHigh == null ? state.repLow : state.repHigh;
  const lo = state.repLow == null ? state.repHigh : state.repLow;
  const o = state.overrides[path] || {};
  const has = (k) => Object.prototype.hasOwnProperty.call(o, k);
  const NEW = ' If the analyzer holds a different deal, it starts a new one first (Clear & New Deal).';
  const EXP = ' Taxes and insurance carry only if you entered them here.';
  if (path === 'flip') {
    const r = rfRunFlip(state, rep || 0);
    return { type: 'flip', page: 'flip', view: null, priceField: 'f-ask', arvField: 'f-arv',
             note: 'Carries your price, ARV, high repair estimate and the illustrative loan.' + NEW,
             fields: { 'f-ask': state.price, 'f-arv': state.arv, 'f-rep': rep, 'f-loan': r.loan > 0 ? r.loan : '' },
             assumed: { 'f-loan': r.loan > 0 && !has('loanPct') }, expenses: {}, pageNote: '' };
  }
  if (path === 'hold') {
    const repTxt = rep > 0 ? (lo !== rep ? usd(lo) + '\u2013' + usd(rep) : usd(rep)) : '';
    return { type: 'ltr', page: 'rental', view: 'ltr', priceField: 'l-price', arvField: null,
             note: 'Carries your price and rent.' + (repTxt ? ' The rental analyzer has no repair field, so its cash to close leaves out your repairs (' + repTxt + ').' : '') + EXP + NEW,
             fields: { 'l-price': state.price, 'l-rent': state.rent }, assumed: {},
             expenses: { 'l-tax': 'tax', 'l-ins': 'ins' },
             pageNote: repTxt ? 'From Rapid Fire: your repairs (' + repTxt + ') are not in this analyzer\u2019s cash to close. It has no repair field, so add them to your own cash plan.' : '' };
  }
  const r = rfRunBrrrr(state, rep || 0);
  // Review L2: the BRRRR analyzer runs only with a rehab amount above $0 (brrr.js, protected) — say so.
  const zero = !(rep > 0);
  return { type: 'brrr', page: 'rental', view: 'brrr', priceField: 'b-price', arvField: 'b-arv',
           note: 'Carries your price, ARV, rent, high repair estimate and the illustrative purchase loan.' + (zero ? ' The BRRRR analyzer needs a rehab amount above $0 to run.' : '') + EXP + NEW,
           fields: { 'b-price': state.price, 'b-rehab': rep, 'b-arv': state.arv, 'b-rent': state.rent, 'b-acqloan': r.inp.acqLoan > 0 ? r.inp.acqLoan : '' },
           assumed: { 'b-acqloan': r.inp.acqLoan > 0 && !has('acqPct') },
           expenses: { 'b-tax': 'tax', 'b-ins': 'ins' },
           pageNote: zero ? 'From Rapid Fire: your repairs are $0. This analyzer needs a rehab amount above $0 to run, so enter the rehab you expect.' : '' };
}
const usd = (n) => '$' + Math.round(n).toLocaleString('en-US');

// Is the analyzer already holding THIS deal? (Closure L-b; review M1 of the corrective pass: price alone is
// not an identity.) Read BEFORE anything is written:
//  - `prev` = the analyzer's current values for the carried deal fields (null = blank or unreadable);
//  - `last` = what Rapid Fire's last carry into this analyzer wrote ({ sig, wrote }), or null when there was
//    none or a Clear & New Deal / saved-deal review has happened since.
// A blank analyzer price means there is no previous deal. While Rapid Fire's last carry still holds that
// analyzer (no Clear & New Deal or review since), the deal is the same when at most ONE of Rapid Fire's four
// inputs changed since (price, repair range, ARV, rent: a new offer, a rent update) — whatever the investor
// refined in the analyzer itself meanwhile (closure N1). With no such carry, it is the same deal only when
// every carried input matches. Anything else is a different deal: the view runs that analyzer's own Clear
// & New Deal before writing, so no previous deal's tax, insurance, address, loan or pending saved-deal
// review sits next to the new numbers. Loans are financing, not identity.
export function rfDealSig(state) {
  return { price: state.price, rep: [state.repLow, state.repHigh], arv: state.arv, rent: state.rent };
}
export function rfSameDeal(carry, prev, last, state) {
  if (!prev || prev[carry.priceField] == null) return { previous: false, same: true, changed: [] };
  const keys = Object.keys(carry.fields).filter((id) => !(id in (carry.assumed || {})));
  const eq = (a, b) => a != null && b != null && Number.isFinite(+a) && Number.isFinite(+b) && Math.round(+a) === Math.round(+b);
  const strict = keys.filter((id) => !eq(prev[id], carry.fields[id]));
  if (last && last.sig) {
    const now = rfDealSig(state), was = last.sig || {};
    const same1 = (a, b) => (a == null && b == null) || eq(a, b);
    const changed = ['price', 'rep', 'arv', 'rent'].filter((k) => k === 'rep'
      ? !(same1(now.rep[0], (was.rep || [])[0]) && same1(now.rep[1], (was.rep || [])[1]))
      : !same1(now[k], was[k]));
    return { previous: true, same: changed.length <= 1, changed };
  }
  return { previous: true, same: strict.length === 0, changed: strict };
}

// Tax and insurance on a SAME-deal carry (a different deal is cleared first, above). Rapid Fire's figures
// are estimates unless the investor entered them here, so:
//  - an amount the investor ENTERED in Rapid Fire is written (it is their own figure);
//  - otherwise the analyzer's figure stays: the investor's own same-deal edit is kept, and an estimate is
//    never written as if it were entered (the analyzer keeps its market estimate, or Pending);
//  - except an automatic BRRRR tax, which the analyzer bases on the ARV: when the ARV changed it is
//    cleared so the analyzer re-estimates it (or shows Pending), never left at the old ARV's figure.
// `existing` = { present, userEdited, arvChanged } read from the analyzer BEFORE anything is written.
export function rfExpenseAction(state, key, existing, path = rfPath(state)) {
  const o = state.overrides[path] || {};
  if (Object.prototype.hasOwnProperty.call(o, key)) return { action: 'write', value: o[key] };
  if (!existing || !existing.present) return { action: 'keep' };
  if (path === 'brrrr' && key === 'tax' && !existing.userEdited && existing.arvChanged) return { action: 'clear' };
  return { action: 'keep' };
}

// Display colour for a result: red only when the WHOLE range is below zero, never for "capital left"
// (below zero there is a good outcome: cash back), never for DSCR.
export function rfValueClass(key, v) {
  if (!v || key === 'dscr' || key === 'left') return '';
  return v.high < 0 ? 'rf-neg' : '';
}
