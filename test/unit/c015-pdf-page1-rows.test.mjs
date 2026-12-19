// c015, round 4: page 1 of the PDF keeps its "Most exposed assets" list, and the climate change figures are in the PDF. These are
// rules, not a stored hash (c115): the strings of each page are decoded from the content stream, as c003's removed test did.
//
// Why: c015's first present value line was long enough to wrap to 4 lines (5 with a map image) and the list, which stops when it
// runs out of page, lost rows (7 of 8 without an image, 4 of 8 with one) without saying so.
import { PDFDocument, PDFArray, decodePDFRawStream } from "pdf-lib";
import { buildPdf } from "../../src/report.js";
import { ok, eq, sample } from "./check.mjs";

const { res } = await sample();
const REPORT = { title: "Climate risk screening", subject: "s", creator: "c" };
const F = "ssp585_2050";
// Rows main lists on page 1 for this result when a map image is drawn (measured on main at 21bf4df7ce, 17 December 2026; without
// an image main lists all eight).
const MAIN_ROWS_WITH_IMAGE = 6;
// A JPEG that is only a header (8 bit, 1200 x 600, one channel): pdf-lib reads the size and nothing else, so page 1 is laid out as
// it is with the card's map and the picture itself is never decoded.
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x02, 0x58, 0x04, 0xb0, 0x01, 0x01, 0x11, 0x00, 0xff, 0xd9]);

const pageStrings = async (bytes) => {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => {
    const c = p.node.Contents();
    const streams = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
    const body = streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1")).join("\n");
    return [...body.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)].map((m) => Buffer.from(m[1], "hex").toString("latin1"));
  });
};
const num = (v) => (v == null ? "-" : Math.round(v).toLocaleString("en-GB"));
// The eight most exposed assets in the order buildPdf lists them: overall score for 2050 under SSP5-8.5, then damage a year.
const worst = res.full.assets.filter((a) => a.overall).sort((a, b) => b.overall[F].score - a.overall[F].score || (b.risk.per[F].ead_pct - a.risk.per[F].ead_pct)).slice(0, 8);
const prefix = (a) => a.name.slice(0, 12);
eq([worst.length, new Set(worst.map(prefix)).size], [8, 8], "the sample has eight most exposed assets with different names, so a name finds its row");
const scen = Object.entries(res.full.scenarios).flatMap(([f, sc]) => Object.entries(sc).map(([k, x]) => ({ label: x.label, p: res.full.summary.pv[`${f}${k}`] })));
ok(scen.length === 6 && scen.every((s) => Number.isFinite(s.p.value_2050) && Number.isFinite(s.p.climate_value_2050)), "the sample has six scenarios, each with a present value and a climate change part to 2050");

for (const [label, image, rows] of [["without a map image", null, worst.length], ["with a map image", JPEG, MAIN_ROWS_WITH_IMAGE]]) {
  const pages = await pageStrings(await buildPdf({ result: res.full, image, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: "https://example" }));
  const p1 = pages[0];
  const at = worst.map((a) => p1.findIndex((s) => s.startsWith(prefix(a))));
  const listed = at.filter((i) => i >= 0);
  ok(at.slice(0, rows).every((i) => i >= 0), `page 1 ${label} lists the ${rows} most exposed assets; missing: ${worst.slice(0, rows).filter((a, i) => at[i] < 0).map((a) => a.name).join(", ")}`);
  ok(listed.every((i, j) => j === 0 || i > listed[j - 1]), `page 1 ${label} lists them most exposed first`);
  if (image) ok(p1.some((s) => s.startsWith("Assets coloured by overall score")), "the test's image was drawn, so page 1 had the map's narrower column");
  // each scenario's total with its climate change part in brackets, and what the brackets and the rate are, somewhere in the PDF
  const text = pages.flat().join(" ");
  for (const s of scen) ok(text.includes(`${s.label} ${num(s.p.value_2050)} (${num(s.p.climate_value_2050)})`), `the PDF ${label} gives ${s.label}'s present value with its climate change part`);
  ok(text.includes("Green Book declining discount; total (of which climate change):"), `the PDF ${label} names the discount and says what the bracketed figure is`);
}
