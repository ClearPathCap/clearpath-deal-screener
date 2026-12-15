// The app's message after checkout (DF-RENEWAL-GAP reviews L-2, N-2, N-3, M-1, M-2; words: Aaron, 2026-12-15): it follows the plan the account shows.
// Run: node --import ./tests/_hooks/register-stubs.mjs tests/checkoutreturn.test.mjs
// Loads the REAL main.js at ?checkout=…, one process per case (it acts on import), with the scripted Supabase stub, and
// checks the last message, how long it stays, and the plan the app holds, which is what the badge shows.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const store = new Map(), elements = new Map();
const mkEl = () => ({ textContent: '', innerHTML: '', value: '', style: {}, dataset: {}, checked: false,
  classList: { add() {}, remove() {}, contains: () => false, toggle() {} }, addEventListener() {}, removeEventListener() {}, setAttribute() {}, removeAttribute() {},
  insertAdjacentHTML() {}, focus() {}, click() {}, appendChild() {}, querySelectorAll: () => [], querySelector: () => null });
globalThis.location = { search: '', href: 'https://dealfit.example/', pathname: '/' };
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.document = { getElementById: (id) => { if (!elements.has(id)) elements.set(id, mkEl()); return elements.get(id); }, querySelectorAll: () => [], querySelector: () => null,
  addEventListener() {}, removeEventListener() {}, body: mkEl(), documentElement: mkEl(), createElement: () => mkEl() };
globalThis.window = globalThis;
globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
globalThis.history = { replaceState() {} };

const ACTIVE = 'Your Pro plan is active.', UNCONFIRMED = 'Your subscription may still be processing. Please check again in a moment.',
  INVESTOR = 'Welcome to DealFit Investor! Your plan is active.', STILL_INVESTOR = 'Your Investor plan is active. If you’ve upgraded to Pro, please allow a moment for your account to update.', SIGNED_OUT = 'You’re signed out. Sign in to view your subscription.';
// before: the plan the app showed when the person left for checkout. tier: what the server says now.
async function at(search, { before = 'starter', tier = null, reconcile = 'ok', rpcThrows = false, signedOut = false, sessionFails = false, refreshFails = false, lands = null }) {
  globalThis.location.search = search; store.set('tier', before);
  const answers = { ok: { data: { reconciled: 1 }, error: null }, none: { data: { reconciled: 0, note: 'no_customer' }, error: null }, 502: { data: null, error: { name: 'FunctionsHttpError', message: 'non-2xx', context: { status: 502 } } } };
  const stub = globalThis.__stubSupabase = { session: signedOut ? null : { user: { id: 'u-return', email: 'synthetic@example.test' } }, rpcThrows, rpc: { current_tier: { data: tier, error: null } },
    functions: { reconcile: () => { if (sessionFails) stub.getSessionThrows = true; if (reconcile === 'offline') throw new Error('offline'); return answers[reconcile]; } } };
  // `lands`: the app has long started, and read the old plan, when reconcile brings the new one.
  if (lands) stub.functions.reconcile = async () => { await new Promise(r => timer(r, 60)); stub.rpc.current_tier = { data: lands, error: null }; return answers.ok; };
  // `refreshFails`: what the real sign-in client answers when an expired session cannot be refreshed (network down, or the
  // service at 503): no session AND an error, not a rejection. The session is still stored; they are not signed out.
  // From the start, the app has no session to show a plan with; 'later', it has already read one.
  if (refreshFails) { const { supabase } = await import('../docs/src/js/supabaseClient.js'), answer = stub.functions.reconcile;
    stub.functions.reconcile = async () => { if (refreshFails === 'later') await new Promise(r => timer(r, 60)); supabase.auth.getSession = async () => ({ data: { session: null }, error: { name: 'AuthRetryableFetchError', status: 503 } }); return answer(); }; }
  const timer = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => Object.assign(timer(f, ms, ...a), { ms });
  await import('../docs/src/js/main.js');
  await new Promise(r => timer(r, 150));
  const toast = document.getElementById('toast');
  return { said: toast.textContent, ms: toast._timer?.ms, shows: store.get('tier') ?? 'starter', asked: (stub.invokeCalls ?? []).filter(c => c.name === 'reconcile').length };
}
const OK = '?checkout=success';
const CASES = [
  ['Free, paid for Investor, it lands', OK, { tier: 'investor' }, 'investor', INVESTOR],
  ['Free, paid for Pro, it lands', OK, { tier: 'pro' }, 'pro', ACTIVE],
  ['Investor, paid for Pro, it lands', OK, { before: 'investor', tier: 'pro' }, 'pro', ACTIVE],
  ['reconcile itself brings Investor, after the app has started', OK, { lands: 'investor' }, 'investor', INVESTOR],
  ['reconcile itself brings Pro to an Investor', OK, { before: 'investor', tier: 'investor', lands: 'pro' }, 'pro', ACTIVE],
  ['Pro already showed, and still does', OK, { before: 'pro', tier: 'pro' }, 'pro', ACTIVE],
  ['the webhook landed, though reconcile fails', OK, { tier: 'pro', reconcile: '502' }, 'pro', ACTIVE],
  ['complimentary Investor, paid for Pro, reconcile fails', OK, { before: 'investor', tier: 'investor', reconcile: '502' }, 'investor', STILL_INVESTOR],
  ['complimentary Investor, paid for Pro, offline', OK, { before: 'investor', tier: 'investor', reconcile: 'offline' }, 'investor', STILL_INVESTOR],
  ['complimentary Investor, paid for Pro, reconcile finds nothing yet', OK, { before: 'investor', tier: 'investor', reconcile: 'none' }, 'investor', STILL_INVESTOR],
  ['complimentary Investor whose app was showing Starter, paid for Pro, reconcile fails', OK, { tier: 'investor', reconcile: '502' }, 'investor', INVESTOR],
  ['an ended Pro was still stored, now Investor, paid for Pro again, reconcile fails', OK, { before: 'pro', tier: 'investor', reconcile: '502' }, 'investor', INVESTOR],
  ['reconcile answers, but grants nothing (still settling, or a plan that just ended)', OK, {}, 'starter', UNCONFIRMED],
  ['Investor showed before, and has just ended', OK, { before: 'investor' }, 'starter', UNCONFIRMED],
  ['reconcile fails', OK, { reconcile: '502' }, 'starter', UNCONFIRMED],
  ['reconcile cannot be reached', OK, { reconcile: 'offline' }, 'starter', UNCONFIRMED],
  ['the plan check itself fails', OK, { tier: 'pro', rpcThrows: true }, 'starter', UNCONFIRMED],
  ['signed out in this browser', OK, { signedOut: true, reconcile: '502' }, 'starter', SIGNED_OUT],
  ['signed out, while an old Pro badge was still stored', OK, { before: 'pro', signedOut: true, reconcile: '502' }, 'starter', SIGNED_OUT],
  ['the sign-in state cannot be read: never claim they are signed out', OK, { sessionFails: true }, 'starter', UNCONFIRMED],
  ['the sign-in refresh fails: still not signed out', OK, { refreshFails: true, reconcile: '502' }, 'starter', UNCONFIRMED],
  ['the sign-in refresh fails once the app shows Investor', OK, { refreshFails: 'later', before: 'investor', tier: 'investor', reconcile: '502' }, 'investor', STILL_INVESTOR],
  ['the sign-in refresh fails once the app shows Pro', OK, { refreshFails: 'later', tier: 'pro', reconcile: '502' }, 'pro', ACTIVE],
  ['the customer backed out', '?checkout=cancel', {}, 'starter', 'Checkout canceled — nothing was charged.'],
];
const one = process.argv[2];
if (one !== undefined) {
  const [, search, how] = CASES[one];
  console.log('RESULT ' + JSON.stringify(await at(search, how)));
  process.exit(0);
}
let pass = 0; const fails = [];
CASES.forEach(([what, search, , shows, said], i) => {
  const c = spawnSync(process.execPath, ['--import', new URL('./_hooks/register-stubs.mjs', import.meta.url).href, fileURLToPath(import.meta.url), String(i)], { encoding: 'utf8', timeout: 60000 });
  const r = JSON.parse(c.stdout.match(/^RESULT (.*)$/m)?.[1] ?? '{}'), long = [UNCONFIRMED, STILL_INVESTOR, SIGNED_OUT].includes(said);
  if (r.said === said && r.shows === shows && r.ms === (long ? 6500 : 2200) && r.asked === (search === OK ? 1 : 0)) pass++; else fails.push(`${what}: shows ${r.shows}, says "${r.said}" for ${r.ms} ms`);
});
if (fails.length) console.log('FAILED:\n  ✗ ' + fails.join('\n  ✗ '));
console.log(`checkoutreturn: ${pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
