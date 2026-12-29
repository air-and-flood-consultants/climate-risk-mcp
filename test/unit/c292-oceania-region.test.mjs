// c292: the Oceania cyclone region holds the 26 places of Eberenz et al. (2021) Table A1, and inside AFC's four Pacific boxes a site
// with no country, or given or found as France or the United Kingdom, takes it too. A United States territory given as United States
// does not move, and nothing moves at Guam or the Northern Marianas. The list below is typed from page 409, by name, and not from src/.
import { readFileSync } from "node:fs";
import { tcRegion, windImpact, windDamageRatio, assetClass } from "../../src/impacts.js";
import { screenPortfolio } from "../../src/screen.js";
import { Reader, GRIDS } from "../../src/grids.js";
import { fakeEnv } from "../env.mjs";
import { ok, eq } from "./check.mjs";

// the engine passes the subregion the grid holds for the country code
const sub = (iso) => (iso ? GRIDS.clim.countries.find((x) => x[0] === iso)?.[3] : undefined);
const region = (iso, lat, lon) => { const r = tcRegion(iso, sub(iso), { lat, lon }); return `${r.name} ${r.v_half}`; };

// ---------------------------------------------------------------- 1. the list of Table A1
const TABLE = [["American Samoa", "AS"], ["Australia", "AU"], ["Cook Islands", "CK"], ["Fiji", "FJ"], ["French Polynesia", "PF"],
  ["Guam", "GU"], ["Kiribati", "KI"], ["Marshall Islands", "MH"], ["Federated States of Micronesia", "FM"], ["Nauru", "NR"],
  ["New Caledonia", "NC"], ["New Zealand", "NZ"], ["Niue", "NU"], ["Norfolk Island", "NF"], ["northern Mariana Islands", "MP"],
  ["Palau", "PW"], ["Papua New Guinea", "PG"], ["Pitcairn", "PN"], ["Samoa", "WS"], ["Solomon Islands", "SB"], ["Timor-Leste", "TL"],
  ["Tokelau", "TK"], ["Tonga", "TO"], ["Tuvalu", "TV"], ["Vanuatu", "VU"], ["Wallis and Futuna", "WF"]];
eq([TABLE.length, new Set(TABLE.map(([, c]) => c)).size], [26, 26], "c292: the 26 places Table A1 prints for Oceania, no code twice");
eq(TABLE.filter(([, c]) => region(c) !== "OC 64.1").map(([n]) => n), [], "c292: every place of the paper's OC row is OC at 64.1");

// ---------------------------------------------------------------- 2. one site, one figure
// name, latitude, longitude, own code, parent's code
const TOWNS = [["Nuku'alofa", -21.139, -175.204, "TO"], ["Avarua", -21.21, -159.78, "CK"], ["Manihiki", -10.4, -161, "CK"],
  ["Alofi", -19.05, -169.92, "NU"], ["Funafuti", -8.5, 179.37, "TV"], ["Koror", 7.34, 134.48, "PW"], ["Palikir", 6.92, 158.16, "FM"],
  ["Mata-Utu", -13.28, -176.17, "WF", "FR"], ["Pago Pago", -14.28, -170.7, "AS", "US"], ["Noumea", -22.27, 166.46, "NC", "FR"],
  ["Papeete", -17.54, -149.57, "PF", "FR"], ["Kingston", -29.05, 167.97, "NF", "AU"], ["Adamstown", -25.07, -130.1, "PN", "GB"],
  ["Yaren", -0.55, 166.92, "NR"], ["Atafu", -8.5, -172.5, "TK", "NZ"], ["Port Moresby", -9.44, 147.18, "PG"],
  ["Dili", -8.56, 125.57, "TL"], ["Lospalos", -8.52, 127, "TL"], ["Viqueque", -8.86, 126.37, "TL"], ["Suai", -9.31, 125.26, "TL"]];
const OUTSIDE = ["Dili", "Lospalos", "Viqueque", "Suai"];       // west of every box: there the map square holds TL (part 7)
eq(TOWNS.filter(([, lat, lon, own]) => region(own, lat, lon) !== "OC 64.1").map(([n]) => n), [], "c292: each town with its own code is OC");
eq(TOWNS.filter(([n, lat, lon]) => !OUTSIDE.includes(n) && region(null, lat, lon) !== "OC 64.1").map(([n]) => n), [],
  "c292: each town in the boxes with no code is OC");
eq(TOWNS.filter(([n, lat, lon]) => OUTSIDE.includes(n) && region(null, lat, lon) !== "ROW 110.1").map(([n]) => n), [],
  "c292: the four towns of Timor-Leste are in no box, so tcRegion with no code gives the global fit there");
// Pago Pago is the one town where the parent's code is not moved: a United States territory given as United States keeps NA2
eq(TOWNS.filter(([, lat, lon, , parent]) => parent && region(parent, lat, lon) !== "OC 64.1").map(([n, lat, lon, , parent]) => `${n} as ${parent}: ${region(parent, lat, lon)}`),
  ["Pago Pago as US: NA2 89.2"], "c292: each town given as its parent is OC, but Pago Pago as United States");

// ---------------------------------------------------------------- 3. nothing moves at Guam or the Northern Marianas
{
  // AFC's own round points, which enclose each group: Guam 13 to 14 north, 144.5 to 145 east; the Northern Marianas 14 to 21
  // north, 144.5 to 146.5 east. With them the two towns.
  const corners = (s, n, w, e) => [[s, w], [s, e], [n, w], [n, e]];
  const points = [[13.47, 144.75], [15.21, 145.72], ...corners(13, 14, 144.5, 145), ...corners(14, 21, 144.5, 146.5)];
  for (const [code, want] of [[null, "ROW 110.1"], ["US", "NA2 89.2"], ["GU", "OC 64.1"], ["MP", "OC 64.1"]]) {
    eq(points.filter(([lat, lon]) => region(code, lat, lon) !== want), [], `c292: Guam and the Northern Marianas given ${code || "no code"} are ${want}`);
  }
}

// ---------------------------------------------------------------- 4. the box edges
// For each of the 16 edges: a point on it, one 0.01 degree inside and one 0.01 degree outside, where the outside is in no other box.
{
  const d = 0.01, edges = [];
  for (const [south, north, west, east, lonS, lonN, latW, latE] of [
    [2, 12, 130, 180, 135, 135, 7, 7], [-56, 12, 141, 180, 145, 145, -30, -30],
    [-56, 15, 150, 180, 160, 160, 13.5, 13.5], [-56, 5, -180, -124, -150, -150, -30, -30]]) {
    edges.push([[south, lonS], [south + d, lonS], [south - d, lonS]], [[north, lonN], [north - d, lonN], [north + d, lonN]],
      [[latW, west], [latW, west + d], [latW, west - d]], [[latE, east], [latE, east - d], [latE, east + d]]);
  }
  eq(edges.length, 16, "c292: 16 edges");
  for (const code of [null, "FR", "GB"]) {
    const name = code || "no code";
    eq(edges.flatMap(([on, inside]) => [on, inside]).filter(([lat, lon]) => region(code, lat, lon) !== "OC 64.1"), [],
      `c292: ${name} on each edge and just inside it is OC`);
    eq(edges.map(([, , out]) => out).filter(([lat, lon]) => region(code, lat, lon) !== "ROW 110.1"), [], `c292: ${name} just outside each edge takes the global fit`);
  }
  eq(edges.flat().filter(([lat, lon]) => region("US", lat, lon) !== "NA2 89.2"), [], "c292: United States keeps NA2 at the same points, inside and outside");
}

// ---------------------------------------------------------------- 5. nothing else moves
{
  const same = [["US", "Honolulu", 21.31, -157.86, "NA2 89.2"], ["US", "Miami", 25.76, -80.19, "NA2 89.2"], ["US", "San Juan", 18.47, -66.11, "NA2 89.2"],
    ["US", "Pago Pago", -14.28, -170.7, "NA2 89.2"],
    ["FR", "Paris", 48.85, 2.35, "ROW 110.1"], ["FR", "Saint-Denis", -20.88, 55.45, "ROW 110.1"], ["FR", "Mamoudzou", -12.78, 45.23, "SI 52.4"],
    ["FR", "Fort-de-France", 14.61, -61.07, "ROW 110.1"], ["FR", "Clipperton", 10.28, -109.22, "ROW 110.1"],
    ["GB", "London", 51.5, -0.12, "ROW 110.1"], ["GB", "Hamilton", 32.29, -64.78, "ROW 110.1"], ["GB", "George Town", 19.29, -81.38, "ROW 110.1"],
    [null, "Bridgetown", 13.1, -59.62, "ROW 110.1"], [null, "Willemstad", 12.11, -68.93, "ROW 110.1"], [null, "Wake", 19.3, 166.6, "ROW 110.1"],
    // in the boxes a country with any other code keeps its own region
    ["ID", "in box 1", 7, 135, "WP1 66.4"], ["PH", "in box 1", 7, 135, "WP2 188.4"], ["JP", "in box 1", 7, 135, "WP4 190.5"], ["ID", "in box 2", -5, 141.2, "WP1 66.4"]];
  eq(same.filter(([code, , lat, lon, want]) => region(code, lat, lon) !== want).map(([code, n, lat, lon]) => `${n} given ${code}: ${region(code, lat, lon)}`), [],
    "c292: nothing else moves");
  // a point with a coordinate missing is in no box: each alone and both
  const missing = [{ lat: null, lon: 170 }, { lat: -15, lon: null }, { lat: null, lon: null }, { lon: 170 }, { lat: -15 }, {}];
  for (const code of [null, "FR", "GB"]) {
    eq(missing.filter((where) => tcRegion(code, sub(code), where).name !== "ROW"), [], `c292: ${code || "no code"} with a null or missing coordinate is in no box`);
  }
  eq(tcRegion(null, undefined).name, "ROW", "c292: no code and no point takes the global fit");
}

// ---------------------------------------------------------------- 6. the damage
{
  const winds = [26.7, 31.0, 35.7, 38.8, 41.1, 43.5, 45.2];       // STORM's 10-minute winds at Nuku'alofa, 10 to 1000 years (spec, example 1)
  const run = (type, vHalf) => windImpact(winds, { cls: assetClass(type), vHalf });
  const near = (got, want, tol, msg) => ok(Math.abs(got - want) <= tol, `c292: ${msg}: got ${got}, want ${want}`);
  near(run("Office", 110.1).ead, 0.0004256, 1e-7, "expected annual damage at Nuku'alofa on the global fit");
  near(run("Office", 64.1).ead, 0.0041271, 1e-7, "the same on the OC curve");
  for (const [type, before, after] of [["Office", 0.034536, 0.420966], ["Hotel", 0.001236, 1.408073], ["Industrial", 0.063058, 3.023054]]) {
    near(run(type, 110.1).downtime_days, before, 1e-5, `${type}: downtime, days a year, on the global fit`);
    near(run(type, 64.1).downtime_days, after, 1e-5, `${type}: downtime, days a year, on the OC curve`);
  }
  // only v_half changes, so the ratio at any wind above the threshold lies between 1 and (s1/s2)^3, s = v_half - 25.7
  for (const from of [110.1, 66.4]) {
    const limit = ((from - 25.7) / (64.1 - 25.7)) ** 3, out = [];
    for (let w = 23; w <= 80; w++) {
      const r = windDamageRatio(w / 0.88, 64.1) / windDamageRatio(w / 0.88, from);
      if (!(r >= 1 && r <= limit)) out.push([w, r]);
    }
    eq(out, [], `c292: damage from v_half ${from} to 64.1 moves within the exact limit ${limit.toFixed(4)}`);
  }
}

// ---------------------------------------------------------------- 7. through the engine
// GitHub's test run holds only the tiles round the samples and test/points.json. Mata-Utu, Pago Pago and Tula share a tile it
// has; the other places are checked where their tile is present.
{
  const env = fakeEnv(), reader = new Reader(env);
  const hasTile = async ([, lat, lon]) => {
    const { r, c } = Reader.cell(GRIDS.clim, lat, lon);
    return !!(await reader.tile("clim", Math.floor(r / GRIDS.clim.tile), Math.floor(c / GRIDS.clim.tile)));
  };
  const screen = async (rows) => (await screenPortfolio(rows.map(([name, latitude, longitude, country]) => ({ name, latitude, longitude, ...(country && { country }) })),
    env, { search: false })).assets;
  const figures = (a) => JSON.stringify(Object.entries(a.scores.tropical_cyclone).map(([h, s]) => [h, s.impact?.ead, s.impact?.downtime_days]));
  const told = (a) => [a.ctx?.tcRegion, a.ctx?.vHalf, a.country_code];
  for (const p of [["Mata-Utu", -13.28, -176.17], ["Pago Pago", -14.28, -170.7], ["Tula", -14.253, -170.566]]) {
    ok(await hasTile(p), `c292: ${p[0]} is on a tile GitHub's test run has`);
  }
  // name, latitude, longitude, country typed, wind region, v_half, country code
  const MATA = [["Mata-Utu", -13.28, -176.17, "", "OC", 64.1, null], ["Mata-Utu", -13.28, -176.17, "Wallis and Futuna", "OC", 64.1, null],
    ["Mata-Utu", -13.28, -176.17, "WF", "OC", 64.1, "WF"], ["Mata-Utu", -13.28, -176.17, "FR", "OC", 64.1, "FR"]];
  const PAGO = [["Pago Pago", -14.28, -170.7, "", "OC", 64.1, "WS"], ["Pago Pago", -14.28, -170.7, "AS", "OC", 64.1, "AS"],
    ["Pago Pago", -14.28, -170.7, "US", "NA2", 89.2, "US"]];
  const mata = await screen(MATA), pago = await screen(PAGO);
  eq(mata.map(told), MATA.map((p) => p.slice(4)), "c292: Mata-Utu takes OC by coordinates, name, WF and FR, and keeps its country code");
  eq(new Set(mata.map(figures)).size, 1, "c292: Mata-Utu has one damage and downtime figure for the four ways");
  eq(pago.map(told), PAGO.map((p) => p.slice(4)), "c292: Pago Pago takes OC by coordinates and AS, and NA2 as United States");
  eq(figures(pago[0]), figures(pago[1]), "c292: Pago Pago has one figure by coordinates and as AS");
  // as United States it keeps the figure main gives, 0.178% of value a year today, so the two differ
  const us = pago[2].scores.tropical_cyclone.today.impact.ead, own = pago[0].scores.tropical_cyclone.today.impact.ead;
  ok(Math.abs(us - 0.001782) < 0.000002, `c292: Pago Pago as United States keeps main's figure (${us})`);
  ok(own > 3 * us, `c292: Pago Pago by coordinates (${own}) differs from Pago Pago as United States (${us})`);

  // each by coordinates and with the code given: name, latitude, longitude, code, country code by coordinates alone
  const OTHERS = [["Nuku'alofa", -21.139, -175.204, "TO", null], ["Avarua", -21.21, -159.78, "CK", null], ["Manihiki", -10.4, -161, "CK", null],
    ["Alofi", -19.05, -169.92, "NU", null], ["Funafuti", -8.5, 179.37, "TV", null], ["Koror", 7.34, 134.48, "PW", null],
    ["Palikir", 6.92, 158.16, "FM", null], ["Noumea", -22.27, 166.46, "FR", "NC"], ["Papeete", -17.54, -149.57, "FR", "PF"],
    ["Kingston", -29.05, 167.97, "NF", null], ["Adamstown", -25.07, -130.1, "GB", null], ["Port Moresby", -9.44, 147.18, "PG", "PG"],
    ["Dili", -8.56, 125.57, "TL", "TL"], ["Lospalos", -8.52, 127, "TL", "TL"], ["Viqueque", -8.86, 126.37, "TL", "TL"], ["Suai", -9.31, 125.26, "TL", "TL"]];
  const skipped = [];
  for (const [name, lat, lon, code, byCoords] of OTHERS) {
    if (!(await hasTile([name, lat, lon]))) { skipped.push(name); continue; }
    const two = await screen([[name, lat, lon, ""], [name, lat, lon, code]]);
    eq(two.map(told), [["OC", 64.1, byCoords], ["OC", 64.1, code]], `c292: ${name} takes OC by coordinates and as ${code}`);
    eq(figures(two[0]), figures(two[1]), `c292: ${name} has one figure by coordinates and as ${code}`);
  }

  // American Samoa away from Pago Pago: the map square holds no country, so by coordinates, or with the name in full, a site
  // takes OC as it does with AS. As United States it keeps NA2. Tula is at the east end of Tutuila; the second point is a
  // round one of AFC's in the Manu'a Islands.
  // country typed, wind region, v_half, country code
  const WAYS = [["", "OC", 64.1, null], ["American Samoa", "OC", 64.1, null], ["AS", "OC", 64.1, "AS"], ["US", "NA2", 89.2, "US"]];
  for (const p of [["Tula", -14.253, -170.566], ["Manu'a", -14.25, -169.5]]) {
    if (!(await hasTile(p))) { skipped.push(p[0]); continue; }
    const got = await screen(WAYS.map(([country]) => [...p, country]));
    eq(got.map(told), WAYS.map((w) => w.slice(1)), `c292: ${p[0]} takes OC by coordinates, name and AS, and NA2 as United States`);
    eq(new Set(got.slice(0, 3).map(figures)).size, 1, `c292: ${p[0]} has one figure by coordinates, name and AS`);
  }
  if (skipped.length) console.log(`     c292: not checked, no climate tile in this run: ${skipped.join("; ")}`);
}

// ---------------------------------------------------------------- 8. the words
{
  const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
  const doc = read("docs/METHODOLOGY.md");
  const section = doc.slice(doc.indexOf("\n## 5."), doc.indexOf("\n## 6."));
  const bullets = section.slice(section.indexOf("**Which region a site is in"), section.indexOf("**How firm the regional fits are")).replace(/\s+/g, " ");
  const LEFT_NA1 = ["Argentina", "Bolivia", "Cabo Verde", "Chile", "Colombia", "Ecuador", "Falkland Islands", "French Guiana", "Guadeloupe", "Guyana",
    "Martinique", "Paraguay", "Peru", "Saint Helena", "Suriname", "Uruguay", "Venezuela"];
  eq([LEFT_NA1.length, LEFT_NA1.filter((n) => !bullets.includes(n))], [17, []], "c292: METHODOLOGY names the 17 places of NA1 still not as the paper lists them");
  const said = ["A site in a listed United States territory, wherever it is",
    "Hagatna reads 0.33% of value a year by coordinates, 0.76% as United States and 3.0% with its own country code",
    "At Saipan it reads 0.42%, 0.96% and 3.8%",
    "0.18% given or found as United States and 0.68% by coordinates or with its own country code",
    "AFC has withdrawn those limits"];
  eq(said.filter((s) => !bullets.includes(s)), [], "c292: METHODOLOGY says what still differs, with the figures, and that the limits are withdrawn");
  // the four boxes, with the numbers the data file holds (c240's test holds the file to the code)
  const rule = JSON.parse(read("docs/damage-curves.json")).rows.find((r) => r.id === "wind-region-rule").values;
  const words = ({ latitude: [s, n], longitude: [w, e] }) =>
    `${s < 0 ? `${-s} south` : s} to ${n} north, ${w < 0 ? `${-w} to ${-e} west` : `${w} to ${e} east`}`;
  eq([rule.oceania_boxes.length, rule.oceania_boxes.map(words).filter((s) => !bullets.includes(s))], [4, []], "c292: METHODOLOGY gives the four boxes");
  eq(rule.oceania_box_codes, [null, "FR", "GB"], "c292: the boxes apply to no country, France and the United Kingdom");
}
