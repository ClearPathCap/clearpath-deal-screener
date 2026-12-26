// guideTerms.js — the one dictionary behind Guide mode's tappable terms (owner direction 2026-12-13, "Guide mode
// redesign": assist without overwhelming). Pure: no DOM, no storage. guideTips.js renders it. The Field Guide tab is static
// HTML with its own copy of the key formulas (r1 I3): change both together; tests/wave1213 R01–R07 pin the Guide against the engines.
//
// Each entry: term (what is shown), title, def (what it is), calc (how DealFit works it out — per analyzer where it
// differs), why (why it matters), ex(ctx, scope) → an example with the CURRENT deal's figures, or null when DealFit has no
// reliable figure for it. Examples read only the analyzer's last result (numbers DealFit already computed); they never
// read a half-typed field and never change anything. Every figure is an estimate (est.); lender limits vary by lender.

const money = (n) => { const r = Math.round(Math.abs(n)); return (n < 0 && r !== 0 ? '\u2212$' : '$') + r.toLocaleString('en-US'); };   // DF-FORMAT-NEG: one rounding rule
const pct1 = (n) => { const r = Math.round(n * 10) / 10; return (r < 0 ? '\u2212' + (-r).toFixed(1) : r.toFixed(1)) + '%'; };   // review r1 L2: same minus sign as pct
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const has = (...v) => v.every(x => num(x) !== null);
const res = (ctx, scope) => (ctx && ctx[scope]) || null;

export const GUIDE_TERMS = Object.freeze({
  arv: {
    term: 'ARV', title: 'ARV — after-repair value',
    def: 'What the property should sell (or appraise) for once the work is done, judged from recent comparable sales.',
    calc: 'You enter it; DealFit does not estimate it. The Field Guide shows a simple way to estimate it from comparable sold homes.',
    why: 'Most flip and BRRRR figures start from it: the profit, the 70% rule price, the loan-to-value and the refinance loan.',
    ex: (c, s) => { const r = res(c, s === 'brrr' ? 'brrr' : 'flip'); return r && has(r.arv) ? 'This deal uses an ARV of ' + money(r.arv) + '.' : null; },
  },
  mao: {
    term: 'MAO', title: 'MAO — the 70% rule price',
    def: 'Maximum allowable offer: a quick screening ceiling for a flip.',
    calc: 'ARV × 70% − repairs (75% when you do the work yourself).',
    why: 'A conservative rule of thumb many investors use. DealFit shows it as a cross-check: a price above it leaves less cushion. Your walk-away price is the price that still meets your profit target.',
    ex: (c) => { const r = res(c, 'flip'); if (!r || !has(r.arv, r.rep)) return null; const f = r.self ? 0.75 : 0.70;
      return money(r.arv) + ' × ' + Math.round(f * 100) + '% − ' + money(r.rep) + ' repairs = ' + money(r.arv * f - r.rep) + '.'; },
  },
  ltv: {
    term: 'LTV', title: 'LTV — loan-to-value',
    def: 'The loan as a share of the property’s value.',
    calc: { flip: 'Fix & Flip: loan ÷ ARV. With no loan, DealFit shows price ÷ ARV instead — an all-cash reference, not a true LTV.',
            ltr: 'Long-Term: loan ÷ purchase price (100% minus your down payment).',
            brrr: 'BRRRR: the refinance loan ÷ ARV.', default: 'Loan ÷ the property’s value (ARV for a flip or a refinance, the price for a purchase loan).' },
    why: 'Lower means less leverage and more cushion. DealFit’s color bands are its own reference points; each lender sets its own limits.',
    ex: (c, s) => { if (s === 'ltr') { const r = res(c, 'ltr'); return r && has(r.loan, r.price) && r.price > 0 ? money(r.loan) + ' ÷ ' + money(r.price) + ' = ' + pct1(r.loan / r.price * 100) + '.' : null; }
      if (s === 'brrr') { const r = res(c, 'brrr'); return r && has(r.refiLoan, r.arv) && r.arv > 0 ? money(r.refiLoan) + ' ÷ ' + money(r.arv) + ' = ' + pct1(r.refiLoan / r.arv * 100) + '.' : null; }
      const r = res(c, 'flip'); return r && r.financed && has(r.loan, r.arv) && r.arv > 0 ? money(r.loan) + ' ÷ ' + money(r.arv) + ' = ' + pct1(r.loan / r.arv * 100) + '.' : null; },
  },
  ltc: {
    term: 'LTC', title: 'LTC — loan-to-cost',
    def: 'How much of the project cost the loan covers.',
    calc: 'Loan ÷ (purchase price + repairs).',
    why: 'Over 100% means the loan is larger than the cost, which is not a realistic loan. Each lender sets its own limit.',
    ex: (c) => { const r = res(c, 'flip'); return r && r.financed && has(r.loan, r.ask, r.rep) && r.ask + r.rep > 0 ? money(r.loan) + ' ÷ (' + money(r.ask) + ' + ' + money(r.rep) + ') = ' + pct1(r.loan / (r.ask + r.rep) * 100) + '.' : null; },
  },
  roi: {
    term: 'ROI', title: 'ROI — return on cash',
    def: 'Profit ÷ the cash you put in.',
    calc: 'Cash in = the part of the purchase and repairs not financed, plus buying costs, holding costs, loan interest and points. All cash: the whole cost.',
    why: 'With a loan, less of your own cash is in, so the same profit shows a higher return. That reflects borrowed money, not a better deal.',
    ex: (c) => { const r = res(c, 'flip'); return r && has(r.profit, r.cashIn) && r.cashIn > 0 ? money(r.profit) + ' ÷ ' + money(r.cashIn) + ' cash in = ' + pct1(r.profit / r.cashIn * 100) + '.' : null; },
  },
  dscr: {
    term: 'DSCR', title: 'DSCR — debt service coverage ratio',
    def: 'How many times the property’s net operating income covers its yearly loan payments.',
    calc: 'NOI ÷ a year of principal and interest payments. All cash: no loan, so no DSCR.',
    why: 'Rental (DSCR) lenders size loans to it. 1.00 means the income just covers the payment; DealFit’s rental target starts at 1.25. Each lender sets its own minimum, and may calculate it differently (many compare the rent with the full payment, including taxes and insurance), so a lender’s figure can differ from DealFit’s.',
    ex: (c, s) => { const r = res(c, s === 'brrr' ? 'brrr' : s === 'str' ? 'rental' : 'ltr'); if (!r) return null;
      const noi = num(r.NOI ?? r.noi), debt = num(r.debtYr ?? r.refiDebtYr ?? r.debt);
      return noi !== null && debt !== null && debt > 0 ? money(noi) + ' NOI ÷ ' + money(debt) + ' payments = ' + (noi / debt).toFixed(2) + '.' : null; },
  },
  noi: {
    term: 'NOI', title: 'NOI — net operating income',
    def: 'A year of rental income after operating expenses, before any loan payment.',
    calc: { str: 'Short-Term: booked revenue (revenue at 100% occupancy × occupancy) minus platform and management fees, taxes and insurance, maintenance, utilities and HOA.',
            default: 'Long-Term and BRRRR: rent × (1 − vacancy), minus management, maintenance, taxes, insurance, HOA and owner-paid utilities. The CapEx reserve sits below NOI (the lender convention).' },
    why: 'It drives the cap rate and DSCR, and it is what a rental lender looks at first.',
    ex: (c, s) => { const r = res(c, s === 'brrr' ? 'brrr' : s === 'str' ? 'rental' : 'ltr'); const n = r && num(r.NOI ?? r.noi); return n !== null ? 'This deal’s NOI: ' + money(n) + ' a year (est.).' : null; },
  },
  capex: {
    term: 'CapEx', title: 'CapEx — capital expenditure reserve',
    def: 'Money set aside for big replacements: roof, HVAC, water heater, appliances.',
    calc: 'A percent of yearly rent. DealFit takes it out of cash flow, not out of NOI.',
    why: 'Skipping it makes cash flow look better than it will be when something needs replacing.',
    ex: (c, s) => { const r = res(c, s === 'brrr' ? 'brrr' : 'ltr'); return r && has(r.capexRes) ? 'This deal reserves ' + money(r.capexRes) + ' a year (est.).' : null; },
  },
  coc: {
    term: 'Cash-on-cash', title: 'Cash-on-cash return',
    def: 'A year of cash flow ÷ the cash you put in.',
    calc: { ltr: 'Long-Term: cash flow ÷ (down payment + points + closing costs).', str: 'Short-Term: cash flow ÷ (down payment + furnishing).',
            brrr: 'BRRRR: cash flow ÷ the capital still in the deal after the refinance. Not applicable once all your cash is back out.', default: 'Cash flow ÷ the cash you put in (what counts differs by analyzer).' },
    why: 'It compares what your own cash earns with other places you could put it.',
    ex: (c, s) => { if (s === 'ltr') { const r = res(c, 'ltr'); return r && has(r.cashFlowYr, r.cashToClose) && r.cashToClose > 0 ? money(r.cashFlowYr) + ' ÷ ' + money(r.cashToClose) + ' = ' + pct1(r.cashFlowYr / r.cashToClose * 100) + '.' : null; }
      if (s === 'str') { const r = res(c, 'rental'); return r && has(r.cashflow, r.downAmt) && r.downAmt > 0 ? money(r.cashflow) + ' ÷ ' + money(r.downAmt) + ' = ' + pct1(r.cashflow / r.downAmt * 100) + '.' : null; }
      if (s === 'brrr') { const r = res(c, 'brrr'); return r && has(r.cashFlowYr, r.capitalLeft) && r.capitalLeft > 0 ? money(r.cashFlowYr) + ' ÷ ' + money(r.capitalLeft) + ' left in = ' + pct1(r.cashFlowYr / r.capitalLeft * 100) + '.' : null; }
      return null; },
  },
  caprate: {
    term: 'Cap rate', title: 'Cap rate — capitalization rate',
    def: 'The return as if you paid all cash.',
    calc: { brrr: 'BRRRR: NOI ÷ your all-in cost.', default: 'NOI ÷ purchase price.' },
    why: 'It compares properties whatever the financing. Higher usually means more income for the price — and sometimes more risk.',
    ex: (c, s) => { const r = res(c, s === 'brrr' ? 'brrr' : s === 'str' ? 'rental' : 'ltr'); if (!r) return null; const n = num(r.NOI ?? r.noi), base = s === 'brrr' ? num(r.allInCost) : num(r.price);
      return n !== null && base !== null && base > 0 ? money(n) + ' ÷ ' + money(base) + ' = ' + pct1(n / base * 100) + '.' : null; },
  },
  amortization: {
    term: 'Amortization', title: 'Amortization',
    def: 'Paying a loan off over time with equal monthly payments of principal and interest.',
    calc: 'DealFit’s rental loans are fully amortizing over the years you enter (30 by default; Short-Term uses 30). Fix & Flip and BRRRR purchase loans are modeled interest-only while you hold.',
    why: 'A longer amortization lowers the payment, which raises cash flow and DSCR.',
    ex: () => null,
  },
  points: {
    term: 'Points', title: 'Points',
    def: 'The loan’s upfront fee, as a percent of the loan: 1 point = 1%.',
    calc: 'Points × the loan amount, paid at closing. DealFit counts it as a financing cost.',
    why: 'Short-term loans often carry points; on a big loan a point or two is real money.',
    ex: (c, s) => { if (s === 'flip' || s === 'rapid') { const r = res(c, 'flip'); return r && r.financed && has(r.loan, r.points) ? Math.round(r.points * 1000) / 10 + (Math.round(r.points * 1000) / 10 === 1 ? ' point × ' : ' points × ') + money(r.loan) + ' = ' + money(r.loan * r.points) + '.' : null; }
      if (s === 'ltr') { const r = res(c, 'ltr'); return r && has(r.loan, r.points) && r.loan > 0 ? r.points + (+r.points === 1 ? ' point × ' : ' points × ') + money(r.loan) + ' = ' + money(r.loan * r.points / 100) + '.' : null; }
      return null; },
  },
  vacancy: {
    term: 'Vacancy', title: 'Vacancy',
    def: 'The share of the year a long-term rental earns no rent, between tenants.',
    calc: 'Collected rent = rent × (1 − vacancy). DealFit starts from your market’s figure or its default — edit it for your property.',
    why: 'A few weeks empty each year is normal; ignoring it overstates income.',
    ex: (c, s) => { const r = res(c, s === 'brrr' ? 'brrr' : 'ltr'); return r && has(r.vac, r.rent) ? r.vac + '% of ' + money(r.rent * 12) + ' a year = ' + money(r.rent * 12 * r.vac / 100) + ' not collected (est.).' : null; },
  },
  occupancy: {
    term: 'Occupancy', title: 'Occupancy (Short-Term)',
    def: 'The share of nights booked over a year.',
    calc: 'Booked revenue = revenue at 100% occupancy × occupancy. Enter revenue as the full-potential (100%) figure.',
    why: 'A revenue estimate that already includes occupancy (many AirDNA / Rabbu figures do) must be entered with occupancy at 100%, or it would be counted twice.',
    ex: (c) => { const r = res(c, 'rental'); return r && has(r.rent, r.occ) ? money(r.rent) + ' × ' + r.occ + '% = ' + money(r.rent * r.occ / 100) + ' booked (est.).' : null; },
  },
  seasoning: {
    term: 'Seasoning', title: 'Seasoning (BRRRR)',
    def: 'How long you own the property before a lender will refinance on its new, after-repair value.',
    calc: 'DealFit assumes the refinance happens once both your rehab period and these months (6 by default) are over. For any months in between it counts the rent, after vacancy, operating costs and the reserve, against the purchase-loan interest, and assumes renting starts when the rehab is done. Rent left over is shown as its own figure; interest the rent does not cover is added to your cash invested. It warns below 6. Lenders’ rules differ.',
    why: 'Refinance too early and a lender may lend on what you paid, not on the ARV — leaving more of your cash in the deal.',
    ex: (c) => { const r = res(c, 'brrr'); return r && has(r.season) ? 'This deal assumes ' + r.season + ' months.' : null; },
  },
  contingency: {
    term: 'Contingency', title: 'Contingency',
    def: 'A cushion added to the repair budget for surprises found once the work starts.',
    calc: 'BRRRR: repairs × (1 + contingency), 15% by default. Fix & Flip has no separate contingency; its stress test adds 10% to repairs.',
    why: 'Older houses rarely come in on budget.',
    ex: (c) => { const r = res(c, 'brrr'); return r && has(r.rehab, r.contingency, r.rehabTotal) ? money(r.rehab) + ' + ' + r.contingency + '% = ' + money(r.rehabTotal) + '.' : null; },
  },
  mos: {
    term: 'Margin of safety', title: 'Margin of safety',
    def: 'How much room the deal has if things go wrong, judged from the stress test.',
    calc: { flip: 'Fix & Flip: Strong when the stressed profit is still at least half your target, Tight when it stays positive below that, Fails when the stress test loses money.',
            ltr: 'Long-Term: under the stress test the deal survives when DSCR stays at 1.00 or more (1–4 units: and monthly cash flow stays at $0 or more); Strong when the stressed DSCR is 1.15 or more (1.20 for 5–8 units), Tight below that, Fails when it does not survive.',
            brrr: 'BRRRR: under the stress test the deal survives when DSCR stays at 1.00 or more and no more than 50% of your cash is left in after the refinance; Strong when the stressed DSCR is 1.15 or more (1.20 for 5–8 units) and no more than 25% is left in, Tight otherwise.',
            default: 'Each analyzer grades its own stress test: Strong, Tight or Fails.' },
    why: 'A deal that only works when everything goes right is a risky deal.',
    ex: (c, s) => { if (s !== 'flip') return null; const r = res(c, 'flip'); return r && has(r.stressedProfit, r.target) ? 'Stressed profit ' + money(r.stressedProfit) + ' against your ' + money(r.target) + ' target.' : null; },
  },
  stress: {
    term: 'Stress test', title: 'Stress test',
    def: 'The same analysis re-run with fixed downside haircuts.',
    calc: { flip: 'Fix & Flip: sale price 5% lower, repairs 10% higher, one more month of holding.',
            ltr: 'Long-Term: rent 5% lower, vacancy 3 points higher (5–8 units: 5 points or one full unit), rate 0.5 point higher.',
            brrr: 'BRRRR: ARV 5% lower and rent 5% lower (5–8 units: vacancy also 5 points higher, or one full unit).', default: 'Each analyzer applies fixed haircuts — see “How the risk evaluation works” in the Field Guide.' },
    why: 'If the deal survives one or two surprises, it is less likely to be wiped out by them.',
    ex: (c, s) => { if (s !== 'flip') return null; const r = res(c, 'flip'); return r && has(r.stressedProfit) ? 'This deal’s stressed profit: ' + money(r.stressedProfit) + ' (est.).' : null; },
  },
  holding: {
    term: 'Holding cost', title: 'Holding costs',
    def: 'What it costs each month to own the property until it sells: taxes, insurance, utilities and upkeep.',
    calc: 'Monthly holding cost × months held. Loan interest is counted separately under financing.',
    why: 'Every extra month eats into the profit, which is why the stress test adds one.',
    ex: (c) => { const r = res(c, 'flip'); return r && has(r.carry, r.hold) ? money(r.carry) + ' × ' + r.hold + ' months = ' + money(r.carry * r.hold) + '.' : null; },
  },
  refi: {
    term: 'Cash-out refinance', title: 'Cash-out refinance (BRRRR)',
    def: 'Replacing the purchase loan with a long-term rental loan sized on the ARV, taking cash back out.',
    calc: 'Refinance loan = ARV × refinance LTV (75% by default). Cash out = refinance loan − purchase-loan payoff − refinance costs. Below zero, it is cash you bring to the refinance.',
    why: 'It decides how much of your money comes back to use on the next deal.',
    ex: (c) => { const r = res(c, 'brrr'); return r && has(r.refiLoan, r.cashOut) ? 'Refinance loan ' + money(r.refiLoan) + (r.cashOut <= -0.5 ? '; cash needed at the refinance ' + money(-r.cashOut) : '; cash out ' + money(r.cashOut)) + ' (est.).' : null; },
  },
  // Result tiles (DF-UX UX-11 wording, kept): shown as tappable labels in Guide mode.
  profit: { term: 'Projected profit', title: 'Projected profit',
    def: 'The estimated profit: the sale price (ARV) minus selling costs, purchase, repairs, buying costs, holding costs, loan interest and points.', calc: '', why: 'An estimate (est.), not a promise.',
    ex: (c) => { const r = res(c, 'flip'); return r && has(r.profit) ? 'This deal: ' + money(r.profit) + ' (est.).' : null; } },
  target: { term: 'Your target', title: 'Your minimum profit target',
    def: 'The least profit you will accept on this deal. You set it.', calc: 'DealFit compares it with the projected profit (“met” or “short”) and uses it for the price that still meets it.',
    why: 'That price is your walk-away price.', ex: () => null },
  maxprice: { term: 'Max price for your target', title: 'Max price for your target',
    def: 'The highest purchase price that still leaves your minimum profit, with every other number as entered.', calc: '', why: 'Pay more than this and the deal no longer meets your target.', ex: () => null },
  pricearv: { term: 'Price / ARV', title: 'Price ÷ ARV',
    def: 'The purchase price as a share of the after-repair value.', calc: 'Purchase price ÷ ARV.', why: 'Lower leaves more room for costs and profit. Shown when no loan is entered.', ex: () => null },
  rtc: { term: 'Return on total cost', title: 'Return on total cost',
    def: 'Profit ÷ the whole project cost (purchase, repairs, buying, holding and financing costs, before selling costs).', calc: '', why: 'It compares deals whatever the financing.', ex: () => null },
  breakeven: { term: 'Break-even resale', title: 'Break-even resale',
    def: 'The sale price at which the profit is $0 after selling costs.', calc: '', why: 'The further the ARV sits above it, the more cushion you have.', ex: () => null },
});

// How a term is found in on-screen text. Acronyms match case-sensitively as whole words; phrases ignore case. Ordered so a
// longer phrase wins over a shorter one ("Stress-tested profit" before "profit"). Only the FIRST match per element is
// marked, so a label never turns into a row of links.
export const TERM_MATCHERS = Object.freeze([
  ['maxprice', /\bMax price for your target\b/i], ['rtc', /\bReturn on total cost\b/i], ['breakeven', /\bBreak-even resale\b/i],
  ['stress', /\bStress[- ]test(?:ed)?\b/i], ['mos', /\bMargin of safety\b/i], ['refi', /\bcash-out refinance\b|\bRefinance\b/i],
  ['roi', /\bCash[- ]on[- ]Cash ROI\b/i],   // r2 N1: Fix & Flip's "Cash-on-Cash ROI" tile is ROI (profit ÷ cash in); listed first so it wins the tie
  ['coc', /\bCash[- ]on[- ]cash\b|\bCoC\b/i], ['caprate', /\bCap rate\b/i], ['mao', /\bMAO\b|\b7[05]% rule price\b/], ['arv', /\bARV\b/],
  ['ltv', /\bLTV\b|\bLoan \/ ARV\b/], ['ltc', /\bLTC\b/], ['roi', /\bROI\b|\bReturn on cash\b/], ['dscr', /\bDSCR\b/], ['noi', /\bNOI\b|\bNet operating income\b/i],
  ['capex', /\bCapEx\b/], ['amortization', /\bAmortization\b/i], ['points', /\bPoints\b/i], ['vacancy', /\bVacancy\b/i],
  ['occupancy', /\bOccupancy\b/i], ['seasoning', /\bSeasoning\b/i], ['contingency', /\bContingency\b/i],
  ['holding', /\bHolding costs?\b|\bCarrying cost\b/i], ['profit', /^(?:Projected|Net) profit\b/i], ['target', /^Your target\b/i],
  ['pricearv', /\bPrice ?\/ ?ARV\b/],
]);

// The first term in a piece of text: { key, index, length } or null.
export function findTerm(text) {
  const t = String(text || '');
  let best = null;
  for (const [key, re] of TERM_MATCHERS) {
    const m = re.exec(t);
    if (m && (!best || m.index < best.index)) best = { key, index: m.index, length: m[0].length };
  }
  return best;
}

// The explanation for a term in an analyzer scope ('flip' | 'ltr' | 'brrr' | 'str' | 'rapid' | ''):
// { title, def, calc, why, example } — example is null when there is no reliable current figure.
export function explainTerm(key, ctx, scope) {
  const e = GUIDE_TERMS[key];
  if (!e) return null;
  const calc = typeof e.calc === 'string' ? e.calc : (e.calc[scope] || e.calc.default || '');
  // An example uses ONLY the last result of the analyzer the term sits in (Rapid Fire, the pipeline and the Guide tab show
  // other deals' figures, so they get none): never another analyzer's or another deal's numbers.
  const own = { flip: 'flip', ltr: 'ltr', brrr: 'brrr', str: 'rental' }[scope];
  const mine = own && ctx && ctx[own] ? { [own]: ctx[own] } : {};
  let example = null;
  try { example = own && e.ex ? e.ex(mine, scope) : null; } catch { example = null; }
  return { key, title: e.title, def: e.def, calc, why: e.why, example: typeof example === 'string' && example ? example : null };
}
