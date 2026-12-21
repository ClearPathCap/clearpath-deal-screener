// ─── Pipeline storage — server-backed, account-scoped ─────────────────────────
// The saved pipeline lives on the SERVER (user_pipeline, via the get_pipeline/
// save_pipeline RPCs) so it follows the account across devices and survives a
// browser clear. Anonymous users have NO pipeline (Option A) — saveDeal() gates on
// sign-in before anything is persisted.
//
// saveDeals() is the single ASYNC mutation coordinator: await-then-commit. The
// cache changes only after the durable save_pipeline RPC confirms; a failed RPC
// leaves the cache untouched so the UI never shows an unpersisted state. One
// save/delete mutation may be in flight at a time (shared lock, released in
// finally on every path).
//   • hydratePipeline()    — pull the server pipeline into the cache (sign-in / boot)
//   • saveDeals(candidate) — await save_pipeline on a snapshot, then commit the cache
//   • clearPipelineCache() — drop the cache on sign-out (anonymous = empty)

import { supabase } from './supabaseClient.js';
import { isSignedIn, getUserId } from './auth.js';
import { noteServerResult, isNetworkFailure } from './connectivity.js';
import { toStored, toOwner, isAddressHidden } from './wholesale.js';

// Wave 5 (§18-1 ratified matrix): pipeline capacity is NOT a tier
// differentiator. Every signed-in tier gets the same allowance — an
// operational/anti-abuse bound, not an entitlement. The NUMBER is provisional
// (owner decision pending; recommended 25) — change the constant, nothing else.
export const PIPELINE_ALLOWANCE = 25;

let _cache = [];  // current pipeline, in memory (source of truth is the server)
// O1 (pre-release check 2026-11-23): the account whose server answer the cache holds ('' = none).
// A cache is never shown, reused or saved for a different account: on a direct account switch
// (another tab signs in as someone else) the previous account's deals are dropped at once, a
// late answer for the previous account is discarded, and a save built on another account's
// cache is refused — save_pipeline is a WHOLESALE replace, so that save would copy one
// account's deals into another and erase the other's own.
let _cacheFor = '';
const uidNow = () => (isSignedIn() ? (getUserId() || '') : '');
let _mutationInFlight = false;  // at most one unresolved save/delete mutation

// UX wave hardening (silent-wipe): save_pipeline is a WHOLESALE replace, so a
// candidate built from a cache that never completed a server round-trip could
// replace real server deals with an empty/partial view — with 200s everywhere.
// `_hydrated` is proven-knowledge state: it turns true ONLY when get_pipeline
// resolves without error (a legitimately empty server pipeline IS a successful
// hydration — the flag distinguishes "server says empty" from "we never heard
// back"). No mutation may proceed while it is false.
let _hydrated = false;

// True once this session has a confirmed server round-trip to build saves on.
export function pipelineHydrationOk() { return _hydrated; }

// Mobile Phase 0: what the pipeline view may truthfully say. 'loading' before the
// first answer, 'failed' when the last load did not get one (the cache is NOT the
// account's pipeline then — never render it as "no deals saved").
let _loadState = 'idle';   // 'idle' | 'loading' | 'ok' | 'failed'
export function pipelineLoadState() { return _hydrated ? 'ok' : _loadState; }
// Independent review F4: why the last load failed — 'offline' (no server answer) or
// 'server' (the server answered with an error). Never call a server error "no connection".
let _loadFailKind = null;
export function pipelineLoadFailure() { return _loadState === 'failed' && !_hydrated ? _loadFailKind : null; }

// Synchronous read for the UI. Returns a copy so callers can't mutate the cache.
// 3.5.0 wholesaler sharing: the cache holds what the server holds; a deal whose address is hidden from its shared link is
// handed to the app's own screens with the real name and address back in place (wholesale.js). Every other deal is the
// same object as before.
export function getDeals() { return _cache.map(toOwner); }

// Auth-class failure only from a stable status code on the client result, or a
// proven signed-out state at failure time — never message-text matching.
function classifyMutationFailure(err) {
  const status = err && (err.status ?? err.statusCode);
  if (status === 401 || status === 403) return 'auth';
  if (!isSignedIn()) return 'auth';
  return 'other';
}

// Replace the pipeline (await-then-commit). Awaits exactly one save_pipeline RPC
// on an immutable snapshot of `candidate`; assigns the cache ONLY on confirmed
// success. Returns {ok:true} | {ok:false, reason:'busy'|'auth'|'stale'|'other'}.
// 'stale' = hydration never confirmed this session; recover by re-running
// hydratePipeline and retrying — never by weakening the guard.
// 3.5.0 hidden-address guard (pre-release review 2026-12-21). Every save replaces the whole pipeline from this tab's own copy,
// so a tab or device that loaded the pipeline BEFORE an address was hidden would write that deal back in its open form and
// silently put the address on its shared link. Before writing, the server's current pipeline is read; a deal that is
// hidden THERE stays hidden in what is written, unless this very save is the owner's own reveal (`revealId`). If the read
// fails the save goes on as before (the write will most likely fail too); nothing else about the candidate is changed.
const FRESH_MS = 15000;
let _syncedAt = 0;   // when this tab last heard the server's pipeline (a load, or its own successful save)
export function setPipelineFreshness(ms) { _syncedAt = Date.now() - ms; }   // tests: age this tab's copy
async function keepServerHidden(list, revealId) {
  try {
    const { data, error } = await supabase.rpc('get_pipeline');
    if (error || !Array.isArray(data)) return list;
    const hidden = new Map(data.filter(isAddressHidden).map((d) => [d.id, d]));
    if (!hidden.size) return list;
    return list.map((d) => {
      const s = d && hidden.get(d.id);
      if (!s || d.id === revealId || isAddressHidden(d)) return d;
      const priv = { ...(d.priv || {}), hidden: true };
      if (!(priv.contract > 0) && s.priv.contract > 0) priv.contract = s.priv.contract;
      return { ...d, priv };
    });
  } catch { return list; }
}
// True while a save is on its way to the server (Share waits for it: a link must never go out ahead of a hide).
export function pipelineSaveInFlight() { return _mutationInFlight; }

export async function saveDeals(candidate, opts) {
  if (_mutationInFlight) return { ok: false, reason: 'busy' };  // no second RPC
  if (!isSignedIn()) return { ok: false, reason: 'auth' };      // storage-boundary gate
  // Silent-wipe guard: a wholesale replace may only be built on a cache the
  // server actually confirmed this session. Refusing here (not in callers)
  // covers save, edit, delete, and every future mutation path identically.
  if (!_hydrated) return { ok: false, reason: 'stale' };
  const uid = uidNow();
  if (_cacheFor !== uid) return { ok: false, reason: 'stale', accountChanged: true };   // O1: never another account's cache
  // 3.5.0 wholesaler sharing: the ONE write path. A deal whose address is hidden is always written in its stored form
  // (neutral name, no address in `data`), whichever screen saved it.
  let snapshot = [];
  _mutationInFlight = true;
  try {
    // The extra read is skipped while this tab's copy is fresh (it heard the server within the last FRESH_MS), so an
    // ordinary save is still exactly one request.
    const list = Array.isArray(candidate) ? candidate : [];
    const guarded = Date.now() - _syncedAt > FRESH_MS ? await keepServerHidden(list, opts && opts.revealId) : list;
    if (uidNow() !== uid) return { ok: false, reason: 'stale', accountChanged: true };
    snapshot = guarded.map(toStored);
    const { error, status } = await supabase.rpc('save_pipeline', { p_deals: snapshot });
    noteServerResult('save', { ok: !error, error, status });
    if (error) {
      console.warn('Pipeline save failed:', error);
      return { ok: false, reason: classifyMutationFailure(error), offline: isNetworkFailure(error, status) };
    }
    // O1: the account changed while saving — the save landed on the account that made it;
    // never commit it here, under the account that is signed in now.
    if (uidNow() !== uid) return { ok: false, reason: 'stale', accountChanged: true };
    _cache = snapshot;
    _syncedAt = Date.now();
    return { ok: true };
  } catch (e) {
    console.warn('Pipeline save failed:', e);
    noteServerResult('save', { error: e });
    return { ok: false, reason: classifyMutationFailure(e), offline: isNetworkFailure(e) };
  } finally {
    _mutationInFlight = false;  // no code path may strand the lock
  }
}

// Pull the signed-in user's pipeline from the server into the cache. Called on
// sign-in and at boot when a session is restored. Returns the deals.
export async function hydratePipeline() {
  if (!isSignedIn()) { _cache = []; _hydrated = false; _cacheFor = ''; _loadState = 'idle'; return _cache; }
  if (!_hydrated) _loadState = 'loading';
  const uid = uidNow();
  try {
    const { data, error, status } = await supabase.rpc('get_pipeline');
    if (uidNow() !== uid) return _cache;   // O1: a late answer for a previous account is discarded, never applied
    noteServerResult('pipeline', { ok: !error, error, status });
    if (error) { console.warn('Pipeline load failed:', error); if (!_hydrated) { _loadState = 'failed'; _loadFailKind = isNetworkFailure(error, status) ? 'offline' : 'server'; } return _cache; }
    // Success — including the server truthfully answering "empty". Only here
    // does the cache become a legitimate base for a wholesale replace.
    _cache = Array.isArray(data) ? data : [];
    _syncedAt = Date.now();
    _cacheFor = uid;
    _hydrated = true;
    _loadState = 'ok';
  } catch (e) {
    if (uidNow() !== uid) return _cache;   // O1: the failure belongs to a previous account
    console.warn('Pipeline load failed:', e);
    noteServerResult('pipeline', { error: e });
    if (!_hydrated) { _loadState = 'failed'; _loadFailKind = isNetworkFailure(e) ? 'offline' : 'server'; }
    // _hydrated deliberately NOT set: an unheard server never authorizes a save.
  }
  return _cache;
}

// On sign-out, drop the cache so the next (anonymous) view shows nothing.
// Hydration knowledge dies with the session it was proven in.
export function clearPipelineCache() { _cache = []; _hydrated = false; _cacheFor = ''; _loadState = 'idle'; }

// O1: drop a cache that belongs to an account other than the one signed in now. Synchronous and
// network-free; runs on the auth path BEFORE the plan check. Signed in, the view then says
// "Loading your saved deals…" until this account's own pipeline arrives. Returns true if dropped.
export function dropForeignPipeline() {
  if (!_cacheFor || _cacheFor === uidNow()) return false;
  _cache = []; _hydrated = false; _cacheFor = ''; _loadState = isSignedIn() ? 'loading' : 'idle';
  return true;
}
