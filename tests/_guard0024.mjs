// Migration 0024 (shared-deal hidden-address guard, 2026-12-21) · the byte pins every "supabase/ stays as it was" suite uses
// (designsystem E1, native E7, signinsheet F1, compslotfk K4b, crmoptin M5a). The repository may hold exactly these two new
// files, each only while byte-identical to its pin: the migration (it re-creates ONE read-only function, get_shared_deal)
// and its local-only SQL proof. Neither is applied by anything in this repository; the owner applies the migration.
// A changed byte in either file fails every one of those suites until it is reviewed and re-pinned here.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
export const GUARD0024_FILES = {
  'supabase/migrations/0024_shared_deal_hidden_guard.sql': '41720f932ab7c1fd56c0450ffda3ed69e61a73ff7807b0eb59df8243e808cd61',
  'supabase/tests/verify_share_hidden_local.sql': '3b93b570b99b2e5b42745d4a0229491fe5dca3f4fb67011f2261e4485ca922ef',
};
export function guard0024Only(root, f) {
  if (!Object.hasOwn(GUARD0024_FILES, f)) return false;
  try { return createHash('sha256').update(readFileSync(join(root, f), 'utf8').replace(/\r\n/g, '\n'), 'utf8').digest('hex') === GUARD0024_FILES[f]; }
  catch { return false; }
}
