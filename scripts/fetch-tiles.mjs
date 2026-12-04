// Downloads hazard tiles into public/grids from a hosted copy, so the tests and a local preview run without the
// full 520 MB download or a rebuild from the source datasets.
//   node scripts/fetch-tiles.mjs --test                  the tiles the tests and samples need (about 25 MB)
//   node scripts/fetch-tiles.mjs --points 51.5,-0.12 ...  the tiles for some points of your own
// CLIMATE_RISK_TILES_URL picks the host (default: the hosted Air & Flood Consultants endpoint).
// For every tile, download the release asset instead (see README, "Hazard data").
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { testPoints, tilesFor } from "./tile-set.mjs";

const HOST = String(process.env.CLIMATE_RISK_TILES_URL || "https://afc-climate-risk.airandfloodconsultants.workers.dev").replace(/\/+$/, "");
const args = process.argv.slice(2);
let points = [];
if (args.includes("--test")) points = testPoints();
const i = args.indexOf("--points");
if (i >= 0) for (const p of args.slice(i + 1)) { const [a, b] = p.split(",").map(Number); if (Number.isFinite(a) && Number.isFinite(b)) points.push([a, b]); }
if (!points.length) { console.error("Usage: node scripts/fetch-tiles.mjs --test | --points lat,lon [lat,lon ...]"); process.exit(2); }

const want = tilesFor(points);
let got = 0, had = 0, none = 0;
for (const w of want) {
  const dest = new URL(`../public/grids/${w}.bin`, import.meta.url);
  if (existsSync(dest)) { had++; continue; }
  const r = await fetch(`${HOST}/grids/${w}.bin`, { headers: { "User-Agent": "climate-risk-mcp fetch-tiles" } });
  if (r.status === 404 || /text\/html/.test(r.headers.get("content-type") || "")) { none++; continue; }   // open sea or no flooding mapped
  if (!r.ok) throw new Error(`${w}: HTTP ${r.status}`);
  mkdirSync(new URL(".", dest), { recursive: true });
  writeFileSync(dest, new Uint8Array(await r.arrayBuffer()));
  got++;
}
for (const d of ["clim", "flood/r", "flood/c"]) mkdirSync(new URL(`../public/grids/${d}/`, import.meta.url), { recursive: true });
console.log(`${points.length} points, ${want.length} tiles: ${got} downloaded, ${had} already here, ${none} don't exist (sea or no flooding mapped) from ${HOST}`);
