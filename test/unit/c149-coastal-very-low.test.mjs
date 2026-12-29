// c149: a Very low coastal flood score says what it means. The 1 km coastal map reads dry on some low built-up coasts, so the
// score's text, coastal band 1's label, the coastal limit, the text report, the README and METHODOLOGY now say so. Wording
// only: no score, band, depth, damage or money figure changes, and no field is added.
//
// Why the checks are so literal: the public text must not claim more than the record holds (no flood mapped at 1 in 100 years,
// not "no flood"; four FEMA zones out of ten chosen points, not a rate; the cause not known).
import { readFileSync } from "node:fs";
import { METHOD, LIMIT_HAZARDS } from "../../src/screen.js";
import { HAZARDS, HAZARD_IDS, scoreLocation } from "../../src/hazards.js";
import { HORIZONS } from "../../src/config.js";
import { assetClass } from "../../src/impacts.js";
import { PAGES } from "../../src/pages.js";
import { reportText } from "../../src/text.js";
import * as R from "../../src/report.js";
import { ok, eq, sample } from "./check.mjs";

const EM_DASH = String.fromCharCode(0x2014);
const NEW = "Not in the mapped 1-in-100-year coastal flood area (the 1 km map can miss low built-up coasts; check the national or local flood map)";
const BAND_1 = "Not in the mapped flood area and none within about 1 km (the 1 km map can miss low built-up coasts)";
const JUST_OUTSIDE = "Just outside the mapped 1-in-100-year coastal flood area (within about 1 km)";
const REPORT_SENTENCE = "A Very low coastal score means only that the 1 km map shows no 1-in-100-year flood at the point or within about 1 km; it can miss low built-up coasts, and a wet square can be too shallow, so check the national or local flood map.";
const NO_VALUE = "No coastal flood data here (the 1 km map has no value, as over water); scored Very low by default; check the national or local flood map";   // c242
const coastBands = HAZARDS.find((h) => h.id === "coastal_flood").bands;
const missing = (text, parts) => parts.filter((s) => !text.includes(s));
const { res, A } = await sample();
const full = res.full;

// 1. When the new text appears, on made input: no land, so only the two flood scores. `depths` is the coastal six (2, 5, 10, 25, 100 and
// 1,000 years) and `near` the highest 1-in-100-year depth within about 1 km. No protection.
const CTX = { cls: assetClass("Office"), region: "EU", vHalf: 0, protRiv: 0, protCoast: 0 };
const flood = (depths, near) => scoreLocation(null, { r: { hist: depths }, c: { hist: depths } }, { riv_hist: near, coast_hist: near }, {}, CTX);
const coast = (depths, near) => flood(depths, near).coastal_flood.today;
const nulls = Array(6).fill(null), at100 = (v) => [0, 0, 0, 0, v, v];
const dry = coast(at100(0), 0), none = coast(nulls, 0);
eq([dry.score, dry.value, dry.text, dry.impact.ead, dry.impact.ead_unprotected], [1, 0, NEW, 0, 0], "c149 coastal, depth 0 and none near: Very low, the new text, no damage");
eq([none.score, none.value, none.text, none.impact.ead], [1, 0, NO_VALUE, 0], "c149 coastal, no value and none near: the same score, value and damage, with c242's no-data text");
const near = coast(at100(0), 0.5);
eq([near.score, near.value, near.text], [2, 0, JUST_OUTSIDE], "c149 coastal, depth 0 with 0.5 m within about 1 km: Low, its old text");
eq([0.3, 0.5, 1.5].map((v) => { const s = coast(at100(v), v); return [s.score, s.text]; }),
  [[3, "Up to 0.3 m deep in a 1-in-100-year coastal flood"], [4, "0.5 m deep in a 1-in-100-year coastal flood"], [5, "1.5 m deep in a 1-in-100-year coastal flood"]],
  "c149 coastal, 0.3, 0.5 and 1.5 m: bands 3 to 5 keep their texts");
const rare = coast([0, 0, 0, 0, 0, 0.5], 0);
eq([rare.score, rare.value, rare.text], [1, 0, NEW], "c149 coastal, dry to 100 years and 0.5 m at 1,000: still Very low with the new text, as the score reads 1 in 100 only");
ok(rare.impact.ead > 0, `c149 coastal, 0.5 m at 1,000 years: the damage is still counted (ead ${rare.impact.ead})`);

// 2. Coastal only: no river text and no sea level rise label or text says it
const riverTexts = [[at100(0), 0], [nulls, 0], [at100(0), 0.5], [at100(0.3), 0.3], [at100(0.5), 0.5], [at100(1.5), 1.5]].map(([d, n]) => flood(d, n).river_flood.today.text);
const sea = HAZARDS.find((h) => h.id === "sea_level_rise");
const sampleTexts = (id) => Object.values(A).flatMap((a) => Object.values(a.scores?.[id] || {}).map((s) => s?.text).filter(Boolean));
eq([...riverTexts, ...HAZARDS.find((h) => h.id === "river_flood").bands, ...sea.bands, ...sampleTexts("river_flood"), ...sampleTexts("sea_level_rise")].filter((t) => t.includes("built-up coasts")), [],
  "c149: no river text, river label, sea level rise label or sea level rise text mentions built-up coasts");
eq(sea.bands.length, 5, "c149: the five sea level rise labels were read");
eq(coastBands, [BAND_1, "Flood area within about 1 km", "Up to 0.5 m deep", "0.5 to 1.5 m deep", "1.5 m or deeper"], "c149: coastal band 1's label says the 1 km map can miss low built-up coasts; bands 2 to 5 are as they were");

// 3. The 12 sample assets, every view: the new text exactly where the coastal score is 1, and in the text only (a note would star the view)
let views = 0;
const wrong = [], noted = [];
for (const a of Object.values(A)) for (const h of HORIZONS) {
  const s = a.scores?.coastal_flood?.[h.id];
  if (!s) continue;
  views++;
  if ((s.text === NEW) !== (s.score === 1)) wrong.push(`${a.ref} ${h.id}: score ${s.score}, ${s.text}`);
  if ((s.notes || []).some((n) => n.includes("1 km map can miss"))) noted.push(`${a.ref} ${h.id}`);
}
eq([views, wrong, noted], [12 * 19, [], []], "c149 sample assets, 19 views: the new text appears exactly where the coastal score is 1, and never in the notes");
eq(Object.values(A).filter((a) => a.scores?.coastal_flood.today.text === NEW).map((a) => a.ref), ["P01", "P03", "P04", "P05", "P06", "P07", "P08", "P09", "P10", "P11"],
  "c149 sample assets today: ten get the new text, not P02 Rotterdam or P12 Jakarta");

// 4. The coastal limit: the old text word for word, then what a Very low score means
const limCoast = METHOD.limits[4];
ok(limCoast.startsWith("Coastal flood maps use modelled extreme sea levels on a global 1 km terrain model and leave out waves. Today's coastal map includes no land subsidence; the 2030, 2050 and 2080 maps add subsidence modelled from groundwater extraction, not measured, so a coastal city sinking faster than modelled can flood sooner and deeper than shown. A Very low coastal flood score "),
  "c149 limit: the coastal item keeps its old text and goes on to the Very low score");
eq(missing(limCoast, ["leave out waves", "shows no 1-in-100-year flood", "within about 1 km", "has no value there", "does not mean that the site cannot flood",
  "The map is dry at points in Miami, Galveston, Annapolis and Norfolk", "1% a year flood area", "Zone AE", "is not known",
  "The sea level rise score reads the same map", "Check the national or local flood map"]), [], "c149 limit: what it says");
eq(["Hong Kong", "Singapore", "will flood"].filter((s) => limCoast.includes(s)), [], "c149 limit: it names no site outside the United States record and claims no flood");
eq([METHOD.limits.length, LIMIT_HAZARDS.length, LIMIT_HAZARDS[4]], [15, 15, ["coastal_flood", "sea_level_rise"]], "c149 limit: the coastal item keeps its place and tags (the twelfth item is c209's, the thirteenth and fourteenth c106's)");
const asset = full.assets.find((a) => a.ref === "P03");
eq(HAZARD_IDS.filter((h) => R.hazardPdfModel(full, asset, h).limits.includes(limCoast)), ["coastal_flood", "sea_level_rise"], "c149 limit: printed by the coastal flood and sea level rise PDFs and by no other hazard's");

// 5. METHODOLOGY's coastal bullet and the README
const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const flat = (s) => s.replace(/\s+/g, " ");
const bullet = flat((read("docs/METHODOLOGY.md").split("- **Built-up coastal cities can be under-rated.**")[1] || "").split("\n- **")[0]);
eq(missing(bullet, ["Annapolis", "Charleston", "Fort Myers", "Galveston", "Houston", "Miami", "New Orleans", "Norfolk", "Santa Rosa", "Wilmington"]), [], "c149 METHODOLOGY: the coastal bullet names all ten points");
eq(missing(bullet, ["no 1-in-100-year flood", "Zone AE (FEMA 2022)", "four in ten is not an error rate", "not from FEMA's own server", "What keeps the map dry is not known",
  "of the eight sample assets outside the United States only Jakarta is wet at its own square"]), [], "c149 METHODOLOGY: what the record holds and what it does not");
const candidates = (bullet.split("still to be tested")[1] || "").split("Two others")[0];
eq([missing(candidates, ["DeltaDTM", "COAST-RP"]), ["Deltares", "Low Elevation", "AR6"].filter((s) => candidates.includes(s))], [[], []], "c149 METHODOLOGY: one candidate is still to be tested, DeltaDTM with COAST-RP, and no other");
const readme = flat(read("README.md")), readmeSentence = "A Very low coastal score means only that the 1 km map shows no 1-in-100-year flood at the point or within about 1 km. It can miss low built-up coasts, and a wet square can be too shallow, so check the national or local flood map.";
ok(readme.includes(readmeSentence), "c149 README: the limits say what a Very low coastal score means");
ok(readme.includes("Better coastal flooding for built-up low ground (corrected terrain with new storm tide levels).") && !readme.includes("Low Elevation Coastal Zone"), "c149 README: the roadmap names the one candidate left");

// 6. The text report and the public method page
ok(reportText(full).includes(REPORT_SENTENCE), "c149 text report: says what a Very low coastal score means, with no 1-in-100-year flood");
eq(missing(PAGES.method, [BAND_1, "shows no 1-in-100-year flood", "Check the national or local flood map."]), [], "c149 PAGES.method: the new label and the limit");
eq([NEW, BAND_1, limCoast, REPORT_SENTENCE, readmeSentence, bullet].filter((s) => s.includes(EM_DASH)), [], "c149: no em dash in any new text");

// 7. Page 1 of the coastal PDF: the "Why" column takes the new text in two lines, under any view name
const d = await R.makeDoc({ result: full, reportId: "TESTTESTTESTTEST", info: { title: "t", subject: "s", creator: "c" } });
const rw = (841.89 - 2 * 36) * 0.5 - 18 - 28;                       // report.js: the width "Why" wraps to on page 1
ok(Math.abs(rw - 338.9) < 0.1, `c149 PDF: the "Why" column is 338.9 points (${rw})`);
eq([...new Set(HORIZONS.map((h) => d.wrap(`${h.short}: ${NEW}`, d.font, 8, rw).length))], [2], "c149 PDF: with every view name the new text wraps to two lines at 8 points");
const why = R.hazardPdfModel(full, asset, "coastal_flood").why;
eq(why.map((w) => [w.score, w.text === NEW, d.wrap(`${w.label}: ${w.text}`, d.font, 8, rw).length]), why.map(() => [1, true, 2]), "c149 coastal PDF of P03: every Why entry is the new text on two lines");
