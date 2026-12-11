// DF-UX — Investor Experience (Aaron 2026-12-11, "DEALFIT — TAX PLANNING RELEASE & INVESTOR EXPERIENCE", Phase 2).
// Run: node --import ./tests/_hooks/register-stubs.mjs tests/dfux.test.mjs
// Each section names the scope item it pins. Financial figures are computed here independently, never read back.
import { readFileSync } from 'node:fs';
let pass = 0, fail = 0;
const ok = (c, name) => { if (c) pass++; else { fail++; console.log('FAIL', name); } };
const src = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const css = src('docs/src/css/styles.css');
const uw = src('docs/src/js/uwSteps.js');

// ── UX-01 · one condition for the desktop workspace ────────────────────────────────────────────────────────────────
// Aaron's 12-11 walkthrough (11:00): the three-column grid appeared inside the 500px phone column. The grid, the wide body
// and the phone strip must all key on body.uw-wide, which is set only while Fix & Flip shows at 1024px or more.
{
  const gridRules = css.match(/[^}]*#page-flip\.uw-steps\{display:grid[^}]*\}/g) || [];
  ok(gridRules.length === 1 && /^\s*body\.uw-wide #page-flip\.uw-steps\{display:grid/.test(gridRules[0].split('\n').pop()), 'U01a the workspace grid exists once and only under body.uw-wide');
  ok(!/@media \(min-width:1024px\)\{\s*#page-flip/.test(css) && !/@media \(min-width:1024px\)\{body\.uw-wide\{max-width/.test(css), 'U01b no width-only media rule turns the grid or the wide body on by itself');
  ok(/body:not\(\.uw-wide\) \.uw-steplist\{/.test(css) && /body:not\(\.uw-wide\) #page-flip\.uw-steps\{padding-bottom/.test(css), 'U01c the phone strip applies whenever the body is not wide');
  ok(/@media \(max-width:1279px\)\{body\.uw-wide #page-flip\.uw-steps\{grid-template-columns:196px minmax\(0,1fr\) 256px/.test(css), 'U01d intermediate desktop widths narrow the side columns');
  ok(/body\.uw-wide #page-flip\.uw-steps>\*\{grid-column:2;min-width:0\}/.test(css), 'U01e centre items may shrink instead of overflowing');
  ok(/window\.matchMedia\('\(min-width: 1024px\)'\)/.test(uw) && /classList\.toggle\('uw-wide', page\.classList\.contains\('active'\) && \(!mq \|\| mq\.matches\)\)/.test(uw)
     && /mq\.addEventListener\('change', wide\)/.test(uw) && /addEventListener\('pageshow', wide\)/.test(uw),
     'U01f uw-wide = Fix & Flip active AND ≥1024px, re-checked on resize / zoom and back-forward restore');
}

// ── UX-13 · ground-up referral wording (CPC is a broker, not a lender) ─────────────────────────────────────────────
{ const html = src('docs/index.html');
  ok(/id="guc-entry-link">Send a Ground-Up Construction deal to Clear Path Capital to explore funding options &rarr;<\/a>/.test(html) && !/for broker review/.test(html),
     'U13 the referral says "to explore funding options", never "for broker review"');
  ok(!/\b(approv|guarantee|we lend|our loan)/i.test((html.match(/<div class="guc-entry"[\s\S]*?<\/div>/) || [''])[0]), 'U13b no lending, approval or guarantee language in the referral'); }

console.log(`dfux: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
