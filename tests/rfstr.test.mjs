// rfstr — DF-RF-STR (P2, 2026-12-14): Rapid Fire's Short-Term Rental path (Aaron's physical iPhone observation: Rapid Fire
// offered only Fix & Flip and Hold).
// Run: node --import ./tests/_hooks/register-stubs.mjs tests/rfstr.test.mjs
// Pinned here:
//   A  every Short-Term figure is computeStr's own output (strFinance.js, the Short-Term analyzer's engine); the only
//      arithmetic Rapid Fire adds is re-expressing its quick revenue entry in the analyzer's unit (annual, at 100% occupancy);
//   B  its defaults are exactly the Short-Term analyzer's starting figures;
//   C  its market starting figures are the analyzer's own (rental.js strMarketStart, which setRentalPreset now calls);
//   D  prompts, malformed entries and explicit zeros (a zero the analyzer would read as "use the default" is refused);
//   E  switching strategy or revenue entry never clears a field;
//   F  the carry-over (what the transfer writes), G the transfer through the real view code on a simulated page,
//   H  the analyzer's own analyzeRental, fed what the transfer writes, computes the same figures the screen showed;
//   I  compliance copy; J the screen's markup and wiring.
import { readFileSync } from 'node:fs';
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
const near = (a, b) => Math.abs(a - b) < 1e-6;

const S = await import('../docs/src/js/strFinance.js');
const R = await import('../docs/src/js/rapidFire.js');
const src = rd('docs/src/js/rapidFire.js'), viewSrc = rd('docs/src/js/rapidFireView.js'), mainSrc = rd('docs/src/js/main.js');
const rentalSrc = rd('docs/src/js/rental.js'), html = rd('docs/index.html'), css = rd('docs/src/css/styles.css');
const page = html.slice(html.indexOf('id="page-rapid"'), html.indexOf('PIPELINE PAGE'));
const code = src.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');

// A Short-Term deal: $300,000, repairs $10,000–$20,000, $250 a night.
const deal = (o = {}) => {
  let s = R.rfSetStrategy(R.rfInitialState(), 'str');
  for (const [k, v] of Object.entries({ price: 300000, repLow: 10000, repHigh: 20000, nightly: 250, ...o })) s = R.rfSetField(s, k, v);
  return s;
};
const val = (m, key) => m.results.find((r) => r.key === key).value;
// The analyzer's own engine call for the same deal, written out independently (no Rapid Fire helper).
// Taxes + insurance on $300,000 with no market: the analyzer's fill, 1.25% flat placeholder tax ($3,750) + 1% insurance ($3,000).
// RE-PINNED 2026-12-21 (owner phone audit of 3.4.2; reasons with each finding in tests/audit350): the Short-Term analyzer's
// starting manager fee is 20% (STR-11: 8% is a long-term fee), and repairs, loan points (1%) and closing costs (2%) now count
// in the cash invested (RF-10, STR-15), as Long-Term has always counted points and closing. Rapid Fire follows the analyzer,
// so this independent oracle carries the same starting figures. Cash flow and DSCR are untouched by the three cash inputs.
const engine = ({ price = 300000, rent, down = 0.2, occ = 0.65, mgmt = 0.03, pm = 0.20, tax = 6750, maint = 3000, furnish = 15000, interestRate = 0.0675, util = 0, hoa = 0, rehab = 0, points = 0.01, cc = 0.02 }) =>
  S.computeStr({ price, rent, down, occ, mgmt, pm, tax, maint, furnish, tgtCoc: 6, interestRate, util, hoa, rehab, points, cc });
const r1 = (n) => Math.round(n * 10) / 10;

console.log('— §A the Short-Term engine only —');
// Re-pinned 2026-12-28: the quick answer also reads the Short-Term analyzer's own verdict (strVerdictWithStress).
ok(/^import \{ computeStr, computeStrStress, strVerdictWithStress, STR_STRESS_TEXT \} from '\.\/strFinance\.js';$/m.test(src) && !/computeStr\s*=|function computeStr/.test(src), 'A1 the adapter imports computeStr (and the stress test, STR-07) from strFinance.js and defines no engine of its own');
{ const fn = code.slice(code.indexOf('export function rfStrRevenue'), code.indexOf('export function rfRunStr'));
  ok(/RF_NIGHTS_PER_YEAR = 365, RF_MONTHS_PER_YEAR = 12;/.test(code) && (code.match(/RF_NIGHTS_PER_YEAR|RF_MONTHS_PER_YEAR/g) || []).length === 4
     && /Math\.round\(state\.strRev \* RF_MONTHS_PER_YEAR\)/.test(fn) && /Math\.round\(state\.nightly \* RF_NIGHTS_PER_YEAR\)/.test(fn),
     'A2b the only added arithmetic: a nightly rate is 365 nights, monthly revenue is 12 months (whole dollars, as the analyzer\'s field holds it), inside rfStrRevenue alone');
  const run = src.slice(src.indexOf('export function rfRunStr'), src.indexOf('// ── The quick answer'));   // re-pinned 2026-12-28: the quick answer now sits between the runs and the model
  ok(/return \{ m: computeStr\(inp\), inp, financed, rev \};/.test(run) && !/computeLtr|computeBrrr|computeFlip/.test(run), 'A2c rfRunStr hands its inputs to computeStr and returns its output untouched'); }
{ const s = deal(), m = R.rapidFireModel(s), e = engine({ rent: 91250 });
  ok(m.ready && m.path === 'str' && near(val(m, 'cashflowYr').low, e.cashflow) && !val(m, 'cashflowYr').isRange, 'A3 annual cash flow is computeStr\'s cashflow (' + Math.round(e.cashflow) + ')');
  ok(near(val(m, 'cash').low, engine({ rent: 91250, rehab: 10000 }).downAmt) && near(val(m, 'cash').high, engine({ rent: 91250, rehab: 20000 }).downAmt) && near(val(m, 'cash').low, 60000 + 15000 + 10000 + 2400 + 6000) && val(m, 'cash').isRange,
     'A4 cash required = computeStr\'s cash invested (down payment + furnishing + repairs + points + closing costs), at the low and the high repair figure');
  ok(near(val(m, 'dscr').low, e.dscr), 'A5 DSCR is computeStr\'s dscr (' + e.dscr.toFixed(2) + ')');
  const eh = engine({ rent: 91250, rehab: 20000 });
  ok(m.results.find((r) => r.key === 'cashflowYr').note.includes('cash-on-cash ' + r1(eh.coc) + '% at your high repair figure, cap rate ' + r1(eh.capRate) + '%'),
     'A6 the cash-flow note quotes computeStr\'s cash-on-cash (at the high repair figure — the conservative one) and cap rate'); }
{ let s = R.rfSetStrMode(deal({ strRev: 4500 }), 'monthly'); const m = R.rapidFireModel(s), e = engine({ rent: 54000, occ: 1 });
  ok(m.ready && near(val(m, 'cashflowYr').low, e.cashflow) && near(val(m, 'dscr').low, e.dscr), 'A7 gross monthly revenue $4,500: computeStr with $54,000 at 100% occupancy (the analyzer\'s own advice for booked revenue)'); }
{ let s = R.rfSetFinanced(deal(), 'str', false); const m = R.rapidFireModel(s), e = engine({ rent: 91250, down: 1, points: 0 });
  ok(near(val(m, 'cashflowYr').low, e.cashflow) && val(m, 'dscr') === null && /All-cash view/.test(m.results.find((r) => r.key === 'dscr').note)
     && near(val(m, 'cash').low, 300000 + 15000 + 10000 + 6000), 'A8 all cash: 100% down, no debt (so no points), DSCR shown as "All-cash view", cash = price + furnishing + repairs + closing costs'); }
{ let s = deal();
  for (const [k, v] of Object.entries({ rate: 0, occ: 72.5, mgmt: 4, pm: 0, tax: 0, maint: 2500, util: 1800, hoa: 150, furnish: 0, down: 25 })) s = R.rfSetOverride(s, 'str', k, v);
  const m = R.rapidFireModel(s), e = engine({ rent: 91250, interestRate: 0, occ: 0.725, mgmt: 0.04, pm: 0, tax: 0, maint: 2500, util: 1800, hoa: 150, furnish: 0, down: 0.25 });
  ok(near(val(m, 'cashflowYr').low, e.cashflow) && near(val(m, 'dscr').low, e.dscr) && near(val(m, 'cash').low, e.downAmt + 10000),
     'A9 every entered assumption (a 0% rate, 0% manager, $0 taxes, $0 furnishing included) reaches computeStr as the analyzer would read it'); }
{ const s = deal({ nightly: 120 }), m = R.rapidFireModel(s);
  ok(m.warnings.some((w) => /below the 6% starting target/.test(w)) && m.warnings.some((w) => /DSCR/.test(w)), 'A10 a weak deal says so (cash-on-cash below the analyzer\'s 6% starting target; DSCR below the screening target)'); }
{ // Review L-1: a warning fires exactly when its own figure is below the threshold it names — the analyzer's own rule.
  const set = (s, o) => Object.entries(o).reduce((x, [k, v]) => R.rfSetOverride(x, 'str', k, v), s);
  // Re-pinned 2026-12-21: the figure warned about is the one the screen quotes, at the HIGH repair estimate (20,000 here), and the
  // example deals are re-chosen for the new cash basis (same two situations as before).
  const W = (s) => { const m = R.rapidFireModel(s); return { w: m.warnings.filter((x) => /Cash-on-cash|Cap rate/.test(x)), m: R.rfRunStr(s, 20000).m, note: m.results.find((r) => r.key === 'cashflowYr').note }; };
  const hi = W(set(deal({ nightly: 115 }), { rate: 0, occ: 70, furnish: 0, down: 10 }));   // cash-on-cash 6.6%, cap rate under 4.5%
  ok(Math.round(hi.m.coc * 10) / 10 === 6.6 && hi.m.cls === 'pass' && !hi.w.some((x) => /Cash-on-cash/.test(x)) && hi.w.length === 1 && /^Cap rate of [\d.]+% is below 4\.5%, thin margins/.test(hi.w[0]),
     'A11 cash-on-cash 6.6% never reads as below 6%: only the cap rate is warned about (' + hi.w.join(' | ') + ')');
  const lo = W(deal({ nightly: 182 }));                              // every default: cash-on-cash 4.7%
  ok(Math.round(lo.m.coc * 10) / 10 === 4.7 && lo.m.cls === 'warm' && lo.w.length === 1 && lo.w[0] === 'Cash-on-cash of 4.7% is below the 6% starting target the full analyzer uses.',
     'A12 cash-on-cash 4.7% is warned about, although the engine calls the deal "Dig Deeper", not thin');
  ok(/label: 'Cash-on-Cash',\s+val: [^\n]*cClass\(coc, tgtCoc, tgtCoc \* 0\.75\)/.test(rentalSrc) && /label: 'Cap Rate',\s+val: [^\n]*cClass\(capRate, 6, 4\.5\)/.test(rentalSrc)
     && /capRate >= 4\.5\)/.test(rd('docs/src/js/strFinance.js')) && R.RF_STR_TARGET === 6 && R.RF_STR_CAP_MIN === 4.5,
     'A13 both thresholds are the analyzer\'s: its Cash-on-Cash figure is green only from the target up, its Cap Rate red below 4.5%');
  const bad = [], seen = { coc: 0, noCoc: 0, cap: 0, noCap: 0, just: 0 };
  for (let n = 60; n <= 320; n += 0.5) for (const rate of [0, 2, 6.75]) {
    const r = W(set(deal({ nightly: n }), { rate })), hasC = r.w.some((x) => /^Cash-on-cash/.test(x)), hasK = r.w.some((x) => /^Cap rate/.test(x));
    if (hasC !== (r.m.coc < 6) || hasK !== (r.m.capRate < 4.5) || r.w.some((x) => /^Cash-on-cash of 6% is below|^Cap rate of 4\.5% is below/.test(x))) bad.push(n + '@' + rate);
    seen[hasC ? 'coc' : 'noCoc']++; seen[hasK ? 'cap' : 'noCap']++; if (r.w.some((x) => /just under/.test(x))) seen.just++;
  }
  ok(bad.length === 0 && Object.values(seen).every((x) => x > 0), 'A14 over 1,563 deals each warning fires exactly below its threshold, and a value that rounds up to it reads "just under" (' + JSON.stringify(seen) + ')' + (bad.length ? ' — ' + bad.slice(0, 5).join(', ') : ''));
  const edge = W(deal({ nightly: 189.3 }));                          // 5.950%: rounds up to the target, and is still below it
  ok(edge.m.coc >= 5.95 && edge.m.coc < 6 && edge.w.length === 1 && edge.w[0] === 'Cash-on-cash of just under 6% is below the 6% starting target the full analyzer uses.',
     'A14b 5.96% is warned about (compared unrounded, as the analyzer does) and reads "just under 6%", never "6% is below 6%"');
  // Review L-2: negative percentages carry the app's true minus (format.js pct), as the analyzer shows them.
  const { pct } = await import('../docs/src/js/format.js');
  const neg = W(set(deal(), { occ: 1 })), all = neg.note + ' ' + neg.w.join(' ');
  ok(neg.m.coc < 0 && neg.m.capRate < 0 && neg.note.includes('cash-on-cash ' + pct(neg.m.coc) + ' at your high repair figure, cap rate ' + pct(neg.m.capRate)) && neg.w.length === 2
     && neg.w[0].startsWith('Cash-on-cash of ' + pct(neg.m.coc)) && neg.w[1].startsWith('Cap rate of ' + pct(neg.m.capRate)) && (all.match(/\u2212[\d.]+%/g) || []).length === 4 && !/-\d/.test(all),
     'A15 negative percentages read "\u2212", through the shared pct (' + neg.w[0].slice(0, 28) + ')');
}

console.log('— §B the defaults are the Short-Term analyzer\'s starting figures —');
{ const clr = mainSrc.slice(mainSrc.indexOf("['v-addr','v-city','v-state','v-county','v-zip','v-price','v-rent'].forEach"), mainSrc.indexOf("document.getElementById('self-manage-toggle').checked = false;"));
  const set = (id) => { const m = clr.match(new RegExp("document\\.getElementById\\('" + id + "'\\)\\.value\\s*=\\s*'?([\\d.,]+)'?;")); return m ? +m[1].replace(/,/g, '') : null; };
  const htmlVal = (id) => { const m = html.match(new RegExp('id="' + id + '"[^>]*value="([\\d.,]+)"')); return m ? +m[1].replace(/,/g, '') : null; };
  const D = Object.fromEntries(R.RF_ASSUMPTIONS.str.map((a) => [a.key, a.def]));
  const pmRule = /if \(!pmInput\.value \|\| \+pmInput\.value === 0\) pmInput\.value = 20;/.test(mainSrc) && set('v-pm') === 0;   // Clear & New: 0, then updateSelfManage → 20 (hired; STR-11)
  ok(D.down === set('v-down') && D.down === htmlVal('v-down') && D.occ === set('v-occ') && D.mgmt === set('v-mgmt') && pmRule && D.pm === 20 && D.points === htmlVal('v-points') && D.closing === htmlVal('v-cc') && D.points === 1 && D.closing === 2
     && D.tax === set('v-tax') && D.tax === htmlVal('v-tax') && R.rfAssumptions(R.rfSetField(deal(), 'price', null), 'str').find((a) => a.key === 'tax').value === 5500 && D.maint === set('v-maint') && D.furnish === set('v-furnish') && D.rate === set('v-interest-rate')
     && D.util === htmlVal('v-util') && D.hoa === htmlVal('v-hoa') && R.RF_STR_TARGET === set('v-target'),
     'B1 down 20%, rate 6.75%, occupancy 65%, platform 3%, manager 20%, taxes + insurance $5,500 (before a price), maintenance $3,000, utilities $0, HOA $0, furnishing $15,000, points 1%, closing 2%, target 6% — the analyzer\'s own (' + JSON.stringify(D) + ')');
  // Taxes + insurance once there is a price: the analyzer's own fill (main.js refreshRentalTax, C2 §4A F2), by its own estimator.
  const PT = await import('../docs/src/js/propertyTax.js');
  ok(/rental: \{ p: 'v', tax: null, basis: \['v-price'\],[^\n]*noteOnly: 'v-tax' \}/.test(mainSrc) && /const insPct = 1\.0, ins = value > 0 \? Math\.round\(value \* insPct \/ 100\) : 0;/.test(mainSrc)
     && /el\.value = \(t\.annual \+ ins\)\.toLocaleString\('en-US'\)/.test(mainSrc) && R.RF_STR_INS_PCT === 1 && /fallbackPct: RF_TAX_FALLBACK_PCT/.test(mainSrc.slice(mainSrc.indexOf('function refreshRentalTax'))),
     'B3 (the analyzer\'s rule, pinned) Short-Term fills Taxes + insurance with estimateInvestmentTax on the price + 1% of the price, while the investor has not entered their own');
  const LT = (await import('../docs/src/js/markets.js')).LTR_MARKETS;
  const bad = [];
  for (const price of [87500, 300000, 1234567]) {
    const want = (mk) => PT.estimateInvestmentTax({ value: price, market: mk, fallbackPct: R.RF_TAX_FALLBACK_PCT }).annual + Math.round(price * 0.01);
    const got = (s) => R.rfAssumptions(R.rfSetField(s, 'price', price), 'str').find((a) => a.key === 'tax').value;
    if (got(deal()) !== want(null)) bad.push('no market @' + price);
    for (const [id, m] of Object.entries(LT)) { if (m.taxRate == null) continue; const s = R.rfSetMarket(deal(), { id, label: m.name, taxRate: m.taxRate });
      if (got(s) !== want({ name: m.name, taxRate: m.taxRate })) bad.push(id + ' @' + price); }
  }
  ok(bad.length === 0, 'B4 Rapid Fire\'s Taxes + insurance default equals that fill — no market and every market with tax data, at three prices' + (bad.length ? ' — ' + bad.slice(0, 5).join(', ') : ''));
  ok(/occ\s*=\s*\(\+document\.getElementById\('v-occ'\)\.value \|\| 65\) \/ 100/.test(rentalSrc) && /rateRaw == null \|\| String\(rateRaw\)\.trim\(\) === '' \? 6\.75/.test(rentalSrc),
     'B2 the analyzer\'s own fallbacks are the same figures (occupancy 65%, rate 6.75%)'); }

console.log('— §C market starting figures: the analyzer\'s own, through one helper —');
{ const RN = await import('../docs/src/js/rental.js');
  const MK = await import('../docs/src/js/markets.js');
  const REG = { 'Southeast': [0.42, 0.60], 'South Central': [0.40, 0.58], 'Midwest': [0.35, 0.52], 'Mountain West': [0.46, 0.64], 'Pacific': [0.46, 0.64], 'Northeast': [0.38, 0.55] };
  // Independent oracle: the formula setRentalPreset used before this change (a3be5b1), with the same city / -str / region lookup.
  const oracle = (slug) => { const m = MK.STR_MARKETS[slug] || MK.STR_MARKETS[slug + '-str'];
    const r = m ? [m.occLow, m.occHigh] : REG[(MK.ALL_MARKETS.find((x) => x.id === slug) || {}).region] || REG.Southeast;
    return Math.round(((r[0] || 0.55) + (r[1] || 0.65)) / 2 * 100); };
  const ids = [...new Set([...Object.keys(MK.STR_MARKETS), ...MK.ALL_MARKETS.map((m) => m.id), 'no-such-market'])];
  const bad = ids.filter((id) => RN.strMarketStart(id).occPct !== oracle(id));
  ok(ids.length > 50 && bad.length === 0, 'C1 strMarketStart gives, for all ' + ids.length + ' market ids, exactly the occupancy setRentalPreset set before (no behaviour change)' + (bad.length ? ' — ' + bad.slice(0, 5).join(', ') : ''));
  ok(/export function setRentalPreset\(slug, el\) \{\n  if \(el\) el\.classList\.add\('slot-active'\);\n  _strMarketSlug = slug \|\| null;\n  \/\/ [^\n]*\n  const occ = strMarketStart\(slug\)\.occPct;/.test(rentalSrc),   // re-pinned 2026-12-21: + the market remembered for the occupancy call-out (STR-07)
     'C2 setRentalPreset takes its occupancy from strMarketStart — one helper for the analyzer and Rapid Fire');
  // The analyzer's preset on a stubbed form, and Rapid Fire's default, for the same market.
  const city = Object.keys(MK.STR_MARKETS)[0], regional = MK.ALL_MARKETS.map((m) => m.id).find((id) => !RN.hasCityStrData(id));
  const el = (v) => ({ value: v, dataset: {}, classList: { add() {} } });
  const form = { 'v-occ': el('65'), 'v-down': el('20'), 'v-mgmt': el('3') };
  const prevDoc = globalThis.document; globalThis.document = { getElementById: (id) => form[id] || null };
  const presetOcc = (id) => { form['v-occ'].value = '65'; RN.setRentalPreset(id, null); return +form['v-occ'].value; };
  const rfOcc = (id) => { const s = R.rfSetMarket(deal(), { id, label: 'Test, ST', str: RN.strMarketStart(id) }); return R.rfAssumptions(s, 'str').find((a) => a.key === 'occ'); };
  const both = [city, regional].map((id) => [id, presetOcc(id), rfOcc(id)]);
  globalThis.document = prevDoc;
  ok(both.every(([, p, a]) => p === a.value && a.tag === 'defaulted'), 'C3 Rapid Fire\'s default occupancy is the figure the analyzer\'s preset writes — city data and a regional market (' + both.map(([i, p]) => i + ' ' + p + '%').join(', ') + ')');
  ok(/^Market estimate: Test, ST · same starting figure as the full analyzer$/.test(both[0][2].note) && /^Market estimate: Test, ST \(regional figure\) · same starting figure/.test(both[1][2].note),
     'C4 the occupancy note says where it came from, and when it is a regional figure');
  const noMk = R.rfAssumptions(deal(), 'str').find((a) => a.key === 'occ');
  ok(noMk.value === 65 && noMk.note === R.RF_LABELS.dealfitDefault, 'C5 no market selected: 65%, labelled as DealFit\'s default (as the analyzer starts)');
  const st = RN.strMarketStart(city), hs = R.rfSetMarket(deal(), { id: city, label: 'Myrtle Beach, SC', str: st });
  ok(R.rfStrHint(hs) === 'Market range: $' + st.adrLow.toLocaleString('en-US') + '–$' + st.adrHigh.toLocaleString('en-US') + ' a night (est.) · Myrtle Beach, SC' && R.rfStrHint(deal()) === null
     && R.rapidFireModel(R.rfSetField(hs, 'nightly', null)).need.includes('nightly'),
     'C6 the market\'s nightly range is a hint under the field — never a value: with no rate the screen still asks for one');
  ok(R.rfSetMarket(deal(), { id: 'x', label: 'X', str: { occPct: 0, adrLow: 300, adrHigh: 200 } }).market.strOccPct === null
     && R.rfSetMarket(deal(), { id: 'x', label: 'X', str: { occPct: 'abc' } }).market.strAdr === null, 'C7 an unusable market figure is dropped (the default applies), never shown'); }

console.log('— §D prompts, malformed entries, explicit zero —');
{ ok(R.rapidFireModel(deal({ nightly: null })).prompts[0] === 'Enter the expected nightly rate to see Short-Term results.', 'D1 no nightly rate: the screen asks for it');
  ok(R.rapidFireModel(R.rfSetStrMode(deal(), 'monthly')).prompts[0] === 'Enter the expected gross monthly revenue to see Short-Term results.', 'D2 monthly entry with no revenue: asks for it (the nightly rate is not used)');
  ok(!R.rapidFireModel(deal({ nightly: 0 })).ready && R.rapidFireModel(deal({ nightly: 0 })).need.includes('nightly'), 'D3 a $0 nightly rate is not revenue: it still asks');
  let s = deal(); const r = R.rfReadMoney('250k'); s = R.rfSetField(s, 'nightly', r.value, r.invalid);
  ok(r.invalid && /^Nightly rate: Not a valid dollar amount/.test(R.rapidFireModel(s).prompts[0]), 'D4 "250k" is not a dollar amount: named, never a number (the app\'s F-3 rule)');
  ok(R.rapidFireModel(deal({ repLow: 0, repHigh: 0 })).ready && !val(R.rapidFireModel(deal({ repLow: 0, repHigh: 0 })), 'cash').isRange, 'D5 repairs of $0 are an answer (enter 0 if none), not a gap');
  const refused = ['down', 'occ', 'mgmt'].map((k) => { const t = R.rfSetOverride(deal(), 'str', k, 0); const a = R.rfAssumptions(t, 'str').find((x) => x.key === k); return a.bad && a.tag === 'defaulted' && !(k in t.overrides.str); });
  ok(refused.every(Boolean) && R.rfBounds('occ', '%')[0] === 1 && R.rfBounds('down', '%')[0] === 1 && R.rfBounds('mgmt', '%')[0] === 0.1,
     'D6 a 0 the analyzer would read as "use its default" — down payment, occupancy, platform fee — is not applied (shown as such); the default stays');
  const kept = ['pm', 'rate', 'tax', 'maint', 'util', 'hoa', 'furnish'].every((k) => { const t = R.rfSetOverride(deal(), 'str', k, 0); return t.overrides.str[k] === 0; });
  ok(kept, 'D7 a 0 the analyzer can hold — a 0% manager (self-managed), a 0% rate, $0 amounts — is applied as the investor\'s own');
  ok(R.rfSetOverride(deal(), 'str', 'occ', 101).badOverrides.str.occ === true, 'D8 occupancy above 100% is refused'); }

console.log('— §E switching never clears a field —');
{ let s = deal({ strRev: 4800, rent: 2100, arv: 350000 });
  s = R.rfSetStrategy(s, 'hold'); s = R.rfSetStrategy(s, 'flip'); s = R.rfSetStrategy(s, 'str');
  s = R.rfSetStrMode(s, 'monthly'); s = R.rfSetStrMode(s, 'nightly');
  ok(s.nightly === 250 && s.strRev === 4800 && s.rent === 2100 && s.arv === 350000 && s.strMode === 'nightly', 'E1 strategy and revenue entry switch back and forth with every figure kept');
  const hold = (x) => JSON.stringify(R.rapidFireModel(R.rfSetStrategy(x, 'hold')).results);
  ok(hold(deal({ rent: 2000 })) === hold(deal({ rent: 2000, nightly: 999, strRev: 9999 })), 'E2 the Short-Term figures do not touch the Hold results (or any other path)');
  ok(R.rfPath(R.rfSetStrategy(R.rfInitialState(), 'str')) === 'str' && R.rfPath(R.rfSetStrategy(R.rfInitialState(), 'bogus')) === 'flip', 'E3 rfPath: str; an unknown strategy is still Fix & Flip'); }

console.log('— §F the carry-over —');
{ const c = R.rfCarryOver(deal());
  ok(c.type === 'rental' && c.page === 'rental' && c.view === 'str', 'F1 the Short-Term analyzer: saved-deal type "rental", page Rentals, sub-view Short-Term');
  ok(JSON.stringify(c.fields) === JSON.stringify({ 'v-price': 300000, 'v-rent': 91250, 'v-occ': 65, 'v-rehab': 20000 }) && c.assumed['v-occ'] === true,
     'F2 price, annual revenue at 100% occupancy ($250 × 365), occupancy and the high repair estimate (RF-10: the analyzer has a repairs box now); a DEFAULT occupancy is written as a default, not the investor\'s');
  const e = R.rfCarryOver(R.rfSetOverride(deal(), 'str', 'occ', 72));
  ok(e.fields['v-occ'] === 72 && e.assumed['v-occ'] === false && e.exactFields['v-occ'], 'F3 an entered occupancy is the investor\'s own, written as entered');
  const mo = R.rfCarryOver(R.rfSetStrMode(deal({ strRev: 4500 }), 'monthly'));
  ok(mo.fields['v-rent'] === 54000 && mo.fields['v-occ'] === 100 && mo.assumed['v-occ'] === false, 'F4 monthly revenue: twelve months at 100% occupancy, as the investor\'s entry');
  const cash = R.rfCarryOver(R.rfSetFinanced(R.rfSetOverride(deal(), 'str', 'down', 30), 'str', false));
  ok(cash.fields['v-down'] === 100 && !('v-down' in cash.assumptionFields), 'F5 all cash: 100% down is written (the analyzer has no all-cash switch); an entered down payment does not overwrite it');
  let s = deal(); for (const [k, v] of Object.entries({ rate: 7.125, mgmt: 4, pm: 0, maint: 2500, util: 1800, hoa: 150, furnish: 0, tax: 6200 })) s = R.rfSetOverride(s, 'str', k, v);
  const ac = R.rfAssumptionCarry(s, 'str'), ex = R.rfExpenseCarry(s, 'str'), cc = R.rfCarryOver(s);
  ok(JSON.stringify(ac) === JSON.stringify({ 'v-interest-rate': { value: 7.125, exact: true }, 'v-mgmt': { value: 4, exact: true }, 'v-pm': { value: 0, exact: true },
       'v-maint': { value: 2500, exact: false }, 'v-util': { value: 1800, exact: false }, 'v-hoa': { value: 150, exact: false }, 'v-furnish': { value: 0, exact: false } })
     && JSON.stringify(ex) === JSON.stringify({ 'v-tax': 6200 }) && cc.toggles['self-manage-toggle'] === true,
     'F6 only ENTERED assumptions carry (percents as typed); taxes + insurance only if entered; a 0% manager turns the analyzer\'s self-manage switch on');
  ok(JSON.stringify(R.rfAssumptionCarry(deal(), 'str')) === '{}' && JSON.stringify(R.rfExpenseCarry(deal(), 'str')) === '{}' && JSON.stringify(R.rfCarryOver(deal()).toggles) === '{}',
     'F7 an untouched screen carries no assumption: the analyzer starts from the same figures');
  ok(JSON.stringify(c.fresh) === '["v-util"]', 'F8 owner-paid utilities start at the form\'s own $0 in every new draft (Clear & New Deal restores that field too: main.js resetAnalyzerProtection)');
  ok(/rental: \[[\s\S]{0,900}?\['v-util','util','\$'\]/.test(mainSrc) && /function resetAnalyzerProtection\(type\) \{\n  const ids = \(REVIEW_FIELDS\[type\][\s\S]{0,1400}?el\.value = el\.defaultValue != null \? String\(el\.defaultValue\) : '';/.test(mainSrc),
     'F8b the analyzer\'s own Clear & New Deal restores owner-paid utilities to the form\'s $0 (review I-2: every reviewed field, by resetAnalyzerProtection)');
  // Re-pinned 2026-12-21 (RF-10, RF-02): repairs DO carry now, so there is no "left out" line; the note is one line.
  ok(c.note === 'Carries your price, revenue, occupancy and high repair estimate. Taxes and insurance carry only if you entered them here.'
     && c.pageNote === 'From Rapid Fire: your high repair estimate ($20,000) is in Repairs / make-ready below.' && R.rfCarryOver(deal({ repLow: 0, repHigh: 0 })).pageNote === ''
     && R.rfCarryOver(deal({ repLow: 0, repHigh: 0 })).note === 'Carries your price, revenue, occupancy. Taxes and insurance carry only if you entered them here.',
     'F9 the transfer note says what carries, repairs included; the analyzer\'s "from Rapid Fire" line says where the repair figure went (no line when repairs are $0)'); }

console.log('— §G the transfer through the real view code, on a simulated page —');
{ class FE {
    constructor(id, o = {}) { Object.assign(this, { id, tagName: 'INPUT', type: 'text', value: '', defaultValue: '', checked: false, hidden: false, textContent: '', dataset: {}, _h: {}, ...o }); }
    addEventListener(t, f) { (this._h[t] || (this._h[t] = [])).push(f); }
    dispatchEvent(e) { (this._h[e.type] || []).forEach((f) => f(e)); return true; }
    setAttribute() {} removeAttribute() {}
  }
  const els = {};
  const STR = ['v-addr', 'v-city', 'v-state', 'v-county', 'v-zip', 'v-ptype', 'v-units', 'v-price', 'v-down', 'v-rent', 'v-occ', 'v-mgmt', 'v-pm', 'v-tax', 'v-maint', 'v-util', 'v-hoa', 'v-furnish', 'v-target', 'v-interest-rate', 'v-rehab', 'v-points', 'v-cc', 'rental-deal-name', 'rental-notes'];
  const HTML_DEF = { 'v-down': '20', 'v-occ': '65', 'v-mgmt': '3', 'v-pm': '0', 'v-tax': '5,500', 'v-maint': '3,000', 'v-util': '0', 'v-hoa': '0', 'v-furnish': '15,000', 'v-target': '6', 'v-interest-rate': '6.75', 'v-points': '1', 'v-cc': '2' };
  for (const id of STR) els[id] = new FE(id, { value: HTML_DEF[id] || '', defaultValue: HTML_DEF[id] || '' });
  els['v-ptype'] = new FE('v-ptype', { tagName: 'SELECT', value: '', options: [{ value: '', defaultSelected: true }, { value: 'SFR' }] });
  els['self-manage-toggle'] = new FE('self-manage-toggle', { type: 'checkbox' });
  const form = [...STR.map((id) => els[id]), els['self-manage-toggle']];
  els['rental-view-str'] = { querySelectorAll: () => form };
  for (const id of ['rf-price', 'rf-rep-low', 'rf-rep-high', 'rf-arv', 'rf-rent', 'rf-nightly', 'rf-str-rev', 'rf-occ', 'rf-carried-rental', 'rf-replace-text']) els[id] = new FE(id);
  globalThis.document = { getElementById: (id) => els[id] || null, activeElement: null };
  const V = await import('../docs/src/js/rapidFireView.js');
  const log = { clear: 0, modal: [], pages: [], views: [], selfManage: 0 };
  let reviewing = null;
  // A stand-in for main.js clearNewDeal('rental') over these controls: it resets them to their values (updateSelfManage then
  // makes the 0% manager field 8%), ends a review, saves nothing. The real one restores v-util too (F8b); this one leaves it
  // on purpose, so G2 proves the transfer's own reset.
  const clear = () => { log.clear++; reviewing = null; V.rfForgetCarry('rental');
    for (const id of STR) { if (id === 'v-util') continue; els[id].value = HTML_DEF[id] || ''; els[id].dataset = {}; }
    els['v-pm'].value = '20'; els['self-manage-toggle'].checked = false; };
  els['self-manage-toggle'].addEventListener('change', () => { log.selfManage++; if (els['self-manage-toggle'].checked) els['v-pm'].value = '0'; });   // main.js updateSelfManage
  V.initRapidFire({ showPage: (p) => log.pages.push(p), switchRentalView: (v) => log.views.push(v), refreshMask: () => {}, clearDeal: (t) => { if (t === 'rental') clear(); },
    reviewing: (t) => (t === 'rental' ? reviewing : null), openModal: (id) => log.modal.push('open:' + id), closeModal: (id) => log.modal.push('close:' + id), getMarket: () => null });
  const type = (id, v) => { els[id].value = v; els[id].dispatchEvent(new Event('input')); };
  V.rfUiSetStrategy('str');
  type('rf-price', '300,000'); type('rf-rep-low', '10,000'); type('rf-rep-high', '20,000'); type('rf-nightly', '250');
  els['v-util'].value = '2,400';   // a previous deal's utilities
  let r = V.rfOpenFullAnalyzer();
  ok(r.status === 'opened' && r.page === 'rental' && r.view === 'str' && log.clear === 1 && log.pages.at(-1) === 'rental' && log.views.at(-1) === 'str' && log.modal.length === 0,
     'G1 a first transfer into a blank Short-Term analyzer starts a new draft and opens Rentals › Short-Term, no question');
  ok(els['v-price'].value === '300,000' && els['v-rent'].value === '91,250' && els['v-occ'].value === '65' && els['v-down'].value === '20' && els['v-tax'].value === '5,500' && els['v-util'].value === '0'
     && els['v-rehab'].value === '20,000' && els['v-points'].value === '1' && els['v-cc'].value === '2',
     'G2 price, revenue $91,250, occupancy 65% and the high repair estimate written; every other figure is the analyzer\'s own starting one — utilities back to $0');
  ok(els['v-price'].dataset.userEdited === '1' && els['v-rent'].dataset.rfCarried === '1' && !els['v-occ'].dataset.userEdited,
     'G3 price and revenue are the investor\'s (a market preset cannot replace them); the default occupancy is not (the preset may set the same market figure)');
  ok(els['rf-carried-rental'].textContent === 'From Rapid Fire: your high repair estimate ($20,000) is in Repairs / make-ready below.' && !els['rf-carried-rental'].hidden, 'G4 the analyzer says where the repair figure went (re-pinned 2026-12-21, RF-10: repairs are carried, no longer left out)');
  els['v-addr'].value = '6001 S Kings Hwy'; els['v-addr'].dataset.rfInvestor = '1';
  r = V.rfOpenFullAnalyzer();
  ok(r.status === 'confirm' && els['v-addr'].value === '6001 S Kings Hwy' && log.clear === 1
     && /^The Short-Term Rental analyzer holds details you entered\. Starting a new analysis there replaces them; anything you haven’t saved will be lost\. Saved deals are never changed\.$/.test(els['rf-replace-text'].textContent),
     'G5 after the investor typed in the analyzer, it asks first and changes nothing yet');
  ok(V.rfCancelReplace().status === 'cancelled' && els['v-addr'].value === '6001 S Kings Hwy' && log.clear === 1, 'G6 Cancel keeps everything');
  reviewing = 'Beach house';
  r = V.rfOpenFullAnalyzer();
  ok(r.status === 'confirm' && r.reviewing && /^This ends your review of “Beach house” in Short-Term Rental without changing the saved deal\./.test(els['rf-replace-text'].textContent),
     'G7 a saved-deal review in the analyzer: it asks, and says the saved deal is not changed');
  els['modal-rf-replace'] = null;
  r = V.rfConfirmReplace();
  ok(r.status === 'opened' && log.clear === 2 && reviewing === null && els['v-addr'].value === '', 'G8 Start new analysis: a new draft (the review ended, nothing saved); the typed address is gone');
  // Entered assumptions: a 0% manager, a 72% occupancy, 7.125% rate, $1,800 utilities.
  type('rf-occ', '72');
  const st = V.rapidFireState();
  ok(st.overrides.str.occ === 72, 'G9 the occupancy field beside the nightly rate is the Short-Term occupancy assumption');
  r = V.rfOpenFullAnalyzer();
  ok(r.status === 'opened' && els['v-occ'].value === '72' && els['v-occ'].dataset.userEdited === '1', 'G10 an entered occupancy is written as the investor\'s own');
  type('rf-occ', '');
  ok(V.rapidFireState().overrides.str.occ === undefined, 'G11 clearing the occupancy field returns to the default'); }

console.log('— §H the analyzer itself computes what the screen showed —');
{ // rental.js analyzeRental, run on a stubbed page holding exactly what the transfer writes + the analyzer's own starting figures.
  const RN = await import('../docs/src/js/rental.js');
  const make = (values) => {
    const node = (id) => ({ id, value: values[id] === true ? 'on' : values[id] ?? '', checked: values[id] === true, style: {}, dataset: {}, textContent: '', innerHTML: '', className: '',
      classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, setAttribute() {}, getAttribute: () => null, removeAttribute() {}, scrollIntoView() {},
      querySelector: () => null, querySelectorAll: () => [], appendChild() {}, closest: () => null, focus() {}, validity: { badInput: false },
      addEventListener() {}, removeEventListener() {}, insertAdjacentHTML() {}, remove() {}, parentNode: null });
    const nodes = {};
    return { getElementById: (id) => nodes[id] || (nodes[id] = node(id)), querySelector: () => null, querySelectorAll: () => [], createElement: () => node('x'), body: node('body') };
  };
  const analyzer = (vals) => {
    const prev = globalThis.document; globalThis.document = make({ 'v-down': '20', 'v-occ': '65', 'v-mgmt': '3', 'v-pm': '20', 'v-points': '1', 'v-cc': '2', 'v-tax': fill(vals['v-price']), 'v-maint': '3,000', 'v-util': '0', 'v-hoa': '0', 'v-furnish': '15,000', 'v-target': '6', 'v-interest-rate': '6.75', 'v-addr': '', ...vals });
    try { RN.analyzeRental(); return RN.getLastRentalResult(); } finally { globalThis.document = prev; }
  };
  const fmt = (v, exact) => (exact ? String(v) : Math.round(v).toLocaleString('en-US'));
  // the analyzer's own Taxes + insurance fill on the written price (refreshRentalTax, no market): tax estimate + 1%
  const PT = await import('../docs/src/js/propertyTax.js');
  const fill = (p) => { const v = +String(p).replace(/,/g, ''); return (PT.estimateInvestmentTax({ value: v, market: null, fallbackPct: 1.25 }).annual + Math.round(v / 100)).toLocaleString('en-US'); };
  const written = (s) => { const c = R.rfCarryOver(s), out = {};
    for (const [id, v] of Object.entries(c.fields)) out[id] = fmt(v, c.exactFields && c.exactFields[id]);
    for (const [id, v] of Object.entries(R.rfExpenseCarry(s, 'str'))) out[id] = fmt(v);
    for (const [id, a] of Object.entries(R.rfAssumptionCarry(s, 'str'))) out[id] = fmt(a.value, a.exact);
    if (c.toggles['self-manage-toggle']) { out['self-manage-toggle'] = true; out['v-pm'] = '0'; }   // main.js updateSelfManage: switch on, fee 0
    return out; };
  const cases = {
    'nightly $250, defaults': deal(),
    'monthly $4,500': R.rfSetStrMode(deal({ strRev: 4500 }), 'monthly'),
    'all cash': R.rfSetFinanced(deal(), 'str', false),
    'every assumption entered': (() => { let s = deal({ nightly: 189.5 }); for (const [k, v] of Object.entries({ rate: 7.125, occ: 58, mgmt: 4, pm: 0, tax: 6200, maint: 2500, util: 1800, hoa: 150, furnish: 9000, down: 25 })) s = R.rfSetOverride(s, 'str', k, v); return s; })(),
  };
  const bad = [];
  for (const [name, s] of Object.entries(cases)) {
    const m = R.rapidFireModel(s), res = analyzer(written(s));
    const sameDscr = val(m, 'dscr') == null ? !(res && res.debt > 0) : res && Math.abs(res.dscr - val(m, 'dscr').low) < 1e-9;
    if (!res || Math.abs(res.cashflow - val(m, 'cashflowYr').low) > 1e-6 || !sameDscr) bad.push(name);
    if (res && Math.abs(res.downAmt - val(m, 'cash').high) > 1e-6) bad.push(name + ' (cash)');   // re-pinned 2026-12-21: the transfer carries the HIGH repair estimate into the analyzer's repairs box
    if (res && Math.abs(res.coc - R.rfRunStr(s, m.repHigh).m.coc) > 1e-9) bad.push(name + ' (cash-on-cash)');
  }
  ok(bad.length === 0, 'H1 for four deals (nightly, monthly, all cash, every assumption entered), the analyzer\'s own analyzeRental on what the transfer writes gives the screen\'s annual cash flow, DSCR, cash invested (at the high repair figure) and cash-on-cash exactly' + (bad.length ? ' — ' + bad.join(', ') : '')); }

console.log('— §I compliance —');
{ const strCopy = [code.slice(code.indexOf('str: ['), code.indexOf('brrrr: [')), code.slice(code.indexOf("} else if (path === 'str')"), code.indexOf('} else {', code.indexOf("} else if (path === 'str')"))),
                   code.slice(code.indexOf("if (path === 'str') {", code.indexOf('export function rfCarryOver')), code.indexOf("if (path === 'hold') {", code.indexOf('export function rfCarryOver'))),
                   page.slice(page.indexOf('id="rf-str-fields"'), page.indexOf('id="rf-prompt"'))].join('\n');
  ok(strCopy.length > 2000 && !/you qualify|qualif|pre-?approv|approved|guarantee|loan offer|we can (get|fund)|funding priority|lender will/i.test(strCopy), 'I1 no qualification, approval, guarantee or funding-promise language in the Short-Term copy');
  ok(R.RF_RESULT_LABELS.str.every(([, l]) => /^Estimated /.test(l)) && /Nightly rate <span>\(est\.\)<\/span>/.test(page) && /Gross monthly revenue <span>\(est\., booked\)<\/span>/.test(page)
     && /a night \(est\.\)/.test(src) && R.RF_ASSUMPTIONS.str.find((a) => a.key === 'down').note === R.RF_LABELS.ltv && R.RF_ASSUMPTIONS.str.find((a) => a.key === 'rate').note === R.RF_LABELS.rate,
     'I2 every figure reads as an estimate; the financing rows carry "illustrative modeling assumption" / "not a market quote"');
  ok(/Estimate only — not a loan offer, approval, or guarantee of terms\./.test(page) && /Clear Path Capital is a broker; final terms come from the lender\./.test(page), 'I3 the screen\'s broker disclosure is unchanged and covers the new path'); }

console.log('— §J the screen —');
{ ok(/id="rf-s-str" value="str" onchange="rfSetStrategy\('str'\)"><span>Short-Term<\/span>/.test(page) && /<fieldset class="rf-seg rf-seg3">/.test(page) && /\.rf-seg\.rf-seg3\{grid-template-columns:1fr 1fr 1fr\}/.test(css),
     'J1 a third strategy, Short-Term, in the same segmented control (three columns)');
  ok(/id="rf-str-mode-nightly"[^>]*checked onchange="rfSetStrMode\('nightly'\)"/.test(page) && /id="rf-str-mode-monthly"[^>]*onchange="rfSetStrMode\('monthly'\)"/.test(page)
     && /id="rf-nightly"[^>]*data-currency/.test(page) && /id="rf-str-rev"[^>]*data-currency/.test(page) && /id="rf-occ"/.test(page) && /<div class="rf-str" id="rf-str-fields" hidden>/.test(page),
     'J2 nightly rate + occupancy, or gross monthly revenue (money fields use the app\'s currency mask)');
  const strView = html.slice(html.indexOf('<div id="rental-view-str">'), html.indexOf('<!-- /rental-view-str -->'));
  ok(/<p class="rf-carried" id="rf-carried-rental" role="status" hidden><\/p>/.test(strView), 'J3 the Short-Term analyzer has its "from Rapid Fire" line');
  ok(/rfSetStrMode: rfUiSetStrMode,/.test(mainSrc) && /import \{ initRapidFire, openRapidFire, rfUiSetStrategy, rfUiSetBrrrr, rfUiSetStrMode,/.test(mainSrc)
     && /str: \(\(\) => \{ try \{ return strMarketStart\(id\); \} catch \{ return null; \} \}\)\(\)/.test(mainSrc), 'J4 main.js exposes the revenue switch and gives Rapid Fire the Short-Term market starting figures');
  ok((html.match(/<span class="rf-entry-sub">New here\? Check a flip, a long-term or a short-term rental in seconds<\/span>/g) || []).length === 2 && /Screen a deal as a flip, a long-term or a short-term rental in seconds\. Estimates only\./.test(page),
     'J6 both Rapid Fire cards and the screen\'s lede name short-term rentals');
  ok(/rental: 'rental-view-str'/.test(viewSrc) && /rental: 'Short-Term Rental'/.test(viewSrc) && /_lastCarry\.rental\)\) \{ rfReturn\(\); return; \}/.test(viewSrc), 'J5 the view knows the Short-Term analyzer, and the Rentals card returns from it'); }

console.log('\nrfstr: ' + pass + ' passed, ' + fail + ' failed');
if (fail) process.exit(1);
