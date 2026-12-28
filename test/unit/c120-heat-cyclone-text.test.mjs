// c120: extreme heat's text prints the two counts that set its band (days above 35 C and days with a heat index of 39 C or more), cut
// toward zero as the map's popup prints them (heatDays(), which is printed()), and its `value` is the higher of the two. The cyclone text
// prints the three storm rates a year as the popup does (toward zero to two decimals, "under 0.01" below that), and its `value` is cut the
// same way. No score changes: the score still bands the unrounded counts and the stored rates.
//
// Why: the heat text printed days above 35 C and days with a heat index of 35 C or more, but the band is set by the higher of days above
// 35 C and days with a heat index of 39 C or more, so in 12.4% of heat square-views the text printed no figure that set the band. The cyclone
// text, "about 1 in N years", read as band 5's words (once in 4 years) for 11 hurricane passes in 45 seasons (0.244 a year), a band 4.
//
// Out of this item, so not tested here: the fire weather ratio note (wildfireOf) and the cyclone note (c121).
import { HORIZONS } from "../../src/config.js";
import { Reader } from "../../src/grids.js";
import { climateOf, climateScores, bandMeasures, heatDays, toward0, BAND_CUTS, BAND_MEASURES } from "../../src/hazards.js";
import { figureText } from "../../src/charts.js";
import { FIGURES } from "../../src/report.js";
import { appHtml } from "../../src/tool.js";
import { ok, eq, sample } from "./check.mjs";

const SSP = HORIZONS.find((h) => h.id === "ssp245_2050"), RCP = HORIZONS.find((h) => h.id === "rcp85_2050"), TODAY = HORIZONS.find((h) => h.id === "today");
const synth = (more) => ({ tas_hist: 10, ...more });
const band = (v, cuts) => 1 + cuts.filter((c) => v >= c).length;                 // the score's own rule, written out here
const INF = Infinity;
const HEAT_WORDS = [[0, 1], [2, 9], [10, 29], [30, 59], [60, INF]];                // the heat bands' words in whole days (src/hazards.js, `bands` of extreme_heat)
const heatBand = (v) => band(v, BAND_CUTS.extreme_heat);

// Each sweep ends in one eq on the count of misses, which must be 0, and on the count of cells it ran (`run` returns it); `first` names the
// first miss.
const sweep = (name, want, run) => {
  let n = 0, miss = 0, first = null;
  const cells = run((cond, at) => { n++; if (!cond) { miss++; first ??= at; } });
  eq([miss, cells, n > 0, first], [0, want, true, null], name);
};

// ---------------------------------------------------------------- extreme heat
const firstFigure = (t) => Number(t.match(/^(\d+) days? a year above 35 C/)?.[1]);
const indexFigure = (t) => { const m = t.match(/; (\d+) with a heat index of 39 C or more/); return m ? Number(m[1]) : null; };
const bracketFigure = (t) => { const m = t.match(/\((\d+) above 35 C in 1995-2014\)/); return m ? Number(m[1]) : null; };
const futureCell = (hd, hi) => synth({ hd35_hist: hd ?? undefined, ...(hd == null ? {} : { hd35_245_2050: hd }), ...(hi == null ? {} : { hi39_245_2050: hi }) });
const todayCell = (hd, hi) => synth({ ...(hd == null ? {} : { hd35_hist: hd }), ...(hi == null ? {} : { hi39_hist: hi }) });

// What must hold for one cell and view: the score, `value`, the text, the popup and the band's words agree. The counts are read as
// climateOf gives them, so the same relations hold for a sum that lands a hair off a cut (an RCP view), with or without c137.
function heatCell(cell, h, check, at) {
  const cl = climateOf(cell, h), hd = cl.hd35 ?? null, hi = cl.hi39 ?? null;
  const sc = climateScores(cell, h, ["extreme_heat"]).extreme_heat;
  if (hd == null && hi == null) { check(sc === null, `${at}: no heat count, no score`); return; }
  const m = bandMeasures(cell, h, "extreme_heat"), t = sc.text, f1 = firstFigure(t), idx = indexFigure(t), x = hd ?? 0;
  const [lo, hiWord] = HEAT_WORDS[sc.score - 1];
  check(sc.score === Math.max(heatBand(x), heatBand(hi ?? 0)), `${at}: the score is the band of the unrounded counts (${sc.score})`);
  check(sc.value === m.days, `${at}: value ${sc.value} is not the popup's ${m.days}`);
  check(heatBand(sc.value) === sc.score, `${at}: value ${sc.value} is band ${heatBand(sc.value)}, the score is ${sc.score}`);
  check(sc.value >= lo && sc.value <= hiWord, `${at}: value ${sc.value} is outside band ${sc.score}'s words (${lo} to ${hiWord})`);
  check(f1 === heatDays(hd), `${at}: the text's first figure is ${f1}, want ${heatDays(hd)}`);
  check(f1 <= x + 1e-9 && x - f1 <= 1 + 1e-9 && heatBand(f1) === heatBand(x), `${at}: the first figure ${f1} is not the count ${x} cut toward zero within its band`);
  check(hi == null ? idx === null : idx === heatDays(hi), `${at}: the heat index figure is ${idx}, want ${hi == null ? "none" : heatDays(hi)}`);
  if (hi != null) check(idx <= hi + 1e-9 && hi - idx <= 1 + 1e-9 && heatBand(idx) === heatBand(hi), `${at}: the heat index figure ${idx} is not the count ${hi} cut toward zero within its band`);
  check(Math.max(f1, idx ?? 0) === sc.value, `${at}: the larger figure in the text (${Math.max(f1, idx ?? 0)}) is not value ${sc.value}`);
  check(t.startsWith(`${f1} ${f1 === 1 ? "day" : "days"} a year above 35 C`), `${at}: "day" and "days" for ${f1}`);
  check(!t.includes("heat index of 35 C"), `${at}: the text still prints the heat index of 35 C`);
  if (h.family) {
    const hist = cell.hd35_hist, br = bracketFigure(t);
    check(hist == null ? br === null : br === firstFigure(climateScores(todayCell(hist, null), TODAY, ["extreme_heat"]).extreme_heat.text), `${at}: the 1995-2014 figure ${br} is not Today's first figure for ${hist}`);
  } else check(bracketFigure(t) === null, `${at}: Today's text has no 1995-2014 bracket`);
}

// 1. The sweep: each cut of the heat bands (2, 10, 30, 60) for days above 35 C and for days with a heat index of 39 C or more (the two
// cuts may differ), at the offsets of the spec, plus a hair under the cut (the step back that printed() makes), for an SSP view and Today.
const OFFS = [-1, -0.6, -0.5, -0.4, -0.1, -1e-9, -1e-12, 0, 0.1, 0.5, 0.9];
const CUTS = BAND_CUTS.extreme_heat;
sweep("heat sweep, SSP view: score, value, text, popup and band words agree (4 cuts x 4 cuts x 11 offsets x 11 offsets)", 4 * 4 * 11 * 11, (check) => {
  let cells = 0;
  for (const c1 of CUTS) for (const c2 of CUTS) for (const k1 of OFFS) for (const k2 of OFFS) {
    const hd = c1 + k1, hi = c2 + k2;
    heatCell(futureCell(hd, hi), SSP, check, `SSP hd35 ${hd}, hi39 ${hi}`);
    cells++;
  }
  return cells;
});
sweep("heat sweep, Today: score, value, text, popup and band words agree (4 cuts x 4 cuts x 11 offsets x 11 offsets)", 4 * 4 * 11 * 11, (check) => {
  let cells = 0;
  for (const c1 of CUTS) for (const c2 of CUTS) for (const k1 of OFFS) for (const k2 of OFFS) {
    const hd = c1 + k1, hi = c2 + k2;
    heatCell(todayCell(hd, hi), TODAY, check, `Today hd35 ${hd}, hi39 ${hi}`);
    cells++;
  }
  return cells;
});
// One count absent: with no heat index count the clause is left out, and with no count above 35 C the text still starts "0 days".
sweep("heat sweep, one count absent: the heat index clause is left out, and a missing 35 C count prints 0 days", 4 * 11 * 2 * 2, (check) => {
  let cells = 0;
  for (const c of CUTS) for (const k of OFFS) for (const view of [SSP, TODAY]) {
    const x = c + k, mk = view === SSP ? futureCell : todayCell;
    heatCell(mk(x, null), view, check, `${view.id} hd35 ${x}, no hi39`);
    heatCell(mk(null, x), view, check, `${view.id} no hd35, hi39 ${x}`);
    cells += 2;
  }
  return cells;
});
eq([climateScores(todayCell(null, null), TODAY, ["extreme_heat"]).extreme_heat, climateScores(futureCell(null, null), SSP, ["extreme_heat"]).extreme_heat], [null, null], "heat: a cell with neither count has no heat score");

// "1 day" is singular, and nothing else is: 0, 1, 1.9, 2.
for (const [x, want] of [[0, "0 days a year above 35 C"], [1, "1 day a year above 35 C"], [1.9, "1 day a year above 35 C"], [2, "2 days a year above 35 C"]]) {
  ok(climateScores(todayCell(x, 0), TODAY, ["extreme_heat"]).extreme_heat.text.startsWith(want), `heat: ${x} days above 35 C reads "${want}"`);
}

// 2. An RCP sum at a cut (the c137 worked example 3, and the cells either side): only the relations, which hold with or without c137.
heatCell(synth({ hd35_hist: 2.3, hd35_d_r85_2050: -0.3 }), RCP, (cond, at) => ok(cond, at), "RCP 2.3 less 0.3");
sweep("heat, RCP sums at and next to each cut: score, value, text and popup agree (4 cuts x 101 baselines x 7 changes)", 4 * 101 * 7, (check) => {
  let cells = 0;
  for (const cut of CUTS) for (let b = 0; b <= 700; b += 7) for (let j = -3; j <= 3; j++) {
    const d = cut * 10 - b + j;                                                   // tenths of a day: the sum is the cut, and three tenths either side
    heatCell(synth({ hd35_hist: b / 10, hd35_d_r85_2050: d / 10 }), RCP, check, `RCP ${b / 10} + ${d / 10}`);
    cells++;
  }
  return cells;
});

// 3. At the 12 sample assets, in all 19 views: the table's figures are the popup's and the band's.
const { env, run, A } = await sample();
const reader = new Reader(env);
{
  let n = 0, bad = [];
  for (const a of run.assets) {
    if (!a.scores) continue;
    const c = await reader.point("clim", a.location.latitude, a.location.longitude);
    for (const h of HORIZONS) {
      const s = a.scores.extreme_heat[h.id];
      if (!s) continue;
      n++;
      const m = bandMeasures(c, h, "extreme_heat"), imp = s.impact, f1 = firstFigure(s.text), idx = indexFigure(s.text), miss = [];     // the impact keeps zeros here (slimScores drops them)
      if (s.value !== m.days) miss.push(`value ${s.value}, popup ${m.days}`);
      if (heatBand(s.value) !== s.score) miss.push(`value ${s.value} is band ${heatBand(s.value)}, score ${s.score}`);
      if (f1 !== heatDays(imp.hd35 ?? 0)) miss.push(`first figure ${f1}, impact.hd35 ${imp.hd35}`);
      if (idx !== (imp.hi39 == null ? null : heatDays(imp.hi39))) miss.push(`heat index figure ${idx}, impact.hi39 ${imp.hi39}`);
      if (Math.max(f1, idx ?? 0) !== s.value) miss.push(`larger figure ${Math.max(f1, idx ?? 0)}, value ${s.value}`);
      if (miss.length) bad.push(`${a.ref} ${h.id}: ${miss.join("; ")}`);
    }
  }
  eq([bad.slice(0, 3), n], [[], 12 * 19], `heat at the 12 sample assets: the text's figures, value and popup agree in every view (${bad.length} misses)`);
}
{
  // worked examples 1 and 2, at 2050 SSP5-8.5. If a data change moves them, the build notes of the item that moved them say so.
  const p03 = A.P03.scores.extreme_heat.ssp585_2050, p07 = A.P07.scores.extreme_heat.ssp585_2050;
  eq([p03.score, p03.value, p03.text], [2, 4, "0 days a year above 35 C; 4 with a heat index of 39 C or more (0 above 35 C in 1995-2014); today's count above 35 C is for a 25 km square and can be lower than at a weather station there: check the national weather service's record"], "heat, Miami 2050 SSP5-8.5: band 2, value 4, the text prints the 4 days that set it");
  eq([p07.score, p07.value, p07.text], [5, 88, "40 days a year above 35 C; 88 with a heat index of 39 C or more (15 above 35 C in 1995-2014)"], "heat, Dhaka 2050 SSP5-8.5: band 5, value 88 (it was 41), the text prints the 88 days that set it");
  eq(FIGURES.extreme_heat.slice(0, 4).map((col) => col.fmt(col.get(p07, A.P07))), ["40", "88", "262 / 0", "262"], "heat, Dhaka 2050 SSP5-8.5: the hazard PDF's figures are cut toward zero (days above 35 C, heat index days, 30 / 40 C, tropical nights)");
  const card = appHtml("https://x");
  ok(card.includes("Math.floor(m.hd30 + 1e-9)") && card.includes("Math.floor((m.hd35 || 0) + 1e-9)") && card.includes("Math.floor((m.hd40 || 0) + 1e-9)") && card.includes("Math.floor(m.tr + 1e-9)"),
    "the card's detail line cuts the four heat counts toward zero");
}

// ---------------------------------------------------------------- tropical cyclones
const TC_CUTS = { tc34: [0.02, 0.2], tc64: [0.03, 0.1, 0.25], tc96: [0.02, 0.05] };
const tcScore = (tc34, tc64, tc96) => (tc96 >= 0.05 || tc64 >= 0.25 ? 5 : tc64 >= 0.1 || tc96 >= 0.02 ? 4 : tc64 >= 0.03 || tc34 >= 0.2 ? 3 : tc34 >= 0.02 ? 2 : 1);   // main's rule, written out
const RATE = "(under 0\\.01|\\d+\\.\\d\\d)";
const ratesIn = (t) => ({
  tc64: t.match(new RegExp(`within 100 km ${RATE} times a year in 1980 to 2024; tropical storms`))?.[1] ?? null,
  tc34: (t.match(new RegExp(`; tropical storms ${RATE} a year`)) ?? t.match(new RegExp(`^Tropical storms \\(34 kt\\+\\) passed within 100 km ${RATE} times a year in 1980 to 2024`)))?.[1] ?? null,
  tc96: t.match(new RegExp(`major storms \\(96 kt\\+\\) ${RATE} a year`))?.[1] ?? null,
});
const popup = (key, x) => figureText(BAND_MEASURES.tropical_cyclone.find((m) => m.key === key), x);   // what the map's popup prints
const asNumber = (s) => (s === null ? null : s === "under 0.01" ? 0 : Number(s));

// What must hold for one cell: the score is main's, each rate in the text is the popup's, `value` is the hurricane rate cut toward zero,
// and each printed rate is on the same side of every cut as the stored rate.
function cycloneCell(cell, check, at) {
  const { tc34, tc64, tc96 } = cell;
  const sc = climateScores(cell, SSP, ["tropical_cyclone"]).tropical_cyclone, m = bandMeasures(cell, SSP, "tropical_cyclone"), got = ratesIn(sc.text);
  check(sc.score === tcScore(tc34, tc64, tc96), `${at}: the score is main's rule (${sc.score})`);
  check(sc.value === toward0(tc64, 2) && sc.value <= tc64 && tc64 - sc.value < 0.01 + 1e-9, `${at}: value ${sc.value} is not the hurricane rate ${tc64} cut toward zero`);
  if (tc64 > 0) {
    check(got.tc64 === popup("tc64", m.tc64) && got.tc34 === popup("tc34", m.tc34), `${at}: the text's rates ${JSON.stringify(got)} are not the popup's (${popup("tc64", m.tc64)}, ${popup("tc34", m.tc34)})`);
    check(got.tc96 === (tc96 > 0 ? popup("tc96", m.tc96) : null), `${at}: the major storm rate (${got.tc96}) is there exactly when tc96 > 0`);
  } else if (tc34 > 0) {
    check(got.tc34 === popup("tc34", m.tc34) && got.tc64 === null && got.tc96 === null, `${at}: the tropical storm only text ${JSON.stringify(got)}`);
  } else check(sc.text.startsWith("No tropical storm passed within 100 km in 1980 to 2024") && got.tc34 === null, `${at}: no storm text`);
  check(sc.text.includes("major storms (96 kt+)") === (tc64 > 0 && tc96 > 0), `${at}: the major storm clause appears exactly when tc96 > 0`);
  check(!/about 1 in \d+ years/.test(sc.text), `${at}: the text still says "about 1 in N years"`);
  for (const [key, x] of [["tc34", tc34], ["tc64", tc64], ["tc96", tc96]]) {
    const p = asNumber(got[key]);
    if (p === null) continue;
    for (const cut of TC_CUTS[key]) check((p >= cut) === (x >= cut), `${at}: ${key} ${x} prints ${got[key]}, on the other side of ${cut}`);
  }
}

// 4. The cyclone grid: every stored rate is a whole number of storms over the 45 seasons 1980 to 2024, stored at 0.001.
const stored = (n) => Math.round((n * 1000) / 45) / 1000;
sweep("cyclone grid: score, rates, value and the cuts agree for every n34 >= n64 >= n96 from 0 to 60 storms in 45 seasons (39,711 cells)", (61 * 62 * 63) / 6, (check) => {
  let cells = 0;
  for (let n34 = 0; n34 <= 60; n34++) for (let n64 = 0; n64 <= n34; n64++) for (let n96 = 0; n96 <= n64; n96++) {
    cycloneCell(synth({ tc34: stored(n34), tc64: stored(n64), tc96: stored(n96), tcmax: 100 }), check, `storms ${n34}, ${n64}, ${n96}`);
    cells++;
  }
  return cells;
});
{
  // worked example 7: 11 hurricane passes in 45 seasons is 0.244 a year, band 4. It printed "about 1 in 4 years", which is band 5's words.
  const c = synth({ tc34: stored(24), tc64: stored(11), tc96: 0, tcmax: 90 }), s = climateScores(c, SSP, ["tropical_cyclone"]).tropical_cyclone;
  eq([c.tc64, s.score, s.value, s.text], [0.244, 4, 0.24, "Hurricane or typhoon-force winds (64 kt+) passed within 100 km 0.24 times a year in 1980 to 2024; tropical storms 0.53 a year; strongest recorded 90 kt"],
    "cyclone: 11 hurricane passes in 45 seasons print 0.24 times a year, band 4");
  const tiny = climateScores(synth({ tc34: 0.005, tc64: 0, tc96: 0, tcmax: 20 }), SSP, ["tropical_cyclone"]).tropical_cyclone;
  eq([tiny.score, tiny.value, tiny.text], [1, 0, "Tropical storms (34 kt+) passed within 100 km under 0.01 times a year in 1980 to 2024"], "cyclone: a tropical storm rate of 0.005 prints under 0.01");
  const none = climateScores(synth({ tc34: 0, tc64: 0, tc96: 0, tcmax: 0 }), SSP, ["tropical_cyclone"]).tropical_cyclone;
  eq([none.score, none.value, none.text], [1, 0, "No tropical storm passed within 100 km in 1980 to 2024"], "cyclone: no storm keeps its text");
  eq(climateScores(synth({}), SSP, ["tropical_cyclone"]).tropical_cyclone, null, "cyclone: a cell with no cyclone layer has no cyclone score");
}

// 5. At the 12 sample assets, in all 19 views: the text's rates are the popup's, and `value` is the popup's hurricane rate.
{
  let n = 0, withStorms = 0, bad = [];
  for (const a of run.assets) {
    if (!a.scores) continue;
    const c = await reader.point("clim", a.location.latitude, a.location.longitude);
    for (const h of HORIZONS) {
      const s = a.scores.tropical_cyclone[h.id];
      if (!s) continue;
      n++;
      const m = bandMeasures(c, h, "tropical_cyclone"), got = ratesIn(s.text), miss = [];
      if (c.tc34 > 0) withStorms++;
      if (s.value !== asNumber(popup("tc64", m.tc64))) miss.push(`value ${s.value}, popup ${popup("tc64", m.tc64)}`);
      if (c.tc64 > 0 && (got.tc64 !== popup("tc64", m.tc64) || got.tc34 !== popup("tc34", m.tc34))) miss.push(`rates ${JSON.stringify(got)}`);
      if (c.tc64 > 0 && got.tc96 !== (c.tc96 > 0 ? popup("tc96", m.tc96) : null)) miss.push(`major ${got.tc96}`);
      if (miss.length) bad.push(`${a.ref} ${h.id}: ${miss.join("; ")}`);
    }
  }
  eq([bad.slice(0, 3), n, withStorms > 0], [[], 12 * 19, true], `cyclone at the 12 sample assets: the text's rates and value are the popup's in every view (${bad.length} misses)`);
  const p03 = A.P03.scores.tropical_cyclone.ssp585_2050;
  eq([p03.score, p03.value, p03.text], [4, 0.11, "Hurricane or typhoon-force winds (64 kt+) passed within 100 km 0.11 times a year in 1980 to 2024; tropical storms 0.33 a year; major storms (96 kt+) 0.04 a year; strongest recorded 145 kt"],
    "cyclone, Miami: band 4, 0.11 hurricane passes a year, with the major storm rate that main does not print");
}
