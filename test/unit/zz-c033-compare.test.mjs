// c033, spec test plan 4 and 5: the 12 sample assets on main's code (the clone) and on the branch's, and the PDF page counts
// of both. A measurement, not a test: it makes no checks. It reports at exit. Removed from the branch before the hand-in.
import { writeSync } from "node:fs";
import * as branchScreen from "../../src/screen.js";
import * as branchReport from "../../src/report.js";
import { REPORT } from "../../src/config.js";
import { Reader } from "../../src/grids.js";
import * as mainScreen from "../../../../engine/src/screen.js";
import * as mainReport from "../../../../engine/src/report.js";
import { Reader as MainReader } from "../../../../engine/src/grids.js";
import { fakeEnv } from "../env.mjs";
import { sample } from "./check.mjs";

const { rows } = await sample();
const run = async (S) => S.buildResult(await S.screenPortfolio(rows, fakeEnv(), {}), "2026-12-03");
const before = await run(mainScreen), after = await run(branchScreen);

// every path at which the two differ (array positions written as [*]), and how often
const paths = new Map();
const walk = (a, b, p) => {
  if (a && b && typeof a === "object" && typeof b === "object" && !(Array.isArray(a) && a.length !== b.length)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) walk(a[k], b[k], Array.isArray(a) ? `${p}[*]` : `${p}.${k}`);
  } else if (JSON.stringify(a) !== JSON.stringify(b)) paths.set(p, (paths.get(p) || 0) + 1);
};
for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) walk(before[k], after[k], k);
const limits = after.full.method.limits, added = limits.filter((t) => !before.full.method.limits.includes(t));
const keptSame = JSON.stringify(limits.filter((t) => !added.includes(t))) === JSON.stringify(before.full.method.limits);
const bare = (f) => JSON.stringify({ ...f, attribution: undefined, method: { ...f.method, limits: undefined } });

const pages = async (S, R, Rd, res) => {
  const args = { result: res.full, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: "https://example" };
  const strings = await R.buildPdf({ ...args, image: null });
  const out = { portfolio: (Buffer.from(strings).toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length };
  const { PDFDocument } = await import("pdf-lib");
  out.portfolio = (await PDFDocument.load(strings)).getPageCount();
  const reader = new Rd(fakeEnv());
  for (const ref of ["P02", "P12"]) {
    const a = res.full.assets.find((x) => x.ref === ref);
    const maps = await R.hazardPdfMaps(reader, a, "sea_level_rise");
    out[ref] = (await PDFDocument.load(await R.buildHazardPdf({ ...args, asset: a, hazard: "sea_level_rise", maps }))).getPageCount();
  }
  return out;
};
const pb = await pages(mainScreen, mainReport, MainReader, before), pa = await pages(branchScreen, branchReport, Reader, after);
// every hazard PDF of every asset, on both: how many have each page count, which changed, and what is on P02's sea level page 5
const { PDFDocument, decodePDFRawStream, PDFArray } = await import("pdf-lib");
const { HAZARD_IDS } = await import("../../src/hazards.js");
const every = async (R, Rd, res) => {
  const reader = new Rd(fakeEnv()), out = new Map(), keep = new Map();
  for (const a of res.full.assets.filter((x) => x.scores)) for (const h of HAZARD_IDS) {
    const maps = await R.hazardPdfMaps(reader, a, h);
    const bytes = await R.buildHazardPdf({ result: res.full, asset: a, hazard: h, maps, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: "https://example" });
    out.set(`${a.ref}/${h}`, (await PDFDocument.load(bytes)).getPageCount());
    if (a.ref === "P02" && h === "sea_level_rise") keep.set("doc", await PDFDocument.load(bytes));
  }
  return { out, doc: keep.get("doc") };
};
const eb = await every(mainReport, MainReader, before), ea = await every(branchReport, Reader, after);
const count = (m) => [...m.values()].reduce((s, n) => ({ ...s, [n]: (s[n] || 0) + 1 }), {});
const changed = [...ea.out].filter(([k, n]) => eb.out.get(k) !== n).map(([k, n]) => `${k} ${eb.out.get(k)}>${n}`);
const strings = (doc, i) => {
  const c = doc.getPage(i).node.Contents();
  const streams = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
  const body = streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1")).join("\n");
  return [...body.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)].map((m) => Buffer.from(m[1], "hex").toString("latin1"));
};
const last = strings(ea.doc, ea.doc.getPageCount() - 1);

const msl = after.full.assets.filter((a) => ["P03", "P04", "P12"].includes(a.ref))
  .map((a) => `${a.ref} ${["ssp126", "ssp245", "ssp585"].map((s) => `${s} ${a.scores.sea_level_rise[`${s}_2100`].msl_m}`).join(" ")}`).join(" | ");

const lines = [
  `C033 cmp assets=${after.full.assets.length} fullWithoutCreditAndLimitsEqual=${bare(before.full) === bare(after.full)}`,
  `C033 cmp paths that differ: ${[...paths].map(([p, n]) => `${p}${n > 1 ? ` x${n}` : ""}`).join(", ")}`,
  `C033 cmp limits main=${before.full.method.limits.length} branch=${limits.length} added=${added.length} otherLimitsSameAndInOrder=${keptSame} addedAtIndex=${limits.indexOf(added[0])}`,
  `C033 cmp pages (portfolio, sea level P02, sea level P12) main=${pb.portfolio},${pb.P02},${pb.P12} branch=${pa.portfolio},${pa.P02},${pa.P12}`,
  `C033 cmp msl_m at 2100: ${msl}`,
  `C033 cmp hazard PDFs by page count main=${JSON.stringify(count(eb.out))} branch=${JSON.stringify(count(ea.out))}; changed (${changed.length}): ${changed.join(", ")}`,
  `C033 cmp P02 sea level, last page (${ea.doc.getPageCount()}): ${last.join(" / ")}`,
];
process.on("exit", () => {
  const buf = Buffer.from(`\n${lines.join("\n")}\n`);
  let done = 0;
  while (done < buf.length) { try { done += writeSync(2, buf, done); } catch (e) { if (e.code !== "EAGAIN") throw e; } }
});
