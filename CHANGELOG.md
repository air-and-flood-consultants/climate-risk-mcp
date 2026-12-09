# Changelog

## Unreleased

### Added: a flood layer in the result card (v3 maps 1)

No score, impact, value at risk, export, text or tool definition changes, no library is added and the card loads from no
new domain. The data reach the card through one new read-only Worker route.

- The card's map has a flood bar under it. Choose River or Coastal and the map zooms to the selected asset and draws the
  41 x 41 flood squares round it (1 km each, about 38 km north to south), coloured by the depth bands the flood score uses
  (Medium up to 0.5 m, High 0.5 to 1.5 m, Very high 1.5 m or deeper). The asset's own square has a solid outline and the
  3 x 3 squares the score looks at a dashed one. A year slider (Today, 2030, 2050, 2100) and the scenario buttons move the
  card's own horizon, so the map, the table and the detail panel show the same view once the slider is released. The
  caption names WRI Aqueduct Floods v2, links CC BY 4.0 and says what AFC changed. The default is Off, so the first view
  is the portfolio map as before. With a layer on, the PDF's map image still shows the whole portfolio without the squares.
- New route `POST /api/flood-window` with `{ lat, lon }`: the 1-in-100-year depth bytes of the 41 x 41 window for all 7 flood
  layers, river and coastal (about 33 kB of JSON, 31,384 characters of it base64), the window's position (`north`, `west`, `res`, `r0`, `c0`), the band
  thresholds in decimetres and, for each of the 19 views, the flood layer it reads and its notes. It uses the same tiles as
  scoring, is public with CORS `*` like `/api/screen`, and stores and logs nothing.
- `FLOOD_DEPTH_BANDS_M` (`src/hazards.js`) holds the score's two depths, 0.5 m and 1.5 m, and the score and the route both
  use it. The values did not change. `floodWindowGeometry` and `Reader.floodWindow` (`src/grids.js`) place and cut the window.
  `floodSquare`, `floodSquares`, `floodFill` and `floodTip` (`src/charts.js`) are the drawing rules, imported by the tests
  and inlined into the card.
- `scripts/tile-set.mjs` fetches flood tiles within 20 cells of each test point (it was 12), so `tiles:test` and `dev:slim`
  hold every tile a window touches. `test/points.json` gains a point at longitude 179.99, which crosses the antimeridian.
- `docs/METHODOLOGY.md` section 2 and the README's "HTTP API" section mention the flood squares and the route.
- Tests: the window geometry and bytes for P02 Rotterdam, 456 agreement checks between the squares and the scores (12
  assets, 19 views, river and coastal), the views, the edges (poles, antimeridian, no tile), the route (405, 400, size,
  headers, no writes), 256 checks each of the fill colours and the popup text, placement of all 1,681 squares, the tile set,
  and that the card's scripts parse. No existing check or pinned value changed.

### Changed: what the limits say about floods and wind (wording only)

No score, band, damage, downtime, value at risk or present value changes. Only the texts that describe the method.

- The third Limits item said the river maps leave out flood defences and that the coastal maps "assume no defences beyond
  those implicit in the global model". The code applies FLOPROS protection to both. The item now says the flood maps show
  depths without local defences and the flood scores use those depths. FLOPROS lowers only the flood damage, downtime,
  days affected and value at risk. It also says where each standard comes from, including that a coast with no recorded
  standard can take one from a recorded area within 0.75 degree (about 80 km), else none.
- Two Limits items are new. Coastal flood maps leave out waves, and today's coastal map has no land subsidence while the
  2030, 2050 and 2080 maps add modelled subsidence. Wind covers tropical cyclones only, so extratropical windstorms such
  as the European winter storms are not modelled.
- The impacts text and the coastal flooding impact text now say a coastal standard can come from the area or from within
  0.75 degree. The impacts text also loses a stray `" +` that showed between "fire." and "Disruption:".
- The text client's "Method and limits" says protection does not change the flood scores, and adds the coastal and wind
  points.
- `README.md` "Limits" says the same in shorter form: the flood scores use the mapped depths, FLOPROS lowers only damage,
  downtime and days affected, waves and today's subsidence are left out of the coastal map, and wind is tropical
  cyclones only.
- `docs/METHODOLOGY.md` sections 3, 7 and 8 follow. Section 8 is regenerated from the code.
- Tests: 11 checks added in `test/unit.mjs` for the wording. No existing check or pinned value changed.

### Added: a coastal flood trace in the unit tests (c010)

Tests only. `test/unit.mjs` prints the coastal flood chain (depths, FLOPROS standard, damage with and without it, scores,
nearby depths, local sea level) at six sample sites and checks what the code guarantees. No score, impact, value at risk,
export, text or tool definition changes.
