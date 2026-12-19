// c099: the Natural Earth 1:10m coast and border tiles under public/basemap/ne10m/, and the static maps that read them. Spec:
// Climate/specs/c099 (Test plan, T1 to T5). Its own file (c096), with its own imports. Pixels are compared as decoded pixels, never
// as file bytes (PNG and gzip bytes differ between zlib builds); the tiles are checked through their decoded bytes.
import { readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { gunzipSync, inflateSync } from "node:zlib";
import { ok, eq, sample } from "./check.mjs";
import BASEMAP from "../../src/basemap.generated.js";
import worker from "../../src/index.js";
import { Reader } from "../../src/grids.js";
import { mapWindow, mapFrame, basemapFor, hazardMap, pngLayout, mapPng } from "../../src/maprender.js";
import { fakeEnv } from "../env.mjs";

// The fleet's test runner shows only the end of a test's output, so what the build notes need is printed at exit.
const notes = [];
process.on("exit", () => { if (notes.length) console.log("c099 for the build notes:\n  " + notes.join("\n  ")); });

const { A } = await sample();
const at = (ref) => ({ lat: A[ref].location.latitude, lon: A[ref].location.longitude, name: A[ref].name });
const AM = { lat: -17.004, lon: 179.99, name: "Antimeridian test" };
const COAST = "#3C4650";

// ---------------------------------------------------------------- T1. The tile set
const DIR = new URL("../../public/basemap/ne10m/", import.meta.url);
let files = [];
try { files = readdirSync(DIR).filter((f) => f.endsWith(".bin")); } catch { /* no folder: the checks below fail */ }
const byRowColumn = (a, b) => { const [ra, ca] = a.split("-").map(Number), [rb, cb] = b.split("-").map(Number); return ra - rb || ca - cb; };
{
  const ids = files.map((f) => f.slice(0, -4)).sort(byRowColumn);
  ok(ids.length > 0 && ids.length <= 648, `T1: the folder holds 1 to 648 tiles (${ids.length})`);
  eq([...BASEMAP.tiles], ids, "T1: the manifest's tiles are the .bin files in public/basemap/ne10m/, one for one");
  eq([...BASEMAP.tiles], [...BASEMAP.tiles].sort(byRowColumn), "T1: the tiles are listed by row, then column, as numbers");
  ok(BASEMAP.tiles.every((t) => /^(\d|1[0-7])-(\d|[12]\d|3[0-5])$/.test(t)) && new Set(BASEMAP.tiles).size === BASEMAP.tiles.length, "T1: every id is <row 0 to 17>-<column 0 to 35>, once");
  eq([BASEMAP.version, BASEMAP.tile, BASEMAP.quantum], ["5.1.2", 10, 2000], "T1: version 5.1.2, ten-degree tiles, 2000 steps a degree");
  ok(/^[0-9a-f]{64}$/.test(BASEMAP.sha256?.coast) && /^[0-9a-f]{64}$/.test(BASEMAP.sha256?.border), "T1: both source SHA-256s are 64 hex characters");
  // The two files the session put on Pablo on 18 December 2026 (Climate/builds/c099-.../SESSION-DATA.md): a build from any other copy fails here.
  eq(BASEMAP.sha256, { coast: "6f75ae0e0de157b14946e2255eb1f5486d9a13819032e26d4610852d296788f6", border: "74d9c16229c095fde65943a9919e337682f044bcebccb120764f38edf3b70f4a" }, "T1: the source SHA-256s are those of the session's two files");

  const hash = createHash("sha256");
  let total = 0, records = 0, bad = [];
  const kinds = { 1: 0, 2: 0 };
  for (const id of BASEMAP.tiles) {
    let raw;
    try { raw = gunzipSync(readFileSync(new URL(`${id}.bin`, DIR))); } catch (e) { bad.push(`${id}: ${e.message}`); continue; }
    hash.update(raw); total += raw.length;
    if (raw.length % 2) { bad.push(`${id}: odd length ${raw.length}`); continue; }
    const a = new Int16Array(new Uint8Array(raw).buffer);                   // a copy, so the view is aligned
    let n = 0;
    for (let i = 0; i < a.length;) {
      const kind = a[i], m = a[i + 1];
      if ((kind !== 1 && kind !== 2) || !(m >= 2 && m <= 32767) || i + 2 + 2 * m > a.length) { bad.push(`${id}: bad record at ${i} (kind ${kind}, m ${m})`); break; }
      for (let q = 0; q < 2 * m; q++) { const v = a[i + 2 + q]; if (v < -2000 || v > 22000) { bad.push(`${id}: coordinate ${v} at ${i + 2 + q}`); break; } }
      kinds[kind]++; n++; i += 2 + 2 * m;
    }
    if (n === 0) bad.push(`${id}: no record`);
    records += n;
  }
  eq(bad.slice(0, 5), [], "T1: every tile gunzips, has an even length, and its records parse exactly to its end (kind 1 or 2, 2 to 32,767 vertices, x and y from -2,000 to 22,000)");
  eq([total, hash.digest("hex")], [BASEMAP.bytes, BASEMAP.content_sha256], "T1: the decoded bytes of all tiles, in manifest order, are the manifest's bytes and give its content_sha256");
  ok(BASEMAP.bytes > 0 && BASEMAP.bytes <= 8300000, `T1: the decoded bytes are at most 8,300,000 (${BASEMAP.bytes})`);
  notes.push(`T1: ${BASEMAP.tiles.length} tiles, ${records} records (${kinds[1]} coast, ${kinds[2]} border), ${BASEMAP.bytes} decoded bytes`);
}

// ---------------------------------------------------------------- T2. Reading real tiles
const KM_PER_DEG = (6371 * Math.PI) / 180;                                  // as geocode.js and maprender.js use it
const polys = (draw, stroke) => draw.items.filter((i) => i.t === "poly" && i.stroke === stroke);
let p02;
{
  const reader = new Reader(fakeEnv());
  p02 = await hazardMap(reader, { ...at("P02"), hazard: "coastal_flood", view: "ssp585_2050" });
  const coast = polys(p02, COAST);
  ok(BASEMAP.tiles.includes("3-18"), "T2: tile 3-18 (P02 Rotterdam) is listed");
  ok(coast.length >= 1 && coast.every((i) => i.sw === 0.8), `T2: P02's coastal flood map has coast lines, stroke ${COAST}, width 0.8 (${coast.length})`);
  eq(p02.meta.basemap, "ne10m", "T2: P02's map says meta.basemap is ne10m");
  ok(p02.note.at(-2).startsWith("Coast and borders: Natural Earth 1:10m (public domain)"), `T2: P02's note says where the coast is from (${p02.note.at(-2).slice(0, 60)})`);
  // tied to the source: some coast vertex of the tiles P02's box reads lies within 10 km of P02 (the Dutch coast is a few km from the port)
  const win = await mapWindow(reader, { ...at("P02"), hazard: "coastal_flood", views: ["ssp585_2050"] }), lines = await basemapFor(reader, mapFrame(win));
  const cosLat = Math.cos((at("P02").lat * Math.PI) / 180);
  const near = lines.coast.flat().reduce((m, [lo, la]) => Math.min(m, Math.hypot((lo - at("P02").lon) * cosLat, la - at("P02").lat) * KM_PER_DEG), Infinity);
  ok(near <= 10, `T2: a coast vertex lies within 10 km of P02 (nearest ${near.toFixed(2)} km)`);
  notes.push(`T2: P02's nearest coast vertex is ${near.toFixed(2)} km away; P02's box reads ${lines.coast.flat().length} coast and ${lines.border.flat().length} border vertices`);

  const miami = await hazardMap(reader, { ...at("P03"), hazard: "extreme_heat", view: "ssp585_2050" });
  ok(BASEMAP.tiles.includes("6-9") && BASEMAP.tiles.includes("6-10"), "T2: tiles 6-9 and 6-10 (P03 Miami, c003's worked example 2) are listed");
  ok(polys(miami, COAST).length >= 1 && miami.meta.basemap === "ne10m", `T2: P03's extreme heat map has coast lines (${polys(miami, COAST).length})`);

  const fiji = await hazardMap(reader, { ...AM, hazard: "temperature_rise", view: "ssp585_2050" });
  ok(BASEMAP.tiles.includes("10-35"), "T2: tile 10-35 (Fiji, c003's worked example 3) is listed");
  const west = polys(fiji, COAST).filter((i) => i.pts.some(([x]) => x < 240)), east = polys(fiji, COAST).filter((i) => i.pts.some(([x]) => x > 240));
  ok(west.length >= 1, `T2: the map across 180 degrees has a coast line west of the box's middle, Viti Levu and Vanua Levu (${west.length})`);
  notes.push(`T2: the map across 180 degrees: tile 10-0 is ${BASEMAP.tiles.includes("10-0") ? "listed" : "not listed"}, ${west.length} coast lines west of the middle and ${east.length} east of it`);
}
{
  // one basemapFor read per tile: a second map for the same box with the same Reader makes no new request
  const env = fakeEnv(), fetch0 = env.ASSETS.fetch;
  let requests = 0;
  env.ASSETS.fetch = async (req) => { if (new URL(req.url).pathname.includes("basemap")) requests++; return fetch0(req); };
  const reader = new Reader(env), win = await mapWindow(reader, { ...at("P02"), hazard: "coastal_flood", views: ["ssp585_2050"] });
  await basemapFor(reader, mapFrame(win)); const first = requests;
  await basemapFor(reader, mapFrame(win));
  ok(first >= 1 && requests === first, `T2: a second map for the same box makes no new basemap request (${first} then ${requests})`);
}

// ---------------------------------------------------------------- T3. A coast pixel in the PNG
const decodePng = (b) => {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), idat = [];
  let p = 8, width = 0, height = 0, plte = new Uint8Array(0);
  while (p < b.length) {
    const len = dv.getUint32(p), type = String.fromCharCode(...b.subarray(p + 4, p + 8)), data = b.subarray(p + 8, p + 8 + len);
    if (type === "IHDR") { width = dv.getUint32(p + 8); height = dv.getUint32(p + 12); }
    if (type === "PLTE") plte = data;
    if (type === "IDAT") idat.push(Buffer.from(data));
    p += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat)), palette = [];
  for (let i = 0; i < plte.length; i += 3) palette.push("#" + [plte[i], plte[i + 1], plte[i + 2]].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase());
  return { width, height, palette, colour: (col, row) => palette[raw[row * (width + 1) + 1 + col]] };
};
const segDist = (x, y, x1, y1, x2, y2) => {
  const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy, t = l2 ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / l2)) : 0;
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
};
// How far a point is from what an item draws (a stroked rect: from its outline; a filled one: from its area; text: from a box round it).
const itemDist = (it, x, y) => {
  if (it.t === "rect") {
    if (it.fill) return Math.hypot(Math.max(it.x - x, 0, x - it.x - it.w), Math.max(it.y - y, 0, y - it.y - it.h));
    const { x: x0, y: y0, w, h } = it;
    return Math.min(segDist(x, y, x0, y0, x0 + w, y0), segDist(x, y, x0 + w, y0, x0 + w, y0 + h), segDist(x, y, x0 + w, y0 + h, x0, y0 + h), segDist(x, y, x0, y0 + h, x0, y0));
  }
  if (it.t === "circle") return Math.max(0, Math.hypot(x - it.cx, y - it.cy) - it.r);
  if (it.t === "line") return segDist(x, y, it.x1, it.y1, it.x2, it.y2);
  if (it.t === "poly") return it.pts.slice(1).reduce((m, q, k) => Math.min(m, segDist(x, y, it.pts[k][0], it.pts[k][1], q[0], q[1])), Infinity);
  if (it.t === "text") return Math.hypot(Math.max(it.x - 1 - x, 0, x - it.x - 6 * String(it.text).length - 1), Math.max(it.y - 9 - y, 0, y - it.y - 2));
  return 0;
};
{
  const draw = p02, L = pngLayout(draw, 2), png = decodePng(await mapPng(draw));
  const lastCoast = draw.items.map((i) => i.t === "poly" && i.stroke === COAST).lastIndexOf(true), later = draw.items.slice(lastCoast + 1);
  let pick = null;
  for (const line of polys(draw, COAST)) {
    pick = line.pts.find(([x, y]) => x >= 4 && x <= 476 && y >= 4 && y <= 476 && later.every((it) => itemDist(it, x, y) >= 4));
    if (pick) break;
  }
  ok(pick !== null, "T3: P02's map has a coast vertex at least 4 points from the box edges and from everything drawn after the coast");
  if (pick) {
    const col = Math.floor(2 * pick[0]), row = L.boxTop + Math.floor(2 * pick[1]);
    eq(png.colour(col, row), COAST, `T3: the PNG pixel that holds the coast vertex (${pick[0]}, ${pick[1]}) is ${COAST}`);
  }
  ok(png.palette.includes(COAST) && png.width === L.width && png.height === L.height, `T3: the PNG's palette includes ${COAST}, and it is as large as pngLayout says`);
}

// ---------------------------------------------------------------- T4. robots.txt
{
  const text = await (await worker.fetch(new Request("https://x/robots.txt"), fakeEnv())).text();
  ok(text.includes("Disallow: /basemap/") && text.includes("Disallow: /grids/"), `T4: robots.txt keeps /grids/ and adds /basemap/ (${JSON.stringify(text)})`);
}

// ---------------------------------------------------------------- T5. What reading the coast costs, for the build notes
{
  // The eight maps of c003's test 10, with the vertices a map reads: every line of each tile it touches (its times and sizes are in c003's lines).
  const reader = new Reader(fakeEnv());
  const list = [["P02", "coastal_flood", "ssp585_2050"], ["P02", "sea_level_rise", "ssp585_2100"], ["P03", "tropical_cyclone", "today"], ["P05", "extreme_heat", "ssp585_2050"],
    ["P06", "precipitation_change", "ssp585_2100"], ["P07", "river_flood", "today"], ["P11", "wildfire", "ssp585_2050"], ["AM", "temperature_rise", "ssp585_2050"]];
  for (const [ref, hazard, view] of list) {
    const who = ref === "AM" ? AM : at(ref), win = await mapWindow(reader, { ...who, hazard, views: [view] }), lines = await basemapFor(reader, mapFrame(win));
    const draw = await hazardMap(reader, { ...who, hazard, view });
    notes.push(`T5: ${ref} ${hazard} ${view}: vertices read ${lines.coast.flat().length + lines.border.flat().length} (${lines.coast.flat().length} coast, ${lines.border.flat().length} border), lines drawn ${polys(draw, COAST).length} coast and ${draw.items.filter((i) => i.t === "poly").length - polys(draw, COAST).length} border`);
    ok(draw.meta.basemap === "ne10m", `T5: the ${ref} ${hazard} map draws with the coast and borders`);
  }
}
