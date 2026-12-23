// c095, spec test plan 4 and 5: the 12 sample assets on main's code (the clone) and on the branch's, and the PDF page counts
// of both. A measurement, not a test: it makes no checks and reports at exit. Removed from the branch before the build is
// submitted.
import { writeSync } from "node:fs";
import * as branchScreen from "../../src/screen.js";
import * as branchReport from "../../src/report.js";
import { REPORT } from "../../src/config.js";
import { Reader } from "../../src/grids.js";
import { HAZARD_IDS } from "../../src/hazards.js";
import * as mainScreen from "../../../../engine/src/screen.js";
import * as mainReport from "../../../../engine/src/report.js";
import { Reader as MainReader } from "../../../../engine/src/grids.js";
import { fakeEnv } from "../env.mjs";
import { sample } from "./check.mjs";

const { rows } = await sample();
const run = async (S) => S.buildResult(await S.screenPortfolio(rows, fakeEnv(), {}), "2026-12-03");
const before = await run(mainScreen), after = await run(branchScreen);

// every path at which the two differ (array positions written with their index under limits, else [*]), and how often
const paths = new Map();
const walk = (a, b, p) => {
  if (a && b && typeof a === "object" && typeof b === "object" && !(Array.isArray(a) && a.length !== b.length)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) walk(a[k], b[k], Array.isArray(a) ? `${p}[${p.endsWith("limits") ? k : "*"}]` : `${p}.${k}`);
  } else if (JSON.stringify(a) !== JSON.stringify(b)) paths.set(p, (paths.get(p) || 0) + 1);
};
for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) walk(before[k], after[k], k);

const { PDFDocument } = await import("pdf-lib");
const args = (res) => ({ result: res.full, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: "https://example" });
const portfolio = async (R, res) => (await PDFDocument.load(await R.buildPdf({ ...args(res), image: null }))).getPageCount();
const every = async (R, Rd, res) => {
  const reader = new Rd(fakeEnv()), out = new Map(), printed = new Set();
  for (const a of res.full.assets.filter((x) => x.scores)) for (const h of HAZARD_IDS) {
    const maps = await R.hazardPdfMaps(reader, a, h);
    out.set(`${a.ref}/${h}`, (await PDFDocument.load(await R.buildHazardPdf({ ...args(res), asset: a, hazard: h, maps }))).getPageCount());
    if (R.hazardPdfModel(res.full, a, h).limits.some((t) => t.includes("generic published curves"))) printed.add(`${a.ref}/${h}`);
  }
  return { out, printed };
};
const pb = await portfolio(mainReport, before), pa = await portfolio(branchReport, after);
const eb = await every(mainReport, MainReader, before), ea = await every(branchReport, Reader, after);
const count = (m, keys) => keys.reduce((s, k) => ({ ...s, [m.get(k)]: (s[m.get(k)] || 0) + 1 }), {});
const all = [...ea.out.keys()], withLimit = [...ea.printed];
const changed = all.filter((k) => eb.out.get(k) !== ea.out.get(k)).map((k) => `${k} ${eb.out.get(k)}>${ea.out.get(k)}`);
const five = withLimit.filter((k) => eb.out.get(k) === 5);
const at = (k) => `${k} main=${eb.out.get(k)} branch=${ea.out.get(k)}`;
const oldL = before.full.method.limits, newL = after.full.method.limits;

const lines = [
  `C095 cmp assets=${after.full.assets.length} paths that differ: ${[...paths].map(([p, n]) => `${p}${n > 1 ? ` x${n}` : ""}`).join(", ")}`,
  `C095 cmp limits main=${oldL.length} branch=${newL.length} length old=${oldL[8].length} new=${newL[8].length}; compact same=${JSON.stringify(before.compact) === JSON.stringify(after.compact)}; text same=${before.text === after.text}`,
  `C095 cmp portfolio PDF pages main=${pb} branch=${pa}`,
  `C095 cmp P12: ${at("P12/river_flood")}; ${at("P12/coastal_flood")}`,
  `C095 cmp a 5-page hazard PDF on main that prints the limit: ${five.length ? at(five[0]) : "none"} (${five.length} of ${withLimit.length} that print it are at 5 on main)`,
  `C095 cmp hazard PDFs by page count, all ${all.length}: main=${JSON.stringify(count(eb.out, all))} branch=${JSON.stringify(count(ea.out, all))}; the ${withLimit.length} that print the limit: main=${JSON.stringify(count(eb.out, withLimit))} branch=${JSON.stringify(count(ea.out, withLimit))}`,
  `C095 cmp changed page counts (${changed.length}): ${changed.join(", ")}`,
];
process.on("exit", () => {
  const buf = Buffer.from(`\n${lines.join("\n")}\n`);
  let done = 0;
  while (done < buf.length) { try { done += writeSync(2, buf, done); } catch (e) { if (e.code !== "EAGAIN") throw e; } }
});
