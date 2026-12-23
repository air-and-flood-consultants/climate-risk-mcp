// c046: the figures that set a climate band (temperature rise, changing rainfall, drought) are printed in the table, the downloads and
// the hazard PDF as the map's popups print them, rounded toward zero (printed(), toward0()), so a printed figure always agrees with
// its band. Wildfire's warmer-and-drier note prints the same two figures. No score changes: the score still bands the unrounded figure.
//
// Why: the table rounded to the nearest unit, so a warming of 1.46 C (band 2, "1.0 to 1.4 C") printed "+1.5 C", which reads as band 3.
//
// Out of this item, so not tested here: extreme heat's text and value, the fire weather ratio note and the cyclone wording (c120).
import { HORIZONS } from "../../src/config.js";
import { Reader } from "../../src/grids.js";
import { climateOf, climateScores, bandMeasures, toward0, printed, wildfireRaised, BAND_CUTS } from "../../src/hazards.js";
import { ok, eq, sample } from "./check.mjs";

const VIEW = HORIZONS.find((h) => h.id === "ssp245_2050");
const synth = (more) => ({ tas_hist: 10, ...more });
const band = (v, cuts) => 1 + cuts.filter((c) => v >= c).length;          // the score's own rule, written out here
const INF = Infinity;

// Each figure that sets a band. `orient` turns the printed figure into the number the score bands (rainfall: its size; drought: the
// fall). `words` are the band's words as ranges at the print precision, in whole print steps (the hazards' `bands` text, src/hazards.js
// lines 54, 60 and 66): temperature in tenths of a degree, rainfall in per cent, drought in hundredths. Typed from the words, not
// worked out from the cuts, so the test does not repeat the code.
const rx5Figure = (text) => Number(text.match(/wettest 5 days ([+-]?\d+)%/)[1]);
const FIGURES = [
  { name: "temperature rise", id: "temperature_rise", scale: 10, cuts: BAND_CUTS.temperature_rise,
    cell: (x) => synth({ tas_d_245_2050: x }), unrounded: (cl) => cl.dT, orient: (v) => v,
    words: [[-INF, 9], [10, 14], [15, 19], [20, 24], [25, INF]],
    shown: (s) => s.value, inText: (t) => Number(t.match(/^([+-]\d+\.\d) C on 1995-2014/)[1]), popup: (m) => m.dT },
  { name: "annual rainfall", id: "precipitation_change", scale: 1, cuts: BAND_CUTS.precipitation_change,
    cell: (x) => synth({ pr_pct_245_2050: x }), unrounded: (cl) => cl.pr_pct, orient: Math.abs,
    words: [[0, 4], [5, 9], [10, 19], [20, 29], [30, INF]],
    shown: (s) => s.value, inText: (t) => Number(t.match(/^Annual rainfall ([+-]?\d+)%/)[1]), popup: (m) => m.pr },
  { name: "wettest 5 days", id: "precipitation_change", scale: 1, cuts: BAND_CUTS.precipitation_change,
    cell: (x) => synth({ pr_pct_245_2050: 0, rx5_hist: 100, rx5_d_245_2050: x }), unrounded: (cl) => cl.rx5_pct, orient: (v) => v,
    words: [[-INF, 4], [5, 9], [10, 19], [20, 29], [30, INF]],
    shown: (s, cl) => printed(cl.rx5_pct, 0, (v) => band(v, BAND_CUTS.precipitation_change)), inText: rx5Figure, popup: (m) => m.rx5 },     // the figure worked out here, so the text is checked against it (c046 review, c137)
  { name: "drought", id: "drought", scale: 100, cuts: BAND_CUTS.drought,
    cell: (x) => synth({ spei_hist: 0, spei_245_2050: x }), unrounded: (cl) => cl.spei_d, orient: (v) => -v,
    words: [[-INF, 9], [10, 29], [30, 49], [50, 79], [80, INF]],
    shown: (s) => s.value, inText: (t) => { const m = t.match(/index ([+-]\d+\.\d\d)/); return m ? Number(m[1]) : null; }, popup: (m) => m.spei },
];

// 1. The sweep: every cut of every figure, both signs, with the unrounded figure a hair under, on, and a hair over the cut and at
// half a print step either side of it.
let cells = 0;
for (const F of FIGURES) {
  const s = 1 / F.scale;
  for (const cut of F.cuts) for (const k of [-s, -0.51 * s, -0.5 * s, -0.49 * s, -1e-9, -1e-12, 0, 1e-12, 0.49 * s, 0.5 * s, 0.51 * s]) for (const sign of [1, -1]) {
    const cell = F.cell(sign * (cut + k)), cl = climateOf(cell, VIEW), x = F.unrounded(cl);
    const sc = climateScores(cell, VIEW, [F.id])[F.id], m = bandMeasures(cell, VIEW, F.id);
    const at = `${F.name}, ${x} (cut ${cut}, k ${k})`, bx = band(F.orient(x), F.cuts), fig = F.shown(sc, cl), steps = Math.round(F.orient(fig) * F.scale);
    const [lo, hi] = F.words[bx - 1], inText = F.inText(sc.text);
    cells++;
    ok(sc.score === bx, `${at}: the score is the band of the unrounded figure (${sc.score}, want ${bx})`);
    ok(band(F.orient(fig), F.cuts) === bx, `${at}: the printed figure ${fig} gives band ${band(F.orient(fig), F.cuts)}, the score is ${bx}`);
    ok(steps >= lo && steps <= hi, `${at}: the printed figure ${fig} (${steps} steps) is outside band ${bx}'s words (${lo} to ${hi})`);
    ok(Math.abs(fig) <= Math.abs(x) + 1e-9, `${at}: the printed figure ${fig} is further from zero than the figure`);
    ok(Math.abs(Math.abs(fig) - Math.abs(x)) < s + 1e-9, `${at}: the printed figure ${fig} is more than one print step from the figure`);
    ok(fig === F.popup(m), `${at}: the table prints ${fig}, the popup ${F.popup(m)}`);
    if (F.id === "drought") {
      ok(inText === null ? Math.abs(sc.value) < 0.1 : inText === sc.value, `${at}: the text's figure ${inText} is not the value ${sc.value}`);
      const word = sc.text.match(/^(Drier|Wetter|Little change)/)?.[1];
      ok(word === (sc.value <= -0.1 ? "Drier" : sc.value >= 0.1 ? "Wetter" : "Little change"), `${at}: the word ${word} does not read the printed figure ${sc.value}`);
    } else {
      ok(inText === fig, `${at}: the text prints ${inText}, the figure is ${fig}`);
    }
    if (F.name === "annual rainfall") {
      ok((sc.direction === "drier") === (fig <= -5) && (sc.direction === "wetter") === (fig >= 5), `${at}: the direction ${sc.direction} does not read the printed figure ${fig}`);
    }
  }
}
ok(cells === 4 * 4 * 11 * 2, `the sweep ran ${cells} cells (want ${4 * 4 * 11 * 2})`);

// Binary cases, built from stored values as the engine reads them.
const drought = (cell) => climateScores(cell, VIEW, ["drought"]).drought;
const spei = synth({ spei_hist: 0.7, spei_245_2050: 0.4 });                    // 0.4 - 0.7 = -0.29999999999999993, put back on the 0.01 grid (c137): -0.3, band 3
eq([drought(spei).score, drought(spei).value, drought(spei).text, bandMeasures(spei, VIEW, "drought").spei],
  [3, -0.3, "Drier: SPEI-12 drought index -0.30", -0.3], "SPEI 0.40 less 0.70 is a fall of exactly 0.30: band 3, and the table prints -0.30, as the popup does");
const wet = synth({ spei_hist: 0.2, spei_245_2050: 0.3 });                     // 0.3 - 0.2 = 0.09999999999999998, put back on the 0.01 grid (c137): 0.1, band 1, value +0.10
eq([drought(wet).score, drought(wet).value, drought(wet).text, bandMeasures(wet, VIEW, "drought").spei],
  [1, 0.1, "Wetter: SPEI-12 drought index +0.10", 0.1], "SPEI 0.30 less 0.20 is band 1 and the word reads the printed +0.10");
const rain = synth({ pr_pct_245_2050: 0.29 * 100 });                           // 28.999999999999996
const rainScore = climateScores(rain, VIEW, ["precipitation_change"]).precipitation_change;
eq([rainScore.score, rainScore.value, rainScore.text, rainScore.direction], [4, 29, "Annual rainfall +29%", "wetter"], "an annual rainfall change of 0.29 x 100 is band 4 and prints +29%");
const rx = synth({ pr_pct_245_2050: 0, rx5_hist: 2.9, rx5_d_245_2050: 0.29 });  // 100 * 0.29 / 2.9 = 9.999999999999998, put back on its grid (c137): 10, band 3
const rxPct = climateOf(rx, VIEW).rx5_pct, rxCuts = BAND_CUTS.precipitation_change, rxScore = climateScores(rx, VIEW, ["precipitation_change"]).precipitation_change;
eq([band(rxPct, rxCuts), toward0(rxPct, 0), band(toward0(rxPct, 0), rxCuts)], [3, 10, 3], "Rx5day 100 x 0.29 / 2.9 is exactly 10%: band 3, and cutting toward zero keeps it at 10, band 3");
eq([printed(rxPct, 0, (v) => band(v, rxCuts)), rxScore.score, rxScore.text], [10, 3, "Annual rainfall +0%, wettest 5 days +10%"], "printed does not step back for a figure on the cut, so the table prints +10% in band 3");

// A figure that rounds to nothing prints as a plain zero (no minus), at every one of the three.
const cold = climateScores(synth({ tas_d_245_2050: -0.04 }), VIEW, ["temperature_rise"]).temperature_rise;
eq([cold.score, cold.value === 0, cold.text.startsWith("+0.0 C on 1995-2014")], [1, true, true], "a warming of -0.04 C prints +0.0 C");
eq(climateScores(synth({ pr_pct_245_2050: -0.4 }), VIEW, ["precipitation_change"]).precipitation_change.text, "Annual rainfall +0%", "an annual rainfall change of -0.4% prints +0%");
eq(climateScores(synth({ pr_pct_245_2050: 0, rx5_hist: 100, rx5_d_245_2050: -0.4 }), VIEW, ["precipitation_change"]).precipitation_change.text, "Annual rainfall +0%, wettest 5 days +0%", "Rx5day -0.4% prints +0%");

// 2. Wildfire's warmer-and-drier note prints the same two figures as the temperature and drought rows. The rule itself reads the unrounded
// figures (1.0 C and -0.3), so a raised note never prints under 1.0 C or above -0.30.
const wd = (more) => synth({ fire_bf: 0.006, fire_yrs: 14, tas_d_245_2050: 1.2, spei_hist: 0, spei_245_2050: -0.4, ...more });
const NOTE = /^Raised one band: ([+-]\d+\.\d) C warmer and drier \(SPEI-12 ([+-]\d+\.\d\d)\)$/;
for (const [more, note] of [
  [{}, "Raised one band: +1.2 C warmer and drier (SPEI-12 -0.40)"],
  [{ tas_d_245_2050: 1.06, spei_245_2050: -0.46 }, "Raised one band: +1.0 C warmer and drier (SPEI-12 -0.46)"],      // 1.06 printed +1.1 before
  [{ tas_d_245_2050: 1.0, spei_245_2050: -0.3 }, "Raised one band: +1.0 C warmer and drier (SPEI-12 -0.30)"],
  [{ spei_hist: 0.4, spei_245_2050: 0.1 }, "Raised one band: +1.2 C warmer and drier (SPEI-12 -0.30)"],              // 0.1 - 0.4 = -0.30000000000000004
]) {
  const cell = wd(more), w = climateScores(cell, VIEW, ["wildfire"]).wildfire, got = climateScores(cell, VIEW, ["temperature_rise", "drought"]);
  const [, t, d] = w.note?.match(NOTE) ?? [];
  eq([w.score, wildfireRaised(cell, VIEW), w.note], [4, 2, note], `warmer and drier: ${JSON.stringify(more)}`);
  eq([Number(t), Number(d)], [got.temperature_rise.value, got.drought.value], `warmer and drier: the note's figures are the temperature and drought rows' (${JSON.stringify(more)})`);
  ok(Number(t) >= 1.0 && Number(d) <= -0.3, `warmer and drier: the note prints ${t} C and ${d}, inside the rule's bands (${JSON.stringify(more)})`);
}
eq([wildfireRaised(wd({ tas_d_245_2050: 0.96 }), VIEW), wildfireRaised(wd({ spei_245_2050: -0.29 }), VIEW)], [0, 0], "warmer and drier: 0.96 C, or SPEI-12 -0.29, does not raise the band");

// 3. Wildfire's burnt share already falls inside its band's words (closed ranges that share their ends). No code change: a guard.
// Band 1 has no range; the text prints "Under 0.1" below 0.1%, which is accepted in bands 1 and 2 (band 2 starts at 0.05%).
const FIRE_WORDS = [null, [0.05, 0.5], [0.5, 1.5], [1.5, 5], [5, INF]];
let fires = 0;
for (const cut of [0.0005, 0.005, 0.015, 0.05]) for (const off of [-1e-12, -0.0001, 0]) {
  const bf = cut + off, w = climateScores(synth({ fire_bf: bf, fire_yrs: 3 }), VIEW, ["wildfire"]).wildfire;
  const shown = w.text.match(/^(Under 0\.1|\d+(?:\.\d+)?)% of the land within about 25 km/)?.[1], range = FIRE_WORDS[w.score - 1];
  fires++;
  ok(shown === "Under 0.1" ? w.score <= 2 && bf * 100 < 0.1 : range && Number(shown) >= range[0] && Number(shown) <= range[1], `wildfire: burnt ${bf} is band ${w.score} and prints "${shown}", outside its words`);
}
ok(fires === 12, `the wildfire guard ran ${fires} cells (want 12)`);

// 4. At the 12 sample assets, in every future view, the table's figure is the popup's, and the printed figures give the band.
const { env, run } = await sample();
const reader = new Reader(env), KEY = { temperature_rise: "dT", precipitation_change: "pr", drought: "spei" };
let same = 0, total = 0, banded = 0;
for (const a of run.assets) {
  if (!a.scores) continue;
  const c = await reader.point("clim", a.location.latitude, a.location.longitude);
  for (const h of HORIZONS.filter((x) => x.family)) for (const id of Object.keys(KEY)) {
    const s = a.scores[id][h.id], m = bandMeasures(c, h, id);
    total++;
    if (s.value === m[KEY[id]]) same++; else console.log(`     table and popup differ: ${a.ref} ${id} ${h.id}: ${s.value} and ${m[KEY[id]]}`);
    const F = FIGURES.find((f) => f.id === id), cuts = F.cuts, orient = F.orient;
    const bandOfFigures = id === "precipitation_change" ? Math.max(band(orient(s.value), cuts), m.rx5 == null ? 1 : band(m.rx5, cuts)) : band(orient(s.value), cuts);
    if (bandOfFigures === s.score) banded++; else console.log(`     printed figures give another band: ${a.ref} ${id} ${h.id}: ${bandOfFigures}, score ${s.score}`);
  }
}
eq([same, banded, total], [total, total, 12 * 18 * 3], "sample assets: in 12 assets x 18 future views x 3 hazards, the table's value is the popup's figure and the printed figures give the score");
