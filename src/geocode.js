// Worldwide location of each asset.
// 1. Coordinates win: latitude/longitude columns, or "51.5072, -0.1276" (or with N/S/E/W) in the address.
// 2. Otherwise the address (plus city and country when given, each said once) is looked up on OpenStreetMap
//    Nominatim, at most LIMITS.maxGeocode per screening, one search at a time in each running copy of the engine, at
//    least 1.1 seconds after the last answer (the Nominatim usage policy). Lookups are cached on Cloudflare for 24
//    hours only.
// 3. Of the matches, cities, towns and villages come before regions (Nominatim ranks Manila, Jakarta or Paris as
//    large areas), the boundary and the centre of one place count once, and the place's centre point is used.
//    When two different places match about equally well ("Cambridge": England or Massachusetts) the asset is not
//    located and the user is asked to add the country or state: a wrong country is worse than no answer.
//    Matches coarser than a town (a state, a county) are refused. A name typed alone that finds only an area or water that
//    reaches more than 15 km from its point (an island, a park, a lake, a ceremonial county) gives way to a town of
//    exactly that name inside it (not a municipality that itself reaches that far), and is otherwise refused; some kinds
//    are not refused for their size (c318, c325).
// 4. Where the row names a town, a street, house or postal code match is used only if its own address names that town or it
//    lies in or near the town's box ("2108, Boston" was found in Baltimore). Otherwise, and where the address is not found
//    at all, the town is searched alone, in the country given, and the centre of that city, town, village or district is
//    used with "address not found" in the precision. The asset is not located where the town alone is anything else, or
//    where several matches fit about equally well and all name the town (another place of that name). The address fields
//    read for the town, the four prefixes dropped from a name, the longer form of a name, the box, the 30 km and the kinds
//    of district are AFC's own choices.
// 5. A postal code from a postal code column is used only through a match that the service itself calls a postal code. A
//    postal code with no town and no country is located only if it has a letter and a digit and is found in one country.
//    The country's letters may be missing from the cell ("1010" for LV-1010) where the row gives that country. A cell
//    that has them with a hyphen or a space ("LV-1010") is then searched with them joined on ("LV1010") (c308).
// 6. A state or region column is a check on the place found by the rules above, never a part of their searches. A place in
//    the state given is kept. Otherwise the town is looked up with its state, and where the state can't be matched the
//    place stays, marked, or the row stays refused. A street that the service files in no such state is still kept where
//    it names the town and the town's name alone means the town in the state (c272), unless the service files the two in
//    different first-level areas (c308). A region's name with its own state's code ("Colorado" with "CO") takes no longer
//    name, such as Colorado Springs (c318).
// 7. Where the country given holds no match and another country does, the place is used only if the row's town, address or
//    state speaks for it, or for the few country cells that are also a part of another country (PART_OF), and it is marked.
//    This is the last step, after the state (c287). A name given alone, with a country that only searchCode reads, is also
//    searched with no limit where the country given holds a building or a street and no city, town or village, nor a
//    district of exactly that name (c287, c305) and no region of that name that it lies outside (c308), and where no
//    region, island, lake or other large area was refused (c318, c325). Nor is it searched so where the name is that of the
//    country given (c324).
// 8. A match on the street alone is labelled "street", or "square" for a town square, not "address". Where the address
//    typed begins with a house number that was not found, the label says so and streetNote names the asset (c327).
import { getJson, sleep, outsideClock } from "./http.js";
import { LIMITS, RUNTIME } from "./config.js";
import { GRIDS } from "./grids.js";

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

// One Nominatim search at a time in each running copy of the engine (c344). gapMs: the least time from an answer to the
// next send (the tests set it to 0, with the search stubbed). pollMs: how often a waiting search looks again while
// another is under way. leaseMs: the age at which a search under way may be taken over, as its request may have been
// dropped: the 8 second limit on a search plus 2 for reading the answer. That limit ends when the headers arrive, so an
// answer whose body is slow can still be open when its turn is taken over; the gap between sends holds.
export const NOMINATIM = { gapMs: 1100, pollMs: 250, leaseMs: 10000 };
// Plain values only: screenings in one copy share these, and a promise must not pass between requests. lastCall is never
// earlier than the last send: it is read after an answer, or after outsideClock, never straight after a timer.
let lastCall = 0, underWay = null;

// Waits until this search may be sent, and returns its turn.
async function turn() {
  for (;;) {
    const now = Date.now(), other = underWay;
    if (other && now - other.since >= NOMINATIM.leaseMs) {   // its request has ended, or it is very slow
      await outsideClock();
      if (underWay === other) { lastCall = Date.now(); underWay = null; }
      continue;
    }
    const wait = other ? NOMINATIM.pollMs : lastCall + NOMINATIM.gapMs - now;
    if (!other && wait <= 0) return (underWay = { since: now });
    await sleep(wait);
  }
}

// The matches asked for in a search: the most the service's manual allows (c338). A long road is held as many pieces.
const MAX_MATCHES = 40;
async function nominatim(q, countrycode) {
  // built before the turn is taken: encodeURIComponent throws on a broken character, and the turn would stay taken
  const url = `${RUNTIME.searchUrl}?format=jsonv2&addressdetails=1&limit=${MAX_MATCHES}&accept-language=en` +
    (countrycode ? `&countrycodes=${encodeURIComponent(countrycode)}` : "") + `&q=${encodeURIComponent(q)}`;
  const mine = await turn();
  let answer;
  try {
    answer = await getJson(url, { cacheTtl: LIMITS.geocodeCacheSeconds, timeoutMs: 8000 });
  } catch (e) {
    answer = e.status === 429 ? "RATE" : "ERROR";
    if (!e.status) await outsideClock();   // perhaps ended by a timer
  }
  if (underWay === mine) { lastCall = Date.now(); underWay = null; }   // only its own turn: it may have been taken over
  return answer;
}

const PRECISION = (r) => {
  const rank = Number(r.place_rank || 0);
  if (rank >= 28) return "address";
  if (rank >= 26) return r.addresstype === "square" ? "square" : "street";   // a town square has a street's rank (c327)
  if (rank >= 17) {
    if (unsized(r)) return `island centre${NO_SIZE}`;   // an island and an islet are no street or district (c325)
    return r.addresstype === "island" || r.addresstype === "islet" ? "island centre" : "street or district";
  }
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
const NO_SIZE = " (size not known)"; // added to "island centre" for an island that the service holds only as a point (c325)
// The labels (addresstype) under which the town alone is a district of a town or city, whose centre is used like a town's
// (Buckhead in Atlanta). "district" is left out: the service ranks such a place with counties.
const DISTRICT = new Set(["suburb", "neighbourhood", "quarter", "subdivision", "city_district"]);

const km = (a, b) => {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
};

// What to call a match in a message: its name; for a house with none, its number and street ("100 Main Street") (c325)
function nameOf(r) {
  const [first, second] = String(r.display_name || "").split(",").map((s) => s.trim());
  return r.name || (second && second === r.address?.road ? `${first} ${second}` : first);
}

// "Cambridge, England, United Kingdom": enough to tell same-named places apart. `more` is one more part, after the name.
function placeLabel(r, more) {
  const ad = r.address || {};
  const parts = [nameOf(r), more, ad.state || ad.region || ad.county || ad.state_district, ad.country];
  return parts.filter((p, i) => p && parts.indexOf(p) === i).join(", ");
}

// The parts of an address that can tell two places under one label apart, from the county that stateLabel gives down to
// finer parts; the order is AFC's own choice (c318)
const APART = ["county", "state_district", "city", "town", "village", "municipality", "city_district", "suburb", "postcode"];
// The labels, by `label`, of the places offered in one message. Those that would read the same each gain the first of those
// parts that all of them have and in which all of them differ; with none, they stay the same.
function tellApart(offered, label) {
  const plain = offered.map((r) => label(r));
  return offered.map((r, i) => {
    const same = offered.filter((_, j) => plain[j] === plain[i]);
    if (same.length < 2) return plain[i];
    const part = APART.find((f) => same.every((o) => o.address?.[f]) && new Set(same.map((o) => norm(o.address[f]))).size === same.length);
    return part ? label(r, r.address[part]) : plain[i];
  });
}

// Picks the place from Nominatim's matches (up to 40). Returns { r, precision, members } for the match to use (members:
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
    return { ambiguous: tellApart(offered, placeLabel), countries: new Set(offered.map((r) => r.address?.country_code || "")).size, offered };
  }
  // The centre: a place node of the same place if Nominatim gave one (its boundary's point can be a mere
  // centroid, e.g. Moscow's), otherwise the best match, whose point Nominatim takes from the boundary's label.
  const best = top.members.find((m) => m.kind && m.r.category === "place") || top.members[0];
  return { r: best.r, precision: best.kind ? `${best.kind} centre` : PRECISION(best.r), members: top.members.map((m) => m.r) };
}

// The text to search for: address, city and country, each once ("Manila" and "Manila" is not "Manila, Manila",
// which finds a hamlet in California). `state` is given only by the state's own searches, never by the first ones.
const norm = (s) => String(s).normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
// The text searched for the address. A postal code column's cell written in full with a hyphen or a space ("LV-1010") is
// searched with the country's letters joined on ("LV1010") where the row gives that country, as the service does not
// always find the other forms (c308). The match is still checked against the cell as typed (isCodeOf).
const LETTERED = new Set("ad ai bb ky lc lv md vc vg".split(" "));   // c284's nine countries
const cellText = (a) => {
  const m = a.postcode ? /^([a-z]{2})[\s-]+(\d[\d\s-]*)$/i.exec(a.address) : null, cc = m && m[1].toLowerCase();
  return m && LETTERED.has(cc) && searchCode(a.country) === cc ? m[1] + m[2] : a.address;
};
export function searchText(a, withCountry = true, state = null) {
  const parts = [], seen = new Set();
  for (const v of [cellText(a), a.city, state, withCountry ? a.country : null]) {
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
// else is added to the search text instead). The address search alone reads more names: searchCode, below HELD (c287).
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

// The country's code for the address search (c287): as countryCode reads it, or by a name of the engine's own country table
// (Natural Earth) or of MORE. countryCode is left as it is, so a row with coordinates has the country it had.
// 60 more spellings, for 49 codes: the table's abbreviations written out, names of the United Nations' M49 list, and names
// of Wikipedia's list of alternative country names (the sources are in METHODOLOGY's references).
const MORE = {
  ag: ["Antigua and Barbuda"], ba: ["Bosnia and Herzegovina", "Bosnia"], bn: ["Brunei Darussalam"], bo: ["Bolivia (Plurinational State of)"],
  cd: ["DR Congo", "Democratic Republic of the Congo", "DRC", "Congo-Kinshasa"], cf: ["Central African Republic"], cg: ["Republic of the Congo", "Congo-Brazzaville"],
  ci: ["Ivory Coast"], ck: ["Cook Islands"], cv: ["Cape Verde"], cz: ["Czech Republic"], do: ["Dominican Republic"], eh: ["Western Sahara"],
  fk: ["Falkland Islands", "Falkland Islands (Malvinas)"], fm: ["Micronesia (Federated States of)", "Federated States of Micronesia"], fo: ["Faroe Islands"],
  gb: ["United Kingdom of Great Britain and Northern Ireland"], gi: ["Gibraltar"], gq: ["Equatorial Guinea"], ie: ["Republic of Ireland"], ir: ["Iran (Islamic Republic of)"],
  kg: ["Kyrgyz Republic"], kn: ["Saint Kitts and Nevis"], kp: ["Democratic People's Republic of Korea"], kr: ["Republic of Korea"], ky: ["Cayman Islands"],
  la: ["Lao People's Democratic Republic"], md: ["Republic of Moldova"], mh: ["Marshall Islands"], mk: ["Macedonia"], mm: ["Burma"], nl: ["Netherlands (Kingdom of the)", "Holland"],
  pn: ["Pitcairn Islands", "Pitcairn"], ps: ["State of Palestine"], ru: ["Russian Federation"], sb: ["Solomon Islands"], sk: ["Slovak Republic"], ss: ["South Sudan"],
  sy: ["Syrian Arab Republic"], sz: ["Swaziland"], tc: ["Turks and Caicos Islands"], tk: ["Tokelau"], tl: ["East Timor"], tr: ["Türkiye"], tz: ["United Republic of Tanzania"],
  va: ["Holy See", "Vatican City"], vc: ["Saint Vincent and the Grenadines", "Saint Vincent"], ve: ["Venezuela (Bolivarian Republic of)"], vg: ["British Virgin Islands"],
};
// A country's name as the two lists and the row's cell are compared: "The Gambia", "St. Lucia", "Trinidad & Tobago"
const nameKey = (s) => norm(s).replace(/^the /, "").replace(/^st /, "saint ").replace(/ and /g, " ");
// The table's abbreviations ("St. Vin. and Gren.") are not typed. "Congo" alone fits two countries and stays a word.
const NAMES = new Map([
  ...(GRIDS.clim.countries || []).filter(([code, name]) => HELD.has(code.toLowerCase()) && !name.includes(".") && name !== "Congo")
    .map(([code, name]) => [nameKey(name), code.toLowerCase()]),
  ...Object.entries(MORE).flatMap(([code, names]) => names.map((name) => [nameKey(name), code])),
]);
export const searchCode = (c) => countryCode(c) || NAMES.get(nameKey(c ?? "")) || null;

// The reason for two numbers that cannot be a point, where there is nothing to search for.
const BAD_COORDS = "Check the coordinates (swapped, or in metres?): latitude runs from -90 to 90 and longitude from -180 to 360, and 0, 0 is taken as blank.";

const NOT_FOUND = "Address not found. Check it, or add latitude and longitude.";
const NO_ANSWER = "The address search didn't respond. Try again, or add latitude and longitude.";
const SEARCH_OFF = "Address search is switched off on this server. Add latitude and longitude.";   // NOMINATIM_URL (c344)
// The reason a reading of an answer (choosePlace) gives no one place to use, or null. `text` is what was searched for.
// A thing found that is no region, such as a large island, a park or a lake, is not called one (c325).
function noPlace(pick, text) {
  if (!pick) return NOT_FOUND;
  if (pick.region) {
    const r = pick.region;
    const what = PRECISION(r) === "region" || AREA.has(r.addresstype) ? "a region" : "something larger than a town";
    return `Only found as ${what} (${r.display_name}). Add a fuller address or coordinates.`;
  }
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
// Whether the text searched is a place name and nothing else: the town column's, or an address of one part with no digit
const nameAlone = (a, searched) => (townNames(a.city).length ? townOnly(a, searched)
  : String(a.address ?? "").split(",").filter((s) => norm(s)).length === 1 && !/\p{Nd}/u.test(a.address));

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
  if (found?.r && T && nearTown(found.r, T)) return { pick, near: true };   // near: the last step reads it (c287)
  if (!T || T.region) return { problem: noPlace(T, text) };
  // other matches of the first answer, finer than a town, that name this town and are near it
  const known = [...names, bare(T.r.name || "")].filter(Boolean);
  const others = choosePlace(res.filter((r) => Number(r.place_rank) >= 13 && !settlementOf(r) && namesTown(r, known) && nearTown(r, T)));
  if (others) return { pick: others, near: true };
  // none, and every place the first answer offered (at most three are offered, and only those are read) names the town, as
  // the row spells it or as the town's own match does: another place of that name, still not guessed
  if (found?.offered?.every((r) => namesTown(r, known))) return { pick };
  // otherwise the town's centre, where the town alone is a city, town or village, or a district of one
  if (settlementOf(T.r)) return { pick: { r: T.r, precision: T.precision + NOT_THERE } };
  if (DISTRICT.has(T.r.addresstype)) return { pick: { r: T.r, precision: `district centre${NOT_THERE}` } };
  return { problem: NOT_FOUND };
}

// ---------------------------------------------------------------- is the match in the row's state? (c272)
// The words dropped from a name, the short forms, the kinds of match, and the order of the steps are AFC's own choices.
const NOT_IN_STATE = " (state or region not matched)"; // added to the precision of a place that the row's state does not fit
const STATE_FIELDS = ["region", "state", "province", "state_district", "county"];
// A state's name without the words around it ("Co. Kerry", "Aichi Prefecture"). A last word "county" stays: Nevada County
// is in California.
const core = (s) => bare(s).replace(/^(state of|county of|county|co) /, "").replace(/ (prefecture|province|state|oblast|voivodeship)$/, "");
const codeText = (s) => String(s).toUpperCase().replace(/[.\s]+/g, "");
// Whether an address holds the row's state as an ISO 3166-2 code, whole ("US-KY") or without the country ("KY"). A region
// column's short code is not read (a.state_name_only): "NE" there is often a compass point.
function hasCode(ad, a) {
  const code = codeText(a.state);
  return Object.keys(ad).some((k) => {
    if (!/^ISO3166-2-lvl\d+$/.test(k)) return false;
    const whole = codeText(ad[k]);
    return whole === code || (!a.state_name_only && whole.slice(whole.indexOf("-") + 1) === code);
  });
}

// Whether a match is in the row's state: by name, in its address or its display name, or by its code (hasCode).
function inState(m, a) {
  const ad = m.address || {}, want = core(a.state);
  // where the row gives a country, the match's country is not read as its state ("México"); the first part is its own name
  const country = String(a.country ?? "").trim() ? norm(ad.country || "") : "";
  const shown = String(m.display_name || "").split(",").slice(1).filter((p) => !country || norm(p) !== country);
  const names = [...STATE_FIELDS.map((f) => ad[f]), ...shown].filter(Boolean).flatMap((v) => String(v).split("/"));
  return (!!want && names.some((v) => core(v) === want)) || hasCode(ad, a);
}

// "St.", "Ft." and "Mt." are Saint, Fort and Mount. Only the state's checks read names this way.
const SHORT = new Map([["st", "saint"], ["ft", "fort"], ["mt", "mount"]]);
const words = (s) => norm(s).split(" ").map((w) => SHORT.get(w) || w).join(" ");
// A match's name as it is, and without the words that say what kind of place it is ("Village of Newport", "Chelsea District")
const forms = (name) => {
  const w = words(name);
  return [w, w.replace(/^(greater|city of|town of|village of|township of|borough of|london borough of|royal borough of) /, "").replace(/ district$/, "")];
};
// Whether a name is one of the town's names, or a longer form of one; `towns` are the row's names, through words()
const isName = (name, towns) => forms(name).some((x) => towns.includes(x));
const isLonger = (name, towns) => forms(name).some((x) => towns.some((t) => x.startsWith(`${t} `)));
// A name given alone (the steps for a name given alone in locateAll): the row's names, and whether a match counts for
// them. A city, town or village counts whatever its name is, as the service found it for the text searched; a district
// only by its own name, so "Riverside Saguramo" is not "Riverside" (c305).
const aloneNames = (a) => (townNames(a.city).length ? townNames(a.city) : [a.address]).map(words);
const countsAs = (r, names) => !!settlementOf(r) || (DISTRICT.has(r.addresstype) && isName(r.name || "", names));
const isPlace = (m) => m.category === "place" || m.category === "boundary";
// Whether a match's address labels name the town, and whether the match names it at all, by its own name too
const labelled = (m, towns) => TOWN_FIELDS.some((f) => { const v = m.address?.[f]; return !!v && (isName(v, towns) || isLonger(v, towns)); });
const namesIt = (m, towns) => labelled(m, towns) || (isPlace(m) && !!m.name && (isName(m.name, towns) || isLonger(m.name, towns)));
// The match is the town: a city, town, village or district of exactly its name; or a city or town with a longer form of it
// (a hamlet that begins with the same word is not what the user wrote)
const exact = (m, towns) => isPlace(m) && (!!settlementOf(m) || DISTRICT.has(m.addresstype)) && isName(m.name || "", towns);
const longer = (m, towns) => isPlace(m) && ["city", "town"].includes(settlementOf(m)) && isLonger(m.name || "", towns);

// The service's own labels for a county or a region that is no council area (c318)
const AREA = new Set(["ceremonial", "traditional", "region"]);
// How far a match may reach from its point and still be placed there, like a town (c318). 15 km is the reach the service's
// manual gives for its ranks 13 to 16 (cities, municipalities, islands) where a thing is mapped only as a point ("Place
// Ranking"). The islands in the recorded answers have rank 17 (Orkney's group of islands, 22), so the figure is borrowed,
// and its use as the limit is AFC's own choice.
const CITY_REACH_KM = 15;
// How far a match's box reaches from its point, to the farthest corner, in km
const reach = (r) => {
  const [south, north, west, east] = boxOf(r);
  return Math.max(...[[south, west], [south, east], [north, west], [north, east]].map(([lat, lon]) => km(pointOf(r), { lat, lon })));
};

// What the service holds as land or water and not as one site (c325): a large park can be filed under leisure. Land in use
// (landuse: an air base, an industrial estate) is left out, as it can be one site.
const GROUND = new Set(["boundary", "place", "natural", "water", "waterway", "leisure"]);
// Never refused for size alone (c325): a postal code, whose box can be a default; a census outline or a locality, which can
// be a settlement; and a farm or a single dwelling, which is one site. Read against the label and the type, as the label of
// a census outline can be another word, and only where the label is not in AREA: what was refused as a region still is.
const KEPT = new Set(["postcode", "census", "locality", "farm", "isolated_dwelling"]);
const kept = (r) => !AREA.has(r.addresstype) && (KEPT.has(r.addresstype) || KEPT.has(r.type));
// An island held only as a point: the service gives it a box of 0.32 degrees each way, which is no size (c325)
const unsized = (r) => r.addresstype === "island" && r.osm_type === "node";
// A municipality can take in a whole large island, so one that itself reaches more than CITY_REACH_KM is not used as the town
// of a name that is refused for its size (c325). No other town is measured: Nantucket's is a boundary that reaches further
const wideMunicipality = (r) => r.addresstype === "municipality" && reach(r) > CITY_REACH_KM;

// A name typed alone that finds only something larger than a town (c308, c318, c325): { region } so that the row is not
// located, { town } where the area holds a town or district of exactly that name, which is used, or null to go on with the
// match as it is. Regions are refused, so the service's next match of that name can be taken instead. A river, a mountain
// range, a road or a building is refused where it lies outside the box of every region of the name, or of a longer form of
// it ("Mount Lebanon Governorate"). Otherwise land or water (GROUND) that reaches more than CITY_REACH_KM from its point
// is refused where it lies in the box of such a region with no town of the name in that box; else it is kept where its
// size says nothing (kept, unsized); else it gives way to the town of the name in its own box or that region's, and with
// none it is refused. A large municipality is not such a town (wideMunicipality). A match that is itself a town or a
// district is never refused. Where a state is given, the region named is the first in it.
function regionTyped(a, matches, pick, searched) {
  if (a.postcode || !nameAlone(a, searched)) return null;
  const names = aloneNames(a);
  const regions = matches.filter((r) => isPlace(r) && PRECISION(r) === "region" && !settlementOf(r) && !DISTRICT.has(r.addresstype) &&
    (isName(r.name || "", names) || isLonger(r.name || "", names)));
  const inGiven = (list) => (a.state && list.find((r) => inState(r, a))) || null;
  const named = inGiven(regions) || regions[0] || null;
  const asNamed = named && { region: named };
  if (pick?.region) return asNamed;   // only regions were found
  const p = pick?.r;
  if (!p) return null;                // nothing, or several places fit
  if (!isPlace(p) && regions.length && regions.every((r) => outside(p, boxOf(r)) > 0)) return asNamed;
  if (settlementOf(p) || DISTRICT.has(p.addresstype) || !GROUND.has(p.category) || reach(p) <= CITY_REACH_KM) return null;
  // the towns and districts of exactly the name typed in a match's box
  const townsIn = (r) => matches.filter((m) => exact(m, names) && outside(m, boxOf(r)) === 0);
  const holding = regions.filter((r) => outside(p, boxOf(r)) === 0);
  const around = holding.filter((r) => !townsIn(r).length);
  if (around.length) return { region: inGiven(regions) || around[0] };
  if (kept(p) || unsized(p)) return null;
  const towns = new Set([p, ...holding].flatMap(townsIn).filter((m) => !wideMunicipality(m)));
  if (towns.size) return { town: choosePlace([...towns]) };   // two that fit equally well get the usual message
  const areas = AREA.has(p.addresstype) ? matches.filter((m) => AREA.has(m.addresstype) && isName(m.name || "", names)) : [];
  return { region: inGiven(areas) || areas[0] || p };
}

// Whether a region typed alone is itself the state given, by its own code ("Colorado" with "CO") (c318). It has the name
// typed, its address names no other state, region or county, so a code in it can only be its own, and that code is the
// state's.
function ownState(r, a, names) {
  const ad = r.address || {};
  return isName(r.name || "", names) && STATE_FIELDS.every((f) => !ad[f] || ad[f] === r.name) && hasCode(ad, a);
}

// The town in the state, as choosePlace reads it: exact names before longer ones, each in the answers in the order given.
// `kinds` is which of the two are taken. null where no answer has one.
function townInState(answers, a, towns, kinds = [exact, longer]) {
  for (const is of kinds) {
    for (const answer of answers) {
      const matches = answer.filter((m) => inState(m, a) && is(m, towns));
      if (matches.length) { const T = choosePlace(matches); return T.region ? null : T; }
    }
  }
  return null;
}
// Whether two answers hold one match: the same name in full at the same point
const sameMatch = (p, q) => p.display_name === q.display_name && p.lat === q.lat && p.lon === q.lon;
// nearTown, and near any one of the places where the town in the state fits several
const nearInState = (r, T) => (T.ambiguous ? T.offered.some((p) => nearTown(r, { r: p, members: [p] })) : nearTown(r, T));

// An address's parts between commas, each without its words that hold a digit
const addressParts = (address) => String(address ?? "").split(",").map((s) => s.split(/\s+/).filter((w) => w && !/\p{Nd}/u.test(w)).join(" "));

// The town an address names, for a row with no town column: the last part between commas, without its words that hold a
// digit, passing over a part that is then empty, says the state or is read as a country (any two letters are).
function townPart(a) {
  return addressParts(a.address).reverse().find((s) => norm(s) && core(s) !== core(a.state) && !countryCode(s)) || null;
}

// Two places of one name in one state would read the same without their county. `more` is one more part, after the name.
function stateLabel(r, more) {
  const ad = r.address || {};
  const parts = [nameOf(r), more, ad.county || ad.state_district, ad.state];
  return parts.filter((p, i) => p && parts.indexOf(p) === i).join(", ");
}

// The step after the rules above, for a row with a state. `B` is what they give with the state ignored, { pick } or
// { problem } (with `region` where a region's name typed alone is the reason), and the answer is one of the two. `F` is
// the row's first answer (for a postal code column, only the postal code's matches), `empty` whether the first try was
// empty, `alone` the answer for the town alone where the row has it, `ask` a search that is not made twice for the row,
// and `towns` this screening's answers for towns.
async function inGivenState(a, B, { F, empty, alone, cc, ask, towns }) {
  const field = townNames(a.city), place = B.pick?.r;
  // a state that only repeats the town's name says nothing about which one is meant
  const repeats = (field.length ? field : townNames(a.address)).some((n) => core(n) === core(a.state));
  if (repeats || B.problem === NO_ANSWER) return B;
  if (place && inState(place, a)) return B;

  // the state is not matched: the place stays, marked, and a request for the state asks for it to be checked
  const notMatched = () => (place
    ? { pick: { r: place, precision: B.pick.precision + NOT_IN_STATE }, near: B.near }
    : { problem: B.problem.replace(/Add the state or region, or coordinates\.$/, () => `Check the address and the state or region "${a.state}", or add coordinates.`) });
  const codes = (answer) => (a.postcode ? answer.filter((m) => isCodeOf(m, a, cc)) : answer);

  let town = a.city, names = field.map(words), inAnswer = null, townAlone = alone;
  if (!field.length) {
    const answer = empty ? [] : await ask(searchText(a, !cc, a.state), cc);
    if (!Array.isArray(answer)) return { problem: NO_ANSWER };
    const whole = words(a.address);
    if ([...F, ...answer].some((m) => exact(m, [whole]))) {
      // the whole address is a town's name: it is read as that town
      town = a.address; names = [whole]; inAnswer = answer; townAlone = F;
    } else {
      const c = choosePlace(codes(answer).filter((m) => inState(m, a)));
      // `B.region`: a region's name was typed and refused. There is then no place found first to hold this match to, so
      // it is not taken (c308).
      if (!c?.r || B.region) return notMatched();
      const severalParts = !a.postcode && String(a.address).split(",").filter((s) => norm(s)).length > 1;
      if (place || severalParts) {
        // the match must be in the town that the address names, 30 km or more from the place found without the state, and
        // that town must itself be in the state
        const p = townPart(a);
        if (!p || !labelled(c.r, [words(p)])) return notMatched();
        if (place && km(pointOf(c.r), pointOf(place)) < SAME_PLACE_KM) return notMatched();
        const pAnswer = await ask(searchText({ city: p, country: a.country }, !cc, a.state), cc, towns);
        if (!Array.isArray(pAnswer)) return { problem: NO_ANSWER };
        const T = townInState([pAnswer], a, [words(p)]);
        if (!T || !nearInState(c.r, T)) return notMatched();
      }
      return { pick: c };
    }
  }

  const text = searchText({ city: town, country: a.country }, !cc, a.state);
  if (!inAnswer) inAnswer = await ask(text, cc, towns);
  if (!Array.isArray(inAnswer)) return { problem: NO_ANSWER };
  // where the region typed is itself the state, a town with only a longer name (Colorado Springs) is not it (c318). Where
  // the name typed alone was refused, a large municipality is no town in its place here either (c325)
  const answers = [inAnswer, townAlone || []].map((list) => (B.region ? list.filter((m) => !wideMunicipality(m)) : list));
  const T = townInState(answers, a, names, B.region && ownState(B.region, a, names) ? [exact] : undefined);
  if (!T) return notMatched();
  const address = norm(a.address || "");
  // an address just over the state border that does not itself name the town is kept (an airport, a site at the edge)
  if (address && place && !namesIt(place, names) && nearInState(place, T)) return notMatched();
  const several = () => ({ problem: `"${text}" matches more than one place (${tellApart(T.offered, stateLabel).join("; ")}). Add an address in the right one, or coordinates.` });
  if (!address || townNames(town).includes(address)) return T.ambiguous ? several() : { pick: { r: T.r, precision: T.precision } };
  // a match finer than a town, in the state and near the town there: those that name the town first
  const best = (matches) => {
    const ok = matches.filter((m) => inState(m, a) && !settlementOf(m) && Number(m.place_rank) >= 13 && nearInState(m, T));
    return [ok.filter((m) => namesIt(m, names)), ok].map((set) => choosePlace(set)).find((p) => p?.r);
  };
  let found = best(F);
  // The service can give a county for a town and not for its streets. So before the address is searched with the state,
  // the place found without it is kept, with no mark, where it names the town, is near the town in the state, and the
  // town searched alone is that same town (not a twin elsewhere), unless the service files the two in different
  // first-level areas (c308). A match of the first answer that is in the state and names the town comes before it.
  const L = (r) => r.address?.["ISO3166-2-lvl4"] || null;
  const apart = !!place && !T.ambiguous && !!L(place) && !!L(T.r) && L(place) !== L(T.r);
  if (!(found && namesIt(found.r, names)) && place && !T.ambiguous && !apart && namesIt(place, names) && nearInState(place, T)) {
    const answer = townAlone || await ask(searchText({ city: town, country: a.country }, !cc), cc, towns);
    if (!Array.isArray(answer)) return { problem: NO_ANSWER };
    const one = choosePlace(answer)?.r;
    if (one && T.members.some((m) => sameMatch(m, one))) return B;
  }
  if (!found && !empty) {
    const more = await ask(searchText(a, !cc, a.state), cc);
    if (!Array.isArray(more)) return { problem: NO_ANSWER };
    found = best(codes(more));
  }
  if (found) return { pick: found, near: true };   // best() asked for nearInState
  if (T.ambiguous) return several();
  return { pick: { r: T.r, precision: settlementOf(T.r) ? T.precision + NOT_THERE : `district centre${NOT_THERE}` } };
}

// ---------------------------------------------------------------- was the house number found? (c327)
const NO_HOUSE = " (house number not found)"; // added after "street" or "square" where the house number typed was not found
// The number an address begins with: digits, at most one letter, or two such joined ("221B", "11-15"), then a space or a
// comma. What counts as a house number is AFC's own choice.
const HOUSE = /^\s*(\p{Nd}+\p{L}?(?:\s*[-–/]\s*\p{Nd}+\p{L}?)?)(?=[\s,])/u;

// Whether the match `r` is a street or a square and the house number that the row's address begins with was not found. A
// number that is a word of the match's name ("8 Mile Road"), or that is or begins its postal code ("1010 Wien"), or is the
// code written without its space ("11122" for "111 22"), is not a house number. Nor is it missed where this row's answers
// hold it on a road or a square of the same name within SAME_PLACE_KM: a street can weigh more than a house, and so be the
// match used. The service files a place on a square under `square`, with no road. A postal code column's cell is never
// read as a number.
function houseMissing(a, r, answers) {
  if (a.postcode || ![26, 27].includes(Number(r.place_rank))) return false;
  const n = norm(HOUSE.exec(String(a.address ?? ""))?.[1] ?? "");
  const code = norm(r.address?.postcode || "");
  if (!n || ` ${norm(r.name || "")} `.includes(` ${n} `) || code === n || code.startsWith(`${n} `) || squash(code) === n) return false;
  return !answers.some((m) => norm(m.address?.house_number || "") === n && km(pointOf(m), pointOf(r)) < SAME_PLACE_KM &&
    [m.address?.road, m.address?.square].some((s) => !!s && norm(s) === norm(r.name || "")));
}

// ---------------------------------------------------------------- is a place in another country what the row means? (c287)
// The cases that speak for one, the list, and the three letters are AFC's own choices.
const ABROAD = " (another country)"; // added to the precision of a place used though it is not in the country given
// Country cells that are also the name of a part of another country, with that part's ISO 3166-2 code. Two letters are read
// as an American state's too.
const PART_OF = new Map([["georgia", "US-GA"], ["ireland", "GB-NIR"]]);

// Whether something in the row speaks for a match `r` that is not in `cc`, the country given
function speaksFor(r, a, cc) {
  // the town, or a part of the address, is named by the match's own address. A part that names the country given says
  // nothing about where in it, and one of one or two letters ("L 2983") could begin many towns' names.
  const parts = addressParts(a.address).filter((s) => (s.match(/\p{L}/gu) || []).length >= 3 && searchCode(s) !== cc).map(norm);
  if (namesTown(r, [...townNames(a.city), ...parts])) return true;
  const cell = String(a.country).trim();
  const part = PART_OF.get(norm(cell)) || (/^[a-z]{2}$/i.test(cell) ? `US-${cell.toUpperCase()}` : null);
  if (Object.entries(r.address || {}).some(([k, v]) => /^ISO3166-2-lvl\d+$/.test(k) && String(v).toUpperCase() === part)) return true;
  // the state given, by its name or its whole code (two letters can be another country's province), unless it only repeats
  // the country
  return !!a.state && core(a.state) !== core(a.country) && inState(r, { ...a, state_name_only: true });
}
// `namedHere`: a name given alone did find something in the country given, so "Not found" there would not be true (c305).
const elsewhere = (a, labels, namedHere) =>
  `${namedHere ? "No town or district of that name" : "Not found"} in the country given (${String(a.country).trim()}), only in another country (${labels}). Check the address and the country, or add ${townNames(a.city).length ? "" : "the town or "}coordinates.`;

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
    if (!RUNTIME.searchUrl) { a.problem = SEARCH_OFF; continue; }
    if (looked >= LIMITS.maxGeocode) {
      a.problem = `Not looked up: only the first ${LIMITS.maxGeocode} addresses are searched in one go. Add latitude and longitude for the rest.`;
      continue;
    }
    looked++;
    const given = searchCode(a.country);
    const cc = given && HELD.has(given) ? given : null;
    const query = cc ? searchText(a, false) || q : q;
    let searched = query;
    let answer = await nominatim(query, cc);
    const emptyFirst = Array.isArray(answer) && !answer.length;
    const made = new Map([[`${query}|${cc || ""}`, answer]]);   // this row's searches, so that none is made twice (c272)
    if (emptyFirst && cc) { searched = q; answer = await nominatim(q, null); made.set(`${q}|`, answer); }
    if (answer === "RATE" || answer === "ERROR") { a.problem = NO_ANSWER; continue; }
    let raw = Array.isArray(answer) ? answer : [];
    let unfiltered = emptyFirst && !!cc;   // whether `raw` is from the search with no filter
    // A name typed alone that finds only something larger than a town (c308, c318, c325). It is asked before the next step:
    // a region, an island, a lake or another large area that is refused shows that the country given has such a place, so no
    // town abroad is looked for. A town of the name inside the area (typedAlone.town) is used in its place.
    const typedAlone = emptyFirst ? null : regionTyped(a, raw, choosePlace(raw), query);
    const region = typedAlone?.region || null;
    // A country that only searchCode reads was once a word of the search. Limited to the country, a name given alone can
    // find a building or a street of that name ("Savannah" in Georgia). So where it finds something other than a region,
    // but no city, town or village, nor a district of that name, the second try is made too: such a place there is used,
    // and with none the first answer stays (c287, c305). It is not made where the name is that of the country given.
    let namedHere = false;   // a name given alone was found in the country given, but as no town or district of that name
    if (!region && !emptyFirst && cc && !countryCode(a.country) && nameAlone(a, query) && raw.some((r) => PRECISION(r) !== "region")) {
      const names = aloneNames(a);
      // The country's own name typed as the town ("Jersey" with Jersey) is that country: no town abroad is looked for (c324)
      const own = names.some((n) => searchCode(n) === cc);
      if (!own && !raw.some((r) => countsAs(r, names))) {
        const more = await nominatim(q, null);
        if (!Array.isArray(more)) { a.problem = NO_ANSWER; continue; }
        made.set(`${q}|`, more);
        const places = more.filter((r) => countsAs(r, names));
        if (places.length) { raw = places; searched = q; unfiltered = true; namedHere = true; }
      }
    }
    // Where the search with no filter is used, the matches in the country given come first. With none, every match is away,
    // and the last step judges the one that is used (c287).
    const away = new Set();
    if (unfiltered) {
      const home = raw.filter((r) => r.address?.country_code === cc);
      if (home.length) raw = home; else raw.forEach((r) => away.add(r));
    }
    // for a postal code column, only the matches that are that postal code, unless the text searched was the town alone
    const res = a.postcode && !townOnly(a, searched) ? raw.filter((r) => isCodeOf(r, a, cc)) : raw;
    const first = region ? { region } : typedAlone?.town || choosePlace(res);
    const lone = loneCode(a, raw, res, first);
    let alone = townOnly(a, searched) ? raw : null;   // the answer for the town alone, where this row has asked for it
    const store = {
      get: (key) => { const v = towns.get(key); if (v) alone = v; return v; },
      set: (key, v) => { towns.set(key, v); alone = v; },
    };
    // the town is searched in the country given, whichever try gave the answer; a lone code that is not located still goes
    // on to the state's check, as a state can settle it
    const checked = lone && !lone.pick
      ? { problem: a.postcode && !res.length ? `No postal code was found for "${query}". Check it, or add the country, the town or coordinates.`
        : `"${query}" is a postal code, and another country can have the same one. Add the country or the town, or coordinates.` }
      : lone || await inTown(a, res, first, searched, cc, store);
    // several places away that fit about equally well: which country they are in matters more than which of them (c287)
    // a message quotes a postal code as it was typed, not as it was searched with its letters joined on (c318)
    const typed = searchText({ ...a, postcode: null }, !cc) || q;
    const without = checked.problem || (away.size && checked.pick?.offered ? elsewhere(a, checked.pick.ambiguous.join("; "), namedHere) : noPlace(checked.pick, typed));
    let result = without ? { problem: without, region } : checked;
    if (a.state) {
      // a search for this row that was made already is not made again; a failed one is not kept
      const ask = async (text, filter, shared) => {
        const key = `${text}|${filter || ""}`;
        const got = made.get(key) || shared?.get(key) || await nominatim(text, filter);
        if (Array.isArray(got)) { made.set(key, got); shared?.set(key, got); }
        return got;
      };
      result = await inGivenState(a, result, { F: res, empty: emptyFirst, alone, cc, ask, towns });
    }
    // The last step (c287): a place that is not in the country given is used, and marked, only where the row speaks for it.
    // `near`: the match was accepted as near the row's town.
    if (result.pick && away.has(result.pick.r)) {
      const { r, precision } = result.pick;
      result = result.near || speaksFor(r, a, cc) ? { pick: { r, precision: precision + ABROAD } } : { problem: elsewhere(a, placeLabel(r), namedHere) };
    }
    if (result.problem) { a.problem = result.problem; continue; }
    const { r, precision } = result.pick;
    delete a.refused_point;   // placed by the address: the numbers passed over are not a refusal
    // the words go straight after "street" or "square", before the marks for the state and the country (c327)
    const label = houseMissing(a, r, [...made.values()].flat()) ? precision.replace(/^\w+/, (w) => w + NO_HOUSE) : precision;
    a.location = {
      latitude: round6(Number(r.lat)), longitude: round6(Number(r.lon)), precision: label,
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

// The words, in a note, for the marks of a state that was not matched and of another country
const markWords = (precision) => (precision.includes(NOT_IN_STATE) ? "; the state or region given was not matched" : "") +
  (precision.includes(ABROAD) ? "; it is not in the country given" : "");
// The assets a note names, at most eight: each with the place found and `why`, the words for its precision
const listed = (assets, why) => assets.slice(0, 8).map((a) => `${a.name} (${a.location.found_as}${why(a.location.precision)})`).join("; ") +
  (assets.length > 8 ? `; and ${assets.length - 8} more` : "");

// One sentence naming the assets located at a town, city, district or island centre, from the name alone or because the
// address was not found there, so the reader knows which place was used and that coastal and river flooding can differ a
// lot across a city or an island. "" when there are none.
export function centreNote(assets) {
  const by = (assets || []).filter((a) => a.overall && (a.location?.precision || "").replace(ABROAD, "").replace(NOT_IN_STATE, "").replace(NOT_THERE, "").replace(NO_SIZE, "").endsWith(" centre"));
  if (!by.length) return "";
  const list = listed(by, (p) => (p.includes(NO_SIZE) ? "; the size of the island is not known" : "") +
    (p.includes(NOT_THERE) ? "; its address was not found there" : "") + markWords(p));
  const has = (kind) => by.some((a) => a.location.precision.startsWith(`${kind} centre`));
  const kinds = ["town", "city", ...["district", "island"].filter(has)];
  const places = `${kinds.slice(0, -1).join(", ")} or ${kinds[kinds.length - 1]}`;
  const across = has("island") ? "a city or an island" : "a city";
  return `Located from a place name only, at the centre of the ${places}: ${list}. Scores are for that point; flooding in particular can differ a lot across ${across}, so give a street address or coordinates for each site.`;
}

// One sentence naming the assets placed on a street or a square because the house number given was not found, and asking
// for coordinates (c327). "" when there are none.
export function streetNote(assets) {
  const by = (assets || []).filter((a) => a.overall && (a.location?.precision || "").includes(NO_HOUSE));
  if (!by.length) return "";
  const street = by.some((a) => a.location.precision.startsWith("square")) ? "street or square" : "street";
  return `Located on the ${street} only, as the house number given was not found: ${listed(by, markWords)}. Each score is for one point on the ${street} found, which can be some way from the building; flooding in particular can differ along a street, so give coordinates for each site.`;
}
