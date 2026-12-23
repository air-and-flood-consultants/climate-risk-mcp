// c038: cyclone damage stops at STORM's own change (k at most 1), and the cyclone note follows the damage. Tests 1 to 7 of the spec's
// test plan (Climate/specs/c038-cyclone-damage-stop-stretching-storm-mid/SPEC.md); test 8 is the existing Miami check in test/unit.mjs.
import { sample, ok, eq } from "./check.mjs";
import { scoreLocation, climateScores } from "../../src/hazards.js";
import { Reader, GRIDS } from "../../src/grids.js";
import { hazardWindow } from "../../src/window.js";
import { STORM_RPS, FLOOD_RPS, assetClass } from "../../src/impacts.js";
import { HORIZONS, HORIZON } from "../../src/config.js";

const r3 = (v) => Math.round(v * 1000) / 1000;
const SCORE_HELD = "Score held at today's.";
const USES = `${SCORE_HELD} Damage uses STORM's high-emissions 2015-2050 winds, scaled by global warming up to STORM's own change and held there`;
const CAPPED = ["ssp585_2100", "ssp245_2100", "rcp85_2100", "rcp45_2100"];
const FUTURE = HORIZONS.filter((h) => h.family).map((h) => h.id);

// A land cell with STORM winds `hist` (present) and `fut` (STORM's future run) at every return period; `fut` undefined leaves the
// future winds out. tc34 sets the IBTrACS score (0.5: score 3; 0.01: score 1); tc64 and tc96 are 0 so that cyclone() gives a value.
const cell = (hist, fut, tc34 = 0.5) => {
  const c = { tas_hist: 15, tc34, tc64: 0, tc96: 0 };
  for (const rp of STORM_RPS) { c[`storm_${rp}_hist`] = hist; if (fut !== undefined) c[`storm_${rp}_fut`] = fut; }
  return c;
};
// Industrial, North Indian (Eberenz et al. v_half 70.8 m/s): the Dhaka setting of the spec's worked examples
const CTX = { cls: assetClass("Industrial"), region: "AS", vHalf: 70.8, protRiv: 0, protCoast: 0 };
const dry = () => {
  const fl = { r: {}, c: {} };
  for (const n of GRIDS.flood.layers) { fl.r[n] = FLOOD_RPS.map(() => 0); fl.c[n] = FLOOD_RPS.map(() => 0); }
  return fl;
};
const screen = (c) => scoreLocation(c, dry(), {}, {}, CTX).tropical_cyclone;
const pct = (o) => r3(100 * o.impact.ead);                  // the cyclone expected annual damage as a percentage, to 3 decimals

// 1. A site where STORM's winds fall (40 to 30 m/s at every return period): the change stops at STORM's own
{
  const tc = screen(cell(40, 30));
  for (const v of CAPPED) eq(tc[v].impact.w100, 30, `falling site: ${v} wind is STORM's own 30 m/s, not stretched past it`);
  for (const v of CAPPED) eq(tc[v].impact, tc.ssp585_2050.impact, `falling site: ${v} impact equals SSP5-8.5 2050's`);
  eq(tc.ssp245_2050.impact.w100, 32.7, "falling site: SSP2-4.5 2050 is below the cap (k 0.733): 32.667 m/s");
  eq(tc.ssp126_2100.impact.w100, 34, "falling site: SSP1-2.6 2100 is below the cap (k 0.6): 34 m/s");
  eq([pct(tc.today), pct(tc.ssp585_2100)], [2.326, 0.192], "falling site: damage a year today 2.326% and at 2100 SSP5-8.5 0.192% (worked example 2)");
  ok(tc.ssp585_2100.impact.ead > 0, "falling site: 2100 damage is not driven to zero (the stretched fall gave 0)");
  eq(tc.ssp585_2100.trend, undefined, "falling site: no up arrow at 2100 SSP5-8.5");
  eq(tc.ssp585_2100.note, `${USES}; STORM's winds give lower cyclone damage here than today`, "falling site: the note says lower");
  eq([tc.today.trend, tc.today.note], [undefined, undefined], "falling site: today carries neither trend nor note");
}

// 2. A site where STORM's winds rise (30 to 40 m/s): 2100 is no longer 2.333 times STORM's change
{
  const tc = screen(cell(30, 40));
  for (const v of CAPPED) eq(tc[v].impact.w100, 40, `rising site: ${v} wind is STORM's own 40 m/s, not 53.3`);
  eq([pct(tc.today), pct(tc.ssp585_2100)], [0.192, 2.326], "rising site: damage a year today 0.192% and at 2100 SSP5-8.5 2.326%, not 9.503% (worked example 3)");
  eq(tc.ssp585_2100.trend, "up", "rising site: the up arrow stays");
  eq(tc.ssp585_2100.note, `${USES}; STORM's winds give higher cyclone damage here than today`, "rising site: the note says higher");
  eq(Object.keys(tc.ssp585_2100), ["score", "value", "text", "impact", "trend", "note", "notes"], "rising site: keys in order, trend then note, then the stand-in flag (c018)");
}

// 3. No STORM winds at the site, and present winds with no STORM future winds
{
  const tc = screen(cell(0, 40));
  for (const v of FUTURE) {
    eq([tc[v].trend, tc[v].note], [undefined, `${SCORE_HELD} STORM gives no cyclone winds at this site, so cyclone damage is not estimated here`], `no STORM winds: ${v} has the no-winds note and no trend`);
    eq(tc[v].impact.ead, 0, `no STORM winds: ${v} damage is 0`);
  }
  const nf = screen(cell(40, undefined));
  for (const v of FUTURE) {
    eq([nf[v].trend, nf[v].note], [undefined, `${SCORE_HELD} STORM has no future winds at this site, so cyclone damage uses today's winds`], `no STORM future winds: ${v} says so`);
    eq(nf[v].impact, nf.today.impact, `no STORM future winds: ${v} damage is today's`);
  }
}

// 4. Damage the same as today, and views with an IBTrACS score of 1
{
  const same = screen(cell(40, 40));
  for (const v of FUTURE) eq([same[v].trend, same[v].note], [undefined, `${USES}; STORM's winds give about the same cyclone damage here as today`], `no change in STORM: ${v} says about the same`);
  const below = screen(cell(20, 22));                       // 22 / 0.88 = 25 m/s, under the 25.7 m/s threshold: damage 0 before and after
  eq([below.today.impact.ead, below.ssp585_2100.impact.ead, below.ssp585_2100.trend, below.ssp585_2100.note.endsWith("about the same cyclone damage here as today")], [0, 0, undefined, true],
    "winds change but both views are below the damage threshold: about the same");
  const low = screen(cell(40, 30, 0.01));
  eq([low.today.score, low.ssp585_2100.score], [1, 1], "score 1: the IBTrACS score is 1");
  for (const h of HORIZONS) eq([low[h.id].trend, low[h.id].note], [undefined, undefined], `score 1: ${h.id} carries neither trend nor note`);
}

// 5 and 6. The 12 sample assets
const { env, run } = await sample();
{
  for (const a of run.assets) {
    const tc = a.scores.tropical_cyclone;
    if (!tc) continue;
    eq([tc.today.trend, tc.today.note], [undefined, undefined], `${a.ref}: today carries neither trend nor note`);
    for (const v of CAPPED) {
      ok(Math.abs(tc[v].impact.ead - tc.ssp585_2050.impact.ead) * 100 <= 1e-12, `${a.ref}: ${v} cyclone ead_pct equals SSP5-8.5 2050's (within 1e-12)`);
      eq(tc[v].impact, tc.ssp585_2050.impact, `${a.ref}: ${v} impact (damage, downtime, w100, dr100) equals SSP5-8.5 2050's`);
    }
  }
  // Dhaka: 0.046% a year at 2050 SSP5-8.5 on 17 Dec 2026 (0.046% on 8 Dec), against 0.00085% when 2100 was stretched
  const P07 = run.assets.find((a) => a.ref === "P07").scores.tropical_cyclone;
  ok(P07.ssp585_2100.impact.ead * 100 > 0.01, `P07 Dhaka: cyclone damage at 2100 SSP5-8.5 is ${(P07.ssp585_2100.impact.ead * 100).toPrecision(3)}% a year, above 0.01%`);
  eq([P07.ssp585_2100.trend, P07.ssp585_2100.note.endsWith("lower cyclone damage here than today")], [undefined, true], "P07 Dhaka: no up arrow, and the note says lower");
}

// 7. climateScores gives no trend and no note; the map squares' cyclone notes are unchanged
{
  const c = cell(40, 30);
  const out = climateScores(c, HORIZON.ssp585_2100, ["tropical_cyclone"]).tropical_cyclone;
  eq([out.trend, out.note, out.score], [undefined, undefined, 3], "climateScores: a cyclone cell at a future view has a score and no trend or note");
  eq(climateScores(c, HORIZON.today, ["tropical_cyclone"]).tropical_cyclone, out, "climateScores: the same at today and at 2100");
  const P03 = run.assets.find((a) => a.ref === "P03").location;
  const win = await hazardWindow(new Reader(env), P03.latitude, P03.longitude, "tropical_cyclone", ["today", "ssp585_2100"]);
  eq([win.notes.today, win.notes.ssp585_2100], [[], ["Score held at today's: the squares show 1980 to 2024 storms in every view"]], "hazardWindow: the map squares' cyclone notes are unchanged");
  ok(win.source.endsWith("up to STORM's own change and held there"), "hazardWindow: the cyclone source text says the change is held at STORM's own");
}
