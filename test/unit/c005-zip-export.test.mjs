// c005: the ZIP export (chart PNGs, map PNGs, the PDF and Excel reports). Spec: Climate/specs/c005 (Test plan). Its own file (c096), with
// its own imports. No stored pin of a whole output (c115): the comparisons here are of two outputs made in the same run, of rules, and
// of decoded pixels, never of file bytes (deflate differs between zlib builds).
import { inflateRawSync, inflateSync } from "node:zlib";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PDFDocument, PDFArray, decodePDFRawStream } from "pdf-lib";
import * as check from "./check.mjs";
import { buildResult, screenPortfolio } from "../../src/screen.js";
import { zip, toCsv, toXlsx } from "../../src/exports.js";
import { ELLIPSIS, FONT_5X7, printable, rasterise } from "../../src/maprender.js";
import { chartFit, chartTextW } from "../../src/charts.js";
import { chartPng } from "../../src/chartpng.js";
import { PDF_CHARTS, FIGURES, buildPdf, hazardViewNotes, hazardPdfViews, hazardPdfName } from "../../src/report.js";
import { zipPlan, buildZip, ZIP_BUDGET } from "../../src/zipexport.js";
import { handleApi, serveExport } from "../../src/api.js";
import { fakeEnv } from "../env.mjs";
import { Reader, GRIDS } from "../../src/grids.js";
import { HAZARD_IDS } from "../../src/hazards.js";
import BASEMAP from "../../src/basemap.generated.js";
import { REPORT, LINKS, LIMITS, HORIZON } from "../../src/config.js";

// The fleet's test runner shows only the end of a test's output, so the failures of this file, and the times it measures, are printed
// again at exit, after everything else.
const fails = [], timing = [];
const ok = (c, m) => { if (!c) fails.push(m); check.ok(c, m); };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) fails.push(`${m}: got ${JSON.stringify(a).slice(0, 300)}, want ${JSON.stringify(b).slice(0, 300)}`); check.eq(a, b, m); };
process.on("exit", () => { if (fails.length) console.log("c005 FAILURES (" + fails.length + "):\n" + fails.join("\n")); if (timing.length) console.log("c005 timing: " + timing.join("; ")); });

// ---------------------------------------------------------------- helpers: a small ZIP reader and a PNG decoder
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

// The end record, the central directory, each local header, the inflated data (method 8) and its CRC-32. `entries[i]`: name, method,
// size (inflated), csize, ldate and cdate (the MS-DOS dates of the local and central headers), crcOk, data.
function readZip(z) {
  const dv = new DataView(z.buffer, z.byteOffset, z.byteLength), end = z.length - 22;
  if (dv.getUint32(end, true) !== 0x06054b50) throw new Error("no end record");
  const count = dv.getUint16(end + 10, true);
  let p = dv.getUint32(end + 16, true);
  const entries = [];
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error(`no central header at entry ${i}`);
    const e = { method: dv.getUint16(p + 10, true), cdate: dv.getUint16(p + 14, true), crc: dv.getUint32(p + 16, true), csize: dv.getUint32(p + 20, true), size: dv.getUint32(p + 24, true) };
    const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    e.name = Buffer.from(z.subarray(p + 46, p + 46 + nl)).toString("utf8");
    if (dv.getUint32(off, true) !== 0x04034b50) throw new Error(`no local header for ${e.name}`);
    e.ldate = dv.getUint16(off + 12, true);
    e.lmethod = dv.getUint16(off + 8, true);
    const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
    const raw = z.subarray(start, start + e.csize);
    e.data = e.method === 8 ? new Uint8Array(inflateRawSync(raw)) : raw;
    e.crcOk = crc32(e.data) === e.crc && e.data.length === e.size && e.lmethod === e.method;
    entries.push(e);
    p += 46 + nl + el + cl;
  }
  return { entries, count };
}

// A paletted PNG's signature, size, palette ("#RRGGBB" list) and pixels (one palette index each, filter bytes removed).
function decodePng(b) {
  const sig = Buffer.from(b.subarray(0, 8)).toString("hex") === "89504e470d0a1a0a";
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let p = 8, width = 0, height = 0, plte = new Uint8Array(0);
  const idat = [];
  while (p < b.length) {
    const len = dv.getUint32(p), type = String.fromCharCode(...b.subarray(p + 4, p + 8)), data = b.subarray(p + 8, p + 8 + len);
    if (type === "IHDR") { width = dv.getUint32(p + 8); height = dv.getUint32(p + 12); }
    if (type === "PLTE") plte = data;
    if (type === "IDAT") idat.push(Buffer.from(data));
    p += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat)), pixels = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) pixels.set(raw.subarray(y * (width + 1) + 1, (y + 1) * (width + 1)), y * width);
  const palette = [];
  for (let i = 0; i < plte.length; i += 3) palette.push("#" + [plte[i], plte[i + 1], plte[i + 2]].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase());
  return { sig, width, height, palette, pixels };
}

// ---------------------------------------------------------------- stage 1, test 2: the two options of zip
{
  const enc = new TextEncoder();
  const text = "Physical climate risk screening. ".repeat(200);                               // deflates well
  let xs = 2463534242;                                                                         // xorshift32: bytes deflate cannot shrink
  const noise = Uint8Array.from({ length: 3000 }, () => { xs ^= xs << 13; xs ^= xs >>> 17; xs ^= xs << 5; return (xs >>> 8) & 255; });
  const png = Uint8Array.from({ length: 4000 }, (_, i) => i % 7);                              // would deflate, but is stored
  const files = [{ name: "a/readme.txt", data: text }, { name: "a/noise.bin", data: noise }, { name: "a/picture.png", data: png, store: true }, { name: "a/zürich.txt", data: "é" }];
  const plain = readZip(await zip(files)), dated = readZip(await zip(files, { date: "2026-12-14" }));
  eq(plain.entries.map((e) => e.name), ["a/readme.txt", "a/noise.bin", "a/picture.png", "a/zürich.txt"], "zip: the entry names, UTF-8, in order");
  ok(plain.entries.every((e) => e.crcOk), "zip: every entry's CRC-32, size and method agree between the local and the central header");
  ok(plain.entries.every((e) => e.ldate === 0x5b21 && e.cdate === 0x5b21), "zip: without options every date is 0x5b21");
  const byName = (r, n) => r.entries.find((e) => e.name === n);
  const t = byName(plain, "a/readme.txt"), nz = byName(plain, "a/noise.bin"), pg = byName(plain, "a/picture.png"), sm = byName(plain, "a/zürich.txt");
  ok(t.method === 8 && t.csize < t.size, "zip: an entry that deflates smaller is method 8 with the smaller size");
  ok(nz.method === 0 && nz.csize === nz.size, "zip: an entry that does not deflate smaller is stored");
  ok(sm.method === 0 && sm.csize === sm.size, "zip: a tiny entry is stored when deflate is not smaller");
  eq([pg.method, pg.csize, pg.size], [0, png.length, png.length], "zip: store: true gives method 0 and equal sizes though it would deflate");
  eq([...pg.data], [...png], "zip: the stored entry holds its input");
  eq([Buffer.from(t.data).toString(), [...nz.data] + "", Buffer.from(sm.data).toString()], [text, [...noise] + "", "é"], "zip: every entry inflates to its input");
  ok(dated.entries.every((e) => e.ldate === 0x5d8e && e.cdate === 0x5d8e), "zip: date 2026-12-14 puts 0x5D8E in every local header (offset 12) and every central header (offset 14)");
  eq((2026 - 1980) * 512 + 12 * 32 + 14, 0x5d8e, "zip: the worked sum of the spec, (2026 - 1980) x 512 + 12 x 32 + 14");
  ok(dated.entries.every((e, i) => e.crcOk && e.method === plain.entries[i].method), "zip: a date changes no method and no CRC");
  ok(readZip(await zip(files, { date: "tomorrow" })).entries.every((e) => e.ldate === 0x5b21) && readZip(await zip(files, { date: "2026-13-40" })).entries.every((e) => e.cdate === 0x5b21), "zip: a date that is not a date gives the default");
  eq(enc.encode(files[3].name).length, 13, "zip: the test's UTF-8 name is 13 bytes (12 characters, the ü is two bytes)");
}

// ---------------------------------------------------------------- stage 1, test 3 (part): the text step and the rasteriser's two additions
{
  // printable: ASCII 32 to 126 comes back as it is, in any order; "…" is kept; accents lose their marks; anything else is "?"
  const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join("");
  eq([printable(ascii), printable(ascii.split("").reverse().join("")), printable("")], [ascii, ascii.split("").reverse().join(""), ""], "printable: every printable ASCII string comes back unchanged");
  eq([printable("Abc…"), printable("…"), printable("Café Zürich"), printable("≥ 2 m"), printable("it’s – “x”"), printable("日本")], ["Abc…", "…", "Cafe Zurich", ">= 2 m", "it's - \"x\"", "??"], "printable: the ellipsis is kept, accents lose their marks, SWAP applies, other characters are ?");
  eq(printable(printable("Zürich … ≥ 2")), printable("Zürich … ≥ 2"), "printable: printing twice changes nothing more");
  eq([FONT_5X7.length, ELLIPSIS], [95, [0, 0, 0, 0, 0, 0, 0b10101]], "ELLIPSIS: 7 rows of 5 bits, all zero but the bottom row (10101), and FONT_5X7 still holds its 95 glyphs");

  const ink = (cv) => { const set = new Set(); cv.pixels.forEach((v, k) => { if (v !== 0) set.add(k); }); return set; };
  const W = 360, H = 90, s = 3, size = 10, d = (0.53 * size * s) / 6;
  // the maps' text is as it was: a dot is `scale` pixels whatever the size, a character is 6 dots across
  const mapText = rasterise([{ t: "text", x: 2, y: 9, text: "A", size: 8, fill: "#112233" }], { width: 12, height: 12, scale: 1 });
  const wantA = new Set();
  FONT_5X7["A".charCodeAt(0) - 32].forEach((row, r) => { for (let c = 0; c < 5; c++) if ((row >> (4 - c)) & 1) wantA.add((2 + r) * 12 + 2 + c); });
  eq([...ink(mapText)].sort((p, q) => p - q), [...wantA].sort((p, q) => p - q), "rasterise: map text (no sized option) draws each dot as `scale` pixels, whatever its size");

  // charts: a dot of 0.53 z s / 6 pixels; "Abc…" draws ELLIPSIS in its fourth cell
  const cv = rasterise([{ t: "text", x: 0, y: 20, text: "Abc…", size, fill: "#000000" }], { width: W, height: H, scale: s, sized: true });
  const X0 = 0, Y0 = 20 * s - 7 * d, cell = (n) => [Math.floor(X0 + 6 * n * d), Math.floor(X0 + 6 * (n + 1) * d) - 1];
  const [c0, c1] = cell(3), rows = (q) => [Math.floor(Y0 + q * d), Math.max(Math.floor(Y0 + q * d), Math.floor(Y0 + (q + 1) * d) - 1)];
  const inkAt = (x0, x1, y0, y1) => { let n = 0; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (cv.pixels[y * W + x] !== 0) n++; return n; };
  const dotCols = (c) => [Math.floor(X0 + (18 + c) * d), Math.max(Math.floor(X0 + (18 + c) * d), Math.floor(X0 + (18 + c + 1) * d) - 1)];
  eq(inkAt(c0, c1, rows(0)[0], rows(5)[1]), 0, "rasterise (sized): the fourth cell of \"Abc…\" has nothing above its bottom row");
  const bottom = rows(6), full = (c) => { const [a, b] = dotCols(c); return inkAt(a, b, bottom[0], bottom[1]) === (b - a + 1) * (bottom[1] - bottom[0] + 1); };
  const empty = (c) => { const [a, b] = dotCols(c); return inkAt(a, b, bottom[0], bottom[1]) === 0; };
  ok([0, 2, 4].every(full) && [1, 3].every(empty), "rasterise (sized): the bottom row of that cell is three dots, in columns 0, 2 and 4");
  eq(inkAt(0, c0 - 1, 0, H - 1) > 0 && inkAt(c1 + 1, W - 1, 0, H - 1) === 0, true, "rasterise (sized): the text ends with its fourth cell");

  // a dot is at least one pixel each way, even at a size too small to give it one
  const tiny = rasterise([{ t: "text", x: 1, y: 8, text: "M", size: 3, fill: "#000000" }], { width: 12, height: 12, scale: 1, sized: true }), dt = (0.53 * 3) / 6;
  let missed = 0;
  FONT_5X7["M".charCodeAt(0) - 32].forEach((row, r) => { for (let c = 0; c < 5; c++) if ((row >> (4 - c)) & 1 && tiny.pixels[Math.floor(8 - 7 * dt + r * dt) * 12 + Math.floor(1 + c * dt)] === 0) missed++; });
  ok(dt < 1 && missed === 0 && ink(tiny).size > 0, `rasterise (sized): a text so small that a dot is under a pixel still draws each dot as at least one (${missed} missed)`);

  // One line of text at the baseline y = 10 points (30 pixels, so the glyphs sit inside a canvas 40 pixels high). Every comparison below
  // first checks that something was drawn, so that two blank canvases cannot pass for two equal texts.
  const line = (o, wide = 330) => rasterise([{ t: "text", x: 4, y: 10, size: 9, fill: "#000000", ...o }], { width: wide, height: 40, scale: 3, sized: true });
  const same = (a, b, msg) => ok(ink(a).size > 20 && a.pixels.join() === b.pixels.join(), msg);

  // "Café Zürich" draws the pixels of "Cafe Zurich"
  same(line({ text: "Café Zürich" }), line({ text: "Cafe Zurich" }), "rasterise (sized): \"Café Zürich\" draws the same pixels as \"Cafe Zurich\"");
  same(line({ text: "≥ 2 m" }), line({ text: ">= 2 m" }), "rasterise (sized): \"≥ 2 m\" draws the same pixels as \">= 2 m\"");

  // anchors are measured on the printed string: "≥ 2 m" prints as 6 characters, so `end` at x 100 shifts 6 x 9 x 0.53 x 3 = 85.86 pixels, not 71.55
  const at = (anchor, x, text) => line({ anchor, x, text });
  same(at("end", 100, "≥ 2 m"), at(undefined, 100 - 85.86 / 3, "≥ 2 m"), "rasterise (sized): \"≥ 2 m\" anchored at the end at x 100 starts at 300 - 85.86 = 214.14 pixels");
  ok(at("end", 100, "≥ 2 m").pixels.join() !== at(undefined, 100 - 71.55 / 3, "≥ 2 m").pixels.join(), "rasterise (sized): and not at the 228.45 that 5 characters would give");
  same(at("middle", 100, "≥ 2 m"), at(undefined, 100 - 85.86 / 3 / 2, "≥ 2 m"), "rasterise (sized): an anchor of middle shifts by half of it");
  const leftmost = (cv2) => { let m = Infinity; cv2.pixels.forEach((v, k) => { if (v !== 0) m = Math.min(m, k % cv2.width); }); return m; };
  eq(leftmost(at("end", 100, "M")), Math.floor(300 - 6 * 2.385), "rasterise (sized): the left dot of an end-anchored M is at floor(300 - 14.31) = 285");

  // bold is drawn a second time one pixel to the right
  const plainTxt = line({ text: "Hi" }, 60), boldTxt = line({ text: "Hi", bold: true }, 60);
  const shifted = new Set([...ink(plainTxt)].flatMap((k) => [k, k + 1]));
  ok(ink(plainTxt).size > 10, "rasterise (sized): the plain text is drawn");
  eq([...ink(boldTxt)].sort((p, q) => p - q), [...shifted].sort((p, q) => p - q), "rasterise (sized): bold is the text drawn again one pixel to the right");

  // a label chartFit cut ends in one ellipsis cell, inside its width
  const cut = chartFit("Rotterdam port warehouse and quay", 8.5, 110), ccv = line({ text: cut, x: 0, size: 8.5 }, 400);
  let right = -1; ccv.pixels.forEach((v, k) => { if (v !== 0) right = Math.max(right, k % ccv.width); });
  ok(cut.endsWith("…") && right > 200 && right < 110 * 3, `rasterise (sized): a label chartFit cut to 110 points ends inside 330 pixels (${JSON.stringify(cut)}, last ink at ${right})`);

  // a circle with `op` below 1 is filled with its colour blended on white: High (band 4, #FC8D59) at 0.78 is #FDA67E; opaque stays as it is
  const dot = rasterise([{ t: "circle", cx: 10, cy: 10, r: 6, fill: "#FC8D59", op: 0.78 }], { width: 21, height: 21, scale: 1 });
  eq([dot.colours[dot.pixels[10 * 21 + 10]], dot.colours.length], ["#FDA67E", 2], "rasterise: a circle with op 0.78 is the blended colour #FDA67E, and the palette gains that colour only");
  const solid = rasterise([{ t: "circle", cx: 10, cy: 10, r: 6, fill: "#FC8D59" }, { t: "circle", cx: 4, cy: 4, r: 2, fill: "#FC8D59", op: 1 }], { width: 21, height: 21, scale: 1 });
  eq([solid.colours[solid.pixels[10 * 21 + 10]], solid.colours.length], ["#FC8D59", 2], "rasterise: a circle with no op, or op 1, keeps its own colour");
  const over = rasterise([{ t: "circle", cx: 8, cy: 10, r: 6, fill: "#FC8D59", op: 0.78 }, { t: "circle", cx: 13, cy: 10, r: 6, fill: "#D73027", op: 0.78 }], { width: 21, height: 21, scale: 1 });
  eq([over.colours.length, over.colours[over.pixels[10 * 21 + 10]]], [3, "#E05E57"], "rasterise: overlapping circles hide one another (the later one shows, #D73027 at 0.78 is #E05E57), so the palette holds one blended colour for each band");
}

// ---------------------------------------------------------------- the 12 sample assets, with the fixed date of the spec's tests
const sampled = await check.sample();
const full = buildResult(sampled.run, "2026-12-14").full;
const A = Object.fromEntries(full.assets.map((a) => [a.ref, a]));
const REPORT_ID = "TESTTESTTESTTEST";

// ---------------------------------------------------------------- stage 2, test 3: the chart PNGs
{
  // PDF_CHARTS: the seven files of the spec's table, in order, and buildPdf draws exactly those seven, each once, from the result it is given
  eq(PDF_CHARTS.map((p) => p.file), ["01-scenarios-ssp.png", "02-losses-2050-ssp585.png", "03-damage-and-disruption-2050-ssp585.png", "04-damage-change-2050-ssp585.png", "05-hazard-scores-today.png", "06-hazard-scores-2050-ssp585.png", "07-scenarios-rcp.png"], "PDF_CHARTS: the seven files of the spec's table, in order");
  const made = PDF_CHARTS.map((p) => p.make(full));
  eq(made.map((c) => [c.w, c.h]), [[520, 210], [520, 210], [520, 230], [520, made[3].h], [520, made[4].h], [520, made[5].h], [520, 200]], "PDF_CHARTS: the options of report.js (the widths 520, the heights 210, 210, 230, 200 and the three that follow their rows)");
  eq(made.map((c) => c.title), ["Expected annual loss by scenario", "Where the expected losses are", "Damage against disruption", "How expected damage changes", "Assets by hazard score", "Assets by hazard score", "Expected annual loss by scenario"], "PDF_CHARTS: the seven are the five kinds of chart the card shows");
  const calls = [], originals = PDF_CHARTS.map((p) => p.make);
  let pages = 0;
  try {
    PDF_CHARTS.forEach((p, i) => { p.make = (r) => { calls.push([i, r === full]); return originals[i](r); }; });
    pages = (await PDFDocument.load(await buildPdf({ result: full, image: null, reportId: REPORT_ID, info: REPORT, footerUrl: LINKS.pdfFooter }))).getPageCount();
  } finally { PDF_CHARTS.forEach((p, i) => { p.make = originals[i]; }); }
  eq([calls, check.PORTFOLIO_PAGES.includes(pages)], [[0, 1, 2, 3, 4, 5, 6].map((i) => [i, true]), true], `PDF_CHARTS: buildPdf makes each of the seven once, in order, from its result, and the PDF has ${check.PORTFOLIO_PAGES.join(" or ")} pages (${pages})`);

  // the seven PNGs of the 12-asset result
  const png7 = await Promise.all(made.map((c) => chartPng(c)));
  const dec = png7.map(decodePng);
  ok(dec.every((d) => d.sig), "chart PNGs: every one starts with the PNG signature");
  eq(dec.map((d) => d.width), Array(7).fill((520 + 16) * 3), "chart PNGs: each IHDR width is (w + 16) x 3 = 1608");
  ok(dec.every((d) => d.palette.length >= 2 && d.palette.length <= 256), `chart PNGs: each palette holds 2 to 256 colours (${dec.map((d) => d.palette.length).join(", ")})`);
  const heights = made.map((c) => (16 + 38 + c.h) * 3);
  eq(dec.map((d) => d.height), heights, "chart PNGs: each height is (16 + header + h) x 3, the header being 38 points for a one-row legend");
  eq([dec[0].width, dec[0].height, dec[0].pixels.length + dec[0].height], [1608, 792, 1274328], "chart PNGs: chart 01 is 1,608 x 792 and its filtered rows are 1,274,328 bytes before deflate (the worked example)");
  ok(dec.every((d) => d.pixels.filter((v) => v !== 0).length > 2000), "chart PNGs: each has ink on it (the background is palette index 0)");
  ok(dec.every((d) => d.palette[0] === "#FFFFFF"), "chart PNGs: the page is white");

  // the header: the legend wraps by the PDF's rule (each entry chartTextW + 16 wide, a new row when the next would pass the chart's width)
  const entry = (label, colour, shape) => ({ label, colour, shape });
  const synth = (legend, over = {}) => ({ title: "Title", subtitle: "Sub", w: 100, h: 60, items: [], legend, ...over });
  const five = Array.from({ length: 5 }, (_, i) => entry("Very high", ["#111111", "#222222", "#333333", "#444444", "#555555"][i], "square"));
  const widthOf = chartTextW("Very high", 7.5) + 16;                                   // 51.8 points: one to a row at w = 100
  eq([(await chartPng(synth([]))).length > 0, decodePng(await chartPng(synth([]))).height, decodePng(await chartPng(synth(five))).height], [true, (16 + 38 + 60) * 3, (16 + 38 + 40 + 60) * 3], `chart PNGs: an empty legend still has one row; five entries of ${widthOf.toFixed(1)} points in a chart 100 wide take five rows (10 more points a row)`);
  const wide = synth(five, { w: 520 });
  eq(decodePng(await chartPng(wide)).height, (16 + 38 + 60) * 3, "chart PNGs: the same five entries in a chart 520 wide fit one row");

  // a legend entry: a circle, a line or a square (any other shape is a square), each in its own colour, its label 10 points to the right
  const shapes = [entry("Alpha", "#AA0000", "circle"), entry("Beta", "#00AA00", "line"), entry("Gamma", "#0000AA", "triangle")];
  const sd = decodePng(await chartPng(synth(shapes, { w: 520 })));
  let lx = 0;
  const probe = (x, y) => sd.palette[sd.pixels[Math.floor(y * 3) * sd.width + Math.floor(x * 3)]];
  const got = [];
  for (const e of shapes) { got.push(e.shape === "square" || e.shape === "triangle" ? probe(8 + lx + 3.5, 8 + 28.5) : probe(8 + lx + 3.5, 8 + 29)); lx += chartTextW(e.label, 7.5) + 16; }
  eq(got, ["#AA0000", "#00AA00", "#0000AA"], "chart PNGs: the legend's circle, line and square (a triangle is drawn as a square) are in their colours, in a row");

  // an item is drawn at its own coordinates, shifted down by the header, with the 8-point margin: a High (band 4) bubble at op 0.78 is #FDA67E at its centre
  const bubble = decodePng(await chartPng(synth([], { items: [{ t: "circle", cx: 50, cy: 30, r: 10, fill: "#FC8D59", op: 0.78, stroke: "#ffffff", sw: 1, tip: "ignored", asset: 3 }] })));
  eq(bubble.palette[bubble.pixels[(8 + 38 + 30) * 3 * bubble.width + (8 + 50) * 3]], "#FDA67E", "chart PNGs: a band 4 circle at op 0.78 has the pixel #FDA67E at its centre (the worked example)");
  eq(bubble.palette, ["#FFFFFF", "#22313F", "#6B7785", "#FDA67E"], "chart PNGs: the palette holds white, the ink of the title, the muted ink of the subtitle and that one blended colour (the white edge adds nothing)");
}

// ---------------------------------------------------------------- stage 2: hazardViewNotes
{
  const p02 = A.P02;
  eq([hazardViewNotes(p02, "sea_level_rise", "ssp585_2100"), hazardViewNotes(p02, "coastal_flood", "ssp585_2050"), hazardViewNotes(p02, "coastal_flood", "today")],
    [["SSP: flood maps from the matching RCP", "Flood maps: 2080 shown for 2100"], ["SSP: flood maps from the matching RCP"], []],
    "hazardViewNotes: P02 sea level rise 2100 and coastal flood 2050 carry their flood map's flags, and Today has none");
  const rcp = hazardViewNotes(p02, "sea_level_rise", "rcp85_2100"), own = p02.scores.sea_level_rise.rcp85_2100.notes ?? [];
  ok(own.length > 1 && JSON.stringify(rcp) === JSON.stringify(own) && new Set(rcp).size === rcp.length, `hazardViewNotes: sea level rise gives the score's own notes, which hold the flood map's since c018, no note twice (${JSON.stringify(rcp)})`);
  eq(hazardViewNotes(p02, "coastal_flood", "rcp85_2100"), [...new Set(p02.scores.coastal_flood.rcp85_2100.notes ?? [])], "hazardViewNotes: the other hazards give the score's own notes, as they are");
  eq(hazardViewNotes({ scores: null }, "coastal_flood", "today"), [], "hazardViewNotes: an asset with no scores has no notes");
}

// ---------------------------------------------------------------- stage 3: the ZIP
// More helpers: the inflated content stream of each page of a PDF, the strings a content stream draws, a CSV parser.
const pdfPages = async (bytes) => {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => {
    const c = p.node.Contents();
    const streams = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
    return streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1")).join("\n");
  });
};
const drawnStrings = (body) => [...body.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)].map((m) => Buffer.from(m[1], "hex").toString("latin1"));
function parseCsv(text) {                                   // BOM and CRLF as toCsv writes them; "" inside quotes
  const rows = [];
  let row = [], cell = "", q = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\r") { /* the \n that follows ends the row */ }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const ROOT = "AFC-climate-risk-screening-2026-12-14";
const bytesOf = (s) => new TextEncoder().encode(s);
// A grey 1 x 1 JPEG (progressive, 125 bytes): the card's picture, as small as one can be and still embedded by pdf-lib.
const TINY_JPEG = Uint8Array.from(Buffer.from("/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=", "base64"));
const reasonable = (ms) => `${(ms / 1000).toFixed(1)} s`;

let zip1, entries1, byName1;
{
  const t0 = performance.now();
  zip1 = await buildZip({ result: full, reader: new Reader(sampled.env), image: null, reportId: REPORT_ID, info: REPORT, links: LINKS });
  timing.push(`the 12-asset ZIP without a picture: ${reasonable(performance.now() - t0)}, ${zip1.bytes.length} bytes`);
  const read = readZip(zip1.bytes);
  entries1 = read.entries;
  byName1 = new Map(entries1.map((e) => [e.name, e]));
}

// ---- test 4: contents
{
  const names = entries1.map((e) => e.name), plan = zipPlan(full);
  eq([entries1.length, new Set(names).size, zip1.filename, names.every((n) => n.startsWith(`${ROOT}/`)), names.some((n) => /\.jpe?g$/i.test(n))], [336, 336, `${ROOT}.zip`, true, false], "ZIP contents: exactly 336 entries, all under the ZIP's own folder, no two names alike, no .jpg");
  ok(entries1.every((e) => e.crcOk && e.ldate === 0x5d8e && e.cdate === 0x5d8e), "ZIP contents: every entry's CRC-32 and sizes agree, and every date is the report's (0x5D8E, 14 December 2026)");
  eq(entries1.filter((e) => e.name.endsWith(".png") || e.name.endsWith(".pdf") || e.name.endsWith(".xlsx")).every((e) => e.method === 0), true, "ZIP contents: PNG, PDF and .xlsx are stored, not deflated again");
  eq(zipPlan(full).mapped.length, 12, "ZIP plan: all 12 sample assets are located, so all 12 are mapped");
  const want = [`${ROOT}/README.txt`, `${ROOT}/report/${ROOT}.pdf`, `${ROOT}/report/${ROOT}.xlsx`, `${ROOT}/report/${ROOT}.csv`, `${ROOT}/maps/index.csv`,
    ...PDF_CHARTS.map((p) => `${ROOT}/charts/${p.file}`),
    ...["coastal_flood__today", "coastal_flood__ssp585_2050", "sea_level_rise__ssp585_2050", "sea_level_rise__ssp585_2100"].map((f) => `${ROOT}/maps/02-rotterdam-port-warehouse/${f}.png`),
    `${ROOT}/assets/02-rotterdam-port-warehouse/AFC-climate-risk-screening-2026-12-14-rotterdam-port-warehouse-coastal_flood.pdf`];
  eq(want.filter((n) => !byName1.has(n)), [], "ZIP contents: the names of rule 4 (the report files, the seven charts, the index, and P02's four maps and its coastal flood PDF)");
  eq(names.filter((n) => /\/maps\//.test(n)).length, 217, "ZIP contents: 216 map PNGs and the index are under maps/");
  eq(names.filter((n) => /\/assets\//.test(n)).length, 108, "ZIP contents: 108 per-hazard PDFs under assets/");
  eq(zip1.included.length, 336, "ZIP result: included lists every part");
  eq([zip1.missing, zip1.left_out], [[], []], "ZIP result: nothing missing and nothing left out for the sample");
  eq(plan.mapped.map((m) => m.folder).length, new Set(plan.mapped.map((m) => m.folder)).size, "ZIP plan: the 12 folders differ");

  // every PNG, every PDF
  let badPng = 0, badPdf = 0, pages4 = 0, pages5 = 0;
  for (const e of entries1) {
    if (e.name.endsWith(".png")) { const d = decodePng(e.data); if (!d.sig || d.width < 100 || d.palette.length > 256) badPng++; }
    if (e.name.endsWith(".pdf") && /\/assets\//.test(e.name)) {
      if (Buffer.from(e.data.subarray(0, 5)).toString() !== "%PDF-") { badPdf++; continue; }
      const n = (await PDFDocument.load(e.data)).getPageCount();
      if (!check.HAZARD_PDF_PAGES.includes(n)) badPdf++; else if (n === 4) pages4++; else pages5++;
    }
  }
  eq([badPng, badPdf, pages4 + pages5], [0, 0, 108], `ZIP contents: all 223 PNGs have the signature, and all 108 hazard PDFs start %PDF- and load with ${check.HAZARD_PDF_PAGES.join(" or ")} pages (${pages4} of 4, ${pages5} of 5)`);

  // the report files are the other downloads', made by the same functions from the same result
  const xlsx = readZip(byName1.get(`${ROOT}/report/${ROOT}.xlsx`).data), xlsxWant = readZip(await toXlsx(full, LINKS.exportFooter));
  eq(xlsx.entries.map((e) => [e.name, Buffer.from(e.data).toString("base64")]), xlsxWant.entries.map((e) => [e.name, Buffer.from(e.data).toString("base64")]), "ZIP contents: the .xlsx has the entries and bytes of toXlsx for the same result");
  eq(Buffer.from(byName1.get(`${ROOT}/report/${ROOT}.csv`).data).toString("base64"), Buffer.from(bytesOf(toCsv(full, LINKS.exportFooter))).toString("base64"), "ZIP contents: the .csv is toCsv's bytes for the same result");
  const pdfZip = await pdfPages(byName1.get(`${ROOT}/report/${ROOT}.pdf`).data), pdfWant = await pdfPages(await buildPdf({ result: full, image: null, reportId: REPORT_ID, info: REPORT, footerUrl: LINKS.pdfFooter }));
  eq([check.PORTFOLIO_PAGES.includes(pdfZip.length), pdfZip.length === pdfWant.length, pdfZip.every((c, i) => c === pdfWant[i])], [true, true, true], `ZIP contents: the PDF summary has the page count (${check.PORTFOLIO_PAGES.join(" or ")}: ${pdfZip.length}) and the inflated content streams of buildPdf for the same result and report id`);
}

// ---- test 5: the index equals the table
{
  const idx = parseCsv(Buffer.from(byName1.get(`${ROOT}/maps/index.csv`).data).toString("utf8")), head = idx[0], body = idx.slice(1).map((r) => Object.fromEntries(r.map((v, i) => [head[i], v])));
  eq(head, ["ref", "asset", "hazard", "view", "view_label", "file", "status", "grid", "squares", "square_deg", "north", "west", "own_square", "score", "notes", "basemap"], "index: the 16 columns of the spec");
  eq(body.length, 216, "index: 216 rows, one for each planned map");
  ok(Buffer.from(byName1.get(`${ROOT}/maps/index.csv`).data).toString("utf8").startsWith("﻿") && !Buffer.from(byName1.get(`${ROOT}/maps/index.csv`).data).toString("utf8").replace(/\r\n/g, "").includes("\n"), "index: UTF-8 with a BOM, and CRLF line ends");
  const refs = Object.fromEntries(full.assets.map((a) => [a.ref, a]));
  let wrongScore = 0, notDrawn = 0, wrongFile = 0;
  const folderOf = Object.fromEntries(zipPlan(full).mapped.map((m) => [m.a.ref, m.folder]));
  for (const r of body) {
    const a = refs[r.ref], s = a.scores[r.hazard][r.view]?.score;
    if (r.score !== (s == null ? "" : String(s))) wrongScore++;
    if (r.status !== "drawn") notDrawn++;
    if (r.file !== `maps/${folderOf[r.ref]}/${r.hazard}__${r.view}.png` || !byName1.has(`${ROOT}/${r.file}`)) wrongFile++;
  }
  eq([wrongScore, notDrawn, wrongFile], [0, 0, 0], "index: every score equals the table's, every status is drawn, and every file is in the ZIP at the name rule 4 gives");
  const viewsOf = (ref) => body.filter((r) => r.ref === ref).map((r) => `${r.hazard}/${r.view}`);
  eq(Object.keys(refs).every((ref) => JSON.stringify(viewsOf(ref)) === JSON.stringify(HAZARD_IDS.flatMap((h) => hazardPdfViews(h).map((v) => `${h}/${v}`)))), true, "index: the 18 views of each asset are those of hazardPdfViews, hazard by hazard");
  const row = (ref, hazard, view) => body.find((r) => r.ref === ref && r.hazard === hazard && r.view === view);
  eq([row("P02", "sea_level_rise", "ssp585_2100").notes, row("P02", "coastal_flood", "ssp585_2050").notes], ["SSP: flood maps from the matching RCP; Flood maps: 2080 shown for 2100", "SSP: flood maps from the matching RCP"], "index: P02 sea level rise 2100 and coastal flood 2050 carry their flood map's flags");
  const p02 = row("P02", "coastal_flood", "ssp585_2050");
  eq([p02.asset, p02.view_label, p02.grid, p02.squares, p02.square_deg, p02.north, p02.west, p02.score, p02.basemap], ["Rotterdam port warehouse", "2050 SSP5-8.5", "flood", "41", "0.008333", "52.125", "3.875", String(A.P02.scores.coastal_flood.ssp585_2050.score), "ne10m"], "index: P02 coastal flood 2050's row is the worked example (north 52.125, west 3.875, 0.008333 degrees, 41 squares; basemap ne10m since c099 built the tiles)");
  ok(/^\d+\.\d$|^sea or no data$/.test(p02.own_square), `index: a flood square's own depth is metres to 1 dp (${p02.own_square})`);
  ok(A.P10.location.latitude < 0 && /^-\d/.test(row("P10", "coastal_flood", "ssp585_2050").north), `index: ${A.P10.name} (south of the equator) has a negative north with no "'" before it (${row("P10", "coastal_flood", "ssp585_2050").north})`);
  ok(A.P04.location.longitude < 0 && /^-\d/.test(row("P04", "coastal_flood", "ssp585_2050").west) && !body.some((r) => r.north.startsWith("'") || r.west.startsWith("'")), `index: ${A.P04.name} (west of Greenwich) has a negative west with no "'" before it (${row("P04", "coastal_flood", "ssp585_2050").west})`);
  const clim = row("P05", "temperature_rise", "ssp585_2050");
  eq([clim.grid, clim.squares, clim.square_deg, /^[1-5]?$/.test(clim.own_square)], ["clim", "17", "0.25", true], "index: a climate map has the 0.25 degree grid, 17 squares, and its own square's band digit");
  ok(body.every((r) => r.view_label === HORIZON[r.view].short), "index: view_label is the horizon's short label");
}

// ---- test 6: a part fails, the ZIP does not
const readmeOf = (z) => Buffer.from(readZip(z.bytes).entries.find((e) => e.name === `${ROOT}/README.txt`).data).toString("utf8");
const indexOf = (z) => { const r = parseCsv(Buffer.from(readZip(z.bytes).entries.find((e) => e.name === `${ROOT}/maps/index.csv`).data).toString("utf8")); return r.slice(1).map((v) => Object.fromEntries(v.map((x, i) => [r[0][i], x]))); };
const build = (over) => buildZip({ result: full, reader: new Reader(sampled.env), image: null, reportId: REPORT_ID, info: REPORT, links: LINKS, ...over });
{
  // (a) every tile read fails: 216 rows not drawn, no map PNG, all 108 PDFs, each saying the map could not be drawn
  const down = new Reader({ ASSETS: { fetch: async () => { throw new Error("tiles down"); } } }, "https://x");
  const za = await build({ reader: down }), ea = readZip(za.bytes).entries, ia = indexOf(za);
  eq([ia.length, ia.every((r) => r.status === "not drawn" && r.file === "" && r.grid === "" && r.basemap === "" && r.score !== undefined), ea.filter((e) => /\/maps\/\d/.test(e.name)).length], [216, true, 0], "failure (a): tiles that cannot be read give 216 rows 'not drawn', with no file, and no map PNG");
  const pdfsA = ea.filter((e) => /\/assets\//.test(e.name));
  let said = 0;
  for (const e of pdfsA) { const pages = await pdfPages(e.data); if ([1, 2].every((p) => drawnStrings(pages[p]).some((s) => s.includes("The map could not be drawn this time")))) said++; }
  eq([pdfsA.length, said, za.missing, za.left_out], [108, 108, [], []], "failure (a): all 108 PDFs are present and pages 2 and 3 of each say 'The map could not be drawn this time'");
  ok(!readmeOf(za).includes("Not included") && readmeOf(za).includes("the basemap column of maps/index.csv is blank"), "failure (a): nothing is missing, and the README does not claim a coast on maps that have none");
}
{
  // (b) the basemap lists tiles and every read of one fails: the maps are drawn without coast and borders
  const saved = BASEMAP.tiles;
  try {
    BASEMAP.tiles = Array.from({ length: 18 * 36 }, (_, k) => `${Math.floor(k / 36)}-${k % 36}`);
    const noBase = { ...sampled.env, ASSETS: { fetch: (req) => (new URL(req.url).pathname.includes("basemap") ? Promise.reject(new Error("basemap down")) : sampled.env.ASSETS.fetch(req)) } };
    const zb = await build({ reader: new Reader(noBase) }), ib = indexOf(zb);
    eq([ib.length, ib.every((r) => r.status === "drawn" && r.basemap === "" && r.file !== ""), readZip(zb.bytes).entries.filter((e) => /\/maps\/\d/.test(e.name)).length, zb.missing], [216, true, 216, []], "failure (b): a basemap read that fails still draws all 216 maps, 'drawn' with the basemap column blank, and all 216 PNGs are in");
  } finally { BASEMAP.tiles = saved; }
}
{
  // (c) a chart made to throw, and (d) buildHazardPdf made to throw for wildfire only (FIGURES.wildfire gone, which hazardPdfModel needs), in one ZIP
  const make3 = PDF_CHARTS[2].make, wild = FIGURES.wildfire;
  let zc;
  try {
    PDF_CHARTS[2].make = () => { throw new Error("chart down"); };
    FIGURES.wildfire = null;
    zc = await build();
  } finally { PDF_CHARTS[2].make = make3; FIGURES.wildfire = wild; }
  const ec = readZip(zc.bytes).entries.map((e) => e.name), readmeC = readmeOf(zc);
  const wildPaths = zipPlan(full).mapped.flatMap((m) => m.hazards.filter((h) => h.hazard === "wildfire").map((h) => h.pdf));
  const chart3 = "charts/03-damage-and-disruption-2050-ssp585.png", summary = `report/${ROOT}.pdf`;
  eq(zc.missing.map((m) => m.path).sort(), [summary, chart3, ...wildPaths].sort(), "failure (c, d): the chart, the PDF summary that draws it, and the 12 wildfire PDFs are named as missing, and nothing else");
  eq([ec.filter((n) => /\/charts\//.test(n)).length, ec.includes(`${ROOT}/${chart3}`), ec.filter((n) => /\/assets\//.test(n)).length, ec.filter((n) => /\/maps\/\d/.test(n)).length], [6, false, 96, 216], "failure (c, d): the six other charts, 96 PDFs and all 216 maps are in");
  ok(readmeC.includes("Not included") && [chart3, summary, ...wildPaths].every((p) => readmeC.includes(`${p}: could not be made`)), "failure (c, d): the README's 'Not included' names each of them, with 'could not be made'");
  eq(zc.left_out, [], "failure (c, d): a failed part is not 'left out'");
}
{
  // (f) a map PNG that cannot be encoded (the glyph of "J" gone, so the rasteriser throws on every text with a "J"): its index row says
  // "not drawn", as for a map that was never drawn, and the README names it; every other map and all 108 PDFs are in
  const at = "J".charCodeAt(0) - 32, glyph = FONT_5X7[at];
  let zf;
  try { FONT_5X7[at] = undefined; zf = await build(); } finally { FONT_5X7[at] = glyph; }
  const idxF = indexOf(zf), namesF = readZip(zf.bytes).entries.map((e) => e.name), readmeF = readmeOf(zf);
  const lostF = zf.missing.map((m) => m.path).filter((p) => /^maps\/\d/.test(p));
  const notDrawn = idxF.filter((r) => r.status === "not drawn"), drawnF = idxF.filter((r) => r.status === "drawn");
  ok(lostF.length > 0 && lostF.length < 216 && idxF.length === 216, `failure (f): some maps, not all, could not be encoded (${lostF.length} of 216)`);
  eq([notDrawn.length, drawnF.length], [lostF.length, 216 - lostF.length], "failure (f): each map that could not be encoded is a row 'not drawn', and every other row is 'drawn'");
  ok(notDrawn.every((r) => r.file === "" && r.grid === "" && r.squares === "" && r.square_deg === "" && r.north === "" && r.west === "" && r.own_square === "" && r.basemap === "" && r.score !== undefined), "failure (f): a 'not drawn' row has no file and no grid figures, only its score and notes");
  ok(drawnF.every((r) => r.file !== "" && namesF.includes(`${ROOT}/${r.file}`)), "failure (f): every 'drawn' row has its PNG in the ZIP");
  ok(lostF.every((p) => !namesF.includes(`${ROOT}/${p}`) && readmeF.includes(`${p}: could not be made`)), "failure (f): a map that could not be encoded is not in the ZIP and is named in the README's 'Not included'");
  eq(namesF.filter((n) => /\/assets\//.test(n)).length, 108, "failure (f): all 108 PDFs are present");
}
{
  // (e) nothing but the README could be made: buildZip throws, and the route answers 500 (test 9)
  const broken = { ...full, summary: undefined, horizons: undefined, hazards: undefined, years: undefined, method: undefined, scenarios: undefined };
  const down = new Reader({ ASSETS: { fetch: async () => { throw new Error("tiles down"); } } }, "https://x");
  let err = null;
  try { await build({ result: broken, reader: down }); } catch (e) { err = e; }
  ok(err && /No part of the ZIP could be made/.test(err.message), `failure (e): when every part but the README fails, buildZip throws (${err?.message})`);
}

// ---- test 7: the budget
{
  const enc = new TextEncoder(), c = (e) => 76 + 2 * enc.encode(e.name).length + e.size;
  const fixed = entries1.slice(0, 10), parts = entries1.slice(10, 334);
  eq([entries1.length, parts.length, parts[0].name.includes("/maps/"), parts[26].name.includes("/assets/"), entries1[334].name.endsWith("/maps/index.csv"), entries1[335].name.endsWith("/README.txt")], [336, 324, true, true, true, true], "budget: the order of the entries is the report files, the seven charts, 27 parts for each asset, the index, the README");
  const sum = (list) => list.reduce((s, e) => s + c(e), 0);
  const budget = 22 + sum(fixed) + 65536 + sum(parts.slice(0, 54)) + Math.floor(sum(parts.slice(54, 81)) / 2);
  const zs = await build({ budget }), es = readZip(zs.bytes).entries, rel = (n) => n.slice(ROOT.length + 1);
  // the rule, applied to the counted sizes of the first run
  let t = 22 + sum(fixed), cut = parts.length;
  for (const [i, e] of parts.entries()) { if (t + c(e) > budget - 65536) { cut = i; break; } t += c(e); }
  ok(cut > 54 && cut < 81, `budget: the first part that does not fit is in the third asset's (number ${cut + 1} of 324)`);
  ok(zs.bytes.length <= budget, `budget: the ZIP (${zs.bytes.length} bytes) is under the budget (${budget})`);
  eq(es.slice(0, 10).map((e) => e.name), fixed.map((e) => e.name), "budget: the report files and the seven charts are in");
  eq(zs.included.slice(0, cut + 10).map((p) => `${ROOT}/${p}`), entries1.slice(0, cut + 10).map((e) => e.name), "budget: everything before the first part that does not fit is in, in order (so the first two assets are complete)");
  eq(zs.left_out, parts.slice(cut).map((e) => rel(e.name)), "budget: the parts left out are exactly those from the first that did not fit onward, in order");
  const rd = readmeOf(zs);
  ok(rd.includes("\r\nLeft out to keep the ZIP under 24 MiB\r\n") && parts.slice(cut).every((e) => rd.includes(`\r\n${rel(e.name)}\r\n`)) && rd.indexOf(rel(parts[cut].name)) < rd.indexOf(rel(parts[parts.length - 1].name)), "budget: the README lists them under 'Left out to keep the ZIP under 24 MiB', in order");
  const is = indexOf(zs), mapsLeft = parts.slice(cut).filter((e) => /\/maps\//.test(e.name)).length;
  eq([is.length, is.filter((r) => r.status === "left out").length, is.filter((r) => r.status === "drawn").length, is.filter((r) => r.status === "left out").every((r) => r.file === "" && r.grid === "" && r.score !== undefined)], [216, mapsLeft, 216 - mapsLeft, true], "budget: the index rows of the parts left out say 'left out', with their score and flags and nothing of the map");
  ok(es.every((e) => e.crcOk), "budget: the shorter ZIP reads back whole");
}

// ---- test 8: more than 12 assets, equal names, an unlocated asset; with the card's picture
{
  const phoenix = sampled.rows[4];
  const rows15 = [...sampled.rows, { ...phoenix, ref: "P13" }, { ...phoenix, ref: "P14" }, { name: "Mid-Atlantic buoy", latitude: 30, longitude: -40 }];
  const full15 = buildResult(await screenPortfolio(rows15, sampled.env, {}), "2026-12-14").full;
  const plan = zipPlan(full15);
  // rule 5's order, worked again from the spec: overall score at 2050 SSP5-8.5 down, then damage % at that view down, then a.i up
  const order = full15.assets.filter((a) => a.overall).sort((p, q) => q.overall.ssp585_2050.score - p.overall.ssp585_2050.score || q.risk.per.ssp585_2050.ead_pct - p.risk.per.ssp585_2050.ead_pct || p.i - q.i);
  eq([full15.assets.length, full15.assets.filter((a) => a.overall).length, plan.mapped.map((m) => m.a.i), plan.without.map((w) => [w.nn, w.why])], [15, 14, order.slice(0, 12).map((a) => a.i), [...order.slice(12).map((a) => a.i), 15].sort((p, q) => p - q).map((i) => [String(i).padStart(2, "0"), i === 15 ? "not located" : "not among the 12 most exposed in 2050 under SSP5-8.5"])], "ZIP plan, 15 assets: maps go to the 12 most exposed, and the other two located assets and the unlocated one are named with why");
  const phoenixFolders = plan.mapped.filter((m) => m.a.name === phoenix.name).map((m) => m.folder);
  eq(phoenixFolders, ["05-phoenix-logistics-hub", "13-phoenix-logistics-hub", "14-phoenix-logistics-hub"], "ZIP plan: three assets of one name get three folders, told apart by their number");
  const t0 = performance.now();
  const z15 = await build({ result: full15, image: TINY_JPEG });
  timing.push(`15 assets (12 mapped) with a picture: ${reasonable(performance.now() - t0)}, ${z15.bytes.length} bytes`);
  const e15 = readZip(z15.bytes).entries, n15 = e15.map((e) => e.name);
  eq([e15.length, new Set(n15).size, n15.some((n) => /\.jpe?g$/i.test(n)), e15.every((e) => e.crcOk)], [336, 336, false, true], "ZIP, 15 assets with a picture: 336 entries, no two names alike, no .jpg (the picture is in the PDF summary only), all read back whole");
  eq(plan.mapped.map((m) => m.a.i).sort((p, q) => p - q).filter((i) => [5, 13, 14].includes(i)).length, 3, "ZIP, 15 assets: the three Phoenix assets are all mapped");
  const readme15 = Buffer.from(e15.find((e) => e.name.endsWith("/README.txt")).data).toString("utf8");
  const missingLines = plan.without.map((w) => `${w.nn} ${w.a.name}: ${w.why}`);
  ok(readme15.includes("\r\nAssets without maps\r\n") && missingLines.every((l) => readme15.includes(`\r\n${l}\r\n`)) && readme15.includes("15 Mid-Atlantic buoy: not located") && /not among the 12 most exposed in 2050 under SSP5-8.5\r\n/.test(readme15), `ZIP, 15 assets: the README names the assets without maps (${missingLines.join(" | ")})`);
  ok(readme15.includes("Maps and per-hazard PDFs for 12 of them.") && readme15.includes("15 assets, 14 located."), "ZIP, 15 assets: the README counts them");
  // the report files cover all 15; the PDF summary carries the picture, as buildPdf draws it
  const pdf15 = await pdfPages(e15.find((e) => e.name === `${ROOT}/report/${ROOT}.pdf`).data);
  const want15 = await pdfPages(await buildPdf({ result: full15, image: TINY_JPEG, reportId: REPORT_ID, info: REPORT, footerUrl: LINKS.pdfFooter }));
  const none15 = await pdfPages(await buildPdf({ result: full15, image: null, reportId: REPORT_ID, info: REPORT, footerUrl: LINKS.pdfFooter }));
  eq([pdf15.length === want15.length && pdf15.every((c2, i) => c2 === want15[i]), pdf15[0] !== none15[0]], [true, true], "ZIP, 15 assets: the PDF summary has the picture and equals buildPdf's for the same result, report id and picture");
  const csv15 = parseCsv(Buffer.from(e15.find((e) => e.name.endsWith(".csv") && /\/report\//.test(e.name)).data).toString("utf8"));
  ok(csv15.filter((r) => r[0] === "P13" || r[0] === "P14" || r[0] === "P05").length >= 3 * 19, "ZIP, 15 assets: the CSV covers all the assets, mapped or not");
  const idx15 = indexOf(z15);
  eq([idx15.length, new Set(idx15.map((r) => r.ref)).size], [216, 12], "ZIP, 15 assets: the index has the maps of the 12 mapped assets only");
}

// ---- test 9: the route (stage 4)
{
  // The route names its file from its own clock, so a run over midnight UTC may land on either day: the date is read from the reply and
  // checked to lie between the day the test began and the day it is now.
  const env = fakeEnv(), before = new Date().toISOString().slice(0, 10);
  const dateOf = (f) => (f || "").match(/(\d{4}-\d{2}-\d{2})\.[a-z]+$/)?.[1], stamp = (f) => (f || "").replace(/\d{4}-\d{2}-\d{2}/, "<date>");
  const inRange = (d) => d >= before && d <= new Date().toISOString().slice(0, 10);
  const asBody = (a) => ({ ref: a.ref, name: a.name, address: a.address, city: a.city, country: a.country, type: a.type, value: a.value, revenue: a.revenue, location: a.location, problem: a.problem });
  const call = (body, e = env) => handleApi("/api/export", new Request("https://x/api/export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), e, "https://x");
  const all = full.assets.map(asBody), one = [asBody(A.P02)];

  // the 12 sample assets: a link ending .zip, the file name, 24 hours, kept with fmt zip, served as an attachment of type application/zip
  const t0 = performance.now();
  const res = await call({ format: "zip", assets: all }), g = await res.json();
  timing.push(`the route, 12 assets (screening and ZIP): ${reasonable(performance.now() - t0)}`);
  const root = `AFC-climate-risk-screening-${dateOf(g.filename)}`;
  eq([res.status, stamp(g.filename), g.expires_in_hours, /\/export\/[A-Za-z0-9_-]+\.zip$/.test(g.url || ""), inRange(dateOf(g.filename))], [200, "AFC-climate-risk-screening-<date>.zip", 24, true, true], "route: format zip answers 200 with a .zip link, the file name AFC-climate-risk-screening-<date>.zip (the day the route ran) and 24 hours");
  const id = g.url.match(/\/export\/([^.]+)\./)[1], kept = await env.EXPORTS.getWithMetadata(`x/${id}`);
  eq([kept.metadata, Buffer.from(kept.value.slice(0, 4)).toString("hex")], [{ filename: g.filename, fmt: "zip" }, "504b0304"], "route: the stored bytes are a ZIP, kept with fmt zip and the file name");
  const served = await serveExport(id, "zip", env);
  eq([served.status, served.headers.get("content-type"), served.headers.get("content-disposition")], [200, "application/zip", `attachment; filename="${g.filename}"`], "route: the link serves application/zip as an attachment");
  const routed = readZip(new Uint8Array(await served.arrayBuffer()));
  eq([routed.entries.length, new Set(routed.entries.map((e) => e.name)).size, routed.entries.every((e) => e.name.startsWith(`${root}/`) && e.crcOk)], [336, 336, true], "route: the served ZIP has 336 entries under the day's folder, every CRC-32 agreeing");
  eq((await serveExport(id, "csv", env)).status, 404, "route: a ZIP's id is not served as another format");
  const hasImage = (bytes) => /\/Subtype\s*\/Image/.test(Buffer.from(bytes).toString("latin1"));
  ok(!hasImage(byName1.get(`${ROOT}/report/${ROOT}.pdf`).data), "route: the PDF summary of a ZIP made with no picture holds no image");

  // refusals and the other formats, as before
  const msg = async (r) => (await r.json()).error;
  const refused = await call({ format: "exe", assets: [] }), html = await call({ format: "html", assets: one });
  eq([refused.status, (await msg(refused)).message, html.status, (await msg(html)).message], [400, "Format must be csv, xlsx, pdf or zip.", 400, "Format must be csv, xlsx, pdf or zip."], "route: an unknown format and html are refused with the sentence that names zip");
  const many = await call({ format: "zip", assets: Array.from({ length: 251 }, () => one[0]) });
  eq([many.status, (await msg(many)).code], [400, "TOO_MANY"], "route: more than 250 assets are refused for a ZIP as for the others");
  eq((await call({ format: "zip", assets: one }, { ...env, EXPORTS: undefined })).status, 503, "route: no EXPORTS answers 503 for a ZIP");
  for (const [fmt, type] of [["csv", "text/csv; charset=utf-8"], ["xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"], ["pdf", "application/pdf"]]) {
    const r = await call({ format: fmt, assets: one }), j = await r.json(), s = await serveExport(j.url.match(/\/export\/([^.]+)\./)[1], fmt, env);
    eq([r.status, stamp(j.filename), j.expires_in_hours, s.status, s.headers.get("content-type"), inRange(dateOf(j.filename))], [200, `AFC-climate-risk-screening-<date>.${fmt}`, 24, 200, type, true], `route: format ${fmt} answers as before (${j.filename})`);
  }

  // the card's picture reaches the PDF summary of the ZIP (one asset, so a quick ZIP)
  const withPic = await (await call({ format: "zip", assets: one, image: Buffer.from(TINY_JPEG).toString("base64") })).json();
  const picZip = readZip(new Uint8Array(await (await serveExport(withPic.url.match(/\/export\/([^.]+)\./)[1], "zip", env)).arrayBuffer()));
  const rootPic = withPic.filename.replace(/\.zip$/, ""), picPdf = picZip.entries.find((e) => e.name === `${rootPic}/report/${rootPic}.pdf`);
  ok(picZip.entries.length === 1 + 3 + 7 + 1 + 18 + 9 && hasImage(picPdf.data) && !picZip.entries.some((e) => /\.jpe?g$/i.test(e.name)), `route: the picture the card sends goes into the PDF summary only (${picZip.entries.length} entries for one asset: README, report 3, charts 7, index, 18 maps, 9 PDFs)`);

  // the ZIP's own 500: buildZip that throws, and a store write that fails; a plain sentence with the CORS header, no stack, nothing stored
  const SENTENCE = "The ZIP couldn't be made. Please try again.", logged = console.error;
  let puts = 0;
  const spy = fakeEnv(), put = spy.EXPORTS.put; spy.EXPORTS.put = async (...x) => { puts++; return put(...x); };
  const failures = [];
  const was = Object.getOwnPropertyDescriptor(LIMITS, "zipMapAssets");
  console.error = () => {};
  try {
    Object.defineProperty(LIMITS, "zipMapAssets", { get() { throw new Error("hidden detail: zipMapAssets"); }, configurable: true, enumerable: true });
    failures.push(["buildZip throws", await call({ format: "zip", assets: one }, spy)]);
  } finally { Object.defineProperty(LIMITS, "zipMapAssets", was); console.error = logged; }
  const noPut = fakeEnv(); noPut.EXPORTS.put = async () => { throw new Error("KV put failed: daily limit"); };
  console.error = () => {};
  try { failures.push(["the store write fails", await call({ format: "zip", assets: one }, noPut)]); } finally { console.error = logged; }
  for (const [what, r] of failures) {
    const text = await r.text();
    ok(r.status === 500 && r.headers.get("access-control-allow-origin") === "*" && JSON.parse(text).error.code === "FAILED" && JSON.parse(text).error.message === SENTENCE && !/hidden detail|KV put|daily limit|\.js:|\bat /.test(text), `route: when ${what}, a ZIP answers 500 with its own sentence, the CORS header and no stack (${r.status} ${text})`);
  }
  eq([puts, LIMITS.zipMapAssets], [0, 12], "route: a ZIP that could not be made is not stored, and the cap of 12 is back");
  const general = fakeEnv(); general.ASSETS.fetch = async () => { throw new Error("tiles down: hidden detail"); };
  console.error = () => {};
  let downRes;
  try { downRes = await call({ format: "zip", assets: one }, general); } finally { console.error = logged; }
  eq([downRes.status, (await msg(downRes)).message], [500, "Something went wrong. Please try again."], "route: a throw while the assets are screened still answers the general sentence, not the ZIP's");

  // index.js serves the ZIP's link: its path pattern names zip (the Worker entry is not loaded here, as the card is not)
  const entry = readFileSync(new URL("../../src/index.js", import.meta.url), "utf8");
  const pattern = new Function("return " + entry.match(/const ex = path\.match\((\/.*\/)\);/)[1])();
  eq(["abc_DEF-123456789.zip", "abc_DEF-123456789.pdf", "abc_DEF-123456789.exe"].map((n) => pattern.test(`/export/${n}`)), [true, true, false], "index.js: /export/<id>.zip is served, as pdf is, and an unknown extension is not");
  ok(/<csv\|xlsx\|pdf\|zip\|html>/.test(entry) && /CSV \/ Excel \/ PDF \/ ZIP/.test(entry), "index.js: its header comment names the ZIP");
}

// ---- stage 4: the card (its own functions run against stand-ins, as c004's tests do)
{
  const src = readFileSync(new URL("../../src/app.html", import.meta.url), "utf8");
  const fnSrc = (name) => (src.match(new RegExp(`^  function ${name}\\([^]*?^  \\}$`, "m")) || [""])[0];
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const flush = () => new Promise((r) => setTimeout(r, 5));
  ok(["actionsHtml", "exportAs", "api", "hazardPdfLine"].every((n) => fnSrc(n).length > 100), "card: the functions under test were found in app.html");

  // the type of each download; the ZIP's is application/zip
  const MIME = new Function("return " + src.match(/^  var MIME = (\{[^\n]*\});$/m)[1])();
  eq(MIME, { csv: "text/csv", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", pdf: "application/pdf", zip: "application/zip" }, "card: MIME gains zip and keeps the three it had");

  // the buttons: four, the ZIP's reads "Download ZIP (reports, charts, maps)", busy "Making ZIP…" with its line; the others keep their labels
  const S = { exp: { busy: null, url: {}, status: "", error: false }, result: { next_steps: [] } };
  const actionsHtml = new Function("S", "esc", `${fnSrc("actionsHtml")}\nreturn actionsHtml;`)(S, esc);
  const buttons = (h) => [...h.matchAll(/<button class="btn[^>]*data-fmt="(\w+)"([^>]*)>([^]*?)<\/button>/g)].map((m) => [m[1], /\bdisabled\b/.test(m[2]), m[3].replace(/<[^>]+>/g, "").trim()]);
  const LINE = '<p class="status">Making the maps and PDFs can take up to a minute.</p>';
  const idle = actionsHtml();
  eq(buttons(idle), [["xlsx", false, "Download Excel"], ["csv", false, "Download CSV"], ["pdf", false, "Download PDF summary"], ["zip", false, "Download ZIP (reports, charts, maps)"]], "card: four download buttons; the three that were there keep their labels");
  ok(!idle.includes("can take up to a minute"), "card: no busy line while nothing is being made");
  S.exp.busy = "zip";
  const busyZip = actionsHtml();
  eq(buttons(busyZip), [["xlsx", true, "Download Excel"], ["csv", true, "Download CSV"], ["pdf", true, "Download PDF summary"], ["zip", true, "Making ZIP…"]], "card: while the ZIP is made it reads \"Making ZIP…\" and the other three are disabled");
  ok(busyZip.includes(LINE) && busyZip.indexOf(LINE) > busyZip.indexOf("</button></div>"), "card: the line \"Making the maps and PDFs can take up to a minute.\" shows under the buttons");
  S.exp.busy = "pdf";
  const busyPdf = actionsHtml();
  eq(buttons(busyPdf)[2], ["pdf", true, "Making PDF summary…"], "card: the PDF summary's busy label is as it was");
  ok(!busyPdf.includes("can take up to a minute"), "card: the minute line is for the ZIP only");
  S.exp.busy = null; S.exp.url = { zip: { url: "https://x/export/a.zip", name: "f.zip" }, pdf: { url: "https://x/export/b.pdf", name: "f.pdf" } };
  ok(actionsHtml().includes('Ready: <button class="link" data-action="reopen" data-fmt="zip">ZIP</button> · <button class="link" data-action="reopen" data-fmt="pdf">PDF</button>'), "card: the Ready line lists ZIP, with a link to open it again");

  // the click: the map picture is captured for the PDF and for the ZIP, not for the other two; the request and the download carry the format
  const calls = [], downloads = [], captures = [];
  let reply = { url: "https://x/export/a.zip", filename: "f.zip" };
  const S2 = { exp: { busy: null, url: {}, status: "", error: false }, result: { assets: [{ ref: "P02", name: "Rotterdam", address: "x", city: "R", country: "NL", type: "Warehouse", value: 22e6, revenue: null, location: { latitude: 51.952, longitude: 4.045 }, problem: null, overall: { today: { score: 3 } } }] } };
  const exportAs = new Function("S", "renderResult", "captureMap", "api", "host", "MIME", `${fnSrc("exportAs")}\nreturn exportAs;`)(S2, () => {}, () => { captures.push(1); return Promise.resolve("data:image/jpeg;base64,QUJD"); },
    (path, body) => { calls.push([path, body]); return Promise.resolve(reply); }, { download: (...a) => downloads.push(a) }, MIME);
  const bodies = {};
  for (const fmt of ["zip", "pdf", "csv", "xlsx"]) { reply = { url: `https://x/export/a.${fmt}`, filename: `f.${fmt}` }; const before = calls.length; exportAs(fmt); await flush(); bodies[fmt] = calls[before][1]; }
  eq([captures.length, bodies.zip.image, bodies.pdf.image, "image" in bodies.csv, "image" in bodies.xlsx], [2, "QUJD", "QUJD", false, false], "card: the map picture is captured for the PDF and the ZIP, and for no other download");
  eq([bodies.zip.format, bodies.zip.assets.length, "overall" in bodies.zip.assets[0], calls.every((c) => c[0] === "/api/export")], ["zip", 1, false, true], "card: the ZIP's request is /api/export with format zip and the assets as the other downloads send them (no scores)");
  eq(downloads.map((d) => d[2]), [MIME.zip, MIME.pdf, MIME.csv, MIME.xlsx], "card: each file is offered with its own type, the ZIP as application/zip");
  eq(Object.keys(S2.exp.url), ["zip", "pdf", "csv", "xlsx"], "card: each file is kept for the Ready line");

  // a reply that is not JSON gets a plain sentence, not a parse error; a JSON reply is passed on as it was
  const mkApi = (r) => new Function("fetch", "ORIGIN", `${fnSrc("api")}\nreturn api;`)(() => Promise.resolve(r), "https://x");
  eq(await mkApi({ ok: false, status: 502, json: () => Promise.reject(new SyntaxError("Unexpected token '<'")) })("/api/export", {}), { error: { message: "The server didn't answer properly (HTTP 502). Please try again." } }, "card: an HTML error page from the platform gives the plain sentence with its status");
  eq(await mkApi({ ok: true, status: 200, json: async () => ({ url: "u" }) })("/api/export", {}), { url: "u" }, "card: a JSON reply is passed on");
  eq(await mkApi({ ok: false, status: 500, json: async () => ({ error: { message: "The ZIP couldn't be made. Please try again." } }) })("/api/export", {}), { error: { message: "The ZIP couldn't be made. Please try again." } }, "card: the server's own sentence is passed on");
  eq(await mkApi({ ok: false, status: 500, json: async () => ({}) })("/api/export", {}), { error: { message: "HTTP 500" } }, "card: a JSON error with no message still reads HTTP <status>");
  // and exportAs shows it as the status, as it shows any other error
  S2.exp.url = {};
  const shown = [];
  const exportErr = new Function("S", "renderResult", "captureMap", "api", "host", "MIME", `${fnSrc("exportAs")}\nreturn exportAs;`)(S2, () => shown.push(S2.exp.status), () => Promise.resolve(null),
    () => mkApi({ ok: false, status: 504, json: () => Promise.reject(new SyntaxError("x")) })("/api/export", {}), { download: () => {} }, MIME);
  exportErr("zip"); await flush();
  eq([S2.exp.busy, S2.exp.error, S2.exp.status], [null, true, "The server didn't answer properly (HTTP 504). Please try again."], "card: a ZIP request answered by an error page shows that sentence as the status");

  // c004's two card fixes
  ok(/hp: \{ busy: null, status: "", error: false, url: \{\}, last: null, key: null \},\s+\/\/[^\n]*\bkey\b/.test(src), "card: the first S.hp has key: null and its comment names key");
  const line = (hp) => new Function("S", "esc", `${fnSrc("hazardPdfLine")}\nreturn hazardPdfLine;`)({ hp }, esc);
  const ready = (key, label) => `<p class="status">Ready: <button class="link" data-action="hp-reopen" data-key="${key}">${label}</button> PDF (the link works for 24 hours).</p>`;
  const urls = { "3-coastal_flood": { url: "u", name: "n", label: "Coastal flooding" } };
  const failed = line({ busy: null, status: "No map today", error: true, url: urls, last: "3-coastal_flood", key: "2-temperature_rise" });
  eq([failed({ i: 3 }), failed({ i: 2 }), failed({ i: 12 }), failed({ i: 20 })], [ready("3-coastal_flood", "Coastal flooding"), '<p class="status error">No map today</p>', "", ""], "card: an error on asset 2 does not hide asset 3's Ready link, and shows under asset 2 only");
  const making = line({ busy: "2-temperature_rise", status: "Making the Temperature rise PDF...", error: false, url: urls, last: "3-coastal_flood", key: "2-temperature_rise" });
  eq([making({ i: 2 }), making({ i: 3 }), making({ i: 4 })], ['<p class="status">Making the Temperature rise PDF...</p>', ready("3-coastal_flood", "Coastal flooding"), ""], "card: while a PDF is made for asset 2, asset 3 still shows its Ready link");
  const noKey = line({ busy: null, status: "x", error: true, url: urls, last: "3-coastal_flood" });
  eq(noKey({ i: 3 }), ready("3-coastal_flood", "Coastal flooding"), "card: a status with no key belongs to no asset, so the Ready link shows");
}

// ---- for Nick to judge: the 12-asset ZIP and some files from it, written to test/out/zip/ when that folder is writable
{
  let out = new URL("../out/zip/", import.meta.url), where = "test/out/zip", temp = null;
  try { mkdirSync(out, { recursive: true }); writeFileSync(new URL(".probe", out), ""); rmSync(new URL(".probe", out), { force: true }); } catch { temp = mkdtempSync(join(tmpdir(), "afc-zip-")); out = new URL(`file://${temp}/`); where = "a temporary folder (test/out is not writable here)"; }
  const written = [];
  const put = (name, data) => { writeFileSync(new URL(name, out), data); written.push(`${name} ${data.length}`); };
  put(`${ROOT}.zip`, zip1.bytes);
  for (const e of entries1) {
    const rel = e.name.slice(ROOT.length + 1);
    if (/^charts\//.test(rel) || /\/02-rotterdam-port-warehouse\/coastal_flood/.test(rel) || /\/05-phoenix-logistics-hub\/temperature_rise__/.test(rel) || /rotterdam-port-warehouse-coastal_flood\.pdf$/.test(rel) || rel === "README.txt") put(rel.split("/").pop(), e.data);
  }
  if (temp) rmSync(temp, { recursive: true, force: true });
  ok(written.length >= 13, `for Nick: ${written.length} files written to ${where}`);
  timing.push(`for Nick: ${where}: ${written.join(", ")}`);
}
