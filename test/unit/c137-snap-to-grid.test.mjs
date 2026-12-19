// c137: a figure that climateOf makes from two stored values (a difference, a sum or a ratio) is put back on the grid its inputs are
// stored on, so a change that is exactly a band cut is banded as that band, not one band low.
//
// Why: a stored value is an int16 divided by the layer's scale (grids.js, `v / scale`). Their difference, sum or ratio is taken in floating
// point, and can land a hair under a cut it equals: SPEI 0.40 less 0.70 is -0.29999999999999993, band 2, when the band words say 0.3 to 0.49.
// The four figures and their grids: SPEI-12 change (0.01), the RCP day counts and the SSP dry spell change (0.1 day), the SSP Rx5day ratio
// (a millionth of a point). A figure that is one stored value is left alone.
//
// Stored cells are built from stored integers as grids.js decodes them (m / scale).
import { HORIZONS } from "../../src/config.js";
import { GRIDS } from "../../src/grids.js";
import { climateOf, climateScores, bandMeasures, wildfireRaised, viewOf, toward0, BAND_CUTS } from "../../src/hazards.js";
import { ok, eq } from "./check.mjs";

const SSP = HORIZONS.find((h) => h.id === "ssp245_2050"), RCP = HORIZONS.find((h) => h.id === "rcp85_2050");
const PAIR = viewOf(RCP).ssp;                                    // the SSP an RCP view takes its SPEI, heat index and fire weather from
const synth = (more) => ({ tas_hist: 10, ...more });
const scoreOf = (cell, h, id) => climateScores(cell, h, [id])[id];

// 1. The six worked examples of the spec
{
  const drought = (cell) => scoreOf(cell, SSP, "drought");
  const d1 = synth({ spei_hist: 70 / 100, spei_245_2050: 40 / 100 });                   // 0.4 - 0.7 = -0.29999999999999993
  eq([climateOf(d1, SSP).spei_d, drought(d1).score, drought(d1).value, drought(d1).text, bandMeasures(d1, SSP, "drought").spei],
    [-0.3, 3, -0.3, "Drier: SPEI-12 drought index -0.30", -0.3], "example 1: SPEI 0.70 to 0.40 is a fall of exactly 0.30, band 3, prints -0.30 in the table and the popup");

  const fall = synth({ spei_hist: 30 / 100, spei_245_2050: 20 / 100 }), rise = synth({ spei_hist: 20 / 100, spei_245_2050: 30 / 100 });     // -0.09999999999999998 and 0.09999999999999998
  eq([climateOf(fall, SSP).spei_d, drought(fall).score, drought(fall).text], [-0.1, 2, "Drier: SPEI-12 drought index -0.10"], "example 2: SPEI 0.30 to 0.20 is a fall of exactly 0.10, band 2");
  eq([climateOf(rise, SSP).spei_d, drought(rise).score, drought(rise).text], [0.1, 1, "Wetter: SPEI-12 drought index +0.10"], "example 2: SPEI 0.20 to 0.30 is a rise of exactly 0.10, band 1, and the two sides now mirror each other");

  const heat = synth({ hd35_hist: 23 / 10, hd35_d_r85_2050: -3 / 10 });                // 2.3 - 0.3 = 1.9999999999999998
  const hs = scoreOf(heat, RCP, "extreme_heat");
  eq([climateOf(heat, RCP).hd35, hs.score, hs.value, bandMeasures(heat, RCP, "extreme_heat").days, hs.text.startsWith("2 days a year above 35 C")],
    [2, 2, 2, 2, true], "example 3: RCP8.5 2050, 2.3 days less 0.3 is 2 days: band 2, value 2, the popup prints 2");

  const rain = synth({ pr_pct_245_2050: 0, rx5_hist: 230 / 10, rx5_d_245_2050: 23 / 10 });          // 100 x 2.3 / 23 = 9.999999999999998
  const rs = scoreOf(rain, SSP, "precipitation_change");
  eq([climateOf(rain, SSP).rx5_pct, rs.score, rs.text, bandMeasures(rain, SSP, "precipitation_change").rx5],
    [10, 3, "Annual rainfall +0%, wettest 5 days +10%", 10], "example 4: Rx5day 2.3 mm on 23.0 mm is exactly 10%, band 3, and prints +10%");

  const fire = synth({ fire_bf: 0.006, fire_yrs: 14, tas_d_245_2050: 1.2, spei_hist: 70 / 100, spei_245_2050: 40 / 100 });
  const w = scoreOf(fire, SSP, "wildfire");
  eq([w.score, wildfireRaised(fire, SSP), w.note], [4, 2, "Raised one band: +1.2 C warmer and drier (SPEI-12 -0.30)"],
    "example 5: a fall of exactly 0.30 with 1.2 C raises wildfire from band 3 to 4 by the warmer-and-drier rule");

  const dry = synth({ spei_hist: 0, spei_245_2050: -0.4, cdd_hist: 208 / 10, cdd_245_2050: 323 / 10 });   // 32.3 - 20.8 = 11.499999999999996
  eq([climateOf(dry, SSP).cdd_d, drought(dry).text.endsWith("; longest dry spell 32 days (+12)")], [11.5, true], "example 6: a dry spell change of exactly 11.5 days prints (+12), as toFixed takes the larger on a tie");
}

// 2. Sweeps. Each ends in one eq on the count of misses, which must be 0; `first` names the first miss.
const sweep = (name, want, run) => {
  let n = 0, miss = 0, first = null;
  run((cond, at) => { n++; if (!cond) { miss++; first ??= at; } });
  eq([miss, n, first], [0, want, null], name);
};

// 2a. SPEI: the difference is the stored difference, for every pair (the spec's range: baseline -1.50 to +1.50, future -3.00 to +3.00)
sweep("SPEI: spei_d is (n - m) / 100 for every stored pair, SSP view", 301 * 601, (check) => {
  const cell = synth({});
  for (let m = -150; m <= 150; m++) for (let n = -300; n <= 300; n++) {
    cell.spei_hist = m / 100; cell.spei_245_2050 = n / 100;
    check(climateOf(cell, SSP).spei_d === (n - m) / 100, `${n / 100} less ${m / 100}`);
  }
});
sweep("SPEI: the RCP view takes the same difference from its matching SSP", 301 * 61, (check) => {
  const cell = synth({});
  for (let m = -150; m <= 150; m++) for (let n = -30; n <= 30; n++) {
    cell.spei_hist = m / 100; cell[`spei_${PAIR}_2050`] = n / 100;
    check(climateOf(cell, RCP).spei_d === (n - m) / 100, `${n / 100} less ${m / 100}`);
  }
});

// 2b. SPEI at the cuts: a stored fall of exactly the cut scores that cut's band, and prints the cut (printed() does not step)
sweep("SPEI at cuts: a stored fall of exactly 0.1, 0.3, 0.5 or 0.8 scores bands 2 to 5 and prints the cut, for 301 baselines", 301 * 4, (check) => {
  const cell = synth({});
  for (let m = -150; m <= 150; m++) BAND_CUTS.drought.forEach((cut, i) => {
    cell.spei_hist = m / 100; cell.spei_245_2050 = (m - Math.round(cut * 100)) / 100;
    const cl = climateOf(cell, SSP), sc = scoreOf(cell, SSP, "drought"), fig = bandMeasures(cell, SSP, "drought").spei;
    check(cl.spei_d === -cut && sc.score === i + 2 && sc.value === -cut && fig === toward0(cl.spei_d, 2) && fig === -cut, `baseline ${m / 100}, cut ${cut}: ${cl.spei_d}, band ${sc.score}, prints ${fig}`);
  });
});

// 2c. RCP heat at the cuts: hd35 from 0 to 366.0 days in tenths, each cut, with the stored change that makes the sum exactly the cut
sweep("RCP heat at cuts: hd35 equals the cut, the heat score is its band and the popup prints it, 14,644 cells", 3661 * 4, (check) => {
  const cell = synth({});
  for (let h = 0; h <= 3660; h++) BAND_CUTS.extreme_heat.forEach((cut, i) => {
    cell.hd35_hist = h / 10; cell.hd35_d_r85_2050 = (cut * 10 - h) / 10;
    const cl = climateOf(cell, RCP), sc = scoreOf(cell, RCP, "extreme_heat"), fig = bandMeasures(cell, RCP, "extreme_heat").days;
    check(cl.hd35 === cut && sc.score === i + 2 && fig === toward0(cl.hd35, 0) && fig === cut, `${h / 10} days, cut ${cut}: ${cl.hd35}, band ${sc.score}, prints ${fig}`);
  });
});

// 2d. The day sums and differences away from a cut: on the 0.1 day grid, not on whole days (sampled: every stored base, every 7th stored change)
sweep("RCP hd35, hd40 and cdd and SSP cdd_d are the stored sum or difference in tenths of a day", 1001 * 143 * 4, (check) => {
  const heat = synth({}), other = synth({ hd35_hist: 366, hd35_d_r85_2050: 0 }), sum = (n, d) => Math.max(0, n + d) / 10;     // other: hd35 366.0 keeps hd40 under its cap
  for (let n = 0; n <= 1000; n++) for (let d = -500; d <= 500; d += 7) {
    heat.hd35_hist = n / 10; heat.hd35_d_r85_2050 = d / 10;
    other.hd40_hist = n / 10; other.hd40_d_r85_2050 = d / 10;
    other.cdd_hist = n / 10; other.cdd_d_r85_2050 = d / 10;
    other.cdd_245_2050 = Math.max(0, n + d) / 10;                                                      // an SSP dry spell of that size: cdd_d is it less the baseline
    const h = climateOf(heat, RCP), r = climateOf(other, RCP);
    check(h.hd35 === sum(n, d), `hd35 ${n / 10} + ${d / 10}: ${h.hd35}`);
    check(r.hd40 === sum(n, d), `hd40 ${n / 10} + ${d / 10}: ${r.hd40}`);
    check(r.cdd === sum(n, d), `cdd ${n / 10} + ${d / 10}: ${r.cdd}`);
    check(climateOf(other, SSP).cdd_d === (Math.max(0, n + d) - n) / 10, `cdd_d ${Math.max(0, n + d) / 10} less ${n / 10}`);
  }
});

// 2e. Rx5day at the cuts: every exact pair over the int16 range (baseline j and change k in tenths of a mm, 100 k = c j)
const CUTS5 = BAND_CUTS.precipitation_change;
sweep("Rx5day at cuts: rx5_pct equals the cut, the rainfall score is its band and the popup prints it, over the int16 range", 14743, (check) => {
  const cell = synth({ pr_pct_245_2050: 0 });
  for (let j = 1; j <= 32767; j++) CUTS5.forEach((cut, i) => {
    if ((cut * j) % 100 !== 0) return;
    cell.rx5_hist = j / 10; cell.rx5_d_245_2050 = ((cut * j) / 100) / 10;
    const cl = climateOf(cell, SSP), sc = scoreOf(cell, SSP, "precipitation_change"), fig = bandMeasures(cell, SSP, "precipitation_change").rx5;
    check(cl.rx5_pct === cut && sc.score === i + 2 && fig === toward0(cl.rx5_pct, 0) && fig === cut, `${j / 10} mm, cut ${cut}: ${cl.rx5_pct}, band ${sc.score}, prints ${fig}`);
  });
});

// 2f. Rx5day next to the cuts: for every baseline and cut, the two stored changes either side (k - 1 and k + 1 where 100 k = c j, else the
// floor and the ceiling of c j / 100) keep their side of the cut. 4 cuts x 32,767 baselines x 2 = 262,136 cases.
sweep("Rx5day next to cuts: the stored changes either side of a cut stay on their own side, 262,136 cases", 4 * 32767 * 2, (check) => {
  const cell = synth({ pr_pct_245_2050: 0 });
  for (let j = 1; j <= 32767; j++) for (const cut of CUTS5) {
    const exact = (cut * j) % 100 === 0, k = (cut * j) / 100, below = exact ? k - 1 : Math.floor(k), above = exact ? k + 1 : Math.ceil(k);
    cell.rx5_hist = j / 10;
    cell.rx5_d_245_2050 = below / 10;
    const lo = climateOf(cell, SSP).rx5_pct;
    check(lo < cut, `${j / 10} mm, change ${below / 10}: ${lo} is not under ${cut}`);
    cell.rx5_d_245_2050 = above / 10;
    const hi = climateOf(cell, SSP).rx5_pct;
    check(hi > cut, `${j / 10} mm, change ${above / 10}: ${hi} is not over ${cut}`);
  }
});

// 3. A figure that is one stored value passes through unchanged, even off the grid: only the made figures are snapped
{
  const off = 0.29 * 100;                                          // 28.999999999999996
  const s = climateOf(synth({ tas_d_245_2050: 1.2345678901234567, pr_pct_245_2050: off, hd35_245_2050: 2.3 - 0.3, hi39_245_2050: 0.1 + 0.2, fwi_245_2050: 1.1 * 3 }), SSP);
  ok(s.dT === 1.2345678901234567, "SSP dT is the stored value itself");
  ok(s.pr_pct === off, "SSP pr_pct is the stored value itself (0.29 x 100)");
  ok(s.hd35 === 2.3 - 0.3, "SSP hd35 is the stored value itself (1.9999999999999998)");
  ok(s.hi39 === 0.1 + 0.2, "SSP hi39 is the stored value itself (0.30000000000000004)");
  ok(s.fwi === 1.1 * 3, "SSP fwi is the stored value itself (3.3000000000000003)");
  const r = climateOf(synth({ tas_d_r85_2050: 1.2345678901234567, pr_pct_r85_2050: off, rx5_pct_r85_2050: (100 * 0.29) / 2.9, cdd_d_r85_2050: 0.1 + 0.2, [`fwi_${PAIR}_2050`]: 1.1 * 3 }), RCP);
  ok(r.dT === 1.2345678901234567, "RCP dT is the stored value itself");
  ok(r.pr_pct === off, "RCP pr_pct is the stored value itself");
  ok(r.rx5_pct === (100 * 0.29) / 2.9, "RCP rx5_pct is the stored value itself (9.999999999999998)");
  ok(r.cdd_d === 0.1 + 0.2, "RCP cdd_d is the stored value itself");
  ok(r.fwi === 1.1 * 3, "RCP fwi is the stored value itself");
}

// 4. The RCP sum keeps its guards, on snapped values
{
  ok(climateOf(synth({ hd35_d_r85_2050: 1 }), RCP).hd35 === null, "RCP hd35 with no baseline is null");
  ok(climateOf(synth({ hd35_hist: 3 }), RCP).hd35 === null, "RCP hd35 with no change is null");
  ok(climateOf(synth({ hd40_hist: 3 }), RCP).hd40 === null && climateOf(synth({ hd40_d_r85_2050: 3 }), RCP).hd40 === null, "RCP hd40 with no baseline or no change is null");
  ok(climateOf(synth({ cdd_hist: 3 }), RCP).cdd === null && climateOf(synth({ cdd_d_r85_2050: 3 }), RCP).cdd === null, "RCP cdd with no baseline or no change is null");
  ok(climateOf(synth({ spei_hist: 0.2 }), SSP).spei_d === null && climateOf(synth({ spei_245_2050: 0.2 }), SSP).spei_d === null, "SPEI change with one value missing is null");
  ok(climateOf(synth({ cdd_hist: 3 }), SSP).cdd_d === null && climateOf(synth({ cdd_245_2050: 3 }), SSP).cdd_d === null, "SSP cdd_d with one value missing is null");
  ok(climateOf(synth({ rx5_hist: 0, rx5_d_245_2050: 1 }), SSP).rx5_pct === null && climateOf(synth({ rx5_hist: 5 }), SSP).rx5_pct === null, "Rx5day with a zero baseline or no change is null");
  ok(climateOf(synth({ hd35_hist: 1, hd35_d_r85_2050: -2.5 }), RCP).hd35 === 0, "an RCP sum below 0 is 0");
  const cap = climateOf(synth({ hd35_hist: 5, hd35_d_r85_2050: 0, hd40_hist: 4, hd40_d_r85_2050: 3, [`hd30_${PAIR}_2050`]: 3 }), RCP);
  eq([cap.hd35, cap.hd40, cap.hd30], [5, 5, 5], "hd40 is still capped at hd35, and hd30 raised to it");
  const snapped = climateOf(synth({ hd35_hist: 23 / 10, hd35_d_r85_2050: -3 / 10, hd40_hist: 2, hd40_d_r85_2050: 0 }), RCP);
  eq([snapped.hd35, snapped.hd40], [2, 2], "hd40 of 2 is not capped to a hd35 of 1.9999999999999998: both are 2");
}

// 5. A guard on the scales the snap assumes: if a layer is rebuilt at another scale, the snap would round real data
{
  const scale = Object.fromEntries(GRIDS.clim.layers.map((L) => [L.name, L.scale]));
  const S = ["126", "245", "585"], R = ["26", "45", "85"], Y = ["2030", "2050", "2100"], want = { spei_hist: 100, hd35_hist: 10, hd40_hist: 10, cdd_hist: 10, rx5_hist: 10 };
  for (const y of Y) {
    for (const s of S) Object.assign(want, { [`spei_${s}_${y}`]: 100, [`cdd_${s}_${y}`]: 10, [`rx5_d_${s}_${y}`]: 10 });
    for (const r of R) Object.assign(want, { [`hd35_d_r${r}_${y}`]: 10, [`hd40_d_r${r}_${y}`]: 10, [`cdd_d_r${r}_${y}`]: 10 });
  }
  eq([Object.entries(want).filter(([name, sc]) => scale[name] !== sc).map(([name]) => name), Object.keys(want).length, GRIDS.clim.dtype],
    [[], 59, "int16"], "scales: spei_* are 100 and the day counts, rx5_hist and rx5_d_* are 10, as the snap in climateOf assumes (59 layers, int16)");
}
