// Worldwide location of each asset.
// 1. Coordinates win: latitude/longitude columns, or "51.5072, -0.1276" (or with N/S/E/W) in the address.
// 2. Otherwise the address (plus city and country when given) is looked up on OpenStreetMap Nominatim, at most
//    LIMITS.maxGeocode per screening and never faster than one a second (the Nominatim usage policy). Lookups
//    are cached on Cloudflare for 24 hours only. Results coarser than a town are refused.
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

let lastCall = 0;
async function nominatim(q, countrycode) {
  const wait = lastCall + 1100 - Date.now();
  if (wait > 0) await sleep(wait);
  lastCall = Date.now();
  const url = "https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=1&accept-language=en" +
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

// Locates every asset in place. Adds { location: {latitude, longitude, precision, found_as, country_code} } or
// { problem: "..." }.
export async function locateAll(assets) {
  let looked = 0;
  for (const a of assets) {
    const c = coordsOf(a);
    if (c) {
      a.location = { latitude: round6(c.lat), longitude: round6(c.lon), precision: "coordinates", found_as: null };
      continue;
    }
    const q = [a.address, a.city, a.country].filter((x) => x && String(x).trim()).join(", ").trim();
    if (q.length < 3) { a.problem = "No address or coordinates"; continue; }
    if (looked >= LIMITS.maxGeocode) {
      a.problem = `Not looked up: only the first ${LIMITS.maxGeocode} addresses are searched in one go. Add latitude and longitude for the rest.`;
      continue;
    }
    looked++;
    const cc = countryCode(a.country);
    const query = cc ? [a.address, a.city].filter(Boolean).join(", ") || q : q;
    let res = await nominatim(query, cc);
    if (Array.isArray(res) && !res.length && cc) res = await nominatim(q, null);
    if (res === "RATE" || res === "ERROR") { a.problem = "The address search didn't respond. Try again, or add latitude and longitude."; continue; }
    const r = Array.isArray(res) ? res[0] : null;
    if (!r) { a.problem = "Address not found. Check it, or add latitude and longitude."; continue; }
    const precision = PRECISION(r);
    if (precision === "region") { a.problem = `Only found as a region (${r.display_name}). Add a fuller address or coordinates.`; continue; }
    a.location = {
      latitude: round6(Number(r.lat)), longitude: round6(Number(r.lon)), precision,
      found_as: r.display_name, country_code: (r.address?.country_code || "").toUpperCase() || null,
    };
  }
  return looked;
}

const round6 = (v) => Math.round(v * 1e6) / 1e6;
