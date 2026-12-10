// ─── Per-deal market (owner direction, Aaron 2026-12-10) ──────────────────────────────────────────────────────────
// "Use property location to suggest the appropriate supported market. Allow manual correction. Do not force inaccurate
// underwriting because a saved region slot is locked." Pure: no DOM, no storage, no plan logic.
//
// A deal's MARKET supplies benchmarks (ARV rule band, repair $/sq ft, profit target). Its TAX always follows the
// property's own jurisdiction (propertyTax.js) — Rock Hill, SC may use Charlotte benchmarks, never North Carolina tax.
import { ALL_MARKETS } from './markets.js';

const clean = (name) => String(name || '').replace(/\s*⚠.*$/, '').trim();
const norm = (s) => String(s || '').toLowerCase().replace(/^city of\s+|^town of\s+/, '').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();

// Places outside a market's own city that belong to it, by state. Curated, not exhaustive: a place not listed gets no
// suggestion (the investor picks), never a guess. Each entry is the market whose metro the place is part of.
export const METRO_PLACES = Object.freeze({
  SC: { 'rock hill': 'charlotte-nc', 'fort mill': 'charlotte-nc', 'tega cay': 'charlotte-nc', 'indian land': 'charlotte-nc', 'clover': 'charlotte-nc',
        'lake wylie': 'charlotte-nc', 'york': 'charlotte-nc', 'lancaster': 'charlotte-nc',
        'mount pleasant': 'charleston-sc', 'north charleston': 'charleston-sc', 'summerville': 'charleston-sc', 'goose creek': 'charleston-sc', 'james island': 'charleston-sc',
        'simpsonville': 'greenville-sc', 'mauldin': 'greenville-sc', 'greer': 'greenville-sc', 'easley': 'greenville-sc', 'travelers rest': 'greenville-sc', 'fountain inn': 'greenville-sc',
        'lexington': 'columbia-sc', 'irmo': 'columbia-sc', 'west columbia': 'columbia-sc', 'cayce': 'columbia-sc', 'chapin': 'columbia-sc', 'blythewood': 'columbia-sc',
        'boiling springs': 'spartanburg-sc', 'duncan': 'spartanburg-sc', 'inman': 'spartanburg-sc' },
  NC: { 'matthews': 'charlotte-nc', 'mint hill': 'charlotte-nc', 'huntersville': 'charlotte-nc', 'cornelius': 'charlotte-nc', 'davidson': 'charlotte-nc',
        'concord': 'charlotte-nc', 'kannapolis': 'charlotte-nc', 'gastonia': 'charlotte-nc', 'pineville': 'charlotte-nc', 'indian trail': 'charlotte-nc', 'monroe': 'charlotte-nc',
        'cary': 'raleigh-nc', 'apex': 'raleigh-nc', 'garner': 'raleigh-nc', 'wake forest': 'raleigh-nc', 'holly springs': 'raleigh-nc', 'knightdale': 'raleigh-nc',
        'chapel hill': 'durham-nc', 'high point': 'greensboro-nc' },
});

// The supported market for a property's city / state and a strategy type ('flip' | 'ltr' | 'str'), or null.
// { id, name, how: 'city' | 'metro' }.
export function suggestMarket({ city, state, type = 'flip' } = {}) {
  const st = String(state || '').trim().toUpperCase();
  const c = norm(city);
  if (!/^[A-Z]{2}$/.test(st) || !c) return null;
  const fits = (m) => m && (!type || (m.types || []).includes(type));
  const exact = ALL_MARKETS.find(m => fits(m) && norm(clean(m.name).replace(/\s+[A-Z]{2}$/, '')) === c && clean(m.name).endsWith(' ' + st));
  if (exact) return { id: exact.id, name: clean(exact.name), how: 'city' };
  const metroId = (METRO_PLACES[st] || {})[c];
  const metro = metroId && ALL_MARKETS.find(m => m.id === metroId && fits(m));
  return metro ? { id: metro.id, name: clean(metro.name), how: 'metro' } : null;
}

// What a deal's market choice means for its benchmarks. `unlocked` says whether the plan gives market-specific data
// for that market (a region slot holding it, or Pro). Locked → the market's REGIONAL figures (free on every plan), never
// another market's: accuracy without giving away paid market data.
export function dealMarketPlan({ id, unlocked }) {
  const m = ALL_MARKETS.find(x => x.id === id);
  if (!m) return null;
  return { id, name: clean(m.name), region: m.region || 'Southeast', regionalOnly: !unlocked };
}
