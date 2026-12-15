// ─── Overnight wave 2026-11-24, Workstream C: DealFit → CPC CRM account events (LOCAL) ───
// The relay logic (supabase/functions/_shared/crm_event.mjs) against an in-process REFERENCE
// receiver that implements CPC's side of the contract (HMAC check, ±300 s, idempotent by
// event_id, minimal record). Synthetic identities, 127.0.0.1 only. Plus static checks of the
// outbox migration (0016). Run: node tests/crmrelay.test.mjs
import http from 'node:http';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const E = await import('../supabase/functions/_shared/crm_event.mjs');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL: ' + m); } };

const SECRET = 'test-secret-0123456789abcdef0123456789';   // synthetic
const row = (o = {}) => ({ id: o.id ?? 1, event_type: 'account_verified', user_id: o.user_id ?? '11111111-1111-4111-8111-111111111111',
  email: o.email ?? 'New.Investor@Example.test', occurred_at: '2026-11-24T05:00:00.000Z', attempts: o.attempts ?? 0, status: 'pending',
  idempotency_key: o.idempotency_key ?? ('dealfit:account_verified:' + (o.user_id ?? '11111111-1111-4111-8111-111111111111')) });

console.log('— §P payload ─');
const ev = E.buildEvent(row());
ok(JSON.stringify(Object.keys(ev).sort()) === JSON.stringify(['account', 'classification', 'event_id', 'marketing_consent', 'occurred_at', 'schema', 'source'])
   && JSON.stringify(Object.keys(ev.account).sort()) === JSON.stringify(['dealfit_user_id', 'email']), 'P1 the payload carries only id, email, time, source and classification — no deal, property, code or token fields');
ok(ev.account.email === 'new.investor@example.test' && ev.source === 'DealFit' && ev.classification === 'platform_account' && ev.marketing_consent === false && ev.schema === 'dealfit.account_verified.v1',
   'P2 source "DealFit", classification platform_account (not a borrowing lead), marketing_consent false, email lower-cased');
let threw = 0; for (const bad of [{ email: 'not-an-email' }, { idempotency_key: 'x' }]) { try { E.buildEvent(row(bad)); } catch { threw++; } }
try { E.buildEvent({ ...row(), event_type: 'deal_saved' }); } catch { threw++; }
ok(threw === 3, 'P3 malformed email, a mismatched idempotency key and any other event type are refused');
// N1125 (contract rev 4 §5, migration 0022): the account's deletion — the user id only.
const delRow = (o = {}) => ({ id: o.id ?? 90, event_type: 'account_deleted', user_id: o.user_id ?? '11111111-1111-4111-8111-111111111111', email: o.email ?? null,
  occurred_at: '2026-11-25T05:00:00.000Z', attempts: 0, status: 'pending', next_attempt_at: null,
  idempotency_key: o.idempotency_key ?? ('dealfit:account_deleted:' + (o.user_id ?? '11111111-1111-4111-8111-111111111111')) });
const dev = E.buildEvent(delRow());
ok(JSON.stringify(Object.keys(dev).sort()) === JSON.stringify(['account', 'classification', 'event_id', 'occurred_at', 'schema', 'source'])
   && JSON.stringify(Object.keys(dev.account)) === JSON.stringify(['dealfit_user_id']) && dev.schema === 'dealfit.account_deleted.v1' && dev.schema === E.DELETED_SCHEMA
   && dev.event_id === 'dealfit:account_deleted:11111111-1111-4111-8111-111111111111' && !/@/.test(JSON.stringify(dev)),
   'P4 a deletion carries the DealFit user id only (no email), schema dealfit.account_deleted.v1, source DealFit');
threw = 0; for (const bad of [{ email: 'x@y.test' }, { idempotency_key: 'dealfit:account_verified:11111111-1111-4111-8111-111111111111' }]) { try { E.buildEvent(delRow(bad)); } catch { threw++; } }
ok(threw === 2, 'P5 a deletion row holding an email, or keyed as another event, is refused');

console.log('— §S signature ─');
const body = JSON.stringify(ev); const ts = 1795500000;
const sig = await E.sign(SECRET, ts, body);
ok(/^v1=[0-9a-f]{64}$/.test(sig) && await E.verifySignature(SECRET, ts, body, sig, ts + 10), 'S1 HMAC-SHA256 over "<ts>.<body>" verifies');
ok(!(await E.verifySignature(SECRET, ts, body.replace('DealFit', 'Dealfit'), sig, ts)) && !(await E.verifySignature('wrong-secret-0123456789abcdef0123456', ts, body, sig, ts)),
   'S2 a changed body or a different secret fails');
ok(!(await E.verifySignature(SECRET, ts, body, sig, ts + 301)) && !(await E.verifySignature(SECRET, ts, body, sig, ts - 301)), 'S3 a timestamp more than 300 s off fails (replay window)');
threw = 0; try { await E.sign('short', ts, body); } catch { threw = 1; } ok(threw === 1, 'S4 a missing / short secret refuses to sign');

console.log('— §C classification + backoff ─');
ok(['delivered', 'delivered', 'delivered', 'dead', 'dead', 'retry', 'retry', 'retry', 'retry'].join() === [200, 201, 409, 400, 422, 401, 403, 500, 503].map(E.classify).join(),
   'C1 2xx/409 delivered · 400/422 dead · 401/403/5xx retry');
const t0 = Date.parse('2026-11-24T00:00:00Z');
ok(E.nextAttemptAt(1, t0) === '2026-11-24T00:01:00.000Z' && E.nextAttemptAt(2, t0) === '2026-11-24T00:05:00.000Z' && E.nextAttemptAt(7, t0) === '2026-11-25T00:00:00.000Z' && E.nextAttemptAt(99, t0) === '2026-11-25T00:00:00.000Z',
   'C2 backoff 1 m, 5 m … capped at 24 h');

// ── reference receiver (what CPC must implement) ──────────────────────────────
const stored = new Map(); let mode = 'ok'; const seenRequests = [];
const server = http.createServer((req, res) => {
  let raw = ''; req.on('data', d => raw += d); req.on('end', async () => {
    seenRequests.push({ headers: req.headers, raw });
    if (mode === 'down') { res.writeHead(503); return res.end(); }
    if (mode === 'slow') { return setTimeout(() => { try { res.writeHead(200); res.end('{}'); } catch {} }, 500); }
    const good = await E.verifySignature(SECRET, req.headers['x-dealfit-timestamp'], raw, req.headers['x-dealfit-signature']);
    if (!good) { res.writeHead(401); return res.end(); }
    let p; try { p = JSON.parse(raw); } catch { res.writeHead(400); return res.end(); }
    if (!['dealfit.account_verified.v1', 'dealfit.account_deleted.v1'].includes(p.schema) || p.event_id !== req.headers['x-dealfit-event-id']) { res.writeHead(422); return res.end(); }
    if (stored.has(p.event_id)) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"status":"duplicate"}'); }
    if (p.schema === 'dealfit.account_deleted.v1') {   // N1125: mark the account deleted (this stand-in also drops the address; CPC keeps its contact record)
      const v = stored.get('dealfit:account_verified:' + p.account.dealfit_user_id); if (v) v.email = null;
      stored.set(p.event_id, { deleted: true, source: p.source, classification: p.classification, enrolled: false });
      res.writeHead(201, { 'content-type': 'application/json' }); return res.end('{"status":"deleted"}');
    }
    stored.set(p.event_id, { email: p.account.email, source: p.source, classification: p.classification, enrolled: false });
    res.writeHead(201, { 'content-type': 'application/json' }); res.end('{"status":"created"}');
  });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const endpoint = `http://127.0.0.1:${server.address().port}/api/integrations/dealfit/account-events`;

// in-memory outbox adapter (mirrors the Edge Function's updates)
const mkOutbox = (rows) => {
  const log = [];
  return { rows, log,
    claim: async (limit) => rows.filter(r => r.status === 'pending' && Date.parse(r.next_attempt_at || 0) <= Date.now()).slice(0, limit),
    markDelivered: async (r, status, attempts) => { Object.assign(r, { status: 'delivered', attempts, last_status: status }); log.push(['delivered', r.id, status]); },
    markRetry: async (r, status, error, nextAt, attempts) => { Object.assign(r, { attempts, last_status: status, last_error: error, next_attempt_at: nextAt }); log.push(['retry', r.id, status, error]); },
    markDead: async (r, status, error, attempts) => { Object.assign(r, { status: 'dead', attempts, last_status: status, last_error: error }); log.push(['dead', r.id, status, error]); },
  };
};

console.log('— §D drain end-to-end against the reference receiver ─');
const ob = mkOutbox([row({ id: 1 }), { ...row({ id: 2, user_id: '22222222-2222-4222-8222-222222222222', email: 'broken' }) }]);
let res = await E.drain({ outbox: ob, endpoint, secret: SECRET });
ok(res.delivered === 1 && res.dead === 1 && stored.size === 1 && stored.get('dealfit:account_verified:11111111-1111-4111-8111-111111111111').source === 'DealFit',
   'D1 a verified account is delivered once and recorded with source DealFit; a malformed row is dead-lettered, never sent (' + JSON.stringify(res) + ')');
ok(seenRequests.length === 1 && seenRequests[0].headers['x-dealfit-event-id'] === 'dealfit:account_verified:11111111-1111-4111-8111-111111111111' && !/broken/.test(seenRequests.map(s => s.raw).join()),
   'D2 one request, carrying the idempotency key header');
ob.rows[0].status = 'pending'; ob.rows[0].next_attempt_at = null;   // a duplicate delivery (re-queued / relay crash after send)
res = await E.drain({ outbox: ob, endpoint, secret: SECRET });
ok(res.delivered === 1 && stored.size === 1, 'D3 a duplicate delivery is idempotent at the receiver (stored once) and the row ends delivered');
ok(![...stored.values()].some(v => v.enrolled) && [...stored.values()].every(v => v.classification === 'platform_account'), 'D4 the record is a platform account, not a lead');
const obDel = mkOutbox([delRow({ id: 91 })]);
const reqsBefore = seenRequests.length;
res = await E.drain({ outbox: obDel, endpoint, secret: SECRET });
const delReq = seenRequests[reqsBefore];
ok(res.delivered === 1 && obDel.rows[0].status === 'delivered' && stored.get('dealfit:account_verified:11111111-1111-4111-8111-111111111111').email === null
   && delReq && delReq.headers['x-dealfit-event-id'] === 'dealfit:account_deleted:11111111-1111-4111-8111-111111111111' && !/@/.test(delReq.raw),
   'D5 N1125: a deletion is signed and delivered like any event, carries no email, and the receiver marks the account deleted');
obDel.rows[0].status = 'pending';
res = await E.drain({ outbox: obDel, endpoint, secret: SECRET });
ok(res.delivered === 1, 'D6 a repeated deletion is idempotent (200 duplicate → delivered)');

console.log('— §R failures, retries, recovery ─');
mode = 'down'; const ob2 = mkOutbox([row({ id: 3, user_id: '33333333-3333-4333-8333-333333333333' })]);
const before = Date.now();
res = await E.drain({ outbox: ob2, endpoint, secret: SECRET });
const r3 = ob2.rows[0];
ok(res.retried === 1 && r3.status === 'pending' && r3.attempts === 1 && r3.last_status === 503 && Date.parse(r3.next_attempt_at) - before >= 59000,
   'R1 CPC down (503): the row stays pending, attempts 1, retried in ≥ 1 minute');
r3.attempts = 7; r3.next_attempt_at = null;
res = await E.drain({ outbox: ob2, endpoint, secret: SECRET });
ok(res.dead === 1 && r3.status === 'dead' && r3.attempts === 8, 'R2 after 8 attempts the row is dead-lettered (an operator can re-queue it)');
mode = 'ok'; r3.status = 'pending'; r3.next_attempt_at = null;
res = await E.drain({ outbox: ob2, endpoint, secret: SECRET });
ok(res.delivered === 1 && r3.status === 'delivered' && stored.has(r3.idempotency_key), 'R3 recovery: a re-queued row delivers once CPC is back');
const ob3 = mkOutbox([row({ id: 4, user_id: '44444444-4444-4444-8444-444444444444' })]);
res = await E.drain({ outbox: ob3, endpoint, secret: 'a-different-secret-0123456789abcdef01' });
ok(res.retried === 1 && ob3.rows[0].last_status === 401 && !stored.has(ob3.rows[0].idempotency_key), 'R4 a wrong secret (401) is retried, never stored');
const ob4 = mkOutbox([row({ id: 5, user_id: '55555555-5555-4555-8555-555555555555' })]);
res = await E.drain({ outbox: ob4, endpoint: 'http://127.0.0.1:1/x', secret: SECRET });
ok(res.retried === 1 && /^network/.test(ob4.rows[0].last_error) && ob4.rows[0].last_status === null, 'R5 a network failure is retried (status null, short reason)');
mode = 'slow'; const ob5 = mkOutbox([row({ id: 6, user_id: '66666666-6666-4666-8666-666666666666' })]);
res = await E.drain({ outbox: ob5, endpoint, secret: SECRET, timeoutMs: 100 });
ok(res.retried === 1 && ob5.rows[0].last_error === 'timeout', 'R6 a hung receiver times out and is retried');
mode = 'ok';
ok(ob4.rows.concat(ob5.rows, ob3.rows, ob2.rows).every(r => !/@/.test(r.last_error || '')), 'R7 recorded errors never contain the email');
threw = 0; try { await E.drain({ outbox: mkOutbox([]), endpoint: 'http://example.test/x', secret: SECRET }); } catch { threw = 1; }
ok(threw === 1, 'R8 a non-https endpoint (other than local 127.0.0.1 tests) is refused');
// N24 F9: a redirect is never followed; the signed event goes only to the pinned endpoint.
let redirectedHits = 0;
const target = http.createServer((q, s) => { redirectedHits++; s.writeHead(201); s.end('{}'); });
await new Promise(r => target.listen(0, '127.0.0.1', r));
const redir = http.createServer((q, s) => { s.writeHead(307, { location: `http://127.0.0.1:${target.address().port}/elsewhere` }); s.end(); });
await new Promise(r => redir.listen(0, '127.0.0.1', r));
const ob6 = mkOutbox([row({ id: 7, user_id: '77777777-7777-4777-8777-777777777777' })]);
res = await E.drain({ outbox: ob6, endpoint: `http://127.0.0.1:${redir.address().port}/x`, secret: SECRET });
ok(res.retried === 1 && redirectedHits === 0 && ob6.rows[0].last_status === 307 && /redirect/.test(ob6.rows[0].last_error), 'R9 a 307 is not followed (the redirect target receives nothing); the row retries');
target.close(); redir.close();
// N24 F10: a configuration error fails before anything is claimed (no attempts consumed).
let claimed = 0; const spy = { ...mkOutbox([row({ id: 8 })]), claim: async () => { claimed++; return []; } };
threw = 0; try { await E.drain({ outbox: spy, endpoint, secret: '' }); } catch { threw = 1; }
ok(threw === 1 && claimed === 0, 'R10 a missing secret fails before any row is claimed');
let askedLimit = 0; await E.drain({ outbox: { ...mkOutbox([]), claim: async (l) => { askedLimit = l; return []; } }, endpoint, secret: SECRET, limit: 500 });
ok(askedLimit === 25, 'R11 a run claims at most 25 rows (within the lease) — N24 F12');
server.close();

// ── N1125 part D: recovery after downtime, ordering, conflicts — on a SIMULATED clock ─────────────────────────────
// A reference receiver with CPC's rev-4 semantics (tombstone first, a late verification ignored, the same event id with a
// different body → 422), and an outbox that claims like claim_account_events: due rows only, oldest first, at most the limit,
// each claimed row leased for 5 minutes. The relay runs every 5 minutes of simulated time.
let clock = Date.parse('2026-11-25T00:00:00Z');
const cpc = { up: true, accounts: new Map(), tombstones: new Map(), refuseVerifiedFor: 0, requests: [], created: 0 };
const ref = http.createServer((req, res) => {
  let raw = ''; req.on('data', d => raw += d); req.on('end', async () => {
    const send = (s, b) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(b)); };
    cpc.requests.push({ at: clock, raw });
    if (!cpc.up) return send(503, { error: 'unavailable' });
    if (!(await E.verifySignature(SECRET, req.headers['x-dealfit-timestamp'], raw, req.headers['x-dealfit-signature'], Math.floor(clock / 1000)))) return send(401, {});
    const p = JSON.parse(raw); const uid = p.account.dealfit_user_id;
    if (p.schema === E.DELETED_SCHEMA) {
      // as CPC (review D1-7): a second deletion is a duplicate only with the same deletion time, else 422 event_conflict
      if (cpc.tombstones.has(uid)) return cpc.tombstones.get(uid) === p.occurred_at ? send(200, { status: 'duplicate' }) : send(422, { error: 'event_conflict' });
      cpc.tombstones.set(uid, p.occurred_at); const a = cpc.accounts.get(uid); if (a) a.email = null;
      return send(201, { status: 'deleted' });
    }
    if (cpc.refuseVerifiedFor > 0) { cpc.refuseVerifiedFor--; return send(503, { error: 'unavailable' }); }
    if (cpc.tombstones.has(uid)) return send(200, { status: 'ignored_deleted' });
    const have = cpc.accounts.get(uid);
    if (have) return have.email === p.account.email && have.at === p.occurred_at ? send(200, { status: 'duplicate' }) : send(422, { error: 'event_conflict' });
    cpc.accounts.set(uid, { email: p.account.email, at: p.occurred_at }); cpc.created++;
    return send(201, { status: 'created' });
  });
});
await new Promise(r => ref.listen(0, '127.0.0.1', r));
const refUrl = `http://127.0.0.1:${ref.address().port}/api/integrations/dealfit/account-events`;
const simOutbox = (rows) => {
  const o = mkOutbox(rows); let claims = [];
  o.claims = () => claims;
  o.claim = async (limit) => {
    const due = rows.filter(r => r.status === 'pending' && Date.parse(r.next_attempt_at || 0) <= clock).sort((a, b) => a.id - b.id).slice(0, limit);
    for (const r of due) r.next_attempt_at = new Date(clock + 5 * 60_000).toISOString();   // the 5-minute lease
    claims.push(due.length); return due;
  };
  return o;
};
const runFor = async (ob, ms, until = () => false) => {
  const end = clock + ms;
  while (clock < end && !until()) { await E.drain({ outbox: ob, endpoint: refUrl, secret: SECRET, now: () => clock }); clock += 5 * 60_000; }
};
const uid = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;

console.log('— §B backlog after CPC downtime (simulated clock, 5-minute schedule) ─');
{ const rows = Array.from({ length: 60 }, (_, i) => row({ id: i + 1, user_id: uid(i + 1), email: `backlog${i + 1}@example.test` }));
  for (const r of rows) r.next_attempt_at = new Date(clock).toISOString();
  const ob = simOutbox(rows);
  cpc.up = false;
  await runFor(ob, 90 * 60_000);
  // user 7 deletes their account during the outage: 0022 removes its verified row (the email) and records the deletion
  rows.splice(rows.findIndex(r => r.user_id === uid(7)), 1);
  rows.push({ ...delRow({ id: 61, user_id: uid(7) }), next_attempt_at: new Date(clock).toISOString() });
  await runFor(ob, 90 * 60_000);                               // 3 hours down in all
  ok(rows.every(r => r.status === 'pending') && cpc.accounts.size === 0 && Math.max(...ob.claims()) <= 25,
     'B1 a 3-hour outage: every row stays pending (none dead), nothing recorded, no run claims more than 25');
  ok(rows.every(r => r.attempts >= 1 && r.attempts <= 5 && r.last_status === 503), 'B2 each row retried on the backoff ladder (1 m, 5 m, 30 m, 2 h …), not every 5 minutes: ' + [...new Set(rows.map(r => r.attempts))].join(','));
  cpc.up = true; const back = clock;
  await runFor(ob, 12 * 3600_000, () => rows.every(r => r.status !== 'pending'));
  const delivered = rows.filter(r => r.status === 'delivered').length;
  const delivers = rows.map(r => ob.log.filter(l => l[0] === 'delivered' && l[1] === r.id).length);
  ok(delivered === 60 && rows.length === 60 && cpc.created === 59 && delivers.every(n => n === 1),
     'B3 CPC back: all 60 rows delivered once each (59 verifications + 1 deletion); CPC answered 201 created exactly 59 times (' + delivered + ', ' + cpc.created + ')');
  ok(clock - back <= 6 * 3600_000 + 10 * 60_000, 'B4 the backlog cleared within one backoff step of recovery (≤ 6 h 10 m; took ' + Math.round((clock - back) / 60_000) + ' min)');
  ok(!cpc.accounts.has(uid(7)) && cpc.tombstones.has(uid(7)), 'B5 the account deleted during the outage: CPC never receives its address, only the tombstone');
  ok(rows.every(r => r.last_error === null || !/@/.test(r.last_error)) && ob.log.filter(l => l[0] === 'retry').every(l => !/@/.test(l[3] || '')),
     'B6 no recorded error carries an address (every retry reason checked)'); }

console.log('— §T the retry budget on a simulated clock ─');
{ const r1 = row({ id: 100, user_id: uid(100) }); r1.next_attempt_at = new Date(clock).toISOString();
  const ob = simOutbox([r1]); cpc.up = false; const t0 = clock;
  await runFor(ob, 50 * 3600_000, () => r1.status === 'dead');
  const took = (clock - t0) / 3600_000;
  ok(r1.status === 'dead' && r1.attempts === 8 && took > 44 && took < 45.5,
     'T1 a row CPC keeps refusing (503) dies after 8 attempts, ≈ 44.6 h after the first (1+5+30+120+360+720+1440 min): ' + took.toFixed(2) + ' h');
  cpc.up = true; Object.assign(r1, { status: 'pending', attempts: 0, next_attempt_at: new Date(clock).toISOString() });   // requeue_account_event
  await runFor(ob, 10 * 60_000);
  ok(r1.status === 'delivered' && cpc.accounts.has(uid(100)), 'T2 after an operator re-queue it delivers on the next run');
  // review D1-2: a DELETION never dead-letters on a retryable failure — it is CPC's only signal that the account is gone
  const d1 = { ...delRow({ id: 101, user_id: uid(101) }), next_attempt_at: new Date(clock).toISOString() };
  const obD = simOutbox([d1]); cpc.up = false;
  await runFor(obD, 120 * 3600_000);                          // five days down
  // ladder (8 attempts ≈ 44.6 h) then one a day: ≈ 11 in 120 h — the upper bound catches a regression to 5-minute retries (D2-5)
  ok(d1.status === 'pending' && d1.attempts >= 10 && d1.attempts <= 12 && d1.last_status === 503,
     'T3 a deletion CPC refuses for 5 days is still pending after ' + d1.attempts + ' attempts (never dead), retried at the 24 h cap');
  cpc.up = true;
  await runFor(obD, 25 * 3600_000, () => d1.status !== 'pending');
  ok(d1.status === 'delivered' && cpc.tombstones.has(uid(101)), 'T4 when CPC is back the deletion is delivered with no operator action');
  const d2 = { ...delRow({ id: 102, user_id: uid(102) }), idempotency_key: 'x', next_attempt_at: new Date(clock).toISOString() };
  await runFor(simOutbox([d2]), 5 * 60_000);
  ok(d2.status === 'dead', 'T5 a malformed deletion row is still dead-lettered (never sent)'); }

console.log('— §O ordering: the verification is refused while the deletion goes through ─');
{ const v = row({ id: 200, user_id: uid(200), email: 'late@example.test' }); const d = delRow({ id: 201, user_id: uid(200) });
  for (const r of [v, d]) r.next_attempt_at = new Date(clock).toISOString();
  const ob = simOutbox([v, d]); cpc.refuseVerifiedFor = 1;
  await runFor(ob, 5 * 60_000);
  ok(d.status === 'delivered' && v.status === 'pending' && cpc.tombstones.has(uid(200)), 'O1 the deletion arrives first (the verification got 503)');
  await runFor(ob, 2 * 3600_000, () => v.status !== 'pending');
  ok(v.status === 'delivered' && v.last_status === 200 && !cpc.accounts.has(uid(200)), 'O2 the late verification is answered 200 (ignored) — CPC never holds the address'); }

console.log('— §X conflicts: the same event id with a different body ─');
{ const v = row({ id: 300, user_id: uid(300), email: 'first@example.test' }); v.next_attempt_at = new Date(clock).toISOString();
  const ob = simOutbox([v]);
  await runFor(ob, 5 * 60_000);
  ok(v.status === 'delivered' && cpc.accounts.get(uid(300)).email === 'first@example.test', 'X1 delivered');
  // A state DealFit's own triggers never produce (an outbox row's email and time never change): it models an outbox edited by hand,
  // and proves only the relay's side — a 422 dead-letters at once. CPC's real conflict rule is executed by the cross-repo e2e harness.
  Object.assign(v, { email: 'second@example.test', status: 'pending', next_attempt_at: new Date(clock).toISOString() });
  await runFor(ob, 5 * 60_000);
  ok(v.status === 'dead' && v.last_status === 422 && v.attempts === 2 && cpc.accounts.get(uid(300)).email === 'first@example.test',
     'X2 a hand-edited row re-sent with another body: 422 event_conflict → dead-lettered at once (no retries); the first body stands');
  const d = { ...delRow({ id: 301, user_id: uid(300) }), next_attempt_at: new Date(clock).toISOString() };
  await runFor(simOutbox([d]), 5 * 60_000);
  const d2 = { ...delRow({ id: 302, user_id: uid(300) }), occurred_at: '2026-11-26T05:00:00.000Z', next_attempt_at: new Date(clock).toISOString() };
  await runFor(simOutbox([d2]), 5 * 60_000);
  ok(d.status === 'delivered' && d2.status === 'dead' && d2.last_status === 422, 'X3 a second deletion with another time is 422 → dead (the first deletion stands)'); }
ref.close();

console.log('— §H heartbeat: stuck / failed deletion sync made visible at CPC (N1125 rev 5) ─');
{ const stats = { deletions_pending: 2, deletions_pending_over_24h: 1, deletions_dead: 1, verifications_dead: 0, verifications_pending: 7, oldest_deletion_pending_at: '2026-11-24T01:02:03.456789+00:00' };
  const at = Date.parse('2026-11-25T12:00:00.000Z');
  const h = E.buildHealthEvent(stats, at);
  ok(h.schema === 'dealfit.relay_health.v1' && h.schema === E.HEALTH_SCHEMA && h.event_id === 'dealfit:relay_health:2026-11-25T12:00:00.000Z' && h.occurred_at === '2026-11-25T12:00:00.000Z'
     && h.source === 'DealFit' && h.classification === 'relay_health'
     && JSON.stringify(Object.keys(h).sort()) === JSON.stringify(['classification', 'counts', 'event_id', 'occurred_at', 'schema', 'source'])
     && JSON.stringify(h.counts) === JSON.stringify({ deletions_pending: 2, deletions_pending_over_24h: 1, deletions_dead: 1, verifications_dead: 0, verifications_pending: 7, oldest_deletion_pending_at: '2026-11-24T01:02:03.456Z' }),
     'H1 the heartbeat carries counts only (no user id, no address); the oldest time is normalized to ms ISO');
  ok(JSON.stringify(E.buildHealthEvent({ deletions_pending: 0, deletions_pending_over_24h: 0, deletions_dead: 0, verifications_dead: 0, verifications_pending: 0, oldest_deletion_pending_at: null }, at).counts.oldest_deletion_pending_at) === 'null',
     'H2 nothing pending → no oldest time');
  threw = 0;
  for (const bad of [{ ...stats, verifications_pending: -1 }, { ...stats, deletions_pending: -1 }, { ...stats, deletions_pending: '2' }, { ...stats, deletions_pending_over_24h: 3 }, { ...stats, email: 'x@y.test' }, null])
    { try { E.buildHealthEvent(bad, at); } catch { threw++; } }
  ok(threw === 6, 'H3 inconsistent, non-integer or extra-field stats are refused (never sent)');
  const seen = []; const hs = http.createServer((q, s) => { let raw = ''; q.on('data', d => raw += d); q.on('end', async () => {
    seen.push({ headers: q.headers, raw, good: await E.verifySignature(SECRET, q.headers['x-dealfit-timestamp'], raw, q.headers['x-dealfit-signature'], Math.floor(at / 1000)) });
    s.writeHead(200, { 'content-type': 'application/json' }); s.end('{"ok":true,"status":"health"}'); }); });
  await new Promise(r => hs.listen(0, '127.0.0.1', r));
  const hurl = `http://127.0.0.1:${hs.address().port}/x`;
  const st = await E.sendHealth({ stats, endpoint: hurl, secret: SECRET, now: () => at });
  ok(st === 200 && seen.length === 1 && seen[0].good && seen[0].headers['x-dealfit-event-id'] === 'dealfit:relay_health:2026-11-25T12:00:00.000Z' && !/@/.test(seen[0].raw),
     'H4 the heartbeat is signed like any event and carries its id header; no address');
  ok(await E.sendHealth({ stats: { ...stats, deletions_pending: -5 }, endpoint: hurl, secret: SECRET, now: () => at }) === null && seen.length === 1,
     'H5 bad stats send nothing (null)');
  ok(await E.sendHealth({ stats, endpoint: 'http://127.0.0.1:1/x', secret: SECRET, now: () => at }) === 0, 'H6 a network failure answers 0 and never throws (the drain result stands)');
  hs.close();
  const fn2 = readFileSync(join(ROOT, 'supabase/functions/crm-relay/index.ts'), 'utf8');
  ok(/rpc\('account_event_health'\)/.test(fn2) && /sendHealth\(/.test(fn2), 'H7 the relay reads account_event_health() each enabled run and sends the heartbeat');
  const s17h = readFileSync(join(ROOT, 'supabase/migrations/0022_account_deleted_events.sql'), 'utf8');
  ok(/create or replace view public\.account_event_attention with \(security_invoker = true\)/.test(s17h)
     && /revoke all on public\.account_event_attention from public, anon, authenticated;/.test(s17h)
     && /create or replace function public\.account_event_health\(\)/.test(s17h)
     && /grant execute on function public\.account_event_health\(\) to service_role;/.test(s17h)
     && !/account_event_attention[\s\S]{0,400}email/.test(s17h.slice(s17h.indexOf('create or replace view public.account_event_attention'), s17h.indexOf('create or replace view public.account_event_attention') + 600)),
     'H8 0022: a service-role-only attention view (no email column) and a health function'); }

console.log('— §Q deletion priority in 0022, and no historical backfill (static; executed in the e2e-priority harness) ─');
{ const s = readFileSync(join(ROOT, 'supabase/migrations/0022_account_deleted_events.sql'), 'utf8');
  const claim = s.slice(s.indexOf('create or replace function public.claim_account_events'), s.indexOf('$$;', s.indexOf('create or replace function public.claim_account_events')));
  ok(/event_type = 'account_deleted'/.test(claim) && /event_type <> 'account_deleted'/.test(claim) && (claim.match(/for update skip locked/g) || []).length === 3
     && /n - least\(5, n - 1\)/.test(claim) && /least\(p_limit, 25\)/.test(claim),   // re-pinned (review D5-4): monotonic, never 0
     'Q1 the claim takes deletions first (up to limit − 5), then the rest, then more deletions — each part SKIP LOCKED, ≤ 25 a run');
  ok(/grant execute on function public\.claim_account_events\(integer\) to service_role;/.test(s.slice(s.indexOf('create or replace function public.claim_account_events'))), 'Q2 the claim keeps its service-role-only grant');
  // NO HISTORICAL BACKFILL (owner decision – Aaron – 2026-11-25, item 5; replaces the D4 backfill): nothing seeds the outbox from
  // existing accounts. The only writers of an outbox row are 0016's sign-in trigger and 0022's deletion trigger.
  const s16 = readFileSync(join(ROOT, 'supabase/migrations/0016_account_verified_events.sql'), 'utf8');
  const code = (t) => t.split('\n').filter((l) => !/^\s*--/.test(l)).join('\n');
  ok(!/function\s+public\.backfill_account_events/i.test(s) && !/backfill_account_events\s*\(/i.test(code(s)) && !/\borigin\b/i.test(code(s))
     && !/pg_advisory_xact_lock/i.test(code(s)),
     'Q3 no backfill: 0022 defines no backfill function, no origin column and no backfill lock');
  // Review D7-8: across EVERY migration and every Edge Function file (a later migration or a new function would be caught too).
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
  const all = [...walk(join(ROOT, 'supabase/migrations')), ...walk(join(ROOT, 'supabase/functions'))].filter((f) => /\.(sql|ts|mjs|js)$/.test(f));
  // review D7 round 2: `--` lines stripped in SQL, `//` lines in code; the insert counted with or without the schema name
  const strip = (f, t) => /\.sql$/.test(f) ? code(t) : t.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
  const body = all.map((f) => strip(f, readFileSync(f, 'utf8'))).join('\n');
  ok((body.match(/insert\s+into\s+(public\.)?"?account_event_outbox/gi) || []).length === 2
     && !/from\s+auth\.users/i.test(code(s)) && !/from\s+auth\.users/i.test(code(s16))
     && !/backfill/i.test(body) && !/\.from\(\s*['"]account_event_outbox['"]\s*\)\s*\.(insert|upsert)/.test(body),
     'Q4 no backfill: across every migration and function, the outbox is written only by the two auth.users triggers (one insert each); nothing seeds it'); }

console.log('— §M outbox migration 0016 (static; executed against PGlite separately) ─');
const sql = readFileSync(join(ROOT, 'supabase/migrations/0016_account_verified_events.sql'), 'utf8');
// Re-pinned after N24 review F7: the event keys on the first SIGN-IN of a confirmed address (not on confirmation alone).
ok(/if new\.email is not null\s+and new\.email_confirmed_at is not null\s+and new\.last_sign_in_at is not null\s+and \(tg_op = 'INSERT' or old\.last_sign_in_at is null or old\.email_confirmed_at is null\) then/.test(sql)
   && /after insert or update of email_confirmed_at, last_sign_in_at on auth\.users/.test(sql), 'M1 the event fires once, on the first sign-in of a confirmed address (never merely because a code was sent, even with auto-confirm)');
ok(/exception when others then\s+raise warning/.test(sql), 'M5 a failure to record never blocks sign-up or sign-in (caught, WARNING only) — N24 F6');
ok(/user_id\s+uuid\s+not null references auth\.users\(id\) on delete cascade/.test(sql) && /least\(p_limit, 25\)/.test(sql), 'M6 deleting the account deletes its event (F8); a claim takes at most 25 rows (F12)');
ok(/set status = 'pending', attempts = 0, next_attempt_at = now\(\), last_error = null\s+where id = p_id and status <> 'delivered'/.test(sql)
   && /grant execute on function public\.requeue_account_event\(bigint\) to service_role;/.test(sql) && /revoke all on function public\.requeue_account_event\(bigint\) from public, anon, authenticated;/.test(sql)
   && /re-queues a dead row ONLY with\s+select public\.requeue_account_event/.test(sql),
   'M7 N24 F10: the documented re-queue is a service-role function that resets attempts to 0 (never a delivered row)');
ok(/on conflict do nothing/.test(sql) && /unique index if not exists account_event_outbox_user_type_uniq on public\.account_event_outbox \(user_id, event_type\)/.test(sql),
   'M2 one event per account, idempotently');
ok(/enable row level security/.test(sql) && /revoke all on table public\.account_event_outbox from public, anon, authenticated/.test(sql)
   && !/grant [^;]* to (anon|authenticated)/.test(sql) && /grant execute on function public\.claim_account_events\(integer\) to service_role/.test(sql),
   'M3 no browser access (RLS, no policies, revoked); only the service role can claim');
{ const table = (sql.match(/create table if not exists public\.account_event_outbox \(([\s\S]*?)\n\);/) || [])[1] || '';
  const cols = table.split('\n').map(l => l.trim()).filter(l => /^[a-z_]+\s+(text|uuid|integer|bigint|timestamptz|jsonb|inet)\b/.test(l)).map(l => l.split(/\s+/)[0]);
  ok(/for update skip locked/.test(sql) && cols.join() === 'id,event_type,user_id,email,occurred_at,idempotency_key,status,attempts,next_attempt_at,last_status,last_error,created_at,delivered_at',
     'M4 overlapping relays never claim the same row; the outbox holds only these columns (no deal, property, token or IP data): ' + cols.join(',')); }

console.log('— §M 0022 account-deleted events (static; executed against PGlite separately) ─');
const s17 = readFileSync(join(ROOT, 'supabase/migrations/0022_account_deleted_events.sql'), 'utf8');
const code17 = s17.split(/\r?\n/).filter(l => !l.trimStart().startsWith('--')).join('\n');
ok(/after delete on auth\.users/.test(code17)
   && /delete from public\.account_event_outbox\s+where user_id = old\.id and event_type = 'account_verified'/.test(code17)
   && /'account_deleted', old\.id, null, now\(\), 'dealfit:account_deleted:' \|\| old\.id::text/.test(code17)
   && /where exists \(select 1 from gone\)/.test(code17),
   'M8 N1125: deleting the auth user removes its verified row (the email) and records ONE account_deleted row (user id only) — only when a verified row existed');
ok(/after update of deleted_at on auth\.users/.test(code17) && /if tg_op = 'UPDATE' and not \(old\.deleted_at is null and new\.deleted_at is not null\) then/.test(code17),
   'M12 N1125 review R1-F4: a SOFT delete (deleted_at first set) fires the same cleanup; any other update does not');
ok(/con\.confrelid = 'auth\.users'::regclass/.test(code17) && /raise exception 'DEALFIT_0022: a foreign key from account_event_outbox to auth\.users remains/.test(code17)
   && !/drop constraint if exists account_event_outbox_user_id_fkey/.test(code17),
   'M13 N1125 review R1-F5: every FK to auth.users is found in the catalog and dropped, and the migration fails if one remains');
ok(!/exception when/.test(code17), 'M9 the deletion trigger is fail-closed: no exception handler (a failure aborts the deletion rather than leaving CPC unaware of it)');
ok(/check \(event_type in \('account_verified', 'account_deleted'\)\)/.test(code17)
   && /\(event_type = 'account_deleted' and email is null\)/.test(code17) && /event_type = 'account_verified' and email is not null/.test(code17),
   'M10 the outbox admits account_deleted rows, which can never hold an email');
ok(/revoke all on function public\.record_account_deleted\(\) from public, anon, authenticated;/.test(code17) && !/grant [^;]* to (anon|authenticated)/.test(code17)
   && /set search_path = public/.test(code17),
   'M11 nothing granted to browsers; the function pins its search_path');

const fn = readFileSync(join(ROOT, 'supabase/functions/crm-relay/index.ts'), 'utf8');
ok(/const expected = `Bearer \$\{want\}`;/.test(fn) && /diff \|= expected\.charCodeAt\(i\)/.test(fn) && /if \(!want \|\| want\.length < 32 \|\| diff !== 0\) return new Response\('forbidden', \{ status: 403 \}\);/.test(fn)
   && /DEALFIT_CRM_EVENTS_ENABLED'\) !== 'true'/.test(fn), 'F1 the relay refuses unauthenticated calls (constant-time bearer compare, N24 F11) and sends nothing unless explicitly enabled');
ok(/\[functions\.crm-relay\]\s+verify_jwt = false/.test(readFileSync(join(ROOT, 'supabase/config.toml'), 'utf8')), 'F2 the gateway passes the scheduler bearer through to the function (verify_jwt=false; the function checks it) — N24 F11');

console.log(`\ncrmrelay: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
