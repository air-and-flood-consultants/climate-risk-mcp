// c103 (carrying c116): the flood limits give published sizes for small rivers and for European river protection, and say what is
// counted beyond the protection standard. Wording only: no score, damage, downtime, value at risk or present value changes, and no
// limits item is added. What moves is the text of METHOD.limits items 3 (protection) and 4 (small rivers).
//
// Why the checks are so literal: each published figure belongs to another model or another quantity, and must not read as the
// engine's own. So the words that say what each figure is, and is not, are pinned.
import { METHOD, LIMIT_HAZARDS } from "../../src/screen.js";
import { PAGES } from "../../src/pages.js";
import * as R from "../../src/report.js";
import { ok, eq, sample } from "./check.mjs";

const EM_DASH = String.fromCharCode(0x2014);
const { res } = await sample();
const full = res.full;
const [, , limProtect, limRiver] = METHOD.limits;
const missing = (text, parts) => parts.filter((s) => !text.includes(s));

// 1. No item is added by this change (the tenth is c033's, on the local sea level figure)
eq([METHOD.limits.length, LIMIT_HAZARDS.length], [15, 15], "fifteen limits items and fifteen tags (the eleventh is c199's, on wildfire; the twelfth c209's, on today's hot days; the thirteenth and fourteenth c106's; the last c253's, on heat)");

// 2. The protection item: beyond the standard (river and coast), then European rivers
eq(missing(limProtect, ["counted as absent", "against a hydraulic model", "just above the design level", "not damage", "Lasch et al. 2026",
  "Environment Agency's own standards for England average 30", "somewhere in a region about once every 22 years", "186 in FLOPROS",
  "not a design standard or the chance at one site", "covers Europe only", "Neither effect has been sized", "Paprotny et al. 2025"]), [],
  "limits item 3: what is counted beyond the standard and how optimistic FLOPROS can be, each labelled for what it is");
ok(!limProtect.includes("how often damaging floods recurred"), "limits item 3 does not read the study's 22 years as how often damaging floods recurred");

// 3. The small rivers item: a finer model's published figure, never the engine's
eq(missing(limRiver, ["on average 42% of the observed flooded pixels", "under 50 km2", "62%", "Sadana et al. 2026",
  "the engine's maps do not", "likely to find less", "has not been measured", "500 km2", "Earth Engine data catalogue advises"]), [],
  "limits item 4: the small-river figure is a finer model's, and the engine's own has not been measured");
eq(METHOD.limits.filter((t) => t.includes("hit rate") || t.includes("89%")), [], "no limits item names a published hit rate or the lab's lower bound");
eq(METHOD.limits.filter((t) => t.includes(EM_DASH)), [], "no em dash in any limits item");

// 4. Where the text appears: the hazard PDFs by LIMIT_HAZARDS, and the public method page
const asset = full.assets.find((x) => x.overall), pdfText = (h) => R.hazardPdfModel(full, asset, h).limits.join("\n");
eq(missing(pdfText("river_flood"), ["counted as absent", "22 years", "Sadana et al. 2026"]), [], "the river flood PDF prints both new texts");
for (const h of ["coastal_flood", "sea_level_rise"])
  ok(pdfText(h).includes("counted as absent") && !pdfText(h).includes("Sadana"), `the ${h} PDF prints the protection item and not the small rivers figure`);
ok(!pdfText("tropical_cyclone").includes("counted as absent") && !pdfText("tropical_cyclone").includes("Sadana"), "the tropical cyclone PDF prints neither new text");
eq(missing(PAGES.method, ["Sadana et al. 2026", "Paprotny et al. 2025"]), [], "PAGES.method cites both studies");
