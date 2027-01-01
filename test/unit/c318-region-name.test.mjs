// c318: a region's name given alone, second part. A: a county, a region or an island that the service also holds as an island
// or another boundary, or only as such, gets the region's message where it reaches more than 15 km from its point. B: a region's
// name with its own state's code takes no longer name, and the message names the region in the state given. C (words only):
// two places offered under one label gain the part that differs, and a message quotes a postal code as typed. The answers are
// Nominatim's, recorded (test/fixtures/nominatim-c318.json, whose notes say how they were read, and those of c230, c231, c272,
// c284, c287, c305 and c308). Rows that say "made" change a recorded answer or build one. Since c325 the large islands and
// parks with no region of their name are refused too, an area with a town of its name gives way to the town, and a small
// island is labelled "island centre"; the expected rows below say so.
import { readFileSync } from "node:fs";
import { cleanAssets } from "../../src/input.js";
import { locateAll, NOMINATIM } from "../../src/geocode.js";
import { eq } from "./check.mjs";

const fixture = (f) => JSON.parse(readFileSync(new URL(`../fixtures/${f}`, import.meta.url), "utf8"));
const c308 = fixture("nominatim-c308.json");
for (const [key, to] of Object.entries(c308._same)) c308[key] = c308[to];
const recorded = Object.assign({}, ...["c230", "c231", "c272", "c284", "c287", "c305"].map((n) => fixture(`nominatim-${n}.json`)), c308, fixture("nominatim-c318.json"));   // the later wins

// locateAll on one row, cleaned as the server does it, with the search stubbed: "q|countrycodes"; a search that is neither
// recorded nor made gives an empty answer. Returns [the message, or latitude, longitude and precision; every search in order].
const most = { state: 0, none: 0 };   // the most searches any one row asked for, with a state and without
const run = async (cells, made) => {
  const asset = cleanAssets([{ name: "A", ...cells }]).assets[0], answers = { ...recorded, ...made }, asked = [], realFetch = globalThis.fetch, gap = NOMINATIM.gapMs;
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
  const l = asset.location;
  return [l ? [l.latitude, l.longitude, l.precision] : asset.problem, asked];
};
const check = async (what, cells, want, searches, made) => eq(await run(cells, made), [want, searches], `c318 ${what}`);

const STREET = "street or district";
const ISLAND = "island centre";
const onlyRegion = (name) => `Only found as a region (${name}). Add a fuller address or coordinates.`;
const larger = (name) => `Only found as something larger than a town (${name}). Add a fuller address or coordinates.`;
const UK = (name) => onlyRegion(`${name}, England, United Kingdom`);

// ---------------------------------------------------------------- A: every name of the spec's three tables, in the town column
for (const [name, country, want, searches] of [
  // counties, regions and islands that were placed at one point: now refused
  ["Kent", "UK", UK("Kent"), ["Kent|gb"]],
  ["Isle of Wight", "UK", UK("Isle of Wight"), ["Isle of Wight|gb"]],
  ["Jura", "France", onlyRegion("Jura, Bourgogne – Franche-Comté, Metropolitan France, France"), ["Jura|fr"]],
  ["Cornwall", "UK", UK("Cornwall"), ["Cornwall|gb"]],
  ["Surrey", "UK", UK("Surrey"), ["Surrey|gb"]],
  ["Corsica", "France", onlyRegion("Corsica, Metropolitan France, France"), ["Corsica|fr"]],
  ["Cheshire", "UK", UK("Cheshire"), ["Cheshire|gb"]],
  ["Berkshire", "UK", onlyRegion("Berkshire, West Berkshire, England, United Kingdom"), ["Berkshire|gb"]],
  ["Bedfordshire", "UK", onlyRegion("Bedfordshire, Central Bedfordshire, England, United Kingdom"), ["Bedfordshire|gb"]],
  ["Merseyside", "UK", onlyRegion("Merseyside, Liverpool City Region, England, United Kingdom"), ["Merseyside|gb"]],
  ["Middlesex", "UK", onlyRegion("Middlesex, Hertfordshire, England, United Kingdom"), ["Middlesex|gb"]],
  ["Yorkshire", "UK", UK("Yorkshire"), ["Yorkshire|gb"]],
  ["Moravia", "CZ", onlyRegion("Moravia, Czechia"), ["Moravia|cz"]],
  ["Moravia", "Czechia", onlyRegion("Moravia, Czechia"), ["Moravia|cz"]],   // one search: no town abroad is looked for
  ["Silicon Valley", "US", onlyRegion("Silicon Valley, Palo Alto, Santa Clara County, California, 94301, United States"), ["Silicon Valley|us"]],
  ["Sicily", "Italy", onlyRegion("Sicily, Italy"), ["Sicily|it"]],
  ["Bali", "Indonesia", onlyRegion("Bali, Indonesia"), ["Bali|id"]],
  ["Hawaii", "US", onlyRegion("Hawaii, United States"), ["Hawaii|us"]],
  ["Sardinia", "Italy", onlyRegion("Sardinia, Italy"), ["Sardinia|it"]],
  ["Hokkaido", "Japan", onlyRegion("Hokkaido Prefecture, Hokkaido Region, Japan"), ["Hokkaido|jp"]],
  ["Prince Edward Island", "Canada", onlyRegion("Prince Edward Island, Canada"), ["Prince Edward Island|ca"]],
  ["Orkney", "UK", onlyRegion("Orkney Islands, Scotland, United Kingdom"), ["Orkney|gb"]],
  ["Maui", "US", onlyRegion("Maui County, Hawaii, United States"), ["Maui|us"]],
  ["Madeira", "Portugal", onlyRegion("Madeira, Portugal"), ["Madeira|pt"]],
  ["Samar", "Philippines", onlyRegion("Samar, Eastern Visayas, Philippines"), ["Samar|ph"]],
  ["Sumbawa", "Indonesia", onlyRegion("Sumbawa, West Nusa Tenggara, Indonesia"), ["Sumbawa|id"]],
  // placed as before: towns and cities, districts, small islands, and an island with a town of its name
  ["Girona", "Spain", [41.979301, 2.819944, "city centre"], ["Girona|es"]],
  ["Durham", "UK", [54.777014, -1.57562, "city centre"], ["Durham|gb"]],
  ["Phuket", "Thailand", [7.88479, 98.38915, "city centre"], ["Phuket|th"]],
  ["Mykonos", "Greece", [37.445038, 25.325966, "town centre"], ["Mykonos|gr"]],
  ["Capri", "Italy", [40.548843, 14.228371, ISLAND], ["Capri|it"]],
  ["Texel", "Netherlands", [53.089372, 4.821347, ISLAND], ["Texel|nl"]],
  ["Nantucket", "US", [41.284441, -70.09842, "town centre"], ["Nantucket|us"]],
  ["Manhattan", "US", [40.757955, -73.985532, "town"], ["Manhattan|us"]],
  ["Bristol", "UK", [51.453802, -2.597298, "city centre"], ["Bristol|gb"]],
  ["Dundee", "UK", [56.460594, -2.97019, "city centre"], ["Dundee|gb"]],
  ["City of London", "UK", [51.515618, -0.091998, "city centre"], ["City of London|gb"]],
  ["Muskoka", "Canada", [45.150667, -79.344068, "town centre"], ["Muskoka|ca"]],
  ["Jersey", "JE", [49.212307, -2.1256, ISLAND], ["Jersey|je"]],
  ["Alderney", "GG", [49.716891, -2.197169, ISLAND], ["Alderney|gg"]],
  ["Guernsey", "GG", [49.462291, -2.581202, ISLAND], ["Guernsey|gg"]],
  ["Rodrigues", "Mauritius", [-19.719515, 63.417594, ISLAND], ["Rodrigues|mu", "Rodrigues, Mauritius|"]],
  ["Gozo", "Malta", [36.046778, 14.258257, ISLAND], ["Gozo|mt", "Gozo, Malta|"]],
  ["Ibiza", "Spain", [38.910072, 1.430454, "town centre"], ["Ibiza|es"]],
  ["Lamu", "Kenya", [-2.267496, 40.901038, "town centre"], ["Lamu|ke"]],
  ["Zanzibar", "Tanzania", [-6.166491, 39.207431, "city centre"], ["Zanzibar|tz"]],
  // no region of the name, or one that begins with another word (Crete): refused since c325
  ["Jura", "UK", larger("Jura, Argyll and Bute, Scotland, United Kingdom"), ["Jura|gb"]],
  ["Isle of Skye", "UK", larger("Skye, Highland, Scotland, United Kingdom"), ["Isle of Skye|gb"]],
  ["Anglesey", "UK", larger("Anglesey, Isle of Anglesey, Wales, United Kingdom"), ["Anglesey|gb"]],
  ["Bornholm", "Denmark", larger("Bornholm, Region Østdanmark, Denmark"), ["Bornholm|dk"]],
  ["Long Island", "US", larger("Long Island, New York, United States"), ["Long Island|us"]],
  ["Lake District", "UK", larger("Lake District National Park, England, United Kingdom"), ["Lake District|gb"]],
  ["Gotland", "Sweden", larger("Gotland, Sweden"), ["Gotland|se"]],
  ["La Gomera", "Spain", larger("La Gomera, Santa Cruz de Tenerife, Canary Islands, Spain"), ["La Gomera|es"]],
  ["Crete", "Greece", larger("Crete, Region of Crete, Greece"), ["Crete|gr"]],
  ["Cotswolds", "UK", larger("The Cotswolds National Landscape, Gloucestershire, West of England, England, United Kingdom"), ["Cotswolds|gb"]],
  // a known limit, placed at one point with no mark: the service does not give the county at all
  ["Dyfed", "UK", [51.691538, -4.12694, STREET], ["Dyfed|gb"]],
  // refused before, and the same now
  ["Var", "France", onlyRegion("Var, Provence-Alpes-Côte d'Azur, Metropolitan France, France"), ["Var|fr"]],
  ["Sussex", "UK", '"Sussex" matches more than one place (West Sussex, England, United Kingdom; Sussex, England, United Kingdom). Add the state or region, or coordinates.', ["Sussex|gb"]],
  ["Caithness", "UK", onlyRegion("Caithness, Scotland, United Kingdom"), ["Caithness|gb"]],
  ["Greater Manchester", "UK", UK("Greater Manchester"), ["Greater Manchester|gb"]],
  ["Malta", "Malta", onlyRegion("Malta"), ["Malta|mt"]],
  ["Iceland", "Iceland", onlyRegion("Iceland"), ["Iceland|is"]],
  ["Isle of Man", "IM", onlyRegion("Isle of Man"), ["Isle of Man|im"]],
  ["Langkawi", "Malaysia", onlyRegion("Langkawi, Kedah, Malaysia"), ["Langkawi|my"]],
  ["Penang", "Malaysia", onlyRegion("Penang, Malaysia"), ["Penang|my"]],
  ["Rhode Island", "US", onlyRegion("Rhode Island, United States"), ["Rhode Island|us"]],
  ["Idaho", "US", onlyRegion("Idaho, United States"), ["Idaho|us"]],
  ["Yellowstone", "US", onlyRegion("Yellowstone County, Montana, United States"), ["Yellowstone|us"]],
  ["Tobago", "TT", onlyRegion("Tobago, Trinidad and Tobago"), ["Tobago|tt"]],
  ["Nevis", "KN", onlyRegion("Nevis, Saint Kitts and Nevis"), ["Nevis|kn"]],
]) await check(`a town alone: ${name}, ${country}`, { city: name, country }, want, searches);
for (const [name, country, want, searches] of [
  ["Kent", "UK", UK("Kent"), ["Kent|gb"]],
  ["Cheshire", "UK", UK("Cheshire"), ["Cheshire|gb"]],
  ["Sicily", "Italy", onlyRegion("Sicily, Italy"), ["Sicily|it"]],
]) await check(`an address that is a name alone: ${name}, ${country}`, { address: name, country }, want, searches);

// ---- A, made from recorded answers
// the matches of an answer of one kind, changed
const changed = (key, kind, change) => recorded[key].map((m) => (m.addresstype === kind ? change(m) : m));
// a match with each side of its box moved towards its point, to the share `f` of its distance
const shrunk = (m, f) => ({ ...m, boundingbox: m.boundingbox.map((v, i) => { const at = Number(i < 2 ? m.lat : m.lon); return String(at + f * (Number(v) - at)); }) });
const wight = [50.671083, -1.332804, ISLAND], wightCells = { city: "Isle of Wight", country: "UK" };
await check("made: the island's box at 0.65, reaching 13.9 km: kept", wightCells, wight, ["Isle of Wight|gb"], { "Isle of Wight|gb": changed("Isle of Wight|gb", "island", (m) => shrunk(m, 0.65)) });
await check("made: the island's box at 0.8, reaching 17.1 km: refused", wightCells, UK("Isle of Wight"), ["Isle of Wight|gb"], { "Isle of Wight|gb": changed("Isle of Wight|gb", "island", (m) => shrunk(m, 0.8)) });
await check("made: the county's box ten degrees north of the island's point: refused for the island's size (c325)", wightCells, larger("Isle of Wight, England, United Kingdom"), ["Isle of Wight|gb"],
  { "Isle of Wight|gb": changed("Isle of Wight|gb", "county", (m) => ({ ...m, boundingbox: m.boundingbox.map((v, i) => (i < 2 ? String(Number(v) + 10) : v)) })) });
const north = { lat: "60", lon: "-1.3", category: "boundary", type: "administrative", place_rank: 12, importance: 0.1, addresstype: "county", name: "Isle of Wight North",
  display_name: "Isle of Wight North (made)", boundingbox: ["59.9", "60.1", "-1.4", "-1.2"], address: { county: "Isle of Wight North", country: "United Kingdom", country_code: "gb" } };
await check("made: a region of a longer name first, its box elsewhere: the county round the point is named", wightCells, UK("Isle of Wight"), ["Isle of Wight|gb"],
  { "Isle of Wight|gb": [north, ...recorded["Isle of Wight|gb"]] });
const cheshire = [53.214103, -2.47177, STREET], cheshireCells = { city: "Cheshire", country: "UK" };
const village = { lat: "53.22", lon: "-2.46", category: "boundary", type: "administrative", place_rank: 18, importance: 0.1, addresstype: "village", name: "Cheshire",
  display_name: "Cheshire, England, United Kingdom (made)", boundingbox: ["53.21", "53.23", "-2.47", "-2.45"], address: { village: "Cheshire", state: "England", country: "United Kingdom", country_code: "gb" } };
await check("made: a village of the name within 30 km of the county, weighing less: the village (c325)", cheshireCells, [53.22, -2.46, "village centre"], ["Cheshire|gb"], { "Cheshire|gb": [...recorded["Cheshire|gb"], village] });
await check("made: the county's boxes at a fifth, reaching 10.6 km: the point is kept", cheshireCells, cheshire, ["Cheshire|gb"], { "Cheshire|gb": recorded["Cheshire|gb"].map((m) => shrunk(m, 0.2)) });
const kentVillage = { lat: "51.3", lon: "0.5", category: "boundary", type: "administrative", place_rank: 18, importance: 0.2, addresstype: "village", name: "Kent",
  display_name: "Kent, England, United Kingdom (made village)", boundingbox: ["51.29", "51.31", "0.49", "0.51"], address: { village: "Kent", state: "England", "ISO3166-2-lvl4": "GB-ENG", country: "United Kingdom", country_code: "gb" } };
await check("made, the row that moves: Kent with England, and a village of the name in the state's answer only", { city: "Kent", state: "England", country: "UK" }, [51.3, 0.5, "village centre"],
  ["Kent|gb", "Kent, England|gb"], { "Kent, England|gb": [...recorded["Kent, England|gb"], kentVillage] });

const county = { lat: "38.5", lon: "-105", category: "boundary", type: "administrative", place_rank: 12, importance: 0.3, addresstype: "county", name: "Madeton County",
  display_name: "Madeton County (made)", boundingbox: ["38", "39", "-106", "-104"], address: { county: "Madeton County", country: "United States", country_code: "us" } };
const district = { ...county, place_rank: 20, addresstype: "suburb", name: "Lower Madeton", display_name: "Lower Madeton (made)", boundingbox: ["38.3", "38.7", "-105.2", "-104.8"],
  address: { suburb: "Lower Madeton", country: "United States", country_code: "us" } };
await check("made: a district of a longer name that reaches 28 km, in a region of the name: not refused", { city: "Madeton", country: "US" }, [38.5, -105, STREET], ["Madeton|us"],
  { "Madeton|us": [county, district] });

// ---------------------------------------------------------------- B: a region's name with a state cell
const COLORADO = onlyRegion("Colorado, United States"), KANSAS = onlyRegion("Kansas, United States"), HAWAII = onlyRegion("Hawaii, United States");
const TOWN = ["city"], BOTH = ["city", "address"];
for (const [name, state, country, columns, want, searches] of [
  ["Colorado", "CO", "US", BOTH, COLORADO, ["Colorado|us", "Colorado, CO|us"]],
  ["Kansas", "KS", "US", BOTH, KANSAS, ["Kansas|us", "Kansas, KS|us"]],
  ["Hawaii", "HI", "US", BOTH, HAWAII, ["Hawaii|us", "Hawaii, HI|us"]],
  ["Oklahoma", "OK", "US", BOTH, onlyRegion("Oklahoma, United States"), ["Oklahoma|us", "Oklahoma, OK|us"]],
  ["Texas", "TX", "US", BOTH, onlyRegion("Texas, United States"), ["Texas|us", "Texas, TX|us"]],
  ["Colorado", "TX", "US", BOTH, onlyRegion("Colorado County, Texas, United States"), ["Colorado|us", "Colorado, TX|us"]],
  ["Mount Lebanon", "JL", "Lebanon", BOTH, onlyRegion("Mount Lebanon Governorate, Lebanon"), ["Mount Lebanon|lb", "Mount Lebanon, JL|lb"]],
  ["Kent", "England", "UK", BOTH, UK("Kent"), ["Kent|gb", "Kent, England|gb"]],
  ["Cheshire", "England", "UK", BOTH, UK("Cheshire"), ["Cheshire|gb", "Cheshire, England|gb"]],
]) {
  for (const column of columns) await check(`with a state: ${name}, ${state}, in the ${column} column`, { [column]: name, state, country }, want, searches);
}
await check("with a state: Colorado with CO in the region column, where a short code is not read", { city: "Colorado", region: "CO", country: "US" }, COLORADO, ["Colorado|us", "Colorado, CO|us"]);
// ---- B, made
const US = { country: "United States", country_code: "us" };
const made = (addresstype, name, rank, state, code, more) => ({ lat: "38.5", lon: "-105", category: "boundary", type: "administrative", place_rank: rank, importance: 0.3, addresstype, name,
  display_name: `${name}, ${state}, United States (made)`, address: { [addresstype]: name, state, "ISO3166-2-lvl4": code, ...US }, ...more });
await check("made: a town Colorado in the state is used", { city: "Colorado", state: "CO", country: "US" }, [38.5, -105, "town centre"], ["Colorado|us", "Colorado, CO|us"],
  { "Colorado, CO|us": [...recorded["Colorado, CO|us"], made("town", "Colorado", 16, "Colorado", "US-CO")] });
await check("made: Kansas in the address, and only the university for Kansas with KS: refused", { address: "Kansas", state: "KS", country: "US" }, KANSAS, ["Kansas|us", "Kansas, KS|us"],
  { "Kansas, KS|us": [recorded["Kansas, KS|us"][0]] });
await check("made: a county with no code of its own is not the state, and the longer town is used", { city: "Madeton", state: "KY", country: "US" }, [38.5, -105, "city centre"], ["Madeton|us", "Madeton, KY|us"],
  { "Madeton|us": [made("county", "Madeton District", 12, "Kentucky", "US-KY")], "Madeton, KY|us": [made("city", "Madeton Falls", 16, "Kentucky", "US-KY")] });

// ---------------------------------------------------------------- C: two places under one label, and a postal code as typed
{
  const several = (text, labels) => `"${text}" matches more than one place (${labels.join("; ")}). Add the state or region, or coordinates.`;
  const abroad = "No town or district of that name in the country given (Georgia), only in another country (Riverside, Colquitt County, Georgia, United States; Riverside, Fulton County, Georgia, United States). Check the address and the country, or add coordinates.";
  const searched = ["Riverside|ge", "Riverside, Georgia|"];
  await check("C: Riverside with Georgia, the town column", { city: "Riverside", country: "Georgia" }, abroad, searched);
  await check("C: Riverside with Georgia, the address", { address: "Riverside", country: "Georgia" }, abroad.replace("add coordinates", "add the town or coordinates"), searched);
  // made places of one name, 100 km and more apart, that weigh the same
  const at = (lat, address) => ({ lat: String(lat), lon: "-100", category: "boundary", type: "administrative", place_rank: 16, importance: 0.4, addresstype: "village", name: "Madeville",
    display_name: `Madeville, ${Object.values(address).join(", ")} (made)`, boundingbox: [String(lat - 0.01), String(lat + 0.01), "-100.01", "-99.99"], address: { ...address, ...US } });
  const kansas = (more) => ({ ...more, state: "Kansas" });
  const offered = (what, places, labels) => check(`C, made: ${what}`, { city: "Madeville", country: "US" }, several("Madeville", labels), ["Madeville|us"], { "Madeville|us": places });
  await offered("one county, two towns: the town is added",
    [at(38, kansas({ county: "Made County", town: "Aville" })), at(40, kansas({ county: "Made County", town: "Bville" }))],
    ["Madeville, Aville, Kansas, United States", "Madeville, Bville, Kansas, United States"]);
  await offered("nothing that differs: the labels stay equal",
    [at(38, kansas({ county: "Made County" })), at(40, kansas({ county: "Made County" }))],
    ["Madeville, Kansas, United States", "Madeville, Kansas, United States"]);
  await offered("a part that only one of them has is not used",
    [at(38, kansas({ county: "Made County" })), at(40, kansas({ postcode: "66000" }))],
    ["Madeville, Kansas, United States", "Madeville, Kansas, United States"]);
  await offered("three places of which two read the same: only those two gain a part",
    [at(38, kansas({ county: "A County" })), at(40, kansas({ county: "B County" })), at(42, { county: "C County", state: "Nebraska" })],
    ["Madeville, A County, Kansas, United States", "Madeville, B County, Kansas, United States", "Madeville, Nebraska, United States"]);
  // two towns of one name that the state's own search offers, whose labels already differ: neither gains anything
  await check("C, made: two towns of the name in the state, under labels that differ", { city: "Madeville", state: "Kansas", country: "US" },
    '"Madeville, Kansas" matches more than one place (Madeville, A County, Kansas; Madeville, B County, Kansas). Add an address in the right one, or coordinates.',
    ["Madeville|us", "Madeville, Kansas|us"], { "Madeville|us": [at(45, { county: "C County", state: "Nebraska" })],
      "Madeville, Kansas|us": [at(38, kansas({ county: "A County", city: "One" })), at(40, kansas({ county: "B County", city: "Two" }))] });
  // the postal code of the message is the cell's, though the search has its letters joined on
  const riga = recorded["LV1010|lv"][0];
  await check("C, made: LV-1010 found in two cities is quoted as typed", { postcode: "LV-1010", country: "LV" }, several("LV-1010", ["LV-1010, Riga, Latvia", "LV-1010, Daugavpils, Latvia"]), ["LV1010|lv"],
    { "LV1010|lv": [riga, { ...riga, lat: "55.875", lon: "26.53", address: { ...riga.address, city: "Daugavpils" } }] });
}

eq(most, { state: 2, none: 2 }, "c318: at most two searches for a row with no state, and four with one");
