// The windows of squares round one asset, as the card's map layers and the static maps (maprender.js) read them: the 41 x 41
// flood squares of about 1 km, and the 17 x 17 climate squares of 0.25 degree. Moved out of api.js, not rewritten (c003): the two
// routes' replies are the same, to 12 significant figures (the moved code is verbatim; test 1 rounds every number so that Node 22
// and 26 agree). A Reader (grids.js) reads the tiles; nothing is fetched here.
import { GRIDS } from "./grids.js";
import { viewOf, climateOf, climateScores, bandMeasures, wildfireRaised, HAZARDS, BAND_MEASURES, FLOOD_DEPTH_BANDS_M, FLOOD_RINGS, SEA_LEVEL_DEPTH_BAND_M } from "./hazards.js";
import { HORIZONS } from "./config.js";
import { FLOOD_RPS } from "./impacts.js";
import { riverReading, cellUsed, cellDepth, depthByte, depthJump, mapNote, NO_CHANGE_NOTE, JRC_WINDOW, RIVER_MAP } from "./river.js";

// The flood layer draws 41 x 41 squares (20 either side of the asset's own), and the score's ring is the 3 x 3 around it.
export const FLOOD_WINDOW_HALF = 20, FLOOD_RING = FLOOD_RINGS.near;
// The climate layers draw 17 x 17 squares of 0.25 degree (8 either side of the asset's own, about 470 km north to south).
export const HAZARD_WINDOW_HALF = 8;

// What the caption of each climate layer says (DATA-LICENCES.md lines 8 to 12 and 20 to 25): the data's licences, each a
// link, and how AFC changed the data. The caption: "Squares: AFC's <label> score ... Data: <source>. <licences>. Changed by AFC: <changed>."
export const CC_BY = "https://creativecommons.org/licenses/by/4.0/";
const CCKP = { name: "World Bank Climate Change Knowledge Portal, CC BY 4.0", url: CC_BY };
const ATLAS = { name: "IPCC AR6 Interactive Atlas dataset, CC BY 4.0", url: CC_BY };
const GRID_CHANGE = "resampled to the 0.25 degree grid, ensemble medians of 20-year means, scored into AFC's five bands; RCP views use changes from a 2 degree grid, so neighbouring squares are not independent there";
export const CLIMATE_CAPTION = {
  tropical_cyclone: {
    licences: [{ name: "NOAA NCEI IBTrACS v04r01: public domain (NOAA); WMO Resolution 40 for commercial use of agency data", url: "https://doi.org/10.25921/82ty-9e16" }],
    changed: "storms of 1980 to 2024 counted within 100 km of each square's centre, so one storm counts in many neighbouring squares; scored into AFC's five bands",
  },
  wildfire: {
    licences: [{ name: "GFED5 burned area, CC BY 4.0", url: CC_BY }, { name: "CMIP6 fire weather index (Quilcaille et al.), CC BY 4.0", url: CC_BY }, CCKP, ATLAS],
    changed: "the 2001 to 2020 burnt share averaged round about 25 km and resampled to the 0.25 degree grid; future bands raised one step by fire weather from a 2.5 degree grid; scored into AFC's five bands",
  },
  extreme_heat: { licences: [CCKP, ATLAS], changed: GRID_CHANGE },
  temperature_rise: { licences: [CCKP, ATLAS], changed: GRID_CHANGE },
  precipitation_change: { licences: [CCKP, ATLAS], changed: GRID_CHANGE },
  drought: { licences: [CCKP, ATLAS], changed: GRID_CHANGE },
};

// The 1-in-100-year flood depth bytes (decimetres: 0 dry, 1 to 254 depth, 255 sea or no data) of the 41 x 41 squares round
// (lat, lon), every layer, river and coastal, with the bands and rings the squares are coloured by and the view each horizon reads.
// `river` and `coastal` are Uint8Arrays here; the route sends them as base64. With the FLOOD_JRC binding (c053) the reply also
// says which map the river score reads (`river_map`), and either why it is the 1 km one (`river_map_reason`, `river_note`)
// or carries the river squares of the 90 m map (`river90`). `jrc: false` leaves all of that out, for a map that draws no river.
export async function floodWindowReply(reader, lat, lon, { jrc = true } = {}) {
  const win = await reader.floodWindow(lat, lon, FLOOD_WINDOW_HALF);
  const flood = GRIDS.flood;
  // The asset's own square is drawn as the score reads it (c283): its coastal byte is the depth floodPoint gives, 255 for none.
  const point = await reader.floodPoint(lat, lon), own = FLOOD_WINDOW_HALF * win.n + FLOOD_WINDOW_HALF, i100 = flood.rps.indexOf(100);
  win.layers.forEach((name, li) => {
    const d = point.c[name][i100];
    win.coastal[li * win.n * win.n + own] = d == null ? flood.nodata : depthByte(d);
  });
  const views = {};
  for (const h of HORIZONS) { const v = viewOf(h); views[h.id] = { layer: v.flood, notes: v.notes }; }
  const reply = {
    r0: win.r0, c0: win.c0, n: win.n, res: win.res, north: win.north, west: win.west,
    rp: 100, scale: flood.scale, nodata: flood.nodata, layers: win.layers,
    bands_dm: [1, Math.round(FLOOD_DEPTH_BANDS_M[4] * flood.scale), Math.round(FLOOD_DEPTH_BANDS_M[5] * flood.scale)], ring: FLOOD_RING,
    slr_bands_dm: [1, Math.round(SEA_LEVEL_DEPTH_BAND_M * flood.scale)], rings: { near: FLOOD_RINGS.near, far: FLOOD_RINGS.far },
    river: win.river, coastal: win.coastal, views,
    source: "WRI Aqueduct Floods v2 (Ward et al. 2020), CC BY 4.0",
  };
  return jrc && reader.env?.FLOOD_JRC ? { ...reply, ...(await river90Reply(reader, lat, lon, reply)) } : reply;
}

const RIVER90_SOURCE = "Baugh et al. (2024), JRC, Copernicus Emergency Management Service, CC BY 4.0, modified; change from WRI Aqueduct Floods v2 (Ward et al. 2020), CC BY 4.0";

// The river part of the reply when the binding is there. One read of the 90 m cells within 20 rows and columns serves both:
// the middle 23 x 23 is the score's own window, so riverReading (river.js) decides as it did for the score, and the squares
// are read from the same curve at the same return period. A square is the asset's (the depth the score read), another cell
// that is used (its own curve at the asset's return period), or 255 (flagged, or outside the 90 m grid: mask 4). A used
// cell whose depth is not relied on (c219) keeps its depth in its byte and gets mask 8 (c220).
async function river90Reply(reader, lat, lon, reply) {
  const half = FLOOD_WINDOW_HALF, covered = reader.jrcAvailable(lat, lon);
  const [f, wide] = await Promise.all([reader.floodPoint(lat, lon), covered ? reader.jrcCells(lat, lon, half).catch(() => null) : null]);
  const near = wide && { ...wide, cells: wide.cells.filter((x) => Math.abs(x.dr) <= JRC_WINDOW && Math.abs(x.dc) <= JRC_WINDOW) };
  const reading = riverReading(f, true, covered, near);
  if (reading.map !== "jrc90") return { river_map: RIVER_MAP[reading.map], river_map_reason: reading.reason, river_note: mapNote(reading.reason) };
  const g = GRIDS["flood-jrc"], n = 2 * half + 1, r0 = wide.r - half, c0 = wide.c - half, i100 = FLOOD_RPS.indexOf(100);
  const river = new Uint8Array(reply.layers.length * n * n).fill(reply.nodata), mask = new Uint8Array(n * n).fill(4);
  for (const x of wide.cells) {
    const k = (x.dr + half) * n + (x.dc + half), own = x.dr === 0 && x.dc === 0;
    mask[k] = x.f | (cellUsed(x) && depthJump(x.d) ? 8 : 0);   // the asset's own never gets 8: caught, it has no 90 m window
    if (!own && !cellUsed(x)) continue;
    reply.layers.forEach((name, li) => {
      const s = reading.layers[name];
      river[li * n * n + k] = depthByte(own ? s.depths[i100] : cellDepth(x, s.rho100));
    });
  }
  const views = {};
  for (const h of HORIZONS) {
    const v = reply.views[h.id];
    views[h.id] = { layer: v.layer, notes: reading.flat && h.family ? [...v.notes, NO_CHANGE_NOTE] : v.notes };
  }
  return {
    river_map: RIVER_MAP.jrc90,
    river90: {
      r0, c0, n, res: g.res, north: g.lat0 - r0 * g.res, west: g.lon0 + c0 * g.res,
      rp: reply.rp, scale: reply.scale, nodata: reply.nodata, layers: reply.layers, bands_dm: reply.bands_dm, rings: { near: JRC_WINDOW },
      river, mask, views, source: RIVER90_SOURCE,
    },
  };
}

// AFC's band, and the figures that set it, for each square of the 17 x 17 window round (lat, lon), in every view that hazard
// has: each square is scored by climateScores, as an asset standing at its centre would be (sea squares too, though an asset
// there is refused). Layout: see Climate/specs c002 (Formula, rule 2).
// `viewIds` (horizon ids) limits the views that are scored: a static map needs one, and scoring 289 squares once is 19 times
// cheaper than scoring them in every view. Without it, every view is scored.
export async function hazardWindow(reader, lat, lon, hazard, viewIds) {
  const win = await reader.climWindow(lat, lon, HAZARD_WINDOW_HALF);
  const hz = HAZARDS.find((z) => z.id === hazard), measures = BAND_MEASURES[hazard], centre = (win.n * win.n - 1) / 2;
  const fixed = {}, views = {}, notes = {};
  for (const h of HORIZONS) {
    if (hz.type === "chronic" && !h.family) continue;                    // changes are measured from 1995-2014: no view for today (sea level rise, not a change, is drawn from the flood window)
    if (viewIds && !viewIds.includes(h.id)) continue;
    const bands = [], raised = [], cols = Object.fromEntries(measures.map((m) => [m.key, []]));
    let mid = null;
    win.cells.forEach((cell, k) => {
      const cl = cell && cell.tas_hist != null ? climateOf(cell, h) : undefined;      // worked once per square and view
      const s = climateScores(cell, h, [hazard], cl)[hazard], m = bandMeasures(cell, h, hazard, cl);
      bands.push(s ? s.score : 0);
      if (hazard === "wildfire") raised.push(s ? wildfireRaised(cell, h, cl) : 0);
      for (const x of measures) cols[x.key].push(m ? m[x.key] : null);
      if (k === centre) mid = s;
    });
    const view = { bands: bands.join("") };
    if (hazard === "wildfire") view.raised = raised.join("");
    for (const x of measures) {
      if (x.where === "view") view[x.key] = cols[x.key];
      else if (!(x.key in fixed)) fixed[x.key] = cols[x.key];             // the same in every view: kept once
    }
    views[h.id] = view;
    notes[h.id] = hazard === "tropical_cyclone"
      ? (h.family ? ["Score held at today's: the squares show 1980 to 2024 storms in every view"] : [])
      : [...(mid?.notes || []), ...(mid?.note ? [`At the asset's square: ${mid.note}`] : [])];
  }
  return {
    hazard, grid: "clim", rows: win.rows, cols: win.cols, res: win.res, n: win.n, r0: win.r0, c0: win.c0, north: win.north, west: win.west,
    measures, fixed, views, notes,
    legend: hz.bands, measure: hz.measure, source: hz.source, ...CLIMATE_CAPTION[hazard],
  };
}
