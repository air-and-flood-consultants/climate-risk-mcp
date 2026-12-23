// c127: page 1 of the PDF says when its "Most exposed assets" list is cut, and says nothing when every row is drawn. Rules, not a
// stored hash: the strings of each page are decoded from the content stream, as c015-pdf-page1-rows.test.mjs does.
//
// Why: the list stops when it runs out of page (6 of 8 rows for the sample with a map image) and nothing said so.
import { PDFDocument, PDFArray, decodePDFRawStream } from "pdf-lib";
import { buildPdf } from "../../src/report.js";
import { ok, eq, sample } from "./check.mjs";

const { res } = await sample();
const REPORT = { title: "Climate risk screening", subject: "s", creator: "c" };
const F = "ssp585_2050";
const LINE = /^(\d+) of the (\d+) most exposed shown; every asset is in the Assets and scores table$/;
const CAPTION = "Assets coloured by overall score";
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
// The most exposed assets as buildPdf picks them: overall score for 2050 under SSP5-8.5, then damage a year, at most eight.
const worstOf = (r) => r.assets.filter((a) => a.overall).sort((a, b) => b.overall[F].score - a.overall[F].score || (b.risk.per[F].ead_pct - a.risk.per[F].ead_pct)).slice(0, 8);
const prefix = (a) => a.name.slice(0, 12);

// Page 1 of one PDF: the rows meant (`worst`), where each one's name is among the page's strings (`at`, -1 when not drawn), how
// many were found, and every string of any page that is the cut line.
const read = async (result, image) => {
  const worst = worstOf(result);
  const pages = await pageStrings(await buildPdf({ result, image, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: "https://example" }));
  const p1 = pages[0];
  const at = worst.map((a) => p1.findIndex((s) => s.startsWith(prefix(a))));
  const found = at.filter((i) => i >= 0).length;
  const lines = pages.flatMap((p, page) => p.map((s, i) => ({ page, i, m: s.match(LINE) })).filter((x) => x.m));
  eq(new Set(worst.map(prefix)).size, worst.length, "c127: the most exposed assets have different names, so a name finds its row");
  return { worst, p1, at, found, lines };
};

// A cut list: one line on page 1, straight after the last row and before the map's caption, giving the rows drawn and the rows meant.
const cut = (label, { worst, p1, at, found, lines }) => {
  eq(lines.map((x) => x.page), [0], `c127 ${label}: one cut line, on page 1`);
  if (lines.length !== 1) return null;
  const [{ i, m }] = lines, shown = Number(m[1]), of = Number(m[2]);
  eq([shown, of], [found, worst.length], `c127 ${label}: the line gives the rows drawn and the rows meant`);
  ok(shown < worst.length, `c127 ${label}: the list is cut (${shown} of ${worst.length})`);
  ok(at.slice(0, found).every((x) => x >= 0), `c127 ${label}: the rows drawn are the first ${found} most exposed`);
  // a row draws its score, its name and then its hazards and damage, so the last row ends one string after its name
  eq(i, at[found - 1] + 2, `c127 ${label}: the line comes straight after the last row`);
  ok(p1[i + 1]?.startsWith(CAPTION), `c127 ${label}: the line comes before the map's caption`);
  return shown;
};

// without a map image every row fits, so no line
const plain = await read(res.full, null);
eq([plain.worst.length, plain.found, plain.lines.length], [8, 8, 0], "c127 without a map image: all eight listed and no cut line on any page");

// with a map image the column is narrower and the list is cut
const withImage = await read(res.full, JPEG);
eq(withImage.worst.length, 8, "c127 with a map image: eight rows meant");
const shownImage = cut("with a map image", withImage);

// with a map image and totals in the billions the present value line takes more room
const big = structuredClone(res.full);
for (const p of Object.values(big.summary.pv)) { p.value_2050 *= 1000; p.climate_value_2050 *= 1000; }
const billions = await read(big, JPEG);
const shownBig = cut("with a map image and totals in the billions", billions);
ok(shownBig !== null && shownImage !== null && shownBig <= shownImage, `c127: larger totals never give more rows (${shownBig} against ${shownImage})`);
const scaledTotals = Object.entries(big.scenarios).flatMap(([f, sc]) => Object.entries(sc).map(([k, x]) => {
  const p = big.summary.pv[`${f}${k}`];
  return `${x.label} ${num(p.value_2050)} (${num(p.climate_value_2050)})`;
}));
ok(scaledTotals.length === 6 && scaledTotals.every((t) => billions.p1.join(" ").includes(t)), "c127: page 1 of the billions case prints the scaled totals");

// seven rows meant and a map image: the line counts the rows meant, not a fixed eight
const seven = await read({ ...res.full, assets: withImage.worst.slice(0, 7) }, JPEG);
eq(seven.worst.length, 7, "c127 seven assets: seven rows meant");
cut("with seven assets and a map image", seven);

// three assets: every row fits, so no line
const three = await read({ ...res.full, assets: res.full.assets.filter((a) => a.overall).slice(0, 3) }, null);
eq([three.worst.length, three.found, three.lines.length], [3, 3, 0], "c127 three assets: all three listed and no cut line");
