// c005: the ZIP export (chart PNGs, map PNGs, the PDF and Excel reports). Spec: Climate/specs/c005 (Test plan). Its own file (c096), with
// its own imports. No stored pin of a whole output (c115): the comparisons here are of two outputs made in the same run, of rules, and
// of decoded pixels, never of file bytes (deflate differs between zlib builds).
import { inflateRawSync, inflateSync } from "node:zlib";
import { PDFDocument } from "pdf-lib";
import * as check from "./check.mjs";
import { buildResult } from "../../src/screen.js";
import { zip } from "../../src/exports.js";
import { ELLIPSIS, FONT_5X7, printable, rasterise } from "../../src/maprender.js";
import { chartFit, chartTextW } from "../../src/charts.js";
import { chartPng } from "../../src/chartpng.js";
import { PDF_CHARTS, buildPdf, hazardViewNotes } from "../../src/report.js";
import { REPORT } from "../../src/config.js";

// DIAGNOSTIC (temporary): the runner shows only the end of a test's output, so the failures of this file are printed again at exit.
const fails = [];
const ok = (c, m) => { if (!c) fails.push(m); check.ok(c, m); };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) fails.push(`${m}: got ${JSON.stringify(a).slice(0, 300)}, want ${JSON.stringify(b).slice(0, 300)}`); check.eq(a, b, m); };
process.on("exit", () => { if (fails.length) console.log("c005 FAILURES (" + fails.length + "):\n" + fails.join("\n")); });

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
    pages = (await PDFDocument.load(await buildPdf({ result: full, image: null, reportId: REPORT_ID, info: REPORT, footerUrl: "https://example.test/footer" }))).getPageCount();
  } finally { PDF_CHARTS.forEach((p, i) => { p.make = originals[i]; }); }
  eq([calls, pages], [[0, 1, 2, 3, 4, 5, 6].map((i) => [i, true]), 7], "PDF_CHARTS: buildPdf makes each of the seven once, in order, from its result, and the PDF still has 7 pages");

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
  eq([hazardViewNotes(p02, "sea_level_rise", "ssp585_2100"), hazardViewNotes(p02, "coastal_flood", "ssp585_2050"), hazardViewNotes(p02, "coastal_flood", "today")], [["Flood maps: 2080 shown for 2100"], [], []],
    "hazardViewNotes: P02 sea level rise 2100 carries the flood map's note that its score does not, and P02 coastal flood 2050 and Today have none");
  const rcp = hazardViewNotes(p02, "sea_level_rise", "rcp85_2100"), own = p02.scores.sea_level_rise.rcp85_2100.notes ?? [];
  ok(own.length > 0 && own.every((n) => rcp.includes(n)) && new Set(rcp).size === rcp.length && rcp.length > own.length, `hazardViewNotes: sea level rise holds the score's own notes and the flood map's, no note twice (${JSON.stringify(rcp)})`);
  eq(hazardViewNotes(p02, "coastal_flood", "rcp85_2100"), [...new Set(p02.scores.coastal_flood.rcp85_2100.notes ?? [])], "hazardViewNotes: the other hazards give the score's own notes, as they are");
  eq(hazardViewNotes({ scores: null }, "coastal_flood", "today"), [], "hazardViewNotes: an asset with no scores has no notes");
}
