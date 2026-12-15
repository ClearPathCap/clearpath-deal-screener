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

const page = privacyPage(root), v = label(root), html = rd('docs/privacy.html'), app = rd('docs/index.html');
ok(page.pinned && privacyOnly(root, 'docs/privacy.html') && !privacyOnly(root, 'docs/terms.html'), 'R1 outside its two dates the privacy page is exactly the pinned text');
ok(page.dates.length === 2 && page.dates[0] === page.dates[1] && (page.dates[0] === PLACEHOLDER || !!isoDay(page.dates[0])), `R2 its two dates agree: the placeholder, or one real day (${page.dates.join(' / ')})`);
ok(!(v.version === '3.4.2' && html.includes('PUBLICATION DATE')), 'R3 a commit labelled 3.4.2 never carries the placeholder');
ok(privacyDated(root), `R4 the label and the dates belong together: 3.4.1 with the placeholder, or 3.4.2 dated on its own release day (${v.version}, ${v.released}, ${page.dates[0]})`);
ok(!app.includes('id="signin-notice"') || (/<h3>Your Contact Record at Clear Path Capital<\/h3>/.test(html) && /You can stop marketing email at any time with the unsubscribe link/.test(html)),
  'R5 the sign-in notice is never there without the privacy text that covers it');
ok(!/PUBLICATION DATE|\[[A-Z ]{6,}\]/.test([app, rd('docs/terms.html'), rd('docs/shared.html'), rd('docs/src/js/main.js')].join('\n')), 'R6 no other served page holds a placeholder');

// The same rules on copies, so release day is tested before it comes.
const T = mkdtempSync(join(tmpdir(), 'df-rel342-'));
try {
  mkdirSync(join(T, 'docs')); const raw = html.replace(page.dates[0], PLACEHOLDER).replace(`on ${page.dates[1]}.</p>`, `on ${PLACEHOLDER}.</p>`);
  const state = (version, released, a, b = a, text = raw) => { writeFileSync(join(T, 'docs/privacy.html'), text.replace(PLACEHOLDER, a).replace(PLACEHOLDER, b)); writeFileSync(join(T, 'docs/version.json'), `{ "version": "${version}", "released": "${released}" }\n`); return privacyDated(T); };
  const DAY = 'December 16, 2026';
  ok(state('3.4.1', '2026-12-15', PLACEHOLDER) && state('3.4.2', '2026-12-16', DAY) && state('3.4.3', '2027-01-04', DAY), 'R7 accepted: before release day, on it, and in a later release that leaves the page alone');
  ok(!state('3.4.2', '2026-12-16', PLACEHOLDER), 'R8 refused: 3.4.2 with the placeholder');
  ok(!state('3.4.2', '2026-12-16', DAY, PLACEHOLDER) && !state('3.4.2', '2026-12-16', PLACEHOLDER, DAY) && !state('3.4.2', '2026-12-16', DAY, 'December 17, 2026'), 'R9 refused: only one date filled in, or two different days');
  ok(!state('3.4.1', '2026-12-15', DAY) && !state('3.4.2', '2026-12-15', DAY) && !state('3.4.3', '2026-12-15', DAY), 'R10 refused: dates without the new label, or not the release\'s own day');
  ok(['December 32, 2026', 'February 30, 2027', '2026-12-16', 'Dec 16, 2026', 'december 16, 2026', ''].every(d => !state('3.4.2', '2026-12-16', d)), 'R11 refused: not a real day in the page\'s own form');
  ok(!state('3.4.2', '2026-12-16', DAY, DAY, raw.replace('You can stop marketing email', 'You can stop email')), 'R12 refused: any other word of the page changed');
} finally { rmSync(T, { recursive: true, force: true }); }

if (fails.length) console.log('FAILED:\n  ✗ ' + fails.join('\n  ✗ '));
console.log(`release342: ${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
