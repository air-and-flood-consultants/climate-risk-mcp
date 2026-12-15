// Static hazard maps for the PDF and the ZIP (c003): one hazard in one view round one asset, drawn by the Worker itself from the
// same squares the card draws, with no third-party map service. One draw list (`MapDraw`) comes out two ways: the charts.js
// primitives, which the PDF draws as vectors (report.js drawChart), and a paletted PNG from the encoder in this file.
// Plain ES module, no library. Spec: Climate/specs/c003 (Formula, rules 1 to 8).
import { SWAP } from "./ascii.js";

export { SWAP };

// A view the hazard has no map for (the chronic climate hazards and sea level at Today: changes are measured from 1995-2014).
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

// The text the font can print (rule 5). For each character in order: SWAP's replacement if it has one; else the character
// when it is printable ASCII (32 to 126); else its decomposition (NFD) with the combining marks U+0300 to U+036F dropped, when
// what is left is printable ASCII; else "?". So the curly apostrophe becomes ' and "Zürich" becomes "Zurich".
export function printable(text) {
  let out = "";
  for (const c of String(text ?? "")) {
    if (SWAP[c]) { out += SWAP[c]; continue; }
    const k = c.codePointAt(0);
    if (k >= 32 && k <= 126) { out += c; continue; }
    const d = c.normalize("NFD").replace(/[̀-ͯ]/g, "");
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

// Draws charts.js primitives (rect, line, circle, poly, text; `dash` on line, rect and poly) into a canvas, `scale` pixels to a
// point, `origin` = [ox, oy] pixels added to every pixel. Each pixel takes one colour, with no anti-aliasing, and later items
// cover earlier ones. Without a canvas it makes a white one of width x height.
export function rasterise(items, { width, height, scale = 2, origin = [0, 0] }, canvas) {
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
    const fill = it.fill && it.fill !== "none" ? colourIndex(cv, it.fill) : -1;
    const line = it.stroke ? colourIndex(cv, it.stroke) : -1;
    const hw = Math.max((it.sw || 1) / 2, 0.5 / s);
    if (it.t === "rect") {
      if (!(it.w > 0 && it.h > 0)) continue;
      if (fill >= 0) paint(Math.ceil(colX(it.x)), Math.ceil(colX(it.x + it.w)) - 1, Math.ceil(rowY(it.y)), Math.ceil(rowY(it.y + it.h)) - 1, fill, () => true);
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
    } else if (it.t === "text") {
      const str = printable(it.text), idx = colourIndex(cv, it.fill || INK), size = 6 * s * str.length;
      const x0 = Math.round(it.x * s + ox) - (it.anchor === "middle" ? Math.round(size / 2) : it.anchor === "end" ? size : 0), top = Math.round(it.y * s + oy) - 7 * s;
      for (const shift of it.bold ? [0, 1] : [0]) {                         // bold: drawn again one pixel to the right
        for (let n = 0; n < str.length; n++) {
          const glyph = FONT_5X7[str.charCodeAt(n) - 32];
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
