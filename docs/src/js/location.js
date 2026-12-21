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
  const opts = [['', 'Choose state']].concat(US_STATES.map(s => [s[0], s[1] + ' (' + s[0] + ')']));   // wave 2026-12-13: name first, so typing a state's name finds it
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
    : 'Optional: choose the state and city for a property-specific tax estimate where DealFit has local rates. You can analyze without it.';
  else if (level === 'state') note = 'Accuracy: add the city — property tax varies widely within ' + stateName(st) + '. Until then the tax below is an estimate, not specific to this property.';   // DF-LOCATION N1
  else if (level === 'county') note = 'Accuracy: no city entered. Leave City blank if the property is outside city limits — DealFit has no county-only (unincorporated) rates yet, so the tax below is an estimate, not specific to this property.';
  return { state: st, county: co, city: c, zip: z, level, note, complete: level === 'city' };
}

// ZIP → county suggestion (DF-COUNTY-TAX / DF-LOCATION, fix 2026-12-14). Source: the U.S. Census Bureau's 2020 ZCTA-to-county
// relationship file (docs/data/zip-county-2020.json records its URL and SHA-256). The file keeps only ZIP areas inside one state
// whose largest county holds >= 95% of the land; every other ZIP has no entry, so it gets no suggestion (never a guess). A ZCTA
// is a Census area, not a USPS ZIP Code: this is a suggestion the investor confirms with a tap, never a tax determination.
// Pure: the loaded data, a ZIP and the chosen state → { name, fill, state, zip } or null. A state that disagrees gives null.
export function zipCountyLookup(data, zip, state) {
  const z5 = String(zip || '').trim().slice(0, 5);
  if (!data || !data.z || !Array.isArray(data.counties) || !/^\d{5}$/.test(z5)) return null;
  const i = data.z[z5];
  if (i == null) return null;
  const [name, st] = String(data.counties[i] || '').split('|');
  if (!name || !/^[A-Z]{2}$/.test(st || '')) return null;
  if (state && String(state).trim().toUpperCase() !== st) return null;
  return { name, fill: name.replace(/ County$/, ''), state: st, zip: z5 };
}
// The data file is fetched once, from this site only, and only after a ZIP is typed (~90 KB compressed). A failed fetch
// means no ZIP suggestion; it is tried again on the next ZIP.
let _zipData = null, _zipLoad = null;
export function zipCountyData() { return _zipData; }
export function loadZipCounty() {
  if (_zipData) return Promise.resolve(_zipData);
  if (_zipLoad) return _zipLoad;
  if (typeof fetch !== 'function') return Promise.resolve(null);
  let url; try { url = new URL('../../data/zip-county-2020.json', import.meta.url).href; } catch { return Promise.resolve(null); }
  _zipLoad = fetch(url).then((r) => (r && r.ok ? r.json() : null))
    .then((d) => { _zipData = d && d.z && Array.isArray(d.counties) ? d : null; _zipLoad = null; return _zipData; })
    .catch(() => { _zipLoad = null; return null; });
  return _zipLoad;
}

// Counties DealFit holds tax data for in a state (suggestions only — any county may be typed).
export function countiesFor(state, jurisdictions) {
  const st = toStateCode(state);
  return [...new Set((jurisdictions || []).filter(j => j.state === st && j.county).map(j => cleanCounty(j.county)))].sort();
}

// ─── Wave 2026-12-13 · layered location entry (owner direction §5) ─────────────────────────────────────────────────────
// Suggestions only, from what DealFit already holds (its tax jurisdictions, its markets and the metro places it maps): never
// an exhaustive city list, never a paid lookup, and any city may still be typed by hand.
// places: [{ city, state, county? }]. Returns the cities for one state (sorted), or "City, ST" for every state when none is chosen.
export function placeSuggestions(state, places) {
  const st = toStateCode(state), seen = new Set(), out = [];
  for (const p of places || []) {
    const ps = toStateCode(p && p.state), city = String((p && p.city) || '').trim();
    if (!ps || !city || (st && ps !== st)) continue;
    const v = st ? city : city + ', ' + ps; const k = v.toLowerCase();
    if (!seen.has(k)) { seen.add(k); out.push(v); }
  }
  return out.sort((a, b) => a.localeCompare(b));
}
// "Rock Hill, SC" / "Austin, Texas" → { city, state }; anything else → null (the text stays a plain city).
export function splitCityState(text) {
  const m = String(text || '').match(/^\s*([^,]+?)\s*,\s*([A-Za-z .]{2,})\s*$/);
  if (!m) return null;
  const st = toStateCode(m[2]);
  return st ? { city: m[1].trim(), state: st } : null;
}
// The county DealFit's tax data uses for a city, as a SUGGESTION (r1 M2: never filled in on its own; the investor confirms).
// { county, partial } — partial = the data itself says it covers only part of the city (a city spanning counties). Unknown,
// or more than one county on record → null: DealFit never infers a jurisdiction from an ambiguous location.
export function countySuggestion(state, city, jurisdictions) {
  const st = toStateCode(state), c = String(city || '').trim().toLowerCase().replace(/^(city|town) of\s+/, '');
  if (!st || !c) return null;
  const rows = (jurisdictions || []).filter(j => j.state === st && j.county && String(j.city || '').trim().toLowerCase() === c);
  const counties = new Set(rows.map(j => cleanCounty(j.county)));
  if (counties.size !== 1) return null;
  return { county: [...counties][0], partial: rows.some(j => /\bpart\b|\bportion\b/i.test([j.note, j.source].map(x => String(x || '')).join(' '))) };   // r2 N2: Amarillo records it in source
}
// Kept for callers that only need a confident single county: '' when unknown, ambiguous or covering only part of the city.
export function countyForCity(state, city, jurisdictions) {
  const x = countySuggestion(state, city, jurisdictions);
  return x && !x.partial ? x.county : '';
}

// ─── 3.5.0 · owner phone audit 2026-12-21 (LOC-01 / LOC-04 / LOC-05) ───────────────────────────────────────────────────
// One-tap SUGGESTIONS for City / State. The address parser (clearpath.js parseCityState) still fills nothing on a guess: it
// prefers blank over wrong, because the state drives the tax estimate and Clear Path's own licensing review. When it leaves
// the boxes blank, these two pure helpers say what the address or the typed city most likely means, and the investor
// confirms with a tap. Nothing here writes a field.
const STREET_SUFFIX = new Set(['st', 'street', 'ave', 'avenue', 'av', 'rd', 'road', 'dr', 'drive', 'ln', 'lane', 'blvd', 'boulevard', 'ct', 'court', 'way', 'wy',
  'hwy', 'highway', 'pl', 'place', 'pkwy', 'parkway', 'cir', 'circle', 'ter', 'terrace', 'trl', 'trail', 'sq', 'square', 'loop', 'run', 'row', 'pike', 'xing', 'crossing']);
const UNIT_LINE = /^(apt|apartment|suite|ste|unit|bldg|building|floor|fl|lot|rm|room|#)\b/i;
const ADMIN_LINE = /\b(county|parish|borough|township|twp|municipio)\.?$/i;
const cityLike = (s) => /^[A-Za-z][A-Za-z .'\u2019-]{2,40}$/.test(s) && s.trim().split(/\s+/).length <= 4 && !UNIT_LINE.test(s) && !ADMIN_LINE.test(s) && !toStateCode(s) && !/^[A-Z]{2,3}$/.test(s.trim());
// "300 Greenwood Ave, Memphis, Tennessee" → { city: 'Memphis', state: 'TN' } (a spelled-out one-word state with no ZIP, which the
// parser will not fill); "400 Birch St. Indianapolis, IN" → { city: 'Indianapolis', state: 'IN' } (no comma before the city).
// null when the address does not end in a state, or no plausible city sits before it.
export function addressGuess(addr) {
  let s = String(addr || '').replace(/[\r\n;\t]+/g, ',').trim().replace(/[\s,]+$/, '');
  s = s.replace(/[ ,]+\d{5}(?:-?\d{4})?\s*$/, '').trim().replace(/[\s,]+$/, '');
  const parts = s.split(',').map(p => p.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  const st = toStateCode(parts[parts.length - 1]);
  if (!st) return null;
  const prev = parts[parts.length - 2];
  if (parts.length >= 3 && cityLike(prev)) return { city: prev, state: st };
  if (!/\d/.test(prev)) return null;
  const words = prev.split(/\s+/);
  const isSuffix = (w) => STREET_SUFFIX.has(String(w || '').replace(/\./g, '').toLowerCase());
  let cut = -1;
  words.forEach((w, i) => { if (isSuffix(w)) cut = i; });
  // Two suffix words in a row ("Main St St Louis", "Elm Ave St Paul", "Elm St Terrace Park"): the second begins the city.
  if (cut >= 2 && isSuffix(words[cut - 1])) cut -= 1;
  if (cut < 1 || cut === words.length - 1) return null;
  let rest = words.slice(cut + 1);
  while (rest.length > 1 && /^(N|S|E|W|NE|NW|SE|SW)\.?$/i.test(rest[0])) rest = rest.slice(1);   // "Peachtree St NE Atlanta"
  if (rest.length > 4) return null;
  const city = rest.join(' ');
  return cityLike(city) ? { city, state: st } : null;
}
function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]; let rowMin = i;
    for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (cur[j] < rowMin) rowMin = cur[j]; }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}
// A typed city that is one or two letters away from exactly ONE place DealFit knows in that state ("Indianapilis" →
// "Indianapolis"). null when it matches a known place, is too short to judge, or is equally close to two places.
export function nearPlace(typed, candidates) {
  const t = String(typed || '').trim().toLowerCase();
  if (t.length < 5) return null;
  const list = [...new Set((candidates || []).map(c => String(c || '').trim()).filter(Boolean))];
  if (list.some(c => c.toLowerCase() === t)) return null;
  const max = t.length >= 8 ? 2 : 1;
  let best = null, bestD = max + 1, tie = false;
  for (const c of list) {
    if (c[0].toLowerCase() !== t[0]) continue;   // a typo rarely changes the first letter; "Clayton" is not a misspelt "Layton"
    const d = editDistance(t, c.toLowerCase(), max);
    if (d < bestD) { best = c; bestD = d; tie = false; } else if (d === bestD && d <= max) tie = true;
  }
  return best && bestD <= max && !tie ? best : null;
}
