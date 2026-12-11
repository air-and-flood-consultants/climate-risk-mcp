# Changelog

## Unreleased

### Changed: river flooding reads the JRC/CEMS 90 m maps where the Worker has them

River flood scores, damage and downtime read the JRC/CEMS global river flood hazard maps v2.1.2 (3 arc seconds, about
90 m) at the asset, in place of WRI Aqueduct's 1 km maps, for all seven JRC return periods (10 to 500 years). Coastal
flooding, sea level rise, FLOPROS protection, the depth-damage curves, downtime and every other hazard are unchanged.
The card's flood squares stay Aqueduct 1 km, so a 90 m score can disagree with the square it sits in.

- **Many assets will move by more than 25%, up or down.** At one asset the river damage can fall to zero or rise from
  zero. The pinned values of the sample portfolio and the benchmark do not move, because they run without the 90 m tiles.
- **Data and licence.** The maps are CC BY 4.0 by the dataset's `copyright.txt` (last modified 5 March 2026); its README
  still says ODbL v1.0. `ATTRIBUTION` gains "River flood depths today, where the 90 m map is used: Baugh et al. (2024),
  JRC, Copernicus Emergency Management Service, CC BY 4.0, modified." `DATA-LICENCES.md` has a new row.
- **Where the tiles live.** A private R2 bucket, read through the optional Worker binding `FLOOD_JRC` (tiles of 240 x 240
  cells, 8 layers, under `flood-jrc/v2.1.2/`). They are not static assets, so the Worker's asset count does not change.
  Without the binding, which includes every self-hosted and stdio server, the river maps are Aqueduct's and the result
  says so. `CLIMATE_RISK_JRC_DIR` points the stdio server at a folder of tiles.
- **Today** is the JRC depth at the asset's cell, with no depth at or below the 1.5-year (bankfull) flow, read in
  ln(return period) between the maps and held at the 500-year depth beyond it. The 1000-year depth is the 500-year one.
- **Futures** keep Aqueduct's own change by a return-period shift: the 90 m map is read at the return period at which
  Aqueduct's 1980 curve reaches the view's depth. This is AFC's own rule, not a published method, and the JRC years are
  not stated (the GloFAS reanalysis starts in 1979), so part of the change to 2030 may be counted twice.
- **When Aqueduct is kept** for an asset, with a reason in `region.river_map_reason` and a note on its river flood
  score: `no_tiles` (no binding, no note), `outside` (no source tile), `water` or `no_data` (the cell is permanent water
  or not modelled and no neighbour is clear), `spurious` (JRC's spurious-depth area), `not_mapped` (JRC shows no water of
  any kind and no flood within about 1 km where Aqueduct is wet at 100 years) and `unavailable` (the tile read failed).
- **Within about 1 km** (score band 2) now looks at the 23 x 23 window of 90 m cells round the asset, skipping flagged cells.
- New in the result: `region.river_map` ("JRC 90 m" or "Aqueduct 1 km") and, for Aqueduct, `region.river_map_reason`. No
  new number. The hazard text, the scenarios text, the limits and the attribution change, and
  `docs/METHODOLOGY.md` sections 2, 3, 4, 6, 7 and 8 and the README follow (section 8 is regenerated).
- New builder `scripts/grids/build_flood_jrc.py`, which reads the grid from the GeoTIFF tags. A session runs it: the
  committed `src/grids-flood-jrc.generated.js` is the manifest from the session's read of all 271 RP100 tags.
- `src/grids.js`: `Reader.jrcTile`, `Reader.jrcCell`, `Reader.jrcCells` and `Reader.jrcAvailable`; tiles are classed by
  the text before the first "/" and at most 24 `flood-jrc` tiles are kept a request. `src/impacts.js`: `jrcDepthAt`,
  `shiftedRp` and `jrcRiverDepths`. `src/screen.js`: `jrcPick` (the asset's cell, rule 4).
- Tests: the unit suite now runs 592 checks. New: the depth curve, the return-period shift (the worked example, a drier and
  a wetter view, crossing, flat and dipping curves, 1,000 random curves), the expected annual damage of the worked example,
  the reader on an in-memory binding (Dhaka's cell, no wrap east of the mosaic, a missing tile reads dry, a window across two
  tiles, the tile cache), rule 4 for each reason, a window whose masks hold 1 (set) and 255 (not set), and screening with and
  without the binding (Rotterdam and Dhaka). No existing check or pinned value changed.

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
