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
import { Reader } from "./grids.js";
import { CLIMATE_IDS } from "./hazards.js";
import { floodWindowReply, hazardWindow } from "./window.js";
import { EXPORT_TTL_SECONDS, LIMITS, REPORT, LINKS } from "./config.js";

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
const BAD_POINT = "Send { lat, lon } in degrees: latitude from -90 to 90 and longitude from -180 to 180.";
const isPoint = (lat, lon) => typeof lat === "number" && typeof lon === "number" && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
const today = () => new Date().toISOString().slice(0, 10);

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
      const reply = await floodWindowReply(new Reader(env, origin), lat, lon);
      return json({ ...reply, river: bytesToBase64(reply.river), coastal: bytesToBase64(reply.coastal) });
    }

    // Read-only and stateless, like /api/flood-window: nothing is stored and no coordinate is logged.
    if (path === "/api/hazard-window") {
      const body = await readJson(request, 1024);
      const lat = body?.lat, lon = body?.lon, hazard = body?.hazard;
      if (!isPoint(lat, lon)) return apiError("BAD_REQUEST", BAD_POINT);
      if (!CLIMATE_IDS.includes(hazard)) return apiError("BAD_REQUEST", `Send a hazard: one of ${CLIMATE_IDS.join(", ")}.`);
      return json(await hazardWindow(new Reader(env, origin), lat, lon, hazard));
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
