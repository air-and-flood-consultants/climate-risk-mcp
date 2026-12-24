// Worldwide location of each asset.
// 1. Coordinates win: latitude/longitude columns, or "51.5072, -0.1276" (or with N/S/E/W) in the address.
// 2. Otherwise the address (plus city and country when given, each said once) is looked up on OpenStreetMap
//    Nominatim, at most LIMITS.maxGeocode per screening and never faster than one a second (the Nominatim usage
//    policy). Lookups are cached on Cloudflare for 24 hours only.
// 3. Of the matches, cities, towns and villages come before regions (Nominatim ranks Manila, Jakarta or Paris as
//    large areas), the boundary and the centre of one place count once, and the place's centre point is used.
//    When two different places match about equally well ("Cambridge": England or Massachusetts) the asset is not
//    located and the user is asked to add the country or state: a wrong country is worse than no answer.
//    Matches coarser than a town (a state, a county) are refused.
import { getJson, sleep } from "./http.js";
import { LIMITS } from "./config.js";

const num = (v) => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const s = v.trim().replace(/,/g, ".");
  if (!/^[-+]?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
};
const okLat = (v) => v != null && v >= -90 && v <= 90;
const okLon = (v) => v != null && v >= -180 && v <= 360;

// "51.5072, -0.1276", "51.5072 -0.1276", "51.5072N 0.1276W", "-33.86, 151.21"
export function parseCoords(text) {
  if (typeof text !== "string") return null;
  const t = text.trim();
  let m = t.match(/^\s*([-+]?\d{1,2}(?:\.\d+)?)\s*°?\s*([NS])?\s*[,;\s]\s*([-+]?\d{1,3}(?:\.\d+)?)\s*°?\s*([EW])?\s*$/i);
  if (!m) return null;
  let lat = Number(m[1]), lon = Number(m[3]);
  if (m[2] && /s/i.test(m[2])) lat = -Math.abs(lat);
  if (m[4] && /w/i.test(m[4])) lon = -Math.abs(lon);
  if (!okLat(lat) || !okLon(lon)) return null;
  if (!/\./.test(m[1]) && !/\./.test(m[3])) return null; // "12 34" is more likely a house number than a coordinate
  return { lat, lon: lon > 180 ? lon - 360 : lon };
}

export function coordsOf(a) {
  const lat = num(a.latitude), lon = num(a.longitude);
  if (okLat(lat) && okLon(lon)) {
    if (lat === 0 && lon === 0) return null;
    return { lat, lon: lon > 180 ? lon - 360 : lon };
  }
  return parseCoords(a.address);
}

// Spacing between Nominatim calls (the tests set it to 0, with the search stubbed).
export const NOMINATIM = { gapMs: 1100 };
let lastCall = 0;
async function nominatim(q, countrycode) {
  const wait = lastCall + NOMINATIM.gapMs - Date.now();
  if (wait > 0) await sleep(wait);
  lastCall = Date.now();
  const url = "https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=10&accept-language=en" +
    (countrycode ? `&countrycodes=${encodeURIComponent(countrycode)}` : "") + `&q=${encodeURIComponent(q)}`;
  try {
    return await getJson(url, { cacheTtl: LIMITS.geocodeCacheSeconds, timeoutMs: 8000 });
  } catch (e) {
    return e.status === 429 ? "RATE" : "ERROR";
  }
}

const PRECISION = (r) => {
  const rank = Number(r.place_rank || 0);
  if (rank >= 26) return "address";
  if (rank >= 17) return "street or district";
  if (rank >= 13) return "town";
  return "region";
};

// Settlements, by Nominatim's addresstype (or the type of a place node), and how much a match of each kind
// counts: a village of the same name rarely beats a city ("Lagos": Nigeria, not the village in France).
const SETTLEMENT = { city: "city", town: "town", municipality: "town", borough: "town", village: "village", hamlet: "village" };
const WEIGHT = { city: 1, town: 0.9, village: 0.8 };
const AMBIGUOUS = 0.85; // a different place scoring at least this share of the best one makes the name ambiguous
const SAME_PLACE_KM = 30; // matches closer than this are one place (a city's boundary, its centre node, its district)
const settlementOf = (r) => SETTLEMENT[r.addresstype] || (r.category === "place" ? SETTLEMENT[r.type] : null) || null;

const km = (a, b) => {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
};

// "Cambridge, England, United Kingdom": enough to tell same-named places apart.
function placeLabel(r) {
  const ad = r.address || {};
  const parts = [r.name || String(r.display_name || "").split(",")[0], ad.state || ad.region || ad.county || ad.state_district, ad.country];
  return parts.filter((p, i) => p && parts.indexOf(p) === i).join(", ");
}

// Picks the place from Nominatim's matches (up to 10). Returns { r, precision } for the match to use,
// { ambiguous: [labels], countries } when two or more places fit about equally well, { region: r } when only
// a region matched, or null.
export function choosePlace(results) {
  const all = (Array.isArray(results) ? results : [])
    .map((r, i) => ({ r, i, lat: Number(r.lat), lon: Number(r.lon), kind: settlementOf(r), rank: Number(r.place_rank || 0) }))
    .filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lon));
  if (!all.length) return null;
  const usable = all.filter((c) => c.kind || c.rank >= 13);
  if (!usable.length) return { region: all[0].r };
  for (const c of usable) c.score = (Number(c.r.importance) || 0) * (c.kind ? WEIGHT[c.kind] : 1);
  usable.sort((a, b) => b.score - a.score || a.i - b.i);
  const groups = [];
  for (const c of usable) {
    const g = groups.find((x) => x.members.some((m) => km(m, c) < SAME_PLACE_KM));
    if (g) g.members.push(c); else groups.push({ score: c.score, members: [c] });
  }
  const top = groups[0];
  const rivals = groups.slice(1).filter((g) => g.score >= AMBIGUOUS * top.score);
  if (rivals.length) {
    const opts = [top, ...rivals].slice(0, 3).map((g) => g.members[0].r);
    return { ambiguous: opts.map(placeLabel), countries: new Set(opts.map((r) => r.address?.country_code || "")).size };
  }
  // The centre: a place node of the same place if Nominatim gave one (its boundary's point can be a mere
  // centroid, e.g. Moscow's), otherwise the best match, whose point Nominatim takes from the boundary's label.
  const best = top.members.find((m) => m.kind && m.r.category === "place") || top.members[0];
  return { r: best.r, precision: best.kind ? `${best.kind} centre` : PRECISION(best.r) };
}

// The text to search for: address, city and country, each once ("Manila" and "Manila" is not "Manila, Manila",
// which finds a hamlet in California).
const norm = (s) => String(s).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export function searchText(a, withCountry = true) {
  const parts = [], seen = new Set();
  for (const v of [a.address, a.city, withCountry ? a.country : null]) {
    const s = v == null ? "" : String(v).trim();
    const n = s && norm(s);
    if (!n || seen.has(n)) continue;
    parts.push(s);
    seen.add(n);
    for (const seg of s.split(",")) { const k = norm(seg); if (k) seen.add(k); }
  }
  return parts.join(", ");
}

// Two-letter code from a country name or code the user gave (a short list covers most portfolios; anything
// else is added to the search text instead).
const CC = {
  uk: "gb", "united kingdom": "gb", "great britain": "gb", england: "gb", scotland: "gb", wales: "gb", "northern ireland": "gb",
  usa: "us", "united states": "us", "united states of america": "us", us: "us", america: "us",
  germany: "de", france: "fr", spain: "es", italy: "it", netherlands: "nl", belgium: "be", ireland: "ie", portugal: "pt",
  poland: "pl", sweden: "se", norway: "no", denmark: "dk", finland: "fi", switzerland: "ch", austria: "at", greece: "gr",
  india: "in", china: "cn", japan: "jp", "south korea": "kr", korea: "kr", singapore: "sg", "hong kong": "hk", australia: "au",
  "new zealand": "nz", canada: "ca", mexico: "mx", brazil: "br", argentina: "ar", chile: "cl", peru: "pe", colombia: "co",
  "south africa": "za", nigeria: "ng", kenya: "ke", egypt: "eg", morocco: "ma", "united arab emirates": "ae", uae: "ae",
  "saudi arabia": "sa", qatar: "qa", turkey: "tr", "türkiye": "tr", indonesia: "id", philippines: "ph", vietnam: "vn",
  "viet nam": "vn", thailand: "th", malaysia: "my", bangladesh: "bd", pakistan: "pk",
};
export function countryCode(c) {
  if (!c) return null;
  const s = String(c).trim().toLowerCase();
  if (/^[a-z]{2}$/.test(s)) return s === "uk" ? "gb" : s;
  return CC[s] || null;
}

// The reason for two numbers that cannot be a point, where there is nothing to search for.
const BAD_COORDS = "Check the coordinates (swapped, or in metres?): latitude runs from -90 to 90 and longitude from -180 to 360, and 0, 0 is taken as blank.";

// Locates every asset in place. Adds { location: {latitude, longitude, precision, found_as, country_code} } or
// { problem: "..." }, the latter with refused_point: { latitude, longitude, precision: null } when two numbers were given
// that cannot be a point. `search` false makes no address search (the downloads).
export async function locateAll(assets, { search = true } = {}) {
  let looked = 0;
  for (const a of assets) {
    const c = coordsOf(a);
    if (c) {
      a.location = { latitude: round6(c.lat), longitude: round6(c.lon), precision: "coordinates", found_as: null };
      continue;
    }
    const lat = num(a.latitude), lon = num(a.longitude);
    if (lat != null && lon != null) a.refused_point = { latitude: lat, longitude: lon, precision: null };
    const q = searchText(a, true);
    if (!search || q.length < 3) { a.problem = a.refused_point ? BAD_COORDS : "No address or coordinates"; continue; }
    if (looked >= LIMITS.maxGeocode) {
      a.problem = `Not looked up: only the first ${LIMITS.maxGeocode} addresses are searched in one go. Add latitude and longitude for the rest.`;
      continue;
    }
    looked++;
    const cc = countryCode(a.country);
    const query = cc ? searchText(a, false) || q : q;
    let res = await nominatim(query, cc);
    if (Array.isArray(res) && !res.length && cc) res = await nominatim(q, null);
    if (res === "RATE" || res === "ERROR") { a.problem = "The address search didn't respond. Try again, or add latitude and longitude."; continue; }
    const pick = choosePlace(res);
    if (!pick) { a.problem = "Address not found. Check it, or add latitude and longitude."; continue; }
    if (pick.region) { a.problem = `Only found as a region (${pick.region.display_name}). Add a fuller address or coordinates.`; continue; }
    if (pick.ambiguous) {
      a.problem = pick.countries > 1
        ? `"${query}" matches places in more than one country (${pick.ambiguous.join("; ")}). Add the country, or coordinates.`
        : `"${query}" matches more than one place (${pick.ambiguous.join("; ")}). Add the state or region, or coordinates.`;
      continue;
    }
    const r = pick.r;
    delete a.refused_point;   // placed by the address: the numbers passed over are not a refusal
    a.location = {
      latitude: round6(Number(r.lat)), longitude: round6(Number(r.lon)), precision: pick.precision,
      found_as: r.display_name, country_code: (r.address?.country_code || "").toUpperCase() || null,
    };
  }
  return looked;
}

const round6 = (v) => Math.round(v * 1e6) / 1e6;

// The reason an asset was not scored, followed by the point that was refused where one is known (refused_point). The card
// has the same rule in whyNot (app.html).
export function problemText(a) {
  const p = a.refused_point;
  if (!p) return a.problem;
  const lead = p.precision === "coordinates" ? "Coordinates read" : p.precision == null ? "Coordinates read, not usable" : "Point found from the address";
  return `${a.problem} ${lead}: latitude ${p.latitude}, longitude ${p.longitude}.`;
}

// One sentence naming the assets located from a town or city name only, so the reader knows which place was
// used and that coastal and river flooding can differ a lot across a city. "" when there are none.
export function centreNote(assets) {
  const by = (assets || []).filter((a) => a.overall && / centre$/.test(a.location?.precision || ""));
  if (!by.length) return "";
  const list = by.slice(0, 8).map((a) => `${a.name} (${a.location.found_as})`).join("; ") + (by.length > 8 ? `; and ${by.length - 8} more` : "");
  return `Located from a place name only, at the centre of the town or city: ${list}. Scores are for that point; flooding in particular can differ a lot across a city, so give a street address or coordinates for each site.`;
}
