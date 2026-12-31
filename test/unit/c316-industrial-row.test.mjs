// c316: METHODOLOGY says that industrial assets take Hazus's heavy industry row, and what that means for food, drink,
// chemical and refining sites. Words only: no score, figure or text that the tool returns changes. Spec: Climate/specs/c316.
// The engine's side is pinned too, so that a later change of row cannot leave the passage stale unseen.
import { readFileSync } from "node:fs";
import { ok, eq, sample } from "./check.mjs";
import { METHOD } from "../../src/screen.js";
import { assetClass, floodDowntimeDays, damageDowntimeDays } from "../../src/impacts.js";
import { reportText } from "../../src/text.js";
import { PAGES } from "../../src/pages.js";

const EM_DASH = String.fromCharCode(0x2014);
const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const flat = (s) => s.replace(/\s+/g, " ");
const times = (hay, needle) => hay.split(needle).length - 1;
const present = (text, parts) => parts.filter((s) => text.includes(s));

const md = read("docs/METHODOLOGY.md"), all = flat(md), log = read("CHANGELOG.md");
// A top-level bullet of METHODOLOGY, from its bold opening to the next one, with line breaks read as spaces.
const bullet = (opening) => flat((md.split(`- **${opening}`)[1] || "").split("\n- **")[0]);
const downtime = bullet("Flood downtime** (changed"), classes = bullet("The asset class is read from the free-text type");

// ---------------------------------------------------------------- 1: the words, each once and in its own bullet
const A1 = "Industrial and agricultural assets have one Hazus row for any depth (for industrial assets, that of heavy industry, class IND1) and no total-loss line, so they take that row";
const A2 = [
  "If a food, drink, chemical, pharmaceutical or refining site is labelled \"Industrial\", read its downtime days as heavy industry's:",
  "among its other industrial classes, Hazus has one for food, drugs and chemicals (IND3), whose industry codes (SIC 20, 21, 28 and 29) take in drinks and petroleum refining (Flood Technical Manual 2.1, Table 3.1).",
  "Counted the same way (the middle of the range plus every add-on), and short of a total loss, its row in Table 14.12 gives 15 months for floods under 1.2 m and 19.5 from 1.2 to 2.4 m, against the 6 used here;",
  "its recovery times after wind are shorter than heavy industry's, which the engine uses after wind and fire alike (Hurricane Technical Manual 4.2.3, Table 8-15).",
  "Recorded times back to operation after a flood vary widely: about two weeks for a fertiliser plant and seven for the refinery beside it (Kansas, 2007; CVR Energy 2013),",
  "under five months for a drug plant largely flooded to 0.9 to 1.2 m (North Carolina, 2024; Baxter 2025, ISPE 2026), about nine months for a refinery that also had wind damage (Louisiana, 2005; Murphy Oil 2007)",
  "and some 20 months for an ice cream factory rebuilt to withstand a higher flood (Australia, 2022; New South Wales Government 2023).",
  "These are examples and not a survey, AFC found no flood depth in the sources for the other four plants,",
  "and a return to operation, which the sources count in different ways, is not full restoration, so which row is nearer the truth is not known.",
].join(" ");
const B = "no constant was calibrated for these sites (for food, drink, chemical and refining sites, see \"Flood downtime\" in section 5).";
eq([times(downtime, A1), times(all, "that of heavy industry, class IND1")], [1, 1], "c316: which row it is, once, in \"Flood downtime\"");
eq([times(downtime, A2), times(all, A2)], [1, 1], "c316: the passage, once, in \"Flood downtime\"");
const at = (s) => downtime.indexOf(s);
ok(at("up to the existing 24-month cap.") >= 0 && at("up to the existing 24-month cap.") < at(A2) && at(A2) < at("Hazus calls its restoration times draft estimates"),
  "c316: the passage is after the 24-month cap and before the draft estimates");
eq([times(classes, B), times(all, "see \"Flood downtime\" in section 5). A type that says only")], [1, 1], "c316: the pointer, once, in the bullet on the asset type");

// ---------------------------------------------------------------- 2: the engine's side
for (const type of ["Oil refinery", "Chemical plant", "Food production"]) {
  const cls = assetClass(type);
  eq([cls.label, cls.hazus, cls.months], ["Industrial", "IND1", [6, 6, 6, 18]], `c316: ${type} takes the heavy industry row`);
  eq([0.9, 1.8].map((d) => floodDowntimeDays(d, cls, 0).toFixed(1)), ["182.4", "182.4"], `c316: ${type}, days at 0.9 and 1.8 m`);
}

// ---------------------------------------------------------------- 3: the Hazus side
// Flood Technical Manual 2.1, Table 14.12: the physical range in months, then the add-ons the row prints (dry-out, permits,
// contractor, hazardous materials; IND1 prints no contractor figure). The engine's rule: middle of the range plus every add-on.
const months = ([lo, hi], addOns) => (lo + hi) / 2 + addOns.reduce((s, x) => s + x, 0);
const ind = assetClass("Oil refinery");
eq([months([1, 3], [1, 2, 1]), months([6, 10], [1, 2, 3, 1]), months([10, 15], [1, 2, 3, 1])], [6, 15, 19.5], "c316: IND1, and IND3 at 0 to 4 ft and 4 to 8 ft");
eq([months([1, 3], [1, 2, 1]), ind.months[0]], [6, 6], "c316: the engine's figure is the IND1 row by the same rule");

// ---------------------------------------------------------------- 4: wind (and fire, which uses the same function)
// Hurricane Technical Manual 4.2.3, Table 8-15: the IND3 multipliers at losses of 0, 2, 10, 50 and 100%.
const ind3 = { ...ind, wind: [0.5, 0.2, 0.2, 0.3, 0.4] };
eq([0.01, 0.02, 0.05, 0.1, 0.11, 0.5, 1].filter((r) => !(damageDowntimeDays(r, ind3) < damageDowntimeDays(r, ind))), [], "c316: IND3 recovers sooner after wind at every loss");

// ---------------------------------------------------------------- 5: the bounds
// A CHANGELOG entry, from the end of its heading to the next heading.
const own = flat((log.split("for food, chemical and refining sites (c316)")[1] || "").split("\n### ")[0]);
eq(present(A2, ["too low", "too short", "wrong", "times as long", "openly licensed", "only recorded"]), [], "c316: the passage claims no more than it knows");
eq(A2.match(/\b[Ll]\d{3}\b|\bh\d{3}\b|\blab\b|\b456\b|\b593\b|\b592\.8\b/g), null, "c316: no lab number");
ok(!own.includes("only recorded"), "c316: nor does the CHANGELOG entry say only recorded");

// ---------------------------------------------------------------- 6: the references
const references = (md.split("\n## References")[1] || "").split("\n").filter((l) => l.startsWith("- "));
const SOURCES = [
  ["- Baxter International (2025) ", "https://www.baxter.com/news-insights/baxter-reports-fourth-quarter-full-year-2024-results.", "Baxter 2025"],
  ["- CVR Energy (2013) ", "https://www.sec.gov/Archives/edgar/data/1376139/000104746913002747/a2213643z10-k.htm.", "CVR Energy 2013"],
  ["- ISPE (2026) ", "https://ispe.org/pharmaceutical-engineering/ispeak/crisis-management-and-partnership-us-food-and-drug-administration.", "ISPE 2026"],
  ["- Murphy Oil Corporation (2007) ", "https://www.sec.gov/Archives/edgar/data/0000717423/000119312507044355/d10k.htm.", "Murphy Oil 2007"],
  ["- New South Wales Government (2023) ", "https://www.nsw.gov.au/media-releases/iconic-lismore-ice-cream-factory-reopens.", "New South Wales Government 2023"],
];
for (const [start, url, cited] of SOURCES) {
  const found = references.filter((l) => l.startsWith(start));
  eq([found.length, found.every((l) => l.endsWith(url) && l.includes("read 31 December 2026")), times(A2, cited)], [1, true, 1], `c316: one reference, named in the passage: ${cited}`);
}

// ---------------------------------------------------------------- 7: not in the tool's texts
const { res } = await sample();
eq([JSON.stringify(METHOD), reportText(res.full), JSON.stringify(PAGES)].map((s) => s.includes("food, drugs and chemicals")), [false, false, false],
  "c316: nothing the engine prints says it");

// ---------------------------------------------------------------- 8: the CHANGELOG entry, and no em dash in any new text
eq(["no score, figure or text that the tool returns changes", "which Hazus row industrial assets take: heavy industry's", "do not settle which row is nearer the truth"]
  .filter((s) => !own.includes(s)), [], "c316: the CHANGELOG entry");
eq([A1, A2, B, own, ...references.filter((l) => SOURCES.some(([start]) => l.startsWith(start)))].filter((s) => s.includes(EM_DASH)).map((s) => s.slice(0, 60)), [],
  "c316: no em dash in any new text");
