// TEMPORARY, never to be committed: c040 step 0 (orchestrator, 22 Dec 2026). It applies the spec's hold (option C) here,
// over every land square of the climate grid, without changing src/. It reports at exit and makes no checks.
import { writeSync } from "node:fs";
import { sample } from "./check.mjs";
import { fakeEnv } from "../env.mjs";
import { Reader, GRIDS } from "../../src/grids.js";
import { climateScores } from "../../src/hazards.js";
import { HORIZONS } from "../../src/config.js";

const P = 1500, M = 3;
const g = GRIDS.clim;
const reader = new Reader(fakeEnv());
const isDense = (c) => c.popd != null && c.popd >= P;
const bandsOf = (c) => HORIZONS.map((h) => climateScores(c, h, ["wildfire"]).wildfire?.score ?? null);
const holdOf = (c, sv) => (sv != null && isDense(c) && sv > M ? M : sv);
const str = (a) => a.map((x) => x ?? "-").join("");
const centre = (r, c) => `${(g.lat0 - r * g.res).toFixed(2)},${(g.lon0 + c * g.res).toFixed(2)}`;
const pc = (x) => (x == null ? "-" : (100 * x).toFixed(2));

// ---- the grid
const per = g.tile * g.tile, tas = g.layers.findIndex((L) => L.name === "tas_hist");
const n = { tiles: 0, land: 0, popdNull: 0, noFire: 0, dense: 0, wrong: 0 };
const dist = HORIZONS.map(() => ({ before: [0, 0, 0, 0, 0], h4: 0, h5: 0 }));
const held = [];
for (let ty = 0; ty * g.tile < g.rows; ty++) for (let tx = 0; tx * g.tile < g.cols; tx++) {
  const arr = await reader.tile("clim", ty, tx);
  if (!arr) continue;
  n.tiles++;
  for (let k = 0; k < per; k++) {
    const r = ty * g.tile + Math.floor(k / g.tile), c = tx * g.tile + (k % g.tile);
    if (r >= g.rows || c >= g.cols || arr[tas * per + k] === g.nodata) continue;
    const cell = await reader.at("clim", r, c);
    n.land++;
    if (cell.popd == null) n.popdNull++;
    if (isDense(cell)) n.dense++;
    if (cell.fire_bf == null) { n.noFire++; continue; }
    const before = bandsOf(cell);
    let views = 0, top = 0;
    before.forEach((sv, i) => {
      const s = holdOf(cell, sv);
      dist[i].before[sv - 1]++;
      if (s === sv) return;
      if (!(isDense(cell) && s < sv && (sv === 4 || sv === 5) && s === M)) n.wrong++;
      dist[i][sv === 4 ? "h4" : "h5"]++;
      views++; top = Math.max(top, sv);
    });
    if (views) held.push({ at: centre(r, c), cc: g.countries[cell.country - 1]?.[0] ?? "?", popd: cell.popd, bf: cell.fire_bf, yrs: cell.fire_yrs, s0: before[0], views, top });
  }
}
held.sort((a, b) => b.bf - a.bf);

// ---- the named points (stop rule 2, with Vrilissia)
const NAMED = [["SantaRosaP11", 38.4740, -122.7300], ["Tubbs", 38.60895, -122.62879], ["Glass", 38.56295, -122.49745], ["Palisades", 34.07022, -118.54453],
  ["Eaton", 34.203483, -118.069155], ["PacificPalisades", 34.05, -118.53], ["Altadena", 34.19, -118.13], ["Vrilissia", 38.033, 23.833]];
const named = [], squares = new Map();
for (const [name, lat, lon] of NAMED) {
  const { r, c } = Reader.cell(g, lat, lon);
  const cell = await reader.at("clim", r, c);
  const before = bandsOf(cell), after = before.map((s) => holdOf(cell, s));
  named.push(`${name} sq ${centre(r, c)} popd ${cell.popd} bf ${pc(cell.fire_bf)}% yrs ${cell.fire_yrs} before ${str(before)} after ${str(after)} held ${before.filter((s, i) => s !== after[i]).length}`);
  squares.set(centre(r, c), isDense(cell));
}

// ---- the 12 sample assets, as screened (stop rule 4)
const want = { P09: HORIZONS.map((h) => h.id), P03: ["ssp585_2100", "rcp85_2100"] };
const { A } = await sample();
const rows = [], differs = [];
for (const ref of Object.keys(A).sort()) {
  const a = A[ref];
  const cell = await reader.point("clim", a.location.latitude, a.location.longitude);
  const before = HORIZONS.map((h) => a.scores.wildfire[h.id]?.score ?? null);
  const after = before.map((s) => holdOf(cell, s));
  const moved = HORIZONS.filter((h, i) => before[i] !== after[i]).map((h) => h.id);
  if (JSON.stringify(moved) !== JSON.stringify(want[ref] || []) || before.some((s, i) => s !== after[i] && !(s === 4 && after[i] === 3)) || str(before) !== str(bandsOf(cell))) differs.push(ref);
  rows.push(`${ref} popd ${cell.popd} before ${str(before)} after ${str(after)}`);
}

// ---- the report, at exit, so that it is in the last lines the test command keeps
const sum = (f) => dist.reduce((s, d) => s + f(d), 0);
const view = (d, i) => `${HORIZONS[i].id} b[${d.before.join("/")}] h4=${d.h4} h5=${d.h5}`;
const lines = [
  `S0 tiles=${n.tiles} land=${n.land} popdNull=${n.popdNull} noFireData=${n.noFire} dense(popd>=1500)=${n.dense} wrongForm=${n.wrong}`,
  `S0 views A: ${dist.slice(0, 10).map(view).join("; ")}`,
  `S0 views B: ${dist.slice(10).map((d, i) => view(d, i + 10)).join("; ")}`,
  `S0 totals: squareViews 4>3=${sum((d) => d.h4)} 5>3=${sum((d) => d.h5)}; squaresHeld=${held.length} (top4=${held.filter((x) => x.top === 4).length} top5=${held.filter((x) => x.top === 5).length}; heldToday=${held.filter((x) => x.s0 > M).length} futureOnly=${held.filter((x) => x.s0 <= M).length}); maxHeldInOneView=${Math.max(...dist.map((d) => d.h4 + d.h5))}; testedSquares=${squares.size} dense=${[...squares.values()].filter(Boolean).length}`,
  `S0 samples differ from the spec's table: ${differs.join(",") || "none"} | ${rows.join(" | ")}`,
];
for (let i = 0; i < named.length; i += 2) lines.push(`S0 named: ${named.slice(i, i + 2).join(" || ")}`);
const size = Math.max(1, Math.ceil(held.length / 5));
for (let i = 0; i < held.length; i += size) lines.push(`S0 held [cc lat,lon popd bf% yrs today views]: ${held.slice(i, i + size).map((x) => `${x.cc} ${x.at} ${x.popd} ${pc(x.bf)} ${x.yrs} ${x.s0} ${x.views}`).join("; ")}`);
process.on("exit", () => {
  const buf = Buffer.from(`\n${lines.join("\n")}\n`);
  let done = 0;
  while (done < buf.length) { try { done += writeSync(2, buf, done); } catch (e) { if (e.code !== "EAGAIN") throw e; } }
});
