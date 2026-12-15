// Local testing only. `wrangler dev` watching thousands of grid tiles can exhaust macOS's open-file limit
// (it happened with the AQ plugins' 27.8k LAEI tiles), so `npm run dev:slim` serves .dev-public instead:
// the vendor files, template, and only the grid tiles the tests and samples need (plus neighbours).
import { mkdirSync, copyFileSync, cpSync, existsSync, rmSync, readdirSync } from "node:fs";
import { testPoints, tilesFor } from "./tile-set.mjs";
const at = (p) => new URL(p, import.meta.url);
const out = at("../.dev-public/");
rmSync(out, { recursive: true, force: true });
for (const d of ["vendor", "grids/clim", "grids/flood/r", "grids/flood/c"]) mkdirSync(new URL(d + "/", out), { recursive: true });
for (const f of readdirSync(at("../public/"))) if (/\.(csv|txt)$|^_headers$/.test(f)) copyFileSync(new URL(f, at("../public/")), new URL(f, out));
for (const f of readdirSync(at("../public/vendor/"))) copyFileSync(new URL(f, at("../public/vendor/")), new URL("vendor/" + f, out));
const pts = testPoints();
const want = tilesFor(pts);
// the chat preview page and the sample files, for the local preview only
mkdirSync(new URL("dev/", out), { recursive: true });
if (existsSync(at("../preview/chat-preview.html"))) copyFileSync(at("../preview/chat-preview.html"), new URL("dev/chat-preview.html", out));
for (const f of readdirSync(at("../samples/"))) copyFileSync(new URL(f, at("../samples/")), new URL("dev/" + f, out));
if (existsSync(at("../public/basemap/ne10m/"))) cpSync(at("../public/basemap/ne10m/"), new URL("basemap/ne10m/", out), { recursive: true });   // the static maps' coast and borders, once built
let n = 0;
for (const w of want) {
  const src = at(`../public/grids/${w}.bin`);
  if (existsSync(src)) { copyFileSync(src, new URL(`grids/${w}.bin`, out)); n++; }
}
console.log(`.dev-public ready: ${n} grid tiles for ${pts.length} points`);
