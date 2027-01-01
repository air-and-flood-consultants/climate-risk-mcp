// c277: METHODOLOGY's limit "One curve for each use and continent" says what follows for one building, for a total and for
// the choice of curve. Words only: no score, figure or text that the tool returns changes. Spec: Climate/specs/c277.
// The texts are written out here, not read back from the document. Part B (the curve itself) has its own block.
import { readFileSync } from "node:fs";
import { ok, eq } from "./check.mjs";
import { METHOD } from "../../src/screen.js";
import { PAGES } from "../../src/pages.js";

const EM_DASH = String.fromCharCode(0x2014);
const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const flat = (s) => s.replace(/\s+/g, " ");
const times = (hay, needle) => hay.split(needle).length - 1;

const md = read("docs/METHODOLOGY.md"), all = flat(md), log = read("CHANGELOG.md");
const references = md.slice(md.indexOf("\n## References"));
const OPENING = "- **One curve for each use and continent.**";
const NEXT = "- **Defences hold up to their standard and do nothing beyond it.**";
const bullet = flat(md.slice(md.indexOf(`\n${OPENING}`) + 1, md.indexOf(`\n${NEXT}`)));
const entry = (log.split("### Documented: one building's flood damage can be far from the figure shown (c277)")[1] || "").split("\n### ")[0];

// ---------------------------------------------------------------- the bullet's present words, unchanged and first
const BEFORE = OPENING + " Homes, commerce or industry, by continent. Storeys, age, material and basements are not read. " +
  "JRC gives North America some damage at 0 m, which its report puts down to basements; the engine leaves it out " +
  "(see \"Flood damage curves\", above).";
eq([times(all, OPENING), times(all, NEXT)], [1, 1], "c277: the limit and the one after it are each in METHODOLOGY once");
ok(bullet.startsWith(`${BEFORE} - *One building can be far from the figure.*`), "c277: the limit's words are as before, with the new points straight after them");

// ---------------------------------------------------------------- A1, A2: one building, and the total
const A1 = "- *One building can be far from the figure.* The JRC report describes each continental curve as an average of the " +
  "published damage curves it found for that use on that continent (pp. 9 and 57). It is an average of curves, not of " +
  "recorded losses. At the same depth, one building can lose far more or far less than its curve gives. A study of " +
  "United States flood insurance claims from 1972 to 2014 shows how far, for one kind of building. For one-storey homes " +
  "with no basement, with water 1 ft (0.3 m) above the first occupied floor, the median claim was 11% of the building's " +
  "value, and the middle half of the claims ran from 4% to 30% (Wing et al. 2020, p. 3 and Figure 1). That is one " +
  "country, insured homes and structural damage only, and the depth is above the floor, not above the ground. It is not " +
  "a range to put round the engine's figure. Businesses differ too. In a postal survey after the July 2018 floods in " +
  "western Japan, the damage cost that businesses reported, as a share of their assets other than land, varied widely at " +
  "a similar depth (Kuroda et al. 2022, p. 497).";
const A2 = "- *Adding up sites does not remove an error they share.* If a curve is too high at some depth, it is too high " +
  "there for every site that uses it. A flood map that reads too deep across an area does the same to every site in that " +
  "area. This is AFC's reasoning, not a tested result.";
eq([times(all, A1), times(all, A2)], [1, 1], "c277: A1 and A2 are each in METHODOLOGY once");
ok(bullet.includes(`${A1} ${A2}`), "c277: and in that order, inside the limit");
eq(["15.9%", "typical", "has found no", "Neither study tested"].filter((s) => bullet.includes(s)), [], "c277: the limit holds none of the struck words");

// the middle half of claims is said once, and nowhere beside a figure the engine prints
eq(times(all, "4% to 30%"), 1, "c277: \"4% to 30%\" is in METHODOLOGY once");
eq([METHOD.limits.join(" "), read("README.md"), ...Object.values(PAGES)].filter((s) => s.includes("4% to 30%")).length, 0,
  "c277: and is not in the limits, the README or the pages");

const KURODA = "- Kuroda, N., Kajitani, Y. and Tatano, H. (2022) Estimating fragility curves for asset damage in business sector " +
  "caused by a flood disaster: a case of the heavy rain event of July 2018 in Japan. *Journal of JSCE* 10, 494-505. " +
  "doi:10.2208/journalofjsce.10.1_494. Cited in section 5; not used by the engine.";
eq(times(references, KURODA), 1, "c277: Kuroda et al. (2022) is in the References once");
eq([times(references, "10.1038/s41467-020-15264-2"), times(references, "10.2760/16510")], [1, 1], "c277: Wing et al. and Huizinga et al. are still there once each");

ok(entry.includes("No score, band, depth, damage, downtime or money figure changes, and no text that the tool returns."), "c277: the CHANGELOG entry is there");
eq([A1, A2, KURODA, entry].filter((t) => t.includes(EM_DASH)).length, 0, "c277: no em dash in the new texts");

// ---------------------------------------------------------------- B: the curve itself (strike with its text)
{
  const B = "- *The choice of curve is a large source of uncertainty in a flood damage figure.* A comparison of seven flood " +
    "damage models on two past floods, one in Germany and one in England, found the results very sensitive to the curve " +
    "and to the asset values (Jongman et al. 2012, p. 3733). One of the seven was JRC's earlier European model, of 2007, " +
    "with curves chosen for Germany and for the United Kingdom (p. 3742); the engine uses one average for Europe. A " +
    "sensitivity analysis of one commercial model, for the Rhine basin and for Queensland, also found the damage curve a " +
    "leading source of uncertainty in the yearly loss (Pianosi et al. 2026, pp. 1735, 1736, 1737 and 1739). It varied the " +
    "damage values of a chosen curve, and did not test other shapes of curve. Its authors include staff of the model's " +
    "developer. For the Rhine it gave the curve a wide range, which the authors say may be " +
    "too wide, and it leaves the list of studies behind the range to a thesis. It shifted one set of flood maps rather " +
    "than trying another, and it left out the uncertainty in flood protection. So AFC does not read either study as " +
    "showing whether the curve or the flood map matters more.";
  eq(times(all, B), 1, "c277 B: in METHODOLOGY once");
  ok(bullet.includes(`${A2} ${B}`) && bullet.endsWith(B), "c277 B: after A2, at the end of the limit");
  const refs = [
    "- Jongman, B. et al. (2012) Comparative flood damage model assessment: towards a European approach. *Natural Hazards " +
      "and Earth System Sciences* 12, 3733-3752. doi:10.5194/nhess-12-3733-2012. Cited in section 5; not used by the engine.",
    "- Pianosi, F. et al. (2026) Towards global sensitivity analysis of large-scale flood loss models. *Natural Hazards " +
      "and Earth System Sciences* 26, 1727-1743. doi:10.5194/nhess-26-1727-2026. Cited in section 5; not used by the engine.",
  ];
  eq(refs.map((r) => times(references, r)), [1, 1], "c277 B: Jongman et al. and Pianosi et al. are in the References once each");
  ok(flat(entry).includes("The choice of curve is a large source of uncertainty in a flood damage figure."), "c277 B: the CHANGELOG says it");
  eq([B, ...refs].filter((t) => t.includes(EM_DASH)).length, 0, "c277 B: no em dash in the new texts");
}
