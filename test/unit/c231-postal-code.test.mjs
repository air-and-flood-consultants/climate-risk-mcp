// c231: the upload box reads Street 1, Street1, Postal code, Post code, Zip code, Zipcode and PostalCode columns; a postal
// code is used only through a match the address service calls a postal code; an address that is not found goes to the
// centre of the row's town or city district. The answers are Nominatim's, recorded (test/fixtures/nominatim-c230.json and
// nominatim-c231.json, whose notes say which four are partly made). Answers built here are made, not recorded.
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { mapHeaders, cleanAssets, ALIASES, OED_ALIASES, LATE_TYPES, LATE_ADDRESS, POSTCODES } from "../../src/input.js";
import { locateAll, centreNote, HELD, NOMINATIM } from "../../src/geocode.js";
import { handleApi, serveExport } from "../../src/api.js";
import { buildHazardPdf } from "../../src/report.js";
import { REPORT } from "../../src/config.js";
import { unreadSums, unreadNote, readSum, moneyMarks, mixedCurrencies, mixedNote } from "../../src/sums.js";
import cardHtml from "../../src/app.generated.js";
import { ok, eq, sample } from "./check.mjs";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const fixture = (f) => JSON.parse(read(`test/fixtures/${f}`));
const recorded = { ...fixture("nominatim-c230.json"), ...fixture("nominatim-c231.json") };   // a key in both is c231's
const sorted = (map) => Object.fromEntries(Object.keys(map).sort().map((k) => [k, map[k]]));

// ---- the card's functions, cut out of src/app.html and run
const html = read("src/app.html");
const cut = (name) => (html.match(new RegExp(`^  function ${name}\\([^]*?^  \\}$`, "m")) || [""])[0];
const piece = (html.match(/^  var ALIASES = [^]*?^  function takeRows\([^]*?^  \}$/m) || [""])[0];
const uploadSrc = cut("uploadHtml"), screenSrc = cut("screenUpload");
ok([piece, uploadSrc, screenSrc].every((s) => s.length > 300), "c231: the card's functions were found in app.html");
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const CFG = { maxAssets: 250, maxGeocode: 25 };
const S = { upload: {} };
const card = new Function("S", "render", "esc", "CFG", "unreadSums", "unreadNote", "readSum", "moneyMarks", "mixedCurrencies", "mixedNote", `${piece}\n${uploadSrc}\nreturn { mapHeaders: mapHeaders, takeRows: takeRows, uploadHtml: uploadHtml };`)(
  S, () => {}, esc, CFG, unreadSums, unreadNote, readSum, moneyMarks, mixedCurrencies, mixedNote);
const load = (header, rows) => { S.upload = {}; card.takeRows([header, ...rows], "file.csv"); return { upload: S.upload, page: card.uploadHtml() }; };
// a row of a file, as the card reads it and the server cleans it
const fromFile = (header, row) => cleanAssets(load(header, [row]).upload.rows).assets[0];

// ---- locateAll with the search stubbed: "q|countrycodes"; a search that is neither recorded nor made gives an empty answer
let most = 0;   // the most searches any one row asked for
async function locate(assets, more = {}) {
  const answers = { ...recorded, ...more }, asked = [], realFetch = globalThis.fetch, gap = NOMINATIM.gapMs;
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    const key = `${u.searchParams.get("q")}|${u.searchParams.get("countrycodes") || ""}`;
    asked.push(key);
    return new Response(JSON.stringify(answers[key] || []), { headers: { "content-type": "application/json" } });
  };
  NOMINATIM.gapMs = 0;
  try {
    await locateAll(assets);
    if (assets.length === 1) most = Math.max(most, asked.length);
    return asked;
  } finally {
    globalThis.fetch = realFetch;
    NOMINATIM.gapMs = gap;
  }
}
const got = (a) => (a.location ? [a.location.latitude, a.location.longitude, a.location.precision, a.location.found_as] : a.problem);
// `want` is a problem text, or [latitude, longitude, precision] with the place found where it is given
const check = async (asset, want, searches, what, more) => {
  const asked = await locate([asset], more);
  const is = got(asset);
  eq([Array.isArray(want) && Array.isArray(is) ? is.slice(0, want.length) : is, asked], [want, searches], `c231 ${what}`);
  return is;
};

const NOT_FOUND = "Address not found. Check it, or add latitude and longitude.";
const postal = (code) => `"${code}" is a postal code, and another country can have the same one. Add the country or the town, or coordinates.`;
const noCode = (text) => `No postal code was found for "${text}". Check it, or add the country, the town or coordinates.`;   // c284
const TOKYO = "Only found as a region (Tokyo, Japan). Add a fuller address or coordinates.";
const PORTLAND = '"Portland" matches more than one place (Portland, Oregon, United States; Portland, Maine, United States). Add the state or region, or coordinates.';
const MARK = " (address not found)";
const marked = ([lat, lon, precision, found]) => [lat, lon, (precision === "street or district" ? "district centre" : precision) + MARK, found];

// ---- made answers
const house = (lat, lon, address = {}, more = {}) => ({ lat: String(lat), lon: String(lon), category: "place", type: "house", addresstype: "place", place_rank: 30, importance: 1e-5, name: "",
  display_name: "a house (made)", address, ...more });
const placeAt = (kind, name, lat, lon, rank = 16, more = {}) => ({ lat: String(lat), lon: String(lon), category: "boundary", type: "administrative", addresstype: kind, place_rank: rank,
  importance: 0.5, name, display_name: `${name} (made)`, boundingbox: [lat - 0.02, lat + 0.02, lon - 0.02, lon + 0.02].map(String), address: { [kind]: name }, ...more });
const road = (lat, lon, address, more = {}) => ({ ...house(lat, lon, address), category: "highway", type: "residential", addresstype: "road", place_rank: 26, importance: 0.05, ...more });

// ---------------------------------------------------------------- test 1: each late name, in both copies
const both = (header, rows) => [sorted(mapHeaders(header, rows)), sorted(card.mapHeaders(header, rows, []))];
const maps = (header, rows, want, what) => eq(both(header, rows), [sorted(want), sorted(want)], `c231 map ${what} (input.js, card)`);
const BASE = { name: 0, city: 1, country: 2 };
for (const [h, field] of [["Street 1", "address"], ["Street1", "address"], ["Postal code", "postcode"], ["Post code", "postcode"], ["Zip code", "postcode"], ["Zipcode", "postcode"],
  ["PostalCode", "postcode"], ["Postcode", "postcode"], ["Zip", "postcode"], ["postal_code", "postcode"]]) {
  const header = ["Name", "City", "Country", h];
  maps(header, [["A", "London", "UK", "x1"]], { ...BASE, [field]: 3 }, `${h}, filled`);
  if (!["Postcode", "Zip"].includes(h)) {
    maps(header, [["A", "London", "UK", "  "]], BASE, `${h}, empty`);
    eq([sorted(mapHeaders(header)), sorted(card.mapHeaders(header))], [sorted(BASE), sorted(BASE)], `c231 map ${h}: no rows given, no late name`);
  }
}
// ---------------------------------------------------------------- test 2: the order, and nothing main reads is displaced
maps(["Name", "Postal code", "Street 1"], [["A", "E1", "1 High Street"]], { name: 0, address: 2 }, "Postal code before Street 1");
maps(["Name", "Postal code", "Street 1"], [["A", "E1", ""], ["B", "E2", "1 High Street"]], { name: 0, address: 2 }, "a Street 1 column with one filled cell");
maps(["Name", "Street 1", "Address"], [["A", "x", "y"]], { name: 0, address: 2 }, "Street 1 before Address");
maps(["Name", "Site address", "Postal code"], [["A", "x", "E1"]], { name: 0, address: 1 }, "Site address beside Postal code");
maps(["Name", "Postcode", "Address"], [["A", "E1", "y"]], { name: 0, postcode: 1 }, "Postcode before Address");
maps(["Name", "Address", "Postcode"], [["A", "y", "E1"]], { name: 0, address: 1 }, "Address before Postcode");
maps(["Name", "State", "Province", "Region", "Street 1"], [["A", "a", "b", "c", "d"]], { name: 0, address: 4 }, "State, Province and Region are in no map");
eq(load(["Name", "State", "Province", "Region", "Street 1"], [["A", "a", "b", "c", "d"]]).upload.notRead, "Columns not read: State, Province, Region.", "c231 card: State, Province and Region are named as not read");
// ---------------------------------------------------------------- test 3: a column that has a field gets no second one
maps(["Country name", "Latitude", "Longitude"], [["UK", "1", "2"]], { country: 0, latitude: 1, longitude: 2 }, "Country name, Latitude, Longitude");
// ---------------------------------------------------------------- test 4: the lists
const literal = (name) => new Function(`return ${(html.match(new RegExp(`var ${name} = ([\\[{][^]*?[\\]}]);$`, "m")) || [])[1]};`)();
eq(["ALIASES", "OED_ALIASES", "LATE_TYPES", "LATE_ADDRESS", "POSTCODES"].map(literal), [ALIASES, OED_ALIASES, LATE_TYPES, LATE_ADDRESS, POSTCODES], "c231: the five lists are the same in app.html and input.js");
eq([LATE_ADDRESS, POSTCODES], [["street 1", "street1", "postal code", "post code", "zip code", "zipcode", "postalcode"], ["postcode", "zip", "postal code", "post code", "zip code", "zipcode", "postalcode"]], "c231: the names, in order");
const named = [...Object.values(ALIASES).flat(), ...Object.values(OED_ALIASES).flat(), ...LATE_TYPES, ...LATE_ADDRESS];
eq(named.filter((n, i) => named.indexOf(n) !== i), [], "c231: no name stands in two lists");
eq(POSTCODES.filter((n) => !ALIASES.address.includes(n) && !LATE_ADDRESS.includes(n)), [], "c231: POSTCODES only repeats address names");
eq(named.filter((n) => n.includes("address") && !ALIASES.address.includes(n)), [], "c231: no name outside the address list holds \"address\"");
ok(cardHtml.includes("var LATE_ADDRESS = [\"street 1\"") && cardHtml.includes("placed by postal code"), "c231: src/app.generated.js holds the new mapper and line (run build:widget)");

// ---------------------------------------------------------------- test 5: the rows
{
  const [alone, beside, plain] = cleanAssets([{ name: "", postcode: " E14 5AB " }, { name: "B", address: "1 High Street", postcode: "E14 5AB" }, { name: "C", address: "x" }]).assets;
  eq([alone.address, alone.name, alone.postcode], ["E14 5AB", "E14 5AB", "E14 5AB"], "c231 rows: a postal code alone is the address, the name and postcode");
  eq([beside.address, "postcode" in beside], ["1 High Street", false], "c231 rows: beside an address it is dropped");
  eq(Object.keys(plain), ["ref", "name", "address", "city", "country", "latitude", "longitude", "type", "value", "revenue"], "c231 rows: without the column, today's keys");
  const header = ["Name", "Latitude", "Longitude", "Postal code"];
  for (const [cell, name] of [["Depot", "Depot"], ["", "E14 5AB"]]) {
    const a = fromFile(header, [cell, "51.5", "-0.1", "E14 5AB"]);
    eq([await locate([a]), got(a), a.address, a.name], [[], [51.5, -0.1, "coordinates", null], "E14 5AB", name], `c231 rows: coordinates win, no search (name "${cell}")`);
  }
}

// ---------------------------------------------------------------- test 6: by kind of town, through the card, for the late columns
const HEAD = ["Name", "City", "Country"];
const main = (city, country) => fromFile(HEAD, ["A", city, country]);                       // the address column not read: what main gives
const column = (city, country, header, cell) => fromFile([...HEAD, header], ["A", city, country, cell]);
const sentWith = [];   // every search of the K18 to K20 rows, for the codes that must not be sent
const street = async (city, country, want, searches, what, more) => {
  const a = column(city, country, "Street 1", "1 Nosuch Street");
  const is = await check(a, want, searches, `${what}, a street that is not found`, more);
  return is;
};
// a made match with the town in its address
const matchIn = (town, key = "city", at = [10, 10]) => [house(at[0], at[1], { [key]: town })];
const found = async (city, country, key, answerTown, field, what) => {
  const at = [10, 10];
  await check(column(city, country, "Street 1", "1 Made Street"), [...at, "address", "a house (made)"], [key], `${what}, found`, { [key]: matchIn(answerTown, field, at) });
};

const BOSTON = [42.358834, -71.05783, "city centre", "Boston, Suffolk County, Massachusetts, United States"];
const KILLARNEY = [52.059575, -9.505322, "town centre", "Killarney, Killarney Municipal District, County Kerry, Munster, Ireland"];
const NEBRASKA = [42.601238, -99.32741, "village centre", "Newport, Rock County, Nebraska, United States"];
const MADEHAM = [45, -90, "village centre", "Madeham (made)"];
const BUCKHEAD = [33.839814, -84.379559, "street or district", "Buckhead, Atlanta, Fulton County, Georgia, 30305, United States"];
const PARRAMATTA = [-33.813984, 151.002666, "street or district", "Parramatta, New South Wales, 2150, Australia"];
const HARLEM = [40.807858, -73.945467, "street or district", "Harlem, Manhattan Community Board 10, Manhattan, New York County, New York, 10027, United States"];
const RHODE = [41.489983, -71.313771, "city centre", "Newport, Newport County, Rhode Island, 02840, United States"];
const BELFAST = [54.596391, -5.930183, "city centre", "Belfast City District, County Antrim, Northern Ireland, United Kingdom"];
const BC = [49.163168, -123.137414, "city centre", "Richmond, Metro Vancouver Regional District, British Columbia, Canada"];
const HK = [22.281833, 114.158283, "city centre", "Hong Kong, China"];
const DENIS = [-20.879989, 55.448137, "city centre", "Saint-Denis, Réunion, France"];
const CAUSEWAY = [22.280903, 114.187067, "street or district", "Causeway Bay, Wan Chai District, Hong Kong Island, Hong Kong, China"];
const HOUSTON = [29.758938, -95.367697, "city centre", "Houston, Harris County, Texas, United States"];
const MADE = { "Madeham|us": [placeAt("hamlet", "Madeham", 45, -90, 19)], "Atlanta|ga": [], "Atlanta, GA|": [placeAt("city", "Atlanta", 33.7, -84.4)] };

// K1: a city
await check(main("Boston", "US"), BOSTON, ["Boston|us"], "K1 main");
await check(column("Boston", "US", "Postal code", "02108-1234"), [42.357599, -71.065915, "street or district", "02108, Beacon Hill, Boston, Suffolk County, Massachusetts, United States"], ["02108-1234, Boston|us"], "K1 found");
await check(column("Boston", "US", "Postal code", "2108"), marked(BOSTON), ["2108, Boston|us", "Boston|us"], "K1 not found");

// K2 to K4 (town, village, hamlet) and A1: the centre, marked
for (const [id, city, country, short, centre, field, cc] of [["K2", "Killarney", "Ireland", "Killarney", KILLARNEY, "town", "ie"], ["K3", "Newport, NE", "US", "Newport", NEBRASKA, "village", "us"],
  ["K4", "Madeham", "US", "Madeham", MADEHAM, "hamlet", "us"]]) {
  const searches = [`1 Nosuch Street, ${city}|${cc}`, `1 Nosuch Street, ${city}, ${country}|`, `${city}|${cc}`];
  await check(main(city, country), centre, [`${city}|${cc}`], `${id} main`, MADE);
  await found(city, country, `1 Made Street, ${city}|${cc}`, short, field, id);
  await street(city, country, marked(centre), searches, id, MADE);
  await check(cleanAssets([{ address: "1 Nosuch Street", city, country }]).assets[0], marked(centre), searches, `A1 as ${id}`, MADE);
}
await check(cleanAssets([{ address: "1 Nosuch Street", city: "Boston", country: "US" }]).assets[0], marked(BOSTON), ["1 Nosuch Street, Boston|us", "1 Nosuch Street, Boston, US|", "Boston|us"], "A1 Boston");

// K5: a district, "suburb"
await check(main("Buckhead", "US"), BUCKHEAD, ["Buckhead|us"], "K5 main");
await found("Buckhead", "US", "1 Made Street, Buckhead|us", "Buckhead", "suburb", "K5");
await check(column("Buckhead", "US", "Postal code", "30326"), marked(BUCKHEAD), ["30326, Buckhead|us", "Buckhead|us"], "K5 not found, 30326 (worked example 1)");
await street("Buckhead", "US", marked(BUCKHEAD), ["1 Nosuch Street, Buckhead|us", "1 Nosuch Street, Buckhead, US|", "Buckhead|us"], "K5");

// K6, K7, K8 (districts with no city in the address, a quarter, the other three labels) and A2
const HOOD = [40, -100, "street or district", "Madehood (made)"], SUB = [41, -101, "street or district", "Madesub (made)"], CITYD = [42, -102, "street or district", "Madeward (made)"];
const DISTRICTS = { "Madehood|us": [placeAt("neighbourhood", "Madehood", 40, -100, 24)], "Madesub|us": [placeAt("subdivision", "Madesub", 41, -101, 22)], "Madeward|us": [placeAt("city_district", "Madeward", 42, -102, 18)] };
for (const [id, city, country, cc, centre] of [["K6", "Parramatta", "Australia", "au", PARRAMATTA], ["K7", "Harlem", "US", "us", HARLEM], ["K8 neighbourhood", "Madehood", "US", "us", HOOD],
  ["K8 subdivision", "Madesub", "US", "us", SUB], ["K8 city_district", "Madeward", "US", "us", CITYD]]) {
  const searches = [`1 Nosuch Street, ${city}|${cc}`, `1 Nosuch Street, ${city}, ${country}|`, `${city}|${cc}`];
  await check(main(city, country), centre, [`${city}|${cc}`], `${id} main`, DISTRICTS);
  await found(city, country, `1 Made Street, ${city}|${cc}`, city, "city", id);
  await street(city, country, marked(centre), searches, id, DISTRICTS);
  await check(cleanAssets([{ address: "1 Nosuch Street", city, country }]).assets[0], marked(centre), searches, `A2 as ${id}`, DISTRICTS);
}
await check(cleanAssets([{ address: "1 Nosuch Street", city: "Buckhead", country: "US" }]).assets[0], marked(BUCKHEAD), ["1 Nosuch Street, Buckhead|us", "1 Nosuch Street, Buckhead, US|", "Buckhead|us"], "A2 Buckhead");

// K9: known only as a region
await check(main("Tokyo", "Japan"), TOKYO, ["Tokyo|jp"], "K9 main");
await check(column("Tokyo", "Japan", "Street 1", "Meiji-dori"), [35.684319, 139.703854, "address"], ["Meiji-dori, Tokyo|jp", "Tokyo|jp"], "K9 found");
await street("Tokyo", "Japan", TOKYO, ["1 Nosuch Street, Tokyo|jp", "1 Nosuch Street, Tokyo, Japan|", "Tokyo|jp"], "K9");

// K10, K11: a county, an airport. Not located when not found (loss 1)
const KENT = [51.207075, 0.721036, "street or district", "Kent, England, United Kingdom"];
const HEATHROW = [51.467739, -0.45878, "address", "Heathrow Airport, Inner Ring East, Harmondsworth, London Borough of Hillingdon, Greater London, England, TW6 1PY, United Kingdom"];
await check(main("Kent", "UK"), KENT, ["Kent|gb"], "K10 main");
await check(column("Kent", "UK", "Street 1", "1 Made Street"), [51.27, 0.52, "address", "a house (made)"], ["1 Made Street, Kent|gb", "Kent|gb"], "K10 found: a made match inside Kent's box", { "1 Made Street, Kent|gb": [house(51.27, 0.52, { city: "Maidstone" })] });
await street("Kent", "UK", NOT_FOUND, ["1 Nosuch Street, Kent|gb", "1 Nosuch Street, Kent, UK|", "Kent|gb"], "K10");
await check(main("Heathrow", "UK"), HEATHROW, ["Heathrow|gb"], "K11 main");
await found("Heathrow", "UK", "1 Made Street, Heathrow|gb", "Heathrow", "suburb", "K11");
await street("Heathrow", "UK", NOT_FOUND, ["1 Nosuch Street, Heathrow|gb", "1 Nosuch Street, Heathrow, UK|", "Heathrow|gb"], "K11");

// K12: two places of the name
await check(main("Portland", "US"), PORTLAND, ["Portland|us"], "K12 main, Portland");
await check(column("Portland", "US", "Postal code", "97223"), PORTLAND, ["97223, Portland|us", "Portland|us"], "K12 not found, 97223 (worked example 5)");
{
  const a = main("Richmond", "UK");
  await locate([a]);
  ok(String(a.problem).startsWith('"Richmond" matches more than one place'), `c231 K12 main, Richmond: ${got(a)}`);
  const b = column("Richmond", "UK", "Street 1", "1 Nosuch Street");
  eq([await locate([b]), got(b)], [["1 Nosuch Street, Richmond|gb", "1 Nosuch Street, Richmond, UK|", "Richmond|gb"], a.problem], "c231 K12 not found, Richmond: the same message");
}
await check(column("Richmond", "UK", "Street 1", "George Street"), [51.460968, -0.304096, "address"], ["George Street, Richmond|gb"], "K12 found, George Street");

// K13: several of the name, one heaviest
await check(main("Newport", "US"), RHODE, ["Newport|us"], "K13 main");
await check(column("Newport", "US", "Postal code", "41071"), [39.083671, -84.49377, "street or district", "41071, Newport, Campbell County, Kentucky, United States"], ["41071, Newport|us"], "K13 found, 41071 (worked example 3)");
await check(column("Newport", "US", "Postal code", "41099"), marked(RHODE), ["41099, Newport|us", "Newport|us"], "K13 not found, 41099");
await check(column("Newport", "US", "Street 1", "1 Made Road"), [36, -83.2, "address"], ["1 Made Road, Newport|us"], "K13 loss 3: a road in Newport, Tennessee alone",
  { "1 Made Road, Newport|us": [road(36, -83.2, { city: "Newport", state: "Tennessee", country_code: "us" })] });
{
  const two = [road(43.4, -72.2, { city: "Newport", state: "New Hampshire", country: "United States", country_code: "us" }, { name: "Jefferson Avenue" }),
    road(36, -83.2, { city: "Newport", state: "Tennessee", country: "United States", country_code: "us" }, { name: "Jefferson Avenue" })];
  await check(column("Newport", "US", "Street 1", "Jefferson Avenue"), '"Jefferson Avenue, Newport" matches more than one place (Jefferson Avenue, New Hampshire, United States; Jefferson Avenue, Tennessee, United States). Add the state or region, or coordinates.',
    ["Jefferson Avenue, Newport|us", "Newport|us"], "K13 loss 2: two roads in two other Newports", { "Jefferson Avenue, Newport|us": two });
}

// K14: found only outside the country given (loss 4)
await check(main("Belfast", "Ireland"), BELFAST, ["Belfast|ie", "Belfast, Ireland|"], "K14 main");
await check(column("Belfast", "Ireland", "Street 1", "1 Made Street"), [54.6, -5.93, "address"], ["1 Made Street, Belfast|ie", "1 Made Street, Belfast, Ireland|"], "K14 found, naming the town",
  { "1 Made Street, Belfast, Ireland|": [house(54.6, -5.93, { city: "Belfast" })] });
await street("Belfast", "Ireland", NOT_FOUND, ["1 Nosuch Street, Belfast|ie", "1 Nosuch Street, Belfast, Ireland|", "Belfast|ie"], "K14");

// K15: the town is not found
await check(main("Nuuk", "Denmark"), NOT_FOUND, ["Nuuk|dk", "Nuuk, Denmark|"], "K15 main");
await found("Nuuk", "Denmark", "1 Made Street, Nuuk|dk", "Nuuk", "city", "K15 naming the town");
await check(column("Nuuk", "Denmark", "Street 1", "1 Made Street"), NOT_FOUND, ["1 Made Street, Nuuk|dk", "Nuuk|dk"], "K15 found, not naming the town", { "1 Made Street, Nuuk|dk": matchIn("Elsewhere") });
await street("Nuuk", "Denmark", NOT_FOUND, ["1 Nosuch Street, Nuuk|dk", "1 Nosuch Street, Nuuk, Denmark|", "Nuuk|dk"], "K15");

// K16: no town
await check(main("", "UK"), "No address or coordinates", [], "K16 main, UK");
await check(main("", ""), "No address or coordinates", [], "K16 main, no country");
await check(column("", "UK", "Postal code", "E14 5AB"), [51.5, -0.02, "street or district"], ["E14 5AB|gb"], "K16 found, a code with a country",
  { "E14 5AB|gb": [{ ...recorded["E14 5AB, London|gb"][0], lat: "51.5", lon: "-0.02" }] });
const SW1A = [51.501338, -0.141795, "street or district"];
await check(column("", "", "Postal code", "SW1A 1AA"), SW1A, ["SW1A 1AA|"], "K16 found, a code with no country");
await check(column("", "UK", "Street 1", "1 Made Street"), [10, 10, "address"], ["1 Made Street|gb"], "K16 found, a street", { "1 Made Street|gb": matchIn("Elsewhere") });
await check(column("", "UK", "Postal code", "ZZ1 1ZZ"), NOT_FOUND, ["ZZ1 1ZZ|gb", "ZZ1 1ZZ, UK|"], "K16 a code not found, with a country");
await check(column("", "", "Postal code", "ZZ1 1ZZ"), noCode("ZZ1 1ZZ"), ["ZZ1 1ZZ|"], "K16 a code not found, no country");
await check(column("", "UK", "Street 1", "1 Nosuch Street"), NOT_FOUND, ["1 Nosuch Street|gb", "1 Nosuch Street, UK|"], "K16 a street not found, UK");
await check(column("", "", "Street 1", "1 Nosuch Street"), NOT_FOUND, ["1 Nosuch Street|"], "K16 a street not found, no country");

// K17: a city, and a country code that is also a state's
const V6X = ["V6X 3K9, Richmond|ca", "V6X 3K9, Richmond, CA|", "Richmond|ca"];
await check(main("Richmond", "CA"), BC, ["Richmond|ca"], "K17 main");
await found("Richmond", "CA", "1 Made Street, Richmond|ca", "Richmond", "city", "K17");
for (const header of ["Postal code", "Postcode", "Zip"]) await check(column("Richmond", "CA", header, "V6X 3K9"), marked(BC), V6X, `K17 and Z8 under ${header} (worked example 8)`);

// K18, K19, K20: a country the service holds nothing under, and two letters that are no country's
const HKS = { "Hong Kong, HK|": recorded["Hong Kong|"], "Hong Kong, hk|": recorded["Hong Kong|"] };
const unfiltered = async (city, country, centre, townKey, what, more) => {
  const a = main(city, country), b = column(city, country, "Street 1", "1 Nosuch Street");
  sentWith.push(...await locate([a], more));
  eq(got(a), centre, `c231 ${what} main`);
  const asked = await locate([b], more);
  sentWith.push(...asked);
  eq([got(b), asked], [marked(centre), [`1 Nosuch Street, ${townKey}`, townKey]], `c231 ${what} not found: the same point, two searches`);
};
for (const country of ["Hong Kong", "HK", "hk"]) await unfiltered("Hong Kong", country, HK, country === "Hong Kong" ? "Hong Kong|" : `Hong Kong, ${country}|`, `K18 ${country}`, HKS);
await unfiltered("Saint-Denis", "RE", DENIS, "Saint-Denis, RE|", "K18 Saint-Denis");
await unfiltered("Causeway Bay", "Hong Kong", CAUSEWAY, "Causeway Bay, Hong Kong|", "K19");
await unfiltered("Houston", "TX", HOUSTON, "Houston, TX|", "K20");
await found("Hong Kong", "Hong Kong", "1 Made Street, Hong Kong|", "Hong Kong", "city", "K18");
await found("Saint-Denis", "RE", "1 Made Street, Saint-Denis, RE|", "Saint-Denis", "city", "K18 Saint-Denis");
await found("Houston", "TX", "1 Made Street, Houston, TX|", "Houston", "city", "K20");
const MATHESON = [22.278519, 114.182837, "address", "Matheson Street, Lee Gardens Hill, Morrison Hill, Wan Chai District, Hong Kong Island, Hong Kong, China"];
const WITH = ["1 Matheson Street, Causeway Bay, Hong Kong|", "Causeway Bay, Hong Kong|"];
await check(column("Causeway Bay", "Hong Kong", "Street 1", "1 Matheson Street"), MATHESON, WITH, "K19 found");
await check(cleanAssets([{ address: "1 Matheson Street", city: "Causeway Bay", country: "Hong Kong" }]).assets[0], MATHESON, WITH, "A9 (worked example 9)");
eq(sentWith.filter((k) => /\|(hk|re|tx)$/i.test(k)), [], "c231 K18 to K20: no search is sent with hk, re or tx");
await check(column("Athens", "EL", "Street 1", "1 Nosuch Street"), NOT_FOUND, ["1 Nosuch Street, Athens, EL|", "Athens, EL|"], "Athens given as EL (loss 1)");
// beside K20: a state's letters that are also a country's code (GA is Gabon), located on main, not after (loss 4)
await check(main("Atlanta", "GA"), [33.7, -84.4, "city centre", "Atlanta (made)"], ["Atlanta|ga", "Atlanta, GA|"], "K20b main", MADE);
await street("Atlanta", "GA", NOT_FOUND, ["1 Nosuch Street, Atlanta|ga", "1 Nosuch Street, Atlanta, GA|", "Atlanta|ga"], "K20b", MADE);

// ---- the A rows: an address column main reads
const typed = (address, city, country) => cleanAssets([{ address, city, country }]).assets[0];
const three = (address, city, country, cc) => [`${address}, ${city}|${cc}`, `${address}, ${city}, ${country}|`, `${city}|${cc}`];
await check(typed("1 Nosuch Street", "Kingston", "UK"), [50.312712, -3.92307, "district centre (address not found)", "Kingston, South Hams, Devon, Devon and Torbay, England, United Kingdom"],
  three("1 Nosuch Street", "Kingston", "UK", "gb"), "A3, a known limit: a parish in Devon");
await check(typed("1 Nosuch Street", "Kent", "UK"), NOT_FOUND, three("1 Nosuch Street", "Kent", "UK", "gb"), "A4 Kent");
await check(typed("1 Nosuch Street", "Heathrow", "UK"), NOT_FOUND, three("1 Nosuch Street", "Heathrow", "UK", "gb"), "A4 Heathrow");
await check(typed("1 Nosuch Street", "Tokyo", "Japan"), TOKYO, three("1 Nosuch Street", "Tokyo", "Japan", "jp"), "A4 Tokyo");
await check(typed("1 Nosuch Street", "Portland", "US"), PORTLAND, three("1 Nosuch Street", "Portland", "US", "us"), "A4 Portland");
await check(typed("100 Main Street", "Buckhead", "US"), marked(BUCKHEAD), ["100 Main Street, Buckhead|us", "Buckhead|us"], "A5", { "100 Main Street, Buckhead|us": [house(40, -100, { city: "Elsewhere" })] });
await check(typed("SW1A 1AA"), SW1A, ["SW1A 1AA|"], "A6");
const CA = ["1 Made Road, Richmond|ca", "1 Made Road, Richmond, CA|", "Richmond|ca"];
await check(typed("1 Made Road", "Richmond", "CA"), marked(BC), CA, "A7", { "1 Made Road, Richmond, CA|": [road(40, -90, { city: "Elsewhere", country_code: "us" })] });
await check(typed("1 Made Road", "Richmond", "CA"), [37.94, -122.35, "address"], CA.slice(0, 2), "loss 3: a road in Richmond, California",
  { "1 Made Road, Richmond, CA|": [road(37.94, -122.35, { city: "Richmond", state: "California", country_code: "us" })] });
await check(typed("1 Made Street", "Belfast", "Ireland"), NOT_FOUND, ["1 Made Street, Belfast|ie", "1 Made Street, Belfast, Ireland|", "Belfast|ie"], "A8 (loss 4)",
  { "1 Made Street, Belfast, Ireland|": [house(54.6, -5.93, { city: "Elsewhere" })] });
await check(typed("Walgrove Avenue", "Venice", "CA"), [54.698056, -112.147222, "village centre (address not found)", "Venice, Alberta, Canada"],
  ["Walgrove Avenue, Venice|ca", "Walgrove Avenue, Venice, CA|", "Venice|ca"], "A10 (loss 4: another place of the name in the country given)");

// ---- the Z rows: a Zip or Postcode column
await check(column("Boston", "US", "Zip", "2108"), marked(BOSTON), ["2108, Boston|us", "Boston|us"], "Z1 (worked example 4)");
await check(column("Boston", "US", "Zip", "02108-1234"), [42.357599, -71.065915, "street or district"], ["02108-1234, Boston|us"], "Z2");
await check(column("Buckhead", "US", "Zip", "30326"), marked(BUCKHEAD), ["30326, Buckhead|us", "Buckhead|us"], "Z3");
await check(column("", "", "Postcode", "1012 AB"), noCode("1012 AB"), ["1012 AB|"], "Z4 (worked example 6)");
await check(column("Canary Wharf", "UK", "Postcode", "E14 5AB"), [51.504895, -0.019001, "district centre (address not found)", "Canary Wharf, London Borough of Tower Hamlets, Greater London, England, E14 5AB, United Kingdom"],
  ["E14 5AB, Canary Wharf|gb", "Canary Wharf|gb"], "Z5");
const inBoston = [house(42.35, -71.06, { city: "Boston" })];
await check(column("Boston", "US", "Zip", "1 Made Street"), marked(BOSTON), ["1 Made Street, Boston|us", "Boston|us"], "Z6 a street in a Zip column", { "1 Made Street, Boston|us": inBoston });
await check(column("", "", "Zip", "1 Made Street"), noCode("1 Made Street"), ["1 Made Street|"], "Z6 the same with no town", { "1 Made Street|": inBoston });
await check(column("Kent", "UK", "Zip", "1 Made Street"), NOT_FOUND, ["1 Made Street, Kent|gb", "1 Made Street, Kent, UK|", "Kent|gb"], "Z6 the same in a county");
await check(column("Heathrow", "UK", "Postcode", "TW6 1PY"), NOT_FOUND, ["TW6 1PY, Heathrow|gb", "TW6 1PY, Heathrow, UK|", "Heathrow|gb"], "Z7 (worked example 7)");
await check(column("", "US", "Zip", "2108"), NOT_FOUND, ["2108|us"], "Z9");

// ---------------------------------------------------------------- test 7: the worked example the tables do not hold
await check(column("London", "UK", "Postal code", "E14 5AB"), [51.504801, -0.019144, "street or district", "E14 5AB, London Borough of Tower Hamlets, Greater London, England, United Kingdom"], ["E14 5AB, London|gb"], "worked example 2");
await check(main("London", "UK"), [51.507446, -0.127765, "city centre"], ["London|gb"], "worked example 2, main");

// ---------------------------------------------------------------- test 8: postal codes
await check(typed("SW1A 1AA"), SW1A, ["SW1A 1AA|"], "SW1A 1AA typed");
for (const code of ["75008", "90210", "10118"]) await check(column("", "", "Postal code", code), postal(code), [`${code}|`], `${code} from a column: refused`);
// typed, a code is refused as before: by the postal code message where the answer is one place, by the ambiguous one where not
await check(typed("75008"), postal("75008"), ["75008|"], "75008 typed: refused");
for (const code of ["90210", "10118"]) {
  await check(typed(code), `"${code}" matches places in more than one country (${code}; ${code}; ${code}). Add the country, or coordinates.`, [`${code}|`], `${code} typed: refused`);
}
const digits = { ...recorded["1012 AB, Amsterdam|nl"][0], address: { postcode: "1012", country_code: "nl" } };
await check(column("", "", "Postcode", "1012 AB"), postal("1012 AB"), ["1012 AB|"], "a returned code of digits alone, for 1012 AB", { "1012 AB|": [digits] });
await check(column("Amsterdam", "Netherlands", "Postal code", "1012 AB"), [52.378786, 4.900087, "street or district", "1012 AB, Centrum, Amsterdam, North Holland, Netherlands"], ["1012 AB, Amsterdam|nl"], "1012 AB, Amsterdam");
await check(column("London", "UK", "Postal code", "E145AB"), [51.504801, -0.019144, "street or district"], ["E145AB, London|gb"], "E145AB is E14 5AB", { "E145AB, London|gb": recorded["E14 5AB, London|gb"] });
await check(column("Boston", "US", "Postcode", "99999"), marked(BOSTON), ["99999, Boston|us", "Boston|us"], "a code whose only matches are houses", { "99999, Boston|us": inBoston });
await check(column("", "", "Postcode", "99999"), noCode("99999"), ["99999|"], "the same with no town", { "99999|": inBoston });
await check(column("London", "UK", "Postal code", "London"), [51.507446, -0.127765, "city centre"], ["London|gb"], "a code cell and a town cell that both say London");

// ---------------------------------------------------------------- test 9: an answer with only a region
{
  const region = [placeAt("state", "Madestate", 44, -89, 8)];
  await check(typed("1 Made Street", "Madeville", "US"), [50, 0, "city centre (address not found)"], ["1 Made Street, Madeville|us", "Madeville|us"], "only a region, with a town",
    { "1 Made Street, Madeville|us": region, "Madeville|us": [placeAt("city", "Madeville", 50, 0)] });
  await check(typed("1 Made Street", "", "US"), "Only found as a region (Madestate (made)). Add a fuller address or coordinates.", ["1 Made Street|us"], "only a region, no town", { "1 Made Street|us": region });
}

// ---------------------------------------------------------------- test 10: a town written in its own language
{
  const far = (lat, state) => road(lat, 10, { city: "Munich", state, country: "Germany", country_code: "de" }, { name: "Made Street" });
  await check(typed("1 Made Street", "München", "Germany"), '"1 Made Street, München" matches more than one place (Made Street, North, Germany; Made Street, South, Germany). Add the state or region, or coordinates.',
    ["1 Made Street, München|de", "München|de"], "two places of the town's name in another language: not guessed",
    { "1 Made Street, München|de": [far(53, "North"), far(47, "South")], "München|de": [placeAt("city", "Munich", 48.137, 11.575)] });
}

// ---------------------------------------------------------------- test 11: the card
{
  const LINE = '<p class="hint">Rows without coordinates are placed by postal code, because no address column was read. Where a code is not found, the centre of the row\'s town or district is used, if it has one.</p>';
  const { upload, page } = load(["Name", "City", "Postal code"], [["A", "London", "E14 5AB"]]);
  ok(page.includes(LINE), "c231 card: the line for a postal code column");
  ok(page.includes('<span class="maptag">postcode ← Postal code</span>') && page.includes("<td>E14 5AB</td>") && upload.notRead === "", "c231 card: the tag, the preview and nothing unread");
  ok(page.includes("1 address will be looked up (about one to four seconds each)."), "c231 card: the time for each");
  ok(!load(["Name", "Lat", "Lon", "Postal code"], [["A", "1", "2", "E14 5AB"]]).page.includes("placed by postal code"), "c231 card: no line when every row has coordinates");
  ok(!load(["Name", "Street 1"], [["A", "1 High Street"]]).page.includes("placed by postal code"), "c231 card: no line for a street column");
  const only = load(["Postal code"], [["E14 5AB"]]);
  ok(only.upload.rows?.length === 1 && !only.upload.error && !only.page.includes("No name, address or latitude column found"), "c231 card: a file with only a postal code column loads");
  const waiting = (n) => {
    load(["Name", "Postal code"], Array.from({ length: n }, () => ["A", "E14 5AB"]));
    new Function("S", "CFG", "render", "api", "setResult", "host", `${screenSrc}\nreturn screenUpload;`)(S, CFG, () => {}, () => new Promise(() => {}), () => {}, {})();
    return S.upload.note;
  };
  eq([waiting(1), waiting(25), waiting(40)], ["Looking up 1 address takes about 1 to 4 seconds.", "Looking up 25 addresses takes about 25 to 83 seconds.", "Looking up 25 addresses takes about 25 to 83 seconds."], "c231 card: the waiting times");
}

// ---------------------------------------------------------------- test 12: words
{
  const precision = "district centre (address not found)";
  const at = (name, p, place) => ({ name, overall: {}, location: { precision: p, found_as: place } });
  const lead = "Located from a place name only, at the centre of the town";
  ok(centreNote([at("A", precision, "Buckhead")]).startsWith(`${lead}, city or district: A (Buckhead; its address was not found there). `), "c231 note: a district alone");
  ok(centreNote([at("B", "city centre", "Boston"), at("A", precision, "Buckhead")]).startsWith(`${lead}, city or district: B (Boston); A (Buckhead; its address was not found there). `), "c231 note: beside a city centre");
  ok(centreNote([at("B", "city centre", "Boston")]).startsWith(`${lead} or city: B (Boston). `), "c231 note: city centres only, as before");
  eq(centreNote([at("C", "street or district", "Buckhead")]), "", "c231 note: a district given by its name alone is not in it");

  const { env, res, A } = await sample();
  const post = async (asset) => {
    const body = JSON.stringify({ format: "csv", assets: [asset] });
    const reply = await (await handleApi("/api/export", new Request("https://x/api/export", { method: "POST", headers: { "Content-Type": "application/json" }, body }), env, "https://x")).json();
    return (await serveExport(reply.url.match(/\/export\/([^.]+)\./)[1], "csv", env)).text();
  };
  const located = { ...A.P01, location: { ...A.P01.location, precision, found_as: "Buckhead (made)" } };
  const refused = { name: "North Sea", value: 1000000, refused_point: { latitude: 56, longitude: 3, precision }, problem: "at sea" };
  eq([precision.length, (await post(located)).includes(precision), (await post(refused)).includes(precision)], [35, true, true], "c231 export: the precision is not cut, located or refused");

  const bytes = Buffer.from(await buildHazardPdf({ result: res.full, asset: located, hazard: "river_flood", maps: [null, null], reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: "https://example" }));
  const latin = bytes.toString("latin1");
  let text = "";
  for (const m of latin.matchAll(/stream\r?\n/g)) {
    let raw; try { raw = inflateSync(bytes.subarray(m.index + m[0].length, latin.indexOf("endstream", m.index + m[0].length))); } catch { continue; }
    for (const s of raw.toString("latin1").matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) text += Buffer.from(s[1], "hex").toString("latin1");
  }
  ok(text.replace(/\s+/g, "").includes(`locatedfrom${precision.replace(/\s+/g, "")}`), "c231 PDF: the asset line prints \"district centre (address not found)\" whole");
}

// ---------------------------------------------------------------- test 13: requests
{
  eq(most, 3, "c231 requests: the most for one row is three");
  const rows = ["30326", "30327"].map((code) => column("Buckhead", "US", "Postal code", code));
  eq(await locate(rows, { "30327, Buckhead|us": inBoston }), ["30326, Buckhead|us", "Buckhead|us", "30327, Buckhead|us"], "c231 requests: two rows with one district search it once");
  eq(rows.map((a) => a.location?.precision), ["district centre (address not found)", "district centre (address not found)"], "c231 requests: both at the district's centre");
}

// ---------------------------------------------------------------- the codes the service holds
{
  const source = read("src/geocode.js");
  const listed = [...source.match(/^export const HELD = new Set\(\(([^]*?)\)\.split/m)[1].matchAll(/"([^"]*)"/g)].map((m) => m[1]).join("").trim().split(" ");
  eq([listed.length, HELD.size, ["gb", "us", "tw", "xk"].every((c) => HELD.has(c))], [218, 218, true], "c231 HELD: 218 codes, each once");
  eq("hk mo pr re gp mq gf yt gu vi as mp nc pf aw cw sx bq ax sj bl mf pm wf tf aq um bv hm cx cc nf".split(" ").filter((c) => HELD.has(c)), [], "c231 HELD: none of the 32 the service holds nothing under");
  const CC = new Function(`return ${source.match(/^const CC = (\{[^]*?\n\});$/m)[1]}`)();
  eq([...new Set(Object.values(CC))].filter((c) => !HELD.has(c)), ["hk"], "c231 HELD: every code of a country name but hk");
}
