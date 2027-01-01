// c327: a match on the street alone is labelled "street" ("square" for a town square), not "address". A house number at the
// start of the address that was not found is said, in the label and in one sentence. The answers are Nominatim's, recorded
// (test/fixtures/nominatim-c327.json, and those of c230, c231, c272 and c287). Answers built here are made, not recorded.
import { readFileSync } from "node:fs";
import { cleanAssets } from "../../src/input.js";
import { locateAll, centreNote, streetNote, NOMINATIM } from "../../src/geocode.js";
import { screenPortfolio, buildResult } from "../../src/screen.js";
import { reportText } from "../../src/text.js";
import { handleApi, serveExport } from "../../src/api.js";
import { ok, eq, sample } from "./check.mjs";

const fixture = (f) => JSON.parse(readFileSync(new URL(`../fixtures/${f}`, import.meta.url), "utf8"));
const recorded = { ...fixture("nominatim-c230.json"), ...fixture("nominatim-c231.json"), ...fixture("nominatim-c272.json"),
  ...fixture("nominatim-c287.json"), ...fixture("nominatim-c327.json") };   // the later wins

// Runs `run` with the search stubbed: "q|countrycodes"; a search that is neither recorded nor made gives an empty answer.
// Returns the searches made.
async function stubbed(run, made = {}) {
  const answers = { ...recorded, ...made }, asked = [], realFetch = globalThis.fetch, gap = NOMINATIM.gapMs;
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    const key = `${u.searchParams.get("q")}|${u.searchParams.get("countrycodes") || ""}`;
    asked.push(key);
    return new Response(JSON.stringify(answers[key] || []), { headers: { "content-type": "application/json" } });
  };
  NOMINATIM.gapMs = 0;
  try {
    await run();
  } finally {
    globalThis.fetch = realFetch;
    NOMINATIM.gapMs = gap;
  }
  return asked;
}
// a row as the server cleans it
const row = (address, city, country, state) => cleanAssets([{ name: "A", address, city, country, state }]).assets[0];

const NO_HOUSE = " (house number not found)";
const NOT_IN_STATE = " (state or region not matched)";
const ABROAD = " (another country)";
const STREET = "street" + NO_HOUSE;

// ---------------------------------------------------------------- tests 1 and 2: the spec's rows
// The points and the searches are what main gave for the same answers before this change (the spec's Step 0); only the
// labels differ. The last four are rows of main's own tests that expected "address" for a house number placed on a street.
const ROWS = [
  ["9999 Cowley Road", "Oxford", "UK", "", [51.746931, -1.234193, STREET], ["9999 Cowley Road, Oxford|gb"]],
  ["10 Cowley Road", "Oxford", "UK", "", [51.749481, -1.243182, "address"], ["10 Cowley Road, Oxford|gb"]],
  ["Cowley Road", "Oxford", "UK", "", [51.746931, -1.234193, "street"], ["Cowley Road, Oxford|gb"]],
  ["Ashmolean Museum", "Oxford", "UK", "", [51.755496, -1.260257, "address"], ["Ashmolean Museum, Oxford|gb"]],
  ["Slough Trading Estate", "", "UK", "", [51.522624, -0.627453, "street or district"], ["Slough Trading Estate|gb"]],
  ["999 Trafalgar Square", "London", "UK", "", [51.50845, -0.12845, "square" + NO_HOUSE], ["999 Trafalgar Square, London|gb", "London|gb"]],
  ["8 Mile Road", "Detroit", "US", "", [42.445556, -83.166384, "street"], ["8 Mile Road, Detroit|us"]],
  ["1010 Wien, Kärntner Straße", "", "Austria", "", [48.206005, 16.371388, "street"], ["1010 Wien, Kärntner Straße|at"]],
  ["Kantstraße 9999", "Berlin", "DE", "", [52.50596, 13.320941, "street"], ["Kantstraße 9999, Berlin|de"]],   // known limit: the number comes last
  ["205 Elgin Avenue", "", "Cayman Islands", "", [19.292139, -81.376903, STREET], ["205 Elgin Avenue|ky"]],
  ["8 Pasea Estate Road", "", "British Virgin Islands", "", [18.430173, -64.612177, STREET], ["8 Pasea Estate Road|vg"]],
  ["1 Matheson Street", "Causeway Bay", "Hong Kong", "", [22.278519, 114.182837, STREET], ["1 Matheson Street, Causeway Bay, Hong Kong|", "Causeway Bay, Hong Kong|"]],
  ["100 Main Street", "Portland", "US", "OR", [45.481299, -122.568612, STREET], ["100 Main Street, Portland|us", "Portland|us", "Portland, OR|us", "100 Main Street, Portland, OR|us"]],
];
for (const [address, city, country, state, want, searches] of ROWS) {
  const a = row(address, city, country, state);
  const asked = await stubbed(() => locateAll([a]));
  const l = a.location;
  eq([l ? [l.latitude, l.longitude, l.precision] : a.problem, asked], [want, searches], `c327 row ${address}; ${city}; ${country}`);
}

// ---------------------------------------------------------------- made answers
const GB = { country: "United Kingdom", country_code: "gb" };
const street = (lat = 10, lon = 10, more = {}) => ({ lat: String(lat), lon: String(lon), category: "highway", type: "residential", addresstype: "road", place_rank: 26,
  importance: 0.05, name: "Made Road", display_name: "Made Road, Madeland (made)", address: { road: "Made Road", ...GB }, ...more });
const house = (road, number, lat, lon = 10) => ({ lat: String(lat), lon: String(lon), category: "building", type: "house", addresstype: "building", place_rank: 30, importance: 1e-5,
  name: "", display_name: `${number}, ${road} (made)`, address: { house_number: number, road, ...GB } });
// the label of a row that has an address and nothing else, on the made answer `matches`
const label = async (address, matches = [street()]) => {
  const a = row(address, "", "");
  await stubbed(() => locateAll([a]), { [`${address}|`]: matches });
  return a.location?.precision ?? a.problem;
};
const coded = (postcode) => [street(10, 10, { address: { road: "Made Road", postcode, ...GB } })];

// ---------------------------------------------------------------- test 3: what counts as a house number
for (const address of ["12A Made Road", "221B Made Road", "11-15 Made Road", "11–15 Made Road", "12/14 Made Road", "12, Made Road"]) {
  eq(await label(address), STREET, `c327 number: "${address}" is marked`);
}
for (const address of ["5th Avenue", "31st Street", "E14 Made Road", "Unit 4, Made Road", "Made Road"]) {
  eq(await label(address), "street", `c327 number: "${address}" is not marked`);
}
// the postal code: not a house number where the code is the number or begins with it, and one that only holds it further on
// does not hide the mark (spec review)
eq(await label("1010 Madeville, Made Road", coded("1010")), "street", "c327 postal code: the number is the code");
eq(await label("111 22 Madeville, Made Road", coded("111 22")), "street", "c327 postal code: the code begins with the number");
eq(await label("22 Made Road", coded("111 22")), STREET, "c327 postal code: the number is only the end of the code");
eq(await label("100 Made Road", coded("01310-100")), STREET, "c327 postal code: the number is only the suffix of the code");
eq(await label("12 Made Road", coded("1200")), STREET, "c327 postal code: the code begins with the same digits, not the number");
// a code typed without the space that the service writes in it (code review): the row as typed, on a made answer
{
  const a = row("11122 Stockholm, Vasagatan", "", "Sweden");
  const made = street(10, 10, { name: "Vasagatan", display_name: "Vasagatan, Stockholm (made)", address: { road: "Vasagatan", postcode: "111 22", country: "Sweden", country_code: "se" } });
  await stubbed(() => locateAll([a]), { "11122 Stockholm, Vasagatan|se": [made] });
  eq(a.location?.precision ?? a.problem, "street", "c327 postal code: the code typed without its space");
}
// the name of the match
eq(await label("12 Road", [street(10, 10, { name: "Road 12", address: { road: "Road 12", ...GB } })]), "street", "c327 name: the number is a word of the street's name");

// ---------------------------------------------------------------- test 4: the house the answer holds
const north = (kilometres) => 10 + kilometres / 111.195;
eq(await label("12 Made Road", [street(), house("Made Road", "12", north(1))]), "street", "c327 held: the house 1 km away on a road of that name");
eq(await label("12A Made Road", [street(), house("Made Road", "12a", north(29))]), "street", "c327 held: the same 29 km away, its letter in the other case");
eq(await label("12 Made Road", [street(), house("Other Road", "12", north(1))]), STREET, "c327 held: the house is on another road");
eq(await label("12 Made Road", [street(), house("Made Road", "14", north(1))]), STREET, "c327 held: another number on the road");
eq(await label("12 Made Road", [street(), house("Made Road", "12", north(31))]), STREET, "c327 held: the house 31 km away");
// a house on a square: the service gives it `square` and no `road` (code review)
{
  const square = street(10, 10, { category: "place", type: "square", addresstype: "square", name: "Made Square", address: { square: "Made Square", ...GB } });
  const onIt = { ...house("Made Square", "12", north(0.1)), address: { house_number: "12", square: "Made Square", ...GB } };
  eq(await label("12 Made Square", [square, onIt]), "square", "c327 held: the house filed on a square, with no road");
}

// ---------------------------------------------------------------- test 5: the ranks
for (const [rank, want] of [[25, "street or district"], [26, "street"], [27, "street"], [28, "address"], [30, "address"]]) {
  eq(await label("Made Road", [street(10, 10, { place_rank: rank })]), want, `c327 rank ${rank}`);
}
eq(await label("Made Square", [street(10, 10, { category: "place", type: "square", addresstype: "square" })]), "square", "c327 rank 26: a town square");
eq(await label("12 Made Road", [street(10, 10, { place_rank: 28 })]), "address", "c327 rank 28 with a number: no mark");

// ---------------------------------------------------------------- test 6: all three marks, and the downloads
{
  const address = "1 Made Street, Madeville", second = `${address}, Luxembourg|`;
  const a = row(address, "", "Luxembourg", "Nowhere");
  const abroad = street(10, 10, { name: "Made Street", address: { road: "Made Street", village: "Madeville", country: "Belgium", country_code: "be" } });
  await stubbed(() => locateAll([a]), { [second]: [abroad] });
  const long = STREET + NOT_IN_STATE + ABROAD;
  eq([a.location?.precision, long.length], [long, 79], "c327 marks: the house number, the state and the country, in that order");

  const { env, A } = await sample();
  const post = async (asset) => {
    const body = JSON.stringify({ format: "csv", assets: [asset] });
    const reply = await (await handleApi("/api/export", new Request("https://x/api/export", { method: "POST", headers: { "Content-Type": "application/json" }, body }), env, "https://x")).json();
    return (await serveExport(reply.url.match(/\/export\/([^.]+)\./)[1], "csv", env)).text();
  };
  const located = { ...A.P01, location: { ...A.P01.location, precision: long, found_as: "Madeville" } };
  const refused = { name: "North Sea", value: 1000000, refused_point: { latitude: 56, longitude: 3, precision: long }, problem: "at sea" };
  eq([(await post(located)).includes(long), (await post(refused)).includes(`${long} (refused)`)], [true, true], "c327 export: 79 characters are not cut, located or refused");
}

// ---------------------------------------------------------------- test 7: the sentence
const asset = (name, precision, found_as = "Madeville") => ({ name, overall: {}, location: { precision, found_as } });
const sentence = (list, on = "street") => `Located on the ${on} only, as the house number given was not found: ${list}. Each score is for one point on the ${on} found, which can be some way from the building; flooding in particular can differ along a street, so give coordinates for each site.`;
{
  const found = "Cowley Road, East Oxford, Oxford, Oxfordshire, England, OX4 1XA, United Kingdom";
  eq(streetNote([asset("Oxford shop", STREET, found)]), sentence(`Oxford shop (${found})`), "c327 note: one asset");
  const nine = Array.from({ length: 9 }, (_, i) => asset(`S${i + 1}`, STREET));
  eq(streetNote(nine), sentence(`${nine.slice(0, 8).map((a) => `${a.name} (Madeville)`).join("; ")}; and 1 more`), "c327 note: nine assets, eight named");
  eq(streetNote([asset("A", STREET), asset("B", "square" + NO_HOUSE)]), sentence("A (Madeville); B (Madeville)", "street or square"), "c327 note: a square among them");
  eq(streetNote([asset("A", STREET + NOT_IN_STATE + ABROAD), asset("B", STREET + ABROAD)]),
    sentence("A (Madeville; the state or region given was not matched; it is not in the country given); B (Madeville; it is not in the country given)"), "c327 note: the other marks");
  eq(streetNote([asset("A", "street"), asset("B", "address"), asset("C", "street or district"), asset("D", "square"), { ...asset("E", STREET), overall: null }, { name: "F", problem: "x" }]), "",
    "c327 note: none for an unmarked street or square, an address, or an asset with no score");
  eq(centreNote([asset("A", STREET)]), "", "c327 note: a marked street is no centre");
}

// ---------------------------------------------------------------- tests 7 and 8: a screening
{
  const { env } = await sample();
  const point = [51.5049, -0.0195];   // the sample portfolio's first asset, whose tiles the tests always have
  const town = { lat: String(point[0]), lon: String(point[1]), category: "boundary", type: "administrative", addresstype: "city", place_rank: 16, importance: 0.5, name: "Madeville",
    display_name: "Madeville (made)", address: { city: "Madeville", ...GB } };
  const screen = async (rows, made) => {
    let run;
    await stubbed(async () => { run = await screenPortfolio(rows, env, {}); }, made);
    return buildResult(run, "2027-01-01");
  };
  const shop = { name: "Made shop", address: "12 Made Road", value: 1000000, revenue: 500000 };
  const both = await screen([shop, { name: "Made town", city: "Madeville" }], { "12 Made Road|": [street(...point)], "Madeville|": [town] });
  const want = sentence("Made shop (Made Road, Madeland (made))");
  eq([both.full.assets.map((a) => a.location.precision), both.compact.assets.map((a) => a.precision)], [[STREET, "city centre"], [STREET, "city centre"]], "c327 result: the label, full and short");
  for (const [what, text] of [["the tool's text", both.text], ["the text report", reportText(both.full)]]) {
    const centre = text.indexOf("Located from a place name only");
    eq([text.split(want).length - 1, centre > -1 && text.indexOf(want) > centre], [1, true], `c327 ${what}: the sentence once, after the one for town centres`);
  }

  // the same point as a match of rank 30, which is labelled "address" as a street was before, and as a street
  const numbers = (r) => { const a = r.full.assets[0]; return JSON.stringify([a.overall, a.scores, a.risk]); };
  const before = await screen([shop], { "12 Made Road|": [street(...point, { place_rank: 30 })] });
  const after = await screen([shop], { "12 Made Road|": [street(...point)] });
  eq([before.full.assets[0].location.precision, after.full.assets[0].location.precision], ["address", STREET], "c327 score: the two labels");
  ok(!!after.full.assets[0].scores && !!after.full.assets[0].risk && numbers(before) === numbers(after), "c327 score: the scores and the risk do not change with the label");
  ok(!before.text.includes("Located on the street") && !reportText(before.full).includes("Located on the street"), "c327 text: no sentence for an address");
}
