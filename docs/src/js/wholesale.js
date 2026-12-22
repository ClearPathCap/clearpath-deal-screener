// ─── Wholesaler sharing (owner ruling 2026-12-21) ────────────────────────────────────────────────────────────────────
// A wholesaler shares the NUMBERS first and the address only once the buyer is vetted: "the wholesaler doesn't want to share
// the address until they're fully vetted ... share the address via a simple button". Part of Pro. Kept deliberately small.
//
// HOW IT STAYS PRIVATE, with no database change: a shared link returns exactly nine fields of the saved deal (migration 0014
// get_shared_deal: name, type, verdict, cls, date, updated, marketLabel, stats, data). Nothing else on the deal is ever sent
// to a link holder. So while the address is hidden, the deal is STORED with
//   · a neutral name ("Fix & Flip · Charlotte, NC") in place of the address-built name,
//   · no street address and no ZIP inside `data`,
//   · the real name, address, ZIP and the wholesaler's own contract price in `priv`, a top-level key the link never returns.
// The owner's own screens read the deal back through toOwner(), so the wholesaler still sees the real name and address.
// storage.js applies toStored() on EVERY write and toOwner() on every read: one place, every save path.
// Pure: no DOM, no network.

const TYPE_LABEL = { flip: 'Fix & Flip', rental: 'Short-term rental', ltr: 'Long-term rental', brrr: 'BRRRR' };
const str = (v) => String(v == null ? '' : v).trim();

export function isAddressHidden(deal) { return !!(deal && deal.priv && deal.priv.hidden === true); }
// A city is letters only. Street text typed into the City box ("412 Maple Hollow Rd") is not a city: it is never used in the
// neutral name and never left in the public part of a hidden deal (pre-release review, 2026-12-21).
const cityOk = (c) => /^[A-Za-z][A-Za-z .'\u2019-]{1,40}$/.test(c);
// Blank every text value that repeats the street address, at any depth (a later analyzer field cannot slip through).
function scrubDeep(v, needle) {
  if (typeof v === 'string') return v.toLowerCase().includes(needle) ? '' : v;
  if (Array.isArray(v)) return v.map((e) => scrubDeep(e, needle));
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = scrubDeep(v[k], needle); return o; }
  return v;
}

// "Fix & Flip · Charlotte, NC" — what a buyer sees in the text message, the page title and the page heading.
export function neutralDealName(deal) {
  const x = (deal && deal.data) || {}, city = str(x.city), st = str(x.state).toUpperCase();
  const place = city && cityOk(city) && /^[A-Z]{2}$/.test(st) ? city + ', ' + st : (/^[A-Z]{2}$/.test(st) ? st : '');
  return (TYPE_LABEL[deal && deal.type] || 'Deal') + (place ? ' · ' + place : ' opportunity');
}

// Owner view → what is written to the server. A deal whose address is not hidden passes through untouched (same object).
export function toStored(deal) {
  if (!isAddressHidden(deal)) return deal;
  const x = deal.data || {};
  if (x.ws === true && !str(x.addr) && !str(x.zip)) return deal;   // already in stored form (an older tab wrote it back unchanged)
  // A stored-form deal that came back with an address typed into it (an out-of-date copy of the app on another device): hide
  // it again and keep the real name already on record.
  const wasStored = x.ws === true, prior = deal.priv || {};
  const addr = str(x.addr) || (wasStored ? str(prior.addr) : ''), zip = str(x.zip) || (wasStored ? str(prior.zip) : ''), needle = addr.toLowerCase();
  const realName = wasStored && str(deal.name) === neutralDealName(deal) && str(prior.name) ? str(prior.name) : str(deal.name);
  const data = { ...x, addr: '', zip: '', ws: true };
  // Belt and braces: any other text of the analysis that repeats the street address is blanked too, and so is a City box that
  // holds street text. What is blanked at the top level is kept in `priv.extra`, so the owner's own view gets it back.
  const extra = wasStored && prior.extra ? { ...prior.extra } : {};
  if (str(data.city) && !cityOk(str(data.city))) { extra.city = data.city; data.city = ''; }
  if (needle.length >= 5) for (const k of Object.keys(data)) {
    const v = data[k];
    if (typeof v === 'string') { if (v.toLowerCase().includes(needle)) { extra[k] = v; data[k] = ''; } }
    else if (v && typeof v === 'object') data[k] = scrubDeep(v, needle);
  }
  const priv = { ...deal.priv, hidden: true, name: realName, addr, zip };
  if (Object.keys(extra).length) priv.extra = extra; else delete priv.extra;
  return { ...deal, name: neutralDealName({ ...deal, data }), data, priv };   // the name is built from the CLEANED analysis
}

// What the server holds → the owner's own view (real name and address back in place). Inverse of toStored.
export function toOwner(deal) {
  if (!isAddressHidden(deal)) return deal;
  const x = deal.data || {};
  if (x.ws !== true) return deal;                                    // already an owner view
  // An address typed back in by an out-of-date copy of the app is the newer one; otherwise the address on record.
  const data = { ...x, ...(deal.priv.extra || {}), addr: str(x.addr) || str(deal.priv.addr), zip: str(x.zip) || str(deal.priv.zip) };
  delete data.ws;
  return { ...deal, name: str(deal.priv.name) || deal.name, data };
}

// The two buttons. Both return a NEW owner-view deal; the caller saves it.
export function hideAddress(deal) { const priv = { ...(deal.priv || {}), hidden: true }; delete priv.shown; return { ...deal, priv }; }
export function revealAddress(deal) {
  const priv = { ...(deal.priv || {}) }; delete priv.hidden; delete priv.name; delete priv.addr; delete priv.zip; delete priv.extra;
  const out = { ...deal }; if (Object.keys(priv).length) out.priv = priv; else delete out.priv;
  return out;
}

// The wholesaler's own contract price (private). The analysis itself is run at the BUYER's price, so the numbers a buyer
// sees are the buyer's numbers; the difference is the wholesaler's fee. Returns null when no contract price is recorded.
export function wholesaleFee(deal) {
  const x = (deal && deal.data) || {}, buyer = Number(x.ask != null ? x.ask : x.price), contract = Number(deal && deal.priv && deal.priv.contract);
  if (!(buyer > 0) || !(contract > 0)) return null;
  const repairs = ownsRepairs(deal) ? repairsOf(deal) : 0;
  return { buyer, contract, repairs, fee: buyer - contract - repairs };
}
// 3.5.3 (owner ruling 2026-12-22): "if the wholesaler plans to repair it then it would count against the wholesaler. if the
// next buyer will be repairing to fix and flip it, then it would not count against the wholesaler ... its typically not the
// wholesaler that does the repairs." So repairs are the buyer's cost unless the member says they are paying for them
// (`priv.ownRepairs`, private like the contract price); then the deal's own repair budget comes out of the profit.
export function repairsOf(deal) {
  const x = (deal && deal.data) || {}, t = deal && deal.type;
  const n = Number(t === 'flip' ? x.rep : t === 'brrr' ? (x.rehabTotal != null ? x.rehabTotal : x.rehab) : x.rehab);
  return n > 0 ? Math.round(n) : 0;
}
export function ownsRepairs(deal) { return !!(deal && deal.priv && deal.priv.ownRepairs === true) && repairsOf(deal) > 0; }
export function setContractPrice(deal, amount) {
  const n = Number(amount), priv = { ...(deal.priv || {}) };
  if (n > 0) priv.contract = Math.round(n); else delete priv.contract;
  const out = { ...deal }; if (Object.keys(priv).length) out.priv = priv; else delete out.priv;
  return out;
}

// ─── "Share as a wholesaler" sheet (owner ruling after the 3.5.0 phone check, 2026-12-21) ────────────────────────────
// The price a link holder sees is the price the saved analysis was run at.
export function buyerPrice(deal) {
  const x = (deal && deal.data) || {}, n = Number(deal && deal.type === 'flip' ? x.ask : x.price);
  return n > 0 ? n : 0;
}
// One save for the whole sheet: the address choice and the private contract price. Showing the address is remembered
// (`priv.shown`, never sent to a link) so the sheet opens on the member's last choice instead of quietly hiding it again.
export function applyWholesaleChoice(deal, choice) {
  const c = choice || {};
  let priced = setContractPrice(deal, c.contract);
  if ('ownRepairs' in c) {   // only the sheet states it; the card's own Reveal leaves it as it is
    const priv = { ...(priced.priv || {}) }; if (c.ownRepairs) priv.ownRepairs = true; else delete priv.ownRepairs;
    priced = { ...priced }; if (Object.keys(priv).length) priced.priv = priv; else delete priced.priv;
  }
  if (c.hide) return hideAddress(priced);
  const shown = revealAddress(priced);
  return { ...shown, priv: { ...(shown.priv || {}), shown: true } };
}
// What the sheet opens on: a hidden deal stays hidden; a deal never shared this way starts hidden (the safe side: hiding
// can be undone, showing cannot); only a deal the member chose to show opens on "show".
export function sheetStartsHidden(deal) { return isAddressHidden(deal) || !(deal && deal.priv && deal.priv.shown === true); }
// What the sheet's one button does next. `buyer` and `contract` are what is typed (0 = blank).
export function sheetPending(deal, form) {
  const f = form || {}, price = buyerPrice(deal), had = Number(deal && deal.priv && deal.priv.contract) || 0;
  const buyer = Number(f.buyer) > 0 ? Math.round(Number(f.buyer)) : 0, contract = Number(f.contract) > 0 ? Math.round(Number(f.contract)) : 0;
  const rerun = buyer > 0 && price > 0 && buyer !== Math.round(price);
  const hidden = isAddressHidden(deal), shown = !!(deal && deal.priv && deal.priv.shown === true);
  // `contractAuto`: the contract box still shows its starting figure (the deal's own price), which the member has not typed.
  // It is shown, and it counts in the profit line, but by itself it is nothing to save; it is saved when a re-run makes it true
  // (the deal moves to the buyer's price and the old price is what the member is paying).
  // Repairs count against the profit only when the member says they are paying for them (a deal with no repairs has no box).
  const rep = repairsOf(deal), hadOwn = ownsRepairs(deal), own = rep > 0 ? !!f.ownRepairs : hadOwn;
  // `keep` is what a save records. The untouched starting figure is not saved by itself; it is saved once it matters: with a
  // re-run, or when the member ticks the repairs box (the card then shows the same profit the sheet does).
  const auto = !!f.contractAuto && !(had > 0), keep = auto && !rerun && !own ? Math.round(had) : contract;
  const save = !!f.hide !== hidden || keep !== Math.round(had) || (!f.hide && !shown) || own !== hadOwn;
  const spread = contract > 0 && (buyer || price) > 0 ? (buyer || Math.round(price)) - contract : null;
  return { rerun, save, reveal: hidden && !f.hide, buyer: buyer || Math.round(price), contract: keep, ownRepairs: own, repairs: own ? rep : 0,
           spread, profit: spread == null ? null : spread - (own ? rep : 0) };
}
