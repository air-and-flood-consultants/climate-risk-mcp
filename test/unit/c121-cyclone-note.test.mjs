// c121: the cyclone note says higher or lower only when the stored winds can tell. Tests 1 to 7 of the spec's test plan
// (Climate/specs/c121-cyclone-note-says-lower-for-a-0-7-fall-a/SPEC.md), with the two changes its review asked for: test 4
// uses a future wind of 34.7 m/s, and example C is also run with its winds swapped.
import { sample, ok, eq } from "./check.mjs";
import { scoreLocation, STORM_WIND_STEP } from "../../src/hazards.js";
import { GRIDS } from "../../src/grids.js";
import { STORM_RPS, FLOOD_RPS, assetClass } from "../../src/impacts.js";
import { HORIZONS } from "../../src/config.js";

const FUTURE = HORIZONS.filter((h) => h.family).map((h) => h.id);
const SAID = {
  higher: "higher cyclone damage here than today",
  lower: "lower cyclone damage here than today",
  same: "about the same cyclone damage here as today",
};
const pct5 = (o) => Math.round(100 * o.impact.ead * 1e5) / 1e5;       // damage a year, % of value, to 5 decimals

// Houston's region: North Atlantic v_half 89.2 m/s. `hist` and `fut` are one wind for every return period, or a list in
// STORM_RPS order; an undefined future wind is left out of the cell.
const CTX = { cls: assetClass("Industrial"), region: "NA", vHalf: 89.2, protRiv: 0, protCoast: 0 };
const cell = (hist, fut) => {
  const c = { tas_hist: 15, tc34: 0.5, tc64: 0, tc96: 0 };
  STORM_RPS.forEach((rp, i) => {
    c[`storm_${rp}_hist`] = Array.isArray(hist) ? hist[i] : hist;
    const f = Array.isArray(fut) ? fut[i] : fut;
    if (f !== undefined) c[`storm_${rp}_fut`] = f;
  });
  return c;
};
const dry = () => {
  const fl = { r: {}, c: {} };
  for (const n of GRIDS.flood.layers) { fl.r[n] = FLOOD_RPS.map(() => 0); fl.c[n] = FLOOD_RPS.map(() => 0); }
  return fl;
};
const screen = (c) => scoreLocation(c, dry(), {}, {}, CTX).tropical_cyclone;
// One view: today's and the view's damage, the word the note ends on, and the arrow
const says = (name, c, view, e0, ev, word) => {
  const tc = screen(c);
  eq([pct5(tc.today), pct5(tc[view])], [e0, ev], `${name}: damage today and at ${view}`);
  eq([tc[view].note.endsWith(SAID[word]), tc[view].trend], [true, word === "higher" ? "up" : undefined], `${name}: says ${word} at ${view} (${tc[view].note.slice(-44)})`);
};

// 1. The step is the tiles' own: every STORM layer is stored at 1 / STORM_WIND_STEP
{
  const storm = GRIDS.clim.layers.filter((L) => L.name.startsWith("storm_"));
  eq([storm.length, [...new Set(storm.map((L) => L.scale))]], [14, [1 / STORM_WIND_STEP]], "c121: the 14 STORM layers are stored in steps of STORM_WIND_STEP");
}

// 2. The spec's worked examples, at 2050 SSP5-8.5 (the whole of STORM's change)
says("example A, one stored step down", cell(34.9, 34.8), "ssp585_2050", 0.31534, 0.30778, "same");
says("example B, three stored steps down", cell(34.9, 34.6), "ssp585_2050", 0.31534, 0.29302, "lower");
const C_NOW = [0, 20, 29.4, 34.9, 40.0, 46.0, 50.0], C_FUT = [0, 20, 29.4, 34.9, 40.1, 45.9, 49.8];
says("example C, a mixed site", cell(C_NOW, C_FUT), "ssp585_2050", 0.0526, 0.05232, "same");
says("example C swapped, a mixed site rising", cell(C_FUT, C_NOW), "ssp585_2050", 0.05232, 0.0526, "same");

// Above 64 m/s the sums do not come back exactly: 70.1 - 70.2 + 0.1 is not 0 in floating point, and one stored step would
// read "lower" without the rounding of the shifted change (code review round 0)
says("one stored step down above 64 m/s", cell(70.2, 70.1), "ssp585_2050", 11.45248, 11.40783, "same");

// 3. The mirrors of A and B
says("mirror of A, one stored step up", cell(34.9, 35.0), "ssp585_2050", 0.31534, 0.32302, "same");
says("mirror of B, three stored steps up", cell(34.9, 35.2), "ssp585_2050", 0.31534, 0.33875, "higher");

// 4. A smaller share of STORM's change (2030 SSP1-2.6, k = 0.4): the step is scaled with the change. Adding the whole 0.1 m/s
// after scaling would compare 34.92 m/s with today's 34.9 and say about the same.
says("two stored steps down at k = 0.4", cell(34.9, 34.7), "ssp126_2030", 0.31534, 0.30928, "lower");

// 5. The printed figures still count: damage that changes but prints the same at 3 decimals, though a stored step does not undo it
says("rise too small to print", cell(23, 24), "ssp585_2050", 0.00001, 0.00046, "same");
says("fall too small to print", cell(24, 23), "ssp585_2050", 0.00046, 0.00001, "same");

// 6. Future winds at only some return periods: a missing one adds no change and no step. Shifting the missing ones too would
// lift five of the seven winds by 0.1 m/s and say about the same.
{
  const some = (w) => STORM_RPS.map((rp) => (rp === 100 || rp === 200 ? w : undefined));
  says("future winds at two return periods only, falling", cell(34.9, some(34.6)), "ssp585_2050", 0.31534, 0.31449, "lower");
  says("future winds at two return periods only, rising", cell(34.9, some(35.2)), "ssp585_2050", 0.31534, 0.31624, "higher");
}

// 7. The 12 sample assets
{
  const { run } = await sample();
  const WANT = { P03: "higher", P04: "same", P06: "higher", P07: "lower", P08: "higher" };
  const noted = [];
  for (const a of run.assets) {
    const tc = a.scores.tropical_cyclone;
    for (const v of FUTURE) eq(tc[v].trend === "up", !!tc[v].note?.endsWith(SAID.higher), `c121 ${a.ref} ${v}: the arrow is there exactly when the note says higher`);
    if (!WANT[a.ref]) continue;
    noted.push(a.ref);
    const word = WANT[a.ref];
    for (const v of FUTURE) eq([tc[v].note.endsWith(SAID[word]), tc[v].trend], [true, word === "higher" ? "up" : undefined], `c121 ${a.ref} ${v}: says ${word}`);
  }
  eq([noted, FUTURE.length], [Object.keys(WANT), 18], "c121: the five noted sample sites and their 18 future views");
}
