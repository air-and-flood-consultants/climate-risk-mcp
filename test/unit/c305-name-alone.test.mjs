// c305: a name given alone, with a country that only searchCode reads, is not placed at a district whose name only contains
// it, and a refusal for such a row does not say "Not found" where something was found. The answers are Nominatim's,
// recorded (test/fixtures/nominatim-c305.json, whose note says what it leaves out). Rows that say "made" change a recorded
// answer or build one.
import { readFileSync } from "node:fs";
import { cleanAssets } from "../../src/input.js";
import { locateAll, NOMINATIM } from "../../src/geocode.js";
import { eq } from "./check.mjs";

const recorded = JSON.parse(readFileSync(new URL("../fixtures/nominatim-c305.json", import.meta.url), "utf8"));

// a row as the server cleans it
const row = (address, city, country, state) => cleanAssets([{ name: "A", address, city, country, state }]).assets[0];

// locateAll with the search stubbed: "q|countrycodes"; a search that is neither recorded nor made gives an empty answer.
// `want` is a problem text, or [latitude, longitude, precision]; `searches` is every search, in order.
const most = { state: 0, none: 0 };   // the most searches any one row asked for, with a state and without
const check = async (what, asset, want, searches, made) => {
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
  const l = asset.location;
  eq([l ? [l.latitude, l.longitude, l.precision] : asset.problem, asked], [want, searches], `c305 ${what}`);
};

const AWAY = " (another country)";
const STREET = "street or district";
const NOT_FOUND = "Address not found. Check it, or add latitude and longitude.";
const NO_ANSWER = "The address search didn't respond. Try again, or add latitude and longitude.";
const noneHere = (country, labels, add = "coordinates") => `No town or district of that name in the country given (${country}), only in another country (${labels}). Check the address and the country, or add ${add}.`;
const TWO = "Riverside, Colquitt County, Georgia, United States; Riverside, Fulton County, Georgia, United States";   // told apart since c318
const M1 = noneHere("Georgia", TWO);
const M1_ADDRESS = noneHere("Georgia", TWO, "the town or coordinates");
const REGION = "Only found as a region (Kakheti, Georgia). Add a fuller address or coordinates.";
const both = (q, cc, country) => [`${q}|${cc}`, `${q}, ${country}|`];

// ---------------------------------------------------------------- the table of rows: the name in the town column
const SAVANNAH = [32.079007, -81.092133, "city centre" + AWAY];
const ARLON = [49.68346, 5.816771, "town centre" + AWAY];
const EAST_POINT = [33.679553, -84.439372, "town centre" + AWAY];
const GREENVILLE = [40.70038, -74.094309, "village centre" + AWAY];
for (const [name, country, want, searches] of [
  ["Riverside", "Georgia", M1, both("Riverside", "ge", "Georgia")],
  // a town known by a short form of its name stays where it was, with one search
  ["Esch", "Luxembourg", [49.495963, 5.985031, "town centre"], ["Esch|lu"]],
  ["Cluj", "Romania", [46.769379, 23.589954, "city centre"], ["Cluj|ro"]],
  ["Sant Julià", "Andorra", [42.466854, 1.492328, "town centre"], ["Sant Julià|ad"]],
  // the service names the district in English ("Old Riga"), so it is searched again; no town is found, and it stays
  ["Vecrīga", "Latvia", [56.947933, 24.107973, STREET], both("Vecrīga", "lv", "Latvia")],
  ["Savannah", "Georgia", SAVANNAH, both("Savannah", "ge", "Georgia")],
  ["Rome", "Georgia", [34.257038, -85.164673, "city centre" + AWAY], both("Rome", "ge", "Georgia")],
  ["Arlon", "Luxembourg", ARLON, both("Arlon", "lu", "Luxembourg")],
  ["Bastogne", "Luxembourg", [50.00231, 5.717339, "town centre" + AWAY], both("Bastogne", "lu", "Luxembourg")],
  ["East Point", "Georgia", EAST_POINT, both("East Point", "ge", "Georgia")],
  ["Greenville", "Jersey", GREENVILLE, both("Greenville", "je", "Jersey")],
  ["Kakheti", "Georgia", REGION, ["Kakheti|ge"]],
]) await check(`a town alone: ${name}, ${country}`, row("", name, country), want, searches);

// the same as an address of one part with no digit
for (const [name, cc, country, want] of [
  ["Riverside", "ge", "Georgia", M1_ADDRESS],
  ["Savannah", "ge", "Georgia", SAVANNAH],
  ["Arlon", "lu", "Luxembourg", ARLON],
  ["East Point", "ge", "Georgia", EAST_POINT],
  ["Greenville", "je", "Jersey", GREENVILLE],
]) await check(`an address that is a name alone: ${name}, ${country}`, row(name, "", country), want, both(name, cc, country));

// ---------------------------------------------------------------- the state column, after the refusal
await check("Riverside with the state Georgia: the town is looked up in the state", row("", "Riverside", "Georgia", "Georgia"),
  '"Riverside, Georgia" matches more than one place (Riverside, Colquitt County, Georgia; Riverside, Fulton County, Georgia). Add an address in the right one, or coordinates.',
  ["Riverside|ge", "Riverside, Georgia|", "Riverside, Georgia|ge"]);

// ---------------------------------------------------------------- made answers
const [colquitt, atlanta, ...hamlets] = recorded["Riverside, Georgia|"];
const saguramo = recorded["Riverside|ge"].find((r) => r.name === "Riverside Saguramo");
const second = "Riverside, Georgia|";
await check("made: Riverside Saguramo in the second answer too is still not taken", row("", "Riverside", "Georgia"), M1, both("Riverside", "ge", "Georgia"),
  { [second]: [colquitt, atlanta, ...hamlets, saguramo] });
await check("made: one district abroad, in the state the country cell names", row("", "Riverside", "Georgia"), [33.812328, -84.46743, STREET + AWAY], both("Riverside", "ge", "Georgia"),
  { [second]: [atlanta] });
await check("made: the second search fails", row("", "Riverside", "Georgia"), NO_ANSWER, both("Riverside", "ge", "Georgia"), { [second]: { error: "made" } });
{
  // one district abroad that nothing speaks for: the recorded answer without its two hamlets
  const made = { "Greenville, Jersey|": recorded["Greenville, Jersey|"].filter((r) => r.addresstype !== "hamlet") };
  const label = "Greenville, New Jersey, United States";
  await check("made: one place abroad, not spoken for, in the address", row("Greenville", "", "Jersey"), noneHere("Jersey", label, "the town or coordinates"),
    both("Greenville", "je", "Jersey"), made);
  await check("made: one place abroad, not spoken for, in the town column", row("", "Greenville", "Jersey"), noneHere("Jersey", label), both("Greenville", "je", "Jersey"), made);
}

// a region beside a street no longer stops the second search
{
  const cut = { "Viru|ee": recorded["Viru|ee"].filter((r) => r.addresstype !== "town" && r.addresstype !== "hamlet") };
  const street = [59.378338, 28.199777, "address"];
  await check("made: Viru as counties and a street, no town abroad", row("", "Viru", "Estonia"), street, both("Viru", "ee", "Estonia"), cut);
  const town = { lat: "60.5", lon: "25", category: "boundary", type: "administrative", place_rank: 16, importance: 0.5, addresstype: "town", name: "Viru",
    display_name: "Viru, Finland (made)", address: { town: "Viru", country: "Finland", country_code: "fi" } };
  await check("made: Viru as counties and a street, a town abroad", row("", "Viru", "Estonia"), [60.5, 25, "town centre" + AWAY], both("Viru", "ee", "Estonia"),
    { ...cut, "Viru, Estonia|": [town] });
}
// Known limit: a town counts under any name the service holds for it, so the town Võru is taken, not the village Viru
await check("known limit: Viru, Estonia goes to the town Võru", row("", "Viru", "Estonia"), [57.838576, 27.008651, "town centre"], ["Viru|ee"]);
// The mountain range lies outside the governorate of that name, so the row is not located (c308), with one search
await check("Mount Lebanon, Lebanon: only found as a region", row("", "Mount Lebanon", "Lebanon"),
  "Only found as a region (Mount Lebanon Governorate, Lebanon). Add a fuller address or coordinates.", ["Mount Lebanon|lb"]);

{
  const suburb = (name, cc, country, lat, lon, more = {}) => ({ lat: String(lat), lon: String(lon), category: "place", type: "suburb", addresstype: "suburb", place_rank: 19, importance: 0.3,
    name, display_name: `${name}, ${country} (made)`, address: { suburb: name, ...more, country, country_code: cc } });
  await check("made: a district abroad with a longer name is not taken", row("", "Rome", "Georgia"), [41.704663, 44.803143, "address"], both("Rome", "ge", "Georgia"),
    { "Rome, Georgia|": [suburb("Rome Heights", "us", "United States", 34, -85, { "ISO3166-2-lvl4": "US-GA" })] });
  await check('made: "Chugureti District" is Chugureti', row("", "Chugureti", "Georgia"), [41.7, 44.8, STREET], ["Chugureti|ge"],
    { "Chugureti|ge": [suburb("Chugureti District", "ge", "Georgia", 41.7, 44.8)] });
}

// ---------------------------------------------------------------- untouched: other country cells, other rows
{
  const first = recorded["Riverside|ge"];
  const kept = [41.904054, 44.773064, STREET];
  await check("GA is searched as before", row("", "Riverside", "GA"), kept, ["Riverside|ga"], { "Riverside|ga": first });
  await check("Ireland is searched as before", row("", "Riverside", "Ireland"), kept, ["Riverside|ie"], { "Riverside|ie": first });
  await check("an address with a digit is not a name alone", row("1 Riverside", "", "Georgia"), kept, ["1 Riverside|ge"], { "1 Riverside|ge": first });
  await check("an address beside a town is not a name alone", row("Riverside", "Tbilisi", "Georgia"), NOT_FOUND, ["Riverside, Tbilisi|ge", "Tbilisi|ge"],
    { "Riverside, Tbilisi|ge": first });
  await check("with coordinates, no search", cleanAssets([{ name: "A", city: "Riverside", country: "Georgia", latitude: "41.5", longitude: "44.5" }]).assets[0],
    [41.5, 44.5, "coordinates"], []);
}

eq(most, { state: 3, none: 2 }, "c305: at most two searches for these rows with no state, and three with one");
