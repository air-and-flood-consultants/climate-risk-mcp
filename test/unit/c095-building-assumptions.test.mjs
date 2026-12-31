// c095: METHODOLOGY section 5 says what the damage figures assume about the building, and the limit on generic curves names
// three of the assumptions. Words only: no number the engine returns changes.
//
// The worked example (spec "Formula"): P12's coast as read before c283, depths 1.1 to 1.4 m, an industry curve in Asia,
// defences to 1 in 100.
import { readFileSync } from "node:fs";
import { DAMAGEABLE, assetClass, floodImpact } from "../../src/impacts.js";
import { METHOD, LIMIT_HAZARDS } from "../../src/screen.js";
import { HAZARD_IDS } from "../../src/hazards.js";
import * as R from "../../src/report.js";
import { ok, eq, sample } from "./check.mjs";

const EM_DASH = String.fromCharCode(0x2014);
const near = (got, want) => Math.abs(got - want) < 1e-8;

// 1. The limit
const generic = METHOD.limits.filter((t) => t.includes("generic published curves"));
eq(generic.length, 1, "c095: exactly one limits item names the generic published curves");
const limit = generic[0] || "";
for (const s of ["assumes no raised floor", "hold to their standard", "methodology, section 5", "not loss estimates"]) {
  ok(limit.includes(s), `c095: the generic curves limit says "${s}"`);
}
ok(limit.includes(`${Math.round(100 * (1 - DAMAGEABLE))}% of the value never damaged`), "c095: the limit's share never damaged agrees with DAMAGEABLE");
// 420 since c280, which added a clause; c280-small-points.test.mjs measures that the limit still takes two printed lines
ok(limit.length <= 420 && !limit.includes(EM_DASH), `c095: the limit is at most 420 characters with no em dash (${limit.length})`);
eq(METHOD.limits.length, LIMIT_HAZARDS.length, "c095: every limits item still has its hazard tag");

const { res } = await sample();
const asset = res.full.assets.find((a) => a.overall);
eq(HAZARD_IDS.filter((h) => R.hazardPdfModel(res.full, asset, h).limits.includes(limit)),
  ["river_flood", "coastal_flood", "tropical_cyclone", "wildfire", "extreme_heat"],
  "c095: the river, coastal, cyclone, wildfire and heat PDFs print the limit, and no other hazard's");

// 2. METHODOLOGY
const doc = readFileSync(new URL("../../docs/METHODOLOGY.md", import.meta.url), "utf8");
const part = "\n### What the damage figures assume about the building\n";
eq(doc.split(part).length - 1, 1, "c095: METHODOLOGY has the part on building assumptions once");
const at = doc.indexOf(part);
ok(at > doc.indexOf("\n## 5. ") && at < doc.indexOf("\n## 6. "), "c095: the part is in section 5");
ok(!doc.includes("[step 0]") && !doc.includes("water moving off the land"), "c095: no placeholder is left, and c033's wording is replaced");
ok(doc.slice(doc.indexOf("\n## References")).includes("arXiv:2612.36566"), "c095: the storeys study is in the References");

// 3. The worked example, against the engine
const imp = floodImpact([1.1, 1.2, 1.2, 1.2, 1.3, 1.4], { cls: assetClass("Warehouse"), region: "AS", protection: 100 });
ok(near(imp.ead, 0.00351822) && near(imp.ead_unprotected, 0.16013202), `c095: the worked example, with and without defences (${imp.ead}, ${imp.ead_unprotected})`);
