// c220: what a user is shown and told where AFC does not rely on a 90 m river depth (c219's rule): the squares, the line in
// the text answers, and the note where a caught neighbour is left out. Spec: Climate/specs/c220 (Formula and Test plan); the
// numbers below are the test plan's. Windows and tiles are made up, in memory: nothing here needs the real 90 m tiles.
import { readFileSync } from "node:fs";
import { gzipSync, inflateSync } from "node:zlib";
import { PDFDocument, PDFArray, decodePDFRawStream } from "pdf-lib";
import { GRIDS, Reader } from "../../src/grids.js";
import { jrcPick, jumpLine, jumpCount, mapNote, LEFT_NOTE, LEFT_OPENING, NO_CHANGE_NOTE } from "../../src/river.js";
import { screenPortfolio, buildResult } from "../../src/screen.js";
import { reportText } from "../../src/text.js";
import { buildPdf, portfolioFlags, buildHazardPdf, hazardPdfMaps, PORTFOLIO_FLAG_COUNTS } from "../../src/report.js";
import { floodWindowReply } from "../../src/window.js";
import { mapWindow, hazardMapDraw, mapPng, pngLayout, legendSwatch } from "../../src/maprender.js";
import { floodSquare, floodSquares, floodFill, riverFill, jumpStroke, jumpLines, floodJump, floodJumps, floodGrey, swipeFill, waterWords, SPURIOUS_GREY, JUMP_INK, JUMP_TIP, JUMP_LEGEND } from "../../src/charts.js";
import { centreNote } from "../../src/geocode.js";
import { BANDS, HORIZONS, REPORT, LINKS } from "../../src/config.js";
import { ok, eq, sample, HAZARD_PDF_PAGES, PORTFOLIO_PAGES_ALL_CAUGHT } from "./check.mjs";
import { fakeEnv } from "../env.mjs";

const { env, run: SAMPLE, A } = await sample();
const N = 41, HALF = 20, JG = GRIDS["flood-jrc"], T = JG.tile, PER = T * T;
const at = (ref) => [A[ref].location.latitude, A[ref].location.longitude];
const Z = [0, 0, 0, 0, 0, 0, 0];
const CAUGHT = [7, 20, 40, 60, 88, 90, 95];                      // the Kinshasa reading, 7 and 88, with made-up bytes between
const KEPT = [0, 0, 0, 0, 3, 3, 3];                              // wet from 100 years: the asset reads 0.3 m
const J2 = [2, 4, 7, 8, 9, 11, 14];                              // an ordinary wet cell

// A world of 90 m cells round a point: [rows, columns, seven depth bytes, flag byte] from the point's own cell; every other cell
// reads dry. Returns the stand-in bucket.
function world(lat, lon, cells) {
  const tiles = new Map(), c0 = Reader.jrcCell(lat, lon);
  for (const [dr, dc, d, f] of cells) {
    const r = c0.r + dr, c = c0.c + dc, key = `${JG.prefix}${Math.floor(r / T)}-${Math.floor(c / T)}.bin`;
    let a = tiles.get(key);
    if (!a) tiles.set(key, (a = new Uint8Array(PER * JG.layers)));
    d.forEach((b, i) => { a[i * PER + (r % T) * T + (c % T)] = b; });
    a[7 * PER + (r % T) * T + (c % T)] = f;
  }
  return { async get(key) { const a = tiles.get(key); if (!a) return null; const z = gzipSync(a); return { arrayBuffer: async () => z.buffer.slice(z.byteOffset, z.byteOffset + z.byteLength) }; } };
}
// An Aqueduct river tile of our own at Rotterdam's 1 km cell (made-up values): 1.8 m at 100 years and 2.6 m at 1000 in 1980,
// and `view` at RCP8.5 in 2050.
const RT = [51.952, 4.045];
function aqueduct(e, view) {
  const fc = Reader.cell(GRIDS.flood, ...RT), ty = Math.floor(fc.r / 240), tx = Math.floor(fc.c / 240), a = new Uint8Array(GRIDS.flood.layers.length * 6 * 240 * 240);
  GRIDS.flood.layers.forEach((name, li) => [3, 6, 9, 12, 18, 26].forEach((b, ri) => { a[(li * 6 + ri) * 240 * 240 + (fc.r - ty * 240) * 240 + (fc.c - tx * 240)] = name === "85_2050" ? view[ri] : b; }));
  return { ...e, ASSETS: { fetch: (req) => (new URL(req.url).pathname === `/grids/flood/r/${ty}-${tx}.bin` ? Promise.resolve(new Response(gzipSync(a))) : e.ASSETS.fetch(req)) } };
}
const bound = (lat, lon, cells) => ({ ...env, FLOOD_JRC: world(lat, lon, cells) });
const screen = (e, lat, lon, name = "Office beside a steep rise") => screenPortfolio([{ name, latitude: lat, longitude: lon, type: "Office" }], e, {});

// The strings of each page of a PDF, as c127's test decodes them.
const contents = async (bytes) => {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => {
    const c = p.node.Contents();
    const streams = c instanceof PDFArray ? c.asArray().map((r) => doc.context.lookup(r)) : [c];
    return streams.map((s) => Buffer.from(decodePDFRawStream(s).decode()).toString("latin1")).join("\n");
  });
};
const stringsOf = (body) => [...body.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)].map((m) => Buffer.from(m[1], "hex").toString("latin1"));
// A JPEG that is only a header (c127): page 1 is laid out as with the card's map.
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x02, 0x58, 0x04, 0xb0, 0x01, 0x01, 0x11, 0x00, 0xff, 0xd9]);
const outputs = async (run, image = null) => {
  const built = buildResult(run, "2026-12-25");
  const pages = (await contents(await buildPdf({ result: built.full, image, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: LINKS.pdfFooter }))).map(stringsOf);
  return { full: built.full, report: reportText(built.full), summary: built.text, pages, p1: pages[0].join(" "), all: pages.map((p) => p.join(" ")).join(" ") };
};
const POINTER = (n) => `River flood, ${n} asset${n === 1 ? "" : "s"}: the 90 m map reads deep water that AFC does not rely on; see Flags.`;
const HEAD = (n) => `River flood: for ${n} asset${n === 1 ? "" : "s"} the 90 m map reads deep water, at the asset or next to it, that AFC does not rely on, because the depth rises steeply between the 1-in-10-year and the 1-in-100-year flood. It may be real, so check the national or local flood map.`;
const USED = "The 1 km map is used instead at: ", OUT = "The deep water next to the asset is left out, which lowers the depths read, at: ";
const EVERY = "The Notes columns of the Excel and CSV downloads show every one.";

// ---------------------------------------------------------------- 1. no binding: none of the new words anywhere
{
  const o = await outputs(SAMPLE);
  const held = Object.entries({ full: JSON.stringify(o.full), report: o.report, summary: o.summary, pdf: o.all })
    .filter(([, t]) => t.includes(LEFT_OPENING) || t.includes("the 90 m map reads deep water")).map(([k]) => k);
  eq([held, jumpLine(o.full.assets), jumpCount(o.full.assets)], [[], "", 0], "c220 1: without the binding no output holds the note, the line or the pointer");
  const reply = await floodWindowReply(new Reader(env), ...at("P12"));
  eq(["river90" in reply, "mask" in reply], [false, false], "c220 1: without the binding the flood reply has no 90 m window and no mask");
}

// ---------------------------------------------------------------- 2. the neighbour left out (jrcPick)
const mk = (fn) => ({ r: 0, c: 0, cells: Array.from({ length: 23 * 23 }, (_, i) => { const dr = Math.floor(i / 23) - 11, dc = (i % 23) - 11, [d, f] = fn(dr, dc); return { dr, dc, d, f }; }) });
{
  // the own cell is water, one neighbour is at (0, 1), another at (1, 0), the rest dry
  const onWater = (a, b) => jrcPick(mk((dr, dc) => (!dr && !dc ? [Z, 2] : dr === 0 && dc === 1 ? [a, 0] : dr === 1 && dc === 0 ? [b, 0] : [Z, 0])), 0);
  const EXAMPLES = [                                              // [caught neighbour, kept neighbour, a depth is lowered]
    [CAUGHT, KEPT, true],                                         // 1. the reviewer's
    [CAUGHT, [0, 0, 0, 0, 0, 3, 3], true],                        // 2. wet only at 200 years or more
    [[5, 10, 20, 40, 65, 70, 80], [60, 70, 80, 90, 110, 120, 130], false],   // 3. the kept one deeper throughout
    [[0, 55, 55, 55, 60, 60, 60], [60, 50, 50, 50, 90, 90, 90], false],      // 4. curves that cross: rule 1 first
  ];
  eq(EXAMPLES.map(([a, b]) => { const p = onWater(a, b); return ["left" in p, p.left ?? null, p.J]; }), EXAMPLES.map(([, b, left]) => [left, left || null, b.map((x) => x / 10)]),
    "c220 2: the four examples: left only where leaving the neighbour out lowers a depth, and the kept cell's curve in each");
  eq(onWater(CAUGHT, [0, 0, 3, 3, 5, 5, 5]).left, true, "c220 2: c219's case 3(a) gives left");
  eq(["left" in onWater(Z, J2), "left" in jrcPick(mk((dr, dc) => (dr === 0 && dc === 1 ? [CAUGHT, 0] : [J2, 0])), 0)], [false, false],
    "c220 2: no left where no neighbour is caught, or where the asset reads its own cell");
}

// ---------------------------------------------------------------- 3. the note, through a whole screening
// Jakarta P12's point, where Aqueduct maps no river flood (so the futures also say there is no change to carry). The control is
// the same window with the caught cell 5 columns off: the same curve and the same cells within 1 km, and nothing left out.
{
  const [lat, lon] = at("P12");
  const beside = (dc) => bound(lat, lon, [[0, 0, Z, 2], [0, dc, CAUGHT, 0], [1, 0, KEPT, 0]]);
  const run = await screen(beside(1), lat, lon), control = await screen(beside(5), lat, lon), a = run.assets[0], c = control.assets[0];
  const river = (x) => HORIZONS.map((h) => x.scores.river_flood[h.id]);
  const full = buildResult(run, "2026-12-25").full, plain = buildResult(control, "2026-12-25").full;
  eq([a.ctx.riverLeft, c.ctx.riverLeft, a.scores.river_flood.today.score, a.scores.river_flood.today.value, full.assets[0].region.river_map, "river_map_reason" in full.assets[0].region, "riverLeft" in full.assets[0]],
    [true, false, 3, 0.3, "JRC 90 m", false, false], "c220 3: example 1: 0.3 m and score 3 today, on the 90 m map, with no reason in the result");
  eq(river(a).map((s) => s.notes.filter((n) => n === LEFT_NOTE).length), HORIZONS.map(() => 1), "c220 3: the note is on the river flood score of all 19 views, once");
  eq(river(a).map((s) => [s.score, s.value, s.text, s.impact, s.notes.filter((n) => n !== LEFT_NOTE)]), river(c).map((s) => [s.score, s.value, s.text, s.impact, s.notes || []]),
    "c220 3: every score, value, text, impact and other note is the control's: the note is the only difference");
  eq([full.assets[0].overall, full.assets[0].risk], [plain.assets[0].overall, plain.assets[0].risk], "c220 3: and the overall score, damage, downtime and value at risk");
  const order = HORIZONS.map((h) => { const n = a.scores.river_flood[h.id].notes; return h.family ? n.indexOf(NO_CHANGE_NOTE) - n.indexOf(LEFT_NOTE) : n.includes(NO_CHANGE_NOTE); });
  eq(order, HORIZONS.map((h) => (h.family ? 1 : false)), "c220 3: in a future view with no change, the note comes and then the no change note; Today has the first only");
  const flags = portfolioFlags(full, full.horizons);
  eq([flags.list, flags.list.some((f) => f.note.startsWith(LEFT_OPENING))], [portfolioFlags(plain, plain.horizons).list, false], "c220 3: no view is starred for it in the portfolio PDF or the text report");
  ok(LEFT_NOTE.startsWith(LEFT_OPENING) && LEFT_NOTE.includes("may be real") && LEFT_NOTE.includes("check the national or local flood map"), "c220 3: the note's opening and its words");
}

// ---------------------------------------------------------------- 4. the line
const kept = (name) => ({ name, region: { river_map_reason: "depth_jump" }, scores: { river_flood: { today: { notes: [] } } } });
const left = (name) => ({ name, region: {}, scores: { river_flood: { today: { notes: [LEFT_NOTE] } } } });
const nowhere = { name: "Nowhere", region: null, scores: null };          // not located
{
  const five = ["a", "b", "c", "d", "e"];
  eq([jumpLine([nowhere]), jumpCount([nowhere]), jumpLine([])], ["", 0, ""], "c220 4: no asset of either kind gives no line, one not located among them");
  eq(jumpLine([kept("Kinshasa office")]), `${HEAD(1)} ${USED}Kinshasa office.`, "c220 4: the line at Kinshasa");
  eq(jumpLine([left("B"), nowhere]), `${HEAD(1)} ${OUT}B.`, "c220 4: one asset with a neighbour left out");
  eq(jumpLine([left("B"), kept("A"), left("D"), kept("C")]), `${HEAD(4)} ${USED}A; C. ${OUT}B; D.`, "c220 4: both kinds, each in the user's order");
  eq(jumpLine(five.map(kept)), `${HEAD(5)} ${USED}a; b; c; d; e.`, "c220 4: five of one kind are all named");
  eq(jumpLine([...five, "f"].map(left)), `${HEAD(6)} ${OUT}a; b; c; d; e; and 1 more. ${EVERY}`, "c220 4: of six, five are named");
  eq(jumpLine([kept("x".repeat(300)), left("y".repeat(61)), left("z".repeat(60))]), `${HEAD(3)} ${USED}${"x".repeat(57)}.... ${OUT}${"y".repeat(57)}...; ${"z".repeat(60)}.`,
    "c220 4: a name over 60 characters is cut to 57 and three dots");
  const many = Array.from({ length: 250 }, (_, i) => (i < 125 ? kept : left)("N".repeat(60)));
  const longest = jumpLine(many), names = `${Array(5).fill("N".repeat(60)).join("; ")}; and 120 more.`;
  eq([longest, longest.length, jumpCount(many)], [`${HEAD(250)} ${USED}${names} ${OUT}${names} ${EVERY}`, 1083, 250], "c220 4: the longest line, 250 assets: 1,083 characters");
}
// A copy of a screening run with some assets marked: kept on the 1 km map for a caught depth, or with a neighbour left out. The
// sample run is shared, so nothing in it is changed.
const marked = (run, keptRefs, leftRefs) => ({ ...run, assets: run.assets.map((a) => {
  const k = keptRefs.includes(a.ref), l = leftRefs.includes(a.ref), today = a.scores?.river_flood?.today;
  return { ...a, ...(k ? { ctx: { ...a.ctx, riverReason: "depth_jump" } } : {}),
    ...(l ? { scores: { ...a.scores, river_flood: { ...a.scores.river_flood, today: { ...today, notes: [...(today.notes || []), LEFT_NOTE] } } } } : {}) };
}) });
// The line's place in each of the three outputs, and the pointer's on page 1.
const places = async (label, run) => {
  const o = await outputs(run), line = jumpLine(o.full.assets), n = jumpCount(o.full.assets), centre = centreNote(o.full.assets);
  eq([o.report.split(line).length, o.summary.split(line).length, o.all.split(line).length], [2, 2, 2], `c220 4 ${label}: the line is in each output once`);
  ok(o.report.includes(centre ? `\n\n${line}\n\n${centre}\n` : `\n\n${line}\n`) && o.report.indexOf(line) > o.report.indexOf("## Hazard scores") && o.report.indexOf(line) < o.report.indexOf("## Flags"),
    `c220 4 ${label}: in the text report it is a paragraph of its own, just before the place name note's place`);
  const lines = o.summary.split("\n"), i = lines.indexOf(line);
  ok(i > 0 && lines[i + 1].startsWith(centre ? "Located from a place name only" : "This is an indicative"), `c220 4 ${label}: in the short summary it is just before the place name note's place`);
  ok(o.all.includes(`${PORTFOLIO_FLAG_COUNTS} ${line}`) && o.all.indexOf(line) < o.all.indexOf("Impacts are expected annual figures."), `c220 4 ${label}: in the PDF's Flags it follows the closing sentence, with no star`);
  const p = o.p1.indexOf(POINTER(n));
  ok(p > o.p1.indexOf("Present value of losses") && p < o.p1.indexOf("Most exposed assets"), `c220 4 ${label}: page 1 has the pointer between the present value line and the most exposed assets`);
  return { o, line, centre };
};
{
  const one = await places("one kept", marked(SAMPLE, ["P02"], []));
  eq(one.line, `${HEAD(1)} ${USED}${A.P02.name}.`, "c220 4: the line of a sample asset");
  await places("one left", marked(SAMPLE, [], ["P03"]));
  const run = marked(SAMPLE, ["P01", "P02"], ["P03"]);
  run.assets = [...run.assets.map((a) => (a.ref === "P05" ? { ...a, location: { ...a.location, precision: "city centre", found_as: "Somewhere" } } : a)),
    { i: 13, ref: "X", name: "Nowhere", problem: "Not found" }];
  const both = await places("both kinds, a place name and one not located", run);
  ok(both.centre !== "", "c220 4: that case has a place name note to sit before");
  await places("six of one kind", marked(SAMPLE, ["P01", "P02", "P03", "P04", "P05", "P06"], []));
  await places("a long name", { ...marked(SAMPLE, ["P01"], []), assets: marked(SAMPLE, ["P01"], []).assets.map((a) => (a.ref === "P01" ? { ...a, name: `${"Long ".repeat(59)}name` } : a)) });
  const base = SAMPLE.assets.find((a) => a.ref === "P02");
  const all = { ...SAMPLE, assets: Array.from({ length: 250 }, (_, i) => ({ ...base, i: i + 1, ref: `R${i}`, name: `Site number ${i + 1} beside a river with a name of sixty characters`.padEnd(60, "x").slice(0, 60) })) };
  await places("all 250", marked(all, all.assets.slice(0, 125).map((a) => a.ref), all.assets.slice(125).map((a) => a.ref)));
}
// Through a whole screening: an office whose own cell is caught keeps the 1 km map and is named; with nothing caught, no line.
{
  const [lat, lon] = at("P12");
  const caught = buildResult(await screen(bound(lat, lon, [[0, 0, CAUGHT, 0]]), lat, lon), "2026-12-25");
  eq(jumpLine(caught.full.assets), `${HEAD(1)} ${USED}Office beside a steep rise.`, "c220 4: an office on a caught cell is named as kept on the 1 km map");
  ok(caught.text.includes(jumpLine(caught.full.assets)), "c220 4: and the short summary, which POST /api/screen returns as text, carries the line");
  const clean = buildResult(await screen(bound(lat, lon, [[0, 0, J2, 0]]), lat, lon), "2026-12-25");
  eq([clean.full.assets[0].region.river_map, jumpLine(clean.full.assets), clean.text.includes("90 m map reads deep water")], ["JRC 90 m", "", false], "c220 4: with the binding and nothing caught, no line");
}

// ---------------------------------------------------------------- 5. the portfolio PDF with all 12 sample assets caught
{
  const run = marked(SAMPLE, Object.keys(A), []);
  for (const [label, image] of [["without a map", null], ["with a map", JPEG]]) {
    const o = await outputs(run, image);
    const worst = o.full.assets.filter((a) => a.overall).sort((a, b) => b.overall.ssp585_2050.score - a.overall.ssp585_2050.score || (b.risk.per.ssp585_2050.ead_pct - a.risk.per.ssp585_2050.ead_pct)).slice(0, 8);
    const listed = worst.filter((a) => o.pages[0].some((s) => s.startsWith(a.name.slice(0, 12)))).length;
    ok(PORTFOLIO_PAGES_ALL_CAUGHT.includes(o.pages.length), `c220 5 ${label}: the portfolio PDF keeps its page limit (${o.pages.length} pages)`);
    ok(o.p1.includes(POINTER(12)), `c220 5 ${label}: the pointer is on page 1`);
    ok(listed >= 4, `c220 5 ${label}: at least four assets are still listed (${listed})`);
  }
}

// ---------------------------------------------------------------- 6. the squares
const evalExpr = (e, p) => {                                                             // the MapLibre operators these expressions use
  if (!Array.isArray(e)) return e;
  const [op, ...a] = e;
  if (op === "get") return p[a[0]] ?? null;
  if (op === "==") return evalExpr(a[0], p) === evalExpr(a[1], p);
  if (op === "<") return evalExpr(a[0], p) < evalExpr(a[1], p);
  if (op === "case") { for (let i = 0; i + 1 < a.length; i += 2) if (evalExpr(a[i], p)) return evalExpr(a[i + 1], p); return evalExpr(a[a.length - 1], p); }
  const v = evalExpr(a[0], p);                                                           // step
  let out = a[1];
  for (let i = 2; i < a.length; i += 2) if (v >= a[i]) out = a[i + 1];
  return out;
};
const CLEAR = "rgba(0,0,0,0)", COLOURS = [BANDS[3].colour, BANDS[4].colour, BANDS[5].colour];
// The dry-in-one-view example: caught bytes 0 0 0 0 60 60 60, and 1.5 m at 100 years under RCP8.5 in 2050 against 1.8 m in 1980,
// so that view reads the 50-year depth, which is dry. The same window holds a caught cell with JRC's flag 1, and a spurious one.
const LATE = [0, 0, 0, 0, 60, 60, 60];
const mixed = aqueduct({ ...fakeEnv(), FLOOD_JRC: world(...RT, [[0, 0, J2, 0], [0, 5, LATE, 0], [0, 7, CAUGHT, 1], [0, 9, J2, 1]]) }, [3, 6, 9, 12, 15, 26]);
const mixedReply = await floodWindowReply(new Reader(mixed), ...RT), w = mixedReply.river90;
const byteOf = (win, view, dc) => win.river[win.layers.indexOf(win.views[view].layer) * N * N + HALF * N + HALF + dc];
{
  const found = new Map(floodSquares(w, "river").features.map((f) => [`${f.properties.i},${f.properties.j}`, f.properties]));
  const sq = (dc) => found.get(`${HALF},${HALF + dc}`);
  eq([w.mask[HALF * N + HALF + 5], byteOf(w, "today", 5), byteOf(w, "ssp585_2050", 5), sq(5).m, sq(5).j], [8, 60, 0, 2, HALF + 5], "c220 6: a caught cell in the ring: mask 8, its depth still in its byte, m 2, and j still its column");
  eq([w.mask[HALF * N + HALF], sq(0).m, floodJumps(w)], [0, undefined, true], "c220 6: the asset's own square is not marked");
  eq([w.mask[HALF * N + HALF + 7], sq(7).m, floodJump(w, HALF, HALF + 7), floodGrey(w, HALF, HALF + 7), sq(9).m], [1, 1, false, true, 1], "c220 6: a caught cell with JRC's flag 1 is c053's plain grey");
  const layers = ["hist", w.views.ssp585_2050.layer], [fillA, fillB] = layers.map((k) => riverFill(floodFill(k, COLOURS, w.bands_dm), k)), [lineA, lineB] = layers.map(jumpStroke);
  eq([evalExpr(fillA, sq(5)), evalExpr(fillB, sq(5)), evalExpr(fillA, sq(7)), evalExpr(fillA, sq(0))], [SPURIOUS_GREY, CLEAR, SPURIOUS_GREY, BANDS[4].colour],
    "c220 6: riverFill: grey where the caught square is wet, drawn dry where it is dry, and the others as before");
  eq([evalExpr(lineA, sq(5)), evalExpr(lineB, sq(5))], [JUMP_INK, CLEAR], "c220 6: jumpStroke: a dark line where wet, none where dry");
  const jx = HALF + 6, jy = HALF + 2;                                                    // the square is left of the divider, then right of it
  eq([jx, jy].map((cut) => evalExpr(swipeFill(fillA, fillB, cut, N), sq(5))), [SPURIOUS_GREY, CLEAR], "c220 6: in the swipe the fill takes its side");
  eq([jx, jy].map((cut) => evalExpr(swipeFill(lineA, lineB, cut, N), { i: HALF, j: HALF + 5, hist: 60, [layers[1]]: 0 })), [JUMP_INK, CLEAR], "c220 6: and so does the line");
  const lines = jumpLines(w), [west, south, east, north] = floodSquare(w, HALF, HALF + 5);
  eq([lines.length, lines[0].properties.kind, lines[0].properties.i, lines[0].properties.j, lines[0].properties.hist, lines[0].geometry.coordinates], [1, "jump", HALF, HALF + 5, 60, [[west, south], [east, north]]],
    "c220 6: one line, through the caught square from its south-west corner to its north-east corner");
  const forced = { ...w, mask: new Uint8Array(N * N).fill(8) };
  eq([floodJump(forced, HALF, HALF), floodJump(forced, 0, 0), jumpLines(forced).length], [false, true, N * N - 1], "c220 6: a caught bit on the centre is ignored");
}

// ---------------------------------------------------------------- 7. the words on the card and the still map
const NO_LINES = { coast: [], border: [], drawn: false };
const html = readFileSync(new URL("../../src/app.html", import.meta.url), "utf8");
const fnSrc = (name) => (html.match(new RegExp(`^  function ${name}\\(.*\\}\\s*(//.*)?$`, "m")) || html.match(new RegExp(`^  function ${name}\\([^]*?^  \\}$`, "m")) || [""])[0];
const card = (name, deps) => new Function(...Object.keys(deps), `${fnSrc(name)}\nreturn ${name};`)(...Object.values(deps));
const OLD_USES = (q) => `The score uses the asset${q}s square and the unmarked squares within about 1 km. `;
const NEW_USES = (q) => `The score uses the depth at the asset${q}s square, and looks for flooding in the squares within about 1 km: squares with a line through them count there, plain grey ones do not. `;
const WATER = " (on permanent water: the deepest of the squares next to it)", UNMARKED = " (on permanent water: the deepest of the unmarked squares next to it)";
// The four windows: no marked square; spurious only; caught only; both. Each is an asset on permanent water with a wet neighbour.
const windowOf = async (extra) => (await mapWindow(new Reader(aqueduct({ ...fakeEnv(), FLOOD_JRC: world(...RT, [[0, 0, Z, 2], [1, 0, J2, 0], ...extra]) }, [4, 8, 11, 14, 20, 26])), { lat: RT[0], lon: RT[1], hazard: "river_flood" }));
const FOUR = {
  none: await windowOf([]), spurious: await windowOf([[0, 4, J2, 1]]),
  caught: await windowOf([[0, 4, CAUGHT, 0]]), both: await windowOf([[0, 4, J2, 1], [0, 6, CAUGHT, 0]]),
};
{
  const lay = { id: "river_flood" }, flood = () => "flood";
  const caption = card("captionHtml", { layKind: flood, hz: () => null, lay, esc: String, link: (u, t) => t, floodJumps });
  const legend = card("legendHtml", { layKind: flood, lay, resultHazard: () => null, BANDS, S: { cmp: { on: false } }, horizon: () => null, viewB: () => null, esc: String, floodJumps, SPURIOUS_GREY, JUMP_INK, JUMP_LEGEND });
  const o = { lat: RT[0], lon: RT[1], hazard: "river_flood", view: "today", name: "Marked", riverMap: "JRC 90 m" };
  const got = Object.entries(FOUR).map(([name, win]) => {
    const d = hazardMapDraw(win, NO_LINES, o), c = caption(win), l = legend(win);
    return [name, c.includes(NEW_USES("’")), c.includes(OLD_USES("’")), d.note[0].includes(NEW_USES("'")), d.note[0].includes(OLD_USES("'")),
      l.includes(JUMP_LEGEND), d.legend.some((e) => e.label === JUMP_LEGEND)];
  });
  eq(got, [["none", false, true, false, true, false, false], ["spurious", false, true, false, true, false, false], ["caught", true, false, true, false, true, true], ["both", true, false, true, false, true, true]],
    "c220 7: the caption and the legend row in the four windows, on the card and the still map");
  const labels = hazardMapDraw(FOUR.both, NO_LINES, o).legend.map((e) => e.label), l = legend(FOUR.both);
  eq([labels.indexOf(JUMP_LEGEND) - labels.indexOf("depths JRC marks as possibly spurious: not used"), l.indexOf(JUMP_LEGEND) > l.indexOf("possibly spurious: not used")], [1, true],
    "c220 7: the caught row follows the spurious one");
  const tip = card("squareTip", { layKind: flood, viewLayer: () => "hist", floodSquareTip: (r, v) => `byte ${v}`, JUMP_TIP });
  eq([tip(null, { m: 2, hist: 88 }, "today"), tip(null, { m: 2, hist: 0 }, "today"), tip(null, { m: 2, hist: 255 }, "today"), tip(null, { hist: 9 }, "today")], [JUMP_TIP, null, null, "byte 9"],
    "c220 7: the popup of a caught square: its own words where wet, none where dry");
  ok(!/\d\.\d\s*m\b/.test(JUMP_TIP) && JUMP_TIP.includes("no depth is shown") && JUMP_TIP.includes("still counts as flooding nearby") && JUMP_LEGEND.includes("still counts as flooding nearby"),
    "c220 7: the popup prints no depth, and it and the legend say the square still counts as flooding nearby");
  // the own-square line: beside a caught or a spurious square, and as built otherwise
  const own = card("ownLine", { layKind: flood, lay, hz: () => ({ type: "acute" }), layFam: () => "river", viewLayer: () => "hist", horizon: () => ({ label: "Today" }), floodSquareTip: (r, v) => `byte ${v}`, cellTip: () => null, waterWords });
  const besides = { none: WATER, caught: UNMARKED, spurious: UNMARKED };
  const near = { none: await windowOf([]), caught: await windowOf([[0, 1, CAUGHT, 0]]), spurious: await windowOf([[0, 1, J2, 1]]) };
  eq(Object.entries(near).map(([k, win]) => [own(win, "today").endsWith(besides[k]), waterWords(win), hazardMapDraw(win, NO_LINES, o).note[1].endsWith(besides[k])]),
    Object.keys(near).map((k) => [true, besides[k], true]), "c220 7: the own-square line of an asset on water, beside a marked square and otherwise, on the card and the still map");
  eq([waterWords(FOUR.both), waterWords(w)], [WATER, ""], "c220 7: a marked square further off changes nothing, and an asset on dry land has no such words");
  // the card paints the lines with the squares, through the swipe when Compare is on, and leaves a 1 km window alone
  const painted = [], state = { id: "river_flood", painted: "" }, S = { horizon: "today", cmp: { on: false } };
  const paint = new Function("lay", "S", "map", "cmpLng", "cmpPlace", "fillFor", "viewLayer", "viewB", "jumpStroke", "swipeFill", "swipeColumn", "swipeEdge", "layKind",
    `var cmpJx = null;\n${fnSrc("paintLayer")}\nreturn paintLayer;`)(state, S, { getLayer: () => true, getCenter: () => ({ lat: 0 }), project: () => ({ x: 0 }), setPaintProperty: (id, prop, expr) => painted.push([id, prop, expr]) },
    () => 1, () => {}, (r, view) => ({ key: view, expr: ["get", view] }), (r, view) => (view === "today" ? "hist" : "85_2050"), () => "ssp585_2050", jumpStroke, swipeFill, () => 7, () => null, flood);
  paint({ mask: w.mask, n: N });
  eq(painted.map(([id, prop]) => `${id} ${prop}`), ["cells fill-color", "frame-jump line-color"], "c220 7: the card paints the squares and the lines");
  eq(painted[1][2], jumpStroke("hist"), "c220 7: the lines take the view's own layer");
  S.cmp.on = true; state.painted = ""; painted.length = 0; paint({ mask: w.mask, n: N });
  eq(painted[1][2], swipeFill(jumpStroke("hist"), jumpStroke("85_2050"), 7, N), "c220 7: with Compare on, each side of the divider takes its own view");
  painted.length = 0; state.painted = ""; paint({ n: N });
  eq(painted.map(([id]) => id), ["cells"], "c220 7: a window with no mask paints no lines");
  const frame = card("frameOf", { floodSquare, jumpLines });
  const kinds = (win) => frame(win, "flood").features.map((f) => f.properties.kind).join();
  eq([kinds(w), kinds(FOUR.spurious)], ["asset,edge,ring,jump", "asset,edge,ring"], "c220 7: the frame holds a line for each caught square and none otherwise");
  const built = (await import("../../src/app.generated.js")).default;
  ok(["function jumpLines", "function jumpStroke", "function waterWords", JUMP_TIP, JUMP_LEGEND, 'id: "frame-jump"', '"line-color-transition": { duration: 0 }'].every((s) => built.includes(s))
    && /var LAYER_LAYERS = \[[^\]]*"frame-jump"/.test(built), "c220 7: the built card carries the code and words, and hides the lines with the squares in the PDF's picture");
}

// ---------------------------------------------------------------- 8. the still map
{
  // the spec's worked square: an asset at -4.32, 15.30167, the Kinshasa cell 10 columns east of it
  const asset = [-4.32, 15.30167], kinshasa = Reader.jrcCell(-4.32, 15.31), own = Reader.jrcCell(...asset);
  eq([own.c, kinshasa.c, own.r, kinshasa.r], [234362, 234372, 113184, 113184], "c220 8: the two cells");
  const win = await mapWindow(new Reader({ ...env, FLOOD_JRC: world(-4.32, 15.31, [[0, 0, CAUGHT, 0]]) }), { lat: asset[0], lon: asset[1], hazard: "river_flood" });
  const k = HALF * N + 30, o = { lat: asset[0], lon: asset[1], hazard: "river_flood", view: "today", name: "Kinshasa office", riverMap: "JRC 90 m" };
  const d = hazardMapDraw(win, { coast: [[[15.29, -4.33], [15.31, -4.31]]], border: [], drawn: true }, o);
  const slash = d.items.filter((it) => it.t === "line" && it.stroke === JUMP_INK);
  eq([win.mask[k], byteOf(win, "today", 10), slash.map((l) => [l.x1.toFixed(2), l.y1.toFixed(2), l.x2.toFixed(2), l.y2.toFixed(2), l.sw])], [8, 88, [["350.90", "245.85", "362.58", "234.15", 1]]],
    "c220 8: the line through the caught square, at the worked coordinates");
  const grey = d.items.findIndex((it) => it.t === "rect" && it.fill === SPURIOUS_GREY), coast = d.items.findIndex((it) => it.t === "poly"), line = d.items.indexOf(slash[0]);
  ok(grey >= 0 && grey < line && line < coast, "c220 8: the square is grey, and the line is drawn after the squares and before the coast");
  const dry = hazardMapDraw(w, NO_LINES, { ...o, lat: RT[0], lon: RT[1], view: "ssp585_2050" }), wet = hazardMapDraw(w, NO_LINES, { ...o, lat: RT[0], lon: RT[1] });
  eq([dry, wet].map((x) => x.items.filter((it) => it.t === "line" && it.stroke === JUMP_INK && it.sw === 1).length), [0, 1], "c220 8: no line in a view where the caught square is dry");
  // the legend's swatch: in the draw list, in the PNG and in the hazard PDF
  const entry = d.legend.find((e) => e.label === JUMP_LEGEND);
  eq([entry.slash, entry.colour, legendSwatch(entry, 0, 0).at(-1)], [JUMP_INK, SPURIOUS_GREY, { t: "line", x1: 0, y1: 7, x2: 7, y2: 0, stroke: JUMP_INK, sw: 1 }], "c220 8: the legend's swatch has the line");
  const bytes = Buffer.from(await mapPng(d)), chunks = {};
  for (let p = 8; p < bytes.length; p += 12 + bytes.readUInt32BE(p)) chunks[bytes.toString("latin1", p + 4, p + 8)] = bytes.subarray(p + 8, p + 8 + bytes.readUInt32BE(p));
  const L = pngLayout(d), rowsOf = inflateSync(chunks.IDAT), row = L.lines.legend.findIndex((l) => l.first && d.legend[l.entry] === entry), top = L.tops.legend + 18 * row + 2;
  const pixel = (x, y) => "#" + chunks.PLTE.subarray(3 * rowsOf[y * (L.width + 1) + 1 + x], 3 * rowsOf[y * (L.width + 1) + 1 + x] + 3).toString("hex").toUpperCase();
  eq([pixel(16 + 7, top + 7), pixel(16 + 4, top + 4)], [JUMP_INK.toUpperCase(), SPURIOUS_GREY.toUpperCase()], "c220 8: in the PNG the swatch is grey with a dark line across it");
}

// ---------------------------------------------------------------- 9. the river flood PDF, the longest cases
{
  const lone = [[0, 0, Z, 2], [1, 0, KEPT, 0], [0, 1, CAUGHT, 0], [0, 3, J2, 1], [0, 6, CAUGHT, 0]];
  const name = "A warehouse with a long name by the river, beside the old quay";
  const cases = {
    noChange: [bound(...at("P12"), lone), ...at("P12")],
    withChange: [aqueduct({ ...fakeEnv(), FLOOD_JRC: world(...RT, [[0, 0, Z, 2], [1, 0, J2, 0], [0, 1, CAUGHT, 0], [0, 3, J2, 1], [0, 6, CAUGHT, 0]]) }, [4, 8, 11, 14, 20, 26]), ...RT],
    ownCaught: [bound(...at("P12"), [[0, 0, CAUGHT, 0]]), ...at("P12")],
  };
  const got = [];
  for (const [label, [e, lat, lon]] of Object.entries(cases)) {
    const out = buildResult(await screen(e, lat, lon, name), "2026-12-25").full, asset = out.assets[0];
    const maps = await hazardPdfMaps(new Reader(e), asset, "river_flood"), stats = {};
    const pdf = await buildHazardPdf({ result: out, asset, hazard: "river_flood", maps, reportId: "test", info: REPORT, footerUrl: LINKS.pdfFooter, stats });
    got.push([label, asset.region.river_map, asset.scores.river_flood.today.notes.includes(LEFT_NOTE), maps.every((m) => m.legend.some((x) => x.label === JUMP_LEGEND)), HAZARD_PDF_PAGES.includes(stats.pages), stats.dropped]);
    if (label === "noChange") {
      // the swatch's line on a map page: from a point to one 7 points right and 7 up
      const slashes = (await contents(pdf)).map((body) => [...body.matchAll(/([\d.]+) ([\d.]+) m\s+([\d.]+) ([\d.]+) l/g)].filter((m) => Math.abs(m[3] - m[1] - 7) < 1e-6 && Math.abs(m[4] - m[2] - 7) < 1e-6).length);
      eq(slashes.slice(1, 3), [1, 1], "c220 8: in the hazard PDF each map page's legend swatch has its line");
    }
  }
  eq(got, [["noChange", "JRC 90 m", true, true, true, [0, 0]], ["withChange", "JRC 90 m", true, true, true, [0, 0]], ["ownCaught", "Aqueduct 1 km", false, false, true, [0, 0]]],
    "c220 9: the river flood PDF keeps its pages and drops no line");
}

// ---------------------------------------------------------------- 10. the words of every new sentence
{
  const said = [LEFT_NOTE, jumpLine([kept("A"), left("B"), ...["c", "d", "e", "f", "g"].map(kept)]), POINTER(2), JUMP_TIP, JUMP_LEGEND, NEW_USES("'"), UNMARKED, mapNote("depth_jump")];
  const faults = said.filter((t) => /\d\s*(m|metres?)\b/.test(t.replaceAll("90 m map", "map")) || t.includes(String.fromCharCode(0x2014)) || /wrong|artefact|error/i.test(t));
  eq(faults, [], "c220 10: no figure in metres, no em dash, and not called wrong, an artefact or an error");
}
