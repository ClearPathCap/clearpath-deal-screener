// DF-LOCATION (owner direction 2026-12-10) — nationwide property location.
// Run: node --import ./tests/_hooks/register-stubs.mjs tests/location.test.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, '..', 'docs', 'index.html'), 'utf8');
const mainSrc = readFileSync(join(here, '..', 'docs', 'src', 'js', 'main.js'), 'utf8');
const rfSrc = readFileSync(join(here, '..', 'docs', 'src', 'js', 'rapidFireView.js'), 'utf8');
const L = await import('../docs/src/js/location.js');
const PT = await import('../docs/src/js/propertyTax.js');
const DM = await import('../docs/src/js/dealMarket.js');
const MK = await import('../docs/src/js/markets.js');
let pass = 0, fail = 0;
const ok = (c, n) => { if (c) pass++; else { fail++; console.log('FAIL', n); } };

// L1 the state list is the 50 states plus DC, each with its FIPS code, in alphabetical order of name.
ok(L.US_STATES.length === 51 && new Set(L.US_STATES.map(s => s[0])).size === 51 && L.US_STATES.every(s => /^[A-Z]{2}$/.test(s[0]) && /^\d{2}$/.test(s[2])), 'L1 51 jurisdictions (50 states + DC) with FIPS codes');
ok(L.stateFips('SC') === '45' && L.stateFips('DC') === '11' && L.stateName('NC') === 'North Carolina', 'L1b names and FIPS look up by code');
// L2 state normalization: codes, dotted codes, full names → code; anything else → blank (prefer blank over wrong).
ok(L.toStateCode('sc') === 'SC' && L.toStateCode('S.C.') === 'SC' && L.toStateCode('South Carolina') === 'SC' && L.toStateCode('district of columbia') === 'DC', 'L2 codes and names normalize');
ok(L.toStateCode('XX') === '' && L.toStateCode('Carolina') === '' && L.toStateCode('') === '' && L.toStateCode(null) === '', 'L2b an unknown state is blank, never guessed');
// L3 the picker keeps a saved value it cannot read (saved-deal data is never dropped).
{ const o = L.stateOptions('Carolinas'); ok(o[0][0] === '' && o.length === 53 && o[o.length - 1][0] === 'Carolinas' && /as saved/.test(o[o.length - 1][1]), 'L3 an unreadable saved state stays selectable'); }
ok(L.stateOptions('SC').length === 52, 'L3b a readable state adds nothing');
// L4 ZIP: from the end of an address, ZIP+4 and ", USA" accepted; nothing else invented.
ok(L.zipFromAddress('121 N Jones Ave, Rock Hill SC 29730') === '29730' && L.zipFromAddress('1 Main St, Austin TX 78701-1234') === '78701' && L.zipFromAddress('9 Elm, Tampa FL 33602, USA') === '33602', 'L4 ZIP read from the end of an address');
ok(L.zipFromAddress('12345 Oak Street') === '' && L.zipFromAddress('PO Box 29730 Rock Hill') === '' && L.zipFromAddress('') === '', 'L4b a house number or mid-address number is never a ZIP');
ok(L.cleanZip('29730') === '29730' && L.cleanZip('29730-1234') === '29730' && L.cleanZip('2973') === '' && L.cleanZip('abcde') === '', 'L4c ZIP field validation');
ok(L.cleanCounty(' York County ') === 'York' && L.cleanCounty('Miami-Dade') === 'Miami-Dade', 'L4d "County" suffix is dropped');
// L5 completeness levels and non-blocking notes.
{ const n = L.locationStatus({}); ok(n.level === 'none' && /Optional/.test(n.note) && /analyze without it/.test(n.note) && /state and city/.test(n.note) && !/county or city\) for a property-specific/.test(n.note), 'L5 nothing entered: an optional hint, never a block, and never implying a county alone is property-specific'); }
{ const s = L.locationStatus({ state: 'SC' }); ok(s.level === 'state' && /add the city — /i.test(s.note) && !/\(or county\)/.test(s.note) && /South Carolina/.test(s.note) && /not specific to this property/.test(s.note) && !/flagged/.test(s.note), 'L5b state only: accuracy warning names the state and never claims a flag (review 88c648a L3)'); }
{ const s = L.locationStatus({ state: 'SC', county: 'York' }); ok(s.level === 'county' && /outside city limits/.test(s.note) && /not specific to this property/.test(s.note) && !/flagged/.test(s.note), 'L5c county without city: unincorporated is accepted, transparently'); }
{ const s = L.locationStatus({ state: 'SC', city: 'Rock Hill' }); ok(s.level === 'city' && s.complete && s.note === '', 'L5d city + state: complete, no warning'); }
{ const s = L.locationStatus({ city: 'Rock Hill' }); ok(s.level === 'none' && /Choose the state too/.test(s.note), 'L5e a city without a state asks for the state'); }
// L6 county suggestions come from the counties DealFit holds data for — suggestions only.
{ const c = L.countiesFor('SC', PT.TAX_JURISDICTIONS); ok(c.includes('York') && c.every(x => !/County$/.test(x)), 'L6 SC county suggestions include York'); }
ok(L.countiesFor('WY', PT.TAX_JURISDICTIONS).length === 0 && L.countiesFor('', PT.TAX_JURISDICTIONS).length === 0, 'L6b no data, no suggestions');

// L7 PERMANENT REGRESSION — Rock Hill, SC uses Charlotte benchmarks but Rock Hill (York County) tax.
{ const s = DM.suggestMarket({ city: 'Rock Hill', state: 'SC', type: 'flip' });
  ok(s && s.id === 'charlotte-nc', 'L7 Rock Hill, SC suggests the Charlotte NC market');
  const CLT = MK.ALL_MARKETS.find(m => m.id === 'charlotte-nc');
  const t = PT.estimateInvestmentTax({ state: 'SC', city: 'Rock Hill', value: 135000, market: CLT, fallbackPct: 1.25 });
  ok(t.method === 'jurisdiction' && /Rock Hill, SC/.test(t.place) && /York County/.test(t.text) && t.annual === 3443, `L7b tax is Rock Hill's own (York County), $3,443/yr at $135,000 — never Charlotte's (${t.annual})`);
  const nc = PT.estimateInvestmentTax({ state: 'NC', city: 'Charlotte', value: 135000, market: CLT, fallbackPct: 1.25 });
  ok(nc.annual !== t.annual, 'L7c Charlotte, NC tax differs — the market never supplies the tax'); }
// L8 unsupported and unincorporated places still get an analysis-ready (flagged) estimate.
{ const MKT = MK.ALL_MARKETS.find(m => m.id === 'charlotte-nc');
  const w = PT.estimateInvestmentTax({ state: 'WY', city: 'Cody', value: 200000, market: null, fallbackPct: 1.25 });
  ok(w.annual === 2500 && w.method === 'fallback', 'L8 an unsupported state: 1.25% placeholder, flagged');
  const u = PT.estimateInvestmentTax({ state: 'SC', city: '', value: 135000, market: MKT, fallbackPct: 1.25 });
  ok(u.annual > 0 && u.method !== 'jurisdiction', 'L8b a state without a city still gets a flagged estimate (never blocks)'); }

// L9 markup: every analyzer has a State picker, optional County and ZIP, and a note — none of them required.
for (const p of ['f', 'v', 'l', 'b']) {
  ok(new RegExp(`<select id="${p}-state"[^>]*><option value="">Choose state</option></select>`).test(html), `L9 ${p}: State is a picker that starts blank`);
  ok(new RegExp(`id="${p}-county"[^>]*list="${p}-county-list"`).test(html) && new RegExp(`id="${p}-zip"[^>]*inputmode="numeric"`).test(html) && new RegExp(`id="${p}-loc-note"`).test(html), `L9b ${p}: County, ZIP and the accuracy note exist`);
  ok(!new RegExp(`id="${p}-(state|county|zip|city)"[^>]*required`).test(html), `L9c ${p}: no location field is required`);
}
// L10 county / ZIP are saved and restored, cleared by Clear & New Deal, and stamped on the result at save time — the engines never read them.
for (const [t, p] of [['flip', 'f'], ['ltr', 'l'], ['rental', 'v'], ['brrr', 'b']]) ok(mainSrc.includes(`['${p}-county','county','t'], ['${p}-zip','zip','t']`), `L10 ${t}: county / ZIP restore with a saved deal`);
ok(/attachRentalDealMarket\(type\); attachLocationExtras\(type\); return saveDeal/.test(mainSrc), 'L10b county / ZIP ride on the saved result');
ok(/if \(county\) r\.county = county; else delete r\.county;/.test(mainSrc) && /if \(zip\) r\.zip = zip; else delete r\.zip;/.test(mainSrc), 'L10c absent when blank: older records keep their exact shape');
for (const p of ['f', 'l', 'b', 'v']) ok(mainSrc.includes(`'${p}-state','${p}-county','${p}-zip'`), `L10d ${p}: Clear & New Deal clears county / ZIP`);
// L11 Rapid Fire stays location-free.
// RE-PINNED 2026-12-14 (DF-RF-STR, Rapid Fire's Short-Term path; tests/rfstr): the Short-Term analyzer's own detail fields join the list Rapid Fire uses to see whether
// that analyzer holds typed details (its County and ZIP among them) — the analyzer's fields, not inputs Rapid Fire asks for.
ok(!/county|zip|-state'/.test(rfSrc.replace(/flip: \['f-addr'[^\]]*\]|ltr:  \['l-addr'[^\]]*\]|brrr: \['b-addr'[^\]]*\]|rental: \['v-addr'[^\]]*\]/g, '')) && !/rf-(state|county|zip|city)/.test(html), 'L11 Rapid Fire asks for no location');
// L12 entitlement wording: a paying Investor is never told the data "comes with a paid plan".
// RE-PINNED wave 2026-12-13: Fix & Flip and the rental analyzers now share one wording (main.js dealMarketSentences, pinned by
// tests/wave1213 M04–M13), so the sentence appears once instead of twice.
ok(!/comes with a paid plan/.test(mainSrc) && (mainSrc.match(/is not one of your plan\\u2019s market regions/g) || []).length === 1 && /function dealMarketSentences\(/.test(mainSrc), 'L12 regional-figures note names the plan regions, not "a paid plan"');

// L13 (review 88c648a L1): a ZIP is filled only from a confident parse whose state it agrees with — never from a bare trailing number.
ok(/const z = parsed\.state \? zipFromAddress\(addr\.value \|\| ''\) : ''; const zs = z && CPZ\.zipState \? CPZ\.zipState\(z\) : null; fill\(zip, z && \(!zs \|\| zs === parsed\.state\) \? z : ''\);/.test(mainSrc), 'L13 ZIP autofill is gated on the parser and on ZIP / state agreement');
{ const CP = await import('../docs/src/js/clearpath.js');
  for (const a of ['12345', 'Oak Street 12345', '4500 County Road 12345', 'PO Box 29730']) ok(!CP.parseCityState(a).state, `L13b "${a}" is not a confident parse, so no ZIP is filled`);
  ok(CP.parseCityState('121 N Jones Ave, Rock Hill SC 29730').state === 'SC' && CP.zipState('29730') === 'SC', 'L13c a real address still fills, and its ZIP agrees with SC'); }
// L14 (review 88c648a L2): the note and market grouping follow the review prefill and Clear & New Deal.
ok((mainSrc.match(/try \{ refreshLocation\(\{ flip: 'f', rental: 'v', ltr: 'l', brrr: 'b' \}\[type\]\); \}/g) || []).length === 2, 'L14 refreshLocation runs after a review prefill and after Clear & New Deal');
// L15 (review 88c648a I5): a ZIP in another state than the chosen State is pointed out, never silently accepted.
ok(/' is in ' \+ zs \+ ', not ' \+ s\.state \+ ' — check the State or ZIP\.'/.test(mainSrc), 'L15 ZIP / State disagreement is shown in the note');
console.log(`location: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
