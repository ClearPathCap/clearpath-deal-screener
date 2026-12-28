// UX wave finding 1 — editable Pipeline through the ONE canonical flip engine.
// Run: node --import ./tests/_hooks/register-stubs.mjs tests/dealedit.test.mjs
//
// THE LAW: pipeline editing and the Fix & Flip analyzer share one engine —
// computeFlip / computeFlipStress / flipVerdict in finance.js. This suite
// proves (a) the engine reproduces the analyzer's inline math EXACTLY, on the
// real deal that motivated the wave; (b) the editor recomputes through it,
// preserves identity/ownership/other deals, and stamps update metadata;
// (c) Cancel writes nothing.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const here = dirname(fileURLToPath(import.meta.url));
const src = (rel) => readFileSync(join(here, "..", rel), "utf8");

let pass = 0, fail = 0;
const fails = [];
const ok = (label, v) => { if (v) pass++; else { fail++; fails.push(label); } };

// ── minimal DOM: flat elements + one pipeline card with data-pe fields ───────
const elements = new Map();
const mkEl = (id) => ({
  id, textContent: '', innerHTML: '', value: '', style: {}, dataset: {}, checked: false,
  classList: { _s: new Set(), add(c){this._s.add(c);}, remove(c){this._s.delete(c);},
               contains(c){return this._s.has(c);}, toggle(){} },
  addEventListener(){}, removeEventListener(){}, setAttribute(){}, removeAttribute(){},
  focus(){}, click(){}, select(){}, querySelectorAll: () => [], querySelector: () => null,
});
const el = (id) => { if (!elements.has(id)) elements.set(id, mkEl(id)); return elements.get(id); };

// The edit form reads fields via card.querySelector('[data-pe="x"]').
const peFields = new Map();
const pe = (k) => { if (!peFields.has(k)) peFields.set(k, mkEl('pe-' + k)); return peFields.get(k); };
const card = mkEl('card');
card.querySelector = (sel) => {
  const m = /\[data-pe="([a-z0-9]+)"\]/.exec(sel);
  if (m) return pe(m[1]);
  if (sel === '.deal-detail') return el('detail-host');
  return null;
};

globalThis.location = { search: '', href: 'https://dealfit.example/', pathname: '/' };
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
globalThis.document = {
  getElementById: el,
  querySelector: (sel) => (/\.deal-card\[data-id=/.test(sel) ? card : null),
  querySelectorAll: () => [],
  addEventListener(){}, removeEventListener(){},
  body: mkEl('body'), documentElement: mkEl('html'), createElement: (t) => mkEl('_' + t),
};
globalThis.window = globalThis;
globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
globalThis.matchMedia = () => ({ matches: false, addEventListener(){}, addListener(){} });
globalThis.history = { replaceState(){} };
globalThis.alert = () => {};
const toasts = [];
globalThis.showToast = (m) => toasts.push(m);
console.error = () => {}; console.warn = () => {};

const session = { user: { id: 'u-edit', email: 'qa@example.com' } };
globalThis.__stubSupabase = { session, rpc: {} };

const finance  = await import("../docs/src/js/finance.js");
const auth     = await import("../docs/src/js/auth.js");
const storage  = await import("../docs/src/js/storage.js");
const pipeline = await import("../docs/src/js/pipeline.js");

// ── §A · canonical engine goldens — the REAL 417 Saddlebrooke Rd deal ────────
// Aaron's live underwriting (self-renovating checked — that's what makes
// maxOffer $175,750 rather than $157,500): ask 289k, ARV 365k, rep 98k, hold 5,
// buying 2%, selling 5%, carry $2,150/mo. The verdict the app showed and the
// GC independently confirmed: walk away.
const SB = { ask: 289000, arv: 365000, rep: 98000, hold: 5, cc1: 0.02, cc2: 0.05, carry: 2150, loan: 0, self: true };
const g = finance.computeFlip(SB);
ok("[GOLDEN] Saddlebrooke net profit is exactly -$56,780", g.profit === -56780);
ok("[GOLDEN] Saddlebrooke max offer is exactly $175,750 (75% self rule)", g.maxOffer === 175750);
ok("[GOLDEN] cash required before resale is $403,530 (excludes selling costs)", g.cashIn === 403530);
ok("[GOLDEN] total project cost incl. selling costs is $421,780", g.totalIn + g.sellCost === 421780);
ok("[GOLDEN] all-cash view labels Price/ARV, not LTV", g.ltvLabel === 'Price / ARV' && !g.financed);
const sv = finance.flipVerdict({ profit: g.profit, roi: g.roi, target: 40000, maxOffer: g.maxOffer,
  ...finance.computeFlipStress({ ...SB, financed: false, rate: 0.10, points: 0.03, target: 40000 }), self: true });
// RE-PINNED 2026-12-25 (independent review round 13), finding 5: the headline of a losing deal with no opening offer no longer says "Max Offer".
ok("[GOLDEN] verdict is the walk-away the app showed live", sv.cls === 'pass' && sv.verdict === 'No Profit at This Price — Walk Away');

// Engine identity: the stress test IS the engine on haircut inputs — one formula set.
const stress = finance.computeFlipStress({ ...SB, financed: false, rate: 0.10, points: 0.03, target: 40000 });
const manual = finance.computeFlip({ ...SB, arv: SB.arv * 0.95, rep: SB.rep * 1.1, hold: SB.hold + 1 });
ok("[DEFECT-CLOSING] computeFlipStress === computeFlip(haircut inputs) — no second formula set",
   stress.stressedProfit === manual.profit);
// Financed branch parity with the analyzer's documented math.
const fin = finance.computeFlip({ ...SB, loan: 200000, rate: 0.10, points: 0.03 });
ok("[GOLDEN] financed: interest-only carry over hold", fin.loanInt === 200000 * (0.10 / 12) * 5);
ok("[GOLDEN] financed: points on the loan", fin.loanFees === 200000 * 0.03);
ok("[GOLDEN] financed: cashIn nets out the loan", fin.cashIn === (387000 - 200000) + 5780 + 10750 + fin.finCost);
ok("[GOLDEN] financed: ltv switches to loan/arv", fin.ltvLabel === 'Loan / ARV' && Math.abs(fin.ltvVal - (200000/365000)*100) < 1e-9);

// The analyzer now DELEGATES — its inline copy of the formulas is gone.
const flipSrc = src("docs/src/js/flip.js");
ok("[DEFECT-CLOSING] analyzeFlip calls the canonical engine", /computeFlip\(\{ ask, arv, rep, hold, cc1, cc2, carry, loan, rate, points, self \}\)/.test(flipSrc));
ok("[DEFECT-CLOSING] the inline profit formula is gone from flip.js", !/const profit\s+= arv - sellCost/.test(flipSrc));
ok("[DEFECT-CLOSING] the inline maxOffer formula is gone from flip.js", !/const maxOffer = arv \* \(self/.test(flipSrc));
const finSrc = src("docs/src/js/finance.js");
ok("[DEFECT-CLOSING] the stress test delegates to computeFlip", /const stressedProfit = computeFlip\(\{/.test(finSrc));

// ── §B · edit flow through the real pipeline.js ──────────────────────────────
const DEAL = {
  id: 4001, name: '417 Saddlebrooke Rd — Lake Murray', type: 'flip',
  verdict: 'Counter at Max Offer — Walk Away', cls: 'pass', notes: 'GC visiting Friday',
  date: 'Aug 26, 2026', savedAt: '2026-08-26T12:00:00.000Z',
  market: 'lake-murray-sc', marketLabel: 'Lake Murray SC',
  data: { type: 'flip', addr: '417 Saddlebrooke Rd, Lexington SC', ask: 289000, arv: 365000, rep: 98000,
          hold: 5, cc1: 2, cc2: 5, carry: 2150, target: 40000, sqft: 2100, self: true,
          loan: 0, rate: 0.10, points: 0.03, financed: false,
          profit: -56780, roi: -14.07, maxOffer: 175750 },
  stats: [{ l: 'Profit', v: '-$56,780' }],
};
const OTHER = { id: 4002, name: 'CANARY-LIKE OTHER DEAL', type: 'ltr', verdict: 'X', cls: 'warm',
  notes: '', date: 'Aug 15, 2026', data: { price: 1 }, stats: [] };

let savedPayloads = [];
globalThis.__stubSupabase = { session, rpc: {
  get_pipeline: { data: [DEAL, OTHER], error: null },
  save_pipeline: (args) => { savedPayloads.push(args.p_deals); return { data: { ok: true }, error: null }; },
} };
await auth.initAuthAndEntitlement();
await storage.hydratePipeline();
ok("[HARNESS] cache hydrated with both deals", storage.getDeals().length === 2);

// Seed the edit form: the GC's real bid replaces the planning estimate, seller drops.
// RE-PINNED (provenance/market corrective, same-commit law): the real form now
// carries a market <select data-pe="market"> pre-selected to the deal's stamp,
// and a rep-ownership dataset. The harness seeds both exactly as the form does.
pe('market').value = 'lake-murray-sc';
pe('rep').dataset.repOwned = 'manual';
pe('name').value = '417 Saddlebrooke Rd — Lake Murray';
pe('ask').value = '235,000'; pe('arv').value = '365,000'; pe('rep').value = '82,000';
pe('hold').value = '6'; pe('cc1').value = '2'; pe('cc2').value = '5';
pe('carry').value = '2,150'; pe('target').value = '40,000'; pe('sqft').value = '2100';
pe('rate').value = '10'; pe('points').value = '3'; pe('loan').value = '';
pe('self').checked = false;   // GC does the work now — self no longer true
pe('notes').value = 'GC bid $82k; seller countered 235k';

const res = await pipeline.saveDealEdits(4001);
ok("[DEFECT-CLOSING] edit save resolves saved", res.status === 'saved');
ok("[DEFECT-CLOSING] exactly one durable write", savedPayloads.length === 1);
const cand = savedPayloads[0];
const edited = cand.find(d => d.id === 4001);
const other  = cand.find(d => d.id === 4002);
ok("[DEFECT-CLOSING] deal id is stable across the edit", !!edited);
ok("[DEFECT-CLOSING] every OTHER deal rides forward intact (whole-array law)",
   other && other.name === 'CANARY-LIKE OTHER DEAL' && cand.length === 2);
const expect = finance.computeFlip({ ask: 235000, arv: 365000, rep: 82000, hold: 6,
  cc1: 0.02, cc2: 0.05, carry: 2150, loan: 0, self: false });
ok("[DEFECT-CLOSING] profit recomputed through the canonical engine", edited.data.profit === expect.profit);
ok("[DEFECT-CLOSING] maxOffer recomputed (70% rule — self was unchecked)", edited.data.maxOffer === expect.maxOffer);
ok("[DEFECT-CLOSING] verdict/cls rebaked at the deal level",
   edited.verdict === edited.data.verdict && edited.cls === edited.data.cls);
ok("[DEFECT-CLOSING] stats rebaked to the new numbers", JSON.stringify(edited.stats).includes('Cash-on-Cash ROI'));
ok("[DEFECT-CLOSING] updatedAt + display Updated stamp added",
   typeof edited.updatedAt === 'string' && typeof edited.updated === 'string');
ok("[PRESERVATION] original save date survives", edited.date === 'Aug 26, 2026' && edited.savedAt === DEAL.savedAt);
// RE-PINNED: the editor now persists the market from the explicit selector and
// normalizes the label through getMarketLabel ('Lake Murray, SC' — with comma).
ok("[PRESERVATION] underwritten market association survives the edit",
   edited.market === 'lake-murray-sc' && edited.marketLabel === 'Lake Murray, SC');
ok("[PRESERVATION] address survives (not an editable field this wave)",
   edited.data.addr === '417 Saddlebrooke Rd, Lexington SC');
ok("[DEFECT-CLOSING] notes edit persisted", edited.notes === 'GC bid $82k; seller countered 235k');
ok("[PRESERVATION] schema units preserved: cc whole numbers, rate/points fractions",
   edited.data.cc1 === 2 && edited.data.cc2 === 5 && edited.data.rate === 0.10 && edited.data.points === 0.03);

// Cancel writes NOTHING.
savedPayloads = [];
pipeline.cancelDealEdit(4001);
ok("[DEFECT-CLOSING] cancel performs zero writes", savedPayloads.length === 0);
ok("[DEFECT-CLOSING] cancel leaves the cache at the last saved state",
   storage.getDeals().find(d => d.id === 4001).data.ask === 235000);

// Refusals.
pe('name').value = '   ';
ok("[DEFECT-CLOSING] blank name refused", (await pipeline.saveDealEdits(4001)).status === 'refused-name');
pe('name').value = 'x'; pe('cc1').value = '250';
ok("[DEFECT-CLOSING] out-of-range input refused via shared validateInputs",
   (await pipeline.saveDealEdits(4001)).status === 'invalid');
pe('cc1').value = '2';
ok("[DEFECT-CLOSING] unknown deal id refused", (await pipeline.saveDealEdits(999)).status === 'not-found');
ok("[PRESERVATION] refusals wrote nothing", savedPayloads.length === 0);

// ── §C · save stamps market + savedAt; auto-name mechanism pinned ────────────
const plSrc = src("docs/src/js/pipeline.js");
ok("[DEFECT-CLOSING] new saves stamp the underwritten market", /market:\s+marketId \|\| null/.test(plSrc)
   && /marketLabel: marketId \? getMarketLabel\(marketId\) : null/.test(plSrc));
ok("[DEFECT-CLOSING] new saves carry machine-readable savedAt", /savedAt: new Date\(\)\.toISOString\(\)/.test(plSrc));
ok("[DEFECT-CLOSING] the editor lives in pipeline.js beside the stat baking (no duplicate module)",
   /export async function saveDealEdits/.test(plSrc) && /buildDealStats\('flip', newData\)/.test(plSrc));
ok("[PRESERVATION] the Edit affordance is flip-only this wave", /d\.type === 'flip' \? `<button class="btn-action" onclick="event\.stopPropagation\(\);startDealEdit/.test(plSrc));
const mainSrc = src("docs/src/js/main.js");
ok("[DEFECT-CLOSING] deal name auto-defaults to street — region after analysis",
   /maybeDefaultDealName\('flip-deal-name', 'f-addr'\)/.test(mainSrc));
ok("[DEFECT-CLOSING] a user-customized name is never overwritten",
   /if \(current && current !== nameEl\.dataset\.autoName\) return;/.test(mainSrc));
ok("[DEFECT-CLOSING] street only — no city duplication in the auto name",
   /\.split\(','\)\[0\]\.trim\(\)/.test(mainSrc));

// ── §D · silent-wipe guard at the EDIT surface (hardening ruling 1) ──────────
// The scenario the guard exists for: a session whose hydration failed holds an
// empty/stale cache; an edit-save from it would wholesale-replace the server
// pipeline. Proof: failed hydrate → saveDealEdits refuses honestly with ZERO
// save RPC; a successful re-hydrate re-arms and the same edit then persists.
storage.clearPipelineCache();
globalThis.__stubSupabase = { session, rpc: {
  get_pipeline: { data: null, error: { message: 'network down' } },
  save_pipeline: (args) => { savedPayloads.push(args.p_deals); return { data: { ok: true }, error: null }; },
} };
await auth.initAuthAndEntitlement();
await storage.hydratePipeline();                       // fails
savedPayloads = [];
pe('name').value = 'x';
let staleRes = await pipeline.saveDealEdits(4001);
ok("[DEFECT-CLOSING · WIPE] edit-save after failed hydrate is refused",
   staleRes.status === 'not-found' || (staleRes.status === 'save-failed' && staleRes.failureClass === 'stale'));
ok("[DEFECT-CLOSING · WIPE] zero save RPC — server deals cannot be erased", savedPayloads.length === 0);
// Re-hydrate successfully and prove the path re-arms end to end.
globalThis.__stubSupabase = { session, rpc: {
  get_pipeline: { data: [DEAL, OTHER], error: null },
  save_pipeline: (args) => { savedPayloads.push(args.p_deals); return { data: { ok: true }, error: null }; },
} };
await auth.initAuthAndEntitlement();
await storage.hydratePipeline();
pe('name').value = 'Re-armed'; pe('cc1').value = '2';
pe('ask').value = '235,000'; pe('arv').value = '365,000'; pe('rep').value = '82,000';
staleRes = await pipeline.saveDealEdits(4001);
ok("[DEFECT-CLOSING · WIPE] successful re-hydrate re-arms the edit path",
   staleRes.status === 'saved' && savedPayloads.length === 1);
ok("[DEFECT-CLOSING · WIPE] the re-armed save still carries every other deal",
   savedPayloads[0].some(d => d.id === 4002));

// ── §E · repair provenance (real-operator corrective, defect 1) ──────────────
// PROVEN LIVE: toggling Self-Renovating in the editor left an estimator-owned
// $98,000 untouched while max-offer moved — internally inconsistent. Root
// cause: ownership lived ONLY in analyzer DOM state (dataset.autoFilled /
// userEdited) and was never serialized. The law now: estimator-owned swaps to
// the OTHER governed midpoint from the deal's frozen underwriting snapshot;
// user-owned dollars are never touched; legacy deals without provenance are
// never mutated.
const repair = await import("../docs/src/js/repair.js");

// E0 · the snapshot IS the governed estimator math. Aaron's real numbers are
// mathematically determined by the existing rules: lake-murray-sc has no flip
// entry → Southeast regional fallback {38,82}; self bands are round(lo*.62)=24
// / round(hi*.62)=51; at 2,622 sqft the midpoints are exactly 98,000 / 157,000.
repair.updateRepairRangesForMarket({ repairLow: 38, repairHigh: 82 });
const snap = repair.repairEstimateSnapshot(2622);
ok("[GOLDEN · E0] snapshot self midpoint is exactly Aaron's $98,000", snap.selfMid === 98000);
ok("[GOLDEN · E0] snapshot hired midpoint is the governed $157,000", snap.hiredMid === 157000);
ok("[GOLDEN · E0] snapshot records the scope tier", snap.tier === 'mid');
ok("[E0] no sqft → no snapshot (never a fabricated estimate)", repair.repairEstimateSnapshot(0) === null);

const EST_DEAL = {
  id: 6001, name: '417 Saddlebrooke Rd — Lake Murray', type: 'flip',
  verdict: 'Counter at Max Offer — Walk Away', cls: 'pass', notes: '',
  date: 'Aug 27, 2026', market: 'lake-murray-sc', marketLabel: 'Lake Murray, SC',
  data: { type: 'flip', addr: '417 Saddlebrooke Rd, Lexington SC', ask: 289000, arv: 365000,
          rep: 98000, hold: 5, cc1: 2, cc2: 5, carry: 2150, target: 28000, sqft: 2622, self: true,
          loan: 0, rate: 0.10, points: 0.03, financed: false,
          repSource: 'estimator', repEstimate: { tier: 'mid', selfMid: 98000, hiredMid: 157000 } },
  stats: [],
};
const LEGACY_DEAL = { id: 6002, name: 'Legacy No Provenance', type: 'flip', verdict: 'X', cls: 'warm',
  notes: '', date: 'Jun 16, 2026',
  data: { type: 'flip', ask: 100000, arv: 200000, rep: 40000, hold: 5, cc1: 2, cc2: 5,
          carry: 900, target: 40000, sqft: 0, self: false, loan: 0, rate: 0.10, points: 0.03 },
  stats: [] };
savedPayloads = [];
globalThis.__stubSupabase = { session, rpc: {
  get_pipeline: { data: [EST_DEAL, LEGACY_DEAL], error: null },
  save_pipeline: (args) => { savedPayloads.push(args.p_deals); return { data: { ok: true }, error: null }; },
} };
await auth.initAuthAndEntitlement();
await storage.hydratePipeline();

// E1 · estimator-owned + toggle → governed midpoint swap, then canonical recompute at Save
pe('name').value = '417 Saddlebrooke Rd — Lake Murray';
pe('market').value = 'lake-murray-sc';
pe('ask').value = '289,000'; pe('arv').value = '365,000';
pe('rep').value = '98,000'; pe('rep').dataset.repOwned = 'estimator';
pe('hold').value = '5'; pe('cc1').value = '2'; pe('cc2').value = '5';
pe('carry').value = '2,150'; pe('target').value = '28,000'; pe('sqft').value = '2622';
pe('rate').value = '10'; pe('points').value = '3'; pe('loan').value = ''; pe('notes').value = '';
pe('self').checked = false;                           // Aaron's live action: turn self OFF
pipeline.dealEditSelfToggled(6001);
ok("[DEFECT-CLOSING · E1] estimator-owned repair swaps to the hired midpoint on toggle",
   pe('rep').value === '157,000');
pe('self').checked = true; pipeline.dealEditSelfToggled(6001);
ok("[DEFECT-CLOSING · E1] toggling back restores the self midpoint", pe('rep').value === '98,000');
pe('self').checked = false; pipeline.dealEditSelfToggled(6001);
let r6 = await pipeline.saveDealEdits(6001);
let e6 = savedPayloads.at(-1).find(d => d.id === 6001);
const expOff = finance.computeFlip({ ask: 289000, arv: 365000, rep: 157000, hold: 5,
  cc1: 0.02, cc2: 0.05, carry: 2150, loan: 0, self: false });
ok("[DEFECT-CLOSING · E1] save persists the recalculated estimator repair", e6.data.rep === 157000);
ok("[DEFECT-CLOSING · E1] downstream economics recompute through canonical computeFlip",
   e6.data.profit === expOff.profit && e6.data.maxOffer === expOff.maxOffer
   && e6.data.totalIn === expOff.totalIn);
ok("[DEFECT-CLOSING · E1] ownership stays estimator after a governed swap", e6.data.repSource === 'estimator');
ok("[PRESERVATION · E1] the snapshot rides forward", JSON.stringify(e6.data.repEstimate) === JSON.stringify(EST_DEAL.data.repEstimate));

// E2 · manual override + toggle → the user's dollars are never touched
pe('rep').value = '120,000'; pe('rep').dataset.repOwned = 'manual';   // E3: typing flips ownership
pe('self').checked = true; pipeline.dealEditSelfToggled(6001);
ok("[DEFECT-CLOSING · E2] toggling never rewrites a user-owned repair number", pe('rep').value === '120,000');
r6 = await pipeline.saveDealEdits(6001);
e6 = savedPayloads.at(-1).find(d => d.id === 6001);
ok("[DEFECT-CLOSING · E2/E3] save persists the manual number and manual ownership",
   e6.data.rep === 120000 && e6.data.repSource === 'manual');
ok("[PRESERVATION · E2] self flag still reaches the engine (75% rule) despite manual repair",
   e6.data.maxOffer === finance.computeFlip({ ask: 289000, arv: 365000, rep: 120000, hold: 5,
     cc1: 0.02, cc2: 0.05, carry: 2150, loan: 0, self: true }).maxOffer);

// E4 · explicit re-adoption returns ownership to the estimator
pipeline.dealEditUseEstimate(6001);
ok("[DEFECT-CLOSING · E4] use-estimator re-applies the governed midpoint for the current self state",
   pe('rep').value === '98,000' && pe('rep').dataset.repOwned === 'estimator');
pe('self').checked = false; pipeline.dealEditSelfToggled(6001);
ok("[DEFECT-CLOSING · E4] subsequent toggles recalc again after re-adoption", pe('rep').value === '157,000');

// E5 · legacy unknown provenance — SAFE BY DEFAULT, ADOPTABLE BY EXPLICIT
// ACTION (final pre-push ruling): loads unchanged; self-toggle alone never
// rewrites; but "Use estimator midpoint" WORKS, computing the governed snapshot
// from the deal's own sqft + saved/selected market — no leaving the Pipeline.
delete pe('rep').dataset.repSnapshot;
pe('rep').value = '40,000'; pe('rep').dataset.repOwned = 'manual';
pe('ask').value = '100,000'; pe('arv').value = '200,000'; pe('name').value = 'Legacy No Provenance';
pe('market').value = ''; pe('sqft').value = ''; pe('carry').value = '900'; pe('target').value = '40,000';
pe('loan').value = ''; pe('notes').value = ''; pe('hold').value = '5'; pe('cc1').value = '2'; pe('cc2').value = '5';
pe('rate').value = '10'; pe('points').value = '3';
pe('self').checked = true; pipeline.dealEditSelfToggled(6002);
ok("[RULING · E5-1/2] legacy loads unchanged; toggle alone mutates nothing", pe('rep').value === '40,000');
pe('msg').textContent = '';
pipeline.dealEditUseEstimate(6002);
ok("[RULING · E5] adoption without sqft refuses with guidance, value untouched",
   pe('rep').value === '40,000' && /square footage/.test(pe('msg').textContent));
r6 = await pipeline.saveDealEdits(6002);
let l6 = savedPayloads.at(-1).find(d => d.id === 6002);
ok("[RULING · E5] un-adopted legacy save keeps the number, records known-manual, invents no snapshot",
   l6.data.rep === 40000 && l6.data.repSource === 'manual' && !l6.data.repEstimate);

// E5b · explicit adoption (ruling tests 3–7) — the REAL target path: sqft 2622
// + Lake Murray (no flip entry → Southeast fallback {38,82} → 98,000/157,000).
pe('sqft').value = '2622'; pe('market').value = 'lake-murray-sc';
pe('self').checked = true;
pipeline.dealEditUseEstimate(6002);
ok("[RULING · E5b-3/4] adoption computes the governed snapshot from the deal's market+sqft and applies the SELF midpoint",
   pe('rep').value === '98,000' && pe('rep').dataset.repOwned === 'estimator');
pe('self').checked = false; pipeline.dealEditSelfToggled(6002);
ok("[RULING · E5b-6] subsequent toggles swap estimator-owned values", pe('rep').value === '157,000');
r6 = await pipeline.saveDealEdits(6002);
l6 = savedPayloads.at(-1).find(d => d.id === 6002);
const expAdopt = finance.computeFlip({ ask: 100000, arv: 200000, rep: 157000, hold: 5,
  cc1: 0.02, cc2: 0.05, carry: 900, loan: 0, self: false });
ok("[RULING · E5b-5] downstream economics recompute through canonical computeFlip",
   l6.data.profit === expAdopt.profit && l6.data.maxOffer === expAdopt.maxOffer);
ok("[RULING · E5b] adoption persists estimator ownership AND the governed snapshot",
   l6.data.repSource === 'estimator'
   && JSON.stringify(l6.data.repEstimate) === JSON.stringify({ tier: 'mid', selfMid: 98000, hiredMid: 157000 }));
ok("[RULING · E5b] the deal's saved market drives the snapshot", l6.market === 'lake-murray-sc');
pe('rep').value = '150,000'; pe('rep').dataset.repOwned = 'manual';
pe('self').checked = true; pipeline.dealEditSelfToggled(6002);
ok("[RULING · E5b-7] a manual edit after adoption is protected from automatic changes", pe('rep').value === '150,000');
r6 = await pipeline.saveDealEdits(6002);
l6 = savedPayloads.at(-1).find(d => d.id === 6002);
ok("[RULING · E5b-7] manual ownership persists after adoption-then-override",
   l6.data.repSource === 'manual' && l6.data.rep === 150000);

// E6 · the analyzer now stamps provenance at the source
const flipSrc2 = src("docs/src/js/flip.js");
ok("[DEFECT-CLOSING · E6] analyzeFlip serializes ownership from the DOM law",
   /repSource: repOwnedByEstimator \? 'estimator' : 'manual'/.test(flipSrc2));
ok("[DEFECT-CLOSING · E6] analyzeFlip stamps the frozen estimator snapshot",
   /repEstimate: repairEstimateSnapshot\(sqft\)/.test(flipSrc2));
ok("[PRESERVATION · E6] estimator bands/discounts untouched by the corrective",
   /hiredLow:\s*Math\.round\(lo \* 0\.35\)/.test(src("docs/src/js/repair.js"))
   && /selfLow:\s*Math\.round\(lo \* 0\.62\)/.test(src("docs/src/js/repair.js")));

// ── §F · market association is editable, explicit, and durable (defect 2) ────
// F1 · the form pre-selects the stored stamp (source law: selected attribute)
const plSrc2 = src("docs/src/js/pipeline.js");
ok("[DEFECT-CLOSING · F1] the editor renders a market selector", /select data-pe="market"/.test(plSrc2));
ok("[DEFECT-CLOSING · F1] the stored stamp pre-selects its option",
   /o\.id === currentId \? ' selected' : ''/.test(plSrc2));
ok("[DEFECT-CLOSING · F1] a stamped id outside the catalog is preserved, never dropped",
   /opts\.unshift\(\{ id: currentId/.test(plSrc2));
// F2/F3 · legacy deal: explicit selection persists (behavioral, incl. the real target flow)
pe('name').value = 'Legacy No Provenance';
pe('market').value = 'lake-murray-sc';
await pipeline.saveDealEdits(6002);
let f2 = savedPayloads.at(-1).find(d => d.id === 6002);
ok("[DEFECT-CLOSING · F2] Edit → select Lake Murray → Save persists the association",
   f2.market === 'lake-murray-sc' && f2.marketLabel === 'Lake Murray, SC');
globalThis.__stubSupabase.rpc.get_pipeline = { data: savedPayloads.at(-1), error: null };
await storage.hydratePipeline();
ok("[DEFECT-CLOSING · F3] refresh (re-hydration) retains the market",
   storage.getDeals().find(d => d.id === 6002).market === 'lake-murray-sc');
// F4 · the read-only detail advertises the association
ok("[DEFECT-CLOSING · F4] expanded detail renders the Underwritten-in row",
   // RE-PINNED wave 2026-12-13: the row reads savedBenchmarkLabel(deal) — the stamped marketLabel for every record that has one,
   // and the regional figures a deal was saved with when its market was outside the plan (tests/wave1213 B01–B05).
   /'Underwritten in', v: escapeHtml\(savedBenchmarkLabel\(deal\)\)/.test(plSrc2) && /return deal && deal\.marketLabel \? deal\.marketLabel : '';/.test(plSrc2));
// F5 · the ACTIVE market has no say: change it, save again, stamp unmoved
store.set('activeSlot', '0'); store.set('primaryMarket', 'charlotte-nc');
await pipeline.saveDealEdits(6002);
f2 = savedPayloads.at(-1).find(d => d.id === 6002);
ok("[DEFECT-CLOSING · F5] a different ACTIVE market never rewrites the saved stamp",
   f2.market === 'lake-murray-sc');
// F6 · sharing consumes the SAVED association (pure builder takes only the deal)
const share2 = await import("../docs/src/js/share.js");
ok("[DEFECT-CLOSING · F6] the share message region comes from the saved deal, not the active market",
   /in Lake Murray, SC/.test(share2.buildShareMessage(f2, null))
   && store.get('primaryMarket') === 'charlotte-nc');
// F7 · deal-name text does not determine market identity
pe('name').value = 'Somewhere — Asheville';
pe('market').value = '';
await pipeline.saveDealEdits(6002);
f2 = savedPayloads.at(-1).find(d => d.id === 6002);
ok("[DEFECT-CLOSING · F7] name text never infers a market (cleared selector → null stamp)",
   f2.market === null && f2.marketLabel === null && /Asheville/.test(f2.name));

// ── §G · FINAL RULING — DealFit-estimate vs manual, live recompute ───────────
// Supersedes frozen-snapshot editor semantics: DealFit-controlled budgets
// recompute LIVE from the current context (sqft + explicitly selected market,
// canonical resolver); manual numbers are inviolable; legacy recovery is
// exact-match only; the action is "Use DealFit estimate" in accent styling.
const G_MATCH = { id: 7001, name: 'Legacy Exact Match', type: 'flip', verdict: 'X', cls: 'pass',
  notes: '', date: 'Aug 27, 2026', market: 'lake-murray-sc', marketLabel: 'Lake Murray, SC',
  data: { type: 'flip', ask: 289000, arv: 365000, rep: 98000, hold: 5, cc1: 2, cc2: 5,
          carry: 2150, target: 28000, sqft: 2622, self: true, loan: 0, rate: 0.10, points: 0.03 },
  stats: [] };
const G_NOMATCH = { ...G_MATCH, id: 7002, name: 'Legacy No Match',
  data: { ...G_MATCH.data, rep: 90000 }, stats: [] };
const G_NOCTX = { id: 7003, name: 'Legacy No Context', type: 'flip', verdict: 'X', cls: 'pass',
  notes: '', date: 'Jun 16, 2026', market: null, marketLabel: null,
  data: { type: 'flip', ask: 200000, arv: 300000, rep: 75000, hold: 5, cc1: 2, cc2: 5,
          carry: 900, target: 40000, sqft: 2000, self: true, loan: 0, rate: 0.10, points: 0.03 },
  stats: [] };
savedPayloads = [];
globalThis.__stubSupabase = { session, rpc: {
  get_pipeline: { data: [G_MATCH, G_NOMATCH, G_NOCTX], error: null },
  save_pipeline: (args) => { savedPayloads.push(args.p_deals); return { data: { ok: true }, error: null }; },
} };
await auth.initAuthAndEntitlement();
await storage.hydratePipeline();

// G7 · exact-match legacy recovery at form open (sqft + explicit market)
const detail = el('detail-host');
pipeline.startDealEdit(7001);
ok("[RULING · G7] legacy value exactly matching the governed estimate recovers DealFit control at open",
   /data-rep-owned="estimator"/.test(detail.innerHTML));
ok("[RULING · G7] DealFit-controlled state line uses the ruled plain-English copy",
   /DealFit estimate — updates with renovation mode/.test(detail.innerHTML));
// G8 · nonmatching legacy stays manual (never approximate)
pipeline.cancelDealEdit(7001);
pipeline.startDealEdit(7002);
ok("[RULING · G8] a nonmatching legacy value is manual", /data-rep-owned="manual"/.test(detail.innerHTML));
ok("[RULING · G8] manual state line + the renamed action",
   /Manual repair budget/.test(detail.innerHTML) && /Use DealFit estimate/.test(detail.innerHTML));
ok("[RULING · G8] insufficient context (no market) also opens manual",
   (pipeline.cancelDealEdit(7002), pipeline.startDealEdit(7003), /data-rep-owned="manual"/.test(detail.innerHTML)));
ok("[RULING] the verbose legacy explanation is GONE",
   !/No estimator record is stored/.test(src("docs/src/js/pipeline.js")));

// G-recovery · legacy + context arriving IN the editor (exact match on region pick)
pe('rep').value = '75,000'; pe('rep').dataset.repOwned = 'manual'; pe('rep').dataset.repLegacy = '1';
pe('self').checked = true; pe('sqft').value = '2,000'; pe('market').value = 'lake-murray-sc';
pipeline.dealEditMarketChanged(7003);
ok("[RULING · G7b] picking a region that makes the value an exact governed match recovers DealFit control",
   pe('rep').dataset.repOwned === 'estimator');
pe('self').checked = false; pipeline.dealEditSelfToggled(7003);
const g7b = repair.repairEstimateSnapshotFor(2000, { repairLow: 38, repairHigh: 82 });
ok("[RULING · G5] after recovery, toggles swap live through the governed estimator",
   pe('rep').value === (+g7b.hiredMid).toLocaleString());

// G9/G10 · region changes: manual untouched; DealFit-controlled recomputes
pe('rep').value = '88,000'; pe('rep').dataset.repOwned = 'manual'; pe('rep').dataset.repLegacy = '';
pe('market').value = 'charlotte-nc';
pipeline.dealEditMarketChanged(7003);
ok("[RULING · G9] a region change never rewrites a manual repair budget", pe('rep').value === '88,000');
pipeline.dealEditUseEstimate(7003);       // hand back to DealFit at charlotte, self OFF
const cltEst = repair.repairEstimateSnapshotFor(2000, { repairLow: 40, repairHigh: 85 });
ok("[RULING · G4] Use DealFit estimate applies the governed CURRENT estimate for the current self state",
   pe('rep').value === (+cltEst.hiredMid).toLocaleString() && pe('rep').dataset.repOwned === 'estimator');
pe('market').value = 'lake-murray-sc';
pipeline.dealEditMarketChanged(7003);
ok("[RULING · G10] DealFit-controlled repair follows an intentional region change via the canonical resolver",
   pe('rep').value === (+g7b.hiredMid).toLocaleString());
// G6 · another manual edit afterward returns to protected behavior
pe('rep').value = '77,777'; pe('rep').dataset.repOwned = 'manual';
pe('self').checked = true; pipeline.dealEditSelfToggled(7003);
ok("[RULING · G6] a later manual edit is protected again", pe('rep').value === '77,777');

// G3 · Aaron's exact live sequence: $88,000 manual survives repeated toggles
pe('rep').value = '88,000'; pe('rep').dataset.repOwned = 'manual';
for (const s of [true, false, true, false]) { pe('self').checked = s; pipeline.dealEditSelfToggled(7003); }
ok("[RULING · G3] $88,000 manual budget survives repeated Self ON/OFF", pe('rep').value === '88,000');

// G11 · square footage renders formatted, stores numeric
ok("[RULING · G11] the form renders 2,622 (formatted)",
   (pipeline.cancelDealEdit(7003), pipeline.startDealEdit(7001), /value="2,622"/.test(detail.innerHTML)));
pe('name').value = 'Legacy Exact Match'; pe('sqft').value = '2,622';
pe('rep').value = '98,000'; pe('rep').dataset.repOwned = 'estimator';
pe('ask').value = '289,000'; pe('arv').value = '365,000'; pe('market').value = 'lake-murray-sc';
pe('hold').value = '5'; pe('cc1').value = '2'; pe('cc2').value = '5'; pe('carry').value = '2,150';
pe('target').value = '28,000'; pe('rate').value = '10'; pe('points').value = '3';
pe('loan').value = ''; pe('notes').value = ''; pe('self').checked = true;
await pipeline.saveDealEdits(7001);
const g11 = savedPayloads.at(-1).find(d => d.id === 7001);
ok("[RULING · G11] storage stays numeric 2622", g11.data.sqft === 2622);
ok("[RULING] DealFit-owned save persists estimator ownership + the current governed snapshot",
   g11.data.repSource === 'estimator' && g11.data.repEstimate.selfMid === 98000 && g11.data.repEstimate.hiredMid === 157000);

// G12 · action styling: accent class, no browser-default-blue bare anchor
const plFinal = src("docs/src/js/pipeline.js");
ok("[RULING · G12] the action carries the accent class", /class="rep-action"/.test(plFinal));
ok("[RULING · G12] no bare estimator-action anchor remains",
   !/<a href="#" onclick="dealEditUseEstimate/.test(plFinal));
ok("[RULING · G12] the accent rule exists in the stylesheet",
   /\.rep-action\{color:var\(--accent\);text-decoration:underline/.test(src("docs/src/css/styles.css")));

// ── §BADGE-REFRESH · stale stored verdict vs render-time canonical signal ────
// LIVE DEFECT (owner screenshots): a pre-wave saved deal kept its persisted
// "Counter at Max Offer — Walk Away" badge while the plan modal derived the
// current guidance. The badge now re-derives through the canonical chain at
// render; the stored record is NEVER rewritten for display.
const STALE = {
  id: 5101, name: 'Badge Refresh Fixture', type: 'flip',
  verdict: 'Counter at Max Offer — Walk Away', cls: 'pass', notes: '',
  date: 'Aug 20, 2026', data: { type: 'flip', ask: 289000, arv: 365000, rep: 88000,
    hold: 5, cc1: 2, cc2: 5, carry: 2150, target: 28000, self: true,
    loan: 0, rate: 0.10, points: 0.03, profit: -46780, roi: -11.9, maxOffer: 185750 },
  stats: [{ l: 'Profit', v: '$-46,780' }],
};
const G1DEAL = { ...STALE, id: 5102, name: 'G1 Fixture',
  data: { ...STALE.data, target: 5000000 } };
const G2DEAL = { ...STALE, id: 5103, name: 'G2 Fixture',
  data: { type: 'flip', ask: 120000, arv: 300000, rep: 40000, hold: 6, cc1: 2, cc2: 5,
    carry: 15000, target: 28000, self: false, loan: 0, rate: 0.10, points: 0.03, maxOffer: 170000 } };
const LEGACY = { ...STALE, id: 5104, name: 'Legacy Fixture',
  verdict: 'Legacy Stored Verdict', cls: 'warm',
  data: { type: 'flip', ask: 289000, arv: 365000, rep: 98000, self: true, profit: -56780, maxOffer: 175750 } };
let refreshSaves = [];
globalThis.__stubSupabase = { session, rpc: {
  get_pipeline: { data: [STALE, G1DEAL, G2DEAL, LEGACY], error: null },
  save_pipeline: (args) => { refreshSaves.push(args); return { data: { ok: true }, error: null }; },
} };
await storage.hydratePipeline();
pipeline.renderPipeline();
const listHtml = el('pipeline-list').innerHTML;
// RE-PINNED 2026-12-25 (owner rulings of that day: the 70/75% rule and the stress test are warnings; the walk-away is the price that meets the investor's own target).
// Saddlebrooke's badge was "Counter at $175K — Walk Above $185,750" (the 75% rule price); its walk-away is now the target price,
// $215,686, with the counter at $195,000 (worked by hand in tests/dealguide §K). The G2 card no longer reads the legacy line at all.
ok("[DEFECT-CLOSING] Saddlebrooke-current inputs render the governed negotiation badge",
   /Counter at \$195K — Walk Above \$215,686/.test(listHtml));
ok("[DEFECT-CLOSING] the stale stored text cannot override current guidance on that card",
   (listHtml.match(/Counter at Max Offer — Walk Away/g) || []).length === 0);
ok("[DEFECT-CLOSING] no save was needed to refresh the wording (zero save_pipeline on render)",
   refreshSaves.length === 0);
ok("[PRESERVATION] the persisted record still carries its historical verdict text",
   storage.getDeals().find(d => d.id === 5101).verdict === 'Counter at Max Offer — Walk Away');
ok("[G1] unreachable target renders No Workable Price — Walk Away",
   /No Workable Price — Walk Away/.test(listHtml));
// RE-PINNED 2026-12-25 (owner rulings of that day: the 70/75% rule and the stress test are warnings; the walk-away is the price that meets the investor's own target).
// The G2 deal makes money at the ask and loses under the stress test: it is "needs review" now, still with no manufactured counter.
ok("[G2] ask at/below the walk-away: it meets the target and fails the stress test, no manufactured counter",
   pipeline.liveFlipVerdict(G2DEAL.data).cls === 'warm' && pipeline.liveFlipVerdict(G2DEAL.data).verdict === 'Meets Your Target — Fails the Stress Test' && /Meets Your Target — Fails the Stress Test/.test(listHtml) &&
   !/Counter at \$1[0-9]{2}K — Walk Above \$1[0-9]{2},[0-9]{3}[\s\S]{0,80}G2 Fixture/.test(listHtml));
ok("[GRACEFUL] legacy data without full inputs falls back to the stored text unchanged",
   /Legacy Stored Verdict/.test(listHtml));
ok("[LAW] direct liveFlipVerdict: derives the exact governed line from saved inputs",
   pipeline.liveFlipVerdict(STALE.data).verdict === 'Counter at $195K — Walk Above $215,686');
ok("[LAW] direct liveFlipVerdict: null on incomplete inputs (fallback path)",
   pipeline.liveFlipVerdict(LEGACY.data) === null);
ok("[LAW] G1 grade separation — cls stays the grade while the verdict names the truth",
   pipeline.liveFlipVerdict(G1DEAL.data).verdict === 'No Workable Price — Walk Away');
ok("[INTERACTION] the refreshed badge is still the isolated scenario button",
   /<button type="button" class="deal-badge pass badge-action"[\s\S]{0,200}showMaxOfferScenario\(5101\)/.test(listHtml));

// ── RF-P1 (Dan's bounded implementation authorization; GPT D2) + legacy-zero correction (Quinn / GPT, 2026-12-02) ──
// RE-WRITTEN 2026-12-02 (RF-P1 legacy-zero correction; D-b not accepted): the editor honors a $0 holding cost the investor
// TYPES (or one the record lists in its optional `zeroEntered`); a stored zero without that provenance keeps 6dc029e's
// calculation (holding cost → $900; buying / selling %, rate and points exactly as the editor always computed them). Zeros
// typed in the editor are saved in `zeroEntered`; nothing else is ever inferred. Synthetic records only.
{
  const Z_BASE = { type: 'flip', ask: 200000, arv: 300000, rep: 40000, hold: 5, cc1: 2, cc2: 5, target: 40000, sqft: 0, self: false, loan: 0, rate: 0.10, points: 0.03 };
  const zDeal = (id, name, data) => ({ id, name, type: 'flip', verdict: 'Stored Verdict', cls: 'warm', notes: '', date: 'Dec 2, 2026', market: null, marketLabel: null, data, stats: [] });
  const FIVE = ['carry', 'cc1', 'cc2', 'rate', 'points'];
  const Z_DEALS = [zDeal(8001, 'RF-P1 $900', { ...Z_BASE, carry: 900 }), zDeal(8002, 'RF-P1 legacy $0', { ...Z_BASE, carry: 0 }), zDeal(8003, 'RF-P1 legacy none', { ...Z_BASE }),
    zDeal(8004, 'RF-P1 entered $0', { ...Z_BASE, carry: 0, zeroEntered: ['carry'] }),
    zDeal(8005, 'RF-P1 legacy five zeros', { ...Z_BASE, carry: 0, cc1: 0, cc2: 0, rate: 0, points: 0, loan: 150000 })];
  const zSaves = [];
  globalThis.__stubSupabase = { session, rpc: {
    get_pipeline: { data: JSON.parse(JSON.stringify(Z_DEALS)), error: null },
    save_pipeline: (args) => { zSaves.push(args.p_deals); return { data: { ok: true }, error: null }; },
  } };
  const zFresh = async () => { globalThis.__stubSupabase.rpc.get_pipeline = { data: JSON.parse(JSON.stringify(Z_DEALS)), error: null }; await storage.hydratePipeline(); };
  await zFresh();
  pipeline.renderPipeline();
  const host = el('detail-host');
  const forms = {};
  for (const id of [8001, 8002, 8003, 8004, 8005]) { pipeline.startDealEdit(id); forms[id] = host.innerHTML; pipeline.cancelDealEdit(id); }
  ok("[RF-P1] opening the Pipeline and opening / cancelling the editor on every synthetic record writes nothing and changes no record",
     zSaves.length === 0 && JSON.stringify(storage.getDeals().map(d => d.data)) === JSON.stringify(Z_DEALS.map(d => d.data)));
  ok("[RF-P1] the editor shows each record's own values ($900 → 900, legacy $0 → 0, none → blank; legacy 0% / 0% / 0% / 0 points → 0)",
     /data-pe="carry"[^>]*value="900"/.test(forms[8001]) && /data-pe="carry"[^>]*value="0"/.test(forms[8002]) && /data-pe="carry"[^>]*value=""/.test(forms[8003])
     && /data-pe="cc1"[^>]*value="0"/.test(forms[8005]) && /data-pe="rate"[^>]*value="0"/.test(forms[8005]) && /data-pe="points"[^>]*value="0"/.test(forms[8005]));
  // RE-PINNED 2026-12-04 (RF-P3, Quinn / GPT; r3 Low 2): the attribute now marks only a TRUSTED input event, as the Flip analyzer does.
  ok("[RF-P1 / RF-P3] each zero-valid editor field marks only a trusted keystroke (zeroTyped) and nothing else does",
     FIVE.every(k => new RegExp('data-pe="' + k + '" oninput="if \\(event\\.isTrusted\\) this\\.dataset\\.zeroTyped=\'1\'"').test(forms[8001])) && (forms[8001].match(/zeroTyped/g) || []).length === 5);
  const shown = (d) => ({ ask: d.ask.toLocaleString(), arv: d.arv.toLocaleString(), rep: d.rep.toLocaleString(), hold: String(d.hold), cc1: String(d.cc1 ?? 2), cc2: String(d.cc2 ?? 5),
    carry: d.carry != null ? (+d.carry).toLocaleString() : '', target: d.target.toLocaleString(), sqft: '', rate: String(+(d.rate * 100).toFixed(2)), points: String(+(d.points * 100).toFixed(2)), loan: d.loan ? d.loan.toLocaleString() : '' });
  // One editor save: every field shows the record's own value unless `over` changes it; `typed` = the fields that received a keystroke.
  const zEdit = async (id, over = {}, typed = [], name) => {
    await zFresh();
    const d0 = storage.getDeals().find(d => d.id === id);
    pe('market').value = ''; pe('rep').dataset.repOwned = 'manual'; pe('name').value = name ?? d0.name; pe('self').checked = false; pe('notes').value = '';
    for (const [k, x] of Object.entries({ ...shown(d0.data), ...over })) pe(k).value = x;
    for (const k of FIVE) { if (typed.includes(k)) pe(k).dataset.zeroTyped = '1'; else delete pe(k).dataset.zeroTyped; }   // what each field's oninput sets
    const r = await pipeline.saveDealEdits(id);
    return { r, d: (zSaves.at(-1) || []).find(x => x.id === id) };
  };
  const eng = (o = {}) => { const x = { carry: 900, cc1: 2, cc2: 5, rate: 10, points: 3, loan: 0, ...o };
    return finance.computeFlip({ ask: 200000, arv: 300000, rep: 40000, hold: 5, cc1: x.cc1 / 100, cc2: x.cc2 / 100, carry: x.carry, loan: x.loan, rate: x.rate / 100, points: x.points / 100, self: false }).profit; };
  const noKey = (z) => !!z.d && !('zeroEntered' in z.d.data);
  let z = await zEdit(8001, { carry: '0' }, ['carry']);
  ok("[RF-P1] a $0 typed in the editor saves holding cost 0, recomputes with $0 and records the entry (zeroEntered: carry)",
     z.r.status === 'saved' && z.d.data.carry === 0 && z.d.data.profit === eng({ carry: 0 }) && z.d.data.holdCost === 0 && JSON.stringify(z.d.data.zeroEntered) === '["carry"]');
  z = await zEdit(8001, { carry: '1,250' }, ['carry']);
  ok("[RF-P1 control] a non-zero holding cost saves as before, with no provenance key", z.r.status === 'saved' && z.d.data.carry === 1250 && z.d.data.profit === eng({ carry: 1250 }) && noKey(z));
  z = await zEdit(8001, { carry: 'abc' }, ['carry']);
  ok("[RF-P1 control] a malformed holding cost keeps the old $900 fallback", z.r.status === 'saved' && z.d.data.carry === 900 && z.d.data.profit === eng() && noKey(z));
  z = await zEdit(8001, { carry: '' }, ['carry']);
  ok("[RF-P1 control] a blank holding cost keeps the record's stored figure (unchanged rule)", z.r.status === 'saved' && z.d.data.carry === 900 && noKey(z));
  z = await zEdit(8002);
  ok("[RF-P1 legacy] a legacy $0 record saved untouched keeps 6dc029e's calculation ($900) and claims no entered zero",
     z.r.status === 'saved' && z.d.data.carry === 900 && z.d.data.profit === eng() && noKey(z));
  z = await zEdit(8002, {}, [], 'RF-P1 legacy $0 renamed');
  ok("[RF-P1 legacy] an unrelated edit (the deal name) never makes a legacy $0 the investor's: still $900, no provenance",
     z.r.status === 'saved' && z.d.name === 'RF-P1 legacy $0 renamed' && z.d.data.carry === 900 && noKey(z));
  z = await zEdit(8002, { carry: '0' }, ['carry']);
  ok("[RF-P1 legacy] the investor deliberately typing $0 over a legacy $0 is honored and recorded",
     z.r.status === 'saved' && z.d.data.carry === 0 && z.d.data.profit === eng({ carry: 0 }) && JSON.stringify(z.d.data.zeroEntered) === '["carry"]');
  z = await zEdit(8004);
  ok("[RF-P1 provenance] a record whose $0 was entered (zeroEntered) keeps $0 and its provenance through an untouched editor save",
     z.r.status === 'saved' && z.d.data.carry === 0 && z.d.data.profit === eng({ carry: 0 }) && JSON.stringify(z.d.data.zeroEntered) === '["carry"]');
  z = await zEdit(8004, { carry: '1,250' }, ['carry']);
  ok("[RF-P1 provenance] changing that entered $0 to $1,250 drops the provenance key (never left stale)", z.r.status === 'saved' && z.d.data.carry === 1250 && noKey(z));
  z = await zEdit(8003, { carry: '' });
  ok("[RF-P1 control] a legacy record with no holding cost, saved blank, still gets the $900 fallback", z.r.status === 'saved' && z.d.data.carry === 900 && noKey(z));
  z = await zEdit(8005);
  ok("[RF-P1 legacy] all five legacy zeros saved untouched: exactly 6dc029e's editor math ($900 holding; 0% / 0% / 0% / 0 points as it always computed) and no provenance",
     z.r.status === 'saved' && z.d.data.carry === 900 && z.d.data.cc1 === 0 && z.d.data.cc2 === 0 && z.d.data.rate === 0 && z.d.data.points === 0
     && z.d.data.profit === eng({ cc1: 0, cc2: 0, rate: 0, points: 0, loan: 150000 }) && noKey(z));
  z = await zEdit(8005, { cc1: '0' }, ['cc1']);
  ok("[RF-P1 legacy] typing 0 into buying % alone records only that entry; the untouched legacy $0 holding cost stays $900",
     z.r.status === 'saved' && z.d.data.carry === 900 && z.d.data.cc1 === 0 && JSON.stringify(z.d.data.zeroEntered) === '["cc1"]');
  z = await zEdit(8005, { carry: '0', cc1: '0', cc2: '0', rate: '0', points: '0' }, FIVE);
  ok("[RF-P1 legacy] all five typed as 0: honored together and all five recorded",
     z.r.status === 'saved' && z.d.data.carry === 0 && z.d.data.profit === eng({ carry: 0, cc1: 0, cc2: 0, rate: 0, points: 0, loan: 150000 }) && JSON.stringify(z.d.data.zeroEntered) === JSON.stringify(FIVE));
  // Handoff 2026-12-24 F3 (review round 12, finding 3: this was checked by source text only): the card editor and the saved tags,
  // through the real save. A changed figure loses its tag, an unchanged one keeps it, and a record with no tags gains none.
  { Z_DEALS.push(zDeal(8010, 'F3 tagged', { ...Z_BASE, carry: 900, repSource: 'manual', inputSrc: { rep: 'estimate', hold: 'default', cc1: 'default', carry: 'estimate' } }));
    const tagsOf = (zz) => JSON.stringify(zz.d && zz.d.data.inputSrc);
    let t = await zEdit(8010);
    ok('[F3] a card save that changes no figure keeps every tag', t.r.status === 'saved' && tagsOf(t) === '{"rep":"estimate","hold":"default","carry":"estimate","cc1":"default"}');
    t = await zEdit(8010, { hold: '7', carry: '1,200' });
    ok('[F3] a hold period and holding cost changed on the card lose their tags; the others stay (' + tagsOf(t) + ')', t.r.status === 'saved' && t.d.data.hold === 7 && tagsOf(t) === '{"rep":"estimate","cc1":"default"}');
    t = await zEdit(8010, { rep: '55,000' });
    ok('[F3] a repair budget typed on the card is no longer a planning estimate (' + tagsOf(t) + ')', t.r.status === 'saved' && t.d.data.rep === 55000 && tagsOf(t) === '{"hold":"default","carry":"estimate","cc1":"default"}');
    t = await zEdit(8010, { rep: '55,000', hold: '7', cc1: '3', carry: '1,200' });
    ok('[F3] with every tagged figure changed the field itself is removed, never left empty or stale', t.r.status === 'saved' && !('inputSrc' in t.d.data));
    t = await zEdit(8001, { hold: '7' });
    ok('[F3] a record saved without tags gains none from a card edit', t.r.status === 'saved' && !('inputSrc' in t.d.data));
    Z_DEALS.pop(); }
  const plSrcZ = src('docs/src/js/pipeline.js');
  ok("[RF-P1] the editor rule is pinned: only a typed or recorded zero bypasses the $900 fallback; hold and target are unchanged",
     /const zeroOwn = \(k\) => \{ const el = peField\(card, k\); return !!el && isExplicitZero\(el\.value\) && \(!!\(el\.dataset && el\.dataset\.zeroTyped\) \|\| oldEntered\.includes\(k\)\); \};/.test(plSrcZ)
     && /const carry  = zeroOwn\('carry'\) \? 0 : peNum\(card, 'carry',  old\.carry \?\? 900\) \|\| 900;/.test(plSrcZ)
     && /const hold   = peNum\(card, 'hold',   old\.hold \?\? 5\) \|\| 5;/.test(plSrcZ) && /const target = peNum\(card, 'target', old\.target \?\? 40000\) \|\| 40000;/.test(plSrcZ)
     && /const cc1W   = peNum\(card, 'cc1',    old\.cc1 \?\? 2\);/.test(plSrcZ) && /const rateW  = peNum\(card, 'rate',   old\.rate != null \? savedPct\(old\.rate\) : 10\);/.test(plSrcZ));   // RE-PINNED 2026-12-15 (DF-UI-341): the same fallback, shown without float noise
  // ── RF-P3 (Quinn's scope; r3 Low 2, 2026-12-04): the editor's typed-zero mark, through the REAL inline handler. Each field's
  // own `oninput` attribute text is taken from the rendered editor and executed with a trusted (the investor's keystroke) or an
  // untrusted (a script, a synthetic event, a restore) input event; nothing re-types what the handler does. Synthetic records.
  const handlerOf = (k) => { const m = forms[8001].match(new RegExp('data-pe="' + k + '" oninput="([^"]*)"')); return new Function('event', m ? m[1] : ''); };
  const fire = (k, trusted) => handlerOf(k).call(pe(k), { type: 'input', isTrusted: trusted });
  // One editor save where `events` = [[field, trusted]] reach each field AFTER its value is set (no event = programmatic / restored value).
  const zEditEv = async (id, over = {}, events = [], deals) => {
    globalThis.__stubSupabase.rpc.get_pipeline = { data: JSON.parse(JSON.stringify(deals || Z_DEALS)), error: null }; await storage.hydratePipeline();
    const d0 = storage.getDeals().find(d => d.id === id);
    pe('market').value = ''; pe('rep').dataset.repOwned = 'manual'; pe('name').value = d0.name; pe('self').checked = false; pe('notes').value = '';
    for (const [k, x] of Object.entries({ ...shown(d0.data), ...over })) pe(k).value = x;
    for (const k of FIVE) delete pe(k).dataset.zeroTyped;
    for (const [k, trusted] of events) fire(k, trusted);
    const r = await pipeline.saveDealEdits(id);
    return { r, d: (zSaves.at(-1) || []).find(x => x.id === id), all: zSaves.at(-1) };
  };
  z = await zEditEv(8001, { carry: '0' }, [['carry', true]]);
  const savedAll = z.all;
  const zr = await zEditEv(8001, {}, [], savedAll);   // reload: the saved record comes back from get_pipeline and is saved untouched
  ok("[RF-P3] a $0 the investor types (trusted input) is honored and recorded, and survives save → reload → untouched save",
     z.r.status === 'saved' && z.d.data.carry === 0 && JSON.stringify(z.d.data.zeroEntered) === '["carry"]'
     && zr.r.status === 'saved' && zr.d.data.carry === 0 && zr.d.data.profit === eng({ carry: 0 }) && JSON.stringify(zr.d.data.zeroEntered) === '["carry"]');
  z = await zEditEv(8001, { carry: '0' }, [['carry', false]]);
  ok("[RF-P3] an UNTRUSTED input event on a $0 holding cost establishes no provenance: the $900 fallback, no zeroEntered",
     z.r.status === 'saved' && z.d.data.carry === 900 && z.d.data.profit === eng() && noKey(z));
  z = await zEditEv(8005, {}, FIVE.map(k => [k, false]));
  ok("[RF-P3] untrusted input events on all five legacy zeros change nothing: exactly 6dc029e's editor math, no zeroEntered",
     z.r.status === 'saved' && z.d.data.carry === 900 && z.d.data.cc1 === 0 && z.d.data.rate === 0
     && z.d.data.profit === eng({ cc1: 0, cc2: 0, rate: 0, points: 0, loan: 150000 }) && noKey(z));
  z = await zEditEv(8001, { carry: '0', cc1: '0' });
  ok("[RF-P3] zeros written with no event (programmatic initialization or a restored value) establish no provenance",
     z.r.status === 'saved' && z.d.data.carry === 900 && noKey(z));
  z = await zEditEv(8004, {}, [['carry', false]]);
  ok("[RF-P3] an existing saved intentional $0 (zeroEntered) stays honored, even after an untrusted event in that field",
     z.r.status === 'saved' && z.d.data.carry === 0 && z.d.data.profit === eng({ carry: 0 }) && JSON.stringify(z.d.data.zeroEntered) === '["carry"]');
  z = await zEditEv(8005, { cc1: '0' }, [['cc1', true], ['carry', false]]);
  ok("[RF-P3] a trusted 0 in buying % records only that entry; an untrusted event in the legacy $0 holding cost leaves it on $900",
     z.r.status === 'saved' && z.d.data.carry === 900 && z.d.data.cc1 === 0 && JSON.stringify(z.d.data.zeroEntered) === '["cc1"]');
  { const n0 = zSaves.length; await zFresh(); pipeline.startDealEdit(8005); for (const k of FIVE) fire(k, false); fire('cc1', true); pipeline.cancelDealEdit(8005);
    ok("[RF-P3] cancelling the editor after trusted and untrusted input writes nothing and changes no record",
       zSaves.length === n0 && JSON.stringify(storage.getDeals().map(d => d.data)) === JSON.stringify(Z_DEALS.map(d => d.data))); }
}

// ── Underwriting audit C1 (review r2 N1): an edit that keeps a percentage deal's financing stores the SAME verdict the
// live Pipeline badge derives (the stored verdict feeds share text, the shared view and the card fallback).
{
  const PCTD = { id: 4901, name: 'Rock Hill percentage deal', type: 'flip', verdict: 'x', cls: 'pass', notes: '', date: 'Dec 10, 2026', stats: [],
    market: 'charlotte-nc', data: { type: 'flip', addr: '121 N Jones Ave, Rock Hill SC', ask: 135000, arv: 230000, rep: 50000, hold: 8, cc1: 2, cc2: 8, carry: 500, target: 30000,
      sqft: 1400, self: false, loan: 164750, rate: 0.11, points: 0.03, loanMode: 'pct', levPurchase: 85, levRehab: 100, repSource: 'manual', repEstimate: null } };
  await storage.saveDeals([...storage.getDeals().filter(d => d.id !== 4901), PCTD]);
  const seedForm = (hold, notes) => {
    pe('market').value = 'charlotte-nc'; pe('rep').dataset.repOwned = 'manual'; pe('name').value = PCTD.name;
    pe('ask').value = '135,000'; pe('arv').value = '230,000'; pe('rep').value = '50,000'; pe('hold').value = String(hold);
    pe('cc1').value = '2'; pe('cc2').value = '8'; pe('carry').value = '500'; pe('target').value = '30,000'; pe('sqft').value = '1400';
    pe('rate').value = '11'; pe('points').value = '3'; pe('loan').value = '164,750'; pe('self').checked = false; pe('notes').value = notes;
  };
  // RE-PINNED 2026-12-25 (owner rulings of that day: the 70/75% rule and the stress test are warnings; the walk-away is the price that meets the investor's own target):
  // this deal makes money at the ask and loses under stress, so its headline is "Dig Deeper & Negotiate"; the same walk-away price
  // ($110,516, the target price, as before) is now in its sentence.
  for (const [hold, notes, want] of [[8, 'notes only', 'walk above $110,516'], [9, 'hold 9', null]]) {
    seedForm(hold, notes); savedPayloads = [];
    const r = await pipeline.saveDealEdits(4901);
    const saved = storage.getDeals().find(d => d.id === 4901);   // the cache the save committed (this section's server stub varies)
    const live = saved && pipeline.liveFlipVerdict(saved.data);
    ok(`[C1 r2 N1] hold ${hold}: the edit keeps percentage financing and stores the live badge's verdict (${saved && saved.verdict})`,
       r.status === 'saved' && saved && saved.data.loanMode === 'pct' && live && saved.verdict === live.verdict && (!want || live.vsub.includes(want)));
    await storage.saveDeals([...storage.getDeals().filter(d => d.id !== 4901), PCTD]);
  }
  // RE-PINNED 2026-12-10 (owner direction §6, Aaron: "Changing acquisition price, rehabilitation or other assumptions must not
  // silently convert percentage financing to fixed-dollar financing. Require an explicit mode change."). Was (C1 r1 L1): a price
  // edit saved the dollar loan on the form and dropped the percentages.
  seedForm(8, 'price changed'); pe('ask').value = '130,000'; savedPayloads = [];
  await pipeline.saveDealEdits(4901);
  const conv = storage.getDeals().find(d => d.id === 4901);
  ok('[C2 §6] a price edit keeps percentage financing: 85% of $130,000 + 100% of $50,000 = a $160,500 loan; the stored verdict is the live one',
     conv && conv.data.loanMode === 'pct' && conv.data.levPurchase === 85 && conv.data.levRehab === 100 && conv.data.loan === 160500
     && conv.verdict === pipeline.liveFlipVerdict(conv.data).verdict);
  await storage.saveDeals([...storage.getDeals().filter(d => d.id !== 4901), PCTD]);
  seedForm(8, 'rehab changed'); pe('rep').value = '40,000';
  await pipeline.saveDealEdits(4901);
  const conv2 = storage.getDeals().find(d => d.id === 4901);
  ok('[C2 §6] a rehab edit keeps percentage financing: 85% of $135,000 + 100% of $40,000 = a $154,750 loan',
     conv2 && conv2.data.loanMode === 'pct' && conv2.data.loan === 154750 && conv2.data.ltc != null && Math.abs(conv2.data.ltc - 154750 / 175000 * 100) < 0.01);
  // The explicit switch: the editor's financing box says "fixed" → the deal becomes a dollar loan of the amount on the form.
  await storage.saveDeals([...storage.getDeals().filter(d => d.id !== 4901), PCTD]);
  const finBox = { dataset: { peFinmode: 'fixed' }, querySelector: () => null };
  const q0 = card.querySelector;
  card.querySelector = (sel) => sel === '.pe-fin' ? finBox : q0(sel);
  seedForm(8, 'switched'); pe('loan').value = '150,000';
  await pipeline.saveDealEdits(4901);
  const sw = storage.getDeals().find(d => d.id === 4901);
  ok('[C2 §6] only the explicit switch converts: a "fixed" financing box saves a $150,000 dollar loan and no percentages',
     sw && !sw.data.loanMode && sw.data.levPurchase === undefined && sw.data.loan === 150000 && sw.verdict === pipeline.liveFlipVerdict(sw.data).verdict);
  // And back: a dollar deal switched to percentages saves the percentages entered.
  finBox.dataset.peFinmode = 'pct';
  pe('levp'); // (the harness selector only matches lower-case keys; percentages then come from the record — none on a dollar deal)
  seedForm(8, 'to pct');
  const r4 = await pipeline.saveDealEdits(4901);
  ok('[C2 §6] switching a dollar deal to percentages without entering any is refused, never saved as all cash',
     r4 && r4.status === 'invalid' && storage.getDeals().find(d => d.id === 4901).data.loan === 150000);
  card.querySelector = q0;
  // A dollar-loan deal stays a dollar loan through a price edit (no silent conversion either way).
  const FIX = { ...PCTD, id: 4902, data: { ...PCTD.data, loanMode: undefined, levPurchase: undefined, levRehab: undefined } };
  delete FIX.data.loanMode; delete FIX.data.levPurchase; delete FIX.data.levRehab;
  await storage.saveDeals([...storage.getDeals().filter(d => d.id !== 4902 && d.id !== 4901), FIX]);
  pipeline.startDealEdit && pipeline.startDealEdit(4902);
  seedForm(8, 'fixed price change'); pe('ask').value = '120,000';
  await pipeline.saveDealEdits(4902);
  const fx = storage.getDeals().find(d => d.id === 4902);
  ok('[C2 §6] a dollar-loan deal keeps its $164,750 loan through a price edit and gains no percentages',
     fx && !fx.data.loanMode && fx.data.loan === 164750 && fx.data.ask === 120000);
  await storage.saveDeals(storage.getDeals().filter(d => d.id !== 4901 && d.id !== 4902));
}

// ── DF-UI-341 (2026-12-15): the editor keeps every digit of a saved percentage ──────────────────────────────────────────
// Rate and points are stored as fractions; the form used to show them rounded to two decimals, so opening a 7.125% deal and
// saving it stored 7.12%. Every value below is read back from the REAL rendered form, as a browser would hold it.
{
  const P0 = { type: 'flip', ask: 200000, arv: 320000, rep: 40000, hold: 5, cc1: 2.125, cc2: 5.375, carry: 900, target: 40000, sqft: 0, self: false, loan: 150000, rate: 7.125 / 100, points: 2.375 / 100 };
  const PCT = { ...P0, loanMode: 'pct', levPurchase: 87.125, levRehab: 62.375, loan: (200000 * 87.125 + 40000 * 62.375) / 100 };
  const pDeal = (id, data) => ({ id, name: 'Precision ' + id, type: 'flip', verdict: 'Stored', cls: 'warm', notes: '', date: 'Dec 15, 2026', market: null, marketLabel: null, data, stats: [] });
  const SIX = ['rate', 'points', 'cc1', 'cc2', 'levPurchase', 'levRehab'], FIELD = { rate: 'rate', points: 'points', cc1: 'cc1', cc2: 'cc2', levPurchase: 'levP', levRehab: 'levR' };
  const six = (d) => JSON.stringify(SIX.map(k => d[k] ?? null));
  const finBox = mkEl('pe-fin'), oldQS = card.querySelector; let saves = [];
  card.querySelector = (s) => s === '.pe-fin' ? finBox : /levP|levR/.test(s) ? pe(/\[data-pe="(\w+)"\]/.exec(s)[1]) : oldQS(s);
  // open → read the rendered values into the fields → (edit) → save. Returns the saved record and what the form showed.
  const trip = async (data, edits = {}, typedKeys = Object.keys(edits)) => {
    const D = pDeal(8101, data); saves = [];
    globalThis.__stubSupabase = { session, rpc: { get_pipeline: { data: JSON.parse(JSON.stringify([D, pDeal(8102, { ...P0, rate: 0.0712 })])), error: null }, save_pipeline: (a) => { saves.push(a.p_deals); return { data: { ok: true }, error: null }; } } };
    await storage.hydratePipeline(); pipeline.renderPipeline(); pipeline.startDealEdit(8101);
    const form = el('detail-host').innerHTML, shownNow = {};
    for (const m of form.matchAll(/<input\b(?=[^>]*data-pe="(\w+)")[^>]*?\bvalue="([^"]*)"[^>]*>/g)) { shownNow[m[1]] = m[2]; pe(m[1]).value = m[2]; delete pe(m[1]).dataset.zeroTyped; }
    finBox.dataset.peFinmode = /data-pe-finmode="(\w+)"/.exec(form)[1];
    pe('market').value = ''; pe('rep').dataset.repOwned = 'manual'; pe('self').checked = false; pe('notes').value = '';
    const opened = saves.length;
    for (const [k, x] of Object.entries(edits)) { pe(k).value = x; if (typedKeys.includes(k)) pe(k).dataset.zeroTyped = '1'; }
    const r = await pipeline.saveDealEdits(8101), last = saves.at(-1) || [];
    return { r, shown: shownNow, opened, d: last.find(x => x.id === 8101), other: last.find(x => x.id === 8102) };
  };
  const calc = (d) => finance.computeFlip({ ask: d.ask, arv: d.arv, rep: d.rep, hold: d.hold, cc1: d.cc1 / 100, cc2: d.cc2 / 100, carry: d.carry, loan: d.loanMode === 'pct' ? 0 : d.loan, rate: d.rate, points: d.points, self: false,
    ...(d.loanMode === 'pct' ? { levPurchase: d.levPurchase, levRehab: d.levRehab } : {}) });
  const same = (t, d) => t.r.status === 'saved' && six(t.d.data) === six(d) && t.d.data.profit === calc(d).profit && t.d.data.finCost === calc(d).finCost;

  let t = await trip(P0);
  ok('[SP1] a dollar-loan deal at 7.125% and 2.375 points shows exactly that, and an untouched save keeps all four percentages and the figures', t.shown.rate === '7.125' && t.shown.points === '2.375' && t.shown.cc1 === '2.125' && t.shown.cc2 === '5.375' && same(t, P0));
  t = await trip(PCT);
  ok('[SP2] a percentage deal: all six percentages shown in full and unchanged by an untouched save, loan included', Object.keys(FIELD).every(k => t.shown[FIELD[k]] === String({ rate: 7.125, points: 2.375 }[k] ?? PCT[k])) && same(t, PCT) && t.d.data.loanMode === 'pct' && t.d.data.loan === PCT.loan);
  ok('[SP3] opening the editor writes nothing, and saving one deal leaves another saved deal exactly as it was (7.12% stays 7.12%: no repair of older deals)', t.opened === 0 && JSON.stringify(t.other.data) === JSON.stringify({ ...P0, rate: 0.0712 }));
  t = await trip(PCT, { name: 'Renamed' });
  ok('[SP4] renaming the deal keeps all six', same(t, PCT) && t.d.name === 'Renamed');
  t = await trip(PCT, { arv: '330,000' });
  ok('[SP5] changing the ARV keeps all six and recomputes with them', same(t, { ...PCT, arv: 330000 }) && t.d.data.arv === 330000);
  t = await trip(P0, { loan: '150,000.55' });
  ok('[SP6] a dollar loan keeps its cents, and the percentages stand', same(t, { ...P0, loan: 150000.55 }) && t.d.data.loan === 150000.55 && (await trip({ ...P0, loan: 150000.55 })).d.data.loan === 150000.55);
  { const bad = [];
    for (const k of SIX) for (const x of [7.1, 6.875, 0.0625, 12.34567]) { const want = { ...PCT, [k]: k === 'rate' || k === 'points' ? x / 100 : x }, u = await trip(PCT, { [FIELD[k]]: String(x) }); if (!same(u, want)) bad.push(k + '=' + x); const again = await trip(u.d.data); if (again.shown[FIELD[k]] !== String(x) || !same(again, want)) bad.push(k + '=' + x + ' (reopened)'); }
    ok('[SP7] an intended change to any one of the six is saved as typed, changes only that one, and survives reopening and saving again' + (bad.length ? ': ' + bad.join(', ') : ''), !bad.length); }
  { const bad = [];
    for (const k of ['rate', 'points', 'cc1', 'cc2']) { const want = { ...P0, [k]: 0 }, u = await trip(P0, { [FIELD[k]]: '0' }); if (!same(u, want) || JSON.stringify(u.d.data.zeroEntered) !== JSON.stringify([k])) bad.push(k); const again = await trip(u.d.data); if (again.shown[k] !== '0' || !same(again, want) || JSON.stringify(again.d.data.zeroEntered) !== JSON.stringify([k])) bad.push(k + ' (reopened)'); const legacy = await trip(want); if (!same(legacy, want) || 'zeroEntered' in legacy.d.data) bad.push(k + ' (older record)'); }
    for (const k of ['levPurchase', 'levRehab']) { const L = { ...PCT, [k]: 0 }; L.loan = (L.ask * L.levPurchase + L.rep * L.levRehab) / 100; const u = await trip(PCT, { [FIELD[k]]: '0' }), again = await trip(u.d.data); if (!same(u, L) || again.shown[FIELD[k]] !== '0' || !same(again, L)) bad.push(k); }
    ok('[SP8] zero in each of the six stays zero through save, reopen and save; a typed zero is recorded and an older one is not claimed' + (bad.length ? ': ' + bad.join(', ') : ''), !bad.length); }
  { let bad = 0, n = 0; for (let w = 0.001; w <= 30; w = +(w + 0.177).toFixed(3)) { n++; const d = { ...P0, rate: w / 100, points: +(w / 6).toFixed(3) / 100 }, u = await trip(d); if (u.shown.rate !== String(w) || !same(u, d)) bad++; }
    ok('[SP9] ' + n + ' rates and points at three decimals: shown as entered and unchanged by a save', bad === 0 && n > 150); }
  t = await trip({ ...P0, rate: 0.07 + 1e-15, points: 1 / 33 });
  ok('[SP10] a stored fraction no one typed (1/33) is kept bit for bit by an untouched save', t.d.data.rate === 0.07 + 1e-15 && t.d.data.points === 1 / 33 && t.shown.rate === '7');
  t = await trip(P0, { rate: '', points: '' });
  ok('[SP11] a blanked percentage falls back to the stored one, in full', same(t, P0));
  { const N = { ...P0 }; delete N.rate; delete N.points; t = await trip(N); ok('[SP12] a record with no rate or points still starts at 10% and 3', t.shown.rate === '10' && t.shown.points === '3' && t.d.data.rate === 0.1 && t.d.data.points === 0.03); }
  card.querySelector = oldQS;
}

console.log(`\ndealedit: ${pass} passed, ${fail} failed`);
if (fail) { fails.forEach(f => console.log("  ✗ " + f)); process.exit(1); }
console.log("Canonical-engine pipeline editing holds ✓");
