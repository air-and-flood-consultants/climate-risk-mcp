// HTTP API the result card calls.
//   POST /api/screen  { assets: [...] }                         -> full result (assets uploaded or pasted in the card)
//   POST /api/export  { format: csv|xlsx|pdf|zip, assets: [...located], image?, bounds?, unread? } -> private link, kept 24 h (zip: the three files, the charts, the maps and the per-hazard PDFs in one ZIP)
//   POST /api/export  { format: hazard-pdf, hazard, assets: [one located asset] }   -> one asset's one hazard as a PDF, same private link
//   POST /api/flood-window { lat, lon }                          -> the 1-in-100-year flood depths round one point (the card's flood layer)
//   POST /api/hazard-window { lat, lon, hazard }                 -> AFC's band, and the figures behind it, for the 17 x 17 climate squares round one point (the card's map layers for the six climate hazards)
//   GET  /export/<id>.<csv|xlsx|pdf|zip>                         -> the stored file
// Exports are re-scored on the server from the assets' coordinates: the browser never supplies scores.
import { screenPortfolio, buildResult } from "./screen.js";
import { toCsv, toXlsx } from "./exports.js";
import { buildPdf, buildHazardPdf, hazardPdfMaps, hazardPdfName } from "./report.js";
import { buildZip, ZIP_BUDGET } from "./zipexport.js";
import { Reader } from "./grids.js";
import { CLIMATE_IDS, HAZARD_IDS } from "./hazards.js";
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
  zip: "application/zip",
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

// The coordinates of an asset as the card sends it (direct or under `location`), or null: only located assets are re-scored.
function pointOf(a) {
  const lat = Number(a?.location?.latitude ?? a?.latitude), lon = Number(a?.location?.longitude ?? a?.longitude);
  return Number.isFinite(lat) && Number.isFinite(lon) && !(lat === 0 && lon === 0) ? { lat, lon } : null;
}

// Re-scores the assets the card sends from their coordinates (the browser never supplies a score): { error } or { out }, the full result.
// Only located assets are re-scored (no address searches); assets that weren't located keep their note. One with a refused_point is
// screened at that point, so that the engine refuses it by its own rule and keeps the point.
async function rescore(list, env, origin) {
  const assets = list.slice(0, LIMITS.maxAssets).map((a) => {
    const p = pointOf(a), has = !!p, lat = p?.lat, lon = p?.lon, refused = has ? null : a.refused_point;
    return { ref: a.ref, name: a.name, address: null, city: a.city, country: a.country, type: a.type, value: a.value, revenue: a.revenue,
      value_currency: a.value_currency, revenue_currency: a.revenue_currency,   // checked by moneyMarks, not trusted (c257)
      latitude: has ? lat : refused?.latitude ?? null, longitude: has ? lon : refused?.longitude ?? null,
      _given: a.address, _precision: a?.location?.precision, _found: a?.location?.found_as, _read: refused?.precision,
      _problem: has ? null : (a.problem || (refused ? null : "Not located")) };
  });
  const run = await screenPortfolio(assets.map((a) => (a.latitude == null ? { ...a, name: a.name || "Asset" } : a)), env, { origin, search: false });
  if (run.error) return { error: run.error };
  run.assets.forEach((a, i) => {
    const src = assets[i];
    a.address = src._given || null;
    if (a.location) { if (src._precision) a.location.precision = String(src._precision).slice(0, 80); a.location.found_as = src._found ? String(src._found).slice(0, 300) : null; }
    else {
      a.problem = src._problem || a.problem;
      // the point was read back as coordinates: how it was first found is the text that was sent, on its refused_point or, for an
      // asset sent as located and refused now, on its location
      const how = src._read ?? src._precision;
      if (a.refused_point && a.refused_point.precision != null && typeof how === "string" && how) a.refused_point.precision = how.slice(0, 80);
    }
  });
  return { out: buildResult(run, today()).full };
}

function jpeg(body) {
  if (typeof body.image !== "string" || body.image.length < 100 || body.image.length > 3_000_000) return null;
  try {
    const b = base64ToBytes(body.image);
    return b[0] === 0xff && b[1] === 0xd8 ? b : null;
  } catch { return null; }
}

// The card's count of money figures not read (c216). The card sends back the numbers the first screening read, so the server
// cannot count the texts again. Checked, not trusted: anything malformed is ignored.
function unreadOf(u) {
  const first = typeof u?.first === "string" ? u.first.replace(/[\u0000-\u001f\s]+/g, " ").trim().slice(0, 30) : "";
  return Number.isInteger(u?.count) && u.count >= 1 && u.count <= 2 * LIMITS.maxAssets && first ? { count: u.count, first } : null;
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
      if (fmt === "hazard-pdf") return await hazardPdfExport(body, env, origin);   // awaited, so a throw reaches the catch below
      if (!TYPES[fmt]) return apiError("BAD_REQUEST", "Format must be csv, xlsx, pdf or zip.");
      if (!env.EXPORTS) return apiError("NO_STORAGE", "Downloads aren't set up on this server yet.", 503);
      if (body.assets.length > LIMITS.maxAssets) return apiError("TOO_MANY", `Up to ${LIMITS.maxAssets} assets.`);
      const re = await rescore(body.assets, env, origin);
      if (re.error) return json({ error: re.error }, 422);
      const out = re.out;
      const unread = out.unread || unreadOf(body.unread);   // the server's own count first: a text sent straight to this route
      if (unread) out.unread = unread;
      const id = randomId();
      if (fmt === "zip") return await zipExport(out, id, jpeg(body), env, origin);   // awaited, so its own catch answers a throw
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
      const fine = reply.river90;                                  // the 90 m river squares (c053), only where the score reads that map
      return json({ ...reply, river: bytesToBase64(reply.river), coastal: bytesToBase64(reply.coastal),
        ...(fine ? { river90: { ...fine, river: bytesToBase64(fine.river), mask: bytesToBase64(fine.mask) } } : {}) });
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

// One asset's one hazard as a PDF (c004): the asset is re-scored from its coordinates, c003's two maps are read and drawn, and the file is
// stored as the portfolio downloads are (private link, 24 hours; serveExport serves it as /export/<id>.pdf).
async function hazardPdfExport(body, env, origin) {
  const bad = apiError("BAD_REQUEST", "Send one located asset and a hazard.");
  if (!env.EXPORTS) return apiError("NO_STORAGE", "Downloads aren't set up on this server yet.", 503);
  const hazard = body.hazard;
  if (body.assets.length !== 1 || !pointOf(body.assets[0]) || typeof hazard !== "string" || !HAZARD_IDS.includes(hazard)) return bad;
  const re = await rescore(body.assets, env, origin);
  if (re.error) return json({ error: re.error }, 422);
  const out = re.out, asset = out.assets[0];
  if (!asset.overall) return apiError("NOT_SCORED", asset.problem || "This asset couldn't be scored.", 422);
  const maps = await hazardPdfMaps(new Reader(env, origin), asset, hazard);
  const id = randomId();
  const bytes = await buildHazardPdf({ result: out, asset, hazard, maps, reportId: id, info: REPORT, footerUrl: LINKS.pdfFooter });
  const filename = hazardPdfName(out, asset, hazard);
  try {
    await env.EXPORTS.put(`x/${id}`, bytes, { expirationTtl: EXPORT_TTL_SECONDS, metadata: { filename, fmt: "pdf" } });
  } catch (e) {
    console.error("hazard pdf store failed", e?.stack || e);
    return apiError("STORAGE_FAILED", "The PDF was made but couldn't be saved. Please try again in a moment.", 503);
  }
  return json({ url: `${origin}/export/${id}.pdf`, filename, expires_in_hours: Math.round(EXPORT_TTL_SECONDS / 3600) });
}

// The ZIP (c005): the PDF summary, the Excel workbook and the CSV, the seven charts, and the maps and per-hazard PDFs of the most exposed
// assets, in one file, stored as the other downloads are (private link, 24 hours; serveExport serves it as /export/<id>.zip, an
// attachment). The portfolio is already re-scored. A part that cannot be made is left out and named in the ZIP's README, so only a ZIP
// with nothing in it, one over the budget (which buildZip prevents), or a failed store write is an error: a plain sentence, no stack.
async function zipExport(out, id, image, env, origin) {
  try {
    const made = await buildZip({ result: out, reader: new Reader(env, origin), image, reportId: id, info: REPORT, links: LINKS });
    if (made.bytes.length > ZIP_BUDGET + 1024 * 1024) throw new Error(`The ZIP is ${made.bytes.length} bytes, over its budget`);
    await env.EXPORTS.put(`x/${id}`, made.bytes, { expirationTtl: EXPORT_TTL_SECONDS, metadata: { filename: made.filename, fmt: "zip" } });
    return json({ url: `${origin}/export/${id}.zip`, filename: made.filename, expires_in_hours: Math.round(EXPORT_TTL_SECONDS / 3600) });
  } catch (e) {
    console.error("zip export failed", e?.stack || e);
    return apiError("FAILED", "The ZIP couldn't be made. Please try again.", 500);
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
