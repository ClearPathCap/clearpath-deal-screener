// The byte pin of docs/privacy.html for every suite that keeps the legal pages as they were (designsystem E1, native E7,
// signinsheet F1) or names the page's date (tierlaw K-4B, transport K-4C2). Law: tests/release342.
// History: release 3.4.2 (2026-12-15) pinned the text on Clear Path Capital's contact record, with two open dates.
// RE-PINNED at the account-deletion switch-on (owner, 2026-12-22: "update the text to say what ever it needs too", then "switch
// deletion on when its appropriate"): Section 8 now says what Clear Path Capital removes and keeps after a DealFit deletion (the
// opposite of the 3.4.2 text, which kept the contact), with matching lines in Sections 11 and 13. The page is pinned whole by its
// sha256. ONE place stays open: the Effective Date, which is the day this text was published. The day the contact recording
// started (December 16, 2026) is history now and is part of the pinned text.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const PRIVACY = 'docs/privacy.html', PLACEHOLDER = '[PUBLICATION DATE]';
export const PRIVACY_SHA256 = 'fe64256dbb6896097434ded92c23a02160e48c8ff68eba0fc2b42da076d0ebc3';   // with the placeholder in the Effective Date
export const TEXT_FIRST_DAY = '2026-12-22';   // the first day this text could have been published
const SLOT = /(<p class="legal-effective">Effective Date: )([^<]*)(<\/p>)/g;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const read = (root, f) => readFileSync(join(root, f), 'utf8').replace(/\r\n/g, '\n');

// "December 16, 2026" → "2026-12-16"; anything else, or a day that doesn't exist → null
export function isoDay(s) {
  const m = /^([A-Z][a-z]+) ([1-9]\d?), (20\d\d)$/.exec(s), mo = m ? MONTHS.indexOf(m[1]) + 1 : 0;
  if (!mo) return null;
  const iso = `${m[3]}-${String(mo).padStart(2, '0')}-${m[2].padStart(2, '0')}`, d = new Date(iso + 'T00:00:00Z');
  return !Number.isNaN(+d) && d.toISOString().slice(0, 10) === iso ? iso : null;
}
// The page's Effective Date, and whether everything else is the pinned text.
export function privacyPage(root = ROOT) {
  let t = read(root, PRIVACY); const dates = [];
  t = t.replace(SLOT, (_, a, d, z) => { dates.push(d); return a + PLACEHOLDER + z; });
  return { dates, pinned: dates.length === 1 && createHash('sha256').update(t, 'utf8').digest('hex') === PRIVACY_SHA256 };
}
export const label = (root = ROOT) => JSON.parse(read(root, 'docs/version.json'));
// The pinned text, dated with a real day: not before the text existed and not after the release that carries it.
export function privacyDated(root = ROOT) {
  const { dates: [a], pinned } = privacyPage(root), v = label(root), day = a ? isoDay(a) : null;
  return !!pinned && !!day && day >= TEXT_FIRST_DAY && typeof v.released === 'string' && day <= v.released;
}
// For the byte guards: this file, with exactly the pinned text.
export const privacyOnly = (root, f) => f === PRIVACY && privacyPage(root).pinned;
