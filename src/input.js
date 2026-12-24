// Turns whatever the user supplied (tool arguments, or rows read from a CSV / Excel file in the card)
// into a clean list of assets: { ref, name, address, city, country, latitude, longitude, type, value, revenue }.
import { LIMITS } from "./config.js";
import { readSum, unreadSums } from "./sums.js";

const ALIASES = {
  name: ["name", "asset", "asset name", "site", "site name", "property", "property name", "building", "facility", "location name", "title"],
  ref: ["id", "ref", "reference", "asset id", "asset ref", "site id", "code"],
  address: ["address", "full address", "street address", "location", "street", "address line 1", "addr", "postcode", "zip"],
  city: ["city", "town", "municipality", "locality"],
  country: ["country", "country name", "country code", "nation", "iso", "iso2", "iso3"],
  latitude: ["latitude", "lat", "y", "lat_dd", "latitude (dd)"],
  longitude: ["longitude", "lon", "long", "lng", "x", "lon_dd", "longitude (dd)"],
  type: ["type", "asset type", "use", "sector", "category", "property type", "asset class"],
  value: ["value", "asset value", "gav", "market value", "valuation", "replacement value", "replacement cost", "tiv", "insured value", "book value"],
  revenue: ["revenue", "annual revenue", "turnover", "annual turnover", "sales", "income", "rent", "rental income", "noi", "net operating income", "gross profit"],
};
const norm = (h) => String(h || "").toLowerCase().replace(/[_\-.]+/g, " ").replace(/\s+/g, " ").trim();

// Header row -> field for each column (unknown columns ignored). Exported for the tests and the card.
export function mapHeaders(headers) {
  const map = {};
  headers.forEach((h, i) => {
    const n = norm(h);
    for (const [field, names] of Object.entries(ALIASES)) {
      if (map[field] != null) continue;
      if (names.includes(n)) { map[field] = i; return; }
    }
  });
  // loose matches ("Site Latitude", "Asset Name (EN)")
  headers.forEach((h, i) => {
    const n = norm(h);
    if (map.latitude == null && /\blat/.test(n)) map.latitude = i;
    else if (map.longitude == null && /\b(lon|lng|long)/.test(n)) map.longitude = i;
    else if (map.name == null && /\bname\b/.test(n)) map.name = i;
    else if (map.address == null && /address/.test(n)) map.address = i;
  });
  return map;
}

const clip = (v, n) => (v == null ? null : String(v).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n) || null);

export function cleanAssets(list, { max = LIMITS.maxAssets } = {}) {
  if (!Array.isArray(list)) return { assets: [], dropped: 0 };
  const assets = [], kept = [];                        // kept: the rows that became assets, for the figures not read
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const a = {
      ref: clip(raw.ref ?? raw.id, 60),
      name: clip(raw.name, 120),
      address: clip(raw.address, 300),
      city: clip(raw.city, 80),
      country: clip(raw.country, 60),
      latitude: raw.latitude ?? raw.lat ?? null,
      longitude: raw.longitude ?? raw.lon ?? raw.lng ?? null,
      type: clip(raw.type, 60),
      value: readSum(raw.value),
      revenue: readSum(raw.revenue),
    };
    if (typeof a.latitude === "string") a.latitude = a.latitude.trim();
    if (typeof a.longitude === "string") a.longitude = a.longitude.trim();
    if (!a.name && !a.address && a.latitude == null) continue;
    a.name = a.name || a.address || `Asset ${assets.length + 1}`;
    assets.push(a);
    kept.push(raw);
    if (assets.length >= max) break;
  }
  return { assets, dropped: Math.max(0, list.length - assets.length), unread: unreadSums(kept) };
}
