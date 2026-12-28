// ─── Rapid Fire any-exit v1: the adapter (pure; no DOM) ──────────────────────
// Dan's build handoff, 2026-11-29 (Aaron approved v1 on a live call). One phone
// screen screens a deal as a Fix & Flip, a Hold, a Hold with refinance (BRRRR) or
// — DF-RF-STR (2026-12-14) — a Short-Term Rental, and every number comes from the
// EXISTING engines: computeFlip / computeFlipStress, computeLtr, computeBrrr
// (finance.js) and computeStr (strFinance.js, the Short-Term analyzer's own engine). This file only maps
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
import { computeFlip, computeFlipStress, computeLtr, computeBrrr, plausibilityWarnings, MAX_ENTRY,
         flipVerdict, ltrVerdict, ltrGates, brrrVerdict, validateInputs } from './finance.js';
import { computeStr, computeStrStress, strVerdictWithStress, STR_STRESS_TEXT } from './strFinance.js';
import { currencyMaskValue, pct } from './format.js';
import { HOLD_PLANNING, monthlyTaxAt, estimateInvestmentTax } from './propertyTax.js';

// Money fields read through the app's own F-3 currency rule: "250k", "-5000", "1e5" or a second
// decimal point are INVALID (a prompt), never silently normalized into a plausible number.
export function rfReadMoney(raw) {
  const m = currencyMaskValue(raw);
  if (m.malformed || m.value > MAX_ENTRY) return { value: null, invalid: true };   // the analyzers' own limit (2026-12-27)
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
// DF-RF-STR explicit zero: the Short-Term analyzer reads a 0 in its down payment, occupancy and platform-fee fields as
// "use the default" (rental.js `|| 20`, `|| 65`, `|| 3`), so Rapid Fire never applies a 0 there — it would screen a deal
// the analyzer then shows differently. A 0 is refused on the row ("not applied") and the default stays in force.
// (A 0% property manager IS representable — the analyzer's self-manage switch — and a 0% rate and $0 amounts are honoured.)
const RF_STR_FLOOR = { down: [1, 100], occ: [1, 100], mgmt: [0.1, 100] };
export function rfBounds(key, unit) {
  if (RATE_KEYS.includes(key)) return [0, 30];
  if (POINT_KEYS.includes(key)) return [0, 15];
  if (RF_STR_FLOOR[key]) return RF_STR_FLOOR[key];
  return RF_BOUNDS[unit] || [0, 1e9];
}
export const RF_FIELD_LABELS = { price: 'Purchase price', repLow: 'Repairs, low', repHigh: 'Repairs, high', arv: 'ARV', rent: 'Monthly rent',
                                 nightly: 'Nightly rate', strRev: 'Gross monthly revenue' };

export const RF_LABELS = {
  ltv:        'DealFit illustrative modeling assumption',
  rate:       'Assumed interest rate, not a market quote',
  dscrTarget: 'DealFit screening target, not a universal lender requirement',
  financing:  'Illustrative financing scenario',
  notQuote:   'not a lender quote',
  taxIns:     'Preliminary estimate — enter actual to firm up',
  noCarry:    'Pre-rental carrying costs (holding costs while you rehab) are not included.',
  // RF-P2 (Dan, 2026-12-01; approved wording): where the Flip holding cost and the Hold vacancy come from.
  marketEstimate: 'same starting figure as the full analyzer',   // shown as "Market estimate: <market> · " + this
  dealfitDefault: 'DealFit default — select your market for a localized estimate',
};
// RF-P2: the two assumptions whose default is the full analyzer's own market starting figure (main.js
// resolves both through flip.js / ltr.js, regional fallback included). Every other default is unchanged.
const RF_MARKET_DEFAULTS = { flip: { carry: 'flipCarry' }, hold: { vac: 'vacPct' }, str: { occ: 'strOccPct' } };
// Property-tax fallback: the ONE place the flat rate lives, as a whole-number percent. Used only when no
// market is selected or the selected market has no tax data. Set to 1.25 by Dan with GPT under Aaron's
// direction (2026-11-29); changing it is this one line.
export const RF_TAX_FALLBACK_PCT = 1.25;
export const RF_DSCR_TARGET = 1.25;       // shown as a screening target only
export const RF_FLIP_TARGET = 40000;       // the analyzer's default Min profit target with no market selected; a selected market's own target replaces it (RF-P1 F1)
export const RF_STR_TARGET = 6;           // the Short-Term analyzer's starting cash-on-cash target (v-target), shown as a screening target only
export const RF_STR_CAP_MIN = 4.5;        // the cap rate below which that analyzer shows Cap Rate in red and calls the margins thin (rental.js, strFinance.js)
export const RF_STR_INS_PCT = 1.0;        // the Short-Term analyzer's preliminary insurance, % of the price a year (main.js refreshRentalTax)

// Assumptions per path, in the units the investor sees (whole-number percent, $, months, years).
// `basis` defaults (taxes / insurance) are computed from the deal and labeled preliminary.
export const RF_ASSUMPTIONS = {
  flip: [
    { key: 'loanPct',    label: 'Loan amount (% of purchase)',          unit: '%',  def: 75,   note: RF_LABELS.ltv, financed: true },
    { key: 'rate',       label: 'Interest rate (interest-only)',         unit: '%',  def: 10,   note: RF_LABELS.rate, financed: true },
    { key: 'points',     label: 'Loan points',                           unit: '%',  def: 3,    financed: true },
    { key: 'buyCost',    label: 'Purchase costs (% of purchase)',        unit: '%',  def: 2 },
    { key: 'holdMonths', label: 'Hold time',                             unit: 'mo', def: 5 },
    { key: 'carry',      label: 'Holding cost per month',                unit: '$',  def: 425 },   // 2026-12-10: placeholders only; rfMarketDefault adds tax on the price
    { key: 'sellCost',   label: 'Selling costs (% of ARV)',              unit: '%',  def: 6 },   // owner decision 2026-12-10: 6% planning default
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
  // DF-RF-STR: exactly the Short-Term analyzer's starting figures (index.html / main.js Clear & New Deal: down 20%, rate
  // 6.75%, occupancy 65% or the market's, platform 3%, a hired manager 8%, maintenance $3,000, utilities $0, HOA $0,
  // furnishing $15,000; taxes + insurance: once there is a price, the analyzer's own fill — main.js refreshRentalTax, C2 §4A
  // F2: this property's investment-property tax estimate + 1% of the price for insurance — else the form's $5,500) — pinned
  // by tests/rfstr and the browser check, so an untouched screen and the analyzer agree.
  str: [
    { key: 'down',    label: 'Down payment (% of purchase)',          unit: '%', def: 20,    note: RF_LABELS.ltv, financed: true },
    { key: 'rate',    label: 'Interest rate (30-year)',               unit: '%', def: 6.75,  note: RF_LABELS.rate, financed: true },
    { key: 'occ',     label: 'Occupancy',                             unit: '%', def: 65 },
    { key: 'mgmt',    label: 'Platform fee (Airbnb / VRBO)',          unit: '%', def: 3 },
    { key: 'pm',      label: 'Property manager (0 = self-managed)',   unit: '%', def: 20 },   // STR-11 (owner phone audit 2026-12-21): the Short-Term analyzer's starting fee
    { key: 'tax',     label: 'Taxes + insurance (per year)',          unit: '$', def: 5500,  basis: { strTaxIns: true }, note: RF_LABELS.taxIns },
    { key: 'maint',   label: 'Maintenance (per year)',                unit: '$', def: 3000 },
    { key: 'util',    label: 'Owner-paid utilities (per year)',       unit: '$', def: 0 },
    { key: 'hoa',     label: 'HOA (per month)',                       unit: '$', def: 0 },
    { key: 'furnish', label: 'Furnishing / setup (one-time)',         unit: '$', def: 15000 },
    // STR-15 (owner phone audit 2026-12-21): points and closing costs, as the Short-Term analyzer now counts them (same 1 / 2)
    { key: 'points',  label: 'Loan points',                           unit: '%', def: 1,     financed: true },
    { key: 'closing', label: 'Closing costs (% of purchase)',         unit: '%', def: 2 },
  ],
  brrrr: [
    { key: 'acqPct',      label: 'Purchase loan (% of purchase)',        unit: '%',  def: 75,  note: RF_LABELS.ltv, financed: true },
    { key: 'acqRate',     label: 'Purchase loan rate (interest-only)',   unit: '%',  def: 10,  note: RF_LABELS.rate, financed: true },
    { key: 'acqPoints',   label: 'Purchase loan points',                 unit: '%',  def: 2,   financed: true },
    { key: 'buyCost',     label: 'Purchase costs (% of purchase)',       unit: '%',  def: 2 },
    { key: 'holdMonths',  label: 'Rehab time',                           unit: 'mo', def: 6 },
    // Aspire 05 (review round 15): the refinance waits for the later of the rehab time and the seasoning; the months in
    // between count rent against the purchase-loan interest. Without this row the screen could not say which months it used.
    { key: 'season',      label: 'Seasoning before the refinance',       unit: 'mo', def: 6 },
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
    nightly: null, strRev: null, strMode: 'nightly',   // DF-RF-STR: Short-Term revenue as a nightly rate + occupancy, or gross monthly revenue
    financed: { flip: true, hold: true, brrrr: true, str: true },
    overrides: { flip: {}, hold: {}, brrrr: {}, str: {} },
    market: null,                                      // the selected market's tax data, holding cost and vacancy (rfSetMarket); null = none selected
    invalid: {},                                       // main fields holding a malformed entry
    badOverrides: { flip: {}, hold: {}, brrrr: {}, str: {} },   // assumption entries that are malformed or out of range (not applied)
  };
}
export function rfPath(state) { return state.strategy === 'str' ? 'str' : state.strategy === 'hold' ? (state.brrrr ? 'brrrr' : 'hold') : 'flip'; }
export function rfSetStrategy(state, strategy) { return { ...state, strategy: strategy === 'hold' || strategy === 'str' ? strategy : 'flip' }; }
export function rfSetBrrrr(state, on) { return { ...state, brrrr: !!on }; }
// DF-RF-STR: how the Short-Term revenue is entered. Switching keeps both figures (as switching strategy keeps every field).
export function rfSetStrMode(state, mode) { return { ...state, strMode: mode === 'monthly' ? 'monthly' : 'nightly' }; }
const FIELDS = ['price', 'repLow', 'repHigh', 'arv', 'rent', 'nightly', 'strRev'];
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
// RF-P2: `flipCarry` ($ per month) and `vacPct` (percent) are the full analyzers' own starting figures for
// that market; each is kept only when it is a finite number inside the assumption's bounds, else dropped
// (the DealFit default then applies, labeled as one).
export function rfSetMarket(state, market) {
  if (!market || !market.id) return { ...state, market: null };
  const r = +market.taxRate;
  const taxPct = market.taxRate != null && Number.isFinite(r) && r > 0 && r < 0.1 ? Math.round(r * 10000) / 100 : null;
  const usable = (v, key, unit) => { const [lo, hi] = rfBounds(key, unit); return typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null; };
  // RF-P1 F1 (fix 2026-12-14): the market's own Fix & Flip profit target, so the stress check grades a flip the way the
  // analyzer will (Myrtle Beach: $28,000, not the fixed $40,000). Kept only as a finite whole-dollar figure from $10,000 up.
  const ft = +market.flipTarget, flipTarget = Number.isFinite(ft) && ft >= 10000 && ft <= 10000000 ? Math.round(ft) : null;
  // DF-RF-STR: the Short-Term analyzer's own market starting figures (rental.js strMarketStart): the occupancy it sets and
  // the nightly range it holds — city data, or the region's estimate (`strCity` says which). The range is a hint only.
  const st = market.str && typeof market.str === 'object' ? market.str : null;
  const adr = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 100000 ? v : null;
  const strAdr = st && adr(st.adrLow) != null && adr(st.adrHigh) != null && st.adrLow <= st.adrHigh ? [st.adrLow, st.adrHigh] : null;
  return { ...state, market: { id: String(market.id), label: String(market.label || market.id), taxPct,
                               taxRate: taxPct != null ? r : null,   // DF-RF-STR: the raw rate, for the analyzer's own estimator
                               vacPct: usable(market.vacPct, 'vac', '%'), flipTarget,
                               strOccPct: st ? usable(st.occPct, 'occ', '%') : null, strAdr, strCity: !!(st && st.city) } };
}
// RF-P2: the market default for the Flip holding cost or the Hold vacancy, with the row note saying where it
// came from. null = an assumption this does not apply to (its fixed default and note stand).
// Owner direction 2026-12-10: the Flip holding cost is the property's own non-loan costs, not a share of the market's
// median value: property tax on the purchase price (the market's rate, else the flat placeholder) + DealFit's planning
// placeholders for insurance, utilities and upkeep — the full analyzer's own formula before an address is entered.
export const RF_HOLD_FIXED = HOLD_PLANNING.ins + HOLD_PLANNING.util + HOLD_PLANNING.misc;
export function rfMarketDefault(state, path, key) {
  const field = (RF_MARKET_DEFAULTS[path] || {})[key];
  if (!field) return null;
  const mk = state.market;
  if (field === 'flipCarry') {
    const tr = rfTaxRate(state);
    const value = monthlyTaxAt(state.price || 0, tr.pct) + RF_HOLD_FIXED;
    return { value, source: tr.source === 'market' ? 'market' : 'default',
      note: 'Estimate: property tax ' + tr.pct + '% of purchase price a year (' + (tr.source === 'market' ? mk.label + ' market rate' : 'flat placeholder')
        + ') + $' + RF_HOLD_FIXED + ' insurance, utilities & upkeep (placeholders) \u00b7 ' + RF_LABELS.marketEstimate };
  }
  if (mk && mk[field] != null) return { value: mk[field], source: 'market',
    note: 'Market estimate: ' + mk.label + (field === 'strOccPct' && !mk.strCity ? ' (regional figure)' : '') + ' · ' + RF_LABELS.marketEstimate };
  return { value: null, source: 'default', note: RF_LABELS.dealfitDefault };
}
// RF-P1 F2 (Dan / GPT D4, 2026-12-02): the last sentence of the transfer note, by analyzer. Flip and Hold carry an
// entered holding cost / vacancy (RF-P2); BRRRR carries no assumption, so its sentence is unchanged.
export const RF_FULL_NOTE_END = Object.freeze({
  flip: 'A holding cost you enter here carries over; otherwise the full analyzer starts from the same holding cost shown here. Its other assumptions are its own.',
  ltr: 'A vacancy you enter here carries over; otherwise the full analyzer starts from the same vacancy shown here. Its other assumptions are its own.',
  rental: 'An assumption you enter here carries over; otherwise the full analyzer starts from the same figures shown here.',
  brrr: 'The full analyzer uses its own assumptions.',
});
// The rate behind the property-tax default, with its label: the selected market's data, or the flat
// fallback, saying which and why.
export function rfTaxRate(state) {
  const mk = state.market;
  // DF-TAX-AUDIT N1 (fix 2026-12-14): Rapid Fire has no unit count, so a Tennessee market carries the multi-unit caveat itself.
  const tn = mk && /,\s*TN$/.test(mk.label) ? ' (if this has two or more rental units, Tennessee taxes it as commercial property: about 60% more)' : '';
  if (mk && mk.taxPct != null) return { pct: mk.taxPct, source: 'market', label: 'Tax rate: ' + mk.label + ' data' + tn };
  return { pct: RF_TAX_FALLBACK_PCT, source: 'fallback',
           label: mk ? 'Tax rate: flat estimate (no tax data for ' + mk.label + ')' + tn
                     : 'Tax rate: flat estimate — select your market for a more localized estimate' };
}

// The assumptions in force for a path: each with its value and whether the investor entered it.
export function rfAssumptions(state, path = rfPath(state)) {
  const o = state.overrides[path] || {};
  const price = state.price || 0, arv = state.arv || 0;
  const tr = rfTaxRate(state);
  return RF_ASSUMPTIONS[path].map((a) => {
    let def = a.def, note = a.note;
    if (a.basis && a.basis.strTaxIns) {
      // DF-RF-STR: the Short-Term analyzer's "Taxes + insurance" starting figure, by the analyzer's own estimator (propertyTax.js
      // estimateInvestmentTax, the market's rate or DealFit's flat placeholder) + its preliminary insurance, 1% of the price.
      const t = price > 0 ? estimateInvestmentTax({ value: price, market: state.market && state.market.taxRate != null ? { name: state.market.label, taxRate: state.market.taxRate } : null, fallbackPct: RF_TAX_FALLBACK_PCT }) : null;
      if (t && t.annual != null) {
        const ins = Math.round(price * RF_STR_INS_PCT / 100);
        def = t.annual + ins;
        note = 'Estimated: property tax $' + t.annual.toLocaleString('en-US') + '/yr (' + (t.method === 'market' ? state.market.label + ' market rate' : 'flat placeholder') + ') + insurance $'
          + ins.toLocaleString('en-US') + '/yr (preliminary, ' + RF_STR_INS_PCT + '% of the price) \u00b7 the full analyzer\u2019s own starting figure \u00b7 ' + a.note;
      }
    } else if (a.basis) {
      const pct = a.basis.tax ? tr.pct : a.basis.pct;
      def = Math.round((pct / 100) * (a.basis.of === 'max' ? Math.max(price, arv) : price));
      if (a.basis.tax) note = tr.label + ' · ' + pct + '% of ' + (a.basis.of === 'max' ? 'the higher of purchase price and ARV' : 'purchase price') + ' · ' + a.note;
    }
    const md = rfMarketDefault(state, path, a.key);
    if (md) { if (md.value != null) def = md.value; note = md.note; }
    const entered = Object.prototype.hasOwnProperty.call(o, a.key);
    // RF-P1 H8 (Dan / GPT D5): an entered holding cost / vacancy is the investor's own; the note says so and names the
    // market estimate or DealFit default it replaced.
    if (md && entered) note = 'Your entry · ' + (md.source === 'market' ? 'Market estimate: ' + state.market.label + ' was ' : 'DealFit default was ')
      + (a.unit === '$' ? '$' + Math.round(def).toLocaleString('en-US') : def + a.unit);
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
  if (path === 'str') { const k = rfStrRevenueKey(state); if (!(state[k] > 0)) need.push(k); }
  return need;
}
// DF-RF-STR: the one Short-Term revenue field in use (the other keeps its value, unused).
export function rfStrRevenueKey(state) { return state.strMode === 'monthly' ? 'strRev' : 'nightly'; }
export const RF_PROMPTS = {
  invalid: 'Not a valid dollar amount — use numbers only, up to $100 million (for example 250,000).',
  price:   'Enter the purchase price.',
  repairs: 'Enter a repair estimate (low and high; enter 0 if none).',
  arv:     'Enter the ARV (after-repair value).',
  rent:    'Enter the monthly rent to see Long-Term results.',
  nightly: 'Enter the expected nightly rate to see Short-Term results.',
  strRev:  'Enter the expected gross monthly revenue to see Short-Term results.',
  order:   'Repair low must not be higher than repair high.',
};

// Result shells, so the screen always shows the same three cards per path.
export const RF_RESULT_LABELS = {
  flip:  [['profit', 'Estimated net profit'], ['cash', 'Total project cash required'], ['loan', 'Illustrative loan amount']],
  hold:  [['cashflow', 'Estimated monthly cash flow'], ['cash', 'Total initial cash required (incl. repairs)'], ['dscr', 'Estimated DSCR']],
  str:   [['cashflowYr', 'Estimated annual cash flow'], ['cash', 'Estimated total initial cash (incl. repairs and furnishing)'], ['dscr', 'Estimated DSCR']],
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
                acqRate: a.acqRate, acqPoints: a.acqPoints, cc: a.buyCost, hold: a.holdMonths, season: a.season, carry: a.carry, contingency: a.contingency,
                refiLtv: a.refiLtv, refiRate: a.refiRate, refiAmort: a.refiAmort, reficost: a.refiCost,
                vac: a.vac, pm: a.pm, maint: a.maint, capex: a.capex, tax: a.tax, ins: a.ins };
  return { m: computeBrrr(inp), inp, financed };
}

// DF-RF-STR: the Short-Term analyzer takes revenue as ANNUAL revenue at 100% occupancy (rental.js v-rent) plus an
// occupancy. Rapid Fire's two quick forms are only re-expressed in that unit — no financial formula: a nightly rate is a
// year of nights (365) at the occupancy shown; gross monthly revenue is what the analyzer itself says to do with booked
// revenue ("already includes occupancy — enter it here and set Occupancy to 100%", index.html), i.e. twelve months at 100%.
// The annual figure is whole dollars, as the analyzer's money field holds it, so the screen and the analyzer get the same input.
export const RF_NIGHTS_PER_YEAR = 365, RF_MONTHS_PER_YEAR = 12;
export function rfStrRevenue(state) {
  const a = valuesOf(rfAssumptions(state, 'str'));
  if (state.strMode === 'monthly') return { annual: Math.round(state.strRev * RF_MONTHS_PER_YEAR), occPct: 100, occFrom: 'revenue' };
  return { annual: Math.round(state.nightly * RF_NIGHTS_PER_YEAR), occPct: a.occ, occFrom: 'occupancy' };
}
export function rfRunStr(state, rep = 0) {
  const a = valuesOf(rfAssumptions(state, 'str'));
  const financed = !!state.financed.str;
  const rev = rfStrRevenue(state);
  // The analyzer's own reading (rental.js analyzeRental): whole-number percents / 100; all cash = 100% down (no loan).
  // 3.5.0: repairs, points and closing costs count in the cash invested, as the analyzer now counts them (RF-10, STR-15).
  const inp = { price: state.price, rent: rev.annual, down: financed ? a.down / 100 : 1, occ: rev.occPct / 100, mgmt: a.mgmt / 100, pm: a.pm / 100,
                tax: a.tax, maint: a.maint, furnish: a.furnish, tgtCoc: RF_STR_TARGET, interestRate: a.rate / 100, util: a.util, hoa: a.hoa,
                rehab: rep || 0, points: financed ? (a.points || 0) / 100 : 0, cc: (a.closing || 0) / 100 };
  return { m: computeStr(inp), inp, financed, rev };
}

// ── The quick answer (owner ruling 2026-12-28: "yes, rapid fire should give a quick good/bad deal") ──
// Good, maybe or bad is the CLASS the full analyzer's own verdict function gives these figures (flipVerdict, ltrVerdict,
// brrrVerdict, strVerdictWithStress): so the two screens cannot disagree on the same numbers.
// The bars named below only pick the sentence, never the class. It is judged at the HIGH repair estimate, the one that carries
// into the full analyzer. This file only says it in fewer words.
export const RF_ANSWER = Object.freeze({
  hot:  Object.freeze({ tag: 'STRONG SIGNAL', head: 'Looks Like a Good Deal' }),
  warm: Object.freeze({ tag: 'NEEDS REVIEW',  head: 'Could Work \u2014 Look Closer' }),
  pass: Object.freeze({ tag: 'NOT A DEAL',    head: 'Looks Like a Bad Deal' }),
});
const SLIP = 'would lose money if things slip a little';
// A figure that rounds up to the bar it misses reads "just under" the bar, never as the bar itself (review round 19, note 3).
const near = (v, bar, show) => (v < bar && show(v) === show(bar) ? 'just under ' : '') + show(v < bar && show(v) === show(bar) ? bar : v);
const two = (v) => { const t = Math.abs(v).toFixed(2); return (v < 0 && t !== '0.00' ? '\u2212' : '') + t; };
const dscrText = (v, target) => ' (DSCR ' + near(v, v < 1 ? 1 : target, two) + ')';
const monthShort = (cf) => 'it runs ' + (-cf < 0.5 ? 'just short' : 'about ' + usd(-cf) + ' a month short') + ' (est.) after money set aside for repairs.';
// Each path: { cls, why } — `why` is one plain sentence naming the figure that decided it; `said` is the start of the warning
// that would only repeat it (the screen leaves that one out).
function rfJudge(state, path, rep) {
  if (path === 'flip') {
    const r = rfRunFlip(state, rep), m = r.m, target = (state.market && state.market.flipTarget) || RF_FLIP_TARGET;
    const s = computeFlipStress({ ...r.inp, financed: r.financed, target }), fails = s.marginOfSafety === 'fails';
    const { cls } = flipVerdict({ profit: m.profit, roi: m.roi, target, maxOffer: m.maxOffer, marginOfSafety: s.marginOfSafety, stressedProfit: s.stressedProfit, self: false, ask: state.price });
    const makes = 'Makes about ' + usd(m.profit) + ' (est.)', bar = 'DealFit calls a flip strong from ' + usd(Math.max(50000, target)) + '.';
    if (cls === 'pass') return { cls, why: m.profit <= -0.5 ? 'Loses about ' + usd(-m.profit) + ' (est.) at this price.' : 'Makes no profit at this price (est.).', said: 'Loses money at your high' };
    if (cls === 'hot') return { cls, why: makes + ' and still makes money if things slip a little.' };
    if (fails) return { cls, why: makes + ', but ' + SLIP + '.' };
    if (m.profit < target) return { cls, why: makes + ', under the ' + usd(target) + ' profit target DealFit starts from.' };
    if (m.profit < 50000) return { cls, why: makes + ', which meets the ' + usd(target) + ' starting target. ' + bar };
    if (!(m.cashIn > 0)) return { cls, why: makes + ', but none of your own cash is in the deal, so there is no return to measure. Check the loan.' };
    return { cls, why: makes + ', but only a return of ' + near(m.roi, 15, pct) + ' on the cash you put in. A strong flip makes 15% or more.' };
  }
  if (path === 'hold') {
    // The repairs count in the cash invested here, as the full analyzer counts them after a transfer.
    const m = computeLtr({ ...rfRunHold(state).inp, rehab: rep }), { cls } = ltrVerdict(m), g = ltrGates(m), noDebt = m.dscr == null;
    const covers = noDebt ? 'The rent covers the running costs' : 'The rent covers the loan', month = usd(m.cashFlowMo) + ' a month (est.)', ratio = noDebt ? '' : dscrText(m.dscr, g.hotDscr);
    if (cls === 'pass') return { cls, why: noDebt ? 'The rent does not cover the running costs, even with no loan (est.).' : 'The rent does not cover the loan payment' + ratio + '.', said: 'Rent does not cover' };
    if (cls === 'hot') return { cls, why: covers + ratio + ' and leaves about ' + month + ', even after money set aside for repairs.' };
    if (m.cashFlowMo < 0) return { cls, why: covers + ratio + ', but ' + monthShort(m.cashFlowMo), said: 'Negative monthly' };
    if (!g.dscrOk) return { cls, why: covers + ', but with little room' + ratio + '. DealFit calls a rental strong from ' + g.hotDscr.toFixed(2) + '.', said: 'Below the ' };
    if (!g.survives) return { cls, why: covers + ' today, but ' + SLIP + '.' };
    return { cls, why: covers + ratio + ', but the return is light: about ' + month + ', ' + pct(m.coc) + ' a year on your cash.' };
  }
  if (path === 'str') {
    const r = rfRunStr(state, rep), m = r.m, s = computeStrStress(r.inp);
    const { cls } = strVerdictWithStress(m, s, { tgtCoc: RF_STR_TARGET, occPct: r.rev.occPct, occHighPct: null, priceForTarget: null, price: state.price, money: usd });
    const makes = 'Makes about ' + usd(m.cashflow) + ' a year (est.)', ret = near(m.coc, RF_STR_TARGET, pct) + ' on the cash you put in', fails = s.marginOfSafety === 'fails';
    const low = m.coc < RF_STR_TARGET, cap = 'the income is low for the price (cap rate ' + pct(m.capRate) + ')';
    if (m.cashflow < 0) return { cls, why: m.cashflow <= -0.5 ? 'Loses about ' + usd(-m.cashflow) + ' a year (est.).' : 'Comes out just short of breaking even (est.).', said: 'Negative annual' };
    if (cls === 'hot') return { cls, why: makes + ', ' + ret + ', and still makes money if things slip a little.' };
    if (cls === 'warm' && fails) return { cls, why: makes + ', but ' + SLIP + '.' };
    if (low) return { cls, why: makes + ', only ' + ret + '. DealFit\u2019s starting target is ' + RF_STR_TARGET + '%.', said: 'Cash-on-cash of' };
    return { cls, why: makes + ', but ' + cap + '.', said: 'Cap rate of' };
  }
  const m = rfRunBrrrr(state, rep).m, { cls } = brrrVerdict(m), noDebt = m.dscr == null, ratio = noDebt ? '' : dscrText(m.dscr, m.targetDscr);
  const short = m.cashOut <= -0.5 ? usd(-m.cashOut) : null, back = m.capitalLeft <= 0.5 ? 'all of your cash' : ('about ' + near(m.cashRecoveredPct, 75, pct) + ' of your cash').replace('about just', 'just');
  if (cls === 'pass') {
    if (!(m.refiLoan > 0)) return { cls, why: 'With no refinance loan there is nothing to refinance into.' };
    if (!(m.equityCreated > 0)) return { cls, why: 'It costs about as much as it would be worth, or more, so there is no equity to refinance (est.).' };
    return { cls, why: 'The rent does not cover the refinance payment' + ratio + '.', said: 'Rent does not cover' };
  }
  if (cls === 'hot') return { cls, why: 'The refinance returns ' + back + ' (est.) and the rent covers the new loan' + ratio + '.' };
  if (short) return { cls, why: 'The refinance comes up about ' + short + ' short (est.), so you would bring that cash to it.' };
  if (m.cashFlowMo < 0) return { cls, why: 'The rent covers the new loan' + ratio + ', but ' + monthShort(m.cashFlowMo), said: 'Negative cash flow' };
  if (m.cashInvested <= 0) return { cls, why: 'The purchase loan covers the whole cost, so none of your own cash is in the deal. Check the loan.' };
  if (m.cashRecoveredPct < 75) return { cls, why: 'It works as a rental, but the refinance returns only ' + back + ' (est.).' };
  if (!noDebt && m.dscr < m.targetDscr) return { cls, why: 'The rent covers the new loan, but with little room' + ratio + '. DealFit calls it strong from ' + m.targetDscr.toFixed(2) + '.' };
  return { cls, why: 'It works at these numbers, but does not hold up if the value or the rent slips a little.' };
}
// The full analyzer's own "check this number" notes (a joined digit on a phone turns $235,000 into $2,350,000). A good answer
// leads with the first of them instead of praising a typing slip.
function rfNumberChecks(state, path, rep) {
  if (path === 'flip') { const i = rfRunFlip(state, rep).inp; return validateInputs('flip', { ask: i.ask, arv: i.arv, rep: i.rep, loan: i.loan, hold: i.hold, carry: i.carry }).warnings; }
  if (path === 'hold') return validateInputs('ltr', { price: state.price, rentMo: state.rent }).warnings;
  if (path === 'brrrr') return [...validateInputs('brrr', { price: state.price, rent: state.rent }).warnings, ...plausibilityWarnings(rfRunBrrrr(state, rep).m)];
  return plausibilityWarnings(rfRunStr(state, rep).m);
}
export function rfAnswer(state, path, repLow, repHigh) {
  const H = rfJudge(state, path, repHigh), L = repLow === repHigh ? H : rfJudge(state, path, repLow);
  const checks = rfNumberChecks(state, path, repHigh).map((w) => w.label + ' ' + w.message);
  const doubt = H.cls === 'hot' && checks.length > 0;
  // A transfer never carries an insurance figure DealFit filled in, so the full analyzer waits for the investor's own (note 2).
  const insToCome = (path === 'hold' || path === 'brrrr') && rfAssumptions(state, path).some((a) => a.key === 'ins' && a.tag === 'defaulted');
  return {
    cls: H.cls, ...RF_ANSWER[H.cls], why: doubt ? 'Check this first: ' + checks[0] + ' ' + H.why : H.why, said: doubt ? checks[0] : (H.said || ''), checks,
    other: L.cls === H.cls ? '' : 'At your low repair estimate: ' + (L.cls === 'hot' ? 'looks like a good deal.' : L.cls === 'warm' ? 'could work.' : 'looks like a bad deal.'),
    basis: 'Quick answer (est.)' + (repLow === repHigh ? '' : ' at your high repair estimate, ' + usd(repHigh)) + '. It uses the assumptions listed below.' + (insToCome ? ' The full analyzer will ask for your insurance cost.' : ''),
  };
}

// ── The model the screen renders ──
export function rapidFireModel(state) {
  const path = rfPath(state);
  const assumptions = rfAssumptions(state, path);
  const shell = RF_RESULT_LABELS[path].map(([key, label]) => ({ key, label, value: null, note: '' }));
  const need = rfMissing(state, path);
  const lo0 = state.repLow == null ? state.repHigh : state.repLow;
  const hi0 = state.repHigh == null ? state.repLow : state.repHigh;
  const relevant = ['price', 'repLow', 'repHigh', ...(path === 'flip' || path === 'brrrr' ? ['arv'] : []), ...(path === 'hold' || path === 'brrrr' ? ['rent'] : []),
                    ...(path === 'str' ? [rfStrRevenueKey(state)] : [])];
  const invalidFields = relevant.filter((k) => (state.invalid || {})[k]);
  const errors = [...(invalidFields.length ? ['invalid'] : []), ...(lo0 != null && hi0 != null && lo0 > hi0 ? ['order'] : [])];
  const base = { path, assumptions, financed: !!state.financed[path], flags: [], warnings: [], invalidFields };
  if (need.length || errors.length) {
    const prompts = [...errors, ...need].map((k) => k === 'invalid'
      ? invalidFields.map((f) => RF_FIELD_LABELS[f]).join(', ') + ': ' + RF_PROMPTS.invalid
      : RF_PROMPTS[k]);
    return { ...base, ready: false, need, errors, prompts, results: shell, answer: null };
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
    const s = computeFlipStress({ ...H.inp, financed: H.financed, target: (state.market && state.market.flipTarget) || RF_FLIP_TARGET });   // RF-P1 F1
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
  } else if (path === 'str') {
    // 3.5.0: repairs are an engine input now (they only change the cash invested, never the cash flow); R is the HIGH-repair
    // run, so the cash-on-cash quoted is the conservative one the full analyzer shows after a transfer.
    const RL = rfRunStr(state, repLow), R = rfRunStr(state, repHigh);
    const m = R.m;
    at('cashflowYr').value = single(m.cashflow);
    at('cashflowYr').note = 'After platform fees, management, taxes + insurance, maintenance, utilities, HOA and the modeled debt · '
      + 'cash-on-cash ' + pct(m.coc) + (repHigh > 0 ? ' at your high repair figure' : '') + ', cap rate ' + pct(m.capRate);
    at('cash').value = pair(RL.m.downAmt, m.downAmt);
    at('cash').note = (R.financed ? 'Down payment' : 'Purchase price (all cash)') + ' + furnishing + repairs' + (R.financed ? ' + points' : '') + ' + closing costs';
    { const st = computeStrStress(R.inp);   // STR-07 (owner ruling 2026-12-21): the short-term stress test
      if (st.marginOfSafety === 'fails') warnings.push('Fails the stress check (' + STR_STRESS_TEXT + ').');
      else if (st.marginOfSafety === 'tight') warnings.push('Thin margin under stress (' + STR_STRESS_TEXT + ').'); }
    at('dscr').value = m.debt > 0 ? single(m.dscr) : null;
    at('dscr').note = m.debt > 0 ? 'Target ' + RF_DSCR_TARGET.toFixed(2) + ' — ' + RF_LABELS.dscrTarget : 'All-cash view: no debt to cover';
    flags.push(RF_LABELS.noCarry);
    if (R.rev.occFrom === 'revenue') flags.push('Gross monthly revenue is treated as booked revenue (occupancy already in it), so the full analyzer gets twelve months of it at 100% occupancy.');
    if (m.debt > 0 && m.dscr < 1.0) warnings.push('Revenue does not cover the modeled debt (DSCR below 1.00).');
    else if (m.debt > 0 && m.dscr < RF_DSCR_TARGET) warnings.push('Below the ' + RF_DSCR_TARGET.toFixed(2) + ' DSCR screening target.');
    if (m.cashflow < 0) warnings.push('Negative annual cash flow.');
    // Review L-1: each warning follows the threshold it names, by the analyzer's own rule — its Cash-on-Cash figure leaves green
    // below the target, and its Cap Rate turns red below 4.5% (rental.js cClass). Compared unrounded, as the analyzer does, so a
    // value that would round up to the threshold reads "just under". pct: the app's one percentage format (DF-FORMAT-NEG, review L-2).
    const under = (v, min) => (pct(v) === pct(min) ? 'just under ' : '') + pct(v);
    if (m.coc < RF_STR_TARGET) warnings.push('Cash-on-cash of ' + under(m.coc, RF_STR_TARGET) + ' is below the ' + RF_STR_TARGET + '% starting target the full analyzer uses.');
    if (m.capRate < RF_STR_CAP_MIN) warnings.push('Cap rate of ' + under(m.capRate, RF_STR_CAP_MIN) + ' is below ' + RF_STR_CAP_MIN + '%, thin margins by the full analyzer\u2019s measure.');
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
  const answer = rfAnswer(state, path, repLow, repHigh);
  for (const c of answer.checks) if (!warnings.includes(c)) warnings.push(c);
  return { ...base, ready: true, need: [], errors: [], prompts: [], results: res, warnings, flags, repLow, repHigh, answer };
}

// The full analyzer's fields for this path (carry-over). Repairs carry the HIGH estimate (conservative).
// Flip carries the illustrative loan and BRRRR the illustrative purchase loan (blank = the analyzer's
// all-cash view), so the full analyzer's financing matches the screen the investor just read. `assumed`
// marks a loan that came from Rapid Fire's DEFAULT loan percent: it is written, but it must read as a
// DealFit default, never as the investor's own entry. `type` is the analyzer (Clear & New Deal's name for
// it); `expenses` names its tax and insurance fields (only an amount ENTERED here is carried — rfExpenseCarry).
// A value of '' clears that field.
export function rfCarryOver(state) {
  const path = rfPath(state);
  const rep = state.repHigh == null ? state.repLow : state.repHigh;
  const lo = state.repLow == null ? state.repHigh : state.repLow;
  const o = state.overrides[path] || {};
  const has = (k) => Object.prototype.hasOwnProperty.call(o, k);
  const NEW = '';   // RF-02 (owner phone audit 2026-12-21): the note is one line; "Each transfer starts a new analysis…" was fine print
  if (path === 'flip') {
    const r = rfRunFlip(state, rep || 0);
    return { type: 'flip', page: 'flip', view: null,
             note: 'Carries your price, ARV, high repair estimate and the illustrative loan.' + NEW,
             fields: { 'f-ask': state.price, 'f-arv': state.arv, 'f-rep': rep, 'f-loan': r.loan > 0 ? r.loan : '' },
             assumed: { 'f-loan': r.loan > 0 && !has('loanPct') }, expenses: {}, assumptionFields: { 'f-carry': 'carry' }, pageNote: '' };
  }
  if (path === 'str') {
    // DF-RF-STR: the Short-Term analyzer (saved-deal type 'rental', page Rentals, sub-view Short-Term). Price, revenue and
    // occupancy are written; an occupancy that is Rapid Fire's DEFAULT (the market's or 65%) is written as a default, never
    // as the investor's own, so the analyzer's market preset may set the same figure. Gross monthly revenue goes in at 100%
    // occupancy (the investor's choice of entry, so it is theirs). All cash = 100% down, theirs. Taxes + insurance carry only
    // if entered (rfExpenseCarry); any other assumption only if entered (rfAssumptionCarry); a 0% manager turns the analyzer's
    // self-manage switch on, which is how it holds a 0% fee. Owner-paid utilities start at the form's own $0 in every new draft.
    const repTxt = rep > 0 ? (lo !== rep ? usd(lo) + '\u2013' + usd(rep) : usd(rep)) : '';
    const rev = rfStrRevenue(state), occEntered = has('occ') || rev.occFrom === 'revenue';
    const fields = { 'v-price': state.price, 'v-rent': rev.annual, 'v-occ': rev.occPct };
    if (!state.financed.str) fields['v-down'] = 100;
    const assumptionFields = { 'v-down': 'down', 'v-interest-rate': 'rate', 'v-mgmt': 'mgmt', 'v-pm': 'pm', 'v-maint': 'maint', 'v-util': 'util', 'v-hoa': 'hoa', 'v-furnish': 'furnish', 'v-points': 'points', 'v-cc': 'closing' };
    if (!state.financed.str) { delete assumptionFields['v-down']; delete assumptionFields['v-points']; }
    // RF-10 (owner phone audit 2026-12-21): the analyzer has a repairs box now, so the high repair estimate carries into it
    // (as Fix & Flip and BRRRR always carried it) and the "add them to your own cash plan" warnings are gone.
    void repTxt;
    fields['v-rehab'] = rep > 0 ? rep : '';
    return { type: 'rental', page: 'rental', view: 'str',
             note: 'Carries your price, revenue, occupancy' + (rep > 0 ? ' and high repair estimate' : '') + '.'
               + ' Taxes and insurance carry only if you entered them here.' + NEW,
             fields, assumed: { 'v-occ': !occEntered }, exactFields: { 'v-occ': true, 'v-down': true },
             expenses: { 'v-tax': 'tax' }, assumptionFields,
             toggles: has('pm') && o.pm === 0 ? { 'self-manage-toggle': true } : {},
             fresh: ['v-util'],
             pageNote: rep > 0 ? 'From Rapid Fire: your high repair estimate (' + usd(rep) + ') is in Repairs / make-ready below.' : '' };
  }
  if (path === 'hold') {
    return { type: 'ltr', page: 'rental', view: 'ltr',
             note: 'Carries your price, rent' + (rep > 0 ? ' and high repair estimate' : '') + '.'
               + ' Taxes and insurance carry only if you entered them here.' + NEW,
             fields: { 'l-price': state.price, 'l-rent': state.rent, 'l-rehab': rep > 0 ? rep : '' }, assumed: {},   // RF-10: repairs carry into the analyzer's new repairs box
             expenses: { 'l-tax': 'tax', 'l-ins': 'ins' }, assumptionFields: { 'l-vac': 'vac' },
             pageNote: rep > 0 ? 'From Rapid Fire: your high repair estimate (' + usd(rep) + ') is in Repairs / make-ready below.' : '' };
  }
  const r = rfRunBrrrr(state, rep || 0);
  // Review L2 / R-3 (accepted): the BRRRR analyzer runs only with a rehab amount above $0 (brrr.js, protected) — say so.
  const zero = !(rep > 0);
  return { type: 'brrr', page: 'rental', view: 'brrr',
           note: 'Carries your price, ARV, rent, high repair estimate and the illustrative purchase loan.' + (zero ? ' The BRRRR analyzer needs a rehab amount above $0 to run.' : '')
             + ' Taxes and insurance carry only if you entered them here.' + NEW,
           fields: { 'b-price': state.price, 'b-rehab': rep, 'b-arv': state.arv, 'b-rent': state.rent, 'b-acqloan': r.inp.acqLoan > 0 ? r.inp.acqLoan : '' },
           assumed: { 'b-acqloan': r.inp.acqLoan > 0 && !has('acqPct') },
           expenses: { 'b-tax': 'tax', 'b-ins': 'ins' }, assumptionFields: {},
           pageNote: zero ? 'From Rapid Fire: your repairs are $0. This analyzer needs a rehab amount above $0 to run, so enter the rehab you expect.' : '' };
}
const usd = (n) => { const r = Math.round(Math.abs(n)); return (n < 0 && r !== 0 ? '\u2212$' : '$') + r.toLocaleString('en-US'); };   // DF-FORMAT-NEG

// Tax and insurance on a transfer (Dan's final simplification, 2026-11-29). Every transfer starts a NEW
// analyzer draft, so nothing from a previous deal is there to keep or clear. Only an amount the investor
// ENTERED in Rapid Fire is carried (it is their own figure); Rapid Fire's estimates never are — the analyzer
// applies its own market estimate or shows Pending until an actual figure is entered.
export function rfExpenseCarry(state, path = rfPath(state)) {
  const c = rfCarryOver(state), o = state.overrides[path] || {}, out = {};
  for (const [id, key] of Object.entries(c.expenses)) if (Object.prototype.hasOwnProperty.call(o, key)) out[id] = o[key];
  return out;
}
// RF-P2 (Dan, 2026-12-01; D1 narrow): an ENTERED Flip holding cost goes to f-carry and an ENTERED Hold vacancy
// to l-vac, as the investor's own figure. Nothing else carries, and a default is never written: the analyzer's
// own market preset produces the same starting figure. `exact` = write the number as entered (a percent such
// as 5.5 is never rounded); a dollar figure is written the way every other carried amount is.
export function rfAssumptionCarry(state, path = rfPath(state)) {
  const c = rfCarryOver(state), o = state.overrides[path] || {}, out = {};
  for (const [id, key] of Object.entries(c.assumptionFields || {})) {
    if (!Object.prototype.hasOwnProperty.call(o, key)) continue;
    const a = (RF_ASSUMPTIONS[path] || []).find((x) => x.key === key);
    out[id] = { value: o[key], exact: !!a && a.unit === '%' };
  }
  return out;
}
// DF-RF-STR: the nightly-rate hint — the market's range the Short-Term analyzer holds (a hint, never a value: a missing
// rate is a prompt). null = no market selected, or no range.
export function rfStrHint(state) {
  const mk = state.market;
  if (!mk || !mk.strAdr) return null;
  return 'Market range: ' + usd(mk.strAdr[0]) + '\u2013' + usd(mk.strAdr[1]) + ' a night (est.) \u00b7 ' + mk.label + (mk.strCity ? '' : ' (regional figure)');
}
// Display colour for a result: red only when the WHOLE range is below zero, never for "capital left"
// (below zero there is a good outcome: cash back), never for DSCR.
export function rfValueClass(key, v) {
  if (!v || key === 'dscr' || key === 'left') return '';
  return v.high < 0 ? 'rf-neg' : '';
}
