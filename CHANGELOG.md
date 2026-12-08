# Changelog

## Unreleased

### Changed: hospitals use the Hazus hospital flood restoration times (COM6)

Flood downtime for hospitals about doubles at shallow depth. Flood damage, every score, and every other asset type are
unchanged. The class `key`, `label` and `hazus` tag in the result JSON change for healthcare assets (see "For API users").

- Hospitals carried the Hazus tag COM6 but the office restoration months (9, 13.5, 20 and 18). Hazus Flood Technical
  Manual 2.1, Table 14.12 gives COM6 longer times: 18 months of physical restoration for 0 to 4 ft and 24 months for 4 to
  8 ft, with 1 month to dry out. The office row (COM4) is the one Hazus also gives to clinics and medical offices (COM7).
- New class `hospital` (COM6). Flood months are 19 for 0 to 1.2 m, 25 for 1.2 to 2.4 m and for 2.4 to 3.7 m, and 24 for
  total loss, all under the existing 24-month cap. These follow the rule used for every class, physical restoration plus
  1 month to dry out. Hazus prints no COM6 row above 8 ft, so 2.4 to 3.7 m repeats the 4 to 8 ft figure. Total loss is 24
  months, the Hazus section 14.2.9 rebuild time inside the 100-year floodplain, so a hospital's downtime never falls as the
  flood deepens. Recapture (60%), wind multipliers, heat settings and the JRC commercial damage curve are as before.
- The `healthcare` class keeps its months, recapture, wind and heat settings. It is now tagged COM7 and labelled "Clinic
  and medical office". It no longer matches "hospital".
- **For API users.** The result JSON gives each asset's `class` as `{ key, label, hazus, recapture }`. For an asset whose
  type contains "hospital", `key` changes from `healthcare` to `hospital` and `label` from "Healthcare" to "Hospital"
  (`hazus` stays COM6). For every other healthcare asset, `key` stays `healthcare`, `label` becomes "Clinic and medical
  office" and `hazus` becomes COM7. Anything keyed on `healthcare` keeps working for clinics, not for hospitals. The
  `classes` list in the result has one more entry (ten, not nine).
- Effect: for an asset typed as a hospital, river and coastal flood `downtime_days` rise by up to 111% (x 2.11 at shallow
  depth, x 1.33 at total loss), and the flood part of `ops_loss_pct`, the disruption figure, the annual loss and the value
  at risk rise with them. Expected annual damage does not change. Assets typed "Clinic", "Medical" or "Health..." keep
  their numbers. A type such as "Healthcare" with no "hospital" in it stays a clinic, so say "hospital" for a hospital.
- Text only: the README `type` line now lists "hospital, clinic" and says to give the kind of asset, not its name (free
  text is matched in a fixed order, so "Southport hospital" can match industrial, from "port"). The work intensity sentence
  in `src/screen.js` and `docs/METHODOLOGY.md` says "hospitals, clinics". `docs/METHODOLOGY.md` section 7 has a dated note
  with the sources. The Excel Method sheet gets a "Hospital, COM6, Commercial, 60%" row and the clinic row is relabelled.
- Tests: 10 checks added in `test/unit.mjs` (class lookup, COM6 and COM7 tags, ten classes, the hospital and clinic
  downtime days, the worked example at 256.12 and 126.6084 days a year, the total-loss step in Central and South America,
  downtime never falling with depth, and the Method sheet rows). No existing check or pinned value changed. The benchmark
  has no hospital and no downtime metric, so its unchanged scorecard says nothing for or against this change.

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
