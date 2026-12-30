// c284: in nine countries the address service writes the country's two letters in front of a postal code (LV-1010 for
// 1010). A cell without them is the row's code where the row gives that country. The answers are Nominatim's, recorded
// (test/fixtures/nominatim-c284.json, and c230's and c231's for SW1A 1AA and 75008). Answers built here are made, not
// recorded, and so is a recorded answer given to a search it did not come from.
import { readFileSync } from "node:fs";
import { mapHeaders, cleanAssets } from "../../src/input.js";
import { locateAll, NOMINATIM } from "../../src/geocode.js";
import { eq } from "./check.mjs";

const fixture = (f) => JSON.parse(readFileSync(new URL(`../fixtures/${f}`, import.meta.url), "utf8"));
const recorded = { ...fixture("nominatim-c230.json"), ...fixture("nominatim-c231.json"), ...fixture("nominatim-c284.json") };

// a row of a file, its headers read as the upload box reads them and the row cleaned as the server cleans it
const row = (code, city, country, header = "Postcode") => {
  const cells = ["A", city, country, code];
  const map = mapHeaders(["Name", "City", "Country", header], [cells]);
  return cleanAssets([Object.fromEntries(Object.entries(map).map(([field, i]) => [field, cells[i]]))]).assets[0];
};

// locateAll with the search stubbed: "q|countrycodes"; a search that is neither recorded nor made gives an empty answer.
// `want` is a problem text, or [latitude, longitude, precision, place found]; `searches` is every search, in order.
const check = async (asset, want, searches, what, made) => {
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
  const l = asset.location;
  eq([l ? [l.latitude, l.longitude, l.precision, l.found_as] : asset.problem, asked], [want, searches], `c284 ${what}`);
};

const NOT_FOUND = "Address not found. Check it, or add latitude and longitude.";
const noCode = (text) => `No postal code was found for "${text}". Check it, or add the country, the town or coordinates.`;
const MARK = " (address not found)";
const STREET = "street or district";
const RIGA_CODE = "LV-1010, Centra apkaime, Riga, Latvia";
const RIGA_CENTRE = [56.949398, 24.105185, `city centre${MARK}`, "Riga, Latvia"];
// a made postal code match
const codeMatch = (code, cc, country, lat = 10, lon = 10, address = {}) => ({ lat: String(lat), lon: String(lon), category: "place", type: "postcode",
  addresstype: "postcode", place_rank: 21, importance: 0.12, name: code, display_name: `${code}, ${country} (made)`, address: { postcode: code, ...address, country, country_code: cc } });

// ---- Latvia: by the code of the country and by its name, with and without the town
for (const header of ["Postcode", "Postal code"]) {
  await check(row("1010", "", "LV", header), [56.958317, 24.112186, STREET, RIGA_CODE], ["1010|lv"], `1010, LV, under ${header} (worked example 1)`);
}
await check(row("1010", "Riga", "LV"), [56.958306, 24.112163, STREET, RIGA_CODE], ["1010, Riga|lv"], "1010, Riga, LV (worked example 2)");
// from c287 the search knows the name Latvia, as it knows the other names of these nine countries, and is limited to the country
await check(row("1010", "", "Latvia"), [56.958317, 24.112186, STREET, RIGA_CODE], ["1010|lv"], "1010, Latvia (worked example 3)");
await check(row("1010", "Riga", "Latvia"), [56.958306, 24.112163, STREET, RIGA_CODE], ["1010, Riga|lv"], "1010, Riga, Latvia");

// ---- the other eight countries, by their code and with no town
for (const [code, cc, lat, lon, found] of [
  ["500", "AD", 42.496765, 1.507335, "AD500, Andorra la Vella, Andorra"],
  ["2640", "AI", 18.225733, -63.049526, "AI-2640, Anguilla"],
  ["11000", "BB", 13.089252, -59.609043, "BB11000, Bridgetown, Saint Michael, Barbados"],
  ["1-1201", "KY", 19.334087, -81.37954, "KY1-1201, George Town, Cayman Islands"],
  ["04 101", "LC", 14.010326, -60.992849, "LC04 101, Castries, Saint Lucia"],
  ["2001", "MD", 47.016033, 28.845306, "MD-2001, Historical centre, Chișinău Municipality, Moldova"],
  ["0100", "VC", 13.152862, -61.22409, "VC0100, Saint George, Saint Vincent and the Grenadines"],
  ["1110", "VG", 18.431729, -64.601575, "VG1110, Tortola, British Virgin Islands"],
]) await check(row(code, "", cc), [lat, lon, STREET, found], [`${code}|${cc.toLowerCase()}`], `${code}, ${cc}`);
await check(row("500", "", "Andorra"), [42.496765, 1.507335, STREET, "AD500, Andorra la Vella, Andorra"], ["500|ad"], "500, Andorra (c287's worked example 4)");
for (const country of ["St Vincent and the Grenadines", "St. Vincent and the Grenadines"]) {
  await check(row("0100", "", country), [13.152862, -61.22409, STREET, "VC0100, Saint George, Saint Vincent and the Grenadines"], ["0100|vc"], `0100, ${country}`);
}

// ---- with a town
const CASTRIES = [14.008265, -60.987687, STREET, "LC04 101, Castries, Saint Lucia"];
await check(row("04 101", "Castries", "LC"), CASTRIES, ["04 101, Castries|lc", "Castries|lc"], "04 101, Castries, LC (worked example 4)");
await check(row("04 101", "Castries", "St. Lucia"), CASTRIES, ["04 101, Castries|lc", "Castries|lc"], "04 101, Castries, St. Lucia");
await check(row("2001", "Chisinau", "MD"), [47.016026, 28.84531, STREET, "MD-2001, Historical centre, Chișinău Municipality, Moldova"], ["2001, Chisinau|md"],
  "2001, Chisinau, MD: a longer form of the town");
await check(row("11000", "Bridgetown", "BB"), [13.089252, -59.609043, STREET, "BB11000, Bridgetown, Saint Michael, Barbados"], ["11000, Bridgetown|bb"], "11000, Bridgetown, BB");
await check(row("1-1201", "George Town", "KY"), [19.334087, -81.37954, STREET, "KY1-1201, George Town, Cayman Islands"], ["1-1201, George Town|ky"], "1-1201, George Town, KY");

// ---- still not matched, as the CHANGELOG says: four capitals where the answer is the town alone
for (const [code, town, cc, lat, lon, found] of [
  ["500", "Andorra la Vella", "AD", 42.506939, 1.521247, "Andorra la Vella, AD500, Andorra"],
  ["2640", "The Valley", "AI", 18.214586, -63.051776, "The Valley, AI-2640, Anguilla"],
  ["0100", "Kingstown", "VC", 13.156186, -61.227962, "Kingstown, Saint George, VC0100, Saint Vincent and the Grenadines"],
  ["1110", "Road Town", "VG", 18.425766, -64.623091, "Road Town, Tortola, VG1110, British Virgin Islands"],
]) await check(row(code, town, cc), [lat, lon, `town centre${MARK}`, found], [`${code}, ${town}|${cc.toLowerCase()}`, `${town}|${cc.toLowerCase()}`], `${code}, ${town}, ${cc}: the town's centre`);

// ---- a code written in full is searched with its letters joined on (c308), with the answers recorded for those searches
const joined = fixture("nominatim-c308.json");
await check(row("LV-1010", "", "LV"), [56.958306, 24.112163, STREET, RIGA_CODE], ["LV1010|lv"], "LV-1010 written in full", { "LV1010|lv": joined["LV1010|lv"] });
await check(row("MD-2001", "", "MD"), [47.016026, 28.845315, STREET, "MD-2001, Historical centre, Chișinău Municipality, Moldova"], ["MD2001|md"], "MD-2001 written in full",
  { "MD2001|md": joined["MD2001|md"] });

// ---- still refused
const wrong = codeMatch("LV-1011", "lv", "Latvia");
await check(row("1010", "", "LV"), NOT_FOUND, ["1010|lv"], "other digits, no town", { "1010|lv": [wrong] });
await check(row("1010", "Riga", "LV"), RIGA_CENTRE, ["1010, Riga|lv", "Riga|lv"], "other digits, with the town", { "1010, Riga|lv": [wrong, recorded["Riga|lv"][0]] });
await check(row("1010", "", "EE"), NOT_FOUND, ["1010|ee", "1010, EE|"], "a match that is not in the country whose code is given", { "1010, EE|": recorded["1010|lv"] });
await check(row("1010", "", "Estonia"), NOT_FOUND, ["1010|ee", "1010, Estonia|"], "a match that is not in the country whose name is given", { "1010, Estonia|": recorded["1010|lv"] });
await check(row("1010", "", ""), noCode("1010"), ["1010|"], "no country, no town", { "1010|": recorded["1010|lv"] });
await check(row("1010", "Riga", ""), RIGA_CENTRE, ["1010, Riga|", "Riga|"], "no country, with the town",
  { "1010, Riga|": [recorded["1010|lv"][0], recorded["Riga|lv"][0]], "Riga|": recorded["Riga|lv"] });
await check(row("14", "", "GB"), NOT_FOUND, ["14|gb"], "letters that are not the country's: E14 for 14", { "14|gb": [codeMatch("E14", "gb", "United Kingdom")] });

// ---- a shorter code that stands in the cell (02108 for 02108-1234 is held by c231's test): the place found names it
await check(row("V6X 3K9", "Richmond", "CA"), [49.18, -123.13, STREET, "V6X, Canada (made)"], ["V6X 3K9, Richmond|ca"], "V6X for V6X 3K9",
  { "V6X 3K9, Richmond|ca": [codeMatch("V6X", "ca", "Canada", 49.18, -123.13, { city: "Richmond" })] });

// ---- unchanged
await check(row("LV1010", "", "LV"), [56.958317, 24.112186, STREET, RIGA_CODE], ["LV1010|lv"], "LV1010, given the answer recorded for 1010", { "LV1010|lv": recorded["1010|lv"] });
await check(row("SW1A 1AA", "", ""), [51.501338, -0.141795, STREET, null], ["SW1A 1AA|"], "SW1A 1AA alone (the recorded answer has no display name)");
await check(row("75008", "", ""), '"75008" is a postal code, and another country can have the same one. Add the country or the town, or coordinates.', ["75008|"],
  "75008 alone: codes were found");

// ---- the message where no postal code was found
await check(row("1 Made Street", "", "", "Zip"), noCode("1 Made Street"), ["1 Made Street|"], "a street in a Zip column, no town, no country",
  { "1 Made Street|": [{ lat: "10", lon: "10", category: "place", type: "house", addresstype: "place", place_rank: 30, importance: 1e-5, name: "", display_name: "a house (made)", address: {} }] });
await check(row("1 Made Street", "", "", "Address"), NOT_FOUND, ["1 Made Street|"], "an Address cell that is not found keeps its message");
