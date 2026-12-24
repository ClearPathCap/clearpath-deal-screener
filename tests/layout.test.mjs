// Nav-lock layout invariants — regression guard for a bug fixed repeatedly.
// Run: node tests/layout.test.mjs
//
// THE BUG (last root-caused 2026-08-15, live-measured at top:26px): the sticky
// tab nav pinned 26px below the viewport top for every user, letting the
// util-bar (auth chip / share / install) show through the gap and then slide
// under the opaque nav. Cause: styles.css carried an UNCONDITIONAL sibling rule
// `.dev-mode-banner+.nav{top:26px}` — the banner div is always in the DOM and
// CSS adjacency matches display:none elements too, so a dev-mode-only offset
// applied globally. The offset is now gated on the banner's `hidden` attribute.
//
// These assertions pin every load-bearing piece of that fix. If you need to
// change the header/nav layout, change these pins IN THE SAME COMMIT with the
// reasoning — do not delete them to make the suite pass.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const here = dirname(fileURLToPath(import.meta.url));
const src = (rel) => readFileSync(join(here, "..", rel), "utf8");

let pass = 0, fail = 0;
const fails = [];
const ok = (label, v) => { if (v) pass++; else { fail++; fails.push(label); } };

const css = src("docs/src/css/styles.css");
const html = src("docs/index.html");
const mainJs = src("docs/src/js/main.js");

// 1. The nav is sticky and locked to the very top of the viewport.
// RE-PINNED in the design-system wave commit (same-commit law, reasoning here):
// the top tab strip (.nav) became ONE compact app bar (.appbar — brand + auth
// chip + share + install), and primary navigation moved to a fixed bottom tab
// bar (.tabbar). The sticky element at the top is now the app bar, so every
// nav-lock invariant below moves to it UNCHANGED in substance: sticky, top:0,
// opaque, above content, first in <body>, and no selector may offset it.
const navRule = (css.match(/\.appbar\{[^}]*\}/) || [""])[0];
ok("nav rule exists", navRule.length > 0);
ok("nav is position:sticky", /position:sticky/.test(navRule));
ok("nav locks at top:0", /(^|;)top:0(;|})/.test(navRule.slice(7)));
ok("nav has an opaque background (content must not bleed through)", /background:var\(--bg\)/.test(navRule));
ok("nav z-index above page content", /z-index:(1[0-9]|[2-9][0-9])/.test(navRule));

// 2–4. RE-PINNED in the Wave 5 commit (same-commit law, reasoning here): the
//    dev banner — the ONLY element that ever justified a nav offset — was
//    removed entirely with the tier-mutating dev tooling (SR-3 / plan v1.1
//    C-2). The gate pins below are replaced by ABSENCE pins, which protect the
//    nav-lock invariant more strongly: with no banner and no sibling rule, no
//    state can offset the nav at all. If a future banner-like element returns,
//    these pins force the same-commit re-derivation this suite's header demands.
ok("no dev-banner selector remains anywhere in CSS", !/\.dev-mode-banner/.test(css));
ok("no sibling rule offsets the nav (any selector)", !/\+\s*\.(nav|appbar)\s*\{/.test(css));
ok("no dev-banner element remains in the DOM", !/dev-mode-banner/.test(html));
ok("the nav is the first element inside <body> (nothing can sit above it)",
   /^(\s|<!--[\s\S]*?-->)*<header class="appbar">/.test(html.slice(html.indexOf("<body>") + 6)));
// The safe-area inset is padding INSIDE the bar, never a top offset.
ok("the app bar carries the safe-area inset as padding, not as an offset",
   /padding:var\(--safe-top\)/.test(navRule) && !/(^|;|\{)top:(var|env|calc)/.test(navRule));
// The bottom tab bar is the primary navigation: fixed to the bottom inside the
// 500px app column, the safe-area inset inside it, above page content and
// below sheets; it keeps the .nav-btn/data-tab/showPage contract.
const tabRule = (css.match(/\.tabbar\{[^}]*\}/) || [""])[0];
ok("tab bar is fixed to the bottom of the viewport", /position:fixed;bottom:0/.test(tabRule));
ok("tab bar stays inside the 500px app column", /max-width:500px/.test(tabRule));
ok("tab bar pads for the home indicator (safe area inside the bar)", /var\(--safe-bottom\)/.test(tabRule));
ok("tab bar layers above content and below sheets", /z-index:30/.test(tabRule) && /\.modal-backdrop\{[^}]*z-index:100/.test(css));
ok("the four primary tabs keep the showPage contract",
   ['flip', 'rental', 'pipeline', 'guide'].every(t => new RegExp('<button class="nav-btn[^"]*" data-tab="' + t + '"[^>]*onclick="showPage\\(\'' + t + '\',this\\)"').test(html)));
ok("page content clears the fixed tab bar", /body\{[^}]*padding-bottom:calc\(var\(--tabbar-h\) \+ var\(--safe-bottom\)/.test(css));
// 3.5.13 (Aaron's Android test, 2026-12-23: the tab bar and the picker's last row sat UNDER the phone's button bar). The Android app shell
// (Capacitor 8 System Bars, its default "css" handling) sets --safe-area-inset-* on the page because the web engine reports 0 for the button bar
// on Android 10 to 14. --safe-top / --safe-bottom read that value first and fall back to env(); on the web the shell's variables are unset,
// so nothing changes there. No rule may read the bottom inset from env() directly any more.
ok("the safe-area variables read the app shell's value first, then env()",
   /--safe-top:var\(--safe-area-inset-top,env\(safe-area-inset-top,0px\)\);--safe-bottom:var\(--safe-area-inset-bottom,env\(safe-area-inset-bottom,0px\)\);/.test(css));
ok("no rule reads the bottom inset from env() directly", (css.match(/env\(safe-area-inset-bottom/g) || []).length === 1);
// A long market name ("Fort Lauderdale") wraps inside its button; nowrap cut its first letter off at the app's larger text.
{ const last = (css.match(/(^|[}\s])\.market-slot\{[^}]*\}/g) || []).pop() || "";
  ok("a long market name wraps instead of being cut off", /white-space:normal/.test(last) && /overflow-wrap:anywhere/.test(last) && /height:auto/.test(last) && /min-height:var\(--tap\)/.test(last)); }
// Pages without the app bar (shared deal, Terms, Privacy, delete account): in the app a strip of page colour covers the status-bar and button-bar zones.
ok("pages without the app bar cover the status-bar and button-bar zones", /\.legal-body::before,\.shared-wrap::before\{top:0;height:var\(--safe-top\)\}/.test(css) && /\.legal-body::after,\.shared-wrap::after\{bottom:0;height:var\(--safe-bottom\)\}/.test(css) && /\.legal-topbar\{top:var\(--safe-top\)\}/.test(css));
ok("the shared-deal page carries the cover strips on its wrapper", /<div class="shared-wrap">/.test(src("docs/shared.html")));
// Account sheet: "Sign out" acts at once and sat as a full-width strip over the top of "Delete account"; a high tap signed the owner out (Android pass, 2026-12-23).
ok("Sign out is only as wide as its words and Delete account sits clear of it", /\.redeem-label \.sign-out-link\{display:flex;width:max-content;margin-top:6px\}/.test(css) && /\.del-entry\{margin-top:20px\}/.test(css));
ok("no banner JS remains in main.js", !/dev-mode-banner|updateDevModeIndicator\(/.test(mainJs.replace(/\/\/[^\n]*/g, "")));

// 5. The util-bar stays in normal flow — it must scroll under the locked nav,
//    never float over it or the wordmark row (Round 2 #3 stays honored).
//    Design-system wave: the util-bar is now the app bar's action group — still
//    unpositioned (the bar itself is the sticky element) and still separate
//    from the wordmark.
const utilRule = (css.match(/\.util-bar\{[^}]*\}/) || [""])[0];
ok("util-bar rule exists", utilRule.length > 0);
ok("util-bar is not positioned (static flow)", !/position:/.test(utilRule));

// ─── 6. D-1 P1-B · narrow-screen ergonomics of the shared modal ──────────────
// Two defects in the same component, both only visible on a phone:
//   (a) the auth fields inherited the shared 13px input size. iOS Safari zooms
//       the whole page whenever a focused input renders below 16px, throwing the
//       visitor into a magnified, horizontally-scrolled page mid-sign-in.
//   (b) the plan comparison held its two 1fr columns at every width, leaving
//       ~120px of content per card on a 375px phone.
// The behavioural half of D-1 P1-B lives in tests/modalauth.test.mjs; these are
// the CSS invariants, pinned here because this suite already owns "layout rules
// that regressed once and must not regress again."
const mobileBlock = (css.match(/@media \(max-width:480px\)\{[\s\S]*?\n\}/) || [""])[0];
ok("a narrow-screen block exists at the ruled ~480px breakpoint", mobileBlock.length > 0);
ok("plan cards stack below the breakpoint (single column)",
   /\.tier-compare\{grid-template-columns:1fr\}/.test(mobileBlock));
ok("the auth email field renders at >=16px below the breakpoint",
   /#signin-email[^{]*\{[^}]*font-size:(1[6-9]|[2-9][0-9])px/.test(mobileBlock));
ok("the one-time-code field is raised with it (same flow, same zoom trigger)",
   /#signin-code[^{]*\{[^}]*font-size:(1[6-9]|[2-9][0-9])px/.test(mobileBlock)
   || /#signin-email,#signin-code\{font-size:(1[6-9]|[2-9][0-9])px\}/.test(mobileBlock));

// The zoom fix must NEVER be bought by disabling the visitor's own zoom.
const viewportTag = (html.match(/<meta name="viewport"[^>]*>/) || [""])[0];
ok("a viewport meta tag exists", viewportTag.length > 0);
ok("pinch zoom is not disabled (no maximum-scale)", !/maximum-scale/i.test(viewportTag));
ok("pinch zoom is not disabled (no user-scalable=no)", !/user-scalable\s*=\s*(no|0)/i.test(viewportTag));
ok("no stylesheet rule disables touch zoom either", !/touch-action:\s*(none|pan-x|pan-y)/.test(css));

// Desktop must keep the two-column comparison and the fixed-width action.
ok("the desktop comparison is still a two-column grid",
   /\.tier-compare\{display:grid;grid-template-columns:1fr 1fr/.test(css));
ok("the desktop auth action keeps its fixed width", /\.btn-redeem-fixed\{flex:0 0 150px\}/.test(css));
// Measured at 375px: side by side, the 150px action left 112px of text width
// for a 133px placeholder. The row wraps instead, giving the field full width.
ok("the narrow-screen auth row wraps so the email field gets full width",
   /#signin-email-step,#signin-code-step\{flex-wrap:wrap\}/.test(mobileBlock));
ok("the narrow-screen auth field spans the row", /#signin-email,#signin-code\{flex:1 1 100%\}/.test(mobileBlock));
ok("the narrow-screen auth action spans the row (full-width primary CTA)",
   /\.btn-redeem-fixed\{flex:1 1 100%\}/.test(mobileBlock));
ok("the fixed-width action is a class, not an inline style (so the media query can win)",
   !/style="flex:0 0 150px"/.test(html) && (html.match(/btn-redeem btn-redeem-fixed/g) || []).length === 2);

// The signed-out reorder must be a DOM move, never CSS `order`: flex order
// repaints boxes but leaves tab order and screen-reader order on the source
// sequence, which would put the Subscribe buttons ahead of the free controls
// for precisely the visitors least able to skip past them.
ok("the modal is not reordered with CSS order", !/\.modal-upgrade[^{]*\{[^}]*order:/.test(css));
ok("no account-first rule fakes the order visually", !/\.account-first[^{]*\{[^}]*(order:|flex-direction:column-reverse)/.test(css));
ok("the reorder is performed in the DOM", /insertBefore\(account, anchor\)/.test(mainJs));
ok("the modal shell carries a stable hook for the account-first state",
   /id="upgrade-modal-body"/.test(html) && /classList\?\.toggle/.test(mainJs));

// ─── 7. D-1 P2-3 · phone-sized deal inputs must not trigger iOS zoom ─────────
// The shared input rule renders deal fields at 14px and the deal-name row at
// 13px; iOS Safari zooms the page on focus below 16px. The bound covers phones
// in BOTH orientations (932px is the widest common phone landscape) and stops
// short of desktop viewports.
const dealBlock = (css.match(/@media \(max-width:932px\)\{[\s\S]*?\n\}/) || [""])[0];
ok("a phone-sized block exists covering portrait AND landscape widths", dealBlock.length > 0);
ok("deal text inputs reach >=16px on phone widths",
   /\.page input\[type=text\]/.test(dealBlock) && /font-size:16px/.test(dealBlock));
ok("deal numeric inputs reach >=16px on phone widths", /\.page input\[type=number\]/.test(dealBlock));
ok("deal tel inputs reach >=16px on phone widths", /\.page input\[type=tel\]/.test(dealBlock));
ok("deal selects reach >=16px (a <select> zooms on focus too)", /\.page select/.test(dealBlock));
ok("deal textareas reach >=16px", /\.page textarea/.test(dealBlock));
ok("the rule is scoped to .page, so modal fields keep their own sizing",
   !/(^|[^.\w])input\[type=text\]\{/.test(dealBlock.replace(/\.page /g, '')));
// Desktop must not be enlarged: the base rules survive unchanged.
ok("the base desktop input size is still 14px",
   /input\[type=number\],select,input\[type=text\],input\[type=tel\],textarea\{[^}]*font-size:14px/.test(css));
ok("the desktop deal-name row is still 13px", /\.save-row input\[type=text\]\{[^}]*font-size:13px\}/.test(css));
ok("the desktop field select is still 14px", /\.field select\{[^}]*font-size:14px/.test(css));
// The zoom fix must never be bought with the viewport (re-pinned for this batch).
ok("P2-3 did not disable pinch zoom (no maximum-scale)", !/maximum-scale/i.test(viewportTag));
ok("P2-3 did not disable pinch zoom (no user-scalable)", !/user-scalable/i.test(viewportTag));
ok("P2-3 introduced no touch-action restriction", !/touch-action:\s*(none|pan-x|pan-y)/.test(css));

// ─── 8. D-1 P2-4 · utility + legal tap targets meet the 24x24 floor ─────────
const tapRule = (css.match(/\.legal-footer a,\.sign-out-link\{[\s\S]*?\}/) || [""])[0];
ok("a shared tap-target rule covers the legal links and Sign out", tapRule.length > 0);
ok("the target floor is at least 24px tall", /min-height:24px/.test(tapRule));
ok("the target floor is at least 24px wide", /min-width:24px/.test(tapRule));
ok("min dimensions can actually apply (the anchor is not inline)", /display:inline-flex/.test(tapRule));
ok("Sign out carries the hook class", /class="sign-out-link"/.test(html));
ok("Sign out still invokes the existing sign-out path", /class="sign-out-link"[^>]*onclick="signOutAccount\(\);return false;"/.test(html));
// Legal links: URLs and labels preserved, opened without displacing an unsaved deal.
ok("the Terms URL is unchanged", /<a href="terms\.html"/.test(html));
ok("the Privacy URL is unchanged", /<a href="privacy\.html"/.test(html));
ok("the visible labels are unchanged", />Terms<\/a>/.test(html) && />Privacy<\/a>/.test(html));
ok("Terms opens in a new tab", /<a href="terms\.html"[^>]*target="_blank"/.test(html));
ok("Privacy opens in a new tab", /<a href="privacy\.html"[^>]*target="_blank"/.test(html));
ok("both legal links sever the opener handle",
   (html.match(/rel="noopener noreferrer"/g) || []).length >= 2
   && /<a href="terms\.html"[^>]*rel="noopener noreferrer"/.test(html)
   && /<a href="privacy\.html"[^>]*rel="noopener noreferrer"/.test(html));
// Every new-tab link must sever the opener handle. `noopener` is the part that
// does that; `noreferrer` additionally strips the Referer header, which the two
// pre-existing CPC links deliberately do NOT do — the funding handoff carries
// its attribution that way, and it is out of scope for this batch. So the law is
// "every target=_blank carries noopener", not "every one carries noreferrer".
const blankLinks = html.match(/<a [^>]*target="_blank"[^>]*>/g) || [];
// POST-IVAN D1-2 (2026-09-27) added ONE: the Ground-Up Construction handoff on the Fix & Flip page. It opens CPC
// with purpose=ground_up, severs the opener, and — like the other CPC links — keeps its referrer attribution.
// seo/n1122 (2026-11-22) added FIVE: the Field Guide's "How DealFit Evaluates Risk" block links the public
// /risk-evaluation/ and four calculator pages. Same-origin explainers, opened in a new tab for the same reason as
// Terms/Privacy — following one must not displace an unsaved deal. Each severs the opener (checked below).
// RE-PINNED wave 2026-12-13 (owner scope addition): ONE more — the Guide tab's "Meet Our Founders" button opens CPC's About
// page (https://clearpathcapfunding.com/about). It severs the opener and, like the other CPC links, keeps its referrer.
// RE-PINNED 2026-12-15 (DF-SIGNIN-NOTICE, Aaron): TWO more, the sign-in notice's Terms and Privacy Policy. A new tab keeps a
// typed email; both sever the opener (tests/signinnotice N3).
ok("every new-tab link exists and is accounted for", blankLinks.length === 13 && blankLinks.some(a => /id="guide-founders-link" href="https:\/\/clearpathcapfunding\.com\/about"/.test(a)));
ok("[seo/n1122] the five Field Guide tool-page links are the new-tab additions",
   ["/risk-evaluation/", "/fix-and-flip-calculator/", "/dscr-calculator/", "/brrrr-calculator/", "/short-term-rental-calculator/"]
     .every(p => blankLinks.some(a => a.includes(`href="${p}"`))));
ok("every new-tab link severs the opener handle",
   blankLinks.every(a => /rel="[^"]*noopener/.test(a)));
ok("[PRESERVATION] the CPC handoff links keep referrer attribution (out of scope)",
   blankLinks.filter(a => /clearpathcapfunding\.com/.test(a)).length === 4   // + the founders link (wave 2026-12-13)
   && blankLinks.filter(a => /clearpathcapfunding\.com/.test(a)).every(a => !/noreferrer/.test(a)));

// ─── 9. UX wave · phone-width pipeline cards + edit affordance ───────────────
// PROVEN on iPhone: verdict badge collided with the deal title in a shared flex
// row; long names squeezed unusably. At ≤480px the header stacks; actions grow
// to touch height. Desktop keeps the side-by-side layout.
// The stylesheet now carries MORE THAN ONE 480px block (P1-B modal + UX-wave
// pipeline) — sweep them all, not just the first.
const all480 = (css.match(/@media \(max-width:480px\)\{[\s\S]*?\n\}/g) || []).join('\n');
ok("phone block stacks the card header (badge leaves the title's row)",
   /\.deal-card-top\{display:block;padding-right:0\}/.test(all480));
ok("the title column clears the expand arrow", /\.deal-card-top > div:first-child\{padding-right:30px\}/.test(all480));
ok("the badge sits on its own line and may wrap",
   /\.deal-badge\{display:inline-block;margin-top:8px;max-width:100%;white-space:normal/.test(all480));
ok("action buttons reach touch height on phones", /\.btn-action\{flex:1 1 46%;min-height:44px\}/.test(all480));
ok("desktop keeps the side-by-side card header",
   /\.deal-card-top\{display:flex;justify-content:space-between/.test(css));
ok("the edit affordance has a primary style", /\.btn-action\.primary\{background:var\(--accent\)/.test(css));

// ─── 10. UX wave · underwriting copy (findings 6/7/8) ────────────────────────
// Beginner-confusing labels renamed; formulas untouched (dealedit.test.mjs pins
// the math). BRRR's single 'Purchase Costs' field is DELIBERATELY not renamed
// this wave — flip-scope per dispatch; consistency ruling deferred to A-Aron.
// RE-PINNED in the design-system wave commit: field labels are sentence case
// (banked UX item 5 — uppercase is reserved for section eyebrows), so the same
// renamed labels read "Buying costs %" / "Selling costs %". Wording unchanged.
ok("flip form says Buying Costs %", /<label for="f-cc1">Buying costs %<\/label>/.test(html));
ok("flip form says Selling Costs %", /<label for="f-cc2">Selling costs %<\/label>/.test(html));
ok("the old flip cost labels are gone",
   !/<label>Purchase Costs %<\/label>/.test(html) && !/<label>Sale Costs %<\/label>/.test(html));
ok("buy-side helper speaks acquisition closing costs", /Acquisition closing costs — attorney\/title/.test(html));
ok("sell-side helper speaks resale\/disposition costs", /Resale \(disposition\) costs — agent commissions/.test(html));
const flipJs = src("docs/src/js/flip.js");
ok("analyzer breakdown rows renamed", /'Buying costs \('/.test(flipJs) && /'Selling costs \('/.test(flipJs));
ok("cash row named by what it is (excludes selling costs)",
   /'Cash invested \(before resale\)' : 'Cash required before resale'/.test(flipJs));
// The old label may legitimately survive in explanatory COMMENTS — the pin
// targets the rendered row form `{ l: ... }`, not prose.
ok("the contradictory old cash label is gone from the rendered rows",
   !/l: [^}]*'Total cash \(all-cash\)'/.test(flipJs.replace(/\/\/[^\n]*/g, '').replace(/l: financed \? 'Cash invested \(before resale\)' : 'Cash required before resale'/, '')));
const pipeJs = src("docs/src/js/pipeline.js");
ok("pipeline total named by what it includes",
   /'Total project cost \(incl\. selling costs\)'/.test(pipeJs) && !/'Total all-in'/.test(pipeJs));
ok("estimator declares itself a planning estimate",
   /A planning estimate from market \$\/sf bands/.test(html) && /Planning estimate range/.test(html));
ok("self-renovating means the LABOR, and a GC/partner doesn't count",
   /perform the renovation labor yourself — hiring a GC or working with a partner doesn't count/.test(html));
ok("repair-band constants untouched by the copy work (finding 8 boundary)",
   /\$12–22\/sf/.test(html) && /\$28–48\/sf/.test(html) && /\$60–95\/sf/.test(html));

// ── REAL-OPERATOR FINAL CORRECTIVE · CSS layout law pins ─────────────────────
// A1/A2 · iOS modal viewport law: dvh sizing where supported (the large-vh
// sizing under dynamic browser chrome was the root cause of BOTH the clipped
// "Choose Your Primary Market" heading and the buried "Not now"), safe-area
// padding on the backdrop, overscroll containment (ONE scrolling surface), and
// a sticky dismissal row on the sign-in/upgrade modal.
ok("A1: modal max-height re-sized in dvh under @supports", /@supports \(height:1dvh\)\{[^{}]*\.modal\{max-height:90dvh\}/.test(css));
ok("A1: market picker re-sized in dvh", /\.modal-picker\{max-height:82dvh\}/.test(css));
ok("A1: vh fallbacks retained for engines without dvh",
   /\.modal\{[^}]*max-height:90vh/.test(css) && /\.modal-picker\{[^}]*max-height:82vh/.test(css));
ok("A1: backdrop padding respects the iOS safe areas",
   /\.modal-backdrop\{\s*padding:calc\(20px \+ env\(safe-area-inset-top\)\)/.test(css));
ok("A2: modal surfaces contain their overscroll (no body-scroll fight)",
   /\.modal,\.modal-picker,\.picker-list\{overscroll-behavior:contain\}/.test(css));
ok("A2: the sign-in modal's dismissal row is sticky — 'Not now' always reachable",
   /\.modal-upgrade \.modal-actions\{position:sticky;bottom:-22px/.test(css) &&
   /background:var\(--surface\)/.test((css.match(/\.modal-upgrade \.modal-actions\{[^}]*\}/) || [""])[0]));
ok("A2: no brittle pixel offsets were introduced for the iOS chrome",
   !/padding-top:\s*(44|47|50|59)px/.test(css.slice(css.indexOf("REAL-OPERATOR FINAL CORRECTIVE"))));

// B · pipeline card header keys on AVAILABLE CARD WIDTH, not viewport width.
ok("B: deal cards are inline-size query containers", /\.deal-card\{container-type:inline-size\}/.test(css));
const cq = (css.match(/@container \(max-width:620px\)\{[\s\S]*?\n\}/) || [""])[0];
ok("B: the container block stacks the header (title full row, badge beneath)",
   /\.deal-card-top\{display:block;padding-right:0\}/.test(cq) &&
   /\.deal-badge\{display:inline-block;margin-top:8px/.test(cq));
ok("B: the container block mirrors the proven phone rules (stats/actions/rows)",
   /\.deal-stat \.dsv\{font-size:15px\}/.test(cq) && /\.btn-action\{flex:1 1 46%;min-height:44px\}/.test(cq) &&
   /\.detail-row \.dv\{text-align:right\}/.test(cq));
ok("B: the 480px viewport block SURVIVES as the no-container-query fallback",
   /@media \(max-width:480px\)\{\s*\.deal-card-top\{display:block;padding-right:0\}/.test(css));

// C · profit signal classes exist on every surface the law names.
ok("C: pipeline stat values take the signal classes",
   /\.dsv\.good\{color:var\(--accent\)\}/.test(css) && /\.dsv\.warn\{color:var\(--warn\)\}/.test(css) && /\.dsv\.bad\{color:var\(--danger\)\}/.test(css));
ok("C: detail rows take the signal classes",
   /\.detail-row \.dv\.good\{color:var\(--accent\)\}/.test(css) && /\.detail-row \.dv\.bad\{color:var\(--danger\)\}/.test(css));
ok("C: the shared read-only page's span form is styled",
   /\.detail-row \.dv \.good\{color:var\(--accent\)\}/.test(css) && /\.detail-row \.dv \.warn\{color:var\(--warn\)\}/.test(css));

// D · what-if affordances: DealFit accent treatment, ≥44px tap targets.
ok("D: verdict what-if button styled as a full-width tap target",
   /\.verdict-whatif\{[^}]*min-height:44px/.test(css) && /\.verdict-whatif\{[^}]*cursor:pointer/.test(css));
ok("D: pipeline what-if link uses the accent treatment (never browser blue)",
   /\.whatif-link\{[^}]*background:var\(--accent-dim\)/.test(css) && /\.whatif-link\{[^}]*color:var\(--accent\)/.test(css) &&
   /\.whatif-link\{[^}]*min-height:44px/.test(css));

// ── UX corrective · negotiation-plan section hierarchy pins ──────────────────
// Real-user feedback: the plan's three blocks blended together. Sections open
// with a divider + spacing + a brighter/bolder heading; the Close row is
// sticky at the modal's bottom edge (same law as the sign-in modal).
ok("plan sections use the dedicated heading class in the renderer",
   /class="plan-sec-title"/.test(mainJs) && !/detail-title" style="margin-top:12px"/.test(mainJs));
const pst = (css.match(/\.plan-sec-title\{[^}]*\}/) || [''])[0];
ok("plan heading opens with a subtle divider", /border-top:1px solid var\(--border\)/.test(pst));
ok("plan heading has section breathing room", /margin-top:18px/.test(pst) && /padding-top:14px/.test(pst));
ok("plan heading is brighter and bolder than row labels",
   /color:var\(--text\)/.test(pst) && /font-weight:800/.test(pst));
ok("plan Close row is sticky and reachable while scrolling",
   /#modal-maxoffer \.modal-actions\{position:sticky;bottom:-22px/.test(css) &&
   /background:var\(--surface\)/.test((css.match(/#modal-maxoffer \.modal-actions\{[^}]*\}/) || [''])[0]));

// ── Wave A · A8 (2026-09-06): the funding CTA sits ABOVE the long breakdown ──
// Owner/GPT ruling: the STR CTA was never missing for eligible deals; the
// defect was discoverability on a phone (verdict + tiles + a 13-row breakdown
// above it). The ONE container per analyzer now follows the metric tiles and
// precedes the breakdown. Renderer, gating and the canonical handoff builder
// are untouched — placement only, and still exactly one implementation.
for (const id of ['flip', 'rental', 'ltr', 'brrr']) {
  const results = html.slice(html.indexOf(`id="${id}-results"`));
  const metrics = results.indexOf(`id="${id}-metrics"`), cta = results.indexOf(`id="${id}-funding-btn"`), bd = results.indexOf(`id="${id}-breakdown"`);
  ok(`A8: ${id} funding CTA renders after the metric tiles and BEFORE the breakdown`, metrics > -1 && cta > metrics && bd > cta);
  ok(`A8: ${id} has exactly one funding container (no second implementation)`, (html.match(new RegExp(`id="${id}-funding-btn"`, 'g')) || []).length === 1);
}
ok("A8: the analyzer CTA still renders through clearpath.js maybeShowFundingButton into BTN_IDS (unchanged renderer)",
   /const BTN_IDS = \{ flip: 'flip-funding-btn', rental: 'rental-funding-btn', ltr: 'ltr-funding-btn', brrr: 'brrr-funding-btn' \};/.test(src("docs/src/js/clearpath.js")));

// ─── POST-IVAN D1-2 · Ground-Up Construction is its own purpose, never a Fix & Flip ───
const guc = (html.match(/<a [^>]*id="guc-entry-link"[^>]*>/) || [""])[0];
ok("GUC entry hands off as Ground-Up Construction (purpose=ground_up), never as a flip",
   /href="https:\/\/clearpathcapfunding\.com\/\?src=dealscreener&amp;purpose=ground_up#submit"/.test(guc)
   && !/purpose=flip/.test(guc));
ok("GUC entry says DealFit does not size a build and promises no approval",
   /does not size ground-up construction/.test(html) && !/guc-entry[\s\S]{0,600}(approv|qualif|guarantee)/i.test(html));

// ─── 2026-10-25 · Field Guide terms note: broker copy, no rate-improvement claim (owner correction) ───
const termsNote = (html.match(/<div class="gi-label">DealFit's starting financing assumptions<\/div>[\s\S]*?<div class="gi-note">([\s\S]*?)<\/div>/) || [, ""])[1];
ok("Field Guide terms note carries the owner-ruled broker copy",
   termsNote.includes("Clear Path Capital helps investors explore financing options through multiple private lending partners. Rates, terms, and availability depend on the lender and the individual transaction."));
ok("No served copy claims CPC can improve on rates",
   !/improve on rates/i.test(html) && !/going direct/i.test(html));

console.log(`\nlayout: ${pass} passed, ${fail} failed`);
if (fail) { fails.forEach(f => console.log("  ✗ " + f)); process.exit(1); }
console.log("Nav-lock invariants hold ✓");
