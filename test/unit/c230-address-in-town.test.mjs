// c230: a street, house or postal code match is used only if it is in or near the town the row names. The answers are
// Nominatim's, recorded on 25 December 2026 (test/fixtures/nominatim-c230.json). Those built here are made, not recorded.
import { readFileSync } from "node:fs";
import { locateAll, choosePlace, centreNote, NOMINATIM } from "../../src/geocode.js";
import { handleApi, serveExport } from "../../src/api.js";
import { ok, eq, sample } from "./check.mjs";

const fixtures = JSON.parse(readFileSync(new URL("../fixtures/nominatim-c230.json", import.meta.url), "utf8"));
const round6 = (v) => Math.round(Number(v) * 1e6) / 1e6;

// locateAll with the search stubbed. `answers` is keyed "q|countrycodes", or a function of that key; "down" is a failed
// search. Returns the searches made.
async function locate(rows, answers = fixtures) {
  const realFetch = globalThis.fetch, gap = NOMINATIM.gapMs, asked = [];
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    const key = `${u.searchParams.get("q")}|${u.searchParams.get("countrycodes") || ""}`;
    asked.push(key);
    const x = typeof answers === "function" ? answers(key) : answers[key] || [];
    return x === "down" ? new Response("", { status: 500 }) : new Response(JSON.stringify(x), { headers: { "content-type": "application/json" } });
  };
  NOMINATIM.gapMs = 0;
  try {
    await locateAll(rows);
    return asked;
  } finally {
    globalThis.fetch = realFetch;
    NOMINATIM.gapMs = gap;
  }
}
const got = (a) => (a.location ? [a.location.latitude, a.location.longitude, a.location.precision] : a.problem);

const NOT_FOUND = "Address not found. Check it, or add latitude and longitude.";
const NO_ANSWER = "The address search didn't respond. Try again, or add latitude and longitude.";
const PORTLAND = '"Portland" matches more than one place (Portland, Oregon, United States; Portland, Maine, United States). Add the state or region, or coordinates.';
const postal = (code) => `"${code}" is a postal code, and another country can have the same one. Add the country or the town, or coordinates.`;
const region = (name) => `Only found as a region (${name}). Add a fuller address or coordinates.`;
const LOST = "city centre (address not found)";
const BOSTON = "Boston, Suffolk County, Massachusetts, United States";

// ---------------------------------------------------------------- test 1: the 30 rows of the spec
// [address, city, country, [latitude, longitude, precision] or the problem, the searches made in order]
const CHANGED = [
  // wrong or guessed before, and mended
  ["2108", "Boston", "US", [42.358834, -71.05783, LOST], ["2108, Boston|us", "Boston|us"], BOSTON],
  ["100 Main Street", "Portland", "US", PORTLAND, ["100 Main Street, Portland|us", "Portland|us"]],
  ["100 Main Street", "Washington", "US", [38.895098, -77.036385, LOST], ["100 Main Street, Washington|us", "Washington|us"], "Washington, District of Columbia, United States"],
  ["75008", "", "", postal("75008"), ["75008|"]],
  // a known limit, wrong before and after: the house is in Hofstetten, 2.9 km outside Dielsdorf's box
  ["Bahnhofstrasse 45", "Dielsdorf", "Switzerland", [47.471951, 8.513987, "address"], ["Bahnhofstrasse 45, Dielsdorf|ch", "Dielsdorf|ch"]],
  // not located before, located now
  ["2903", "Providence", "US", [41.823989, -71.412834, LOST], ["2903, Providence|us", "Providence|us"], "Providence, Providence County, Rhode Island, United States"],
  ["350 Fifth Avenue", "New York", "US", [40.712728, -74.006015, LOST], ["350 Fifth Avenue, New York|us", "New York|us"], "New York, United States"],
  ["Avinguda del Port", "Valencia", "Spain", [39.463729, -0.345341, "address"], ["Avinguda del Port, Valencia|es", "Valencia|es"]],
  // right before and no longer located: a known limit (a shop in Tigard, given with the town Portland), and a bare code
  ["Southwest Washington Square Road", "Portland", "US", PORTLAND, ["Southwest Washington Square Road, Portland|us", "Portland|us"]],
  ["SW1A 1AA", "", "", [51.501338, -0.141795, "street or district"], ["SW1A 1AA|"]],   // located again: one country, letters and digits (c231)
];
// right before, and kept at the same point
const KEPT = [
  ["02108", "Boston", "US", [42.357599, -71.065915, "street or district"], ["02108, Boston|us"]],
  ["200 Washington Street", "Boston", "US", [42.346506, -71.148001, "address"], ["200 Washington Street, Boston|us"]],
  ["Bahnhofstrasse 45", "Zurich", "Switzerland", [47.371991, 8.538287, "address"], ["Bahnhofstrasse 45, Zurich|ch"]],
  ["Upper Hill Road", "Nairobi", "Kenya", [-1.298171, 36.818351, "address"], ["Upper Hill Road, Nairobi|ke"]],
  ["1 Raffles Place", "Singapore", "Singapore", [1.284298, 103.851062, "address"], ["1 Raffles Place, Singapore|sg"]],
  ["25 Canada Square", "London", "UK", [51.504015, -0.017985, "address"], ["25 Canada Square, London|gb"]],
  ["High Street, Redbourn", "St Albans", "UK", [51.799201, -0.395706, "address"], ["High Street, Redbourn, St Albans|gb"]],
  ["Leninsky Prospekt", "Moscow", "RU", [55.707617, 37.586212, "address"], ["Leninsky Prospekt, Moscow|ru"]],
  ["George Street", "Richmond", "UK", [51.460968, -0.304096, "address"], ["George Street, Richmond|gb"]],
  ["Clarence Street", "Kingston", "UK", [51.410783, -0.302912, "address"], ["Clarence Street, Kingston|gb"]],
  ["Ironmarket", "Newcastle", "UK", [53.011786, -2.226791, "address"], ["Ironmarket, Newcastle|gb"]],
  ["Bahnhofstrasse 45, Zurich", "", "Switzerland", [47.371991, 8.538287, "address"], ["Bahnhofstrasse 45, Zurich|ch"]],
  ["Marienplatz 1", "München", "Germany", [48.137499, 11.574755, "address"], ["Marienplatz 1, München|de", "München|de"]],
  ["9336 Civic Center Drive", "Los Angeles", "US", [34.074474, -118.397682, "address"], ["9336 Civic Center Drive, Los Angeles|us", "Los Angeles|us"]],
  ["Schiphol Boulevard", "Amsterdam", "Netherlands", [52.308644, 4.76033, "address"], ["Schiphol Boulevard, Amsterdam|nl", "Amsterdam|nl"]],
  ["Route de Pré-Bois 29", "Geneva", "Switzerland", [46.228083, 6.104349, "address"], ["Route de Pré-Bois 29, Geneva|ch", "Geneva|ch"]],
  ["The Circle 1", "Zurich", "Switzerland", [47.451459, 8.56577, "address"], ["The Circle 1, Zurich|ch", "Zurich|ch"]],
  ["Gatwick Airport", "London", "UK", [51.168025, -0.180965, "address"], ["Gatwick Airport, London|gb", "London|gb"]],
  ["Meiji-dori", "Tokyo", "Japan", [35.684319, 139.703854, "address"], ["Meiji-dori, Tokyo|jp", "Tokyo|jp"]],
  ["Tokyo Disneyland", "Tokyo", "Japan", [35.63833, 139.876905, "address"], ["Tokyo Disneyland, Tokyo|jp", "Tokyo|jp"]],
];
const ROWS = [...CHANGED, ...KEPT];
eq([CHANGED.length, KEPT.length, ROWS.length], [10, 20, 30], "c230 rows: the spec's thirty");
for (const [address, city, country, want, searches, found] of ROWS) {
  const a = { address, city, country };
  const asked = await locate([a]);
  eq([got(a), asked], [want, searches], `c230 row ${address}; ${city}; ${country}`);
  if (found) eq(a.location?.found_as, found, `c230 row ${address}; ${city}: the town used is the place found`);
}

// ---------------------------------------------------------------- test 2: the kept rows are what the first answer alone gave
for (const [address, city, country, , [first]] of KEPT) {
  const a = { address, city, country };
  await locate([a]);
  const { r, precision } = choosePlace(fixtures[first]);
  eq(a.location, { latitude: round6(r.lat), longitude: round6(r.lon), precision, found_as: r.display_name, country_code: (r.address?.country_code || "").toUpperCase() || null },
    `c230 kept ${address}; ${city}: the same place as choosePlace of the first answer`);
}

// ---------------------------------------------------------------- test 4: made answers (not recorded)
const house = (lat, lon, address = {}, more = {}) => ({ lat: String(lat), lon: String(lon), category: "place", type: "house", addresstype: "place", place_rank: 30, importance: 1e-5, name: "", address, ...more });
const cityAt = (name, lat, lon, box = [lat - 0.05, lat + 0.05, lon - 0.05, lon + 0.05], more = {}) => ({ lat: String(lat), lon: String(lon), category: "boundary", type: "administrative",
  addresstype: "city", place_rank: 16, importance: 0.5, name, display_name: `${name} (made)`, ...(box && { boundingbox: box.map(String) }), address: { city: name }, ...more });
const ELSEWHERE = house(10, 10, { city: "Elsewhere" }, { importance: 2e-5 }); // the heaviest match, far from every made town
// one row, its first answer and the town's: the row asks for the first answer, then (if it must) for the town
async function made(first, town, row = {}) {
  const a = { address: "1 Made Street", city: "Madeville", country: "US", ...row };
  let n = 0;
  const asked = await locate([a], () => (n++ ? town : first));
  return { a, asked, is: got(a) };
}
const town = [cityAt("Madeville", 50, 0)];

// a town that is only a region: the region's own code inside its box, or 30 km of its point
{
  const meiji = fixtures["Meiji-dori, Tokyo|jp"][0], tokyo = fixtures["Tokyo|jp"], row = { address: "Meiji-dori", city: "Tokyo", country: "Japan" };
  const nagoya = { ...meiji, lat: "35.1851045", lon: "136.8998438", address: { road: "Meiji-dori Avenue", city: "Nagoya", "ISO3166-2-lvl4": "JP-23", country: "Japan", country_code: "jp" } };
  eq((await made([nagoya], tokyo, row)).is, region("Tokyo, Japan"), "c230 region: a match in Nagoya, inside Tokyo's box but with another code, is not Tokyo");
  const urayasu = fixtures["Tokyo Disneyland, Tokyo|jp"][0];
  eq((await made([urayasu], tokyo, row)).is, [round6(urayasu.lat), round6(urayasu.lon), "address"], "c230 region: a match just over the border (JP-12, 11.5 km) is kept");
  const noCode = [{ lat: "10", lon: "10", category: "boundary", type: "administrative", addresstype: "state", place_rank: 8, importance: 0.5, name: "Madeville",
    display_name: "Madeville (made)", boundingbox: ["0", "20", "0", "20"], address: { state: "Madeville" } }];
  eq([(await made([house(10.9, 10)], noCode)).is, (await made([house(10.09, 10)], noCode)).is], [region("Madeville (made)"), [10.09, 10, "address"]],
    "c230 region with no ISO code: only the 30 km from its point applies, 100 km is out and 10 km is in");
}
// 30 km from the town's box, and from the point of a town with no box
{
  const box = [cityAt("Madeville", 50, 0, [49.9, 50.1, -0.1, 0.1])], noBox = [cityAt("Madeville", 50, 0, null)];
  eq([(await made([house(50.3689, 0)], box)).is, (await made([house(50.3707, 0)], box)).is], [[50.3689, 0, "address"], [50, 0, LOST]],
    "c230 box: 29.9 km outside it is kept, 30.1 km goes to the centre");
  eq([(await made([house(50.2689, 0)], noBox)).is, (await made([house(50.2707, 0)], noBox)).is], [[50.2689, 0, "address"], [50, 0, LOST]],
    "c230 no boundingbox: the box is the point");
}
// another match of the first answer that names the town and is near it
{
  eq((await made([ELSEWHERE, house(50.02, 0.01, { city: "Madeville" })], town)).is, [50.02, 0.01, "address"], "c230 step 9: a lighter match in the right town is used");
  eq((await made([ELSEWHERE, house(50, 0, { city: "Madetown" })], [cityAt("Madetown", 50, 0)])).is, [50, 0, "address"], "c230 step 9: the town's own name in the answers counts");
  const far = (lat, name) => house(lat, 0.5, { city: "Madeville", country: "Madeland" }, { name });
  eq((await made([ELSEWHERE, far(50.05, "South"), far(50.95, "North")], [cityAt("Madeville", 50.5, 0.5, [50, 51, 0, 1])])).is,
    '"1 Made Street, Madeville" matches more than one place (South, Madeland; North, Madeland). Add the state or region, or coordinates.',
    "c230 step 9: two such matches far apart give the first search's message");
}
// every place the first answer offered names the town and none is near it: not guessed (code review, round 0). Made to
// the shape of the review's searches for "Jefferson Avenue, Newport" (roads in Newport, New Hampshire and Newport,
// Tennessee, about equally heavy; the town alone is read as Newport, Rhode Island). The weights are the review's, the
// points are made.
{
  const road = (state, lat, lon, importance, city = "Newport") => ({ lat: String(lat), lon: String(lon), category: "highway", type: "residential", addresstype: "road",
    place_rank: 26, importance, name: "Jefferson Avenue", address: { city, state, country: "United States", country_code: "us" } });
  const rhodeIsland = [cityAt("Newport", 41.5, -71.3, undefined, { importance: 0.61169 })];
  const nh = road("New Hampshire", 43.4, -72.2, 0.0533852), tn = road("Tennessee", 36, -83.2, 0.05338397);
  const row = { address: "Jefferson Avenue", city: "Newport", country: "US" };
  const both = await made([nh, tn], rhodeIsland, row);
  eq([both.is, both.asked], ['"Jefferson Avenue, Newport" matches more than one place (Jefferson Avenue, New Hampshire, United States; Jefferson Avenue, Tennessee, United States). Add the state or region, or coordinates.',
    ["Jefferson Avenue, Newport|us", "Newport|us"]], "c230 two places named like the town: not located, as before");
  const one = await made([nh, road("Tennessee", 36, -83.2, 0.05338397, "Elsewhere")], rhodeIsland, row);
  eq(one.is, [41.5, -71.3, LOST], "c230 one of the places offered is in another town: the town's centre");
}
// the town is not found, or alone is no city, town or village
{
  const as = (addresstype, place_rank) => [{ ...town[0], addresstype, type: addresstype, category: "boundary", place_rank }];
  for (const [what, answer] of [["not found", []], ["a road", as("road", 26)]]) {
    const x = await made([ELSEWHERE], answer);
    eq([x.is, x.asked.length], [NOT_FOUND, 2], `c230 town ${what}: not located`);
  }
  const district = await made([ELSEWHERE], as("suburb", 19));   // a district of a town is used since c231
  eq([district.is, district.asked.length], [[50, 0, "district centre (address not found)"], 2], "c230 town a district: its centre (c231)");
}
// the search for the town fails: the message, and the next row with that town searches again
{
  const rows = [1, 2].map((n) => ({ address: `${n} Made Street`, city: "Madeville", country: "US" }));
  let searchedTown = 0;
  const asked = await locate(rows, (key) => (key.startsWith("Madeville|") ? (searchedTown++ ? town : "down") : [ELSEWHERE]));
  eq([rows.map(got), asked], [[NO_ANSWER, [50, 0, LOST]], ["1 Made Street, Madeville|us", "Madeville|us", "2 Made Street, Madeville|us", "Madeville|us"]],
    "c230 failed town search: didn't respond, and it is not kept");
}
// what names a town: one search means the match named it, two mean the town had to be searched
{
  const searches = async (city, matchCity) => (await made([house(50, 0, { city: matchCity })], [cityAt(city, 50, 0)], { city })).asked.length;
  eq([await searches("Noida", "Greater Noida"), await searches("Greater Noida", "Noida"), await searches("Kingston", "Kingston upon Thames"),
    await searches("Kingston upon Thames", "Kingston"), await searches("King", "Kingston"), await searches("Madeville, MA", "Madeville")], [1, 2, 1, 2, 2, 1],
    "c230 names: a longer form and a leading 'greater' count one way only; the part before a comma counts");
  const boston = await made(fixtures["200 Washington Street, Boston|us"], [], { address: "200 Washington Street", city: "Boston, MA" });
  eq([boston.is, boston.asked.length], [[42.346506, -71.148001, "address"], 1], "c230 names: \"Boston, MA\" as the town");
  const erie = await made([house(42.63, -78.74, { village: "Town of Boston" })], fixtures["Boston|us"], { city: "Boston" });
  eq(erie.is, [42.358834, -71.05783, LOST], "c230 names: \"Town of Boston\" is not Boston");
}
// nothing to check: a city, town or village among the answers, or the town searched alone
{
  const aville = cityAt("Aville", 10, 10, undefined, { address: { city: "Aville", country_code: "us" } });
  const one = await made([aville], town);
  eq([one.is, one.asked.length], [[10, 10, "city centre"], 1], "c230 a settlement is used as before");
  const two = await made([aville, house(50, 0, { city: "Elsewhere", country_code: "us" }, { importance: 0.5 })], town);
  eq([/^"1 Made Street, Madeville" matches more than one place/.test(two.is), two.asked.length], [true, 1], "c230 ambiguous with a settlement offered: as before");
  for (const row of [{ address: "", city: "Boston" }, { address: "Boston", city: "Boston" }]) {
    const a = { ...row, country: "US" };
    eq([await locate([a]), got(a)], [["Boston|us"], [42.358834, -71.05783, "city centre"]], "c230 the town alone: one search, the centre as before");
  }
}
// a row placed at the town's centre loses the numbers that were no point, as any row placed by its address does
{
  const a = { address: "2108", city: "Boston", country: "US", latitude: 121.0244, longitude: 14.5547 };
  await locate([a]);
  eq([got(a), "refused_point" in a], [[42.358834, -71.05783, LOST], false], "c230 step 10: refused_point is cleared");
}

// ---------------------------------------------------------------- test 5: requests
{
  const two = [1, 2].map((n) => ({ address: `${n} Made Street`, city: "Madeville", country: "US" }));
  eq(await locate(two, (key) => (key.startsWith("Madeville|") ? town : [ELSEWHERE])), ["1 Made Street, Madeville|us", "Madeville|us", "2 Made Street, Madeville|us"],
    "c230 requests: two rows with one town make three searches");

  const many = Array.from({ length: 26 }, (_, i) => ({ address: "1 Made Street", city: `Town ${i}`, country: "US" }));
  const asked = await locate(many, (key) => (key.startsWith("Town ") ? [cityAt(key.split("|")[0], 50, 0)] : [ELSEWHERE]));
  eq([asked.length, many.slice(0, 25).every((a) => a.location?.precision === LOST), many[25].problem],
    [50, true, "Not looked up: only the first 25 addresses are searched in one go. Add latitude and longitude for the rest."],
    "c230 requests: town searches do not use up the 25 addresses");

  const abroad = { address: "5 Made Road", city: "Madeville", country: "United States" };
  const searches = await locate([abroad], (key) => (key === "5 Made Road, Madeville|us" ? [] : key.startsWith("5 Made Road") ? [ELSEWHERE] : town));
  eq([searches, got(abroad)], [["5 Made Road, Madeville|us", "5 Made Road, Madeville, United States|", "Madeville|us"], [50, 0, LOST]],
    "c230 requests: found only outside the country, the town is searched in the country given (c231)");
}

// ---------------------------------------------------------------- test 6: a postal code alone
{
  const paris = fixtures["75008|"].slice(0, 1);
  for (const [row, key] of [[{ address: "75008", country: "France" }, "75008|fr"], [{ address: "75008 Paris" }, "75008 Paris|"]]) {
    const a = { ...row };
    const asked = await locate([a], { [key]: paris });
    eq([asked, got(a)], [[key], [48.872722, 2.312554, "street or district"]], `c230 postal: ${key} is not refused`);
  }
}

// ---------------------------------------------------------------- test 7: what the user reads
{
  const lost = { name: "Boston store", address: "2108", city: "Boston", country: "US" }, alone = { name: "Boston office", city: "Boston", country: "US" };
  await locate([lost, alone]);
  const note = centreNote([lost, alone].map((a) => ({ ...a, overall: {} })));
  ok(note.startsWith(`Located from a place name only, at the centre of the town or city: Boston store (${BOSTON}; its address was not found there); Boston office (${BOSTON}). `),
    `c230 text: the note says the address was not found, for that asset only: ${note.slice(0, 260)}`);

  const { env, res } = await sample();
  const P01 = res.full.assets[0], precision = "village centre (address not found)";
  const body = JSON.stringify({ format: "csv", assets: [{ ...P01, location: { ...P01.location, precision, found_as: "Madeville (made)" } }] });
  const reply = await (await handleApi("/api/export", new Request("https://x/api/export", { method: "POST", headers: { "Content-Type": "application/json" }, body }), env, "https://x")).json();
  const csv = await (await serveExport(reply.url.match(/\/export\/([^.]+)\./)[1], "csv", env)).text();
  eq([precision.length, csv.includes(precision)], [34, true], "c230 text: the longest precision comes back from /api/export uncut");
}
