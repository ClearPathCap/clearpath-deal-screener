// Public tool pages + technical SEO — regression guard (seo/n1122 wave).
// Run: node tests/seo.test.mjs
//
// What this pins:
//   §A  every public page is crawlable as built: unique title + description,
//       self canonical, one H1, parseable JSON-LD whose FAQ text is VISIBLE.
//   §B  robots.txt + sitemap.xml list exactly the indexable pages.
//   §C  the /?tool= deep link opens a real analyzer and strips itself.
//   §D  every factual claim the pages make about the stress tests and verdict
//       bars still exists in the engine. If the engine changes, this fails —
//       update the page copy IN THE SAME COMMIT, never just the pin.
//   §E  compliance wording: broker-not-lender + estimate disclaimer on every
//       page, no lending/approval/guarantee language, CPC links attributed.
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");

let pass = 0, fail = 0;
const fails = [];
const ok = (v, label) => { if (v) pass++; else { fail++; fails.push(label); } };

const ORIGIN = "https://dealfit.clearpathcapfunding.com";
const PAGES = [
  { slug: "risk-evaluation", tool: "flip" },
  { slug: "fix-and-flip-calculator", tool: "flip" },
  { slug: "dscr-calculator", tool: "ltr" },
  { slug: "brrrr-calculator", tool: "brrrr" },
  { slug: "short-term-rental-calculator", tool: "str" },
];
const ALL = [{ slug: "", file: "docs/index.html", app: true },
  ...PAGES.map((p) => ({ ...p, file: `docs/${p.slug}/index.html` }))];

const decode = (s) => s.replace(/&amp;/g, "&").replace(/&mdash;/g, "—").replace(/&ndash;/g, "–").replace(/&minus;/g, "−")
  .replace(/&rarr;/g, "→").replace(/&larr;/g, "←").replace(/&middot;/g, "·").replace(/&divide;/g, "÷").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&#8217;/g, "’").replace(/&nbsp;/g, " ");
const visibleText = (html) => decode(html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ")
  .replace(/<head[\s\S]*?<\/head>/, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");
const metaContent = (html, attr, name) => (html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`)) || [])[1];
const jsonLd = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
const nodes = (ld) => ld.flatMap((d) => d["@graph"] || [d]);
const hrefs = (html) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => decode(m[1]));

console.log("— §A pages are crawlable as built —");
const titles = new Set(), descs = new Set();
for (const p of ALL) {
  ok(existsSync(join(root, p.file)), `A0 ${p.file} exists`);
  const html = src(p.file);
  const url = ORIGIN + "/" + (p.slug ? p.slug + "/" : "");
  const title = decode((html.match(/<title>([^<]+)<\/title>/) || [])[1] || "");
  const desc = decode(metaContent(html, "name", "description") || "");
  ok(title.length >= 20 && title.length <= 80 && !titles.has(title), `A1 ${p.file} unique title 20–80 chars (${title.length})`);
  ok(desc.length >= 70 && desc.length <= 200 && !descs.has(desc), `A2 ${p.file} unique description 70–200 chars (${desc.length})`);
  titles.add(title); descs.add(desc);
  ok((html.match(/<link rel="canonical" href="([^"]+)">/) || [])[1] === url, `A3 ${p.file} self canonical = ${url}`);
  ok(metaContent(html, "property", "og:url") === url, `A4 ${p.file} og:url = canonical`);
  ok((html.match(/<h1[\s>]/g) || []).length === 1, `A5 ${p.file} has exactly one H1`);
  ok(!/name="robots" content="[^"]*noindex/.test(html), `A6 ${p.file} is not noindex`);
  let ld = [];
  try { ld = jsonLd(html); ok(ld.length >= 1, `A7 ${p.file} carries JSON-LD`); } catch (e) { ok(false, `A7 ${p.file} JSON-LD parses (${e.message})`); }
  const vis = visibleText(html);
  for (const n of nodes(ld)) {
    if (n["@type"] === "FAQPage") {
      for (const q of n.mainEntity) {
        ok(vis.includes(q.name), `A8 ${p.file} FAQ question is visible: "${q.name}"`);
        ok(vis.includes(q.acceptedAnswer.text), `A9 ${p.file} FAQ answer is visible verbatim: "${q.name}"`);
      }
    }
    if (n["@type"] === "BreadcrumbList") {
      const last = n.itemListElement[n.itemListElement.length - 1];
      ok(last.item === url, `A10 ${p.file} breadcrumb ends at the canonical`);
    }
  }
  // every root-relative link and asset resolves to a file that ships in docs/
  for (const h of hrefs(html).filter((x) => x.startsWith("/"))) {
    const path = h.split(/[?#]/)[0];
    const target = path.endsWith("/") ? join(root, "docs", path, "index.html") : join(root, "docs", path);
    ok(existsSync(target), `A11 ${p.file} link ${h} resolves`);
  }
}
const app = src("docs/index.html");
ok(nodes(jsonLd(app)).some((n) => n["@type"] === "SoftwareApplication" && n.url === ORIGIN + "/"), "A12 app shell declares SoftwareApplication at the canonical URL");
for (const p of PAGES) ok(app.includes(`href="/${p.slug}/"`), `A13 app shell links to /${p.slug}/`);
for (const p of PAGES) {
  const others = PAGES.filter((q) => q.slug !== p.slug);
  const html = src(`docs/${p.slug}/index.html`);
  ok(others.every((q) => html.includes(`href="/${q.slug}/"`)), `A14 /${p.slug}/ links to every other tool page`);
}

console.log("— §B robots + sitemap —");
const robots = src("docs/robots.txt");
ok(/^User-agent: \*$/m.test(robots) && /^Allow: \/$/m.test(robots), "B1 robots allows all crawlers");
ok(!/^Disallow:/m.test(robots), "B2 robots disallows nothing (noindex pages must stay crawlable to be seen)");
ok(robots.includes(`Sitemap: ${ORIGIN}/sitemap.xml`), "B3 robots names the sitemap");
const locs = [...src("docs/sitemap.xml").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const expected = ALL.map((p) => ORIGIN + "/" + (p.slug ? p.slug + "/" : ""));
ok(locs.length === expected.length && expected.every((u) => locs.includes(u)), "B4 sitemap lists exactly the indexable pages");
ok(/noindex/.test(src("docs/shared.html")) && !locs.some((u) => /shared/.test(u)), "B5 shared deal view stays noindex and out of the sitemap");

console.log("— §C /?tool= deep link —");
// docs/ has no package.json "type": load the ES module source via a data: URL (same pattern as finance.js suites).
const TL = await import("data:text/javascript;base64," + Buffer.from(src("docs/src/js/toolLink.js")).toString("base64"));
ok(TL.parseToolParam("?tool=flip")?.page === "flip" && TL.parseToolParam("?tool=flip").view === null, "C1 flip → Fix & Flip page");
ok(TL.parseToolParam("?tool=ltr")?.view === "ltr" && TL.parseToolParam("?tool=DSCR")?.view === "ltr", "C2 ltr / dscr (any case) → Long-Term view");
ok(TL.parseToolParam("?tool=brrrr")?.view === "brrr" && TL.parseToolParam("?tool=str")?.view === "str", "C3 brrrr → BRRRR, str → Short-Term");
ok(TL.parseToolParam("?tool=__proto__") === null && TL.parseToolParam("?tool=pipeline") === null && TL.parseToolParam("") === null, "C4 unknown or absent names are ignored");
ok(TL.stripToolParam("?tool=flip") === "" && TL.stripToolParam("?src=x&tool=ltr") === "?src=x" && TL.stripToolParam("?src=x") === "?src=x", "C5 strip removes only tool");
for (const view of new Set(Object.values(TL.TOOL_TARGETS).map((t) => t.view).filter(Boolean))) ok(app.includes(`id="subtab-${view}"`) && app.includes(`id="rental-view-${view}"`), `C6 view ${view} exists in the app shell`);
for (const page of new Set(Object.values(TL.TOOL_TARGETS).map((t) => t.page))) ok(app.includes(`data-tab="${page}"`) && app.includes(`id="page-${page}"`), `C7 page ${page} exists in the app shell`);
for (const p of PAGES) {
  const links = hrefs(src(`docs/${p.slug}/index.html`)).filter((h) => h.startsWith("/?tool="));
  ok(links.length >= 1 && links.every((h) => TL.parseToolParam(h.slice(1)) !== null) && links.includes(`/?tool=${p.tool}`), `C8 /${p.slug}/ CTA opens ?tool=${p.tool}`);
}
const mainJs = src("docs/src/js/main.js");
const iTool = mainJs.indexOf("const toolLink = consumeToolLink();"), iOnb = mainJs.indexOf("\ninitOnboarding();");
ok(/import \{ consumeToolLink \}\s+from '\.\/toolLink\.js';/.test(mainJs) && iTool > 0 && iTool < iOnb, "C9 main.js consumes the tool link at init, before onboarding");

console.log("— §D page claims match the engine —");
const fin = src("docs/src/js/finance.js");
const str = src("docs/src/js/strFinance.js");
const pin = (re, label) => ok(re.test(fin), `D ${label}`);
pin(/Flip stress test: ARV −5%, rehab \+10%, hold \+1 month → net profit ≥ 0/, "flip haircuts ARV −5% / rehab +10% / +1 month");
pin(/const strongBar = target > 0 \? 0\.5 \* target : 25000;/, "flip Strong = ½ target, or $25,000 with no target");
pin(/stressedProfit < 0 \? 'fails'/, "flip Fails below $0");
pin(/const hotDollar = Math\.max\(50000, target \|\| 0\);/, "flip strongest verdict ≥ max($50K, target)");
// RE-PINNED 2026-12-25 (owner rulings of that day: no fixed profit floor; the 70% rule and the stress test are warnings; "not a deal" = no profit at the asking price): the public page's sentence lost "the maximum offer is positive" with the code.
pin(/profit >= hotDollar && roi >= 15 && survives\)/, "flip strongest verdict: ROI ≥ 15%, survives");
pin(/const maxOffer = arv \* \(self \? 0\.75 : 0\.70\) - rep;/, "max offer 70% (75% self-renovating) of ARV − repairs");
pin(/rentYr: rentMo \* 0\.95 \* 12,/, "rent −5% haircut");
pin(/: vacF \+ 0\.03;/, "1–4 unit LTR vacancy +3 points");
pin(/Math\.max\(vacF \+ 0\.05, \(\+inp\.units > 0 \? 1 \/ Number\(inp\.units\) : vacF \+ 0\.05\)\)/, "5–8 unit vacancy: higher of +5 points or one vacant unit");
pin(/rate: rateF \+ 0\.005,/, "LTR rate +0.5%");
pin(/'1-4':\{[^}]*hotDscr:1\.25[^}]*mosStrong:1\.15/, "1–4 bands: strong DSCR 1.25, Strong margin 1.15");
pin(/'5-8':\{[^}]*hotDscr:1\.25[^}]*mosStrong:1\.20/, "5–8 bands: strong DSCR 1.25, Strong margin 1.20");
pin(/survives = \(stressedDscr === null \|\| stressedDscr >= 1\.0\) && stressedCfMo >= 0;/, "1–4 LTR Fails: stressed DSCR < 1.0 or cash flow < 0");
pin(/dollarBar: 6000,/, "LTR $6,000/yr dollar bar");
pin(/g\.dscrOk && \(g\.dollarOk \|\| g\.cocOk\) && g\.cfPositive && survives/, "LTR strongest verdict gates");
pin(/const sArv = arv \* 0\.95;/, "BRRRR ARV −5%");
pin(/stressSurvives = \(stressedDscr === null \|\| stressedDscr >= 1\.0\) && sCapitalLeftPct <= 50;/, "BRRRR Fails: DSCR < 1.0 or > 50% left in");
pin(/stressedDscr >= rules\.mosStrong\) && sCapitalLeftPct <= 25/, "BRRRR Strong: ≤ 25% left in");
pin(/d >= hotDscr && rec >= 75 && cf > 0 && survives/, "BRRRR strongest verdict: DSCR 1.25, 75% recovered, CF > 0");
// RE-PINNED 2026-12-26 (owner ruling: "Do not automatically classify a deal as NOT A DEAL solely because additional capital is
// required at refinance"): a refinance below the payoff is no longer a break on its own; no refinance loan at all still is. The
// BRRRR page's "When does DealFit say a BRRRR breaks?" answer was reworded to match (aspire05 W1e pins it in both places).
pin(/const hardFail = !coversDebt \|\| m\.refiLoan <= 0 \|\| m\.equityCreated <= 0;/, "BRRRR breaks conditions");
pin(/Risk floors \+ haircuts are FIXED nationwide constants \(not user-editable\)/, "haircuts are fixed, not user-editable");
// RE-PINNED 2026-12-21 (owner ruling in the phone audit, STR-07: "I would like to add a stress test to short-term rentals.
// It's arguably more important there than elsewhere"): the STR engine now HAS a stress test, and the pages say so. The pins
// below are the haircuts and grades the pages quote. Also re-pinned (STR-15 / RF-10): cash-on-cash is on ALL the cash in —
// down payment, furnishing, repairs, loan points and closing costs — as Long-Term has always counted points and closing.
ok(/export const STR_STRESS = \{ occPts: 0\.05, revenue: 0\.95, costs: 1\.10, ratePts: 0\.005, strongDscr: 1\.15 \};/.test(str), "D STR stress test: occupancy −5 pts, nightly rate −5%, costs +10%, rate +0.5 pt; strong at stressed DSCR 1.15 (pages say so)");
ok(/const survives = s\.cashflow >= 0;/.test(str) && /if \(cls === 'hot' && stressNote\) \{\n\s+cls = 'warm';/.test(str), "D STR: a deal that loses money under stress is not graded strong");
ok(/coc >= tgtCoc && capRate >= 6/.test(str), "D STR strongest verdict: CoC ≥ target and cap rate ≥ 6%");
ok(/const downAmt\s+= price \* down \+ furnish \+ \(\+rehab \|\| 0\) \+ pointsAmt \+ closingAmt;/.test(str), "D STR cash-on-cash basis = down payment + furnishing + repairs + points + closing costs");
// No analyzer requires sign-in (pages say "No account needed to run an analysis").
for (const f of ["flip.js", "ltr.js", "brrr.js", "rental.js"]) ok(!/isSignedIn|getSession|requireAuth/.test(src("docs/src/js/" + f)), `D ${f} runs without sign-in`);
{ // …and neither do main.js's Validated wrappers that the Analyze buttons call.
  const m = src("docs/src/js/main.js");
  for (const fn of ["analyzeFlipValidated", "analyzeRentalValidated", "analyzeLtrValidated", "analyzeBrrrValidated"]) {
    const i = m.indexOf(`function ${fn}()`);
    const end = i < 0 ? -1 : m.slice(i).search(/\r?\n\}\r?\n/);   // checkouts may be CRLF
    const body = i < 0 || end < 0 ? "" : m.slice(i, i + end);
    ok(body.length > 0 && !/isSignedIn|getSession|requireAuth|getActiveTier/.test(body), `D ${fn} has no sign-in or tier gate`);
  }
}
// The flip "Strong" bar the pages quote depends on the analyzer's target default
// (review R1-F1): finance.js's $25,000 no-target branch is unreachable from the UI.
ok(/const target = parseComma\(document\.getElementById\('f-target'\)\.value\) \|\| 40000;/.test(src("docs/src/js/flip.js")) &&
   /id="f-target"[^>]*value="40,000"/.test(src("docs/index.html")), "D flip Min Profit Target defaults to $40,000 (analyzer + shell)");
// Review R2-1: a selected market pre-fills an unedited target (~9% of median ARV), which is why the pages say
// "pre-filled from your market" rather than quoting one dollar figure.
ok(/const target = Math\.max\(10000, Math\.round\(\(m\.medianArv \|\| 300000\) \* 0\.09 \/ 1000\) \* 1000\);/.test(src("docs/src/js/flip.js")) &&
   /if \(targetEl && !targetEl\.dataset\.userEdited\) \{\s+targetEl\.value = target\.toLocaleString\(\);/.test(src("docs/src/js/flip.js")),
   "D flip market preset pre-fills an unedited target from median ARV");

console.log("— §F page text carries the pinned numbers (review R1-F7) —");
const pageVis = (slug) => visibleText(src(`docs/${slug}/index.html`));
const has = (slug, list) => { const v = pageVis(slug); for (const t of list) ok(v.includes(t), `F /${slug}/ states "${t}"`); };
has("fix-and-flip-calculator", ["ARV −5%, rehab +10% and one extra month of holding", "pre-filled from your market, or $40,000 by default",
  "at least $50,000 or your target", "ROI is at least 15%", "70% of the after-repair value minus the repair budget", "uses 75% instead", "below $0"]);
has("risk-evaluation", ["ARV −5%, rehab +10%, +1 month of holding", "half of your minimum profit target, which DealFit pre-fills from your market", "Rent −5%, vacancy +3 points, rate +0.5 points",
  "vacancy +5 points or one fully vacant unit, whichever is higher", "at least 1.15 on 1–4 units or 1.20 on 5–8 units", "no more than 25% of your cash left in",
  "more than 50% of your cash stays in the deal", "Stressed DSCR is below 1.0"]);
has("dscr-calculator", ["Rent −5%, vacancy +3 points, rate +0.5 points", "vacancy +5 points or one fully vacant unit, whichever is higher",
  "stressed DSCR of 1.15 or more", "stressed DSCR of 1.20 or more", "DSCR of at least 1.25", "at least $6,000 a year of cash flow"]);
has("brrrr-calculator", ["ARV −5%", "rent −5%", "vacancy also rises by 5 points or to one fully vacant unit, whichever is higher",
  "at least 1.15 (1.20 on 5–8 units)", "no more than 25% of your cash left in", "more than 50% of your cash left in the deal",
  "DSCR of at least 1.25, at least 75% of your cash recovered"]);
has("short-term-rental-calculator", ["occupancy 5 points lower, the nightly rate 5% lower", "10% higher, and the interest rate half a point higher", "stressed DSCR is 1.15 or more", "cap rate of at least 6%"]);   // re-pinned 2026-12-21: see §D
for (const p of PAGES) ok(!/floored at one fully vacant unit|\$25,000 when no target|rate \+0\.5%|\$20,000 at the default/.test(pageVis(p.slug) + src(`docs/${p.slug}/index.html`)), `F /${p.slug}/ carries none of the corrected R1 wordings`);

console.log("— §E compliance wording —");
const BANNED = /pre-?approv|approved for|guarantee|qualif(y|ies|ied) for|we lend|our loans|lowest rate|best rate|better rate|beat your lender|NMLS|licensed lender|lender-ready|risk-free|eliminate (the )?risk|safe investment|funding priority/i;
for (const p of PAGES) {
  const vis = visibleText(src(`docs/${p.slug}/index.html`));
  ok(vis.includes("Clear Path Capital is a broker, not a lender"), `E1 /${p.slug}/ states broker, not lender`);
  ok(/results are estimates/.test(vis) && /not an appraisal, a loan offer, or financial, tax or legal advice/.test(vis), `E2 /${p.slug}/ carries the estimate disclaimer`);
  ok(/business-purpose, non-owner-occupied/.test(vis), `E3 /${p.slug}/ says business-purpose, non-owner-occupied`);
  const m = vis.match(BANNED);
  ok(!m, `E4 /${p.slug}/ has no lending/approval/guarantee language${m ? ` (found "${m[0]}")` : ""}`);
  const cpc = hrefs(src(`docs/${p.slug}/index.html`)).filter((h) => /^https:\/\/clearpathcapfunding\.com/.test(h));
  ok(cpc.length >= 1 && cpc.every((h) => h === "https://clearpathcapfunding.com/?src=dealscreener"), `E5 /${p.slug}/ CPC links all carry ?src=dealscreener on the homepage (CPC reads src only there)`);
  ok(/free on every DealFit plan/.test(vis) && /not an application or a commitment from any lender/.test(vis), `E6 /${p.slug}/ funding path: free on every plan, not an application`);
}
// Review R1-F7: the scan also covers what search engines and AI answers quote —
// title, meta + OG descriptions and JSON-LD — on every page including the app
// shell, plus the new Field Guide block (the shell's older upgrade copy is out of scope).
for (const p of ALL) {
  const html = src(p.file);
  const meta = [(html.match(/<title>([^<]+)<\/title>/) || [])[1], metaContent(html, "name", "description"),
    metaContent(html, "property", "og:title"), metaContent(html, "property", "og:description"),
    ...[...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((x) => x[1])].join(" ");
  const m = decode(meta).match(BANNED);
  ok(!m, `E7 ${p.file} metadata + JSON-LD free of banned language${m ? ` (found "${m[0]}")` : ""}`);
}
{
  const i = app.indexOf("<!-- ── FREE: How DealFit evaluates risk");
  const end = i < 0 ? -1 : app.slice(i).search(/<\/div>\r?\n    <\/div>\r?\n/);   // review R2-2: CRLF-safe; never slice to EOF
  const block = i < 0 || end < 0 ? "" : visibleText(app.slice(i, i + end));
  ok(block.length > 40 && !BANNED.test(block), "E8 app-shell Field Guide risk block is free of banned language");
  ok([metaContent(app, "name", "description"), metaContent(app, "property", "og:description")]
       .every((d) => /flip, rental and BRRRR include a built-in stress test/i.test(d || "") && !/calculators,? with built-in stress tests/i.test(d || "")),
     "E9 app-shell descriptions never attach the stress test to the short-term rental calculator");
}

// ─── W. Wave 2 (2026-11-22): F4 / F5 wording and F6 lender-readiness wording ───
// F6: no user-facing app string may call a deal or a figure "lender-ready",
// "fundable" or a "lender bar" — those read as an approval or qualification
// signal. Comments are stripped first (they may explain the old rule).
{
  const code = (rel) => src(rel).replace(/\/\*[\s\S]*?\*\//g, "").replace(/<!--[\s\S]*?-->/g, "")
    .split(/\r?\n/).filter((l) => !/^\s*\/\//.test(l)).map((l) => l.replace(/\s\/\/\s.*$/, "")).join("\n");
  const F6 = /lender[-\s]?ready|fundable|lender bar|clears (the )?(typical [\d.–]+ )?underwriting|best[-\s]pricing|screener confirms/i;   // review L1: "clears underwriting" reads as passing a lender
  for (const rel of ["docs/index.html", "docs/shared.html", "docs/privacy.html", "docs/terms.html",
                     ...readdirSync(join(root, "docs/src/js")).filter((f) => f.endsWith(".js")).map((f) => "docs/src/js/" + f)]) {
    const m = code(rel).match(F6);
    ok(!m, `W1 ${rel} has no lender-readiness wording outside comments${m ? ` (found "${m[0]}")` : ""}`);
  }
  const fin = src("docs/src/js/finance.js");
  ok(/"Strong Small-Multifamily — Clears Every DealFit Bar" : "Strong Rental — Clears Every DealFit Bar"/.test(fin),
     "W2 the strongest LTR verdict names DealFit's own bars, not a lender");
  ok(/\(band === '5-8' \? "the small-multifamily floor" : "DealFit's DSCR bar"\)/.test(fin) && !/: "underwriting"\)/.test(fin),
     "W2b the strongest LTR verdict line says it clears DealFit's DSCR bar, never 'clears underwriting' (review L1)");
  ok(/Each lever on its own would bring this deal to <strong>' \+ \(g\.hotLabel \|\| 'the strongest verdict'\)/.test(src("docs/src/js/main.js")),
     "W3 the guidance fallback label is DealFit's strongest verdict");
  // RE-PINNED in Commercial C1 (review R1-7): the Pro line "Unlimited exports + shareable deal summaries" implied
  // Investor exports are metered (nothing meters them). Same intent, pinned on the Investor summary line.
  ok(/Export a clean deal summary to send a partner or lender/.test(app) && !/lender[- ]ready/i.test(app), "W4 the paid-tier list sells deal summaries, never lender readiness");
  // F4: the flip target is $40,000 by default (index.html value), and the market pre-fill replaces it.
  const flipPage = src("docs/fix-and-flip-calculator/index.html");
  ok(/id="f-target"[^>]*value="40,000"/.test(app), "W5 the flip minimum-profit target input defaults to 40,000");
  ok(!/no market (is )?selected/.test(flipPage) && (flipPage.match(/\$40,000 by default/g) || []).length === 3,
     "W6 the flip page says $40,000 by default (FAQ JSON-LD, FAQ text, table) and never 'no market selected'");
  // F5: a stressed flip profit of exactly $0 grades Tight, so Tight is "breaks even or better".
  ok(/stressedProfit < 0 \? 'fails' : stressedProfit >= strongBar \? 'strong' : 'tight'/.test(fin),
     "W7 engine: flip Fails only below $0 stressed profit (so $0 is Tight)");
  ok(/Breaks even or better under stress, but with a thin cushion/.test(flipPage) && !/Still profitable under stress/.test(flipPage),
     "W8 the flip page's Tight row matches the engine at exactly $0");
  const risk = src("docs/risk-evaluation/index.html");
  ok(/the deal does not survive the stress test, by the rule for its strategy in the &ldquo;Fails when&rdquo; column above/.test(risk)
     && !/a modest downside turns the deal negative/.test(risk),
     "W9 the risk page's Fails line defers to each strategy's own rule (BRRRR can fail on cash left in)");
}

// ─── X. Wave 3 (2026-11-22): no unsupported generalized lender claims ─────────
// A lender-norm statement ("most private lenders want…", a "typical terms"
// rate range) is a market claim DealFit cannot support. The Field Guide states
// DealFit's OWN figures instead, and each one is pinned to the code it describes.
{
  const guide = app.replace(/<!--[\s\S]*?-->/g, "");
  const LENDER_NORM = /(most|many|typical) (private |DSCR |hard-money )?(lenders?|cash-out) (want|look for|require|expect|needs?)|lenders? (typically|usually|verify|care about|may require|can offer)|typical (private money terms|hard-money)|Rate: 8–12%|industry standard|standard DSCR cash-out|lenders don.t count|ratio a rental lender|conventional (loans run|financing)|typical 1\.20–1\.25|~1\.2[05]|lender floor|funding screen flags/i;
  const m = guide.match(LENDER_NORM);
  ok(!m, `X1 the app shell states no generalized lender requirement or typical-terms range${m ? ` (found "${m[0]}")` : ""}`);
  const stripJs = (rel) => src(rel).replace(/\/\*[\s\S]*?\*\//g, "").split(/\r?\n/).filter((l) => !/^\s*\/\//.test(l)).map((l) => l.replace(/\s\/\/\s.*$/, "")).join("\n");
  for (const rel of [...readdirSync(join(root, "docs/src/js")).filter((f) => f.endsWith(".js")).map((f) => "docs/src/js/" + f),
                     ...PAGES.map((p) => `docs/${p.slug}/index.html`)]) {
    const mm = (rel.endsWith(".js") ? stripJs(rel) : src(rel)).match(LENDER_NORM);
    ok(!mm, `X1b ${rel} states no generalized lender requirement${mm ? ` (found "${mm[0]}")` : ""}`);
  }
  const funding = src("docs/src/js/funding.js");
  const flipJs = src("docs/src/js/flip.js"), cpJs = src("docs/src/js/clearpath.js"), fmtJs = src("docs/src/js/format.js");
  ok(/cls: financed \? cClass\(75 - ltvVal, 15, 5\) : 'neutral'/.test(flipJs)
     && /export function cClass\(v, good, ok\) \{ return v >= good \? 'good' : v >= ok \? 'warn' : 'bad'; \}/.test(fmtJs)
     && /DealFit's LTV tile turns amber above 60% and red above 70% loan-to-ARV/.test(guide),
     "X2 the LTV note states the tile's real thresholds (amber > 60%, red > 70%: cClass(75 - ltv, 15, 5))");
  ok(/const maxBox = Math\.round\(Math\.min\(0\.90 \* cost, r\.arv \? 0\.70 \* r\.arv : Infinity\)\);/.test(cpJs)
     && /const gateLoan = rawLoan !== undefined \? Math\.min\(rawLoan, maxBox\) : maxBox;/.test(cpJs)
     && /When it checks whether a flip can go to Clear Path, it sizes the loan at no more than 70% of ARV and 90% of total cost/.test(guide)
     && !/flags (a loan|anything) above/.test(guide),
     "X2b the handoff note says DealFit SIZES the gate loan at min(70% ARV, 90% cost) (clearpath.js maxBox/gateLoan) and never claims it flags an over-limit loan");
  ok(/DealFit shows the figure but does not grade it/.test(guide) && !/ltc/i.test((flipJs.match(/cls: [^\n]*ltc[^\n]*/i) || [""])[0]),
     "X2c the LTC note says DealFit does not grade LTC (no colour class keyed on it in flip.js)");
  const val = (id) => (app.match(new RegExp(`id="${id}"[^>]*value="([^"]*)"`)) || [])[1];
  ok(val("f-rate") === "10" && val("f-points") === "3" && val("f-hold") === "5"
     && /DealFit's starting financing assumptions<\/div>\s*<div class="gi-val">Rate: 10% · Points: 3 · Hold: 5 mo — edit them for your deal<\/div>/.test(guide),
     "X3 the Field Guide's starting assumptions equal the flip inputs' defaults (rate 10, points 3, hold 5)");
  ok(/DealFit starts at 10%, modelled interest-only/.test(guide) && /const loanInt  = financed \? loan \* \(rate \/ 12\) \* hold : 0;/.test(src("docs/src/js/finance.js")),
     "X8a the flip rate hint (10%, interest-only) matches the default and the interest-only carry");
  ok(val("v-down") === "20" && /DealFit starts at 20%; use the down payment your lender quotes\. Clear Path/.test(guide)
     // Re-pinned 2026-12-21 (owner phone audit, STR-01 / STR-05): the note shows once, in Guide mode only. The Guide-off copy was
     // removed: with Guide off a field carries no note or one short line, and Guide on adds the explanation.
     && val("v-interest-rate") === "6.75" && (guide.match(/DealFit starts at 6\.75%\. Rates and costs are planning estimates\. Actual lender terms may vary\./g) || []).length === 1,
     "X8b the STR down-payment (20) and rate (6.75) hints quote the STR input defaults");
  ok(val("b-season") === "6" && /seasoningMonthsLow:\s+6,/.test(src("docs/src/js/markets.js"))
     && /DealFit flags seasoning under 6 months/.test(guide) && /Seasoning is under 6 months — confirm what your refinance lender requires/.test(src("docs/src/js/brrr.js")),
     "X8c the seasoning hint and BRRRR warning match DealFit's own 6-month threshold");
  ok(/'5-8':\{maxLtv:0\.75,down:25,/.test(src("docs/src/js/finance.js")) && /DealFit starts at 20% \(25% for 5–8 units\)/.test(guide),
     "X8d the LTR down-payment hint names the 5–8 band's 25% default (BAND_RULES)");
  ok(val("l-down") === "20" && /DealFit starts at 20% \(25% for 5–8 units\); use the down payment your lender quotes/.test(guide)
     && val("b-refiltv") === "75" && /DealFit starts at 75%; use the LTV your refinance lender quotes/.test(guide),
     "X4 the LTR down-payment and BRRRR refi-LTV hints quote DealFit's own input defaults (20, 75)");
  const finX = src("docs/src/js/finance.js");
  ok(/const cashFlowYr = NOI - debtYr - capexRes;/.test(finX) && /DealFit deducts it below NOI, so it lowers cash flow but not DSCR/.test(guide),
     "X5 the CapEx hint matches the engine (reserve below NOI: cash flow only)");
  ok(/const maxOffer = arv \* \(self \? 0\.75 : 0\.70\) - rep;/.test(finX) && /With Self-Renovating turned on, DealFit uses 75% instead/.test(guide),
     "X6 the 70% rule note matches the engine (0.70, or 0.75 when self-renovating)");
  const strPage = src("docs/short-term-rental-calculator/index.html");
  ok(/const dscr\s+= debt > 0 \? noi \/ debt : 0;/.test(src("docs/src/js/strFinance.js"))
     && (strPage.match(/DealFit also shows DSCR — net operating income divided by the loan payment\./g) || []).length === 2
     && !LENDER_NORM.test(strPage),
     "X7 the STR page defines DSCR as the engine computes it (NOI / debt) in FAQ text and JSON-LD, with no lender-norm claim");
}

// ─── Y. Wave 4 (2026-11-22): STR occupancy and property-manager hints state DealFit's own defaults ───
{
  const mainY = src("docs/src/js/main.js"), rentalY = src("docs/src/js/rental.js");
  const valY = (id) => (app.match(new RegExp(`id="${id}"[^>]*value="([^"]*)"`)) || [])[1];
  ok(valY("v-occ") === "65" && /const occ = \+document\.getElementById\('v-occ'\)\?\.value \|\| 65;/.test(mainY)
     // RE-PINNED 2026-12-14 (DF-RF-STR, Rapid Fire's Short-Term path; tests/rfstr): the midpoint moved into strMarketStart, which setRentalPreset calls (one helper for the analyzer and Rapid Fire)
     && /occPct: Math\.round\(\(\(m\.occLow \|\| 0\.55\) \+ \(m\.occHigh \|\| 0\.65\)\) \/ 2 \* 100\),/.test(rentalY) && /const occ = strMarketStart\(slug\)\.occPct;/.test(rentalY)
     && /if \(occEl && !occEl\.dataset\.userEdited\) occEl\.value = occ;/.test(rentalY)
     && /DealFit starts at 65%; picking a market sets it to the middle of that market's range in DealFit's data, unless you've changed it\./.test(mainY),
     "Y1 the occupancy hint states DealFit's 65% default and the market-midpoint preset (rental.js), not an industry range");
  // Re-pinned 2026-12-21 (owner phone audit, STR-11): the Short-Term starting fee is 20%. 8% is a long-term manager's fee, and it
  // overstated short-term returns. Still DealFit's own stated starting figure, not an industry claim.
  ok(/if \(!pmInput\.value \|\| \+pmInput\.value === 0\) pmInput\.value = 20;/.test(mainY)
     && /Hired manager's fee, % of booked revenue\. DealFit starts at 20%; use your manager's quote\./.test(app),
     "Y2 the property-manager hint states DealFit's 20% hired-manager starting fee for a short-term rental (main.js updateSelfManage)");
  const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/<!--[\s\S]*?-->/g, "").split(/\n/).filter((l) => !/^\s*\/\//.test(l)).join("\n");
  const INDUSTRY = /markets typically run|Typical range:/i;
  ok(!INDUSTRY.test(strip(app)) && !INDUSTRY.test(strip(mainY)), "Y3 no 'markets typically run' / 'Typical range:' industry norm in the shell or main.js");
}

// ── Z — plan copy never claims unlimited saves (Commercial C1 follow-up, agreed with Organic Growth) ──
// Every tier holds the same 25 saved deals (storage.js PIPELINE_ALLOWANCE). The risk-evaluation FAQ
// answer (FAQPage JSON-LD + visible text) said "unlimited pipeline saves and exports"; it now matches
// the homepage offer. A9 keeps the JSON-LD answer visible verbatim.
{
  for (const p of ALL) {
    const h = src(p.file);
    ok(!/unlimited pipeline/i.test(h) && !/unlimited[^.;]*saves/i.test(h), `Z1 ${p.file}: no "unlimited pipeline" / unlimited … saves claim`);
  }
  const re = src("docs/risk-evaluation/index.html");
  const SENT = "Paid plans add more markets, market data, and shareable deal summaries; they never change access to financing from Clear Path Capital.";
  ok(re.split(SENT).length - 1 === 2, "Z2 risk-evaluation carries the corrected plan sentence in the FAQPage JSON-LD and the visible answer");
  ok(/PIPELINE_ALLOWANCE = 25;/.test(src("docs/src/js/storage.js")), "Z3 the saved-deal allowance the copy relies on is still one uniform 25");
}

console.log(`seo: ${pass} passed, ${fail} failed`);
if (fail) { for (const f of fails) console.log("  ✗ " + f); process.exit(1); }
