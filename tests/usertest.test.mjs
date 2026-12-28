// The first-time user test of 2026-12-27 (3.5.24): what a newcomer tripped over, pinned so it does not come back.
// Presentation and one input limit only: no engine figure, class, threshold or hand-off field changes (tests/finance, dealparity, uwaudit hold those).
import { readFileSync } from 'node:fs'; import { fileURLToPath } from 'node:url'; import { dirname, join } from 'node:path';
const root = join(dirname(fileURLToPath(import.meta.url)), '..'); const rd = (f) => readFileSync(join(root, f), 'utf8').replace(/\r\n/g, '\n');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL: ' + m); } };
const F = await import('../docs/src/js/finance.js'), BL = await import('../docs/src/js/bottomLine.js'), STR = await import('../docs/src/js/strFinance.js');
const main = rd('docs/src/js/main.js'), html = rd('docs/index.html'), css = rd('docs/src/css/styles.css'), uw = rd('docs/src/js/uwSteps.js'), pipe = rd('docs/src/js/pipeline.js'), cp = rd('docs/src/js/clearpath.js');
const money = (s) => Number(String(s).replace(/[^0-9.\u2212-]/g, '').replace('\u2212', '-'));

// U1 · Help starts ON for a new visitor and never flips for someone who already uses DealFit here. Runs the shipped routine.
{ const body = main.match(/function initGuideMode\(\) \{[\s\S]*?\n\}/)[0];
  const run = (seed) => { const store = { ...seed }, cls = new Set(), box = { checked: null };
    const ls = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
    const doc = { body: { classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c) } }, querySelectorAll: () => [box] };
    new Function('localStorage', 'document', 'guideModeChanged', body + '\ninitGuideMode();')(ls, doc, () => {}); return { on: cls.has('beginner-mode'), box: box.checked, stored: store.guideMode }; };
  const n = run({}), a = run({ primaryMarket: 'charlotte-nc' }), b = run({ onboardingSkipped: '1' }), off = run({ guideMode: 'off' }), on = run({ guideMode: 'on', primaryMarket: 'x' });
  ok(n.on && n.box === true && n.stored === 'on', 'U1a a first visit starts with Help on, and remembers it');
  ok(!a.on && !b.on && a.stored === 'off' && b.stored === 'off', 'U1b someone who chose or skipped a market before keeps Help off');
  ok(!off.on && on.on, 'U1c an earlier choice always stands');
  ok((html.match(/<span class="mode-label-beg">Help<\/span>/g) || []).length === 2 && /id="flip-help-on"/.test(html) && /'flip-help-on': 1/.test(uw), 'U1d the switch says Help on both pages, and step 1 says what it does'); }

// U2 · The first screen says what DealFit is for, with the market rule.
ok(/PICKER_INTRO = 'DealFit helps you judge whether a flip or a rental is worth it before you buy\./.test(main) && /once every 30 days/.test(main) && (main.match(/_pickerSetTitle\([^\n]*PICKER_INTRO/g) || []).length === 4, 'U2 the first-launch sheet carries the one-line purpose on every render of its state list');

// U3 · The Bottom Line adds up: income less monthly cost is what is left.
{ const m = F.computeLtr({ price: 210000, rentMo: 1900, units: 1, down: 20, vac: 5, tax: 2100, ins: 1500, maint: 5, pm: 8, capex: 5, rate: 7.25, amort: 30, points: 1, cc: 2, target: 8 });
  const rows = BL.bottomLine('ltr', { ...m, price: 210000 }), get = (re) => rows.find((r) => re.test(r.l));
  ok(Math.abs(money(get(/^Rent to count on/).v) - money(get(/^Monthly cost/).v) - money(get(/^Left over/).v)) <= 1, 'U3a long-term: rent to count on − monthly cost = left over (within $1 of rounding)');
  ok(/^\$1,900 a month, less \$95 set aside for empty months$/.test(get(/^Rent to count on/).sub), 'U3b it names the $95 a month kept for empty months: ' + get(/^Rent to count on/).sub);
  const s = BL.bottomLine('rental', { price: 400000, down: 25, loan: 300000, downAmt: 120000, rent: 80000, occ: 50, noi: 28000, debt: 24000, cashflow: 4000 }), g = (re) => s.find((r) => re.test(r.l));
  ok(Math.abs(12 * (money(g(/^Income to count on/).v) - money(g(/^Monthly cost/).v)) - money(g(/^Left over/).v)) <= 12, 'U3c short-term: income to count on − monthly cost = what is left');
  ok(!BL.bottomLine('ltr', { price: 1, loan: 1, EGI: 12000 }).some((r) => /count on/.test(r.l)), 'U3d a record without its rent leaves the row out'); }

// U4 · What DealFit filled in is named beside a rental's answer, an assumed rent first.
{ const mk = (o = {}) => ({ dataset: {}, value: '', hidden: false, textContent: '', kids: [], classList: { on: false, toggle(_, v) { this.on = v; } }, appendChild(k) { this.kids.push(k); }, addEventListener() {}, insertAdjacentElement(_, e) { nodes[e.id] = e; }, ...o }); let nodes = {};
  globalThis.document = { getElementById: (i) => nodes[i] || null, createElement: () => mk() }; const mine = { dataset: { userEdited: '1' } };
  nodes = { 'b-rent': mk({ value: '1,757' }), 'brrr-verdict': mk(), 'b-contingency': mk({ value: '15' }), 'b-hold': mk({ value: '6' }), 'b-refiltv': mk({ value: '75' }) }; BL.showAssumed('brrr', 1757);
  const L = () => nodes['brrr-rent-source'];
  ok(L() && L().textContent === 'This uses $1,757 a month in rent, DealFit’s starting figure for your market. You did not enter it. DealFit also filled in: 15% extra on the repairs, 6 months of work, a refinance loan of 75% of the value. Check the boxes above and change any that differ. ' && L().classList.on && L().kids.length === 1, 'U4a BRRRR: the rent and the three figures behind the refinance: ' + (L() || {}).textContent);
  nodes['b-rent'] = mk({ value: '1,900', ...mine }); nodes['b-hold'] = mk({ value: '4', ...mine }); BL.showAssumed('brrr', 1900);
  ok(/^DealFit filled in: 15% extra on the repairs, a refinance loan of 75% of the value\./.test(L().textContent) && !L().classList.on, 'U4b typed figures leave the line');
  for (const k of ['b-contingency', 'b-refiltv']) nodes[k] = mk({ value: '1', ...mine }); BL.showAssumed('brrr', 1900); ok(L().hidden === true, 'U4c nothing assumed, nothing said');
  nodes = { 'rental-verdict': mk(), 'v-occ': mk({ value: '51' }), 'v-down': mk({ value: '20' }), 'v-util': mk({ value: '0' }), 'v-tax': mk({ value: '5,500' }), 'v-maint': mk({ value: '3,000' }) }; BL.showAssumed('rental');
  ok(/booked 51% of the time, 20% down, \$5,500 a year for taxes and insurance, \$3,000 for upkeep, \$0 for utilities you pay\./.test(nodes['rental-rent-source'].textContent), 'U4d short-term: occupancy, down payment, taxes, upkeep and the $0 utilities are named');
  nodes = { 'l-rent': mk({ value: '1,900', ...mine }), 'ltr-verdict': mk(), 'l-pm': mk({ value: '8' }), 'l-maint': mk({ value: '5' }), 'l-capex': mk({ value: '5' }) }; BL.showAssumed('ltr', 1900); const withPm = nodes['ltr-rent-source'].textContent; nodes['l-self-manage-toggle'] = mk({ checked: true }); BL.showAssumed('ltr', 1900);
  ok(/filled in: 8% for a manager, 5% upkeep, 5% for big repairs\./.test(withPm) && /filled in: 5% upkeep, 5% for big repairs\./.test(nodes['ltr-rent-source'].textContent), 'U4f long-term: the manager, upkeep and big-repair allowances too; no manager when the person manages it');
  delete globalThis.document; const guard = main.slice(main.indexOf("['l-down','l-vac','l-pm'"), main.indexOf("['l-down','l-vac','l-pm'") + 260);
  ok(['l-vac', 'l-down', 'l-rate', 'b-contingency', 'b-hold', 'b-refiltv', 'v-occ', 'v-down', 'v-util'].every((i) => guard.includes("'" + i + "'")), 'U4e every figure it can name is marked as the person\'s own once they type it'); }

// U5 · A chosen loan is not walked past empty; U6 · impossible numbers are refused, not graded.
{ const U = await import('../docs/src/js/uwSteps.js'); const at = (method, v = {}) => { globalThis.document = { querySelector: () => ({ value: method }), getElementById: (i) => ({ value: v[i] ?? '' }) }; const r = U.loanLeftEmpty(); delete globalThis.document; return r; };
  ok(at('pct') === 'pct' && at('amount') === 'amount' && at('cash') === '', 'U5a a loan method with nothing entered is caught; all cash is not');
  ok(at('pct', { 'f-lev-p': '85' }) === 'pct' && at('pct', { 'f-lev-r': '100' }) === 'pct' && at('pct', { 'f-lev-p': '85', 'f-lev-r': '0' }) === '' && at('amount', { 'f-loan': '0' }) === '' && at('amount', { 'f-loan': '150,000' }) === '', 'U5b a blank percentage is asked for; a typed 0 lets Next go on');
  ok(/show\('f-fin-amount-row', mode === 'amount'\);/.test(main) && html.indexOf('id="f-lev-out"') > html.indexOf('id="f-lev-r"'), 'U5d nothing appears above the percentage boxes while they are being filled');
  ok(/if \(n > 4 && n > _active && loanLeftEmpty\(\)\)/.test(uw) && /if \(_active !== 4\) uwGoTo\(4\);/.test(uw) && /choose All cash/.test(U.LOAN_NEED.pct) && /choose All cash/.test(U.LOAN_NEED.amount), 'U5c Next stops there and says both ways on'); }
{ const big = 999999999999999, e = (t, r) => F.validateInputs(t, r).errors.map((x) => x.field);
  ok(e('flip', { ask: 185000, arv: big, rep: 50000 }).includes('f-arv') && e('ltr', { price: big, rentMo: 1900 }).includes('l-price') && e('brrr', { price: 1, rehab: 1, arv: big, rent: 1 }).includes('b-arv') && e('str', { price: big, revenue: 1 }).includes('v-price'), 'U6a over $100 million is an error on that box, in all four analyzers');
  ok(!e('flip', { ask: 100000000, arv: 100000000, rep: 0 }).length, 'U6b exactly $100 million still runs'); }

// U7 · No in-house words in the sentences a person reads first.
{ const texts = []; for (const dscrRent of [1500, 1700, 1900, 2100, 2300, 2600]) for (const capex of [5, 12]) { const m = F.computeLtr({ price: 210000, rentMo: dscrRent, units: 1, down: 20, vac: 5, tax: 2100, ins: 1500, maint: 5, pm: 8, capex, rate: 7.25, amort: 30, points: 1, cc: 2, target: 8 }); texts.push(F.ltrVerdict(m).vsub); }
  for (const rent of [1400, 1757, 1950, 2200, 2600]) texts.push(F.brrrVerdict(F.computeBrrr({ price: 120000, rehab: 40000, arv: 250000, rent, units: 1, contingency: 15, acqLoan: 0, hold: 6, carry: 400, cc: 2, refiLtv: 75, refiRate: 7.25, refiAmort: 30, reficost: 3, season: 6, vac: 5, tax: 2000, ins: 1200, maint: 5, pm: 8, capex: 5, targetDscr: 1.25 })).vsub);
  ok(texts.length === 17 && texts.every((x) => typeof x === 'string' && x.length > 20 && !/HOT bar|yield play|finance-and-hold|the basis|refi debt at this structure/i.test(x)), 'U7 rental and BRRRR sentences carry no "HOT bar", "yield play", "finance-and-hold" or "basis"');
  ok(!/HOT bar \(|yield play|Finance-and-hold angle|Rework the basis/.test(rd('docs/src/js/finance.js') + rd('docs/src/js/strFinance.js')), 'U7b nor does any other branch'); void STR; }

// U8 · Nightly rate; U9 · the funding button says where it goes; U10 · small things.
ok(/id="v-night"/.test(html) && /Math\.round\(n \* 365\)/.test(main) && /year\.addEventListener\('input', \(\) => \{ if \(!writing\) \{ night\.value = ''; ours = false; \} \}\)/.test(main) && !/v-night/.test(rd('docs/src/js/rental.js') + pipe + cp), 'U8 a nightly rate fills the yearly box, typing the yearly box clears it, and it is neither saved nor handed off');
ok(cp.indexOf('Opens Clear Path Capital’s request form, filled in with this deal. Nothing is submitted until you send it there.') > cp.indexOf('id="${id}-trigger"'), 'U9 the funding button says where it leads before it is tapped');
ok(/\.pe-fin-switch\{/.test(css) && /card\.scrollIntoView\(\{ block: 'start' \}\)/.test(pipe) && /\.currency-msg:not\(:empty\)~\.validation-msg/.test(css) && />Close<\/button>/.test(html) && !/Create a free account to save deals'/.test(pipe) && !/background:rgba\(10,10,10,\.92\)/.test(css), 'U10 the editor opens at its top with a styled loan switch, one message per box, Close on the account sheet, a solid bottom bar');
// ── The second user test, the same evening ──
// V1 · a flip that meets the person's own target says so; the class stays Needs Review. V2 · a loss is called a loss.
{ const b = { ask: 165000, arv: 300000, rep: 50000, hold: 5, cc1: 0.02, cc2: 0.06, carry: 553, loan: 0, rate: 0.1, points: 0.03, target: 38000, self: false }; const v = (o) => { const d = { ...b, ...o }, e = F.computeFlip(d), s = F.computeFlipStress({ ...d, financed: false }), n = F.flipNegotiationGuidance(d); return { p: e.profit, w: n.walkAway, r: F.flipVerdict({ profit: e.profit, roi: e.roi, target: d.target, maxOffer: e.maxOffer, marginOfSafety: s.marginOfSafety, stressedProfit: s.stressedProfit, self: false, ask: d.ask, nego: n }) }; };
  const at = v({ ask: 185000 }), over = v({ ask: 189000 });
  ok(at.p >= 38000 && at.p < 50000 && at.r.cls === 'warm' && /^Meets Your Target — /.test(at.r.verdict) && at.r.vsub.startsWith('Profit $' + Math.round(at.p).toLocaleString('en-US') + ' (est.) meets your $38,000 target. DealFit calls a flip strong from $50,000 of profit, so this one stays at Needs Review.'), 'V1a at or under the walk-away price: ' + at.r.verdict + ' | ' + at.r.vsub);
  { let wrong = 0, met = 0; for (let ask = 60000; ask <= 260000; ask += 1500) for (const target of [10000, 38000, 60000]) for (const arv of [230000, 300000]) { const x = v({ ask, target, arv }), says = /^Meets Your Target/.test(x.r.verdict); if (says) { met++; if (x.p < target || ask > x.w || x.r.cls !== 'warm') wrong++; } } ok(met > 20 && wrong === 0, 'V1c over ' + met + ' such flips it is never said with profit under the target or an ask above the walk-away price'); }
  ok(over.p < 38000 && over.r.cls === 'warm' && !/Meets Your Target/.test(over.r.verdict) && /^Workable, but profit/.test(over.r.vsub), 'V1b under the target it does not claim to meet it'); }
{ const base = { cls: 'pass', coc: -3, dscr: 0.8, debt: 20000, vsub: '', verdict: '' }, st = { marginOfSafety: 'fails', stressedCashflow: -9000 }, ctx = { tgtCoc: 6, money: (n) => '$' + n, price: 1, priceForTarget: null };
  ok(STR.strVerdictWithStress({ ...base, cashflow: -826 }, st, ctx).verdict === 'Loses Money — Walk Away' && STR.strVerdictWithStress({ ...base, cashflow: 500, coc: 1 }, st, ctx).verdict === 'Thin Margins — Walk Away', 'V2 "Thin Margins" is kept for a deal that makes something'); }
// V3 · too many zeros is said on the step; V4 · notes come before Save; V5 · words.
{ const U = await import('../docs/src/js/uwSteps.js'); const at = (v) => { globalThis.document = { getElementById: (i) => (i in v ? { id: i, value: v[i] } : null) }; const r = U.tooBig(); delete globalThis.document; return r && r.id; };
  ok(at({ 'f-ask': '185,000', 'f-arv': '300,000,000,000' }) === 'f-arv' && at({ 'f-ask': '100,000,000', 'f-arv': '300,000' }) === null && /const big = n > _active \? tooBig\(\) : null;/.test(uw), 'V3 the first oversized price stops Next, going back never does'); }
ok(['flip', 'rental', 'ltr', 'brrr'].every((t) => html.indexOf('id="' + t + '-notes"') > 0 && html.indexOf('id="' + t + '-notes"') < html.indexOf('id="' + t + '-save-btn"') && html.split('id="' + t + '-notes"').length === 2), 'V4 notes sit above Save on all four, once each');
ok(!/Turn on Guide|>Hold<|manual CPC review\.|real market data|does not change these numbers/.test(html + rd('docs/src/js/flip.js')) && !/Complete the (DSCR|Analysis)'/.test(rd('docs/src/js/insuranceReadiness.js')) && /Cancel any time and keep the plan to the end of the month you paid for/.test(html) && /continue using the applicable paid tier through that period/.test(rd('docs/terms.html')), 'V5 the second test\'s words; the cancel sentence matches Terms section 5');
ok((cp.match(/class="funding-where"/g) || []).length === 2, 'V6 the saved deal\'s funding button carries the same line');
// ── Independent review, round 18 ──
{ const big = 100000001, F2 = { flip: { ask: 'f-ask', arv: 'f-arv', rep: 'f-rep', loan: 'f-loan', carry: 'f-carry', target: 'f-target' }, ltr: { price: 'l-price', rentMo: 'l-rent', tax: 'l-tax', ins: 'l-ins', rehab: 'l-rehab', hoa: 'l-hoa', util: 'l-util' },
    brrr: { price: 'b-price', rehab: 'b-rehab', arv: 'b-arv', rent: 'b-rent', acqLoan: 'b-acqloan', carry: 'b-carry', tax: 'b-tax', ins: 'b-ins', hoa: 'b-hoa', util: 'b-util' }, str: { price: 'v-price', revenue: 'v-rent', tax: 'v-tax', rehab: 'v-rehab', maint: 'v-maint', furnish: 'v-furnish', hoa: 'v-hoa', util: 'v-util' } };
  const base = { flip: { ask: big, rep: big, loan: 0 }, ltr: {}, brrr: {}, str: {} }, miss = [];
  for (const [t, m] of Object.entries(F2)) for (const [k, id] of Object.entries(m)) { if (!html.includes('id="' + id + '"')) miss.push('no box ' + id); if (!F.validateInputs(t, { ...base[t], [k]: big }).errors.some((e) => e.field === id && /over \$100 million/.test(e.message))) miss.push(t + '.' + k); if (F.validateInputs(t, { [k]: 100000000, ...(k === 'loan' ? { ask: 100000000 } : {}) }).errors.some((e) => /over \$100 million/.test(e.message))) miss.push('at the limit ' + t + '.' + k); }
  ok(!miss.length, 'W1a every dollar box of the four analyzers is limited, and exactly $100 million is not: ' + miss.join(', '));
  ok(/validateInputs\('flip', \{ ask, arv, rep, loan, carry, target, price: ask,/.test(pipe) && /carry, arv, target,\n/.test(rd('docs/src/js/flip.js')) && /maint, furnish, hoa, util, rehab,/.test(rd('docs/src/js/rental.js')), 'W1b the saved-deal editor and the analyzers pass all of them to the check');
  const RF = await import('../docs/src/js/rapidFire.js'); ok(RF.rfReadMoney('999,999,999,999,999').invalid === true && RF.rfReadMoney('100,000,000').value === 100000000 && /up to \$100 million/.test(RF.RF_PROMPTS.invalid), 'W1c Rapid Fire has the same limit');
  const U = await import('../docs/src/js/uwSteps.js'); ok(U.flipPreview({ 'f-ask': '185000', 'f-arv': '100000001', 'f-rep': '1' }) === null && U.flipPreview({ 'f-ask': '185000', 'f-arv': '300000', 'f-rep': '50000' }) !== null, 'W1d the live result grades nothing over it'); }
{ const s = (occ) => BL.bottomLine('rental', { price: 400000, down: 25, loan: 300000, downAmt: 120000, rent: 80000, occ, noi: 28000, debt: 24000, cashflow: 4000 }).find((r) => /^Income to count on/.test(r.l));
  ok(s(0).v === '$4,333' && s(0).sub === 'a month, booked 65% of the time' && s(50).v === '$3,333' && s(50).sub === 'a month, booked 50% of the time', 'W2 a blank occupancy box is the analysis\'s 65% in both the figure and the words'); }
{ const mk = (o) => ({ dataset: {}, value: '', textContent: '', classList: { toggle() {} }, appendChild() {}, insertAdjacentElement(_, e) { nodes[e.id] = e; }, addEventListener() {}, ...o }); let nodes = { 'l-rent': mk({ value: '6,000', dataset: { fromSaved: '6,000' } }), 'ltr-verdict': mk() };
  globalThis.document = { getElementById: (i) => nodes[i] || null, createElement: () => mk() }; BL.showAssumed('ltr', 6000); const quiet = !nodes['ltr-rent-source']; nodes['l-rent'].value = '1,750'; BL.showAssumed('ltr', 1750); const speaks = /This uses \$1,750/.test((nodes['ltr-rent-source'] || {}).textContent || ''); delete globalThis.document;
  ok(quiet && speaks && /else if \(el\.value\) el\.dataset\.fromSaved = el\.value;/.test(main) && /delete el\.dataset\.fromSaved;/.test(main), 'W3 a figure left by a saved deal after Update is not called DealFit\'s; a later market figure is'); }
{ const v = (o) => F.ltrVerdict({ NOI: 14100, debtYr: 10000, dscr: 1.41, coc: 4, target: 8, cashFlowYr: 3000, cashFlowMo: 250, marginOfSafety: 'strong', band: '1-4', ...o }).vsub, cash = v({ dscr: null }), loan = v({});
  ok(/there is no loan to pay, so it may suit a long hold/.test(cash) && !/covers the loan|DSCR/.test(cash) && /DSCR 1\.41 clears DealFit's 1\.25 DSCR bar\. The rent covers the loan comfortably/.test(loan), 'W4 an all-cash rental is not told its rent covers a loan: ' + cash); }
{ const body = main.slice(main.indexOf('function initNightlyRate()'), main.indexOf('// ─── Rent range hint ──')); const box = () => ({ value: '', dataset: {}, h: {}, addEventListener(t, f) { this.h[t] = f; }, dispatchEvent(e) { if (this.h[e.type]) this.h[e.type](e); } });
  const n = box(), y = box(); const api = new Function('document', 'parseComma', 'Event', body + '\nreturn { initNightlyRate, syncNightly };')({ getElementById: (i) => (i === 'v-night' ? n : i === 'v-rent' ? y : null) }, (s) => Number(String(s).replace(/,/g, '')) || 0, class { constructor(t) { this.type = t; } }); api.initNightlyRate();
  n.value = '240'; n.h.input(); const a = y.value === '87,600' && y.dataset.userEdited === '1' && n.value === '240'; y.value = '60,000'; api.syncNightly(); const b = n.value === ''; n.value = '0'; n.h.input(); const c = y.value === ''; n.value = '200'; n.h.input(); y.value = '50,000'; y.h.input({}); const d = n.value === ''; n.value = ''; n.h.input(); const keep = y.value === '50,000'; n.value = '1'; n.h.input(); n.value = ''; n.h.input(); const gone = y.value === '';
  ok(a && b && c && d && keep && gone && (main.match(/syncNightly\(\);/g) || []).length === 3, 'W5 the nightly and yearly boxes never disagree: typed, loaded from a deal, zero, or typed over'); }
ok(/\['f-lev-p','levPurchase','n'\], \['f-lev-r','levRehab','n'\]/.test(main), 'W6 a saved 0% comes back as 0, so a reviewed deal is not stopped at the loan step');
console.log(`usertest: ${pass} passed, ${fail} failed`); if (fail) process.exit(1);
