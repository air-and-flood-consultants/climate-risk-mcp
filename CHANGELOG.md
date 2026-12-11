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

### Changed: flood downtime uses the full Hazus restoration time (science, c006)

Flood downtime days rise for every asset type that floods. Flood damage (expected annual damage), scores and bands do not
change. Flood operations lost, disruption, annual loss and the value at risk rise with the downtime, most where Hazus
recapture is low (residential, hotels, healthcare). Cyclone wind, wildfire and heat downtime do not change.

- Version 2.0 gave the three partial-damage flood depth bands (0 to 1.2 m, 1.2 to 2.4 m, 2.4 to 3.7 m) the middle of the
  Hazus physical restoration range plus 1 month to dry out, but gave total loss the full Hazus time (for the classes with
  a total-loss line in Table 14.12). Hazus defines the restoration time that drives loss of income as the full time
  (Flood Technical Manual 2.1, section 14.2.9 and equation 14-7). The three bands now use the full time too: the middle
  of the physical range plus every add-on Table 14.12 prints for the class (dry-out and clean-up 1 month, inspections and
  permits 2, contractor availability 3, and the hazardous materials delay where printed).
- New `months` in `src/impacts.js` (bands 0 to 1.2 m, 1.2 to 2.4 m, 2.4 to 3.7 m, total loss; old value in brackets):
  hotel and residential 12.5, 16, 18, 18 (7.5, 11, 13, 18); office and healthcare 14, 18.5, 25, 18 (9, 13.5, 20, 18);
  retail and warehouse 16, 22, 31, 18 (11, 17, 26, 18); data centre 18, 24, 33, 20 (11, 17, 26, 20); industrial 6 for
  every slot (3); agricultural 6.5 for every slot (2.5). The assumed-office default follows the office row. Total loss
  stays at 18 months (20 for data centres) for the classes with depth bands. Industrial and agricultural assets have one
  Hazus row for any depth, so their total loss moves with it: from 3 to 6 months and from 2.5 to 6.5. Whether they should
  take Hazus's general 18-month rebuild instead is not decided here.
- `floodDowntimeDays` (`src/impacts.js`): a total loss (damage ratio of 0.5 or more, or a depth of 3.7 m or more) now takes
  the longer of the total-loss time and the repair time at the same depth, so downtime no longer falls as water deepens.
  Before, an office at 2.4 to 3.7 m took 20 months and one at 3.7 m or more took 18. This is an AFC assumption, not
  Hazus's: Hazus prints an 18-month rebuild. The ramp below 0.6 m, the 24-month cap and 30.4 days a month are unchanged.
- Size of the change, per flood event, after the 24-month cap: up to x 1.67 for homes, hotels, offices, shops, warehouses
  and data centres (most in shallow floods; unchanged where the cap already applied or the rebuild was already the
  longest), x 2 for industrial and x 2.6 for agricultural. The expected annual figure moves by at most the same ratio.
  Example: an office on the Asia commercial curve with flood depths of 0.3, 0.6, 0.9, 1.2, 1.8 and 2.6 m at return
  periods of 2, 5, 10, 25, 100 and 1000 years goes from 126.6084 to 191.3756 flood downtime days a year (+51.2%).
- The `impacts` method text in `src/screen.js` and `docs/METHODOLOGY.md` section 8 (regenerated) now say "full
  restoration times for floods" and list the add-ons. Section 5 of `docs/METHODOLOGY.md` has a new "Flood downtime" item that
  says the figures are an upper central estimate, that the total-loss rule is an AFC assumption, and that shallow, frequent
  floods now carry the full permit and contractor time.
- Tests (`test/unit.mjs`): `floodDowntimeDays` pinned per class (office, hotel, retail park, warehouse, block of flats,
  data centre, chemical plant, winery, clinic) at each depth band, at total loss and in the ramp; the 6-depth office worked example (191.3756 downtime
  days a year, damage unchanged); the total-loss rule at 1.9 m and 2.0 m for retail in Oceania; and, for every class and
  every JRC region of its curve, downtime that never falls as depth rises from 0.1 to 6 m. No existing check or pinned
  value changed.
