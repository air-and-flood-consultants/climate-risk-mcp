// c033: the sea level data's three required citations and thanks, and a tenth limit on land motion. Wording only: no score,
// band, depth, damage or money figure changes.
//
// Why: the authors of the IPCC AR6 sea level projections require Fox-Kemper et al. (2021), Garner et al. (2021) and Kopp et al.
// (2023) to be cited, and the projections hold long-term land motion at a constant rate, so fast local sinking can be missing.
import { readFileSync } from "node:fs";
import { ATTRIBUTION } from "../../src/config.js";
import { METHOD, LIMIT_HAZARDS } from "../../src/screen.js";
import { HAZARD_IDS } from "../../src/hazards.js";
import { PAGES } from "../../src/pages.js";
import { reportText } from "../../src/text.js";
import * as R from "../../src/report.js";
import { ok, eq, sample } from "./check.mjs";

const EM_DASH = String.fromCharCode(0x2014);
const NAMES = ["Fox-Kemper et al.", "Garner et al.", "Kopp et al."];
const DOIS = ["doi:10.1017/9781009157896.011", "doi:10.5281/zenodo.5914709", "doi:10.5194/gmd-16-7461-2023"];
const THANKS = "We thank the projection authors for developing and making the sea-level rise projections available, multiple funding agencies for supporting the development of the projections, and the NASA Sea Level Change Team for developing and hosting the IPCC AR6 Sea Level Projection Tool.";
const doc = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
const { res, A } = await sample();
const full = res.full;

// 1. The credit every result and export carries
ok([...NAMES.map((n) => `${n} 2021`).slice(0, 2), "Kopp et al. 2023", ...DOIS].every((s) => ATTRIBUTION.includes(s)), "ATTRIBUTION names the three works, with their DOIs");
ok(!ATTRIBUTION.includes("NASA Sea Level Projection Tool / IPCC AR6 WG1"), "ATTRIBUTION no longer has the old sea level credit");
ok(!ATTRIBUTION.includes("We thank"), "ATTRIBUTION does not carry the thanks sentence");
eq(full.attribution, ATTRIBUTION, "the full result carries the credit");

// 2. The public pages: the thanks once on the method page, the licence on the terms page
ok(NAMES.every((n) => PAGES.method.includes(n)) && DOIS.every((d) => PAGES.method.includes(d)), "method page: the three works and their DOIs");
eq(PAGES.method.split(THANKS).length - 1, 1, "method page: the thanks sentence, once");
ok(PAGES.terms.includes("regional sea level projections (CC BY 4.0)"), "terms page: the sea level projections carry their licence");

// 3. The text client names the dataset and the limit
const md = reportText(full);
ok(["Fox-Kemper et al. 2021", "Garner et al. 2021", "Kopp et al. 2023"].every((s) => md.includes(s)), "text client: the sources line names the three works");
ok(md.includes("can miss fast local sinking"), "text client: the limits say fast local sinking can be missed");

// 4. The limit: its place, its tag and which hazard PDF prints it
eq([METHOD.limits.length, LIMIT_HAZARDS.length], [14, 14], "fourteen limits and fourteen tags");
const at = METHOD.limits.findIndex((t) => t.includes("long-term land motion as one constant rate"));
ok(at > 0 && METHOD.limits[at - 1].includes("leave out waves"), "the land motion limit comes straight after the coastal maps limit");
eq(LIMIT_HAZARDS[at], ["sea_level_rise"], "the land motion limit applies to sea level rise only");
const asset = full.assets.find((x) => x.overall);
eq(HAZARD_IDS.filter((h) => R.hazardPdfModel(full, asset, h).limits.includes(METHOD.limits[at])), ["sea_level_rise"], "the sea level rise PDF prints the land motion limit, and no other hazard's does");
ok(A.P12.scores.sea_level_rise.ssp585_2100.msl_m != null, "sample portfolio: Jakarta still has a local sea level figure");

// 5. The repository's licence files, and no em dash in the new texts
ok(doc("DATA-LICENCES.md").includes("Kopp") && doc("DATA-LICENCES.md").replace(/\s+/g, " ").includes(THANKS), "DATA-LICENCES: the Kopp citation and the thanks sentence");
ok(doc("NOTICE").includes("Kopp"), "NOTICE: the Kopp citation");
eq([ATTRIBUTION, METHOD.limits[at], THANKS].filter((s) => s.includes(EM_DASH)), [], "no em dash in the new texts");
