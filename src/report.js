// A short branded PDF summary of a portfolio screening (A4 landscape): the portfolio at a glance, an optional
// picture of the map the user saw, the assets with their scores, and the method. Text comes only from the
// server-side screening; the only thing taken from the browser is the picture of the map.
import { PDFDocument, StandardFonts, rgb, PDFString } from "pdf-lib";
import { chartScenarios, chartHazardBars, chartTreemap, chartBubbles, chartArrows } from "./charts.js";
import { SWAP } from "./ascii.js";
import { HAZARDS, heatDays, fireRatio, toward0, noTodayText } from "./hazards.js";
import { HORIZONS, HORIZON, KEY_HORIZONS, SCENARIOS, YEARS, REPORT, attributionFor } from "./config.js";
import { LIMIT_HAZARDS, scenariosFor, orderLine } from "./screen.js";
import { mapWindow, mapFrame, basemapFor, hazardMapDraw } from "./maprender.js";
import { BASIS_NOTE, SCORE_NOTE } from "./exports.js";
import { unreadNote, mixedNote } from "./sums.js";
import { jumpLine, jumpCount, LEFT_OPENING, BELOW_TODAY_NOTE } from "./river.js";
import { buildLabel } from "./changes.js";

const hex = (h) => { const n = parseInt(h.replace("#", ""), 16); return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
const C = { blue: hex("#357CA2"), blueDark: hex("#2B6585"), blueLight: hex("#ABC9DE"), stripe: hex("#E6EDF4"), line: hex("#D9E3EB"),
  text: hex("#111111"), muted: hex("#5F5F5F"), orange: hex("#CC885A"), white: rgb(1, 1, 1) };
const BANDC = [null, ["#1A9850", true], ["#91CF60", false], ["#FEE08B", false], ["#FC8D59", false], ["#D73027", true]];
const PW = 841.89, PH = 595.28, M = 36, W = PW - 2 * M;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const ukDate = (iso) => { const [y, m, d] = String(iso).split("-").map(Number); return y && m && d ? `${d} ${MONTHS[m - 1]} ${y}` : String(iso); };

// The document and its helpers, shared by the portfolio PDF (buildPdf) and the hazard PDF (buildHazardPdf). One object `d`: the
// helpers, `d.pdf`, `d.font` and `d.bold`, and the state they share: `d.page` (the page being drawn), `d.y` (where the next line
// goes), `d.pages`, `d.titles` (the title each page was made with) and `d.cont` (the title `para` gives a page it adds).
export async function makeDoc({ result: r, reportId, info }) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(info.title); pdf.setAuthor("Air & Flood Consultants"); pdf.setSubject(info.subject);
  pdf.setCreator(info.creator); pdf.setProducer("Air & Flood Consultants");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ok = new Map();
  const clean = (t) => [...String(t ?? "")].map((ch) => {
    if (SWAP[ch]) return SWAP[ch];
    if (!ok.has(ch)) { try { font.encodeText(ch); ok.set(ch, true); } catch { ok.set(ch, false); } }
    return ok.get(ch) ? ch : "?";
  }).join("");
  const wrap = (t, f, size, width) => {
    const out = [];
    for (const p of clean(t).split("\n")) {
      let line = "";
      for (const w of p.split(/\s+/).filter(Boolean)) {
        const tt = line ? `${line} ${w}` : w;
        if (f.widthOfTextAtSize(tt, size) <= width || !line) line = tt; else { out.push(line); line = w; }
      }
      out.push(line);
    }
    return out;
  };
  const fit = (t, f, size, width) => { let s = clean(t); if (f.widthOfTextAtSize(s, size) <= width) return s; while (s.length > 1 && f.widthOfTextAtSize(s + "...", size) > width) s = s.slice(0, -1); return s + "..."; };

  // The head's right-hand text, on every page: the date, the build that made the result (c077) and the reference. A title
  // starts 34 points in, beside the logo; cut by fitTitle it stops short of this text by the gap it keeps from the logo.
  const release = buildLabel(r);
  const right = [ukDate(r.checked_on), release[0].toUpperCase() + release.slice(1), ...(reportId ? [`Ref ${reportId.slice(0, 8).toUpperCase()}`] : [])].join("  ·  ");
  const rightWidth = font.widthOfTextAtSize(clean(right), 8);
  const titleRoom = W - 34 - rightWidth - 8;
  // A title is measured a character at a time: drawText sets the letters without the kerning that widthOfTextAtSize counts for
  // a whole string, so the drawn title can be wider than that figure says.
  const across = (s, f, size) => [...s].reduce((t, ch) => t + f.widthOfTextAtSize(ch, size), 0);
  const fitTitle = (t, f, size) => { let s = clean(t); if (across(s, f, size) <= titleRoom) return s; while (s.length > 1 && across(s + "...", f, size) > titleRoom) s = s.slice(0, -1); return s + "..."; };

  const d = { pdf, font, bold, clean, wrap, fit, fitTitle, page: undefined, y: undefined, pages: [], titles: [], cont: info.title + " (continued)" };
  const text = (t, x, yy, { f = font, size = 9, color = C.text } = {}) => d.page.drawText(clean(t), { x, y: yy, size, font: f, color });
  const logo = (x, top, size) => {
    const sc = size / 100;
    d.page.drawSvgPath("M20 0 H80 A20 20 0 0 1 100 20 V80 A20 20 0 0 1 80 100 H20 A20 20 0 0 1 0 80 V20 A20 20 0 0 1 20 0 Z", { x, y: top, scale: sc, color: C.blueLight });
    d.page.drawSvgPath("M30 55 V38 L50 24 L70 38 V55", { x, y: top, scale: sc, borderColor: C.orange, borderWidth: 5, borderLineCap: 1 });
    d.page.drawSvgPath("M28 70 Q33.5 62 39 70 Q44.5 78 50 70 Q55.5 62 61 70 Q66.5 78 72 70", { x, y: top, scale: sc, borderColor: C.orange, borderWidth: 5, borderLineCap: 1 });
  };
  const newPage = (title) => {
    d.page = pdf.addPage([PW, PH]); d.pages.push(d.page); d.titles.push(title); d.y = PH - M;
    logo(M, d.y, 26);
    text("AIR & FLOOD CONSULTANTS", M + 34, d.y - 10, { f: bold, size: 7.5, color: C.muted });
    text(title, M + 34, d.y - 24, { f: bold, size: d.pages.length === 1 ? 16 : 12, color: C.blueDark });
    text(right, PW - M - rightWidth, d.y - 10, { size: 8, color: C.muted });
    d.y -= 34;
    d.page.drawLine({ start: { x: M, y: d.y }, end: { x: PW - M, y: d.y }, thickness: 1.1, color: C.blue });
    d.y -= 14;
  };
  const para = (t, { x = M, width = W, f = font, size = 8.8, color = C.text, gap = 3 } = {}) => {
    for (const l of wrap(t, f, size, width)) { if (d.y < M + 30) newPage(d.cont); d.y -= size + gap; text(l, x, d.y + gap, { f, size, color }); }
  };
  const chip = (x, yy, s, w = 22, h = 13) => {
    if (!s) { text("-", x + w / 2 - 2, yy + 3.5, { size: 8, color: C.muted }); return; }
    const [col, white] = BANDC[s];
    d.page.drawRectangle({ x, y: yy, width: w, height: h, color: hex(col) });
    text(String(s), x + w / 2 - 2.4, yy + 3.6, { f: bold, size: 8, color: white ? C.white : C.text });
  };
  const L = [null, "Very low", "Low", "Medium", "High", "Very high"];
  const num = (v) => (v == null ? "-" : Math.round(v).toLocaleString("en-GB"));
  const pc = (v, dp = 2) => (v == null ? "-" : `${v.toFixed(dp)}%`);
  return Object.assign(d, { text, logo, newPage, para, chip, L, num, pc });
}

// The footer on every page: "Page i of n", linked to the AFC site.
export function finish(d, footerUrl) {
  d.pages.forEach((p, i) => {
    const t = `Indicative screening by Air & Flood Consultants · airandfloodconsultants.co.uk · Page ${i + 1} of ${d.pages.length}`;
    p.drawText(d.clean(t), { x: M, y: 18, size: 7, font: d.font, color: C.muted });
    const w = d.font.widthOfTextAtSize(d.clean(t), 7);
    const annot = d.pdf.context.obj({ Type: "Annot", Subtype: "Link", Rect: [M, 15, M + w, 26], Border: [0, 0, 0], A: { Type: "Action", S: "URI", URI: PDFString.of(footerUrl) } });
    p.node.addAnnot(d.pdf.context.register(annot));
  });
}

// Draws charts.js primitives (the charts, and c003's maps) on the current page: a point (u, v) of the drawing goes to
// (x0 + u sc, oy - v sc), so (x0, oy) is the top left of its box. A rect with `dash` is dashed by dash x sc; a poly with `dash` by
// `dash`, which pdf-lib sets after the path's own scale (operations.js drawSvgPath), so the scale applies to it.
export function drawItems(d, items, x0, oy, sc) {
  const { page, font, bold, clean } = d;
  const X = (v) => x0 + v * sc, Y = (v) => oy - v * sc;
  for (const it of items) {
    const fill = it.fill && it.fill !== "none" ? hex(it.fill) : undefined;
    const stroke = it.stroke ? hex(it.stroke) : undefined;
    if (it.t === "rect") {
      if (it.w <= 0 || it.h <= 0) continue;
      page.drawRectangle({ x: X(it.x), y: Y(it.y + it.h), width: it.w * sc, height: it.h * sc, color: fill, borderColor: stroke, borderWidth: stroke ? (it.sw || 1) * sc : 0,
        borderDashArray: it.dash ? it.dash.map((v) => v * sc) : undefined });
    } else if (it.t === "line") {
      page.drawLine({ start: { x: X(it.x1), y: Y(it.y1) }, end: { x: X(it.x2), y: Y(it.y2) }, thickness: (it.sw || 1) * sc, color: stroke || C.line, dashArray: it.dash ? it.dash.map((v) => v * sc) : undefined });
    } else if (it.t === "circle") {
      page.drawCircle({ x: X(it.cx), y: Y(it.cy), size: it.r * sc, color: fill, opacity: it.op ?? 1, borderColor: stroke, borderWidth: stroke ? (it.sw || 1) * sc : 0 });
    } else if (it.t === "poly") {
      const path = "M " + it.pts.map((q) => `${q[0].toFixed(2)} ${q[1].toFixed(2)}`).join(" L ") + (it.close ? " Z" : "");
      page.drawSvgPath(path, { x: x0, y: oy, scale: sc, color: it.close ? fill : undefined, borderColor: stroke, borderWidth: stroke ? (it.sw || 1) : 0, borderDashArray: it.dash });
    } else if (it.t === "text") {
      const f = it.bold ? bold : font, size = it.size * sc, str = clean(it.text);
      const w = f.widthOfTextAtSize(str, size);
      const x = X(it.x) - (it.anchor === "middle" ? w / 2 : it.anchor === "end" ? w : 0);
      page.drawText(str, { x, y: Y(it.y), size, font: f, color: it.fill ? hex(it.fill) : C.text });
    }
  }
}

// The seven charts of the PDF summary, in the order of its pages (c005): the file each has in the ZIP's charts/ folder and the call that
// makes it, F being 2050 under SSP5-8.5. buildPdf draws from this list and the ZIP's chart PNGs are made from it, so the two cannot drift.
const FOCUS = "ssp585_2050";
export const PDF_CHARTS = [
  { file: "01-scenarios-ssp.png", make: (r) => chartScenarios(r, "ssp", { w: 520, h: 210 }) },
  { file: "02-losses-2050-ssp585.png", make: (r) => chartTreemap(r, FOCUS, { w: 520, h: 210 }) },
  { file: "03-damage-and-disruption-2050-ssp585.png", make: (r) => chartBubbles(r, FOCUS, { w: 520, h: 230 }) },
  { file: "04-damage-change-2050-ssp585.png", make: (r) => chartArrows(r, FOCUS, { w: 520, n: 10 }) },
  { file: "05-hazard-scores-today.png", make: (r) => chartHazardBars(r, "today", { w: 520 }) },
  { file: "06-hazard-scores-2050-ssp585.png", make: (r) => chartHazardBars(r, FOCUS, { w: 520 }) },
  { file: "07-scenarios-rcp.png", make: (r) => chartScenarios(r, "rcp", { w: 520, h: 200 }) },
];

// What the portfolio PDF and the text report (c162) say under their flags, and what the PDF says in their place when page 1's views
// have none (c036).
export const PORTFOLIO_FLAG_COUNTS = "Each count is the assets with that flag in at least one of the views named, and \"here\" means at those assets. The Notes columns of the Excel and CSV downloads say which assets, for every view.";
const PORTFOLIO_NO_FLAGS = "No view on page 1 uses data borrowed from another scenario or year. Flags for the other views are in the Notes columns of the Excel and CSV downloads.";

// Whether a score's note means the view uses a value borrowed from another scenario or year (c036). Four kinds of note do not:
// which river map the asset uses (written in every view, Today included), that deep water beside it is left out (c220), that
// river flooding reads lower than Today (c039) and the note that a scenario scored lower than another.
const borrowedNote = (n) => !n.startsWith("River flood: the 1 km Aqueduct map is used here") && !n.startsWith(LEFT_OPENING) && n !== BELOW_TODAY_NOTE && !n.includes(": scored lower than under ");

// The flags of the portfolio PDF and the text report (c162), for the views `H` (page 1's in the PDF, every view in the report): for
// each borrowed-value note, the views that carry it and the located assets it applies to (in at least one of those views), in order
// of first sight over views, then assets, then hazards.
export function portfolioFlags(r, H) {
  const located = r.assets.filter((a) => a.location), seen = new Map();
  for (const h of H) for (const a of located) for (const z of r.hazards) for (const n of hazardViewNotes(a, z.id, h.id).filter(borrowedNote)) {
    if (!seen.has(n)) seen.set(n, { views: new Set(), assets: new Set() });
    const f = seen.get(n);
    f.views.add(h);
    f.assets.add(a);
  }
  return { located: located.length, list: [...seen].map(([note, f]) => ({ note, views: [...f.views], assets: f.assets.size })) };
}

// The space added to the type size from line to line on the portfolio PDF's method pages, in place of para's 3 (c270), so that more
// limits fit before a ninth page. 2.2 because the smallest type there, 8 points, then keeps the 10.2 points from line to line that
// the notes beside the hazard PDFs' maps have as usually set (7.2 with 3). Size and width stay, so no line breaks at another word.
const METHOD_GAP = 2.2;

// If `stats` is an object it is filled with { pages, titles, end }, as buildHazardPdf does; `end` is the height the last line ends at.
export async function buildPdf({ result: r, image, reportId, info, footerUrl, stats }) {
  const d = await makeDoc({ result: r, reportId, info });
  const { pdf, font, bold, clean, wrap, fit, text, newPage, para, chip, L, num, pc } = d;
  const Z = r.hazards, S = r.summary;
  const KEYS = ["today", "ssp126_2050", "ssp245_2050", "ssp585_2050", "ssp585_2100", "rcp45_2050", "rcp85_2050"];
  const H = KEYS.map((k) => r.horizons.find((h) => h.id === k));
  const F = "ssp585_2050";
  const flags = portfolioFlags(r, H), starred = new Set(flags.list.flatMap((f) => f.views));
  const viewLabel = (h) => (starred.has(h) ? `${h.label} *` : h.label);   // a star: this view uses borrowed data (see Flags)

  // ---------- page 1: overview
  newPage(info.title);
  // Size 7.8 and a gap of 5 (c036): the longer paragraph then costs the "Most exposed assets" list no row.
  para(`${S.assets} asset${S.assets === 1 ? "" : "s"} screened, ${S.located} located. Scores run from 1 (Very low) to 5 (Very high) for each hazard; an asset's overall score is its highest hazard score, leaving out temperature rise and sea level rise (shown as indicators). ${BASIS_NOTE}`, { width: image ? W * 0.5 : W, size: 7.8, color: C.muted });
  // The money figures not read, when there are some (c216), in the answer's words. It takes room from the list below.
  if (r.unread) para(unreadNote(r.unread), { width: image ? W * 0.5 : W, size: 7.8 });
  d.y -= 5;
  const topY = d.y;
  const tw = image ? W * 0.5 : W * 0.62;
  // counts table
  const cx = [M, M + 120];
  const cw = (tw - 120) / 6;
  d.page.drawRectangle({ x: M, y: d.y - 16, width: tw, height: 16, color: C.blue });
  text("Assets by overall score", M + 4, d.y - 11.5, { f: bold, size: 8, color: C.white });
  [5, 4, 3, 2, 1].forEach((b, i) => text(L[b], cx[1] + i * cw + 3, d.y - 11.5, { f: bold, size: 7.5, color: C.white }));
  text("High+", cx[1] + 5 * cw + 3, d.y - 11.5, { f: bold, size: 7.5, color: C.white });
  d.y -= 16;
  for (const h of H) {
    const c = S.by_horizon[h.id].counts;
    d.y -= 15;
    text(viewLabel(h), M + 4, d.y + 4, { size: 8.5 });
    // one number per cell: the count of assets, on the band's colour when there are any (the column names the band)
    [5, 4, 3, 2, 1].forEach((b, i) => {
      const x0 = cx[1] + i * cw + 3, t = String(c[b] || 0), tw0 = bold.widthOfTextAtSize(t, 8.5);
      if (c[b]) {
        const [col, white] = BANDC[b];
        d.page.drawRectangle({ x: x0, y: d.y + 1, width: 22, height: 12, color: hex(col) });
        text(t, x0 + (22 - tw0) / 2, d.y + 4, { f: bold, size: 8.5, color: white ? C.white : C.text });
      } else text(t, x0 + (22 - font.widthOfTextAtSize(t, 8.5)) / 2, d.y + 4, { size: 8.5, color: C.muted });
    });
    text(String(S.by_horizon[h.id].high_or_above), cx[1] + 5 * cw + 3, d.y + 4, { f: bold, size: 8.5 });
    d.page.drawLine({ start: { x: M, y: d.y - 1 }, end: { x: M + tw, y: d.y - 1 }, thickness: 0.4, color: C.line });
  }
  d.y -= 9;
  text(`Each cell counts assets; High+ is High and Very high.${starred.size ? " * uses data borrowed from another scenario or year; see Flags." : ""}`, M + 4, d.y, { size: 6.5, color: C.muted });
  // value at risk
  d.y -= 16;
  text("Expected annual losses and value at risk", M, d.y, { f: bold, size: 9.5, color: C.blueDark });
  d.y -= 4;
  const vcol = [M, M + tw * 0.42, M + tw * 0.62, M + tw * 0.79];
  d.y -= 13;
  ["View", "Damage a year", "% of value", "Downtime days (sum)"].forEach((t, i) => text(t, vcol[i] + 2, d.y + 3, { f: bold, size: 7.5, color: C.muted }));
  const noDamageTotal = S.mixed && S.total_value == null;   // a mixed file (c257) whose values no one currency fits (c265)
  for (const h of H) {
    const b = S.by_horizon[h.id];
    d.y -= 12;
    text(viewLabel(h), vcol[0] + 2, d.y + 3, { size: 8 });
    text(noDamageTotal ? "n/a" : num(b.eal), vcol[1] + 2, d.y + 3, { size: 8 });
    text(noDamageTotal ? "n/a" : pc(b.ead_pct_of_value, 3), vcol[2] + 2, d.y + 3, { size: 8 });
    text(String(Math.round((b.downtime_days || 0) * 10) / 10), vcol[3] + 2, d.y + 3, { size: 8 });
  }
  d.y -= 14;
  // Short on purpose: the list below stops when it runs out of page, so a longer line costs "Most exposed assets" rows (the list says
  // how many rows it shows when it is cut, c127). The discount is named in a few words (the method page has METHOD.var in full) and
  // the climate change part follows each total in brackets. Without a map the line takes the page's width, as the opening
  // paragraph does.
  const pvLine = Object.entries(r.scenarios).flatMap(([f, sc]) => Object.entries(sc).map(([k, x]) => {
    const p = S.pv[`${f}${k}`];
    return `${x.label} ${num(p.value_2050)} (${num(p.climate_value_2050)})`;
  })).join(" · ");
  // A mixed file has no present value across assets: the line that says why takes the paragraph's place (c257).
  if (S.mixed) para(mixedNote(S.mixed, S.total_value != null, r.assets.filter((a) => a.location)), { width: image ? tw : W, size: 7.8 });
  else para(`Present value of losses ${r.var.startYear} to 2050, Green Book declining discount; total (of which climate change): ${pvLine}.`, { width: image ? tw : W, size: 7.8, color: C.muted });
  // Where a 90 m depth is not relied on (c220): a pointer only, so that the list below keeps its rows; the names are under Flags.
  const jumps = jumpCount(r.assets);
  if (jumps) para(`River flood, ${jumps} asset${jumps === 1 ? "" : "s"}: the 90 m map reads deep water that AFC does not rely on; see Flags.`, { width: image ? tw : W, size: 7.8 });
  d.y -= 8;
  text("Most exposed assets, 2050 under SSP5-8.5", M, d.y, { f: bold, size: 9.5, color: C.blueDark });
  d.y -= 4;
  const worst = r.assets.filter((a) => a.overall).sort((a, b) => b.overall[F].score - a.overall[F].score || (b.risk.per[F].ead_pct - a.risk.per[F].ead_pct)).slice(0, 8);
  let shown = 0;
  for (const a of worst) {
    if (d.y < M + 40) break;
    d.y -= 14;
    shown++;
    chip(M, d.y, a.overall[F].score, 16, 12);
    const drivers = a.overall[F].drivers.map((dr) => Z.find((z) => z.id === dr).label).join(", ");
    text(fit(`${a.name}${a.country ? ` (${a.country})` : ""}`, bold, 8.5, tw * 0.44), M + 22, d.y + 3, { f: bold, size: 8.5 });
    text(fit(`${drivers || "No counted hazard above Low"}; damage ${pc(a.risk.per[F].ead_pct)} a year`, font, 8, tw * 0.52), M + 22 + tw * 0.46, d.y + 3, { size: 8, color: C.muted });
  }
  if (shown < worst.length) {
    d.y -= 9;
    text(fit(`${shown} of the ${worst.length} most exposed shown; every asset is in the Assets and scores table`, font, 6.5, tw - 22), M + 22, d.y, { size: 6.5, color: C.muted });
  }
  if (image) {
    try {
      const img = await pdf.embedJpg(image);
      const bx = M + tw + 16, bw = W - tw - 16, bh = Math.min(topY - M - 40, (bw * img.height) / img.width);
      const bwFit = (bh * img.width) / img.height;
      d.page.drawImage(img, { x: bx, y: topY - bh, width: bwFit, height: bh });
      d.page.drawRectangle({ x: bx, y: topY - bh, width: bwFit, height: bh, borderColor: C.line, borderWidth: 0.8 });
      text("Assets coloured by overall score for the horizon shown in the card. Base map © OpenStreetMap contributors, OpenFreeMap.", bx, topY - bh - 10, { size: 6.5, color: C.muted });
    } catch { /* a bad image is left out */ }
  }

  // ---------- charts (the same layouts as the card, drawn static)
  const drawChart = (c, x0, top, boxW) => {
    const sc = boxW / c.w;
    text(c.title, x0, top - 10, { f: bold, size: 10, color: C.blueDark });
    text(fit(c.subtitle || "", font, 7.8, boxW), x0, top - 21, { size: 7.8, color: C.muted });
    let lx = x0, ly = top - 32;
    for (const l of c.legend || []) {
      const lw = font.widthOfTextAtSize(clean(l.label || ""), 7.5) + 16;
      if (lx + lw > x0 + boxW) { lx = x0; ly -= 10; }
      if (l.shape === "circle") d.page.drawCircle({ x: lx + 3.5, y: ly + 3, size: 3.2, color: hex(l.colour) });
      else if (l.shape === "line") d.page.drawLine({ start: { x: lx, y: ly + 3 }, end: { x: lx + 8, y: ly + 3 }, thickness: 2, color: hex(l.colour) });
      else d.page.drawRectangle({ x: lx, y: ly, width: 7, height: 7, color: hex(l.colour) });
      text(l.label || "", lx + 10, ly + 0.5, { size: 7.5, color: C.muted });
      lx += lw;
    }
    const oy = ly - 6;                                      // top of the plot area
    drawItems(d, c.items, x0, oy, sc);
    return top - (top - oy) - c.h * sc;                     // bottom of the chart
  };
  {
    const cw = (W - 18) / 2, [c1, c2, c3, c4, c5, c6, c7] = PDF_CHARTS.map((p) => p.make(r));
    newPage("Charts: scenarios, losses and change");
    const top1 = d.y;
    const b1 = drawChart(c1, M, top1, cw);
    const b2 = drawChart(c2, M + cw + 18, top1, cw);
    const top2 = Math.min(b1, b2) - 14;
    drawChart(c3, M, top2, cw);
    drawChart(c4, M + cw + 18, top2, cw);
    newPage("Charts: hazards and RCP scenarios");
    const top3 = d.y;
    const b3 = drawChart(c5, M, top3, cw);
    const b4 = drawChart(c6, M + cw + 18, top3, cw);
    drawChart(c7, M, Math.min(b3, b4) - 14, cw);
  }

  // ---------- asset table pages
  const focus = F;
  const cols = [{ k: "#", w: 16 }, { k: "Asset", w: 124 }, { k: "Country", w: 58 }, { k: "Today", w: 32 }, { k: "2050 SSP2-4.5", w: 40 }, { k: "2050 SSP5-8.5", w: 40 },
    { k: "Damage % a year", w: 40 }, { k: "Downtime days", w: 40 }, { k: "Heat days lost", w: 40 }];
  const hzW = (W - cols.reduce((s, c) => s + c.w, 0)) / Z.length;
  const tableHead = () => {
    const hy = d.y;
    d.page.drawRectangle({ x: M, y: hy - 26, width: W, height: 26, color: C.blue });
    let x = M;
    for (const c of cols) { for (const [i, l] of wrap(c.k, bold, 7, c.w - 4).entries()) text(l, x + 2, hy - 10 - i * 8, { f: bold, size: 7, color: C.white }); x += c.w; }
    for (const z of Z) { for (const [i, l] of wrap(z.short, bold, 7, hzW - 4).entries()) text(l, x + 2, hy - 10 - i * 8, { f: bold, size: 7, color: C.white }); x += hzW; }
    d.y = hy - 26;
  };
  newPage("Assets and scores");
  para(`Overall scores for today and 2050; damage (% of value a year), downtime (floods: to full restoration) and working days lost to heat, and each hazard's score, for 2050 under SSP5-8.5 (very high emissions). Every scenario (SSP and RCP) and horizon to 2100 is in the Excel and CSV downloads.`, { color: C.muted });
  const order = orderLine(r.assets);
  if (order) para(order, { size: 8 });          // c178. The guard matters: para moves down a line even for ""
  d.y -= 6;
  tableHead();
  r.assets.forEach((a, i) => {
    if (d.y < M + 34) { newPage("Assets and scores (continued)"); tableHead(); }
    d.y -= 16;
    if (i % 2) d.page.drawRectangle({ x: M, y: d.y - 2, width: W, height: 16, color: C.stripe });
    let x = M;
    text(String(a.i || i + 1), x + 2, d.y + 3, { size: 7.5, color: C.muted }); x += cols[0].w;
    text(fit(a.name, font, 8, cols[1].w - 4), x + 2, d.y + 3, { size: 8 }); x += cols[1].w;
    text(fit(a.country || "", font, 7.5, cols[2].w - 4), x + 2, d.y + 3, { size: 7.5, color: C.muted }); x += cols[2].w;
    if (!a.overall) { text(fit(`Not scored: ${a.problem}`, font, 7.5, W - (x - M) - 4), x + 2, d.y + 3, { size: 7.5, color: C.muted }); return; }
    for (const [k, c] of [["today", cols[3]], ["ssp245_2050", cols[4]], ["ssp585_2050", cols[5]]]) { chip(x + (c.w - 22) / 2, d.y, a.overall[k].score); x += c.w; }
    const k = a.risk.per[focus];
    for (const [v, c] of [[pc(k.ead_pct), cols[6]], [String(Math.round(k.downtime_days * 10) / 10), cols[7]], [String(Math.round(k.heat_lost_days * 10) / 10), cols[8]]]) { text(v, x + 3, d.y + 3, { size: 7.5 }); x += c.w; }
    for (const z of Z) { chip(x + (hzW - 22) / 2, d.y, a.scores[z.id][focus]?.score); x += hzW; }
  });

  // ---------- method
  newPage("Method, sources and limits");
  d.cont = "Method, sources and limits (continued)";   // the title of a page a paragraph runs on to, from here on (c280)
  const set = (t, o) => para(t, { ...o, gap: METHOD_GAP });
  set(r.method.scale); d.y -= 4; set(SCORE_NOTE); d.y -= 4;
  set(r.method.scenarios.replace("the card flags these", "page 1 stars them; see Flags")); d.y -= 4;
  // The flags of the seven views of page 1 (c036), as the hazard PDF writes them, each with the number of assets it applies to.
  set("Flags", { f: bold, size: 9, color: C.blueDark });
  for (const f of flags.list) set(`* ${f.note} (${f.assets} of ${flags.located} asset${flags.located === 1 ? "" : "s"}): ${f.views.map((h) => h.short).join("; ")}`, { size: 8 });
  set(flags.list.length ? PORTFOLIO_FLAG_COUNTS : PORTFOLIO_NO_FLAGS, { size: 8 });
  const jump = jumpLine(r.assets);
  if (jump) set(jump, { size: 8 });          // not borrowed data: no star
  d.y -= 4;
  set(r.method.impacts); d.y -= 4; set(r.method.var); d.y -= 8;
  for (const z of Z) {
    if (d.y < M + 60) newPage(d.cont);
    set(`${z.label} (${z.type})`, { f: bold, size: 9, color: C.blueDark });
    set(`${z.measure}. Bands 1 to 5: ${z.bands.join("; ")}.${z.impact ? ` Impact: ${z.impact}.` : ""} Source: ${z.source}.`, { size: 8.2 });
    d.y -= 4;
  }
  d.y -= 4;
  set("Data and licences", { f: bold, size: 9, color: C.blueDark });
  set(r.attribution, { size: 8 });
  d.y -= 4;
  set("Limitations", { f: bold, size: 9, color: C.blueDark });
  for (const t of r.method.limits) set(`- ${t}`, { size: 8.2 });

  finish(d, footerUrl);
  if (stats && typeof stats === "object") Object.assign(stats, { pages: d.pages.length, titles: d.titles.slice(), end: d.y });
  return pdf.save();
}

// =====================================================================================================================
// The hazard PDF (c004): one located asset and one hazard. Page 1 the summary (the band of all 19 views, the reasons, the figures,
// the flags), pages 2 and 3 one map each (c003's draw lists, as vectors), page 4 (and 5 when the text runs on) the method, the
// sources and the limits that apply to the hazard. It changes no score: the scores, figures, flags and limits are fields of the
// result the card shows; the scenario text and the credits are the parts of METHOD.scenarios (screen.js) and ATTRIBUTION (config.js)
// that bear on the hazard.
// Spec: Climate/specs/c004 (Formula, rules 1 to 5).
// =====================================================================================================================
export const HAZARD_PDF_SUBJECT = "Indicative physical climate risk screening of one asset for one hazard, today and in 2030, 2050 and 2100 under SSP and RCP scenarios";
const noTodayScore = (z) => `No Today score: ${noTodayText(z)}`;    // chronic hazards: why the Today cell is empty
const NO_FLAGS = "No view of this hazard uses data borrowed from another scenario or year.";
const CYCLONE_SAME = "The cyclone score is held at today's in every view (tracks 1980 to 2024), so these squares repeat the Today map. The change is in the damage, from STORM's winds scaled by warming: see Figures on page 1.";

const hazardOf = (hazard) => {
  const z = HAZARDS.find((x) => x.id === hazard);
  if (!z) throw new TypeError(`Unknown hazard "${hazard}"`);
  return z;
};

// Rule 1: the two views that get a map. Acute hazards: today and 2050 under SSP5-8.5. Chronic ones (sea level rise included) have
// no Today map, so 2050 and 2100 under SSP5-8.5.
export const hazardPdfViews = (hazard) => (hazardOf(hazard).type === "acute" ? ["today", "ssp585_2050"] : ["ssp585_2050", "ssp585_2100"]);

// Rule 4: the file name's slug, "asset" if nothing is left.
export function assetSlug(name) {
  const s = String(name ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");
  return s || "asset";
}
export const hazardPdfName = (result, asset, hazard) => `${REPORT.filePrefix}-${result.checked_on}-${assetSlug(asset.name)}-${hazard}.pdf`;

// Rule 2: the columns of a hazard's Figures table. get(s, a) gives a number, a string or null; fmt prints it; null prints "-".
// (0) in the spec: a field the full result leaves out when it is zero (screen.js slimScores) reads 0; (-) reads "-".
const fix = (n) => (v) => v.toFixed(n);
const signed = (n) => (v) => `${v >= 0 ? "+" : ""}${v.toFixed(n)}`;
const whole = (v) => String(Math.round(v));
const col = (label, get, fmt) => ({ label, get, fmt });
const imp0 = (k) => (s) => s.impact?.[k] ?? 0;
const impN = (k) => (s) => s.impact?.[k] ?? null;
const DAMAGE_PCT = col("Damage, % of value a year", (s) => (s.impact?.ead ?? 0) * 100, fix(3));
const DAMAGE_A_YEAR = col("Damage a year", (s, a) => (a.value ? (s.impact?.ead ?? 0) * a.value : null), (v) => Math.round(v).toLocaleString("en-GB"));
const DOWNTIME = col("Downtime days a year", imp0("downtime_days"), fix(1));
// The flood PDFs name what their days are (c186): Hazus's time to full restoration, as their method page says. A short label, so
// that the header stays on one line. Cyclones and wildfire keep "downtime": a recovery time.
const RESTORATION = col("Restoration days a year", imp0("downtime_days"), fix(1));
export const FIGURES = {
  river_flood: null,                                                  // filled below: the same columns as coastal flood
  coastal_flood: [col("1-in-100 depth (m)", imp0("d100"), fix(1)), DAMAGE_PCT, col("Without defences", (s) => (s.impact?.ead_unprotected ?? s.impact?.ead ?? 0) * 100, fix(3)),
    DAMAGE_A_YEAR, RESTORATION, col("Days affected a year", imp0("days_affected"), fix(1))],
  tropical_cyclone: [col("Hurricane-force passes within 100 km a year, 1980-2024", (s) => s.value ?? null, fix(2)),
    col("1-in-100 wind, 1-minute (m/s)", (s) => (s.impact?.w100 != null ? s.impact.w100 / 0.88 : null), whole), DAMAGE_PCT, DAMAGE_A_YEAR, DOWNTIME],
  wildfire: [col("Land burnt a year, 2001-2020 (%)", (s) => s.value ?? null, fix(2)), col("Fire weather days, x 1995-2014", impN("fwi_ratio"), (v) => fireRatio(v).toFixed(2)),
    col("Urban damping", impN("urban_factor"), fix(2)), DAMAGE_PCT, DAMAGE_A_YEAR, DOWNTIME],
  extreme_heat: [col("Days above 35 C", imp0("hd35"), (v) => String(heatDays(v))), col("Heat index 39 C+ days", imp0("hi39"), (v) => String(heatDays(v))),
    col("Days above 30 / 40 C", (s) => `${toward0(s.impact?.hd30 ?? 0, 0)} / ${toward0(s.impact?.hd40 ?? 0, 0)}`, String), col("Tropical nights", imp0("tr"), (v) => String(toward0(v, 0))),
    col("Working days lost", imp0("lost_days"), fix(1)), col("Working hours lost (%)", imp0("hours_lost_pct"), fix(1))],
  temperature_rise: [col("Rise on 1995-2014 (C)", (s) => s.value ?? null, signed(1))],
  precipitation_change: [col("Annual rainfall (%)", (s) => s.value ?? null, signed(0)), col("Wetter or drier", (s) => s.direction ?? null, String)],
  drought: [col("SPEI-12 change", (s) => s.value ?? null, signed(2)), col("Longest dry spell (days)", impN("days_affected"), whole)],
  sea_level_rise: [col("Depth in the coastal flood area (m)", (s) => s.value ?? null, fix(1)), col("Local sea level on 2005 (m)", (s) => s.msl_m ?? null, signed(2))],
};
FIGURES.river_flood = FIGURES.coastal_flood;

// The grid's rows: Today, then each scenario's 2030, 2050 and 2100 (SSP1-2.6, SSP2-4.5, SSP5-8.5, RCP2.6, RCP4.5, RCP8.5).
const GRID_ROWS = [{ label: "Today", views: ["today"] }, ...Object.entries(SCENARIOS).flatMap(([f, group]) =>
  Object.entries(group).map(([k, sc]) => ({ label: sc.label, views: YEARS.map((y) => `${f}${k}_${y.id}`) })))];
const FIGURE_VIEWS = ["today", "ssp126_2050", "ssp245_2050", "ssp585_2050", "ssp585_2100", "rcp45_2050", "rcp85_2050"];

// The notes of one view of one hazard: the score's own, each once. Display only. The PDF's flags and the ZIP's maps/index.csv
// (c005) both read it.
export function hazardViewNotes(asset, hazard, view) {
  return [...new Set(asset.scores?.[hazard]?.[view]?.notes ?? [])];
}

// Rule 2: everything the PDF prints except the maps, as plain data. Pure; no score object is changed.
export function hazardPdfModel(result, asset, hazard) {
  const z = hazardOf(hazard), chronic = z.type === "chronic";
  const s = (v) => asset.scores?.[hazard]?.[v] ?? null;
  const noteOf = Object.fromEntries(HORIZONS.map((h) => [h.id, hazardViewNotes(asset, hazard, h.id)]));
  const cell = (v, c) => ({ col: c, view: v, score: s(v)?.score ?? null, star: noteOf[v].length > 0 });
  const grid = GRID_ROWS.map((row, i) => ({ label: row.label,
    cells: i === 0 ? [chronic ? { col: 0, view: "today", score: null, star: false, why: noTodayScore(z) } : cell("today", 0)] : row.views.map((v, j) => cell(v, j + 1)) }));
  const why = KEY_HORIZONS.filter((v) => !(chronic && v === "today")).map((v) => {
    const x = s(v);
    return { view: v, label: HORIZON[v].short, score: x?.score ?? null, text: x ? x.text + (x.note ? `. ${x.note}` : "") : "No data at this location." };
  });
  let protection = null;
  if (hazard === "river_flood" || hazard === "coastal_flood") {
    const n = (hazard === "river_flood" ? asset.region?.river_protection : asset.region?.coastal_protection) || 0;
    protection = n ? `Damage is after the local flood protection standard: defences to 1 in ${n} years (FLOPROS)` : "No defences recorded (FLOPROS); damage is without defences";
  }
  const cols = FIGURES[hazard];
  const figures = { columns: cols.map((c) => c.label), rows: FIGURE_VIEWS.map((v) => {
    const x = s(v);
    return { view: v, label: HORIZON[v].short + (noteOf[v].length ? " *" : ""), cells: cols.map((c) => { const val = x ? c.get(x, asset) : null; return val == null ? "-" : c.fmt(val); }) };
  }) };
  const seen = new Map();
  for (const h of HORIZONS) for (const n of noteOf[h.id]) { if (!seen.has(n)) seen.set(n, []); seen.get(n).push(h.short); }
  const flags = seen.size ? [...seen].map(([n, labels]) => `* ${n}: ${labels.join("; ")}`) : [NO_FLAGS];
  const limits = result.method.limits.filter((_, i) => LIMIT_HAZARDS[i] == null || LIMIT_HAZARDS[i] === "all" || LIMIT_HAZARDS[i].includes(hazard));
  const loc = asset.location;
  return {
    hazard, title: `${z.label}: ${asset.name}`, measure: z.measure,
    assetLine: [asset.country, `${loc.latitude.toFixed(4)}, ${loc.longitude.toFixed(4)}`, `located from ${loc.precision}`, `treated as ${asset.class?.label ?? "office"}`].filter(Boolean).join(" · "),
    grid, why, protection, figures, flags, limits,
    method: {
      scale: result.method.scale, hazard: `${z.label} (${z.type})`,
      hazardText: `${z.measure}. Bands 1 to 5: ${z.bands.join("; ")}.${z.impact ? ` Impact: ${z.impact}.` : ""} Source: ${z.source}.`,
      scenarios: scenariosFor(hazard).replace("the card flags these", "this PDF stars them; see Flags"),
      impacts: z.impact ? result.method.impacts : null, attribution: attributionFor(hazard),
    },
  };
}

// The two maps of the PDF (c003's draw lists), or null for a map that could not be drawn. One window serves both views. A failed
// window read gives two nulls; a failed basemap read gives two maps without coast and borders (c003's `drawn: false`).
export async function hazardPdfMaps(reader, asset, hazard) {
  const views = hazardPdfViews(hazard);
  if (!asset?.location) return [null, null];
  const { latitude: lat, longitude: lon } = asset.location;
  let win, lines;
  try { win = await mapWindow(reader, { lat, lon, hazard, views }); } catch { return [null, null]; }
  // basemapFor catches its own read failures today (c003); this is belt and braces for a later change to it.
  try { lines = await basemapFor(reader, mapFrame(win)); } catch { lines = { coast: [], border: [], drawn: false }; }
  return views.map((view) => {
    try { return hazardMapDraw(win, lines, { lat, lon, hazard, view, name: asset.name, riverMap: asset.region?.river_map }); } catch { return null; }
  });
}

// A 7 x 7 legend swatch with its bottom left at (x, yy): an unfilled square for "outline" (dashed by the entry's `dash`), a short
// line for "line", a dot for "circle", else a filled square (with a thin edge, so a white one shows), with a line from corner to
// corner in `slash` when the entry has one.
function swatch(d, e, x, yy) {
  const colour = hex(e.colour);
  if (e.shape === "outline") d.page.drawRectangle({ x, y: yy, width: 7, height: 7, borderColor: colour, borderWidth: 1, borderDashArray: e.dash });
  else if (e.shape === "line") d.page.drawLine({ start: { x, y: yy + 3.5 }, end: { x: x + 10, y: yy + 3.5 }, thickness: 2, color: colour });
  else if (e.shape === "circle") d.page.drawCircle({ x: x + 3.5, y: yy + 3.5, size: 3.2, color: colour });
  else d.page.drawRectangle({ x, y: yy, width: 7, height: 7, color: colour, borderColor: C.line, borderWidth: 0.5 });
  if (e.slash) d.page.drawLine({ start: { x, y: yy }, end: { x: x + 7, y: yy + 7 }, thickness: 1, color: hex(e.slash) });
}

// The space added to the type size in each line of the column beside a map (pages 2 and 3 of the hazard PDF): 3 points, and
// 2.5, then 2, only on a page that would otherwise lose a line (c208). AFC's own steps.
const COLUMN_LEADS = [3, 2.5, 2];

// The hazard PDF as bytes. `maps` is hazardPdfMaps' pair (null for a map that could not be drawn). If `stats` is an object it is
// filled for the tests: { pages, titles, lowest: [y1, y2, y3], flagsMoved, dropped: [p2, p3], lead: [p2, p3], end }, `lead`
// being the COLUMN_LEADS step each map page took and `end` where the method text stops on the last page.
export async function buildHazardPdf({ result, asset, hazard, maps, reportId, info, footerUrl, stats }) {
  const m = hazardPdfModel(result, asset, hazard), z = hazardOf(hazard), views = hazardPdfViews(hazard);
  const d = await makeDoc({ result, reportId, info });
  d.pdf.setTitle(m.title); d.pdf.setSubject(HAZARD_PDF_SUBJECT);
  const { pdf, font, bold, text, newPage, para, chip, wrap, fit, L } = d;
  const HEAD = { f: bold, size: 9, color: C.blueDark };
  const st = { pages: 0, titles: [], lowest: [0, 0, 0], flagsMoved: false, dropped: [0, 0], lead: [0, 0] };

  // ---------- page 1: the summary
  newPage(d.fitTitle(m.title, bold, 16));
  para(m.assetLine, { color: C.muted });
  para(m.measure, { color: C.muted });
  d.y -= 4;
  const top = d.y;
  // left: the band of all 19 views
  const gw = W * 0.5, lw = 84, cw = (gw - lw) / 4;
  let gy = top, starred = false;
  d.page.drawRectangle({ x: M, y: gy - 14, width: gw, height: 14, color: C.blue });
  ["Scenario", "Today", "2030", "2050", "2100"].forEach((t, i) => text(t, i === 0 ? M + 4 : M + lw + (i - 1) * cw + (cw - bold.widthOfTextAtSize(t, 7.5)) / 2, gy - 10, { f: bold, size: 7.5, color: C.white }));
  gy -= 14;
  m.grid.forEach((row, i) => {
    gy -= 14;
    if (i % 2) d.page.drawRectangle({ x: M, y: gy, width: gw, height: 14, color: C.stripe });
    text(row.label, M + 4, gy + 4.5, { size: 8 });
    for (const c of row.cells) {
      const cx = M + lw + c.col * cw;
      if (c.why) { text(fit(c.why, font, 7, gw - lw - 6), cx + 3, gy + 4.5, { size: 7, color: C.muted }); continue; }
      chip(cx + (cw - 22) / 2, gy + 0.5, c.score);
      if (c.star) { starred = true; text("*", cx + (cw - 22) / 2 + 22 + 3, gy + 4.5, { f: bold, size: 9 }); }
    }
  });
  gy -= 9.5;
  if (starred) text("* see Flags: borrowed data, the map used, or a figure lower than Today or than under a lower scenario.", M + 4, gy + 2, { size: 6.5, color: C.muted });
  // right: why
  const rx = M + W * 0.5 + 18, rw = W * 0.5 - 18;
  let ry = top;
  text("Why", rx, ry - 9, HEAD);
  ry -= 12;
  for (const w of m.why) {
    const ls = wrap(`${w.label}: ${w.text}`, font, 8, rw - 28);
    chip(rx, ry - 11, w.score);
    ls.forEach((l, k) => text(l, rx + 28, ry - 8 - k * 11, { size: 8 }));
    ry -= Math.max(13, ls.length * 11) + 3;
  }
  d.y = Math.min(gy, ry) - 8;
  // below both: protection, the figures, the flags
  if (m.protection) { para(m.protection, { size: 8.2 }); d.y -= 4; }
  para("Figures", HEAD);
  const fw = (W - 110) / m.figures.columns.length;
  const heads = m.figures.columns.map((c) => wrap(c, bold, 7, fw - 4));
  const hh = 6 + 8 * Math.max(...heads.map((h) => h.length));
  d.page.drawRectangle({ x: M, y: d.y - hh, width: W, height: hh, color: C.blue });
  text("View", M + 2, d.y - 10, { f: bold, size: 7, color: C.white });
  heads.forEach((ls, i) => ls.forEach((l, k) => text(l, M + 110 + i * fw + 2, d.y - 10 - k * 8, { f: bold, size: 7, color: C.white })));
  d.y -= hh;
  m.figures.rows.forEach((row, i) => {
    d.y -= 12;
    if (i % 2) d.page.drawRectangle({ x: M, y: d.y, width: W, height: 12, color: C.stripe });
    text(row.label, M + 2, d.y + 3.5, { size: 7 });
    row.cells.forEach((c, j) => text(c, M + 110 + j * fw + 2, d.y + 3.5, { size: 7 }));
  });
  d.y -= 4;
  const flagLines = m.flags.flatMap((t) => wrap(t, font, 8, W));
  if (d.y - (12 + 11 * flagLines.length) < M + 30) {                  // would run on to a second page: Flags go to the top of page 4
    st.flagsMoved = true;
    para("Flags: see page 4.", { size: 8, color: C.muted });
  } else {
    para("Flags", HEAD);
    for (const t of m.flags) para(t, { size: 8 });
  }
  st.lowest[0] = d.y;

  // ---------- pages 2 and 3: one map each
  views.forEach((view, k) => {
    const map = maps?.[k] ?? null, sv = asset.scores?.[hazard]?.[view] ?? null;
    newPage(d.fitTitle(`Map: ${map ? map.title : `${z.label}, ${HORIZON[view].label}`}`, bold, 12));
    const x0 = M, oy = d.y, S = oy - (M + 6), sc = S / 480;
    if (map) drawItems(d, map.items, x0, oy, sc);
    d.page.drawRectangle({ x: x0, y: oy - S, width: S, height: S, borderColor: C.line, borderWidth: 0.8 });
    if (!map) {
      const ls = wrap("The map could not be drawn this time. The scores and figures are not affected.", font, 9, S - 40);
      ls.forEach((l, i) => text(l, x0 + (S - font.widthOfTextAtSize(d.clean(l), 9)) / 2, oy - S / 2 + (ls.length / 2 - i) * 12 - 9, { size: 9, color: C.muted }));
    }
    // the right column: a list of lines, placed from the top, each line of text taking its type size plus a COLUMN_LEADS step,
    // and any that would still fall below y = 42 at the last step dropped
    const cx = x0 + S + 18, cwid = PW - M - cx, rows = [];
    const add = (ls, o) => ls.forEach((t) => rows.push({ kind: "text", text: t, ...o }));
    const gap = (h) => rows.push({ kind: "gap", h });
    if (map) { add(wrap(map.subtitle, font, 8, cwid), { x: cx, w: cwid, f: font, size: 8, color: C.muted }); gap(5); }
    rows.push({ kind: "asset", h: 14, size: 8.5 });
    add(wrap(sv ? sv.text + (sv.note ? `. ${sv.note}` : "") : "No data at this location.", font, 8.5, cwid), { x: cx, w: cwid, f: font, size: 8.5, color: C.text });
    gap(5);
    if (hazard === "tropical_cyclone" && k === 1) { add(wrap(CYCLONE_SAME, font, 7.5, cwid), { x: cx, w: cwid, f: font, size: 7.5, color: C.muted }); gap(5); }
    if (map) {
      add(["Legend"], { x: cx, w: cwid, f: bold, size: 9, color: C.blueDark });
      for (const e of map.legend) wrap(e.label, font, 7.5, 262).forEach((t, i) => rows.push({ kind: "text", text: t, x: cx + 13, w: 262, f: font, size: 7.5, color: C.muted, ...(i === 0 ? { swatch: e } : {}) }));
      gap(5);
      add(["Notes"], { x: cx, w: cwid, f: bold, size: 9, color: C.blueDark });
      map.note.forEach((n, i) => { if (i) gap(3); add(wrap(n, font, 7.2, cwid), { x: cx, w: cwid, f: font, size: 7.2, color: C.muted }); });
    }
    const place = (lead) => {                                             // the rows that fit, each with its top
      const fits = [];
      let cy = oy;
      for (const r of rows) {
        if (r.kind !== "gap" && cy - r.size < 42) break;
        fits.push({ r, top: cy }); cy -= r.kind === "text" ? r.size + lead : r.h;
      }
      return fits;
    };
    let placed;
    for (const lead of COLUMN_LEADS) {                                    // the first step at which every row fits, else the last
      placed = place(lead); st.lead[k] = lead;
      if (placed.length === rows.length) break;
    }
    st.dropped[k] = rows.slice(placed.length).filter((r) => r.kind !== "gap").length;
    if (st.dropped[k]) {                                                  // the last line kept says there was more
      const last = [...placed].reverse().find((p) => p.r.kind === "text");
      if (last) last.r.text = fit(`${last.r.text.replace(/\s+$/, "")}...`, last.r.f, last.r.size, last.r.w);
    }
    let low = oy;
    for (const { r, top: t } of placed) {
      if (r.kind === "text") {
        text(r.text, r.x, t - r.size, { f: r.f, size: r.size, color: r.color });
        if (r.swatch) swatch(d, r.swatch, cx, t - r.size - 0.5);
        low = Math.min(low, t - r.size);
      } else if (r.kind === "asset") {
        const base = t - r.size;
        text("This asset:", cx, base, { f: bold, size: 8.5 });
        const lx = cx + bold.widthOfTextAtSize("This asset: ", 8.5) + 2;
        chip(lx, base - 3, sv?.score ?? null);
        text(sv?.score ? L[sv.score] : "No score", lx + 28, base, { f: bold, size: 8.5 });
        low = Math.min(low, base);
      }
    }
    st.lowest[k + 1] = low;
  });

  // ---------- page 4 (and 5): method, sources and limits
  d.cont = `Method, sources and limits: ${z.label} (continued)`;
  newPage(`Method, sources and limits: ${z.label}`);
  if (st.flagsMoved) { para("Flags", HEAD); for (const t of m.flags) para(t, { size: 8 }); d.y -= 4; }
  para(m.method.scale); d.y -= 4;
  para(m.method.hazard, HEAD); para(m.method.hazardText, { size: 8.2 }); d.y -= 4;
  para(m.method.scenarios); d.y -= 4;
  if (m.method.impacts) { para(m.method.impacts); d.y -= 4; }
  para(`Limits that apply to ${z.label}`, HEAD);
  for (const t of m.limits) para(`- ${t}`, { size: 8.2 });
  d.y -= 4;
  // The credits block, a 12-point heading and lines of 11, stays on one page: where para would break inside it, it starts the
  // next page instead. That page is added in any case, so this never adds one (c166).
  const credits = wrap(m.method.attribution, font, 8, W).length;
  if (d.y - 12 - 11 * (credits - 1) < M + 30) newPage(d.cont);
  para("Data and licences", HEAD);
  para(m.method.attribution, { size: 8 });

  finish(d, footerUrl);
  if (stats && typeof stats === "object") Object.assign(stats, { ...st, pages: d.pages.length, titles: d.titles.slice(), end: d.y });
  return pdf.save();
}
