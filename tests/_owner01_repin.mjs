// DF-OWNER-01 · Customer Experience Preview (authored 2026-12-14 on release 3.3.0; brought onto the main line 2026-12-22 as
// migration 0029, SQL unchanged) — RE-PIN for the byte guards designsystem E1, native E7 and signinsheet F1.
// GENERATED (scratch: dealfit-audit/20261222/owner2.mjs); regenerate, never hand-edit, after any change to the files below.
// Reasoning, so the guards stay strict everywhere else:
//   · The preview is a SERVER claim (owner-only, own account only, short-lived) read by current_tier() — that needs ONE new
//     migration and its LOCAL-ONLY suite. Both are NEW files, absent at every guard base, and are pinned here to their
//     exact bytes (sha256 of the LF text): any later edit to them fails the guards until it is re-pinned with its reason.
//     Migrations 0001–0028 stay byte-identical (no exemption here covers them).
//   · "No live billing change": the checkout and portal Edge Functions each gain exactly ONE inserted block that refuses
//     a billing action while the caller is previewing. Undo exactly that block (it must occur exactly once); the rest must
//     equal the guard's base byte for byte, or (checkout only) the base plus exactly the earlier pinned edits of
//     tests/_checkoutreuse_repin.mjs. reconcile, stripe-webhook, crm-relay, delete-account and _shared are not touched by this re-pin.
//   · signinsheet F1 additionally lets ONE new client module exist, docs/src/js/ownerPreview.js, absent at its base (its
//     law is pinned by tests/ownerpreview.test.mjs). auth.js, tiers.js, storage.js and supabaseClient.js stay byte-identical.
import { createHash } from 'node:crypto';
import { checkoutReuseOnly } from './_checkoutreuse_repin.mjs';   // checkout's earlier, still-pinned edits
export const OWNER01_NEW_SHA = {
"supabase/migrations/0029_owner_customer_preview.sql": "0b80df6c96c7ecffb97933c8225efdf1578ca441f24385bea7fe10282c06b024",
"supabase/tests/verify_owner_preview_local.sql": "0758b4474c5f5ef803447d699756b330e5507f8026fd43d914ba037b58213a9b"
};
export const OWNER01_INSERTS = {
"supabase/functions/checkout/index.ts": "\n  // DF-OWNER-01: no billing action from inside an owner's Customer Experience Preview (migration 0029).\n  // Billing truth never reads a preview (effective_tier_for), so this is a courtesy stop, not the boundary:\n  // only an explicit `true` refuses — an RPC error lets the request on to the checkout the caller could\n  // start outside a preview, so this check can never block a customer.\n  const { data: previewing } = await service.rpc('owner_preview_active', { p_user: user.id });\n  if (previewing === true) return json(423, { error: 'preview_active' });\n",
"supabase/functions/portal/index.ts": "  // DF-OWNER-01: no subscription change from inside an owner's Customer Experience Preview (see checkout).\n  const { data: previewing } = await service.rpc('owner_preview_active', { p_user: userData.user.id });\n  if (previewing === true) return json(423, { error: 'preview_active' });\n\n"
};
// Integration point (review R1 L4), generated too. tests/ownerpreview.test.mjs S12 reads both values from here.
export const OWNER01_MIGRATION = "supabase/migrations/0029_owner_customer_preview.sql";
export const OWNER01_MIGRATIONS_IN_TREE = 25;
export const OWNER01_CLIENT_NEW = ['docs/src/js/ownerPreview.js'];
export const OWNER01_FILES = Object.keys(OWNER01_NEW_SHA).concat(Object.keys(OWNER01_INSERTS));
const sha = (t) => createHash('sha256').update(t, 'utf8').digest('hex');
// The current text with this re-pin's insertion removed; null unless it occurs exactly once.
export function owner01Undo(path, text) {
  const ins = OWNER01_INSERTS[path];
  if (!ins || text == null) return text;
  return text.split(ins).length === 2 ? text.replace(ins, () => '') : null;
}
// Is `path` exactly one of this re-pin's changes? readLF(): the file now (LF); showLF(): the guard base's text (LF), or
// null when the file is absent at that base.
export function owner01Only(path, readLF, showLF) {
  if (OWNER01_NEW_SHA[path]) { let t; try { t = readLF(); } catch { return false; } return showLF() === null && sha(t) === OWNER01_NEW_SHA[path]; }
  if (OWNER01_INSERTS[path]) { const u = owner01Undo(path, readLF()); return u !== null && (u === showLF() || checkoutReuseOnly(path, () => u, showLF)); }
  return false;
}
