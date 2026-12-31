// The ZIP export (c005): the files the engine can already make for a portfolio, in one ZIP. The PDF summary, the Excel workbook and
// the CSV (the card's three downloads); the seven charts of the PDF summary as PNGs; for each mapped asset its 18 hazard maps as PNGs
// (c003) and its nine per-hazard PDFs (c004); an index of the maps; a README. Written by exports.js's own ZIP writer: no library.
// Display only: no score, impact or value at risk is made or changed here. Spec: Climate/specs/c005 (Formula, rules 4 to 9).
import { zip, toCsv, toXlsx, csvCell, csvClosing } from "./exports.js";
import { buildPdf, buildHazardPdf, hazardPdfMaps, hazardPdfName, hazardPdfViews, hazardViewNotes, assetSlug, ukDate, PDF_CHARTS } from "./report.js";
import { mapPng, mapFileName } from "./maprender.js";
import { unreadNote, mixedNote } from "./sums.js";
import { chartPng } from "./chartpng.js";
import { HAZARD_IDS } from "./hazards.js";
import { GRIDS } from "./grids.js";
import { EXPORT_TTL_SECONDS, HORIZON, LIMITS, REPORT } from "./config.js";

// 24 MiB: under the 25 MiB a Workers KV value may hold (rule 5). AFC's choice, set from KV's limit.
export const ZIP_BUDGET = 24 * 1024 * 1024;
const RESERVE = 64 * 1024;                         // kept for maps/index.csv and README.txt, which are deflated and are not checked against the budget
const FOCUS = "ssp585_2050";                       // the view that ranks the assets, as the PDF's "most exposed" list does
const NOT_BUILT = "could not be made";
const INDEX = "maps/index.csv", README = "README.txt";

// Rule 4 and the first half of rule 5, pure: the names, and which assets get maps and PDFs. Every path is relative to the ZIP's own
// folder `root`; the entry is `${root}/${path}`. `mapped`: the located assets (a.overall set) in the PDF's "most exposed" order (overall
// score at 2050 SSP5-8.5 down, then damage % at that view down, then a.i up), the first LIMITS.zipMapAssets, each with its folder
// "<NN>-<slug>" and, for each hazard in HAZARD_IDS order, the two views that have a map, their file names and the PDF's. `without`:
// every other asset, in order of a.i, with why it has none.
export function zipPlan(result) {
  const root = `${REPORT.filePrefix}-${result.checked_on}`;
  const pad = result.assets.length >= 100 ? 3 : 2;
  const nn = (a) => String(a.i).padStart(pad, "0");
  const damage = (a) => a.risk?.per?.[FOCUS]?.ead_pct ?? 0, k = LIMITS.zipMapAssets;
  const ranked = result.assets.filter((a) => a.overall).sort((p, q) => q.overall[FOCUS].score - p.overall[FOCUS].score || damage(q) - damage(p) || p.i - q.i);
  const mapped = ranked.slice(0, k).map((a) => {
    const folder = `${nn(a)}-${assetSlug(a.name)}`;
    const hazards = HAZARD_IDS.map((hazard) => {
      const views = hazardPdfViews(hazard);
      return { hazard, views, files: views.map((v) => `maps/${folder}/${mapFileName(hazard, v)}`), pdf: `assets/${folder}/${hazardPdfName(result, a, hazard)}` };
    });
    return { a, nn: nn(a), folder, hazards };
  });
  const chosen = new Set(mapped.map((m) => m.a));
  const without = result.assets.filter((a) => !chosen.has(a)).sort((p, q) => p.i - q.i)
    .map((a) => ({ a, nn: nn(a), why: a.overall ? `not among the ${k} most exposed in 2050 under SSP5-8.5` : "not located" }));
  return {
    root, filename: `${root}.zip`, mapped, without,
    report: [`report/${root}.pdf`, `report/${root}.xlsx`, `report/${root}.csv`],
    charts: PDF_CHARTS.map((p) => `charts/${p.file}`),
  };
}

// ---------------------------------------------------------------- maps/index.csv (the spec's columns)
const COLUMNS = ["ref", "asset", "hazard", "view", "view_label", "file", "status", "grid", "squares", "square_deg", "north", "west", "own_square", "score", "notes", "basemap"];
const r6 = (x) => Math.round(x * 1e6) / 1e6;       // numbers, not strings: csvCell puts no "'" before a negative number

function ownSquare(meta) {
  if (meta.grid === "flood") return meta.own === GRIDS.flood.nodata ? "sea or no data" : (meta.own / GRIDS.flood.scale).toFixed(1);
  return meta.own ? meta.own : "";
}

// One row of the index. `row`: { a, hazard, view, file, status, meta }. A row whose map is not drawn or left out keeps ref to view_label,
// status, score and notes, and leaves the rest blank.
function indexCells({ a, hazard, view, file, status, meta }) {
  const drawn = status === "drawn" && meta;
  return [a.ref, a.name, hazard, view, HORIZON[view].short, file ?? "", status,
    ...(drawn ? [meta.grid, meta.n, r6(meta.res), r6(meta.north), r6(meta.west), ownSquare(meta)] : Array(6).fill("")),
    a.scores?.[hazard]?.[view]?.score, hazardViewNotes(a, hazard, view).join("; "), drawn ? (meta.basemap ?? "") : ""];
}

const indexCsv = (rows) => "﻿" + [COLUMNS, ...rows.map(indexCells)].map((cells) => cells.map(csvCell).join(",")).join("\r\n") + "\r\n";

// ---------------------------------------------------------------- README.txt (UTF-8, CRLF; a section with nothing in it is left out)
function readme({ result, plan, rows, missing, leftOut, links }) {
  const S = result.summary;
  const base = rows.some((r) => r.status === "drawn" && r.meta?.basemap);
  // River maps drawn from the 90 m window (c053): their squares are under 0.001 degree (the 1 km ones are 0.0083).
  const fine = rows.some((r) => r.hazard === "river_flood" && r.status === "drawn" && r.meta?.res < 0.001);
  const out = [
    "Physical climate risk screening by Air & Flood Consultants",
    `Checked on ${ukDate(result.checked_on)}. ${S.assets} assets, ${S.located} located. Maps and per-hazard PDFs for ${plan.mapped.length} of them.`,
    "",
    csvClosing(result),
    ...(result.unread ? [unreadNote(result.unread)] : []),     // money figures not read (c216), when there are some
    ...(S.mixed ? [mixedNote(S.mixed, S.total_value != null, result.assets.filter((a) => a.location))] : []),   // more than one currency (c257, c265)
    "",
    "What is inside",
    "report/   The PDF summary, the Excel workbook and the CSV: the same files as the card's downloads. The PDF summary has the portfolio map as it was in the card, when the card sent it (base map (c) OpenStreetMap contributors, OpenFreeMap).",
    "charts/   The seven charts of the PDF summary as pictures, at Today and 2050 under SSP5-8.5 (very high emissions).",
    `maps/index.csv   One row per map: asset, hazard, view, file, status, the grid, the asset's own square (on coastal flood and sea level maps, the depth the score read, which can differ from that square's value), its score and flags. Status is drawn (the picture is in maps/), not drawn (no picture of this map in this ZIP; when the map was drawn but its picture could not be made, the asset's hazard PDF, if it is in this ZIP, still shows it) or left out (to keep the ZIP under ${ZIP_BUDGET / 1048576} MiB).`,
    "maps/NN-asset/   Hazard maps round each asset: the five acute hazards today and in 2050 under SSP5-8.5, the four chronic hazards in 2050 and 2100 under SSP5-8.5.",
    "assets/NN-asset/   One PDF per hazard: the score in every view, the reasons, the figures, the flags, two maps and the limits that apply.",
    "",
    "How the maps are drawn",
    "Squares use the same bands and colours as the scores in the table and the card's map. Flood and sea level squares are about 1 km"
      + (fine ? "; river flood squares are about 90 m where the score reads the 90 m map" : "") + "; the other hazards' about 28 km. "
      + (base ? "Coast and borders: Natural Earth 1:10m (public domain). " : "Coast and borders are not drawn on these maps this time (the basemap column of maps/index.csv is blank). ")
      + "There is no street map underneath.",
  ];
  const section = (title, lines) => { if (lines.length) out.push("", title, ...lines); };
  section("Assets without maps", plan.without.map((w) => `${w.nn} ${w.a.name}: ${w.why}`));
  section("Not included", missing.map((m) => `${m.path}: ${m.why}`));
  section(`Left out to keep the ZIP under ${ZIP_BUDGET / 1048576} MiB`, leftOut);
  out.push("", "Data and licences", result.attribution, "", `The download link for this ZIP works for ${EXPORT_TTL_SECONDS / 3600} hours. Need a site-specific assessment? ${links.exportFooter}`);
  return out.join("\r\n") + "\r\n";
}

// ---------------------------------------------------------------- the ZIP
// `result`: the full re-scored result; `reader`: a Reader (its tile cache is cleared after each asset); `image`: the card's map picture
// (JPEG bytes) or null; `reportId`, `info`, `links` as the other downloads take them (REPORT and LINKS). Makes every part in the order
// of rule 5, each inside its own try, adds it while the running total stays under the budget, and returns { bytes, filename, included,
// missing, left_out }: the paths in the ZIP, the parts that could not be made (with why), and the parts not made to keep to the budget.
// Throws only if nothing but the README and the index could be made (the route then answers 500).
export async function buildZip({ result, reader, image, reportId, info, links, budget = ZIP_BUDGET }) {
  const plan = zipPlan(result), enc = new TextEncoder();
  const entries = [], included = [], missing = [], leftOut = [];
  // What an entry costs: its local and central headers (30 + 46 bytes, the name twice) and its data before deflate, so an upper bound.
  const cost = (path, data) => 30 + 46 + 2 * enc.encode(`${plan.root}/${path}`).length + (typeof data === "string" ? enc.encode(data).length : data.length);
  let total = 22;                                                      // the end record
  const add = (path, data, store) => { entries.push({ name: `${plan.root}/${path}`, data, store }); included.push(path); total += cost(path, data); };
  const fits = (path, data) => total + cost(path, data) <= budget - RESERVE;
  // The parts that are always added: the report files and the charts.
  const always = async (path, make) => { try { add(path, await make(), !path.endsWith(".csv")); } catch { missing.push({ path, why: NOT_BUILT }); } };
  const [pdfPath, xlsxPath, csvPath] = plan.report;
  await always(pdfPath, () => buildPdf({ result, image, reportId, info, footerUrl: links.pdfFooter }));
  await always(xlsxPath, () => toXlsx(result, links.exportFooter));
  await always(csvPath, async () => toCsv(result, links.exportFooter));
  for (const [i, p] of PDF_CHARTS.entries()) await always(plan.charts[i], async () => chartPng(p.make(result)));

  // One row of the index for each planned map, in plan order.
  const rows = [];
  for (const m of plan.mapped) for (const hz of m.hazards) hz.views.forEach((view, j) => rows.push({ a: m.a, hazard: hz.hazard, view, file: "", status: "left out", meta: null, path: hz.files[j] }));
  let at = 0, stopped = false;
  for (const m of plan.mapped) {
    for (const hz of m.hazards) {
      const mine = rows.slice(at, at + hz.views.length);
      at += hz.views.length;
      if (stopped) { mine.forEach((r) => leftOut.push(r.path)); leftOut.push(hz.pdf); continue; }
      let draws = [null, null];
      try { draws = await hazardPdfMaps(reader, m.a, hz.hazard); } catch { draws = [null, null]; }
      for (const [j, r] of mine.entries()) {
        const draw = draws[j] ?? null;
        if (stopped) { leftOut.push(r.path); continue; }
        if (!draw) { r.status = "not drawn"; continue; }
        r.status = "drawn"; r.meta = draw.meta;
        try {
          const data = await mapPng(draw, { scale: 2 });
          if (!fits(r.path, data)) { stopped = true; r.status = "left out"; r.meta = null; leftOut.push(r.path); continue; }
          add(r.path, data, true); r.file = r.path;
        } catch { r.status = "not drawn"; r.meta = null; missing.push({ path: r.path, why: NOT_BUILT }); }   // no PNG, so the index row is the one of a map not drawn
      }
      if (stopped) { leftOut.push(hz.pdf); continue; }
      try {
        const data = await buildHazardPdf({ result, asset: m.a, hazard: hz.hazard, maps: draws, reportId, info, footerUrl: links.pdfFooter });
        if (!fits(hz.pdf, data)) { stopped = true; leftOut.push(hz.pdf); } else add(hz.pdf, data, true);
      } catch { missing.push({ path: hz.pdf, why: NOT_BUILT }); }
    }
    reader.tiles?.clear?.();                                           // rule 9: the tiles of this asset go before the next asset's are read
  }
  if (!included.length) throw new Error("No part of the ZIP could be made");
  // The index and the README last, deflated where the platform can (they are what the 64 KiB reserve is for). Either one that cannot be
  // made is left out of the ZIP, which is still worth having.
  try { add(INDEX, indexCsv(rows), false); } catch { missing.push({ path: INDEX, why: NOT_BUILT }); }
  try { add(README, readme({ result, plan, rows, missing, leftOut, links }), false); } catch { missing.push({ path: README, why: NOT_BUILT }); }
  return { bytes: await zip(entries, { date: result.checked_on }), filename: plan.filename, included, missing, left_out: leftOut };
}
