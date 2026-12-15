// HTTP API the result card calls.
//   POST /api/screen  { assets: [...] }                         -> full result (assets uploaded or pasted in the card)
//   POST /api/export  { format: csv|xlsx|pdf, assets: [...located], image?, bounds? } -> private link, kept 24 h
//   POST /api/flood-window { lat, lon }                          -> the 1-in-100-year flood depths round one point (the card's flood layer)
//   POST /api/hazard-window { lat, lon, hazard }                 -> AFC's band, and the figures behind it, for the 17 x 17 climate squares round one point (the card's map layers for the six climate hazards)
//   GET  /export/<id>.<csv|xlsx|pdf>                             -> the stored file
// Exports are re-scored on the server from the assets' coordinates: the browser never supplies scores.
import { screenPortfolio, buildResult } from "./screen.js";
import { toCsv, toXlsx } from "./exports.js";
import { buildPdf } from "./report.js";
import { Reader, GRIDS } from "./grids.js";
import { viewOf, climateOf, climateScores, bandMeasures, wildfireRaised, HAZARDS, CLIMATE_IDS, BAND_MEASURES, FLOOD_DEPTH_BANDS_M, FLOOD_RINGS, SEA_LEVEL_DEPTH_BAND_M } from "./hazards.js";
import { EXPORT_TTL_SECONDS, LIMITS, REPORT, LINKS, HORIZONS } from "./config.js";

const API_CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};
const json = (obj, status = 200) => Response.json(obj, { status, headers: { ...API_CORS, "Cache-Control": "no-store" } });
const apiError = (code, message, status = 400) => json({ error: { code, message } }, status);
const TYPES = {
  csv: "text/csv; charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
};
// Stored files can also be the interactive report (made by the MCP tool for clients without the card, never by /api/export).
const SERVED = { ...TYPES, html: "text/html; charset=utf-8" };

async function readJson(request, maxBytes) {
  const len = Number(request.headers.get("content-length") || 0);
  if (len > maxBytes) return null;
  const text = await request.text();
  if (text.length > maxBytes) return null;
  try { return JSON.parse(text); } catch { return null; }
}

function randomId() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function base64ToBytes(b64) { const bin = atob(b64); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
function bytesToBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
// The flood layer draws 41 x 41 squares (20 either side of the asset's own), and the score's ring is the 3 x 3 around it.
const FLOOD_WINDOW_HALF = 20, FLOOD_RING = FLOOD_RINGS.near;
// The climate layers draw 17 x 17 squares of 0.25 degree (8 either side of the asset's own, about 470 km north to south).
const HAZARD_WINDOW_HALF = 8;
const BAD_POINT = "Send { lat, lon } in degrees: latitude from -90 to 90 and longitude from -180 to 180.";
const isPoint = (lat, lon) => typeof lat === "number" && typeof lon === "number" && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
const today = () => new Date().toISOString().slice(0, 10);

// What the caption of each climate layer says (DATA-LICENCES.md lines 8 to 12 and 20 to 25): the data's licences, each a
// link, and how AFC changed the data. The caption: "Squares: AFC's <label> score ... Data: <source>. <licences>. Changed by AFC: <changed>."
const CC_BY = "https://creativecommons.org/licenses/by/4.0/";
const CCKP = { name: "World Bank Climate Change Knowledge Portal, CC BY 4.0", url: CC_BY };
const ATLAS = { name: "IPCC AR6 Interactive Atlas dataset, CC BY 4.0", url: CC_BY };
const GRID_CHANGE = "resampled to the 0.25 degree grid, ensemble medians of 20-year means, scored into AFC's five bands; RCP views use changes from a 2 degree grid, so neighbouring squares are not independent there";
const CLIMATE_CAPTION = {
  tropical_cyclone: {
    licences: [{ name: "NOAA NCEI IBTrACS v04r01: public domain (NOAA); WMO Resolution 40 for commercial use of agency data", url: "https://doi.org/10.25921/82ty-9e16" }],
    changed: "storms of 1980 to 2024 counted within 100 km of each square's centre, so one storm counts in many neighbouring squares; scored into AFC's five bands",
  },
  wildfire: {
    licences: [{ name: "GFED5 burned area, CC BY 4.0", url: CC_BY }, { name: "CMIP6 fire weather index (Quilcaille et al.), CC BY 4.0", url: CC_BY }, CCKP, ATLAS],
    changed: "the 2001 to 2020 burnt share averaged round about 25 km and resampled to the 0.25 degree grid; future bands raised one step by fire weather from a 2.5 degree grid, or by the warmer-and-drier rule; scored into AFC's five bands",
  },
  extreme_heat: { licences: [CCKP, ATLAS], changed: GRID_CHANGE },
  temperature_rise: { licences: [CCKP, ATLAS], changed: GRID_CHANGE },
  precipitation_change: { licences: [CCKP, ATLAS], changed: GRID_CHANGE },
  drought: { licences: [CCKP, ATLAS], changed: GRID_CHANGE },
};

// AFC's band, and the figures that set it, for each square of the 17 x 17 window round (lat, lon), in every view that hazard
// has: each square is scored by climateScores, as an asset standing at its centre would be. Layout: see Climate/specs c002 (Formula, rule 2).
async function hazardWindow(lat, lon, hazard, env, origin) {
  const win = await new Reader(env, origin).climWindow(lat, lon, HAZARD_WINDOW_HALF);
  const hz = HAZARDS.find((z) => z.id === hazard), measures = BAND_MEASURES[hazard], centre = (win.n * win.n - 1) / 2;
  const fixed = {}, views = {}, notes = {};
  for (const h of HORIZONS) {
    if (hz.type === "chronic" && !h.family) continue;                    // changes are measured from 1995-2014: no view for today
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

function jpeg(body) {
  if (typeof body.image !== "string" || body.image.length < 100 || body.image.length > 3_000_000) return null;
  try {
    const b = base64ToBytes(body.image);
    return b[0] === 0xff && b[1] === 0xd8 ? b : null;
  } catch { return null; }
}

export async function handleApi(path, request, env, origin) {
  try {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: API_CORS });
    if (request.method !== "POST") return apiError("METHOD", "Use POST.", 405);

    if (path === "/api/screen") {
      const body = await readJson(request, 600_000);
      if (!body || !Array.isArray(body.assets)) return apiError("BAD_REQUEST", "Send { assets: [...] }.");
      if (body.assets.length > LIMITS.maxAssets) return apiError("TOO_MANY", `Up to ${LIMITS.maxAssets} assets can be screened in one go. Split the list and screen it in parts.`);
      const run = await screenPortfolio(body.assets, env, { origin });
      if (run.error) return json({ error: run.error }, 422);
      const out = buildResult(run, today());
      return json({ structured: out.full, text: out.text });
    }

    if (path === "/api/export") {
      const body = await readJson(request, 4_000_000);
      if (!body || !Array.isArray(body.assets)) return apiError("BAD_REQUEST", "Send { format, assets }.");
      const fmt = body.format;
      if (!TYPES[fmt]) return apiError("BAD_REQUEST", "Format must be csv, xlsx or pdf.");
      if (!env.EXPORTS) return apiError("NO_STORAGE", "Downloads aren't set up on this server yet.", 503);
      if (body.assets.length > LIMITS.maxAssets) return apiError("TOO_MANY", `Up to ${LIMITS.maxAssets} assets.`);
      // Only located assets are re-scored (no address searches); assets that weren't located keep their note.
      const assets = body.assets.slice(0, LIMITS.maxAssets).map((a) => {
        const lat = Number(a?.location?.latitude ?? a?.latitude), lon = Number(a?.location?.longitude ?? a?.longitude);
        const has = Number.isFinite(lat) && Number.isFinite(lon) && !(lat === 0 && lon === 0);
        return { ref: a.ref, name: a.name, address: has ? null : a.address, city: a.city, country: a.country, type: a.type, value: a.value, revenue: a.revenue,
          latitude: has ? lat : null, longitude: has ? lon : null, _given: a.address, _precision: a?.location?.precision, _found: a?.location?.found_as,
          _problem: has ? null : (a.problem || "Not located") };
      });
      const run = await screenPortfolio(assets.map((a) => (a.latitude == null ? { ...a, address: null, name: a.name || "Asset" } : a)), env, { origin });
      if (run.error) return json({ error: run.error }, 422);
      run.assets.forEach((a, i) => {
        const src = assets[i];
        a.address = src._given || null;
        if (a.location) { if (src._precision) a.location.precision = String(src._precision).slice(0, 40); a.location.found_as = src._found ? String(src._found).slice(0, 300) : null; }
        else a.problem = src._problem || a.problem;
      });
      const out = buildResult(run, today()).full;
      const id = randomId();
      let bytes;
      if (fmt === "csv") bytes = new TextEncoder().encode(toCsv(out, LINKS.exportFooter));
      else if (fmt === "xlsx") bytes = await toXlsx(out, LINKS.exportFooter);
      else bytes = await buildPdf({ result: out, image: jpeg(body), reportId: id, info: REPORT, footerUrl: LINKS.pdfFooter });
      const filename = `${REPORT.filePrefix}-${out.checked_on}.${fmt}`;
      await env.EXPORTS.put(`x/${id}`, bytes, { expirationTtl: EXPORT_TTL_SECONDS, metadata: { filename, fmt } });
      return json({ url: `${origin}/export/${id}.${fmt}`, filename, expires_in_hours: Math.round(EXPORT_TTL_SECONDS / 3600) });
    }

    // Read-only and stateless: the coordinates are used to cut a window out of the flood tiles and are neither stored nor logged.
    if (path === "/api/flood-window") {
      const body = await readJson(request, 1024);
      const lat = body?.lat, lon = body?.lon;
      if (!isPoint(lat, lon)) return apiError("BAD_REQUEST", BAD_POINT);
      const win = await new Reader(env, origin).floodWindow(lat, lon, FLOOD_WINDOW_HALF);
      const flood = GRIDS.flood;
      const views = {};
      for (const h of HORIZONS) { const v = viewOf(h); views[h.id] = { layer: v.flood, notes: v.notes }; }
      return json({
        r0: win.r0, c0: win.c0, n: win.n, res: win.res, north: win.north, west: win.west,
        rp: 100, scale: flood.scale, nodata: flood.nodata, layers: win.layers,
        bands_dm: [1, Math.round(FLOOD_DEPTH_BANDS_M[4] * flood.scale), Math.round(FLOOD_DEPTH_BANDS_M[5] * flood.scale)], ring: FLOOD_RING,
        slr_bands_dm: [1, Math.round(SEA_LEVEL_DEPTH_BAND_M * flood.scale)], rings: { near: FLOOD_RINGS.near, far: FLOOD_RINGS.far },
        river: bytesToBase64(win.river), coastal: bytesToBase64(win.coastal), views,
        source: "WRI Aqueduct Floods v2 (Ward et al. 2020), CC BY 4.0",
      });
    }

    // Read-only and stateless, like /api/flood-window: nothing is stored and no coordinate is logged.
    if (path === "/api/hazard-window") {
      const body = await readJson(request, 1024);
      const lat = body?.lat, lon = body?.lon, hazard = body?.hazard;
      if (!isPoint(lat, lon)) return apiError("BAD_REQUEST", BAD_POINT);
      if (!CLIMATE_IDS.includes(hazard)) return apiError("BAD_REQUEST", `Send a hazard: one of ${CLIMATE_IDS.join(", ")}.`);
      return json(await hazardWindow(lat, lon, hazard, env, origin));
    }

    return apiError("NOT_FOUND", "Not found.", 404);
  } catch (e) {
    console.error("api failed", path, e?.stack || e);
    return apiError("FAILED", "Something went wrong. Please try again.", 500);
  }
}

export async function serveExport(id, ext, env) {
  if (!env.EXPORTS || !/^[A-Za-z0-9_-]{16,32}$/.test(id) || !SERVED[ext]) return new Response("Not found", { status: 404 });
  const { value, metadata } = await env.EXPORTS.getWithMetadata(`x/${id}`, { type: "arrayBuffer" });
  if (!value || metadata?.fmt !== ext) {
    return new Response(
      "<!doctype html><meta charset=utf-8><title>Link expired</title><body style=\"font-family:Helvetica,Arial,sans-serif;padding:32px\"><h1>This download has expired</h1><p>Download links work for 24 hours. Go back to the result in your chat (ChatGPT or Claude) and download it again, or run the screening again in your AI assistant for new links.</p></body>",
      { status: 404, headers: { "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex" } },
    );
  }
  return new Response(value, {
    headers: {
      "Content-Type": SERVED[ext],
      "Content-Disposition": `${ext === "pdf" || ext === "html" ? "inline" : "attachment"}; filename="${metadata?.filename || `export.${ext}`}"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
