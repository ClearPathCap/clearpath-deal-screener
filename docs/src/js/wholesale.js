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
export function hideAddress(deal) { return { ...deal, priv: { ...(deal.priv || {}), hidden: true } }; }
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
  return { buyer, contract, fee: buyer - contract };
}
export function setContractPrice(deal, amount) {
  const n = Number(amount), priv = { ...(deal.priv || {}) };
  if (n > 0) priv.contract = Math.round(n); else delete priv.contract;
  const out = { ...deal }; if (Object.keys(priv).length) out.priv = priv; else delete out.priv;
  return out;
}
