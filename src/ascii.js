// The characters the printed text of the PDF and of the static maps swaps for plain ones (the PDF's built-in fonts and the
// maps' 5 x 7 pixel font have no glyph for them): the 13 entries report.js held until c003, unchanged and in the same order.
// Their own file, so that moving them does not touch charts.js or app.html, the two inputs of the card's build. No imports.
// The last three keys are spaces that look alike (no-break, thin and narrow no-break), so they are written as code points.
export const SWAP = {
  "≥": ">=", "≤": "<=", "−": "-", "→": "->", "–": "-", "—": "-", "’": "'", "‘": "'", "“": '"', "”": '"',
  [String.fromCharCode(0xA0)]: " ", [String.fromCharCode(0x2009)]: " ", [String.fromCharCode(0x202F)]: " ",
};
