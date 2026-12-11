// location.js — where the PROPERTY is (DF-LOCATION, owner direction 2026-12-10).
//
// Four separate things, never mixed:
//   1. the property's physical location (this module: state, county, city, ZIP — all optional);
//   2. its taxing jurisdiction (propertyTax.js, which reads state + city);
//   3. the market whose benchmarks the deal uses (dealMarket.js, suggested here, always overridable);
//   4. the plan's market entitlements (tiers.js).
// Nothing here blocks an analysis: a missing piece only lowers the accuracy note. Rapid Fire never asks for location.

export const US_STATES = Object.freeze([
  ['AL', 'Alabama', '01'], ['AK', 'Alaska', '02'], ['AZ', 'Arizona', '04'], ['AR', 'Arkansas', '05'], ['CA', 'California', '06'],
  ['CO', 'Colorado', '08'], ['CT', 'Connecticut', '09'], ['DE', 'Delaware', '10'], ['DC', 'District of Columbia', '11'], ['FL', 'Florida', '12'],
  ['GA', 'Georgia', '13'], ['HI', 'Hawaii', '15'], ['ID', 'Idaho', '16'], ['IL', 'Illinois', '17'], ['IN', 'Indiana', '18'],
  ['IA', 'Iowa', '19'], ['KS', 'Kansas', '20'], ['KY', 'Kentucky', '21'], ['LA', 'Louisiana', '22'], ['ME', 'Maine', '23'],
  ['MD', 'Maryland', '24'], ['MA', 'Massachusetts', '25'], ['MI', 'Michigan', '26'], ['MN', 'Minnesota', '27'], ['MS', 'Mississippi', '28'],
  ['MO', 'Missouri', '29'], ['MT', 'Montana', '30'], ['NE', 'Nebraska', '31'], ['NV', 'Nevada', '32'], ['NH', 'New Hampshire', '33'],
  ['NJ', 'New Jersey', '34'], ['NM', 'New Mexico', '35'], ['NY', 'New York', '36'], ['NC', 'North Carolina', '37'], ['ND', 'North Dakota', '38'],
  ['OH', 'Ohio', '39'], ['OK', 'Oklahoma', '40'], ['OR', 'Oregon', '41'], ['PA', 'Pennsylvania', '42'], ['RI', 'Rhode Island', '44'],
  ['SC', 'South Carolina', '45'], ['SD', 'South Dakota', '46'], ['TN', 'Tennessee', '47'], ['TX', 'Texas', '48'], ['UT', 'Utah', '49'],
  ['VT', 'Vermont', '50'], ['VA', 'Virginia', '51'], ['WA', 'Washington', '53'], ['WV', 'West Virginia', '54'], ['WI', 'Wisconsin', '55'],
  ['WY', 'Wyoming', '56'],
]);
const BY_CODE = new Map(US_STATES.map(s => [s[0], s]));
const BY_NAME = new Map(US_STATES.map(s => [s[1].toUpperCase(), s[0]]));
BY_NAME.set('WASHINGTON DC', 'DC'); BY_NAME.set('WASHINGTON, DC', 'DC'); BY_NAME.set('D.C.', 'DC');

// "sc", "S.C.", "South Carolina" → "SC"; anything else → "" (prefer blank over wrong).
export function toStateCode(v) {
  const t = String(v || '').trim().toUpperCase();
  if (!t) return '';
  const two = t.replace(/\./g, '');
  if (/^[A-Z]{2}$/.test(two) && BY_CODE.has(two)) return two;
  return BY_NAME.get(t) || BY_NAME.get(t.replace(/\./g, '')) || '';
}
export const stateName = (code) => (BY_CODE.get(code) || [])[1] || '';
export const stateFips = (code) => (BY_CODE.get(code) || [])[2] || '';

// The <option> list for a state picker. A saved value DealFit cannot read is kept as its own option, never dropped.
export function stateOptions(current) {
  const code = toStateCode(current);
  const opts = [['', 'Choose state']].concat(US_STATES.map(s => [s[0], s[0] + ' — ' + s[1]]));
  if (current && !code) opts.push([String(current), String(current) + ' (as saved)']);
  return opts;
}

// A 5-digit ZIP (ZIP+4 accepted) at the end of an address, or ''.
export function zipFromAddress(addr) {
  const m = String(addr || '').match(/\b(\d{5})(?:-\d{4})?\s*(?:,?\s*(?:USA|US|United States))?\s*$/i);
  return m ? m[1] : '';
}
export function cleanZip(v) {
  const m = String(v || '').trim().match(/^(\d{5})(?:-?\d{4})?$/);
  return m ? m[1] : '';
}
export const cleanCounty = (v) => String(v || '').trim().replace(/\s+/g, ' ').replace(/\s+county$/i, '') ;

// How complete the property's location is, and what the user should know. Never blocking.
//   level: 'none' | 'state' | 'county' | 'city' (city beats county: a city decides the levies DealFit holds)
export function locationStatus({ state, county, city, zip } = {}) {
  const st = toStateCode(state), c = String(city || '').trim(), co = cleanCounty(county), z = cleanZip(zip);
  const level = !st ? 'none' : c ? 'city' : co ? 'county' : 'state';
  let note = '';
  if (level === 'none') note = (c || co || z)
    ? 'Choose the state too — DealFit’s tax estimate and rules are state-specific.'
    : 'Optional: choose the state (and county or city) for a property-specific tax estimate. You can analyze without it.';
  else if (level === 'state') note = 'Accuracy: add the county or city — property tax varies widely within ' + stateName(st) + '. Until then DealFit uses a flagged estimate.';
  else if (level === 'county') note = 'Accuracy: no city entered. Leave City blank if the property is outside city limits — DealFit has no county-only (unincorporated) rates yet, so the tax below is a flagged estimate.';
  return { state: st, county: co, city: c, zip: z, level, note, complete: level === 'city' };
}

// Counties DealFit holds tax data for in a state (suggestions only — any county may be typed).
export function countiesFor(state, jurisdictions) {
  const st = toStateCode(state);
  return [...new Set((jurisdictions || []).filter(j => j.state === st && j.county).map(j => cleanCounty(j.county)))].sort();
}

// Market select order: the property's own state first (suggestions, not a choice made for the user).
export function marketsInState(state, markets) {
  const st = toStateCode(state);
  if (!st) return [];
  return (markets || []).filter(m => new RegExp('\\b' + st + '\\b').test(String(m.name || '').replace(/\s*⚠.*$/, '').trim().split(' ').pop()));
}
