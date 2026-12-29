// c283: the coastal reading at a point, made from the squares round it. Spec: Climate/specs/c283 (Test plan, parts 1, 5 and 7).
// While coastReading gives the asset's own square, floodPoint is floodAt at that square. Made-up squares and the 12 sample
// assets only.
import { Reader, GRIDS, floodPlace, floodWindowGeometry } from "../../src/grids.js";
import { floodWindowReply } from "../../src/window.js";
import { ok, eq, sample } from "./check.mjs";

const { env, A } = await sample();
const reader = new Reader(env);
const g = GRIDS.flood, I100 = g.rps.indexOf(100), N = 41, OWN = 20 * N + 20;
const byte = (d) => (d == null ? g.nodata : Math.round(d * g.scale));
const assets = Object.values(A).map((a) => ({ ref: a.ref, lat: a.location.latitude, lon: a.location.longitude }));

// ---------------------------------------------------------------- 1 and 7: the 12 sample assets
{
  const coast = [], river = [], map = [];
  for (const { ref, lat, lon } of assets) {
    const { r, c } = Reader.cell(g, lat, lon), point = await reader.floodPoint(lat, lon);
    if (JSON.stringify(point.c) !== JSON.stringify(await reader.floodAt("c", r, c))) coast.push(ref);
    if (JSON.stringify(point.r) !== JSON.stringify(await reader.floodAt("r", r, c))) river.push(ref);
    const win = await floodWindowReply(reader, lat, lon);
    win.layers.forEach((name, li) => { if (win.coastal[li * N * N + OWN] !== byte(point.c[name][I100])) map.push(`${ref} ${name}`); });
  }
  eq([assets.length, coast], [12, []], "c283 1: the coastal curves floodPoint gives are those of the asset's own square, for the 12 sample assets");
  eq(river, [], "c283 7: the river curves floodPoint gives are those of the asset's own square");
  eq(map, [], "c283 7: the middle coastal byte of floodWindowReply is the depth floodPoint gives, in every layer");
}

// ---------------------------------------------------------------- 7: the map follows floodPoint, not the raw square
{
  // a made-up reader: every square of the window is dry, and the reading at the point is 1.2 m, with no value in one layer
  const size = g.layers.length * N * N, gap = g.layers[1];
  const curves = Object.fromEntries(g.layers.map((name) => [name, Array(g.rps.length).fill(name === gap ? null : 1.2)]));
  const made = {
    env: {},
    async floodWindow(lat, lon, half) { return { ...floodWindowGeometry(lat, lon, half), layers: g.layers.slice(), river: new Uint8Array(size), coastal: new Uint8Array(size) }; },
    async floodPoint() { return { r: curves, c: curves }; },
  };
  const win = await floodWindowReply(made, 10.0042, 20.0042);
  eq(g.layers.map((_, li) => win.coastal[li * N * N + OWN]), g.layers.map((name) => (name === gap ? 255 : 12)), "c283 7: the middle coastal byte is the depth floodPoint gives, 255 for no value");
  eq([win.coastal.filter((v, k) => v !== 0 && k % (N * N) !== OWN).length, win.river.filter((v) => v !== 0).length], [0, 0], "c283 7: no other coastal byte and no river byte changes");
}

// ---------------------------------------------------------------- 5: which squares floodPoint reads, and the point's place
// A made-up point a quarter of a square below its square's north edge and three quarters east of its west edge.
const pointIn = (r, c) => [g.lat0 - (r + 0.25) * g.res, g.lon0 + (c + 0.75) * g.res];
const asked = async (lat, lon) => {
  const r = new Reader(env), got = { r: [], c: [] };
  r.floodAt = async (fam, row, col) => { got[fam].push([row, col]); return `${fam} ${row} ${col}`; };   // no tile is read
  return { got, reading: await r.floodPoint(lat, lon) };
};
const block = (rows, cols) => rows.flatMap((row) => cols.map((col) => [row, col]));
{
  const mid = await asked(...pointIn(1000, 2000));
  eq(mid.got, { r: [[1000, 2000]], c: block([999, 1000, 1001], [1999, 2000, 2001]) }, "c283 5: the nine coastal squares, row by row from the north-west, and the river's own square");
  eq(mid.reading, { r: "r 1000 2000", c: "c 1000 2000" }, "c283 5: the reading is the own square's");
  const east = await asked(...pointIn(1000, g.cols - 1));
  eq([east.got.c, east.reading.c], [block([999, 1000, 1001], [g.cols - 2, g.cols - 1, 0]), `c 1000 ${g.cols - 1}`], "c283 5: across 180 degrees the columns wrap");
  const west = await asked(...pointIn(1000, 0));
  eq(west.got.c, block([999, 1000, 1001], [g.cols - 1, 0, 1]), "c283 5: and wrap the other way");
  const top = await asked(...pointIn(0, 2000));
  eq([top.got.c, top.reading.c], [block([0, 1], [1999, 2000, 2001]), "c 0 2000"], "c283 5: in the top row no row past the pole is asked for, and the own square is still the own");
  const bottom = await asked(...pointIn(g.rows - 1, 2000));
  eq([bottom.got.c, bottom.reading.c], [block([g.rows - 2, g.rows - 1], [1999, 2000, 2001]), `c ${g.rows - 1} 2000`], "c283 5: nor in the bottom row");
  for (const [r, c] of [[1000, 2000], [0, 0], [g.rows - 1, g.cols - 1]]) {
    const p = floodPlace(...pointIn(r, c));
    ok(p.r === r && p.c === c && Math.abs(p.fy - 0.25) < 1e-6 && Math.abs(p.fx - 0.75) < 1e-6, `c283 5: floodPlace in square (${r}, ${c}): got (${p.r}, ${p.c}) at ${p.fy}, ${p.fx}`);
  }
}
