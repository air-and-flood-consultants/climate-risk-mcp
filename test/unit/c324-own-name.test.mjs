// c324: where the name typed as the town is that of the country given ("Jersey" with Jersey), no town abroad is looked for,
// so the row is read as it is with the country's two-letter code. The answers are Nominatim's, recorded
// (test/fixtures/nominatim-c324.json, whose notes say how they were read, and those of c230, c231, c272, c284, c287, c305,
// c308 and c318). Rows that say "made" change a recorded answer or build one.
import { readFileSync } from "node:fs";
import { cleanAssets } from "../../src/input.js";
import { locateAll, NOMINATIM } from "../../src/geocode.js";
import { screenPortfolio } from "../../src/screen.js";
import { fakeEnv } from "../env.mjs";
import { eq, ok } from "./check.mjs";

const fixture = (f) => JSON.parse(readFileSync(new URL(`../fixtures/${f}`, import.meta.url), "utf8"));
const c308 = fixture("nominatim-c308.json");
for (const [key, to] of Object.entries(c308._same)) c308[key] = c308[to];
const recorded = Object.assign({}, ...["c230", "c231", "c272", "c284", "c287", "c305"].map((n) => fixture(`nominatim-${n}.json`)), c308,
  fixture("nominatim-c318.json"), fixture("nominatim-c324.json"));   // the later wins

// Runs `f` with the search stubbed: "q|countrycodes"; a search that is neither recorded nor made gives an empty answer, and a
// made answer of null is a failed search. Returns what `f` gave and every search in order.
const stubbed = async (made, f) => {
  const answers = { ...recorded, ...made }, asked = [], realFetch = globalThis.fetch, gap = NOMINATIM.gapMs;
  globalThis.fetch = async (url) => {
    const u = new URL(String(url));
    const key = `${u.searchParams.get("q")}|${u.searchParams.get("countrycodes") || ""}`;
    asked.push(key);
    if (answers[key] === null) return new Response("", { status: 500 });
    return new Response(JSON.stringify(answers[key] || []), { headers: { "content-type": "application/json" } });
  };
  NOMINATIM.gapMs = 0;
  try {
    return [await f(), asked];
  } finally {
    globalThis.fetch = realFetch;
    NOMINATIM.gapMs = gap;
  }
};
// locateAll on one row, cleaned as the server does it: [the message, or latitude, longitude and precision; the searches]
const run = async (cells, made) => {
  const asset = cleanAssets([{ name: "A", ...cells }]).assets[0];
  const [, asked] = await stubbed(made, () => locateAll([asset]));
  const l = asset.location;
  return [l ? [l.latitude, l.longitude, l.precision] : asset.problem, asked];
};
const check = async (what, cells, want, searches, made) => eq(await run(cells, made), [want, searches], `c324 ${what}`);

const ISLAND = "island centre";   // the label of a small island since c325, and a large area is refused since then
const AWAY = " (another country)";
const onlyRegion = (name) => `Only found as a region (${name}). Add a fuller address or coordinates.`;
const PALESTINE = "Only found as something larger than a town (Palestinian Territories, West Bank, Palestinian Territories). Add a fuller address or coordinates.";
const JERSEY = [49.212307, -2.1256, ISLAND], HELENA = [-15.965455, -5.702576, ISLAND];

// ---------------------------------------------------------------- 1: the country as its name and as its code give one result
for (const [name, code, want] of [
  // the rows that change, written with the name
  ["Jersey", "JE", JERSEY],
  ["Guernsey", "GG", [49.462291, -2.581202, ISLAND]],
  ["St. Helena", "SH", HELENA],
  ["Saint Helena", "SH", HELENA],
  // the rows that keep their result (Palestine is refused since c325)
  ["Palestine", "PS", PALESTINE],
  ["Dominica", "DM", onlyRegion("Dominica")],
  ["Saint Lucia", "LC", onlyRegion("Saint Lucia")],
  ["Taiwan", "TW", onlyRegion("Taiwan")],
  ["Saint Vincent", "VC", onlyRegion("Saint Vincent and the Grenadines")],
  ["Western Sahara", "EH", onlyRegion("Northern Western Sahara, Sahrawi Arab Democratic Republic")],
  ["Luxembourg", "LU", [49.611277, 6.129799, "city centre"]],
  ["Gibraltar", "GI", [36.140807, -5.354129, "city centre"]],
  ...[["Lebanon", "LB"], ["Georgia", "GE"], ["Jordan", "JO"], ["Jamaica", "JM"], ["Cuba", "CU"], ["Barbados", "BB"], ["Bermuda", "BM"], ["Montserrat", "MS"],
    ["Anguilla", "AI"], ["Nauru", "NR"], ["Grenada", "GD"], ["Niue", "NU"], ["Mauritius", "MU"], ["Cyprus", "CY"], ["Malta", "MT"], ["Iceland", "IS"],
    ["Isle of Man", "IM"]].map(([n, c]) => [n, c, onlyRegion(n)]),
  ["Pitcairn", "PN", onlyRegion("Pitcairn Islands")],
]) {
  for (const column of ["city", "address"]) {
    for (const country of [name, code]) {
      await check(`${name} in the ${column} column, with ${country}`, { [column]: name, country }, want, [`${name}|${code.toLowerCase()}`]);
    }
  }
}

// ---------------------------------------------------------------- 2: rows that must not move
const twice = (name, cc, country) => [`${name}|${cc}`, `${name}, ${country}|`];
const RIVERSIDE = "No town or district of that name in the country given (Georgia), only in another country (Riverside, Colquitt County, Georgia, United States; Riverside, Fulton County, Georgia, United States). Check the address and the country, or add coordinates.";
for (const [name, country, want, searches] of [
  ["Savannah", "Georgia", [32.079007, -81.092133, "city centre" + AWAY], twice("Savannah", "ge", "Georgia")],
  ["East Point", "Georgia", [33.679553, -84.439372, "town centre" + AWAY], twice("East Point", "ge", "Georgia")],
  ["Mount Lebanon", "Lebanon", onlyRegion("Mount Lebanon Governorate, Lebanon"), ["Mount Lebanon|lb"]],
  ["Mississippi", "US", onlyRegion("Mississippi, United States"), ["Mississippi|us"]],
  ["Colorado", "US", onlyRegion("Colorado, United States"), ["Colorado|us"]],
  ["Greenville", "Jersey", [40.70038, -74.094309, "village centre" + AWAY], twice("Greenville", "je", "Jersey")],
  ["Alderney", "GG", [49.716891, -2.197169, ISLAND], ["Alderney|gg"]],
  ["Alderney", "Guernsey", [49.716891, -2.197169, ISLAND], twice("Alderney", "gg", "Guernsey")],
  ["Rodrigues", "Mauritius", [-19.719515, 63.417594, ISLAND], twice("Rodrigues", "mu", "Mauritius")],
  ["Gozo", "Malta", [36.046778, 14.258257, ISLAND], twice("Gozo", "mt", "Malta")],
  ["Capri", "Italy", [40.548843, 14.228371, ISLAND], ["Capri|it"]],
  ["Texel", "Netherlands", [53.089372, 4.821347, ISLAND], ["Texel|nl"]],
  ["Ibiza", "Spain", [38.910072, 1.430454, "town centre"], ["Ibiza|es"]],   // the town, not the middle of the island (c325)
]) {
  for (const column of ["city", "address"]) await check(`not moved: ${name}, ${country}, in the ${column} column`, { [column]: name, country }, want, searches);
}
await check("not moved: Riverside, Georgia, the town column", { city: "Riverside", country: "Georgia" }, RIVERSIDE, twice("Riverside", "ge", "Georgia"));
await check("not moved: Riverside, Georgia, the address", { address: "Riverside", country: "Georgia" }, RIVERSIDE.replace("add coordinates", "add the town or coordinates"), twice("Riverside", "ge", "Georgia"));

// ---------------------------------------------------------------- 3: other spellings of the one country
await check("St. Helena with Saint Helena", { city: "St. Helena", country: "Saint Helena" }, HELENA, ["St. Helena|sh"]);
await check("Saint Helena with St. Helena", { city: "Saint Helena", country: "St. Helena" }, HELENA, ["Saint Helena|sh"]);
// made: the recorded answers under the small letters typed, as the service does not mind them
await check("made: jersey with JERSEY", { city: "jersey", country: "JERSEY" }, JERSEY, ["jersey|je"], { "jersey|je": recorded["Jersey|je"], "jersey|": recorded["Jersey|"] });
await check("Palestine with State of Palestine", { city: "Palestine", country: "State of Palestine" }, PALESTINE, ["Palestine|ps"]);

// ---------------------------------------------------------------- 4: with a state
await check("Jersey, Jersey, with the state Jersey", { city: "Jersey", state: "Jersey", country: "Jersey" }, JERSEY, ["Jersey|je"]);

// ---------------------------------------------------------------- 5: made rows
await check("made: the search with no limit would fail, and is not made", { city: "Jersey", country: "Jersey" }, JERSEY, ["Jersey|je"], { "Jersey|": null });
// made: another country's name, not the one given, is still looked for abroad
const lebanon = {
  "Lebanon|ge": [{ lat: "41.7", lon: "44.8", category: "highway", type: "residential", addresstype: "road", place_rank: 26, importance: 0.05, name: "Lebanon",
    display_name: "Lebanon, Georgia (made street)", address: { road: "Lebanon", country: "Georgia", country_code: "ge" } }],
  "Lebanon, Georgia|": [{ lat: "33", lon: "-84", category: "boundary", type: "administrative", addresstype: "town", place_rank: 16, importance: 0.4, name: "Lebanon",
    display_name: "Lebanon, Georgia, United States (made)", address: { town: "Lebanon", state: "Georgia", "ISO3166-2-lvl4": "US-GA", country: "United States", country_code: "us" } }],
};
for (const column of ["city", "address"]) {
  await check(`made: Lebanon with Georgia, in the ${column} column`, { [column]: "Lebanon", country: "Georgia" }, [33, -84, "town centre" + AWAY], twice("Lebanon", "ge", "Georgia"), lebanon);
}

// ---------------------------------------------------------------- 6: the country's code and the figures, on the test grids
{
  const screen = async (country) => (await stubbed({}, () => screenPortfolio([{ name: "A", city: "Jersey", country }], fakeEnv(), {})))[0].assets[0];
  const named = await screen("Jersey"), coded = await screen("JE");
  for (const [a, what] of [[named, "Jersey"], [coded, "JE"]]) {
    ok(!a.problem && !!a.overall && !!a.scores, `c324 screened with ${what}: the row is scored (${a.problem || "no problem"})`);
    eq([a.location?.latitude, a.location?.longitude, a.country_code], [JERSEY[0], JERSEY[1], "JE"], `c324 screened with ${what}: on the island, country code JE`);
  }
  ok(JSON.stringify([named.scores, named.overall]) === JSON.stringify([coded.scores, coded.overall]), "c324 screened: the same scores with Jersey as with JE");
}
