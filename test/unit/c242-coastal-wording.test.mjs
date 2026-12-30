// c242: the coastal limits say that a wet square can be too shallow, a coastal square with no value has its own text, and
// METHODOLOGY carries two dated tables of coastal checks. Words only: no score, depth, damage or money figure changes.
//
// What a text test cannot see is the tiles: the depths, scores and distances in the tables were read from the real tiles when
// the item was built (Climate/builds/c242-.../NOTES.md), and nothing here reads them again.
import { readFileSync } from "node:fs";
import { METHOD, LIMIT_HAZARDS } from "../../src/screen.js";
import { scoreLocation, viewOf } from "../../src/hazards.js";
import { HORIZONS } from "../../src/config.js";
import { Reader } from "../../src/grids.js";
import { assetClass } from "../../src/impacts.js";
import { reportText } from "../../src/text.js";
import * as R from "../../src/report.js";
import { ok, eq, sample } from "./check.mjs";

const EM_DASH = String.fromCharCode(0x2014);
const DRY = "Not in the mapped 1-in-100-year coastal flood area (the 1 km map can miss low built-up coasts; check the national or local flood map)";
const NO_VALUE = "No coastal flood data here (the 1 km map has no value, as over water); scored Very low by default; check the national or local flood map";
const JUST_OUTSIDE = "Just outside the mapped 1-in-100-year coastal flood area (within about 1 km)";
const RIVER_NO_DATA = "No river flood data at this point (the 1 km river flood map has no value here, as on water or at the shore); scored Very low by default";
const RIVER_DRY = "Not in the mapped 1-in-100-year river flood area (smaller rivers and streams are not mapped)";
const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const flat = (s) => s.replace(/\s+/g, " ");
const missing = (text, parts) => parts.filter((s) => !text.includes(s));
const present = (text, parts) => parts.filter((s) => text.includes(s));
const { env, res, A } = await sample();

// ---------------------------------------------------------------- 1. the no-data text, on made input
const CTX = { cls: assetClass("Office"), region: "EU", vHalf: 0, protRiv: 0, protCoast: 0 };
// `depths` is the six (2 to 1000 years) of both floods and `near` the highest 1-in-100-year depth within about 1 km.
const flood = (depths, near) => scoreLocation(null, { r: { hist: depths }, c: depths ? { hist: depths } : {} }, { riv_hist: near, coast_hist: near }, {}, CTX);
const coast = (depths, near) => flood(depths, near).coastal_flood.today;
const nulls = Array(6).fill(null), zeros = Array(6).fill(0);
const none = coast(nulls, 0);
eq([none.score, none.value, none.text, none.impact.ead, none.impact.ead_unprotected], [1, 0, NO_VALUE, 0, 0], "c242 coastal, no value and nothing near: Very low, the no-data text, no damage");
eq([coast(zeros, 0).score, coast(zeros, 0).text], [1, DRY], "c242 coastal, 0 at all six: the dry text");
eq([coast(nulls, 0.5).score, coast(nulls, 0.5).value, coast(nulls, 0.5).text], [2, 0, JUST_OUTSIDE], "c242 coastal, no value with 0.5 m within about 1 km: Low, as before");
const missingLayer = scoreLocation(null, { r: {}, c: {} }, { riv_hist: 0, coast_hist: 0 }, {}, CTX).coastal_flood.today;
eq([missingLayer.score, missingLayer.text], [1, DRY], "c242 coastal, no layer at all (not null): the dry text, as for rivers");
const rare = coast([null, null, null, null, null, 0.5], 0);
eq([rare.score, rare.value, rare.text], [1, 0, NO_VALUE], "c242 coastal, no value to 100 years and 0.5 m at 1,000: the no-data text");
ok(rare.impact.ead > 0, `c242 coastal, 0.5 m at 1,000 years: the damage is still counted (ead ${rare.impact.ead})`);
eq([flood(nulls, 0).river_flood.today.text, flood(zeros, 0).river_flood.today.text], [RIVER_NO_DATA, RIVER_DRY], "c242: the river texts are as they were");

// ---------------------------------------------------------------- 2. the 12 samples, 19 views
const reader = new Reader(env);
let views = 0;
const wrong = [], noValue = [];
for (const a of Object.values(A)) {
  const f = await reader.floodPoint(a.location.latitude, a.location.longitude);
  for (const h of HORIZONS) {
    const s = a.scores?.coastal_flood?.[h.id];
    if (!s) continue;
    views++;
    const isNull = f.c[viewOf(h).flood][4] === null;
    if (s.score === 1 && s.text !== (isNull ? NO_VALUE : DRY)) wrong.push(`${a.ref} ${h.id}: ${s.text}`);
    if (s.score !== 1 && (s.text === NO_VALUE || s.text === DRY)) wrong.push(`${a.ref} ${h.id}: score ${s.score} with a Very low text`);
    if (s.text === NO_VALUE) noValue.push(`${a.ref} ${h.id}`);
  }
}
eq([views, wrong, noValue], [12 * 19, [], []], "c242 samples, 19 views: a Very low coastal score has the dry text unless the value is null, and no sample has a null today");

// ---------------------------------------------------------------- 3. the limits
const [, , protect, , limCoast, limSea] = METHOD.limits;
ok(limCoast.startsWith("Coastal flood maps use modelled extreme sea levels on a global 1 km terrain model and leave out waves. Today's coastal map includes no land subsidence; the 2030, 2050 and 2080 maps add subsidence modelled from groundwater extraction, not measured, so a coastal city sinking faster than modelled can flood sooner and deeper than shown. A Very low coastal flood score means only that the 1 km map shows no 1-in-100-year flood at the point or within about 1 km, or has no value there, as over water. It does not mean that the site cannot flood. "),
  "c242 coastal limit: the text up to \"cannot flood\" is kept word for word");
eq(missing(limCoast, ["can also be too shallow", "about 2 m or more", "under 15 cm is stored as 0.1 m. A depth read as 0.1 m scores Medium, but deeper water in the squares touching the asset's can make the score higher.", "is not known", "Zone AE", "The sea level rise score reads the same map", "Check the national or local flood map."]), [], "c242 coastal limit: what it says");
ok(!limCoast.includes("all ten") && !/\b(two|three|four|five|six|seven|eight|nine|ten|\d+) (of them|points|sites|places)\b/i.test(limCoast), "c242 coastal limit: it holds no count of sites");
eq(missing(protect, ["the top of its published range", "the highest among the nearest recorded areas within 0.75 degree", "lean towards lower damage"]), [], "c242 protection limit: how the coastal standard is chosen");
eq(present(protect, ["the highest one recorded", "can only lower"]), [], "c242 protection limit: it claims neither the highest within the distance nor a certain fall");
eq(missing(limSea, ["1 degree grid", "an earlier sea level projection"]), [], "c242 sea level limit: the smoothed grid and the earlier projection");
eq([METHOD.limits.length, LIMIT_HAZARDS[2], LIMIT_HAZARDS[4], LIMIT_HAZARDS[5]],
  [15, ["river_flood", "coastal_flood", "sea_level_rise"], ["coastal_flood", "sea_level_rise"], ["sea_level_rise"]], "c242: 15 limits, with the same tags on the flood, coastal and sea level items");

// ---------------------------------------------------------------- 4. METHODOLOGY and the builder's docstring
const md = read("docs/METHODOLOGY.md"), all = flat(md), builder = read("scripts/grids/build_flopros.py");
eq(present(all, ["Nobody has shown the zeros", "whose docstring says", "Kartverket", "Comune di Venezia", "in Norway and Italy, read dry"]), [], "c242 METHODOLOGY: what is gone or never named");
ok(!builder.includes("Sea cells within 3 cells") && builder.includes("an empty cell on land or sea"), "c242 build_flopros.py: the docstring says which cells are filled");
const bullet = flat((md.split("- **Built-up coastal cities can be under-rated.**")[1] || "").split("\n- **")[0]);
const checks = (md.split("### Coastal checks (26 December 2026)")[1] || "").split("\n## 8. ")[0];
eq(missing(bullet, ["Two reviewed checks outside the United States, in Norway and Italy, show no flood", "reads wet where the official level is below the ground",
  "as at several of the eight English sites", "25 United States points from AFC's coastal flood benchmark (26 December 2026)"]), [], "c242 METHODOLOGY: the coastal bullet");
// Both squares hold 0, not null (build step 0), so the bullet says nothing about a missing value.
eq(present(bullet, ["the map has no value", "has no value at either"]), [], "c242 METHODOLOGY: the bullet adds no no-value clause");
eq([present(bullet, ["every United States"]), present(checks, ["every United States", "Every United States", "public cases"])], [[], []], "c242 METHODOLOGY: neither text claims every United States point");
// The body rows of the table whose header starts with `head`, each as its cells.
const rows = (head) => (checks.split(head)[1] || "").split("\n\n")[0].split("\n").slice(2).map((l) => l.split("|").slice(1, -1).map((c) => c.trim()));
const tableA = rows("| Site | Lat, lon |"), tableB = rows("| Point | Lat, lon |");
eq([tableA.length, tableA.filter(([, , , level, ground, depth, engine, diff]) => !(Math.abs(level - ground - depth) <= 0.005 && Math.abs(engine - depth - diff) <= 0.005)).map((r) => r[0])],
  [8, []], "c242 table A: eight sites, each depth is the level less the ground and each difference is the engine less that");
eq([tableB.length, tableB.filter((r) => !/^-?\d+\.\d{4}, -?\d+\.\d{4}$/.test(r[1]) || r.length !== 6 || r.some((c) => !c || /Step 0b|null|DIST_/.test(c))).map((r) => r[0])],
  [25, []], "c242 table B: 25 points, each with a latitude and longitude and every cell filled");
ok(!tableB.some((r) => r.join(" ").includes("no value")) || checks.includes("'No value' means"), "c242 table B: a \"no value\" cell is explained");
eq(missing(checks, ["areas of minimal flood hazard", "does not mean that the point is safe", "The benchmark also has cases held back for testing",
  "all eight records give 2017 as the base year", "lower confidence level is 0.10 to 0.29 m below", "© Environment Agency copyright and/or database right 2019. All rights reserved.",
  "Copyright Associated British Ports 2010-2014.", "© Environment Agency copyright and/or database right 2022. All rights reserved.", "open-government-licence/version/3/", "© OpenStreetMap contributors (ODbL)"]), [], "c242 coastal checks: the notes and credits");
eq(missing(all, ["- Environment Agency (2019) Coastal Design Sea Levels", "- Environment Agency (2022) LIDAR Composite Digital Terrain Model", "10.5194/nhess-25-2075-2025",
  "(zones read between 18 and 26 December 2026)", "(`build_flopros.py`), else none.", "source grid 1 degree, interpolated to 0.25 degree", "from a projection earlier than AR6: Tiggeloven et al. 2020, p. 1028"]), [], "c242 METHODOLOGY: the references and data rows");
const jakarta = md.split("\n").find((l) => l.startsWith("| Jakarta (Tanjung Priok) |")) || "";
ok(missing(jakarta, ["0.278%", "0.394%", "Damage: not checked"]).length === 0 && !jakarta.includes("Consistent"), "c242 METHODOLOGY: Jakarta's damage is given as not checked");

// ---------------------------------------------------------------- 6. no em dash
const entry = (read("CHANGELOG.md").split("four lines are corrected (c242)")[1] || "").split("\n### ")[0];
ok(entry.includes("Words only"), "c242: the changelog entry was read");
eq([...METHOD.limits, NO_VALUE, reportText(res.full), bullet, checks, entry].filter((s) => s.includes(EM_DASH)).map((s) => s.slice(0, 60)), [], "c242: no em dash in any new text");

// ---------------------------------------------------------------- 8. page 1 of the coastal PDF takes the no-data text in two lines
const d = await R.makeDoc({ result: res.full, reportId: "TESTTESTTESTTEST", info: { title: "t", subject: "s", creator: "c" } });
eq([...new Set(HORIZONS.map((h) => d.wrap(`${h.short}: ${NO_VALUE}`, d.font, 8, (841.89 - 2 * 36) * 0.5 - 18 - 28).length))], [2], "c242 PDF: with every view name the no-data text wraps to two lines at 8 points");
