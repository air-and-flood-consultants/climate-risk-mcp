// c053: the card's and the PDFs' river flood squares at 90 m, from the map the river score reads. The 90 m tiles here are
// made up and served by a stand-in FLOOD_JRC (as c011's tests in test/unit.mjs do): nothing needs the real ones.
// Numbered as in the spec's test plan.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gzipSync, inflateRawSync } from "node:zlib";
import { Reader, GRIDS } from "../../src/grids.js";
import { floodWindowReply } from "../../src/window.js";
import { handleApi } from "../../src/api.js";
import { mapWindow, mapFrame, basemapFor, hazardMapDraw } from "../../src/maprender.js";
import { hazardPdfMaps, buildHazardPdf } from "../../src/report.js";
import { screenPortfolio, buildResult } from "../../src/screen.js";
import { buildZip } from "../../src/zipexport.js";
import { csvClosing } from "../../src/exports.js";
import { depthByte, RIVER_MAP } from "../../src/river.js";
import { floodSquare, floodSquares, floodFill, floodGrey, riverFill, river90Label, swipeFill, SPURIOUS_GREY } from "../../src/charts.js";
import { FLOOD_RPS, jrcRiverDepths } from "../../src/impacts.js";
import { BANDS, HORIZONS, REPORT, LINKS } from "../../src/config.js";
import { ok, eq, sample, HAZARD_PDF_PAGES } from "./check.mjs";
import { fakeEnv } from "../env.mjs";

const { env, rows, A } = await sample();
const N = 41, HALF = 20, I100 = FLOOD_RPS.indexOf(100), JG = GRIDS["flood-jrc"], T = JG.tile, PER = T * T;
const at = (ref) => [A[ref].location.latitude, A[ref].location.longitude];
const bytesOf = (b64) => new Uint8Array(Buffer.from(b64, "base64"));
const centre = (w, view) => w.river[w.layers.indexOf(w.views[view].layer) * N * N + HALF * N + HALF];
const bandOfByte = (b) => (b >= 15 && b <= 254 ? 5 : b >= 5 && b <= 254 ? 4 : b >= 1 && b <= 254 ? 3 : 0);
const sha = (x) => createHash("sha256").update(JSON.stringify(x, (k, v) => (typeof v === "number" ? +v.toPrecision(12) : v))).digest("hex");
const unzip = (bytes) => {
  const b = Buffer.from(bytes), out = new Map();
  const end = b.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let p = b.readUInt32LE(end + 16);
  for (let i = 0; i < b.readUInt16LE(end + 10); i++) {
    const method = b.readUInt16LE(p + 10), size = b.readUInt32LE(p + 20), nl = b.readUInt16LE(p + 28), xl = b.readUInt16LE(p + 30), cl = b.readUInt16LE(p + 32), loc = b.readUInt32LE(p + 42);
    const name = b.subarray(p + 46, p + 46 + nl).toString("utf8");
    const start = loc + 30 + b.readUInt16LE(loc + 26) + b.readUInt16LE(loc + 28), data = b.subarray(start, start + size);
    out.set(name.slice(name.indexOf("/") + 1), method === 8 ? inflateRawSync(data) : data);
    p += 46 + nl + xl + cl;
  }
  return out;
};

// ---------------------------------------------------------------- 1. no binding: what main draws, unchanged
// Recorded on main (646ea66) before this change, with no FLOOD_JRC binding: for each sample asset the SHA-256 of its river
// draw lists in all 19 views (numbers to 12 significant figures), and of a ZIP README with the credits and the closing
// sentence taken out. The flood replies of P02, P03 and P11 are pinned by BASE_SHA in test/unit.mjs, which stands unedited.
const BASE_DRAW = {
  P01: "4f219c3a4c3a708261d50ae32d4bbf72197dfba0ca59ae88c24741f93f3b7125", P02: "12baefe14fe71cc980f45597edc17aaf1fd8b81f556b16be50269f67c80727b0",
  P03: "3077dde838643c5a2c18e58fc66e151d58f22279c6a71d8b1335da9fe40e9c95", P04: "1d9042159561cf3ad0d63107c18da8eb452bb31454205e490eed7c0c604f96ea",
  P05: "8c98dc3031213a775fd166a6fa59cc00e05d125b770ce145dde488bff0e95908", P06: "ac541bb613a02ef99ca495e7b26601c22361bbd757622ad0fb991e25753cd200",
  P07: "cd98dca7c32965bf466c428449290b9f7004ae8de992bc5b01921fd05dc58e8a", P08: "64da8b31e2b136862ca96e10dad95396c42252e79495a0435f783e1754180b24",
  P09: "a9408523690006185255950b6ec9e4362ffb77c42d73a27dada37a790c9ab49a", P10: "08bc7d494caef60061abdfa2af379af3169f16c7f569d156be24f59ea129f8ea",
  P11: "3a0e31338b2385d822df55b41ebb2835618e44cdaa379fdf49355317d4b4f16b", P12: "29fd1c6fb18542bb839c7069cb94eda8fd7fa2a07ee35f9a1027050b553d963f",
};
const BASE_README = "3b84c2978241111a6abaeb5c585e01f2ef8f2d697451a34e93dbf7bdd1331f5c";
const KEYS = ["r0", "c0", "n", "res", "north", "west", "rp", "scale", "nodata", "layers", "bands_dm", "ring", "slr_bands_dm", "rings", "river", "coastal", "views", "source"];
const riverDraws = async (e, asset, lat, lon) => {
  const reader = new Reader(e), win = await mapWindow(reader, { lat, lon, hazard: "river_flood" });
  const lines = await basemapFor(reader, mapFrame(win));
  return HORIZONS.map((h) => hazardMapDraw(win, lines, { lat, lon, hazard: "river_flood", view: h.id, name: asset.name, riverMap: asset.region?.river_map }));
};
const readmeOf = async (e, result) => {
  const zipped = await buildZip({ result, reader: new Reader(e), image: null, reportId: "test", info: REPORT, links: LINKS });
  const files = unzip(zipped.bytes);
  return { readme: files.get("README.txt").toString("utf8"), index: files.get("maps/index.csv").toString("utf8") };
};
{
  const keys = [], draws = [];
  for (const ref of Object.keys(A)) {
    const [lat, lon] = at(ref);
    keys.push(Object.keys(await floodWindowReply(new Reader(env), lat, lon)).join() === KEYS.join());
    if (sha(await riverDraws(env, A[ref], lat, lon)) !== BASE_DRAW[ref]) draws.push(ref);
  }
  eq([keys.length, keys.every(Boolean)], [12, true], "c053 1: without the binding every sample asset's flood reply has main's 18 keys, in order");
  eq(draws, [], "c053 1: without the binding the river maps of the 12 sample assets in 19 views are main's (assets that differ)");
  const result = buildResult(await screenPortfolio([rows[1]], env, {}), "2026-12-03").full;
  const { readme } = await readmeOf(env, result);
  // c283 added what the own square holds on a coast to the index line (pinned word for word by c132): taken out, so the
  // recorded hash still checks every other byte.
  const before283 = readme.replace(" (on coastal flood and sea level maps, the depth the score read, which can differ from that square's value)", "");
  eq(sha(before283.replace(result.attribution, "[attribution]").replace(csvClosing(result), "[closing]")), BASE_README, "c053 1: without the binding the ZIP's README is main's");
}

// ---------------------------------------------------------------- 3. depthByte (test 2 is c011's and c064's own tests, unedited)
{
  eq([0, 0.03, 0.47, 0.5, 1.066096, 1.47, 30].map(depthByte), [0, 1, 4, 5, 11, 14, 254], "c053 3: depthByte, the spec's table");
  const off = [];
  for (let b = 0; b <= 254; b++) if (depthByte(b / 10) !== b) off.push(b);
  eq(off, [], "c053 3: every tenth of a metre from 0 to 25.4 gives its own byte");
  let seed = 53, wrong = 0;                                                               // mulberry32, the same draws every run
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let k = 0; k < 2000; k++) {
    const d = rnd() * 3, score = d >= 1.5 ? 5 : d >= 0.5 ? 4 : d > 0 ? 3 : 0;
    if (bandOfByte(depthByte(d)) !== score) wrong++;
  }
  eq(wrong, 0, "c053 3: 2,000 random depths from 0 to 3 m fall in the score's band");
}

// ---------------------------------------------------------------- made-up 90 m tiles
// A world of cells: set(r, c, seven depth bytes, flag byte); a cell never set is dry. `store` is the stand-in bucket.
function world() {
  const tiles = new Map(), cells = new Map();
  const set = (r, c, d, f) => {
    const key = `${JG.prefix}${Math.floor(r / T)}-${Math.floor(c / T)}.bin`;
    let a = tiles.get(key);
    if (!a) tiles.set(key, (a = new Uint8Array(PER * JG.layers)));
    const k = (r % T) * T + (c % T);
    d.forEach((b, i) => { a[i * PER + k] = b; });
    a[7 * PER + k] = f;
    cells.set(`${r},${c}`, { d, f });
  };
  const store = (log) => ({ async get(key) { log?.push(key); const a = tiles.get(key); if (!a) return null; const z = gzipSync(a); return { arrayBuffer: async () => z.buffer.slice(z.byteOffset, z.byteOffset + z.byteLength) }; } });
  return { set, store, get: (r, c) => cells.get(`${r},${c}`) || { d: [0, 0, 0, 0, 0, 0, 0], f: 0 } };
}
const Z = [0, 0, 0, 0, 0, 0, 0];
let seed = 2024;
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const curve = (base) => { let v = base; return Z.map(() => (v = Math.min(254, v + Math.floor(rnd() * 3)))); };
// The 41 x 41 cells round a point: dry, wet, permanent water (2), spurious (1) and both (3); then the point's own cell,
// and a neighbour with both flags beside it (dc 2), deep, so that a wrong use of it would show.
function fill(w, lat, lon, own, f = 0) {
  const c0 = Reader.jrcCell(lat, lon);
  for (let dr = -HALF; dr <= HALF; dr++) for (let dc = -HALF; dc <= HALF; dc++) {
    const p = rnd(), flag = p < 0.85 ? 0 : p < 0.91 ? 2 : p < 0.97 ? 1 : 3;
    w.set(c0.r + dr, c0.c + dc, flag === 0 && p < 0.55 ? Z : curve(1 + Math.floor(rnd() * 25)), flag);
  }
  w.set(c0.r, c0.c, own, f);
  w.set(c0.r, c0.c + 2, [40, 40, 40, 40, 40, 40, 40], 3);
}
// What each sample asset's own cell is: shallow, mid, deep, dry, permanent water, both flags (water wins).
const OWN = {
  P01: [[1, 2, 2, 3, 3, 4, 4], 0], P02: [[5, 7, 8, 9, 10, 11, 12], 0], P03: [Z, 0], P04: [[3, 4, 6, 7, 8, 10, 13], 0],
  P05: [[10, 12, 13, 14, 14, 16, 19], 0], P06: [[20, 25, 30, 33, 35, 40, 50], 0], P07: [[90, 90, 90, 90, 90, 90, 90], 2],
  P08: [Z, 0], P09: [[2, 3, 4, 5, 6, 8, 9], 3], P10: [[0, 0, 0, 0, 0, 0, 2], 0], P11: [[4, 4, 5, 5, 5, 6, 6], 0], P12: [[12, 16, 19, 20, 21, 23, 24], 0],
};
const CORNER = [23.8005, 90.3997];                                                       // the corner of four 90 m tiles
const W = world();
for (const [ref, [own, f]] of Object.entries(OWN)) fill(W, ...at(ref), own, f);
{
  const c = Reader.jrcCell(...CORNER);                                                   // not filled over P07's window: they overlap
  const p07 = Reader.jrcCell(...at("P07"));
  for (let dr = -HALF; dr <= HALF; dr++) for (let dc = -HALF; dc <= HALF; dc++) {
    if (Math.abs(c.r + dr - p07.r) <= HALF && Math.abs(c.c + dc - p07.c) <= HALF) continue;
    W.set(c.r + dr, c.c + dc, curve(Math.floor(rnd() * 8)), rnd() < 0.9 ? 0 : 1);
  }
  W.set(c.r, c.c, [3, 5, 6, 7, 8, 9, 11], 0);
}
const bound = { ...env, FLOOD_JRC: W.store() };

// An Aqueduct river tile of our own at Rotterdam P02's 1 km cell (c011's test values, not a real site): 1.8 m at 100 years
// and 2.6 m at 1000 in 1980, 2.0 m at 100 years under RCP8.5 in 2050.
const RT = [51.952, 4.045], fc = Reader.cell(GRIDS.flood, ...RT), fty = Math.floor(fc.r / 240), ftx = Math.floor(fc.c / 240);
const aq = new Uint8Array(GRIDS.flood.layers.length * 6 * 240 * 240);
GRIDS.flood.layers.forEach((name, li) => [3, 6, 9, 12, 18, 26].forEach((b, ri) => { aq[(li * 6 + ri) * 240 * 240 + (fc.r - fty * 240) * 240 + (fc.c - ftx * 240)] = name === "85_2050" ? [4, 8, 11, 14, 20, 26][ri] : b; }));
const aqueduct = (e) => ({ ...e, ASSETS: { fetch: (req) => (new URL(req.url).pathname === `/grids/flood/r/${fty}-${ftx}.bin` ? Promise.resolve(new Response(gzipSync(aq))) : e.ASSETS.fetch(req)) } });
// One asset in a world of its own: the own cell and a few others, set by [dr, dc, bytes, flag].
const small = (cells, lat = RT[0], lon = RT[1]) => {
  const w = world(), c0 = Reader.jrcCell(lat, lon);
  for (const [dr, dc, d, f] of cells) w.set(c0.r + dr, c0.c + dc, d, f);
  return w;
};
const J2 = [2, 4, 7, 8, 9, 11, 14];                                                       // example 2's own cell
const example = small([[0, 0, J2, 0], [0, 5, [0, 0, 0, 0, 4, 5, 6], 0]]);
const exampleEnv = aqueduct({ ...fakeEnv(), FLOOD_JRC: example.store() });
const near = [];                                                                          // the eight cells round the own one
for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (dr || dc) near.push([dr, dc]);
const FALLBACKS = {
  outside: [{ ...fakeEnv(), FLOOD_JRC: world().store() }, 21.3069, -157.8583],                                     // Honolulu
  water: [aqueduct({ ...fakeEnv(), FLOOD_JRC: small([[0, 0, Z, 2], ...near.map(([r, c]) => [r, c, Z, 1])]).store() }), ...RT],
  no_data: [aqueduct({ ...fakeEnv(), FLOOD_JRC: small([[0, 0, Z, 4], ...near.map(([r, c]) => [r, c, Z, 2])]).store() }), ...RT],
  spurious: [aqueduct({ ...fakeEnv(), FLOOD_JRC: small([[0, 0, J2, 1]]).store() }), ...RT],
  not_mapped: [aqueduct({ ...fakeEnv(), FLOOD_JRC: world().store() }), ...RT],
  unavailable: [aqueduct({ ...fakeEnv(), FLOOD_JRC: { async get() { throw new Error("R2 is down"); } } }), ...RT],
};

// ---------------------------------------------------------------- 4. the map equals the score, in every view
const screened = async (e, lat, lon, name = "Asset") => {
  const run = await screenPortfolio([{ name, latitude: lat, longitude: lon, type: "Office" }], e, {});
  return { run, a: run.assets[0], result: () => buildResult(run, "2026-12-03").full };
};
{
  const dry = world();                                                                    // no water at all, where Aqueduct is dry too
  const list = [...Object.keys(A).map((ref) => [ref, bound, W, ...at(ref)]), ["corner", bound, W, ...CORNER], ["example", exampleEnv, example, ...RT],
    ["dry", { ...env, FLOOD_JRC: dry.store() }, dry, ...at("P12")]];
  const bad = [];
  let views = 0, moved = 0, bands = new Set();
  for (const [ref, e, w, lat, lon] of list) {
    const { a } = await screened(e, lat, lon), reply = await floodWindowReply(new Reader(e), lat, lon);
    const win = reply.river90;
    if (a.ctx.riverMap !== "jrc90" || !win) { bad.push([ref, "not on the 90 m map", a.ctx.riverReason]); continue; }
    // the depth the score read, worked from the made-up cells and Aqueduct's curves, not from the window's code
    const c0 = Reader.jrcCell(lat, lon), own = w.get(c0.r, c0.c);
    const beside = near.map(([dr, dc]) => w.get(c0.r + dr, c0.c + dc)).filter((x) => x.f === 0);
    const J = own.f & 6 ? Z.map((_, i) => Math.max(...beside.map((x) => x.d[i])) / 10) : own.d.map((b) => b / 10);
    const f = await new Reader(e).floodPoint(lat, lon);
    for (const h of HORIZONS) {
      views++;
      const layer = win.views[h.id].layer, li = win.layers.indexOf(layer);
      const byte = centre(win, h.id), score = a.scores.river_flood[h.id].score;
      const depth = jrcRiverDepths(J, f.r.hist, f.r[layer]).depths[I100];
      let ring = false;
      for (let i = HALF - 11; i <= HALF + 11; i++) for (let j = HALF - 11; j <= HALF + 11; j++) { const v = win.river[li * N * N + i * N + j]; if (v >= 1 && v <= 254) ring = true; }
      const want = byte > 0 ? bandOfByte(byte) : ring ? 2 : 1;
      bands.add(score);
      if (byte !== depthByte(depth) || score !== want) bad.push([ref, h.id, byte, depthByte(depth), score, want]);
      if (byte > 0 && byte !== centre(win, "today")) moved++;
    }
  }
  eq([list.length, views, bad.slice(0, 5)], [15, 15 * 19, []], "c053 4: at the 12 sample assets, the tile corner, example 2 and a dry site, in 19 views, the centre square is the depth the score read and its band is the score's");
  eq([...bands].sort(), [1, 2, 3, 4, 5], "c053 4: the made-up cells reach every band");
  ok(moved > 0, `c053 4: some wet centre squares differ between today and a future view (${moved})`);  // one asset for each fallback reason: no 90 m squares, and the same reason as the score's
  const got = [];
  for (const [reason, [e, lat, lon]] of Object.entries(FALLBACKS)) {
    const { a } = await screened(e, lat, lon), reply = await floodWindowReply(new Reader(e), lat, lon);
    got.push([reason, a.ctx.riverReason, reply.river_map, reply.river_map_reason, "river90" in reply, reply.river_note?.startsWith("River flood: the 1 km Aqueduct map is used here ("),
      (a.scores.river_flood.today.notes || []).includes(reply.river_note)]);
  }
  eq(got, Object.keys(FALLBACKS).map((r) => [r, r, RIVER_MAP.aqueduct1km, r, false, true, true]),
    "c053 4: each fallback reason: no river90, the reply's reason is the score's, and its sentence is the score's note");
  // one failed read of a tile beyond the score's 23 x 23: the window says unavailable, whatever the score read
  const [lat, lon] = at("P07"), far = { ...env, FLOOD_JRC: { get: (key) => (key.endsWith("331-1351.bin") ? Promise.reject(new Error("R2")) : W.store().get(key)) } };
  eq((await floodWindowReply(new Reader(far), lat, lon)).river_map_reason, "unavailable", "c053 4: a failed read gives the 1 km window, reason unavailable");
}

// ---------------------------------------------------------------- 5. the worked examples
{
  const jakarta = (await floodWindowReply(new Reader(bound), ...at("P12"))).river90;
  eq([jakarta.r0, jakarta.c0, jakarta.n, jakarta.north.toFixed(6), jakarta.west.toFixed(6), centre(jakarta, "today")], [115306, 344236, 41, "-6.087934", "106.862918", 21],
    "c053 5: Jakarta P12's window: first row and column, north-west corner, and 2.1 m today");
  const w = (await floodWindowReply(new Reader(exampleEnv), ...RT)).river90, k = HALF * N + HALF + 5;
  eq([centre(w, "today"), centre(w, "ssp585_2050"), w.river[w.layers.indexOf("85_2050") * N * N + k]], [9, 11, 4],
    "c053 5: example 2 through the flood window: the asset's square 0.9 m today and 1.066 m in 2050 (bytes 9 and 11), its neighbour 0.483 m held to byte 4");
  eq([w.n, w.res, w.rings, w.layers.length, w.bands_dm, w.mask[HALF * N + HALF]], [41, JG.res, { near: 11 }, 7, [1, 5, 15], 0], "c053 5: the 90 m window's shape");
}

// ---------------------------------------------------------------- 6. tile reads
{
  const count = async (lat, lon) => { const log = []; await floodWindowReply(new Reader({ ...env, FLOOD_JRC: W.store(log) }), lat, lon); return [log.length, new Set(log).size]; };
  eq([await count(...at("P12")), await count(...at("P07")), await count(...CORNER)], [[1, 1], [2, 2], [4, 4]], "c053 6: one window reads 1 tile at Jakarta, 2 at Dhaka and 4 at a tile corner, each once");
  const log = [], e = { ...env, FLOOD_JRC: W.store(log) }, [lat, lon] = at("P12");
  for (const hazard of ["coastal_flood", "sea_level_rise"]) await mapWindow(new Reader(e), { lat, lon, hazard });
  eq(log, [], "c053 6: the coastal and sea level maps read no 90 m tile");
}

// ---------------------------------------------------------------- 7 and 8. the route: the coast is untouched, and the reply's size
{
  const post = async (e, lat, lon) => handleApi("/api/flood-window", new Request("https://x/api/flood-window", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lat, lon }) }), e, "https://x");
  const differs = [];
  for (const ref of Object.keys(A)) {
    const a = await (await post(env, ...at(ref))).json(), b = await (await post(bound, ...at(ref))).json();
    for (const k of KEYS) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) differs.push([ref, k]);
    if (Object.keys(b).join() !== [...KEYS, "river_map", "river90"].join()) differs.push([ref, Object.keys(b).slice(18)]);
  }
  eq(differs, [], "c053 7: with the binding the 18 keys (coastal, slr_bands_dm and the 1 km river among them) are those without it, and river_map and river90 follow");
  const res = await post(bound, ...at("P12")), text = await res.text(), j = JSON.parse(text);
  eq([res.status, res.headers.get("Cache-Control"), text.length < 64_000, bytesOf(j.river90.river).length, bytesOf(j.river90.mask).length], [200, "no-store", true, 11767, 1681],
    `c053 8: the route with the binding (${text.length} characters)`);  const down = await post(FALLBACKS.unavailable[0], ...RT), d = await down.json();
  eq([down.status, d.river_map_reason, "river90" in d, bytesOf(d.river).length], [200, "unavailable", false, 11767], "c053 8: a bucket that cannot be read gives the 1 km window, not an error");
}

// ---------------------------------------------------------------- 9. the drawing functions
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
// own cell water and spurious (flag 3), then: spurious (dc 3), water (dc 4), both (dc 5), outside is never set
const marked = small([[0, 0, Z, 3], [0, 1, [3, 4, 5, 6, 7, 8, 9], 0], [0, 3, J2, 1], [0, 4, J2, 2], [0, 5, J2, 3], [0, 6, J2, 5]]);
const markedEnv = aqueduct({ ...fakeEnv(), FLOOD_JRC: marked.store() });
{
  const reply = await floodWindowReply(new Reader(markedEnv), ...RT), w = reply.river90;
  const found = new Map(floodSquares(w, "river").features.map((f) => [`${f.properties.i},${f.properties.j}`, f.properties]));
  const sq = (dc) => found.get(`${HALF},${HALF + dc}`);
  eq([sq(3)?.m, sq(3)?.hist, sq(4), sq(5), sq(6)?.m, sq(1)?.hist], [1, 255, undefined, undefined, 1, 7], "c053 9: a spurious cell is kept, grey; water and water-and-spurious cells are dropped");
  eq([w.mask[HALF * N + HALF], sq(0)?.m, sq(0)?.hist, floodGrey(w, HALF, HALF)], [3, undefined, 7, false], "c053 9: the asset's own square is never grey: with both flags it holds the neighbours' depth");
  const lone = { ...w, mask: new Uint8Array(N * N).fill(1) };
  eq([floodGrey(lone, HALF, HALF), floodGrey(lone, 0, 0)], [false, true], "c053 9: the centre is not grey whatever its flags");
  const colours = [BANDS[3].colour, BANDS[4].colour, BANDS[5].colour];
  const fillA = riverFill(floodFill("hist", colours, w.bands_dm)), fillB = riverFill(floodFill("85_2050", colours, w.bands_dm));
  const both = swipeFill(fillA, fillB, HALF, N);
  eq([evalExpr(fillA, sq(3)), evalExpr(fillA, sq(0)), evalExpr(both, sq(3)), evalExpr(both, { ...sq(0), j: 0 }), evalExpr(both, sq(1))],
    [SPURIOUS_GREY, BANDS[4].colour, SPURIOUS_GREY, BANDS[4].colour, BANDS[Number(bandOfByte(sq(1)["85_2050"]))].colour],
    "c053 9: riverFill, alone and in the swipe, is grey for m: 1 and the band colour otherwise");
  const off = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const [west, south, east, north] = floodSquare(w, i, j), c = Reader.jrcCell((south + north) / 2, (west + east) / 2);
    if (c.r !== w.r0 + i || c.c !== w.c0 + j) off.push([i, j]);
  }
  eq(off.slice(0, 5), [], "c053 9: each of the 1,681 squares reads back as its own cell");
}

// ---------------------------------------------------------------- 10. older cards and replies, and the card's words
const html = readFileSync(new URL("../../src/app.html", import.meta.url), "utf8");
const fnSrc = (name) => (html.match(new RegExp(`^  function ${name}\\(.*\\}\\s*(//.*)?$`, "m")) || html.match(new RegExp(`^  function ${name}\\([^]*?^  \\}$`, "m")) || [""])[0];
{
  const names = ["curReply", "decodeFlood", "riverNotes", "squareTip"];
  eq(names.filter((n) => !fnSrc(n)), [], "c053 10: the card's functions the test runs");
  const post = async (e, lat, lon) => (await handleApi("/api/flood-window", new Request("https://x/api/flood-window", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lat, lon }) }), e, "https://x")).json();
  const decodeFlood = new Function(`${fnSrc("decodeFlood")}\nreturn decodeFlood;`)();
  // decodeFlood as main has it (646ea66): a card loaded before the change takes the new reply and draws its 1 km squares
  const oldDecode = new Function(`function decodeFlood(res) {
    function bytes(b64) { var s = atob(b64), out = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; }
    res.river = bytes(res.river); res.coastal = bytes(res.coastal);
    var want = res.layers.length * res.n * res.n;
    if (res.river.length !== want || res.coastal.length !== want) throw new Error("flood window size");
    return res;
  }\nreturn decodeFlood;`)();
  const plain = decodeFlood(await post(env, ...at("P12"))), fine = decodeFlood(await post(bound, ...at("P12"))), old = oldDecode(await post(bound, ...at("P12")));
  eq([old.river.length, old.res, sha([...old.river]) === sha([...plain.river])], [11767, plain.res, true], "c053 10: today's decodeFlood accepts the new reply and keeps the 1 km river");
  eq([fine.river90.river.length, fine.river90.mask.length, fine.river90.river instanceof Uint8Array], [11767, 1681, true], "c053 10: the new decodeFlood decodes river90");
  let threw = false;
  try { const j = await post(bound, ...at("P12")); j.river90.mask = j.river90.mask.slice(4); decodeFlood(j); } catch { threw = true; }
  ok(threw, "c053 10: a mask of the wrong size is refused");
  const lay = { id: "river_flood", cur: "k", replies: { k: plain }, busy: false };
  const curReply = new Function("lay", `${fnSrc("curReply")}\nreturn curReply;`)(lay);
  const without = curReply() === plain;
  lay.replies.k = fine;
  const got = ["river_flood", "coastal_flood", "sea_level_rise"].map((id) => { lay.id = id; return curReply() === fine.river90 ? "90 m" : curReply() === fine ? "1 km" : "?"; });
  eq([without, got], [true, ["90 m", "1 km", "1 km"]], "c053 10: the river layer draws river90 where the reply has it, else the 1 km window; coastal and sea level always 1 km");
  // the card's own notes: river_note, and the line where the score and the squares come from different maps
  const asset = { region: { river_map: "Aqueduct 1 km" } };
  const riverNotes = new Function("lay", "layAsset", "layKey", `${fnSrc("riverNotes")}\nreturn riverNotes;`)(lay, () => asset, () => "k");
  lay.id = "river_flood";
  const notes = (reply, map) => { lay.replies.k = reply; asset.region = map === undefined ? undefined : { river_map: map }; return riverNotes(); };
  const differ = (score, squares) => `This asset’s score reads the ${score} map; these squares are the ${squares} map, so they can differ`;
  const fallback = decodeFlood(await post(FALLBACKS.unavailable[0], ...RT));
  eq([notes(plain, "Aqueduct 1 km"), notes(plain, undefined), notes(plain, "JRC 90 m"), notes(fine, "JRC 90 m"), notes(fine, "Aqueduct 1 km"), notes(fine, undefined)],
    [[], [], [differ("90 m", "1 km")], [], [differ("1 km", "90 m")], [differ("1 km", "90 m")]],
    "c053 10: the mismatch line appears only when score and squares differ; a score with no river_map read the 1 km map");
  eq([notes(fallback, "Aqueduct 1 km"), notes(fallback, "JRC 90 m")],
    [["River flood: the 1 km Aqueduct map is used here (the 90 m tiles could not be read)"], ["River flood: the 1 km Aqueduct map is used here (the 90 m tiles could not be read)", differ("90 m", "1 km")]],
    "c053 10: a fallback window says why, and says so again where the score read the 90 m map");
  lay.id = "coastal_flood";
  eq(notes(fallback, "JRC 90 m"), [], "c053 10: no river note on the coastal layer");
  // the popup: the grey square's words, and the map's label
  const squareTip = new Function("layKind", "viewLayer", "floodSquareTip", `${fnSrc("squareTip")}\nreturn squareTip;`)(() => "flood", () => "hist", (r, v) => `byte ${v}`);
  eq([squareTip(null, { m: 1, hist: 255 }, "today"), squareTip(null, { hist: 9 }, "today")], ["JRC marks the depths here as possibly spurious, so they are not used.", "byte 9"], "c053 10: the grey square's popup");
  const ex = (await floodWindowReply(new Reader(exampleEnv), ...RT)).river90, flat = (await floodWindowReply(new Reader(bound), ...at("P12"))).river90;
  eq([river90Label(ex, "today", "today"), river90Label(ex, "ssp585_2050", "2050"), river90Label(ex, "ssp585_2100", "2100"), river90Label(ex, "rcp45_2030", "2030"), river90Label(flat, "ssp585_2050", "2050"), river90Label(flat, "today", "today")],
    ["90 m map", "90 m map with Aqueduct's RCP8.5 change", "90 m map with Aqueduct's RCP8.5 change for 2080", "90 m map with Aqueduct's RCP4.5 change", "90 m map, today's depths", "90 m map"],
    "c053 10: the 90 m map's label in each kind of view");
  ok(flat.views.ssp585_2050.notes.includes("River flood: no 1 km change available here; today's 90 m depths are shown for every future") && !flat.views.today.notes.length,
    "c053 10: where Aqueduct maps no flood, the futures' notes say so and today's does not");
  const built = fnSrc("floodDry"), appHtml = (await import("../../src/app.generated.js")).default;
  ok(built.includes("111.1949") && ["function riverFill", "function floodGrey", "function river90Label", "depths JRC marks as possibly spurious: not used", "Not coloured: dry, open sea or permanent water", "Each square is about 90 m.", "maxZoom: k === \"clim\" ? 8 : r.mask ? 15 : 12"].every((s) => appHtml.includes(s)),
    "c053 10: the built card carries the 90 m drawing code and words");
}

// ---------------------------------------------------------------- 11. the still maps, the PDF and the ZIP
const fillAt = (draw, win, i, j) => {
  const f = mapFrame(win), x = f.x0 + ((j + 0.5) * f.wbox) / N, y = ((i + 0.5) * 480) / N;
  const hit = draw.items.filter((it) => it.t === "rect" && it.fill && x >= it.x && x < it.x + it.w && y >= it.y && y < it.y + it.h);
  return hit.length ? hit[hit.length - 1].fill : null;
};
{
  const NO_LINES = { coast: [], border: [], drawn: false };
  const win = await mapWindow(new Reader(markedEnv), { lat: RT[0], lon: RT[1], hazard: "river_flood" });
  const o = { lat: RT[0], lon: RT[1], hazard: "river_flood", view: "today", name: "Marked", riverMap: "JRC 90 m" }, d = hazardMapDraw(win, NO_LINES, o);
  eq([win.n, win.missing, fillAt(d, win, HALF, HALF), fillAt(d, win, HALF, HALF + 3), fillAt(d, win, HALF, HALF + 4), fillAt(d, win, HALF, HALF + 5), fillAt(d, win, 0, 0)],
    [41, [], BANDS[4].colour, SPURIOUS_GREY, "#DCE6EE", "#DCE6EE", "#FFFFFF"], "c053 11: the own square has the score's colour; spurious grey; water, and water-and-spurious, grey-blue; dry white");
  const bar = mapFrame(win).bar;
  eq([bar.km, bar.len.toFixed(2), d.items.some((it) => it.t === "text" && it.text === "0.5 km")], [0.5, "63.17", true], "c053 11: the scale bar is 0.5 km, 63.17 points");
  const labels = d.legend.map((e) => e.label);
  eq(["depths JRC marks as possibly spurious: not used", "Grey-blue: permanent water, or outside the 90 m map", "White: dry, or open sea (the 90 m map does not tell them apart)"].filter((l) => !labels.includes(l)), [], "c053 11: the legend's 90 m rows");
  ok(d.subtitle.endsWith("squares of about 90 m, 41 x 41, about 3.8 km north to south") && d.note[0].startsWith("Each square is about 90 m.") && d.note[1].endsWith("(on permanent water: the deepest of the squares next to it)") && d.note[1].includes("90 m map)"),
    `c053 11: the subtitle, the caption and the own-square line: ${d.note[1]}`);
  eq(d.meta.river_map, "JRC 90 m", "c053 11: meta.river_map");
  // grid rows: a window outside the 90 m grid is grey-blue
  const outside = { ...win, mask: win.mask.slice().fill(4, 0, N), river: win.river.slice() };
  for (let li = 0; li < 7; li++) outside.river.fill(255, li * N * N, li * N * N + N);
  eq(fillAt(hazardMapDraw(outside, NO_LINES, o), outside, 0, 0), "#DCE6EE", "c053 11: a cell outside the 90 m map is grey-blue");
  // the two mismatch sentences, only when score and squares differ
  const km = await mapWindow(new Reader(env), { lat: RT[0], lon: RT[1], hazard: "river_flood" });
  const says = (w, riverMap) => hazardMapDraw(w, NO_LINES, { ...o, riverMap }).note.filter((t) => /can show a different band/.test(t)).map((t) => (/reads the 90 m JRC map/.test(t) ? "score 90 m" : "score 1 km"));
  eq([says(win, "JRC 90 m"), says(win, "Aqueduct 1 km"), says(km, "Aqueduct 1 km"), says(km, "JRC 90 m")], [[], ["score 1 km"], [], ["score 90 m"]], "c053 11: the mismatch sentences");
}
{
  // the river PDF keeps its pages and drops no line, in the longest cases: a 90 m asset on permanent water where there is no
  // 1 km change; one with a change (the longest map label); and the 1 km squares with the longest reasons for them
  const [lat, lon] = RT, water = small([[0, 0, [90, 90, 90, 90, 90, 90, 90], 2], [0, 1, [3, 4, 5, 6, 7, 8, 9], 0], [0, 3, J2, 1]]);
  const flatWater = { ...fakeEnv(), FLOOD_JRC: small([[0, 0, [90, 90, 90, 90, 90, 90, 90], 2], [0, 1, [3, 4, 5, 6, 7, 8, 9], 0]], ...at("P12")).store() };
  const cases = {
    flatWater: [flatWater, flatWater, ...at("P12")],
    changeWater: [aqueduct({ ...fakeEnv(), FLOOD_JRC: water.store() }), null, lat, lon],
    notMapped: [FALLBACKS.not_mapped[0], null, lat, lon],
    failedSecondRead: [exampleEnv, FALLBACKS.unavailable[0], lat, lon],                 // scored at 90 m, the map's read failed
  };
  const got = [];
  for (const [name, [scoreEnv, mapEnv, la, lo]] of Object.entries(cases)) {
    const { result } = await screened(scoreEnv, la, lo, "A warehouse with a long name by the river"), out = result(), asset = out.assets[0];
    const maps = await hazardPdfMaps(new Reader(mapEnv || scoreEnv), asset, "river_flood"), stats = {};
    await buildHazardPdf({ result: out, asset, hazard: "river_flood", maps, reportId: "test", info: REPORT, footerUrl: LINKS.pdfFooter, stats });
    got.push([name, asset.region.river_map, maps[0].meta.n === 41 && maps[0].meta.res < 0.001, HAZARD_PDF_PAGES.includes(stats.pages), stats.dropped]);
  }
  eq(got, [["flatWater", "JRC 90 m", true, true, [0, 0]], ["changeWater", "JRC 90 m", true, true, [0, 0]], ["notMapped", "Aqueduct 1 km", false, true, [0, 0]], ["failedSecondRead", "JRC 90 m", false, true, [0, 0]]],
    "c053 11: the river PDF keeps its pages and drops no line");
  // the ZIP: the README names the 90 m squares only where it holds such a map; the index keeps its columns
  const { result } = await screened(exampleEnv, lat, lon), out = result();
  const fine = await readmeOf(exampleEnv, out), line = "Flood and sea level squares are about 1 km; river flood squares are about 90 m where the score reads the 90 m map; the other hazards' about 28 km.";
  eq([fine.readme.includes(line), fine.index.split("\r\n").filter((r) => /,river_flood,/.test(r)).map((r) => r.includes(",flood,41,0.000833,"))], [true, [true, true]], "c053 11: the ZIP's README sentence and index.csv at 90 m");
}
