// c294: three passages say what a figure does not show. METHODOLOGY says that the cyclone wind takes no account of the shape
// or roughness of the ground (section 4), and that the coastal maps should not be read for how often today's 1-in-100-year
// flood depth returns (section 7). The text report says that working days lost to heat count people's time, not equipment.
// Words only: no number the engine returns changes. Every text is written out here, not read back from the source.
import { readFileSync } from "node:fs";
import { METHOD, screenPortfolio, buildResult } from "../../src/screen.js";
import { reportText } from "../../src/text.js";
import { ok, eq, sample } from "./check.mjs";

const EM_DASH = String.fromCharCode(0x2014);
const flat = (s) => s.replace(/\s+/g, " ");
const times = (hay, needle) => hay.split(needle).length - 1;
const raw = readFileSync(new URL("../../docs/METHODOLOGY.md", import.meta.url), "utf8");
const method = flat(raw);

// ---------------------------------------------------------------- A. the cyclone wind and the ground (section 4)
const A = "The wind takes no account of the shape or roughness of the ground, on the coast or inland. After landfall the storms weaken, by a rule drawn from storms in the United States, but the wind model behind STORM's return periods does not include the influence of land (Bloemendaal et al. 2020b, pp. 6 and 7). So the wind can read higher than a building code's wind, or a study's, for open land at the same place, return period, height and averaging time. AFC has not measured how much of any such difference comes from the ground. The damage curves were fitted on winds that also leave out variations in topography and surface roughness (Eberenz et al. 2021, p. 405), so AFC does not lower the wind before using them (added 29 December 2026).";
const bullet = flat((raw.split("- **Cyclone winds.**")[1] || "").split("- **Wildfire.**")[0]).trim();
eq(times(method, A), 1, "c294 A: the passage is in METHODOLOGY once");
ok(bullet.endsWith(`before, it showed the 10-minute wind with no averaging time. ${A}`), "c294 A: it ends the bullet on cyclone winds");
const added = bullet.split("with no averaging time.")[1] || "";
eq(["China", "Chinese"].filter((s) => added.includes(s)), [], "c294 A: the passage names no country's cases");

// ---------------------------------------------------------------- B. the coastal maps and today's level (section 7)
const B = "AFC also read from the coastal maps how often today's 1-in-100-year flood depth returns by 2050 (SSP2-4.5), at 59 other gauges of the same IPCC data, the first in the file by name (text table `facts_esl_af_allow_ssp245_2050.txt` of the IPCC-WG1 `Chapter-9` repository on GitHub); at 37 of them the maps show no such flood today in the gauge's 1 km square or the eight round it (some of those squares are sea). At the other 22, the return period from the maps fell in the same class as the IPCC's (100 years divided by its factor; the classes are 2 years or less, over 2 to 10, over 10 to 50, and over 50) at 7 (any one record, where a gauge has several), and classes dealt out at random would match at 6.6 on average. So a return period of this kind should not be read from the maps; the test does not show which of the two is wrong, and it says nothing of the depths or the damage (added 29 December 2026).";
const before = "and the test could show little.";
const after = method.slice(method.indexOf(before), method.indexOf("- **Drying and drought"));
eq(times(method, B), 1, "c294 B: the passage is in METHODOLOGY once");
ok(after.startsWith(`${before} ${B}`), "c294 B: after the test of AFC's own rise, before the drought bullet");
eq([/\bL\d{3}\b/.test(after), after.includes("either way")], [false, false], "c294 B: no lab number and no \"either way\" there");

// ---------------------------------------------------------------- C. the text report and the heat figure
const C = "Working days lost to heat count people's lost working time only: equipment that stops or runs below its rating in heat, and power output lost to warm cooling water or low water, are not counted, so for power stations, data centres, substations and process plant the figure is not a measure of the heat risk to the equipment.";
const joined = `check the national weather service's record. ${C} Future views are ensemble medians.`;
const { env, res } = await sample();
const nowhere = buildResult(await screenPortfolio([{ ref: "X1", name: "Nowhere" }], env, {}), "2026-12-03");
eq(nowhere.full.assets.filter((a) => a.overall).length, 0, "c294 C: the made list has nothing located");
for (const [label, result] of [["the sample", res], ["a list with nothing located", nowhere]]) {
  const report = reportText(result.full);
  eq([times(report, C), times(report, joined)], [1, 1], `c294 C ${label}: the text report holds the sentence once, between the two`);
  ok(!result.text.includes(C), `c294 C ${label}: the short summary does not hold it`);
}
ok(!METHOD.limits.join("\n").includes(C), "c294 C: METHOD.limits does not hold the joined sentence");

eq([A, B, C].filter((s) => s.includes(EM_DASH)), [], "c294: no em dash in any new text");
