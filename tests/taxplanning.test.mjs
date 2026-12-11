// DF-TAX-PLANNING (Aaron 2026-12-11) — official state-level planning rates for DC, WA and WI.
// Run: node --import ./tests/_hooks/register-stubs.mjs tests/taxplanning.test.mjs
// Every expected figure is computed here from the official source named beside it, never read back from propertyTax.js:
//   DC  D.C. Code § 47-812(b-12): Class 1A $0.85/$100; Class 1B (≤2 dwelling units, cooperatives excluded) $0.85 on the first
//       $2,645,000 — the tax-year-2027 indexed threshold on OTR's Real Property FAQs (otr.cfo.dc.gov/page/real-property-faqs,
//       read 2026-12-11; the page carries TY2027 figures) — and $1.00 above. ($2,558,000 was the TY2026 figure.)
//   WA  WA DOR "Property Tax Levies Due in 2025": statewide average $8.96 per $1,000 of assessed value.
//   WI  WI DOR "2025 Town, Village and City Taxes" (levied 2025, collected 2026): average effective full-value rate 0.01338.
// The rates apply ONLY where DealFit has neither the property's own jurisdiction nor a same-state market rate. Every other
// state, the 1.25% fallback, Rapid Fire and every jurisdiction / market figure must not move.
const PT = await import('../docs/src/js/propertyTax.js');
const RF = await import('../docs/src/js/rapidFire.js');
const { LTR_MARKETS } = await import('../docs/src/js/markets.js');
const { readFileSync } = await import('node:fs');

let pass = 0, fail = 0;
const ok = (c, name) => { if (c) pass++; else { fail++; console.log('FAIL', name); } };
const est = (o) => PT.estimateInvestmentTax({ fallbackPct: 1.25, ...o });
const P = PT.STATE_PLANNING_RATES;

// ── P1. The three rates, with source, tax year, confidence and link; nothing else is added ────────────────────────────
ok(P && Object.keys(P).sort().join() === 'DC,WA,WI', 'P1a planning rates exist for exactly DC, WA and WI');
const near = (x, y) => Math.abs(x - y) < 1e-12;
ok(near(P.DC.rate, 0.85 / 100) && near(P.WA.rate, 8.96 / 1000) && P.WI.rate === 0.01338, 'P1b DC 0.85%, WA $8.96 per $1,000, WI 1.338%');
ok(P.DC.tier && P.DC.tier.above === 2645000 && near(P.DC.tier.rate, 1.00 / 100) && P.DC.tier.maxUnits === 2, 'P1c DC Class 1B: $1.00 per $100 above $2,645,000 (TY2027) for 1–2 units');
ok(P.DC.confidence === 'High' && P.WA.confidence === 'Medium' && P.WI.confidence === 'Medium', 'P1d confidence labels: DC High, WA Medium, WI Medium');
ok(/^https:\/\/otr\.cfo\.dc\.gov\//.test(P.DC.url) && P.DC.thresholdUrl === 'https://otr.cfo.dc.gov/page/real-property-faqs' && /^https:\/\/dor\.wa\.gov\//.test(P.WA.url) && /^https:\/\/www\.revenue\.wi\.gov\//.test(P.WI.url),
   'P1e each source link is the official agency site');
ok(/2025/.test(P.DC.taxYear) && /2027/.test(P.DC.taxYear) && /\$2,645,000 for tax year 2027, indexed yearly/.test(P.DC.taxYear) && /due in 2025/.test(P.WA.taxYear) && /levied 2025, collected 2026/.test(P.WI.taxYear),
   'P1f tax years: DC TY2025 onward (in force TY2027); WA due 2025; WI levied 2025 collected 2026');
ok(['DC', 'WA', 'WI'].every(s => /confidence: (High|Medium)/.test(P[s].text) && /Source: /.test(P[s].text) && /Not a tax bill/.test(P[s].text)),
   'P1g every note names its confidence and source and says it is not a tax bill');
{ const src = readFileSync(new URL('../docs/src/js/propertyTax.js', import.meta.url), 'utf8');
  ok(/Refresh triggers/.test(src) && /B26-0802/.test(src) && /yearly Class 1B threshold indexing/.test(src) && /Jan\. 5/.test(src) && !/_scratch/.test(src) && /Coming Winter 2027/.test(src) && /2026 Town, Village and City Taxes/.test(src),
     'P1h the refresh triggers are recorded beside the rates'); }

// ── P2–P5. The estimate where DealFit has no jurisdiction and no same-state market ──────────────────────────────────
const dc = est({ state: 'DC', city: 'Washington', value: 300000, market: null });
ok(dc.method === 'state-planning' && dc.annual === 2550 && dc.flag === 'planning' && dc.rate === 0.0085, 'P2a DC $300,000: $2,550 a year at 0.85%, flagged as a planning figure');
ok(/homestead deduction/.test(dc.text) && /10% yearly assessment cap/.test(dc.text) && /owner’s own home/.test(dc.text), 'P2b DC: owner-only deduction and cap disclosed');
ok(/above \$2,645,000 \(tax year 2027; the threshold rises each year\)/.test(dc.text) && /other than a housing cooperative/.test(dc.text) && /An investment property pays it/.test(dc.text) && /vacant is taxed at \$5/.test(dc.text) && /blighted property at \$10/.test(dc.text) && /hotel is commercial/.test(dc.text) && /licensed short-term rental stays residential/.test(dc.text),
   'P2c DC classification exceptions disclosed: 1B threshold, vacant $5, blighted $10, transient commercial, licensed STR residential');
ok(dc.planning && dc.planning.state === 'DC' && dc.planning.confidence === 'High' && dc.planning.url === P.DC.url, 'P2d DC estimate carries its source record');
// DC Class 1B above the threshold (1–2 units, or units unknown as in Fix & Flip); 3+ units is Class 1A, flat.
const big = 3000000, tiered = Math.round(2645000 * 0.0085 + (big - 2645000) * 0.01);   // 22,482.50 + 3,550 = 26,032.50 → 26,033
ok(tiered === 26033 && est({ state: 'DC', value: big, units: 1 }).annual === tiered && est({ state: 'DC', value: big, units: 2 }).annual === tiered
   && est({ state: 'DC', value: big }).annual === tiered, 'P3a DC 1–2 units (or unknown) at $3,000,000: $26,033 (1B tier above $2,645,000)');
ok(est({ state: 'DC', value: big, units: 3 }).annual === 25500 && est({ state: 'DC', value: 2645000, units: 1 }).annual === Math.round(2645000 * 0.0085) && est({ state: 'DC', value: 2600000, units: 1 }).annual === 22100,
   'P3b DC 3+ units at $3,000,000: $25,500 flat (Class 1A); at or below $2,645,000 (e.g. $2,600,000 → $22,100, the old TY2026 tier gone): no tier');
const wa = est({ state: 'WA', city: 'Bellingham', value: 300000, market: null });
ok(wa.method === 'state-planning' && wa.annual === 2688 && wa.flag === 'planning', 'P4a WA $300,000: $2,688 a year, flagged');
ok(/statewide average/.test(wa.text) && /due in 2025/.test(wa.text) && /verify with the county assessor/.test(wa.text) && /taxes rentals and owner-occupied homes alike/.test(wa.text),
   'P4b WA: source year, statewide-average warning and same-treatment explained');
const wi = est({ state: 'WI', city: 'Eau Claire', value: 300000, market: null });
ok(wi.method === 'state-planning' && wi.annual === 4014 && wi.flag === 'planning', 'P5a WI $300,000: $4,014 a year, flagged');
ok(/general property tax less the state property tax credit \(not including the lottery and gaming credit or first dollar credit\), divided by full value/.test(wi.text)
   && /vary widely by municipality and school district/.test(wi.text) && /levied 2025, collected 2026/.test(wi.text),
   'P5b WI: the official effective-rate definition and the local-variation warning are kept');
ok(est({ state: 'WA', value: 0 }).annual === null && est({ state: 'DC', value: 0 }).method === 'state-planning', 'P5c no value: no figure, still the planning note');

// ── P6–P8. Precedence: jurisdiction > same-state market > planning rate > 1.25% fallback ─────────────────────────────
// P6 uses fixed market objects: the public bundle carries no WA/WI market tax rates (they come with a market's data).
for (const m of [{ name: 'Seattle WA', taxRate: 0.0093 }, { name: 'Milwaukee WI', taxRate: 0.0175 }, { name: 'Madison WI', taxRate: 0.0162 }]) {
  const st = m.name.slice(-2), e = est({ state: st, city: m.name.slice(0, -3), value: 300000, market: m });
  ok(e.method === 'market' && e.rate === m.taxRate && e.annual === Math.round(300000 * m.taxRate) && !e.planning, `P6 ${m.name}: a same-state market rate (${m.taxRate}) still wins over the planning rate`);
}
{ const locked = est({ state: 'WA', city: 'Seattle', value: 300000, market: { name: 'Seattle WA', taxRate: null } });
  ok(locked.method === 'state-planning' && locked.annual === 2688, 'P7 a locked market (no rate shown) gets the planning rate, never the market’s own'); }
{ const mis = est({ state: 'WA', city: 'Vancouver', value: 300000, market: { name: 'Portland OR', taxRate: 0.0109 } });
  ok(mis.method === 'state-planning' && mis.annual === 2688 && /Portland OR’s rate is not used/.test(mis.text), 'P8a a WA property never borrows an Oregon market’s rate'); }
{ const mis = est({ state: 'OR', city: 'Portland', value: 300000, market: { name: 'Seattle WA', taxRate: 0.0093 } });
  ok(mis.method === 'fallback' && mis.annual === 3750, 'P8b an OR property with a WA market still gets the 1.25% fallback (no OR planning rate)'); }
{ const rh = est({ state: 'SC', city: 'Rock Hill', value: 135000, market: { name: 'Charlotte NC', taxRate: 0.0083 } });
  ok(rh.method === 'jurisdiction' && rh.annual === 3443, 'P9 Rock Hill, SC is still its own $3,443 on $135,000'); }

// ── P10. Every other state is unchanged: the flagged 1.25% fallback with no market ───────────────────────────────────
const STATES = 'AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WV WY'.split(' ');
ok(STATES.length === 48 && STATES.every(s => { const e = est({ state: s, city: 'Nowhere Special', value: 200000, market: null }); return e.method === 'fallback' && e.annual === 2500 && e.flag === 'unreviewed'; }),
   'P10 all 48 other states (no jurisdiction, no market): $2,500 on $200,000 at 1.25%, flagged — unchanged');
ok(RF.RF_TAX_FALLBACK_PCT === 1.25, 'P11a the flat fallback is still 1.25%');
{ const r = RF.rfTaxRate({ market: null }); ok(r.pct === 1.25 && r.source === 'fallback', 'P11b Rapid Fire with no market is still the 1.25% placeholder'); }
ok(est({ state: '', value: 200000, market: null }).method === 'fallback', 'P11c no state: still the fallback');

// ── P12. Fix & Flip holding cost and the result notes ──────────────────────────────────────────────────────────────
{ const h = PT.holdingEstimate({ state: 'DC', city: 'Washington', value: 135000, market: null, fallbackPct: 1.25 });
  const taxMo = Math.round(Math.round(135000 * 0.0085) / 12);   // $1,148 a year → $96 a month
  ok(h.items.tax === taxMo && taxMo === 96 && h.total === 96 + 125 + 200 + 100 && h.tax.method === 'state-planning', 'P12a DC flip at $135,000: tax $96/mo, total $521/mo'); }
{ const flipSrc = readFileSync(new URL('../docs/src/js/flip.js', import.meta.url), 'utf8');
  ok(/t\.method === 'state-planning' \? 'The tax line uses the ' \+ t\.planning\.label \+ ' — a planning figure, not this property’s own bill\.'/.test(flipSrc),
     'P12b the holding breakdown names the planning rate (not "no tax data")'); }
{ const { flipResultChecks } = await import('../docs/src/js/flip.js');
  const t = est({ state: 'WI', value: 135000, market: null });
  const out = flipResultChecks({ carrySource: 'estimate', carry: 600, state: 'WI', taxEstimate: t });
  const n = out.find(x => x.field === 'f-carry');
  ok(n && /a planning rate, not this property’s own bill/.test(n.text) && !/rough placeholder/.test(n.text), 'P12c the result check calls it a planning rate'); }

// ── P13. Fix & Flip passes its Units field: a 3+ unit DC flip is Class 1A (flat) ────────────────────────────────────
{ const h4 = PT.holdingEstimate({ state: 'DC', value: 3000000, market: null, fallbackPct: 1.25, units: 4 });
  const h0 = PT.holdingEstimate({ state: 'DC', value: 3000000, market: null, fallbackPct: 1.25 });
  ok(h4.items.tax === Math.round(25500 / 12) && h0.items.tax === Math.round(26033 / 12), 'P13a DC $3,000,000 flip: 4 units $2,125/mo (1A), units unknown $2,169/mo (1B)');
  const flipSrc = readFileSync(new URL('../docs/src/js/flip.js', import.meta.url), 'utf8'), mainSrc = readFileSync(new URL('../docs/src/js/main.js', import.meta.url), 'utf8');
  ok(/units: parseInt\(v\('f-units'\), 10\) \|\| undefined/.test(flipSrc) && /fallbackPct: RF_TAX_FALLBACK_PCT, units \}\)/.test(flipSrc) && /\['f-ask', 'f-addr', 'f-city', 'f-state', 'f-units'\]/.test(mainSrc),
     'P13b Fix & Flip passes f-units to the holding estimate and re-estimates when it changes'); }

console.log(`taxplanning: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
