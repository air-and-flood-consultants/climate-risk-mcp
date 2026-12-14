// Which grid tiles a set of points needs: the 0.25 degree climate tiles within 8 cells of it (the scores read one cell, the
// card's climate layers a 17 x 17 window), and the 1 km river and coastal flood tiles within 20 cells of it (the scores look
// 12 cells round, the card's flood layer 20). Shared by
// slim-assets.mjs (a small asset folder for wrangler dev) and fetch-tiles.mjs (download just these tiles for the tests).
import { readFileSync, existsSync } from "node:fs";
const at = (p) => new URL(p, import.meta.url);

// The sample portfolio, plus any [lat, lon] pairs in test/points.json.
export function testPoints() {
  const pts = [];
  if (existsSync(at("../samples/sample-portfolio.csv"))) {
    for (const line of readFileSync(at("../samples/sample-portfolio.csv"), "utf8").split(/\r?\n/).slice(1)) {
      const m = line.match(/,(-?\d+\.\d+),(-?\d+\.\d+)/);
      if (m) pts.push([+m[1], +m[2]]);
    }
  }
  if (existsSync(at("../test/points.json"))) pts.push(...JSON.parse(readFileSync(at("../test/points.json"), "utf8")));
  return pts;
}

// Tile paths under grids/, without the .bin extension: "clim/3-12", "flood/r/40-190".
export function tilesFor(points) {
  const want = new Set();
  for (const [lat, lon] of points) {
    const cr = Math.round((90 - lat) / 0.25), cc = ((Math.round((lon + 180) / 0.25) % 1440) + 1440) % 1440;
    for (const dr of [-8, 0, 8]) for (const dc of [-8, 0, 8]) {              // the card's 17 x 17 climate window spans at most two tiles each way
      const r = Math.max(0, Math.min(720, cr + dr)), c = (((cc + dc) % 1440) + 1440) % 1440;
      want.add(`clim/${Math.floor(r / 40)}-${Math.floor(c / 40)}`);
    }
    for (const dr of [-20, 0, 20]) for (const dc of [-20, 0, 20]) {
      const fr = Math.floor((90 - lat) * 120) + dr, fc = ((Math.floor((lon + 180) * 120) + dc) % 43200 + 43200) % 43200;
      if (fr < 0 || fr >= 21600) continue;                                  // a window past a pole has no tile there (21,600 rows)
      for (const fam of ["r", "c"]) want.add(`flood/${fam}/${Math.floor(fr / 240)}-${Math.floor(fc / 240)}`);
    }
  }
  return [...want];
}
