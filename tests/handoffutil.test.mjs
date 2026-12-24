// ─── DealFit → CPC handoff: itemized owner-paid utilities (contract wave 2026-09-05) ──
// Runs the REAL clearpath.js + funding.js + finance.js + strFinance.js +
// insuranceReadiness.js. Only tiers.js (tier) and storage.js (saved deals) are
// stubbed, so the URL captured here is the byte-for-byte production handoff for a
// given analyzer result — both the analyzer button path (maybeShowFundingButton →
// trigger click) and the pipeline card path (handlePipelineFundingClick).
//
// Contract law under test:
//   1–3. LTR / BRRRR / STR send `annualUtilities` = the RAW annual input;
//   4.   F&F carries no such key (banked 11-key contract intact);
//   5.   zero travels as "0" (monthlyHoa style);
//   6.   negative / NaN / non-finite values are OMITTED, never repaired;
//   7.   a legacy saved record without `util` omits the key (CPC normalizes → $0);
//   8.   screenerNoi is the engine's ALREADY utilities-adjusted NOI, untouched
//        by the handoff layer (never NOI ± util).
// Run: node --import ./tests/_hooks/register-stubs.mjs tests/handoffutil.test.mjs
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const JS = pathToFileURL(join(ROOT, 'docs', 'src', 'js') + '/').href;
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('  FAIL: ' + msg); } };
const eq = (a, b, msg) => ok(a === b, `${msg} — expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);

globalThis.__tier = 'starter';
globalThis.__deals = [];
const STUBS = {
  'tiers.js': `export const getActiveTier = () => globalThis.__tier;`,
  'storage.js': `export const getDeals = () => globalThis.__deals.slice(); export const PIPELINE_ALLOWANCE = 25;
    export const pipelineHydrationOk = () => true; export const saveDeals = async () => ({ ok: true });
    export const hydratePipeline = async () => {}; export const clearPipelineCache = () => {};`,
};
registerHooks({
  resolve(spec, ctx, next) { const base = spec.split('/').pop(); if (STUBS[base] && ctx.parentURL && ctx.parentURL.includes('/docs/src/js/')) return { url: 'stub:' + base, shortCircuit: true }; return next(spec, ctx); },
  load(url, ctx, next) { if (url.startsWith('stub:')) return { format: 'module', source: STUBS[url.slice(5)], shortCircuit: true }; if (url.startsWith('file:') && url.includes('/docs/src/js/')) return { format: 'module', source: readFileSync(fileURLToPath(url), 'utf8'), shortCircuit: true }; return next(url, ctx); },
});

// ── Minimal DOM: elements by id, innerHTML sink, click listeners ──────────────
const els = new Map();
const el = (id) => { if (!els.has(id)) { const L = {}; els.set(id, { id, innerHTML: '', style: {}, addEventListener(t, f) { (L[t] || (L[t] = [])).push(f); }, fire(t) { (L[t] || []).forEach(f => f({ type: t })); } }); } return els.get(id); };
globalThis.document = { getElementById: el };
globalThis.window = globalThis;
const opened = [];
globalThis.open = (u) => { opened.push(u); return null; };
// Node ≥ 21 exposes a read-only `navigator` getter; define over it.
Object.defineProperty(globalThis, 'navigator', { value: { clipboard: { writeText: async () => {} } }, configurable: true, writable: true });
globalThis.showToast = () => {};

const FIN = await import(JS + 'finance.js');
const STR = await import(JS + 'strFinance.js');
const CP = await import(JS + 'clearpath.js');
const FU = await import(JS + 'funding.js');

const paramsOf = (u) => { const x = new URL(u); return Object.fromEntries(x.searchParams.entries()); };
const keysOf = (u) => [...new URL(u).searchParams.keys()].sort().join(',');
// In a real DOM, innerHTML replacement creates a NEW trigger element each render;
// mirror that by dropping the fake trigger (and its stale listeners) first.
const viaAnalyzer = (r) => { opened.length = 0; const id = r.type === 'rental' ? 'rental-funding-btn' : r.type + '-funding-btn'; els.delete(id + '-trigger'); el(id).innerHTML = ''; CP.maybeShowFundingButton(r); el(id + '-trigger').fire('click'); return opened[0]; };
const viaPipeline = (r, id = 1) => { opened.length = 0; globalThis.__deals = [{ id, type: r.type, data: r, name: 'x' }]; CP.handlePipelineFundingClick(id); return opened[0]; };

// ── Orange Street LTR (12 Orange St, Bridgeport CT) — the regression case ────
const ORANGE_IN = { addr: '12 Orange St, Bridgeport CT 06604', price: 649900, rentMo: 6000, units: 1, vac: 7, tax: 8000, ins: 2358, util: 1200, ptype: 'SFR' };
function ltrResult(inp) {
  const m = FIN.computeLtr(inp);
  const { cls, verdict } = FIN.ltrVerdict(m);
  const band = FIN.propertyBand(inp.units);
  const R = FIN.BAND_RULES[band];
  return {
    type: 'ltr', addr: inp.addr, price: m.price, units: inp.units, band,
    down: inp.down == null ? R.down : inp.down, rent: inp.rentMo, vac: inp.vac == null ? R.vac : inp.vac,
    tax: inp.tax || 0, taxStatus: 'valid', ins: inp.ins || 0, insStatus: 'valid', hoa: inp.hoa || 0,
    ...(inp.util === undefined ? {} : { util: inp.util }),   // legacy records have NO util key
    maint: R.maint, pm: R.pm, capex: R.capex, rate: 7.25, amort: 30, points: 1, cc: 2, ptype: inp.ptype, target: m.target,
    rentYr: m.rentYr, EGI: m.EGI, NOI: m.NOI, capRate: m.capRate, loan: m.loan, debtYr: m.debtYr, capexRes: m.capexRes,
    cashFlowYr: m.cashFlowYr, cashFlowMo: m.cashFlowMo, dscr: m.dscr, downAmt: m.downAmt, cashToClose: m.cashToClose,
    coc: m.coc, onePctRule: m.onePctRule, grm: m.grm, ltv: m.ltv, marginOfSafety: m.marginOfSafety, verdict, cls, hot: cls === 'hot',
  };
}

console.log('— §1 LTR (Orange Street, utilities $1,200) —');
{
  const r = ltrResult(ORANGE_IN);
  ok(r.cls === 'hot' || r.cls === 'warm', `Orange fixture is hot/warm so the CTA renders (got ${r.cls})`);
  const u = viaAnalyzer(r);
  ok(!!u, 'analyzer CTA opened a CPC URL');
  const p = paramsOf(u);
  eq(p.annualUtilities, '1200', '1: LTR handoff carries annualUtilities=1200 (raw annual input)');
  eq(p.screenerNoi, String(Math.round(r.NOI)), '8: screenerNoi is the engine NOI, untouched by the handoff layer');
  eq(Math.round(r.NOI), 46445, 'Orange engine NOI at $1,200 utilities is 46,445 (47,645 − 1,200)');
  ok(p.screenerNoi !== String(Math.round(r.NOI) - 1200) && p.screenerNoi !== String(Math.round(r.NOI) + 1200), '8: screenerNoi is not NOI ± utilities');
  eq(p.screenerDscr, r.dscr.toFixed(2), 'screenerDscr unchanged (engine value)');
  eq(p.monthlyHoa, '0', 'monthlyHoa style reference: 0 travels as "0"');
  eq(p.pp, '649900', 'pp unchanged'); eq(p.loan, '519920', 'loan unchanged'); eq(p.monthlyRent, '6000', 'rent unchanged');
  eq(p.annualTaxes, '8000', 'taxes unchanged'); eq(p.annualInsurance, '2358', 'insurance unchanged'); eq(p.vacancyPct, '7', 'vacancy unchanged');
  eq(p.purpose, 'dscr', 'purpose unchanged'); eq(p.exit, 'hold', 'exit unchanged'); eq(p.city, 'Bridgeport', 'city parsed'); eq(p.state, 'CT', 'state parsed');
  eq(p.hoaStatus, 'none', 'LTR handoff states the HOA basis: $0 analyzed → none (contract 2026-09-06)');
  // RE-PINNED in Commercial C2 (C2-6, same-commit law): the funding handoff no longer sends `tier` — a paid
  // DealFit plan buys app features only, and the plan must not travel with a funding request. CPC reads
  // `tier` as optional provenance (absent -> "Source: DealFit"; lead source keys off `src`). Every key
  // set below is the previous contract minus `tier`, and nothing else; pinned positively in commercialc2.
  eq(Object.keys(p).length, 33, 'LTR key count is the banked 32 + annualUtilities + hoaStatus, minus tier (C2)');
  ok(u.endsWith('#submit'), 'hash #submit retained');
  ok(u.startsWith('https://clearpathcapfunding.com/?src=dealscreener&') && p.tier === undefined, 'origin/src prefix unchanged; no tier (C2)');
  // Pipeline path produces the identical URL for the same saved data.
  eq(viaPipeline(r), u, 'pipeline card path builds the identical URL');
  // Baseline at $0: screenerNoi 47,645 and annualUtilities "0" (explicit zero travels).
  const r0 = ltrResult({ ...ORANGE_IN, util: 0 });
  const p0 = paramsOf(viaAnalyzer(r0));
  eq(p0.annualUtilities, '0', '5: zero utilities travel as "0" (monthlyHoa style)');
  eq(p0.screenerNoi, '47645', 'Orange baseline screenerNoi 47,645 at $0 utilities');
  eq(Number(p0.screenerNoi) - Number(p.screenerNoi), 1200, 'the $1,200 delta lives in screenerNoi exactly once');
}

console.log('— §2 BRRRR —');
{
  const inp = { addr: '9 Elm St, Raleigh NC 27601', price: 200000, rehab: 40000, arv: 320000, rent: 3200, tax: 2400, ins: 1000, util: 1200, units: 1, ptype: 'SFR' };
  const m = FIN.computeBrrr(inp);
  const { cls, verdict } = FIN.brrrVerdict(m);
  const r = {
    type: 'brrr', addr: inp.addr, units: 1, band: '1-4', price: m.price, rehab: inp.rehab, arv: m.arv,
    contingency: 15, cc: 2, hold: 6, carry: 600, acqLoan: m.acqLoan, acqRate: 10, acqPoints: 2, refiLtv: 75, refiRate: 7.0, refiAmort: 30, reficost: 3, season: 6,
    rent: inp.rent, vac: m.vac, tax: inp.tax, taxStatus: 'valid', ins: inp.ins, insStatus: 'valid', hoa: 0, util: inp.util, maint: 5, pm: 8, capex: 5, ptype: 'SFR',
    rehabTotal: m.rehabTotal, allInCost: m.allInCost, cashInvested: m.cashInvested, refiLoan: m.refiLoan, refiCosts: m.refiCosts, cashOut: m.cashOut,
    capitalLeft: m.capitalLeft, cashRecoveredPct: m.cashRecoveredPct, equityCreated: m.equityCreated, NOI: m.NOI, refiDebtYr: m.refiDebtYr, capexRes: m.capexRes,
    cashFlowYr: m.cashFlowYr, cashFlowMo: m.cashFlowMo, dscr: m.dscr, capRate: m.capRate, postRefiCoC: m.postRefiCoC, ltv: m.refiLTVactual / 100,
    marginOfSafety: m.marginOfSafety, verdict, cls, hot: cls === 'hot',
  };
  ok(r.cls === 'hot' || r.cls === 'warm', `BRRRR fixture is hot/warm (got ${r.cls}, dscr ${r.dscr && r.dscr.toFixed(2)})`);
  const u = viaAnalyzer(r);
  ok(!!u, 'BRRRR CTA opened a CPC URL');
  const p = paramsOf(u);
  eq(p.annualUtilities, '1200', '2: BRRRR handoff carries annualUtilities=1200');
  eq(p.screenerNoi, String(Math.round(r.NOI)), '8: BRRRR screenerNoi untouched');
  eq(p.purpose, 'brrr', 'purpose brrr'); eq(p.exit, 'brrr', 'exit brrr');
  eq(viaPipeline(r, 2), u, 'BRRRR pipeline path identical');
}

console.log('— §3 STR —');
{
  const s = STR.computeStr({ price: 400000, rent: 90000, down: 0.2, occ: 0.65, mgmt: 0.03, pm: 0.08, tax: 4000, maint: 2000, furnish: 15000, tgtCoc: 6, interestRate: 0.0675, util: 1200 });
  const r = { type: 'rental', addr: '5 Shore Rd, Wilmington NC 28401', price: 400000, down: 20, rent: 90000, occ: 65, mgmt: 3, pm: 8, tax: 4000, taxStatus: 'valid', maint: 2000, furnish: 15000, util: 1200, tgtCoc: 6, interestRate: 0.0675,
    cashflow: s.cashflow, coc: s.coc, capRate: s.capRate, noi: s.noi, debt: s.debt, downAmt: s.downAmt, grm: s.grm, dscr: s.dscr, verdict: s.verdict, cls: 'warm', hot: false };
  const u = viaAnalyzer(r);
  ok(!!u, 'STR CTA opened a CPC URL');
  const p = paramsOf(u);
  eq(p.annualUtilities, '1200', '3: STR handoff carries annualUtilities=1200');
  eq(p.purpose, 'str', 'purpose str'); eq(p.exit, 'hold', 'exit hold');
  eq(keysOf(u), 'addr,annualUtilities,city,exit,loan,pp,purpose,src,state,strOccupancyPct,strRevenueAnnual', 'STR key set = banked set + annualUtilities + the two short-term income keys of 2026-12-24 (§14), nothing else');
  eq(viaPipeline(r, 3), u, 'STR pipeline path identical');
  eq(Math.round(s.util), 1200, 'STR engine carried util (canonical expense calc)');
}

console.log('— §4 F&F contract unchanged —');
{
  const r = { type: 'flip', ask: 225000, rep: 75000, arv: 425000, loan: 250000, addr: '412 Oak St, Charlotte NC', verdict: 'Strong Flip', cls: 'hot', hot: true,
    profit: 60000, roi: 20, financed: true, ltv: 58.8, ltc: 83.3, hold: 6, self: false, util: 999 /* deliberately present: F&F must never carry it */ };
  const u = viaAnalyzer(r);
  const p = paramsOf(u);
  eq(p.annualUtilities, undefined, '4: F&F never carries annualUtilities');
  eq(keysOf(u), 'addr,arv,city,exit,loan,pp,purpose,rehab,src,state', '4: F&F keeps the banked 11-key contract minus tier (C2)');
  eq(Object.keys(p).length, 10, '4: F&F key count 10 (11 minus tier, C2)');
}

console.log('— §5/§6/§7 zero · malformed · legacy —');
{
  const cases = [
    [0, '0', 'explicit 0 travels as "0"'],
    [-500, undefined, '6: negative utilities are omitted, never repaired'],
    [NaN, undefined, '6: NaN utilities omitted'],
    [Infinity, undefined, '6: non-finite utilities omitted'],
    ['1,200', undefined, '6: a non-numeric string is omitted (never coerced)'],
    [1200.6, '1201', 'fractional dollars round like every other money key'],
  ];
  for (const [util, want, label] of cases) {
    const r = ltrResult({ ...ORANGE_IN, util: 0 }); r.util = util;
    const p = paramsOf(viaPipeline(r, 9));
    eq(p.annualUtilities, want, label);
    ok(p.screenerNoi === '47645', `${label}: screenerNoi unaffected by the utilities key rule (engine value)`);
  }
  // Legacy saved record: no util key at all → key omitted; everything else identical.
  const legacy = ltrResult({ ...ORANGE_IN, util: undefined });
  ok(!('util' in legacy), 'legacy fixture has no util key');
  const pl = paramsOf(viaPipeline(legacy, 7));
  eq(pl.annualUtilities, undefined, '7: legacy record omits annualUtilities (CPC normalizes → $0)');
  eq(Object.keys(pl).length, 32, '7: legacy record (no util key) keeps the banked 32-key LTR shape + hoaStatus, minus tier (C2)');
  eq(pl.screenerNoi, '47645', '7: legacy record NOI = $0-utilities engine NOI');
}

console.log('— §8 source pins (contract diff) —');
{
  const fuSrc = readFileSync(join(ROOT, 'docs', 'src', 'js', 'funding.js'), 'utf8');
  const cpSrc = readFileSync(join(ROOT, 'docs', 'src', 'js', 'clearpath.js'), 'utf8');
  eq((fuSrc.match(/annualUtilities:'annualUtilities'/g) || []).length, 1, 'funding.js map carries annualUtilities exactly once');
  ok(fuSrc.includes("loanRate:'loanRate', amortYears:'amortYears', pointsPct:'pointsPct', closingPct:'closingPct'"), 'rate/term keys untouched');
  ok(fuSrc.includes("if (v !== undefined && v !== null && v !== '') p.set(param, String(v));"), 'serializer hygiene rule unchanged');
  eq((cpSrc.match(/annualUtilities: utilitiesHandoff\(r\.util\)/g) || []).length, 2, 'clearpath.js wires the field in econHandoff (LTR/BRRRR) and the STR branch — nowhere else');
  const flipBranch = cpSrc.slice(cpSrc.indexOf("if (r.type === 'flip') {"), cpSrc.indexOf("if (r.type === 'ltr') {"));
  ok(!flipBranch.includes('annualUtilities'), 'flip branch carries no utilities key');
  ok(cpSrc.includes('screenerNoi: incomeFields.screenerNoi,'), 'screenerNoi source unchanged (incomeDependentHandoff → round(r.NOI))');
  ok(!/screenerNoi[^\n]*util/.test(cpSrc), 'no expression ever combines screenerNoi with util');
  ok(typeof FU.buildCpcUrl === 'function', 'buildCpcUrl exported');
}

console.log('— §9 accepted 25%-down Orange Street fixture: the raw assumptions CPC recomputes from (Step 1 parity pins) —');
{
  // Owner ruling 2026-09-05: the accepted live Orange Street case is 25% down
  // (loan 487,425). CPC's operator-basis estimate (clearpath-capital-site,
  // cpcDecision.ts) mirrors incomeBlock + amortizedPaymentMonthly from the raw
  // handoff assumptions; the constants below are the SAME figures its suite pins,
  // so a drift on either side fails here and there.
  const r = ltrResult({ ...ORANGE_IN, down: 25 });
  const p = paramsOf(viaPipeline(r, 25));
  eq(p.loan, '487425', '§9 loan travels as the 25%-down amount');
  eq(p.vacancyPct, '7', '§9 vacancyPct travels raw');   eq(p.pmPct, '8', '§9 pmPct travels raw');
  eq(p.maintPct, '5', '§9 maintPct travels raw');       eq(p.capexPct, '5', '§9 capexPct travels raw');
  eq(p.loanRate, '7.25', '§9 loanRate travels raw');    eq(p.amortYears, '30', '§9 amortYears travels raw');
  eq(p.annualUtilities, '1200', '§9 annualUtilities travels raw');
  eq(p.screenerNoi, '46445', '§9 screenerNoi = engine NOI (context only at CPC)');
  ok(Math.abs(r.NOI - 46445.2) < 1e-6, `§9 engine NOI 46,445.20 (got ${r.NOI})`);
  ok(Math.abs(r.debtYr - 39901.172796766616) < 1e-6, `§9 engine amortizing debt 39,901.17 (got ${r.debtYr})`);
  ok(Math.abs(r.dscr - 1.164005886156902) < 1e-9, `§9 engine DSCR 1.164005886 (got ${r.dscr})`);
  eq(r.dscr.toFixed(2), '1.16', '§9 displayed DSCR 1.16');
  // Closed-form mirror of what CPC ships (EGI − (EGI·pm + rent·maint + tax + ins + hoa + util); P&I on the requested loan).
  const rentYr = 72000, egi = rentYr * (1 - 0.07);
  const mirrorNoi = egi - (egi * 0.08 + rentYr * 0.05 + 8000 + 2358 + 0 + 1200);
  const i = 0.0725 / 12, n = 360, piMo = (487425 * i * Math.pow(1 + i, n)) / (Math.pow(1 + i, n) - 1);
  ok(Math.abs(mirrorNoi - r.NOI) < 1e-6, '§9 CPC operator-basis NOI formula reproduces the engine NOI exactly');
  ok(Math.abs(piMo * 12 - r.debtYr) < 1e-6, '§9 CPC amortization mirror reproduces the engine debt service exactly');
  ok(Math.abs(r.capexRes - 3600) < 1e-6 && Math.abs((r.NOI - r.debtYr - r.capexRes) - r.cashFlowYr) < 1e-6, '§9 CapEx 3,600 sits BELOW NOI (cash flow only) — the classification CPC preserves');
}

console.log('— §10 HOA basis token (contract 2026-09-06): confirmed zero vs applies vs pre-HOA legacy —');
{
  const base = ltrResult({ ...ORANGE_IN, down: 25, util: 0 });
  const p0 = paramsOf(viaPipeline(base, 30));
  eq(p0.monthlyHoa, '0', '§10 monthlyHoa still travels as "0" (legacy receivers unchanged)');
  eq(p0.hoaStatus, 'none', '§10 [1][2] a $0 HOA analysis states none — confirmed zero, not unknown');
  const r150 = ltrResult({ ...ORANGE_IN, down: 25, util: 0 }); r150.hoa = 150;
  const p150 = paramsOf(viaPipeline(r150, 31));
  eq(p150.monthlyHoa, '150', '§10 [3] positive HOA travels as the monthly amount'); eq(p150.hoaStatus, 'applies', '§10 [3] positive HOA states applies');
  const rNo = ltrResult({ ...ORANGE_IN, down: 25, util: 0 }); delete rNo.hoa;
  const pNo = paramsOf(viaPipeline(rNo, 32));
  eq(pNo.hoaStatus, undefined, '§10 [4][5] a pre-HOA legacy record sends no token (CPC keeps Not sure)'); eq(pNo.monthlyHoa, undefined, '§10 legacy record sends no monthlyHoa either');
  const rNeg = ltrResult({ ...ORANGE_IN, down: 25, util: 0 }); rNeg.hoa = -5;
  eq(paramsOf(viaPipeline(rNeg, 33)).hoaStatus, undefined, '§10 a malformed HOA sends no token (never repaired)');
  const cpSrc = readFileSync(join(ROOT, 'docs', 'src', 'js', 'clearpath.js'), 'utf8');
  // Wave A · A2 (2026-09-06, same-commit re-pin): the token is now wired in econHandoff
  // (LTR/BRRRR) AND the STR branch — two sites, one helper. F&F still carries none.
  eq((cpSrc.match(/hoaStatus: hoaBasisHandoff\(monthlyHoaHandoff\(r\.hoa\)\)/g) || []).length, 2, '§10 the token is derived from the SHIPPED monthly amount in econHandoff (LTR/BRRRR) and the STR branch — nowhere else');
  eq((cpSrc.match(/monthlyHoa: monthlyHoaHandoff\(r\.hoa\)/g) || []).length, 2, '§10 the monthly amount goes through the one helper at both sites');
  const flipBranch2 = cpSrc.slice(cpSrc.indexOf("if (r.type === 'flip') {"), cpSrc.indexOf("if (r.type === 'ltr') {"));
  ok(!flipBranch2.includes('hoaStatus') && !flipBranch2.includes('monthlyHoa'), '§10 the flip branch carries no HOA keys');
  const rStr = { type: 'rental', addr: '5 Shore Rd, Wilmington NC 28401', price: 400000, down: 20, rent: 90000, util: 0, cls: 'warm', verdict: 'x', coc: 5, capRate: 6, dscr: 1.2, cashflow: 1000 };
  eq(paramsOf(viaPipeline(rStr, 34)).hoaStatus, undefined, '§10 a pre-A2 STR record (no hoa key) carries no HOA token — CPC keeps Not sure');
  eq(paramsOf(viaPipeline(rStr, 34)).monthlyHoa, undefined, '§10 a pre-A2 STR record sends no monthlyHoa either');
}

console.log('— §11 Wave A · A2: STR states its HOA basis (2026-09-06) —');
{
  const strRec = (hoa) => ({ type: 'rental', addr: '5 Shore Rd, Wilmington NC 28401', price: 400000, down: 20, rent: 90000, occ: 65, mgmt: 3, pm: 8, tax: 4000, taxStatus: 'valid', maint: 2000, furnish: 15000, util: 0,
    ...(hoa === undefined ? {} : { hoa }), tgtCoc: 6, interestRate: 0.0675, cls: 'warm', verdict: 'x', coc: 5, capRate: 6, dscr: 1.2, cashflow: 1000 });
  const p0 = paramsOf(viaAnalyzer(strRec(0)));
  eq(p0.hoaStatus, 'none', '§11 [A2] a $0-HOA STR analysis states none (confirmed zero — the explicit default)');
  eq(p0.monthlyHoa, '0', '§11 [A2] monthlyHoa travels as "0" (same wire as LTR/BRRRR)');
  eq(keysOf(viaAnalyzer(strRec(0))), 'addr,annualUtilities,city,exit,hoaStatus,loan,monthlyHoa,pp,purpose,src,state,strOccupancyPct,strRevenueAnnual', '§11 [A2] STR key set = banked 10 + monthlyHoa + hoaStatus + the two short-term income keys (§14), nothing else');
  const p150 = paramsOf(viaPipeline(strRec(150), 40));
  eq(p150.hoaStatus, 'applies', '§11 [A2] a positive STR HOA states applies'); eq(p150.monthlyHoa, '150', '§11 [A2] the monthly amount travels (CPC converts ×12 once)');
  eq(viaPipeline(strRec(150), 40), viaAnalyzer(strRec(150)), '§11 [A2] analyzer and pipeline paths build the identical STR URL');
  eq(paramsOf(viaPipeline(strRec(-9), 41)).hoaStatus, undefined, '§11 [A2] a malformed STR HOA sends no token (never repaired)');
  // Verification corrective 2026-09-06: the amount and the token derive from one figure.
  ok(!('monthlyHoa' in paramsOf(viaPipeline(strRec(-9), 41))), '§11 [A2] a negative STR HOA sends no monthlyHoa either (no "-9" beside an omitted token)');
  ok(!('monthlyHoa' in paramsOf(viaPipeline(strRec('abc'), 43))) && !('hoaStatus' in paramsOf(viaPipeline(strRec('abc'), 43))), '§11 [A2] a non-numeric saved HOA ships neither key (never "NaN")');
  const pFrac = paramsOf(viaPipeline(strRec(0.4), 44)); eq(pFrac.monthlyHoa, '0', '§11 [A2] a sub-dollar HOA rounds to "0"'); eq(pFrac.hoaStatus, 'none', '§11 [A2] …and the token agrees with the shipped amount (none, not applies)');
  const pR = paramsOf(viaPipeline(strRec(149.6), 45)); eq(pR.monthlyHoa, '150', '§11 [A2] a fractional HOA rounds to "150"'); eq(pR.hoaStatus, 'applies', '§11 [A2] …with applies');
  const lNeg = ltrResult({ ...ORANGE_IN, down: 25, util: 0 }); lNeg.hoa = -5;
  ok(!('monthlyHoa' in paramsOf(viaPipeline(lNeg, 46))), '§11 [A2] the same law now holds for LTR / BRRRR: a negative saved HOA ships no amount');
  const pLegacy = paramsOf(viaPipeline(strRec(undefined), 42));
  eq(pLegacy.hoaStatus, undefined, '§11 [A2] legacy STR record: no token'); eq(keysOf(viaPipeline(strRec(undefined), 42)), 'addr,annualUtilities,city,exit,loan,pp,purpose,src,state,strOccupancyPct,strRevenueAnnual', '§11 [A2] legacy STR key set is the pre-A2 contract plus the two short-term income keys (§14): still no HOA keys');
  const s150 = STR.computeStr({ price: 400000, rent: 90000, down: 0.2, occ: 0.65, mgmt: 0.03, pm: 0.08, tax: 4000, maint: 2000, furnish: 15000, tgtCoc: 6, interestRate: 0.0675, util: 0, hoa: 150 });
  const s0 = STR.computeStr({ price: 400000, rent: 90000, down: 0.2, occ: 0.65, mgmt: 0.03, pm: 0.08, tax: 4000, maint: 2000, furnish: 15000, tgtCoc: 6, interestRate: 0.0675, util: 0 });
  ok(Math.abs((s0.noi - s150.noi) - 1800) < 1e-9, '§11 [A2] the engine charges HOA exactly once, annualized (150 × 12 = 1,800 off NOI)');
}

console.log('— §12 Wave A · A4: optional property facts on STR / F&F — unknown stays unknown —');
{
  const strRec = (extra) => ({ type: 'rental', addr: '5 Shore Rd, Wilmington NC 28401', price: 400000, down: 20, rent: 90000, occ: 65, mgmt: 3, pm: 8, tax: 4000, taxStatus: 'valid', maint: 2000, furnish: 15000, util: 0, hoa: 0,
    tgtCoc: 6, interestRate: 0.0675, cls: 'warm', verdict: 'x', coc: 5, capRate: 6, dscr: 1.2, cashflow: 1000, ...extra });
  const flipRec = (extra) => ({ type: 'flip', ask: 225000, rep: 75000, arv: 425000, loan: 250000, addr: '412 Oak St, Charlotte NC', verdict: 'Strong Flip', cls: 'hot', hot: true, profit: 60000, roi: 20, financed: true, hold: 6, self: false, ...extra });
  // Blank facts (the analyzer stores null) → no keys, never a default.
  const pS = paramsOf(viaAnalyzer(strRec({ ptype: null, units: null })));
  ok(!('ptype' in pS) && !('units' in pS) && !('band' in pS), '§12 [A4] STR with unknown type / units sends no ptype, units or band (never SFR / 1)');
  eq(keysOf(viaAnalyzer(strRec({ ptype: null, units: null }))), 'addr,annualUtilities,city,exit,hoaStatus,loan,monthlyHoa,pp,purpose,src,state,strOccupancyPct,strRevenueAnnual', '§12 [A4] STR key set gains no property fact when the facts are unknown');
  const pF = paramsOf(viaAnalyzer(flipRec({ ptype: null, units: null })));
  ok(!('ptype' in pF) && !('units' in pF) && !('band' in pF), '§12 [A4] F&F with unknown type / units sends no ptype, units or band');
  eq(keysOf(viaAnalyzer(flipRec({ ptype: null, units: null }))), 'addr,arv,city,exit,loan,pp,purpose,rehab,src,state', '§12 [A4] F&F contract (minus tier, C2) unchanged when the facts are unknown');
  // Supplied facts travel verbatim; the 5–8 / 9+ options translate to CPC's Multifamily (LTR / BRRRR law).
  const pS2 = paramsOf(viaPipeline(strRec({ ptype: '2–4 Unit', units: 3 }), 50));
  eq(pS2.ptype, '2–4 Unit', '§12 [A4] a supplied STR type travels verbatim'); eq(pS2.units, '3', '§12 [A4] a supplied STR unit count travels'); ok(!('band' in pS2), '§12 [A4] no band is emitted for STR (CPC derives it from units)');
  const pF2 = paramsOf(viaPipeline(flipRec({ ptype: 'Condo', units: 1 }), 51));
  eq(pF2.ptype, 'Condo', '§12 [A4] a supplied F&F type travels verbatim'); eq(pF2.units, '1', '§12 [A4] a supplied unit count of 1 travels because the USER supplied it');
  eq(paramsOf(viaPipeline(strRec({ ptype: '5–8 Unit', units: 6 }), 52)).ptype, 'Multifamily', '§12 [A4] "5–8 Unit" → Multifamily (CPC has no 5–8 option)');
  eq(paramsOf(viaPipeline(flipRec({ ptype: '9+ Unit', units: 12 }), 53)).ptype, 'Multifamily', '§12 [A4] "9+ Unit" → Multifamily');
  ok(!('units' in paramsOf(viaPipeline(strRec({ units: 0 }), 54))) && !('units' in paramsOf(viaPipeline(strRec({ units: -2 }), 55))), '§12 [A4] a non-positive unit count is omitted, never repaired');
  ok(!('ptype' in paramsOf(viaPipeline(strRec({ ptype: '   ' }), 56))), '§12 [A4] a whitespace type is omitted');
  // Pre-A4 records (no keys at all) behave exactly as before.
  const legacy = strRec({}); delete legacy.ptype; delete legacy.units;
  eq(keysOf(viaPipeline(legacy, 57)), 'addr,annualUtilities,city,exit,hoaStatus,loan,monthlyHoa,pp,purpose,src,state,strOccupancyPct,strRevenueAnnual', '§12 [A4] a pre-A4 STR record gains no property fact');
  // LTR / BRRRR are untouched by A4 (their type / units law was already in force).
  const pL = paramsOf(viaPipeline(ltrResult({ ...ORANGE_IN, down: 25, util: 0 }), 58));
  eq(pL.ptype, 'SFR', '§12 [A4] LTR still sends its selected type'); eq(pL.units, '1', '§12 [A4] LTR still sends its unit count'); eq(pL.band, '1-4', '§12 [A4] LTR still sends band');
}

console.log('— §13 Wave A · A1: City / State — hardened parser (prefer blank over wrong) + structured fields —');
{
  const P = CP.parseCityState;
  const cases = [
    ['6001 South Kings Hwy, Myrtle Beach SC',                 { city: 'Myrtle Beach', state: 'SC' }, 'City ST'],
    ['6001 S Kings Hwy, Myrtle Beach, SC 29575',              { city: 'Myrtle Beach', state: 'SC' }, 'City, ST ZIP'],
    ['6001 S Kings Hwy, Myrtle Beach, SC 29575, USA',         { city: 'Myrtle Beach', state: 'SC' }, 'Android / Chrome autofill: trailing ", USA" (the live defect)'],
    ['6001 S Kings Hwy, Myrtle Beach, SC, USA',               { city: 'Myrtle Beach', state: 'SC' }, 'trailing ", USA" without ZIP'],
    ['6001 S Kings Hwy, Myrtle Beach, SC 29575, United States', { city: 'Myrtle Beach', state: 'SC' }, 'trailing ", United States"'],
    ['6001 S Kings Hwy, Myrtle Beach, South Carolina 29575',  { city: 'Myrtle Beach', state: 'SC' }, 'full state name as its own segment, ZIP agrees'],
    ['6001 S Kings Hwy, Myrtle Beach South Carolina 29575',   { city: 'Myrtle Beach', state: 'SC' }, 'full state name inside the segment, ZIP agrees'],
    ['6001 S Kings Hwy, Myrtle Beach South Carolina',         {}, 'full state name inside the segment with NO ZIP stays blank ("Port Washington" is a city)'],
    ['100 Broadway, New York New York 10001',                 { city: 'New York', state: 'NY' }, 'two-word city + two-word state, ZIP agrees'],
    ['100 Broadway, New York New York',                       {}, '…and blank without the ZIP'],
    ['123 Main St, Port Washington',                          {}, 'a multi-word city ending in a state name is NOT a state (Port Washington NY/WI)'],
    ['9 Elm, Port Washington 11050',                          {}, 'pass 2: with a ZIP the ZIP must AGREE — 110 is New York, not Washington → blank, never Port / WA'],
    ['5 Elm Rd, Mount Washington 21209',                      {}, 'pass 2: the former documented limit is closed — 212 is Maryland → blank, never Mount / WA'],
    ['1 Foo Rd, West New York 07093',                         {}, 'pass 2: 070 is New Jersey → blank, never West / NY'],
    ['6001 S Kings Hwy, Myrtle Beach, sc',                    { city: 'Myrtle Beach', state: 'SC' }, 'lower-case code as its own segment'],
    ['6001 S Kings Hwy, Myrtle Beach, S.C.',                  { city: 'Myrtle Beach', state: 'SC' }, 'dotted code as its own segment'],
    ['6001 S Kings Hwy, Myrtle Beach sc',                     {}, 'lower-case two-letter token INSIDE a segment is not trusted without a ZIP ("Oak Ct" law)'],
    ['12 Orange St, Bridgeport CT 06604',                     { city: 'Bridgeport', state: 'CT' }, 'Orange Street regression shape (066 is Connecticut)'],
    ['Unit 4B, 100 Ocean Blvd, North Myrtle Beach, SC 29582', { city: 'North Myrtle Beach', state: 'SC' }, 'unit prefix'],
    ['9 Park Pl, Washington DC 20001',                        { city: 'Washington', state: 'DC' }, 'Washington the city, DC the state, ZIP agrees'],
    ['PO Box 12, Bend OR',                                    { city: 'Bend', state: 'OR' }, 'upper-case code beside a mixed-case city, no ZIP'],
    ['12 W Main St, Mesa AZ 85201-1234',                      { city: 'Mesa', state: 'AZ' }, 'ZIP+4 agrees'],
    ['100 N Main, La Grange, KY',                             { city: 'La Grange', state: 'KY' }, 'city containing "La" is fine as its own segment'],
    ['2 Rue, Paris TX 75460',                                 { city: 'Paris', state: 'TX' }, 'Paris, Texas'],
    ['12 Elm Rd, Oak Ct',                                     {}, '"Oak Ct" as the last segment stays blank (Ct is a street suffix)'],
    ['12 Elm Rd, Oak Ct 29577',                               {}, 'pass 2: a ZIP vouches for NOTHING it disagrees with — 295 is South Carolina, never Oak / CT'],
    ['Unit 2, 418 Oak Ct 29577',                              {}, 'pass 2: a comma before the street line does not rescue "Oak Ct" (street line has digits; ZIP disagrees)'],
    ['Apt B, 418 OAK CT 29577',                               {}, 'pass 2: all caps + ZIP: ZIP disagrees → blank'],
    ['Unit 2, 5 Palm La 70801',                               {}, 'pass 2→4: "Palm La" is Palm Lane — a Title-case suffix code is never a state, even with an agreeing ZIP → blank'],
    ['Suite 400, 1234 Peachtree St NE',                       {}, 'pass 2: a directional is never a state, and the street line has digits'],
    ['Apt 2, 1234 Peachtree St NE',                           {}, 'pass 2: same'],
    ['12 ELM RD, OAK CT',                                     {}, 'pass 2: ALL-CAPS input without a ZIP never auto-fills (the case signal is gone)'],
    ['SUITE 400, 1234 PEACHTREE ST NE',                       {}, 'pass 2: all caps + directional → blank'],
    ['C/O SMITH, 100 PALM LA',                                {}, 'pass 2: all caps → blank'],
    ['50 N Sandusky St, Delaware 43015',                      {}, 'pass 2: Delaware, OHIO — 430 is Ohio → blank, never DE'],
    ['1600 Pennsylvania Ave, Washington 20500',               {}, 'pass 2: Washington, DC — 205 is DC → blank, never WA'],
    ['123 E Main St, Wyoming 49509',                          {}, 'pass 2: Wyoming, MICHIGAN → blank'],
    ['10 W Cherry St, Nevada 64772',                          {}, 'pass 2: Nevada, MISSOURI → blank'],
    ['1234 Main St, Apt B, Washington',                       {}, 'pass 2: a secondary-address line is never a city; no ZIP → blank'],
    ['1234 Main St, Suite A, Delaware',                       {}, 'pass 2: same'],
    ['1234 Main St, Unit B, SC 29575',                        { state: 'SC' }, 'pass 2: state only — "Unit B" is never shipped as a city'],
    ['6001 S Kings Hwy Myrtle Beach SC 29575-1234',           {}, 'comma-free address never auto-fills'],
    ['418 Oak Ct 29577',                                      {}, 'comma-free + ZIP + street suffix: blank, never CT'],
    ['1234 Peachtree St NE 30309',                            {}, 'comma-free + ZIP + directional: blank, never Nebraska'],
    ['6001 S Kings Hwy Myrtle Beach SC 29575 USA',            {}, 'comma-free + ZIP + country: blank'],
    ['6001 S Kings Hwy, Myrtle Beach',                        {}, 'no state → nothing'],
    ['12 Oak Ct',                                             {}, 'street suffix "Ct" is NOT Connecticut (prefer blank over wrong)'],
    ['5 Palm La',                                             {}, '"La" is not Louisiana'],
    ['400 Cherry Pa',                                         {}, '"Pa" is not Pennsylvania'],
    ['412 Oak St',                                            {}, 'street only'],
    ['318 Greenwood Ave, Washington',                         {}, 'a lone state name after a street stays blank (Washington the city, or the state? — no ZIP)'],
    ['123 Main St, SC 29575',                                 { state: 'SC' }, 'an agreeing ZIP keeps a lone state token: state only, the street is never a city'],
    ['123 Main St, SC 29575, USA',                            { state: 'SC' }, '…with a country suffix too'],
    ['318 Greenwood Ave, Seattle Washington 98101',           { city: 'Seattle', state: 'WA' }, 'city + state name, ZIP agrees'],
    ['318 Greenwood Ave, Seattle Washington',                 {}, 'city + state name without a ZIP stays blank'],
    ['1 Main St, Raleigh, NC 27601, USA',                     { city: 'Raleigh', state: 'NC' }, 'the addrfields 9+ fixture'],
    ['5 Shore Rd, Wilmington NC 28401',                       { city: 'Wilmington', state: 'NC' }, 'the STR fixture'],
    ['412 Oak St, Charlotte NC',                              { city: 'Charlotte', state: 'NC' }, 'the F&F fixture'],
    ['1 Foo St, Springfield MA 01103',                        { city: 'Springfield', state: 'MA' }, 'a leading-zero ZIP (011 is Massachusetts)'],
    // pass 3 (verification refuter): geocoder shapes with a county segment, USPS Pub 28 designators, doubled tokens
    ['412 Oak St, Charlotte, Mecklenburg County, North Carolina, 28202, United States', { city: 'Charlotte', state: 'NC' }, 'pass 3: OpenStreetMap / Nominatim shape — the county steps back to the city, never ships as the city'],
    ['100 Ocean Blvd, Myrtle Beach, Horry County, South Carolina, 29577, United States', { city: 'Myrtle Beach', state: 'SC' }, 'pass 3: same, two-word city'],
    ['55 Main St, Media, Delaware County, Pennsylvania, 19063, United States', { city: 'Media', state: 'PA' }, 'pass 3: "Delaware County" is neither a city nor a state'],
    ['412 Oak St, Charlotte, Mecklenburg County, NC 28202',    { city: 'Charlotte', state: 'NC' }, 'pass 3: short county form, whole-segment code'],
    ['412 Oak St, Charlotte, Mecklenburg County NC 28202',     { city: 'Charlotte', state: 'NC' }, 'pass 3: county inside the state segment'],
    ['412 Oak St, Mecklenburg County, NC 28202',               { state: 'NC' }, 'pass 3: county with no city before it → state only (the street line is never a city)'],
    ['412 Oak St, Rear, NC 28202',                             { state: 'NC' }, 'pass 3: "Rear" is a USPS secondary designator, never a city'],
    ['412 Oak St, Basement, NC 28202',                         { state: 'NC' }, 'pass 3: "Basement" likewise'],
    ['412 Oak St, Penthouse, NC 28202',                        { state: 'NC' }, 'pass 3: "Penthouse" likewise'],
    ['412 Oak St, Attn Jane Doe, NC 28202',                    { state: 'NC' }, 'pass 3: an attention line is never a city'],
    ['412 Oak St, Charlotte, NC, NC 28202',                    { state: 'NC' }, 'pass 3: a doubled state token is never the city (state only, never city "NC")'],
    ['412 Oak St, Charlotte, North Carolina, 28202, United States', { city: 'Charlotte', state: 'NC' }, 'pass 3: control — ZIP as its own segment, country suffix'],
    // pass 3 (critic): the secondary rule must be anchored to USPS shapes — real cities that START with a designator word survive
    ['1 Main St, Key West, FL 33040',                          { city: 'Key West', state: 'FL' }, 'pass 3: "Key West" is a city, not "Key <identifier>"'],
    ['1 Main St, Key Largo, FL 33037',                         { city: 'Key Largo', state: 'FL' }, 'pass 3: Key Largo'],
    ['1 Main St, Front Royal, VA 22630',                       { city: 'Front Royal', state: 'VA' }, 'pass 3: Front Royal'],
    ['1 Main St, Upper Arlington, OH 43221',                   { city: 'Upper Arlington', state: 'OH' }, 'pass 3: Upper Arlington'],
    ['1 Main St, Lower Burrell, PA 15068',                     { city: 'Lower Burrell', state: 'PA' }, 'pass 3: Lower Burrell'],
    ['1 Main St, Ste. Genevieve, MO 63670',                    { city: 'Ste. Genevieve', state: 'MO' }, 'pass 3: "Ste." followed by a name is a city, not a suite'],
    ['1 Main St, Ste 400, MO 63670',                           { state: 'MO' }, 'pass 3: "Ste 400" is a suite → state only'],
    ['1 Main St, Apt. 4B, MO 63670',                           { state: 'MO' }, 'pass 3: dotted designator + identifier'],
    ['1 Main St, Lot 7, MO 63670',                             { state: 'MO' }, 'pass 3: "Lot 7"'],
    ['1 Main St, #4, MO 63670',                                { state: 'MO' }, 'pass 3: "#4"'],
    ['1 Main St, Key Biscayne, FL 33149',                      { city: 'Key Biscayne', state: 'FL' }, 'pass 3/4: a designator word followed by a NAME is not a designator (real city, real ZIP)'],
    ['1 Main St, Houston, TX 77058',                           { city: 'Houston', state: 'TX' }, 'pass 4: control — a real Houston ZIP'],
    ['1 Foo Rd, Main St NE 68102',                             { state: 'NE' }, 'pass 3: a street line beside an agreeing-ZIP state is never the city → state only'],
    ['1 Foo Rd, Elm Ave, NC 28202',                            { state: 'NC' }, 'pass 3: same, whole-segment state'],
    ['1234 Farnam St, Omaha NE',                               {}, 'pass 3: DOCUMENTED LIMIT — Nebraska in the "City NE" shape with no ZIP stays blank (NE reads as a directional)'],
    ['1234 Farnam St, Omaha, NE',                              { city: 'Omaha', state: 'NE' }, 'pass 3: …the comma form parses'],
    ['1234 Farnam St, Omaha NE 68102',                         { city: 'Omaha', state: 'NE' }, 'pass 3: …and so does the ZIP form'],
    ['10 W Cherry St, Nevada, MO 64772',                       { city: 'Nevada', state: 'MO' }, 'pass 3: a state-name city with a comma before its state is fine'],
    ['1 Main St, Washington, DC 56901',                        { city: 'Washington', state: 'DC' }, 'pass 3/4: an unknown ZIP prefix (569, a DC parcel-return range not in the table) neither vouches nor vetoes — the whole-segment rule decides (coherent fixture)'],
    ['1 Main St, Washington DC 56901',                         {}, 'pass 4: …but the IN-SEGMENT form is refused with an unknown prefix (documented: only the whole-segment form is accepted then)'],
    ['1 Main St, Tamuning, GU 96913',                          {}, 'pass 4: Guam is not a state → blank'],
    ['1 Main St, Charlotte Amalie, VI 00801',                  {}, 'pass 3: VI is not a state → blank'],
    ['1 Main St, Conway, SC 29526',                            { city: 'Conway', state: 'SC' }, 'pass 3: "way" inside a word is not a street suffix'],
    ['1 Main St, Broadway, VA 22815',                          { city: 'Broadway', state: 'VA' }, 'pass 3: Broadway likewise'],
    ['1 Main St, Unity, ME 04988',                             { city: 'Unity', state: 'ME' }, 'pass 3: "Unity" is a city — a designator needs a space before its identifier'],
    ['1 Main St, Unit 4, ME 04988',                            { state: 'ME' }, 'pass 3: "Unit 4" is a designator'],
    ['1 Main St, Reardan, WA 99029',                           { city: 'Reardan', state: 'WA' }, 'pass 3/4: a bare designator must be the WHOLE word ("Rear" ≠ "Reardan"; real city, real ZIP)'],
    // pass 4 (verification refuters): street lines with spelled-out suffixes / directionals, mail lines, Title-case suffix codes, West Virginia, pasted separators
    ['1 Foo Rd, Elm Avenue, NC 28202',                         { state: 'NC' }, 'pass 4: a spelled-out street suffix is a street line → state only'],
    ['1 Foo Rd, Oak Boulevard, NC 28202',                      { state: 'NC' }, 'pass 4: same'],
    ['1 Foo Rd, Main St NE, GA 30309',                         { state: 'GA' }, 'pass 4: a trailing directional does not rescue a street line'],
    ['Apt 5, M St SW, DC 20024',                               { state: 'DC' }, 'pass 4: same, DC quadrant'],
    ['Lot 12, Pine Ridge Trail, NC 28712',                     { state: 'NC' }, 'pass 4: "Trail" is a suffix'],
    ['APT 5, PEACHTREE STREET NE, GA 30309',                   { state: 'GA' }, 'pass 4: all-caps street line beside a whole-segment state + agreeing ZIP → state only'],
    ['1 Main St, General Delivery, NC 28202',                  { state: 'NC' }, 'pass 4: a mail-handling line is never a city'],
    ['1 Main St, Rural Route, NC 28202',                       { state: 'NC' }, 'pass 4: same'],
    ['12 Elm Rd, Oak Ct 06604',                                {}, 'pass 4: a Title-case "Ct" is Court, never Connecticut — even beside an agreeing ZIP → blank, never Oak / CT'],
    ['12 Elm Rd, Palm La 70801',                               {}, 'pass 4: Title-case "La" is Lane → blank'],
    ['12 Orange St, Bridgeport ct 06604',                      { city: 'Bridgeport', state: 'CT' }, 'pass 4: a code typed lower-case beside an agreeing ZIP still parses (only the Title-case street-word shape is refused)'],
    ['1 Main St, Charleston West Virginia 25301',              { city: 'Charleston', state: 'WV' }, 'pass 4: "Virginia" contradicts the WV ZIP, so the loop keeps looking and finds "West Virginia"'],
    ['412 Oak St, Charlotte, NC 28202,',                       { city: 'Charlotte', state: 'NC' }, 'pass 4: a trailing comma is noise'],
    ['412 Oak St\nCharlotte\nNC 28202',                        { city: 'Charlotte', state: 'NC' }, 'pass 4: newlines are separators (mobile multi-line paste)'],
    ['412 Oak St; Charlotte; NC 28202',                        { city: 'Charlotte', state: 'NC' }, 'pass 4: semicolons likewise'],
    ['412 Oak St, Charlotte, NC 282021234',                    { city: 'Charlotte', state: 'NC' }, 'pass 4: a 9-digit ZIP without the hyphen'],
    ['1 Main St, Rockville Centre, NY 11570',                  { city: 'Rockville Centre', state: 'NY' }, 'pass 4: "Centre" is not a street suffix here'],
    ['1 Main St, Circle, AK 99733',                            { city: 'Circle', state: 'AK' }, 'pass 5: Circle, Alaska is a city — a place-name word without a directional is not a street line'],
    // pass 5 (verification refuters): spelled-out directionals; place-name suffix words stay cities
    ['Peachtree Street Northeast, Fulton County, Georgia, 30309, United States', { state: 'GA' }, 'pass 5: a street line with a SPELLED-OUT directional (OSM shape, no city) → state only, never the street as the city'],
    ['Ocean Drive South, Horry County, South Carolina, 29575, United States', { state: 'SC' }, 'pass 5: same'],
    ['Lake Shore Drive North, Cook County, Illinois, 60611',   { state: 'IL' }, 'pass 5: same'],
    ['1 Foo Rd, Elm Avenue Northeast, NC 28202',               { state: 'NC' }, 'pass 5: same, comma form'],
    ['1 Foo Rd, Main St North, NC 28202',                      { state: 'NC' }, 'pass 5: abbreviated suffix + spelled-out directional'],
    ['Peachtree Street Northeast, Atlanta, Fulton County, Georgia, 30309', { city: 'Atlanta', state: 'GA' }, 'pass 5: control — with the city present it is the city'],
    ['412 Oak St, Federal Way, WA 98003',                      { city: 'Federal Way', state: 'WA' }, 'pass 5: Federal Way is a city (place-name suffix word, no directional)'],
    ['412 Oak St, Temple Terrace, FL 33617',                   { city: 'Temple Terrace', state: 'FL' }, 'pass 5: Temple Terrace'],
    ['412 Oak St, Franklin Square, NY 11010',                  { city: 'Franklin Square', state: 'NY' }, 'pass 5: Franklin Square'],
    ['412 Oak St, College Place, WA 99324',                    { city: 'College Place', state: 'WA' }, 'pass 5: College Place'],
    ['412 Oak St, Green Lane, PA 18054',                       { city: 'Green Lane', state: 'PA' }, 'pass 5: Green Lane'],
    ['412 Oak St, Grand Terrace, CA 92313',                    { city: 'Grand Terrace', state: 'CA' }, 'pass 5: Grand Terrace'],
    ['1 Foo Rd, Ocean Way NE, NC 28202',                       { state: 'NC' }, 'pass 5: a place-name suffix word WITH a directional is a street line'],
    ['1 Foo Rd, Ocean Way Northeast, NC 28202',                { state: 'NC' }, 'pass 5: same, spelled out'],
    ['1 Foo Rd, Elm Ter, NC 28202',                            { state: 'NC' }, 'pass 5: an abbreviated place-name suffix is a street line'],
    // pass 6 (verification refuter): a spelled-out single-word state name needs a ZIP witness; USPS abbreviations
    ['1 Main St, Old Town, Nevada',                            {}, 'pass 6: "Nevada" as the last segment with no ZIP is as likely Nevada, MO → blank, never NV'],
    ['1 Main St, Riverside, Delaware',                         {}, 'pass 6: Delaware, OH → blank, never DE'],
    ['1 Main St, Uptown, California',                          {}, 'pass 6: California, PA / MD → blank, never CA (a referred-out state)'],
    ['1 Main St, Georgetown, Washington',                      {}, 'pass 6: Washington the city → blank, never WA'],
    ['1 Main St, Miami, Florida',                              {}, 'pass 6: DOCUMENTED LIMIT — a one-word state name with no ZIP blanks'],
    ['1 Main St, Miami Beach, Florida 33139',                  { city: 'Miami Beach', state: 'FL' }, 'pass 6: …an agreeing ZIP makes it confident (33139 is Miami Beach)'],
    ['1 Main St, Miami, FL',                                   { city: 'Miami', state: 'FL' }, 'pass 6: …and a code stands on its own'],
    ['6001 S Kings Hwy, Myrtle Beach, South Carolina',         { city: 'Myrtle Beach', state: 'SC' }, 'pass 6: a multi-word state name stands on its own without a ZIP'],
    ['100 Flatbush Ave, Brooklyn, New York',                   { city: 'Brooklyn', state: 'NY' }, 'pass 6: same, New York'],
    ['1 Main St, Charleston, West Virginia',                   { city: 'Charleston', state: 'WV' }, 'pass 6: same, West Virginia'],
    ['1 Foo Rd, Oak Wy, NC 28202',                             { state: 'NC' }, 'pass 6: "Wy" is the USPS abbreviation of Way → street line'],
    ['1 Foo Rd, Oak Xing, NC 28202',                           { state: 'NC' }, 'pass 6: "Xing" (Crossing) likewise'],
    ['Elm Trce, Mecklenburg County, North Carolina, 28202, United States', { state: 'NC' }, 'pass 6: an abbreviated street line reached through the county step-back → state only'],
    ['418, Oak Cove, Horry County, South Carolina, 29577, United States', { city: 'Oak Cove', state: 'SC' }, 'pass 6: DOCUMENTED ECHO — an unlisted street word in a city-less paste ships as the user\'s own text; the state is right'],
    ['1 Main St, Oak Ridge, TN 37830',                         { city: 'Oak Ridge', state: 'TN' }, 'pass 6: control — "Ridge" spelled out is a city word (Oak Ridge, Glen Cove, Grants Pass, Chevy Chase, Mountain View stay cities)'],
    ['1 Main St, Glen Cove, NY 11542',                         { city: 'Glen Cove', state: 'NY' }, 'pass 6: control'],
    ['1 Main St, Mountain View, CA 94040',                     { city: 'Mountain View', state: 'CA' }, 'pass 6: control'],
    // pass 7 (verification refuter + critic): Wy joins the suffix-code guard; the all-caps echo and the Title-case-only guard are pinned as law
    ['1 Foo Rd, Oak Wy 82001',                                 {}, 'pass 7: a Title-case "Wy" is Way, never Wyoming — even beside an agreeing ZIP → blank'],
    ['1 Foo Rd, OAK WY 82001',                                 { city: 'OAK', state: 'WY' }, 'pass 7: DOCUMENTED ECHO — all-caps cannot be told from a code typed as a code; the state is right'],
    ['12 ELM RD, OAK CT 06604',                                { city: 'OAK', state: 'CT' }, 'pass 7: DOCUMENTED ECHO — same, and the reason the guard is Title-case only:'],
    ['12 ORANGE ST, BRIDGEPORT CT 06604',                      { city: 'BRIDGEPORT', state: 'CT' }, 'pass 7: …a real all-caps MLS paste of the Orange Street shape must keep parsing'],
    ['418 Oak Wy, Cheyenne, WY 82001',                         { city: 'Cheyenne', state: 'WY' }, 'pass 7: control — a normal Wyoming address'],
    ['1 Main St, Trail, MN 56684',                             { state: 'MN' }, 'pass 7: DOCUMENTED LIMIT — a municipality whose whole name is a street word (Trail, Minnesota) → state only'],
    ['1 Main St, Highway, KY 41465',                           { state: 'KY' }, 'pass 7: same (Highway, Kentucky)'],
    ['412 OAK ST, CHARLOTTE NC',                               {}, 'pass 7: DOCUMENTED LIMIT — all-caps with an in-segment code and no ZIP → blank'],
    ['412 OAK ST, CHARLOTTE, NC',                              { city: 'CHARLOTTE', state: 'NC' }, 'pass 7: …the comma form parses'],
    ['1 Main St, Bonita Spgs, FL 34134',                       { state: 'FL' }, 'pass 7: a user-abbreviated city withholds the city (blank, never wrong)'],
    ['',                                                      {}, 'empty'],
    [null,                                                    {}, 'null'],
  ];
  for (const [addr, want, label] of cases) eq(JSON.stringify(P(addr)), JSON.stringify(want), `§13 parse "${addr}" — ${label}`);
  eq(CP.normalizeStateToken('South Carolina'), 'SC', '§13 normalizeStateToken accepts a full name'); eq(CP.normalizeStateToken('sc'), 'SC', '§13 …and a lower-case code'); eq(CP.normalizeStateToken('S.C.'), 'SC', '§13 …and a dotted code'); eq(CP.normalizeStateToken('ZZ'), null, '§13 …and rejects a non-state');
  for (const [z, st] of [['06604', 'CT'], ['29577', 'SC'], ['30309', 'GA'], ['43015', 'OH'], ['20500', 'DC'], ['20001', 'DC'], ['07093', 'NJ'], ['49509', 'MI'], ['64772', 'MO'], ['21209', 'MD'], ['11050', 'NY'], ['01103', 'MA'], ['73301', 'TX'], ['73101', 'OK'], ['88510', 'TX'], ['96910', null], ['09001', null], ['', null]]) eq(CP.zipState(z), st, `§13 zipState(${z}) = ${st}`);
  // Structured fields are the authority; the parser is only the fallback for pre-A1 records.
  const base = ltrResult({ ...ORANGE_IN, down: 25, util: 0 });
  const typed = { ...base, addr: 'somewhere unparseable', city: 'North Myrtle Beach', state: 'south carolina' };
  const pT = paramsOf(viaPipeline(typed, 60));
  eq(pT.city, 'North Myrtle Beach', '§13 the typed City travels verbatim even when the address does not parse'); eq(pT.state, 'SC', '§13 the typed State is normalized to its code');
  const cleared = { ...base, city: null, state: null };
  const pC = paramsOf(viaPipeline(cleared, 61));
  ok(!('city' in pC) && !('state' in pC), '§13 a deliberately cleared City / State (null on the record) is OMITTED — the parser never overrides the user');
  const badState = { ...base, city: 'Bridgeport', state: 'ZZ' };
  const pB = paramsOf(viaPipeline(badState, 62));
  eq(pB.city, 'Bridgeport', '§13 city travels'); ok(!('state' in pB), '§13 a non-state value is omitted, never sent to CPC\'s dropdown');
  const legacy = { ...base }; delete legacy.city; delete legacy.state;
  const pL = paramsOf(viaPipeline(legacy, 63));
  eq(pL.city, 'Bridgeport', '§13 a pre-A1 record (no keys) falls back to the parser'); eq(pL.state, 'CT', '§13 …state too');
  const legacyUsa = { ...legacy, addr: '12 Orange St, Bridgeport, CT 06604, USA' };
  eq(paramsOf(viaPipeline(legacyUsa, 64)).state, 'CT', '§13 a pre-A1 record with an Android-style address now parses (the live defect is closed for old cards too)');
  eq(JSON.stringify(CP.addressHandoff({ addr: '1 Main St, Raleigh, NC 27601, USA', city: null, state: null })), '{}', '§13 addressHandoff honours explicit nulls over the parser');
  eq(JSON.stringify(CP.addressHandoff({ addr: '1 Main St, Raleigh, NC 27601, USA' })), '{"city":"Raleigh","state":"NC"}', '§13 addressHandoff parses when the keys are absent');
  const cpSrc = readFileSync(join(ROOT, 'docs', 'src', 'js', 'clearpath.js'), 'utf8');
  eq((cpSrc.match(/= addressHandoff\(r\)/g) || []).length, 2, '§13 buildDealParams and buildBrrrSummary both read the structured components (one helper)');
  eq((cpSrc.replace(/\/\/[^\n]*/g, '').match(/parseCityState\(r\.addr\)/g) || []).length, 1, '§13 the address is parsed directly in exactly one place — the helper\'s pre-A1 fallback');
  const ltrSrc = readFileSync(join(ROOT, 'docs', 'src', 'js', 'ltr.js'), 'utf8'), brrrSrc = readFileSync(join(ROOT, 'docs', 'src', 'js', 'brrr.js'), 'utf8');
  ok(/\.\.\.addressHandoff\(info\)/.test(ltrSrc) && /\.\.\.addressHandoff\(info\)/.test(brrrSrc), '§13 the 9+ referral handoffs carry the structured City / State (they used to send addr only)');
}

// RE-PIN 2026-12-24: the five short-term key-set pins above gained strOccupancyPct and strRevenueAnnual. Reason: Clear Path's funding
// form part 2 reads a short-term request's income as yearly revenue at full occupancy plus occupancy (owner ruling 2026-12-22;
// key names confirmed 2026-12-24). The keys are additive: a receiver that does not know them ignores them. §14 pins the new behaviour.
console.log('— §14 short-term rental states its income (Clear Path funding form part 2, key names confirmed 2026-12-24) —');
{
  const strRec = (extra) => ({ type: 'rental', addr: '5 Shore Rd, Wilmington NC 28401', price: 400000, down: 20, rent: 90000, occ: 65, mgmt: 3, pm: 8, tax: 4000, taxStatus: 'valid', maint: 2000, furnish: 15000, util: 0, hoa: 0,
    tgtCoc: 6, interestRate: 0.0675, cashflow: 1000, coc: 5, capRate: 6, noi: 30000, debt: 25000, downAmt: 80000, dscr: 1.2, verdict: 'x', cls: 'warm', hot: false, ...extra });
  const pA = paramsOf(viaAnalyzer(strRec()));
  eq(pA.strRevenueAnnual, '90000', '§14 the yearly revenue at 100% occupancy travels in whole dollars (the figure in the Annual revenue box)');
  eq(pA.strOccupancyPct, '65', '§14 the occupancy travels as a percent');
  eq(viaPipeline(strRec(), 70), viaAnalyzer(strRec()), '§14 analyzer and pipeline paths build the identical URL');
  // The receiver's own readers (clearpath-capital-site app/_lib/shortTermRental.ts: handoffStrRevenue, parseStrOccupancy).
  const cpcRevenue = (s) => /^\d{1,12}(\.\d+)?$/.test(s) && Math.round(Number(s)) > 0;
  const cpcOccupancy = (s) => /^\d{1,3}(\.\d{1,2})?$/.test(s) && Number(s) > 0 && Number(s) <= 100;
  for (const [rent, occ, wantRev, wantOcc] of [[90000, 65, '90000', '65'], [90000.6, 62.5, '90001', '62.5'], [1, 100, '1', '100'], [123456, 62.333, '123456', '62.33'], [50000, 33.3, '50000', '33.3'], [50000, 0.5, '50000', '0.5'], ['90000', '65', '90000', '65']]) {
    const p = paramsOf(viaPipeline(strRec({ rent, occ }), 71));
    eq(p.strRevenueAnnual, wantRev, `§14 revenue ${rent} is sent as ${wantRev}`); eq(p.strOccupancyPct, wantOcc, `§14 occupancy ${occ} is sent as ${wantOcc}`);
    ok(cpcRevenue(p.strRevenueAnnual) && cpcOccupancy(p.strOccupancyPct), `§14 ${wantRev} / ${wantOcc} are values the Clear Path form reads`);
  }
  // Unusable figures are left out, never repaired and never sent as 0; the other key still travels.
  for (const occ of [0, -5, 150, 100.01, 'abc', '', null, undefined, NaN, Infinity, true, 0.004]) {
    const p = paramsOf(viaPipeline(strRec({ occ }), 72));
    ok(!('strOccupancyPct' in p) && p.strRevenueAnnual === '90000', `§14 occupancy ${String(occ)} is omitted; the revenue still travels`);
  }
  for (const rent of [0, -90000, 0.4, 'abc', '', null, undefined, NaN, Infinity, true, 1e13]) {
    const p = paramsOf(viaPipeline(strRec({ rent }), 73));
    ok(!('strRevenueAnnual' in p) && p.strOccupancyPct === '65', `§14 revenue ${String(rent)} is omitted; the occupancy still travels`);
  }
  // A record saved before 3.5.2 could hold occupancy 0 for a blank box (the analysis ran at 65%): the hand-off does not guess it.
  const old = strRec(); delete old.occ;
  eq(keysOf(viaPipeline(old, 74)), 'addr,annualUtilities,city,exit,hoaStatus,loan,monthlyHoa,pp,purpose,src,state,strRevenueAnnual', '§14 a record with no occupancy sends the revenue alone');
  // Nothing else about a short-term hand-off moved, and no other deal type carries the keys.
  const pS = paramsOf(viaPipeline(strRec(), 75));
  eq(pS.purpose, 'str', '§14 purpose is still str'); eq(pS.exit, 'hold', '§14 exit is still hold'); eq(pS.loan, '320000', '§14 the loan is unchanged'); ok(!('monthlyRent' in pS) && !('dscr' in pS), '§14 no monthly rent or DSCR is sent for a short-term rental (Clear Path derives the booked monthly figure itself)');
  const pL = paramsOf(viaPipeline(ltrResult({ ...ORANGE_IN, down: 25, util: 0 }), 76));
  ok(!('strRevenueAnnual' in pL) && !('strOccupancyPct' in pL), '§14 a long-term rental sends neither key');
  const pF = paramsOf(viaPipeline({ type: 'flip', addr: '12 Orange St, Bridgeport CT 06604', ask: 200000, rep: 50000, arv: 400000, loan: 180000, rent: 90000, occ: 65 }, 77));
  ok(!('strRevenueAnnual' in pF) && !('strOccupancyPct' in pF), '§14 a Fix & Flip sends neither key, even with stray rent / occupancy on the record');
  const pB = paramsOf(viaPipeline({ type: 'brrr', addr: '12 Orange St, Bridgeport CT 06604', price: 200000, rehabTotal: 50000, arv: 400000, refiLoan: 300000, rent: 2500, occ: 65, units: 1 }, 78));
  ok(!('strRevenueAnnual' in pB) && !('strOccupancyPct' in pB), '§14 a BRRRR sends neither key');
  const cpSrc = readFileSync(join(ROOT, 'docs', 'src', 'js', 'clearpath.js'), 'utf8'), fuSrc = readFileSync(join(ROOT, 'docs', 'src', 'js', 'funding.js'), 'utf8');
  eq((cpSrc.match(/strRevenueAnnual: strRevenueHandoff\(r\.rent\),/g) || []).length, 1, '§14 the revenue key is built in exactly one place');
  eq((cpSrc.match(/strOccupancyPct:  strOccupancyHandoff\(r\.occ\),/g) || []).length, 1, '§14 the occupancy key is built in exactly one place');
  ok(cpSrc.indexOf('strRevenueAnnual: strRevenueHandoff') > cpSrc.indexOf('// Rental — STR is the active rental product'), '§14 both keys live in the short-term branch');
  ok(/strRevenueAnnual:'strRevenueAnnual', strOccupancyPct:'strOccupancyPct',/.test(fuSrc), '§14 the URL builder passes both keys under the confirmed names');
  eq(new URL(FU.buildCpcUrl({ pp: 400000, loan: 320000, purpose: 'str', exit: 'hold' })).searchParams.has('strRevenueAnnual'), false, '§14 the URL builder adds nothing when the keys are absent');
}

console.log(`\nhandoffutil: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
