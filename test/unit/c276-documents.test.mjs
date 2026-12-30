// c276: small corrections to METHODOLOGY, DATA-LICENCES, the README and the CHANGELOG. Words only: no score, figure or text
// that the tool returns changes. Spec: Climate/specs/c276. One block for each part, so that a struck part takes its block.
import { readFileSync } from "node:fs";
import { ok, eq, sample } from "./check.mjs";
import { METHOD } from "../../src/screen.js";
import { workLoss, wbgt } from "../../src/impacts.js";
import { reportText } from "../../src/text.js";
import { PAGES } from "../../src/pages.js";

const EM_DASH = String.fromCharCode(0x2014);
const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const flat = (s) => s.replace(/\s+/g, " ");
const times = (hay, needle) => hay.split(needle).length - 1;
const missing = (text, parts) => parts.filter((s) => !text.includes(s));
const present = (text, parts) => parts.filter((s) => text.includes(s));

const { res } = await sample();
const md = read("docs/METHODOLOGY.md"), all = flat(md), licences = read("DATA-LICENCES.md"), log = read("CHANGELOG.md");
const row = (start) => licences.split("\n").find((l) => l.startsWith(start)) || "";
const line = (start) => md.split("\n").find((l) => l.startsWith(start)) || "";
// A top-level bullet of METHODOLOGY, from its bold opening to the next one, with line breaks read as spaces.
const bullet = (opening) => flat((md.split(`- **${opening}`)[1] || "").split("\n- **")[0]);
// A CHANGELOG entry, from the end of its heading to the next heading.
const entry = (heading) => flat((log.split(heading)[1] || "").split("\n### ")[0]);
const added = [];

// ---------------------------------------------------------------- A1, A2: the two DOIs
const ATLAS = "doi:10.1038/s41597-022-01739-y", IBTRACS = "doi:10.1175/2009BAMS2755.1";
ok(line("- Instituto de Física de Cantabria").includes(`*Scientific Data* 9, 629. ${ATLAS}.`), "c276 A1: the Atlas article's DOI is in METHODOLOGY's reference");
ok(row("| IPCC AR6 Interactive Atlas dataset").includes(`*Scientific Data* 9, 629, ${ATLAS}. CMIP acknowledgement below`), "c276 A1: and in the Atlas row");
eq(missing(row("| NOAA NCEI IBTrACS"), [`*BAMS* 91, 363-376, ${IBTRACS}; data doi:10.25921/82ty-9e16.`]), [], "c276 A2: the IBTrACS row holds the article's DOI and the data DOI");

// ---------------------------------------------------------------- A3: the Environment Agency row
const section = (licences.split("\n## Benchmark reference sources\n")[1] || "").split("\n## ")[0];
const agency = section.split("\n").find((l) => l.startsWith("| Environment Agency,")) || "";
const CREDITS = ["© Environment Agency copyright and/or database right 2019. All rights reserved.", "Copyright Associated British Ports 2010-2014.",
  "© Environment Agency copyright and/or database right 2022. All rights reserved."];
eq(missing(agency, [...CREDITS, "Open Government Licence v3.0", "Read for the coastal checks in METHODOLOGY section 7; not used by the engine",
  "https://www.data.gov.uk/dataset/coastal-design-sea-levels-coastal-flood-boundary-extreme-sea-levels-2018",
  "https://environment.data.gov.uk/dataset/13787b9a-26a4-4775-8523-806d13af58fc"]), [], "c276 A3: the Environment Agency row is under \"Benchmark reference sources\"");
eq(missing(all, CREDITS), [], "c276 A3: both credits are as METHODOLOGY prints them");
added.push(agency);

// ---------------------------------------------------------------- A4, A5: the sea level grid and the directory's name
ok(row("| World Bank Climate Change Knowledge Portal").includes("sea level (NASA / IPCC AR6, 1 degree), population density"), "c276 A4: the sea level grid");
const readme = flat(read("README.md"));
eq([times(readme, "ChatGPT plugin directory"), times(readme, "ChatGPT app directory")], [1, 0], "c276 A5: the README says ChatGPT plugin directory");

// ---------------------------------------------------------------- A6, A7, A8: the labels in section 7
ok(all.includes("against 417 structures destroyed a year)"), "c276 A6: 417 structures destroyed a year");
eq(missing(all, ["That section also lists 25 United States points from AFC's coastal flood benchmark (26 December 2026).",
  "**25 United States points from AFC's coastal flood benchmark, 26 December 2026.**"]), [], "c276 A7: both places say coastal flood benchmark");
eq(present(all, ["25 United States coastal points", "points from AFC's benchmark"]), [], "c276 A7: the loose words are gone");
eq(times(md, "| Score | Nearest square wet at 1 in 100 (from the point to the square's centre) | FEMA zone |"), 1, "c276 A8: the column says from where to where");

// ---------------------------------------------------------------- A9: cyclone damage
eq(missing(all, ["Somalia and Djibouti among them, 70.8); SI (South Indian Ocean", "Taiwan, 190.5). Somaliland, which the map draws without a country code, counts as Somalia. WP1",
  "the overseas minister, as reported by RCI, 3 February 2025)"]), [], "c276 A9: Somaliland's sentence and the RCI attribution");
eq(present(all, ["among them (Somaliland"]), [], "c276 A9: no bracket inside a bracket");
const EVENT = ["https://www.insee.fr/fr/statistiques/9125264.", "https://www.insee.fr/fr/statistiques/4482473.",
  "https://meteofrance.com/actualites/le-cyclone-garance-a-frappe-la-reunion.",
  "https://www.meteo-paris.com/actualites/chido-le-pire-cyclone-connu-a-mayotte-depuis-un-siecle.",
  "https://rci.fm/deuxiles/infos/Politique/Mayotte-le-Senat-se-saisit-du-projet-de-loi-durgence-pour-la-reconstruction.",
  "https://en.wikipedia.org/wiki/Cyclone_Garance."];
const references = (md.split("\n## References")[1] || "").split("\n").filter((l) => l.startsWith("- "));
for (const url of EVENT) {
  const found = references.filter((l) => l.endsWith(url));
  eq([found.length, found.every((l) => l.includes("read 28 December 2026"))], [1, true], `c276 A9: one reference, with the date read, for ${url}`);
  added.push(...found);
}
ok(entry("Indian Ocean regions (c250)").includes("In places such as Djibouti, Mali, Bhutan and Mongolia the 1-in-1000-year wind is close to the threshold"), "c276 A9: Mongolia in c250's CHANGELOG entry");

// ---------------------------------------------------------------- A10: c243's CHANGELOG entry
const c243 = entry("not counted in the overall score (c243)");
eq(missing(c243, ["(0.1 m against at least 0.2 m; methodology, section 7). At the four sites that fall from 3 to 2 or from 2 to 1, AFC's reviewed checks expect no flood water today.",
  "No field is added, removed or renamed. A scenario-order note on another hazard can now add that the overall score is lower too (2 of the 47 sites).",
  "in any future view. The asset the card opens with can change too."]), [], "c276 A10: the three mends");

// ---------------------------------------------------------------- B1: the flood survey
const survey = bullet("Flood downtime beside two surveys");
const B1 = "(p. 176). By the survey's question the restriction time seems to be counted from the flood, so the restriction and the interruption should not be added (Table A1, p. 182). Medium-sized companies (50 to 249 people) reported much shorter restrictions: their median was well below that of the smaller companies, and most answers were under 100 days (p. 171). At 2 m the engine gives an office";
eq([times(survey, B1), times(all, "should not be added (Table A1, p. 182)")], [1, 1], "c276 B1: the two sentences, once, after p. 176");
added.push(B1);

// ---------------------------------------------------------------- B2: hot days at a dense city site
const hot = bullet("Today's hot days can read low.");
const B2 = "it can be lower than a station in the square. A square of that size cannot show how much warmer a built-up centre is than the rest of it, so at a dense city site the count can be lower than the site's own; AFC has not measured by how much. Urbanisation affects the annual mean minimum temperature more than the maximum, and this count rests on the daily maximum (Doblas-Reyes et al. 2021, Box 10.3, p. 1455). Rasmussen (2026,";
eq([times(hot, B2), times(all, "built-up centre")], [1, 1], "c276 B2: the two sentences, in that bullet and nowhere else");
ok(hot.includes("Why the count reads low where it does is not known."), "c276 B2: the sentence that the cause is not known stays");
eq([METHOD.limits.join(" "), reportText(res.full), PAGES.method].map((s) => s.includes("built-up centre")), [false, false, false], "c276 B2: nothing the engine prints says it");
eq(references.filter((l) => l.startsWith("- Doblas-Reyes, F. J. et al. (2021)") && l.endsWith("doi:10.1017/9781009157896.012.")).length, 1, "c276 B2: its reference");
added.push(B2);

// ---------------------------------------------------------------- B3: unplanned fires alone
const fire = bullet("Wildfire damage summed over the United States");
const B3 = (fire.split("in the Great Plains. ")[1] || "").split(" These are sums over regions.")[0];
ok(B3.startsWith("Planned fires can be left out") && B3.endsWith("so this is a rough figure."), "c276 B3: the passage stands before \"These are sums over regions.\"");
eq(missing(B3, ["(FPA FOD, third edition, fires of 2001 to 2013; Short 2015)", "By AFC's count", "about 7.6 times", "(3,177 homes a year against 417; 9.5 or 6.4 times with 2 or 3 people a home)",
  "about three quarters", "farm-edge fires", "(the recorded losses are of 1999 to 2020)"]), [], "c276 B3: what it says");
eq([present(B3, ["Southwest", "5,501"]), times(all, "Planned fires can be left out")], [[], 1], "c276 B3: no western figure, and once only");
eq(references.filter((l) => l.startsWith("- Short, K. C. (2015)") && l.includes("doi:10.2737/RDS-2013-0009.3.")).length, 1, "c276 B3: its reference");
added.push(B3);

// ---------------------------------------------------------------- B4: the heat loss depends on the curve
const step2 = (md.split("  2. *WBGT to work lost.*")[1] || "").split("\n  3. *Hours and air conditioning.*")[0];
const B4 = flat(step2.split("\n\n").find((p) => p.trim().startsWith("The choice of curve matters.")) || "").trim();
eq(missing(B4, ["HOTHAPS", "as printed in Romanovska et al. 2026, p. 13, a preprint", "12 sample assets", "were about 75% lower or more",
  "above 40 C, or above 35 C for heavy work, the HOTHAPS loss can be the higher", "not with measured output", "does not know which is nearer the truth"]), [], "c276 B4: the paragraph is in step 2");
ok(flat(step2).indexOf("46% for moderate and 61% for heavy.") < flat(step2).indexOf("The choice of curve matters.") && flat(step2).indexOf("The choice of curve matters.") < flat(step2).indexOf("The share lost is capped at 90%"),
  "c276 B4: between the three shares and the cap");
eq(times(all, "The choice of curve matters."), 1, "c276 B4: once");
eq(references.filter((l) => l.startsWith("- Romanovska, P. et al. (2026)") && l.includes("doi:10.21203/rs.3.rs-12046368/v1.")).length, 1, "c276 B4: its reference");
added.push(B4);
// The direction, from the two curves alone: the engine's workLoss against HOTHAPS as Romanovska et al. print it (p. 13), at
// the three dry-heat and two humid-heat WBGT values of steps 1 and 2.
const HOTHAPS = { light: [34.64, 22.72], moderate: [32.93, 17.81], heavy: [30.94, 16.64] };
const hothaps = (w, k) => 0.9 - 0.9 / (1 + (w / HOTHAPS[k][0]) ** HOTHAPS[k][1]);
const dry = [32.5, 37.5, 42.5].map((t) => wbgt(t, 30));
eq(dry.map((w) => w.toFixed(1)), ["28.1", "32.8", "37.9"], "c276 B4: the three dry-heat WBGT values");
const ratios = (w) => Object.keys(HOTHAPS).map((k) => hothaps(w, k) / workLoss(w, k));
eq([...dry, 29.5, 31.5].flatMap(ratios).filter((r) => !(r <= 1.34)), [], "c276 B4: HOTHAPS is never more than 1.34 times the engine, so no rise can reach 75%");
eq([dry[2], dry[1]].map((w) => ratios(w).map((r) => r > 1)), [[true, true, true], [false, false, true]], "c276 B4: higher above 40 C for all three, and at 35 to 40 C for heavy work only");
eq([dry[0], 29.5, 31.5].flatMap(ratios).filter((r) => r >= 1), [], "c276 B4: lower on the coolest dry days and on the humid-heat days");

// ---------------------------------------------------------------- the CHANGELOG entry, and no em dash in any new text
const own = entry("the licence table, the README and the changelog (c276)");
eq(missing(own, ["no score, figure or text that the tool returns changes", "METHODOLOGY says four new things.", "c243 and c250 below are mended in four places"]), [], "c276: the CHANGELOG entry");
eq([own, c243, ...added].filter((s) => s.includes(EM_DASH)).map((s) => s.slice(0, 60)), [], "c276: no em dash in any new text");
