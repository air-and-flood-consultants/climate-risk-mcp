// Static hazard maps for the PDF and the ZIP (c003): one hazard in one view round one asset, drawn by the Worker itself from the
// same squares the card draws, with no third-party map service. One draw list (`MapDraw`) comes out two ways: the charts.js
// primitives, which the PDF draws as vectors (report.js drawChart), and a paletted PNG from the encoder in this file.
// Plain ES module, no library. Spec: Climate/specs/c003 (Formula, rules 1 to 8).
import { SWAP } from "./ascii.js";
import { GRIDS } from "./grids.js";
import { HAZARDS, CLIMATE_IDS, noTodayText } from "./hazards.js";
import { BANDS, HORIZON } from "./config.js";
import { cellTip, floodTip, floodGrey, river90Label, SPURIOUS_GREY, floodJump, floodJumps, waterWords, JUMP_INK, JUMP_LEGEND } from "./charts.js";
import { floodWindowReply, hazardWindow, CC_BY } from "./window.js";
import { RIVER_MAP } from "./river.js";
import BASEMAP from "./basemap.generated.js";

export { SWAP };

// A view the hazard has no map for: the chronic climate hazards at Today (changes are measured from 1995-2014), and sea
// level rise at Today (it reads the future coastal flood maps only).
export class NoView extends Error {
  constructor(message) { super(message); this.name = "NoView"; }
}

// ---------------------------------------------------------------- the 5 x 7 pixel font (95 glyphs, ASCII 32 to 126)
// Each glyph is 7 rows of 5 bits, top row first, the leftmost dot being bit 4: the classic character-ROM shapes. Lower case
// letters with a tail (g, j, p, q, y) use their last rows, so every glyph sits inside its 5 x 7 box.
export const FONT_5X7 = [
  [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00], // space
  [0x04, 0x04, 0x04, 0x04, 0x04, 0x00, 0x04], // !
  [0x0A, 0x0A, 0x0A, 0x00, 0x00, 0x00, 0x00], // "
  [0x0A, 0x0A, 0x1F, 0x0A, 0x1F, 0x0A, 0x0A], // #
  [0x04, 0x0F, 0x14, 0x0E, 0x05, 0x1E, 0x04], // $
  [0x18, 0x19, 0x02, 0x04, 0x08, 0x13, 0x03], // %
  [0x0C, 0x12, 0x14, 0x08, 0x15, 0x12, 0x0D], // &
  [0x0C, 0x04, 0x08, 0x00, 0x00, 0x00, 0x00], // '
  [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02], // (
  [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08], // )
  [0x00, 0x04, 0x15, 0x0E, 0x15, 0x04, 0x00], // *
  [0x00, 0x04, 0x04, 0x1F, 0x04, 0x04, 0x00], // +
  [0x00, 0x00, 0x00, 0x00, 0x0C, 0x04, 0x08], // ,
  [0x00, 0x00, 0x00, 0x1F, 0x00, 0x00, 0x00], // -
  [0x00, 0x00, 0x00, 0x00, 0x00, 0x0C, 0x0C], // .
  [0x00, 0x01, 0x02, 0x04, 0x08, 0x10, 0x00], // /
  [0x0E, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0E], // 0
  [0x04, 0x0C, 0x04, 0x04, 0x04, 0x04, 0x0E], // 1
  [0x0E, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1F], // 2
  [0x1F, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0E], // 3
  [0x02, 0x06, 0x0A, 0x12, 0x1F, 0x02, 0x02], // 4
  [0x1F, 0x10, 0x1E, 0x01, 0x01, 0x11, 0x0E], // 5
  [0x06, 0x08, 0x10, 0x1E, 0x11, 0x11, 0x0E], // 6
  [0x1F, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08], // 7
  [0x0E, 0x11, 0x11, 0x0E, 0x11, 0x11, 0x0E], // 8
  [0x0E, 0x11, 0x11, 0x0F, 0x01, 0x02, 0x0C], // 9
  [0x00, 0x0C, 0x0C, 0x00, 0x0C, 0x0C, 0x00], // :
  [0x00, 0x0C, 0x0C, 0x00, 0x0C, 0x04, 0x08], // ;
  [0x02, 0x04, 0x08, 0x10, 0x08, 0x04, 0x02], // <
  [0x00, 0x00, 0x1F, 0x00, 0x1F, 0x00, 0x00], // =
  [0x08, 0x04, 0x02, 0x01, 0x02, 0x04, 0x08], // >
  [0x0E, 0x11, 0x01, 0x02, 0x04, 0x00, 0x04], // ?
  [0x0E, 0x11, 0x01, 0x0D, 0x15, 0x15, 0x0E], // @
  [0x0E, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11], // A
  [0x1E, 0x11, 0x11, 0x1E, 0x11, 0x11, 0x1E], // B
  [0x0E, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0E], // C
  [0x1C, 0x12, 0x11, 0x11, 0x11, 0x12, 0x1C], // D
  [0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x1F], // E
  [0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x10], // F
  [0x0E, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0F], // G
  [0x11, 0x11, 0x11, 0x1F, 0x11, 0x11, 0x11], // H
  [0x0E, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0E], // I
  [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0C], // J
  [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11], // K
  [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1F], // L
  [0x11, 0x1B, 0x15, 0x15, 0x11, 0x11, 0x11], // M
  [0x11, 0x11, 0x19, 0x15, 0x13, 0x11, 0x11], // N
  [0x0E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E], // O
  [0x1E, 0x11, 0x11, 0x1E, 0x10, 0x10, 0x10], // P
  [0x0E, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0D], // Q
  [0x1E, 0x11, 0x11, 0x1E, 0x14, 0x12, 0x11], // R
  [0x0F, 0x10, 0x10, 0x0E, 0x01, 0x01, 0x1E], // S
  [0x1F, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04], // T
  [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E], // U
  [0x11, 0x11, 0x11, 0x11, 0x11, 0x0A, 0x04], // V
  [0x11, 0x11, 0x11, 0x15, 0x15, 0x15, 0x0A], // W
  [0x11, 0x11, 0x0A, 0x04, 0x0A, 0x11, 0x11], // X
  [0x11, 0x11, 0x11, 0x0A, 0x04, 0x04, 0x04], // Y
  [0x1F, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1F], // Z
  [0x0E, 0x08, 0x08, 0x08, 0x08, 0x08, 0x0E], // [
  [0x00, 0x10, 0x08, 0x04, 0x02, 0x01, 0x00], // \
  [0x0E, 0x02, 0x02, 0x02, 0x02, 0x02, 0x0E], // ]
  [0x04, 0x0A, 0x11, 0x00, 0x00, 0x00, 0x00], // ^
  [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x1F], // _
  [0x08, 0x04, 0x02, 0x00, 0x00, 0x00, 0x00], // `
  [0x00, 0x00, 0x0E, 0x01, 0x0F, 0x11, 0x0F], // a
  [0x10, 0x10, 0x16, 0x19, 0x11, 0x11, 0x1E], // b
  [0x00, 0x00, 0x0E, 0x10, 0x10, 0x11, 0x0E], // c
  [0x01, 0x01, 0x0D, 0x13, 0x11, 0x11, 0x0F], // d
  [0x00, 0x00, 0x0E, 0x11, 0x1F, 0x10, 0x0E], // e
  [0x06, 0x09, 0x08, 0x1C, 0x08, 0x08, 0x08], // f
  [0x00, 0x0F, 0x11, 0x11, 0x0F, 0x01, 0x0E], // g
  [0x10, 0x10, 0x16, 0x19, 0x11, 0x11, 0x11], // h
  [0x04, 0x00, 0x0C, 0x04, 0x04, 0x04, 0x0E], // i
  [0x02, 0x00, 0x06, 0x02, 0x02, 0x12, 0x0C], // j
  [0x10, 0x10, 0x12, 0x14, 0x18, 0x14, 0x12], // k
  [0x0C, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0E], // l
  [0x00, 0x00, 0x1A, 0x15, 0x15, 0x11, 0x11], // m
  [0x00, 0x00, 0x16, 0x19, 0x11, 0x11, 0x11], // n
  [0x00, 0x00, 0x0E, 0x11, 0x11, 0x11, 0x0E], // o
  [0x00, 0x00, 0x1E, 0x11, 0x1E, 0x10, 0x10], // p
  [0x00, 0x00, 0x0D, 0x13, 0x0F, 0x01, 0x01], // q
  [0x00, 0x00, 0x16, 0x19, 0x10, 0x10, 0x10], // r
  [0x00, 0x00, 0x0E, 0x10, 0x0E, 0x01, 0x1E], // s
  [0x08, 0x08, 0x1C, 0x08, 0x08, 0x09, 0x06], // t
  [0x00, 0x00, 0x11, 0x11, 0x11, 0x13, 0x0D], // u
  [0x00, 0x00, 0x11, 0x11, 0x11, 0x0A, 0x04], // v
  [0x00, 0x00, 0x11, 0x11, 0x15, 0x15, 0x0A], // w
  [0x00, 0x00, 0x11, 0x0A, 0x04, 0x0A, 0x11], // x
  [0x00, 0x00, 0x11, 0x11, 0x0F, 0x01, 0x0E], // y
  [0x00, 0x00, 0x1F, 0x02, 0x04, 0x08, 0x1F], // z
  [0x02, 0x04, 0x04, 0x08, 0x04, 0x04, 0x02], // {
  [0x04, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04], // |
  [0x08, 0x04, 0x04, 0x02, 0x04, 0x04, 0x08], // }
  [0x00, 0x00, 0x08, 0x15, 0x02, 0x00, 0x00], // ~
];

// The glyph of "…" (U+2026, which charts.js's chartFit puts at the end of a label it has cut): three dots in one 5 x 7 cell, all
// rows zero but the bottom one (0b10101). AFC's own drawing, kept outside FONT_5X7 so that font holds its 95 glyphs (c005).
export const ELLIPSIS = [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x15];
const glyphOf = (ch) => (ch === "…" ? ELLIPSIS : FONT_5X7[ch.charCodeAt(0) - 32]);

const COMBINING = new RegExp(`[${String.fromCharCode(0x300)}-${String.fromCharCode(0x36F)}]`, "g");     // the combining marks U+0300 to U+036F

// The text the font can print (rule 5). For each character in order: "…" is kept (it is drawn with ELLIPSIS); else SWAP's
// replacement if it has one; else the character when it is printable ASCII (32 to 126); else its decomposition (NFD) with the
// combining marks U+0300 to U+036F dropped, when what is left is printable ASCII; else "?". So the curly apostrophe becomes ' and
// "Zürich" becomes "Zurich". NFD is the canonical decomposition only (UAX #15), so "…" would survive it, and the first step keeps it.
export function printable(text) {
  let out = "";
  for (const c of String(text ?? "")) {
    if (c === "…") { out += c; continue; }
    if (SWAP[c]) { out += SWAP[c]; continue; }
    const k = c.codePointAt(0);
    if (k >= 32 && k <= 126) { out += c; continue; }
    const d = c.normalize("NFD").replace(COMBINING, "");
    out += /^[\x20-\x7E]*$/.test(d) ? d : "?";
  }
  return out;
}

// ---------------------------------------------------------------- rasterising (rule 6)
// A canvas is { width, height, pixels, colours }: one palette index a pixel (Uint8Array, row by row), and the palette as
// "#RRGGBB" strings in the order the colours were met. Index 0 is the background.
export function newCanvas(width, height, background = "#FFFFFF") {
  const canvas = { width, height, pixels: new Uint8Array(width * height), colours: [] };
  colourIndex(canvas, background);
  return canvas;
}

function colourIndex(canvas, colour) {
  const hex = String(colour).toUpperCase();
  if (!/^#[0-9A-F]{6}$/.test(hex)) throw new TypeError(`A colour is #RRGGBB, not ${colour}`);
  let i = canvas.colours.indexOf(hex);
  if (i < 0) {
    if (canvas.colours.length >= 256) throw new Error("A paletted PNG holds 256 colours: the map has more");
    i = canvas.colours.push(hex) - 1;
  }
  return i;
}

const INK = "#22313f";

// A colour blended against white at opacity `op`, as "#RRGGBB": round(op c + (1 - op) 255) for each channel (c005, chart bubbles).
function onWhite(colour, op) {
  const n = parseInt(String(colour).slice(1), 16);
  return "#" + [n >> 16, (n >> 8) & 255, n & 255].map((c) => Math.round(op * c + (1 - op) * 255).toString(16).padStart(2, "0")).join("").toUpperCase();
}

// Draws charts.js primitives (rect, line, circle, poly, text; `dash` on line, rect and poly) into a canvas, `scale` pixels to a
// point, `origin` = [ox, oy] pixels added to every pixel. Each pixel takes one colour, with no anti-aliasing, and later items
// cover earlier ones. Without a canvas it makes a white one of width x height. A circle with `op` below 1 is filled with its colour
// blended against white (overlaps hide each other and the palette stays small). Text is by default the maps': a dot is `scale`
// pixels and a character advances 6 dots whatever its `size`. With `sized: true` (the chart PNGs, chartpng.js) a text of size z has a
// dot of 0.53 z scale / 6 pixels, so a character advances 0.53 z scale pixels, the width charts.js lays the charts out with.
export function rasterise(items, { width, height, scale = 2, origin = [0, 0], sized = false }, canvas) {
  const cv = canvas || newCanvas(width, height);
  const s = scale, ox = origin[0], oy = origin[1], W = cv.width, H = cv.height, px = cv.pixels;
  const cxOf = (i) => (i - ox + 0.5) / s, cyOf = (j) => (j - oy + 0.5) / s;           // a pixel's centre, in points
  const colX = (x) => x * s + ox - 0.5, rowY = (y) => y * s + oy - 0.5;                // a point's place on the pixel axes, as a pixel centre
  // Fills the pixels of columns i0 to i1 and rows j0 to j1 (inclusive, clipped to the canvas) for which hit(cx, cy) holds.
  const paint = (i0, i1, j0, j1, idx, hit) => {
    for (let j = Math.max(0, j0); j <= Math.min(H - 1, j1); j++) {
      const cy = cyOf(j);
      for (let i = Math.max(0, i0); i <= Math.min(W - 1, i1); i++) if (hit(cxOf(i), cy)) px[j * W + i] = idx;
    }
  };
  // The outline `segs` ([x1, y1, x2, y2] in path order): a pixel is stroked when its centre is within hw points of the outline;
  // with a dash, when the distance along the path to the centre's nearest point is in an "on" run (a tie goes to the smaller distance).
  const stroke = (segs, hw, idx, dash) => {
    const dashed = Array.isArray(dash) && dash.length > 1 && dash.reduce((a, b) => a + b, 0) > 0;
    const total = dashed ? dash.reduce((a, b) => a + b, 0) : 0;
    const on = (p) => { let m = p % total; for (let k = 0; k < dash.length; k++) { if (m < dash[k]) return k % 2 === 0; m -= dash[k]; } return true; };
    const best = dashed ? new Map() : null;
    let run = 0;
    for (const [x1, y1, x2, y2] of segs) {
      const dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy, len = Math.sqrt(len2), start = run;
      run += len;
      const i0 = Math.ceil(colX(Math.min(x1, x2) - hw)), i1 = Math.floor(colX(Math.max(x1, x2) + hw));
      const j0 = Math.ceil(rowY(Math.min(y1, y2) - hw)), j1 = Math.floor(rowY(Math.max(y1, y2) + hw));
      for (let j = Math.max(0, j0); j <= Math.min(H - 1, j1); j++) {
        const cy = cyOf(j);
        for (let i = Math.max(0, i0); i <= Math.min(W - 1, i1); i++) {
          const cx = cxOf(i);
          const t = len2 ? Math.max(0, Math.min(1, ((cx - x1) * dx + (cy - y1) * dy) / len2)) : 0;
          const d = Math.hypot(cx - (x1 + t * dx), cy - (y1 + t * dy));
          if (d > hw) continue;
          if (!dashed) { px[j * W + i] = idx; continue; }
          const p = start + t * len, key = j * W + i, was = best.get(key);
          if (!was || d < was[0] - 1e-9 || (Math.abs(d - was[0]) <= 1e-9 && p < was[1])) best.set(key, [d, p]);
        }
      }
    }
    if (dashed) for (const [key, [, p]] of best) if (on(p)) px[key] = idx;
  };
  const rectSegs = (x, y, w, h) => [[x, y, x + w, y], [x + w, y, x + w, y + h], [x + w, y + h, x, y + h], [x, y + h, x, y]];   // clockwise from (x, y)
  for (const it of items) {
    const fill = it.fill && it.fill !== "none" ? colourIndex(cv, it.t === "circle" && it.op < 1 ? onWhite(it.fill, it.op) : it.fill) : -1;
    const line = it.stroke ? colourIndex(cv, it.stroke) : -1;
    const hw = Math.max((it.sw || 1) / 2, 0.5 / s);
    if (it.t === "rect") {
      if (!(it.w > 0 && it.h > 0)) continue;
      if (fill >= 0) {                                                       // whole rows at a time: the frame and the squares are most of the pixels
        const i0 = Math.max(0, Math.ceil(colX(it.x))), i1 = Math.min(W - 1, Math.ceil(colX(it.x + it.w)) - 1);
        for (let j = Math.max(0, Math.ceil(rowY(it.y))); j <= Math.min(H - 1, Math.ceil(rowY(it.y + it.h)) - 1); j++) if (i1 >= i0) px.fill(fill, j * W + i0, j * W + i1 + 1);
      }
      if (line >= 0) stroke(rectSegs(it.x, it.y, it.w, it.h), hw, line, it.dash);
    } else if (it.t === "line") {
      if (line >= 0) stroke([[it.x1, it.y1, it.x2, it.y2]], hw, line, it.dash);
    } else if (it.t === "circle") {
      const { cx, cy, r } = it;
      if (fill >= 0) paint(Math.ceil(colX(cx - r)), Math.floor(colX(cx + r)), Math.ceil(rowY(cy - r)), Math.floor(rowY(cy + r)), fill, (x, y) => Math.hypot(x - cx, y - cy) <= r);
      if (line >= 0) {
        const o = r + hw;
        paint(Math.ceil(colX(cx - o)), Math.floor(colX(cx + o)), Math.ceil(rowY(cy - o)), Math.floor(rowY(cy + o)), line, (x, y) => Math.abs(Math.hypot(x - cx, y - cy) - r) <= hw);
      }
    } else if (it.t === "poly") {
      const pts = it.pts || [];
      if (pts.length < 2) continue;
      if (fill >= 0 && it.close) {                                          // even-odd fill, one pixel row at a time
        const ys = pts.map((q) => q[1]);
        for (let j = Math.max(0, Math.ceil(rowY(Math.min(...ys)))); j <= Math.min(H - 1, Math.floor(rowY(Math.max(...ys)))); j++) {
          const cy = cyOf(j), xs = [];
          for (let k = 0; k < pts.length; k++) {
            const a = pts[k], b = pts[(k + 1) % pts.length];
            if ((a[1] <= cy && cy < b[1]) || (b[1] <= cy && cy < a[1])) xs.push(a[0] + ((cy - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
          }
          xs.sort((p, q) => p - q);
          for (let k = 0; k + 1 < xs.length; k += 2) {
            for (let i = Math.max(0, Math.ceil(colX(xs[k]))); i <= Math.min(W - 1, Math.ceil(colX(xs[k + 1])) - 1); i++) px[j * W + i] = fill;
          }
        }
      }
      if (line >= 0) {
        const segs = [];
        for (let k = 1; k < pts.length; k++) segs.push([pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1]]);
        if (it.close) segs.push([pts[pts.length - 1][0], pts[pts.length - 1][1], pts[0][0], pts[0][1]]);
        stroke(segs, hw, line, it.dash);
      }
    } else if (it.t === "text" && sized) {
      // One dot is a box of d x d pixels, the box of dot (row q, column p) of character i starting at floor(X0 + (6i + p) d) across
      // and floor(Y0 + q d) down, and ending before the start of the next dot, but at least one pixel each way.
      const str = printable(it.text), idx = colourIndex(cv, it.fill || INK), d = (0.53 * (it.size || 10) * s) / 6, span = 6 * d * str.length;
      const X0 = it.x * s + ox - (it.anchor === "middle" ? span / 2 : it.anchor === "end" ? span : 0), Y0 = it.y * s + oy - 7 * d;
      for (const shift of it.bold ? [0, 1] : [0]) {                         // bold: drawn again one pixel to the right
        for (let n = 0; n < str.length; n++) {
          const glyph = glyphOf(str[n]);
          for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) {
            if (!((glyph[r] >> (4 - c)) & 1)) continue;
            const i0 = Math.floor(X0 + (6 * n + c) * d), i1 = Math.max(i0, Math.floor(X0 + (6 * n + c + 1) * d) - 1);
            const j0 = Math.floor(Y0 + r * d), j1 = Math.max(j0, Math.floor(Y0 + (r + 1) * d) - 1);
            for (let j = Math.max(0, j0); j <= Math.min(H - 1, j1); j++) {
              for (let i = Math.max(0, i0 + shift); i <= Math.min(W - 1, i1 + shift); i++) px[j * W + i] = idx;
            }
          }
        }
      }
    } else if (it.t === "text") {
      const str = printable(it.text), idx = colourIndex(cv, it.fill || INK), size = 6 * s * str.length;
      const x0 = Math.round(it.x * s + ox) - (it.anchor === "middle" ? Math.round(size / 2) : it.anchor === "end" ? size : 0), top = Math.round(it.y * s + oy) - 7 * s;
      for (const shift of it.bold ? [0, 1] : [0]) {                         // bold: drawn again one pixel to the right
        for (let n = 0; n < str.length; n++) {
          const glyph = glyphOf(str[n]);
          for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) {
            if (!((glyph[r] >> (4 - c)) & 1)) continue;
            const gx = x0 + shift + (6 * n + c) * s, gy = top + r * s;
            for (let dy = 0; dy < s; dy++) {
              const j = gy + dy;
              if (j < 0 || j >= H) continue;
              for (let dx = 0; dx < s; dx++) { const i = gx + dx; if (i >= 0 && i < W) px[j * W + i] = idx; }
            }
          }
        }
      }
    }
  }
  return cv;
}

// ---------------------------------------------------------------- PNG bytes (rule 8)
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(...parts) {
  let c = 0xFFFFFFFF;
  for (const bytes of parts) for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
const u32 = (v) => Uint8Array.of(v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
function chunk(type, data) {
  const t = Uint8Array.of(...[...type].map((c) => c.charCodeAt(0)));
  const out = new Uint8Array(12 + data.length);
  out.set(u32(data.length), 0); out.set(t, 4); out.set(data, 8); out.set(u32(crc32(t, data)), 8 + data.length);
  return out;
}
async function deflate(bytes) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"))).arrayBuffer());
}

// A paletted PNG: colour type 3, 8 bits, no interlace, filter type 0 on every row. `palette` is a list of "#RRGGBB" (1 to 256),
// `indices` one palette index a pixel, row by row. The one IDAT holds the zlib stream of the rows (Compression Streams "deflate").
export async function png(width, height, palette, indices) {
  const rows = new Uint8Array((width + 1) * height);
  for (let y = 0; y < height; y++) rows.set(indices.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);   // byte 0 of each row is filter type 0
  const plte = new Uint8Array(palette.length * 3);
  palette.forEach((c, i) => { const n = parseInt(c.slice(1), 16); plte[3 * i] = n >> 16; plte[3 * i + 1] = (n >> 8) & 255; plte[3 * i + 2] = n & 255; });
  const ihdr = new Uint8Array(13);
  ihdr.set(u32(width), 0); ihdr.set(u32(height), 4); ihdr.set([8, 3, 0, 0, 0], 8);
  const parts = [Uint8Array.of(0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A), chunk("IHDR", ihdr), chunk("PLTE", plte), chunk("IDAT", await deflate(rows)), chunk("IEND", new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

// ---------------------------------------------------------------- the map (rules 1 to 4)
const BOX = 480;                                          // the map's box, in points, y down
const KM_PER_DEG = (6371 * Math.PI) / 180;                // R = 6,371 km as geocode.js uses it: 111.1949 km a degree
const MUTED = "#6b7785";                                  // ink and muted are charts.js line 9's
const WHITE = "#FFFFFF", GREY_BLUE = "#DCE6EE", FRAME = "#F3F5F7";
const FLOOD_HAZARDS = ["river_flood", "coastal_flood", "sea_level_rise"];
const BAND_NAMES = BANDS.map((b) => (b ? b.label : null));

function gridOf(hazard) {
  if (CLIMATE_IDS.includes(hazard)) return "clim";
  if (FLOOD_HAZARDS.includes(hazard)) return "flood";
  throw new TypeError(`Unknown hazard "${hazard}": one of ${[...CLIMATE_IDS, ...FLOOD_HAZARDS].join(", ")}`);
}

// Throws for a hazard or view that does not exist (TypeError) or has no map (NoView); otherwise the hazard, its grid and the horizon.
function checkView(hazard, view) {
  const grid = gridOf(hazard), h = HORIZON[view];
  if (!h) throw new TypeError(`Unknown view "${view}": a horizon id such as ssp585_2050`);
  const hz = HAZARDS.find((z) => z.id === hazard);
  if (hz.type === "chronic" && !h.family) throw new NoView(`No Today map: ${noTodayText(hz)}`);
  return { grid, hz, h };
}

// The window of squares round one asset: floodWindowReply for the flood hazards (every view comes with it), hazardWindow for
// the six climate hazards (scoring only the `views` asked for, if any). A flood window also says which of its 2 degree squares
// lack a tile (`missing`, c182), for the maps only: the route's reply is floodWindowReply's own. For river flood, where the
// score reads the 90 m map, the window is the reply's 90 m one (c053), which has no 1 km tiles to miss.
export async function mapWindow(reader, { lat, lon, hazard, views }) {
  if (gridOf(hazard) === "clim") return hazardWindow(reader, lat, lon, hazard, views);
  const win = await floodWindowReply(reader, lat, lon, { jrc: hazard === "river_flood" });
  if (win.river90) return { ...win.river90, missing: [] };
  return { ...win, missing: await missingSquares(reader, win) };
}

// ---------------------------------------------------------------- flood squares with no tile (c182)
// A flood tile is one 2 degree square, and it is shipped only where a cell holds a depth, so a missing one can be open sea, dry
// land or both. The window's bytes there are 0, which says dry (as the score reads it); the maps draw open sea grey-blue.
const SQUARE_DEG = Math.round(GRIDS.flood.tile * GRIDS.flood.res);

// The 2 degree squares under a flood window that lack a river tile, a coastal tile or both (four at most; rows past the poles are
// left out). `ty` counts rows of squares from the north pole and `col` columns from 180 degrees west, not wrapped, as the
// window's own (the tile's column is col modulo 180). `river` and `coastal` say whether the tile exists. Where neither does,
// squareSigns adds what the climate tile says of the square.
async function missingSquares(reader, win) {
  const g = GRIDS.flood, around = g.cols / g.tile, rows = new Set(), cols = new Set(), out = [];
  for (let k = 0; k < win.n; k++) {
    if (win.r0 + k >= 0 && win.r0 + k < g.rows) rows.add(Math.floor((win.r0 + k) / g.tile));
    cols.add(Math.floor((win.c0 + k) / g.tile));
  }
  for (const ty of rows) {
    for (const col of cols) {
      const tx = ((col % around) + around) % around;
      const [river, coastal] = await Promise.all([reader.floodTile("r", ty, tx), reader.floodTile("c", ty, tx)]);
      if (river && coastal) continue;
      out.push({ ty, col, river: !!river, coastal: !!coastal, ...(river || coastal ? {} : await squareSigns(reader, ty, tx)) });
    }
  }
  return out;
}

// The signs of land the climate grid holds for one 2 degree square: `tas` (tas_hist) and `country` at its middle, and `peopled`,
// how many of the 49 climate cells wholly inside it have a population figure (any figure, 0 included; a cell on the edge can
// hold people who live outside). The middle is 1 degree from each edge and the country layer reaches 0.75 degree out from land,
// so a country there means land inside the square. All these cells lie in one climate tile. `tas` null means not told: there
// is no climate tile, or it could not be read (the map still draws).
async function squareSigns(reader, ty, tx) {
  const g = GRIDS.clim, span = Math.round(SQUARE_DEG / g.res), row = ty * span, col = tx * span;
  let tile = null;
  try { tile = await reader.tile("clim", Math.floor(row / g.tile), Math.floor(col / g.tile)); } catch { /* not told */ }
  if (!tile) return { tas: null, country: null, peopled: 0 };
  const layer = (name) => g.layers.findIndex((l) => l.name === name) * g.tile * g.tile;
  const value = (start, r, c) => { const v = tile[start + (r % g.tile) * g.tile + (c % g.tile)]; return v === g.nodata ? null : v; };
  const popd = layer("popd");
  let peopled = 0;
  for (let dr = 1; dr < span; dr++) for (let dc = 1; dc < span; dc++) if (value(popd, row + dr, col + dc) !== null) peopled++;
  return { tas: value(layer("tas_hist"), row + span / 2, col + span / 2), country: value(layer("country"), row + span / 2, col + span / 2), peopled };
}

// Whether a coast line touches the 2 degree square, edges included. basemapFor's lines hold the whole of it: the square lies in
// one ten degree tile, which the map's box touches, and both use longitudes that are not wrapped.
function coastEnters(coast, { ty, col }) {
  const west = col * SQUARE_DEG - 180, south = 90 - (ty + 1) * SQUARE_DEG;
  return coast.some((ln) => ln.some((p, i) => i > 0 && clipSegment(ln[i - 1][0] - west, ln[i - 1][1] - south, p[0] - west, p[1] - south, SQUARE_DEG, SQUARE_DEG) !== null));
}

// What a flood map draws in the squares where its own tile is missing, settled once a square, keyed "ty,col". "sea": grey-blue,
// the whole square is open sea (neither tile; the coast was read and none of it enters; a climate tile with no country at the
// middle and no population figure inside). "coastal": the river map, where a coast enters a square that has a coastal tile,
// is grey-blue where the coastal byte is 255 (sea or no data). A square left out stays white.
function missingAnswers(missing, lines, river) {
  const out = new Map();
  for (const s of missing || []) {
    if (river ? s.river : s.coastal) continue;                                        // this map has its tile
    if (river && s.coastal) { if (coastEnters(lines.coast, s)) out.set(`${s.ty},${s.col}`, "coastal"); }
    else if (!s.river && !s.coastal && lines.drawn && s.tas !== null && s.country === null && s.peopled === 0 && !coastEnters(lines.coast, s)) out.set(`${s.ty},${s.col}`, "sea");
  }
  return out;
}

// Rule 1: the projection, equirectangular and true at the window's middle latitude. The window fills the box's height; its width is
// 480 cosC, centred, and the box spans lonC +- 240 / kx (`west` and `east`) from `north` to `south` (the window's rows). Also:
// `sk` km a point along the middle row, `bar` (the scale bar: km and length in points, null near the poles), `wide` (the cosine
// was held at 0.2, so squares are drawn wider than true east to west).
export function mapFrame(win) {
  const { n, res, north, west } = win;
  const latC = north - (n * res) / 2, lonC = west + (n * res) / 2;
  const cos = Math.cos((latC * Math.PI) / 180), cosC = Math.max(cos, 0.2);
  const k = BOX / (n * res), kx = k * cosC, wbox = BOX * cosC, x0 = (BOX - wbox) / 2, reach = BOX / 2 / kx;
  const sk = (n * res * KM_PER_DEG) / BOX;
  let bar = null;
  if (cos >= 0.2) for (const km of [200, 100, 50, 20, 10, 5, 2, 1, 0.5]) if (km / sk <= 120) { bar = { km, len: km / sk }; break; }   // 0.5 for the 90 m window
  return { latC, lonC, cosC, k, kx, x0, wbox, west: lonC - reach, east: lonC + reach, south: north - n * res, north, sk, bar, wide: cos < 0.2 };
}

// ---------------------------------------------------------------- the coast and borders (rule 3)
// Reads the basemap tiles that a box touches, `box` = { west, east, south, north } with longitudes unwrapped (a box across 180 degrees
// has a west below -180 or an east above 180). Only tiles the manifest lists are read. A tile file is the gzip of int16 records
// [kind, m, x1, y1, ..., xm, ym] (kind 1 coast, 2 border; a vertex is W + x / 2000, S + y / 2000 for the tile's west and south edges).
// `drawn` is false when the manifest lists no tile, or when a listed tile is missing or fails to read; true otherwise, even when
// the box touches no listed tile (open sea).
export async function basemapFor(reader, box, manifest = BASEMAP) {
  const none = { coast: [], border: [], drawn: false }, listed = new Set(manifest.tiles);
  if (!listed.size) return none;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const col0 = Math.floor((box.west + 180) / 10), col1 = Math.floor((box.east + 180) / 10);
  const row0 = clamp(Math.floor((90 - box.north) / 10), 0, 17), row1 = clamp(Math.floor((90 - box.south) / 10), 0, 17);
  const jobs = [];
  for (let ty = row0; ty <= row1; ty++) {
    for (let col = col0; col <= col1; col++) {
      const tx = ((col % 36) + 36) % 36;
      if (listed.has(`${ty}-${tx}`)) jobs.push({ ty, tx, shift: 360 * Math.floor(col / 36) });   // a column past 180 degrees is read again, 360 further on
    }
  }
  const coast = [], border = [];
  try {
    const tiles = await Promise.all(jobs.map((j) => reader.basemapTile(j.ty, j.tx)));
    tiles.forEach((a, k) => {
      if (a === null) throw new Error("basemap tile missing");
      const { ty, tx, shift } = jobs[k], W = -180 + 10 * tx + shift, S = 80 - 10 * ty;
      for (let i = 0; i < a.length;) {
        const kind = a[i], m = a[i + 1];
        if ((kind !== 1 && kind !== 2) || !(m >= 2) || i + 2 + 2 * m > a.length) throw new Error("basemap tile: bad record");
        const pts = new Array(m);
        for (let q = 0; q < m; q++) pts[q] = [W + a[i + 2 + 2 * q] / 2000, S + a[i + 3 + 2 * q] / 2000];
        (kind === 1 ? coast : border).push(pts);
        i += 2 + 2 * m;
      }
    });
  } catch {
    return none;
  }
  return { coast, border, drawn: true };
}

// Liang and Barsky's clipping of the segment (x1, y1) to (x2, y2) to the box 0 to w by 0 to h: [x1, y1, x2, y2, t0, t1] (the ends
// moved onto the edge where it was cut, and the parts of the segment kept), or null when none of it is inside.
export function clipSegment(x1, y1, x2, y2, w = BOX, h = BOX) {
  const dx = x2 - x1, dy = y2 - y1;
  let t0 = 0, t1 = 1;
  for (const [p, q] of [[-dx, x1], [dx, w - x1], [-dy, y1], [dy, h - y1]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return null; if (r > t0) t0 = r; }
    else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  return [x1 + t0 * dx, y1 + t0 * dy, x1 + t1 * dx, y1 + t1 * dy, t0, t1];
}

// A line clipped to the box segment by segment: a list of runs, each a list of points. Kept segments that join stay one run.
export function clipLine(pts, w = BOX, h = BOX) {
  const runs = [];
  let run = null;
  for (let i = 1; i < pts.length; i++) {
    const c = clipSegment(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], w, h);
    if (!c) { run = null; continue; }
    if (!run || c[4] > 0) { run = [[c[0], c[1]]]; runs.push(run); }       // a new run when the last segment ended at an edge or was dropped
    run.push([c[2], c[3]]);
    if (c[5] < 1) run = null;
  }
  return runs;
}

// ---------------------------------------------------------------- the draw list (rules 2 and 4)
const r2 = (v) => Math.round(v * 100) / 100;
const FLOOD_SUBTITLE = "squares of about 1 km, 41 x 41, about 38 km north to south";     // 41 / 120 x 111.1949 = 37.99 km
const CLIM_SUBTITLE = "squares of about 28 km, 17 x 17, about 470 km north to south";    // 17 x 0.25 x 111.1949 = 472.6 km
const FINE_SUBTITLE = "squares of about 90 m, 41 x 41, about 3.8 km north to south";      // 41 / 1200 x 111.1949 = 3.80 km
const RIVER_JRC = RIVER_MAP.jrc90;

// The card's floodMapLabel (app.html): which map a flood layer is.
function floodMapLabel(key, what, year) {
  if (key === "hist") return what === "river" ? "1980 baseline map" : "present sea level map";
  const p = key.split("_");
  return `RCP${p[0].charAt(0)}.${p[0].charAt(1)} map${p[1] !== year ? ` for ${p[1]}` : ""}`;
}
const licenceText = (l) => (l.url === CC_BY ? `${l.name} (${l.url})` : l.name);

// One map as a draw list, from a window, the coast and borders `basemapFor` gave, and the asset: { lat, lon, hazard, view, name,
// riverMap } (riverMap is the asset's region.river_map, "Aqueduct 1 km" if not given). Pure. Items are charts.js primitives in a
// 480 x 480 box, y down; see the spec (Change 3) for the rest of the MapDraw.
export function hazardMapDraw(win, lines, { lat, lon, hazard, view, name, riverMap = "Aqueduct 1 km" }) {
  const { grid, hz, h } = checkView(hazard, view);
  if (grid === "clim" && !win.views?.[view]) throw new TypeError(`The window was not scored for view "${view}"`);
  const f = mapFrame(win), n = win.n, half = (n - 1) / 2, rowH = BOX / n, colW = f.wbox / n;
  const sea = hazard === "sea_level_rise", fine = hazard === "river_flood" && !!win.mask;   // fine: the 90 m river window (c053)
  const coast = grid !== "clim" && hazard !== "river_flood";   // a coast: the asset's square holds the depth the score read (c283)
  const X = (lon_) => BOX / 2 + (lon_ - f.lonC) * f.kx, Y = (lat_) => (f.north - lat_) * f.k;
  const rows = grid === "clim" ? win.rows : GRIDS[fine ? "flood-jrc" : "flood"].rows;
  const rowOk = (i) => win.r0 + i >= 0 && win.r0 + i < rows;                         // rows outside the grid are left out
  let colourOf, own, caught = () => false;                                           // caught(i, j): a wet square with a line through it
  if (grid === "clim") {
    const bands = win.views[view].bands;
    colourOf = (i, j) => { const d = Number(bands[i * n + j]); return d ? BANDS[d].colour : WHITE; };
    own = Number(bands[half * n + half]);
  } else {
    const bytes = hazard === "river_flood" ? win.river : win.coastal, base = win.layers.indexOf(win.views[view].layer) * n * n;
    const cut = sea ? win.slr_bands_dm : win.bands_dm;
    const answers = missingAnswers(win.missing, lines, hazard === "river_flood");   // c182
    // A byte of 0 where the map's tile is missing. The asset's own square is always drawn from its byte, as the score reads it.
    const noDepth = (i, j) => {
      if (!answers.size || (i === half && j === half)) return WHITE;
      const how = answers.get(`${Math.floor((win.r0 + i) / GRIDS.flood.tile)},${Math.floor((win.c0 + j) / GRIDS.flood.tile)}`);
      return how === "sea" || (how === "coastal" && win.coastal[base + i * n + j] === GRIDS.flood.nodata) ? GREY_BLUE : WHITE;
    };
    // A caught square (c220) that is wet in this view: grey, not its band. Dry in this view, it is drawn dry.
    caught = (i, j) => { const v = bytes[base + i * n + j]; return v >= 1 && v <= 254 && floodJump(win, i, j); };
    colourOf = (i, j) => {
      const v = bytes[base + i * n + j];
      if (v === 0) return noDepth(i, j);
      if (v === 255) return floodGrey(win, i, j) ? SPURIOUS_GREY : GREY_BLUE;          // grey: only a 90 m window has flags
      if (caught(i, j)) return SPURIOUS_GREY;
      return sea ? BANDS[v >= cut[1] ? 5 : 4].colour : BANDS[v >= cut[2] ? 5 : v >= cut[1] ? 4 : 3].colour;
    };
    own = bytes[base + half * n + half];
  }
  const valid = [...Array(n).keys()].filter(rowOk), first = valid[0] ?? 0, last = valid[valid.length - 1] ?? 0;
  const items = [{ t: "rect", x: 0, y: 0, w: BOX, h: BOX, fill: FRAME }];
  items.push({ t: "rect", x: f.x0, y: first * rowH, w: f.wbox, h: (last - first + 1) * rowH, fill: WHITE });
  for (let i = 0; i < n; i++) {                                                       // consecutive squares of one colour in a row are one rect
    if (!rowOk(i)) continue;
    for (let j = 0; j < n;) {
      const c = colourOf(i, j);
      let e = j + 1;
      while (e < n && colourOf(i, e) === c) e++;
      if (c !== WHITE) items.push({ t: "rect", x: f.x0 + j * colW, y: i * rowH, w: (e - j) * colW, h: rowH, fill: c });
      j = e;
    }
  }
  // The line through each caught square, south-west corner to north-east, over the squares and under the coast (c220).
  for (let i = 0; i < n; i++) {
    if (!rowOk(i)) continue;
    for (let j = 0; j < n; j++) {
      if (caught(i, j)) items.push({ t: "line", x1: f.x0 + j * colW, y1: (i + 1) * rowH, x2: f.x0 + (j + 1) * colW, y2: i * rowH, stroke: JUMP_INK, sw: 1 });
    }
  }
  const lineItems = (list, stroke, sw, dash) => {
    for (const ln of list) {
      for (const run of clipLine(ln.map(([lo, la]) => [X(lo), Y(la)]))) {
        items.push({ t: "poly", pts: run.map(([x, y]) => [r2(x), r2(y)]), stroke, sw, ...(dash ? { dash } : {}) });
      }
    }
  };
  lineItems(lines.coast, "#3C4650", 0.8);
  lineItems(lines.border, MUTED, 0.6, [3, 2]);
  items.push({ t: "rect", x: f.x0, y: first * rowH, w: f.wbox, h: (last - first + 1) * rowH, stroke: "#666666", sw: 1 });
  const ring = (r, dash) => items.push({ t: "rect", x: f.x0 + (half - r) * colW, y: (half - r) * rowH, w: (2 * r + 1) * colW, h: (2 * r + 1) * rowH, stroke: "#111111", sw: 1, dash });
  if (grid === "flood") { ring(win.rings.near, [3, 2]); if (sea) ring(win.rings.far, [1, 2]); }   // 1 square of 1 km, or 11 of 90 m
  const lonA = lon + 360 * Math.round((f.lonC - lon) / 360);                          // the asset's longitude, within 180 degrees of the window's middle
  items.push({ t: "rect", x: f.x0 + half * colW, y: half * rowH, w: colW, h: rowH, stroke: "#111111", sw: 2 });
  items.push({ t: "circle", cx: X(lonA), cy: Y(lat), r: 3, fill: WHITE, stroke: "#111111", sw: 1.2 });
  if (f.bar) {
    items.push({ t: "line", x1: 10, y1: 468, x2: 10 + f.bar.len, y2: 468, stroke: INK, sw: 2 });
    items.push({ t: "text", x: 10, y: 462, text: `${f.bar.km} km`, size: 8, fill: INK });
  }

  // words
  const label = String(name ?? "").trim().slice(0, 60) || "Asset";
  const title = `${hz.label}, ${h.label}`;
  const subtitle = `${label} (${Number(lat).toFixed(4)}, ${Number(lon).toFixed(4)}): ${grid === "clim" ? CLIM_SUBTITLE : fine ? FINE_SUBTITLE : FLOOD_SUBTITLE}`;
  const band = (b) => ({ label: `${BANDS[b].label}: ${hz.bands[b - 1]}`, colour: BANDS[b].colour, shape: "rect" });
  const solid = { label: grid === "clim" ? "Solid outline: the asset's square; the score reads this square only" : "Solid outline: the asset's square", colour: "#111111", shape: "outline" };
  let legend;
  if (grid === "clim") legend = [1, 2, 3, 4, 5].map(band).concat([{ label: "White: no score (sea or no data)", colour: WHITE, shape: "rect" }, solid]);
  else {
    const wet = (sea ? [4, 5] : [3, 4, 5]).map(band);
    const dry = fine
      ? [{ label: "White: dry, or open sea (the 90 m map does not tell them apart)", colour: WHITE, shape: "rect" }, { label: "Grey-blue: permanent water, or outside the 90 m map", colour: GREY_BLUE, shape: "rect" },
        { label: "depths JRC marks as possibly spurious: not used", colour: SPURIOUS_GREY, shape: "rect" },
        ...(floodJumps(win) ? [{ label: JUMP_LEGEND, colour: SPURIOUS_GREY, shape: "rect", slash: JUMP_INK }] : [])]
      : [{ label: "White: dry in this map", colour: WHITE, shape: "rect" }, { label: "Grey-blue: sea, or no flood data", colour: GREY_BLUE, shape: "rect" }];
    const rings = sea
      ? [{ label: "Dashed: the squares within about 1 km (band 3)", colour: "#111111", shape: "outline", dash: [3, 2] }, { label: "Dotted: the squares within about 10 km (band 2)", colour: "#111111", shape: "outline", dash: [1, 2] }]
      : [{ label: "Dashed: the squares the score looks at (within about 1 km)", colour: "#111111", shape: "outline", dash: [3, 2] }];
    legend = [...wet, ...dry, solid, ...rings];
  }
  const caption = grid === "clim"
    ? `Squares: AFC's ${hz.label.toLowerCase()} score for each 0.25 degree square (about 28 km), worked out as for the asset. Data: ${win.source}. ${(win.licences || []).map(licenceText).join(", ")}. Changed by AFC: ${win.changed}.`
    : fine ? "Each square is about 90 m. " + (floodJumps(win)
        ? "The score uses the depth at the asset's square, and looks for flooding in the squares within about 1 km: squares with a line through them count there, plain grey ones do not. "
        : "The score uses the asset's square and the unmarked squares within about 1 km. ") +
      "Future views apply the change at the asset's own 1 km square to every square. Very high depths can come from the flood model itself (JRC). " +
      `Depths today: Baugh et al. (2024), JRC, Copernicus Emergency Management Service, CC BY 4.0 (${CC_BY}), modified. Change: WRI Aqueduct Floods v2, CC BY 4.0. ` +
      "Changed by AFC: 1-in-100-year depths in tenths of a metre."
    : (sea ?"Each square is about 1 km. Bands 4 and 5 are squares in the 1-in-100-year coastal flood area once sea level rise is added; the score also looks at the squares within about 1 km (band 3) and about 10 km (band 2). "
      : coast ? "Each square is about 1 km. The score uses a depth read from the asset's square and those touching it, and the squares within about 1 km. "
      : "Each square is about 1 km. The score uses the square the asset is in and the squares within about 1 km. ") +
      (coast ? "The asset's square is drawn at the depth the score read. " : "") +
      `Flood depths: WRI Aqueduct Floods v2, CC BY 4.0 (${CC_BY}). Changed by AFC: 1-in-100-year depths on a 30 arc-second grid, in tenths of a metre; future river maps are the median of five climate models; coastal maps are the 50th percentile, with land subsidence in the future maps.`;
  const water = fine ? waterWords(win) : "";                                          // a 90 m asset on the river (rule 4)
  let ownLine;
  if (grid === "clim") {
    const tip = cellTip(win, half * n + half, view, { bands: BAND_NAMES, view: h.label });
    ownLine = tip ? `This asset's square: ${tip}` : "This asset's square has no score in this view";
  } else if (own === 0) ownLine = coast ? "No flood depth is read at this asset in this view" : `This asset's square is dry in this view${water}`;
  else if (own === 255) ownLine = "This asset's square is sea or has no data in this view";
  else {
    const what = hazard === "river_flood" ? "river" : "coastal";
    let tip = floodTip(own, what, h.label, fine ? river90Label(win, view, h.year) : floodMapLabel(win.views[view].layer, what, h.year));
    if (sea) { const b = own >= win.slr_bands_dm[1] ? 5 : 4; tip = `${BANDS[b].label} (${hz.bands[b - 1]}): ${tip}`; }
    ownLine = `${coast ? "Depth read at this asset" : "This asset's square"}: ${tip}${water}`;
  }
  const viewNotes = (grid === "clim" ? win.notes[view] : win.views[view].notes) || [];
  const note = [caption, ownLine];
  // The score and the squares from different maps: a failed read, or a result scored before the server had the tiles.
  if (hazard === "river_flood" && riverMap === RIVER_JRC && !fine) note.push("This asset's river flood score reads the 90 m JRC map; these squares are Aqueduct's 1 km map, so its square can show a different band.");
  if (fine && riverMap !== RIVER_JRC) note.push("This asset's river flood score reads Aqueduct's 1 km map; these squares are the 90 m JRC map, so its square can show a different band.");
  if (win.river_note) note.push(`${win.river_note}.`);                                 // why the 1 km squares, where there are 90 m tiles
  if (viewNotes.length) note.push(`${viewNotes.join("; ")}.`);
  note.push(lines.drawn
    ? "Coast and borders: Natural Earth 1:10m (public domain), generalised, so the coast may not match the squares; borders as Natural Earth draws them; minor islands and lakes are not drawn."
    : "Coast and borders not drawn.");
  note.push(f.wide
    ? "Drawn wider than true east to west near the pole. North up. Indicative screening only."
    : "North up; squares drawn at true shape at the window's middle latitude. Indicative screening only.");
  return {
    w: BOX, h: BOX, title, subtitle, legend, items, note,
    meta: { hazard, view, grid, n, res: win.res, r0: win.r0, c0: win.c0, north: win.north, west: win.west, own, basemap: lines.drawn ? "ne10m" : null, river_map: hazard === "river_flood" ? riverMap : null },
  };
}

// The three steps in one: the window, the coast and borders for its box, and the draw list. Checks the hazard and view before it reads anything.
export async function hazardMap(reader, { lat, lon, hazard, view, name, riverMap, manifest }) {
  checkView(hazard, view);
  const win = await mapWindow(reader, { lat, lon, hazard, views: [view] });
  const lines = await basemapFor(reader, mapFrame(win), manifest);
  return hazardMapDraw(win, lines, { lat, lon, hazard, view, name, riverMap });
}

// ---------------------------------------------------------------- the PNG (rules 6 to 8)
// Text is wrapped at `max` characters of the printed string: a line holds at most max characters and breaks at the last space among
// the first max + 1; a longer word is cut.
function wrap(text, max) {
  const out = [];
  let rest = printable(text);
  while (rest.length > max) {
    const at = rest.lastIndexOf(" ", max);
    if (at <= 0) { out.push(rest.slice(0, max)); rest = rest.slice(max); } else { out.push(rest.slice(0, at)); rest = rest.slice(at + 1).replace(/^ +/, ""); }
  }
  out.push(rest);
  return out;
}

// Where everything goes in the PNG (pixels, `s` pixels to a point). Width 480 s. From the top: 8 s, the title (bold) and the subtitle
// at 9 s a line, 4 s, the box (480 s square), 6 s, the legend (a swatch, and the label 10 s in), 4 s, the note, 8 s.
// `lines` are the wrapped printed strings (the legend's with the index of their entry and whether they are its first line);
// `tops` the pixel row where each block starts.
export function pngLayout(draw, scale = 2) {
  const s = scale, text = Math.floor((BOX * s - 16 * s) / (6 * s)), labels = Math.floor((BOX * s - 16 * s - 10 * s) / (6 * s));
  const title = wrap(draw.title, text), subtitle = wrap(draw.subtitle, text);
  const legend = draw.legend.flatMap((e, entry) => wrap(e.label, labels).map((t, k) => ({ text: t, entry, first: k === 0 })));
  const note = draw.note.flatMap((t) => wrap(t, text));
  const tops = { title: 8 * s };
  tops.subtitle = tops.title + 9 * s * title.length;
  const boxTop = tops.subtitle + 9 * s * subtitle.length + 4 * s;
  tops.legend = boxTop + BOX * s + 6 * s;
  tops.note = tops.legend + 9 * s * legend.length + 4 * s;
  const height = tops.note + 9 * s * note.length + 8 * s;
  return { width: BOX * s, height, boxTop, tops, lines: { title, subtitle, legend, note } };
}

// A legend swatch as primitives, its top left at (x, y) points: a 7 x 7 square filled with the colour and a one-pixel muted border,
// with a line from corner to corner in `slash` when the entry has one (a caught square), or (shape "outline") an unfilled 7 x 7
// square stroked in the colour, width 1, dashed by `dash` when the entry has one.
export function legendSwatch(entry, x, y, scale = 2) {
  if (entry.shape === "outline") return [{ t: "rect", x, y, w: 7, h: 7, stroke: entry.colour, sw: 1, ...(entry.dash ? { dash: entry.dash } : {}) }];
  const e = 0.5 / scale;
  return [{ t: "rect", x, y, w: 7, h: 7, fill: entry.colour }, { t: "rect", x: x + e, y: y + e, w: 7 - 2 * e, h: 7 - 2 * e, stroke: MUTED, sw: 2 * e },
    ...(entry.slash ? [{ t: "line", x1: x, y1: y + 7, x2: x + 7, y2: y, stroke: entry.slash, sw: 1 }] : [])];
}

// The map as a PNG: the title and subtitle, the box, the legend and the note, on a white page (title in ink, the rest muted).
export async function mapPng(draw, { scale = 2 } = {}) {
  const s = scale, L = pngLayout(draw, s), page = [];
  const line = (top, t, x, fill, bold) => page.push({ t: "text", x, y: top / s + 8, text: t, fill, ...(bold ? { bold: true } : {}) });
  L.lines.title.forEach((t, k) => line(L.tops.title + 9 * s * k, t, 8, INK, true));
  L.lines.subtitle.forEach((t, k) => line(L.tops.subtitle + 9 * s * k, t, 8, MUTED));
  L.lines.legend.forEach((l, k) => {
    const top = L.tops.legend + 9 * s * k;
    if (l.first) page.push(...legendSwatch(draw.legend[l.entry], 8, top / s + 1, s));
    line(top, l.text, 18, MUTED);
  });
  L.lines.note.forEach((t, k) => line(L.tops.note + 9 * s * k, t, 8, MUTED));
  const canvas = newCanvas(L.width, L.height);
  rasterise(page, { scale: s }, canvas);
  rasterise(draw.items, { scale: s, origin: [0, L.boxTop] }, canvas);
  return png(L.width, L.height, canvas.colours, canvas.pixels);
}

// The file name of a map in the ZIP: "<hazard>__<view>.png".
export const mapFileName = (hazard, view) => `${hazard}__${view}.png`;
