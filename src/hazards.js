// Hazard metrics, scores and impacts for one location, today and for every scenario family, scenario and horizon (v2).
// Scores use the same five bands for every hazard (1 Very low ... 5 Very high). Impacts (damage, downtime, days
// affected) come from impacts.js. The thresholds and mappings below are the whole method.
import { HORIZONS, SCENARIOS, WARMING } from "./config.js";
import { FLOOD_RPS, STORM_RPS, floodImpact, windImpact, heatImpact, fireImpact } from "./impacts.js";

const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;
const pct = (v) => `${v >= 0 ? "+" : ""}${Math.round(v)}%`;
const signed = (v, d = 1) => `${v >= 0 ? "+" : ""}${v.toFixed(d)}`;
const band = (v, cuts) => { let s = 1; for (const c of cuts) if (v >= c) s++; return s; }; // cuts ascending, 4 of them
const perYear = (r) => (r > 0 && r < 0.01 ? "under 0.01" : toward0(r, 2).toFixed(2));   // a storm rate as the map's popup prints it (c120)

export const HAZARDS = [
  {
    id: "river_flood", label: "River flooding", short: "River flood", type: "acute",
    measure: "Depth of a 1-in-100-year (1% a year) river flood at the asset, 90 m grid (1 km where the 90 m map is not used)",
    bands: ["Not in the mapped flood area and none within about 1 km (smaller rivers and streams are not mapped)", "Flood area within about 1 km", "Up to 0.5 m deep", "0.5 to 1.5 m deep", "1.5 m or deeper"],
    impact: "Expected annual damage from depths at return periods of 2 to 1000 years (JRC depth-damage curves), after the local flood protection standard (FLOPROS); downtime from FEMA Hazus restoration times",
    source: "JRC/CEMS global river flood hazard maps v2.1.2 (90 m, present climate) where the 90 m map is used, else WRI Aqueduct Floods v2 (1980 baseline); change to 2030, 2050 and 2080 under RCP4.5 and RCP8.5 from WRI Aqueduct Floods v2, median of five climate models",
  },
  {
    id: "coastal_flood", label: "Coastal flooding", short: "Coastal flood", type: "acute",
    measure: "Depth of a 1-in-100-year (1% a year) coastal flood at the asset, 1 km grid, read from the asset's square and those touching it",
    bands: ["Not in the mapped flood area and none within about 1 km (the 1 km map can miss low built-up coasts)", "Flood area within about 1 km", "Up to 0.5 m deep", "0.5 to 1.5 m deep", "1.5 m or deeper"],
    impact: "Expected annual damage from depths at return periods of 2 to 1000 years (JRC depth-damage curves), after the coastal protection standard where FLOPROS gives one (design or policy layers, for the area or within 0.75 degree; otherwise none); the figure without defences is in the card's asset detail, the Excel Impacts sheet and the coastal flood PDF; downtime from FEMA Hazus restoration times",
    source: "WRI Aqueduct Floods v2: present-day sea level; 2030, 2050 and 2080 under RCP4.5 and RCP8.5 with median sea level rise and land subsidence",
  },
  {
    id: "tropical_cyclone", label: "Tropical cyclones", short: "Cyclone", type: "acute",
    measure: "How often tropical cyclones passed within 100 km, 1980 to 2024",
    bands: ["Less than 1 tropical storm in 50 years", "Tropical storms (34 kt+) at least once in 50 years", "Hurricane-force (64 kt+) once in 33 years or more, or tropical storms every 5 years",
      "Hurricane-force once in 10 years or more, or a major storm (96 kt+) once in 50", "Hurricane-force once in 4 years or more, or a major storm once in 20"],
    impact: "Expected annual damage from STORM wind speeds at return periods of 10 to 1000 years and the Emanuel wind damage curve with Eberenz et al. regional calibration; downtime from FEMA Hazus hurricane recovery times",
    source: "NOAA IBTrACS v04r01 best tracks, 1980 to 2024 (score); STORM synthetic cyclone winds (damage), future winds scaled from STORM's high-emissions 2015-2050 run by global warming, up to STORM's own change and held there",
  },
  {
    id: "wildfire", label: "Wildfire", short: "Wildfire", type: "acute",
    measure: "Average share of the land within about 25 km (the 2 x 2 GFED5 0.25 degree cells round the square, about 0.5 degree) burnt each year by non-agricultural fires, 2001 to 2020",
    bands: ["Almost no fire recorded", "0.05% to 0.5% a year, or fires in 8 of 20 years", "0.5% to 1.5% a year", "1.5% to 5% a year", "5% a year or more"],
    impact: "Expected annual damage = chance of burning a year x 11% loss given fire (an AFC screening assumption). The chance is the burnt share of the land within about 25 km, damped where people live densely (x 1 / (1 + people per km2 / 300)), and scaled in future by the change in fire weather days (capped at 3 times); downtime from the Hazus recovery curve",
    source: "GFED5 burned area (Chen et al. 2023); fire weather days from the Canadian Fire Weather Index in 14-16 CMIP6 models (Quilcaille et al. 2023). Future scores go up one band where fire weather days rise by half or more",
  },
  {
    id: "extreme_heat", label: "Extreme heat", short: "Heat", type: "acute",
    measure: "Days a year above 35 C, or with a heat index of 39 C or more (humid heat), whichever is higher",
    bands: ["Fewer than 2 days", "2 to 9 days", "10 to 29 days", "30 to 59 days", "60 days or more"],
    impact: "Working days lost a year from the Foster et al. (2021) work capacity curve, which AFC uses for moderate work and shifts for light and heavy work, leaving out work in air-conditioned space",
    source: "World Bank Climate Change Knowledge Portal, CMIP6 ensemble median (0.25 degree); CMIP5 days above 35 and 40 C from the IPCC AR6 Atlas for RCPs",
  },
  {
    id: "temperature_rise", label: "Temperature rise", short: "Warming", type: "chronic", indicator: true,
    measure: "Rise in mean annual temperature from 1995-2014",
    bands: ["Under 1.0 C", "1.0 to 1.4 C", "1.5 to 1.9 C", "2.0 to 2.4 C", "2.5 C or more"],
    source: "World Bank CCKP CMIP6 ensemble median (SSP); IPCC AR6 Atlas CMIP5 median of 21 to 29 models (RCP)",
  },
  {
    id: "precipitation_change", label: "Changing rainfall", short: "Rainfall", type: "chronic",
    measure: "Change in annual rainfall (wetter or drier) or in the wettest 5 days of the year, from 1995-2014; the larger counts",
    bands: ["Under 5%", "5% to 9%", "10% to 19%", "20% to 29%", "30% or more"],
    source: "World Bank CCKP CMIP6 ensemble median (SSP); IPCC AR6 Atlas CMIP5 (RCP): annual precipitation and Rx5day",
  },
  {
    id: "drought", label: "Drying and drought", short: "Drought", type: "chronic",
    measure: "Fall in the SPEI-12 drought index from 1995-2014 (negative means drier), with the longest dry spell",
    bands: ["No drying (less than 0.1)", "0.1 to 0.29", "0.3 to 0.49", "0.5 to 0.79", "0.8 or more"],
    source: "World Bank CCKP CMIP6 SPEI-12 and longest dry spell; CMIP5 has no open SPEI, so RCP views use the matching SSP's SPEI with CMIP5 dry spells",
  },
  {
    id: "sea_level_rise", label: "Sea level rise", short: "Sea level", type: "chronic", indicator: true,
    measure: "Whether the asset, or land near it, is in the 1-in-100-year coastal flood area once sea level rise is added, with local sea level rise",
    bands: ["No coastal flooding mapped within about 10 km", "Coastal flood area within about 10 km", "Coastal flood area within about 1 km", "Asset in the coastal flood area", "Asset 1 m or deeper in the coastal flood area"],
    source: "WRI Aqueduct Floods v2 coastal maps; local sea level change from the NASA / IPCC AR6 regional projections (World Bank CCKP)",
  },
];

export const HAZARD_IDS = HAZARDS.map((h) => h.id);
// What is said of a hazard in the two places where the chronic ones differ (c243). Functions, not fields of HAZARDS, which
// goes whole into the full result. noMoneyText: the tables' impact cell; an indicator's says that it is not counted.
export const noMoneyText = (h) => h.impact || (h.id === "sea_level_rise" ? "Shown for information; not counted in the overall score and not converted to money"
  : h.indicator ? "Shown as a change; not counted in the overall score and not converted to money"
    : "Shown as a change; not converted to money");
// noTodayText: why a chronic hazard has no Today score or map. Sea level rise is not a change: it reads the future maps.
export const noTodayText = (h) => (h.id === "sea_level_rise" ? "read from the future coastal flood maps; for today see coastal flooding"
  : "changes are measured from 1995-2014");
export const MONEY_HAZARDS = ["river_flood", "coastal_flood", "tropical_cyclone", "wildfire"];
// The six hazards scored from one 0.25 degree climate cell (climateScores); the card's map draws a window of those cells.
export const CLIMATE_IDS = ["tropical_cyclone", "wildfire", "extreme_heat", "temperature_rise", "precipitation_change", "drought"];

// The four cut-off lists that turn a climate figure straight into a band (band(), above): the score and the card's map
// squares (through /api/hazard-window) read this one list, so they cannot disagree.
export const BAND_CUTS = {
  extreme_heat: [2, 10, 30, 60],
  temperature_rise: [1.0, 1.5, 2.0, 2.5],
  precipitation_change: [5, 10, 20, 30],
  drought: [0.1, 0.3, 0.5, 0.8],
};

// Sea level rise is band 5 where the 1-in-100-year coastal flood is this deep (m) or more, and band 4 where it is wet at all.
export const SEA_LEVEL_DEPTH_BAND_M = 1.0;
// The rings round an asset that the flood scores look through, in 1 km cells: band 2 (about 1 km) and the 10 km one.
export const FLOOD_RINGS = { near: 1, far: 12 };

// ---------------------------------------------------------------- which data each view reads
// Flood maps exist for RCP4.5 and RCP8.5 to 2080: SSP1-2.6 / RCP2.6 use RCP4.5, the other SSPs use the matching RCP,
// and 2100 uses 2080 (all flagged).
export function viewOf(h) {
  if (!h.family) return { today: true, flood: "hist", notes: [] };
  const sspS = h.family === "ssp" ? h.scenario : SCENARIOS.rcp[h.scenario].pair;
  const rcpS = h.family === "rcp" ? h.scenario : SCENARIOS.ssp[h.scenario].pair;
  const fs = rcpS === "85" ? "85" : "45";
  const fy = h.year === "2100" ? "2080" : h.year;
  const notes = [];
  if (rcpS === "26") notes.push("Flood maps: no low-emissions run, RCP4.5 shown");
  else if (h.family === "ssp") notes.push("SSP: flood maps from the matching RCP");
  if (h.year === "2100") notes.push("Flood maps: 2080 shown for 2100");
  return { today: false, family: h.family, ssp: sspS, rcp: rcpS, year: h.year, flood: `${fs}_${fy}`, notes };
}

// Climate indicators for a view: { dT, hd30, hd35, hd40, hi35, hi39, tr, pr_pct, rx5_pct, spei_d, cdd, cdd_d, msl, paired }
// A figure made from two stored values (a difference, a sum or a ratio) is put back on the grid they are stored on (0.01 SPEI, 0.1 day, a millionth of a point for Rx5day), because in floating point it can land a hair under a band cut it equals (0.4 - 0.7 is -0.29999999999999993; c137).
export function climateOf(c, h) {
  const v = viewOf(h);
  if (v.today) {
    return { dT: null, hd30: c.hd30_hist, hd35: c.hd35_hist, hd40: c.hd40_hist, hi35: c.hi35_hist, hi39: c.hi39_hist, tr: c.tr_hist,
      pr_pct: null, rx5_pct: null, spei_d: null, cdd: c.cdd_hist, cdd_d: null, msl: null, fwi: null, paired: [] };
  }
  const s = v.ssp, y = v.year, k = `${s}_${y}`;
  const ssp = {
    dT: c[`tas_d_${k}`], hd30: c[`hd30_${k}`], hd35: c[`hd35_${k}`], hd40: c[`hd40_${k}`], hi35: c[`hi35_${k}`], hi39: c[`hi39_${k}`], tr: c[`tr_${k}`],
    pr_pct: c[`pr_pct_${k}`], rx5_pct: c.rx5_hist > 0 && c[`rx5_d_${k}`] != null ? Math.round(1e6 * ((100 * c[`rx5_d_${k}`]) / c.rx5_hist)) / 1e6 : null,
    spei_d: c[`spei_${k}`] != null && c.spei_hist != null ? r2(c[`spei_${k}`] - c.spei_hist) : null,
    cdd: c[`cdd_${k}`], cdd_d: c[`cdd_${k}`] != null && c.cdd_hist != null ? r1(c[`cdd_${k}`] - c.cdd_hist) : null,
    msl: mslAt(c, s, y), fwi: c[`fwi_${k}`] ?? null, paired: [],
  };
  if (v.family === "ssp") return ssp;
  const r = `r${v.rcp}_${y}`;
  const add = (base, d) => (base == null || d == null ? null : r1(Math.max(0, base + d)));
  const out = {
    dT: c[`tas_d_${r}`], hd35: add(c.hd35_hist, c[`hd35_d_${r}`]), hd40: add(c.hd40_hist, c[`hd40_d_${r}`]),
    pr_pct: c[`pr_pct_${r}`], rx5_pct: c[`rx5_pct_${r}`], cdd: add(c.cdd_hist, c[`cdd_d_${r}`]), cdd_d: c[`cdd_d_${r}`],
    hd30: ssp.hd30, hi35: ssp.hi35, hi39: ssp.hi39, tr: ssp.tr, spei_d: ssp.spei_d, msl: ssp.msl, fwi: ssp.fwi,
    paired: ["days above 30 C", "heat index days", "tropical nights", "SPEI-12", "sea level", "fire weather"],
  };
  if (out.hd40 != null && out.hd35 != null && out.hd40 > out.hd35) out.hd40 = out.hd35;
  if (out.hd30 != null && out.hd35 != null && out.hd30 < out.hd35) out.hd30 = out.hd35;
  return out;
}

function mslAt(c, s, y) {
  const a = c[`msl_${s}_2020`], b = c[`msl_${s}_2050`], d = c[`msl_${s}_2100`];
  if (y === "2030") return a != null && b != null ? a + (b - a) / 3 : null;
  return y === "2050" ? b : d;
}

// STORM winds at STORM_RPS for a view: present day, or present + (high-emissions mid-century - present) x the
// scenario's global warming over SSP5-8.5's 2050 warming (1.5 C). Beyond STORM's own warming (k above 1) the change is
// held at STORM's, not extrapolated: its fall in the Bay of Bengal, and its rise elsewhere, stop at its own run (c038).
// `shift` (m/s) is added to STORM's change at every return period that has a future wind, before the scaling: the cyclone
// note uses it to ask whether a direction holds within one stored step (c121).
function windsOf(c, h, shift = 0) {
  const hist = STORM_RPS.map((rp) => c[`storm_${rp}_hist`]);
  if (hist.every((w) => w == null || w <= 0)) return null;
  if (!h.family) return hist;
  const v = viewOf(h);
  const k = Math.min(1, Math.max(0, WARMING[v.ssp][v.year] / 1.5));
  return STORM_RPS.map((rp, i) => {
    const f = c[`storm_${rp}_fut`];
    const a = c[`storm_${rp}_hist`] || 0, b = f ?? a;
    const change = shift && f != null ? r1(b - a + shift) : b - a;   // r1: a change of exactly one step, shifted back, is exactly 0
    return Math.max(0, a + change * k);
  });
}

// ---------------------------------------------------------------- scores
// Depth (m) of a 1-in-100-year flood at which the flood score reaches band 4 and band 5. The card's flood squares are
// coloured with the same two numbers, through /api/flood-window; its river squares come from the map the river score reads,
// 90 m or 1 km (c053).
export const FLOOD_DEPTH_BANDS_M = { 4: 0.5, 5: 1.5 };

// d is the raw 1-in-100-year depth: null where the 1 km river or coastal map has no value at the asset's cell (c064, c242), which
// scores as 0.
function floodScore(d, near, what) {
  const none = d === null;
  if (d == null) d = 0;
  if (near == null) near = 0;
  if (d >= FLOOD_DEPTH_BANDS_M[5]) return { score: 5, value: r1(d), text: `${r1(d)} m deep in a 1-in-100-year ${what} flood` };
  if (d >= FLOOD_DEPTH_BANDS_M[4]) return { score: 4, value: r1(d), text: `${r1(d)} m deep in a 1-in-100-year ${what} flood` };
  if (d > 0) return { score: 3, value: r1(d), text: `Up to ${Math.max(0.1, r1(d))} m deep in a 1-in-100-year ${what} flood` };
  if (near > 0) return { score: 2, value: 0, text: `Just outside the mapped 1-in-100-year ${what} flood area (within about 1 km)` };
  if (what === "river") {
    return none ? { score: 1, value: 0, text: "No river flood data at this point (the 1 km river flood map has no value here, as on water or at the shore); scored Very low by default" }
      : { score: 1, value: 0, text: "Not in the mapped 1-in-100-year river flood area (smaller rivers and streams are not mapped)" };
  }
  // Coastal only from here. A square with no value has its own text, as a river square has (c242). A dry square is not a safe
  // site: the 1 km map reads dry on some low built-up coasts (c149).
  return none ? { score: 1, value: 0, text: "No coastal flood data here (the 1 km map has no value, as over water); scored Very low by default; check the national or local flood map" }
    : { score: 1, value: 0, text: `Not in the mapped 1-in-100-year ${what} flood area (the 1 km map can miss low built-up coasts; check the national or local flood map)` };
}

function cyclone(c) {
  const { tc34, tc64, tc96, tcmax } = c;
  if (tc34 == null) return null;
  const s = tc96 >= 0.05 || tc64 >= 0.25 ? 5 : tc64 >= 0.1 || tc96 >= 0.02 ? 4 : tc64 >= 0.03 || tc34 >= 0.2 ? 3 : tc34 >= 0.02 ? 2 : 1;
  let text;
  if (tc64 > 0) {
    text = `Hurricane or typhoon-force winds (64 kt+) passed within 100 km ${perYear(tc64)} times a year in 1980 to 2024; tropical storms ${perYear(tc34)} a year`;
    if (tc96 > 0) text += `; major storms (96 kt+) ${perYear(tc96)} a year`;
  } else if (tc34 > 0) text = `Tropical storms (34 kt+) passed within 100 km ${perYear(tc34)} times a year in 1980 to 2024`;
  else text = "No tropical storm passed within 100 km in 1980 to 2024";
  if (tcmax >= 34) text += `; strongest recorded ${Math.round(tcmax)} kt`;
  return { score: s, value: toward0(tc64 ?? 0, 2), text };       // the rates are cut toward zero as the popup prints them, so none reads into the band above (c120)
}

// People per km2, the mean of the 0.25 degree square, from which a wildfire band of High or Very high says that density
// lowers the damage and not the score. Degree of Urbanisation urban-centre density for 1 km2 cells (Dijkstra et al. 2021,
// doi 10.1016/j.jue.2020.103312), applied by AFC to the 0.25 degree square mean: stricter than the definition, AFC's choice
// (c040).
export const WILDFIRE_DENSE_POPD = 1500;

// The count of days above 35 C can read low against a weather station in the 25 km square (c209). The heat text says so where
// today's count is under `days35` (the engine's first heat cut), the square has at least `days30` days a year above 30 C today
// and the view's heat score is Very low or Low. `days30` is AFC's choice, not a published figure: it leaves out cool places.
export const HEAT_STATION_WORDS = { days35: BAND_CUTS.extreme_heat[0], days30: 1 };

function wildfireToday(c) {
  const { fire_bf: bf, fire_yrs: yrs } = c;
  if (bf == null) return null;
  // Bands calibrated 3 Dec 2026: Mediterranean wildfire regions burn roughly 0.5-1.5% of their land a year, savannas
  // 5% or more. GFED5's small-fire estimates put 0.2-0.4% a year round farmland towns such as Zurich.
  const s = bf >= 0.05 ? 5 : bf >= 0.015 ? 4 : bf >= 0.005 ? 3 : bf >= 0.0005 || yrs >= 8 ? 2 : 1;
  const share = bf * 100;
  const text = bf > 0
    ? `${share >= 1 ? r1(share) : share >= 0.1 ? r2(share) : "Under 0.1"}% of the land within about 25 km burns in an average year; fires in ${Math.round(yrs)} of 20 years`
    : "No non-agricultural fire recorded nearby in 2001 to 2020";
  return { score: s, value: r2(share), text };
}

// Wildfire for a view, and how the band was reached: raised 0 = today's band, 1 = raised one band by fire weather days,
// 2 = raised one band by the warmer-and-drier rule (where there is no fire weather data).
function wildfireOf(c, h, cl) {
  const wf0 = wildfireToday(c);
  if (!wf0) return null;
  let wf = wf0, raised = 0;
  const ratio = h.family && cl.fwi != null ? cl.fwi : null;
  if (ratio != null) {
    if (wf.score >= 2 && wf.score < 5 && ratio >= 1.5) { wf = { ...wf, score: wf.score + 1, trend: "up", note: `Raised one band: fire weather days x${fireRatio(ratio)} on 1995-2014` }; raised = 1; }
    else wf = { ...wf, note: `Fire weather days x${fireRatio(ratio)} on 1995-2014` };
  } else if (h.family && cl.dT != null) {                     // no fire weather data here: the warmer-and-drier rule
    const dS = cl.spei_d ?? 0;
    if (wf.score >= 2 && wf.score < 5 && cl.dT >= 1.0 && dS <= -0.3) {
      // the same printed figures as the temperature and drought rows (printed(), below)
      const dTP = printed(cl.dT, 1, (v) => band(v, BAND_CUTS.temperature_rise)), dSP = printed(dS, 2, (v) => band(-v, BAND_CUTS.drought));
      wf = { ...wf, score: wf.score + 1, trend: "up", note: `Raised one band: ${signed(dTP)} C warmer and drier (SPEI-12 ${signed(dSP, 2)})` }; raised = 2;
    }
  }
  if (wf.score >= 4 && c.popd != null && c.popd >= WILDFIRE_DENSE_POPD) {          // words only: no band depends on density (c040)
    const dense = `The square averages ${toward0(c.popd, 0)} people per km2, so much of this burning may be outside the built-up area: the damage is lowered for this, the score is not; a site at the edge of the built-up area can face more`;
    wf = { ...wf, note: wf.note ? `${wf.note}. ${dense}` : dense };
  }
  // the values borrowed or stood in for (c018). With no fire weather data, the warmer-and-drier rule reads SPEI-12, which in
  // RCP views is the matching SSP's: flagged where the SPEI decides the band, raised or not.
  const notes = [];
  if (ratio != null) {
    if (h.family === "rcp") notes.push("RCP: fire weather from the matching SSP (no open CMIP5 fire weather)");
  } else if (h.family) {
    notes.push("Wildfire: no fire weather data here, so damage uses today's burn chance");
    if (h.family === "rcp" && wf0.score >= 2 && wf0.score <= 4 && cl.dT >= 1.0 && cl.spei_d != null) notes.push("RCP: SPEI-12 in the warmer-and-drier rule from the matching SSP");
  }
  return { score: { ...wf, ...(notes.length ? { notes } : {}) }, raised };
}

// The score objects of the climate hazards `ids` (CLIMATE_IDS) for one 0.25 degree cell `c` (as Reader.at gives it) and one
// horizon `h`, without impacts: scoreLocation adds those. `cl` is climateOf(c, h) (worked out here if not given). A cell
// with no tile gives null; a sea cell inside a tile is scored here, though screenPortfolio refuses an asset there. A chronic
// hazard at Today gives null too. Pure: the card's map squares are scored by this same function, so the square an asset
// sits on always has the asset's own score.
export function climateScores(c, h, ids = CLIMATE_IDS, cl) {
  const out = {};
  if (!(c && c.tas_hist != null)) { for (const id of ids) out[id] = null; return out; }
  cl = cl || climateOf(c, h);
  for (const id of ids) {
    if (id === "tropical_cyclone") {
      out[id] = cyclone(c);                                  // the trend and note come from the damage, in scoreLocation (c038)
    } else if (id === "wildfire") {
      out[id] = wildfireOf(c, h, cl)?.score ?? null;
    } else if (id === "extreme_heat") {
      const hd = cl.hd35, hi = cl.hi39;
      if (hd == null && hi == null) { out[id] = null; continue; }
      const cuts = BAND_CUTS.extreme_heat;
      const hdP = heatDays(hd);                                 // the two counts that set the band, printed as the map's popup prints them (c120)
      let text = `${hdP} ${hdP === 1 ? "day" : "days"} a year above 35 C`;
      if (hi != null) text += `; ${heatDays(hi)} with a heat index of 39 C or more`;
      if (h.family && c.hd35_hist != null) text += ` (${heatDays(c.hd35_hist)} above 35 C in 1995-2014)`;
      const score = Math.max(band(hd ?? 0, cuts), band(hi ?? 0, cuts));
      // words only, about today's stored counts in every view (c209): not in `notes`, which stars a view as borrowed data
      if (score <= 2 && c.hd35_hist != null && c.hd30_hist != null && c.hd35_hist < HEAT_STATION_WORDS.days35 && c.hd30_hist >= HEAT_STATION_WORDS.days30)
        text += "; today's count above 35 C is for a 25 km square and can be lower than at a weather station there: check the national weather service's record";
      out[id] = { score, value: heatDays(Math.max(hd ?? 0, hi ?? 0)), text,
        ...(cl.paired.length ? { notes: [`RCP: ${["days above 30 C", "heat index days", "tropical nights"].join(", ")} from the matching SSP (no open CMIP5 data)`] } : {}) };
    } else if (!h.family) {
      out[id] = null;                                          // changes from 1995-2014: none for today
    } else if (id === "temperature_rise") {
      if (cl.dT == null) { out[id] = null; continue; }
      const dTP = printed(cl.dT, 1, (v) => band(v, BAND_CUTS.temperature_rise));      // the figures that set a band are printed as the map's popups print them
      out[id] = {
        score: band(cl.dT, BAND_CUTS.temperature_rise), value: dTP,
        text: `${signed(dTP)} C on 1995-2014 (mean ${r1(c.tas_hist + cl.dT)} C a year)`,
      };
    } else if (id === "precipitation_change") {
      if (cl.pr_pct == null) { out[id] = null; continue; }
      const cuts = BAND_CUTS.precipitation_change;
      const sp = band(Math.abs(cl.pr_pct), cuts);
      const sr = cl.rx5_pct == null ? 1 : band(cl.rx5_pct, cuts);
      const prP = printed(cl.pr_pct, 0, (v) => band(Math.abs(v), cuts)), rxP = printed(cl.rx5_pct, 0, (v) => band(v, cuts));
      out[id] = {
        score: Math.max(sp, sr), value: prP,
        text: `Annual rainfall ${pct(prP)}${cl.rx5_pct != null ? `, wettest 5 days ${pct(rxP)}` : ""}`,
        direction: cl.pr_pct <= -5 ? "drier" : cl.pr_pct >= 5 ? "wetter" : "similar",
      };
    } else if (id === "drought") {
      if (cl.spei_d == null) { out[id] = null; continue; }
      const dS = cl.spei_d, dSP = printed(dS, 2, (v) => band(-v, BAND_CUTS.drought));
      let text = dSP <= -0.1 ? `Drier: SPEI-12 drought index ${signed(dSP, 2)}` : dSP >= 0.1 ? `Wetter: SPEI-12 drought index ${signed(dSP, 2)}` : "Little change in the SPEI-12 drought index";
      if (cl.cdd != null) text += `; longest dry spell ${Math.round(cl.cdd)} days${cl.cdd_d != null ? ` (${signed(cl.cdd_d, 0)})` : ""}`;
      out[id] = { score: band(-dS, BAND_CUTS.drought), value: dSP, text,
        ...(h.family === "rcp" ? { notes: ["RCP: SPEI-12 from the matching SSP (no open CMIP5 SPEI); dry spells are CMIP5"] } : {}) };
    }
  }
  return out;
}

// 0 = the view's wildfire band is today's, 1 = raised one band by fire weather days, 2 = by the warmer-and-drier rule.
export function wildfireRaised(c, h, cl) {
  if (!(c && c.tas_hist != null)) return 0;
  return wildfireOf(c, h, cl || climateOf(c, h))?.raised ?? 0;
}

// ---------------------------------------------------------------- the figures that set a climate band (for the card's popups)
// x rounded toward zero to d decimals. The 1e-9 absorbs binary fractions: 0.29 x 100 is 28.999999999999996.
export function toward0(x, d) { const m = 10 ** d; return Math.sign(x) * Math.floor(Math.abs(x) * m + 1e-9) / m; }
// The figure to print for x: rounded toward zero, so it never reads into the band above. A value just under a cut that is
// not on its data's grid (20 - 1e-12) would round onto the cut: then it is one print step nearer zero. The figures made
// from two stored values are put back on their grid in climateOf (c137), so they are never just under a cut they equal.
// bandOf(v) is the band that v alone would give.
export function printed(x, d, bandOf) {
  if (x == null) return null;
  const t = toward0(x, d), m = 10 ** d;
  return bandOf && bandOf(t) > bandOf(x) ? Math.round((t - Math.sign(t) / m) * m) / m : t;
}
// A heat day count in whole days, printed by the same rule: the figure the table's text, the hazard PDF and the card print for
// days above 35 C and days with a heat index of 39 C or more, and heat's `value` (the higher of the two) (c120).
export function heatDays(x) { return printed(x ?? 0, 0, (v) => band(v, BAND_CUTS.extreme_heat)); }
// The fire weather ratio as printed. It is stored to 0.01, so two decimals print it as stored, and a printed 1.5 or more is a
// ratio that reached the raise threshold (1.46 does not read as 1.5). The wildfire note and the hazard PDF share it (c144).
export function fireRatio(x) { return toward0(x, 2); }

// What each climate hazard's popup prints, in order: `label` has the figure at "_" (its `unit` follows it, `one` is the
// unit for 1), `d` is the decimals printed (`trim` drops trailing zeros: 1.2, not 1.20), `signed` puts a + on a rise,
// `under` prints "under <it>" for a figure above zero but below it, `omitNull` leaves the whole label out where there is no
// figure. `where`: "fixed" figures are the same in every view, "view" figures change with year and scenario. Wildfire's
// `people` does not set the band: it is the square's density, which the damage uses and the score does not (c040).
export const BAND_MEASURES = {
  tropical_cyclone: [
    { key: "tc34", label: "Storms a year within 100 km, 1980 to 2024: tropical storms (34 kt+) _", unit: "", where: "fixed", d: 2, under: 0.01 },
    { key: "tc64", label: ", hurricane-force (64 kt+) _", unit: "", where: "fixed", d: 2, under: 0.01 },
    { key: "tc96", label: ", major (96 kt+) _", unit: "", where: "fixed", d: 2, under: 0.01 },
  ],
  wildfire: [
    { key: "burnt", label: "_ of the land within about 25 km burnt in an average year", unit: "%", where: "fixed", d: 2, trim: true },
    { key: "fire_years", label: "; fires in _ of 20 years", unit: "", where: "fixed", d: 0 },
    { key: "people", label: "; _ people per km2 on average in the square", unit: "", where: "fixed", d: 0, omitNull: true },
  ],
  extreme_heat: [
    { key: "days", label: "_ a year above 35 C or with a heat index of 39 C or more, whichever is higher", unit: " days", one: " day", where: "view", d: 0 },
  ],
  temperature_rise: [
    { key: "dT", label: "_ on 1995-2014", unit: " C", where: "view", d: 1, signed: true },
  ],
  precipitation_change: [
    { key: "pr", label: "annual rainfall _", unit: "%", where: "view", d: 0, signed: true },
    { key: "rx5", label: ", wettest 5 days _; the larger counts", unit: "%", where: "view", d: 0, signed: true },
  ],
  drought: [
    { key: "spei", label: "SPEI-12 drought index _ (negative means drier)", unit: "", where: "view", d: 2, signed: true },
  ],
};

// The figures that set the band of climate hazard `id` for one cell and view, keyed as BAND_MEASURES lists them, or null
// where the score is null. Each is rounded toward zero (printed(), above), so a band follows from the printed figures by
// the score's own rule. The three storm rates are kept at their stored step (0.001 a year), and the popup prints two
// decimals, or "under 0.01" for a rate above zero but below that.
export function bandMeasures(c, h, id, cl) {
  if (!(c && c.tas_hist != null)) return null;
  cl = cl || climateOf(c, h);
  if (!climateScores(c, h, [id], cl)[id]) return null;
  const at = (x, d) => (x == null ? null : toward0(x, d));
  if (id === "tropical_cyclone") return { tc34: at(c.tc34, 3), tc64: at(c.tc64, 3), tc96: at(c.tc96, 3) };
  if (id === "wildfire") return { burnt: at(c.fire_bf * 100, 2), fire_years: at(c.fire_yrs, 0), people: at(c.popd, 0) };
  if (id === "extreme_heat") return { days: printed(Math.max(cl.hd35 ?? 0, cl.hi39 ?? 0), 0, (v) => band(v, BAND_CUTS.extreme_heat)) };
  if (id === "temperature_rise") return { dT: printed(cl.dT, 1, (v) => band(v, BAND_CUTS.temperature_rise)) };
  if (id === "precipitation_change") {
    const cuts = BAND_CUTS.precipitation_change;
    return { pr: printed(cl.pr_pct, 0, (v) => band(Math.abs(v), cuts)), rx5: printed(cl.rx5_pct, 0, (v) => band(v, cuts)) };
  }
  return { spei: printed(cl.spei_d, 2, (v) => band(-v, BAND_CUTS.drought)) };
}

const money = (imp) => ({
  ead: imp.ead, downtime_days: imp.downtime_days, days_affected: imp.days_affected,
});

// The cyclone note of a future view with an IBTrACS score of 2 or more, and the up arrow where it says higher (c038).
// The score is held at today's, so the note says what STORM's winds do to the damage. It says higher or lower only if two
// things hold (c121), else about the same: the damage differs at 3 decimals of the percentage, the precision of the per-asset
// expected_annual_damage_pct; and the direction stays when STORM's change at every return period is moved one stored step
// against it. No full stop at the end: the card and the Excel export add theirs. `winds` is windsOf(), `ead` and `ead0` the
// damage (a fraction) in the view and today, `h` the view and `ctx` the asset's (scoreLocation).
const r3 = (v) => Math.round(v * 1000) / 1000;
// The step the climate tiles store STORM's winds in (m/s, 10-minute; scripts/grids/build_clim.py:75-76, scale 10). Each wind
// is within half a step of its source, so STORM's change is within one step.
export const STORM_WIND_STEP = 0.1;
function cycloneNote(c, winds, ead, ead0, h, ctx) {
  const held = "Score held at today's.";
  if (!winds) return { note: `${held} STORM gives no cyclone winds at this site, so cyclone damage is not estimated here` };
  if (STORM_RPS.every((rp) => c[`storm_${rp}_fut`] == null)) return { note: `${held} STORM has no future winds at this site, so cyclone damage uses today's winds` };
  const d = r3(100 * ead), d0 = r3(100 * ead0);
  const damage = (shift) => windImpact(windsOf(c, h, shift), { cls: ctx.cls, vHalf: ctx.vHalf }).ead;
  const up = d > d0 && damage(-STORM_WIND_STEP) > ead0;
  const down = d < d0 && damage(STORM_WIND_STEP) < ead0;
  const how = up ? "higher cyclone damage here than today" : down ? "lower cyclone damage here than today" : "about the same cyclone damage here as today";
  return { ...(up ? { trend: "up" } : {}),
    note: `${held} Damage uses STORM's high-emissions 2015-2050 winds, scaled by global warming up to STORM's own change and held there; STORM's winds give ${how}` };
}

// Score every hazard for every horizon, with impacts. c = clim grid values; fl = flood depths at the asset
// ({ r: {layer: [depth per RP]}, c: {...} }); f1 / f10 = highest 1-in-100 depths within about 1 / 10 km.
// ctx: { cls, region, vHalf, protRiv, protCoast }.
export function scoreLocation(c, fl, f1, f10, ctx) {
  const out = {};
  const land = c && c.tas_hist != null;
  for (const hz of HAZARDS) out[hz.id] = {};
  const i100 = FLOOD_RPS.indexOf(100);
  let tcToday = 0;                                           // cyclone damage today (HORIZONS[0]), for the note of the future views
  for (const h of HORIZONS) {
    const v = viewOf(h);
    const cl = land ? climateOf(c, h) : null;
    const notes = v.notes;
    // ---- river and coastal flooding
    for (const [id, fam, key, what, prot, dur] of [["river_flood", "r", "riv", "river", ctx.protRiv, 3], ["coastal_flood", "c", "coast", "coastal", ctx.protCoast, 1]]) {
      const raw = fl[fam][v.flood] || [];
      const depths = raw.map((x) => (x == null ? 0 : x));
      const sc = floodScore(raw[i100], f1[`${key}_${v.flood}`], what);
      // fl.r200: the 90 m river map's 200-year depth by layer, where that map is used (screen.js riverMap)
      const imp = floodImpact(depths, { cls: ctx.cls, region: ctx.region, protection: prot || 0, duration: dur, d200: id === "river_flood" ? fl.r200?.[v.flood] : undefined });
      out[id][h.id] = { ...sc, impact: { ...money(imp), ead_unprotected: imp.ead_unprotected, protection: prot || 0, d100: r1(imp.d100 || 0), dr100: imp.dr100, dr200: imp.dr200 },
        notes: notes.length ? notes : undefined };
    }
    if (!land) { for (const id of HAZARD_IDS.slice(2)) out[id][h.id] = null; continue; }
    // ---- the six climate scores come from climateScores (the card's map squares use it too); the impacts are added here,
    // and each object is rebuilt in this order: score, value, text, then the rest
    const cs = climateScores(c, h, CLIMATE_IDS, cl);
    // ---- tropical cyclones: score from IBTrACS (held at today's), damage from STORM winds
    const winds = windsOf(c, h);
    const wimp = windImpact(winds, { cls: ctx.cls, vHalf: ctx.vHalf, stormsPerYear: c.tc34 || 0 });
    const tc = cs.tropical_cyclone;
    if (!h.family) tcToday = wimp.ead;
    const tcNote = tc && h.family && tc.score >= 2 ? cycloneNote(c, winds, wimp.ead, tcToday, h, ctx) : null;
    // every future view with STORM winds borrows its one future run, at any score (c018)
    const scaled = h.family && winds && STORM_RPS.some((rp) => c[`storm_${rp}_fut`] != null);
    out.tropical_cyclone[h.id] = tc ? {
      score: tc.score, value: tc.value, text: tc.text, impact: { ...money(wimp), w100: wimp.w100 != null ? r1(wimp.w100) : null, dr100: wimp.dr100, dr200: wimp.dr200 },
      ...(tcNote?.trend ? { trend: tcNote.trend } : {}), ...(tcNote ? { note: tcNote.note } : {}),
      ...(scaled ? { notes: [h.family === "rcp"
        ? "RCP: cyclone damage scales STORM's one future run (SSP5-8.5, 2015-2050) by the matching SSP's warming, up to that run's own change"
        : "SSP: cyclone damage scales STORM's one future run (SSP5-8.5, 2015-2050) by warming, up to that run's own change"] } : {}),
    } : null;
    // ---- wildfire
    if (cs.wildfire) {
      const { notes: wnotes, ...wf } = cs.wildfire;
      const ratio = h.family && cl.fwi != null ? cl.fwi : null;
      const damp = c.popd != null ? 1 / (1 + c.popd / 300) : 1;          // dense built-up cells burn far less than the 25 km average
      const fimp = fireImpact((c.fire_bf || 0) * damp * Math.min(3, Math.max(0, ratio ?? 1)), ctx.cls);
      out.wildfire[h.id] = { ...wf, impact: { ...money(fimp), bp: fimp.bp, fwi_ratio: ratio, urban_factor: Math.round(damp * 100) / 100 },
        ...(wnotes ? { notes: wnotes } : {}) };
    } else out.wildfire[h.id] = null;
    // ---- heat
    if (!cs.extreme_heat) out.extreme_heat[h.id] = null;
    else {
      const { notes: hnotes, ...heat } = cs.extreme_heat;
      const himp = heatImpact(cl, ctx.cls);
      out.extreme_heat[h.id] = {
        ...heat,
        impact: { lost_days: himp.lost_days, hours_lost_pct: himp.hours_lost_pct, days_affected: Math.max(cl.hd35 ?? 0, cl.hi39 ?? 0),
          hd30: himp.hd30, hd35: himp.hd35, hd40: himp.hd40, hi35: himp.hi35, hi39: himp.hi39, tr: himp.tr, basis: himp.basis },
        ...(hnotes ? { notes: hnotes } : {}),
      };
    }
    // ---- chronic, none for today: the first three are changes from 1995-2014. Sea level rise is not a change: it is where
    // the site stands in the coastal flood map of the view, and is not scored for today (c243).
    if (!h.family) { for (const id of ["temperature_rise", "precipitation_change", "drought", "sea_level_rise"]) out[id][h.id] = null; continue; }
    out.temperature_rise[h.id] = cs.temperature_rise;
    out.precipitation_change[h.id] = cs.precipitation_change;
    if (!cs.drought) out.drought[h.id] = null;
    else {
      const { notes: dnotes, ...drought } = cs.drought;
      out.drought[h.id] = { ...drought, impact: { days_affected: cl.cdd ?? null }, ...(dnotes ? { notes: dnotes } : {}) };
    }
    const cf = (fl.c[v.flood] || [])[i100] || 0, c1 = f1[`coast_${v.flood}`], c10 = f10[`coast_${v.flood}`];
    const ltext = cl.msl != null ? `local sea level ${signed(cl.msl, 2)} m on 2005 by ${h.year}` : "";
    let sl;
    if (cf >= SEA_LEVEL_DEPTH_BAND_M) sl = { score: 5, text: `In the 1-in-100-year coastal flood area, ${r1(cf)} m deep` };
    else if (cf > 0) sl = { score: 4, text: "In the 1-in-100-year coastal flood area" };
    else if (c1 > 0) sl = { score: 3, text: "Coastal flood area within about 1 km" };
    else if (c10 > 0) sl = { score: 2, text: "Coastal flood area within about 10 km" };
    else sl = { score: 1, text: "No coastal flooding mapped within about 10 km" };
    if (sl.score >= 2 && ltext) sl.text += `; ${ltext}`;
    // scored from the coastal flood map, so it carries that map's flags; a copy, as the two flood hazards share `notes` (c018)
    const slNotes = h.family === "rcp" ? [...notes, "RCP: local sea level from the matching SSP"] : [...notes];
    out.sea_level_rise[h.id] = { ...sl, value: cf > 0 ? r1(cf) : 0, msl_m: cl.msl != null ? r2(cl.msl) : null,
      ...(slNotes.length ? { notes: slNotes } : {}) };
  }
  return out;
}

// Overall score for each horizon: the highest hazard score (the asset is only as safe as its worst hazard). Acute and
// chronic maxima are kept too, with the hazards that set the score, how many are High or above, and whether the
// acute score is worse than today's. Indicator hazards are scored and shown but not counted: they leave the maxima, the
// drivers and the High count. Both are AFC's choice: temperature rise, decided on 8 December 2026, and sea level rise,
// whose score reads the same map as coastal flooding, decided on 26 December 2026 (c243).
export function overall(scores) {
  const res = {};
  const maxOf = (h, type) => {
    let best = null; const drivers = [];
    for (const hz of HAZARDS) {
      if (hz.indicator || (type && hz.type !== type)) continue;
      const s = scores[hz.id]?.[h.id]?.score;
      if (s == null) continue;
      if (best == null || s > best) { best = s; drivers.length = 0; }
      if (s === best) drivers.push(hz.id);
    }
    return { best, drivers };
  };
  for (const h of HORIZONS) {
    const all = maxOf(h), acute = maxOf(h, "acute"), chronic = maxOf(h, "chronic");
    res[h.id] = {
      score: all.best, drivers: all.best >= 3 ? all.drivers : [],
      acute: acute.best, chronic: chronic.best,
      high_count: HAZARDS.filter((hz) => !hz.indicator && (scores[hz.id]?.[h.id]?.score || 0) >= 4).length,
    };
  }
  for (const h of HORIZONS) if (h.family) res[h.id].worse_than_today = (res[h.id].acute || 0) > (res.today.acute || 0);
  return res;
}
