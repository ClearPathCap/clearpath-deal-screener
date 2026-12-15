// Release 3.4.2 (2026-12-15) · RE-PIN of docs/privacy.html for every suite that keeps the legal pages as they were (designsystem E1,
// native E7, signinsheet F1) or names the page's date (tierlaw K-4B, transport K-4C2). Law: tests/release342.
// The page may differ from the one live since November 23, 2026 only by the new text on Clear Path Capital's contact record and email,
// pinned whole by its sha256. Its two dates are the only open places: the publication day, filled in by the release-day commit.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const PRIVACY = 'docs/privacy.html', PLACEHOLDER = '[PUBLICATION DATE]';
export const PRIVACY_SHA256 = 'df64f1ed330edcfd74de70c9d44e58f71f7e0984e04dfcf87193d01317168122';   // with the placeholder in both places
const SLOTS = [/(<p class="legal-effective">Effective Date: )([^<]*)(<\/p>)/g, /(after this recording starts, on )([^.<]*)(\.<\/p>)/g];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const read = (root, f) => readFileSync(join(root, f), 'utf8').replace(/\r\n/g, '\n');

// "December 16, 2026" → "2026-12-16"; anything else, or a day that doesn't exist → null
export function isoDay(s) {
  const m = /^([A-Z][a-z]+) ([1-9]\d?), (20\d\d)$/.exec(s), mo = m ? MONTHS.indexOf(m[1]) + 1 : 0;
  if (!mo) return null;
  const iso = `${m[3]}-${String(mo).padStart(2, '0')}-${m[2].padStart(2, '0')}`, d = new Date(iso + 'T00:00:00Z');
  return !Number.isNaN(+d) && d.toISOString().slice(0, 10) === iso ? iso : null;
}
// The page's two dates, and whether everything else is the pinned text.
export function privacyPage(root = ROOT) {
  let t = read(root, PRIVACY); const dates = [];
  for (const re of SLOTS) t = t.replace(re, (_, a, d, z) => { dates.push(d); return a + PLACEHOLDER + z; });
  return { dates, pinned: dates.length === 2 && createHash('sha256').update(t, 'utf8').digest('hex') === PRIVACY_SHA256 };
}
export const label = (root = ROOT) => JSON.parse(read(root, 'docs/version.json'));
// Both dates agree. Before release day: the placeholder, and only under the label 3.4.1. From 3.4.2 on: a real day, 3.4.2's own.
export function privacyDated(root = ROOT) {
  const { dates: [a, b], pinned } = privacyPage(root), v = label(root), day = a && isoDay(a);
  if (!pinned || a !== b) return false;
  if (a === PLACEHOLDER) return v.version === '3.4.1';
  return !!day && v.version !== '3.4.1' && (v.version === '3.4.2' ? day === v.released : day <= v.released);
}
// For the byte guards: this file, with exactly the pinned text.
export const privacyOnly = (root, f) => f === PRIVACY && privacyPage(root).pinned;
