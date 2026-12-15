// ─── R-32 / DF-OWNER-04 · the DealFit → CPC CRM account-event files the byte guards admit (2026-12-14) ──────────────────────
// RE-PIN (same-commit law). designsystem E1, native E7 and signinsheet F1 forbid any change under supabase/. R-32 ports the
// N1125 rev 6 relay and its migration onto the 3.3.0 base (42c1f07), LOCAL ONLY — nothing applied, deployed or scheduled:
//   · supabase/functions/_shared/crm_event.mjs   the deletion event, the deletion retry rule, the relay heartbeat;
//   · supabase/functions/crm-relay/index.ts      sends the heartbeat after each enabled drain;
//   · supabase/migrations/0022_account_deleted_events.sql   the deletion trigger, deletion-first claim, the health view / function.
// They run only server-side and only after the owner's activation GO; no docs/ file, engine, sign-in, tier, storage or legal page
// changes. Each is admitted ONLY while byte-identical (LF) to the sha256 below — the bytes of the reviewed DealFit 9f339b0 (N1125
// rev 6, review D7 PASS WITH FINDINGS, all corrected), unchanged by this port. Any other change to them fails the guards until it is
// re-pinned here with its reasoning. tests/crmrelay.test.mjs pins their behaviour.
//
// RE-PINNED for df-integration-340 (3.4.0, layer 5): the migration is renumbered 0017 → 0022 (0017–0021 are the billing, N-F2,
// customer-preview and analytics migrations). Its own number is the only thing that changed: in crm_event.mjs's comments, and in the
// migration's header and DEALFIT_00xx error text. No SQL statement and no relay code differs; crm-relay/index.ts is untouched.
//
// RE-PINNED on release 3.4.2 (2026-12-15): comments in crm_event.mjs and 0022 now say what the privacy policy says (CPC records the deletion and
// keeps its contact record). No statement or line of code in them differs. crm-relay/index.ts names one exact supabase-js version, 2.117.2, and
// nothing else in it changed.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const R32_FILES = Object.freeze({
  'supabase/functions/_shared/crm_event.mjs': '2ed70f48a7fa9fb203b79fc51d6200e35833bcb78a72449fecb64f0f4991be1c',
  'supabase/functions/crm-relay/index.ts': '73192aea8f34176f4a85260df856295244778217796b405ecf938638a9a08314',
  'supabase/migrations/0022_account_deleted_events.sql': '85de0afa670b3da83a03e1905376b2019ac5e766e7809c9660b13e62b1e85d1d',
});

/** True when `f` (repo-relative, forward slashes) is an R-32 file whose current bytes (LF) are exactly the pinned ones. */
export function r32Only(root, f) {
  const want = Object.prototype.hasOwnProperty.call(R32_FILES, f) ? R32_FILES[f] : null;
  if (!want || !existsSync(join(root, f))) return false;
  const lf = readFileSync(join(root, f), 'utf8').replace(/\r\n/g, '\n');
  return createHash('sha256').update(lf, 'utf8').digest('hex') === want;
}
