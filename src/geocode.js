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
// 4. Where the row names a town, a street, house or postal code match is used only if its own address names that town or it
//    lies in or near the town's box ("2108, Boston" was found in Baltimore). Otherwise, and where the address is not found
//    at all, the town is searched alone, in the country given, and the centre of that city, town, village or district is
//    used with "address not found" in the precision. The asset is not located where the town alone is anything else, or
//    where several matches fit about equally well and all name the town (another place of that name). The address fields
//    read for the town, the four prefixes dropped from a name, the longer form of a name, the box, the 30 km and the kinds
//    of district are AFC's own choices.
// 5. A postal code from a postal code column is used only through a match that the service itself calls a postal code. A
//    postal code with no town and no country is located only if it has a letter and a digit and is found in one country.
//    The country's letters may be missing from the cell ("1010" for LV-1010) where the row gives that country.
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
const SAME_PLACE_KM = 30; // matches closer than this are one place (a city's boundary, its centre node, its district); a match this close to a town's box is near the town
const settlementOf = (r) => SETTLEMENT[r.addresstype] || (r.category === "place" ? SETTLEMENT[r.type] : null) || null;
const NOT_THERE = " (address not found)"; // added to a town centre's precision when the row's address was not found there
// The labels (addresstype) under which the town alone is a district of a town or city, whose centre is used like a town's
// (Buckhead in Atlanta). "district" is left out: the service ranks such a place with counties.
const DISTRICT = new Set(["suburb", "neighbourhood", "quarter", "subdivision", "city_district"]);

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

// Picks the place from Nominatim's matches (up to 10). Returns { r, precision, members } for the match to use (members:
// the matches counted as the same place), { ambiguous: [labels], countries, offered } when two or more places fit about
// equally well (offered: the matches behind the labels), { region: r } when only a region matched, or null.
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
    const offered = [top, ...rivals].slice(0, 3).map((g) => g.members[0].r);
    return { ambiguous: offered.map(placeLabel), countries: new Set(offered.map((r) => r.address?.country_code || "")).size, offered };
  }
  // The centre: a place node of the same place if Nominatim gave one (its boundary's point can be a mere
  // centroid, e.g. Moscow's), otherwise the best match, whose point Nominatim takes from the boundary's label.
  const best = top.members.find((m) => m.kind && m.r.category === "place") || top.members[0];
  return { r: best.r, precision: best.kind ? `${best.kind} centre` : PRECISION(best.r), members: top.members.map((m) => m.r) };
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

// The codes under which the search service files places: the keys of Nominatim's settings/country_settings.yaml, read on
// 28 December 2026. It files Hong Kong under China and Puerto Rico under the United States, for example, and two letters
// that are no country's find nothing. A search is limited to a country only for a code in this list; otherwise the country
// stays in the text searched.
export const HELD = new Set(("ad ae af ag ai al am ao ar at au az ba bb bd be bf bg bh bi bj bm bn bo br bs bt bw by bz ca cd cf cg ch ci ck cl cm cn co cr cu cv cy cz " +
  "de dj dk dm do dz ec ee eg eh er es et fi fj fk fm fo fr ga gb gd ge gg gh gi gl gm gn gq gr gs gt gw gy hn hr ht hu id ie il im in io iq ir is it je jm jo jp " +
  "ke kg kh ki km kn kp kr kw ky kz la lb lc li lk lr ls lt lu lv ly ma mc md me mg mh mk ml mm mn mr ms mt mu mv mw mx my mz na ne ng ni nl no np nr nu nz om " +
  "pa pe pg ph pk pl pn ps pt pw py qa ro rs ru rw sa sb sc sd se sg sh si sk sl sm sn so sr ss st sv sy sz tc td tg th tj tk tl tm tn to tr tt tv tw tz " +
  "ua ug us uy uz va vc ve vg vn vu ws xk ye za zm zw").split(" "));

// The reason for two numbers that cannot be a point, where there is nothing to search for.
const BAD_COORDS = "Check the coordinates (swapped, or in metres?): latitude runs from -90 to 90 and longitude from -180 to 360, and 0, 0 is taken as blank.";

const NOT_FOUND = "Address not found. Check it, or add latitude and longitude.";
const NO_ANSWER = "The address search didn't respond. Try again, or add latitude and longitude.";
// The reason a reading of an answer (choosePlace) gives no one place to use, or null. `text` is what was searched for.
function noPlace(pick, text) {
  if (!pick) return NOT_FOUND;
  if (pick.region) return `Only found as a region (${pick.region.display_name}). Add a fuller address or coordinates.`;
  if (!pick.ambiguous) return null;
  return pick.countries > 1
    ? `"${text}" matches places in more than one country (${pick.ambiguous.join("; ")}). Add the country, or coordinates.`
    : `"${text}" matches more than one place (${pick.ambiguous.join("; ")}). Add the state or region, or coordinates.`;
}

// ---------------------------------------------------------------- is the match in the row's town?
const TOWN_FIELDS = ["city", "town", "village", "hamlet", "municipality", "borough", "city_district", "suburb"];
// A name in an answer without its leading words: "London Borough of Richmond upon Thames" is "richmond upon thames".
const bare = (s) => norm(s).replace(/^(greater|city of|london borough of|royal borough of) /, "");
// The names that count for a row's town: the field, and its part before the first comma ("Boston, MA"). None: no town.
const townNames = (city) => { const s = String(city ?? ""); return [norm(s), norm(s.split(",")[0])].filter(Boolean); };
// Whether a match's own address names the town, in full or in a longer form ("Kingston upon Thames" for Kingston).
const namesTown = (r, names) => TOWN_FIELDS.some((f) => {
  const v = r.address?.[f];
  return !!v && [norm(v), bare(v)].some((x) => names.some((n) => x === n || x.startsWith(`${n} `)));
});
const pointOf = (r) => ({ lat: Number(r.lat), lon: Number(r.lon) });
// Nominatim's box of a match, [south, north, west, east]; a match without one is a box of no size at its point.
function boxOf(r) {
  const b = (r.boundingbox || []).map(Number), p = pointOf(r);
  return b.length === 4 && b.every(Number.isFinite) ? b : [p.lat, p.lat, p.lon, p.lon];
}
// How far a match lies outside a box, in km (0 inside it).
function outside(r, [south, north, west, east]) {
  const p = pointOf(r), clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
  return km(p, { lat: clamp(p.lat, south, north), lon: clamp(p.lon, west, east) });
}
// Whether a match is near the town: `T` is choosePlace's reading of the town searched alone, one place or only a region.
function nearTown(r, T) {
  if (T.region) {
    // in the region's box with the region's own ISO 3166-2 code, or just over its border
    const ad = T.region.address || {}, level = (k) => Number(k.slice("ISO3166-2-lvl".length));
    const code = Object.keys(ad).filter((k) => /^ISO3166-2-lvl\d+$/.test(k)).sort((a, b) => level(b) - level(a))[0];
    return (!!code && r.address?.[code] === ad[code] && outside(r, boxOf(T.region)) === 0) || km(pointOf(r), pointOf(T.region)) < SAME_PLACE_KM;
  }
  const name = bare(T.r.name || "");
  const places = [T.r, ...T.members.filter((m) => m !== T.r && settlementOf(m) && bare(m.name || "") === name)];
  return places.some((m) => outside(r, boxOf(m)) < SAME_PLACE_KM);
}

// Whether the text searched was the town alone, with or without the country.
const townOnly = (a, searched) => [false, true].some((withCountry) => norm(searched) === norm(searchText({ city: a.city, country: a.country }, withCountry)));

// Postal codes compared without their spaces and punctuation ("E145AB" is "E14 5AB").
const squash = (s) => norm(s).replace(/ /g, "");
// Whether the country the row gives is the match's: by its two-letter code (`cc`), or, where `cc` is null, by the
// English name the service uses, "St" read as "Saint".
const givenCountry = (r, a, cc) => (cc ? r.address?.country_code === cc
  : !!norm(a.country ?? "") && norm(a.country).replace(/^st /, "saint ") === norm(r.address?.country ?? ""));
// Whether a match is the postal code of a postal code column's cell: the service calls it a postal code, and it is the
// cell, or stands in it as whole words ("02108-1234" holds 02108), or is the cell with the match's own country letters in
// front ("LV-1010" for 1010) where the row gives that country.
const isCodeOf = (r, a, cc) => r.addresstype === "postcode" && !!r.address?.postcode &&
  (squash(r.address.postcode) === squash(a.postcode) || ` ${norm(a.postcode)} `.includes(` ${norm(r.address.postcode)} `) ||
    (givenCountry(r, a, cc) && squash(r.address.postcode) === `${r.address.country_code}${squash(a.postcode)}`));

// A row with no town and no country is a postal code and nothing else where it comes from a postal code column, or where
// the match is a postal code that is the whole address. Another country can have the same code, so it is located only
// where the matches for the code are in one country and are one place, and the code the service returned has a letter and
// a digit. `raw` is the whole answer and `res` its matches that are a column's code. Returns null for any other row,
// { pick } for the place to use, or {} where the row is not located.
function loneCode(a, raw, res, pick) {
  if (townNames(a.city).length || String(a.country ?? "").trim()) return null;
  const typed = pick?.r?.addresstype === "postcode" && pick.r.address?.postcode;
  if (!a.postcode && !(typed && squash(a.address) === squash(typed))) return null;
  const matches = a.postcode ? res : raw.filter((r) => r.addresstype === "postcode" && squash(r.address?.postcode || "") === squash(a.address));
  const place = choosePlace(matches);
  const code = String(place?.r?.address?.postcode || "");
  const sure = !!place?.r && new Set(matches.map((r) => r.address?.country_code)).size === 1 && /\p{L}/u.test(code) && /\p{Nd}/u.test(code);
  return sure ? { pick: place } : {};
}

// Checks the first answer `res`, read as `pick`, against the row's town. `searched` is the text that gave it. `filter` is
// the country the town is searched in (null for none), which can differ from the one that gave the answer. Returns
// { pick } to go on with, or { problem }. `towns` keeps this screening's answers for towns searched alone, so each is
// asked for once.
async function inTown(a, res, pick, searched, filter, towns) {
  const names = townNames(a.city), town = { city: a.city, country: a.country };
  const found = pick && !pick.region ? pick : null;   // an empty answer, or only a region, goes on to the town
  // nothing to check: no town, the town alone was searched, or a city, town or village
  if (!names.length || townOnly(a, searched) || (found && (found.offered || [found.r]).some(settlementOf))) return { pick };
  if (found?.r && namesTown(found.r, names)) return { pick };

  const text = searchText(town, !filter), key = `${text}|${filter || ""}`;
  const answer = towns.get(key) || await nominatim(text, filter);
  if (!Array.isArray(answer)) return { problem: NO_ANSWER };
  towns.set(key, answer);
  const T = choosePlace(answer);
  if (T?.ambiguous) return { problem: noPlace(T, text) };
  if (found?.r && T && nearTown(found.r, T)) return { pick };
  if (!T || T.region) return { problem: noPlace(T, text) };
  // other matches of the first answer, finer than a town, that name this town and are near it
  const known = [...names, bare(T.r.name || "")].filter(Boolean);
  const others = choosePlace(res.filter((r) => Number(r.place_rank) >= 13 && !settlementOf(r) && namesTown(r, known) && nearTown(r, T)));
  if (others) return { pick: others };
  // none, and every place the first answer offered (at most three are offered, and only those are read) names the town, as
  // the row spells it or as the town's own match does: another place of that name, still not guessed
  if (found?.offered?.every((r) => namesTown(r, known))) return { pick };
  // otherwise the town's centre, where the town alone is a city, town or village, or a district of one
  if (settlementOf(T.r)) return { pick: { r: T.r, precision: T.precision + NOT_THERE } };
  if (DISTRICT.has(T.r.addresstype)) return { pick: { r: T.r, precision: `district centre${NOT_THERE}` } };
  return { problem: NOT_FOUND };
}

// Locates every asset in place. Adds { location: {latitude, longitude, precision, found_as, country_code} } or
// { problem: "..." }, the latter with refused_point: { latitude, longitude, precision: null } when two numbers were given
// that cannot be a point. `search` false makes no address search (the downloads).
export async function locateAll(assets, { search = true } = {}) {
  let looked = 0;
  const towns = new Map();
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
    const given = countryCode(a.country);
    const cc = given && HELD.has(given) ? given : null;
    const query = cc ? searchText(a, false) || q : q;
    let searched = query;
    let answer = await nominatim(query, cc);
    if (Array.isArray(answer) && !answer.length && cc) { searched = q; answer = await nominatim(q, null); }
    if (answer === "RATE" || answer === "ERROR") { a.problem = NO_ANSWER; continue; }
    const raw = Array.isArray(answer) ? answer : [];
    // for a postal code column, only the matches that are that postal code, unless the text searched was the town alone
    const res = a.postcode && !townOnly(a, searched) ? raw.filter((r) => isCodeOf(r, a, cc)) : raw;
    const first = choosePlace(res);
    const lone = loneCode(a, raw, res, first);
    if (lone && !lone.pick) {
      a.problem = a.postcode && !res.length ? `No postal code was found for "${query}". Check it, or add the country, the town or coordinates.`
        : `"${query}" is a postal code, and another country can have the same one. Add the country or the town, or coordinates.`;
      continue;
    }
    // the town is searched in the country given, whichever try gave the answer
    const checked = lone || await inTown(a, res, first, searched, cc, towns);
    const problem = checked.problem || noPlace(checked.pick, query);
    if (problem) { a.problem = problem; continue; }
    const { r, precision } = checked.pick;
    delete a.refused_point;   // placed by the address: the numbers passed over are not a refusal
    a.location = {
      latitude: round6(Number(r.lat)), longitude: round6(Number(r.lon)), precision,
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

// One sentence naming the assets located at a town, city or district centre, from the name alone or because the address
// was not found there, so the reader knows which place was used and that coastal and river flooding can differ a lot
// across a city. "" when there are none.
export function centreNote(assets) {
  const by = (assets || []).filter((a) => a.overall && (a.location?.precision || "").replace(NOT_THERE, "").endsWith(" centre"));
  if (!by.length) return "";
  const why = (a) => (a.location.precision.endsWith(NOT_THERE) ? "; its address was not found there" : "");
  const list = by.slice(0, 8).map((a) => `${a.name} (${a.location.found_as}${why(a)})`).join("; ") + (by.length > 8 ? `; and ${by.length - 8} more` : "");
  const places = by.some((a) => a.location.precision.startsWith("district centre")) ? "town, city or district" : "town or city";
  return `Located from a place name only, at the centre of the ${places}: ${list}. Scores are for that point; flooding in particular can differ a lot across a city, so give a street address or coordinates for each site.`;
}
