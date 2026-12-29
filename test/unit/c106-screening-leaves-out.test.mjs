// c106: the method text says what the screening leaves out: losses beyond the asset, hazards not screened, and short downpours.
// Spec: Climate/specs/c106 (Test plan 1), with the spec review's wording for the rainfall sentence. Wording only: no number the
// engine returns changes. Every text is written out here, not read back from the source.
import { inflateRawSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { PDFDocument, PDFArray, decodePDFRawStream } from "pdf-lib";
import { METHOD, LIMIT_HAZARDS } from "../../src/screen.js";
import { HAZARD_IDS } from "../../src/hazards.js";
import { buildPdf, hazardPdfModel } from "../../src/report.js";
import { toXlsx } from "../../src/exports.js";
import { reportText } from "../../src/text.js";
import { PAGES } from "../../src/pages.js";
import { LINKS, REPORT } from "../../src/config.js";
import { ok, eq, sample } from "./check.mjs";

const A = "Damage, downtime and value at risk are the asset's own: losses at suppliers, customers, utilities or other sites, or from a cut access road, power or water supply, are left out.";
const B = "Hazards not screened include hail, extreme cold, landslides, ground movement under the building (shrink-swell clay, mining, sinkholes), surface water and groundwater flooding, and extratropical windstorms: the scores say nothing about them.";
const C = "It covers the asset's own damage and lost operations only: losses at suppliers, customers, utilities or other sites are left out.";
// The second sentence of D is the orchestrator's short form (decision of 27 December 2026): the spec's longer one took the
// portfolio PDF of 12 caught assets to a ninth page (c220's test).
const D = "The wettest 5 days are a multi-day total from global climate models, not a measure of short downpours. Research points to those increasing; this tool does not estimate that. The change in the wettest 5 days may read low: averaged over IPCC regions, the high scenario's change by 2100 is below the IPCC's lower bound for 4 C of warming in most of the 13 regions AFC tested, and the reason is not known.";
const E = "Hail, extreme cold, landslides and ground movement under the building are not screened either. Losses are the asset's own: those at suppliers, customers, utilities or other sites, or from a cut access road, power or water supply, are left out.";

const { res } = await sample();
const full = res.full;
const times = (hay, needle) => hay.split(needle).length - 1;
const md = reportText(full);

// ---------------------------------------------------------------- 1. each sentence once, in its own text
eq([METHOD.limits.length, LIMIT_HAZARDS.length], [15, 15], "c106: fifteen limits and fifteen tags");
eq([METHOD.limits[12], METHOD.limits[13]], [A, B], "c106: the thirteenth and fourteenth limits, word for word");
eq([times(METHOD.limits.join("\n"), A), times(METHOD.limits.join("\n"), B)], [1, 1], "c106: each new limit once");
eq([LIMIT_HAZARDS[12], LIMIT_HAZARDS[13]], [["river_flood", "coastal_flood", "tropical_cyclone", "wildfire"], "portfolio"], "c106: their tags");
ok(METHOD.var.startsWith(`Value at risk: expected annual damage x asset value, plus operations lost x annual revenue where a revenue column is given. ${C} Present value`) && times(METHOD.var, C) === 1,
  "c106: the sentence on the asset's own losses is the second of METHOD.var, once");
eq(times(METHOD.scenarios, D), 1, "c106: the rainfall sentences once in METHOD.scenarios");
eq(times(md, E), 1, "c106: the text report's two sentences, once");
const WILDFIRE = "Summed over the eastern United States (the Midwest included) and the Southern Great Plains (Kansas, Oklahoma and Texas), this method's wildfire damage is far above recorded building losses (methodology, section 7).";   // c199
ok(md.includes(`extratropical windstorms are not modelled. ${E} ${WILDFIRE} Today's days above 35 C`), "c106: the text report's sentences follow the one on windstorms");
// the limits before these keep their places (c199's wildfire limit is the eleventh)
eq(METHOD.limits.slice(0, 12).map((t) => t.slice(0, 24)), ["Indicative screening for", "Each asset is a single p", "River and coastal flood ", "Small rivers and streams", "Coastal flood maps use m",
  "The local sea level rise", "Wind covers tropical cyc", "Climate projections are ", "Damage and disruption us", "Temperature rise, rainfa", "The wildfire score rests", "Today's count of days ab"],
  "c106: the twelve limits before these keep their order");

// ---------------------------------------------------------------- 2. which hazard PDF prints what
const asset = full.assets.find((a) => a.overall);
const model = (h) => hazardPdfModel(full, asset, h);
eq(HAZARD_IDS.filter((h) => model(h).limits.includes(A)), ["river_flood", "coastal_flood", "tropical_cyclone", "wildfire"], "c106: the own-losses limit is in the four PDFs that print damage and downtime");
eq(HAZARD_IDS.filter((h) => model(h).limits.includes(B)), [], "c106: no hazard PDF prints the list of hazards not screened");
eq(HAZARD_IDS.filter((h) => model(h).method.scenarios.includes(D)), ["precipitation_change"], "c106: the rainfall PDF alone prints the rainfall sentences");

// ---------------------------------------------------------------- 3. the outputs that print the method in full
const doc = await PDFDocument.load(await buildPdf({ result: full, image: null, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: LINKS.pdfFooter }));
const pdfText = doc.getPages().map((p) => {
  const c = p.node.Contents();
  const streams = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
  const body = streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1")).join("\n");
  return [...body.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)].map((m) => Buffer.from(m[1], "hex").toString("latin1")).slice(3, -1).join(" ");
}).join(" ");
// the .xlsx is a ZIP: read each entry from the central directory, inflating the deflated ones
const xlsx = Buffer.from(await toXlsx(full, LINKS.exportFooter)), end = xlsx.length - 22, sheets = [];
for (let i = 0, p = xlsx.readUInt32LE(end + 16); i < xlsx.readUInt16LE(end + 10); i++) {
  const how = xlsx.readUInt16LE(p + 10), size = xlsx.readUInt32LE(p + 20), local = xlsx.readUInt32LE(p + 42);
  const start = local + 30 + xlsx.readUInt16LE(local + 26) + xlsx.readUInt16LE(local + 28), raw = xlsx.subarray(start, start + size);
  sheets.push((how === 8 ? inflateRawSync(raw) : raw).toString("utf8"));
  p += 46 + xlsx.readUInt16LE(p + 28) + xlsx.readUInt16LE(p + 30) + xlsx.readUInt16LE(p + 32);
}
const excel = sheets.join("\n").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&amp;/g, "&");
const escHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
for (const [name, text] of [["A", A], ["B", B], ["C", C], ["D", D]]) {
  ok(pdfText.includes(text), `c106: the portfolio PDF prints ${name}`);
  ok(PAGES.method.includes(escHtml(text)), `c106: the method page prints ${name}`);
  ok(excel.includes(text), `c106: the Excel file prints ${name}`);
}
eq([pdfText.includes(E), PAGES.method.includes(escHtml(E)), excel.includes(E)], [false, false, false], "c106: the text report's sentences are in the text report only");

// ---------------------------------------------------------------- 4. what the sentences do not say
eq([A, B, C, E].flatMap((t) => ["floor", "minimum", "lower bound"].filter((w) => t.toLowerCase().includes(w))), [], "c106: the asset's own figures are not called a floor, a minimum or a lower bound");
eq([A, B, C, D, E].filter((t) => t.includes("%") || t.includes(String.fromCharCode(0x2014))), [], "c106: no percentage and no em dash in any new sentence");

// ---------------------------------------------------------------- 5. README and METHODOLOGY
const flat = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8").replace(/\s+/g, " ");
const readme = flat("README.md"), method = flat("docs/METHODOLOGY.md");
eq(["Hail, extreme cold, landslides and ground movement under the building (shrink-swell clay, mining, sinkholes) are not screened either.",
  "Published research points to short heavy rain increasing; the tool does not estimate that change.",
  "The change in the wettest 5 days may read low; METHODOLOGY section 7 gives the check.",
  "Damage, downtime and value at risk are the asset's own. Losses at suppliers, customers, utilities or other sites, or from a cut access road, power or water supply, are left out."].filter((s) => !readme.includes(s)), [], "c106 README: the three limits");
eq(["also given as a percentage of the total value of the located assets", "**Other hazards not screened.**", "**Rainfall: no short downpours, and the change may read low",
  "IPCC AR6 finds that the evidence on such rain is limited but points to an increase",
  "each with one fine-scale model (4.5 km) run once under RCP8.5", "by about 10% to 17% and about 12% under RCP8.5", "**The asset's own losses only.**",
  "10.1017/9781009157896.013", "10.3389/fclim.2024.1419704", "10.1038/s41467-019-09776-9"].filter((s) => !method.includes(s)), [], "c106 METHODOLOGY: sections 2 and 7 and the references");
