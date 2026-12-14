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
console.log(`wave1213: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
