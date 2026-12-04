// Keeps the generated parts of docs/METHODOLOGY.md in step with the code: the hazard table (measures, bands,
// impacts, sources), the scenarios, the impact and value-at-risk method, the limits and the attribution, all read
// from src/hazards.js, src/screen.js and src/config.js.
//   node scripts/docs.mjs           rewrite the block between the markers
//   node scripts/docs.mjs --check   exit 1 if the block is out of date (run by the unit tests and CI)
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { HAZARDS } from "../src/hazards.js";
import { METHOD } from "../src/screen.js";
import { ATTRIBUTION, SCENARIOS, YEARS, APP } from "../src/config.js";

const FILE = new URL("../docs/METHODOLOGY.md", import.meta.url);
const START = "<!-- generated:start (npm run docs) -->", END = "<!-- generated:end -->";
const cell = (s) => String(s ?? "").replace(/\|/g, "/").replace(/\s+/g, " ").trim();

export function generated() {
  const out = [START, "", `_Generated from the code of version ${APP.version}. Edit src/hazards.js, src/screen.js or src/config.js, then run \`npm run docs\`._`, ""];
  out.push("### Scoring", "", METHOD.scale, "");
  out.push("### Scenarios and horizons", "", METHOD.scenarios, "");
  out.push("| Family | Scenarios | Horizons |", "| --- | --- | --- |");
  out.push(`| SSP (CMIP6) | ${Object.values(SCENARIOS.ssp).map((s) => `${s.label} (${s.plain})`).join(", ")} | ${YEARS.map((y) => `${y.label} (${y.window})`).join(", ")} |`);
  out.push(`| RCP (CMIP5) | ${Object.values(SCENARIOS.rcp).map((s) => `${s.label} (${s.plain})`).join(", ")} | ${YEARS.map((y) => `${y.label} (${y.window})`).join(", ")} |`, "");
  out.push("### Hazards, bands and sources", "");
  out.push("| Hazard | Type | What is measured | 1 Very low | 2 Low | 3 Medium | 4 High | 5 Very high | Impact | Source |");
  out.push("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const h of HAZARDS) out.push(`| **${cell(h.label)}** | ${h.type} | ${cell(h.measure)} | ${h.bands.map(cell).join(" | ")} | ${cell(h.impact || "Shown as a change; not converted to money")} | ${cell(h.source)} |`);
  out.push("", "### Impacts", "", METHOD.impacts, "", "### Value at risk", "", METHOD.var, "", "### Limits", "");
  for (const l of METHOD.limits) out.push(`- ${l}`);
  out.push("", "### Attribution", "", ATTRIBUTION, "", END);
  return out.join("\n");
}

export function current() {
  const md = readFileSync(FILE, "utf8");
  const a = md.indexOf(START), b = md.indexOf(END);
  if (a < 0 || b < 0) throw new Error("docs/METHODOLOGY.md has lost its generated markers");
  return { md, a, b: b + END.length };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const { md, a, b } = current();
  const next = md.slice(0, a) + generated() + md.slice(b);
  if (process.argv.includes("--check")) {
    if (next !== md) { console.error("docs/METHODOLOGY.md is out of date: run npm run docs"); process.exit(1); }
    console.log("docs/METHODOLOGY.md is up to date");
  } else {
    writeFileSync(FILE, next);
    console.log(next === md ? "docs/METHODOLOGY.md already up to date" : "docs/METHODOLOGY.md updated");
  }
}
