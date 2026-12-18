// The charts of the PDF summary as PNGs, for the ZIP (c005): one chart object of charts.js ({ title, subtitle, w, h, items, legend })
// to a paletted PNG laid out as the PDF's drawChart lays it out (report.js), by the rasteriser and the PNG encoder of the static maps
// (maprender.js). No library. Imports only maprender.js and charts.js (charts.js itself has no imports: the card inlines it).
// Spec: Climate/specs/c005 (Formula, rules 2 and 3).
import { newCanvas, rasterise, png, printable } from "./maprender.js";
import { chartTextW, chartFit } from "./charts.js";

const INK = "#22313f", MUTED = "#6b7785";            // charts.js line 9's CHART_INK and CHART_MUTED
const MARGIN = 8;                                    // points, all round

// Rule 2. Points, y down, then `scale` pixels to a point. The header (the title, the subtitle and the legend) has the margin as its
// origin; the plot's items are drawn with their own coordinates, shifted down by the header's height `hd`. `tip` and `asset` are
// ignored. A legend entry is a 7 x 7 square (any shape but "circle" and "line", as the PDF does), a circle of radius 3.2 or a line
// 8 long and 2 wide, then its label 10 to the right; entries run left to right and a new row starts when the next would pass the
// chart's width (the PDF's own rule, which uses Helvetica's widths where this uses chartTextW's).
export async function chartPng(chart, { scale = 3 } = {}) {
  const s = scale, c = chart;
  const entries = [];
  let lx = 0, row = 0;
  for (const l of c.legend || []) {
    const label = printable(l.label || ""), lw = chartTextW(label, 7.5) + 16;
    if (lx + lw > c.w) { lx = 0; row++; }
    entries.push({ l, label, lx, row });
    lx += lw;
  }
  const rows = entries.length ? row + 1 : 1, hd = 38 + 10 * (rows - 1);
  const head = [
    { t: "text", x: 0, y: 10, text: c.title, size: 10, fill: INK, bold: true },
    { t: "text", x: 0, y: 21, text: chartFit(printable(c.subtitle || ""), 7.8, c.w), size: 7.8, fill: MUTED },
  ];
  for (const { l, label, lx: x, row: k } of entries) {
    if (l.shape === "circle") head.push({ t: "circle", cx: x + 3.5, cy: 29 + 10 * k, r: 3.2, fill: l.colour });
    else if (l.shape === "line") head.push({ t: "line", x1: x, y1: 29 + 10 * k, x2: x + 8, y2: 29 + 10 * k, stroke: l.colour, sw: 2 });
    else head.push({ t: "rect", x, y: 25 + 10 * k, w: 7, h: 7, fill: l.colour });
    head.push({ t: "text", x: x + 10, y: 31.5 + 10 * k, text: label, size: 7.5, fill: MUTED });
  }
  const width = Math.ceil((c.w + 2 * MARGIN) * s), height = Math.ceil((2 * MARGIN + hd + c.h) * s);
  const canvas = newCanvas(width, height);
  rasterise(head, { scale: s, origin: [MARGIN * s, MARGIN * s], sized: true }, canvas);
  rasterise(c.items, { scale: s, origin: [MARGIN * s, (MARGIN + hd) * s], sized: true }, canvas);
  return png(width, height, canvas.colours, canvas.pixels);
}
