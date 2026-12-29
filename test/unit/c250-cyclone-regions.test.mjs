// c250: the North Indian and South Indian cyclone regions are Eberenz et al. (2021) Table A1's lists, a place the table does not
// list takes the global fit, and Mayotte is SI also where the country is France or missing. Nothing in NA1 moves. The
// lists below are typed from page 409 of the paper, by name, and not from src/.
// c292 changed OC: it now holds the table's 26 places, and in AFC's Oceania boxes (test/unit/c292-oceania-region.test.mjs) a site
// with no country, or France or the United Kingdom, is OC too.
import { readFileSync } from "node:fs";
import { tcRegion, windImpact, windDamageRatio, assetClass } from "../../src/impacts.js";
import { screenPortfolio, buildResult } from "../../src/screen.js";
import { Reader, GRIDS } from "../../src/grids.js";
import { fakeEnv } from "../env.mjs";
import { ok, eq } from "./check.mjs";

// the engine passes the subregion the grid holds for the country code
const sub = (iso) => (iso ? GRIDS.clim.countries.find((x) => x[0] === iso)?.[3] : undefined);
const at = (iso, where) => tcRegion(iso, sub(iso), where);
const region = (name, v_half) => ({ name, v_half });
const codesOf = (rows) => rows.map(([, c]) => c);
const notIn = (rows, name, v_half) => codesOf(rows).filter((c) => !(at(c).name === name && at(c).v_half === v_half));

// ---------------------------------------------------------------- 1. the lists of Table A1
const NI = [["Afghanistan", "AF"], ["Armenia", "AM"], ["Azerbaijan", "AZ"], ["Bahrain", "BH"], ["Bangladesh", "BD"], ["Bhutan", "BT"],
  ["Djibouti", "DJ"], ["Eritrea", "ER"], ["Ethiopia", "ET"], ["Georgia", "GE"], ["India", "IN"], ["Iran", "IR"], ["Iraq", "IQ"],
  ["Israel", "IL"], ["Jordan", "JO"], ["Kazakhstan", "KZ"], ["Kuwait", "KW"], ["Kyrgyzstan", "KG"], ["Lebanon", "LB"],
  ["Maldives", "MV"], ["Mongolia", "MN"], ["Myanmar", "MM"], ["Nepal", "NP"], ["Oman", "OM"], ["Pakistan", "PK"], ["Qatar", "QA"],
  ["Saudi Arabia", "SA"], ["Somalia", "SO"], ["Sri Lanka", "LK"], ["Syrian Arab Republic", "SY"], ["Tajikistan", "TJ"],
  ["Turkmenistan", "TM"], ["Uganda", "UG"], ["United Arab Emirates", "AE"], ["Uzbekistan", "UZ"], ["Yemen", "YE"]];
const SI = [["Comoros", "KM"], ["Democratic Republic of the Congo", "CD"], ["Eswatini", "SZ"], ["Madagascar", "MG"], ["Malawi", "MW"],
  ["Mali", "ML"], ["Mauritius", "MU"], ["Mozambique", "MZ"], ["South Africa", "ZA"], ["United Republic of Tanzania", "TZ"], ["Zimbabwe", "ZW"]];
const OTHERS = [
  ["NA2", 89.2, [["Canada", "CA"], ["United States of America", "US"]]],
  ["WP1", 66.4, [["Cambodia", "KH"], ["Indonesia", "ID"], ["Lao People's Democratic Republic", "LA"], ["Malaysia", "MY"], ["Thailand", "TH"], ["Viet Nam", "VN"]]],
  ["WP2", 188.4, [["Philippines", "PH"]]],
  ["WP3", 112.8, [["Mainland China", "CN"]]],
  ["WP4", 190.5, [["Hong Kong", "HK"], ["Japan", "JP"], ["Republic of Korea", "KR"], ["Macao", "MO"], ["Taiwan", "TW"]]],
];
eq([NI.length, SI.length, ...OTHERS.map(([, , rows]) => rows.length)], [36, 11, 2, 6, 1, 1, 5], "c250: the counts Table A1 prints");
const allCodes = [...NI, ...SI, ...OTHERS.flatMap(([, , rows]) => rows)].map(([, c]) => c);
eq(new Set(allCodes).size, allCodes.length, "c250: no code is in two of the typed rows");
eq(notIn(NI, "NI", 70.8), [], "c250: every place of the paper's NI row is NI at 70.8");
eq(notIn(SI, "SI", 52.4), [], "c250: every place of the paper's SI row is SI at 52.4");
for (const [name, v_half, rows] of OTHERS) eq(notIn(rows, name, v_half), [], `c250: every place of the paper's ${name} row is ${name} at ${v_half}`);

// ---------------------------------------------------------------- 2. places the table does not list
const UNLISTED = ["KP", "SG", "BN", "RE", "SC", "BR", "KE", "NG", "GB", "RU", "FR", "", null];
eq(UNLISTED.filter((c) => !(at(c).name === "ROW" && at(c).v_half === 110.1)), [], "c250: unlisted places and no code take the global fit at 110.1");
eq(at("YT"), region("SI", 52.4), "c250: Mayotte is SI by AFC's exception");

// ---------------------------------------------------------------- 3. nothing in NA1 moves; OC is the table's row (c292)
const NA1_KEPT = ["AI", "AG", "AW", "BS", "BB", "BZ", "BM", "KY", "CR", "CU", "DM", "DO", "SV", "GD", "GT", "HT", "HN", "JM", "MX", "MS",
  "NI", "PA", "PR", "KN", "LC", "VC", "SX", "TT", "TC", "VG", "VI"];
const NA1_ALSO = ["CW", "MF", "BL"];                                                       // not in the table; NA1 on main by subregion
const ROW_KEPT = ["AR", "BO", "CV", "CL", "CO", "EC", "FK", "GF", "GP", "GY", "MQ", "PY", "PE", "SH", "SR", "UY", "VE", "BQ"];
const OC_ROW = ["AU", "NZ", "FJ", "VU", "NC", "SB", "TO", "WS", "PF", "CK", "NU", "TV", "KI", "FM", "MH", "PW", "GU", "MP", "AS", "WF",
  "NF", "NR", "PG", "PN", "TK", "TL"];                                                      // the last six since c292
eq([NA1_KEPT.length + 17, OC_ROW.length], [48, 26], "c250: the typed NA1 and OC codes cover Table A1's 48 and 26 places");
const moved = (codes, name, v_half) => codes.filter((c) => !(at(c).name === name && at(c).v_half === v_half));
eq(moved([...NA1_KEPT, ...NA1_ALSO], "NA1", 66.3), [], "c250: main's NA1 places stay NA1");
eq(moved(ROW_KEPT, "ROW", 110.1), [], "c250: the NA1 places main leaves at the global fit stay there");
eq(moved(OC_ROW, "OC", 64.1), [], "c250: the OC places of the table are OC (c292)");

const US_AT = [["San Juan", 18.47, -66.11], ["Charlotte Amalie", 18.34, -64.93], ["Hagatna", 13.47, 144.75], ["Saipan", 15.19, 145.75], ["Pago Pago", -14.28, -170.7]];
const FR_AT = [["Pointe-a-Pitre", 16.24, -61.53], ["Fort-de-France", 14.61, -61.07], ["Cayenne", 4.92, -52.31], ["Marigot", 18.07, -63.08],
  ["Noumea", -22.27, 166.46], ["Mata-Utu", -13.28, -176.17], ["Papeete", -17.54, -149.57]];
const NL_AT = [["Willemstad", 12.11, -68.93], ["Kralendijk", 12.15, -68.27]];
const FR_IN_BOX = ["Noumea", "Mata-Utu", "Papeete"];                                        // c292: OC where given as France
for (const [code, towns, name, v_half] of [["US", US_AT, "NA2", 89.2], ["FR", FR_AT.filter(([n]) => !FR_IN_BOX.includes(n)), "ROW", 110.1],
  ["FR", FR_AT.filter(([n]) => FR_IN_BOX.includes(n)), "OC", 64.1], ["NL", NL_AT, "ROW", 110.1]]) {
  eq(towns.filter(([, lat, lon]) => { const r = at(code, { lat, lon }); return !(r.name === name && r.v_half === v_half); }).map(([n]) => n), [],
    `c250: territory towns given as ${code} take ${name}`);
}
const NONE_IN_BOX = ["Pago Pago", ...FR_IN_BOX];                                             // c292: in the Oceania boxes
eq([...US_AT, ...FR_AT, ...NL_AT].filter(([n, lat, lon]) => tcRegion(null, undefined, { lat, lon }).name !== (NONE_IN_BOX.includes(n) ? "OC" : "ROW")).map(([n]) => n), [],
  "c250: the same towns with no code and no place take OC in the Oceania boxes and the global fit outside");

// ---------------------------------------------------------------- 4. nothing else has a region
{
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ", n = {};
  for (const a of letters) for (const b of letters) { const r = at(a + b); if (r.name !== "ROW") n[r.name] = (n[r.name] || 0) + 1; }
  const sorted = Object.fromEntries(Object.entries(n).sort(([x], [y]) => (x < y ? -1 : 1)));
  eq(sorted, { NA1: 34, NA2: 2, NI: 36, OC: 26, SI: 12, WP1: 6, WP2: 1, WP3: 1, WP4: 5 }, "c250: of all 676 two-letter codes, these have a region");
  eq(Object.values(n).reduce((s, x) => s + x, 0), 123, "c250: 123 codes in all");
}

// ---------------------------------------------------------------- 5. Somaliland and Mayotte where the code is missing or the parent's
eq(tcRegion(null, "Eastern Africa", { place: "Somaliland" }), region("NI", 70.8), "c250: a Somaliland square with no code is NI, as Somalia is");
eq([at("KE", { place: "Somaliland" }).name, at("MU", { place: "Somaliland" }).name], ["ROW", "SI"], "c250: a code keeps its own region on a Somaliland square");
{
  const inBox = [["Mamoudzou", -12.78, 45.23], ["inside south", -13.99, 45], ["inside north", -12.01, 45], ["inside west", -13, 44.01], ["inside east", -13, 45.99],
    ["south edge", -14, 45], ["north edge", -12, 45], ["west edge", -13, 44], ["east edge", -13, 46]];
  const outside = [["south", -14.01, 45], ["north", -11.99, 45], ["west", -13, 43.99], ["east", -13, 46.01], ["Saint-Denis", -20.88, 55.45], ["Paris", 48.85, 2.35]];
  for (const code of ["FR", null]) {
    const given = code || "no code";
    eq(inBox.filter(([, lat, lon]) => { const r = at(code, { lat, lon }); return !(r.name === "SI" && r.v_half === 52.4); }).map(([n]) => n), [],
      `c250: ${given} in Mayotte's box, edges included, is SI`);
    eq(outside.filter(([, lat, lon]) => at(code, { lat, lon }).name !== "ROW").map(([n]) => n), [], `c250: ${given} outside Mayotte's box takes the global fit`);
    eq(at(code).name, "ROW", `c250: ${given} with no coordinates takes the global fit`);
    eq(at(code, {}).name, "ROW", `c250: ${given} with an empty place takes the global fit`);
  }
  const mamoudzou = { lat: -12.78, lon: 45.23 };
  eq([at("KM", mamoudzou).name, at("US", mamoudzou).name], ["SI", "NA2"], "c250: in the box a country with its own code keeps it");
}

// ---------------------------------------------------------------- 6. the damage
{
  const cls = assetClass("office"), winds = [0, 0, 20, 25, 30, 35, 38];                  // made-up 10-minute winds at 10 to 1000 years
  const before = windImpact(winds, { cls, vHalf: 110.1 }).ead, after = windImpact(winds, { cls, vHalf: 52.4 }).ead;
  ok(Math.abs(before - 0.0000266156) < 1e-8, `c250: expected annual damage on the global fit (${before})`);
  ok(Math.abs(after - 0.000712435) < 1e-8, `c250: expected annual damage on the SI curve (${after})`);
  // only v_half changes, so the ratio at any wind above the threshold lies between 1 and (s1/s2)^3, s = v_half - 25.7
  const limit = (s1, s2) => ((s1 - 25.7) / (s2 - 25.7)) ** 3;
  for (const [from, to] of [[110.1, 52.4], [190.5, 110.1], [110.1, 70.8], [66.4, 110.1], [52.4, 110.1]]) {
    const [lo, hi] = [Math.min(1, limit(from, to)), Math.max(1, limit(from, to))];
    const out = [];
    for (let w = 23; w <= 80; w++) {
      const r = windDamageRatio(w / 0.88, to) / windDamageRatio(w / 0.88, from);
      if (!(r >= lo && r <= hi)) out.push([w, r]);
    }
    eq(out, [], `c250: damage from v_half ${from} to ${to} moves within the exact limit ${limit(from, to).toFixed(4)}`);
  }
}

// ---------------------------------------------------------------- 7. through the engine
// GitHub's test run holds only the tiles round the samples and test/points.json, so Kampala and Chitipa stand in for NI and SI on
// every run; the others are checked where their tile is present.
{
  const env = fakeEnv(), reader = new Reader(env);
  const hasTile = async ([, lat, lon]) => {
    const { r, c } = Reader.cell(GRIDS.clim, lat, lon);
    return !!(await reader.tile("clim", Math.floor(r / GRIDS.clim.tile), Math.floor(c / GRIDS.clim.tile)));
  };
  // name, latitude, longitude, country typed, wind region, v_half, country code
  const ALWAYS = [["Kampala", 0.35, 32.58, "", "NI", 70.8, "UG"], ["Chitipa", -9.7, 33.27, "", "SI", 52.4, "MW"]];
  const WHERE_PRESENT = [["Chabahar", 25.29, 60.64, "", "NI", 70.8, "IR"], ["Dibba", 25.62, 56.27, "", "NI", 70.8, "AE"],
    ["Chipinge", -20.19, 32.62, "", "SI", 52.4, "ZW"], ["Mamoudzou", -12.78, 45.23, "FR", "SI", 52.4, "FR"],
    ["San Juan", 18.47, -66.11, "United States", "NA2", 89.2, "US"], ["Berbera", 10.43, 45.01, "", "NI", 70.8, null]];   // Somaliland: no code
  const present = [], skipped = [];
  for (const p of ALWAYS) ok(await hasTile(p), `c250: ${p[0]} is on a tile GitHub's test run has`);
  for (const p of WHERE_PRESENT) ((await hasTile(p)) ? present : skipped).push(p);
  const points = [...ALWAYS, ...present];
  const run = await screenPortfolio(points.map(([name, latitude, longitude, country]) => ({ name, latitude, longitude, ...(country && { country }) })), env, {});
  const full = buildResult(run, "2026-12-26").full.assets;
  eq(full.map((a) => [a.name, a.region?.wind_region, a.region?.v_half, a.country_code]), points.map(([name, , , , wind, v_half, code]) => [name, wind, v_half, code]),
    "c250: the engine gives each place its region and keeps its country code");
  if (skipped.length) console.log(`     c250: not checked, no climate tile in this run: ${skipped.map((p) => p[0]).join("; ")}`);}

// ---------------------------------------------------------------- 8. the words
{
  const doc = readFileSync(new URL("../../docs/METHODOLOGY.md", import.meta.url), "utf8");
  const section = doc.slice(doc.indexOf("\n## 5."), doc.indexOf("\n## 6.")).replace(/\s+/g, " ");
  const bullets = section.slice(section.indexOf("**Which region a site is in"), section.indexOf("**How firm the regional fits are"));
  ok(bullets.includes("Table A1"), "c250: METHODOLOGY section 5 names Table A1");
  const LEFT_NA1 = ["Argentina", "Bolivia", "Cabo Verde", "Chile", "Colombia", "Ecuador", "Falkland Islands", "French Guiana", "Guadeloupe", "Guyana",
    "Martinique", "Paraguay", "Peru", "Saint Helena", "Suriname", "Uruguay", "Venezuela"];
  eq(LEFT_NA1.length, 17, "c250: 17 places of NA1 are still not as the paper lists them (the 6 of OC are since c292)");
  eq([...LEFT_NA1, "Mayotte", "Reunion", "North Korea"].filter((n) => !bullets.includes(n)), [], "c250: METHODOLOGY names them, Mayotte, Reunion and North Korea");
}
