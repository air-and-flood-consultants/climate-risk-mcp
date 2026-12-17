// A short branded PDF summary of a portfolio screening (A4 landscape): the portfolio at a glance, an optional
// picture of the map the user saw, the assets with their scores, and the method. Text comes only from the
// server-side screening; the only thing taken from the browser is the picture of the map.
import { PDFDocument, StandardFonts, rgb, PDFString } from "pdf-lib";
import { chartScenarios, chartHazardBars, chartTreemap, chartBubbles, chartArrows } from "./charts.js";
import { SWAP } from "./ascii.js";

const hex = (h) => { const n = parseInt(h.replace("#", ""), 16); return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
const C = { blue: hex("#357CA2"), blueDark: hex("#2B6585"), blueLight: hex("#ABC9DE"), stripe: hex("#E6EDF4"), line: hex("#D9E3EB"),
  text: hex("#111111"), muted: hex("#5F5F5F"), orange: hex("#CC885A"), white: rgb(1, 1, 1) };
const BANDC = [null, ["#1A9850", true], ["#91CF60", false], ["#FEE08B", false], ["#FC8D59", false], ["#D73027", true]];
const PW = 841.89, PH = 595.28, M = 36, W = PW - 2 * M;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const ukDate = (iso) => { const [y, m, d] = String(iso).split("-").map(Number); return y && m && d ? `${d} ${MONTHS[m - 1]} ${y}` : String(iso); };

export async function buildPdf({ result: r, image, reportId, info, footerUrl }) {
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

  let page, y;
  const pages = [];
  const text = (t, x, yy, { f = font, size = 9, color = C.text } = {}) => page.drawText(clean(t), { x, y: yy, size, font: f, color });
  const logo = (x, top, size) => {
    const sc = size / 100;
    page.drawSvgPath("M20 0 H80 A20 20 0 0 1 100 20 V80 A20 20 0 0 1 80 100 H20 A20 20 0 0 1 0 80 V20 A20 20 0 0 1 20 0 Z", { x, y: top, scale: sc, color: C.blueLight });
    page.drawSvgPath("M30 55 V38 L50 24 L70 38 V55", { x, y: top, scale: sc, borderColor: C.orange, borderWidth: 5, borderLineCap: 1 });
    page.drawSvgPath("M28 70 Q33.5 62 39 70 Q44.5 78 50 70 Q55.5 62 61 70 Q66.5 78 72 70", { x, y: top, scale: sc, borderColor: C.orange, borderWidth: 5, borderLineCap: 1 });
  };
  const newPage = (title) => {
    page = pdf.addPage([PW, PH]); pages.push(page); y = PH - M;
    logo(M, y, 26);
    text("AIR & FLOOD CONSULTANTS", M + 34, y - 10, { f: bold, size: 7.5, color: C.muted });
    text(title, M + 34, y - 24, { f: bold, size: pages.length === 1 ? 16 : 12, color: C.blueDark });
    const right = `${ukDate(r.checked_on)}${reportId ? `  ·  Ref ${reportId.slice(0, 8).toUpperCase()}` : ""}`;
    text(right, PW - M - font.widthOfTextAtSize(clean(right), 8), y - 10, { size: 8, color: C.muted });
    y -= 34;
    page.drawLine({ start: { x: M, y }, end: { x: PW - M, y }, thickness: 1.1, color: C.blue });
    y -= 14;
  };
  const para = (t, { x = M, width = W, f = font, size = 8.8, color = C.text, gap = 3 } = {}) => {
    for (const l of wrap(t, f, size, width)) { if (y < M + 30) newPage(info.title + " (continued)"); y -= size + gap; text(l, x, y + gap, { f, size, color }); }
  };
  const chip = (x, yy, s, w = 22, h = 13) => {
    if (!s) { text("-", x + w / 2 - 2, yy + 3.5, { size: 8, color: C.muted }); return; }
    const [col, white] = BANDC[s];
    page.drawRectangle({ x, y: yy, width: w, height: h, color: hex(col) });
    text(String(s), x + w / 2 - 2.4, yy + 3.6, { f: bold, size: 8, color: white ? C.white : C.text });
  };
  const L = [null, "Very low", "Low", "Medium", "High", "Very high"];
  const Z = r.hazards, S = r.summary;
  const KEYS = ["today", "ssp126_2050", "ssp245_2050", "ssp585_2050", "ssp585_2100", "rcp45_2050", "rcp85_2050"];
  const H = KEYS.map((k) => r.horizons.find((h) => h.id === k));
  const F = "ssp585_2050";
  const num = (v) => (v == null ? "-" : Math.round(v).toLocaleString("en-GB"));
  const pc = (v, d = 2) => (v == null ? "-" : `${v.toFixed(d)}%`);

  // ---------- page 1: overview
  newPage(info.title);
  para(`${S.assets} asset${S.assets === 1 ? "" : "s"} screened, ${S.located} located. Scores run from 1 (Very low) to 5 (Very high) for each hazard; an asset's overall score is its highest hazard score. Damage and disruption are expected annual figures from generic published curves. Indicative screening only, not a site-specific assessment or loss estimate.`, { width: image ? W * 0.5 : W, color: C.muted });
  y -= 10;
  const topY = y;
  const tw = image ? W * 0.5 : W * 0.62;
  // counts table
  const cx = [M, M + 120];
  const cw = (tw - 120) / 6;
  page.drawRectangle({ x: M, y: y - 16, width: tw, height: 16, color: C.blue });
  text("Assets by overall score", M + 4, y - 11.5, { f: bold, size: 8, color: C.white });
  [5, 4, 3, 2, 1].forEach((b, i) => text(L[b], cx[1] + i * cw + 3, y - 11.5, { f: bold, size: 7.5, color: C.white }));
  text("High+", cx[1] + 5 * cw + 3, y - 11.5, { f: bold, size: 7.5, color: C.white });
  y -= 16;
  for (const h of H) {
    const c = S.by_horizon[h.id].counts;
    y -= 15;
    text(h.label, M + 4, y + 4, { size: 8.5 });
    // one number per cell: the count of assets, on the band's colour when there are any (the column names the band)
    [5, 4, 3, 2, 1].forEach((b, i) => {
      const x0 = cx[1] + i * cw + 3, t = String(c[b] || 0), tw0 = bold.widthOfTextAtSize(t, 8.5);
      if (c[b]) {
        const [col, white] = BANDC[b];
        page.drawRectangle({ x: x0, y: y + 1, width: 22, height: 12, color: hex(col) });
        text(t, x0 + (22 - tw0) / 2, y + 4, { f: bold, size: 8.5, color: white ? C.white : C.text });
      } else text(t, x0 + (22 - font.widthOfTextAtSize(t, 8.5)) / 2, y + 4, { size: 8.5, color: C.muted });
    });
    text(String(S.by_horizon[h.id].high_or_above), cx[1] + 5 * cw + 3, y + 4, { f: bold, size: 8.5 });
    page.drawLine({ start: { x: M, y: y - 1 }, end: { x: M + tw, y: y - 1 }, thickness: 0.4, color: C.line });
  }
  y -= 9;
  text("Each cell is the number of assets with that overall score; High+ counts High and Very high.", M + 4, y, { size: 6.5, color: C.muted });
  // value at risk
  y -= 16;
  text("Expected annual losses and value at risk", M, y, { f: bold, size: 9.5, color: C.blueDark });
  y -= 4;
  const vcol = [M, M + tw * 0.42, M + tw * 0.62, M + tw * 0.82];
  y -= 13;
  ["View", "Damage a year", "% of value", "Downtime days"].forEach((t, i) => text(t, vcol[i] + 2, y + 3, { f: bold, size: 7.5, color: C.muted }));
  for (const h of H) {
    const b = S.by_horizon[h.id];
    y -= 12;
    text(h.label, vcol[0] + 2, y + 3, { size: 8 });
    text(num(b.eal), vcol[1] + 2, y + 3, { size: 8 });
    text(pc(b.ead_pct_of_value, 3), vcol[2] + 2, y + 3, { size: 8 });
    text(String(Math.round((b.downtime_days || 0) * 10) / 10), vcol[3] + 2, y + 3, { size: 8 });
  }
  y -= 14;
  // Short on purpose: the list below stops when it runs out of page, so a longer line costs "Most exposed assets" rows. The discount
  // is named in a few words (the method page has METHOD.var in full) and the climate change part follows each total in brackets.
  // Without a map the line takes the page's width, as the opening paragraph does.
  const pvLine = Object.entries(r.scenarios).flatMap(([f, sc]) => Object.entries(sc).map(([k, x]) => {
    const p = S.pv[`${f}${k}`];
    return `${x.label} ${num(p.value_2050)} (${num(p.climate_value_2050)})`;
  })).join(" · ");
  para(`Present value of losses ${r.var.startYear} to 2050, Green Book declining discount; total (of which climate change): ${pvLine}.`, { width: image ? tw : W, size: 7.8, color: C.muted });
  y -= 8;
  text("Most exposed assets, 2050 under SSP5-8.5", M, y, { f: bold, size: 9.5, color: C.blueDark });
  y -= 4;
  const worst = r.assets.filter((a) => a.overall).sort((a, b) => b.overall[F].score - a.overall[F].score || (b.risk.per[F].ead_pct - a.risk.per[F].ead_pct)).slice(0, 8);
  for (const a of worst) {
    if (y < M + 40) break;
    y -= 14;
    chip(M, y, a.overall[F].score, 16, 12);
    const drivers = a.overall[F].drivers.map((d) => Z.find((z) => z.id === d).label).join(", ");
    text(fit(`${a.name}${a.country ? ` (${a.country})` : ""}`, bold, 8.5, tw * 0.44), M + 22, y + 3, { f: bold, size: 8.5 });
    text(fit(`${drivers || "No hazard above Low"}; damage ${pc(a.risk.per[F].ead_pct)} a year`, font, 8, tw * 0.52), M + 22 + tw * 0.46, y + 3, { size: 8, color: C.muted });
  }
  if (image) {
    try {
      const img = await pdf.embedJpg(image);
      const bx = M + tw + 16, bw = W - tw - 16, bh = Math.min(topY - M - 40, (bw * img.height) / img.width);
      const bwFit = (bh * img.width) / img.height;
      page.drawImage(img, { x: bx, y: topY - bh, width: bwFit, height: bh });
      page.drawRectangle({ x: bx, y: topY - bh, width: bwFit, height: bh, borderColor: C.line, borderWidth: 0.8 });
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
      if (l.shape === "circle") page.drawCircle({ x: lx + 3.5, y: ly + 3, size: 3.2, color: hex(l.colour) });
      else if (l.shape === "line") page.drawLine({ start: { x: lx, y: ly + 3 }, end: { x: lx + 8, y: ly + 3 }, thickness: 2, color: hex(l.colour) });
      else page.drawRectangle({ x: lx, y: ly, width: 7, height: 7, color: hex(l.colour) });
      text(l.label || "", lx + 10, ly + 0.5, { size: 7.5, color: C.muted });
      lx += lw;
    }
    const oy = ly - 6;                                      // top of the plot area
    const X = (v) => x0 + v * sc, Y = (v) => oy - v * sc;
    for (const it of c.items) {
      const fill = it.fill && it.fill !== "none" ? hex(it.fill) : undefined;
      const stroke = it.stroke ? hex(it.stroke) : undefined;
      if (it.t === "rect") {
        if (it.w <= 0 || it.h <= 0) continue;
        page.drawRectangle({ x: X(it.x), y: Y(it.y + it.h), width: it.w * sc, height: it.h * sc, color: fill, borderColor: stroke, borderWidth: stroke ? (it.sw || 1) * sc : 0 });
      } else if (it.t === "line") {
        page.drawLine({ start: { x: X(it.x1), y: Y(it.y1) }, end: { x: X(it.x2), y: Y(it.y2) }, thickness: (it.sw || 1) * sc, color: stroke || C.line, dashArray: it.dash ? it.dash.map((d) => d * sc) : undefined });
      } else if (it.t === "circle") {
        page.drawCircle({ x: X(it.cx), y: Y(it.cy), size: it.r * sc, color: fill, opacity: it.op ?? 1, borderColor: stroke, borderWidth: stroke ? (it.sw || 1) * sc : 0 });
      } else if (it.t === "poly") {
        const d = "M " + it.pts.map((q) => `${q[0].toFixed(2)} ${q[1].toFixed(2)}`).join(" L ") + (it.close ? " Z" : "");
        page.drawSvgPath(d, { x: x0, y: oy, scale: sc, color: it.close ? fill : undefined, borderColor: stroke, borderWidth: stroke ? (it.sw || 1) : 0 });
      } else if (it.t === "text") {
        const f = it.bold ? bold : font, size = it.size * sc, str = clean(it.text);
        const w = f.widthOfTextAtSize(str, size);
        const x = X(it.x) - (it.anchor === "middle" ? w / 2 : it.anchor === "end" ? w : 0);
        page.drawText(str, { x, y: Y(it.y), size, font: f, color: it.fill ? hex(it.fill) : C.text });
      }
    }
    return top - (top - oy) - c.h * sc;                     // bottom of the chart
  };
  {
    const F = "ssp585_2050", cw = (W - 18) / 2;
    newPage("Charts: scenarios, losses and change");
    const top1 = y;
    const b1 = drawChart(chartScenarios(r, "ssp", { w: 520, h: 210 }), M, top1, cw);
    const b2 = drawChart(chartTreemap(r, F, { w: 520, h: 210 }), M + cw + 18, top1, cw);
    const top2 = Math.min(b1, b2) - 14;
    drawChart(chartBubbles(r, F, { w: 520, h: 230 }), M, top2, cw);
    drawChart(chartArrows(r, F, { w: 520, n: 10 }), M + cw + 18, top2, cw);
    newPage("Charts: hazards and RCP scenarios");
    const top3 = y;
    const b3 = drawChart(chartHazardBars(r, "today", { w: 520 }), M, top3, cw);
    const b4 = drawChart(chartHazardBars(r, F, { w: 520 }), M + cw + 18, top3, cw);
    drawChart(chartScenarios(r, "rcp", { w: 520, h: 200 }), M, Math.min(b3, b4) - 14, cw);
  }

  // ---------- asset table pages
  const focus = F;
  const cols = [{ k: "#", w: 16 }, { k: "Asset", w: 124 }, { k: "Country", w: 58 }, { k: "Today", w: 32 }, { k: "2050 SSP2-4.5", w: 40 }, { k: "2050 SSP5-8.5", w: 40 },
    { k: "Damage % a year", w: 40 }, { k: "Downtime days", w: 40 }, { k: "Heat days lost", w: 40 }];
  const hzW = (W - cols.reduce((s, c) => s + c.w, 0)) / Z.length;
  const tableHead = () => {
    const hy = y;
    page.drawRectangle({ x: M, y: hy - 26, width: W, height: 26, color: C.blue });
    let x = M;
    for (const c of cols) { for (const [i, l] of wrap(c.k, bold, 7, c.w - 4).entries()) text(l, x + 2, hy - 10 - i * 8, { f: bold, size: 7, color: C.white }); x += c.w; }
    for (const z of Z) { for (const [i, l] of wrap(z.short, bold, 7, hzW - 4).entries()) text(l, x + 2, hy - 10 - i * 8, { f: bold, size: 7, color: C.white }); x += hzW; }
    y = hy - 26;
  };
  newPage("Assets and scores");
  para(`Overall scores for today and 2050; damage (% of value a year), downtime and working days lost to heat, and each hazard's score, for 2050 under SSP5-8.5 (very high emissions). Every scenario (SSP and RCP) and horizon to 2100 is in the Excel and CSV downloads.`, { color: C.muted });
  y -= 6;
  tableHead();
  r.assets.forEach((a, i) => {
    if (y < M + 34) { newPage("Assets and scores (continued)"); tableHead(); }
    y -= 16;
    if (i % 2) page.drawRectangle({ x: M, y: y - 2, width: W, height: 16, color: C.stripe });
    let x = M;
    text(String(a.i || i + 1), x + 2, y + 3, { size: 7.5, color: C.muted }); x += cols[0].w;
    text(fit(a.name, font, 8, cols[1].w - 4), x + 2, y + 3, { size: 8 }); x += cols[1].w;
    text(fit(a.country || "", font, 7.5, cols[2].w - 4), x + 2, y + 3, { size: 7.5, color: C.muted }); x += cols[2].w;
    if (!a.overall) { text(fit(`Not scored: ${a.problem}`, font, 7.5, W - (x - M) - 4), x + 2, y + 3, { size: 7.5, color: C.muted }); return; }
    for (const [k, c] of [["today", cols[3]], ["ssp245_2050", cols[4]], ["ssp585_2050", cols[5]]]) { chip(x + (c.w - 22) / 2, y, a.overall[k].score); x += c.w; }
    const k = a.risk.per[focus];
    for (const [v, c] of [[pc(k.ead_pct), cols[6]], [String(Math.round(k.downtime_days * 10) / 10), cols[7]], [String(Math.round(k.heat_lost_days * 10) / 10), cols[8]]]) { text(v, x + 3, y + 3, { size: 7.5 }); x += c.w; }
    for (const z of Z) { chip(x + (hzW - 22) / 2, y, a.scores[z.id][focus]?.score); x += hzW; }
  });

  // ---------- method
  newPage("Method, sources and limits");
  para(r.method.scale); y -= 4; para(r.method.scenarios); y -= 4; para(r.method.impacts); y -= 4; para(r.method.var); y -= 8;
  for (const z of Z) {
    if (y < M + 60) newPage("Method, sources and limits (continued)");
    para(`${z.label} (${z.type})`, { f: bold, size: 9, color: C.blueDark });
    para(`${z.measure}. Bands 1 to 5: ${z.bands.join("; ")}.${z.impact ? ` Impact: ${z.impact}.` : ""} Source: ${z.source}.`, { size: 8.2 });
    y -= 4;
  }
  y -= 4;
  para("Data and licences", { f: bold, size: 9, color: C.blueDark });
  para(r.attribution, { size: 8 });
  y -= 4;
  para("Limitations", { f: bold, size: 9, color: C.blueDark });
  for (const t of r.method.limits) para(`- ${t}`, { size: 8.2 });

  // footer on every page
  pages.forEach((p, i) => {
    const t = `Indicative screening by Air & Flood Consultants · airandfloodconsultants.co.uk · Page ${i + 1} of ${pages.length}`;
    p.drawText(clean(t), { x: M, y: 18, size: 7, font, color: C.muted });
    const w = font.widthOfTextAtSize(clean(t), 7);
    const annot = pdf.context.obj({ Type: "Annot", Subtype: "Link", Rect: [M, 15, M + w, 26], Border: [0, 0, 0], A: { Type: "Action", S: "URI", URI: PDFString.of(footerUrl) } });
    p.node.addAnnot(pdf.context.register(annot));
  });
  return pdf.save();
}
