// ui341 — DF-UI-341 (2026-12-15): three display findings from the browser acceptance of live 3.4.0.
// Run: node --import ./tests/_hooks/register-stubs.mjs tests/ui341.test.mjs
//   F-1  every percent and points field accepts a decimal such as 7.25 or 7.1 with no browser "valid value" message. The
//        fields are FOUND, not listed: any number field with a % or pt suffix, or a percent label, anywhere in docs/ — so a
//        new one without step="any" fails here.
//   F-2  on a narrow phone the header buttons do not cover the DealFit name (measured in a browser; the rule is pinned here).
//   F-3  in the "How will you fund this deal?" choices, a Guide term inside the text stays in the sentence.
import { readFileSync, readdirSync } from 'node:fs';
const root = new URL('../', import.meta.url);
const rd = (p) => readFileSync(new URL(p, root), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };

// Every page and every script the site serves (vendor bundles aside).
const files = readdirSync(new URL('docs/', root), { recursive: true }).map((f) => String(f).replace(/\\/g, '/'))
  .filter((f) => /\.(html|js|mjs)$/.test(f) && !/^vendor\//.test(f)).map((f) => 'docs/' + f);

// A field's own markup, its suffix, and the label before it.
export function numberFields(text) {
  const out = [];
  for (const m of text.matchAll(/<input\b(?=[^>]*\btype=["']?number\b)[^>]*>/g)) {
    const tag = m[0], after = text.slice(m.index + tag.length, m.index + tag.length + 200), before = text.slice(Math.max(0, m.index - 400), m.index);
    const sfx = (after.match(/^\s*<span class="sfx"[^>]*>([^<]*)<\/span>/) || [])[1];
    const label = (before.match(/<label\b[^>]*>((?:(?!<\/label>)[\s\S])*)<\/label>(?:(?!<label|<input)[\s\S])*$/) || [])[1] || '';
    const name = (tag.match(/\bid="([^"]+)"/) || tag.match(/\bdata-pe="([^"]+)"/) || [])[1] || tag;
    const aria = (tag.match(/aria-label="([^"]*)"/) || [])[1] || '';
    const pct = sfx != null ? /^\s*(%|pts?)\s*$/.test(sfx) : /%|percent|\bpoints?\b/i.test(label.replace(/<[^>]+>/g, '') + ' ' + aria);
    out.push({ name, tag, sfx, pct, step: (tag.match(/\bstep="([^"]*)"/) || [])[1] });
  }
  return out;
}
const markup = (f) => f.endsWith('.html') ? rd(f) : rd(f).split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');   // a script's comment lines are not fields
const all = files.flatMap((f) => numberFields(markup(f)).map((x) => ({ ...x, f })));
const pct = all.filter((x) => x.pct), by = (f) => pct.filter((x) => x.f === f);

console.log('— F-1 every percent and points field takes a decimal —');
{
  const bad = pct.filter((x) => x.step !== 'any');
  ok(bad.length === 0, 'F1a every percent and points field in docs/ has step="any" (' + pct.length + ' found)' + (bad.length ? ': missing on ' + bad.map((x) => x.name).join(', ') : ''));
  ok(by('docs/index.html').length >= 32 && by('docs/src/js/pipeline.js').length >= 6, 'F1b the search finds at least the 32 in the analyzers and the 6 in the saved-deal editor (' + by('docs/index.html').length + ', ' + by('docs/src/js/pipeline.js').length + ')');
  ok(['f-lev-p', 'f-lev-r', 'f-points', 'f-rate', 'v-interest-rate', 'l-rate', 'l-points', 'l-cc', 'b-cc', 'b-acqrate', 'b-acqpoints', 'b-refirate', 'b-reficost'].every((id) => by('docs/index.html').some((x) => x.name === id)), 'F1c the 13 analyzer fields that refused 7.1 are among them');
  ok(['levP', 'levR', 'cc1', 'cc2', 'rate', 'points'].every((k) => by('docs/src/js/pipeline.js').some((x) => x.name === k)), 'F1d and so are the saved-deal editor\'s six');
  // A number field must say what it is: a suffix this test knows, so a percent field with a new kind of suffix cannot slip past.
  const odd = all.filter((x) => x.sfx == null ? !['sqft'].includes(x.name) : !/^(%|pts?|mo|yr|#|x)$/.test(x.sfx.trim()));
  ok(odd.length === 0, 'F1e no number field has an unknown or missing suffix' + (odd.length ? ': ' + odd.map((x) => x.name + '[' + x.sfx + ']').join(', ') : ''));
  // Number fields made in script would not be in the markup above.
  const made = files.filter((f) => /\.type\s*=\s*['"]number['"]|setAttribute\(\s*['"]type['"]\s*,\s*['"]number['"]/.test(rd(f)));
  ok(made.length === 0, 'F1f no script creates a number field outside the markup' + (made.length ? ': ' + made.join(', ') : ''));
  const strict = all.filter((x) => !x.pct && x.step === 'any').map((x) => x.name);
  ok(strict.length === 0, 'F1g months, years and units are still whole numbers' + (strict.length ? ': ' + strict.join(', ') : ''));
  // The finder itself: new fields of each kind are caught.
  const probe = numberFields('<label>New %</label><div><input type="number" id="n1"><span class="sfx">%</span></div><label>New points</label><input id="n2" step="0.25" type="number"><label>Hold</label><input type="number" id="n3"><span class="sfx">mo</span>');
  ok(probe.length === 3 && probe[0].pct && probe[0].step === undefined && probe[1].pct && probe[1].step === '0.25' && !probe[2].pct, 'F1h a new percent or points field without step="any" would be caught');
}

const css = rd('docs/src/css/styles.css'), html = rd('docs/index.html');
console.log('— F-2 the header on narrow phones —');
{
  const at = css.indexOf('@media (max-width:389px){'), rule = css.slice(at, css.indexOf('\n', at));
  ok(at > 0 && rule.includes('.util-bar .get-app-btn svg{display:none}') && rule.includes('.util-bar .get-app-btn{padding:0 10px}') && rule.includes('.util-bar .auth-chip{padding:0 8px!important}'), 'F2a up to 389px the install button drops its decorative icon and both labels sit closer to their edges');
  ok(css.includes('@media (max-width:359px){.appbar-brand .app-subtitle{display:none}}') && (css.match(/app-subtitle\{display:none/g) || []).length === 1, 'F2b the DealFit name is still shown from 360px (hidden only below it, as before)');
  ok(/<div class="app-subtitle">DealFit<\/div>/.test(html) && /id="btn-get-app"[^>]*aria-label="Get the DealFit app">[\s\S]{0,260}Get the App\s*<\/button>/.test(html), 'F2c the name, the button\'s words and its spoken label are unchanged');
  ok(/#auth-chip::after,\.util-bar \.icon-btn::after,\.get-app-btn::after\{[^}]*width:max\(100%,var\(--tap\)\);height:var\(--tap\)/.test(css), 'F2d the tap areas keep their full size');
}

console.log('— F-3 the funding choices —');
{
  ok(css.includes('.fin-opt > span{display:flex;flex-direction:column;gap:2px}') && !/\.fin-opt span\s*[{,]/.test(css), 'F3a only the choice\'s own text block is a column; a Guide term inside the sentence is not');
  ok(html.includes('<small>No loan. Interest and points are not used.</small>'), 'F3b the wording is unchanged');
}

console.log('\nui341: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
