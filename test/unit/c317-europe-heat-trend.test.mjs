// c317: METHODOLOGY section 7 says that in western Europe the rise in hot days may read low for a second reason, the models'
// slower trend. Words only: no score, figure or text that the tool returns changes. Spec: Climate/specs/c317.
import { readFileSync } from "node:fs";
import { ok, eq, sample } from "./check.mjs";
import { METHOD } from "../../src/screen.js";
import { reportText } from "../../src/text.js";
import { PAGES } from "../../src/pages.js";

const EM_DASH = String.fromCharCode(0x2014);
const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const flat = (s) => s.replace(/\s+/g, " ");
const times = (hay, needle) => hay.split(needle).length - 1;
const missing = (text, parts) => parts.filter((s) => !text.includes(s));
const present = (text, parts) => parts.filter((s) => text.includes(s));

const { res } = await sample();
const md = read("docs/METHODOLOGY.md"), all = flat(md), log = read("CHANGELOG.md");

// The passage, as the end of the bullet "Today's hot days can read low.", with line breaks read as spaces.
const ANCHOR = "That is AFC's reasoning, not a measurement.";
const PASSAGE = "In western Europe there is a second, separate reason, and it concerns the trend: from 1950 to 2022 the hottest day of summer, averaged over land from 45 to 55 N and 5 W to 15 E, warmed faster for each degree of global warming than in all but 4 of 273 CMIP6 model runs (Vautard et al. 2023, pp. 1, 2 and 4), so the rise from today's count to later years in SSP views, which rest on CMIP6 models, may read low there as well. The paper measures temperatures, not days above 35 C, finds no significant gap for the summer's average daily maximum (p. 4), and leaves open whether the gap for the hottest day will last (p. 6); the step to the count is AFC's reasoning, and AFC has not tested its own heat layer against this.";
const hot = flat((md.split("- **Today's hot days can read low.")[1] || "").split("\n- **")[0]).trim();
const passage = (hot.split(ANCHOR)[1] || "").trim();
eq(passage, PASSAGE, "c317: the passage ends the bullet, straight after \"That is AFC's reasoning, not a measurement.\"");
eq([times(hot, ANCHOR), times(all, PASSAGE), times(all, "In western Europe there is a second, separate reason")], [1, 1, 1], "c317: once, and nowhere else in METHODOLOGY");

// Its bounds: the area, "may read low", temperatures and not a count of days, the hottest day and not the summer's average,
// and AFC's own layer not tested. No trend figure, no firm claim, nothing on RCP views.
eq(missing(passage, ["45 to 55 N and 5 W to 15 E", "may read low", "not days above 35 C", "no significant gap for the summer's average daily maximum (p. 4)",
  "leaves open whether the gap for the hottest day will last", "AFC has not tested its own heat layer"]), [], "c317: the passage holds its bounds");
eq(present(passage, ["3.4", "will read low", "RCP"]), [], "c317: and goes no further");

// The reference.
const references = (md.split("\n## References")[1] || "").split("\n").filter((l) => l.startsWith("- "));
const cited = references.filter((l) => l.startsWith("- Vautard, R. et al. (2023)"));
eq([cited.length, cited.every((l) => l.includes("doi:10.1038/s41467-023-42143-3.") && l.includes("not used by the engine"))], [1, true], "c317: one reference, with its DOI and \"not used by the engine\"");

// Nothing the engine returns says it.
eq([METHOD.limits.join(" "), reportText(res.full), PAGES.method, read("README.md")].map((s) => s.includes("Vautard")), [false, false, false, false], "c317: not in the limits, the text report, the method page or the README");

// The CHANGELOG entry, and no em dash in any new text.
const own = flat((log.split("may read low for a second reason (c317)")[1] || "").split("\n### ")[0]);
ok(own.includes("no score, figure or text that the tool returns changes"), "c317: the CHANGELOG entry");
eq([own, passage, ...cited].filter((s) => s.includes(EM_DASH)).map((s) => s.slice(0, 60)), [], "c317: no em dash in any new text");
