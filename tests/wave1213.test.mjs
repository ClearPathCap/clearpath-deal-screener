// DealFit consolidated overnight wave (Aaron 2026-12-13, "DEALFIT — CONSOLIDATED OVERNIGHT IMPROVEMENT WAVE").
// Run: node --import ./tests/_hooks/register-stubs.mjs tests/wave1213.test.mjs
// Each section names the scope item it pins. Behaviour is exercised by running the shipped source (sliced between named
// markers and evaluated with stand-ins), never by reading results back from the code under test.
import { readFileSync } from 'node:fs';
import { ALL_MARKETS } from '../docs/src/js/markets.js';
let pass = 0, fail = 0;
const ok = (c, name) => { if (c) pass++; else { fail++; console.log('FAIL', name); } };
const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const main = src('docs/src/js/main.js');
const slice = (t, from, to) => { const a = t.indexOf(from), b = t.indexOf(to, a + 1); if (a < 0 || b < 0) throw new Error('marker not found: ' + from + ' … ' + to); return t.slice(a, b); };
const label = (id) => { const m = ALL_MARKETS.find(x => x.id === id); if (!m) return id; const n = String(m.name).replace(/\s*⚠.*$/, '').trim(); return n.replace(/\s+([A-Z]{2})$/, ', $1'); };

// ── §5 Market regions: one truth (owner observation — Charlotte shown as a selected region yet "outside the plan") ─────────
{
  const helpers = slice(main, 'function planHasMarket(id) {', 'var _dmSyncQueued');
  const make = (tier, slots) => new Function('getActiveTier', 'getUnlockedSlotCount', 'getMarketForSlot', 'getMarketLabel',
    helpers + '\nreturn { planHasMarket, dealMarketSentences, withSavedMarket };')(
    () => tier, () => (tier === 'pro' ? 6 : tier === 'investor' ? 4 : 2), (i) => slots[i] || '', label);
  const st = make('starter', ['columbia-sc', 'charlotte-nc']);
  ok(st.planHasMarket('charlotte-nc') && st.planHasMarket('columbia-sc') && !st.planHasMarket('boise-id'), 'M01 a market in an unlocked slot is the plan\'s');
  const down = make('starter', ['columbia-sc', '', 'charlotte-nc']);
  ok(!down.planHasMarket('charlotte-nc'), 'M02 a slot held beyond the plan\'s count (after a downgrade) does not unlock its market');
  ok(make('pro', []).planHasMarket('boise-id') && !make('pro', []).planHasMarket(''), 'M03 Pro: every market; no id: none');
  const dmC = (o) => Object.assign({ id: 'charlotte-nc', name: 'Charlotte NC', region: 'Southeast' }, o);
  const metro = { id: 'charlotte-nc', name: 'Charlotte NC', how: 'metro' };
  // the observed contradiction: a live regional result after Charlotte joins the regions
  let r = st.dealMarketSentences({ dm: dmC({ regionalOnly: true, auto: true }), s: metro, city: 'Rock Hill', st: 'SC', slotId: 'charlotte-nc', reviewing: false, live: true });
  ok(!/is not one of your plan/.test(r.text) && /The results on screen use Southeast regional figures\. Charlotte, NC is one of your plan’s market regions now\./.test(r.text) && r.offer === 'charlotte-nc',
     'M04 live result + market now in the plan: no "outside the plan" claim; says what the results used and offers the switch');
  r = make('starter', ['columbia-sc']).dealMarketSentences({ dm: dmC({ regionalOnly: true, auto: true }), s: metro, city: 'Rock Hill', st: 'SC', slotId: 'columbia-sc', reviewing: false, live: false });
  ok(/Charlotte, NC is not one of your plan’s market regions, so this deal uses Southeast regional figures — never another market’s\./.test(r.text) && r.offer === null, 'M05 market truly outside the plan: regional figures, said plainly');
  r = st.dealMarketSentences({ dm: dmC({ regionalOnly: true, saved: { regionalOnly: true } }), s: metro, city: 'Rock Hill', st: 'SC', slotId: 'charlotte-nc', reviewing: true, live: true });
  ok(/^This saved deal was analyzed with Southeast regional figures \(Charlotte, NC was not one of your plan’s market regions when it was saved\)\. Charlotte, NC is one of your regions now/.test(r.text) && r.offer === null && !/Nearest supported/.test(r.text),
     'M06 a reviewed saved deal states what it was saved with (no switch offered during a review)');
  r = make('starter', ['columbia-sc']).dealMarketSentences({ dm: dmC({ regionalOnly: false, saved: { regionalOnly: false } }), s: metro, city: 'Rock Hill', st: 'SC', slotId: 'columbia-sc', reviewing: true, live: true });
  ok(/^This saved deal was analyzed with Charlotte, NC benchmarks\./.test(r.text), 'M07 a saved deal on its market\'s benchmarks says so, whatever the plan holds today');
  r = make('starter', ['columbia-sc']).dealMarketSentences({ dm: dmC({ regionalOnly: false }), s: metro, city: 'Rock Hill', st: 'SC', slotId: 'columbia-sc', reviewing: false, live: true });
  ok(/The results on screen use Charlotte, NC benchmarks, which are no longer in your plan’s market regions; analyzing again uses Southeast regional figures\./.test(r.text), 'M08 live result after the market left the plan: figures stand, the next analysis is said');
  const ch = make('starter', ['charlotte-nc']);
  r = ch.dealMarketSentences({ dm: null, s: null, city: 'Asheville', st: 'NC', slotId: 'charlotte-nc', reviewing: false, live: false });
  ok(/DealFit has no market for Asheville, NC, so this deal uses your selected region, Charlotte, NC/.test(r.text), 'M09 no market for the city: the fallback to the selected region is said, never silent (same state)');
  r = ch.dealMarketSentences({ dm: null, s: null, city: 'City of Charlotte', st: 'NC', slotId: 'charlotte-nc', reviewing: false, live: false });
  ok(!/no market for/.test(r.text), 'M10 the selected region\'s own city is not a fallback');
  r = ch.dealMarketSentences({ dm: null, s: null, city: 'Boise', st: 'ID', slotId: '', reviewing: false, live: false });
  ok(/No market region is selected, so this deal uses DealFit’s default benchmarks\./.test(r.text), 'M11 no region at all: the defaults are named');
  r = make('starter', ['columbia-sc']).dealMarketSentences({ dm: dmC({ regionalOnly: true }), s: null, city: '', st: '', slotId: 'columbia-sc', reviewing: false, live: false, defaultsWord: 'DealFit’s defaults', figures: 'figures' });
  ok(/so this deal uses DealFit’s defaults — never another market’s/.test(r.text), 'M12 Short-Term: a market outside the plan uses DealFit\'s defaults');
  ok(/Property tax follows the property’s own location, whatever market you choose\.$/.test(r.text), 'M13 tax always follows the property');
  ok(st.withSavedMarket({ id: 'x' }, { regionalOnly: true }).saved.regionalOnly === true && st.withSavedMarket(null, { regionalOnly: true }) === null, 'M14 the record\'s own provenance rides on the restored plan');
  ok(!/isMarketUnlocked/.test(main.replace(/\/\/[^\n]*/g, '')), 'M15 main.js no longer reads isMarketUnlocked (it counted held slots beyond the plan)');
  ok((main.match(/withSavedMarket\(dealMarketPlan\(\{ id: dmk\.id, unlocked: !dmk\.regionalOnly && planHasMarket\(dmk\.id\) \}\), dmk\)/g) || []).length === 2, 'M16 Fix & Flip and rental reviews restore the plan from the plan as it is now, plus the record\'s provenance');
  ok(/container\.innerHTML = html\.join\(''\);\n  if \(typeof syncDealMarketsToPlan === 'function'\) syncDealMarketsToPlan\(\);/.test(main), 'M17 every slot render (slot change, tier, sign-in) re-syncs the deal markets');
  const sync = slice(main, 'function syncDealMarketsToPlan() {', '\n// ');
  ok(/staleSignature\.flip == null && stale\(dm\)\) applyDealMarket/.test(sync) && /staleSignature\[t\] == null && stale\(dm\)\) setRentalDealMarket/.test(sync) && /!reviewing &&/.test(sync),
     'M18 re-applied only while no result is on screen and no saved deal is under review (no silent change under a result or a waiting save)');
}
// ── §5 Saved-deal names follow the property (owner: names differed from the selections on screen) ─────────────────────────
{
  const fn = slice(main, 'export function maybeDefaultDealName(', '\nfunction analyzeFlipValidated').replace(/^export /, '');
  const run = (vals, { dm = null, active = 'columbia-sc' } = {}) => {
    const els = Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, { value: v, dataset: {} }]));
    els['flip-deal-name'] = els['flip-deal-name'] || { value: '', dataset: {} };
    const doc = { getElementById: (id) => els[id] || null };
    new Function('document', 'getFlipDealMarket', 'rentalDM', 'getActiveMarketId', 'getMarketLabel', 'slotDisplayName', fn + '\nmaybeDefaultDealName("flip-deal-name", "f-addr");')(
      doc, () => dm, () => ({}), () => active, label, (s) => s.replace(/\s+[A-Z]{2}$/, ''));
    return els['flip-deal-name'].value;
  };
  ok(run({ 'f-addr': '121 N Jones Ave', 'f-city': 'Rock Hill', 'f-state': 'SC' }) === '121 N Jones Ave — Rock Hill SC', 'N01 the City / State fields name the deal (was "— Columbia", the selected region)');
  ok(run({ 'f-addr': '121 N Jones Ave, Rock Hill SC 29730', 'f-city': '', 'f-state': '' }) === '121 N Jones Ave — Rock Hill SC', 'N02 else the address\'s own city');
  ok(run({ 'f-addr': '121 N Jones Ave', 'f-city': '', 'f-state': '' }, { dm: { id: 'charlotte-nc' } }) === '121 N Jones Ave — Charlotte', 'N03 else the market chosen for this deal');
  ok(run({ 'f-addr': '121 N Jones Ave', 'f-city': '', 'f-state': '' }) === '121 N Jones Ave — Columbia', 'N04 the selected region only when nothing says where the property is');
}
// ── §5 Saved-deal benchmark label (pipeline) ─────────────────────────────────────────────────────────────────────────────
{
  const pl = src('docs/src/js/pipeline.js');
  const fn = slice(pl, 'export function savedBenchmarkLabel(deal) {', '\nfunction detailSection').replace(/^export /, '');
  const lab = new Function('ALL_MARKETS', 'getMarketLabel', fn + '\nreturn savedBenchmarkLabel;')(ALL_MARKETS, label);
  ok(lab({ type: 'flip', market: null, marketLabel: null, data: { dealMarket: { id: 'charlotte-nc', regionalOnly: true } } }) === 'Southeast regional figures (Charlotte, NC chosen; not one of the plan’s regions when saved)', 'B01 a regional-figures deal says so (it used to show no market)');
  ok(lab({ type: 'flip', market: 'charlotte-nc', marketLabel: 'Charlotte, NC', data: { dealMarket: { id: 'charlotte-nc', regionalOnly: false } } }) === 'Charlotte, NC', 'B02 a market deal names its market');
  ok(lab({ type: 'ltr', market: 'bridgeport-ct', marketLabel: 'Bridgeport, CT', data: {} }) === 'Bridgeport, CT', 'B03 a legacy deal keeps its stamped region');
  ok(lab({ type: 'rental', data: { dealMarket: { id: 'charlotte-nc', regionalOnly: true } } }).startsWith('DealFit’s defaults'), 'B04 Short-Term on defaults says so');
  ok(/savedBenchmarkLabel\(deal\) \? \[\{ l: 'Underwritten in', v: escapeHtml\(savedBenchmarkLabel\(deal\)\) \}\]/.test(pl), 'B05 the expanded detail renders it');
}
// ── §5 Layered location entry; §6 funding is never implied by a location ─────────────────────────────────────────────────
{
  const L = await import('../docs/src/js/location.js');
  const { TAX_JURISDICTIONS } = await import('../docs/src/js/propertyTax.js');
  const places = [{ city: 'Rock Hill', state: 'SC' }, { city: 'Charlotte', state: 'NC' }, { city: 'rock hill', state: 'sc' }, { city: 'Austin', state: 'TX' }, { city: '', state: 'SC' }, { city: 'X', state: 'ZZ' }];
  ok(JSON.stringify(L.placeSuggestions('', places)) === JSON.stringify(['Austin, TX', 'Charlotte, NC', 'Rock Hill, SC']), 'L01 no state: "City, ST" across states, de-duplicated, invalid dropped');
  ok(JSON.stringify(L.placeSuggestions('South Carolina', places)) === JSON.stringify(['Rock Hill']), 'L02 a state filters the cities to that state');
  ok(JSON.stringify(L.splitCityState('Rock Hill, SC')) === JSON.stringify({ city: 'Rock Hill', state: 'SC' }) && JSON.stringify(L.splitCityState('Austin, Texas')) === JSON.stringify({ city: 'Austin', state: 'TX' })
     && L.splitCityState('Rock Hill') === null && L.splitCityState('Paris, France') === null, 'L03 "City, ST" / "City, State" splits; anything else stays a plain city');
  ok(L.countyForCity('SC', 'Rock Hill', TAX_JURISDICTIONS) === 'York' && L.countyForCity('SC', 'Nowhere', TAX_JURISDICTIONS) === '' && L.countyForCity('', 'Rock Hill', TAX_JURISDICTIONS) === '', 'L04 the county only for a city DealFit holds tax data for');
  ok(L.countyForCity('SC', 'Twin', [{ state: 'SC', city: 'Twin', county: 'A County' }, { state: 'SC', city: 'Twin', county: 'B County' }]) === '', 'L05 an ambiguous city gives no county (never inferred)');
  ok(L.stateOptions('')[41][1] === 'South Carolina (SC)' && L.stateOptions('')[0][1] === 'Choose state', 'L06 states read name first, so typing a name finds it');
  ok(/^Accuracy: add the city — /.test(L.locationStatus({ state: 'SC' }).note), 'L07 DF-LOCATION N1: the state-level note says "add the city"');
  const html = src('docs/index.html');
  for (const p of ['f', 'v', 'l', 'b']) ok(new RegExp('id="' + p + '-city" list="' + p + '-city-list"[^>]*><datalist id="' + p + '-city-list"></datalist>').test(html), 'L08 ' + p + ': the City field offers suggestions and still takes any text');
  ok((html.match(/<div class="field-hint loc-fund-note">Property location is used for analysis\. Financing availability depends on the property, borrower, transaction and lending partner\.<\/div>/g) || []).length === 4, 'F01 every analyzer says a location is for analysis; financing availability is not implied');
  ok(!/beginner-only[^>]*>[^<]*Financing availability/.test(html), 'F02 the disclosure shows with Guide on or off');
  const rl = slice(main, 'function refreshLocation(p) {', '\nfor (const p of LOC_PREFIXES)');
  // r1 M2: the county is a suggestion the investor confirms — never written on its own (and so never saved unless chosen)
  const cs = slice(main, 'function countySuggest(p, s, co) {', '\n// "Rock Hill, SC" chosen');
  ok(/countySuggest\(p, s, co\)/.test(rl) && !/co\.value = /.test(rl) && (cs.match(/co\.value = /g) || []).length === 1 && /b\.addEventListener\('click', \(e\) => \{ e\.preventDefault\(\); co\.value = fill;/.test(cs)   /* RE-PINNED fix 2026-12-14: ONE tap handler (fillBtn) now serves the city's county and the ZIP's county; still the only write */ && !/autoCounty/.test(main),
     'L09 r1 M2: County is filled only by the investor tapping "Use … County" (no automatic fill, nothing saved unless chosen)');
  const cx = L.countySuggestion('SC', 'Rock Hill', TAX_JURISDICTIONS), col = L.countySuggestion('SC', 'Columbia', TAX_JURISDICTIONS), nch = L.countySuggestion('SC', 'North Charleston', TAX_JURISDICTIONS);
  ok(cx && cx.county === 'York' && cx.partial === false && col && col.county === 'Richland' && col.partial === true && nch && nch.partial === true && L.countySuggestion('TX', 'Amarillo', TAX_JURISDICTIONS).partial === true && L.countyForCity('TX', 'Amarillo', TAX_JURISDICTIONS) === '' && L.countyForCity('SC', 'Columbia', TAX_JURISDICTIONS) === ''
     && TAX_JURISDICTIONS.filter(j => L.countySuggestion(j.state, j.city, TAX_JURISDICTIONS)?.partial).map(j => j.city).sort().join(',') === 'Amarillo,Columbia,North Charleston',
     'L10 r1 M2: against the REAL tax data — a city the data covers only in part is flagged and never offered as a confident county');
  ok(/is the ' \+ want\.county \+ ' County rate' \+ \(want\.partial \? ' \(its data covers only part of ' \+ s\.city \+ ', which spans more than one county\)' : ''\) \+ '\. If the property is in ' \+ want\.county \+ ' County: '/.test(cs), 'L11 the suggestion says what DealFit\'s rate is and asks, never infers');
}
// ── §3 Guide mode: one reusable component (tappable terms + one compact sheet); Guide never changes a figure ────────────────
{
  const G = await import('../docs/src/js/guideTerms.js');
  const need = { ARV: 'arv', MAO: 'mao', LTV: 'ltv', LTC: 'ltc', ROI: 'roi', DSCR: 'dscr', NOI: 'noi', CapEx: 'capex', 'Cash-on-cash return': 'coc', 'Cap rate': 'caprate',
    Amortization: 'amortization', Points: 'points', Vacancy: 'vacancy', Occupancy: 'occupancy', Seasoning: 'seasoning', Contingency: 'contingency', 'Margin of safety': 'mos' };
  for (const [label, key] of Object.entries(need)) { const e = G.GUIDE_TERMS[key];
    ok(e && e.def && e.why && (typeof e.calc === 'string' ? e.calc : e.calc.default) !== undefined && (G.findTerm(label) || {}).key === key, 'G01 ' + label + ': defined, explained and found in text'); }
  ok(G.findTerm('Stress-tested profit').key === 'stress' && G.findTerm('Loan amount') === null && G.findTerm('Asking price') === null && G.findTerm('Net Operating Income (NOI) after vacancy').key === 'noi', 'G02 the first term wins; plain labels carry none');
  ok(G.findTerm('arv rule') === null && G.findTerm('ARV') .key === 'arv', 'G03 acronyms match as written (no false hits in ordinary words)');
  const flip = { financed: true, loan: 164750, arv: 230000, ask: 135000, rep: 50000, self: false, profit: 20000, cashIn: 40000, points: 0.03, carry: 900, hold: 5, stressedProfit: 9000, target: 30000 };
  const ltr = { loan: 240000, price: 300000, NOI: 18000, debtYr: 14400, cashFlowYr: 2000, cashToClose: 72000, capexRes: 1200, vac: 5, rent: 2000, points: 1 };
  const ctx = { flip, ltr };
  ok(G.explainTerm('ltv', ctx, 'flip').example === '$164,750 ÷ $230,000 = 71.6%.', 'G04 flip LTV example = loan ÷ ARV, from the last result');
  ok(G.explainTerm('mao', ctx, 'flip').example === '$230,000 × 70% − $50,000 repairs = $111,000.' && G.explainTerm('mao', { flip: { ...flip, self: true } }, 'flip').example === '$230,000 × 75% − $50,000 repairs = $122,500.', 'G05 MAO example matches computeFlip maxOffer (70% / 75% self)');
  ok(G.explainTerm('ltc', ctx, 'flip').example === '$164,750 ÷ ($135,000 + $50,000) = 89.1%.' && G.explainTerm('roi', ctx, 'flip').example === '$20,000 ÷ $40,000 cash in = 50.0%.', 'G06 LTC and return on cash examples');
  ok(G.explainTerm('points', ctx, 'flip').example === '3 points × $164,750 = $4,943.' && G.explainTerm('points', ctx, 'ltr').example === '1 point × $240,000 = $2,400.', 'G07 points in dollars: flip stores a fraction, Long-Term whole points');
  ok(G.explainTerm('dscr', ctx, 'ltr').example === '$18,000 NOI ÷ $14,400 payments = 1.25.' && G.explainTerm('ltv', ctx, 'ltr').example === '$240,000 ÷ $300,000 = 80.0%.' && G.explainTerm('coc', ctx, 'ltr').example === '$2,000 ÷ $72,000 = 2.8%.', 'G08 Long-Term DSCR / LTV / cash-on-cash examples');
  ok(G.explainTerm('dscr', ctx, 'flip').example === null && G.explainTerm('ltv', ctx, 'rapid').example === null && G.explainTerm('arv', ctx, '').example === null && G.explainTerm('dscr', ctx, 'brrr').example === null,
     'G09 an example only from the SAME analyzer\'s last result (never another analyzer\'s, Rapid Fire\'s or a pipeline deal\'s)');
  ok(G.explainTerm('ltv', {}, 'flip').example === null && G.explainTerm('ltv', { flip: { ...flip, financed: false } }, 'flip').example === null, 'G10 no reliable figure → no example');
  ok(/Fix & Flip: loan ÷ ARV/.test(G.explainTerm('ltv', {}, 'flip').calc) && /Long-Term: loan ÷ purchase price/.test(G.explainTerm('ltv', {}, 'ltr').calc) && /BRRRR: NOI ÷ your all-in cost/.test(G.explainTerm('caprate', {}, 'brrr').calc), 'G11 the calculation is said per analyzer where it differs');
  const all = JSON.stringify(Object.values(G.GUIDE_TERMS).map(e => [e.def, e.calc, e.why]));
  ok(!/\b(we lend|we fund|approved?|pre-?approv|guarantee[ds]?|qualif(y|ies|ied))\b/i.test(all), 'G12 no lending, approval, qualification or guarantee language (CPC is a broker)');
  ok(/Occupancy \(Short-Term\)/.test(all.replace(/\\/g, '')) || G.GUIDE_TERMS.occupancy.title === 'Occupancy (Short-Term)', 'G13 occupancy is a Short-Term term');
  ok(/must be entered with occupancy at 100%, or it would be counted twice/.test(G.GUIDE_TERMS.occupancy.why), 'G14 occupancy says how not to count it twice');
  const tips = src('docs/src/js/guideTips.js');
  const code = tips.replace(/\/\/[^\n]*/g, '');
  ok(!/localStorage|sessionStorage|fetch\(|\.rpc\(|\.value\s*=[^=]|dispatchEvent/.test(code), 'G15 the Guide component writes no input, storage or network');
  ok(/if \(!isOn\(\)\) return;/.test(code) && /e\.preventDefault\(\); e\.stopPropagation\(\);   \/\/ no field focus/.test(tips) && /focus\(\{ preventScroll: true \}\)/.test(code), 'G16 Guide off = plain label; Guide on = no field focus; closing returns focus without scrolling');
  ok(/span\.setAttribute\('role', 'button'\); span\.setAttribute\('tabindex', '0'\)/.test(code) && /span\.removeAttribute\('tabindex'\)/.test(code), 'G17 terms are keyboard buttons only while Guide is on');
  ok(/if \(text\.length < 90\) continue;/.test(code) && /el\.appendChild\(b\); el\.appendChild\(inner\);/.test(code), 'G18 long teaching paragraphs fold inside their own box (keeps their step and visibility)');
  const html = src('docs/index.html'), main2 = src('docs/src/js/main.js');
  ok(/class="field-hint fin-explain beginner-only" id="f-fin-explain"/.test(html) && /id="f-target-why"/.test(html) && /'f-target-why': 6/.test(src('docs/src/js/uwSteps.js')), 'G19 Guide off: the financing explainer and the target\'s teaching line are Guide-only; the target\'s provenance stays');
  ok(/try \{ guideModeChanged\(\); \} catch/.test(main2) && (main2.match(/guideModeChanged\(\)/g) || []).length >= 2, 'G20 switching Guide updates the terms');
}
// ── §4 Field Guide reconciled with the calculators; §7 the plan's own regions only ───────────────────────────────────────
{
  const html = src('docs/index.html'), fin = src('docs/src/js/finance.js'), strf = src('docs/src/js/strFinance.js'), mk = src('docs/src/js/markets.js'), rep = src('docs/src/js/repair.js');
  ok(/\* Last updated: 2026-05-26/.test(mk) && /<p>Market benchmarks: May 26, 2026<\/p>/.test(html) && /compiled by DealFit from public sources such as Redfin, AirDNA, Zumper and RentCafe, last updated May 26, 2026/.test(html) && !/Updated May 2026/.test(html),
     'R01 freshness is the data\'s own date, and the benchmarks are called planning figures, not verified facts');
  ok(/light: \{ selfLow: 12, selfHigh: 22, hiredLow: 18, hiredHigh: 35 \}/.test(rep) && /DealFit's national starting ranges\. With a market region selected, the repair estimator uses that market's ranges instead/.test(html), 'R02 repair ranges are named as national defaults that a market replaces');
  ok(/const cashIn   = financed \? \(cost - loan\) \+ buyCost \+ holdCost \+ finCost/.test(fin) && /only the part of the purchase and repairs you don't finance \(plus buying, holding and financing costs\) counts as cash invested/.test(html) && !/only your down-payment portion counts/.test(html),
     'R03 return on cash: "cash invested" matches computeFlip cashIn');
  // RE-PINNED 2026-12-21 (owner phone audit, STR-15 / RF-10): Short-Term now counts repairs, points and closing costs in the cash
  // invested, and Long-Term counts repairs (both default to the old figure when those inputs are 0). The Guide line says so.
  ok(/const cashToClose = downAmt \+ points\$ \+ closing\$/.test(fin) && /const downAmt     = price \* down \+ furnish \+ \(\+rehab \|\| 0\) \+ pointsAmt \+ closingAmt;/.test(strf) && /const postRefiCoC = capitalLeft > 0 \? \(ib\.cashFlowYr \/ capitalLeft\)/.test(fin)
     && /Short-Term — down payment \+ furnishing \+ repairs \+ points \+ closing costs; Long-Term — down payment \+ repairs \+ points \+ closing costs; BRRRR — the capital still in the deal after the refinance/.test(html), 'R04 cash-on-cash per analyzer, as the engines compute it');
  ok(/const capRate = allInCost > 0 \? \(ib\.NOI \/ allInCost\)/.test(fin) && /NOI ÷ Purchase Price \(BRRRR: NOI ÷ All-in Cost\)/.test(html) && /if \(coc >= tgtCoc && capRate >= 6\)/.test(strf) && /needs a cap rate of 6% or more/.test(html), 'R05 cap rate (BRRRR on all-in cost) and the Short-Term 6% bar');
  ok(/dscr: debtYr > 0 \? NOI \/ debtYr : null/.test(fin) && /NOI ÷ Annual Principal &amp; Interest/.test(html) && /const capexRes = rentYr \* capex;/.test(fin) && /DealFit keeps the CapEx reserve below NOI/.test(html), 'R06 DSCR and NOI added, as finance.js incomeBlock computes them');
  ok(/const targetDscr = inp\.targetDscr == null \? 1\.25/.test(fin) && /DealFit's rental target starts at 1\.25/.test(html), 'R07 the DSCR target named is DealFit\'s default');
  const main3 = src('docs/src/js/main.js'), rg = slice(main3, 'async function renderGuideMarketIntel() {', '\n}\n');
  ok(/const nSlots = getUnlockedSlotCount\(\);/.test(rg) && /\(i < nSlots \? slugs : held\)\.push\(m\)/.test(rg) && /Held outside your plan: /.test(rg) && !/getMarketSlots\(\)/.test(rg),
     'T01 the Guide shows benchmarks for the plan\'s own regions only; held slots are listed, not shown');
}
// ── Banked findings closed in this wave (DF-UX r1 I1/I2/I5/L1/L3, r2 N1; DF-TAX-AUDIT (b) unit/type) ─────────────────────────
{
  const m = src('docs/src/js/main.js'), uw = src('docs/src/js/uwSteps.js'), css = src('docs/src/css/styles.css');
  // N1 / I2 — behaviour: the summary of step 4 by the method picked, with the real stepSummaries-side helper
  const fp = slice(uw, 'function finPending() {', '\nexport const UW_STEP_MAP');
  const run = (v) => new Function('document', fp + '\nreturn finPending();')({ querySelector: () => (v ? { value: v } : null) });
  ok(run('amount') === 'Loan amount not entered — all cash for now' && run('pct') === 'Percentages not entered — all cash for now' && run('cash') === '' && run(null) === '', 'K01 step 4 says a picked loan method has no number yet (was "All cash")');
  ok(/money\('f-loan'\) \? money\('f-loan'\) \+ ' loan' : finPending\(\) \|\| 'All cash'/.test(uw), 'K02 the step summary uses it only when no loan or percentage is typed');
  ok(/'Enter the loan amount — until you do, this deal is analyzed as all cash\.'/.test(m) && /'Enter the percentages to estimate the loan — until you do, this deal is analyzed as all cash\.'/.test(m), 'K03 the financing note says what to enter');
  ok(/row\('Margin of safety', hypo \? 'Not graded \(hypothetical\)' : mos\.label/.test(m) && /!\(sc\.atWalkAway && sc\.atWalkAway\.loanExceedsCost\)\)\);/.test(m), 'K04 I5: a hypothetical column is not graded and its walk-away card loses the accent border');
  ok(/if \(c && c\.dataset\.reviewPrefill && String\(c\.value\)\.trim\(\) !== ''\)/.test(m) && /is replaced by these four lines/.test(m) && (m.match(/holdReplacedNote\(''\)/g) || []).length === 3 && /carryEl\.dataset\.holdTyped = '1'; try \{ holdReplacedNote\(''\); \} catch \{\}   \/\* r1 L6 \*\//.test(m), 'K05 L1: replacing a saved total with the four lines is said once; cleared on a new form and a new review');
  ok(/@media \(min-width:760px\) and \(max-height:500px\)\{\n  #modal-maxoffer \.modal\.modal-wide\{max-height:calc\(100vh - 16px\);max-height:calc\(100dvh - 16px\);overflow-y:auto/.test(css) && /#modal-maxoffer #maxoffer-body\{overflow:visible\}/.test(css), 'K06 L3: on a landscape phone the whole sheet scrolls');
  const un = slice(m, 'function unitTypeNote(p) {', '\nfor (const p of [');
  const els = {}; const mk = (id, v) => (els[id] = { value: v, closest: () => ({ appendChild: (c) => { els[c.id] = c; } }) });
  const docU = { getElementById: (id) => els[id] || null, createElement: () => ({ setAttribute() {}, hidden: false }) };
  const runU = (ty, n) => { for (const k of Object.keys(els)) delete els[k]; mk('b-ptype', ty); mk('b-units', String(n)); new Function('document', 'ONE_UNIT_TYPES', un + '\nunitTypeNote("b");')(docU, new Set(['SFR', 'Condo', 'Townhome'])); return els['b-units-note'] ? (els['b-units-note'].hidden ? '' : els['b-units-note'].textContent) : ''; };
  ok(/2–4 Unit but Units is 1/.test(runU('2–4 Unit', 1)) && /SFR but Units is 3/.test(runU('SFR', 3)) && runU('2–4 Unit', 3) === '' && runU('SFR', 1) === '', 'K07 DF-TAX-AUDIT (b): a type and unit count that disagree get one line; agreeing ones none');
  ok(!/\.value = /.test(un), 'K08 the unit/type line never changes either field');
}
// ── §2 Sharing: the property's own location, never a market label presented as the location ─────────────────────────────
{
  const sh = src('docs/src/js/share.js'), sv = src('docs/src/js/sharedView.js');
  const bsm = new Function(slice(sh, 'export function buildShareMessage(d, url) {', '\nexport async function shareDeal').replace(/^export /, '') + '\nreturn buildShareMessage;')();
  const deal = { name: '121 N Jones Ave — Rock Hill SC', marketLabel: 'Charlotte, NC', data: { city: 'Rock Hill', state: 'SC' } };
  ok(bsm(deal, null).startsWith('Potential investment opportunity in Rock Hill, SC\n'), 'S01 the message names the property\'s city, not the benchmark market');
  ok(bsm({ ...deal, data: {} }, null).startsWith('Potential investment opportunity in Charlotte, NC\n') && bsm({ name: 'x', marketLabel: null, data: {} }, null).startsWith('Potential investment opportunity\n'), 'S02 legacy deals keep the stamped region, or none');
  const pl = new Function('escapeHtml', slice(sv, 'function placeLine(d, deal) {', '\nasync function load()') + '\nreturn placeLine;')((x) => String(x));
  ok(pl({ city: 'Rock Hill', state: 'SC', addr: '121 N Jones Ave' }, { marketLabel: 'Charlotte, NC' }) === ' · Rock Hill, SC · Benchmarks: Charlotte, NC', 'S03 the shared view shows the place and, separately, the benchmarks');
  ok(pl({ city: 'Rock Hill', state: 'SC', addr: '121 N Jones Ave, Rock Hill SC' }, { marketLabel: 'Rock Hill, SC' }) === '' && pl({ addr: 'x' }, { marketLabel: 'Bridgeport, CT' }) === ' · Bridgeport, CT', 'S04 no repeats; a legacy deal shows its region as before');
  ok(/Deal sharing is an Investor feature\./.test(src('supabase/migrations/0014_deal_share_links.sql')) && /getActiveTier\(\) === 'investor' \|\| getActiveTier\(\) === 'pro'/.test(src('docs/src/js/pipeline.js')), 'S05 sharing stays an Investor / Pro feature, enforced by the server (create_deal_share)');
}
// ── §2 Mobile layout: a select stays inside its column (WebKit sized it to its longest option) ─────────────────────────────
ok(/\.field select\{max-width:100%;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap\}/.test(src('docs/src/css/styles.css')), 'K09 BRRRR no longer scrolls sideways on a phone (select bounded to its column)');

// ── §8 Financial and state integrity: every strategy against hand models (independent arithmetic, not read back) ───────────
{
  const F = await import('../docs/src/js/finance.js');
  const S = await import('../docs/src/js/strFinance.js');
  const near = (a, b, e = 0.01) => Math.abs(a - b) < e;
  // Fix & Flip — the owner's Rock Hill benchmarks, financed and all-cash, and explicit zeros
  const RH = { ask: 135000, arv: 230000, rep: 50000, hold: 8, cc1: 0.02, loan: 164750, rate: 0.11, points: 0.03, self: false };
  const a = F.computeFlip({ ...RH, cc2: 0.06, carry: 712 });
  ok(Math.round(a.profit) === 5780 && near(a.cashIn, (185000 - 164750) + 2700 + 712 * 8 + 164750 * 0.11 / 12 * 8 + 164750 * 0.03) && near(a.roi, a.profit / a.cashIn * 100), 'E01 Rock Hill financed: $5,780 profit; cash in and return on cash by hand');
  const c = F.computeFlip({ ...RH, cc2: 0.06, carry: 712, loan: 0 });
  ok(near(c.profit, 230000 * 0.94 - (185000 + 2700 + 712 * 8)) && c.financed === false && c.ltvLabel === 'Price / ARV' && near(c.ltvVal, 135000 / 230000 * 100) && c.ltc === 0, 'E02 all cash: no financing cost; price ÷ ARV shown instead of LTV');
  const z = F.computeFlip({ ...RH, cc2: 0, cc1: 0, carry: 0, points: 0, rate: 0 });
  ok(near(z.profit, 230000 - 185000) && z.finCost === 0, 'E03 explicit zeros mean zero (no silent fallback)');
  ok(near(a.maxOffer, 230000 * 0.70 - 50000) && near(F.computeFlip({ ...RH, cc2: 0.06, carry: 712, self: true }).maxOffer, 230000 * 0.75 - 50000), 'E04 70% / 75% rule price');
  const pf = F.computeFlip({ ...RH, cc2: 0.06, carry: 712, loan: 0, levPurchase: 85, levRehab: 100 });
  ok(near(pf.loan, 135000 * 0.85 + 50000) && pf.loanMode === 'pct', 'E05 percentage financing: 85% of price + 100% of repairs = $164,750');
  const st = F.computeFlipStress({ ...RH, cc2: 0.06, carry: 712, financed: true, target: 30000 });
  const hs = F.computeFlip({ ...RH, cc2: 0.06, carry: 712, arv: 230000 * 0.95, rep: 50000 * 1.1, hold: 9 }).profit;
  ok(near(st.stressedProfit, hs, 1), 'E06 stress test = ARV −5%, repairs +10%, +1 month (re-run through computeFlip)');
  // Long-Term — management on collected rent, CapEx below NOI, DSCR = NOI ÷ P&I, cash-on-cash on cash to close
  const L = F.computeLtr({ price: 300000, rentMo: 2500, down: 20, vac: 5, pm: 8, maint: 5, capex: 5, rate: 7.25, points: 1, cc: 2, amort: 30, tax: 3600, ins: 1500, hoa: 0, util: 0, units: 1 });
  const rentYr = 30000, egi = rentYr * 0.95, noi = egi - (egi * 0.08 + rentYr * 0.05 + 3600 + 1500), loan = 240000;
  const pmt = F.amortizedPaymentMonthly(loan, 0.0725, 30) * 12, capexRes = rentYr * 0.05, cf = noi - pmt - capexRes, ctc = 60000 + 2400 + 6000;
  ok(near(L.NOI, noi) && near(L.dscr, noi / pmt, 1e-9) && near(L.capRate, noi / 300000 * 100) && near(L.coc, cf / ctc * 100) && near(L.cashFlowYr, cf), 'E07 Long-Term NOI, DSCR, cap rate, cash-on-cash by hand (CapEx reserve below NOI)');
  ok(near(F.amortizedPaymentMonthly(240000, 0.0725, 30), 240000 * (0.0725 / 12) * Math.pow(1 + 0.0725 / 12, 360) / (Math.pow(1 + 0.0725 / 12, 360) - 1)) && F.amortizedPaymentMonthly(0, 0.07, 30) === 0, 'E08 amortization formula; all cash = no payment');
  // Short-Term — occupancy applied once; CoC on down payment + furnishing
  const R = S.computeStr({ price: 400000, rent: 100000, down: 0.2, occ: 0.65, mgmt: 0.03, pm: 0.2, tax: 6000, maint: 4000, furnish: 25000, tgtCoc: 6, interestRate: 0.0675, util: 3600, hoa: 0 });
  const eff = 100000 * 0.65, sNoi = eff - (eff * 0.03 + eff * 0.2 + 6000 + 4000 + 3600), sLoan = 320000, i = 0.0675 / 12, sPmt = sLoan * i * Math.pow(1 + i, 360) / (Math.pow(1 + i, 360) - 1) * 12;
  ok(near(R.noi, sNoi) && near(R.capRate, sNoi / 400000 * 100) && near(R.coc, (sNoi - sPmt) / (80000 + 25000) * 100) && near(R.dscr, sNoi / sPmt, 1e-9), 'E09 Short-Term: occupancy applied once; fees on booked revenue; CoC on down + furnishing');
  const R100 = S.computeStr({ price: 400000, rent: 65000, down: 0.2, occ: 1, mgmt: 0.03, pm: 0.2, tax: 6000, maint: 4000, furnish: 25000, tgtCoc: 6, interestRate: 0.0675, util: 3600, hoa: 0 });
  ok(near(R100.noi, R.noi), 'E10 an occupancy-inclusive revenue entered at 100% occupancy gives the same NOI (no double count)');
  // BRRRR — all-in basis, refinance, cash out, capital left
  const B = F.computeBrrr({ price: 150000, rehab: 50000, contingency: 15, arv: 260000, cc: 2, hold: 6, carry: 600, acqLoan: 160000, acqRate: 10, acqPoints: 2, refiLtv: 75, refiRate: 7, refiAmort: 30, reficost: 3, season: 6, rent: 2100, vac: 5, pm: 8, maint: 5, capex: 5, tax: 3000, ins: 1400, units: 1 });
  const allIn = 150000 + 57500 + 3000 + 3600 + 160000 * 0.10 / 12 * 6 + 3200, refi = 195000, cashOut = refi - 160000 - refi * 0.03;
  ok(near(B.allInCost, allIn) && near(B.refiLoan, refi) && near(B.cashOut, cashOut) && near(B.capitalLeft, (allIn - 160000) - cashOut), 'E11 BRRRR all-in cost, refinance loan, cash out and capital left by hand');
  // Guide interactions never alter results: explanations are computed from results, never fed back
  const G = await import('../docs/src/js/guideTerms.js');
  const snap = JSON.stringify(a); G.explainTerm('roi', { flip: a }, 'flip'); G.explainTerm('mos', { flip: a }, 'flip');
  ok(JSON.stringify(a) === snap, 'E12 an explanation reads a result without changing it');
}
// ── Scope addition (owner 2026-12-13): "Meet the People Behind DealFit" near the bottom of the Guide tab, every plan ─────────
{
  const html = src('docs/index.html');
  const guide = slice(html, '<div class="page" id="page-guide">', '<!-- Powered by Clear Path Capital footer');
  const card = (guide.match(/<div class="guide-section founders-card" id="guide-founders">[\s\S]*?<\/div>/) || [''])[0];
  ok(!!card && guide.indexOf('id="guide-founders"') > guide.indexOf('<h3>How DealFit Evaluates Risk</h3>') && guide.indexOf('id="guide-founders"') > guide.indexOf('id="guide-market-intel"'), 'P01 the section sits near the bottom of the Guide tab, after the other guide sections');
  ok(/<h3>Meet the People Behind DealFit<\/h3>/.test(card) && /Aaron Leach, Founder, and Monika Leach, Co-Founder and Director of Operations/.test(card) && /make informed decisions/.test(card), 'P02 introduces Aaron and Monika with their published titles and DealFit\'s purpose');
  ok(/<a class="btn-redeem founders-btn" id="guide-founders-link" href="https:\/\/clearpathcapfunding\.com\/about" target="_blank" rel="noopener" aria-label="Meet Our Founders — [^"]*">Meet Our Founders<\/a>/.test(card), 'P03 "Meet Our Founders" opens CPC\'s About page (apex host, new tab, noopener)');
  ok(!/locked|beginner-only|pro-only|data-tier|getActiveTier/.test(card) && !/founders/i.test(src('docs/src/js/main.js').replace(/\/\/[^\n]*/g, '')), 'P04 every plan sees it (no lock, tier or Guide-mode gating)');
  ok(card.replace(/<[^>]+>/g, ' ').trim().length < 700 && !/\b(?:lend(?!ing partners)\w*|approv\w*|guarante\w*|qualif\w*|eligib\w*|pre-?approv\w*|served|Corning|Army|Iraq)\b/i.test(card.replace(/<!--[\s\S]*?-->/g, '')), 'P05 compact (no full biography) and no lending, approval or guarantee claims');
  ok((html.match(/class="nav-btn/g) || []).length === 4, 'P06 no new navigation tab');
}
// ── Independent review r1 corrections (M1, M2 above in L09–L11; L1–L7; I1, I3, I4) ───────────────────────────────────────
{
  const css = src('docs/src/css/styles.css'), gt = src('docs/src/js/guideTerms.js'), tips = src('docs/src/js/guideTips.js'), m = src('docs/src/js/main.js'), fin = src('docs/src/js/finance.js');
  const G = await import('../docs/src/js/guideTerms.js');
  const rule = (css.match(/body\.beginner-mode \.gterm\{[^}]*\}/) || [''])[0];
  ok(/text-decoration-line:underline/.test(rule) && /text-decoration-style:dotted/.test(rule) && /-webkit-text-decoration-line:underline/.test(rule) && !/text-decoration:underline dotted/.test(css) && /cursor:pointer/.test(rule),
     'V01 r1 M1: the term underline uses longhands WebKit accepts (the two-value shorthand is gone); pointer cursor for iOS taps');
  ok(/padding:6px 3px;margin:0 -3px/.test(rule), 'V02 r1 L5: a larger tap area without moving the text');
  ok(G.findTerm('Cash-on-Cash ROI').key === 'roi' && G.findTerm('Cash-on-Cash').key === 'coc' && G.findTerm('Min cash-on-cash').key === 'coc' && G.findTerm('Post-refi cash-on-cash').key === 'coc' && G.findTerm('Net operating income').key === 'noi', 'V03 r1 L1 / I1: cash-on-cash and "Net operating income" are found whatever their case');
  ok(/const stressSurvives = \(stressedDscr === null \|\| stressedDscr >= 1\.0\) && sCapitalLeftPct <= 50;/.test(fin) && /&& sCapitalLeftPct <= 25/.test(fin) && /survives = \(stressedDscr === null \|\| stressedDscr >= 1\.0\) && stressedCfMo >= 0;/.test(fin)
     && /no more than 50% of your cash is left in after the refinance; Strong when the stressed DSCR is 1\.15 or more \(1\.20 for 5–8 units\) and no more than 25% is left in/.test(gt)
     && /1–4 units: and monthly cash flow stays at \$0 or more/.test(gt), 'V04 r1 L3: Long-Term and BRRRR margin of safety stated as finance.js grades them');
  ok((m.match(/_presetMarket\.flip = null; applyDealMarket\(r\.offer\); try \{ refreshStale\('flip'\); \} catch \{\}/g) || []).length === 1 && (m.match(/_presetMarket\[type\] = null; setRentalDealMarket\(type, r\.offer, false\); try \{ refreshStale\(type\); \} catch \{\}/g) || []).length === 1, 'V05 r1 L2: "Use … benchmarks" applies them (the preset guard is cleared)');
  ok(!/setAttribute\('aria-label'/.test(tips) && /span\.removeAttribute\('aria-label'\);/.test(tips) && /s\.addEventListener\('focusout'/.test(tips) && /if \(e\.key === 'Escape' \|\| e\.key === 'Tab'\) \{ e\.preventDefault\(\); closeTerm\(\); \}/.test(tips) && /if \(e\.key === 'Escape' && _sheet && !_sheet\.hidden\)/.test(tips), 'V06 r1 L4: no renamed fields; focus leaving closes the sheet; Escape works wherever focus is');
  const un = slice(m, 'function unitTypeNote(p) {', '\nfor (const p of [');
  const els = {}; const mk = (id, v) => (els[id] = { value: v, closest: () => ({ appendChild: (c) => { els[c.id] = c; } }) });
  const docU = { getElementById: (id) => els[id] || null, createElement: () => ({ setAttribute() {}, hidden: false }) };
  const runU = (ty, n) => { for (const k of Object.keys(els)) delete els[k]; mk('l-ptype', ty); mk('l-units', String(n)); new Function('document', 'ONE_UNIT_TYPES', un + '\nunitTypeNote("l");')(docU, new Set(['SFR', 'Condo', 'Townhome'])); return els['l-units-note'] ? (els['l-units-note'].hidden ? '' : els['l-units-note'].textContent) : ''; };
  ok(/5–8 Unit but Units is 2/.test(runU('5–8 Unit', 2)) && /2–4 Unit but Units is 6/.test(runU('2–4 Unit', 6)) && /9\+ Unit but Units is 4/.test(runU('9+ Unit', 4)) && runU('5–8 Unit', 6) === '' && runU('9+ Unit', 12) === '' && runU('SFR', 1) === '', 'V07 r1 L7: every type / unit-count disagreement gets the line');
  ok(/The Field Guide tab is static\nHTML with its own copy/.test(gt.replace(/\/\/ /g, '')), 'V08 r1 I3: the header no longer claims the Field Guide reads the dictionary');
}
console.log(`wave1213: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
