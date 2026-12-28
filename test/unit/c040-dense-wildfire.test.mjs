// c040: the wildfire words say the burned share is for the land within about 25 km, the popup gives the square's people per
// km2, and in a square of 1500 people per km2 or more at High or Very high the note says that the damage is lowered for density
// and the score is not. Words only: no band, trend or damage figure depends on anything new (Climate/specs c040, Part 1).
import { ok, eq, sample } from "./check.mjs";
import { climateScores, scoreLocation, bandMeasures, wildfireRaised, BAND_MEASURES, HAZARDS, WILDFIRE_DENSE_POPD } from "../../src/hazards.js";
import { cellTip } from "../../src/charts.js";
import { hazardWindow } from "../../src/window.js";
import { assetClass, FLOOD_RPS } from "../../src/impacts.js";
import { GRIDS, Reader } from "../../src/grids.js";
import { HORIZONS } from "../../src/config.js";

const sentence = (n) => `The square averages ${n} people per km2, so much of this burning may be outside the built-up area: the damage is lowered for this, the score is not; a site at the edge of the built-up area can face more`;
const H = (id) => HORIZONS.find((h) => h.id === id);
const cell = (more) => ({ tas_hist: 10, fire_bf: 0.016, fire_yrs: 14, ...more });
const wf = (c, id = "today") => climateScores(c, H(id), ["wildfire"]).wildfire;
const CTX = { cls: assetClass("Office"), region: "AF", vHalf: 70, protRiv: 0, protCoast: 0 };
const dry = () => {
  const fl = { r: {}, c: {} };
  for (const n of GRIDS.flood.layers) { fl.r[n] = FLOOD_RPS.map(() => 0); fl.c[n] = FLOOD_RPS.map(() => 0); }
  return fl;
};

eq(WILDFIRE_DENSE_POPD, 1500, "c040: the density the sentence starts at");

// 1. Today: High and dense gets the sentence, from 1500 (inclusive); under it, or with no population figure, there is no note
for (const popd of [2859, 1500]) {
  const c = cell({ popd }), w = wf(c);
  eq([w.score, w.note, w.trend, wildfireRaised(c, H("today"))], [4, sentence(popd), undefined, 0], `c040: today, ${popd} people per km2: High, the sentence, not raised`);
}
for (const popd of [1499, null, undefined]) eq([wf(cell({ popd })).score, wf(cell({ popd })).note], [4, undefined], `c040: today, ${popd} people per km2: High and no note`);
eq([wf(cell({ popd: 2000, fire_bf: 0.06 })).score, wf(cell({ popd: 2000, fire_bf: 0.06 })).note], [5, sentence(2000)], "c040: a dense square at Very high gets the sentence");
eq([wf(cell({ popd: 10000, fire_bf: 0.0096 })).score, wf(cell({ popd: 10000, fire_bf: 0.0096 })).note], [3, undefined], "c040: a dense square at Medium does not");

// 2. Future views: the sentence follows the view's own band, after the view's note
const miami = (fwi) => cell({ fire_bf: 0.0075, fire_yrs: 6, popd: 1653, fwi_245_2050: fwi });
{
  const up = wf(miami(1.7), "ssp245_2050"), flat = wf(miami(1.2), "ssp245_2050");
  eq([up.score, wildfireRaised(miami(1.7), H("ssp245_2050")), up.trend, up.note], [4, 1, "up", `Raised one band: fire weather days x1.7 on 1995-2014. ${sentence(1653)}`], "c040: raised to High by fire weather: main's note, then the sentence");
  eq([flat.score, wildfireRaised(miami(1.2), H("ssp245_2050")), flat.note], [3, 0, "Fire weather days x1.2 on 1995-2014"], "c040: still Medium: main's note only");
  eq(wf(cell({ popd: 2859, fwi_245_2050: 1.2 }), "ssp245_2050").note, `Fire weather days x1.2 on 1995-2014. ${sentence(2859)}`, "c040: High and not raised: the fire weather note, then the sentence");
  const warm = cell({ fire_bf: 0.006, popd: 2000, tas_d_245_2050: 1.2, spei_hist: 0, spei_245_2050: -0.4 });
  eq([wf(warm, "ssp245_2050").score, wildfireRaised(warm, H("ssp245_2050")), wf(warm, "ssp245_2050").note],
    [4, 2, `Raised one band: +1.2 C warmer and drier (SPEI-12 -0.40). ${sentence(2000)}`], "c040: raised by the warmer-and-drier rule: main's note, then the sentence");
}

// 3. No band, trend, raise, value or text depends on the density
{
  let cells = 0, same = 0;
  for (const bf of [0, 0.0004, 0.0005, 0.0049, 0.005, 0.0149, 0.015, 0.0499, 0.05, 0.2]) for (const fwi of [1.2, 1.7]) for (const id of ["today", "ssp245_2050", "rcp85_2100"]) {
    const k = id === "rcp85_2100" ? "fwi_585_2100" : "fwi_245_2050";
    const seen = (popd) => { const c = cell({ fire_bf: bf, popd, [k]: fwi }), w = wf(c, id); return JSON.stringify([w.score, w.trend, wildfireRaised(c, H(id)), w.value, w.text, w.notes]); };
    for (const popd of [0, 300, 1499, 1500, 2859, 32000]) { cells++; if (seen(popd) === seen(null)) same++; }
  }
  eq([same, cells], [360, 360], "c040: at every density the band, trend, raise, value and text are those of a square with no population figure");
}

// 4. Words and the popup's figure
eq(wf(cell({ popd: 2859 })).text, "1.6% of the land within about 25 km burns in an average year; fires in 14 of 20 years", "c040: the text says what the share is of");
eq(HAZARDS.find((z) => z.id === "wildfire").measure, "Average share of the land within about 25 km (the 2 x 2 GFED5 0.25 degree cells round the square, about 0.5 degree) burnt each year by non-agricultural fires, 2001 to 2020", "c040: the measure");
eq(Object.values(BAND_MEASURES).flat().filter((m) => m.omitNull).map((m) => m.key), ["people"], "c040: only the people figure may be left out of a popup");
{
  const legend = HAZARDS.find((z) => z.id === "wildfire").bands;
  const popup = (popd) => {
    const m = bandMeasures(cell({ popd }), H("today"), "wildfire");
    const reply = { measures: BAND_MEASURES.wildfire, legend, fixed: { burnt: [m.burnt], fire_years: [m.fire_years], people: [m.people] }, views: { today: { bands: "4", raised: "0" } } };
    return [m.people, cellTip(reply, 0, "today", { bands: [null, "Very low", "Low", "Medium", "High", "Very high"], view: "Today" })];
  };
  const start = "High: 1.5% to 5% a year. 1.6% of the land within about 25 km burnt in an average year; fires in 14 of 20 years";
  eq(popup(2859), [2859, `${start}; 2859 people per km2 on average in the square. Today.`], "c040: the popup prints the square's people per km2");
  eq(popup(0), [0, `${start}; 0 people per km2 on average in the square. Today.`], "c040: nobody living there is a figure, and prints");
  eq(popup(null), [null, `${start}. Today.`], "c040: with no population figure the popup has no people clause and no 'no data'");
}

// 5. scoreLocation carries the same score and note as climateScores, and the damage is what it was: burned share x density damping
// x fire weather ratio, x 11% loss given fire
for (const [c, id, ratio] of [[cell({ popd: 2859 }), "today", 1], [cell({ popd: 1500 }), "today", 1], [cell({ popd: 1499 }), "today", 1], [cell({ popd: null }), "today", 1],
  [miami(1.7), "ssp245_2050", 1.7], [miami(1.2), "ssp245_2050", 1.2]]) {
  const got = scoreLocation(c, dry(), {}, {}, CTX).wildfire[id], want = wf(c, id), damp = c.popd != null ? 1 / (1 + c.popd / 300) : 1, bp = c.fire_bf * damp * ratio;
  eq([got.score, got.note], [want.score, want.note], `c040: ${id}, popd ${c.popd}: scoreLocation's score and note are climateScores'`);
  eq([got.impact.bp.toPrecision(12), got.impact.ead.toPrecision(12), got.impact.urban_factor], [bp.toPrecision(12), (bp * 0.11).toPrecision(12), Math.round(damp * 100) / 100], `c040: ${id}, popd ${c.popd}: the damage is unchanged`);
}
{
  const lagos = scoreLocation(cell({ popd: 2859 }), dry(), {}, {}, CTX).wildfire.today.impact;
  eq([lagos.bp.toPrecision(4), lagos.ead.toPrecision(4), lagos.urban_factor], ["0.001519", "0.0001671", 0.09], "c040: the Lagos worked example's damage");
}

// 6. At the sample assets: Lagos stays High in every view and says why; Miami's two raised 2100 views say it too; no other asset does
{
  const { env, A } = await sample();
  const views = HORIZONS.map((h) => h.id);
  eq(views.map((v) => A.P09.scores.wildfire[v].score).join(""), "4".repeat(19), "c040: Lagos is High in all 19 views, as before");
  ok(views.every((v) => A.P09.scores.wildfire[v].note.endsWith(sentence(2859))), "c040: Lagos carries the sentence in all 19 views");
  eq(A.P09.scores.wildfire.today.note, sentence(2859), "c040: Lagos today: the sentence alone");
  const raised = views.filter((v) => A.P03.scores.wildfire[v].score >= 4);
  eq(raised, ["ssp585_2100", "rcp85_2100"], "c040: Miami is High in two views, as before");
  for (const v of views) eq((A.P03.scores.wildfire[v].note || "").includes(sentence(1653)), raised.includes(v), `c040: Miami ${v}: the sentence only where the view is High`);
  eq(A.P03.scores.wildfire.ssp585_2100.note, `Raised one band: fire weather days x1.65 on 1995-2014. ${sentence(1653)}`, "c040: Miami at 2100 under SSP5-8.5");
  const others = Object.values(A).filter((a) => a.scores && a.ref !== "P09" && a.ref !== "P03");
  eq([others.length, others.filter((a) => views.some((v) => (a.scores.wildfire[v]?.note || "").includes("people per km2"))).map((a) => a.ref)], [10, []], "c040: no other sample asset gets the sentence");

  const loc = A.P09.location, win = await hazardWindow(new Reader(env), loc.latitude, loc.longitude, "wildfire", ["today"]), mid = (win.n * win.n - 1) / 2;
  eq(cellTip(win, mid, "today", { bands: [null, "Very low", "Low", "Medium", "High", "Very high"], view: "Today" }),
    "High: 1.5% to 5% a year. 1.6% of the land within about 25 km burnt in an average year; fires in 14 of 20 years; 2859 people per km2 on average in the square. Today.", "c040: the map popup at Lagos");
  eq(win.notes.today, [`At the asset's square: ${sentence(2859)}`], "c040: the map's note at Lagos");
}
