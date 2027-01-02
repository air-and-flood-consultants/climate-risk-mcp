// c338: the address search asks for 40 matches, not ten, so that more of a long road's pieces are in the answer. The answers
// are Nominatim's, recorded (test/fixtures/nominatim-c338.json, and those of c230 and c272). Answers built here are made.
import { readFileSync } from "node:fs";
import { cleanAssets } from "../../src/input.js";
import { locateAll, NOMINATIM } from "../../src/geocode.js";
import { eq } from "./check.mjs";

const fixture = (f) => JSON.parse(readFileSync(new URL(`../fixtures/${f}`, import.meta.url), "utf8"));
const fx = fixture("nominatim-c338.json");
const earlier = { ...fixture("nominatim-c230.json"), ...fixture("nominatim-c272.json") };   // the later wins

// Each row of a recorded answer made a match, by the rule in the fixture's note
function matches(key, set = fx.answers[key]) {
  if (set._same_as) return matches(set._same_as);
  return set.rows.map((row, i) => {
    const m = { address: {} };
    const put = (k, v) => { if (k.startsWith("address.")) m.address[k.slice(8)] = v; else m[k] = v; };
    for (const [k, v] of Object.entries(set._all || {})) put(k, v);
    set._columns.forEach((column, j) => {
      const v = row[j];
      if (v == null) return;
      if (column === "address" || column === "town fields of the address") Object.assign(m.address, v);
      else if (column === "place") m.address[v === "Charlotte" ? "city" : "village"] = v;
      else if (column === "state, from the display name") m.address.state = v;
      else put(column, v);
    });
    if (/Cowley Road|8 Mile Road/.test(key) && m.type) m.addresstype = m.type;
    if (key === "Newport|us" || key === "Chelsea|us") {
      const boundary = m.place_rank <= 16;
      Object.assign(m, { category: boundary ? "boundary" : "place", type: boundary ? "administrative" : m.addresstype });
    }
    if (key === "2108, Boston|us") Object.assign(m, i === 1 ? { category: "building", type: "yes", addresstype: "building" } : { category: "place", type: "house", addresstype: "place" });
    if (key === "999 Trafalgar Square, London|gb") m.address[i ? "road" : "square"] = "Trafalgar Square";
    if (key === "Portland|us" && i === 0) m.display_name = earlier["Portland, OR|us"][0].display_name;
    return m;
  });
}

// Locates one row with the search stubbed: "q|countrycodes"; a search that is not in `answers` gives an empty answer.
// `got` is the point and the label, or the message; `urls` are the searches made.
async function locate([address, city, country, state], answers) {
  const a = cleanAssets([{ name: "A", address, city, country, state }]).assets[0];
  const urls = [], realFetch = globalThis.fetch, gap = NOMINATIM.gapMs;
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    urls.push(u);
    const key = `${u.searchParams.get("q")}|${u.searchParams.get("countrycodes") || ""}`;
    return new Response(JSON.stringify(answers[key] || []), { headers: { "content-type": "application/json" } });
  };
  NOMINATIM.gapMs = 0;
  try {
    await locateAll([a]);
  } finally {
    globalThis.fetch = realFetch;
    NOMINATIM.gapMs = gap;
  }
  const l = a.location;
  return { got: l ? [l.latitude, l.longitude, l.precision] : a.problem, urls };
}

const STREET = "street (house number not found)";
const NOT_FOUND = "city centre (address not found)";

// ---------------------------------------------------------------- test 1: 40 asked for, no dedupe, each search once
for (const [row, searches] of [
  [["9999 Cowley Road", "Oxford", "UK"], ["9999 Cowley Road, Oxford|gb"]],
  [["", "Portland", "US"], ["Portland|us"]],
  [["100 Main Street", "Portland", "US", "OR"], ["100 Main Street, Portland|us", "Portland|us", "Portland, OR|us", "100 Main Street, Portland, OR|us"]],
]) {
  const { urls } = await locate(row, { ...earlier, "9999 Cowley Road, Oxford|gb": matches("9999 Cowley Road, Oxford|gb"), "Portland|us": matches("Portland|us") });
  eq(urls.map((u) => `${u.searchParams.get("q")}|${u.searchParams.get("countrycodes")}`), searches, `c338 searches, each once: ${row.join("; ")}`);
  eq(urls.map((u) => [u.searchParams.get("limit"), u.searchParams.has("dedupe"), [...u.searchParams.keys()].join()]),
    searches.map(() => ["40", false, "format,addressdetails,limit,accept-language,countrycodes,q"]), `c338 request: ${row.join("; ")}`);
}

// ---------------------------------------------------------------- test 2: the rows with more than ten matches
// On the whole answer and on its first ten (made, cut from the 40) nothing differs. Their other searches are the earlier
// fixtures'.
const ROWS = [
  [["9999 Cowley Road", "Oxford", "UK"], "9999 Cowley Road, Oxford|gb", [51.746931, -1.234193, STREET]],
  [["Cowley Road", "Oxford", "UK"], "Cowley Road, Oxford|gb", [51.746931, -1.234193, "street"]],
  [["9999 Cowley Road, Oxford, OX4 4LD", "", "UK"], "9999 Cowley Road, Oxford, OX4 4LD|gb", [51.723878, -1.220798, STREET]],
  [["9999 Cowley Road, Oxford, OX4 1UT", "", "UK"], "9999 Cowley Road, Oxford, OX4 1UT|gb", [51.746931, -1.234193, STREET]],
  [["999 Trafalgar Square", "London", "UK"], "999 Trafalgar Square, London|gb", [51.50845, -0.12845, "square (house number not found)"]],
  [["8 Mile Road", "Detroit", "US"], "8 Mile Road, Detroit|us", [42.445556, -83.166384, "street"]],
  [["", "Portland", "US"], "Portland|us",
    '"Portland" matches more than one place (Portland, Oregon, United States; Portland, Maine, United States). Add the state or region, or coordinates.'],
  [["", "Cambridge", ""], "Cambridge|",
    '"Cambridge" matches places in more than one country (Cambridge, England, United Kingdom; Cambridge, Massachusetts, United States). Add the country, or coordinates.'],
  [["", "Chelsea", "US"], "Chelsea|us",
    '"Chelsea" matches more than one place (Chelsea District, New York, United States; Chelsea, Massachusetts, United States). Add the state or region, or coordinates.'],
  [["", "Newport", "US"], "Newport|us", [41.489983, -71.313771, "city centre"]],
  [["2108", "Boston", "US"], "2108, Boston|us", [42.358834, -71.05783, NOT_FOUND]],
  [["2903", "Providence", "US"], "2903, Providence|us", [41.823989, -71.412834, NOT_FOUND]],
  [["100 Main Street", "Portland", "US", "OR"], "Portland|us", [45.481299, -122.568612, STREET]],
];
for (const [row, key, want] of ROWS) {
  const all = matches(key);
  eq((await locate(row, { ...earlier, [key]: all })).got, want, `c338 row, whole answer: ${row.join("; ")}`);
  eq((await locate(row, { ...earlier, [key]: all.slice(0, 10) })).got, want, `c338 row, first ten: ${row.join("; ")}`);
}

// ---------------------------------------------------------------- test 3: Kantstraße, A KNOWN LIMIT, NOT THE AIM
// The map holds this street as more than about 50 pieces, so the service does not always give the same ones, at 40 as at
// ten. Each recorded set gives its own point. None of these points is to be taken as the fixed one.
const kant = (set) => matches("Kantstraße", { _all: fx.kantstrasse._all, _columns: fx.kantstrasse._columns, rows: fx.kantstrasse[set] });
for (const [sets, lat, lon] of [
  [["A", "C"], 52.505401, 13.328765],   // at 40
  [["B"], 52.505948, 13.318813],        // at 40
  [["D", "1", "2"], 52.50596, 13.320941],   // D at 40; 1 and 2 at ten
  [["3"], 52.505294, 13.330765],        // at ten
]) {
  for (const set of sets) {
    const { got } = await locate(["Kantstraße 9999", "Berlin", "DE"], { "Kantstraße 9999, Berlin|de": kant(set) });
    eq(got, [lat, lon, "street"], `c338 known limit: Kantstraße, set ${set}`);
  }
}

// ---------------------------------------------------------------- test 4: 8 Mile Road's second set at 40
{
  const key = "8 Mile Road, Detroit|us", second = matches(key);
  Object.assign(second[4].address, { postcode: fx.detroit_second.fifth["address.postcode"] });
  second[5] = matches(key, { ...fx.answers[key], rows: [fx.detroit_second.sixth] })[0];
  eq([second.length, second[5].lat, second[5].lon], [11, "42.4461266", "-83.1406548"], "c338 Detroit: the second set differs in its sixth match");
  eq((await locate(["8 Mile Road", "Detroit", "US"], { [key]: second })).got, [42.445556, -83.166384, "street"], "c338 Detroit: the second set, the same point");
}

// ---------------------------------------------------------------- test 5: what an eleventh match can do (made answers)
// These are main's rules, not new ones: a longer list only gives them more to act on.
const GB = { country: "United Kingdom", country_code: "gb" };
const made = (lat, lon, more) => ({ lat: String(lat), lon: String(lon), place_rank: 16, importance: 0.5, name: "Madeville",
  display_name: "Madeville (made)", address: { city: "Madeville", ...GB }, ...more });
const boundary = made(10, 10, { category: "boundary", type: "administrative", addresstype: "city" });
const ten = [boundary, ...Array.from({ length: 9 }, (_, i) => made(10, 10 + (i + 1) / 10000,
  { category: "highway", type: "residential", addresstype: "road", place_rank: 26, importance: 0.05, name: `Made Road ${i + 1}` }))];
const north = (kilometres) => 10 + kilometres / 111.195;
const townOf = async (answer) => (await locate(["", "Madeville", ""], { "Madeville|": answer })).got;
eq([ten.length, await townOf(ten)], [10, [10, 10, "city centre"]], "c338 made: ten matches place the town at its boundary's point");
{
  const other = made(48, 2, { category: "boundary", type: "administrative", addresstype: "city", address: { city: "Madeville", country: "France", country_code: "fr" } });
  eq(await townOf([...ten, other]), '"Madeville" matches places in more than one country (Madeville, United Kingdom; Madeville, France). Add the country, or coordinates.',
    "c338 made, main's rule: an eleventh match, a town of equal weight in another country, makes the name a question");
}
eq(await townOf([...ten, made(north(2), 10, { category: "place", type: "city", addresstype: "city" })]), [10.017986, 10, "city centre"],
  "c338 made, main's rule: an eleventh match, the centre node 2 km from the boundary, is taken");
// A KNOWN LIMIT, NOT THE AIM: main takes the first settlement held as a place node among all the matches counted as one
// place (within 30 km), so a hamlet of the same name 25 km away becomes the point, under "village centre".
eq(await townOf([...ten, made(north(25), 10, { category: "place", type: "hamlet", addresstype: "hamlet", place_rank: 20, importance: 0.1, address: { hamlet: "Madeville", ...GB } })]),
  [10.22483, 10, "village centre"], "c338 made, main's rule and a known limit: an eleventh match, a hamlet node of the same name 25 km away, is taken");
