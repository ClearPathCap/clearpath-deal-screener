// ─── DealFit → CPC CRM account events: relay logic (Deno + Node; no I/O of its own) ─────
// Overnight wave 2026-11-24, Workstream C. LOCAL DRAFT — not deployed, not scheduled.
// Contract: _Records\Owner_Decisions_and_Ratifications\DEALFIT_CPC_CRM_ACCOUNT_EVENTS_CONTRACT_2026-11-24.md
//
// Two event types: an account whose email has just been verified (outbox row from migration
// 0016), and — wave N1125, migration 0022 — that account's deletion (user id only, no email). The payload is the minimum CPC needs to identify the person and label the source:
// the DealFit account id, the email and the verification time. Never deal or property data,
// codes, tokens or IP addresses. Registration is not a borrowing lead, and it records no
// marketing choice: marketing_consent is always false.

export const SCHEMA = 'dealfit.account_verified.v1';
// N1125 (contract rev 4 §5): the account's deletion (migration 0022). The user id only — no email.
export const DELETED_SCHEMA = 'dealfit.account_deleted.v1';
export const MAX_ATTEMPTS = 8;
// Backoff after attempt n (1-based): 1 min, 5 min, 30 min, 2 h, 6 h, 12 h, 24 h → then dead (a verification; a DELETION keeps
// retrying at 24 h until CPC takes it — part D, see drain()).
const BACKOFF_S = [60, 300, 1800, 7200, 21600, 43200, 86400];

export function buildEvent(row) {
  if (row && row.event_type === 'account_deleted') {
    if (row.idempotency_key !== 'dealfit:account_deleted:' + row.user_id) throw new Error('idempotency key mismatch');
    if (row.email != null) throw new Error('a deletion carries no email');
    return {
      schema: DELETED_SCHEMA,
      event_id: row.idempotency_key,
      occurred_at: new Date(row.occurred_at).toISOString(),
      source: 'DealFit',
      classification: 'platform_account',
      account: { dealfit_user_id: row.user_id },
    };
  }
  if (!row || row.event_type !== 'account_verified') throw new Error('unsupported event type');
  const email = String(row.email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+$/.test(email)) throw new Error('invalid email');
  if (row.idempotency_key !== 'dealfit:account_verified:' + row.user_id) throw new Error('idempotency key mismatch');
  return {
    schema: SCHEMA,
    event_id: row.idempotency_key,
    occurred_at: new Date(row.occurred_at).toISOString(),
    source: 'DealFit',
    classification: 'platform_account',        // NOT a borrowing lead
    marketing_consent: false,                   // registration records no marketing choice
    account: { dealfit_user_id: row.user_id, email },
  };
}

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

// HMAC-SHA256 over `${timestamp}.${rawBody}` (the exact bytes sent). Header: v1=<hex>.
export async function sign(secret, timestamp, rawBody) {
  if (!secret || String(secret).length < 32) throw new Error('relay secret missing or too short');
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return 'v1=' + hex(await crypto.subtle.sign('HMAC', key, enc.encode(`${timestamp}.${rawBody}`)));
}

// Receiver-side check (reference for CPC; used by the contract tests). Constant-time compare,
// ±300 s timestamp tolerance.
export async function verifySignature(secret, timestamp, rawBody, header, nowS = Math.floor(Date.now() / 1000)) {
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowS - ts) > 300) return false;
  const want = await sign(secret, ts, rawBody);
  const got = String(header || '');
  if (got.length !== want.length) return false;
  let diff = 0; for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}

// ── N1125 rev 5: the relay's heartbeat — stuck / failed deletion sync made visible at CPC ─────────────────────
// Each enabled run reads public.account_event_health() (0022; counts of the outbox's attention view) and sends
// dealfit.relay_health.v1: counts only — never a user id or an address. CPC keeps it and its CRM shows a notice when a
// deletion has waited over 24 h or is dead, or when the heartbeat stops (a broken secret, a stopped schedule).
export const HEALTH_SCHEMA = 'dealfit.relay_health.v1';
const HEALTH_KEYS = ['deletions_pending', 'deletions_pending_over_24h', 'deletions_dead', 'verifications_dead', 'verifications_pending', 'oldest_deletion_pending_at'];
const isCount = (v) => Number.isInteger(v) && v >= 0 && v <= 1_000_000;
export function buildHealthEvent(stats, nowMs = Date.now()) {
  if (!stats || typeof stats !== 'object' || Object.keys(stats).sort().join() !== [...HEALTH_KEYS].sort().join()) throw new Error('bad health stats');
  const { deletions_pending: p, deletions_pending_over_24h: o, deletions_dead: d, verifications_dead: v, verifications_pending: vp, oldest_deletion_pending_at: oldest } = stats;
  if (![p, o, d, v, vp].every(isCount) || o > p) throw new Error('bad health counts');
  const at = new Date(nowMs).toISOString();
  const oldestIso = oldest == null ? null : new Date(oldest).toISOString();
  if ((p === 0) !== (oldestIso === null) || (oldestIso !== null && Date.parse(oldestIso) > nowMs)) throw new Error('bad oldest time');
  return { schema: HEALTH_SCHEMA, event_id: 'dealfit:relay_health:' + at, occurred_at: at, source: 'DealFit', classification: 'relay_health',
    counts: { deletions_pending: p, deletions_pending_over_24h: o, deletions_dead: d, verifications_dead: v, verifications_pending: vp, oldest_deletion_pending_at: oldestIso } };
}
// Sends one heartbeat. Answers the HTTP status, 0 on a network failure or timeout, null when the stats were unusable (nothing
// sent). Never throws: a failed heartbeat must not change the drain's result — CPC notices the silence instead.
export async function sendHealth({ stats, endpoint, secret, fetchImpl = fetch, now = () => Date.now(), timeoutMs = 10000 }) {
  let ev; try { ev = buildHealthEvent(stats, now()); } catch { return null; }
  const body = JSON.stringify(ev); const ts = Math.floor(now() / 1000);
  try {
    const signature = await sign(secret, ts, body);
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(endpoint, { method: 'POST', body, signal: ctrl.signal, redirect: 'manual', headers: {
        'Content-Type': 'application/json', 'X-DealFit-Event-Id': ev.event_id, 'X-DealFit-Timestamp': String(ts), 'X-DealFit-Signature': signature } });
      return res.status || 0;
    } finally { clearTimeout(t); }
  } catch { return 0; }
}

// What to do with a response. 2xx (created / duplicate) and 409 (already have it) = delivered.
// 400 / 413 / 422 = our payload is wrong → dead (retrying cannot help). 3xx (N24 F9: redirects are
// never followed — a signed event goes only to the pinned endpoint), 401 / 403 (secret or clock)
// and everything else, including network errors and timeouts, retry with backoff.
export function classify(status) {
  if (status >= 200 && status < 300) return 'delivered';
  if (status === 409) return 'delivered';
  if (status === 400 || status === 413 || status === 422) return 'dead';
  return 'retry';
}
export function nextAttemptAt(attempts, now = Date.now()) {
  const i = Math.min(Math.max(attempts, 1), BACKOFF_S.length) - 1;
  return new Date(now + BACKOFF_S[i] * 1000).toISOString();
}

// Drain due rows. `outbox` adapter: claim(limit) → rows; markDelivered(row, status);
// markRetry(row, status, error, nextAt); markDead(row, status, error). Errors are recorded
// without response bodies or personal data (status code + a short reason only).
export async function drain({ outbox, fetchImpl = fetch, endpoint, secret, limit = 25, now = () => Date.now(), timeoutMs = 10000 }) {
  // N24 F10: a configuration error never consumes rows' attempts — it fails before anything is claimed.
  if (!endpoint || !/^https:\/\//.test(endpoint) && !/^http:\/\/127\.0\.0\.1[:/]/.test(endpoint)) throw new Error('endpoint must be https');
  if (!secret || String(secret).length < 32) throw new Error('relay secret missing or too short');
  const rows = await outbox.claim(Math.min(Math.max(1, limit), 25));
  const result = { claimed: rows.length, delivered: 0, retried: 0, dead: 0 };
  for (const row of rows) {
    const attempts = (row.attempts || 0) + 1;
    let body;
    try { body = JSON.stringify(buildEvent(row)); }
    catch (e) { await outbox.markDead(row, null, 'invalid row: ' + e.message, attempts); result.dead++; continue; }
    const ts = Math.floor(now() / 1000);
    let status = 0, reason = '';
    try {
      const signature = await sign(secret, ts, body);
      const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const res = await fetchImpl(endpoint, { method: 'POST', body, signal: ctrl.signal, redirect: 'manual', headers: {
          'Content-Type': 'application/json', 'X-DealFit-Event-Id': row.idempotency_key,
          'X-DealFit-Timestamp': String(ts), 'X-DealFit-Signature': signature } });
        status = res.status; reason = 'http ' + status;
        if (res.type === 'opaqueredirect' || (status >= 300 && status < 400)) { status = status || 302; reason = 'redirect not followed'; }
      } finally { clearTimeout(t); }
    } catch (e) { reason = (e && e.name === 'AbortError') ? 'timeout' : ('network: ' + String(e && e.message || e).slice(0, 80)); }
    const verdict = status ? classify(status) : 'retry';
    if (verdict === 'delivered') { await outbox.markDelivered(row, status, attempts); result.delivered++; }
    // N1125 part D (review D1-2): a DELETION is CPC's only signal that the account is gone, so a retryable failure never dead-letters it —
    // it keeps retrying at the 24-hour cap until CPC takes it. Only a 400/413/422 (retrying cannot help) ends it.
    else if (verdict === 'dead' || (attempts >= MAX_ATTEMPTS && row.event_type !== 'account_deleted')) { await outbox.markDead(row, status || null, reason, attempts); result.dead++; }
    else { await outbox.markRetry(row, status || null, reason, nextAttemptAt(attempts, now()), attempts); result.retried++; }
  }
  return result;
}
