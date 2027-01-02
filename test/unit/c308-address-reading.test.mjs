// c308: four parts of how a row without coordinates is read. A: a postal code written in full ("LV-1010") is searched with its
// letters joined on. B: a State, Province or Region cell that only stands for "nothing" is read as empty. C: a street over a
// state line is no longer kept with no mark. D: a region's name typed alone gets the region's message where what else was found
// lies outside the region. The answers are Nominatim's, recorded (test/fixtures/nominatim-c308.json, whose notes say what it
// leaves out, and those of c230, c231, c272, c284, c287 and c305). Rows that say "made" change a recorded answer or build one.
import { readFileSync } from "node:fs";
import { cleanAssets } from "../../src/input.js";
import { locateAll, NOMINATIM } from "../../src/geocode.js";
import { eq } from "./check.mjs";

const fixture = (f) => JSON.parse(readFileSync(new URL(`../fixtures/${f}`, import.meta.url), "utf8"));
const c308 = fixture("nominatim-c308.json");
eq(Object.entries(c308._same).filter(([, to]) => !Array.isArray(c308[to])), [], "c308 fixture: every answer named as the same is in the file");
for (const [key, to] of Object.entries(c308._same)) c308[key] = c308[to];
const recorded = Object.assign({}, ...["c230", "c231", "c272", "c284", "c287", "c305"].map((n) => fixture(`nominatim-${n}.json`)), c308);   // the later wins

// a row as the server cleans it
const row = (cells) => cleanAssets([{ name: "A", ...cells }]).assets[0];

// locateAll with the search stubbed: "q|countrycodes"; a search that is neither recorded nor made gives an empty answer.
// `want` is a problem text, or [latitude, longitude, precision]; `searches` is every search, in order.
const most = { state: 0, none: 0 };   // the most searches any one row asked for, with a state and without
const check = async (what, cells, want, searches, made) => {
  const asset = row(cells), answers = { ...recorded, ...made }, asked = [], realFetch = globalThis.fetch, gap = NOMINATIM.gapMs;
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
  eq([l ? [l.latitude, l.longitude, l.precision] : asset.problem, asked], [want, searches], `c308 ${what}`);
};

const STREET = "street or district";
const GONE = " (address not found)";
const NOT_FOUND = "Address not found. Check it, or add latitude and longitude.";
const noCode = (text) => `No postal code was found for "${text}". Check it, or add the country, the town or coordinates.`;
const onlyRegion = (name) => `Only found as a region (${name}). Add a fuller address or coordinates.`;

// ---------------------------------------------------------------- A: a postal code written in full, with no town
// the two letters, the code, the text searched for both forms, and the point
const CODES = [
  ["LV", "1010", "LV1010", [56.958306, 24.112163]],
  ["LV", "3001", "LV3001", [56.639006, 23.730149]],
  ["LV", "5401", "LV5401", [55.887897, 26.506657]],
  ["MD", "2001", "MD2001", [47.016026, 28.845315]],
  ["MD", "2012", "MD2012", [47.022767, 28.833132]],
  ["MD", "3100", "MD3100", [47.762578, 27.916545]],
  ["AD", "500", "AD500", [42.496765, 1.507335]],
  ["AI", "2640", "AI2640", [18.228138, -63.047044]],
  ["BB", "11000", "BB11000", [13.089252, -59.609043]],
  ["KY", "1-1201", "KY1-1201", [19.334087, -81.37954]],
  ["LC", "04 101", "LC04 101", [14.008265, -60.987687]],
  ["VC", "0100", "VC0100", [13.152862, -61.22409]],
  ["VG", "1110", "VG1110", [18.431729, -64.601575]],
];
for (const [letters, code, joined, point] of CODES) {
  for (const gap of ["-", " "]) {
    await check(`${letters}${gap}${code} with ${letters}`, { postcode: `${letters}${gap}${code}`, country: letters }, [...point, STREET], [`${joined}|${letters.toLowerCase()}`]);
  }
}
const RIGA = [56.958306, 24.112163, STREET];
await check("LV-1010 with Latvia", { postcode: "LV-1010", country: "Latvia" }, RIGA, ["LV1010|lv"]);
await check("LV - 1010", { postcode: "LV - 1010", country: "LV" }, RIGA, ["LV1010|lv"]);

// ---- with the town
await check("LV-1010, Riga (worked example 1)", { postcode: "LV-1010", city: "Riga", country: "LV" }, RIGA, ["LV1010, Riga|lv"]);
await check("MD-2001, Chisinau", { postcode: "MD-2001", city: "Chisinau", country: "MD" }, [47.016026, 28.845315, STREET], ["MD2001, Chisinau|md"]);
await check("BB-11000, Bridgetown", { postcode: "BB-11000", city: "Bridgetown", country: "BB" }, [13.089252, -59.609043, STREET], ["BB11000, Bridgetown|bb"]);
await check("AD-500, Andorra la Vella", { postcode: "AD-500", city: "Andorra la Vella", country: "AD" }, [42.496765, 1.507335, STREET], ["AD500, Andorra la Vella|ad"]);
await check("LC-04 101, Castries", { postcode: "LC-04 101", city: "Castries", country: "LC" }, [14.008265, -60.987687, STREET], ["LC04 101, Castries|lc", "Castries|lc"]);
// known limits: beside these three capitals the service leaves the code out, so the row goes to the town's centre, marked
for (const [code, joined, town, cc, lat, lon] of [
  ["VG-1110", "VG1110", "Road Town", "VG", 18.425766, -64.623091],
  ["AI-2640", "AI2640", "The Valley", "AI", 18.214586, -63.051776],
  ["VC-0100", "VC0100", "Kingstown", "VC", 13.156186, -61.227962],
]) await check(`known limit: ${code}, ${town}`, { postcode: code, city: town, country: cc }, [lat, lon, `town centre${GONE}`],
  [`${joined}, ${town}|${cc.toLowerCase()}`, `${town}|${cc.toLowerCase()}`]);

// ---- still refused, or the text not changed
await check("LV-9999, no town (worked example 2)", { postcode: "LV-9999", country: "Latvia" }, NOT_FOUND, ["LV9999|lv", "LV9999, Latvia|"]);
await check("made: LV-1010 with a returned LV-1011", { postcode: "LV-1010", country: "LV" }, NOT_FOUND, ["LV1010|lv"],
  { "LV1010|lv": [{ ...recorded["LV1010|lv"][0], address: { ...recorded["LV1010|lv"][0].address, postcode: "LV-1011" } }] });
await check("LV-1010 with no country: the text is not changed", { postcode: "LV-1010" }, noCode("LV-1010"), ["LV-1010|"]);
await check("made, empty: LV-1010 with EE: the text is not changed", { postcode: "LV-1010", country: "EE" }, NOT_FOUND, ["LV-1010|ee", "LV-1010, EE|"]);
await check("made, empty: SE-111 22 with SE: the text is not changed", { postcode: "SE-111 22", country: "SE" }, NOT_FOUND, ["SE-111 22|se", "SE-111 22, SE|"]);
await check("LV-1010 in an Address column: the text is not changed", { address: "LV-1010", country: "LV" },
  '"LV-1010" matches more than one place (TP 1010, Latvia; Transformatoru apakšstacija TP-1010, Latvia). Add the state or region, or coordinates.', ["LV-1010|lv"]);

// ---------------------------------------------------------------- B: a state cell that says nothing
for (const cell of ["-", "--", ".", "?", "N/A", "NA", "n.a.", "#N/A", "Not applicable", "not available", "None", "(unknown)", "TBC", "T.B.D."]) {
  const a = row({ city: "Boston", country: "US", state: cell });
  eq(["state" in a, "state_name_only" in a], [false, false], `c308 the state cell "${cell}" is read as empty`);
}
const BOSTON = [42.358834, -71.05783, "city centre"];
await check("Boston with the state N/A: no mark, one search (worked example 3)", { city: "Boston", state: "N/A", country: "US" }, BOSTON, ["Boston|us"]);
await check("Sutton with the state - (worked example 4)", { city: "Sutton", state: "-", country: "UK" },
  '"Sutton" matches more than one place (London Borough of Sutton, England, United Kingdom; Sutton Coldfield, England, United Kingdom). Add the state or region, or coordinates.',
  ["Sutton|gb"]);
{
  const a = row({ city: "Newport", state: "N/A", region: "Kentucky", country: "US" });
  eq([a.state, a.state_name_only], ["Kentucky", true], "c308 a placeholder State with a filled Region gives the region");
}

// ---- "NA" is a real code in six countries, and is kept under State or Province
const LAFIA = [8.496046, 8.514764, "city centre"];
for (const [country, searches] of [["Nigeria", ["Lafia|ng", "Lafia, NA|ng"]], ["NG", ["Lafia|ng", "Lafia, NA|ng"]], ["", ["Lafia|", "Lafia, NA|"]]]) {
  await check(`Lafia with NA and the country "${country}" (worked example 5)`, { city: "Lafia", state: "NA", country }, LAFIA, searches);
}
for (const [town, cc, country, lat, lon, precision] of [
  ["Naftalan", "az", "Azerbaijan", 40.506436, 46.821245, "town centre"],
  ["Pamplona", "es", "Spain", 42.818199, -1.644009, "city centre"],
  ["Najaf", "iq", "Iraq", 32.001023, 44.329993, "city centre"],
  ["Nabatieh", "lb", "Lebanon", 33.381203, 35.482535, "city centre"],
  ["Pozzuoli", "it", "Italy", 40.822643, 14.121911, "town centre"],
]) await check(`${town} with NA: one search, no mark`, { city: town, state: "NA", country }, [lat, lon, precision], [`${town}|${cc}`]);
for (const [cells, want, what] of [
  [{ state: "n.a.", country: "Nigeria" }, "n.a.", "n.a. with Nigeria is kept"],
  [{ state: "N/A", country: "Nigeria" }, undefined, "N/A with Nigeria is empty"],
  [{ state: "NA", country: "Italia" }, "NA", "NA with a country that is not read is kept"],
  [{ state: "NA", country: "Hong Kong" }, "NA", "NA with Hong Kong is kept"],
  [{ province: "", state: "NA", country: "Puerto Rico" }, "NA", "NA with Puerto Rico is kept"],
  [{ state: "NA", country: "US" }, undefined, "NA with US is empty"],
  [{ region: "NA", country: "Nigeria" }, undefined, "NA under Region is empty"],
  [{ region: "NA" }, undefined, "NA under Region with no country is empty"],
  [{ state: "Nevada", country: "US" }, "Nevada", "Nevada is kept"],
  [{ state: "NE", country: "US" }, "NE", "NE is kept"],
  [{ state: "Nagaland", country: "India" }, "Nagaland", "Nagaland is kept"],
]) eq(row({ city: "Madeton", ...cells }).state, want, `c308 ${what}`);
// only the State, Province or Region cell is read this way
for (const cell of ["N/A", "None"]) {
  eq([row({ address: "1 Made Road", city: cell }).city, row({ city: "Boston", country: cell }).country, row({ city: "Boston", postcode: cell }).postcode],
    [cell, cell, cell], `c308 "${cell}" as a town, a country or a postal code is left as it is`);
}

// ---------------------------------------------------------------- C: a street over a state line (made streets)
const US = { country: "United States", country_code: "us" };
const town = (name, state, code, lat, lon, box) => ({ lat: String(lat), lon: String(lon), category: "boundary", type: "administrative", place_rank: 16, importance: 0.5, addresstype: "city", name,
  display_name: `${name}, ${state}, United States`, boundingbox: (box || [lat - 0.02, lat + 0.02, lon - 0.02, lon + 0.02]).map(String), address: { city: name, state, "ISO3166-2-lvl4": code, ...US } });
const road = (lat, lon, city, state, code, importance = 0.05) => ({ lat: String(lat), lon: String(lon), category: "highway", type: "residential", place_rank: 26, importance,
  addresstype: "road", name: "Made Road", display_name: `Made Road, ${city}, ${state}, United States`, address: { road: "Made Road", city, state, ...(code && { "ISO3166-2-lvl4": code }), ...US } });
const kansas = { address: "1 Made Road", city: "Kansas City", state: "MO", country: "US" };
await check("made: the only street is in Kansas for a row that says MO (worked example 6)", kansas, [39.100105, -94.578142, `city centre${GONE}`],
  ["1 Made Road, Kansas City|us", "Kansas City, MO|us", "1 Made Road, Kansas City, MO|us"], { "1 Made Road, Kansas City|us": [road(39.11, -94.64, "Kansas City", "Kansas", "US-KS", 0.2)] });
{
  const at = 40.1 + 29.9 / 111.195;
  await check("made: a street 29.9 km over the border that names the town", { address: "1 Made Road", city: "Madeton", state: "KY", country: "US" }, [40.05, -80.05, `city centre${GONE}`],
    ["1 Made Road, Madeton|us", "Madeton, KY|us", "1 Made Road, Madeton, KY|us"],
    { "Madeton, KY|us": [town("Madeton", "Kentucky", "US-KY", 40.05, -80.05, [40, 40.1, -80.1, -80])], "1 Made Road, Madeton|us": [road(at, -80.05, "Madeton", "Ohio", "US-OH")],
      "Madeton|us": [town("Madeton", "Ohio", "US-OH", at, -80.05)] });
}
// with either code missing the two can't be told apart by it, and the street stays as before
await check("made: the street has no first-level code", kansas, [39.11, -94.64, "street (house number not found)"], ["1 Made Road, Kansas City|us", "Kansas City, MO|us", "Kansas City|us"],
  { "1 Made Road, Kansas City|us": [road(39.11, -94.64, "Kansas City", "Kansas", null, 0.2)] });
await check("made: the town in the state has no first-level code", { ...kansas, state: "Missouri" }, [39.11, -94.64, "street (house number not found)"],
  ["1 Made Road, Kansas City|us", "Kansas City, Missouri|us", "Kansas City|us"], {
    "1 Made Road, Kansas City|us": [road(39.11, -94.64, "Kansas City", "Kansas", "US-KS", 0.2)],
    "Kansas City, Missouri|us": recorded["Kansas City, MO|us"].map(({ address: { "ISO3166-2-lvl4": _, ...address }, ...match }) => ({ ...match, address })),
  });

// ---------------------------------------------------------------- D: a region's name typed alone
const M1 = onlyRegion("Mount Lebanon Governorate, Lebanon");
const M2 = onlyRegion("Mississippi, United States");
// the table of rows, with the name in the town column
for (const [name, country, want, searches] of [
  ["Mississippi", "US", M2, ["Mississippi|us"]],
  ["Colorado", "US", onlyRegion("Colorado, United States"), ["Colorado|us"]],
  ["Mount Lebanon", "Lebanon", M1, ["Mount Lebanon|lb"]],
  ["Denali", "US", [63.069115, -151.006239, STREET], ["Denali|us"]],
  // a mountain mass 57.8 km from its point to its farthest corner, inside the region of its name: refused since c325
  ["Kilimanjaro", "TZ", onlyRegion("Kilimanjaro, Northern Zone, Tanzania"), ["Kilimanjaro|tz"]],
  ["Orchard", "Singapore", [1.303121, 103.831376, "address"], ["Orchard|sg"]],
  ["Boon Lay", "Singapore", [1.33855, 103.705812, "address"], ["Boon Lay|sg"]],
  ["Luxembourg", "Luxembourg", [49.611277, 6.129799, "city centre"], ["Luxembourg|lu"]],
  ["Salzburg", "Austria", [47.798135, 13.046481, "city centre"], ["Salzburg|at"]],
  ["Quebec", "Canada", [46.813743, -71.208406, "city centre"], ["Quebec|ca"]],
  ["Cluj", "Romania", [46.769379, 23.589954, "city centre"], ["Cluj|ro"]],
  ["Tuscany", "Italy", onlyRegion("Tuscany, Italy"), ["Tuscany|it"]],
  ["Bavaria", "Germany", onlyRegion("Bavaria, Germany"), ["Bavaria|de"]],
  ["Normandy", "France", onlyRegion("Normandy, Metropolitan France, France"), ["Normandy|fr"]],
  ["Kakheti", "Georgia", onlyRegion("Kakheti, Georgia"), ["Kakheti|ge"]],
  ["Singapore", "Singapore", [1.289918, 103.851907, "city centre"], ["Singapore|sg"]],
  ["Victoria", "UK", [51.495053, -0.144845, "address"], ["Victoria|gb"]],
  // placed at one point until c318, which refuses them
  ["Kent", "UK", onlyRegion("Kent, England, United Kingdom"), ["Kent|gb"]],
  ["Isle of Wight", "UK", onlyRegion("Isle of Wight, England, United Kingdom"), ["Isle of Wight|gb"]],
  ["Jura", "France", onlyRegion("Jura, Bourgogne – Franche-Comté, Metropolitan France, France"), ["Jura|fr"]],
]) await check(`a town alone: ${name}, ${country}`, { city: name, country }, want, searches);
await check("an address that is a name alone: Mississippi, US", { address: "Mississippi", country: "US" }, M2, ["Mississippi|us"]);
await check("an address that is a name alone: Mount Lebanon", { address: "Mount Lebanon", country: "Lebanon" }, M1, ["Mount Lebanon|lb"]);
// with a state: the state's step finds no town, and no one match, and leaves the message as it is
await check("Mississippi with MS, the town column", { city: "Mississippi", state: "MS", country: "US" }, M2, ["Mississippi|us", "Mississippi, MS|us"]);
await check("Mississippi with MS, the address", { address: "Mississippi", state: "MS", country: "US" }, M2, ["Mississippi|us", "Mississippi, MS|us"]);
// made: the search with the state answers with one village in the governorate. With no place found first to hold it to, it is
// not taken
await check("made: Mount Lebanon in the address with the state JL, and one village in the state", { address: "Mount Lebanon", state: "JL", country: "Lebanon" }, M1,
  ["Mount Lebanon|lb", "Mount Lebanon, JL|lb"], { "Mount Lebanon, JL|lb": [{ lat: "33.9", lon: "35.6", category: "boundary", type: "administrative", place_rank: 16, importance: 0.2,
    addresstype: "village", name: "Madeville", display_name: "Madeville, Mount Lebanon Governorate, Lebanon (made)", boundingbox: ["33.88", "33.92", "35.58", "35.62"],
    address: { village: "Madeville", state: "Mount Lebanon Governorate", "ISO3166-2-lvl4": "LB-JL", country: "Lebanon", country_code: "lb" } }] });

// ---- made from a recorded answer
const [range, governorate] = recorded["Mount Lebanon|lb"];
await check("made: the governorate alone", { city: "Mount Lebanon", country: "Lebanon" }, M1, ["Mount Lebanon|lb"], { "Mount Lebanon|lb": [governorate] });
await check("made: a town Mount Lebanon at the range's point, outside the governorate's box, is used", { city: "Mount Lebanon", country: "Lebanon" }, [34.29, 36.092, "town centre"],
  ["Mount Lebanon|lb"], { "Mount Lebanon|lb": [range, governorate, { lat: range.lat, lon: range.lon, category: "place", type: "town", place_rank: 18, importance: 0.4,
    addresstype: "town", name: "Mount Lebanon", display_name: "Mount Lebanon, North Governorate, Lebanon (made)", address: { town: "Mount Lebanon", country: "Lebanon", country_code: "lb" } }] });
await check("made: a station that weighs more than the city Salzburg, just south of its box, is kept", { city: "Salzburg", country: "Austria" }, [47.74, 13.046, "address"],
  ["Salzburg|at"], { "Salzburg|at": [recorded["Salzburg|at"][0], { lat: "47.74", lon: "13.046", category: "railway", type: "station", place_rank: 30, importance: 0.8,
    addresstype: "railway", name: "Salzburg", display_name: "Salzburg station, Austria (made)", address: { country: "Austria", country_code: "at" } }] });

// ---- untouched: not a name alone, or coordinates
await check("made: 1 Mount Lebanon", { address: "1 Mount Lebanon", country: "Lebanon" }, [34.29, 36.092, STREET], ["1 Mount Lebanon|lb"], { "1 Mount Lebanon|lb": [range, governorate] });
await check("made: Mount Lebanon with the town Beirut", { address: "Mount Lebanon", city: "Beirut", country: "Lebanon" }, NOT_FOUND, ["Mount Lebanon, Beirut|lb", "Beirut|lb"],
  { "Mount Lebanon, Beirut|lb": [range, governorate] });
await check("with coordinates, no search", { city: "Mount Lebanon", country: "Lebanon", latitude: "33.9", longitude: "35.6" }, [33.9, 35.6, "coordinates"], []);

eq(most, { state: 3, none: 2 }, "c308: at most two searches for these rows with no state, and three with one");
