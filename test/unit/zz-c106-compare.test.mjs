// c106, spec Test plan 3 and 4: the 12 sample assets on main's code (the clone) and on the branch's. A measurement, not a
// test: it makes no checks and reports at exit. Removed before the commit; a copy is kept beside the build notes.
import { createHash } from "node:crypto";
import { writeSync } from "node:fs";
import { PDFDocument, PDFArray, decodePDFRawStream } from "pdf-lib";
import * as bS from "../../src/screen.js";
import * as bR from "../../src/report.js";
import * as bE from "../../src/exports.js";
import * as bT from "../../src/text.js";
import { REPORT } from "../../src/config.js";
import { HAZARD_IDS } from "../../src/hazards.js";
import * as mS from "../../../../engine/src/screen.js";
import * as mR from "../../../../engine/src/report.js";
import * as mE from "../../../../engine/src/exports.js";
import * as mT from "../../../../engine/src/text.js";
import { fakeEnv } from "../env.mjs";
import { sample } from "./check.mjs";

const out = [];
process.on("exit", () => {
  const buf = Buffer.from(`\n${out.map((l) => `CMP ${l}`).join("\n")}\n`);
  let done = 0;
  while (done < buf.length) { try { done += writeSync(2, buf, done); } catch (e) { if (e.code !== "EAGAIN") throw e; } }
});

const { rows } = await sample();
const run = async (S) => S.buildResult(await S.screenPortfolio(rows, fakeEnv(), {}), "2026-12-03");
const before = await run(mS), after = await run(bS);
const sha = (v) => createHash("sha256").update(typeof v === "string" ? v : JSON.stringify(v)).digest("hex").slice(0, 16);
out.push(`assets ${after.full.assets.length}; full without method: main ${sha({ ...before.full, method: null })} branch ${sha({ ...after.full, method: null })}`);
out.push(`method keys that differ: ${Object.keys(after.full.method).filter((k) => JSON.stringify(before.full.method[k]) !== JSON.stringify(after.full.method[k])).join(", ")}`);
out.push(`limits 0 to 10 equal main's: ${JSON.stringify(after.full.method.limits.slice(0, before.full.method.limits.length)) === JSON.stringify(before.full.method.limits)} (main has ${before.full.method.limits.length})`);
out.push(`compact: main ${sha(before.compact)} branch ${sha(after.compact)}`);
out.push(`short summary: main ${before.text.length} chars ${sha(before.text)}, branch ${after.text.length} chars ${sha(after.text)}`);
const ra = mT.reportText(before.full), rb = bT.reportText(after.full);
out.push(`text report: main ${ra.length} chars, branch ${rb.length} chars (+${rb.length - ra.length}, ${(100 * (rb.length - ra.length) / ra.length).toFixed(2)}%)`);
out.push(`CSV equal: ${mE.toCsv(before.full, "u") === bE.toCsv(after.full, "u")}`);

const head = out.splice(0, 3);
process.prependListener("exit", () => { out.push(...head, `rainfall PDF method page room is in the precipitation_change line above`); });
const args = (res) =>({ result: res.full, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: "https://example" });
const every = async (R, res) => {
  const m = new Map();
  for (const a of res.full.assets.filter((x) => x.overall)) for (const h of HAZARD_IDS) {
    const st = {};
    await R.buildHazardPdf({ ...args(res), asset: a, hazard: h, maps: [null, null], stats: st });
    const room = (st.end < 66 ? 0 : Math.floor((st.end - 66) / 11.2) + 1) + 40 * (5 - st.pages);
    m.set(`${a.ref} ${h}`, { h, pages: st.pages, room, moved: st.flagsMoved });
  }
  return m;
};
const ea = await every(mR, before), eb = await every(bR, after);
out.push(`hazard PDFs ${ea.size}/${eb.size}; page count changed: ${[...eb].filter(([k, v]) => v.pages !== ea.get(k).pages).map(([k, v]) => `${k} ${ea.get(k).pages}>${v.pages}`).join(", ") || "none"}`);
for (const h of HAZARD_IDS) {
  const of = (m) => [...m.values()].filter((v) => v.h === h);
  const line = (m) => `pages ${[...new Set(of(m).map((v) => v.pages))].sort().join("/")}, tightest room ${Math.min(...of(m).map((v) => v.room))}, to spare on its pages ${Math.min(...of(m).map((v) => v.room - 40 * (5 - v.pages)))}`;
  out.push(`${h}: main ${line(ea)} | branch ${line(eb)}`);
}

// the portfolio PDF: pages, and the lowest text on the last page (the footer's strings left out)
const portfolio = async (R, res) => {
  const doc = await PDFDocument.load(await R.buildPdf({ ...args(res), image: null }));
  const pages = doc.getPages(), c = pages[pages.length - 1].node.Contents();
  const streams = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
  const body = streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1")).join("\n");
  const ys = [...body.matchAll(/1 0 0 1 [\d.-]+ ([\d.-]+) Tm\s*<[0-9A-Fa-f]+>\s*Tj/g)].map((m) => Number(m[1])).slice(3, -1);
  const lowest = Math.min(...ys);
  return `${pages.length} pages, lowest text on the last at y ${lowest.toFixed(1)} (about ${Math.max(0, Math.floor((lowest - 66) / 11.2))} lines of 11.2 points to y 66)`;
};
out.push(`portfolio PDF: main ${await portfolio(mR, before)} | branch ${await portfolio(bR, after)}`);
