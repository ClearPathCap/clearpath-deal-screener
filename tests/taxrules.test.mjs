// DF-TAX-AUDIT (2026-12-11) — state-rule text corrections for TN, WY, OK, OH, IA, MN.
// Run: node --import ./tests/_hooks/register-stubs.mjs tests/taxrules.test.mjs
// Every expected fact below is written from the official source named beside it, not read back from propertyTax.js.
// The corrections change wording and (WY only) the owner-vs-investor class. No rate, no market figure and not the 1.25%
// fallback may move: those are pinned here with figures computed independently.
const PT = await import('../docs/src/js/propertyTax.js');
const { RF_TAX_FALLBACK_PCT } = await import('../docs/src/js/rapidFire.js');

let pass = 0, fail = 0;
const ok = (c, name) => { if (c) pass++; else { fail++; console.log('FAIL', name); } };
const R = PT.STATE_TAX_RULES;

// ── R. Corrected rule texts (official sources) ────────────────────────────────────────────────────────────────────
// TN Const. Art. II §28: residential 25%; industrial and commercial 40% (a rental with 2+ units is commercial; AG op 17-032).
ok(R.TN && R.TN[0] === 'same' && /25%/.test(R.TN[1]) && /2–4 units/.test(R.TN[1]) && /40%/.test(R.TN[1]),
   'R1 TN: single-unit home 25% either way; a 2–4 unit rental is commercial at 40%');
// WY 2025 SF0069 (W.S. 39-11-105): from tax year 2026 a 25% exemption on the first $1,000,000 of an owner-occupied residence.
ok(R.WY && R.WY[0] === 'higher' && /2026/.test(R.WY[1]) && /25%/.test(R.WY[1]) && /\$1 million/.test(R.WY[1]),
   'R2 WY: owner\'s home 25% exemption on the first $1 million from tax year 2026, so investment property pays more');
// OK Const. Art. X §8B (homestead 3%) and §8C (other property 5%); a transfer of ownership resets the value.
ok(R.OK && R.OK[0] === 'higher' && /3%/.test(R.OK[1]) && /5%/.test(R.OK[1]) && /rentals included/.test(R.OK[1]) && /sale resets/.test(R.OK[1]),
   'R3 OK: homestead cap 3%, other property (rentals included) 5%, a sale resets the value');
// OH ORC 323.152(B)(2) (eff. 2026-09-23): owner-occupancy credit 5.70% → 8.92% → 12.15% → 15.38%;
// ORC 319.302(C)(2) (HB 186, eff. 2026-03-20): residential (incl. leased 1–3 family) nonbusiness credit phases to zero.
ok(R.OH && R.OH[0] === 'higher' && /5\.70%/.test(R.OH[1]) && /15\.38%/.test(R.OH[1]) && /1–3 family/.test(R.OH[1]) && !/2\.5%/.test(R.OH[1]),
   'R4 OH: owner-occupancy credit 5.70% (TY2026) to 15.38%; rental credit phasing out; the old 2.5% text is gone');
// IA SF 2472 (2026), Iowa DOR: homestead credit replaced by an exemption of 10% of taxable value, $5,500 minimum, $20,000 maximum, AY2026.
ok(R.IA && R.IA[0] === 'higher' && /10%/.test(R.IA[1]) && /\$5,500/.test(R.IA[1]) && /\$20,000/.test(R.IA[1]) && /2026/.test(R.IA[1]) && !/credit/.test(R.IA[1]),
   'R5 IA: homestead exemption 10% of taxable value ($5,500–$20,000) from assessment year 2026, not a credit');
// MN Stat. 273.13 subd. 25(c): 4bb single-unit non-homestead has the same rates as 1a; subd. 25(b): 4b 2–3 units 1.25%;
// subd. 35: market value exclusion for homesteads only, at most $38,000.
ok(R.MN && R.MN[0] === 'higher' && /\$38,000/.test(R.MN[1]) && /same class rate/.test(R.MN[1]) && /1\.25%/.test(R.MN[1]) && !/lower class rate and/.test(R.MN[1]),
   'R6 MN: single-unit rental same class rate as a homestead; exclusion (up to $38,000) homestead-only; 2–3 units 1.25%');

// ── K. Calculation impact: none. Rates and the fallback are unchanged (independent figures) ───────────────────────────
ok(RF_TAX_FALLBACK_PCT === 1.25, 'K1 the flat fallback is still 1.25%');
const v = 200000;
const { LTR_MARKETS } = await import('../docs/src/js/markets.js');
const mkOf = (slug) => LTR_MARKETS[slug] ? { name: LTR_MARKETS[slug].name, taxRate: LTR_MARKETS[slug].taxRate } : null;
// TN and OH have DealFit market tax rates (Nashville 0.56%, Columbus 1.62% — markets.js, unchanged by this wave).
for (const [st, city, slug, rate] of [['TN', 'Franklin', 'nashville-tn', 0.0056], ['OH', 'Dublin', 'columbus-oh', 0.0162]]) {
  const e = PT.estimateInvestmentTax({ state: st, city, value: v, market: mkOf(slug), fallbackPct: 1.25 });
  ok(e.method === 'market' && e.rate === rate && e.annual === Math.round(v * rate), `K2 ${st}: the same-state market rate ${rate} is used unchanged (${Math.round(v * rate)} a year on ${v})`);
  ok(e.flag === (st === 'TN' ? null : 'likely-understated') && (st === 'TN' || /Likely LOW/.test(e.text)), `K3 ${st}: flag ${st === 'TN' ? 'none (same treatment for a single unit)' : 'likely LOW'}`);
}
// MN, IA and OK markets carry no tax rate in DealFit: the 1.25% placeholder applies, always flagged, with the corrected text.
for (const [st, city, slug, re] of [['MN', 'Edina', 'minneapolis-mn', /\$38,000/], ['IA', 'Ankeny', 'des-moines-ia', /\$20,000/], ['OK', 'Broken Arrow', 'tulsa-ok', /3% a year/]]) {
  const e = PT.estimateInvestmentTax({ state: st, city, value: v, market: mkOf(slug) || { name: city + ' ' + st, taxRate: null }, fallbackPct: 1.25 });
  ok(e.method === 'fallback' && e.annual === 2500 && e.flag === 'unreviewed' && re.test(e.text), `K2 ${st}: 1.25% placeholder ($2,500 on ${v}), flagged, corrected rule text shown`);
}
// WY has no DealFit market: the 1.25% placeholder applies, always flagged, with the corrected rule text.
const wy = PT.estimateInvestmentTax({ state: 'WY', city: 'Cheyenne', value: v, market: null, fallbackPct: 1.25 });
ok(wy.method === 'fallback' && wy.annual === 2500 && wy.flag === 'unreviewed' && /25% exemption/.test(wy.text), 'K4 WY: $2,500 placeholder on $200,000 (1.25%), flagged, corrected rule text shown');
// Permanent regression: Rock Hill, SC with the Charlotte market — York County 6% × 425.0 mills = $3,443 on $135,000.
const rh = PT.estimateInvestmentTax({ state: 'SC', city: 'Rock Hill', value: 135000, market: { name: 'Charlotte NC', taxRate: 0.0083 }, fallbackPct: 1.25 });
ok(rh.method === 'jurisdiction' && rh.annual === 3443 && rh.flag === null, 'K5 Rock Hill, SC (Charlotte market) still $3,443 a year on $135,000');
// Only the six named states changed: every other state's class is as before.
const BEFORE = { SC: 'higher', NC: 'same', TX: 'higher', FL: 'higher', GA: 'higher', AL: 'higher', MS: 'higher', MI: 'higher', IN: 'higher', IL: 'higher', LA: 'higher',
  ID: 'higher', NY: 'higher', AZ: 'higher', UT: 'higher', NV: 'higher', AR: 'higher', PA: 'higher', MD: 'higher', CA: 'higher', WI: 'higher', NM: 'higher',
  VA: 'same', CO: 'same', MO: 'same', KS: 'same', KY: 'same', NE: 'same', WA: 'same', OR: 'same', CT: 'same', NJ: 'same', MA: 'higher' };
const moved = Object.entries(BEFORE).filter(([s, c]) => !R[s] || R[s][0] !== c).map(([s]) => s);
ok(moved.length === 0 && Object.keys(R).length === 39, 'K6 the other 33 states keep their class; 39 states reviewed (' + (moved.join(', ') || 'none moved') + ')');

console.log(`taxrules: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
