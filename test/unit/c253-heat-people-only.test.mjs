// c253: the limits and METHODOLOGY say that the heat figure counts people's lost working time only, not equipment or power
// output. Spec: Climate/specs/c253 (Test plan), with the limit's second sentence, which names the kinds of plant
// (orchestrator, 27 December 2026). Words only: no number the engine returns changes. Every text is written out here, not
// read back from the source.
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { PDFDocument, PDFArray, decodePDFRawStream } from "pdf-lib";
import { METHOD, LIMIT_HAZARDS } from "../../src/screen.js";
import { HAZARD_IDS } from "../../src/hazards.js";
import { assetClass } from "../../src/impacts.js";
import { buildPdf, buildHazardPdf } from "../../src/report.js";
import { toXlsx } from "../../src/exports.js";
import { PAGES } from "../../src/pages.js";
import { LINKS, REPORT } from "../../src/config.js";
import { ok, eq, sample } from "./check.mjs";

const A = "Working days lost to heat count people's lost working time only: equipment that stops or runs below its rating in heat, and power output lost to warm cooling water or low water, are not counted. For power stations, data centres, substations and process plant, the figure is not a measure of the heat risk to the equipment.";
const B = "These are hours that people lose. Equipment that stops or runs below its rating in heat, and power output lost to warm cooling water or low water, are not counted (section 7).";
const TITLE = "**Heat counts people's lost time, not equipment (added December 2026, c253).**";

const { res } = await sample();
const full = res.full;
const times = (hay, needle) => hay.split(needle).length - 1;

// ---------------------------------------------------------------- 1. the limit: once, last, its tag
const at = METHOD.limits.indexOf(A);
eq(times(METHOD.limits.join("\n"), A), 1, "c253: the limit is in METHOD.limits once, word for word");
eq(at, METHOD.limits.length - 1, "c253: it is the last limit");
ok(!!METHOD.limits[at - 1]?.startsWith("Hazards not screened include"), "c253: it follows the list of hazards not screened");
eq(LIMIT_HAZARDS[at], ["extreme_heat"], "c253: tagged extreme heat only");

// ---------------------------------------------------------------- 2. which outputs print it
const textOf = async (bytes) => {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => {
    const c = p.node.Contents();
    const streams = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
    const body = streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1")).join("\n");
    return [...body.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)].map((m) => Buffer.from(m[1], "hex").toString("latin1")).slice(3, -1).join(" ");
  }).join(" ");
};
const args = { reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: LINKS.pdfFooter };
const asset = full.assets.find((a) => a.overall);
const printing = [];
for (const hazard of HAZARD_IDS) {
  if ((await textOf(await buildHazardPdf({ ...args, result: full, asset, hazard, maps: [null, null] }))).includes(A)) printing.push(hazard);
}
eq(printing, ["extreme_heat"], "c253: of the nine hazard PDFs, only extreme heat's prints the limit");
ok((await textOf(await buildPdf({ ...args, result: full, image: null }))).includes(A), "c253: the portfolio PDF prints it");
const escHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
ok(PAGES.method.includes(escHtml(A)), "c253: the method page prints it");
// the .xlsx is a ZIP: read each entry from the central directory, inflating the deflated ones
const xlsx = Buffer.from(await toXlsx(full, LINKS.exportFooter)), end = xlsx.length - 22, sheets = [];
for (let i = 0, p = xlsx.readUInt32LE(end + 16); i < xlsx.readUInt16LE(end + 10); i++) {
  const how = xlsx.readUInt16LE(p + 10), size = xlsx.readUInt32LE(p + 20), local = xlsx.readUInt32LE(p + 42);
  const start = local + 30 + xlsx.readUInt16LE(local + 26) + xlsx.readUInt16LE(local + 28), raw = xlsx.subarray(start, start + size);
  sheets.push((how === 8 ? inflateRawSync(raw) : raw).toString("utf8"));
  p += 46 + xlsx.readUInt16LE(p + 28) + xlsx.readUInt16LE(p + 30) + xlsx.readUInt16LE(p + 32);
}
const excel = sheets.join("\n").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&amp;/g, "&");
ok(excel.includes(A), "c253: the Excel file prints it");

// ---------------------------------------------------------------- 3. METHODOLOGY: sections 5 and 7 and the references
const raw = readFileSync(new URL("../../docs/METHODOLOGY.md", import.meta.url), "utf8");
const method = raw.replace(/\s+/g, " ");
eq(times(method, B), 1, "c253: section 5's two sentences, once");
eq(times(method, TITLE), 1, "c253: section 7's bullet, once");
const bullet = (raw.split(`- ${TITLE}`)[1] || "").split(/\n(?:- |\n## )/)[0].replace(/\s+/g, " ");
ok(bullet.includes("not a measure of the heat risk to the equipment"), "c253: the bullet says what the figure does not measure");
const references = raw.slice(raw.indexOf("\n## References"));
eq(["10.1088/1748-9326/abd4a8", "10.2172/1338176"].filter((s) => !references.includes(s)), [], "c253: both references");

// ---------------------------------------------------------------- 4. what the new texts do not say
eq([/\d/.test(A), A.includes("%"), A.includes("larger")], [false, false, false], "c253: the limit has no digit, no percentage and no \"larger\"");
eq([A, B, TITLE, bullet].filter((s) => s.includes(String.fromCharCode(0x2014))), [], "c253: no em dash in any new text");

// ---------------------------------------------------------------- 5. the unused flag is gone, the heat setting stays
const centre = assetClass("Data centre");
eq([Object.keys(centre).includes("cooling"), centre.heat], [false, { intensity: "light", conditioned: 0.9 }], "c253: the data centre class has no cooling flag and keeps its heat setting");
