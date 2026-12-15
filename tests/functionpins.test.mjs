// DF-FN-PIN (2026-12-15) · the billing functions and the CRM relay name one exact supabase-js version.
// Run: node tests/functionpins.test.mjs
// "@2" means any 2.x: a deploy, or an undo, could bring a version published that same day into checkout, stripe-webhook and
// reconcile. 2.117.2 was the newest when the webhook and reconcile were last deployed (2026-10-06). The exact build running
// until then isn't known. crm-relay was never deployed: it is pinned to the same version first. portal isn't part of this and keeps its import until it is next changed.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'supabase/functions'), VERSION = '2.117.2';
const rd = (p) => readFileSync(join(dir, p), 'utf8').replace(/\r\n/g, '\n');
let pass = 0; const fails = []; const ok = (c, label) => { if (c) pass++; else fails.push(label); };
// What a file loads: import … from, export … from, a bare import, and import(). A query's .from('table') is none of these.
const specs = (t) => [/^[ \t]*(?:import|export)\b[^'"`;=]*\bfrom\s*['"]([^'"]+)['"]/gm, /^[ \t]*import\s*['"]([^'"]+)['"]/gm, /\bimport\s*\(\s*['"`]([^'"`]+)['"`]/g]
  .flatMap(re => [...t.matchAll(re)].map(m => m[1]));

const found = {};
const LIBS = { checkout: 2, 'stripe-webhook': 2, reconcile: 2, 'crm-relay': 1 };   // supabase-js, and Stripe in the three billing functions
for (const fn of Object.keys(LIBS)) {
  const all = specs(rd(`${fn}/index.ts`)), sb = all.filter(s => /supabase-js/.test(s)), far = all.filter(s => !s.startsWith('../_shared/'));
  found[fn] = sb[0];
  ok(sb.length === 1 && /^npm:@supabase\/supabase-js@\d+\.\d+\.\d+$/.test(sb[0]), `P1 ${fn} imports supabase-js once, by one exact version (${sb.join(', ') || 'none'})`);
  ok(far.length === LIBS[fn] && far.every(s => /^npm:(@[\w-]+\/)?[\w-]+@\d+\.\d+\.\d+$/.test(s)), `P2 ${fn}: every library it loads has an exact version (${far.join(', ')})`);
}
ok(new Set(Object.values(found)).size === 1 && found.checkout === `npm:@supabase/supabase-js@${VERSION}`, `P3 the four agree on ${VERSION}; another version changes this line too, with its reason`);
ok(readdirSync(join(dir, '_shared')).every(f => specs(rd(`_shared/${f}`)).every(s => s.startsWith('./'))), 'P4 the shared files load no library of their own');
ok(Object.keys(LIBS).every(fn => readdirSync(join(dir, fn)).join() === 'index.ts') && !readdirSync(dir).some(f => /^(deno\.jsonc?|import_map\.json)$/.test(f)), 'P5 no deno.json or import map that could choose another version');

if (fails.length) console.log('FAILED:\n  ✗ ' + fails.join('\n  ✗ '));
console.log(`functionpins: ${pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
