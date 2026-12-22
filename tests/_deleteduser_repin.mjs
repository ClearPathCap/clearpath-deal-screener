// DF-DELETED-USER-EVENTS (N-F2, 2026-12-15) — RE-PIN for the byte guards designsystem E1, native E7 and signinsheet F1,
// and for striperatchet R8b / compslotfk K6b. The three webhook edits were GENERATED from the real diff dd9f835 → ba9a9db (LF)
// and re-applied unchanged on 2026-12-22, when the migration took its final number 0028 (the two hashes follow the files). Reasoning, so the guards stay strict:
//   · Stripe events for a DELETED account get a terminal disposition. That needs ONE new migration (the widened CHECK and
//     finish_deleted_user_event) and its LOCAL-ONLY suite: both NEW files, absent at every guard base, pinned here to
//     their exact bytes (sha256 of the LF text).
//   · The stripe-webhook function gains exactly 3 edits: the finish step and its two call sites. Undo exactly
//     those (each must occur exactly once); the rest must equal the base byte for byte. No other function changes.
import { createHash } from 'node:crypto';
import { checkoutReuseOnly } from './_checkoutreuse_repin.mjs';   // the webhook's earlier, still-pinned edit (its exact supabase-js version)
export const DELETED_NEW_SHA = {
"supabase/migrations/0028_deleted_user_events.sql": "cf922f2fff9018ff372a3ef1651b00139d1421a6d486ae03c3a9b8fe15a8c611",
"supabase/tests/verify_deleted_user_events_local.sql": "8e96c3845196d8918b684f11fca097920fe695b1c5178367fd7ef4f68cef1015"
};
export const WEBHOOK = 'supabase/functions/stripe-webhook/index.ts';
// [text now, text before]; each "now" occurs exactly once.
export const WEBHOOK_EDITS = [
[
"    // N-F2 (2026-12-15): an event for a DELETED account. The grant insert then fails on the missing user (23503) and can\n    // never succeed, so three days of retries are only noise. The DATABASE decides (finish_deleted_user_event: only a user\n    // absent from auth.users) and records the event as finished. It gets STRIPE'S OWN status: only canceled and\n    // incomplete_expired are final; with any other, the subscription can still charge and someone must end it in Stripe\n    // (the owner's weekly query in migration 0028 lists those events). Any other failure, or a user who still exists,\n    // stays a retryable failure exactly as before. No user id is logged.\n    const finishedForDeletedUser = async (err: { code?: string }, providerStatus: string): Promise<boolean> => {\n      if (err.code !== '23503') return false;\n      const { data: fin, error: finErr } = await service.rpc('finish_deleted_user_event', {\n        p_event_id: event.id, p_livemode: event.livemode === true, p_user_id: userId, p_provider_status: providerStatus,\n      });\n      if (finErr) throw new Error(`finish(deleted user): ${finErr.message}`);\n      if (fin !== 'skipped_deleted_user' && fin !== 'deleted_user_action_needed') return false;\n      if (fin === 'deleted_user_action_needed') console.error(`ACTION NEEDED: no DealFit account for this subscription, and Stripe has not ended it; end it in Stripe (event ${event.id})`);\n      else console.log(`disposition: ${fin}`);\n      return true;\n    };\n\n    // 4. Grant + terminal processed state, one transaction. K-5: the applier\n",
"    // 4. Grant + terminal processed state, one transaction. K-5: the applier\n"
],
[
"    if (applyErr) {\n      if (await finishedForDeletedUser(applyErr, mapped.args.p_provider_status)) return new Response('ok (deleted account)', { status: 200 });\n      throw new Error(`apply: ${applyErr.message}`);\n    }\n    if (disp === 'needs_refetch') {\n",
"    if (applyErr) throw new Error(`apply: ${applyErr.message}`);\n    if (disp === 'needs_refetch') {\n"
],
[
"      if (reErr) {\n        if (await finishedForDeletedUser(reErr, remapped.args.p_provider_status)) return new Response('ok (deleted account)', { status: 200 });\n        throw new Error(`apply(refetch): ${reErr.message}`);\n      }\n      // Still ambiguous after the bounded read: fail → 5xx → Stripe's retry\n",
"      if (reErr) throw new Error(`apply(refetch): ${reErr.message}`);\n      // Still ambiguous after the bounded read: fail → 5xx → Stripe's retry\n"
]
];
const sha = (t) => createHash('sha256').update(t, 'utf8').digest('hex');
// The webhook's text with these edits undone; null unless each occurs exactly once.
export function webhookUndo(text) {
  if (text == null) return null;
  for (const [now, was] of WEBHOOK_EDITS) { if (text.split(now).length !== 2) return null; text = text.replace(now, () => was); }
  return text;
}
// Is `path` exactly one of this re-pin's changes? readLF(): the file now (LF); showLF(): the base's text (LF), or null
// when the file is absent at that base.
export function deletedUserOnly(path, readLF, showLF) {
  if (DELETED_NEW_SHA[path]) { let t; try { t = readLF(); } catch { return false; } return showLF() === null && sha(t) === DELETED_NEW_SHA[path]; }
  // 2026-12-22: with this re-pin's three edits undone, the webhook must be the base byte for byte, or the base plus exactly the
  // earlier pinned edit (tests/_checkoutreuse_repin.mjs). Nothing else is admitted.
  if (path === WEBHOOK) { const u = webhookUndo(readLF()); return u !== null && (u === showLF() || checkoutReuseOnly(path, () => u, showLF)); }
  return false;
}
