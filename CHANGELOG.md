# Changelog

## Unreleased

### Changed: value at risk uses the Green Book discount rate, and shows the climate change part, the undiscounted sum and a 1-in-100 event damage

Every expected annual damage, downtime, operations lost, score and band is unchanged. Present values change, because the
discount rate changes, and new figures sit beside them.

- **The discount rate.** Present values were discounted at a flat 3.5% a year. They now use the HM Treasury Green Book
  declining schedule, as forward rates: 3.00% for years 1 to 30, 2.50% for years 31 to 75, 2.25% for years 76 to 125
  (Green Book Discount Rate Review: HM Treasury response, Box 1.A, updated 28 October 2026; Crown copyright, Open
  Government Licence v3.0). The factor for year t is the factor for year t - 1 divided by 1 plus the rate for year t.
  The 2100 horizon is year 74, so the 2.25% band is not reached. Every present value to 2050 and 2100 rises: by about
  5% to 2050 and 15% to 2100 for a loss that is the same every year, and by up to about 9% to 2050 and 44% to 2100 for a
  loss that starts late. Damage over a horizon is still capped at 100% of value.
- **`presentValue(points, toYear, { startYear, rate })`** (`src/impacts.js`) takes a flat rate (a number; 0 gives the
  undiscounted sum) or a schedule of `[last year of the band, rate]` pairs. The default is the Green Book schedule.
- **`var.discountRate` has gone from the result's `var` object.** It is replaced by `var.discount` (the schedule) and
  `var.discountText` (the wording the card, files and text use). Anything outside the engine that read `var.discountRate`
  must change.
- **The climate change part.** Per scenario, `risk.pv[scenario]` gains `climate_pct_2050`, `climate_pct_2100`,
  `climate_value_2050` and `climate_value_2100`: the total minus what today's annual loss would add up to over the same
  years. It can be negative and is shown signed. It is measured from each dataset's baseline (1980 for the flood maps), so
  it includes change that has already happened, and for coastal flooding the land subsidence in the future maps; the method
  text says so. `summary.pv[scenario]` gains the portfolio sums `climate_value_2050` and `climate_value_2100`.
- **The undiscounted sum.** `risk.pv[scenario]` gains `undiscounted_pct_2050`, `undiscounted_pct_2100`,
  `undiscounted_value_2050` and `undiscounted_value_2100` (damage still capped at 100% of value); `summary.pv[scenario]`
  gains the two value sums.
- **A 1-in-100 event damage.** Per asset and view, `risk.per[view]` gains `tail_100_pct`, `tail_100_hazard` (null when it
  is 0) and `tail_100_loss` (null with no value): the damage at the 1-in-100-year river flood depth, coastal flood depth or
  cyclone wind (after flood protection), for the worst of the three, never their sum. `risk.per[view].by[hazard]` gains
  `dr100_pct` for those three hazards. `summary.by_horizon[view].tail_largest` names the valued asset with the largest
  event damage (`{ name, loss, pct, hazard }`, null if there is none). Event damages are not added across assets.
- **Where it shows.** The card leads with the total and shows the climate change part beside it ("climate change"), under
  the same label, value at risk, with "Green Book declining discount" in place of the rate. The card does not show the
  undiscounted sum or the 1-in-100 event damage. The compact result for the model gains `climate_change_to_2050` and
  `climate_change_to_2100` for each scenario. The model's text, the text client's report and the PDF name the discount and
  give "(of which climate change ...)" for each scenario; the text report also names the largest 1-in-100 event damage
  today and gains a "1-in-100 event damage today" column in its asset table.
- **Files.** CSV: five new columns. "Damage % in a 1-in-100 event (worst of flood and cyclone)" comes after the four hazard
  damage columns, so every column from "Downtime days a year" on moves one place right; "Of which climate change, PV to
  2050", "... to 2100", "Undiscounted losses to 2050" and "... to 2100" come after "PV of losses to 2100", before "Notes".
  Excel Summary: the present value table has four more columns on the right, and a line names the largest 1-in-100 event
  damage today. Excel Impacts: a "Damage % in a 1-in-100 event" column after "1-in-100 depth (m) or wind (m/s)", so
  "Protection" and "Notes" move one place right. Excel Value at risk: two columns after "Annual loss today" and three more
  for each scenario, so every scenario's columns move.
- **`METHOD.var`** (and so the method sheet, the text and `docs/METHODOLOGY.md` section 8) names the discount and says what
  the three new figures mean. `docs/METHODOLOGY.md` sections 2, 5, 7 and the references, the README (feature list and "Value
  at risk") and `DATA-LICENCES.md` ("Methods and curves in the code") follow.
- Tests: `presentValue` on the schedule, a flat rate and rate 0 (the factor for year 31 included), the worked examples, the
  1-in-100 event damage (flood, flood with protection, cyclone, and the sample portfolio), the climate change part and
  undiscounted identities on the sample portfolio, and the new columns and lines in the files and text. The existing
  `presentValue` check (17.06 at 3.5%) now passes `rate: 0.035`, because the default is no longer 3.5%; its value and
  tolerance are unchanged. No other existing check changed.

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
