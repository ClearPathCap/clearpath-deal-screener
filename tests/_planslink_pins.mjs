// The iPhone plans link (owner decision 2026-12-22: every plan is sold in the app through a link to the web checkout) · byte pins
// for the guards that hold the app-platform files to an older base (signinsheet F1; the app branch adds devicebuild).
// Two files changed, neither of them sign-in code:
//   · docs/src/js/payments.js: NATIVE_PAYMENT_CHOICE.ios = "ios-external-link"; APPLE_US_ONLY_DISTRIBUTION; externalPlansUrl(tier);
//     the link adapter names the plan and falls back to a system-browser navigation when the shell has no launcher plugin.
//   · docs/src/js/platform.js: nativeHiddenPurchase(id) (the iPhone app hides only the promo-code box) and openInSystemBrowser(url).
// Behaviour is proven in tests/payments.test.mjs (P1 SHIPPED, P2 SHIPPED iPhone / Android, P2 web). Each file is admitted only
// while byte-identical to its pin (sha256 of the LF text): a changed byte fails the guards until reviewed and re-pinned here.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
export const PLANSLINK_FILES = {
  "docs/src/js/platform.js": "f88940efd5db2c911531d5ed2833c0f656fa7d95e74899adc6efe88d5e9dbf34",
  "docs/src/js/payments.js": "3abe552c41aeab14740de2cc1ef5de1210c921d66dbee5dc4aaca088819e9d3c",
};
export function plansLinkOnly(root, f) {
  if (!Object.hasOwn(PLANSLINK_FILES, f)) return false;
  try { return createHash("sha256").update(readFileSync(join(root, f), "utf8").replace(/\r\n/g, "\n"), "utf8").digest("hex") === PLANSLINK_FILES[f]; }
  catch { return false; }
}
