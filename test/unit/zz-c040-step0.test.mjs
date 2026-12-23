// TEMPORARY (c040): the proof that no band moves. Run once on main's code and once on the change, compare, then remove.
// Every digest below has the new words and the new sentence taken out, so the two runs must print the same digests.
// It reports at exit (the last lines of the test output) and makes no checks.
import { writeSync } from "node:fs";
import { createHash } from "node:crypto";
import { fakeEnv } from "../env.mjs";
import { sample } from "./check.mjs";
import { Reader, GRIDS } from "../../src/grids.js";
import { climateOf, climateScores, bandMeasures, wildfireRaised } from "../../src/hazards.js";
import { screenPortfolio, buildResult } from "../../src/screen.js";
import { hazardMap } from "../../src/maprender.js";
import { hazardWindow } from "../../src/window.js";
import { HORIZONS } from "../../src/config.js";
import { handleApi } from "../../src/api.js";

const SENT = /(?:\. |^)The square averages (\d+) people per km2, so much of this burning may be outside the built-up area: the damage is lowered for this, the score is not; a site at the edge of the built-up area can face more/;
const words = (s) => s
  .replace("Average share of the surrounding land (about 25 km grid)", "Average share of the land within about 25 km (the 2 x 2 GFED5 0.25 degree cells round the square, about 0.5 degree)")
  .replaceAll("% of the surrounding land burns", "% of the land within about 25 km burns");
const strip = (note) => words(note.replace(SENT, ""));
const clean = (x) => JSON.stringify(x, (k, v) => {
  if (typeof v === "string") return k === "note" ? (strip(v) || undefined) : words(v.replace(new RegExp(SENT, "g"), ""));
  return typeof v === "number" ? +v.toPrecision(12) : v;
});
const sha = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);

// ---- the grid: every square with climate data, every view
const g = GRIDS.clim, env = fakeEnv(), reader = new Reader(env);
const per = g.tile * g.tile, tas = g.layers.findIndex((L) => L.name === "tas_hist");
const hash = createHash("sha256"), mhash = createHash("sha256");
const n = { tiles: 0, squares: 0, squareViews: 0, scored: 0, expect: 0, present: 0, wrong: 0, denseHighToday: 0, textViews: 0 };
const dist = HORIZONS.map(() => [0, 0, 0, 0, 0]);
for (let ty = 0; ty * g.tile < g.rows; ty++) for (let tx = 0; tx * g.tile < g.cols; tx++) {
  const arr = await reader.tile("clim", ty, tx);
  if (!arr) continue;
  n.tiles++;
  for (let k = 0; k < per; k++) {
    const r = ty * g.tile + Math.floor(k / g.tile), c = tx * g.tile + (k % g.tile);
    if (r >= g.rows || c >= g.cols || arr[tas * per + k] === g.nodata) continue;
    const cell = await reader.at("clim", r, c);
    n.squares++;
    const m = bandMeasures(cell, HORIZONS[0], "wildfire");
    mhash.update(`${r},${c}:${m ? `${m.burnt},${m.fire_years}` : "-"};`);
    let out = `${r},${c}:`;
    HORIZONS.forEach((h, i) => {
      const cl = climateOf(cell, h), w = climateScores(cell, h, ["wildfire"], cl).wildfire;
      n.squareViews++;
      if (!w) { out += "-|"; return; }
      n.scored++;
      dist[i][w.score - 1]++;
      const dense = cell.popd != null && cell.popd >= 1500 && w.score >= 4, hit = (w.note || "").match(SENT);
      if (dense) { n.expect++; if (i === 0) n.denseHighToday++; }
      if (hit) { n.present++; if (!dense || Number(hit[1]) !== cell.popd || !w.note.endsWith("can face more")) n.wrong++; }
      if (w.text.includes("within about 25 km")) n.textViews++;
      out += `${w.score}${w.trend || ""}${wildfireRaised(cell, h, cl)},${w.value},${words(w.text)},${strip(w.note || "")},${(w.notes || []).join(";")}|`;
    });
    hash.update(out);
  }
}

// ---- the 12 sample assets, the sample portfolio, and every public case point
const { res, rows } = await sample();
const A = res.full.assets;
const sampleLines = [];
for (const [i, a] of A.entries()) {
  const cell = await reader.point("clim", a.location.latitude, a.location.longitude);
  const d = (f) => HORIZONS.map((h) => f(h.id) ?? "-").join("");
  sampleLines.push(`${a.ref} popd ${cell.popd} wf ${d((h) => a.scores.wildfire[h]?.score)} overall ${d((h) => a.overall[h]?.score)} high2050_585 [${res.compact.assets[i].high_hazards_2050_ssp585.join(",")}]`);
}
const sum = res.full.summary.by_horizon;
const portfolio = (h) => `${h} counts ${sum[h].counts.join("/")} high_or_above ${sum[h].high_or_above} high_value_share ${sum[h].high_value_share} top ${JSON.stringify(sum[h].top_hazards)}`;
const PTS = [[33.4278, -112.0039], [33.4373, -112.0078], [29.2108147, -81.0228331], [34.2463128, -77.9495933], [38.474, -122.73], [38.4794661, -122.7489621], [38.9779256, -76.4871696],
  [27.2939333, -80.3503283], [25.7617, -80.1918], [30.1586518, -85.6602936], [36.8563628, -76.2929803], [38.5069, -121.495], [32.8978, -97.0189], [36.0719, -115.1633], [39.51361, -121.55667],
  [25.7741566, -80.1935973], [29.3008071, -94.7951395], [24.5548262, -81.8020722], [29.7355, -95.27], [24.7933, 125.2783], [24.4667, 123.01], [40.5731388, -122.3816738], [30.3208, -97.7603],
  [28.5421218, -81.379045], [30.421309, -87.2169149], [32.4506, -93.8411], [29.9521316, -90.0772919], [30.4380832, -84.2809332], [31.2717, 130.2917], [32.1314, -110.9553], [34.2968905, -118.5429946],
  [29.98, -95.36], [27.9495104, -82.4577068], [34.3259495, -118.4673942], [32.7767305, -79.930806], [39.7532339, -121.6235904], [29.6381, -95.2819], [36.78, -119.7194], [26.641938, -81.8689462],
  [26.3367, 126.8033], [27.3365805, -82.5308545]];
const caseRows = PTS.map(([latitude, longitude], i) => ({ ref: `C${i}`, name: `case point ${i}`, latitude, longitude }));
const cases = buildResult(await screenPortfolio(caseRows, env, {}), "2026-12-03");
const caseScored = cases.full.assets.filter((a) => a.scores).length;

// ---- Lagos: the static map's own-square line and view note; Miami's note at 2100
const lagos = A.find((a) => a.ref === "P09").location, miami = A.find((a) => a.ref === "P03").location;
const draw = await hazardMap(reader, { lat: lagos.latitude, lon: lagos.longitude, hazard: "wildfire", view: "today", name: "Lagos" });
const win = await hazardWindow(reader, miami.latitude, miami.longitude, "wildfire", ["ssp585_2100", "rcp85_2100"]);

// ---- the three wildfire window replies that test/unit.mjs pins: the new hash, and the hash with the expected changes undone
const shaRound = (x) => createHash("sha256").update(JSON.stringify(x, (k, v) => (typeof v === "number" ? +v.toPrecision(12) : v))).digest("hex");
const undo = (r) => {
  const o = JSON.parse(JSON.stringify(r));
  o.measure = "Average share of the surrounding land (about 25 km grid) burnt each year by non-agricultural fires, 2001 to 2020";
  o.measures = o.measures.filter((m) => m.key !== "people");
  o.measures.find((m) => m.key === "burnt").label = "_ of the surrounding land burnt in an average year";
  delete o.fixed.people;
  for (const id of Object.keys(o.notes)) o.notes[id] = o.notes[id].map((t) => t.replace(SENT, "")).filter((t) => t !== "At the asset's square: ");
  return o;
};
const hashes = [];
for (const ref of ["P02", "P03", "P11"]) {
  const { latitude, longitude } = A.find((a) => a.ref === ref).location;
  const r = await (await handleApi("/api/hazard-window", new Request("https://x/api/hazard-window", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lat: latitude, lon: longitude, hazard: "wildfire" }) }), env, "https://x")).json();
  const noted = Object.entries(r.notes).filter(([, ts]) => ts.some((t) => SENT.test(t))).map(([id]) => id);
  hashes.push(`S0 ${ref} new=${shaRound(r)} undone=${shaRound(undo(r))} sentenceViews=[${noted}] peopleAtCentre=${r.fixed.people?.[(r.n * r.n - 1) / 2]}`);
}

// The test command keeps only the end of the output, so the sample and portfolio lines (recorded on main by an earlier run;
// the sample digest covers them) are left out, and the hashes come last.
void sampleLines; void portfolio; void dist;
const lines = [
  `S0 lagos own: ${draw.note[1]}`,
  `S0 lagos viewnote: ${draw.note.find((t) => t.startsWith("At the asset's square")) || "(none)"}`,
  `S0 miami: ${win.notes.ssp585_2100}`,
  `S0 sample DIGEST full=${sha(clean(res.full))} compact=${sha(clean(res.compact))} text=${sha(words(res.text))} rows=${rows.length}; cases DIGEST full=${sha(clean(cases.full))} points=${PTS.length} scored=${caseScored}`,
  `S0 sentence: dense square-views at 4 or 5=${n.expect} present=${n.present} wrong=${n.wrong} denseHighToday=${n.denseHighToday} newTextSquareViews=${n.textViews}`,
  `S0 grid tiles=${n.tiles} squares=${n.squares} squareViews=${n.squareViews} scored=${n.scored} DIGEST=${hash.digest("hex").slice(0, 16)} MEASURES=${mhash.digest("hex").slice(0, 16)}`,
  ...hashes,
];
process.on("exit", () => {
  const buf = Buffer.from(`\n${lines.join("\n")}\n`);
  let done = 0;
  while (done < buf.length) { try { done += writeSync(2, buf, done); } catch (e) { if (e.code !== "EAGAIN") throw e; } }
});
