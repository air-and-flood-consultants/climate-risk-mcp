// c272: the upload box reads a State, Province or Region column, and the place found without it is checked against it. A place
// in the state given is kept. Otherwise the town is looked up with its state, and where the state can't be matched the place
// stays, marked, or the row stays refused. The answers are Nominatim's, recorded (test/fixtures/nominatim-c230.json,
// nominatim-c231.json and nominatim-c272.json, whose notes say what they leave out). Answers built here are made.
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { mapHeaders, cleanAssets, ALIASES, OED_ALIASES, LATE_TYPES, LATE_ADDRESS, LATE_STATES } from "../../src/input.js";
import { locateAll, centreNote, NOMINATIM } from "../../src/geocode.js";
import { handleApi, serveExport } from "../../src/api.js";
import { buildHazardPdf } from "../../src/report.js";
import { REPORT } from "../../src/config.js";
import { unreadSums, unreadNote, readSum, moneyMarks, mixedCurrencies, mixedNote } from "../../src/sums.js";
import cardHtml from "../../src/app.generated.js";
import { ok, eq, sample } from "./check.mjs";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const fixture = (f) => JSON.parse(read(`test/fixtures/${f}`));
const recorded = { ...fixture("nominatim-c230.json"), ...fixture("nominatim-c231.json"), ...fixture("nominatim-c272.json") };   // the later wins
const sorted = (map) => Object.fromEntries(Object.keys(map).sort().map((k) => [k, map[k]]));

// ---- the card's functions, cut out of src/app.html and run
const html = read("src/app.html");
const cut = (name) => (html.match(new RegExp(`^  function ${name}\\([^]*?^  \\}$`, "m")) || [""])[0];
const piece = (html.match(/^  var ALIASES = [^]*?^  function takeRows\([^]*?^  \}$/m) || [""])[0];
const uploadSrc = cut("uploadHtml"), screenSrc = cut("screenUpload");
ok([piece, uploadSrc, screenSrc].every((s) => s.length > 300), "c272: the card's functions were found in app.html");
const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const CFG = { maxAssets: 250, maxGeocode: 25 };
const S = { upload: {} };
const card = new Function("S", "render", "esc", "CFG", "unreadSums", "unreadNote", "readSum", "moneyMarks", "mixedCurrencies", "mixedNote", `${piece}\n${uploadSrc}\nreturn { mapHeaders: mapHeaders, takeRows: takeRows, uploadHtml: uploadHtml };`)(
  S, () => {}, esc, CFG, unreadSums, unreadNote, readSum, moneyMarks, mixedCurrencies, mixedNote);
const load = (header, rows) => { S.upload = {}; card.takeRows([header, ...rows], "file.csv"); return { upload: S.upload, page: card.uploadHtml() }; };

// a row written by its cells, put through the card's takeRows and the server's cleanAssets
const COLUMNS = [["address", "Address"], ["code", "Postal code"], ["town", "City"], ["state", "State"], ["region", "Region"], ["country", "Country"]];
function asset(row) {
  const used = COLUMNS.filter(([k]) => row[k] !== undefined);
  return cleanAssets(load(["Name", ...used.map(([, h]) => h)], [["A", ...used.map(([k]) => row[k])]]).upload.rows).assets[0];
}
const stateless = ({ state, region, ...rest }) => rest;

// ---- locateAll with the search stubbed: "q|countrycodes". A search that is neither recorded nor made gives an empty answer,
// and one made as "FAIL" does not respond.
const most = { town: 0, none: 0 };   // the most searches any one row asked for, with a town column and without
async function locate(assets, more = {}) {
  const answers = { ...recorded, ...more }, asked = [], realFetch = globalThis.fetch, gap = NOMINATIM.gapMs;
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    const key = `${u.searchParams.get("q")}|${u.searchParams.get("countrycodes") || ""}`;
    asked.push(key);
    if (answers[key] === "FAIL") return new Response("", { status: 500 });
    return new Response(JSON.stringify(answers[key] || []), { headers: { "content-type": "application/json" } });
  };
  NOMINATIM.gapMs = 0;
  try {
    await locateAll(assets);
    if (assets.length === 1) { const k = assets[0].city ? "town" : "none"; most[k] = Math.max(most[k], asked.length); }
    return asked;
  } finally {
    globalThis.fetch = realFetch;
    NOMINATIM.gapMs = gap;
  }
}
const got = (a) => (a.location ? [a.location.latitude, a.location.longitude, a.location.precision] : a.problem);
const run = async (row, more) => { const a = asset(row); const asked = await locate([a], more); return { a, is: got(a), asked }; };
// `want` is a problem text, or [latitude, longitude, precision]; `searches` the exact list; `place` a part of the place found
const check = async (what, row, want, searches, place, more) => {
  const { a, is, asked } = await run(row, more);
  eq([is, asked], [want, searches], `c272 ${what}`);
  if (place) ok(String(a.location?.found_as).includes(place), `c272 ${what}: the place found holds "${place}", got ${a.location?.found_as}`);
};

const NO_ANSWER = "The address search didn't respond. Try again, or add latitude and longitude.";
const MARK = " (state or region not matched)";
const GONE = " (address not found)";
const ADD = "Add the state or region, or coordinates.";
const checkState = (state) => `Check the address and the state or region "${state}", or add coordinates.`;
const centre = ([lat, lon, p]) => [lat, lon, (p === "street or district" ? "district centre" : p) + GONE];
const marked = ([lat, lon, p]) => [lat, lon, p + MARK];

// ---- made answers
const US = { country: "United States", country_code: "us" };
const town = (name, state, code, lat, lon, more = {}) => {
  const kind = more.kind || "city";
  return { lat: String(lat), lon: String(lon), category: "boundary", type: "administrative", place_rank: 16, importance: more.importance ?? 0.5, addresstype: kind, name,
    display_name: `${name}, ${state}, United States`, boundingbox: (more.box || [lat - 0.02, lat + 0.02, lon - 0.02, lon + 0.02]).map(String),
    address: { [kind]: name, state, "ISO3166-2-lvl4": code, ...US } };
};
const road = (lat, lon, city, state, code, more = {}) => ({ lat: String(lat), lon: String(lon), category: "highway", type: "residential", place_rank: 26, importance: more.importance ?? 0.05,
  addresstype: "road", name: "Made Road", display_name: `Made Road, ${city}, ${state}, United States`, address: { road: "Made Road", city, state, "ISO3166-2-lvl4": code, ...US } });

// ---------------------------------------------------------------- test 1: the columns, in both copies
const both = (header, rows) => [sorted(mapHeaders(header, rows)), sorted(card.mapHeaders(header, rows, []))];
const maps = (header, rows, want, what) => eq(both(header, rows), [sorted(want), sorted(want)], `c272 map ${what} (input.js, card)`);
const BASE = { name: 0, city: 1, country: 2 };
for (const [h, field] of [["State", "state"], ["Province", "state"], ["Region", "region"], ["STATE", "state"], ["region", "region"]]) {
  const header = ["Name", "City", "Country", h];
  maps(header, [["A", "Newport", "US", "x"]], { ...BASE, [field]: 3 }, `${h}, filled`);
  maps(header, [["A", "Newport", "US", "  "]], BASE, `${h}, empty`);
  eq([sorted(mapHeaders(header)), sorted(card.mapHeaders(header))], [sorted(BASE), sorted(BASE)], `c272 map ${h}: no rows given, none is taken`);
}
maps(["Name", "Region", "Province", "State"], [["A", "a", "b", "c"]], { name: 0, state: 3 }, "State before Province and Region");
maps(["Name", "Region", "Province"], [["A", "a", "b"]], { name: 0, state: 2 }, "Province before Region");
maps(["Name", "State", "Region"], [["A", "", "a"]], { name: 0, region: 2 }, "an empty State beside a filled Region");
eq(load(["Name", "State", "Region"], [["A", "a", "b"]]).upload.notRead, "Columns not read: Region.", "c272 card: the other one is named as not read");
{
  const literal = (name) => new Function(`return ${(html.match(new RegExp(`var ${name} = (\\[[^]*?\\]);$`, "m")) || [])[1]};`)();
  eq([literal("LATE_STATES"), LATE_STATES], [["state", "province", "region"], ["state", "province", "region"]], "c272: LATE_STATES, in order, in both copies");
  const others = [...Object.values(ALIASES).flat(), ...Object.values(OED_ALIASES).flat(), ...LATE_TYPES, ...LATE_ADDRESS];
  eq(LATE_STATES.filter((n) => others.includes(n)), [], "c272: no state name stands in another list");
  ok(cardHtml.includes("var LATE_STATES = [\"state\"") && cardHtml.includes("tell towns of the same name apart"), "c272: src/app.generated.js holds the new mapper and hint (run build:widget)");
}

// ---------------------------------------------------------------- test 2: cleanAssets
{
  const [st, re, both2, none] = cleanAssets([{ name: "A", state: " KY ", region: "x" }, { name: "B", region: "Lombardy" }, { name: "C", state: "  ", region: "NE" }, { name: "D", state: "", region: " " }]).assets;
  eq([st.state, "state_name_only" in st, re.state, re.state_name_only, both2.state, both2.state_name_only], ["KY", false, "Lombardy", true, "NE", true], "c272 rows: state, else region by name only");
  eq(Object.keys(none), ["ref", "name", "address", "city", "country", "latitude", "longitude", "type", "value", "revenue"], "c272 rows: without a state, today's keys");
  eq(cleanAssets([{ name: "A", state: "x".repeat(99) }]).assets[0].state.length, 60, "c272 rows: the state is cut to 60");
  const a = cleanAssets([{ name: "A", city: "Newport", state: "KY", latitude: "51.5", longitude: "-0.1" }]).assets[0];
  eq([await locate([a]), got(a)], [[], [51.5, -0.1, "coordinates"]], "c272 rows: coordinates and a state make no search and keep the point");
}

// ---------------------------------------------------------------- test 3: a row that is placed rightly does not move
const gb = (town_, state, more = {}) => ({ town: town_, state, country: "UK", ...more });
const us = (town_, state, more = {}) => ({ town: town_, state, country: "US", ...more });
const addressOnly = (address, state, country = "UK") => ({ address, town: "", state, country });
// without the state column and then with it: not refused, and 0 km apart. `searches` is null where the state adds nothing
// (the same precision and the same searches as without); otherwise the precision is marked and `searches` are those made.
async function stays(id, row, point, searches, more) {
  const before = await run(stateless(row), more), after = await run(row, more);
  eq([before.a.location && [before.a.location.latitude, before.a.location.longitude], after.a.location && [after.a.location.latitude, after.a.location.longitude]], [point, point], `c272 ${id}: 0 km`);
  if (!before.a.location || !after.a.location) return;
  const precision = before.a.location.precision + (searches ? MARK : "");
  await check(`${id} (property)`, row, [...point, precision], searches || before.asked, undefined, more);
}

const BOSTON = [42.358834, -71.05783], KILLARNEY = [52.059575, -9.505322], NEBRASKA = [42.601238, -99.32741], BUCKHEAD = [33.839814, -84.379559];
const PARRAMATTA = [-33.813984, 151.002666], HARLEM = [40.807858, -73.945467], BROOKLYN = [40.652601, -73.949721], BROMLEY = [51.402805, 0.014814];
for (const st of ["MA", "Massachusetts"]) await stays(`P1 ${st}`, us("Boston", st), BOSTON);
for (const st of ["Kerry", "County Kerry", "Co. Kerry"]) await stays(`P2 ${st}`, { town: "Killarney", state: st, country: "Ireland" }, KILLARNEY);
await stays("P3", us("Newport, NE", "NE"), NEBRASKA);
for (const [name, kind, lat, lon] of [["Madeham", "hamlet", 40, -83], ["Madehood", "neighbourhood", 40.1, -83.1], ["Madeward", "city_district", 40.2, -83.2]]) {
  await stays(`P4 ${kind}`, us(name, "OH"), [lat, lon], null, { [`${name}|us`]: [town(name, "Ohio", "US-OH", lat, lon, { kind })] });
}
await stays("P5", us("Buckhead", "GA"), BUCKHEAD);
await stays("P5 30326", us("Buckhead", "GA", { code: "30326" }), BUCKHEAD);
await check("P5 30326: district centre, two searches", us("Buckhead", "GA", { code: "30326" }), [...BUCKHEAD, "district centre" + GONE], ["30326, Buckhead|us", "Buckhead|us"]);
await stays("P6", { town: "Parramatta", state: "NSW", country: "Australia" }, PARRAMATTA);
await stays("P7", us("Harlem", "NY"), HARLEM);
await stays("P8", us("Brooklyn", "NY"), BROOKLYN);
await stays("P9 Minato", { town: "Minato", state: "Tokyo", country: "Japan" }, [35.658009, 139.751514]);
await stays("P9 Canary Wharf", gb("Canary Wharf", "London"), [51.504895, -0.019001]);
// P10 Kent left this list with c318: the county is refused, with and without the state
const KENT_REGION = "Only found as a region (Kent, England, United Kingdom). Add a fuller address or coordinates.";
await check("P10 Kent without the state: refused", stateless(gb("Kent", "England")), KENT_REGION, ["Kent|gb"]);
await check("P10 Kent: refused with England too", gb("Kent", "England"), KENT_REGION, ["Kent|gb", "Kent, England|gb"]);
await stays("P10 Heathrow", gb("Heathrow", "London"), [51.467739, -0.45878]);
await stays("P11", { address: "Meiji-dori", town: "Tokyo", state: "Tokyo", country: "Japan" }, [35.684319, 139.703854]);
for (const st of ["London", "Greater London"]) await stays(`P12 ${st}`, gb("London", st), [51.507446, -0.127765]);
await stays("P12 Valencia", { town: "Valencia", state: "Valencia", country: "Spain" }, [39.469707, -0.376335]);
for (const st of ["DC", "D.C."]) {
  await stays(`P13 ${st}`, us("Washington", st, { address: "Dulles Airport" }), [38.952266, -77.453485],
    ["Dulles Airport, Washington|us", "Washington|us", `Washington, ${st}|us`]);
}
await check("P13 VA: in the state, two searches", us("Washington", "VA", { address: "Dulles Airport" }), [38.952266, -77.453485, "address"], ["Dulles Airport, Washington|us", "Washington|us"]);
await stays("P14", { town: "München", state: "Bayern", country: "Germany" }, [48.137108, 11.575382], ["München|de", "München, Bayern|de"]);
await stays("P15", { address: "200 Washington Street", town: "Boston", region: "EMEA", country: "US" }, [42.346506, -71.148001], ["200 Washington Street, Boston|us", "Boston, EMEA|us"]);
await stays("P16", gb("Richmond", "London", { address: "George Street" }), [51.460968, -0.304096]);
await stays("P17", { town: "Toluca", state: "México", country: "Mexico" }, [19.292545, -99.656901]);
await stays("P18 Bolton", gb("Bolton", "Lancashire"), [53.578286, -2.430037], ["Bolton|gb", "Bolton, Lancashire|gb"]);
await stays("P18 Bromley", gb("Bromley", "Kent"), BROMLEY, ["Bromley|gb", "Bromley, Kent|gb"]);
await stays("P18 Newcastle", gb("Newcastle", "Northumberland"), [54.973847, -1.613157], ["Newcastle|gb", "Newcastle, Northumberland|gb"]);
await stays("P19", gb("Bromley", "Kent", { address: "Widmore Road" }), [51.406867, 0.026948], ["Widmore Road, Bromley|gb", "Bromley, Kent|gb"]);
await stays("P20", addressOnly("Bromley", "Kent"), BROMLEY, ["Bromley|gb", "Bromley, Kent|gb"]);
await stays("P21", us("St. Joseph", "MO"), [39.768606, -94.846632]);
await stays("P22", { town: "Guadalajara", state: "México", country: "Mexico" }, [20.672038, -103.338396], ["Guadalajara|mx", "Guadalajara, México|mx"]);
await stays("P23", gb("York", "North Yorkshire"), [53.959056, -1.081536], ["York|gb", "York, North Yorkshire|gb"]);
for (const [id, address, state, point] of [["P24", "Grape Lane, York", "North Yorkshire", [53.960917, -1.081965]], ["P25", "Micklegate, York", "North Yorkshire", [53.956384, -1.0902]],
  ["P26", "High Street, Nottingham", "Nottinghamshire", [52.953449, -1.147459]], ["P27", "Church Street, Bolton", "Lancashire", [53.551892, -2.523851]]]) {
  await stays(id, addressOnly(address, state), point, [`${address}|gb`, `${address}, ${state}|gb`]);
}
const MICKLEGATE = recorded["Micklegate, York|gb"][0];
const madeAt = (name) => ({ ...MICKLEGATE, name, address: { ...MICKLEGATE.address, road: name } });
await stays("P28", addressOnly("Made Row, York", "North Yorkshire"), [53.956384, -1.0902], ["Made Row, York|gb", "Made Row, York, North Yorkshire|gb", "York, North Yorkshire|gb"],
  { "Made Row, York|gb": [madeAt("Made Row")], "Made Row, York, North Yorkshire|gb": [recorded["Bondgate, York|gb"][1]] });
await stays("P29", addressOnly("Bondgate, York", "North Yorkshire"), [53.956384, -1.0902], ["Bondgate, York|gb", "Bondgate, York, North Yorkshire|gb"], { "Bondgate, York|gb": [madeAt("Bondgate")] });
// an address or a code that is not found, for rows in their state: the same point, with and without it
for (const [id, row] of [["P1", us("Boston", "MA")], ["P2", { town: "Killarney", state: "Kerry", country: "Ireland" }], ["P5", us("Buckhead", "GA")], ["P6", { town: "Parramatta", state: "NSW", country: "Australia" }],
  ["P7", us("Harlem", "NY")], ["P8", us("Brooklyn", "NY")]]) {
  for (const extra of [{ address: "1 Nosuch Street" }, { code: "ZZ999" }]) {
    const full = { ...row, ...extra };
    const before = await run(stateless(full));
    ok(Array.isArray(before.is) && before.is[2].endsWith(GONE), `c272 ${id} ${Object.keys(extra)[0]} not found: a centre without the state`);
    await check(`${id} ${Object.keys(extra)[0]} not found (property)`, full, before.is, before.asked);
  }
}
// S5 is placed at a house in Missouri without the state, and stays there with no added search
const HOUSE_MO = [39.111771, -94.584067];
await stays("S5", us("Kansas City", "MO", { address: "100 Main Street" }), HOUSE_MO);
// the county streets with the town in its own column: the state is not matched, so the street stays, marked
for (const [id, address, city, state, point] of [["P24", "Grape Lane", "York", "North Yorkshire", [53.960917, -1.081965]], ["P25", "Micklegate", "York", "North Yorkshire", [53.956384, -1.0902]],
  ["P27", "Church Street", "Bolton", "Lancashire", [53.551892, -2.523851]]]) {
  await stays(`${id} with a town column`, gb(city, state, { address }), point, [`${address}, ${city}|gb`, `${city}, ${state}|gb`]);
}
// a street that the service gives no county for, where it gives that county for the town: kept where it is, with no
// mark, as the town searched alone is the town in the state
const COUNTY_STREETS = [["High Street", "Nottingham", "Nottinghamshire", [52.953449, -1.147459]], ["Church Street", "Derby", "Derbyshire", [52.920685, -1.409148]],
  ["Iron Gate", "Derby", "Derbyshire", [52.924842, -1.477362]]];   // the point is Derby Cathedral's, which stands in Iron Gate
for (const [address, city, state, point] of COUNTY_STREETS) {
  const row = gb(city, state, { address });
  const before = await run(stateless(row));
  eq(before.is, [...point, address === "Iron Gate" ? "address" : "street"], `c272 ${address}, ${city} without the state`);
  await check(`${address}, ${city}, ${state} (property): kept, no mark`, row, before.is, [`${address}, ${city}|gb`, `${city}, ${state}|gb`, `${city}|gb`]);
}
await check("failed: the town alone, to keep a street", gb("Nottingham", "Nottinghamshire", { address: "High Street" }), NO_ANSWER,
  ["High Street, Nottingham|gb", "Nottingham, Nottinghamshire|gb", "Nottingham|gb"], undefined, { "Nottingham|gb": "FAIL" });
// twin towns (made streets): a match of the first answer that is in the state and names the town comes before the place
// found, though the town's name alone means that town; with no such match the street over the line is still not kept, as the
// service files it and the town in the state in different first-level areas (c308)
const overTheLine = { ...road(39.11, -94.64, "Kansas City", "Kansas", "US-KS", { importance: 0.2 }) };
await check("a street in the state in the first answer is not passed over", us("Kansas City", "MO", { address: "1 Made Road" }), [39.1, -94.58, "street (house number not found)"],
  ["1 Made Road, Kansas City|us", "Kansas City, MO|us"], undefined, { "1 Made Road, Kansas City|us": [overTheLine, road(39.1, -94.58, "Kansas City", "Missouri", "US-MO")] });
await check("the only street found is over the line in the twin town: the centre of the town in the state", us("Kansas City", "MO", { address: "1 Made Road" }), [39.100105, -94.578142, "city centre" + GONE],
  ["1 Made Road, Kansas City|us", "Kansas City, MO|us", "1 Made Road, Kansas City, MO|us"], undefined, { "1 Made Road, Kansas City|us": [overTheLine] });
// known limit (made): the street found is in the state's town, but the town's name alone means a town in another state,
// and the service gives the street no state: it is replaced by the one that the search with the state finds
await check("known limit: a street of the lesser-known town of a name can still be replaced", us("Madeton", "KY", { address: "1 Made Road" }), [38.05, -85, "street (house number not found)"],
  ["1 Made Road, Madeton|us", "Madeton, KY|us", "Madeton|us", "1 Made Road, Madeton, KY|us"], undefined, {
    "1 Made Road, Madeton|us": [{ ...road(38, -85, "Madeton", "", ""), display_name: "Made Road, Madeton, United States", address: { road: "Made Road", city: "Madeton", ...US } }],
    "Madeton|us": [town("Madeton", "Ohio", "US-OH", 40, -83)],
    "Madeton, KY|us": [town("Madeton", "Kentucky", "US-KY", 38, -85)],
    "1 Made Road, Madeton, KY|us": [road(38.05, -85, "Madeton", "Kentucky", "US-KY")] });

// ---------------------------------------------------------------- test 4: rows placed wrongly or refused before
// each as the town alone, and with a street that is not found
async function moves(id, row, want, place, keys) {
  const [alone, notFound] = keys;
  await check(`${id} town only`, row, want, alone, place);
  const w = Array.isArray(want) ? centre(want) : want;
  await check(`${id} not found`, { ...row, address: "1 Nosuch Street" }, w, notFound, place);
}
const searches = (name, state, cc = "us", country = "US", first = `${name}|${cc}`) => [
  [first, `${name}, ${state}|${cc}`],
  [`1 Nosuch Street, ${name}|${cc}`, `1 Nosuch Street, ${name}, ${country}|`, first, `${name}, ${state}|${cc}`],
];
await moves("M1", us("Newport", "KY"), [39.088947, -84.491952, "city centre"], "Kentucky", searches("Newport", "KY"));
for (const st of ["GA", "ga", "US-GA", "Georgia"]) await moves(`M2 ${st}`, us("Columbus", st), [32.461071, -84.988045, "city centre"], "Georgia", searches("Columbus", st));
await moves("M3", us("Newport", "WA"), [48.179628, -117.043258, "city centre"], "Pend Oreille", searches("Newport", "WA"));
await moves("M4", gb("Richmond", "London"), [51.461353, -0.303277, "town centre"], "Greater London", searches("Richmond", "London", "gb", "UK"));
await moves("M5", gb("Kingston", "London"), [51.409628, -0.306262, "town centre"], "Kingston upon Thames", searches("Kingston", "London", "gb", "UK"));
await moves("M6", gb("Newcastle", "Staffordshire"), [53.010282, -2.226101, "town centre"], "Newcastle-under-Lyme", searches("Newcastle", "Staffordshire", "gb", "UK"));
await moves("M7", us("Harlem", "GA"), [33.414583, -82.312624, "village centre"], "Columbia County", searches("Harlem", "GA"));
await moves("M8", us("Newport", "NY"), [43.185904, -75.014648, "village centre"], "Herkimer", searches("Newport", "NY"));
await moves("M9", us("Kansas City", "OR"), [45.595946, -123.147054, "village centre"], "Oregon", searches("Kansas City", "OR"));
await moves("M10", us("Chelsea", "NY"), [40.746491, -74.001528, "street or district"], "Manhattan", searches("Chelsea", "NY"));
await moves("M11", us("Astoria", "NY"), [40.772015, -73.930267, "street or district"], "Queens", searches("Astoria", "NY"));
await moves("M12", us("Venice", "FL"), [27.099832, -82.444283, "city centre"], "Florida", searches("Venice", "FL"));
await moves("M13", us("Kansas City", "KS"), [39.113456, -94.626497, "city centre"], "Kansas, United States", searches("Kansas City", "KS"));
const VIRGINIA = '"Newport, VA" matches more than one place (Newport, Page County, Virginia; Newport, Augusta County, Virginia). Add an address in the right one, or coordinates.';
await moves("M14", us("Newport", "VA"), VIRGINIA, undefined, searches("Newport", "VA"));
await check("M15 town only", us("Boston", "Nevada"), [...BOSTON, "city centre" + MARK], searches("Boston", "Nevada")[0]);
await check("M15 not found", us("Boston", "Nevada", { address: "1 Nosuch Street" }), [...BOSTON, "city centre" + GONE + MARK], searches("Boston", "Nevada")[1]);
const RHODE = [41.489983, -71.313771];
await check("M16 a compass point under Region", { town: "Newport", region: "NE", country: "US" }, [...RHODE, "city centre" + MARK], searches("Newport", "NE")[0]);
await check("M16 the same under State: Nebraska", us("Newport", "NE"), [...NEBRASKA, "village centre"], ["Newport|us", "Newport, NE|us"], "Nebraska");
await check("M17 town only", { town: "Newport", state: "KY" }, [39.088947, -84.491952, "city centre"], ["Newport|", "Newport, KY|"], "Kentucky");
await check("M17 not found, three searches", { town: "Newport", state: "KY", address: "1 Nosuch Street" }, [39.088947, -84.491952, "city centre" + GONE], ["1 Nosuch Street, Newport|", "Newport|", "Newport, KY|"]);
await moves("M18", gb("Sutton", "London"), [51.361216, -0.19215, "town centre"], "Greater London", searches("Sutton", "London", "gb", "UK"));
{
  const before = await run(stateless(gb("Sutton", "Surrey")));
  ok(String(before.is).startsWith('"Sutton" matches more than one place') && String(before.is).endsWith(ADD), `c272 M19 without the state: ${before.is}`);
  await moves("M19", gb("Sutton", "Surrey"), String(before.is).replace(ADD, checkState("Surrey")), undefined, searches("Sutton", "Surrey", "gb", "UK"));
}
await moves("M20", us("St. Joseph", "MI"), [42.109581, -86.479954, "town centre"], "Michigan", searches("St. Joseph", "MI"));
await moves("M21", { town: "Frankfurt", state: "Brandenburg", country: "Germany" }, [52.341227, 14.549452, "city centre"], "Oder", searches("Frankfurt", "Brandenburg", "de", "Germany"));
await moves("M22", us("Newport", "CA"), [33.608608, -117.872474, "town centre"], "Newport Beach", searches("Newport", "CA"));

// ---- with an address or a code, on recorded answers
await check("S1", us("Newport", "KY", { code: "41099" }), [39.088947, -84.491952, "city centre" + GONE], ["41099, Newport|us", "Newport|us", "Newport, KY|us", "41099, Newport, KY|us"]);
await check("S2", us("Portland", "OR", { code: "97223" }), [45.520247, -122.674194, "city centre" + GONE], ["97223, Portland|us", "Portland|us", "Portland, OR|us", "97223, Portland, OR|us"]);
await check("S3", us("Portland", "OR", { address: "Southwest Washington Square Road" }), [45.449763, -122.781795, "address"], ["Southwest Washington Square Road, Portland|us", "Portland|us", "Portland, OR|us"]);
const AVENUE = [45.481299, -122.568612, "street (house number not found)"];
const S4 = ["100 Main Street, Portland|us", "Portland|us", "Portland, OR|us", "100 Main Street, Portland, OR|us"];
await check("S4, four searches with a first try that is not empty", us("Portland", "OR", { address: "100 Main Street" }), AVENUE, S4);
await check("S5, two searches", us("Kansas City", "MO", { address: "100 Main Street" }), [...HOUSE_MO, "address"], ["100 Main Street, Kansas City|us", "Kansas City|us"]);
// without the state this row is at the house in Missouri; the house names Kansas City, so it is not kept as an address over
// the border
await check("S6", us("Kansas City", "KS", { address: "100 Main Street" }), [39.113456, -94.626497, "city centre" + GONE], ["100 Main Street, Kansas City|us", "Kansas City|us", "Kansas City, KS|us", "100 Main Street, Kansas City, KS|us"]);
const S7 = addressOnly("100 Main Street, Portland", "OR", "US");
const S7SEARCHES = ["100 Main Street, Portland|us", "100 Main Street, Portland, OR|us", "Portland, OR|us"];
await check("S7", S7, AVENUE, S7SEARCHES);
await check("S8", { code: "90210", town: "", state: "California" }, [34.093948, -118.411252, "street or district"], ["90210|", "90210, California|"]);
await check("S9", { address: "London", town: "", region: "London", country: "UK" }, [51.507446, -0.127765, "city centre"], ["London|gb"]);
await check("S10", { address: "Walgrove Avenue", town: "Venice", state: "CA" }, [34.000283, -118.448698, "street"], ["Walgrove Avenue, Venice|", "Venice|", "Venice, CA|"]);
{
  const made = { "1 Made Road, St. Joseph|us": [road(42.1, -86.48, "Saint Joseph", "Michigan", "US-MI")] };
  const before = await run(stateless(us("St. Joseph", "MI", { address: "1 Made Road" })), made);
  eq(before.is, [39.768606, -94.846632, "city centre" + GONE], "c272 S11 without the state: Missouri's centre");
  await check("S11", us("St. Joseph", "MI", { address: "1 Made Road" }), [42.1, -86.48, "street (house number not found)"], ["1 Made Road, St. Joseph|us", "St. Joseph|us", "St. Joseph, MI|us"], undefined, made);
}
const S12 = addressOnly("100 Main Street, Kansas City", "KS", "US");
const S12SEARCHES = ["100 Main Street, Kansas City|us", "100 Main Street, Kansas City, KS|us"];
{
  const before = await run(stateless(S12));
  ok(String(before.is).startsWith('"100 Main Street, Kansas City" matches more than one place') && String(before.is).endsWith(ADD), `c272 S12 without the state: ${before.is}`);
  await check("S12", S12, String(before.is).replace(ADD, checkState("KS")), S12SEARCHES);
  await check("S12 with only Osage City in the answer to the state: still refused", S12, String(before.is).replace(ADD, checkState("KS")), S12SEARCHES, undefined,
    { "100 Main Street, Kansas City, KS|us": [recorded["100 Main Street, Kansas City|us"][2]] });
}

// ---------------------------------------------------------------- test 5: what counts as the state
// a made city whose labels and display name are given: matched, the row is left as it is; not matched, it is marked
async function inState(what, stateCells, address, want, display, country = "US") {
  const cc = { US: "us", Japan: "jp", Spain: "es", Mexico: "mx", "": "" }[country];
  const match = { ...town("Madeville", "", "", 10, 10), display_name: display || `Madeville, ${Object.values(address).join(", ")}`, address: { city: "Madeville", ...address } };
  const { is } = await run({ town: "Madeville", ...stateCells, country }, { [`Madeville|${cc}`]: [match] });
  eq(is, [10, 10, "city centre" + (want ? "" : MARK)], `c272 state: ${what}`);
}
const DC = { state: "District of Columbia", "ISO3166-2-lvl4": "US-DC" };
for (const st of ["D.C.", "DC", "d c"]) await inState(`${st} by code`, { state: st }, DC, true);
const GEORGIA = { state: "Georgia", "ISO3166-2-lvl4": "US-GA" };
await inState("US-GA under Region", { region: "US-GA" }, GEORGIA, true);
await inState("GA under State", { state: "GA" }, GEORGIA, true);
await inState("KY under Region is not read", { region: "KY" }, { state: "Kentucky", "ISO3166-2-lvl4": "US-KY" }, false);
await inState("Kentucky under Region, by name", { region: "Kentucky" }, { state: "Kentucky" }, true);
for (const st of ["Aichi", "Aichi Prefecture"]) await inState(st, { state: st }, { state: "Aichi Prefecture" }, true, undefined, "Japan");
await inState("Washington against Washington County, Vermont", { state: "Washington" }, { county: "Washington County", state: "Vermont" }, false);
await inState("Nevada against Nevada County", { state: "Nevada" }, { county: "Nevada County", state: "California" }, false);
await inState("one of two names with a slash", { state: "Castelló" }, { state: "Castelló / Castellón" }, true, undefined, "Spain");
const TOLUCA = { state: "State of Mexico", country: "Mexico" }, JALISCO = { state: "Jalisco", country: "Mexico" };
await inState("México matches the State of Mexico", { state: "México" }, TOLUCA, true, "Madeville, State of Mexico, Mexico", "Mexico");
await inState("México with the country given does not match the country", { state: "México" }, JALISCO, false, "Madeville, Jalisco, Mexico", "Mexico");
await inState("México with no country given does", { state: "México" }, JALISCO, true, "Madeville, Jalisco, Mexico", "");
await inState("Co. Kerry", { state: "Co. Kerry" }, { county: "County Kerry" }, true);
await inState("CO is Colorado's code", { state: "CO" }, { state: "Colorado", "ISO3166-2-lvl4": "US-CO" }, true);
await inState("the match's own name is not its state", { state: "Ohio" }, { state: "Kentucky" }, false, "Ohio, Kentucky, United States");
await inState("a part of the display name", { state: "Ohio" }, { state: "Kentucky" }, true, "Madeville, Ohio, United States");

// "St.", "Ft." and "Mt.", each way round
for (const [short, long] of [["St. Joseph", "Saint Joseph"], ["Ft. Worth", "Fort Worth"], ["Mt. Vernon", "Mount Vernon"]]) {
  for (const [typed, held] of [[short, long], [long, short]]) {
    await check(`words: ${typed} against ${held}`, us(typed, "MI"), [42, -85, "city centre"], [`${typed}|us`, `${typed}, MI|us`], undefined,
      { [`${typed}|us`]: [town(typed, "Ohio", "US-OH", 40, -83)], [`${typed}, MI|us`]: [town(held, "Michigan", "US-MI", 42, -85)] });
  }
}
await check("words: a row with no state is not read through them", { town: "St. Joseph", country: "US", address: "1 Made Road" }, [39.768606, -94.846632, "city centre" + GONE],
  ["1 Made Road, St. Joseph|us", "St. Joseph|us"], undefined, { "1 Made Road, St. Joseph|us": [road(42.1, -86.48, "Saint Joseph", "Michigan", "US-MI")] });

// ---------------------------------------------------------------- test 6: made rows
// the town an address names: the last part that is not a country, the state or two letters, without its words with a digit
for (const [address, state] of [["100 Main Street, Portland, OR", "OR"], ["100 Main Street, Portland 97204, USA", "OR"], ["100 Main Street, Portland, Oregon", "Oregon"]]) {
  const first = `${address}|us`, a = asset(addressOnly(address, state, "US"));
  const both2 = [road(43.66, -70.33, "Westbrook", "Maine", "US-ME", { importance: 0.2 }), road(45.48, -122.57, "Portland", "Oregon", "US-OR")];
  const second = address.includes(state) ? first : `${address}, ${state}|us`;
  const asked = await locate([a], { [first]: both2, [second]: both2, "Portland, Oregon|us": recorded["Portland, OR|us"] });
  eq([got(a), asked], [[45.48, -122.57, "street (house number not found)"], [...new Set([first, second, `Portland, ${state}|us`])]], `c272 p: ${address}`);
}
await check("p: York from Whitby Avenue, York", addressOnly("Whitby Avenue, York", "North Yorkshire"), [53.956384, -1.0902, "street" + MARK],
  ["Whitby Avenue, York|gb", "Whitby Avenue, York, North Yorkshire|gb", "York, North Yorkshire|gb"], undefined,
  { "Whitby Avenue, York|gb": [madeAt("Whitby Avenue")], "Whitby Avenue, York, North Yorkshire|gb": [recorded["Bondgate, York|gb"][1]] });
// the match in the state 29.9 km from the place found without it: not used
{
  const made = { "100 Main Street, Portland|us": [road(45.25, -122.6, "Westbrook", "Maine", "US-ME")], "100 Main Street, Portland, OR|us": [road(45.25 + 29.9 / 111.195, -122.6, "Portland", "Oregon", "US-OR")] };
  await check("S7 with the match 29.9 km from the place found", S7, [45.25, -122.6, "street (house number not found)" + MARK], S7SEARCHES.slice(0, 2), undefined, made);
}
// an address written with no comma stays where it was, marked
await check("no comma before the town", addressOnly("100 Main Street Portland", "OR", "US"), [43.66, -70.33, "street (house number not found)" + MARK],
  ["100 Main Street Portland|us", "100 Main Street Portland, OR|us"], undefined,
  { "100 Main Street Portland|us": [road(43.66, -70.33, "Portland", "Maine", "US-ME")], "100 Main Street Portland, OR|us": [road(45.48, -122.57, "Portland", "Oregon", "US-OR")] });
// S7 with its one match in a second town within 30 km of Portland's box, which carries that town's own label: it stays in
// Maine. It moves if the match need not be in the town that the address names.
await check("S7 with the match in Gresham, by Portland", S7, [43.66, -70.33, "street (house number not found)" + MARK], S7SEARCHES.slice(0, 2), undefined,
  { "100 Main Street, Portland|us": [road(43.66, -70.33, "Westbrook", "Maine", "US-ME")], "100 Main Street, Portland, OR|us": [road(45.5, -122.43, "Gresham", "Oregon", "US-OR")] });
// two places of the name in the state with a street near one of them: that street
await check("a street near one of two places in the state", us("Newport", "VA", { address: "1 Made Road" }), [38.58, -78.6, "street (house number not found)"],
  ["1 Made Road, Newport|us", "Newport, VA|us"], undefined,
  { "1 Made Road, Newport|us": [road(41.49, -71.31, "Newport", "Rhode Island", "US-RI", { importance: 0.2 }), road(38.58, -78.6, "Newport", "Virginia", "US-VA")] });
// over the state border: kept within 30 km of the box of the town in the state, unless the address names the town
{
  const box = [40, 40.1, -80.1, -80];
  const inKy = { "Madeton, KY|us": [town("Madeton", "Kentucky", "US-KY", 40.05, -80.05, { box })] };
  const over = (km_, named) => {
    const lat = 40.1 + km_ / 111.195;
    return { lat, more: { ...inKy, "1 Made Road, Madeton|us": [road(lat, -80.05, named ? "Madeton" : "Elsewhere", "Ohio", "US-OH")], "Madeton|us": [town("Madeton", "Ohio", "US-OH", lat, -80.05)] } };
  };
  const row = us("Madeton", "KY", { address: "1 Made Road" });
  const first = ["1 Made Road, Madeton|us", "Madeton|us", "Madeton, KY|us"], all = [...first, "1 Made Road, Madeton, KY|us"];
  const ky = [40.05, -80.05, "city centre" + GONE];
  const near = over(29.9), far = over(30.1), named = over(29.9, true);
  await check("over the border, 29.9 km: kept and marked", row, [Math.round(near.lat * 1e6) / 1e6, -80.05, "street (house number not found)" + MARK], first, undefined, near.more);
  await check("over the border, 30.1 km: the town's centre", row, ky, all, undefined, far.more);
  // the match names the town, but it is in Ohio and the town in the state is in Kentucky, so it is not kept, and the town
  // is not searched alone (c308)
  await check("over the border, 29.9 km, naming the town: the centre", row, ky, ["1 Made Road, Madeton|us", "Madeton, KY|us", "1 Made Road, Madeton, KY|us"], undefined, named.more);
}
// exact names in the second answer come before longer names in the first
await check("an exact name before a longer one", us("Madeford", "KY"), [38, -84, "village centre"], ["Madeford|us", "Madeford, KY|us"], undefined, {
  "Madeford|us": [town("Madeford", "Ohio", "US-OH", 40, -83, { importance: 0.9 }), town("Madeford", "Kentucky", "US-KY", 38, -84, { kind: "village", importance: 0.2 })],
  "Madeford, KY|us": [town("Madeford Heights", "Kentucky", "US-KY", 37, -85)] });
// an address that is a town's name is read as that town, so it cannot go to the best of anything else in the state
{
  const row = addressOnly("Sutton", "Surrey");
  const before = await run(stateless(row));
  ok(String(before.is).startsWith('"Sutton" matches more than one place'), `c272 Sutton as the address without the state: ${before.is}`);
  await check("an address that is a town's name, none in the state: still refused", row, String(before.is).replace(ADD, checkState("Surrey")), ["Sutton|gb", "Sutton, Surrey|gb"]);
}
// Known limits, stated in the methodology and the changelog
await check("known limit: Sutton with Kent goes to a hamlet near Dover, unmarked", gb("Sutton", "Kent"), [51.194873, 1.34105, "village centre"], ["Sutton|gb", "Sutton, Kent|gb"], "Dover");
await check("known limit: Long Street, Middleton, Lancashire leaves the street found for a village", gb("Middleton", "Lancashire", { address: "Long Street" }),
  [54.02152, -2.880267, "village centre" + GONE], ["Long Street, Middleton|gb", "Middleton, Lancashire|gb", "Long Street, Middleton, Lancashire|gb"], "Lancaster");
await check("known limit: Middleton, Lancashire alone, the same village with no mark", gb("Middleton", "Lancashire"), [54.02152, -2.880267, "village centre"], ["Middleton|gb", "Middleton, Lancashire|gb"], "Lancaster");
await check("known limit: 31st Street, Astoria with NY stays in Oregon, marked", addressOnly("31st Street, Astoria", "NY", "US"), [46.191682, -123.81018, "street" + MARK],
  ["31st Street, Astoria|us", "31st Street, Astoria, NY|us"], "Oregon");
await check("known limit: Milan with MI and no country stays in Italy, unmarked", { town: "Milan", state: "MI" }, [45.464194, 9.189635, "city centre"], ["Milan|"], "Italy");

// ---- a search that fails, at each step: "didn't respond"
await check("failed: town, state", us("Newport", "KY"), NO_ANSWER, ["Newport|us", "Newport, KY|us"], undefined, { "Newport, KY|us": "FAIL" });
await check("failed: address, town, state", us("Portland", "OR", { address: "100 Main Street" }), NO_ANSWER, S4, undefined, { "100 Main Street, Portland, OR|us": "FAIL" });
await check("failed: address, state", S7, NO_ANSWER, S7SEARCHES.slice(0, 2), undefined, { "100 Main Street, Portland, OR|us": "FAIL" });
await check("failed: p, state", S7, NO_ANSWER, S7SEARCHES, undefined, { "Portland, OR|us": "FAIL" });
await check("failed: the town alone, before the state's searches", us("Portland", "OR", { address: "100 Main Street" }), NO_ANSWER, S4.slice(0, 2), undefined, { "Portland|us": "FAIL" });
{
  const two = () => [asset(us("Newport", "KY")), asset(us("Newport", "KY"))];
  let rows = two();
  eq(await locate(rows, { "Newport, KY|us": "FAIL" }), ["Newport|us", "Newport, KY|us", "Newport|us", "Newport, KY|us"], "c272 searches: a failed one is not kept");
  rows = two();
  eq(await locate(rows), ["Newport|us", "Newport, KY|us", "Newport|us"], "c272 searches: town, state is asked once a screening");
  eq(rows.map((a) => a.location?.latitude), [39.088947, 39.088947], "c272 searches: both rows placed");
}

// ---------------------------------------------------------------- test 7: at most four searches with a town, three without
await check("four searches with an empty first try", us("Newport", "KY", { address: "12 Made Road" }), [39.088947, -84.491952, "city centre" + GONE],
  ["12 Made Road, Newport|us", "12 Made Road, Newport, US|", "Newport|us", "Newport, KY|us"], undefined,
  { "12 Made Road, Newport, US|": [{ ...road(43.65, -79.38, "Toronto", "Ontario", "CA-ON"), address: { road: "Made Road", city: "Toronto", country_code: "ca" } }] });
await check("no town and an empty first try: no search for address, state or p, state", addressOnly("12 Made Road, Portland", "OR", "US"), [43.66, -70.33, "street (house number not found)" + MARK],
  ["12 Made Road, Portland|us", "12 Made Road, Portland, US|"], undefined, { "12 Made Road, Portland, US|": [road(43.66, -70.33, "Portland", "Maine", "US-ME")] });
eq(most, { town: 4, none: 3 }, "c272: the most searches for one row, with a town column and without");

// ---------------------------------------------------------------- test 8: the card
{
  const HINT = "The state or region is used to tell towns of the same name apart. Where it can't be matched, the result says so. A town is placed in the state or region given where a place of its name is found there, so an old county can send it to another place of that name.";
  const REGION = " A region is matched by its name, not by a short code.";
  const LETTERS = "Two letters in the country column are read as a country: CA is Canada, not California. If yours are states, head that column State.";
  const para = (text) => `<p class="hint">${text.replace(/'/g, "'")}</p>`;
  const page = (header, row) => load(header, [row]).page;
  const full = ["Name", "City", "State", "Country"];
  const { page: withState } = load(full, [["A", "Newport", "KY", "US"]]);
  ok(withState.includes(para(HINT)) && !withState.includes("matched by its name") && !withState.includes("Two letters"), "c272 card: the hint for a state column");
  ok(page(["Name", "City", "Region"], ["A", "Newport", "Kentucky"]).includes(para(HINT + REGION)), "c272 card: the hint for a region column");
  ok(withState.indexOf('city ← City') < withState.indexOf('state ← State') && withState.indexOf('state ← State') < withState.indexOf('country ← Country'), "c272 card: the tag, after city");
  ok(page(["Name", "City", "Region", "Country"], ["A", "Newport", "Kentucky", "US"]).includes('<span class="maptag">region ← Region</span>'), "c272 card: the region tag");
  const placed = page(["Name", "Lat", "Lon", "State", "Country"], ["A", "1", "2", "KY", "CA"]);
  ok(!placed.includes("tell towns") && !placed.includes("Two letters"), "c272 card: no hint when every row has coordinates");
  for (const cell of ["CA", "ca", "GA", "de"]) ok(page(["Name", "City", "Country"], ["A", "Venice", cell]).includes(para(LETTERS)), `c272 card: the line for ${cell} under Country`);
  for (const cell of ["Canada", "TX", "US", "CA, USA"]) ok(!page(["Name", "City", "Country"], ["A", "Venice", cell]).includes("Two letters"), `c272 card: no line for ${cell}`);
  ok(!page(full, ["A", "Venice", "Ohio", "CA"]).includes("Two letters"), "c272 card: no line beside a state column");
  ok(!page(["Name", "Lat", "Lon", "Country"], ["A", "1", "2", "CA"]).includes("Two letters"), "c272 card: no line for a row with coordinates");
  ok(withState.includes("1 address will be looked up (about one to five seconds each).") && page(["Name", "City"], ["A", "x"]).includes("(about one to four seconds each)"), "c272 card: the time for each");
  ok(withState.includes("<em>name, address, city, state, country, latitude, longitude, type, value, revenue</em>"), "c272 card: the columns named");
  const waiting = (n, header) => {
    load(header, Array.from({ length: n }, () => header.map(() => "x")));
    new Function("S", "CFG", "render", "api", "setResult", "host", `${screenSrc}\nreturn screenUpload;`)(S, CFG, () => {}, () => new Promise(() => {}), () => {}, {})();
    return S.upload.note;
  };
  eq([waiting(1, ["Name", "City", "State"]), waiting(25, ["Name", "City", "Region"]), waiting(1, ["Name", "City"]), waiting(25, ["Name", "City"])],
    ["Looking up 1 address takes about 1 to 5 seconds.", "Looking up 25 addresses takes about 25 to 110 seconds.", "Looking up 1 address takes about 1 to 4 seconds.", "Looking up 25 addresses takes about 25 to 83 seconds."],
    "c272 card: the waiting times");
}

// ---------------------------------------------------------------- test 9: words
{
  const long = "district centre (address not found) (state or region not matched)";
  const at = (name, precision) => ({ name, overall: {}, location: { precision, found_as: "Madeville" } });
  const lead = "Located from a place name only, at the centre of the town";
  ok(centreNote([at("A", "city centre")]).startsWith(`${lead} or city: A (Madeville). `), "c272 note: no mark");
  ok(centreNote([at("A", "city centre" + GONE)]).startsWith(`${lead} or city: A (Madeville; its address was not found there). `), "c272 note: address not found");
  ok(centreNote([at("A", "town centre" + MARK)]).startsWith(`${lead} or city: A (Madeville; the state or region given was not matched). `), "c272 note: state not matched");
  ok(centreNote([at("A", long)]).startsWith(`${lead}, city or district: A (Madeville; its address was not found there; the state or region given was not matched). `), "c272 note: both marks");
  eq(centreNote([at("A", "address" + MARK)]), "", "c272 note: a marked address is no centre");

  const { env, res, A } = await sample();
  const post = async (a) => {
    const body = JSON.stringify({ format: "csv", assets: [a] });
    const reply = await (await handleApi("/api/export", new Request("https://x/api/export", { method: "POST", headers: { "Content-Type": "application/json" }, body }), env, "https://x")).json();
    return (await serveExport(reply.url.match(/\/export\/([^.]+)\./)[1], "csv", env)).text();
  };
  const located = { ...A.P01, location: { ...A.P01.location, precision: long, found_as: "Madeville" } };
  const refused = { name: "North Sea", value: 1000000, refused_point: { latitude: 56, longitude: 3, precision: long }, problem: "at sea" };
  eq([long.length, (await post(located)).includes(long), (await post(refused)).includes(long)], [65, true, true], "c272 export: a precision of 65 characters is not cut, located or refused");

  const bytes = Buffer.from(await buildHazardPdf({ result: res.full, asset: located, hazard: "river_flood", maps: [null, null], reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: "https://example" }));
  const latin = bytes.toString("latin1");
  let text = "";
  for (const m of latin.matchAll(/stream\r?\n/g)) {
    let raw; try { raw = inflateSync(bytes.subarray(m.index + m[0].length, latin.indexOf("endstream", m.index + m[0].length))); } catch { continue; }
    for (const s of raw.toString("latin1").matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) text += Buffer.from(s[1], "hex").toString("latin1");
  }
  ok(text.replace(/\s+/g, "").includes(`locatedfrom${long.replace(/\s+/g, "")}`), "c272 PDF: the asset line prints the 65-character precision whole");
}
