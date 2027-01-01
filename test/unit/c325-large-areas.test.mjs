// c325: a name given alone, third part. A: a large island, park, lake or river with no region of its name is no longer placed
// at one point: a town of exactly that name inside it is used, and with none the row is not located. B: a smaller island is
// placed and labelled "island centre", and the note on places located from a name only lists it. The answers are Nominatim's,
// recorded (test/fixtures/nominatim-c325.json, whose note says how they were read, and those of c230, c231, c272, c284,
// c287, c305, c308, c318 and c324). Rows that say "made" change a recorded answer or build one. This item's line in
// src/changes.js is "c325" (c077).
import { readFileSync } from "node:fs";
import { cleanAssets } from "../../src/input.js";
import { locateAll, centreNote, NOMINATIM } from "../../src/geocode.js";
import { eq } from "./check.mjs";

const fixture = (f) => JSON.parse(readFileSync(new URL(`../fixtures/${f}`, import.meta.url), "utf8"));
const c308 = fixture("nominatim-c308.json");
for (const [key, to] of Object.entries(c308._same)) c308[key] = c308[to];
const recorded = Object.assign({}, ...["c230", "c231", "c272", "c284", "c287", "c305"].map((n) => fixture(`nominatim-${n}.json`)), c308,
  fixture("nominatim-c318.json"), fixture("nominatim-c324.json"), fixture("nominatim-c325.json"));   // the later wins

// locateAll on one row, cleaned as the server does it, with the search stubbed: "q|countrycodes"; a search that is neither
// recorded nor made gives an empty answer. Returns [the message, or latitude, longitude and precision; every search in order].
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
  const l = asset.location;
  return [l ? [l.latitude, l.longitude, l.precision] : asset.problem, asked];
};
const check = async (what, cells, want, searches, made) => eq(await run(cells, made), [want, searches], `c325 ${what}`);

const STREET = "street or district", ISLAND = "island centre", UNSIZED = "island centre (size not known)";
const onlyRegion = (name) => `Only found as a region (${name}). Add a fuller address or coordinates.`;
const larger = (name) => `Only found as something larger than a town (${name}). Add a fuller address or coordinates.`;
const PALESTINE = larger("Palestinian Territories, West Bank, Palestinian Territories");
const COLUMNS = ["city", "address"];

// ---------------------------------------------------------------- A: the spec's two tables, in the town column and the address
for (const [name, country, cc, want] of [
  // the idea's rows
  ["Jura", "UK", "gb", larger("Jura, Argyll and Bute, Scotland, United Kingdom")],
  ["Isle of Skye", "UK", "gb", larger("Skye, Highland, Scotland, United Kingdom")],
  ["Anglesey", "UK", "gb", larger("Anglesey, Isle of Anglesey, Wales, United Kingdom")],   // a suburb of the name lies outside it
  ["Bornholm", "Denmark", "dk", larger("Bornholm, Region Østdanmark, Denmark")],
  ["Long Island", "US", "us", larger("Long Island, New York, United States")],             // villages of the name lie outside it
  ["Lake District", "UK", "gb", larger("Lake District National Park, England, United Kingdom")],
  ["Gotland", "Sweden", "se", larger("Gotland, Sweden")],
  ["Cotswolds", "UK", "gb", larger("The Cotswolds National Landscape, Gloucestershire, West of England, England, United Kingdom")],
  ["Crete", "Greece", "gr", larger("Crete, Region of Crete, Greece")],
  ["La Gomera", "Spain", "es", larger("La Gomera, Santa Cruz de Tenerife, Canary Islands, Spain")],
  ["Palestine", "PS", "ps", PALESTINE],
  ["Palestine", "Palestine", "ps", PALESTINE],
  ["Palestine", "State of Palestine", "ps", PALESTINE],
  ["Nantucket", "US", "us", [41.284441, -70.09842, "town centre"]],
  ["Ibiza", "Spain", "es", [38.910072, 1.430454, "town centre"]],
  ["Dyfed", "UK", "gb", [51.691538, -4.12694, STREET]],                                     // a known limit: a steel works
  // the new names
  ["Rhodes", "Greece", "gr", [36.443723, 28.227369, "city centre"]],
  ["Corfu", "Greece", "gr", [39.621735, 19.918091, "city centre"]],
  ["Batam", "Indonesia", "id", [1.103082, 104.03837, "city centre"]],
  ["Jeju", "South Korea", "kr", [33.499829, 126.53139, "city centre"]],
  ["Tenerife", "Spain", "es", larger("Tenerife, Canary Islands, Spain")],
  ["Peak District", "UK", "gb", larger("Peak District National Park, Derbyshire, East Midlands, England, United Kingdom")],
  ["Dartmoor", "UK", "gb", larger("Dartmoor National Park, Devon, Devon and Torbay, England, United Kingdom")],
  ["Lake Tahoe", "US", "us", larger("Lake Tahoe, Placer County, California, United States")],
  ["Isles of Scilly", "UK", "gb", onlyRegion("Isles of Scilly, England, United Kingdom")],
  ["Port of Rotterdam", "Netherlands", "nl", [51.904333, 4.429827, "address"]],
  ["Yosemite", "US", "us", [37.64743, -119.718501, "village centre"]],                       // a known limit: Yosemite West
  ["Edwards Air Force Base", "US", "us", [34.889855, -117.832968, STREET]],                  // land in use: kept on purpose
  ["King Fahd International Airport", "Saudi Arabia", "sa", [26.467397, 49.798878, "address"]],
  ["River Thames", "UK", "gb", larger("River Thames, England, United Kingdom")],
  ["Kilimanjaro", "TZ", "tz", onlyRegion("Kilimanjaro, Northern Zone, Tanzania")],
]) {
  for (const column of COLUMNS) await check(`${name}, ${country}, in the ${column} column`, { [column]: name, country }, want, [`${name}|${cc}`]);
}

// ---------------------------------------------------------------- A: the rows added in the spec's rounds 1 and 2
for (const [name, country, cc, want] of [
  ["02108", "US", "us", [42.3576, -71.065927, STREET]],                  // a postal code whose box is a default
  ["0872", "Australia", "au", [-23.561506, 131.42636, STREET]],          // a known limit: a very large postal code area
  ["Susitna North", "US", "us", [62.154096, -149.889212, STREET]],       // a census outline
  ["Sutton-Alpine", "US", "us", [61.798221, -148.805906, STREET]],       // a census place held as a locality
  ["Prudhoe Bay", "US", "us", [70.245011, -148.397837, "village centre"]],
  ["Bonny Island", "Nigeria", "ng", larger("Bonny Island, Bonny, Rivers State, Nigeria")],
  ["Snake Island", "Nigeria", "ng", '"Snake Island" matches more than one place (Snake Island, Lagos State, Nigeria; Snake Island, Rivers State, Nigeria). Add the state or region, or coordinates.'],
]) await check(`${name}, ${country}`, { city: name, country }, want, [`${name}|${cc}`]);
await check("Snake Island with the state Rivers State", { address: "Snake Island", state: "Rivers State", country: "Nigeria" }, [4.7, 7.083333, UNSIZED],
  ["Snake Island|ng", "Snake Island, Rivers State|ng"]);

// ---------------------------------------------------------------- A: with a state
for (const column of COLUMNS) {
  await check(`Isle of Skye, Scotland, in the ${column} column`, { [column]: "Isle of Skye", state: "Scotland", country: "UK" },
    larger("Skye, Highland, Scotland, United Kingdom"), ["Isle of Skye|gb", "Isle of Skye, Scotland|gb"]);
  await check(`Long Island, NY, in the ${column} column`, { [column]: "Long Island", state: "NY", country: "US" },
    larger("Long Island, New York, United States"), ["Long Island|us", "Long Island, NY|us"]);
}
await check("Long Island, KS: the village", { city: "Long Island", state: "KS", country: "US" }, [39.949454, -99.535939, "village centre"], ["Long Island|us", "Long Island, KS|us"]);
await check("02108, MA", { city: "02108", state: "MA", country: "US" }, [42.3576, -71.065927, STREET], ["02108|us"]);

// ---------------------------------------------------------------- A: more than a name. A known limit, now labelled as an island
await check("an address of two parts", { address: "Isle of Skye, Scotland", country: "UK" }, [57.362994, -6.302322, ISLAND], ["Isle of Skye, Scotland|gb"]);

// ---------------------------------------------------------------- A: made rows
// a match with each side of its box moved towards its point, to the share `f` of its distance
const shrunk = (m, f) => ({ ...m, boundingbox: m.boundingbox.map((v, i) => { const at = Number(i < 2 ? m.lat : m.lon); return String(at + f * (Number(v) - at)); }) });
// a made match: a boundary with a box `half` degrees each way round its point
const made = (addresstype, name, rank, lat, lon, more, half = 0.01) => ({ lat: String(lat), lon: String(lon), category: "boundary", type: "administrative", place_rank: rank,
  importance: 0.1, addresstype, name, display_name: `${name} (made ${addresstype})`, boundingbox: [lat - half, lat + half, lon - half, lon + half].map(String), address: {}, ...more });

const snake = recorded["Snake Island|ng"][1];
const snakeRow = { city: "Snake Island", country: "Nigeria" };
await check("made: an island held only as a point", snakeRow, [4.7, 7.083333, UNSIZED], ["Snake Island|ng"], { "Snake Island|ng": [snake] });
await check("made: the same box on an island with an outline", snakeRow, larger("Snake Island, Okrika, Rivers State, Nigeria"), ["Snake Island|ng"],
  { "Snake Island|ng": [{ ...snake, osm_type: "relation" }] });
await check("made: held only as a point, inside a region of the name", snakeRow, onlyRegion("Snake Island (made county)"), ["Snake Island|ng"],
  { "Snake Island|ng": [snake, made("county", "Snake Island", 12, 4.7, 7.083333, {}, 0.8)] });

const sutton = recorded["Sutton-Alpine|us"][0];
for (const kind of ["farm", "isolated_dwelling"]) {
  await check(`made: Sutton-Alpine held as ${kind}`, { city: "Sutton-Alpine", country: "US" }, [61.798221, -148.805906, STREET], ["Sutton-Alpine|us"],
    { "Sutton-Alpine|us": [{ ...sutton, type: kind, addresstype: kind }] });
}
const susitna = recorded["Susitna North|us"][0], susitnaRow = { city: "Susitna North", country: "US" };
const SUSITNA = "Susitna North, Matanuska-Susitna Borough, Alaska, United States";
await check("made: a census outline under another label", susitnaRow, [62.154096, -149.889212, STREET], ["Susitna North|us"],
  { "Susitna North|us": [{ ...susitna, addresstype: "township" }] });
await check("made: neither the label nor the type says census", susitnaRow, larger(SUSITNA), ["Susitna North|us"],
  { "Susitna North|us": [{ ...susitna, addresstype: "township", type: "administrative" }] });
await check("made: a census outline labelled region is still refused as one", susitnaRow, onlyRegion(SUSITNA), ["Susitna North|us"],
  { "Susitna North|us": [{ ...susitna, addresstype: "region" }] });

await check("made: only the park for Yosemite", { city: "Yosemite", country: "US" }, larger("Yosemite National Park, California, United States"), ["Yosemite|us"],
  { "Yosemite|us": [recorded["Yosemite|us"][1]] });

const skye = recorded["Isle of Skye|gb"][0], skyeRow = { city: "Isle of Skye", country: "UK" };
const skyeVillage = (lat, lon, county) => made("village", "Isle of Skye", 18, lat, lon, { address: { village: "Isle of Skye", county, state: "Scotland", country: "United Kingdom", country_code: "gb" } });
await check("made: a village of the name on the island, weighing less", skyeRow, [57.4, -6.2, "village centre"], ["Isle of Skye|gb"],
  { "Isle of Skye|gb": [skye, skyeVillage(57.4, -6.2, "Highland")] });
await check("made: the same village off the island", skyeRow, larger("Skye, Highland, Scotland, United Kingdom"), ["Isle of Skye|gb"],
  { "Isle of Skye|gb": [skye, skyeVillage(55, -3, "Highland")] });
await check("made: two villages of the name on the island", skyeRow,
  '"Isle of Skye" matches more than one place (Isle of Skye, North, Scotland, United Kingdom; Isle of Skye, South, Scotland, United Kingdom). Add the state or region, or coordinates.',
  ["Isle of Skye|gb"], { "Isle of Skye|gb": [skye, skyeVillage(57.6, -6.2, "North"), skyeVillage(57.1, -5.9, "South")] });

await check("made: a town in the region's box and off the island", { city: "Tenerife", country: "Spain" }, [27.8, -16, "town centre"], ["Tenerife|es"],
  { "Tenerife|es": [...recorded["Tenerife|es"], made("county", "Tenerife", 12, 28.29, -16.62, {}, 1), made("town", "Tenerife", 16, 27.8, -16)] });

// a large lake of the name in the country given is refused before a town abroad is looked for; a small one is not
const lake = { ...recorded["Lake Tahoe|us"][0], name: "Madeton", display_name: "Madeton (made lake)", address: { country: "Georgia", country_code: "ge" } };
const abroad = made("town", "Madeton", 16, 33.5, -84.4, { address: { town: "Madeton", state: "Georgia", "ISO3166-2-lvl4": "US-GA", country: "United States", country_code: "us" } });
for (const column of COLUMNS) {
  const cells = { [column]: "Madeton", country: "Georgia" };
  await check(`made: a large lake, in the ${column} column`, cells, larger("Madeton (made lake)"), ["Madeton|ge"],
    { "Madeton|ge": [lake], "Madeton, Georgia|": [abroad] });
  await check(`made: a small lake, in the ${column} column`, cells, [33.5, -84.4, "town centre (another country)"], ["Madeton|ge", "Madeton, Georgia|"],
    { "Madeton|ge": [shrunk(lake, 0.5)], "Madeton, Georgia|": [abroad] });
}

// ---------------------------------------------------------------- A: a large island with a municipality of its own name
// Both recorded answers hold those two matches and no other. The municipality reaches more than 15 km from its point, so it
// is not the town of the name inside the island, and the row is not located.
const GOEREE = larger("Goeree-Overflakkee, South Holland, Netherlands");
for (const [name, country, cc, want] of [
  ["Senja", "Norway", "no", larger("Senja, Norway")],
  ["Goeree-Overflakkee", "Netherlands", "nl", GOEREE],
]) {
  for (const column of COLUMNS) await check(`${name}, ${country}, in the ${column} column`, { [column]: name, country }, want, [`${name}|${cc}`]);
}
for (const column of COLUMNS) {
  await check(`Goeree-Overflakkee with its state, in the ${column} column`, { [column]: "Goeree-Overflakkee", state: "South Holland", country: "Netherlands" },
    GOEREE, ["Goeree-Overflakkee|nl", "Goeree-Overflakkee, South Holland|nl"]);
}
const [goeree, goereeIsland] = recorded["Goeree-Overflakkee|nl"];
const goereeRow = { city: "Goeree-Overflakkee", country: "Netherlands" };
const goereeVillage = made("village", "Goeree-Overflakkee", 18, 51.75, 4.1, { address: { village: "Goeree-Overflakkee", state: "South Holland", country: "Netherlands", country_code: "nl" } });
await check("made: a village of the name on the island as well as the municipality", goereeRow, [51.75, 4.1, "village centre"], ["Goeree-Overflakkee|nl"],
  { "Goeree-Overflakkee|nl": [goeree, goereeIsland, goereeVillage] });
await check("made: a municipality of the name that reaches under 15 km is the town", goereeRow, [51.751286, 4.13577, "town centre"], ["Goeree-Overflakkee|nl"],
  { "Goeree-Overflakkee|nl": [shrunk(goeree, 0.5), goereeIsland] });

// ---------------------------------------------------------------- B: the label and the note
await check("made: an islet", { city: "Madeton", country: "US" }, [10, 20, ISLAND], ["Madeton|us"],
  { "Madeton|us": [made("islet", "Madeton", 20, 10, 20, { category: "place", type: "islet" })] });
await check("made: an island of rank 6 alone is a region", { city: "Rodrigues", country: "Mauritius" }, onlyRegion("Rodrigues, Mauritius"), ["Rodrigues|mu"],
  { "Rodrigues|mu": [recorded["Rodrigues|mu"][0]] });
{
  const at = (precision) => ({ name: "A", overall: {}, location: { precision, found_as: "Madeville" } });
  const note = (places, why, across) => `Located from a place name only, at the centre of the ${places}: ${why}. Scores are for that point; flooding in particular can differ a lot across ${across}, so give a street address or coordinates for each site.`;
  eq(centreNote([at(ISLAND)]), note("town, city or island", "A (Madeville)", "a city or an island"), "c325 note: an island");
  eq(centreNote([at(UNSIZED)]), note("town, city or island", "A (Madeville; the size of the island is not known)", "a city or an island"), "c325 note: an island of unknown size");
  const marked = `${UNSIZED} (state or region not matched) (another country)`;
  eq([marked.length, centreNote([at(marked)])], [78, note("town, city or island",
    "A (Madeville; the size of the island is not known; the state or region given was not matched; it is not in the country given)", "a city or an island")],
  "c325 note: the longest label, which api.js keeps whole");
  eq(centreNote([at("district centre"), at(ISLAND)]), note("town, city, district or island", "A (Madeville); A (Madeville)", "a city or an island"), "c325 note: a district and an island");
  eq(centreNote([at("city centre")]), note("town or city", "A (Madeville)", "a city"), "c325 note: with neither, today's sentence");
}

// ---------------------------------------------------------------- C: either side of 15 km, and the recorded second searches
await check("Antigua, AG: 16.2 km", { city: "Antigua", country: "AG" }, onlyRegion("Antigua, Antigua and Barbuda"), ["Antigua|ag"]);
await check("Saint Helena, SH", { city: "Saint Helena", country: "SH" }, [-15.965455, -5.702576, ISLAND], ["Saint Helena|sh"]);
await check("Rodrigues, with its second search", { city: "Rodrigues", country: "Mauritius" }, [-19.719515, 63.417594, ISLAND], ["Rodrigues|mu", "Rodrigues, Mauritius|"]);
await check("Gozo, with its second search", { city: "Gozo", country: "Malta" }, [36.046778, 14.258257, ISLAND], ["Gozo|mt", "Gozo, Malta|"]);

// ---------------------------------------------------------------- carried from c324, made: the country's own name or code
const station = made("railway", "Madeton", 30, 41.7, 44.8, { category: "railway", type: "station", address: { country: "Georgia", country_code: "ge" } });
await check("made: a town cell with a comma that begins with the country", { city: "Georgia, Atlanta", country: "Georgia" }, [41.7, 44.8, "address"], ["Georgia, Atlanta|ge"],
  { "Georgia, Atlanta|ge": [station] });
await check("made: the country's two letters as the town", { city: "GE", country: "Georgia" }, [41.7, 44.8, "address"], ["GE|ge"], { "GE|ge": [station] });

// ---------------------------------------------------------------- D: what a match with no name is called in a message (c323)
{
  const several = (text, labels) => `"${text}" matches more than one place (${labels.join("; ")}). Add the state or region, or coordinates.`;
  // c272's recorded answer: houses with no name, called "100" before
  await check("D: houses with no name are shown by number and street", { address: "100 Main Street, Kansas City", country: "US" },
    several("100 Main Street, Kansas City", ["100 Main Street, Missouri, United States", "100 Main Street, Morris County, Kansas, United States", "100 Main Street, Osage County, Kansas, United States"]),
    ["100 Main Street, Kansas City|us"]);
  const road = (lat, county) => made("road", "", 30, lat, -100, { category: "highway", type: "residential", display_name: `Main Street, ${county}, Kansas, United States`,
    address: { road: "Main Street", county, state: "Kansas", country: "United States", country_code: "us" } });
  await check("D, made: a match with no name whose full name begins with its road", { city: "Madeton", country: "US" },
    several("Madeton", ["Main Street, A County, Kansas, United States", "Main Street, B County, Kansas, United States"]), ["Madeton|us"],
    { "Madeton|us": [road(38, "A County"), road(40, "B County")] });
}
