// c320: small corrections to the CHANGELOG, METHODOLOGY and DATA-LICENCES, and a second study on river protection in Europe.
// Documents only: no score, figure or text that the tool returns changes. Spec: Climate/specs/c320. One block for each part,
// so that a struck part takes its block. The blank lines before CHANGELOG headings (part F) were checked by hand and have no
// test: the union merge of the CHANGELOG can drop them on any branch.
import { readFileSync } from "node:fs";
import { ok, eq, sample } from "./check.mjs";
import { fakeEnv } from "../env.mjs";
import { screenPortfolio, buildResult, METHOD } from "../../src/screen.js";
import { reportText } from "../../src/text.js";
import { PAGES } from "../../src/pages.js";

const EM_DASH = String.fromCharCode(0x2014);
const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const flat = (s) => s.replace(/\s+/g, " ");
const times = (hay, needle) => hay.split(needle).length - 1;

const md = read("docs/METHODOLOGY.md"), all = flat(md), log = read("CHANGELOG.md");
// A CHANGELOG entry, from the end of its heading to the next heading.
const entry = (heading) => flat((log.split(heading)[1] || "").split("\n### ")[0]);
const c306 = entry("as an assumed office (c306)");
const c310 = entry("and \"Office with utility room\" as industrial (c310)");
const c312 = entry("why 1-in-100 figures are not summed (c312)");
const c317 = entry("may read low for a second reason (c317)");
const added = [];
const once = (hay, needle, msg) => { eq(times(hay, needle), 1, msg); added.push(needle); };

// ---------------------------------------------------------------- A: c306's entry, one version of the passage on flood damage
once(c306, "Flood damage rises in North America, by up to 37%, and mostly falls in Asia and Africa. In shallow water (0.5 m) it also rises by up to 24% in Oceania and 9% in Central and South America, and is the same in Europe. In deeper water it is up to 11% lower in Europe and up to 20% lower in Oceania. Operations lost after a flood fall by roughly 75% to 95%. Heat days lost rise by up to 7.2 times", "c320 A: the passage, between the words before and after it");
eq(times(c306, "Operations lost after a flood fall by roughly 75% to 95%."), 1, "c320 A: the sentence on operations lost is there once");
eq([times(c306, "elsewhere it moves both ways"), times(c306, "roughly 75% to and")], [0, 0], "c320 A: the second version and the broken sentence are gone");

// ---------------------------------------------------------------- B: storage of renewable energies, downtime after fire too
once(c306, "downtime after wind or fire rises by up to 5 times and heat days lost fall by a third.", "c320 B: wind or fire");

// ---------------------------------------------------------------- C: c312's entry, what the test shows
once(c312, "In a test that takes the 12 sample assets as independent, the sum is below the list's yearly damage at 1 in 100 and above it at 1 in 200. The test does not show the list's real loss.", "c320 C: a test, and what it does not show");
eq(times(c312, "the list's own figure"), 0, "c320 C: the old words are gone");

// ---------------------------------------------------------------- D: how one asset's hazards are combined in that test
once(all, "with each asset's years drawn independently and the worst of river, coast and cyclone counted for each asset, is about 6.0.", "c320 D: the worst of the three");

// ---------------------------------------------------------------- E1: what one sensitivity study varied
once(all, "(Pianosi et al. 2026, pp. 1735, 1736, 1737 and 1739). It varied the damage values of a chosen curve, and did not test other shapes of curve.", "c320 E1: not other shapes of curve");

// ---------------------------------------------------------------- E2: the assets of the Japanese survey
once(all, "as a share of their assets other than land, varied widely at a similar depth", "c320 E2: land left out");
eq(times(all, "as a share of their assets, varied"), 0, "c320 E2: the old words are gone");

// ---------------------------------------------------------------- G: c310's entry, a farm between 2% and 10% damage
once(c310, "are 60% higher at 10% damage (more than that between 2% and 10%) and 20% to 60% lower from 50% damage up", "c320 G: more than that between");

// ---------------------------------------------------------------- H: c317's entry, the years and the views
once(c317, "METHODOLOGY section 7 says that from 1950 to 2022 the hottest day of summer in western Europe warmed faster than in almost all climate model runs, so the rise in days above 35 C there in SSP views may read low.", "c320 H: the years and SSP views");

// ---------------------------------------------------------------- I: the second list of words
once(all, "Agricultural: \"wineries\", \"aquaculture\" and, since 31 December 2026, \"livestock production\". Data centre:", "c320 I: livestock production in the list");

// ---------------------------------------------------------------- J: a name given alone
once(all, "can hold only a building, a street or another place smaller than a region that is not a town or district of that name.", "c320 J: smaller than a region");
eq(times(all, "another place that is not a town"), 0, "c320 J: the old words are gone");

// ---------------------------------------------------------------- K: a second study on river protection in Europe
{
  once(all, "and it covers Europe only. A second study, which sets simulated river floods in Europe against floods seen by satellite, names the Marne, Charente and Saône in France, the Shannon and Suck in Ireland and the Severn in England as examples of protection set too high in both of the datasets it tests, FLOPROS and Paprotny et al.'s (Scarpellini et al. 2026, Appendix B3.1). At one town on each river, chosen by AFC and not by the paper, the engine's standard was 100 years at Worcester (Severn), 200 at Athlone (Shannon) and Ballinasloe (Suck), 53 at Châlons-en-Champagne (Marne), 50 at Saintes (Charente) and 58 at Mâcon (Saône) when read on 31 December 2026. This does not show what the true standard is at any of them. The engine keeps FLOPROS;", "c320 K: the sentences, in their place");
  const refs = md.slice(md.indexOf("\n## References")).split("\n").filter((l) => l.startsWith("- "));
  const at = refs.findIndex((l) => l.startsWith("- Scarpellini, L. et al. (2026)"));
  eq([refs.filter((l) => l.includes("10.5194/nhess-26-6257-2026")).length, at >= 0 && refs[at].includes("doi:10.5194/nhess-26-6257-2026.") && refs[at].includes("not used by the engine")],
    [1, true], "c320 K: one reference line, with its DOI and \"not used by the engine\"");
  ok(at > 0 && refs[at - 1].startsWith("- Sadana, T.") && refs[at + 1].startsWith("- Scott, J. H."), "c320 K: the reference is between Sadana and Scott");
  const { res } = await sample();
  eq([METHOD.limits.join(" "), reportText(res.full), PAGES.method, read("README.md")].map((s) => s.includes("Scarpellini")), [false, false, false, false], "c320 K: not in the limits, the text report, the method page or the README");

  // The six standards in the text are the engine's own at these points, so a later change to the protection grid can't leave
  // the text stale unseen.
  const TOWNS = [["Worcester", 52.1911, -2.2206], ["Châlons-en-Champagne", 48.9575, 4.365], ["Saintes", 45.7464, -0.6333],
    ["Mâcon", 46.3063, 4.8313], ["Athlone", 53.4236, -7.9425], ["Ballinasloe", 53.3275, -8.2194]];
  const run = await screenPortfolio(TOWNS.map(([name, latitude, longitude]) => ({ name, latitude, longitude })), fakeEnv(), {});
  eq(buildResult(run, "2026-12-31").full.assets.map((a) => [a.name, a.region.river_protection]),
    TOWNS.map(([name], i) => [name, [100, 53, 50, 58, 200, 200][i]]), "c320 K: the engine's river standard at the six towns");
}

// ---------------------------------------------------------------- L: the second Taiwan dataset and its credit
{
  const rows = read("DATA-LICENCES.md").split("\n").filter((l) => l.startsWith("| Architecture and Building Research Institute"));
  eq(rows.length, 1, "c320 L: one row");
  const row = rows[0] || "";
  once(row, "[basic design wind speeds by county and city](https://data.gov.tw/dataset/155772) and [typhoon occurrence rates and design wind speeds at weather stations](https://data.gov.tw/dataset/163154) |", "c320 L: both datasets");
  const REST = " The Open Data is made available to the public under the Open Government Data License, User can make use of it when complying to the condition and obligation of its terms. Open Government Data License: https://data.gov.tw/license";
  once(row, `Credit: 內政部建築研究所 [2022] [內政部建築研究所建築物耐風設計規範之各直轄市、縣市基本設計風速建議值一覽表].${REST}`, "c320 L: the first credit stays");
  once(row, `Credit for the station table: 內政部建築研究所 [2023] [臺灣地區氣象測站之颱風發生率與設計風速表].${REST} |`, "c320 L: the second credit, in full");
}

// ---------------------------------------------------------------- the CHANGELOG entry, and no em dash in any new text
const own = entry("river protection in Europe (c320)");
ok(own.includes("no score, figure or text that the tool returns changes") && own.includes("cites a second study on river protection standards in Europe"), "c320: the CHANGELOG entry");
eq([own, ...added].filter((s) => s.includes(EM_DASH)).map((s) => s.slice(0, 60)), [], "c320: no em dash in any new text");
