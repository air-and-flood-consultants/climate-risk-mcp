// Turns whatever the user supplied (tool arguments, or rows read from a CSV / Excel file in the card)
// into a clean list of assets: { ref, name, address, city, country, latitude, longitude, type, value, revenue } and, where a
// currency was read, value_currency and revenue_currency; where the address is a postal code column's cell, postcode; where
// a state or region column has a cell, state, and state_name_only for a region (both only for the address search).
import { LIMITS } from "./config.js";
import { readSum, unreadSums, moneyMarks } from "./sums.js";
import { searchCode, HELD } from "./geocode.js";   // geocode.js does not import this file

export const ALIASES = {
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
  currency: ["currency", "currency code", "loccurrency"],   // the currency of the value and the revenue (c257); nothing is converted
};
// Open Exposure Data (OED 5.0.0) location file names, after norm(). They only fill a field no other column gave (c157).
export const OED_ALIASES = { name: ["locname"], ref: ["locnumber"], country: ["countrycode"], value: ["buildingtiv"] };

// Other names for the type, tried last and in this order, only where no other column and no occupancy code gave one (c196).
// The order is AFC's judgement. A column is taken only when more than half of its filled cells are words (two letters in a
// row, and not written as a percentage), because "occupancy" can mean the share let. One half is AFC's own choice.
export const LATE_TYPES = ["activity", "site activity", "occupancy type", "building type", "line of business", "occupancy", "industry"];
// Other names for the address, tried in this order only where no other column gave one, and only for a column with a filled
// cell. A column whose header is in POSTCODES holds postal codes, whichever pass found it: it goes to the server as
// `postcode` (c231). Both lists and the order are AFC's judgement.
export const LATE_ADDRESS = ["street 1", "street1", "postal code", "post code", "zip code", "zipcode", "postalcode"];
export const POSTCODES = ["postcode", "zip", "postal code", "post code", "zip code", "zipcode", "postalcode"];
// The names of a state or region column, tried in this order; only one column is taken, and only one with a filled cell. It
// checks the place found (geocode.js, c272). A `Region` column goes to the server as `region`: its short codes are not read.
export const LATE_STATES = ["state", "province", "region"];
const SHARE = /%|\d\s*pc(?!\p{L})|(?:^|[^\p{L}])(?:per ?cent|pct)(?!\p{L})/iu;
const holdsWords = (rows, i) => {
  const filled = rows.map((r) => String(r?.[i] ?? "").trim()).filter(Boolean);
  return filled.filter((v) => /\p{L}{2}/u.test(v) && !SHARE.test(v)).length * 2 > filled.length;
};

// OED's OccupancyCode as a class word that assetClass() in impacts.js knows (c157). The codes and their names are from
// OccupancyValues.csv of OED 5.0.0 (Oasis Loss Modelling Framework, CC0 1.0). The match to a class is AFC's reading of
// OED's names, not Oasis's. 123 of OED's 217 codes are here ("a-b" is every code from a to b); the rest are not guessed.
export const OED_CLASS = {
  Hotel: "1053 1115 1116",
  "Data centre": "2306",
  Warehouse: "1102 1122",
  "Care home": "1107",
  Residential: "1050-1052 1054-1058 1070-1073",
  Industrial: "1150-1159 1300-1303 1305 2000 2050-2058 2100-2111 2150-2154 2200-2208 2250-2253 2300-2305 2350-2352 2400-2404 " +
    "2450 2460 2461 2500 2505 2510 2515 2520 2521 2530 2541-2543 2550 2560 2600 2610-2613 2760 2780",
  Agricultural: "1351 1352 1360 1370 2155 2700",
  Retail: "1101",
  Hospital: "1106",
  Clinic: "1105",
  Office: "1100 1104 1125 1210",
};
const OED_WORD = new Map();
for (const [word, codes] of Object.entries(OED_CLASS)) {
  for (const part of codes.split(" ")) {
    const [from, to = from] = part.split("-").map(Number);
    for (let code = from; code <= to; code++) OED_WORD.set(String(code), word);
  }
}

// The type text for an asset with an OED occupancy code and no type column; null when the code is empty. A code that is
// not in the table gives a text that matches no class, so it is screened as the assumed office, "type not recognised".
export function oedType(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  const code = /^(\d+)(\.0)?$/.exec(s)?.[1];
  const word = OED_WORD.get(code);
  const text = word ? `${word} (OED ${code})` : `OED occupancy code ${code ?? "not read"}`;
  return clip(text, 60);
}

const norm = (h) => String(h || "").toLowerCase().replace(/[_\-.]+/g, " ").replace(/\s+/g, " ").trim();

// Header row -> field for each column (unknown columns ignored). `rows` are the data rows as arrays of cells; without
// them no name in LATE_TYPES or LATE_ADDRESS is taken. Exported for the tests; the card (app.html) has its own copy of the
// mapper, and the tests hold the two together.
export function mapHeaders(headers, rows = []) {
  const map = {};
  headers.forEach((h, i) => {
    const n = norm(h);
    for (const [field, names] of Object.entries(ALIASES)) {
      if (map[field] != null) continue;
      if (names.includes(n)) { map[field] = i; return; }
    }
  });
  // loose matches ("Site Latitude", "Asset Name (EN)"), for a column that has no field yet
  headers.forEach((h, i) => {
    const n = norm(h);
    if (Object.values(map).includes(i)) return;
    if (map.latitude == null && /\blat/.test(n)) map.latitude = i;
    else if (map.longitude == null && /\b(lon|lng|long)/.test(n)) map.longitude = i;
    else if (map.name == null && /\bname\b/.test(n)) map.name = i;
    else if (map.address == null && /address/.test(n)) map.address = i;
  });
  // OED's names, last, so no column mapped above can move (c157)
  headers.forEach((h, i) => {
    const n = norm(h);
    for (const [field, names] of Object.entries(OED_ALIASES)) if (map[field] == null && names.includes(n)) map[field] = i;
  });
  // The late address names, only where no other column gave the address; then a postal code column is named as one (c231)
  if (map.address == null) {
    for (const name of LATE_ADDRESS) {
      const i = headers.findIndex((h, k) => norm(h) === name && rows.some((r) => String(r?.[k] ?? "").trim()));
      if (i >= 0) { map.address = i; break; }
    }
  }
  if (map.address != null && POSTCODES.includes(norm(headers[map.address]))) {
    map.postcode = map.address;
    delete map.address;
  }
  // A state or province column, or else a region column (c272)
  for (const name of LATE_STATES) {
    const i = headers.findIndex((h, k) => norm(h) === name && rows.some((r) => String(r?.[k] ?? "").trim()));
    if (i >= 0) { map[name === "region" ? "region" : "state"] = i; break; }
  }
  // The occupancy code is read only when the file has no type column at all
  if (map.type == null) {
    const i = headers.findIndex((h) => norm(h) === "occupancycode");
    if (i >= 0) map.oed_occupancy = i;
  }
  // Last: a type only where no other column gave one (c196)
  if (map.type == null && map.oed_occupancy == null) {
    for (const name of LATE_TYPES) {
      const i = headers.findIndex((h, k) => norm(h) === name && holdsWords(rows, k));
      if (i >= 0) { map.type = i; break; }
    }
  }
  return map;
}

const clip = (v, n) => (v == null ? null : String(v).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n) || null);

// A state or region cell that only stands for "nothing" ("-", "N/A", "Unknown") is read as empty (c308). "NA" is also an
// ISO 3166-2 code in these six countries, so in a State or Province column "NA" or "n.a." is kept there, and where the
// country is missing, not read, or one the address search is not limited to. The words and the list are AFC's own choices.
const BLANK = new Set(["", "na", "none", "unknown", "tbc", "tbd", "notapplicable", "notavailable"]);
const NA = /^n[.\s]*a[.\s]*$/i;                                  // "NA", "n.a.": what the state's check can read as a code
const NA_CODE = new Set("az es iq it lb ng".split(" "));         // the countries with an ISO 3166-2 code ending in -NA
const stateCell = (v, keepNA) => {
  const s = clip(v, 60), key = (s || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  return BLANK.has(key) && !(keepNA && NA.test(s)) ? null : s;
};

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
      type: clip(raw.type, 60) ?? oedType(raw.oed_occupancy),
      value: readSum(raw.value),
      revenue: readSum(raw.revenue),
      ...moneyMarks(raw),                       // value_currency and revenue_currency, each only when there is a mark (c257)
    };
    // A postal code column with no address beside it is the address, marked as a code (c231). The key is set only then.
    const code = clip(raw.postcode, 300);
    if (!a.address && code) { a.address = code; a.postcode = code; }
    // A state or province, or else a region, checks the place found (c272). The keys are set only when they hold something:
    // a placeholder counts as nothing (c308). Short codes are not read under Region, so "NA" is always nothing there.
    const cc = searchCode(a.country);
    const state = stateCell(raw.state, !HELD.has(cc) || NA_CODE.has(cc)), region = stateCell(raw.region, false);
    if (state) a.state = state;
    else if (region) { a.state = region; a.state_name_only = true; }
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
