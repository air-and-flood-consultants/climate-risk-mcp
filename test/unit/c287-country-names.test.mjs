// c287: the address search is limited to a country for more names than countryCode knows, and a place found only in another
// country than the one given is used, marked, only where something else in the row speaks for it; otherwise the row is not
// located and the message names what was found. The answers are Nominatim's, recorded (test/fixtures/nominatim-c287.json,
// whose note says what it leaves out, and those of c230, c231, c272 and c284). Answers built here are made, not recorded.
import { readFileSync } from "node:fs";
import { cleanAssets, mapHeaders } from "../../src/input.js";
import { locateAll, centreNote, countryCode, searchCode, HELD, NOMINATIM } from "../../src/geocode.js";
import { GRIDS } from "../../src/grids.js";
import { screenPortfolio, buildResult } from "../../src/screen.js";
import { handleApi, serveExport } from "../../src/api.js";
import { ok, eq, sample } from "./check.mjs";

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const fixture = (f) => JSON.parse(read(`test/fixtures/${f}`));
const recorded = { ...fixture("nominatim-c230.json"), ...fixture("nominatim-c231.json"), ...fixture("nominatim-c272.json"),
  ...fixture("nominatim-c284.json"), ...fixture("nominatim-c287.json") };   // the later wins

// a row as the server cleans it
const row = (address, city, country, state) => cleanAssets([{ name: "A", address, city, country, state }]).assets[0];
// a row whose code is in a postal code column, its headers read as the upload box reads them
const column = (code, city, country) => {
  const cells = ["A", city, country, code];
  const map = mapHeaders(["Name", "City", "Country", "Postcode"], [cells]);
  return cleanAssets([Object.fromEntries(Object.entries(map).map(([field, i]) => [field, cells[i]]))]).assets[0];
};

// locateAll with the search stubbed: "q|countrycodes"; a search that is neither recorded nor made gives an empty answer
const most = { state: 0, none: 0 };   // the most searches any one row asked for, with a state and without
async function locate(asset, made) {
  const answers = { ...recorded, ...made }, asked = [], realFetch = globalThis.fetch, gap = NOMINATIM.gapMs;
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    const key = `${u.searchParams.get("q")}|${u.searchParams.get("countrycodes") || ""}`;
    asked.push(key);
    return new Response(JSON.stringify(answers[key] || []), { headers: { "content-type": "application/json" } });
  };
  NOMINATIM.gapMs = 0;
  try {
    await locateAll([asset]);
  } finally {
    globalThis.fetch = realFetch;
    NOMINATIM.gapMs = gap;
  }
  const k = asset.state ? "state" : "none";
  most[k] = Math.max(most[k], asked.length);
  return asked;
}
// `want` is a problem text, or [latitude, longitude, precision]; `searches` is every search, in order
const check = async (what, asset, want, searches, made) => {
  const asked = await locate(asset, made);
  const l = asset.location;
  eq([l ? [l.latitude, l.longitude, l.precision] : asset.problem, asked], [want, searches], `c287 ${what}`);
  return asset;
};

const NOT_FOUND = "Address not found. Check it, or add latitude and longitude.";
const elsewhere = (country, labels, add = "the town or coordinates") => `Not found in the country given (${country}), only in another country (${labels}). Check the address and the country, or add ${add}.`;
const AWAY = " (another country)";
const MARK = " (state or region not matched)";
const GONE = " (address not found)";
const STREET = "street or district";

// ---------------------------------------------------------------- test 1: the names
{
  const table = GRIDS.clim.countries.filter(([code, name]) => HELD.has(code.toLowerCase()) && !name.includes(".") && name !== "Congo");
  eq(table.filter(([code, name]) => searchCode(name) !== code.toLowerCase()), [], "c287 names: every name of the table that is kept gives its own code");
  eq(table.length, 194, "c287 names: how many the table gives");
  const source = read("src/geocode.js");
  const more = new Function(`return ${source.match(/^const MORE = (\{[^]*?\n\});$/m)[1]}`)();
  const pairs = Object.entries(more).flatMap(([code, names]) => names.map((name) => [code, name]));
  eq([pairs.length, new Set(pairs.map(([, name]) => name)).size, Object.keys(more).length], [60, 60, 49], "c287 names: 60 spellings for 49 codes");
  eq(pairs.filter(([code, name]) => searchCode(name) !== code || !HELD.has(code)), [], "c287 names: every spelling gives the code beside it, one the service holds");
  for (const [name, code] of [["The Gambia", "gm"], ["St. Lucia", "lc"], ["Trinidad & Tobago", "tt"], ["The Netherlands", "nl"], ["TÜRKIYE", "tr"], ["Cote d'Ivoire", "ci"], ["Côte d’Ivoire", "ci"]]) {
    await check(`names: ${name}`, row("1 Made Street", "", name), NOT_FOUND, [`1 Made Street|${code}`, `1 Made Street, ${name}|`]);
  }
  for (const name of ["Congo", "Hong Kong", "Puerto Rico", "Virgin Islands", "Latvija"]) {
    await check(`names: ${name} stays a word`, row("1 Made Street", "", name), NOT_FOUND, [`1 Made Street, ${name}|`]);
  }
  await check("names: an empty cell", row("1 Made Street", "", ""), NOT_FOUND, ["1 Made Street|"]);
}

// ---------------------------------------------------------------- test 2: countryCode is unchanged, and with it a row with coordinates
{
  eq(["Latvia", "Georgia", "Andorra", "Luxembourg"].map(countryCode), [null, null, null, null], "c287: countryCode reads no new name");
  const { env } = await sample();
  const at = (country) => ({ name: "A", latitude: "51.5049", longitude: "-0.0195", country });
  const run = await screenPortfolio([at(""), at("Latvia"), at("Georgia"), at("Andorra")], env, {});
  const [plain, ...named] = buildResult(run, "2026-12-29").full.assets;
  eq(named.map((a) => [a.country, a.country_code]), [["Latvia", plain.country_code], ["Georgia", plain.country_code], ["Andorra", plain.country_code]], "c287: with coordinates, the country typed and the code of the point");
  ok(plain.country_code === "GB" && named.every((a) => JSON.stringify(a.scores) === JSON.stringify(plain.scores)), "c287: with coordinates, the same scores");
}

// ---------------------------------------------------------------- test 3: the addresses and codes, no town
const both = (q, cc, country) => [`${q}|${cc}`, `${q}, ${country}|`];
const MOLITOR = elsewhere("Luxembourg", "Rue de l'Institut Molitor, Luxembourg, Belgium");
const L2983 = elsewhere("Luxembourg", "Le Luxembourg, Auvergne-Rhône-Alpes, France");
for (const [address, country, want, searches] of [
  ["Bonaventura Armengol 10", "Andorra", [42.507968, 1.528826, "address"], both("Bonaventura Armengol 10", "ad", "Andorra")],
  ["Cosley Drive", "Anguilla", NOT_FOUND, both("Cosley Drive", "ai", "Anguilla")],
  // a street name with no digit, found in the country given, also makes the second search (a name alone, below); its answer
  // holds no town or district, so the first one stays
  ["Spry Street", "Barbados", [13.098208, -59.613207, "address"], both("Spry Street", "bb", "Barbados")],
  ["205 Elgin Avenue", "Cayman Islands", [19.292139, -81.376903, "address"], ["205 Elgin Avenue|ky"]],                       // worked example 7
  ["Pointe Seraphine", "Saint Lucia", [14.014701, -60.995104, STREET], ["Pointe Seraphine|lc"]],
  ["K. Valdemāra iela 2A", "Latvia", NOT_FOUND, both("K. Valdemāra iela 2A", "lv", "Latvia")],
  ["1 Grigore Vieru Avenue", "Moldova", NOT_FOUND, both("1 Grigore Vieru Avenue", "md", "Moldova")],
  ["Upper Bay Street", "Saint Vincent and the Grenadines", [13.153827, -61.225194, "address"], both("Upper Bay Street", "vc", "Saint Vincent and the Grenadines")],
  ["8 Pasea Estate Road", "British Virgin Islands", [18.430173, -64.612177, "address"], ["8 Pasea Estate Road|vg"]],       // worked example 5
  ["1 Zviad Gamsakhurdia Embankment", "Georgia", [41.69909, 44.806622, "address"], ["1 Zviad Gamsakhurdia Embankment|ge"]],
  ["60 King Hussein Street", "Jordan", [32.04817, 35.838199, "address"], ["60 King Hussein Street|jo"]],
  ["Avenue Charles de Gaulle", "Chad", [12.107559, 15.072648, "address"], both("Avenue Charles de Gaulle", "td", "Chad")],
  ["11-15 Seaton Place", "Jersey", [49.185837, -2.111736, "address"], ["11-15 Seaton Place|je"]],
  ["Masraf Lubnan Street", "Lebanon", NOT_FOUND, both("Masraf Lubnan Street", "lb", "Lebanon")],
  ["Kennedy Avenue", "Dominica", [15.298843, -61.387955, "address"], both("Kennedy Avenue", "dm", "Dominica")],
  ["12 Boulevard du Commerce", "Guinea", NOT_FOUND, both("12 Boulevard du Commerce", "gn", "Guinea")],
  ["Rue de l'Uranium", "Niger", NOT_FOUND, both("Rue de l'Uranium", "ne", "Niger")],
  ["2 boulevard Royal", "Luxembourg", [49.614753, 6.129486, "address"], ["2 boulevard Royal|lu"]],
  ["Donegall Square West", "Ireland", [54.596728, -5.931393, "address" + AWAY], both("Donegall Square West", "ie", "Ireland")],   // worked example 2
  ["Rue de l'Institut Molitor", "Luxembourg", MOLITOR, both("Rue de l'Institut Molitor", "lu", "Luxembourg")],               // worked example 3
  ["L-2983", "Luxembourg", L2983, both("L-2983", "lu", "Luxembourg")],                                                        // worked example 1
  ["L-6940", "Luxembourg", L2983, both("L-6940", "lu", "Luxembourg")],
  ["2028 1212", "Lebanon", elsewhere("Lebanon", "Lebanon, Pennsylvania, United States; Lebanon, New Hampshire, United States; Lebanon, Tennessee, United States"), both("2028 1212", "lb", "Lebanon")],
  ["500", "Andorra", [42.496765, 1.507335, STREET], ["500|ad"]],                                                              // worked example 4
  ["1010", "Latvia", [56.958317, 24.112186, STREET], ["1010|lv"]],
  ["2640", "Anguilla", [18.225733, -63.049526, STREET], ["2640|ai"]],                                                        // worked example 6
  ["2001", "Moldova", [47.016033, 28.845306, STREET], ["2001|md"]],
  ["04 101", "Saint Lucia", [14.010326, -60.992849, STREET], ["04 101|lc"]],
  ["11000", "Barbados", [13.089252, -59.609043, STREET], ["11000|bb"]],
  ["1-1201", "Cayman Islands", [19.334087, -81.37954, STREET], ["1-1201|ky"]],
  ["0100", "Saint Vincent and the Grenadines", [13.152862, -61.22409, STREET], ["0100|vc"]],
  ["1110", "British Virgin Islands", [18.431729, -64.601575, STREET], ["1110|vg"]],
  ["0114", "Georgia", [41.657084, 44.869934, STREET], ["0114|ge"]],
  ["11118", "Jordan", [31.936883, 35.917618, STREET], ["11118|jo"]],
  ["JE4 8TP", "Jersey", [49.184614, -2.110816, STREET], ["JE4 8TP|je"]],
  ["8001", "Niger", [13.516632, 2.099837, STREET], ["8001|ne"]],
]) await check(`${address}, ${country}`, row(address, "", country), want, searches);
await check("500, Andorra in a postal code column", column("500", "", "Andorra"), [42.496765, 1.507335, STREET], ["500|ad"]);
await check("1010, Latvia in a postal code column", column("1010", "", "Latvia"), [56.958317, 24.112186, STREET], ["1010|lv"]);

// ---------------------------------------------------------------- made answers
const house = (cc, country, more = {}, lat = 10, lon = 10) => ({ lat: String(lat), lon: String(lon), category: "place", type: "house", addresstype: "place", place_rank: 30, importance: 1e-5, name: "",
  display_name: `Made Street, ${country} (made)`, address: { ...more, country, country_code: cc } });
const city = (name, cc, country, lat, lon, more = {}) => ({ lat: String(lat), lon: String(lon), category: "boundary", type: "administrative", place_rank: 16, importance: 0.5, addresstype: "city", name,
  display_name: `${name}, ${country} (made)`, boundingbox: [lat - 0.02, lat + 0.02, lon - 0.02, lon + 0.02].map(String), address: { city: name, ...more, country, country_code: cc } });
const at = (precision) => [10, 10, precision];
// a made street found only by the second try: the row's address, its two searches and that answer
const only = (what, asset, cc, match, want) => {
  const q = asset.address, second = `${q}, ${asset.country}|`;
  return check(what, asset, want, [`${q}|${cc}`, second], { [second]: [match] });
};

// ---------------------------------------------------------------- test 4: worked example 8, and Belfast's town alone
await check("worked example 8: 1 Made Street, Belfast, Ireland", row("1 Made Street", "Belfast", "Ireland"), [54.6, -5.93, "address" + AWAY],
  ["1 Made Street, Belfast|ie", "1 Made Street, Belfast, Ireland|"], { "1 Made Street, Belfast, Ireland|": [house("gb", "United Kingdom", { city: "Belfast" }, 54.6, -5.93)] });
await check("a town alone: Belfast, Ireland", row("", "Belfast", "Ireland"), [54.596391, -5.930183, "city centre" + AWAY], ["Belfast|ie", "Belfast, Ireland|"]);

// ---------------------------------------------------------------- test 5: a country cell that holds a state
const CAPITOL = [33.749055, -84.388171, "address" + AWAY];
await check("Georgia: the address and Atlanta", row("206 Washington Street SW", "Atlanta", "Georgia"), CAPITOL, ["206 Washington Street SW, Atlanta|ge", "206 Washington Street SW, Atlanta, Georgia|"]);
await check("Georgia: the address alone", row("206 Washington Street SW", "", "Georgia"), CAPITOL, ["206 Washington Street SW|ge", "206 Washington Street SW, Georgia|"]);
await check("Georgia: Atlanta alone", row("", "Atlanta", "Georgia"), [33.754466, -84.389815, "city centre" + AWAY], ["Atlanta|ge", "Atlanta, Georgia|"]);
await check("Georgia: an address that is not found (loss 2)", row("1 Nosuch Street", "Atlanta", "Georgia"), NOT_FOUND,
  ["1 Nosuch Street, Atlanta|ge", "1 Nosuch Street, Atlanta, Georgia|", "Atlanta|ge"]);
{
  const two = recorded["206 Washington Street SW, Atlanta, Georgia|"];
  await check("GA: the address and Atlanta", row("206 Washington Street SW", "Atlanta", "GA"), CAPITOL, ["206 Washington Street SW, Atlanta|ga", "206 Washington Street SW, Atlanta, GA|"],
    { "206 Washington Street SW, Atlanta, GA|": two });
  await check("GA: the address alone", row("206 Washington Street SW", "", "GA"), CAPITOL, ["206 Washington Street SW|ga", "206 Washington Street SW, GA|"],
    { "206 Washington Street SW, GA|": two });
}

// ---------------------------------------------------------------- test 6: still refused
await only("refused: a street found only in Bern, given as BE", row("1 Made Road", "", "BE"), "be", house("ch", "Switzerland", { "ISO3166-2-lvl4": "CH-BE" }),
  elsewhere("BE", "Made Street, Switzerland"));
await only("refused: a street found only in another country, given as UK", row("1 Made Road", "", "UK"), "gb", house("fr", "France"), elsewhere("UK", "Made Street, France"));
for (const country of ["Luxembourg", "LU"]) {
  // the address names the country itself: a village called Luxembourg in another country is not what speaks for it
  const second = country === "LU" ? "1 Made Street, Luxembourg, LU|" : "1 Made Street, Luxembourg|";
  await check(`refused: a village called Luxembourg in another country, for ${country}`, row("1 Made Street, Luxembourg", "", country), elsewhere(country, "Made Street, United States"),
    ["1 Made Street, Luxembourg|lu", second], { "1 Made Street, Luxembourg|lu": [], [second]: [house("us", "United States", { village: "Luxembourg" })] });
  await check(`refused: L-2983, Luxembourg as the address, for ${country}`, row("L-2983, Luxembourg", "", country), country === "LU" ? NOT_FOUND : L2983,
    ["L-2983, Luxembourg|lu", country === "LU" ? "L-2983, Luxembourg, LU|" : "L-2983, Luxembourg|"]);
}
await only("refused: L 2983 with a space, against a town whose name begins with L", row("L 2983", "", "Luxembourg"), "lu", house("it", "Italy", { town: "L'Aquila" }),
  elsewhere("Luxembourg", "Made Street, Italy"));
{
  const street = "1 Made Street, Madeville", second = `${street}, Luxembourg|`, first = `${street}|lu`;
  const centre = city("Madeville", "lu", "Luxembourg", 49.6, 6.1);
  await check("a town the match neither names nor is near: its centre in the country given", row("1 Made Street", "Madeville", "Luxembourg"), [49.6, 6.1, "city centre" + GONE],
    [first, second, "Madeville|lu"], { [second]: [house("be", "Belgium", { village: "Elsewhere" })], "Madeville|lu": [centre] });
  await check("the match is itself a city elsewhere: refused, and no town is asked for", row("1 Made Street", "Madeville", "Luxembourg"), elsewhere("Luxembourg", "Othertown, Belgium", "coordinates"),
    [first, second], { [second]: [city("Othertown", "be", "Belgium", 10, 10)], "Madeville|lu": [centre] });
  await check("only a region away: the message there was", row("1 Made Street", "", "Luxembourg"), "Only found as a region (Madestate, Belgium (made)). Add a fuller address or coordinates.",
    ["1 Made Street|lu", "1 Made Street, Luxembourg|"], { "1 Made Street, Luxembourg|": [{ ...city("Madestate", "be", "Belgium", 10, 10), addresstype: "state", place_rank: 8 }] });
}

// ---------------------------------------------------------------- test 7: used, and marked
await only("used: a street in Delaware, given as DE", row("1 Made Road", "", "DE"), "de", house("us", "United States", { "ISO3166-2-lvl4": "US-DE" }), at("address" + AWAY));
{
  const inBelgium = house("be", "Belgium", { village: "Madeville" });
  await check("used: the town in its own column", row("1 Made Street", "Madeville", "Luxembourg"), at("address" + AWAY),
    ["1 Made Street, Madeville|lu", "1 Made Street, Madeville, Luxembourg|"], { "1 Made Street, Madeville, Luxembourg|": [inBelgium] });
  await only("used: the town between commas in the address", row("1 Made Street, Madeville", "", "Luxembourg"), "lu", inBelgium, at("address" + AWAY));
  await only("used: 8001 Zürich, given as Germany", row("1 Made Street, 8001 Zürich", "", "Germany"), "de", house("ch", "Switzerland", { city: "Zürich" }), at("address" + AWAY));
  // nothing but its nearness speaks for this one: across a border, within 30 km of the town's box
  await check("used: a match across a border, near the town", row("1 Made Street", "Madeville", "Luxembourg"), [49.6, 5.8, "address" + AWAY],
    ["1 Made Street, Madeville|lu", "1 Made Street, Madeville, Luxembourg|", "Madeville|lu"],
    { "1 Made Street, Madeville, Luxembourg|": [house("be", "Belgium", { village: "Elsewhere" }, 49.6, 5.8)], "Madeville|lu": [city("Madeville", "lu", "Luxembourg", 49.6, 5.9)] });
  // another match of the first answer, near the town and naming it, is taken in place of a first one far from it
  await check("used: another match of the first answer, near the town", row("1 Made Road", "Madeville", "Luxembourg"), [49.6, 5.8, "address" + AWAY],
    ["1 Made Road, Madeville|lu", "1 Made Road, Madeville, Luxembourg|", "Madeville|lu"],
    { "1 Made Road, Madeville, Luxembourg|": [{ ...house("be", "Belgium", {}, 10, 10), importance: 0.5 }, house("be", "Belgium", { village: "Madeville" }, 49.6, 5.8)],
      "Madeville|lu": [city("Madeville", "lu", "Luxembourg", 49.6, 5.9)] });
}

// ---------------------------------------------------------------- a name given alone (code review of 30 December 2026)
// Made from that review's table of live answers (its names and points), not recorded: the search limited to the country
// finds only a building or a street of the town's name, and the search with no limit finds the town abroad.
{
  const spot = (name, cc, country, lat, lon, more = {}, category = "highway", type = "residential", place_rank = 26) =>
    ({ lat: String(lat), lon: String(lon), category, type, addresstype: category === "highway" ? "road" : type, place_rank, importance: 0.05, name,
      display_name: `${name}, ${country} (made)`, address: { road: name, ...more, country, country_code: cc } });
  const guesthouse = spot("Guesthouse Savannah", "ge", "Georgia", 41.463889, 46.095278, { town: "Dedoplistskaro" }, "tourism", "guest_house", 30);
  const romeStreet = spot("Rome Street", "ge", "Georgia", 41.704663, 44.803143, { city: "Tbilisi" });
  const autoroute = spot("Autoroute d'Arlon", "lu", "Luxembourg", 49.580318, 6.098262, { suburb: "Cessange", city: "Luxembourg" });
  const savannah = city("Savannah", "us", "United States", 32.079007, -81.092134, { "ISO3166-2-lvl4": "US-GA" });
  const rome = city("Rome", "us", "United States", 34.257038, -85.164673, { state: "Georgia", "ISO3166-2-lvl4": "US-GA" });
  const arlon = { ...city("Arlon", "be", "Belgium", 49.68346, 5.816771), addresstype: "town", address: { town: "Arlon", country: "Belgium", country_code: "be" } };
  for (const [name, cc, country, near, far, want] of [
    ["Savannah", "ge", "Georgia", guesthouse, savannah, [32.079007, -81.092134, "city centre" + AWAY]],
    ["Rome", "ge", "Georgia", romeStreet, rome, [34.257038, -85.164673, "city centre" + AWAY]],
    ["Arlon", "lu", "Luxembourg", autoroute, arlon, [49.68346, 5.816771, "town centre" + AWAY]],
  ]) {
    const answers = { [`${name}|${cc}`]: [near], [`${name}, ${country}|`]: [near, far] };
    await check(`a town alone: ${name}, ${country}`, row("", name, country), want, [`${name}|${cc}`, `${name}, ${country}|`], answers);
    await check(`an address that is a name alone: ${name}, ${country}`, row(name, "", country), want, [`${name}|${cc}`, `${name}, ${country}|`], answers);
  }
  const answers = { "Savannah|ge": [guesthouse], "Savannah, Georgia|": [{ ...guesthouse, importance: 0.9 }, savannah] };
  await check("a town alone: a building in the country given does not come before the town abroad", row("", "Savannah", "Georgia"), [32.079007, -81.092134, "city centre" + AWAY],
    ["Savannah|ge", "Savannah, Georgia|"], answers);
  const at = [41.463889, 46.095278, "address"];
  await check("a town alone: no town anywhere, so the first answer stays", row("", "Savannah", "Georgia"), at, ["Savannah|ge", "Savannah, Georgia|"],
    { "Savannah|ge": [guesthouse], "Savannah, Georgia|": [guesthouse, romeStreet] });
  await check("a town alone: the second search fails", row("", "Savannah", "Georgia"), "The address search didn't respond. Try again, or add latitude and longitude.",
    ["Savannah|ge", "Savannah, Georgia|"], { "Savannah|ge": [guesthouse], "Savannah, Georgia|": { error: "made" } });
  await check("a town alone: a town in the country given is taken at once", row("", "Savannah", "Georgia"), [42, 45, "city centre"], ["Savannah|ge"],
    { "Savannah|ge": [guesthouse, city("Savannah", "ge", "Georgia", 42, 45)] });
  await check("a town alone: so is a district", row("", "Savannah", "Georgia"), [42, 45, STREET], ["Savannah|ge"],
    { "Savannah|ge": [{ ...city("Savannah", "ge", "Georgia", 42, 45), addresstype: "suburb", category: "place", type: "suburb", place_rank: 19 }] });
  await check("a town alone: and a region keeps its own message", row("", "Savannah", "Georgia"), "Only found as a region (Savannah, Georgia (made)). Add a fuller address or coordinates.",
    ["Savannah|ge"], { "Savannah|ge": [{ ...city("Savannah", "ge", "Georgia", 42, 45), addresstype: "state", place_rank: 8 }] });
  // the names countryCode reads, two letters among them, are searched as before; so is a name with a digit or a second part
  await check("a town alone: GA is searched as before", row("", "Savannah", "GA"), at, ["Savannah|ga"], { "Savannah|ga": [guesthouse] });
  await check("a town alone: Ireland is searched as before", row("", "Savannah", "Ireland"), at, ["Savannah|ie"], { "Savannah|ie": [guesthouse] });
  for (const address of ["1 Savannah", "Savannah, Made Quarter"]) {
    await check(`an address that is not a name alone: ${address}`, row(address, "", "Georgia"), at, [`${address}|ge`], { [`${address}|ge`]: [guesthouse] });
  }
  await check("a state column beside a town alone", row("", "Rome", "Georgia", "Georgia"), [34.257038, -85.164673, "city centre" + AWAY],
    ["Rome|ge", "Rome, Georgia|"], { "Rome|ge": [romeStreet], "Rome, Georgia|": [rome] });
}

// ---------------------------------------------------------------- test 8: the matches in the country given come first
await check("a heavier match elsewhere does not pass over the one in the country given", row("1 Made Street", "", "Andorra"), [42.5, 1.5, "address"],
  ["1 Made Street|ad", "1 Made Street, Andorra|"], { "1 Made Street, Andorra|": [{ ...house("us", "United States"), importance: 0.5 }, house("ad", "Andorra", {}, 42.5, 1.5)] });

// ---------------------------------------------------------------- condition 5: a postal code column, and another country's bare code
{
  const bare = (more = {}) => ({ lat: "48.2", lon: "16.3", category: "place", type: "postcode", addresstype: "postcode", place_rank: 21, importance: 0.12, name: "1010",
    display_name: "1010, Austria (made)", address: { postcode: "1010", ...more, country: "Austria", country_code: "at" } });
  await check("another country's bare code, no town: refused", column("1010", "", "LV"), elsewhere("LV", "1010, Austria"), ["1010|lv", "1010, LV|"], { "1010|lv": [], "1010, LV|": [bare()] });
  await check("another country's bare code, the town named: placed and marked", column("1010", "Vienna", "LV"), [48.2, 16.3, STREET + AWAY],
    ["1010, Vienna|lv", "1010, Vienna, LV|"], { "1010, Vienna, LV|": [bare({ city: "Vienna" })] });
}

// ---------------------------------------------------------------- test 9: beside a state column
await check("state County Antrim", row("Donegall Square West", "", "Ireland", "County Antrim"), [54.596728, -5.931393, "address" + AWAY], both("Donegall Square West", "ie", "Ireland"));
await check("state Dublin: both marks", row("Donegall Square West", "", "Ireland", "Dublin"), [54.596728, -5.931393, "address" + MARK + AWAY], both("Donegall Square West", "ie", "Ireland"));
await check("state Luxembourg, L-2983", row("L-2983", "", "Luxembourg", "Luxembourg"), L2983, both("L-2983", "lu", "Luxembourg"));
await check("state Luxembourg repeats the country", row("Rue de l'Institut Molitor", "", "Luxembourg", "Luxembourg"), MOLITOR, both("Rue de l'Institut Molitor", "lu", "Luxembourg"));
await check("state Wallonia speaks for the place", row("Rue de l'Institut Molitor", "", "Luxembourg", "Wallonia"), [49.739089, 5.786621, "address" + AWAY],
  both("Rue de l'Institut Molitor", "lu", "Luxembourg"));
await check("state BE-WLX, a whole code", row("Rue de l'Institut Molitor", "", "Luxembourg", "BE-WLX"), [49.739089, 5.786621, "address" + AWAY],
  both("Rue de l'Institut Molitor", "lu", "Luxembourg"));
await check("state GB-NIR", row("Donegall Square West", "", "Ireland", "GB-NIR"), [54.596728, -5.931393, "address" + AWAY], both("Donegall Square West", "ie", "Ireland"));
await check("two letters that fit only by chance: refused", row("1 Made Road", "", "Luxembourg", "LG"), elsewhere("Luxembourg", "Made Street, Belgium"),
  ["1 Made Road|lu", "1 Made Road, Luxembourg|"], { "1 Made Road, Luxembourg|": [house("be", "Belgium", { "ISO3166-2-lvl6": "BE-LG" })] });
{
  // the Limburg row: the town is found in the state, in the country given, and the road across the border is near it
  const road = { ...house("be", "Belgium", { road: "Made Road", village: "Elsewhere", state: "Limburg" }, 51, 5.75), category: "highway", type: "residential", addresstype: "road", place_rank: 26,
    display_name: "Made Road, Limburg, Belgium (made)" };
  await check("Limburg: the road near the town in the state", row("Made Road", "Madeville", "Netherlands", "Limburg"), [51, 5.75, "address" + AWAY],
    ["Made Road, Madeville|nl", "Made Road, Madeville, Netherlands|", "Madeville|nl", "Madeville, Limburg|nl"],
    { "Made Road, Madeville, Netherlands|": [road], "Madeville|nl": [city("Madeville", "nl", "Netherlands", 52.6, 4.8, { state: "North Holland" })],
      "Madeville, Limburg|nl": [city("Madeville", "nl", "Netherlands", 51.09, 5.75, { state: "Limburg" })] });
}
await check("Newport with KY, a street found only in Toronto", row("12 Made Road", "Newport", "US", "KY"), [39.088947, -84.491952, "city centre" + GONE],
  ["12 Made Road, Newport|us", "12 Made Road, Newport, US|", "Newport|us", "Newport, KY|us"],
  { "12 Made Road, Newport, US|": [{ ...house("ca", "Canada", { road: "Made Road", city: "Toronto" }, 43.65, -79.38), category: "highway", type: "residential", addresstype: "road", place_rank: 26 }] });

// ---------------------------------------------------------------- test 11: requests
eq(most, { state: 4, none: 3 }, "c287: at most three searches for a row with no state, and four with one");

// ---------------------------------------------------------------- test 10: words
{
  const long = STREET + MARK + AWAY;
  const asset = (precision) => ({ name: "A", overall: {}, location: { precision, found_as: "Madeville" } });
  const lead = "Located from a place name only, at the centre of the town";
  ok(centreNote([asset("city centre" + AWAY)]).startsWith(`${lead} or city: A (Madeville; it is not in the country given). `), "c287 note: the new mark");
  ok(centreNote([asset("town centre" + MARK + AWAY)]).startsWith(`${lead} or city: A (Madeville; the state or region given was not matched; it is not in the country given). `), "c287 note: with c272's mark");
  eq(centreNote([asset("address" + AWAY)]), "", "c287 note: a marked address is no centre");

  const { env, A } = await sample();
  const post = async (a) => {
    const body = JSON.stringify({ format: "csv", assets: [a] });
    const reply = await (await handleApi("/api/export", new Request("https://x/api/export", { method: "POST", headers: { "Content-Type": "application/json" }, body }), env, "https://x")).json();
    return (await serveExport(reply.url.match(/\/export\/([^.]+)\./)[1], "csv", env)).text();
  };
  const located = { ...A.P01, location: { ...A.P01.location, precision: long, found_as: "Madeville" } };
  const refused = { name: "North Sea", value: 1000000, refused_point: { latitude: 56, longitude: 3, precision: long }, problem: "at sea" };
  eq([long.length, (await post(located)).includes(long), (await post(refused)).includes(long)], [66, true, true], "c287 export: a precision of 66 characters is not cut, located or refused");
}

// ---------------------------------------------------------------- the state column (c272), left by its code review
const PREMIER = ["Premier Inn, Nottingham|gb", "Nottingham, Nottinghamshire|gb"];
await check("Premier Inn, Nottingham, no state", row("Premier Inn", "Nottingham", "UK"), [52.945081, -1.166109, "address"], PREMIER.slice(0, 1));
await check("known limit: Premier Inn with Nottinghamshire moves to the one in Nuthall, unmarked", row("Premier Inn", "Nottingham", "UK", "Nottinghamshire"),
  [52.988201, -1.207522, "address"], PREMIER);
const MAIN_STREET = ["1 Main Street, Nottingham|gb", "Nottingham|gb", "Nottingham, Nottinghamshire|gb"];
await check("1 Main Street, Nottingham, no state", row("1 Main Street", "Nottingham", "UK"), [52.931997, -0.768658, "address"], MAIN_STREET.slice(0, 2));
await check("known limit: 1 Main Street with Nottinghamshire keeps the cafe in Leicestershire, marked", row("1 Main Street", "Nottingham", "UK", "Nottinghamshire"),
  [52.931997, -0.768658, "address" + MARK], MAIN_STREET);
