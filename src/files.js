// The interactive report, Excel, PDF and CSV files for clients without the result card. On the Worker they go to the
// EXPORTS KV store at a private link for 24 hours (as the card's downloads do); in the local build, env.SAVE_FILE
// writes them to disk.
import { toCsv, toXlsx } from "./exports.js";
import { buildPdf } from "./report.js";
import { EXPORT_TTL_SECONDS, REPORT, LINKS } from "./config.js";

const LABEL = {
  html: "Interactive report (the map, table and charts for every scenario and year; opens in a browser)",
  xlsx: "Excel workbook (every asset, hazard and view, with the method)",
  pdf: "PDF report with charts",
  csv: "CSV (one row per asset)",
};

function randomId() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// html: the interactive report page (tool.js reportPage), if there is one.
// Returns { files: [{ label, where }], note } or { files: null, note } when there is nowhere to keep them.
export async function makeFiles(full, env, origin, { html = null } = {}) {
  const store = typeof env?.SAVE_FILE === "function" ? "disk" : env?.EXPORTS ? "kv" : null;
  if (!store) return { files: null, note: "" };
  const id = randomId();
  const files = [];
  for (const fmt of [html ? "html" : null, "xlsx", "pdf", "csv"].filter(Boolean)) {
    let bytes;
    if (fmt === "html") bytes = new TextEncoder().encode(html);
    else if (fmt === "csv") bytes = new TextEncoder().encode(toCsv(full, LINKS.exportFooter));
    else if (fmt === "xlsx") bytes = await toXlsx(full, LINKS.exportFooter);
    else bytes = await buildPdf({ result: full, image: null, reportId: id, info: REPORT, footerUrl: LINKS.pdfFooter });
    const filename = `${REPORT.filePrefix}-${full.checked_on}-${id.slice(0, 6)}.${fmt}`;
    if (store === "disk") {
      files.push({ label: LABEL[fmt], where: await env.SAVE_FILE(filename, bytes) });
    } else {
      await env.EXPORTS.put(`x/${id}${fmt}`, bytes, { expirationTtl: EXPORT_TTL_SECONDS, metadata: { filename, fmt } });
      files.push({ label: LABEL[fmt], where: `${origin}/export/${id}${fmt}.${fmt}` });
    }
  }
  const note = store === "kv" ? `Links work for ${Math.round(EXPORT_TTL_SECONDS / 3600)} hours, for anyone who has them; nothing else is kept.` : "";
  return { files, note };
}
