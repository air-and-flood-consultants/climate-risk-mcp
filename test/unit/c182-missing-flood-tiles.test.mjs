// c182: a 2 degree square with no flood tile is drawn grey-blue on the flood maps where it is open sea, and as before elsewhere.
// Numbered as in the spec's test plan. Squares are (i, j) of the 41 x 41 window; the asset's is (20, 20). The colours expected on
// real tiles are worked out here from the window's own bytes and the band cuts, not from the drawing code.
import { Reader, GRIDS } from "../../src/grids.js";
import { mapWindow, mapFrame, basemapFor, hazardMapDraw, hazardMap, mapPng } from "../../src/maprender.js";
import { floodWindowReply } from "../../src/window.js";
import { screenPortfolio } from "../../src/screen.js";
import { BANDS, HORIZONS } from "../../src/config.js";
import { ok, eq, sample } from "./check.mjs";

const { env, A } = await sample();
const reader = new Reader(env);
const WHITE = "#FFFFFF", GREY_BLUE = "#DCE6EE", N = 41, OWN = 20;
const FLOODS = ["river_flood", "coastal_flood", "sea_level_rise"];
const at = (ref) => ({ lat: A[ref].location.latitude, lon: A[ref].location.longitude, name: A[ref].name });
const hasFlood = async (fam, ty, tx) => !!(await reader.floodTile(fam, ty, tx));

// the fill of each of the 1,681 squares, read from the draw list at the square's centre (the topmost filled rect)
function squares(draw, win) {
  const f = mapFrame(win), rects = draw.items.filter((i) => i.t === "rect" && i.fill);
  return Array.from({ length: N * N }, (_, k) => {
    const x = f.x0 + ((k % N) + 0.5) * f.wbox / N, y = (Math.floor(k / N) + 0.5) * 480 / N;
    for (let r = rects.length - 1; r >= 0; r--) {
      const it = rects[r];
      if (x >= it.x && x < it.x + it.w && y >= it.y && y < it.y + it.h) return it.fill.toUpperCase();
    }
    return null;
  });
}
const differ = (got, want) => got.map((c, k) => (c === want(Math.floor(k / N), k % N) ? null : [Math.floor(k / N), k % N, c])).filter(Boolean);
// what a square's byte alone says (the flood bands cut at 0.5 and 1.5 m, sea level's at 1 m; bytes are tenths of a metre)
function fromByte(win, hazard, view) {
  const bytes = hazard === "river_flood" ? win.river : win.coastal, base = win.layers.indexOf(win.views[view].layer) * N * N;
  return (i, j) => {
    const v = bytes[base + i * N + j];
    if (v === 0) return WHITE;
    if (v === 255) return GREY_BLUE;
    return BANDS[hazard === "sea_level_rise" ? (v >= 10 ? 5 : 4) : v >= 15 ? 5 : v >= 5 ? 4 : 3].colour.toUpperCase();
  };
}

// ---------------------------------------------------------------- 1. Rotterdam: tile 18-91 has neither map, and is North Sea
{
  const who = at("P02"), view = "ssp585_2050", route = await floodWindowReply(reader, who.lat, who.lon);
  // the 225 squares north of 52 N and west of 4 E are the first 15 rows and 15 columns of the window
  const inTile = (i, j) => i < 15 && j < 15;
  eq([route.r0, route.c0, await hasFlood("r", 18, 91), await hasFlood("c", 18, 91)], [4545, 22065, false, false], "c182 P02: the window starts 15 rows north of 52 N and 15 columns west of 4 E, and tile 18-91 has neither map");
  const win = await mapWindow(reader, { ...who, hazard: "coastal_flood" });
  eq(win.missing.map((s) => [s.ty, s.col, s.river, s.coastal, s.tas !== null, s.country, s.peopled]), [[18, 91, false, false, true, null, 0]], "c182 P02: one square lacks a tile, 18-91: neither map, a climate tile, no country at its middle and no population figure inside");
  for (const hazard of FLOODS) {
    const got = squares(await hazardMap(reader, { ...who, hazard, view }), win), byte = fromByte(route, hazard, view);
    let zero = 0;
    for (let i = 0; i < 15; i++) for (let j = 0; j < 15; j++) if (byte(i, j) === WHITE) zero++;
    eq([zero, differ(got, (i, j) => (inTile(i, j) ? GREY_BLUE : byte(i, j))).slice(0, 5)], [225, []], `c182 P02 ${hazard}: the 225 squares of 18-91 (byte 0, white before) are grey-blue, and the other 1,456 are what their bytes say`);
  }
  // ---------------------------------------------------------------- 8. the route is unchanged
  let wet = 0;
  for (const bytes of [route.river, route.coastal]) for (let li = 0; li < route.layers.length; li++) for (let i = 0; i < 15; i++) for (let j = 0; j < 15; j++) if (bytes[li * N * N + i * N + j] !== 0) wet++;
  eq(["missing" in route, wet], [false, 0], "c182 route: floodWindowReply for P02 has no `missing` field, and its bytes in 18-91 are still 0");
}

// ---------------------------------------------------------------- 2. P05 Phoenix: no coastal tile, a river tile, on land
{
  const who = at("P05"), win = await mapWindow(reader, { ...who, hazard: "coastal_flood" }), lines = await basemapFor(reader, mapFrame(win));
  eq(win.missing.map((s) => [s.ty, s.col, s.river, s.coastal]), [[28, 33, true, false], [28, 34, true, false]], "c182 P05: its squares 28-33 and 28-34 have a river tile and no coastal tile");
  const bad = [];
  for (const h of HORIZONS) {
    const draw = hazardMapDraw(win, lines, { ...who, hazard: "coastal_flood", view: h.id });
    const good = squares(draw, win).every((c) => c === WHITE) && draw.meta.own === 0 && draw.note.includes("No flood depth is read at this asset in this view") && A.P05.scores.coastal_flood[h.id].score === 1;   // c283's words for a dry coast
    if (!good) bad.push(h.id);
  }
  eq([HORIZONS.length, lines.drawn, bad], [19, true, []], "c182 P05 coastal: in all 19 views every square is white, the asset's square is dry, the line says so and the score is 1");
}

// ---------------------------------------------------------------- 3. neither tile, on land: Egypt's Western Desert
{
  const who = { lat: 23, lon: 29, name: "Desert" }, bad = [];
  let signs = null;
  for (const hazard of ["coastal_flood", "river_flood"]) {
    const win = await mapWindow(reader, { ...who, hazard }), lines = await basemapFor(reader, mapFrame(win));
    signs = win.missing;
    for (const h of HORIZONS) if (!squares(hazardMapDraw(win, lines, { ...who, hazard, view: h.id }), win).every((c) => c === WHITE)) bad.push(`${hazard} ${h.id}`);
  }
  eq([signs.map((s) => [s.ty, s.col, s.river, s.coastal]), bad], [[[33, 104, false, false]], []], "c182 desert: square 33-104 has neither tile, and every square of the coastal and river maps is white in every view");
  if (await reader.tile("clim", 6, 20)) {
    const asset = (await screenPortfolio([{ name: who.name, latitude: who.lat, longitude: who.lon }], env, {})).assets[0];
    const scores = ["river_flood", "coastal_flood"].flatMap((id) => HORIZONS.map((h) => asset.scores[id][h.id].score));
    eq([signs[0].country !== null, signs[0].peopled, scores.every((s) => s === 1)], [true, 49, true], "c182 desert: the climate tile gives a country and people in all 49 cells, and both flood scores are 1");
  } else console.log("     c182: not checked, no climate tile 6-20 in this run: the desert's country and scores");
}

// ---------------------------------------------------------------- 4. no missing tile: London
{
  const who = at("P01"), view = "ssp585_2050";
  for (const hazard of ["coastal_flood", "river_flood"]) {
    const win = await mapWindow(reader, { ...who, hazard }), lines = await basemapFor(reader, mapFrame(win)), o = { ...who, hazard, view };
    const draw = hazardMapDraw(win, lines, o), { missing, ...plain } = win;
    const same = Buffer.from(await mapPng(draw)).equals(Buffer.from(await mapPng(hazardMapDraw(plain, lines, o))));
    eq([missing, differ(squares(draw, win), fromByte(win, hazard, view)).slice(0, 5), same], [[], [], true], `c182 P01 ${hazard}: no tile is missing, every square is what its byte says, and the PNG is that of a window with no \`missing\``);
  }
}

// ---------------------------------------------------------------- 5. rule A on real tiles: New Providence, Bahamas
if (await hasFlood("c", 32, 51)) {
  const who = { lat: 25.05, lon: -77.35, name: "New Providence" }, win = await mapWindow(reader, { ...who, hazard: "river_flood" });
  const draw = hazardMapDraw(win, await basemapFor(reader, mapFrame(win)), { ...who, hazard: "river_flood", view: "today" });
  const got = squares(draw, win), sea = (i, j) => win.coastal[i * N + j] === 255;           // layer 0 is "hist", which Today reads
  eq([win.layers[0], win.views.today.layer, win.missing.map((s) => [s.ty, s.col, s.river, s.coastal])], ["hist", "hist", [[32, 51, false, true]]], "c182 New Providence: square 32-51 has a coastal tile and no river tile");
  eq(differ(got, (i, j) => (!(i === OWN && j === OWN) && sea(i, j) ? GREY_BLUE : WHITE)).slice(0, 5), [], "c182 New Providence river: each square but the asset's own is grey-blue exactly where the coastal byte is 255");
  ok(got.includes(GREY_BLUE) && got[OWN * N + OWN] === WHITE && draw.meta.own === 0, "c182 New Providence river: some squares are grey-blue, and the asset's own is white");
  const asset = (await screenPortfolio([{ name: who.name, latitude: who.lat, longitude: who.lon }], env, {})).assets[0];
  eq(asset.scores?.river_flood.today.score, 1, "c182 New Providence: the river flood score is as before");
} else console.log("     c182: not checked, no flood tile c/32-51 in this run: rule A at New Providence");

// ---------------------------------------------------------------- 6. the rules on made-up windows
// Square 40-90 is 8 to 10 N, 0 to 2 E. Its climate cells are rows and columns 0 to 8 of climate tile 8-18; (4, 4) is its middle.
const CL = GRIDS.clim, CELLS = CL.tile * CL.tile;
const climTile = (set) => {
  const a = new Int16Array(CELLS * CL.layers.length).fill(CL.nodata);
  for (const [name, r, c, v] of set) a[CL.layers.findIndex((l) => l.name === name) * CELLS + r * CL.tile + c] = v;
  return a;
};
// a reader with no flood tile anywhere, whose every climate tile is `clim()`; `asked` notes the rows of the tiles asked for
function madeReader(clim, asked = { flood: [], clim: [] }) {
  const r = new Reader(env);
  r.floodTile = async (fam, ty) => { asked.flood.push(ty); return null; };
  r.tile = async (grid, ty) => { asked.clim.push(ty); return clim(); };
  return r;
}
const SEA_CELLS = Array.from({ length: CELLS }, (_, k) => ["tas_hist", Math.floor(k / CL.tile), k % CL.tile, 2600]);   // a temperature at every square's middle
const MADE = { lat: 90 - (40 * 240 + 120.5) / 120, lon: (120.5) / 120, name: "Made up" };
const lineAt = (...pts) => ({ coast: [pts], border: [], drawn: true });
const NONE = { coast: [], border: [], drawn: true };
const drawn = (win, lines, hazard, who = MADE) => squares(hazardMapDraw(win, lines, { ...who, hazard, view: "ssp585_2050" }), win);
const allWhite = (g) => g.every((c) => c === WHITE);
const allSeaButOwn = (g) => g.every((c, k) => c === (k === OWN * N + OWN ? WHITE : GREY_BLUE));
const made = async (cells) => mapWindow(madeReader(() => climTile(cells)), { ...MADE, hazard: "coastal_flood" });
{
  const open = await made(SEA_CELLS);
  eq(open.missing.map((s) => [s.ty, s.col, s.river, s.coastal, s.tas, s.country, s.peopled]), [[40, 90, false, false, 2600, null, 0]], "c182 made up: one square, neither tile, with the signs of open sea");

  // rule B
  eq(FLOODS.map((h) => allSeaButOwn(drawn(open, NONE, h))), [true, true, true], "c182 rule B: open sea is grey-blue on all three flood maps, the asset's own square kept white");
  const inside = lineAt([1, 9], [1.5, 9.5]), touching = lineAt([2, 9], [3, 9]), beside = lineAt([2.01, 9], [3, 9]);
  eq([allWhite(drawn(open, inside, "coastal_flood")), allWhite(drawn(open, { coast: [], border: [], drawn: false }, "coastal_flood"))], [true, true], "c182 rule B, condition 1: a coast line in the square, or a coast that was not read, leaves it white");
  eq([allWhite(drawn(open, touching, "coastal_flood")), allSeaButOwn(drawn(open, beside, "coastal_flood"))], [true, true], "c182 rule B: a coast line that only touches the square's edge enters it; one just outside does not");
  eq(allWhite(drawn(await made([]), NONE, "coastal_flood")), true, "c182 rule B, condition 2: no tas_hist at the middle, white");
  eq(allWhite(drawn(await made([...SEA_CELLS, ["country", 4, 4, 1]]), NONE, "coastal_flood")), true, "c182 rule B, condition 3: a country at the middle, white");
  for (const [r, c, v] of [[1, 1, 0], [7, 7, 5], [1, 7, 1]]) ok(allWhite(drawn(await made([...SEA_CELLS, ["popd", r, c, v]]), NONE, "coastal_flood")), `c182 rule B, condition 4: a population figure of ${v} in cell (${r}, ${c}), wholly inside, leaves it white`);
  const edge = [[0, 0], [0, 4], [4, 0], [4, 8], [8, 4], [8, 8]].map(([r, c]) => ["popd", r, c, 100]);
  eq(allSeaButOwn(drawn(await made([...SEA_CELLS, ...edge]), NONE, "coastal_flood")), true, "c182 rule B: people only in cells that straddle the edge, grey-blue");

  // rule A: the river map, a coastal tile and no river tile
  const lent = (v) => ({ ...open, coastal: new Uint8Array(open.coastal.length).fill(v), missing: [{ ty: 40, col: 90, river: false, coastal: true }] });
  eq(allSeaButOwn(drawn(lent(255), inside, "river_flood")), true, "c182 rule A: a coast in the square and a coastal byte of 255, grey-blue on the river map (the own square white)");
  eq([allWhite(drawn(lent(0), inside, "river_flood")), allWhite(drawn(lent(12), inside, "river_flood"))], [true, true], "c182 rule A: a coastal byte of 0 or a depth, white");
  eq([allWhite(drawn(lent(255), NONE, "river_flood")), allWhite(drawn(lent(255), { coast: [], border: [], drawn: false }, "river_flood"))], [true, true], "c182 rule A: with no coast line in the square, or the coast not read, white");
  const back = { ...open, river: new Uint8Array(open.river.length).fill(255), missing: [{ ty: 40, col: 90, river: true, coastal: false }] };
  eq(["coastal_flood", "sea_level_rise"].map((h) => allWhite(drawn(back, inside, h))), [true, true], "c182: the river map never lends its 255 to the coastal and sea level maps");

  // across 180 degrees: columns 179 and 180, the second read from tile 0 with its coast 360 degrees further on
  const who = { lat: MADE.lat, lon: 179.999, name: "Made up" }, win = await mapWindow(madeReader(() => climTile(SEA_CELLS)), { ...who, hazard: "coastal_flood" });
  const east = (j) => win.c0 + j >= 43200;
  eq(win.missing.map((s) => s.col), [179, 180], "c182 180 degrees: the columns are not wrapped");
  eq(differ(drawn(win, lineAt([181, 9], [181.5, 9.5]), "coastal_flood", who), (i, j) => (east(j) || (i === OWN && j === OWN) ? WHITE : GREY_BLUE)).slice(0, 5), [], "c182 180 degrees: a coast at 181 keeps the squares east of the line white, and those west of it are grey-blue");

  // a climate read that throws
  const broken = await mapWindow(madeReader(() => { throw new Error("no climate"); }), { ...MADE, hazard: "coastal_flood" });
  eq([broken.missing.map((s) => [s.tas, s.country, s.peopled]), allWhite(drawn(broken, NONE, "coastal_flood"))], [[[null, null, 0]], true], "c182: a climate tile that cannot be read leaves the square white, and the map still draws");

  // over a pole
  for (const lat of [89.999, -89.999]) {
    const asked = { flood: [], clim: [] };
    await mapWindow(madeReader(() => climTile(SEA_CELLS), asked), { lat, lon: 10, hazard: "river_flood" });
    ok(asked.flood.length > 0 && asked.flood.every((ty) => ty >= 0 && ty <= 89) && asked.clim.every((ty) => ty >= 0 && ty <= 17), `c182 pole (${lat}): no tile past the pole is asked for`);
  }
}

// ---------------------------------------------------------------- 7. each square is worked out once, not once a drawn square
{
  // a window on the corner of four squares, and a coast far from all of them whose every coordinate counts its reads
  const who = { lat: 10, lon: 0, name: "Corner" }, win = await mapWindow(madeReader(() => climTile(SEA_CELLS)), { ...who, hazard: "coastal_flood" });
  let reads = 0;
  const point = (x, y) => Object.defineProperties([], { 0: { get: () => (reads++, x) }, 1: { get: () => (reads++, y) } });
  const SEGMENTS = 50, lines = { coast: [Array.from({ length: SEGMENTS + 1 }, (_, k) => point(50 + k / 100, 50))], border: [], drawn: true };
  const count = (missing) => { reads = 0; hazardMapDraw({ ...win, missing }, lines, { ...who, hazard: "coastal_flood", view: "ssp585_2050" }); return reads; };
  eq([win.missing.length, count(win.missing) - count([])], [4, 4 * SEGMENTS * 4], "c182: one draw reads each coast segment's four coordinates once for each of the four squares");
}
