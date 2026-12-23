// c033 step 0 (spec, Formula): the area-weighted mean of the nine sea level views over the shipped climate tiles, beside
// AR6's global mean. A measurement, not a test: it makes no checks and changes nothing. To run it again, save it as
// test/unit/zz-c033-step0.test.mjs in the item's worktree, run `climate_repo.py test <id>`, then remove it.
// It reports at exit, so that it is in the last lines the test command keeps.
import { writeSync } from "node:fs";
import { fakeEnv } from "../env.mjs";
import { Reader, GRIDS } from "../../src/grids.js";

const g = GRIDS.clim;
const reader = new Reader(fakeEnv());
const SSPS = ["126", "245", "585"], YEARS = ["2030", "2050", "2100"];
const layer = (name) => { const i = g.layers.findIndex((L) => L.name === name); if (i < 0) throw new Error(`no layer ${name}`); return i; };
const msl = SSPS.map((s) => ["2020", "2050", "2100"].map((y) => { const i = layer(`msl_${s}_${y}`); return { i, scale: g.layers[i].scale }; }));
const country = layer("country");

// AR6 global mean, likely range, metres on 1995-2014 (spec, "The check values"): [scenario][year]
const RANGE = [
  [[0.08, 0.12], [0.16, 0.25], [0.32, 0.62]],
  [[0.08, 0.12], [0.17, 0.26], [0.44, 0.76]],
  [[0.09, 0.12], [0.20, 0.29], [0.63, 1.01]],
];

const newSet = () => ({ n: 0, w: 0, sum: SSPS.map(() => YEARS.map(() => 0)) });
const S = newSet(), S60 = newSet(), ALL = newSet();
const add = (set, w, m) => { set.n++; set.w += w; m.forEach((row, i) => row.forEach((v, j) => { set.sum[i][j] += w * v; })); };

const per = g.tile * g.tile;
const valid = msl.map((row) => row.map(() => 0));          // cells with a value, per layer (2020, 2050, 2100)
const gaps = {};                                           // cells with some of the nine: how many have each count
let tiles = 0, partial = 0, partialSea = 0;
for (let ty = 0; ty * g.tile < g.rows; ty++) for (let tx = 0; tx * g.tile < g.cols; tx++) {
  const arr = await reader.tile("clim", ty, tx);
  if (!arr) continue;
  tiles++;
  for (let k = 0; k < per; k++) {
    const r = ty * g.tile + Math.floor(k / g.tile), c = tx * g.tile + (k % g.tile);
    if (r >= g.rows || c >= g.cols) continue;
    const raw = msl.map((row) => row.map(({ i, scale }) => { const v = arr[i * per + k]; return v === g.nodata ? null : v / scale; }));
    const have = raw.flat().filter((v) => v != null).length;
    raw.forEach((row, i) => row.forEach((v, j) => { if (v != null) valid[i][j]++; }));
    if (have !== 9) { if (have) { partial++; gaps[have] = (gaps[have] || 0) + 1; if (arr[country * per + k] === g.nodata) partialSea++; } continue; }
    const m = raw.map(([a, b, d]) => [a + (b - a) / 3, b, d]);            // 2030 as mslAt draws it (src/hazards.js)
    const lat = g.lat0 - r * g.res, w = Math.cos((lat * Math.PI) / 180);
    add(ALL, w, m);
    if (arr[country * per + k] !== g.nodata) continue;
    add(S, w, m);
    if (Math.abs(lat) <= 60) add(S60, w, m);
  }
}

const mean = (set, i, j) => set.sum[i][j] / set.w;
const table = (set) => SSPS.map((s, i) => `ssp${s} ${YEARS.map((y, j) => `${y}=${mean(set, i, j).toFixed(4)}`).join(" ")}`).join(" | ");
const out = [];
const check = SSPS.map((s, i) => `ssp${s} ${YEARS.map((y, j) => {
  const v = Math.round(mean(S, i, j) * 100) / 100, [lo, hi] = RANGE[i][j];
  if (v < lo || v > hi) out.push(`ssp${s}_${y}`);
  return `${y}=${v.toFixed(2)}(${lo.toFixed(2)}-${hi.toFixed(2)})`;
}).join(" ")}`).join(" | ");

const lines = [
  `C033 tiles=${tiles} cellsWithSomeButNotAllNine=${partial} (of them sea, no country: ${partialSea}); by layers held ${JSON.stringify(gaps)}`,
  `C033 cells with a value, 2020/2050/2100: ${SSPS.map((s, i) => `ssp${s} ${valid[i].join("/")}`).join(" | ")}`,
  `C033 S (sea, no country) cells=${S.n} weight=${S.w.toFixed(1)}: ${table(S)}`,
  `C033 S rounded with likely range: ${check}`,
  `C033 outside the likely range: ${out.join(",") || "none"}`,
  `C033 S between 60S and 60N cells=${S60.n} weight=${S60.w.toFixed(1)}: ${table(S60)}`,
  `C033 every cell with a value cells=${ALL.n} weight=${ALL.w.toFixed(1)}: ${table(ALL)}`,
];
process.on("exit", () => {
  const buf = Buffer.from(`\n${lines.join("\n")}\n`);
  let done = 0;
  while (done < buf.length) { try { done += writeSync(2, buf, done); } catch (e) { if (e.code !== "EAGAIN") throw e; } }
});
