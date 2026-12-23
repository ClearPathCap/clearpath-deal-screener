// Release 3.4.2 · the sign-in notice and the privacy text that covers it go out together, dated on the day they do.
// Run: node tests/release342.test.mjs
// Until release day both dates in docs/privacy.html hold [PUBLICATION DATE] and docs/version.json says 3.4.1. The release-day commit
// changes exactly three lines: the two dates and the version label. This suite refuses every half-done state, above all the
// placeholder under the label 3.4.2.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isoDay, label, PLACEHOLDER, privacyDated, privacyOnly, privacyPage } from './_privacy342.mjs';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rd = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0; const fails = []; const ok = (c, m) => { if (c) pass++; else fails.push(m); };

// RE-WRITTEN at the account-deletion switch-on (2026-12-22): the page now has ONE open place, its Effective Date; the reasons are in
// tests/_privacy342.mjs. The rules below replace the 3.4.1 / 3.4.2 placeholder rules, which had served their release.
const page = privacyPage(root), v = label(root), html = rd('docs/privacy.html'), app = rd('docs/index.html');
ok(page.pinned && privacyOnly(root, 'docs/privacy.html') && !privacyOnly(root, 'docs/terms.html'), 'R1 outside its Effective Date the privacy page is exactly the pinned text');
ok(page.dates.length === 1 && !!isoDay(page.dates[0]) && /after this recording starts, on December 16, 2026\.<\/p>/.test(html), `R2 its Effective Date is one real day, and the day contact recording started stays December 16, 2026 (${page.dates.join(' / ')})`);
ok(!html.includes('PUBLICATION DATE'), 'R3 the served page never carries the placeholder');
ok(privacyDated(root), `R4 the date belongs to this text and this release: not before the text existed, not after the release day (${v.version}, ${v.released}, ${page.dates[0]})`);
ok(!app.includes('id="signin-notice"') || (/<h3>Your Contact Record at Clear Path Capital<\/h3>/.test(html) && /You can stop marketing email at any time with the unsubscribe link/.test(html)),
  'R5 the sign-in notice is never there without the privacy text that covers it');
ok(!/PUBLICATION DATE|\[[A-Z ]{6,}\]/.test([app, rd('docs/terms.html'), rd('docs/shared.html'), rd('docs/src/js/main.js')].join('\n')), 'R6 no other served page holds a placeholder');
// Review round 9, L5: on the release that first carries this text, BOTH legal pages are dated the release day itself; moving only
// version.json to another day turns this red.
{ const termsDay = (rd('docs/terms.html').match(/<p class="legal-effective">Effective Date: ([^<]+)<\/p>/) || [])[1] || '';
  ok(v.version !== '3.5.10' || (isoDay(page.dates[0]) === v.released && isoDay(termsDay) === v.released), `R4b release 3.5.10 dates the Privacy Policy and the Terms on its own release day (${v.released}; privacy ${page.dates[0]}; terms ${termsDay})`); }
// The deletion text and the switch travel together: the page says what is removed and kept, and the app offers the deletion.
ok(/<strong>If you delete your DealFit account, Clear Path Capital removes the contact details it holds only because of your DealFit registration\.<\/strong>/.test(html)
   && !/Clear Path Capital keeps this contact record, including your email address/.test(html) && /^export const ACCOUNT_DELETION_ENABLED = true;/m.test(rd('docs/src/js/accountDeletion.js')),
  'R6b the page says a deletion removes the DealFit contact details (never again that the contact is kept), and the app\'s deletion switch is on with it');

// The same rules on copies.
const T = mkdtempSync(join(tmpdir(), 'df-rel342-'));
try {
  mkdirSync(join(T, 'docs')); const raw = html.replace(`Effective Date: ${page.dates[0]}</p>`, `Effective Date: ${PLACEHOLDER}</p>`);
  const state = (version, released, a, text = raw) => { writeFileSync(join(T, 'docs/privacy.html'), text.replace(PLACEHOLDER, a)); writeFileSync(join(T, 'docs/version.json'), `{ "version": "${version}", "released": "${released}" }\n`); return privacyDated(T); };
  ok(state('3.5.10', '2026-12-22', 'December 22, 2026') && state('3.5.10', '2026-12-23', 'December 23, 2026') && state('3.6.0', '2027-01-04', 'December 23, 2026'), 'R7 accepted: dated on its release day, and in a later release that leaves the page alone');
  ok(!state('3.5.10', '2026-12-23', PLACEHOLDER), 'R8 refused: the placeholder');
  ok(!state('3.5.10', '2026-12-22', 'December 23, 2026') && !state('3.5.10', '2026-12-23', 'December 24, 2026'), 'R9 refused: a date after the release day');
  ok(!state('3.5.10', '2026-12-22', 'December 16, 2026') && !state('3.5.10', '2026-12-22', 'December 21, 2026'), 'R10 refused: a date from before this text existed (the old text\'s date must not survive the new text)');
  ok(['December 32, 2026', 'February 30, 2027', '2026-12-22', 'Dec 22, 2026', 'december 22, 2026', ''].every(d => !state('3.5.10', '2026-12-22', d)), 'R11 refused: not a real day in the page\'s own form');
  ok(!state('3.5.10', '2026-12-22', 'December 22, 2026', raw.replace('You can stop marketing email', 'You can stop email')) && !state('3.5.10', '2026-12-22', 'December 22, 2026', raw.replace('on December 16, 2026.</p>', 'on December 17, 2026.</p>')),
    'R12 refused: any other word of the page changed, the recording start day included');
} finally { rmSync(T, { recursive: true, force: true }); }

if (fails.length) console.log('FAILED:\n  ✗ ' + fails.join('\n  ✗ '));
console.log(`release342: ${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
