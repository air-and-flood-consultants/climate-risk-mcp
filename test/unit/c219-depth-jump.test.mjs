// c219: a 90 m cell whose depth rises 6.0 m or more from the 10-year to the 100-year flood is not relied on. Spec:
// Climate/specs/c219 (Formula and Test plan). Windows and tiles are made up, in memory: nothing here needs the real 90 m
// tiles. The grey squares (part B of the spec) are item c220's, so test 8 of the plan is not here.
//
// The asset of the whole screening is Jakarta P12's point, not Kinshasa: the test tiles (scripts/tile-set.mjs) hold no
// Aqueduct or climate tile at Kinshasa. The Kinshasa cell itself is read through the reader in test 1.
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { GRIDS, Reader } from "../../src/grids.js";
import { HORIZONS, REPORT } from "../../src/config.js";
import { jrcPick, depthJump, JRC_JUMP_DM, BELOW_TODAY_NOTE } from "../../src/river.js";
import { screenPortfolio, buildResult } from "../../src/screen.js";
import { buildHazardPdf, hazardPdfMaps } from "../../src/report.js";
import { ok, eq, sample, HAZARD_PDF_PAGES } from "./check.mjs";

const NOTE = "River flood: the 1 km Aqueduct map is used here (the 90 m map reads deep water here or next to it, with a depth that rises steeply between the 1-in-10-year and the 1-in-100-year flood; AFC does not rely on it, but it may be real, so check the national or local flood map)";
const JUST_OUTSIDE = "Just outside the mapped 1-in-100-year river flood area (within about 1 km)";
const { env, res } = await sample();

// The seven cases of the spec's Formula table: depth bytes in decimetres at 10, 20, 50, 75, 100, 200 and 500 years.
const CASES = [
  [[5, 10, 20, 40, 64, 70, 80], false],   // 1. one under: rise 59
  [[5, 10, 20, 40, 65, 70, 80], true],    // 2. at the threshold: 60
  [[5, 10, 20, 40, 66, 70, 80], true],    // 3. one over: 61
  [[0, 0, 0, 0, 60, 60, 60], true],       // 4. dry at 10 years, 6.0 m at 100
  [[60, 70, 80, 90, 110, 120, 130], false], // 5. deep at both: 50
  [[5, 70, 60, 60, 60, 60, 60], true],    // 6. curves that cross: 65 after rule 1 (55 raw)
  [[5, 6, 7, 8, 9, 10, 120], false],      // 7. jumps only at 500 years: 4
];
const Z = [0, 0, 0, 0, 0, 0, 0];
const CAUGHT = [7, 20, 40, 60, 88, 90, 95];                      // the Kinshasa reading, 7 and 88, with made-up bytes between
const mk = (fn) => ({ r: 0, c: 0, cells: Array.from({ length: 23 * 23 }, (_, i) => { const dr = Math.floor(i / 23) - 11, dc = (i % 23) - 11, [d, f] = fn(dr, dc); return { dr, dc, d, f }; }) });
const isOwn = (dr, dc) => !dr && !dc, isNb = (dr, dc) => Math.abs(dr) <= 1 && Math.abs(dc) <= 1 && !isOwn(dr, dc);

// The stand-in for the FLOOD_JRC binding (the same shape as c064's).
const JG = GRIDS["flood-jrc"], JP = JG.tile * JG.tile;
const keyOf = (ty, tx) => `${JG.prefix}${ty}-${tx}.bin`;
const tileOf = (cells) => {                          // cells: [row, col, seven depth bytes, flag byte] inside one 240 x 240 tile
  const t = new Uint8Array(JP * JG.layers);
  for (const [r, col, dep, flag] of cells) { dep.forEach((v, i) => { t[i * JP + r * JG.tile + col] = v; }); t[7 * JP + r * JG.tile + col] = flag; }
  return gzipSync(t);
};
const withJrc = (tiles) => ({ ...env, FLOOD_JRC: { async get(key) { const v = tiles.get(key); return v ? { arrayBuffer: async () => v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) } : null; } } });
// One cell of bytes `d` at (row, column) of the 90 m grid from the asset's cell; every other cell reads dry.
const cellAt = (lat, lon, d, dc = 0) => {
  const { r, c } = Reader.jrcCell(lat, lon), cc = c + dc;
  return new Map([[keyOf(Math.floor(r / JG.tile), Math.floor(cc / JG.tile)), tileOf([[r % JG.tile, cc % JG.tile, d, 0]])]]);
};

// ---------------------------------------------------------------- 1. the measure
eq(JRC_JUMP_DM, 60, "c219: the threshold is 60 decimetres");
eq(CASES.map(([d]) => depthJump(d)), CASES.map(([, want]) => want), "c219: the seven cases of the spec's table");
eq([depthJump(CAUGHT), depthJump([7, 7, 7, 7, 88, 88, 88])], [true, true], "c219: 7 and 88 dm (Kinshasa) is caught whatever lies between");
{
  const [lat, lon] = [-4.32, 15.31], jc = Reader.jrcCell(lat, lon);
  eq([jc.r, jc.c, Math.floor(jc.r / JG.tile), Math.floor(jc.c / JG.tile), jc.r % JG.tile, jc.c % JG.tile], [113184, 234372, 471, 976, 144, 132], "c219: the Kinshasa point's 90 m cell is (144, 132) of tile 471-976");
  const win = await new Reader(withJrc(new Map([[keyOf(471, 976), tileOf([[144, 132, CAUGHT, 0]])]]))).jrcCells(lat, lon, 11);
  eq(jrcPick(win, 0), { reason: "depth_jump" }, "c219: the Kinshasa cell, read from a made-up tile, keeps the 1 km map");
}

// ---------------------------------------------------------------- 2. the asset's own cell
for (const [i, [d, caught]] of CASES.entries()) {
  for (const hist of [0, 1.8]) {
    const pick = jrcPick(mk((dr, dc) => (isOwn(dr, dc) ? [d, 0] : [Z, 0])), hist);
    eq([pick.reason ?? null, pick.J ?? null], caught ? ["depth_jump", null] : [null, d.map((b) => b / 10)], `c219: own cell, case ${i + 1}, Aqueduct ${hist} m`);
  }
  eq(jrcPick(mk((dr, dc) => (isOwn(dr, dc) ? [d, 1] : [Z, 0])), 0).reason, "spurious", `c219: own cell with flag 1, case ${i + 1}: the reason stays spurious`);
}

// ---------------------------------------------------------------- 3. an asset on water
{
  const WET = [0, 0, 3, 3, 5, 5, 5];
  const onWater = (fn) => jrcPick(mk((dr, dc) => (isOwn(dr, dc) ? [Z, 2] : fn(dr, dc))), 0);
  const a = onWater((dr, dc) => (dr === 0 && dc === 1 ? [CAUGHT, 0] : dr === 1 && dc === 0 ? [WET, 0] : [Z, 0]));
  eq([a.reason ?? null, a.J], [null, WET.map((b) => b / 10)], "c219 (a): a caught neighbour is left out and the wet uncaught one gives the curve");
  eq(onWater((dr, dc) => (dr === 0 && dc === 1 ? [CAUGHT, 0] : [Z, 0])), { reason: "depth_jump" }, "c219 (b): one neighbour caught, the rest dry");
  eq(onWater((dr, dc) => (isNb(dr, dc) ? [CAUGHT, 0] : [Z, 0])), { reason: "depth_jump" }, "c219 (c): every neighbour caught");
  eq(onWater((dr, dc) => (dr === 0 && dc === 1 ? [CAUGHT, 0] : isNb(dr, dc) ? [Z, 2] : [Z, 0])), { reason: "depth_jump" }, "c219 (c): the only unflagged neighbour is caught");
  eq(onWater((dr, dc) => (isNb(dr, dc) ? [CAUGHT, 2] : [Z, 0])), { reason: "water" }, "c219 (d): no unflagged neighbour: water, as before");
  const e = onWater(() => [Z, 0]);
  eq([e.reason ?? null, e.J], [null, [0, 0, 0, 0, 0, 0, 0]], "c219 (e): none caught and all dry: reads dry, as before");
}

// ---------------------------------------------------------------- 4. a caught cell elsewhere in the window
{
  const win = mk((dr, dc) => (dr === 0 && dc === 5 ? [CAUGHT, 0] : [Z, 0])), pick = jrcPick(win, 1.8);
  eq([pick.reason ?? null, pick.J, pick.clear.length], [null, [0, 0, 0, 0, 0, 0, 0], 529], "c219: with Aqueduct wet, a caught cell counts as mapped (not not_mapped) and stays in the window");
  eq(jrcPick(mk(() => [Z, 0]), 1.8).reason, "not_mapped", "c219: the same window without it is not_mapped");
  const row = { name: "Rotterdam port warehouse", latitude: 51.952, longitude: 4.045, type: "Warehouse" };
  const run = await screenPortfolio([row], withJrc(cellAt(row.latitude, row.longitude, CAUGHT, 5)), {}), x = run.assets[0];
  eq([x.ctx.riverMap, x.ctx.riverReason], ["jrc90", null], "c219: the asset's own cell is dry, so the 90 m map is used");
  eq(HORIZONS.map((h) => { const s = x.scores.river_flood[h.id]; return [s.score, s.value, s.text, s.impact.ead, s.impact.ead_unprotected]; }),
    HORIZONS.map(() => [2, 0, JUST_OUTSIDE, 0, 0]), "c219: a dry asset whose only wet cell is caught scores 2, just outside, with no damage, in all 19 views");
}

// ---------------------------------------------------------------- 5. a whole screening, at Jakarta P12's point
const office = { name: "Office on a steep rise", latitude: res.full.assets.find((a) => a.ref === "P12").location.latitude, longitude: res.full.assets.find((a) => a.ref === "P12").location.longitude, type: "Office" };
const plain = await screenPortfolio([office], env, {});
const caught = await screenPortfolio([office], withJrc(cellAt(office.latitude, office.longitude, CAUGHT)), {});
const under = await screenPortfolio([office], withJrc(cellAt(office.latitude, office.longitude, [29, 40, 60, 70, 88, 90, 95])), {});
const views = (run) => HORIZONS.map((h) => run.assets[0].scores.river_flood[h.id]);
{
  eq([caught.assets[0].ctx.riverMap, caught.assets[0].ctx.riverReason], ["aqueduct1km", "depth_jump"], "c219: the office keeps the 1 km map");
  const bare = (s) => [s.score, s.value, s.text, s.impact];
  eq(views(caught).map(bare), views(plain).map(bare), "c219: score, value, text and impact equal the run without the binding in all 19 views");
  eq(views(caught).map((s) => s.notes), views(plain).map((s) => [...(s.notes || []), NOTE]), "c219: one note more in every view, the new sentence");
  const built = buildResult(caught, "2026-12-24").full.assets[0];
  eq([built.region.river_map, built.region.river_map_reason], ["Aqueduct 1 km", "depth_jump"], "c219: the result says which map and why");
  // one decimetre under the threshold, the same 8.8 m at 100 years is read and scored
  const u = under.assets[0];
  eq([u.ctx.riverMap, u.scores.river_flood.today.score, u.scores.river_flood.today.value], ["jrc90", 5, 8.8], "c219: a rise of 5.9 m is not caught: the 90 m depth sets the score");
}

// ---------------------------------------------------------------- 6. no binding: nothing changes
{
  const shaRound = (x) => createHash("sha256").update(JSON.stringify(x, (k, v) => (typeof v === "number" ? +v.toPrecision(12) : v))).digest("hex");
  eq(res.full.assets.map((a) => a.region.river_map_reason), Array(12).fill("no_tiles"), "c219: the 12 sample assets give no_tiles without the binding");
  // recorded on main at 4848bae8, before this item changed any code. c039 added a note to the views below Today: it is taken
  // out before hashing (and the notes key with it where nothing is left), so the hash still holds every other figure and word.
  const unnoted = (s) => {
    if (!s?.notes?.includes(BELOW_TODAY_NOTE)) return s;
    const { notes, ...rest } = s, left = notes.filter((n) => n !== BELOW_TODAY_NOTE);
    return left.length ? { ...s, notes: left } : rest;
  };
  eq(shaRound(res.full.assets.map((a) => [a.ref, HORIZONS.map((h) => unnoted(a.scores?.river_flood?.[h.id] ?? null))])), "f280490faceea05db590fa5f79e6b8842149a986a3e90db4fdef6bc4a8a8c2d5",
    "c219: river flood of the 12 sample assets in 19 views is as on main without the binding");
}

// ---------------------------------------------------------------- 7. the words
{
  const said = views(caught)[0].notes.at(-1), depthless = said.replaceAll("90 m map", "map");
  ok(said.includes("may be real") && said.includes("check the national or local flood map"), "c219: the sentence says the reading may be real and to check the national or local map");
  ok(!/\d\s*(m|metres?)\b/.test(depthless), "c219: the sentence prints no depth");
  ok(!said.includes(String.fromCharCode(0x2014)) && !/wrong|artefact|error/i.test(said), "c219: no em dash, and not called wrong, an artefact or an error");
}

// ---------------------------------------------------------------- 9. the river flood PDF of a caught asset
// With its two maps drawn: they are the 1 km ones, and each prints the reason sentence, the longest of the reasons (c053).
{
  const full = buildResult(caught, "2026-12-24").full, stats = {};
  const maps = await hazardPdfMaps(new Reader(withJrc(cellAt(office.latitude, office.longitude, CAUGHT))), full.assets[0], "river_flood");
  eq(maps.map((m) => [m?.meta.river_map, m?.meta.res > 0.001, m?.note.filter((t) => t === `${NOTE}.`).length]), Array(2).fill(["Aqueduct 1 km", true, 1]),
    "c219: both maps of a caught asset are the 1 km ones and print the reason sentence once");
  await buildHazardPdf({ result: full, asset: full.assets[0], hazard: "river_flood", maps, reportId: "TESTTESTTESTTEST", info: REPORT, footerUrl: "https://example", stats });
  ok(HAZARD_PDF_PAGES.includes(stats.pages), `c219: the river flood PDF of a caught asset keeps its page limit (${stats.pages} pages)`);
  eq(stats.dropped, [0, 0], "c219: the river flood PDF of a caught asset drops no line");
}
