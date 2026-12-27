// c021: the 11% loss given fire is AFC's screening assumption, not a USDA Forest Service figure. Wording only: no figure, score,
// band or damage changes. What moves is the wildfire hazard's impact text, METHOD.impacts, ATTRIBUTION, the method page, two
// comments, METHODOLOGY and DATA-LICENCES.md.
//
// Why: the Forest Service's response function has no value of 11%, and the engine reads no Forest Service data.
import { readFileSync } from "node:fs";
import { ATTRIBUTION } from "../../src/config.js";
import { METHOD } from "../../src/screen.js";
import { HAZARDS } from "../../src/hazards.js";
import { FIRE_LOSS, fireImpact, assetClass } from "../../src/impacts.js";
import { PAGES } from "../../src/pages.js";
import { ok, eq, sample } from "./check.mjs";

const doc = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
const { res } = await sample();

// 1 and 2. The words users read
ok(HAZARDS.find((z) => z.id === "wildfire").impact.includes("11% loss given fire (an AFC screening assumption)"), "c021: the wildfire impact text calls the 11% an AFC screening assumption");
ok(METHOD.impacts.includes("times an assumed 11% loss given fire. Disruption:"), "c021: METHOD.impacts says the 11% is assumed");

// 3. No credit to the Forest Service is left in anything the engine returns or serves
const texts = { HAZARDS: JSON.stringify(HAZARDS), METHOD: JSON.stringify(METHOD), ATTRIBUTION, "the method page": PAGES.method, "the sample result": JSON.stringify(res) };
eq(Object.keys(texts).filter((k) => typeof texts[k] !== "string" || !texts[k]), [], "c021: every text searched is there");
eq(Object.keys(texts).filter((k) => /Forest Service|USFS/.test(texts[k])), [], "c021: no Forest Service credit in the engine's texts");

// 4. The figure is as it was: the worked example (an office, chance of burning 1.32909% a year)
const got = fireImpact(0.0132909, assetClass("Office"));
eq(FIRE_LOSS, 0.11, "c021: FIRE_LOSS");
ok(Math.abs(got.ead - 0.0014620) < 1e-7, `c021: expected damage a year (${got.ead})`);
ok(Math.abs(got.downtime_days - 0.1717) < 1e-4, `c021: downtime days a year (${got.downtime_days})`);

// 5. The documents. Wrapped lines are joined before matching
const method = doc("docs/METHODOLOGY.md");
const from = method.indexOf("- **Wildfire loss given fire**");
const bullet = method.slice(from, method.indexOf("\n## ", from)).split("\n- ")[0].replace(/\s+/g, " ");
ok(from > 0 && bullet.includes("Scott et al. 2024") && bullet.includes("has no source"), "c021: the METHODOLOGY bullet names Scott et al. 2024 and says the 0.2 has no source");
ok(method.includes("- Scott, J. H. et al. (2024) Wildfire Risk to Communities:"), "c021: the Scott reference is the 2024 edition");
ok(bullet.includes("Kramer et al. 2018") && bullet.includes("buildings destroyed, not of value lost"), "c021: the METHODOLOGY bullet names Kramer et al. 2018 and says the count is not of value lost");
ok(method.includes("- Kramer, H. A.,") && method.includes("doi:10.1071/WF17135"), "c021: the reference list has Kramer et al. (2018) by DOI");
ok(!doc("DATA-LICENCES.md").includes("Wildfire Risk to Communities"), "c021: DATA-LICENCES has no Wildfire Risk to Communities row");
