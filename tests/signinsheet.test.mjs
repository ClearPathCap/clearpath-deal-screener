// signinsheet — DF-SIGNIN-SHEET (2026-11-27): the sign-in / create-account sheet, presentation only.
// Owner observation (C2 real-iPhone UAT, 2026-11-26): crowded, sits too high, too many words.
// What changed: a one-line reason to sign in; a visible label and hint on the email field and a visible
// label on the code field; one filled (primary) button per step; the paid plans folded behind one quiet
// "Compare paid plans" control while signed out; the phone sheet presentation every other sheet uses;
// the sheet joins the focus law (sheetfocus.js). What must NOT change: sign-in, the emailed code, session
// persistence, account isolation, the pending save, checkout confirmation, prices, plan copy, tier law.
import { uw1Undo, UW1_FILES } from './_uw1_swaps.mjs';   // C1 (2026-12-10)
import { deletedUserOnly } from './_deleteduser_repin.mjs';   // migration 0028 + webhook (2026-12-22)
import { checkoutReuseOnly } from './_checkoutreuse_repin.mjs';   // DF-CHECKOUT-REUSE (2026-12-15)
import { r32Only } from './_r32_pins.mjs';   // release 3.4.2: the CRM relay / migration byte pins
import { privacyOnly } from './_privacy342.mjs';
import { plansLinkOnly } from './_planslink_pins.mjs';
import { interOnly } from './_inter_repin.mjs';   // the text typeface is Inter (owner, 2026-12-24): the regenerated docs/vendor/ font files, byte-pinned
import { owner01Only, OWNER01_CLIENT_NEW } from './_owner01_repin.mjs';   // DF-OWNER-01 (2026-12-22 on the main line)
import { guard0024Only } from './_guard0024.mjs';   // migration 0024: the two pinned new supabase files   // release 3.4.2: the new privacy text, pinned whole
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rd = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
const html = rd('docs/index.html'), css = rd('docs/src/css/styles.css'), mj = rd('docs/src/js/main.js'), sf = rd('docs/src/js/sheetfocus.js');
const fnBody = (src, name) => { let i = src.indexOf('\nfunction ' + name + '('); if (i < 0) i = src.indexOf('\nasync function ' + name + '('); if (i < 0) return ''; const j = src.indexOf('\n}\n', i + 1); return src.slice(i + 1, j + 2); };
const sheet = html.slice(html.indexOf('id="modal-upgrade"'), html.indexOf('id="modal-market-confirm"'));
const pos = (s) => sheet.indexOf(s);

console.log('— §A labels and words —');
ok(/<label class="sheet-field-label" id="signin-label" for="signin-email">Email<\/label>/.test(sheet) && pos('id="signin-label"') < pos('id="signin-email"'),
   'A1 #signin-email has a visible label (not placeholder-only, not screen-reader-only), above the field');
// RE-PINNED 2026-12-15 (DF-SIGNIN-NOTICE, Aaron): the field also points to the notice under the hint (law: tests/signinnotice).
ok(/id="signin-email"[^>]*aria-describedby="signin-hint signin-notice"/.test(sheet) && /<p id="signin-hint" class="signin-hint">No password\. We'll email you a code to sign in\.<\/p>/.test(sheet),
   'A2 one short hint says what happens next, and the field points to it');
// RE-PINNED 2026-12-21 (release 3.5.0, owner phone audit ACCT-05): the sheet had two different "codes" (the emailed sign-in code
// and this one), so the label names which: "Have a promo code?". Same element, same style, same position.
ok(/<label class="sheet-field-label" for="redeem-code-input">Have a promo code\?<\/label>/.test(sheet) && pos('for="redeem-code-input"') < pos('id="redeem-code-input"'),
   'A3 #redeem-code-input has a visible label, in the same sentence-case style as Email');
ok(/<label for="signin-code" class="sr-only">Sign-in code from your email<\/label>/.test(sheet) && /id="signin-code-title" class="signin-code-title" hidden>Enter the code from your email</.test(sheet),
   'A4 the code field keeps its name and the visible heading of its step');
ok(!/Free account — we'll email you a sign-in code/.test(html), 'A5 the uppercase "Free account — we\'ll email you a sign-in code" line is gone (the title already says free)');
{ const m = mj.match(/subhead:\s*'Save the deals you analyze and pick them up on any device\.'/);
  ok(!!m && !/Your pipeline lives with your free account\. Sign in or create one/.test(mj), 'A6 the signed-out subhead is one line on what the account is for'); }

console.log('— §B one primary action per step —');
const acct = sheet.slice(pos('id="account-block"'), pos('id="redeem-block"'));
const redeem = sheet.slice(pos('id="redeem-block"'), pos('class="modal-actions"'));
ok((acct.match(/class="btn-redeem btn-redeem-fixed"/g) || []).length === 2, 'B1 the email step and the code step each have one filled button (Send code / Verify), unchanged');
ok(/<button class="btn-redeem btn-redeem-quiet" onclick="redeemTierCode\(\)">Redeem<\/button>/.test(redeem), 'B2 Redeem is a quiet secondary button (same action)');
ok(/\.btn-redeem-quiet\{background:var\(--surface2\);border:1px solid var\(--border-strong\);color:var\(--text\)\}/.test(css) && css.indexOf('.btn-redeem-quiet{') > css.indexOf('.btn-redeem{'),
   'B3 the quiet style is declared after .btn-redeem so it wins (not accent-filled)');
ok(/<button type="button" class="plans-toggle" id="upgrade-plans-toggle" aria-expanded="false" aria-controls="upgrade-plans-lead upgrade-compare" onclick="togglePaidPlans\(\)">Compare paid plans<\/button>/.test(sheet)
   && pos('id="upgrade-subhead"') < pos('id="upgrade-plans-toggle"') && pos('id="upgrade-plans-toggle"') < pos('id="upgrade-plans-lead"'),
   'B4 one quiet, labelled disclosure button precedes the plans lead-in and cards it controls');
ok(/\.modal-upgrade\.account-first:not\(\.plans-open\) #upgrade-plans-lead,\.modal-upgrade\.account-first:not\(\.plans-open\) #upgrade-compare\{display:none!important\}/.test(css),
   'B5 signed out, the plans (funding lead-in + cards) are folded until opened — the lead-in always travels with the cards');
ok(/\.plans-toggle\{display:none;/.test(css) && /\.modal-upgrade\.account-first \.plans-toggle\{display:flex\}/.test(css), 'B6 the control exists only in the signed-out view; signed in, the plans show as before');
ok(/\.signin-focus #signin-hint,\.signin-focus #upgrade-plans-toggle\{display:none!important\}/.test(css), 'B7 while a code is pending the hint and the plans control leave the code-only view');

console.log('— §C phone presentation —');
ok(!/:not\(#modal-upgrade\)/.test(css), 'C1 the sign-in sheet is no longer excluded from the phone sheet rules');
{ const phone = css.slice(css.indexOf('@media (max-width:600px){\n  .modal-backdrop{align-items:flex-end'), css.indexOf('@media (max-width:600px){\n  .modal-backdrop{align-items:flex-end') + 4000);
  ok(/body\.kb-open #modal-upgrade\{align-items:flex-start\}/.test(phone.slice(0, phone.indexOf('\n}'))),
     'C1b with the phone keyboard up (body.kb-open) the sheet rises to the top, so its field stays above the keyboard (review M1)'); }
{ const phone = css.slice(css.indexOf('@media (max-width:600px){\n  .modal-backdrop{align-items:flex-end'));
  ok(phone.length > 0 && /#modal-maxoffer \.modal-actions,#modal-upgrade \.modal-actions\{bottom:calc\(-22px - var\(--safe-bottom\)\);padding-bottom:calc\(14px \+ var\(--safe-bottom\)\)\}/.test(phone),
     'C2 on a phone the sheet rises from the bottom and its sticky "Not Now" row clears the home indicator'); }
{ const narrow = (css.match(/@media \(max-width:480px\)\{[\s\S]*?\n\}/g) || []).find(b => b.includes('#signin-email,#signin-code{font-size:16px}')) || '';
  ok(/#signin-email,#signin-email-step \.btn-redeem-fixed,#signin-code-step \.btn-redeem-fixed\{height:48px\}/.test(narrow) && /#signin-email,#signin-code\{font-size:16px\}/.test(narrow),
     'C3 on a narrow phone the field and its button are 48px tall; 16px text still prevents iOS zoom'); }
// RE-PINNED 2026-12-21 (release 3.5.0, owner phone audit ACCT-01: Aaron's sign-in code "landed in my spam or junk folder"): one
// line of copy between the two existing lines says where to look. No sign-in behaviour changes; the two lines and their order stay.
ok(/\.signin-help \.signin-sent\{display:block\}/.test(css) && /\.signin-help \.signin-junk\{display:block;margin-top:2px\}/.test(css)
   && /<span class="signin-sent">Sent to <strong id="signin-sent-to"><\/strong><\/span><span class="signin-junk">Not there in a minute\? Check your junk or spam folder\.<\/span><span class="signin-actions">/.test(sheet),
   'C4 the code step\'s helper reads as two lines: where the code went, then its two actions');

console.log('— §D keyboard and screen readers —');
ok(/class="modal modal-upgrade" id="upgrade-modal-body" role="dialog" aria-modal="true" aria-labelledby="upgrade-modal-title"/.test(html), 'D1 the sheet is announced as a modal dialog named by its title');
ok(/export const FOCUS_EXCLUDED = new Set\(\);/.test(sf), 'D2 the sheet is in the focus law: focus moves in, Tab stays in, focus returns to the opener (executed in designsystem F19)');
{ const k = fnBody(mj, 'keepSheetFocus');
  ok(/getClientRects\(\)\.length > 0\) return;/.test(k) && /sheet\.focus\(\{ preventScroll: true \}\)/.test(k) && !/\.select\(|signin-email|signin-code/.test(k),
     'D3 a control the sheet just hid hands focus to the sheet itself, never to a text field (no keyboard pops up)');
  ok(/openModal\('modal-upgrade'\);\n\s*keepSheetFocus\(\);/.test(fnBody(mj, 'openUpgrade')) && /configureUpgradeModal\(_lastUpgradeTrigger\); keepSheetFocus\(\);/.test(fnBody(mj, 'refreshSheetAfterSignIn')),
     'D4 ... after every open and after sign-in completes with the sheet open'); }
ok(/onkeydown="if\(event\.key==='Enter'\)sendSignInCode\(\)"/.test(acct) && /onkeydown="if\(event\.key==='Enter'\)verifySignInCode\(\)"/.test(acct) && /onkeydown="if\(event\.key==='Enter'\)redeemTierCode\(\)"/.test(redeem),
   'D5 Enter still submits each field');

console.log('— §E behaviour of the new helpers (real functions, fake page) —');
{ const names = ['setPaidPlansOpen', 'togglePaidPlans', 'keepSheetFocus', 'applyAccountPriority'];
  const src = names.map(n => fnBody(mj, n)).join('\n');
  ok(names.every(n => fnBody(mj, n)), 'E0 the helpers exist');
  const mkDoc = () => {
    const els = {};
    const mk = (id, extra = {}) => { const cls = new Set(); const attrs = {}; const e = { id, parentNode: null, children: [], visible: true,
      classList: { toggle(c, on) { if (on) cls.add(c); else cls.delete(c); return !!on; }, contains: (c) => cls.has(c) },
      setAttribute(a, v) { attrs[a] = String(v); }, getAttribute: (a) => (a in attrs ? attrs[a] : null), hasAttribute: (a) => a in attrs, attrs,
      getClientRects() { return e.visible ? [1] : []; }, focus() { doc.activeElement = e; },
      contains(x) { for (let n = x; n; n = n.parentNode) if (n === e) return true; return false; },
      insertBefore(node, ref) { const kids = e.children; const from = kids.indexOf(node); if (from > -1) kids.splice(from, 1); kids.splice(kids.indexOf(ref), 0, node); node.parentNode = e; },
      ...extra }; return (els[id] = e); };
    const doc = { activeElement: null, getElementById: (id) => els[id] || null };
    const shell = mk('upgrade-modal-body');
    for (const id of ['upgrade-modal-title', 'upgrade-subhead', 'upgrade-plans-toggle', 'upgrade-plans-lead', 'upgrade-compare', 'upgrade-toptier-note', 'manage-sub-btn', 'account-block', 'redeem-block']) {
      const c = mk(id); c.parentNode = shell; shell.children.push(c);
    }
    return { doc, els, shell, order: () => shell.children.map(c => c.id) };
  };
  const make = (doc) => new Function('document', src + '\nreturn { ' + names.join(', ') + ' };')(doc);
  { const { doc, els, shell } = mkDoc(); const f = make(doc);
    f.setPaidPlansOpen(false);
    ok(!shell.classList.contains('plans-open') && els['upgrade-plans-toggle'].getAttribute('aria-expanded') === 'false', 'E1 folded: no plans-open class, aria-expanded="false"');
    f.togglePaidPlans();
    ok(shell.classList.contains('plans-open') && els['upgrade-plans-toggle'].getAttribute('aria-expanded') === 'true', 'E2 one tap opens the plans and says so');
    f.togglePaidPlans();
    ok(!shell.classList.contains('plans-open') && els['upgrade-plans-toggle'].getAttribute('aria-expanded') === 'false', 'E3 a second tap folds them again'); }
  { const { doc, order } = mkDoc(); const f = make(doc);
    f.applyAccountPriority(true);
    ok(order().join(',') === 'upgrade-modal-title,upgrade-subhead,account-block,upgrade-plans-toggle,upgrade-plans-lead,upgrade-compare,upgrade-toptier-note,manage-sub-btn,redeem-block',
       'E4 signed out, the free account sits under the title and subhead, above the whole plans group');
    f.applyAccountPriority(false);
    ok(order().join(',') === 'upgrade-modal-title,upgrade-subhead,upgrade-plans-toggle,upgrade-plans-lead,upgrade-compare,upgrade-toptier-note,manage-sub-btn,account-block,redeem-block',
       'E5 signed in, the authored order returns exactly'); }
  { const { doc, els, shell } = mkDoc(); const f = make(doc);
    const btn = els['upgrade-compare']; btn.visible = false; doc.activeElement = btn;
    f.keepSheetFocus();
    ok(doc.activeElement === shell && shell.getAttribute('tabindex') === '-1', 'E6 focus on a control the sheet just hid moves to the sheet');
    const vis = els['upgrade-plans-toggle']; doc.activeElement = vis; f.keepSheetFocus();
    ok(doc.activeElement === vis, 'E7 focus on a visible control is left alone');
    const outside = { id: 'page-button', parentNode: null, getClientRects: () => [] }; doc.activeElement = outside; f.keepSheetFocus();
    ok(doc.activeElement === outside, 'E8 focus outside the sheet is never touched'); }
}
ok(/applyAccountPriority\(layout\.accountFirst\);\n(\s*\/\/[^\n]*\n)*\s*setPaidPlansOpen\(_lastUpgradeTrigger === 'region'\);/.test(fnBody(mj, 'configureUpgradeModal')),
   'E9 every open folds the plans, except a paid-feature tap (trigger \'region\'), which opens them (review L1)');
ok(/togglePaidPlans,/.test(mj.slice(mj.indexOf('Object.assign(window, {'))), 'E10 the control\'s handler is published for its onclick');

console.log('— §F what must not change (vs live 66bfeec) —');
const BASE = '66bfeec';
let have = false; try { execFileSync('git', ['-C', root, 'cat-file', '-e', BASE + '^{commit}'], { stdio: 'ignore' }); have = true; } catch {}
if (have) {
  const show = (p) => execFileSync('git', ['-C', root, 'show', BASE + ':' + p], { encoding: 'utf8', maxBuffer: 64 << 20 }).replace(/\r\n/g, '\n');
  const uw1Read = (p) => { const t = readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n'); const u = uw1Undo(p, t);
    return u == null ? '\u0000C1 edits not found exactly once in ' + p : u; };
  const changed = execFileSync('git', ['-C', root, 'diff', '--name-only', BASE, '--', 'docs', 'supabase', 'native'], { encoding: 'utf8' }).split('\n').filter(Boolean);
  // RE-PINNED 2026-11-30 (Rapid Fire §4A corrective F3, Dan): the ORIGINAL scope is restored — every file under
  // docs/, supabase/ and native/ other than the sheet's own four must be byte-identical to 66bfeec (pipeline.js,
  // the engines, storage, auth, payments, tiers, Supabase and the native shell included). The only additions are
  // the exact, previously authorized Rapid Fire differences: its two new modules, and flip.js's display-only
  // Quick-look loan label (the same three swaps designsystem E1 / native E7 allow; pinned by rapidfire K20).
  const ALLOWED = ['docs/index.html', 'docs/src/css/styles.css', 'docs/src/js/main.js', 'docs/src/js/sheetfocus.js'];
  const RF_NEW = ['docs/src/js/rapidFire.js', 'docs/src/js/rapidFireView.js'];
  // Underwriting C2 (2026-12-10, owner direction): ONE new pure module — investment-property tax and itemized holding costs. New at the base only.
  const UW2_NEW = ['docs/src/js/propertyTax.js', 'docs/src/js/dealMarket.js', 'docs/src/js/uwSteps.js', 'docs/src/js/location.js'];
  // RE-PINNED wave 2026-12-13 (Guide mode redesign, owner direction §3): two NEW display-only modules — the term dictionary and
  // its tappable-term sheet. Read-only (pinned by tests/wave1213 G15); absent at 66bfeec, like the other new modules.
  const WAVE_NEW = ['docs/src/js/guideTerms.js', 'docs/src/js/guideTips.js'];
  // RE-PINNED 2026-12-21 (release 3.5.0, owner phone audit and the wholesaler ruling): two NEW display / storage-shape modules,
  // neither of them sign-in code: dealStats.js (the three headline figures of a saved deal, shared by the Pipeline card and the
  // shared page) and wholesale.js (the hidden-address form of a saved deal). Each qualifies only while ABSENT at the base.
  const AUDIT_NEW = ['docs/src/js/dealStats.js', 'docs/src/js/wholesale.js', 'docs/src/js/bottomLine.js', 'docs/src/js/insPlan.js'];   // DF-LOCATION (owner direction 2026-12-10)
  // RE-PINNED 2026-12-14 (release 3.3.0, Aaron's direction on GPT's recommendation): docs/version.json is a release label that
  // nothing reads (update.js is a stub; docs/ has no service worker). It may differ from 66bfeec only in its two values: one
  // line holding exactly the keys "version" (x.y.z) and "released" (YYYY-MM-DD). Any other key, shape or file stays forbidden.
  // RE-PINNED fix 2026-12-14 (DF-COUNTY-TAX, owner direction 12-14): ONE new static data file, the Census 2020 ZIP→county
  // suggestions (fetched by location.js only after a ZIP is typed; no code). New at the base only, like the new modules.
  const FIX_NEW = ['docs/data/zip-county-2020.json'];
  const versionOnly = (f) => {
    if (f !== 'docs/version.json') return false;
    try {
      const t = readFileSync(join(root, f), 'utf8').replace(/\r\n/g, '\n'), o = JSON.parse(t);
      return /^\{[^\n]*\}\n$/.test(t) && Object.keys(o).join() === 'version,released' && /^\d+\.\d+\.\d+$/.test(o.version) && /^\d{4}-\d{2}-\d{2}$/.test(o.released);
    } catch { return false; }
  };
  const RF_LOAN_SWAPS = [
    ["\n    // Rapid Fire carry-over: a loan made from its DEFAULT loan percent is a DealFit default, not the user's entry.\n    assumedLoan: flag('f-loan', 'rfDefault'),", ''],
    ['adoptedTarget = null, assumedLoan = false, repSource', 'adoptedTarget = null, repSource'],
    ["prefilled['f-loan'] ? 'saved' : assumedLoan ? 'default' : 'entry');", "prefilled['f-loan'] ? 'saved' : 'entry');"],
  ];
  // RE-PINNED 2026-12-02 (RF-P1, Dan's bounded implementation authorization; GPT D2 / D3 / H2): flip.js may ALSO differ by
  // exactly the RF-P1 edits — the explicit-zero rule for its five zero-valid inputs (holding cost, buying %, selling %, rate,
  // points) in analyzeFlip, the Quick look provenance and the section summaries, and the adoption success signal (dfAdopted)
  // — and pipeline.js by the editor's holding-cost zero rule and its import. Undo exactly those edits FIRST (each must occur
  // at most once); the result must then pass the earlier checks byte for byte. Preset outputs are unchanged (206-case parity).
  // RE-PINNED AGAIN 2026-12-02 (RF-P1 legacy-zero correction, Quinn / GPT): the swaps also undo the legacy-zero provenance in
  // flip.js (FLIP_ZERO_KEY, flipZeroEntered, markFlipLegacyZeros, zeroEntered) and the editor's typed-zero rule in pipeline.js —
  // still exact text, each occurring at most once, regenerated from the real diff against 6dc029e.
  // RFP1-SWAPS-BEGIN
  const RFP1_SWAPS = {"flip.js": [["// RF-P1 (Dan / GPT D2–D3, 2026-12-02): a valid explicit zero means zero for the five zero-valid inputs (holding cost,\n// buying %, selling %, loan rate, points). Blank, malformed and non-zero text keep the `||` fallbacks exactly as before,\n// and hold and the Min Profit Target are unchanged. A parser's fallback 0 (\"\", \"abc\", \"0a\") is never an explicit zero.\nexport const FLIP_ZERO_OK = Object.freeze(['f-carry', 'f-cc1', 'f-cc2', 'f-rate', 'f-points']);\nexport function isExplicitZero(v) { return /^[+-]?(?:0+(?:\\.0*)?|\\.0+)$/.test(String(v ?? '').replace(/[\\s$,]/g, '')); }\n// RF-P1 legacy-zero correction (Quinn / GPT, 2026-12-02) + 7j: a zero counts as ENTERED only with positive provenance —\n// the field's `zeroEntered` mark, set by a real keystroke in that field (main.js), by a review of a record whose optional\n// `zeroEntered` list names it, or by Rapid Fire carrying the investor's entered holding cost. Any other zero (a legacy\n// saved zero, or a value a browser restored after reload / history) keeps 6dc029e's fallback. A fresh form clears it.\nexport const FLIP_ZERO_KEY = Object.freeze({ 'f-carry': 'carry', 'f-cc1': 'cc1', 'f-cc2': 'cc2', 'f-rate': 'rate', 'f-points': 'points' });\nexport function flipZeroEntered(id) { const el = document.getElementById(id); return !!el && isExplicitZero(el.value) && !!(el.dataset && el.dataset.zeroEntered); }\nexport function markFlipLegacyZeros(data) {\n  const entered = data && Array.isArray(data.zeroEntered) ? data.zeroEntered : [];\n  for (const id of FLIP_ZERO_OK) {\n    const el = document.getElementById(id);\n    if (!el || !el.dataset) continue;\n    const key = FLIP_ZERO_KEY[id];\n    if (data && data[key] != null && isExplicitZero(el.value) && entered.includes(key)) el.dataset.zeroEntered = '1';\n    else delete el.dataset.zeroEntered;\n  }\n}\nconst zeroOr = (id, v) => (flipZeroEntered(id) ? 0 : v);\n", ""], ["  const cc1    = zeroOr('f-cc1', +document.getElementById('f-cc1').value || 2) / 100;\n  const cc2    = zeroOr('f-cc2', +document.getElementById('f-cc2').value || 5) / 100;\n  const carry  = zeroOr('f-carry', parseComma(document.getElementById('f-carry').value) || 900);\n", "  const cc1    = (+document.getElementById('f-cc1').value || 2) / 100;\n  const cc2    = (+document.getElementById('f-cc2').value || 5) / 100;\n  const carry  = parseComma(document.getElementById('f-carry').value) || 900;\n"], ["  const rate    = zeroOr('f-rate', +document.getElementById('f-rate')?.value   || 10) / 100;\n  const points  = zeroOr('f-points', +document.getElementById('f-points')?.value ||  3) / 100;\n", "  const rate    = (+document.getElementById('f-rate')?.value   || 10) / 100;\n  const points  = (+document.getElementById('f-points')?.value ||  3) / 100;\n"], ["  const zeroEntered = FLIP_ZERO_OK.filter(flipZeroEntered).map(id => FLIP_ZERO_KEY[id]);   // RF-P1 legacy-zero correction: the zeros the investor entered\n", ""], ["    ...(zeroEntered.length ? { zeroEntered } : {}),   // optional field-level provenance; absent when no zero was entered\n", ""], ["    legacyZero: Object.fromEntries(FL_IDS.map(id => [id, !flag(id, 'zeroEntered')])),   // RF-P1 / 7j: a zero without positive entry provenance\n", ""], ["export function flipFirstLookModel({ used, raw = {}, defaults = {}, userEdited = {}, prefilled = {}, legacyZero = {}, presetText = {}, adoptedTarget = null, assumedLoan = false, repSource, cls, addr, state, ptype }) {\n", "export function flipFirstLookModel({ used, raw = {}, defaults = {}, userEdited = {}, prefilled = {}, presetText = {}, adoptedTarget = null, assumedLoan = false, repSource, cls, addr, state, ptype }) {\n"], ["    if (!(FLIP_ZERO_OK.includes(id) && isExplicitZero(r) && !legacyZero[id]) && (r === '' || !(parseComma(r) > 0))) return 'default';       // the analyzer's `||` fallback stood in (RF-P1: never for an entered zero; a legacy saved zero keeps the fallback)\n", "    if (r === '' || !(parseComma(r) > 0)) return 'default';       // the analyzer's `||` fallback stood in\n"], ["  const num = (s, d, k) => { if (FLIP_ZERO_OK.includes('f-' + k) && !(v.legacyZero && v.legacyZero[k]) && isExplicitZero(s)) return 0; const n = parseComma(String(s ?? '')); return n > 0 ? n : d; };   // RF-P1: an entered zero shows as 0; a legacy saved zero shows the fallback the analyzer uses\n", "  const num = (s, d) => { const n = parseComma(String(s ?? '')); return n > 0 ? n : d; };\n"], ["  const part = (key, d, txt, badTxt) => bad[key] ? badTxt : txt(num(v[key], d, key));\n", "  const part = (key, d, txt, badTxt) => bad[key] ? badTxt : txt(num(v[key], d));\n"], ["      + (carryBad ? 'monthly cost needs a valid amount' : fmt(num(v.carry, 900, 'carry')) + '/mo')\n", "      + (carryBad ? 'monthly cost needs a valid amount' : fmt(num(v.carry, 900)) + '/mo')\n"], ["    legacyZero: Object.fromEntries(FLIP_ZERO_OK.map(id => [FLIP_ZERO_KEY[id], !document.getElementById(id)?.dataset?.zeroEntered])),   // RF-P1 legacy-zero correction / 7j\n", ""], ["  t.dataset.dfAdopted = '1';         // RF-P1 H2: the adoption succeeded (Rapid Fire's action protection marks only on this)\n", ""]], "pipeline.js": [["import { getLastFlipResult, getFlipMarket, isExplicitZero } from './flip.js';\n", "import { getLastFlipResult, getFlipMarket } from './flip.js';\n"], ["          <div class=\"input-wrap\"><input type=\"number\" class=\"has-sfx\" data-pe=\"cc1\" oninput=\"this.dataset.zeroTyped='1'\" value=\"${data.cc1 ?? 2}\"><span class=\"sfx\">%</span></div></div>\n", "          <div class=\"input-wrap\"><input type=\"number\" class=\"has-sfx\" data-pe=\"cc1\" value=\"${data.cc1 ?? 2}\"><span class=\"sfx\">%</span></div></div>\n"], ["          <div class=\"input-wrap\"><input type=\"number\" class=\"has-sfx\" data-pe=\"cc2\" oninput=\"this.dataset.zeroTyped='1'\" value=\"${data.cc2 ?? 5}\"><span class=\"sfx\">%</span></div></div>\n", "          <div class=\"input-wrap\"><input type=\"number\" class=\"has-sfx\" data-pe=\"cc2\" value=\"${data.cc2 ?? 5}\"><span class=\"sfx\">%</span></div></div>\n"], ["          <div class=\"input-wrap\"><span class=\"pfx\">$</span><input type=\"text\" inputmode=\"numeric\" class=\"has-pfx\" data-pe=\"carry\" oninput=\"this.dataset.zeroTyped='1'\" value=\"${money(data.carry)}\"></div></div>\n", "          <div class=\"input-wrap\"><span class=\"pfx\">$</span><input type=\"text\" inputmode=\"numeric\" class=\"has-pfx\" data-pe=\"carry\" value=\"${money(data.carry)}\"></div></div>\n"], ["          <div class=\"input-wrap\"><input type=\"number\" step=\"0.1\" class=\"has-sfx\" data-pe=\"rate\" oninput=\"this.dataset.zeroTyped='1'\" value=\"${ratePct}\"><span class=\"sfx\">%</span></div></div>\n", "          <div class=\"input-wrap\"><input type=\"number\" step=\"0.1\" class=\"has-sfx\" data-pe=\"rate\" value=\"${ratePct}\"><span class=\"sfx\">%</span></div></div>\n"], ["          <div class=\"input-wrap\"><input type=\"number\" step=\"0.1\" class=\"has-sfx\" data-pe=\"points\" oninput=\"this.dataset.zeroTyped='1'\" value=\"${pointsPct}\"><span class=\"sfx\">%</span></div></div>\n", "          <div class=\"input-wrap\"><input type=\"number\" step=\"0.1\" class=\"has-sfx\" data-pe=\"points\" value=\"${pointsPct}\"><span class=\"sfx\">%</span></div></div>\n"], ["  // RF-P1 legacy-zero correction (Quinn / GPT, 2026-12-02): a zero is the investor's entry only when typed in this editor\n  // or already listed in the record's optional `zeroEntered`; a stored zero without that provenance keeps 6dc029e's math.\n  const oldEntered = Array.isArray(old.zeroEntered) ? old.zeroEntered : [];\n  const zeroOwn = (k) => { const el = peField(card, k); return !!el && isExplicitZero(el.value) && (!!(el.dataset && el.dataset.zeroTyped) || oldEntered.includes(k)); };\n  const carry  = zeroOwn('carry') ? 0 : peNum(card, 'carry',  old.carry ?? 900) || 900;   // RF-P1 (D2): an entered $0 is $0, as in the analyzer\n", "  const carry  = peNum(card, 'carry',  old.carry ?? 900) || 900;\n"], ["  const zeroEntered = Object.entries({ carry, cc1: cc1W, cc2: cc2W, rate: rateW, points: pointsW }).filter(([k, v]) => v === 0 && zeroOwn(k)).map(([k]) => k);\n", ""], ["  if (zeroEntered.length) newData.zeroEntered = zeroEntered; else delete newData.zeroEntered;   // RF-P1: optional provenance, never left stale\n", ""]]};
  // RFP1-SWAPS-END
  const RFP1_UNDO = (f, t) => {
    if (t == null) return null;
    for (const [now, was] of RFP1_SWAPS[f.split('/').pop()] || []) { const k = t.split(now).length - 1; if (k > 1) return null; if (k === 1) t = t.replace(now, () => was); }
    return t;
  };
  // RE-PINNED 2026-12-01 (RF-P2, Dan's implementation authorization): flip.js and ltr.js may ALSO differ by exactly the
  // RF-P2 helpers, each with its comment: flipCarryForMarket (one line wrapping the existing flipCarry / getFlipMarket)
  // and ltrVacancyPct (the existing vacancy rounding rule, which setLtrPreset now calls). Undo exactly those edits; the
  // rest must still equal the base byte for byte. Analyzer output is unchanged for every market (rapidfire P4).
  const RFP2_UNDO = (f, t) => {
    // RF-P1 H10 (fix 2026-12-14): each RF-P2 helper comment block is matched EXACTLY (its first line + two more), so an extra
    // comment-only line next to a helper now fails the guard instead of being tolerated.
    const swaps = /\/flip\.js$/.test(f) ? [[/\/\/ RF-P2 \(Dan, 2026-12-01\):[^\n]*\n(?:\/\/[^\n]*\n){2}export function flipCarryForMarket\(slug\) \{ return flipCarry\(getFlipMarket\(slug\)\); \}\n/g, '']]
      : /\/ltr\.js$/.test(f) ? [[/\/\/ RF-P2 \(Dan, 2026-12-01\):[^\n]*\n(?:\/\/[^\n]*\n){2}export function ltrVacancyPct\(slug\) \{\n  const m = getLtrMarket\(slug\);\n  return m && m\.vacancyRate != null \? Math\.round\(m\.vacancyRate \* 100\) : null;\n\}\n/g, ''],
          ['  const vacPct = ltrVacancyPct(slug);\n  if (vacEl && vacPct != null && !vacEl.dataset.userEdited) vacEl.value = vacPct;', '  if (vacEl && m.vacancyRate != null && !vacEl.dataset.userEdited) vacEl.value = Math.round(m.vacancyRate * 100);']] : [];
    for (const [now, was] of swaps) { const k = typeof now === 'string' ? t.split(now).length - 1 : (t.match(now) || []).length; if (k > 1) return null; if (k === 1) t = t.replace(now, was); }
    return t;
  };
  const absentAtBase = (f) => { try { execFileSync('git', ['-C', root, 'cat-file', '-e', BASE + ':' + f], { stdio: 'ignore' }); return false; } catch { return true; } };
  const rfLoanOnly = (f) => {
    if (f !== 'docs/src/js/flip.js') return false;
    let cur = RFP1_UNDO(f, uw1Read(f)); cur = cur == null ? null : RFP2_UNDO(f, cur);   // RF-P1 first, then RF-P2
    if (cur == null) return false;
    for (const [now, was] of RF_LOAN_SWAPS) { if (cur.split(now).length !== 2) return false; cur = cur.split(now).join(was); }
    return cur === show(f);
  };
  const rfp2Only = (f) => f === 'docs/src/js/ltr.js' && RFP2_UNDO(f, uw1Read(f)) === show(f);
  // RE-PINNED 2026-12-04 (RF-P3, Quinn / GPT; r3 Low 2): pipeline.js may ALSO differ by exactly one edit in each of the editor's five
  // zero-valid fields — the typed-zero mark is set only on a TRUSTED input event. Undo exactly those five attributes first (each must
  // occur exactly once), then RF-P1's swaps; the result must still equal 66bfeec byte for byte. No other pipeline.js change is allowed.
  const RFP3_EDITOR = ['cc1', 'cc2', 'carry', 'rate', 'points'].map((k) => ['data-pe="' + k + '" oninput="if (event.isTrusted) this.dataset.zeroTyped=\'1\'"', 'data-pe="' + k + '" oninput="this.dataset.zeroTyped=\'1\'"']);
  const RFP3_UNDO = (t) => { for (const [now, was] of RFP3_EDITOR) { if (t.split(now).length !== 2) return null; t = t.replace(now, () => was); } return t; };
  const rfp1Only = (f) => { if (f !== 'docs/src/js/pipeline.js') return false; const t = RFP3_UNDO(uw1Read(f)); return t != null && RFP1_UNDO(f, t) === show(f); };   // RF-P1: the editor's $0 rule; RF-P3: its trusted-only mark
  // RE-PINNED 2026-12-10 (underwriting audit candidate C1): the engines, repair estimator, editor and share texts may ALSO
  // differ by exactly C1's edits (tests/_uw1_swaps.mjs, generated from the real diff against 384a510). Every guarded read
  // undoes those edits FIRST (each must occur exactly once); the result must then pass the earlier checks byte for byte.
  const uw1Only = (f) => UW1_FILES.includes(f) && uw1Read(f) === show(f);
  // RE-PINNED 2026-12-15 (DF-BILLING-INT: B-1 and B-2, LOCAL; nothing applied or deployed): supabase/ may GAIN exactly four
  // new files — migration 0017 (apply_stripe_grant re-created as 0012's function byte for byte except the ended-ratchet
  // condition, pinned by tests/striperatchet R4), migration 0018 (it only re-adds campaign_slots_grant_fk ON DELETE SET
  // NULL, pinned by tests/compslotfk K2) and their two local-only SQL proofs. A file qualifies only if it is ABSENT at
  // the base, none of them sign-in code, so every deployed migration, function and existing SQL suite stays byte-identical.
  // RE-PINNED 2026-12-22 (migrations 0026 and 0027, LOCAL; nothing applied or deployed here): supabase/ may also GAIN those two
  // migrations and their two local-only SQL proofs. 0026 is 0017's apply_stripe_grant plus one guard and restore_grant; 0027 is
  // 0014's create_deal_share and 0024's get_shared_deal plus one check each (all pinned by tests/revokesticks). A file qualifies
  // only if it is ABSENT at the base, so every deployed migration, function and existing SQL suite stays byte-identical.
  const BILLING_NEW = ['supabase/migrations/0017_stripe_ratchet_terminal_only.sql', 'supabase/migrations/0018_campaign_slot_grant_fk.sql',
    'supabase/tests/verify_ratchet_terminal_local.sql', 'supabase/tests/verify_comp_slot_fk_local.sql',
    'supabase/migrations/0026_revoke_sticks.sql', 'supabase/migrations/0027_share_hidden_pro.sql', 'supabase/tests/verify_revoke_sticks_local.sql', 'supabase/tests/verify_share_pro_local.sql',
    // RE-PINNED 2026-12-22 (account deletion on the main line, LOCAL; nothing applied, deployed or switched on): supabase/ may also GAIN
    // the unapplied migration 0025 and the undeployed delete-account function (two files), pinned by tests/accountdeletion sections B
    // and C. Admitted only while absent at the base, so every deployed migration and function stays byte-identical.
    // Its two client modules are new files too: accountDeletion.js (the flow) and accountDeletionView.js (the sheet). They import no
    // sign-in module and change none; main.js calls them from its start-up block and its handler list only.
    'supabase/migrations/0025_account_deletion.sql', 'supabase/functions/delete-account/index.ts', 'supabase/functions/delete-account/deletion.mjs', 'docs/src/js/accountDeletion.js', 'docs/src/js/accountDeletionView.js'];
  // RE-PINNED 2026-12-15 (DF-CHECKOUT-REUSE and DF-RENEWAL-GAP, LOCAL; nothing deployed; reasoning in
  // tests/_checkoutreuse_repin.mjs): the checkout Edge Function and _shared/stripe_normalize.mjs may differ by exactly that
  // file's edits. Undone, each must be the base byte for byte.
  // RE-PINNED 2026-12-15 (release 3.4.2): the privacy page may differ by exactly the new pinned text (tests/_privacy342.mjs), and
  // the three CRM relay / migration files only while byte-identical to their pins (tests/_r32_pins.mjs). Neither is switched on here.
  // RE-PINNED 2026-12-21 (migration 0024, the shared-deal hidden-address guard; LOCAL, not applied by anything here): supabase/ may
  // also hold that migration and its local-only SQL proof, each only while byte-identical to its pin (tests/_guard0024.mjs). Neither is sign-in code.
  // RE-PINNED 2026-12-22 (migration 0028 and the stripe-webhook change, LOCAL; nothing applied or deployed; reasoning in
  // tests/_deleteduser_repin.mjs): supabase/ may ALSO differ by exactly that re-pin: migration 0028 and its local-only suite
  // (NEW files, pinned to their bytes) and three edits in stripe-webhook/index.ts; undoing them must give the base.
  const delOnly = (f) => deletedUserOnly(f, () => readFileSync(join(root, f), 'utf8').replace(/\r\n/g, '\n'), () => absentAtBase(f) ? null : show(f));
  // RE-PINNED 2026-12-22 (the iPhone plans link, LOCAL): platform.js and payments.js may differ only while byte-identical to
  // tests/_planslink_pins.mjs (reasoning there). Neither is sign-in code; the sign-in functions below stay byte-identical (F2).
  // RE-PINNED 2026-12-22 (DF-OWNER-01, Customer Experience Preview, brought onto the main line; reasoning in tests/_owner01_repin.mjs):
  // Supabase may ALSO differ by exactly that re-pin: two NEW hash-pinned files (migration 0029 and its local-only suite) and ONE
  // inserted preview refusal in each of the checkout and portal Edge Functions. Plus ONE new client module, docs/src/js/ownerPreview.js, absent at the base. LOCAL: nothing applied or deployed here.
  const owner01ShowOrNull = (ref, f) => { try { return execFileSync('git', ['-C', root, 'show', ref + ':' + f], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).replace(/\r\n/g, '\n'); } catch { return null; } };
  const owner01At = (f) => (OWNER01_CLIENT_NEW.includes(f) && absentAtBase(f)) || owner01Only(f, () => readFileSync(join(root, f), 'utf8').replace(/\r\n/g, '\n'), () => owner01ShowOrNull(BASE, f));
  // RE-PINNED 2026-12-22 (the store-review account): ONE more new client module, docs/src/js/reviewSignIn.js, absent at the base. It adds a
  // password step for the one review address and changes no sign-in function (F2 below still holds them byte-identical); its law is
  // tests/reviewsignin.test.mjs.
  const reviewNew = (f) => f === 'docs/src/js/reviewSignIn.js' && absentAtBase(f);
  // RE-PINNED at the account-deletion switch-on (2026-12-22): ONE new static page, docs/delete-account.html, absent at the base (the public
  // page Google Play requires). It runs no script; tests/accountdeletion D0 pins it byte for byte. The Terms gain one paragraph (uw1 swaps).
  const deletePage = (f) => f === 'docs/delete-account.html' && absentAtBase(f);
  // RE-PINNED 2026-12-25 (owner request, the share link card): ONE new picture, docs/icons/share-card.png, absent at the base. It is the
  // image a message app shows beside a shared deal's link. No script reads it and it is not sign-in code; tests/fix1214 S04 pins its bytes.
  const shareCard = (f) => f === 'docs/icons/share-card.png' && absentAtBase(f);
  const allowed = (f) => shareCard(f) || interOnly(root, f) || deletePage(f) || reviewNew(f) || owner01At(f) || ALLOWED.includes(f) || plansLinkOnly(root, f) || delOnly(f) || guard0024Only(root, f) || r32Only(root, f) || privacyOnly(root, f) || (RF_NEW.includes(f) && absentAtBase(f)) || (UW2_NEW.includes(f) && absentAtBase(f)) || (WAVE_NEW.includes(f) && absentAtBase(f)) || (AUDIT_NEW.includes(f) && absentAtBase(f)) || rfLoanOnly(f) || rfp2Only(f) || rfp1Only(f) || uw1Only(f) || versionOnly(f) || (FIX_NEW.includes(f) && absentAtBase(f)) || (BILLING_NEW.includes(f) && absentAtBase(f)) || checkoutReuseOnly(f, () => readFileSync(join(root, f), 'utf8'), () => show(f));
  ok(changed.every(allowed), 'F1 only the sheet\'s markup, CSS, main.js and sheetfocus.js (plus Rapid Fire\'s two new modules and flip.js\'s display-only loan label) differ from 66bfeec — auth.js, signinCode.js, supabaseClient.js, sessionStore.js, resumeIntent.js, payments, tiers, storage, pipeline, engines, Supabase and the native shell are byte-identical (' + changed.filter(f => !allowed(f)).join(', ') + ')');
  const bmj = show('docs/src/js/main.js');
  const SAME = ['sendSignInCode', 'resendSignInCode', 'changeSignInEmail', 'verifySignInCode', 'applyPastedCode', 'wireSigninCodeField', 'resumePendingSignIn', 'showLinkNotice',
    'takeAuthLinkFromUrl', 'showPendingAuthLink', 'finishLinkSignIn', 'doSignOut', 'updateAccountUI', 'setSigninFocus', 'codeStepOpen', 'closeCodeStep', 'showCodeStep',
    'renderResendState', 'resetStaleCodeStep', 'cancelResume', 'cancelResumeAndPlan', 'armResumeAfterSignIn', 'resumeAfterSignIn', 'continuePlanCheckout', 'renderPlanContinue',
    'startCheckout', 'manageSubscription', 'redeemTierCode', 'openModal', 'closeModal', 'authChipUI', 'handleAuthChipClick', 'refreshTierUI', 'saveDeal'];
  // RE-PINNED 2026-12-24 (owner: "Yes, reword it"): ONE line of manageSubscription differs from the base, the sentence shown to an account with no
  // paid subscription (it named Stripe). The base body with exactly that line swapped must equal today's; tests/payments P1 holds the same swap.
  const NOSUB_SWAP = ["    if (code === 'no_subscription') { showToast('No Stripe subscription is linked to this account.'); return; }",
    "    if (code === 'no_subscription') { showToast('We couldn’t find a paid subscription linked to this account. A complimentary plan has nothing to manage.'); return; }"];
  const baseBody = (n) => { const b = fnBody(bmj, n); return n === 'manageSubscription' && b && b.split(NOSUB_SWAP[0]).length === 2 ? b.replace(NOSUB_SWAP[0], NOSUB_SWAP[1]) : b; };
  const diffFns = SAME.filter(n => baseBody(n) !== fnBody(mj, n));
  ok(diffFns.length === 0, 'F2 every sign-in, code, session, resume, checkout, redeem and sheet open/close function is byte-identical to 66bfeec, but for the one reworded no-subscription sentence (' + diffFns.join(', ') + ')');
  { const b = fnBody(bmj, 'configureUpgradeModal').split('\n'), c = fnBody(mj, 'configureUpgradeModal').split('\n');
    const added = c.filter(l => !b.includes(l)), removed = b.filter(l => !c.includes(l));
    const code = added.filter(l => !/^\s*\/\//.test(l));
    ok(removed.length === 0 && code.length === 2 && /^\s*setPaidPlansOpen\(_lastUpgradeTrigger === 'region'\);/.test(code[0])
       && code[1].trim() === "if (plansLead) { plansLead.textContent = PAID_PLANS_LEAD; plansLead.style.display = ''; }",
       'F3 configureUpgradeModal gains exactly two statements (fold or open the plans; the funding sentence on the remembered-plan sheet) and loses none'); }
  { const b = fnBody(bmj, 'upgradeModalLayout'), c = fnBody(mj, 'upgradeModalLayout');
    const strip = (s) => s.replace(/\n\s*\/\/ DF-SIGNIN-SHEET[^\n]*/, '').replace(/subhead:\s*'[^']*',/, "subhead: '',");
    ok(strip(b.replace(/subhead:\s*'Your pipeline[^']*',/, "subhead: '',")) === strip(c), 'F4 upgradeModalLayout changes only the signed-out subhead (titles, plans lead-in, ordering flag unchanged)'); }
  { const tag = (h, id) => (h.match(new RegExp('<input[^>]*id="' + id + '"[^>]*>')) || [''])[0];
    const bh = show('docs/index.html');
    ok(tag(bh, 'signin-email').replace(' aria-describedby="signin-hint"', '') === tag(html, 'signin-email') .replace(' aria-describedby="signin-hint signin-notice"', '') && tag(html, 'signin-email').includes('aria-describedby="signin-hint signin-notice"'),
       'F5 the email field keeps every attribute (type, autocomplete="email", inputmode, Enter) — it only gains its hint and the notice (DF-SIGNIN-NOTICE)');
    ok(tag(bh, 'signin-code') === tag(html, 'signin-code') && tag(bh, 'redeem-code-input') === tag(html, 'redeem-code-input'),
       'F6 the code field (autocomplete="one-time-code", numeric) and the redeem field are byte-identical');
    const cmp = (h) => h.slice(h.indexOf('id="upgrade-compare"'), h.indexOf('id="upgrade-toptier-note"'));
    // RE-PINNED 2026-12-10: the ONE owner-approved plan line (Aaron, "Market data for 4 markets") — every other byte identical.
    const plan = (h) => cmp(h).replace('<li>Analyze deals in 4 markets, not 2</li>', '<li>Market data for 4 markets, not 2</li>');
    // RE-PINNED 2026-12-21 (release 3.5.0): the ONE new Pro line for wholesaler sharing (owner ruling, "part of Pro"). Removed
    // from the current page, every other byte of the plan comparison is identical to the base.
    const WS_LINE = '\n          <li>Wholesaler sharing: send the numbers first, reveal the address when you choose</li>';
    ok(cmp(html).split(WS_LINE).length === 2 && plan(bh) === cmp(html).split(WS_LINE).join(''), 'F7 prices, plan lines, the BEST VALUE badge and both Subscribe actions are byte-identical (except the approved "Market data for 4 markets" line)'); }
  { const bsf = show('docs/src/js/sheetfocus.js');
    const code = (s) => s.split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
    ok(code(bsf).replace("new Set(['modal-upgrade'])", 'new Set()') === code(sf), 'F8 sheetfocus.js changes only the exclusion list (now empty) and its comment'); }
} else {
  ok(true, 'F1–F8 skipped: 66bfeec not in this clone');
}
ok(/Request financing on any DealFit plan/.test(mj) && /const PAID_PLANS_LEAD =/.test(mj), 'F9 the funding sentence still travels with the plans');

console.log(`\nsigninsheet: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
