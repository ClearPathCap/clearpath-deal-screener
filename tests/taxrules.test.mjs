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
ok(R.TN && R.TN[0] === 'same' && /25%/.test(R.TN[1]) && /two or more rental units/.test(R.TN[1]) && /40%/.test(R.TN[1]),
   'R1 TN: single-unit home 25% either way; residential property with two or more rental units is commercial at 40%');
// WY 2025 SF0069 (W.S. 39-11-105): from tax year 2026 a 25% exemption on the first $1,000,000 of an owner-occupied residence.
ok(R.WY && R.WY[0] === 'higher' && /2026/.test(R.WY[1]) && /25%/.test(R.WY[1]) && /\$1 million/.test(R.WY[1]) && /at least 8 months/.test(R.WY[1]),
   'R2 WY: owner\'s home 25% exemption on the first $1 million from tax year 2026, so investment property pays more');
// OK Const. Art. X §8B (homestead 3%) and §8B (other property 5%; both caps are in §8B); a transfer of ownership resets the value.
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
ok(R.MN && R.MN[0] === 'higher' && /\$38,000/.test(R.MN[1]) && /single-unit long-term rental has the same class rate/.test(R.MN[1]) && /short-term rental or a 2–3 unit rental has a 1\.25% class rate/.test(R.MN[1]) && !/lower class rate and/.test(R.MN[1]),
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


// ── S. Six incomplete texts completed (official sources read 2026-12-11) ───────────────────────────────────────────────
// MO SB 3 (2025 1st Ex. Sess.) s137.1120: county-adopted credit for resident owners of a homestead, frozen (0%) or 5%/CPI.
ok(R.MO && R.MO[0] === 'same' && /19%/.test(R.MO[1]) && /homestead credit/.test(R.MO[1]) && /greater of 5% or inflation/.test(R.MO[1]) && /rental’s is not/.test(R.MO[1]), 'S1 MO: 19% either way; the 2026 county homestead credit is owner-only');
// NV Clark County Assessor (NRS 361.4723): 3% cap on the owner's primary residence and on low-income-rent rentals (affidavit); up to 8% otherwise.
ok(R.NV && R.NV[0] === 'higher' && /3%/.test(R.NV[1]) && /low-income rent limits/.test(R.NV[1]) && /8%/.test(R.NV[1]), 'S2 NV: 3% cap also for low-income-rent rentals; other rentals up to 8%');
// IN DLGF fact sheet (Nov 2025): caps 1% homestead / 2% residential; DLGF memo 2026-05-27 (IC 6-1.1-12-47): 2% properties deduct 6% (2025 pay 2026) … 33.4% (2030 pay 2031).
ok(R.IN && R.IN[0] === 'higher' && /2% tax cap/.test(R.IN[1]) && /6% of assessed value/.test(R.IN[1]) && /33\.4%/.test(R.IN[1]), 'S3 IN: rentals 2% cap and a 6% → 33.4% deduction');
// LA Const. Art. VII s20(A)(9): not municipal taxes, except Orleans Parish and municipal school taxes.
ok(R.LA && R.LA[0] === 'higher' && /\$75,000/.test(R.LA[1]) && /not most city taxes/.test(R.LA[1]) && /Orleans/.test(R.LA[1]), 'S4 LA: homestead exemption does not reach most city taxes');
// KS PVD memo 2024-06-21 (K.S.A. 79-201x): $75,000 of appraised value for property used for residential purposes, 20-mill school levy only.
ok(R.KS && R.KS[0] === 'same' && /11\.5%/.test(R.KS[1]) && /\$75,000/.test(R.KS[1]) && /residential purposes/.test(R.KS[1]), 'S5 KS: 11.5% either way; school-levy exemption by residential use');
// NM NMSA 7-36-21.2 (as shown in 2026 HB 103): 3% cap for residential property, lifted after a change of ownership.
ok(R.NM && R.NM[0] === 'higher' && /head-of-family/.test(R.NM[1]) && /once per New Mexico-resident household/.test(R.NM[1]) && !/resident owner’s home\./.test(R.NM[1]) && /3%/.test(R.NM[1]) && /purchase resets/.test(R.NM[1]), 'S6 NM: head-of-family owner-only; 3% cap covers rentals but resets on purchase');

// ── U. Tennessee: two or more rental units = commercial at 40% → flagged likely LOW (rate unchanged) ───────────────────
{
  const mk = { name: 'Nashville TN', taxRate: 0.0056 };
  const at = (units) => PT.estimateInvestmentTax({ state: 'TN', city: 'Franklin', value: 300000, market: mk, fallbackPct: 1.25, units });
  const one = at(1), dup = at(2), four = at(4), eight = at(8), none = at(undefined);
  ok(one.flag === null && none.flag === null && !/Likely LOW/.test(one.text), 'U1 TN single unit (or units unknown): no flag');
  ok([dup, four, eight].every(e => e.flag === 'likely-understated' && /Likely LOW for this property/.test(e.text) && /40%/.test(e.text)), 'U2 TN 2, 4 and 8 units: flagged likely LOW, 40% commercial explained');
  ok([one, dup, four, eight].every(e => e.method === 'market' && e.rate === 0.0056 && e.annual === 1680), 'U3 TN: the rate and the $1,680 estimate on $300,000 are unchanged at every unit count');
  const oh = PT.estimateInvestmentTax({ state: 'OH', city: 'Dublin', value: 300000, market: { name: 'Columbus OH', taxRate: 0.0162 }, fallbackPct: 1.25, units: 3 });
  ok(oh.flag === 'likely-understated' && !/Likely LOW for this property/.test(oh.text), 'U4 the unit rule is Tennessee-only (Ohio unaffected)');
}

// U5 the Long-Term Rental and BRRRR tax notes pass the Units field and re-estimate when it changes (static check of main.js).
{ const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../docs/src/js/main.js', import.meta.url), 'utf8');
  ok(/estimateInvestmentTax\(\{[^}]*units: parseInt\(val\(f\.p \+ '-units'\), 10\) \|\| 1 \}\)/.test(src) && /f\.p \+ '-state', f\.p \+ '-units', \.\.\.f\.basis/.test(src),
     'U5 main.js passes the Units field to the tax estimate and listens to it'); }

// U6 (§4A F5) the BRRRR rehab-period holding estimate is unit-aware too: same total, Tennessee 2+ units flagged.
{ const mk = { name: 'Memphis TN', taxRate: 0.0116 };
  const h1 = PT.holdingEstimate({ state: 'TN', city: 'Bartlett', value: 200000, market: mk, fallbackPct: 1.25, units: 1 });
  const h3 = PT.holdingEstimate({ state: 'TN', city: 'Bartlett', value: 200000, market: mk, fallbackPct: 1.25, units: 3 });
  ok(h1.total === h3.total && h1.items.tax === Math.round(200000 * 0.0116 / 12) && h1.tax.flag === null && h3.tax.flag === 'likely-understated',
     'U6 BRRRR carry: $193/mo tax on $200,000 at both unit counts; flagged at 3 units, not at 1'); }

console.log(`taxrules: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
