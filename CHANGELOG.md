# Changelog

## Unreleased

### Changed: industrial and agricultural total loss takes 18 months (science, c050)

Flood downtime for an industrial or agricultural asset rises in the floods that reach total loss (a damage ratio of 0.5 or
more, or a depth of 3.7 m or more), and only there. Partial-damage floods, flood damage (expected annual damage), scores,
bands, every other asset type, and wind, wildfire and heat downtime are unchanged. The flood part of operations lost, the
disruption figure, the annual loss and the value at risk rise with the downtime, in proportion to (1 - recapture): little
for industrial (recapture 0.98), more for agricultural (0.75). No field, key or list in the result changes, only numbers.

- Since c006, an industrial or agricultural asset at total loss took 6 or 6.5 months, the same as a shallow flood, because
  Hazus Table 14.12 gives these two classes one row for any depth and no total-loss line. A total loss therefore carried no
  extra downtime at all, unlike every other class. Nick decided on 11 December 2026 that it should take 18 months.
- New `months` in `src/impacts.js` (bands 0 to 1.2 m, 1.2 to 2.4 m, 2.4 to 3.7 m, total loss; old value in brackets):
  industrial 6, 6, 6, 18 (6, 6, 6, 6); agricultural 6.5, 6.5, 6.5, 18 (6.5, 6.5, 6.5, 6.5). `floodDowntimeDays` is
  unchanged: its total-loss rule already takes the longer of the total-loss and repair months. The ramp below 0.6 m, the
  24-month cap and 30.4 days a month are as before.
- **Label.** 18 months is AFC's reading of Hazus Flood Technical Manual 2.1, section 14.2.9, not a printed Hazus value. That
  section says a building at 50% damage is demolished and rebuilt, which outside the 100-year floodplain takes 12 months
  of physical restoration plus 6 for damage determination, permits and approvals. Hazus prints this rule for buildings in
  general and no total-loss line for IND1 or AGR1, so applying it to these two classes is a reading. 18 is the figure every
  banded class already takes (the 24 months inside the 100-year floodplain is not used: the engine has no floodplain flag),
  and no hazmat delay is added on top. `src/impacts.js`, `docs/METHODOLOGY.md` section 5 say the same.
- Size of the change. Per flood event that reaches total loss: industrial 182.4 to 547.2 days (x 3), agricultural 197.6 to
  547.2 days (x 2.77). The expected annual figure moves by at most the same ratio. Where total loss starts depends on the
  region's JRC industrial curve: from 0.875 m in Central and South America, 2.778 m in North America, 2.831 m in Asia,
  3.129 m on the global curve (also used for Oceania), 3.634 m in Africa, and 3.7 m in Europe (the depth rule comes first).
  Worked example 1: flood depths of 0.3, 0.6, 0.9, 1.2, 1.8 and 2.6 m at return periods of 2, 5, 10, 25, 100 and 1000
  years, Central and South America, no flood protection. An industrial asset goes from 77.52 to 132.24 flood downtime days
  a year (+70.6%), and its flood share of operations lost from 0.4248% to 0.7246% of a year; an agricultural asset goes
  from 83.98 to 136.42 days a year (+62.4%) and from 5.7521% to 9.3438%. Worked example 2: the same depths on the North
  America curve never reach total loss (the largest damage ratio is 0.4872), so an industrial asset stays at 77.52 days
  a year.
- In the sample portfolio no asset moves: Houston (P04, industrial) has 0.365 flood downtime days a year today and the same
  after the change, and Dhaka (P07) and Santa Rosa (P11) have no flood downtime at the sample's depths.
- Tests (`test/unit.mjs`): the pinned "Industrial total loss: 6 months" (182.4 days) is now 547.2, as 18 months. New checks
  pin both `months` arrays; `floodDowntimeDays` for industrial and agricultural in each repair band, at 3.7 m and at 50%
  damage (the exact triggers) and at total loss; and the two worked examples above. The sweep of every class and JRC
  region (downtime never falls as depth rises) passes unchanged. The benchmark has no downtime metric and all its public
  cases score expected damage, so its unchanged scorecard says nothing for or against this change.

### Fixed: the class label no longer says "no type given" when a type was given and not recognised (c074)

An asset with no type is still shown as "Office (assumed: no type given)". An asset whose type is a text that matches none of
the ten class patterns ("School", "Laboratory", "Car park", "Edge DC") is now shown as "Office (assumed: type not
recognised)", so the user can see that a type should be written the engine knows. Both are the same assumed office: the
result's `class.key` is `assumed_office` for both, and every constant, score and money figure is unchanged. Only the
`class.label` text (and the compact result's `type`, the summary table, the card's "treated as" line and the "Treated as"
column of the CSV and Excel exports) changes. The `classes` list is unchanged (ten entries). The README `type` row and
METHODOLOGY section 7 say the same.

### Fixed: the data centre type pattern no longer catches distribution centres, places and words that contain "colo" or "server" (c068)

The asset class is the first class, in a fixed order, whose pattern matches the free-text `type`. The data centre pattern is
second, before warehouse, industrial and office, and it matched far more than data centres: "DC" (the usual short form of
distribution centre), "Colorado office", "Cologne office", "Colombo port", "Colour works", "Ecology centre" and "Observer
station" were all read as data centres and given the data centre damage curve, restoration months, wind multipliers, heat
settings and 98% recapture. Only that one pattern changes. The class order, the other nine patterns, the default class and
every constant of every class are as before.

- Old pattern: `/data ?cent|data ?center|\bdc\b|server|colo/i`.
- New pattern: `/data[- ]?cent|\bco-?lo(?:cation)?s?\b|\bservers?\b|\bdc\b.*\b(?:data|hosting|hyperscale)\b|\b(?:data|hosting|hyperscale)\b.*\bdc\b/i`.
- A bare "DC" is no longer a data centre. "DC" stays a data centre only where the same text says "data", "hosting" or
  "hyperscale", in either order ("Hosting DC", "DC hosting", "Data DC", "Hyperscale DC"); with "colocation" or "servers" the
  text already matches the earlier parts. "Edge DC" and "Tier III DC" have no such word, so they fall to the assumed office.
  A text that matches no class is shown as "Office (assumed: type not recognised)", so the result says that the type was not read.
- "colo" and "server" must be whole words: "colo", "colos", "colocation", "server" and "servers" still match, and "Colorado",
  "Cologne", "Colombo", "colour", "ecology" and "observer" do not. "Webserver room" and "Colocated hall" no longer match either.
- The hyphenated forms "data-centre", "data-center", "co-location" and "co-lo" now match. They fell to the assumed office before.
- **Type texts that change class** (the class `key`; for these texts "assumed_office" is shown as "Office (assumed: type not recognised)"):

  | Type text | Before | After |
  |---|---|---|
  | DC, Grocery DC, Regional DC | `data_centre` | `assumed_office` |
  | Edge DC, Tier III DC | `data_centre` | `assumed_office` |
  | Distribution DC, Distribution centre (DC) | `data_centre` | `warehouse` (from "distribution") |
  | Washington DC office, Colorado office, Cologne office | `data_centre` | `office` (from "office") |
  | Colombo port | `data_centre` | `industrial` (from "port") |
  | Colour works | `data_centre` | `industrial` (from "works") |
  | Ecology centre, Observer station | `data_centre` | `assumed_office` |
  | Webserver room, Colocated hall | `data_centre` | `assumed_office` |
  | Data-centre, Co-location facility, Co-lo | `assumed_office` | `data_centre` |

  These stay as they were: Data centre, Data center, Datacenter, Colocation facility, Colo, Servers, Server farm and Server
  room, Hosting DC, DC hosting, Data DC and Hyperscale DC (all `data_centre`), and Data warehouse and Warehouse (both
  `warehouse`).
- **For API users.** For an asset whose type text is in the table above, the result's `class` (`key`, `label`, `hazus` and
  `recapture`) changes to that of its new class, and so do the figures that class sets (below). Anything keyed on
  `data_centre` no longer receives those assets. The `classes` list is unchanged (ten entries). No benchmark case, sample
  asset or demo asset changes class: their types are "Data centre", "Industrial", "Warehouse", "Agricultural" and
  "Office", each of which takes the same class as before.
- Effect: only assets whose type text matched the old pattern by "dc", by "colo" or "server" inside a word, or are the
  hyphenated forms change; every other asset is unchanged. For an asset that leaves the data centre class: heat days lost
  rise by up to about 10 times, x 8.6 to x 10.0 (+755% to +900%) as a warehouse and x 5.7 to x 6.7 (+470% to +567%) as
  industrial (work intensity light to moderate, and the share of time in conditioned space 90% to 25% or 50%). As an
  office or assumed office, or as a warehouse, the flood part of `ops_loss_pct` and the disruption figure rise as
  recapture falls from 98% to 90% or to 87%: x 3.90 and x 5.82 (+482%) in the worked example below. Expected annual flood
  damage falls by about a quarter where the JRC curve moves from industrial to commercial (-26.3% in that example).
  "Colombo port" and "Colour works" take
  industrial's flat 6 months of flood downtime, 182.4 days an event from 0.6 m against 547.2 to 729.6 for a data centre.
  Cyclone downtime multipliers change with the class too. Annual loss moves little in the worked example: -23.9% for
  "Grocery DC" or "Colorado office" and +3.6% for "Distribution DC". Worked example, an asset with value 18,000,000 and
  revenue 1,100,000 in North America, no flood protection, river flood depths of 0.3, 0.6, 0.9, 1.2, 1.8 and 2.6 m at the 2,
  5, 10, 25, 100 and 1000-year return periods (the set the unit tests use), flood only: as a data centre, expected annual
  damage is 0.10945056 and the flood part of operations lost 1.34426%; as an assumed office or office, 0.08071842 and
  5.24317%; as a warehouse, 0.10945056 and 7.82929%.
- Trade-off: a real data centre typed only "DC", "Edge DC" or "Tier III DC" now reads as an assumed office, with a lower
  damage curve and a lower recapture figure, until the type is corrected. The README `type` row now says to write "data
  centre" or "distribution centre", not a bare "DC".
- Tests: one check in `test/unit.mjs` maps 33 type texts (every row above, in both directions, plus "Servers", "Co-lo",
  "Data DC", "Hyperscale DC" and the in-word cases) to their class key, and one checks that "DC" is labelled
  "Office (assumed: type not recognised)". No existing check and no pinned value changed.

### Changed: hospitals use the Hazus hospital flood restoration times (COM6)

Flood downtime for hospitals rises by about 70% at shallow depth. Flood damage, every score, and every other asset type are
unchanged. The class `key`, `label` and `hazus` tag in the result JSON change for healthcare assets (see "For API users").

- Hospitals carried the Hazus tag COM6 but the office restoration months (14, 18.5, 25 and 18 since c006). Hazus Flood
  Technical Manual 2.1, Table 14.12 gives COM6 longer times: 18 months of physical restoration for 0 to 4 ft and 24 months
  for 4 to 8 ft. The office row (COM4) is the one Hazus also gives to clinics and medical offices (COM7).
- New class `hospital` (COM6). Flood months are 24 for 0 to 1.2 m, 30 for 1.2 to 2.4 m and for 2.4 to 3.7 m, and 24 for
  total loss, all under the existing 24-month cap, so a hospital reaches the cap from 0.6 m. These follow the rule c006
  set for every class: physical restoration plus the Table 14.12 add-ons (dry-out 1 month, inspections and permits 2,
  contractor availability 3). This entry was rebuilt on top of c006 when both were merged on 11 December 2026. Hazus prints no COM6 row above 8 ft, so 2.4 to 3.7 m repeats the 4 to 8 ft figure. Total loss is 24
  months, the Hazus section 14.2.9 rebuild time inside the 100-year floodplain, so a hospital's downtime never falls as the
  flood deepens. Recapture (60%), wind multipliers, heat settings and the JRC commercial damage curve are as before.
- The `healthcare` class keeps its months (the office row), recapture, wind and heat settings. It is now tagged COM7 and labelled "Clinic
  and medical office". It no longer matches "hospital".
- **For API users.** The result JSON gives each asset's `class` as `{ key, label, hazus, recapture }`. For an asset whose
  type contains "hospital", `key` changes from `healthcare` to `hospital` and `label` from "Healthcare" to "Hospital"
  (`hazus` stays COM6). For every other healthcare asset, `key` stays `healthcare`, `label` becomes "Clinic and medical
  office" and `hazus` becomes COM7. Anything keyed on `healthcare` keeps working for clinics, not for hospitals. The
  `classes` list in the result has one more entry (ten, not nine).
- Effect: for an asset typed as a hospital, river and coastal flood `downtime_days` rise by up to 71% (x 1.71 below
  1.2 m, x 1.30 from 1.2 to 2.4 m, and no change from 2.4 m, where both rows already reach the 24-month cap), and the flood part of `ops_loss_pct`, the disruption figure, the annual loss and the value
  at risk rise with them. Expected annual damage does not change. Assets typed "Clinic", "Medical" or "Health..." keep
  their numbers. A type such as "Healthcare" with no "hospital" in it stays a clinic, so say "hospital" for a hospital.
- Text only: the README `type` line now lists "hospital, clinic" and says to give the kind of asset, not its name (free
  text is matched in a fixed order, so "Southport hospital" can match industrial, from "port"). The work intensity sentence
  in `src/screen.js` and `docs/METHODOLOGY.md` says "hospitals, clinics". `docs/METHODOLOGY.md` section 7 has a dated note
  with the sources. The Excel Method sheet gets a "Hospital, COM6, Commercial, 60%" row and the clinic row is relabelled.
- Tests: checks added in `test/unit.mjs` for the class lookup, the COM6 and COM7 tags, ten classes, the hospital downtime
  days by band and in the ramp, the worked example at 310.08 flood downtime days a year (191.3756 for a clinic or office)
  with the same damage, hospitals in c006's sweep of every class and region (downtime never falls with depth), and the
  Method sheet rows. No pinned value changed; one check message now names the clinic COM7. The benchmark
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
