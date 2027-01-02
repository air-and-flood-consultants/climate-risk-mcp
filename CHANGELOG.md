# Changelog

Each entry below is in the engine from the day it is merged, and reaches the hosted service with a later deploy. A
result names the build that made it: the number of changes listed in `src/changes.js` since the release. It names the
code, not the data tiles. The data code beside it stands for the tile files that were read. To see which entries a result
includes, use its build number; section 1 of the methodology says how. A card, text report, PDF, Excel file or CSV of the
scores with no build number was made before build numbers began.

## Changes since 2.0.0

### Fixed: address searches no longer go out together when two screenings run at once in one running copy (c344)

**No score, figure, place or tool definition changes.** Screenings that give addresses take longer than before.

- Each running copy of the engine now makes one address search at a time, whichever screening it belongs to, and waits
  1.1 seconds after an answer before it sends the next. Before, two screenings could send theirs at the same moment.
- What it costs: each search now takes 1.1 seconds plus the time the service needs to answer. If that were 0.4 seconds,
  25 addresses at one search each would take about 36 seconds and not 26, and two such screenings at once about 74
  seconds and not 28. A long list of addresses can take longer than an assistant is willing to wait, and the assistant
  then shows an error of its own.
- This holds for each running copy by itself. Copies do not wait for each other.
- It was tested with a stubbed service and a made clock, not by sending searches from the hosted service.
- New setting for people who run their own copy: `NOMINATIM_URL`, the search address of another Nominatim server.
  Without it each request is the same as before. A value that is not a usable address switches the address search off,
  and rows without coordinates then say so.
- Tests: `test/unit/c344-address-pace.test.mjs`.

### Added: every result names the data files it read (c330)

**No score, band, damage, downtime or money figure changes.** The lines that name the build gain a data code, for example
"version 2.0.0, build 150, data 1a2b3c4d".

- The code is added to the closing line of the CSV (and so to the ZIP's README), row 2 of the Excel Summary sheet, the
  head of each PDF page, the first line of the text report, and the card's "About these scores and impacts". A script that
  reads one of those lines whole needs to allow for it.
- The code is a fingerprint of the tile files read for the answer. Two results for the same coordinates with different
  codes did not read the same set of files. That can be a changed file, a later build that reads other files, a copy with
  no 90 m river maps, or a 90 m file that could not be read that time. A row given as an address can also be placed at
  another point on another day, or not be found. METHODOLOGY section 1 explains it.
- **For API users:** the full result gains a `data` field beside `build`, with `code` and `files` (each file's SHA-256 and
  name). It is absent where no file was read or the code could not be worked out.
- No tool definition changes, and the short answer and the compact result are the same. The text report that other
  assistants receive has the code in its first line.
- The head of each PDF page is longer, by 55.6 points in the sample portfolio's result (57.8 at most), which leaves less
  room for a hazard PDF's title. So a long asset name there is cut sooner: a 120-character test name shows 7 characters
  fewer than before.
- Tests: `test/unit/c330-data-code.test.mjs`.
### Changed: the address search asks for 40 matches, not ten (c338)

**The point can move for a row that gives an address and no coordinates, and its scores and figures can move with it.**
Rows with coordinates do not change. No tool definition changes.

- A street is held as many pieces. With ten matches, the piece used could change from one search to the next. The engine
  now asks for 40, the most the service's manual allows, in the same single request.
- Mended: Cowley Road in Oxford, which gave two points 1.2 km apart, gave one point in every search at 40.
- Not mended: a street held as more than about 50 pieces. Kantstraße in Berlin gave three points at 40, where ten gave
  two, in searches on one evening; they were up to 0.7 km apart. Nor is the point nearer to the building.
- In a sample of 64 searches one row moved, `Kantstraße 9999`: by 0 to 0.8 km, depending on the searches compared. No
  place became a question or was refused.
- A town's name given alone can move too, where the longer list holds the centre of another place of that name within
  30 km. None did in the sample.
- Tests: `test/unit/c338-more-matches.test.mjs`. No earlier test or recorded answer changes.

### Added: every result names the build that made it (c077)

**No score, band, damage, downtime or money figure changes.** Some lines of the card and the downloads gain words: the
release and the build that made the result, for example "version 2.0.0, build 150".

- The words are added to the closing line of the CSV (and so to the ZIP's README), row 2 of the Excel Summary sheet, the
  head of each PDF page, the first line of the text report, and the card's "About these scores and impacts", which the
  interactive report and the demo share. A script that reads one of those lines whole needs to allow for them.
- The result gains a `build` field beside `version`: the number of changes listed in `src/changes.js` since the release.
  The release stays 2.0.0. No tool definition changes, and the short answer the model reads is the same.
- A long asset name in the head of a hazard PDF is now cut shorter, to leave room for the longer line beside it.
- The demo is cached by build as well as version, so after a deploy or a rollback a new visitor gets that build's page.
- A test holds the list in `src/changes.js` equal to the ids in the headings below. `CONTRIBUTING.md` asks each change
  to add its line. METHODOLOGY section 1 says how to cite a result.
- The heading "Unreleased" is now "Changes since 2.0.0", and six older headings gain the id they lacked.
- Tests: `test/unit/c077-build-number.test.mjs`.

### Fixed: large islands, parks and lakes typed alone are no longer placed at one point (c325)

**Some rows without coordinates are no longer placed, and a few move, so their figures go or change.** No score, band,
curve or tool definition changes.

- **Large areas.** `Isle of Skye`, `Anglesey`, `Lake District`, `Peak District`, `Cotswolds` and `River Thames` with
  `UK`, `Long Island` and `Lake Tahoe` with `US`, `Crete` with `Greece`, `Tenerife` with `Spain`, `Gotland` with
  `Sweden`, `Bornholm` with `Denmark` and `Palestine` were put at one point, called "street or district". They are now
  not located, and the message names what was found. Give a town, an address or coordinates.
- **An island with a town of its name.** `Ibiza` and `Nantucket` go to the centre of that town, and no longer to the
  middle of the island. A municipality that itself reaches more than 15 km from its point does not count as that town,
  so `Senja` with `Norway` and `Goeree-Overflakkee` with `Netherlands` are not located.
- **Small islands** (`Jersey`, `Capri`, `Texel`) stay where they were. `precision` now says "island centre", and the note
  on places located from a name only lists them. An island that the address service holds only as a point stays too, as
  "island centre (size not known)". A script that looks for "street or district" will no longer match these rows.
- **Messages.** Where several places are offered, a house with no name is shown by its number and street.
- Tests: `test/unit/c325-large-areas.test.mjs`. Expected rows change in the `c308`, `c318` and `c324` tests.

### Fixed: a match on the street alone was called "address" (c327)

**No point, score, figure or tool definition changes. The words in "Located from" do.**

- Where the address service finds only the street, the result now says "street" (or "square" for a town square), not
  "address". A street is a match to which the service gives rank 26 or 27. One of rank 28 to 30 is a house number, a
  building or another mapped point, such as a museum or a station, and is still called "address". An industrial,
  commercial or retail estate has a lower rank and keeps "street or district".
- Where the address begins with a house number that was not found, the label adds "(house number not found)", and the
  summary names the asset and asks for coordinates. `9999 Cowley Road`, Oxford, a number that does not exist, was
  "located from address" at a point on the road.
- **For API users:** `precision` has the new values `street` and `square`, each with or without the marks that can
  follow it. A script that looks for `address` will no longer match these rows.
- Not caught: a number written after the street, and a building found under another number. A postal code typed first,
  where the service gives the street another one, is taken for a house number, and so is the number that a business's
  name begins with (`7 Eleven, Cowley Road`), so in both the words can be untrue.
- Tests: `test/unit/c327-street-label.test.mjs`. 45 expected labels in six earlier tests change.

### Documented: small corrections to the changelog and the methodology, and a second study on river protection in Europe (c320)

Documents and tests only: no score, figure or text that the tool returns changes.

- **METHODOLOGY section 7 cites a second study on river protection standards in Europe.** It names six rivers where the
  standards look too high, and the text gives the engine's standard at one town on each. The engine does not use the study.
- METHODOLOGY section 5 says how one asset's hazards are combined in the test on 1-in-100 figures, that the business
  assets in a Japanese survey leave out land, and that one sensitivity study did not test other shapes of damage curve.
- METHODOLOGY section 2 is more exact on a place name given alone, and section 7 lists "livestock production" with the
  other agricultural words.
- The entry for c306 below held two versions of one passage on flood damage by continent. One is left, and it says which
  moves are in shallow and which in deeper water. It also says that downtime after fire, not only wind, rises for
  "Renewable energies storage". Clearer words in the entries for c310, c312 and c317.
- `DATA-LICENCES.md` names a second dataset of Taiwan's Architecture and Building Research Institute.
- Tests: `test/unit/c320-documents.test.mjs`; pinned strings in the `c277` and `c312` tests follow the new words.

### Fixed: Jersey with the country Jersey was placed in the United States (c324)

**A few rows without coordinates move, or are placed where they were not, so their figures change.** No score, band,
curve or tool definition changes.

- Where the name typed as the town, or alone as the address, is also the country given, no place abroad is looked for.
  `Jersey` with the country `Jersey` was put in a hamlet in Georgia, United States, and `St. Helena` with `St. Helena`
  in a town in California, each marked "another country". Both are now placed on the island, as they are with `JE` and
  `SH`. `Guernsey` with `Guernsey` and `Saint Helena` with `Saint Helena` were not located, and are now placed on the
  island too.
- Tests: `test/unit/c324-own-name.test.mjs`.

### Documented: industrial downtime is Hazus's heavy industry row, and what that means for food, chemical and refining sites (c316)

Documents and tests only: no score, figure or text that the tool returns changes.

- **METHODOLOGY section 5 says which Hazus row industrial assets take: heavy industry's.** Hazus has a separate class for
  food, drugs and chemicals, which also covers drinks and petroleum refining. Its flood restoration time is longer, short of
  a total loss, and its recovery time after wind is shorter. Recorded times back to operation at five flooded plants run
  from about two weeks to some 20 months, and do not settle which row is nearer the truth.
- If such a site is labelled "Industrial", read its downtime days as heavy industry's. Section 7, on how the asset type is
  read, points to the passage.
- Tests: `test/unit/c316-industrial-row.test.mjs`.

### Fixed: many counties and some islands typed alone are no longer placed at one point (c318)

**Rows without coordinates can stop being placed, and a few can move, so their figures can go or change.** No score,
band, curve or tool definition changes.

- **Counties, regions and islands.** `Kent`, `Cornwall`, `Surrey`, `Cheshire`, `Berkshire`, `Yorkshire`, `Orkney` and
  `Isle of Wight` with `UK`, `Jura` and `Corsica` with `France`, `Sicily` with `Italy`, `Bali` with `Indonesia`,
  `Hawaii` and `Silicon Valley` with `US`, and `Moravia` with `CZ` were put at one point, called "street or district",
  with no mark. They are now not located, and the message names the region. Small islands (`Jersey`, `Alderney`) are
  placed as before. Some larger areas are still placed at one point: islands and parks for which the address service
  gives no region of that name (`Isle of Skye`, `Long Island`, `Lake District`) or gives it under another first word
  (`Crete`), and a former county it does not give at all (`Dyfed`). The entry for c325 above mends most of these.
- **A region with its own state.** `Colorado` with the State `CO` was put in Colorado Springs, and `Kansas` with `KS`
  in Kansas City, with no mark. They are now not located. If you mean the city, give its full name.
- **Messages.** Where a state is given, the message names the region of that name in that state. Two places offered
  under the same label now show the county or another part that differs. A postal code is quoted as you typed it.
- Tests: `test/unit/c318-region-name.test.mjs`. Five expected rows of earlier tests change, each from one point to the
  region's message: `Kent` alone in the `c231` test; `Kent` with the State `England`, and without it, in the `c272` test;
  `Kent`, `Isle of Wight` and `Jura` in the `c308` test. In the `c305` test the two `Riverside` labels now show the
  county.

### Changed: the line for a file in several currencies names the currency of its totals (c314)

**Where a file holds more than one currency but every value has a currency mark and one currency fits them all, the line
in the answer and the downloads now says which currency the value totals are in,** for example "Totals (in GBP, which
fits all the values)". Before, it named the currencies in the file and did not say which one the totals were in.

- Where the marks on the values could mean several currencies, such as £ alone, the line says "in the currency of the
  values".
- It says these totals "can be given", not "are given", because the CSV and the upload box show the line and have no
  totals.
- The methodology now says plainly that the rule on currency marks is for files in more than one currency.
- No figure, score or field changes. The line for a file whose values are in more than one currency is as before.
- Tests: `test/unit/c314-line-currency.test.mjs`; the `c265` and `c257` tests take the new words.

### Documented: in western Europe, future counts of hot days may read low for a second reason (c317)

Documents and tests only: no score, figure or text that the tool returns changes.

- METHODOLOGY section 7 says that from 1950 to 2022 the hottest day of summer in western Europe warmed faster than in
  almost all climate model runs, so the rise in days above 35 C there in SSP views may read low. AFC has not tested its
  own heat layer against this.
- One reference is added. The engine does not use it.
- Tests: `test/unit/c317-europe-heat-trend.test.mjs`.

### Documented: small corrections to the methodology and the changelog, and why 1-in-100 figures are not summed (c312)

Documents and tests only: no score, figure or text that the tool returns changes.

- **METHODOLOGY section 5 says why the 1-in-100 event damage is not added up across assets.** In a test that takes the 12
  sample assets as independent, the sum is below the list's yearly damage at 1 in 100 and above it at 1 in 200. The test
  does not show the list's real loss.
- METHODOLOGY section 5 names the 17 island towns behind the count of high cyclone damage, says that the table of the two
  cyclone fits is for 1-minute winds, and says that the other heat curves can read higher in dry heat only.
- METHODOLOGY section 5 no longer names one provider among the methods read before the bands were set, nor beside the
  35 C heat threshold. No band or threshold changes.
- METHODOLOGY section 2 is more exact on a place name given alone.
- Clearer words in the entries for c276, c301 and c305 below.
- The entry for c306 below gives the size of more moves, and says more exactly where "Utilities" counts.
- Tests: `test/unit/c312-documents.test.mjs`; two strings in the `c301` test follow the new words; comments in the
  `c095`, `c186` and `c280` tests say which reading of Jakarta they use.

### Fixed: "Battery storages" was screened as an assumed office, and "Office with utility room" as industrial (c310)

**Assets with the types below get other damage and downtime figures than before.** Scores do not change, nor does any
curve or constant. Damage from wind and fire does not change.

- **"Storages" reads as "storage", and "BESSs" or "BESSes" as "BESS".** The plural gets the class its singular gets. This
  reverses what c205's entry below chose for "Energy storages", which it moved from industrial to the assumed office.
  - "Battery storages", "Solar with storages" and the like go from the assumed office to industrial.
    - Flood damage rises in North America, by up to 37%, and mostly falls in Asia (by up to 25%) and Africa (by up to
      80%). In Central and South America it is up to 9% higher, in Europe the same or up to 11% lower, and in Oceania up
      to 24% higher in shallow water and up to 20% lower in deeper water.
    - Flood downtime mostly falls, by up to 75%, and operations lost after a flood fall by roughly 75% to 95%.
    - Heat days lost rise by up to 7.2 times.
    - Downtime after wind or fire rises by up to 10 times. Operations lost after wind go from a fifth of what they were to
      twice as much, and after a fire they about double.
  - "Battery storages and office", "Energy storages company office", "Office tower and BESSs", "Battery storages shop",
    "Battery storages farm", "Farmland BESSs" and the like also become industrial, as their singulars are. They took the
    class of the other word.
    - For an office, the figures move as above.
    - For a shop they move much as above. Operations lost after a flood fall by 83% to 96%. Operations lost after wind go
      from 85% lower to 54% higher, and after a fire they rise by about a half.
    - For a farm, flood damage is the same, flood downtime falls by up to 8%, operations lost after a flood fall by about
      92% to 93% and heat days lost by more than half. Downtime after wind rises. There was none where the wind damage is
      2% or less. It is 20 times as long as before at 10% damage (more than that between 2% and 10%) and 5 times as long
      at a total loss. Downtime after a fire rises by up to 20 times. Operations lost after wind appear where there were
      none, are 60% higher at 10% damage (more than that between 2% and 10%) and 20% to 60% lower from 50% damage up,
      and after a fire rise by about a half.
  - "Hospital wing and battery storages", "Clinic wing and battery storages" and "Hospital wing and BESSs" also become
    industrial, as their singulars are. Operations lost after a flood fall by about 94% to 99%. Flood damage and heat
    days lost move as for "Battery storages". Flood downtime mostly falls, by up to 75%. Downtime after wind rises by up
    to 5 times and after a fire it doubles, while operations lost after wind fall by 75% to 95% and after a fire by 90%.
  - "Site with BESSs" goes from industrial to the assumed office, as "Site with BESS" is, and "HQs and BESSs" becomes an
    office. Flood damage, downtime, heat days lost and operations lost move as for an office with a utility room
    (below). Operations lost after a flood rise by up to 20 times.
  - "Wineries and BESSs" and "Wineries with BESSs" become agricultural. The figures move as for a farm with a utility
    room (below). Operations lost after a flood rise by up to 13.5 times.
- **"Utility room" no longer makes a site industrial.** "Office with utility room" is an office, and a shop, clinic,
  hospital or farm with one keeps its own class. "Utility room" alone and "Studio with utility room" are an assumed
  office.
  - Office, named or assumed: flood damage falls by up to 27% in North America and rises by up to 5.1 times in Africa and
    33% in Asia. In Central and South America it is up to 8% lower, in Europe the same or up to 12.5% higher, and in
    Oceania up to 20% lower in shallow water and up to 25% higher in deeper water. Flood downtime mostly rises, by up to
    4 times, and operations lost after a flood by up to 20 times. Heat days lost fall by 80% or more. Downtime after wind
    or fire falls by up to 90%. Operations lost after wind go from half of what they were to 5 times as much, and after a
    fire they about halve.
  - Shop: flood damage and heat days lost move as for an office. Flood downtime mostly rises, by up to 4 times, and
    operations lost after a flood by up to 26 times. Downtime after wind or fire falls by up to 90%. Operations lost
    after wind go from a third lower to 6.5 times as much, and after a fire fall by about a third.
  - Clinic or hospital: flood damage and heat days lost move as for an office. Flood downtime mostly rises, by up to 4
    times, and operations lost after a flood by up to 80 times. Downtime after wind or fire falls by up to 80%. Operations
    lost after wind rise by 4 to 20 times, and after a fire by 10 times.
  - Farm: flood damage is the same. Flood downtime rises by up to 8%, operations lost after a flood by up to 13.5 times
    and heat days lost by up to 3.6 times. Downtime after wind falls, to none where the wind damage is 2% or less and by
    80% or more above that. Downtime after a fire falls by 95%. Operations lost after wind go from none to 2.5 times as
    much, and after a fire fall by about a third.
- **"Livestock production" is agricultural.** It was an assumed office. Flood damage moves as for "Battery storages".
  Flood downtime mostly falls, by up to 73%. Operations lost after a flood go from a third lower to 16% higher, and up to
  3.2 times where the flood damage reaches half the value. Heat days lost rise by up to 26 times. Downtime after wind
  falls, to none where the wind damage is 2% or less and by a third or more above that, and downtime after a fire
  halves. Operations lost after wind are none at 2% damage or less, 25% higher from 10% to 50% and 67% higher at a total
  loss, and after a fire they rise by a quarter.
- "Hospitalities" is a hotel (it was a hospital). Flood downtime and operations lost after a flood fall by a quarter to a
  half. Downtime and operations lost after wind fall to none at 2% damage or less, are the same at 10% and double from
  50% up. After a fire they rise by 2.5%. Flood damage and heat days lost do not change.
- "Residential cares" is a care home (it was residential). Flood downtime rises by up to a third, and operations lost
  after a flood, wind or fire fall by roughly half to 60%. Flood damage does not change.
- Tests: `test/unit/c310-type-plurals.test.mjs`. One row of the `c306` test moves here.

### Documented: a registered or head office address screens that building, not the company (c315)

Words only: no score, damage, downtime or money figure changes.

- The upload box, the README and METHODOLOGY section 7 now say that a registered or head office address screens that
  building only, and that to screen a company you list the places where it operates.
- Tests: `test/unit/c315-office-address.test.mjs`.

### Documented: one building's flood damage can be far from the figure shown (c277)

No score, band, depth, damage, downtime or money figure changes, and no text that the tool returns.

- **METHODOLOGY section 5, the limit "One curve for each use and continent", says three more things.** Each of JRC's
  continental curves is an average of published curves, so one building can lose far more or far less than the figure.
  One published measure of this is given, for insured homes in the United States, and a survey in Japan that found a
  wide spread for businesses. Adding up sites does not remove an error they share. The choice of curve is a large source
  of uncertainty in a flood damage figure.
- Three references are added: Jongman et al. (2012), Kuroda et al. (2022) and Pianosi et al. (2026).
- Tests: `test/unit/c277-one-building.test.mjs`.

### Fixed: four faults in how a row without coordinates is read (c308)

**Rows without coordinates can move, be placed or stop being placed, so their figures can change.** No score, band,
curve, constant or tool definition changes.

- **Postal codes written in full.** `LV-1010` in a postal code column was not found, or put at its town's centre. It is
  now searched as `LV1010`. This holds for Andorra, Anguilla, Barbados, the British Virgin Islands, the Cayman Islands,
  Latvia, Moldova, Saint Lucia, and Saint Vincent and the Grenadines, where the row gives that country. One code was
  searched in each, and three in Latvia and Moldova. No other country was searched, and none is changed. With the town
  given too, the service can still leave the code out, as it does for Road Town, The Valley and Kingstown: such a row
  stays at the town's centre, marked.
- **Placeholder states.** A State, Province or Region cell of `-`, `N/A`, `NA`, `None`, `Unknown`, `TBC` or `TBD` is read
  as empty: no "state or region not matched" and no added search. `NA` under State or Province is kept in the six
  countries where it is a real code (Azerbaijan, Iraq, Italy, Lebanon, Nigeria and Spain), where the country is missing
  or not known, and where it is one the search is not limited to (Hong Kong, Puerto Rico). Only the State, Province or
  Region cell is read this way: the same words in a town, country or postal code cell are still read as they stand.
- **Twin towns.** A street found only over the state line (in Kansas City, Kansas, for a row that says Missouri) is no
  longer kept with no mark. It is searched again with the state, and otherwise the town's centre is used, marked "address
  not found". Nothing changes where the service gives no first-level code (such as US-KS) for the street or for the town.
- **A region's name alone.** `Mississippi` and `Colorado` with `US` were put at a point on the river of that name,
  outside the state, and `Mount Lebanon` with `Lebanon` in the mountain range, all with no mark. They are now not
  located, and the message names the region. Someone who meant the river or the range is refused too.
- Tests: `test/unit/c308-address-reading.test.mjs`. Five expected rows of earlier tests change: in the `c284` test
  `LV-1010` and `MD-2001` are now found; in the `c272` test the Kansas street over the line goes to the centre in
  Missouri, and a row 29.9 km over a border needs one search less; in the `c305` test `Mount Lebanon` is refused.

### Changed: the value totals stay where only the revenues are in different currencies (c265)

**If every value in your file carries a currency mark and one currency fits them all, you now get the totals that rest on
the values, even where the revenues are in other currencies.** These are the total value, the share of value at High or
above, the damage a year and as a share of value, the largest event loss, and in the workbook the present value of damage
as a share of value. Since c257 they were withheld with the rest.

- Still not given in such a file: the annual loss with disruption and the present values in money, because they add
  revenues in another currency. The line in the answer and the downloads says so.
- A value with no mark counts as not known, so one unmarked value keeps the totals withheld. A mark beside the figure, an
  Excel currency format or a `Currency` column gives it one.
- Where the values are in more than one currency, nothing changes.
- No key is new. `total_value` is a number beside `summary.mixed` where the value totals are given.
- In a damaged workbook, a cell format's number that is not made of digits is no longer read as a number, so it gives no
  currency.
- No score, damage rate or downtime changes, and a file in one currency has the same figures as before.
- Tests: `test/unit/c265-value-totals.test.mjs`. In the `c257` test, the file whose revenues alone differ now keeps its
  value totals, lines and one text report sentence follow, and the upload box is passed its new helper, as in the `c267`
  test, which gains two rows of damaged styles.

### Fixed: plant products under "agriculture" were screened as industrial, and "Utilities" and other names as an assumed office (c306)

**Assets with the types below get other figures than before, and every asset in a file whose type is now read from a
`Site activity` or `Industry` column can get other figures.** Scores do not change, nor does any curve or constant.
Damage from wind and fire does not change.

- **A type that says "agriculture" and, straight after it, "plant product", "plant products" or "plant production" is
  agricultural. It was industrial.** Flood damage is the same. Heat days lost rise, by up to 3.6 times. Operations lost
  after a flood rise by up to 13.5 times. Downtime after wind and fire falls.
- **From the assumed office to industrial:** utilities, factories, foundries, energies, minings and BESSs or BESSes (the
  plurals); food, beverage, drinks, paper, forest product, textile, apparel, luxury good, automotive, electrical
  equipment, machinery, construction materials, oil and gas production; as the whole text, "construction material" or its
  plural, and "oil and gas", alone or with "consumable fuels" after it. Flood damage rises in North America, by up to 37%,
  and mostly falls in Asia and Africa. In shallow water (0.5 m) it also rises by up to 24% in Oceania and 9% in Central
  and South America, and is the same in Europe. In deeper water it is up to 11% lower in Europe and up to 20% lower in
  Oceania. Operations lost after a flood fall by roughly 75% to 95%. Heat days lost rise by up to 7.2 times, and downtime
  after wind or fire by up to 10 times.
- **From the assumed office to agricultural:** aquaculture and wineries. Flood damage moves as for industrial. Heat days
  lost rise by up to 26 times. Downtime after wind falls, to none where the wind damage is 2% or less. Downtime after fire
  halves, and operations lost after a flood go from about a third lower to 16% higher (up to 3.2 times at a total loss).
- **From the assumed office to data centre:** "DCs" with "data" or "hosting", and "hyperscales". Operations lost rise by
  up to 20 times after wind and 14 times after a flood. Flood damage moves as for industrial, and operations lost after
  fire rise by 20 times.
- "HQs" is an office, with the same figures; only the label changes.
- **Plurals beside storage, distribution or a battery** read as their singular does: "Wineries and battery storage" is
  agricultural and "Office complexes and battery storage" an office (both were industrial); "Renewable energies storage"
  is industrial (it was a warehouse). For it, operations lost after a flood fall by about 94% to 96% outside a total loss,
  downtime after wind or fire rises by up to 5 times and heat days lost fall by a third. For "Office complexes and
  battery storage", flood damage rises by up to 5.1 times in Africa and operations lost after a flood by up to 20 times.
- A type that says only "oil and gas", or the production of paper and forest products, covers sites of several kinds.
  Industrial is only the nearest class for most of them, so give the kind of site if you know it.
- The second list of words counts only where nothing else in the text gives a class: "Food production office" stays an
  office. "Utilities" counts only as the first word, or straight after water, electric, electricity, gas or public as the
  first word, so "Villa, utilities included" is not industrial.
- A type the engine does not know is still screened as an office and labelled "type not recognised".
- **Columns.** The upload box reads a `Site activity` or `Industry` column as the type where no other column gives it.
  Before, every asset in such a file was screened as an office, "no type given". Its figures can now go up or down, as its
  class does. Operations lost after wind or fire rise by up to 50 times where the type is a home. A home or care home in
  such a file loses its heat days lost figure altogether.
- Tests: `test/unit/c306-type-names.test.mjs`. The pinned list of column names in the `c196` test gains two.

### Fixed: method pages of the portfolio PDF that run on are headed as method pages (c280)

**A page of the portfolio PDF that continues the method text is now headed "Method, sources and limits (continued)".**
Before, some of these pages carried the document's title: pages 6 and 8 for the 12 sample assets. No score, band,
damage, downtime or money figure changes, and no PDF gains a page.

- The limit on generic curves now says that a breach or failure of defences in a flood smaller than their standard is
  not counted. METHODOLOGY section 7 adds that a defended site can therefore flood more often than the damage figure
  allows for.
- METHODOLOGY: the fire weather ratio is capped at 3 in the damage only; the published sea level factor takes no account
  of sea defences; AFC's own words say "burnt" throughout.
- `docs/damage-curves.json`: two notes are more exact. No value changes, so its version stays.
- The entries for c144 and c270 below are each corrected in one place.
- Tests: `test/unit/c280-small-points.test.mjs`; two title checks in `test/unit.mjs`; c095's, c144's and c240's tests.

### Documented: small corrections to the methodology, the licence table, the README and the changelog (c276)

Documents and tests only: no score, figure or text that the tool returns changes.

- **METHODOLOGY says four new things.** Two times in a flood survey should not be added (section 5). With another
  published family of work capacity curves, at least half of the heat loss figures at the 12 sample assets would be about
  75% lower or more, and AFC does not know which family is nearer the truth (section 5). A count of hot days for a 25 km
  square can be lower than a dense city site's own (section 7). With unplanned fires alone, about three quarters of the
  wildfire damage excess in the eastern United States goes (section 7).
- **References and licences.** The Atlas and IBTrACS articles have their DOIs, the sources for cyclones Chido and Garance
  are listed, and `DATA-LICENCES.md` has a row for the Environment Agency.
- **Clearer labels** in the coastal checks, the wildfire comparison, the cyclone regions and the README. The entries for
  c243 and c250 below are mended in four places.
- Tests: `test/unit/c276-documents.test.mjs`; one string in c242's test follows the new words; the unit tests no longer
  print a warning about exit listeners.

### Fixed: a town given alone could be placed at a district whose name only contains the word (c305)

**A row with only a place name, and one of the country names the search learned in c287, can move, be placed or stop
being placed.** No score, band, curve, constant or tool definition changes.

- `Riverside` with the country `Georgia` was placed in a neighbourhood called "Riverside Saguramo" in the country
  Georgia, with no mark. A district there now counts only if the name typed is its own name. Two American places of
  that name fit about equally well, so the row is not located. A town known by a short form of its name stays where it
  was: `Esch` with `Luxembourg` is Esch-sur-Alzette.
- A region found beside a building or a street no longer stops the search for a town of that name in another country,
  unless the region has the name typed or a longer form of it and the building or street lies outside it (c308).
- Where towns are found only in another country and such a row is not located, it is told "No town or district of that
  name in the country given", not "Not found in the country given", since something else, such as a building, a street or
  a district with another name, was found there.
- **What this rule costs.** A building or a street typed alone in the address goes to a town of that name in another
  country, marked: `East Point` with `Georgia`, a shopping mall in Tbilisi, goes to the American city. This has been so
  since c287, whose entry below now says so.
- A few of these rows need one more search. The most is still three, or four with a state.
- Tests: `test/unit/c305-name-alone.test.mjs`. In the `c287` test, `Savannah`, `Rome` and `Arlon` now read recorded
  answers, and the recorded longitude of Savannah differs from the one typed before in the sixth decimal.

### Changed: a coastal depth at a wet square is the mean of the wet squares round it (c283)

**Warning: coastal depths can move, up or down, for any asset whose own 1 km square is wet in the 1-in-100-year coastal
map.** Coastal flood score, damage, downtime, value at risk, the 1-in-100 and 1-in-200 event damage and the sea level rise
bands 4 and 5 can move with them. An asset whose own square is dry in every view does not change. River flooding and every
other hazard do not change.

- **What changed.** The depth is now the mean of the wet squares among nine: the asset's own and the eight touching it.
  The squares are chosen once for a pathway and kept for the later years (METHODOLOGY section 4). Before, it was the own
  square's value.
- **At the 12 sample sites only Jakarta changes.** Today the 1-in-100-year coastal depth falls from 1.3 to 0.9 m, expected
  annual coastal damage from 0.35% to 0.28% of value, downtime from 6.7 to 4.9 days a year and the 1-in-200 event damage
  from 35% to 27%. In the six 2030 views its coastal flood score and overall score fall from 5 to 4. Its 2050 and 2100
  depths are 0.3 to 0.4 m lower and the score stays 5.
- **On AFC's public coastal benchmark** 29 of 54 checks pass, against 27. The depth moved at 13 sites, by between 0.4 m
  shallower and 1.1 m deeper. One check that passed now fails, by 0.1 m.
- **The words** say how the depth is read: the coastal measure, the line about the asset's square and the caption on the
  coastal and sea level maps and in the card, the coastal limit, the ZIP's README, README and METHODOLOGY (sections 2, 4,
  5 and 7). The asset's own square on those maps is drawn at the depth the score read. The coastal limit no longer says
  that a mapped depth stored as 0.1 m scores Medium. It says that a depth read as 0.1 m scores Medium, and that deeper water
  in the squares touching the asset's can make the score higher.
- **METHODOLOGY's Jakarta coast figures were read again** on 30 December 2026: the two rows of the flood assumptions
  table and the text under it (section 5), and the check against known history (section 6).
- METHODOLOGY section 7 gives the case against the rule, including that the depth can jump where the rule first acts.
- Tests: `test/unit/c283-coastal-reading.test.mjs`. Pinned figures for Jakarta move in the c085 and c243 tests.

### Documented: how the yearly cyclone damage is summed, and which of two published fits it uses (c301)

No score, band, depth, wind, damage, downtime or money figure changes, and no text that the tool returns.

- **METHODOLOGY section 5: the yearly cyclone sum.** Storms between 2 and 10 years count for a fifth of the 10-year
  damage, because the sum is tied to no damage at a 1-in-2-year chance. That is AFC's assumption, and no published source
  for it was found for cyclone wind. Two published studies that use the same wind maps do otherwise: one counts nothing
  more frequent than 10 years, the other extends the winds to 1 year. The text gives the assumption's share of the figure
  at island towns.
- **METHODOLOGY section 5: the two fits.** The paper behind the damage curve gives two half-damage speeds for each
  region. The engine uses the one fitted to total reported damage. The other gives more damage, by 1.2 to 20 times at a
  1-minute wind of 50 m/s, and its total is above the reported total in every region.
- METHODOLOGY sections 4 and 7: a published method of the same kind as the 90 m river map's future rule is cited (Kimura
  et al. 2023).
- Clearer words in the cyclone and coastal passages, in the entries for c270, c292 and c294 below, and in one note of
  `docs/damage-curves.json`, whose values and version stay.
- Tests: `test/unit/c301-cyclone-sum-and-fits.test.mjs`. The `c039` test compares damage as the note's own rule does.

### Fixed: a country's name the engine did not know was only a word in the address search (c287)

**Rows without coordinates can move, be placed or stop being placed, so their figures can change.** No score, band,
curve, constant or tool definition changes.

- The address search knew 63 country names. Any other was one more word to look for: the postal code `L-2983` with the
  country `Luxembourg` was placed near Grenoble in France, with no mark. The names of the engine's country table and 60
  more spellings now limit the search to the country. `Congo` alone stays a word.
- **A name given alone,** with one of the countries now known: a town with no address, or an address of one part with no
  digit. Where the country given holds only a building or a street of that name, the text is also searched with no limit,
  and a town or district found there is used. So `Savannah` with `Georgia` stays the American city, now marked, and does
  not go to a guest house in the country Georgia. A building or a street typed alone in the address can go to a town
  abroad in the same way, marked.
- **What is not caught.** Limited to a country, the search can find something there by chance. An American street address
  with no town, given as `Georgia`, that also fits a place in the country Georgia goes there, with no mark; so does a town
  given alone for which the search finds a city, town or village there, under a longer name too, or a district (from
  c305, only one of exactly that name). The same can happen with any country name now known.
- **For every country the search can be limited to,** a match found only in another country is no longer used without a
  mark. Where the row's town, address or state names the place, or the country column holds `Georgia`, `Ireland` or the
  letters of an American state and the place is there, it is used and the result says "(another country)".
- **What is lost.** Otherwise a row with a town goes to its town's centre in the country given, as before, if the town is
  there. A row with no town, or whose match is itself a city, town or village, is not located, and the message names
  what was found. `Rue de l'Institut Molitor` with the country `Luxembourg` and no town was placed in the Belgian
  province of Luxembourg and is now not located. That includes a right address whose country is wrong in the file. A row
  in one of the countries now known whose address is not found, and whose town is not in the country given, is not
  located either: `1 Nosuch Street`, Atlanta, `Georgia` was put at the centre of Atlanta.
- Hong Kong, Puerto Rico and other places that the address service files under another country, and names still not
  known, are searched as a word, with no such check, as before.
- Rows in the countries now known can need up to three searches where they needed one or two; with a state the most is
  still four.
- Tests: `test/unit/c287-country-names.test.mjs`. Four rows of the `c231` test now expect "(another country)". In the
  `c284` test, `Latvia`, `Saint Lucia` and `Estonia` are now searched as countries, and `500` in `Andorra` is found.

### Documented: what the cyclone wind, the coastal maps and the heat figure do not show (c294)

No score, band, depth, wind, damage, downtime or money figure changes.

- **The text report gains one sentence.** Working days lost to heat count people's lost time only. For power stations,
  data centres, substations and process plant they are not a measure of the heat risk to the equipment.
- METHODOLOGY section 4: the cyclone wind takes no account of the shape or roughness of the ground, so it can read higher
  than a building code's wind for open land at the same height and averaging time.
- METHODOLOGY section 7: the coastal maps should not be read for how often today's 1-in-100-year flood depth returns. The
  check behind this is given.
- Tests: `test/unit/c294-what-is-not-shown.test.mjs`. One line of c209's test follows the new sentence.

### Fixed: a site on a Pacific island has one cyclone damage figure, however its country is given (c292)

**Warning: a site in Tonga, the Cook Islands, Niue, Tuvalu, Palau, Micronesia or Wallis and Futuna, or in the parts of
American Samoa named below, that is given by coordinates now reads about ten times more cyclone damage than before, the
same as when its country code is given. A site on Norfolk Island or Pitcairn reads about ten times more by coordinates
and by code.** Other places change too, by the amounts below. Value at risk and the 1-in-100 and 1-in-200 event damage
rise as well. Scores and winds do not change. Figures are expected annual damage today, in % of value, for an office. No
damage figure rises more than 10.7 times.

**Downtime can rise by far more than damage, because it starts near zero.** By coordinates at Nuku'alofa, an office goes
from 0.035 to 0.42 days a year, a hotel or home from 0.0012 to 1.4, and an industrial site from 0.063 to 3.0. The loss of
revenue rises with it.

- **By coordinates, or with the country's name in full:** Tonga (Nuku'alofa 0.043 to 0.41), the Cook Islands (Avarua
  0.016 to 0.16), Niue (Alofi 0.059 to 0.56), Tuvalu (Funafuti 0.0049 to 0.048), Palau (Koror 0.0024 to 0.025),
  Micronesia (Palikir 0.00085 to 0.0088), and Wallis and Futuna (Mata-Utu 0.076 to 0.64). The same holds on other islands
  of the region whose map square has no country. In American Samoa these include eastern Tutuila (Tula 0.076 to 0.66)
  and the Manu'a Islands (0.073 to 0.63).
- **Where the country given or found is France:** New Caledonia (Noumea 0.032 to 0.31), French Polynesia (Papeete 0.019
  to 0.18) and Wallis and Futuna.
- **Six places take the curve the paper gives them:** Norfolk Island (0.0044 to 0.046) and Pitcairn (0.0018 to 0.019), by
  up to 10.7 times; Papua New Guinea (Port Moresby 0.028 to 0.032) and Timor-Leste, by up to 1.2 times; Nauru (no
  modelled cyclone wind there, so still 0); and Tokelau, where sites are refused as at sea, before and after.
- **Not changed:** Guam, the Northern Marianas, American Samoa given or found as United States (an office at Pago Pago
  reads 0.18 that way and 0.68 by coordinates or with its own code), and the Caribbean, where a site can still have more
  than one figure. METHODOLOGY section 5 says where and why.
- Tests: `test/unit/c292-oceania-region.test.mjs`.

### Added: a State, Province or Region column is read, and a town can be placed in the state given (c272)

**A file with such a column and no coordinates can now place some assets elsewhere, so their figures change.** Newport
with the state `KY` was placed in Rhode Island and is now placed in Kentucky. Columbus with `GA` was not located and now
is. Where the state can't be matched, the result says "state or region not matched". No score, band, curve, constant or
tool definition changes, and a row with coordinates is placed by them as before. These rules are AFC's own
(`docs/METHODOLOGY.md`, section 2).

- **The column.** The first of `State`, `Province` and `Region` that has a filled cell is read. A short code such as `KY`
  is matched only from `State` or `Province`.
- **The rule.** A place found in the state given is kept, with no added search. Otherwise the town is looked up with its
  state: a city, town, village or district of that name there, or else a city or town with a longer name. The address is
  looked for in and near it, or else the town's centre is used, marked "address not found". An address just over the state
  border that does not name the town is kept, marked. With no town column the town is read from the last part of the
  address. A row that is still not located, and was asked for its state, is now asked to check the address and the state.
- **A street with no county of its own.** The address service can give a county for a town and not for its streets. A
  street that was found is then kept, with no mark, where it names the town, is within 30 km of it, the town's name alone
  means the town in the county given, the service does not file the two in different first-level areas (c308), and no
  match already found is both in the county and names the town (`High Street`, Nottingham, `Nottinghamshire`;
  `Church Street` and `Iron Gate`, Derby, `Derbyshire`).
- **The upload box** says what the column does, says that two letters under Country are read as a country, and gives the
  longer waiting time ("about one to five seconds each").
- **Searches:** up to three an address, or four where a state is given.

**What is lost:**

1. The state is wrong, and the service has a town of that name there, or a city or town with a longer form of it: the row
   goes there, with no mark if the town is all it gives. A county that the service does not give for the town counts as a
   wrong state: an old county, and also one that is right today where the town has its own council. York with
   `North Yorkshire` and Bolton with `Lancashire` stay, marked. But `Long Street`,
   Middleton, `Lancashire`, found in the town in Greater Manchester, now goes 68.7 km to a village of that name near
   Lancaster, marked "address not found" although the street was found. Middleton alone, which was not located, goes to
   that village. Sutton with `Kent` goes to a hamlet near Dover.
2. Two places of the name in the state fit about equally well: not located, where a place in another state may have been
   given before (Newport with `VA`).
3. The site is over the border and more than 30 km from its town's box, or its own address names a town of the same name:
   it goes to a match in or near the town in the state, or to the town's centre, marked "address not found".
   `100 Main Street`, Kansas City, with the state `KS`, goes from a house found in Kansas City, Missouri, to the centre of
   Kansas City, Kansas, marked "address not found".
4. An added search fails: "didn't respond", where a place was given before.
5. With no town column and an address of one part (a street alone), or with a postal code column, a row that was not
   located is placed at the one match in the state, whatever its town, with no mark. A row that was located is not
   replaced in this way.
6. A match near the town in another state is kept, marked, even if the state has a street of that name in the town:
   `1 Main Street`, Nottingham, `Nottinghamshire`, keeps a cafe in Leicestershire, marked.
7. A street found rightly, whose own labels do not give the state, can be replaced, with no mark, by another one found
   with the state, or the row refused, where the town's name alone means a town in another state or no one place, or
   where two places of the name in the state fit about equally well.
8. A place found can be replaced, with no mark, by another match of the same first answer that is in the state and names
   the town, even where the town's name alone means that town: `Premier Inn`, Nottingham, `Nottinghamshire`, moves from
   Castle Bridge Road to a hotel in Nuthall.

A column of sales regions costs one more search for each town and marks every row that a search places. So does a state in
another language (`Bayern`), an old county, an old short form such as `Mass.`, or a cell that only repeats the country.
A region that is by chance the name of a state, county or city can match it, and can move a row.

**Limits:**

- A village or district written in a shorter form is not found in its state. "Ste." is not read as "Sainte".
- With no town column, a wrong place stays, marked, where the address has no comma before its town, where the right place
  is less than 30 km from it, or where the town's name is not in the town labels of the match in the state (`31st Street,
  Astoria` with `NY` stays in Oregon).
- With no country column, a short code can be another country's province: `Milan` with `MI` stays in Italy with no mark.

- Tests: `test/unit/c272-state-column.test.mjs`. The `c175` test follows the longer precision (cut to 80 characters, not
  40), and the two lines of the `c231` test saying that the three columns are not read are gone.

### Fixed: a postal code written without its country's letters was not matched (c284)

**Rows without coordinates in nine countries can move, so their figures can change.** No score, band, curve, constant or
tool definition changes.

- In Andorra, Anguilla, Barbados, the British Virgin Islands, the Cayman Islands, Latvia, Moldova, Saint Lucia, and
  Saint Vincent and the Grenadines the address service writes the country's two letters in front of a postal code:
  `LV-1010` for `1010`. Between the change to postal code columns (c231) and this one, a code written without them was
  not matched: the row was not located, or was put at its town's centre, marked "address not found". It is now matched,
  where the row gives the country as its two-letter code or by the English name the service uses ("St" is read as
  "Saint").
- Still not matched: a code that lost its first zero in a spreadsheet (`100` for `0100`). With the town given too, the
  service can leave the code out, as it does for Andorra la Vella, The Valley, Kingstown and Road Town: such a row stays
  at the town's centre, marked.
- A postal code column with no town and no country, where no code is found, now says "No postal code was found".
- Tests: `test/unit/c284-postal-code-letters.test.mjs`. Four expected messages in the `c231` test follow the new one.

### Fixed: a currency shown by one of Excel's built-in formats was not seen (c279)

**If your workbook shows one currency through a built-in currency or accounting format and another currency on other
rows, the money totals are now gone and one line says why, where the file carries that format's text.** Before, the
figures were added together with no warning.

- Not every file carries that text. Where a built-in format (a number below 164, such as the accounting format 44) has
  none in the file, it is not read, as before, and the file needs a `Currency` column.
- The sign read is the one written when the file was saved. If your computer shows another sign, a `Currency` column puts
  it right.
- A file in one currency has the same figures as before. No score, damage rate or downtime changes.
- The hint in the upload box says more plainly that the currency column counts where it and a format disagree.
- Tests: `test/unit/c267-excel-formats.test.mjs`.

### Added: a note where river flooding reads lower than Today (c039)

Today's river flood map and the future maps come from different model runs, and in 25 of the 37 IPCC land regions counted
under RCP8.5 (28 under RCP4.5) the average flood is shallower in the 2030 map than in the 1980 one. The cause is not known.
A future view that reads lower than Today in depth, score or damage (to 3 decimals of a percent) now says that the runs
differ and that the fall is not to be read as less risk from the climate. The river flood limits and the methodology say
the same. The limit on small rivers also says that global river flood maps often disagree on where floods reach, and to
check the national or local flood map. The hazard PDF's star footnote is reworded to cover the note. No depth, score,
damage or downtime has changed.

### Changed: the limits say that the heat figure counts people's lost time, not equipment (c253)

No figure, score, band or field changes.

- A new limit, printed with the others and in the extreme heat PDF: working days lost to heat leave out equipment that
  stops or runs below its rating in heat, and power output lost to warm cooling water or low water. The limit names
  power stations, data centres, substations and process plant: for them the figure is not a measure of the heat risk to
  the equipment. METHODOLOGY sections 5 and 7 explain it.
- Removed an unused setting, `cooling`, from the data centre class in `src/impacts.js`. Nothing read it, so there is no
  effect.
- Tests: the pinned number of limits goes from 14 to 15.

### Changed: postal code and `Street 1` columns are read, and an address not found can go to a district's centre (c231)

**A file without coordinates can now place some assets elsewhere, so their figures change, and can leave some unplaced
that were placed before.** No score, band, curve, constant or tool definition changes. These rules are AFC's own
(`docs/METHODOLOGY.md`, section 2).

- **The names.** Where no other column gives the address, the upload box reads `Street 1`, `Street1`, `Postal code`,
  `Post code`, `Zip code`, `Zipcode` or `PostalCode` (OED), in that order. A column with no filled cell is not taken, but
  one filled cell is enough. An address column is read before any of these seven names; between `Address` and `Postcode`
  or `Zip`, the one that stands first is read. This replaces the line under c196 below that `Postal code`, `Post code`,
  `Street 1` and `Street1` "are still not read".
- **Postal codes,** from one of these columns or from a `Zip` or `Postcode` column, are used only through a match that
  the service itself calls a postal code. `1012 AB` under `Postcode` was placed at a house in Alberta and is now not
  located.
- **A postal code with no town and no country** is located if the code the service returns has a letter and a digit and
  is found in one country only. So `SW1A 1AA` is located again; `75008` is still not.
- **Address not found.** The town alone is looked up, also where the search for the address gave nothing or only a
  region. Where the town is a city, town or village, or a district that the service calls a suburb, neighbourhood,
  quarter, subdivision or city district, its centre is used and the result says "address not found"
  ("district centre (address not found)" for a district).
- **The country.** A search is limited to the country given only where the service files places under that country's
  code, and the town is then searched in that country. The country column is read as a country: two letters that are a
  country's code are searched there, even where they are also a state's (`CA` is Canada, `IN` is India). For a country
  filed under another code, such as Hong Kong or Puerto Rico, the country is searched as a word, with one search fewer.
- **Rows with coordinates** are placed by them, as before. A code from one of the new columns now shows as their address
  in the result and the downloads, and names a row that has no name.
- **Searches:** still at most three an address. A row from one of the new columns can need up to three, where its town
  alone was searched before. The upload box now says "about one to four seconds each" and shows the longer waiting time,
  and says when rows are placed by postal code.

**By kind of town: what is lost.** A row located before, and right or roughly right, that can now be not located or move
more than 30 km:

1. The town alone is a county, a road, an airport, a station, a building or anything else that is no settlement or
   district, and the address or code is not found: not located. `Athens` given as `EL` is one of these: it was placed at
   a shop.
2. A street that fits several places about equally well, none in or near the town: not located, where a file whose
   address column was not read got the town's centre (`Jefferson Avenue` in Newport). The same now holds, in any file,
   where the matches name the town in another language: an `Address` row in `München` with two far-apart matches that
   both say Munich was put at the town's centre, marked, and is now not located.
3. A street found only in another place of the town's name, or of a longer form of it: the row goes there, which can be
   in another country (a street of Richmond, California, for Richmond, `CA`). A match that is itself a city, town or
   village is not checked.
4. The town is not in the country given, the service holds that country, and the address is not found or its match does
   not name the town: the row is not located (`Belfast` given as Ireland; not Hong Kong) or, where that country has
   another place of the town's name, is put there, marked "address not found" (`Walgrove Avenue`, Venice, `CA` was
   placed in Los Angeles and now goes to a hamlet in Alberta). A state's letters that are also a country's code count
   as the country: Atlanta, given as `GA` (Gabon), with an address that is not found, was at the city's centre and is now
   not located.
5. One of the added searches fails: "didn't respond", where one search was made before.
6. A `Zip` or `Postcode` cell that is no postal code, or whose code the service does not hold: before, whatever the text
   found was used. Now the row goes to its town's centre, marked, or is not located where the town gives no centre or
   there is no town. The earlier point can have been right, where the cell holds a street.

- **Not caught:** the centre is that of the place the town's name alone gives. `Kingston`, UK, with an address that is
  not found, goes to a parish in Devon, marked.
- Tests: `test/unit/c231-postal-code.test.mjs`. Expected values in the `c175`, `c196`, `c216` and `c230` tests follow the
  new rules.

### Fixed: the fire weather ratio prints as stored, and five wildfire texts are clearer (c144)

**A fire weather ratio just under 1.5 no longer prints as "x1.5", the figure that raises a wildfire score.** The note
printed the change in fire weather days to one decimal, rounded to the nearest, so 1.46 read as "x1.5" at a site that
was not raised (Jakarta in the sample, 2100 under SSP2-4.5 and RCP4.5). The column in the wildfire PDF was also rounded
to one decimal, by another route, and could differ from the note: 2.6 beside "x2.7" for London under SSP5-8.5 in 2100.
Both now print two decimals, the precision the ratio is stored to.

- The method text says "the burnt share of the land within about 25 km" in place of "25 km burned fraction".
- The scenario text and the wildfire map's caption no longer describe a rule for sites without fire weather data: no
  shipped square lacks it. METHODOLOGY section 4 keeps the rule for people who build their own grids.
- The METHODOLOGY data table gives the resolution of the fire weather data as "2.5 degree, interpolated", in place of
  "0.25 degree".
- The METHODOLOGY note on fire near cities says that "homes and other buildings" burnt.
- No score, band, damage or money figure changes.
- Tests: `test/unit/c144-wildfire-words.test.mjs`. It replaces the three pinned hashes of the wildfire map replies in
  `test/unit.mjs` with a test of the rule. The pinned scenario text of the wildfire PDF, in c166's test, loses the
  deleted sentence, and two tests print the ratio to two decimals.

### Documented: metres of sea level rise do not show how often an extreme level is reached (c271)

Words only. No score, band, damage, downtime or money figure changes, and no field is added. The limit on the local sea
level rise gains a sentence: the metres do not show how much more often an extreme sea level will be reached.
METHODOLOGY section 7 gives a published example, Galveston and Cape Town (Hermans et al. 2023,
doi:10.5285/6b33327d0d0d4bcca872b431279086db), and says that a low factor is not a low risk.

### Changed: the method pages of the portfolio PDF are set a little closer (c270)

**The pages of the portfolio PDF on method, sources and limits now have slightly less space between their lines.** No
word, score, figure, page title or type size changes, and every line breaks at the same word as before.

- The space added to the type size from line to line goes from 3 points to 2.2, on those pages only. The pages before
  them and the hazard PDFs are as they were.
- The PDF of the 12 sample assets keeps 8 pages, with room at the time for 14 more one-line limits on page 8 (3 before).
  With all 12 assets flagged by the 90 m river map's note, it goes from 9 pages (since the wildfire limit was added, also
  unreleased) to 8, with room at the time for 9 more.
- Tests: `test/unit/c270-method-page-room.test.mjs`. c220's page check reads the usual 7 or 8 pages again.

### Added: the damage curves as one open file (c240)

- `docs/damage-curves.json` lists every curve and constant used for damage, downtime and working days lost, with source,
  licence and AFC's changes. No result changes.
- A test keeps its values equal to the code. METHODOLOGY no longer says that the care home wind multipliers are unread, and
  DATA-LICENCES gains two methods already in use.

### Fixed: a currency shown only by an Excel cell's number format was not seen (c267)

**If the upload box can see two currencies in your workbook's cell formats, such as € on one row and $ on another, the
money totals are now gone and one line says why.** Before, the cells arrived as plain numbers and were added together.

- What is read: the currency sign or code that a custom number format names, for a value or revenue held as a number.
  Only the upload box reads it, from an .xlsx file, and it passes on a sign or code, never the format's text.
- What is not read, so such a file needs a `Currency` column: a format with a condition in it; a sign or code written in
  one piece with other words, such as `0.0,," £m"` or `#,##0" USD per year"`; and a sign that AFC's table does not hold.
  Excel's built-in formats (format numbers below 164) were not read at first; see c279.
- Where the format and the currency column cannot be the same currency, the column counts. Where they share one, as with
  `$` in the column and `CAD` in the format, the narrower of the two counts.
- A file in one currency has the same figures as before.
- A figure written `SR 1,200 $` or `SRs $1,200` is now read as two currencies, the Saudi riyal or Seychelles rupee and a
  dollar. Before, it was read as Surinamese dollars.
- No score, damage rate or downtime changes.
- Tests: `test/unit/c267-excel-formats.test.mjs`.

### Fixed: the last words beside a map were cut on some hazard PDFs (c208)

**The last words of the notes beside the map are no longer cut on page 3 of some wildfire and tropical cyclone PDFs.**
Before, where that text was too long for the page, the last line kept ended in "..." and the rest was left out, such as
"screening only.". This could happen on the wildfire PDF of a densely populated site where fire weather raises the
score, and on the cyclone PDF of an asset with a long name in capital letters.

- The lines of that column are now set slightly closer, on such a page only: the space added to the type size goes from
  3 points to 2.5, or to 2. Type sizes and the map stay as they were.
- No figure, score, wording or page count changes.

### Changed: five sets of words on what the damage figures rest on (c199)

No figure, score, band or field changes.

- **Wildfire damage** is no longer said to come from a published curve. It is one loss rate, 11%, that AFC assumes. The
  server's instructions to chat clients (`src/tool.js`) are not changed yet.
- **Heat.** The method text and the extreme heat text now say that AFC uses Foster et al.'s curve for moderate work and
  shifts it for light and heavy work. Three small corrections in METHODOLOGY section 5.
- **A new limit on wildfire.** The score rests on how much land burns, not on how often buildings burn. The damage summed
  over the eastern United States, and over Kansas, Oklahoma and Texas, is far above recorded building losses. METHODOLOGY
  section 7 gives the comparison for all seven regions, in four groups.
- **Flood damage without defences.** The texts now name where it is printed: the card's asset detail, the Excel Impacts
  sheet and the flood PDFs. They used to say all the downloads. METHODOLOGY section 5 also says which of the JRC classes
  leave out gardens and which leave out vehicles.
- **A note on an earlier entry.** The change merged under the title "Wildfire: correct the source of the 11% and stop
  scaling fuel-limited landscapes by fire weather" (c021) corrected the credit only. The scaling of wildfire by fire
  weather days is unchanged.
- Tests: `test/unit/c199-damage-words.test.mjs`. Expected values changed to follow this: the basis sentence in c036's
  test, and thirteen limits to fourteen, with the places that move with them, in `test/unit.mjs` and the c033, c064, c103,
  c106, c149, c209 and c242 tests.

### Fixed: values in different currencies were added together with no warning (c257)

**If the engine can see that your file holds more than one currency, the money totals are now gone, and one line says
why.** Where no single currency fits all the values and revenues of the located assets, there is no total value or revenue,
no damage, loss or present value added across assets, no value-weighted share and no largest event loss. The line names the
currencies found, in the answer and in the CSV, Excel, PDF and ZIP. Before, a value in pounds and one in yen were added as
if they were the same money, and the yen figure then set every share. A file whose revenues alone differ lost its value
totals too at first; see c265.

- Nothing is converted. Each asset keeps its own figures, except that one with a value and a revenue that no single
  currency fits has no annual loss or present value in money.
- The currency is read from the mark beside a figure ("GBP 1,000,000", "£1,000,000") or from a `Currency`,
  `Currency code` or `LocCurrency` column, which the upload box now reads. Write a code or a sign in the column, such as
  GBP or £. A mark that several currencies share, such as $ or kr, conflicts only with a currency that does not use it.
- A currency shown only by an Excel cell's number format was not read at first; see c267.
- Three optional keys are new: `summary.mixed` (the `currencies` found and the number of `assets` with a value and a revenue
  that no single currency fits), present only for a mixed file; and `value_currency` and `revenue_currency` on an asset,
  the currency of each figure, present only where a mark was given.
- A mixed file with no marks and no currency column is still added up, as are mixed figures given in chat as plain numbers.
  Give every figure in one currency.
- No score, damage rate or downtime changes, and a file in one currency, or with no marks, has the same figures as before.
- Tests: `test/unit/c257-mixed-currencies.test.mjs`. `c157-oed-headers.test.mjs` follows the new column and drops the words
  "LocCurrency is not read"; `c187`, `c196` and `c214` pass the upload box's new helpers, with no expected figure changed.

### Documented: every reference in the methodology can be opened (c188)

Six lines of METHODOLOGY's reference list had no DOI or address. Each now has one, with a line of its own for each FEMA manual, IFRS S2 and the two
TCFD documents, and `DATA-LICENCES.md` gives the same ones. The IBTrACS line also gains its article's DOI. A test fails if a reference line is added
without one. Documents and one test only: nothing the tool returns changes.

### Fixed: cyclone damage uses the paper's own country lists for the North and South Indian Ocean regions (c250)

**Warning: cyclone damage, downtime and value at risk change in the places below, and so does the 1-in-100 and 1-in-200
event damage where that wind is above the damage threshold.** Scores and winds do not change. "Up to" is the exact limit
for damage, reached at winds just above the threshold. Figures are expected annual damage today, in % of value, for an
office. Downtime can rise by more: at Mamoudzou given as France it goes from 0.0046 to 0.152 days a year, 33 times.

- **Up to 6.6 times as high in Iran, Somalia (with Somaliland), Saudi Arabia and the United Arab Emirates.** Chabahar goes
  from 0.0069 to 0.042, Bosaso from 0.0011 to 0.0072, and Fujairah, given with its country, from 0.00010 to 0.00065. No
  Saudi town tried has damage.
- **Up to 31.6 times in Malawi, Zimbabwe and Eswatini,** from very small figures: Nsanje 0.0000057 to 0.00018, Chipinge
  0.000019 to 0.00059, Siteki 0.00024 to 0.0074. These are inland, where STORM's authors say its winds may be too high.
- **Up to 31.6 times in Mayotte, where the country given or found is France or the map square has none.** Mamoudzou goes
  from 0.0055 to 0.141, the figure it already had by coordinates.
- **Up to 7.5 times in North Korea,** which the paper does not list and which now takes its global fit. Wonsan goes from
  0.0018 to 0.013.
- **Lower in Reunion, where the country was given by its code, RE.** Saint-Denis goes from 1.63 to 0.073, the figure it
  already had by coordinates.
- 26 more countries of the paper's two lists change region, as do Seychelles, Singapore and Brunei, which it does not
  list. Today's modelled cyclone wind is not above the damage threshold in any map square that carries their code, so
  today's damage stays at zero. (Singapore has no map square of its own. It lies outside the modelled cyclone basins.) In
  places such as Djibouti, Mali, Bhutan and Mongolia the 1-in-1000-year wind is close to the threshold, so a future view
  may show a very small figure.
- **Not changed:** the Caribbean, the Americas and Oceania, where the engine still differs from the paper for 23 places
  and for some territories. METHODOLOGY section 5 names them and says why. Oceania has changed since: see c292. 17 places
  are left.

### Changed: the method text says what the screening leaves out (c106)

Words only. No score, band, damage, downtime or money figure moves, and no field or column is renamed.

- **The asset's own losses only.** Damage, downtime and value at risk do not include losses at suppliers, customers,
  utilities or other sites, or from a cut access road, power or water supply. A new limit (printed in the river,
  coastal, cyclone and wildfire PDFs), a sentence after the value at risk formula, and the text report say so.
- **Hazards not screened.** A new limit names hail, extreme cold, landslides, ground movement under the building
  (shrink-swell clay, mining, sinkholes), surface water and groundwater flooding, and extratropical windstorms. No
  hazard PDF prints it: its tag is `"portfolio"`, for a limit about the whole screening. The limits go from 11 to 13.
- **Rainfall.** The scenario text (card, method page, Excel, portfolio and rainfall PDFs) says that the wettest 5 days
  do not measure short downpours, that research points to those increasing and the tool does not estimate that, and
  that the change in the wettest 5 days may read low. The README says the same. METHODOLOGY section 7 gives the figures
  (Seneviratne et al. 2021, doi:10.1017/9781009157896.013; Kahana et al. 2024, doi:10.3389/fclim.2024.1419704; Kendon
  et al. 2019, doi:10.1038/s41467-019-09776-9).
- **Portfolio percentages.** METHODOLOGY section 2 says that they are value-weighted means over the located assets.

### Added: licences of four benchmark sources (c247)

Documents only. `DATA-LICENCES.md` lists the terms and credits of four sources AFC may check the engine against: climate normals of
Canada, fire perimeters of British Columbia, and station normals and design wind speeds of Taiwan. None is in the engine or its tiles.
No score, damage, downtime or tool text changes.

### Documented: the methodology says that global river flood maps differ widely (c212)

METHODOLOGY section 7 now says that published comparisons of global river flood maps find low agreement on where floods
reach, that those studies used an earlier JRC map than the 90 m one AFC reads from the release that binds the tiles, and that
a user should check the national or local flood map where a decision rests on the river flood result. Three references are
added. Documents only: no score, figure or text that the tool returns changes.

### Added: the text answers and the portfolio PDF say where a higher scenario scores lower (c178)

A hazard can score lower under a higher scenario than under the next lower one, because scores follow the data. The card,
the CSV, the Excel workbook and the hazard PDFs say so in a note. The text report, the short summary (also returned as
`text` by `POST /api/screen`) and the portfolio PDF's "Assets and scores" page now carry one line for the whole list: how
many located assets have such a note, up to five names, and those whose overall score is lower too. No score, figure,
order or JSON field changes.

- Where no asset could be located, the short summary no longer prints view lines with nothing after the colon, and the
  text report says so in one sentence in place of a table of zeros (c174).
- Tests: `test/unit/c178-order-line.test.mjs`. One line of `c162-text-summary.test.mjs` follows the text report's new
  form for a list with nothing located.

### Added: the methodology says what was checked about the drought index, and what a high score in dry land means (c236)

METHODOLOGY section 6 says that, averaged over IPCC regions, the drought index falls in all 16 regions AR6 pools as drying at 2 C of
warming, that it also falls in 14 of the other 28, and that this checks direction and not size. Section 7 says that most land in the top
drought band in 2050 under SSP2-4.5 is dry already and that the engine's rainfall rises on about three quarters of the band's land, so a
high score in dry land does not mean less rain. Two references are added. Documents only: no score, band, figure or text that the tool
returns changes.

### Documented: what the asset value should include (c187)

No number changes. The upload box, the README, the support page and the text for chat clients say that the damage share is
applied to the whole value given, and what the flood and wind curves were made for. METHODOLOGY section 5 gives the sources.

### Changed: sea level rise is shown and scored, not counted in the overall score (c243)

**Warning: overall scores at coastal sites can fall by one band in 2030, 2050 and 2100.** Nothing changes for today. If
you reported an overall score that sea level rise alone had set, the same site now reads one band lower. The hazard data
have not changed. Sea level rise read the same flood map as coastal flooding, with lower cuts. The number of assets, and
the share of value, at High or above can fall too, where the mapped water is under 0.5 m deep (4 High to 3 Medium): none
in the sample, 3 of the 47 public coastal benchmark sites. A lower overall score is not a finding that the site is safer
from the sea: the coastal flood map can miss low built-up coasts, a wet square can be too shallow, and a coastal city
sinking faster than modelled can flood sooner and deeper than shown. Check the national or local flood map.

- **In the 12 sample sites,** 10 of 216 future views change, all at the Rotterdam port warehouse: 3 Medium to 2 Low in
  2030 in every scenario, and in 2050 and 2100 under SSP1-2.6 and RCP2.6. Jakarta stays 5 Very high in every view and has
  one hazard fewer at High or above. The sample portfolio was read on the maps that ship with the server, without the
  90 m river maps, whose river flood scores can differ at a site.
- **At the 47 sites of the 49 public coastal benchmark cases,** read on the same maps, 7 sites fall in 89 of 846 future
  views: 44 from 4 to 3 (Kingston Seymour, Mablethorpe and Skegness), 40 from 3 to 2 (Tynemouth, San Diego's Santa Fe
  Depot and San Francisco's Coit Tower) and 5 from 2 to 1 (San Francisco's Transamerica Pyramid). 12 of the 47 have one
  hazard fewer at High or above. At Mablethorpe and Skegness the map reads 0.1 m today, where Environment Agency sea
  levels and ground heights give at least 1.1 m and 1.0 m without the defences, so Medium is probably too low there; at
  Kingston Seymour the map also reads shallower than they give (0.1 m against at least 0.2 m; methodology, section 7).
  At the four sites that fall from 3 to 2 or from 2 to 1, AFC's reviewed checks expect no flood water today.
- A fall is never more than one band. The sea level rise row, its score, its text and the local rise in metres are
  unchanged. Coastal flooding still reads the future maps, which include sea level rise.
- **Values of the result that change:** `overall[h].score`, `.chronic`, `.drivers` and `.high_count`, the portfolio
  counts and `high_hazards_2050_ssp585`. `summary.by_horizon[h].top_hazards` can hold five entries where it held four,
  and `indicator: true` now also appears on sea level rise. No field is added, removed or renamed. A scenario-order note
  on another hazard can now add that the overall score is lower too (2 of the 47 sites).
- **Order.** Five lists follow the overall score and can change order. Four read 2050 under SSP5-8.5: which assets get
  maps and PDFs in the ZIP, "Highest in 2050" in the short summary, the first 12 in the text report's "Why" list and the
  portfolio PDF's "Most exposed assets". The fifth is the card's table when sorted by Overall, which breaks ties by the
  count at High or above, in any future view. The asset the card opens with can change too.
- **Words.** Where an output called the sea level score a change from 1995-2014, it now says what it is. "No hazard above
  Low" reads "no counted hazard above Low" ("none counted above Low" in the text report's table). The hazard tables say
  that temperature rise, too, is not counted. The README's limit on a Very low coastal score now says that a wet square
  can be too shallow. The card's file differs.
- No damage, downtime, value at risk or tool definition changes.
- Tests: `test/unit/c243-sea-level-indicator.test.mjs`. Expected values changed to follow this: in `test/unit.mjs`, two
  indicators where there was one, a High count of 3 where sea level rise 4 made it 4, and the sea level wording of the
  no-Today cell and map; c042's before-and-after table is now computed with temperature rise alone left out, so its
  figures are as published; the sentences on the overall score, also in c162's and c186's tests; and the README sentence
  on a Very low coastal score, in c149's test.

### Documented: how STORM's winds reach an asset, and other corrections to the documents (c189)

Words only: no score, figure, card, download or tool text changes.

- METHODOLOGY said that STORM's cyclone winds are interpolated to the asset. An asset reads one 0.1 degree STORM pixel, the one
  kept at the nearest 0.25 degree grid point. The text and the data table now say so.
- The 12 sample assets are on five continents, not six (METHODOLOGY, README).
- The README says that the ChatGPT app is in the directory.
- Clearer words: North America's shallow flood damage (section 5), when open sea is drawn grey-blue (section 2), which
  storage and distribution texts set a class (section 7) and the dates of c216's change (section 7). c182's and c205's
  entries below name a few more cases.

### Changed: the coastal limits say that a wet square can be too shallow, and four lines are corrected (c242)

Words only: no depth, score, damage, downtime or money figure changes, and there is no new field.

- The coastal limit and the text report say that a wet square on the 1 km map can be too shallow. The limit also says that a mapped depth of
  more than 1 cm and under 15 cm is stored as 0.1 m and scores Medium.
- A coastal square with no value has its own text, as river squares have. It still scores Very low by default.
- The limits say how the coastal protection standard is chosen, that the local sea level rise is a smoothed value from a 1 degree grid, and that
  the coastal maps were made with an earlier projection.
- METHODOLOGY: "Nobody has shown the zeros outside the United States to be wrong" was no longer true and is gone. The sea level grid is 1 degree
  at source, not 0.25. Jakarta's damage is "not checked", not "consistent". `build_flopros.py`'s docstring no longer says that only sea cells are
  filled, and METHODOLOGY's line on it is cut to match. Section 7 has two dated tables of coastal checks.
- Tests: the pins in the c149 and c064 tests that held the old coastal strings now hold the new ones.

### Fixed: the 11% wildfire loss given fire is credited to AFC, not to the USDA Forest Service (c021)

Since version 2.0.0 the method text, the source lists and the exports credited the 11% loss given fire to the USDA
Forest Service's Wildfire Risk to Communities response function. That credit was wrong: the function rates loss by
flame length, from 10 to 100, and none of its values is 11%. AFC's notes get from it to 11% only with a factor of
AFC's own that has no source. The 11% is AFC's screening assumption, and the texts now say so. The engine uses no
Forest Service data, so the product leaves the source lists and `DATA-LICENCES.md`. METHODOLOGY section 5 explains
the figure. No figure, score or band changes.

### Added: a 1-in-200 event damage beside the 1-in-100, in the files and the text report (c085)

No existing figure changes: every score, annual damage, depth, wind, downtime and present value is as before.

- **What it is.** The damage at the 1-in-200-year river or coastal flood depth, or cyclone wind, at the asset, after
  flood protection, as a share of value: the worst of the three, never their sum. It is one event at one asset, not a
  portfolio's 1-in-200 loss. It is indicative and not validated.
- **New fields** in the full result: `dr200_pct` for river flood, coastal flood and cyclone, and `tail_200_pct`.
- **New columns.** CSV: "Damage % in a 1-in-200 event after flood protection, to two significant figures (...)", last
  before "Notes". Excel: "Damage % in a 1-in-200 event at this asset, ..." on the Impacts sheet, last before "Notes", and
  "1-in-200 event damage % today, ..." at the far right of "Value at risk". "Notes" is one column further right in the CSV
  and on Impacts. The text report's asset table has one more column after the 1-in-100 event damage, and a sentence under
  it on what a 0 can mean.
- **Printed** to two significant figures, and never below the 1-in-100 figure beside it: there the 1-in-100's printed
  value is shown.
- **The 1 km maps have no 200-year map,** so the depth is read between the 100 and 1000-year maps. The 90 m river map
  has one.
- **Zeros.** A flood damage of 0 can mean that the map is dry at the asset, or that the protection standard is that
  return period or higher. It does not mean the asset cannot flood. An event rarer than the standard is counted as if
  the defences were not there, and the standard is one figure for a region.
- **What a client will see.** In the sample portfolio the Jakarta warehouse's coastal flood reads 0 at 1 in 100 and 35%
  at 1 in 200 today (standard 100 years). Rotterdam stays 0: the map is dry at its point.
- The card and the PDFs do not show the new figure. The method text in the card and the portfolio PDF says what it is.
- Tests: `test/unit/c085-event-200.test.mjs`; the pinned headers in `test/unit.mjs` and
  `test/unit/c036-exports-wording.test.mjs` now include the new columns.

### Fixed: a file with an Activity or Occupancy column was screened as offices (c196)

The upload box did not read a type column headed `Activity`, `Occupancy type`, `Building type`, `Line of business` or
`Occupancy`, so every asset in such a file was screened as an office. It now reads these five names. No score, curve,
constant, address search or tool definition changes.

- **What moves.** A file with one of the five headers and no other type column is now screened by its own types, and its
  damage, downtime and operations lost can differ greatly from an earlier screening of the same file. For example, at a
  10% cyclone loss the share of operations lost for a home is 50 times an office's (wind multipliers 0.5 and 0.1, output
  recapture 0 and 0.9, `src/impacts.js`). A file whose type was already read, or that has none of the five headers, is
  screened as before.
- **The names, in this order,** and only where no other column and no `OccupancyCode` gave the type: `Activity`,
  `Occupancy type`, `Building type`, `Line of business`, `Occupancy`. A column is read only when more than half of its
  filled cells are words: two letters in a row, and not written as a percentage. So an `Occupancy` column that holds the
  share let is passed over. The order and the one half are AFC's own choices.
- **Words that are not a use.** A column of words that are not the building's use can give a wrong class; the upload box
  shows which column gave the type; rename the header or add a `Type` column. Words that match no class are screened as
  the office, marked "type not recognised".
- **The upload box says what it did not read:** the columns not read; a line when no type column was read, naming any
  column passed over; and, for a `BuildingTIV` file, that the value of a location on more than one row is added each time.
  The result's summary names the columns not read too. The downloads do not.
- **Address columns headed `Postal code`, `Post code`, `Street 1` or `Street1`** are still not read; they are now named
  as not read.
- **`CNH`** (the renminbi traded offshore) is read as a currency code again: `CNH 1,200,000` had given no figure since
  c216. It is not an ISO 4217 code, so AFC's own list adds it.
- Tests: `test/unit/c196-column-names.test.mjs`. In `c216-currency-codes.test.mjs` the `CNH` row now wants the figure.

### Changed: what is shown and said where the 90 m river depth is not relied on (c220)

Nothing changes until the 90 m tiles are bound to the Worker. No score, depth, damage, downtime or money figure changes,
with the tiles or without them. The card's file differs, because it carries the new drawing code and words.

- **Squares.** A 90 m square whose depth rises too steeply to be relied on (c219), and is not the asset's own, is grey with
  a line through it, on the card and on the still maps. No depth is printed for it. Its popup and legend say that it still
  counts as flooding nearby, inside the dashed line, and the caption says which grey squares count. A square that is dry in
  a view is drawn dry. In the flood window's `mask` it has the value 8.
- **Text answers.** The text report, the short summary and the portfolio PDF's method pages carry one line for the whole
  list: how many assets, which ones (up to five of each kind), that AFC does not rely on the depth, what was done, and that
  the reading may be real, so the national or local flood map should be checked. Page 1 of the portfolio PDF has a short
  pointer to it.
- **An asset on water.** Where leaving a neighbouring cell out lowers a depth at any of the seven return periods, a note on
  the river flood score says so. Where the asset's own square is next to a marked square, its own-square line now says
  "the deepest of the unmarked squares next to it".
- **One sentence.** The reason for keeping the 1 km map now says "reads deep water here or next to it".
- Tests: `test/unit/c220-caught-cells.test.mjs`. One expected sentence in `c219-depth-jump.test.mjs` follows the new
  wording.

### Fixed: an address could be placed in another town with no warning (c230)

The address search took the heaviest match OpenStreetMap Nominatim gave and never compared it with the town in the row.
`2108, Boston` (02108 without its zero) was placed at a house in Baltimore, about 577 km away, with the label "address".
Where the row names a town, a street, house or postal code match is now used only if its own address names that town, in
full or in a longer form, or it lies inside the town's box on OpenStreetMap or within 30 km of the box. These rules and
the 30 km are AFC's own choices (`docs/METHODOLOGY.md`, section 2). Nothing changes for an asset with coordinates, and no
score, band, curve, constant or tool definition changes. An asset that now gets another place gets that place's figures.

- **Placed at the town's centre**, marked "city centre (address not found)" (or town or village centre): `2108` in Boston
  (was Baltimore), and `100 Main Street` in Washington (was Montpelier, Vermont). The summary says the address was not
  found there.
- **Not located now:** `100 Main Street` in Portland (was Westbrook, Maine), because Portland is in Oregon or Maine and the
  match names neither; and a postal code with no town and no country, such as `75008` (was Paris; Estonia has it too).
- **Located now**, not before: `2903` in Providence and `350 Fifth Avenue` in New York (both at the centre), and
  `Avinguda del Port` in Valencia (the street), as in `samples/sample-with-addresses.csv`.
- **Still not located, as before:** where the search gives several places that fit about equally well, all with the
  town's name or a longer form of it and none in or near the town, as `Jefferson Avenue` in Newport (roads in Newport,
  New Hampshire and Newport, Tennessee, while `Newport` alone is read as Rhode Island).
- **Right before and lost:** a right address is not located where the town's name fits two places and the match names
  neither (a road in Tigard given with the town Portland), and a full postal code alone (`SW1A 1AA`) now needs the country
  or the town. A right address that does not name its town would also go to a centre or not be located if it is far
  outside the town, if the town alone is read as another place of that name, or if the town is not found or is found
  only as a region that the match is not in or near.
- **Not caught:** a wrong match within 30 km of the town's box (`Bahnhofstrasse 45` in Dielsdorf is still found in a
  village 4.6 km away), or one in another place with the same name as the town or a longer form of it, however far away.
  A town written only in the address text is not checked.
- **Searches:** a row may need one more, for the town alone, so at most three an address and 75 a screening (before: 50),
  one a second. The limit of 25 addresses a screening is unchanged.

### Changed: flood downtime is said to be the time to full restoration where the days are printed (c186)

Wording only. No score, band, depth, damage, downtime, operations lost or money figure changes, and no JSON field or
CSV column is renamed. The card's file differs, because it carries the new words.

- **The words.** Flood downtime is FEMA Hazus's time to full restoration (repair, drying out, permits and waiting for a
  contractor), not days closed: a building may be used, or trade, before then. The method text and `METHODOLOGY.md` said
  so in part; most places that print the days did not.
- **Method text** (card, Excel, both PDFs): says it, and says how it differs from days affected.
- **One shared sentence** in the text report, the short summary, the CSV, the ZIP's README and under the card's impacts
  table, where the figures have no method text beside them.
- **Labels.** Excel Impacts column H is now "Downtime days a year (floods: to full restoration)": a script that finds that
  column by its name needs the new one. The river and coastal flood PDFs say "Restoration days a year". The card's summary
  line, its flood rows, the portfolio PDF's asset table and the damage and disruption chart say so too. The chart's axis
  now names its two parts: downtime, and working days lost to heat.
- **`METHODOLOGY.md` section 5** gives two surveys of the July 2021 floods as comparisons (Guntu et al. 2026; Endendijk et
  al. 2023), not calibration. It no longer calls flood operations lost an upper central estimate: whether it is too high is
  not known. The hospital paragraph in section 7 now points there.
- Four small corrections in section 5's account of what the damage figures assume about the building.
- Tests: `test/unit/c186-downtime-wording.test.mjs`; one pinned header in `c036-exports-wording.test.mjs`.

### Fixed: the asset box printed operations lost under "Downtime a year" (c229)

The figure always held downtime and working days lost to heat together. It now has its own place, "Operations lost". No
figure changes. If you copied "N% of operations" into a report as the downtime share, correct its name.

### Changed: the 90 m river map is not relied on where its depth rises 6 m or more between the 10-year and 100-year flood (c219)

Nothing changes until the 90 m tiles are bound to the Worker. Until then every result is as before.

- **The rule.** Where the 90 m depth at an asset's cell rises 6.0 m or more (60 decimetres in the tile, after the depths
  are made non-decreasing) from the 10-year to the 100-year flood, the asset keeps the 1 km Aqueduct map.
  `region.river_map_reason` is `depth_jump`, and a note on its river flood score says that the 90 m map reads deep water
  there, that it may be real, and that the national or local flood map should be checked.
- **An asset on water.** Neighbouring cells with such a rise are left out. If any was left out and none of the others is
  wet, the asset keeps the 1 km map with the same note.
- **Near the asset.** Such a cell still counts as flooding within about 1 km (score 2), because that test uses no depth.
- **Whose rule.** The rule and the 6.0 m are AFC's own. Neither is published anywhere.
- **What they rest on.** One cell in Kinshasa (-4.32, 15.31) reads 0.7 m at 10 years and 8.8 m at 100, with neither of
  JRC's flags. JRC warns that very high depths may come from limits of its modelling. JRC's spurious-depth mask covers
  only channels under 3,000 km2.
- **What the rule does not show.** It does not show that a caught depth is wrong. A rise that large may be real in some
  valleys, AFC has not tested the rule against gauges in confined reaches, and the 1 km map may read too low, or dry, at
  such a cell. A cell that is very deep at both floods, or that jumps only at 200 or 500 years, is not caught, and its
  deeper figures still enter the damage and can set a future score.
- **Gauges.** At eleven river gauges on rivers over 500 km2 the level rises 0.43 to 2.59 m between the two floods
  (Flynn 2008, Tables 1 and 5). All are in New Hampshire and none is described as a confined reach.
- **How many cells.** In a sample of 72 of JRC's 271 source files, 0.54% of flooded land cells with no flag rise 6 m or
  more (48,748 of 9,091,147).
- Tests: `test/unit/c219-depth-jump.test.mjs`. No existing test or pinned value changed.

### Fixed: the demo embedded on a website says what to do when a download does not start (c218)

Where `/demo` is shown in another site's frame that does not allow downloads, as on AFC's own web page, the download
buttons did nothing and said nothing. In any frame the demo now shows one line under them: "If a download does not start
here, copy this address into a new browser tab and download from there:", then the demo's address as text. On the upload
screen the line sits under the template CSV link.

- **An address, not a link.** By the HTML standard a tab opened from such a frame keeps the frame's restrictions, so its
  downloads would fail too. A tab the visitor opens by hand has none (the standard's popup sandboxing flag set starts
  empty, and "determine the creation sandboxing flags" gives a top-level tab only those).
- **Where it shows.** Only at `/demo` in a frame. That includes a frame which does allow downloads, where it is not
  needed: the page cannot read its frame's list.
- **What does not change.** The assistants' cards, the saved report, every score, export file and tool definition. The
  download buttons stay as they were.

### Fixed: multiples such as "12 mdr kr" were read as plain numbers (c216)

Any three letters the reader did not know were taken for a currency code, so "12 mdr kr" (12 milliard kroner) was read as
12, with no warning. Three letters are now a currency code only if they are on the JavaScript runtime's own list of ISO
4217 codes or on AFC's own list (`src/sums.js`). A negative value or revenue gives no figure, where before it lowered a
portfolio's totals. The CSV, Excel, PDF and ZIP now say when a figure was not read, in the words the text answer uses. No
score, band, curve, constant or tool definition changes, and with nothing unread every download is as before.

- **Multiples and other words now give no figure:** `1200 eFt`, `12 MFt`, `1200 bin TL`, `1200 mii lei`, `12 mdr kr`,
  `1.5 mjd`, `1200 thd`, `1200 xyz` and `Skr 1200` (no source was found for `Skr`).
- **Negative sums now give no figure and are named:** `-1200000`, `-5`, `-£5`, `£-5`, `−5`, `-1.2e+07`, and a negative
  number given as a number. That includes a negative net operating income, which the tool cannot use.
- **Read again, after c214 stopped reading them:** `1 200 000 Ft`, `CN¥1,200,000`, `SG$1,200,000`, `SR 1,200,000` and
  `GH₵1,200,000`. `Ft` is read in that spelling only: `1200 ft` and `1200 FT` (a length) and `12 M Ft` give no figure.
- **Names read as before, now because they are listed:** `RMB`, `NIS`, `NTD`, `STG`, `CFA`, `Dhs`, `KSh`, `TSh`, `USh`,
  `NKr`, `DKr`, `GGP`, `JEP`, `IMP`, `SFr`, `Afs`, `PRs`, `NRs`, `MRs`, `SRs`, `Rls`, `FBu`, `FRw`, `yen`, `won`, `lei`,
  `leu`, `lek`, `som`, `sum` and `hrn`.
- **Dollar marks read as before, now because they are listed:** `Can$`, `CDN$`, `Mex$`, `Bds$`, `Ber$`, `Arg$` and `Col$`,
  before or after the sum. Only the listed letters may stand before `$`, so `12 mdr$` gives no figure.
- **Codes in use that the runtime's list lacks, read as before because AFC's list adds them:** `CLF` (the Chilean Unidad de
  Fomento), `COU`, `MXV`, `UYI`, `UYW`, `VED`, `BOV`, `CHE`, `CHW`, `USN` and `CNH` (added by c196). Neither Node 22 nor
  Node 26 has any of them.
- **Also now give no figure, though read before:** `AUS$`, `Shs`, `Frs`, the unofficial codes `BDS` (without `$`),
  `CNT`, `KID`, `PRB`, `SLS` and `TVD`, and codes for metals and funds such as `XAU`. So do any other three letters that are
  neither a code on the runtime's list nor a name on AFC's.
- **Read as before:** codes on the list (`1,200,000 SEK`, `chf 1'200'000`), and `1.2e-07` or `1.2e−07`. `0`, `-0` and `-`
  are still not counted.
- **Some withdrawn codes now give no figure.** The runtime's list holds some and not others. On Node 26 it holds `HRK` and
  `BGN`, but not the older currencies the euro replaced (such as `DEM`, `FRF`, `ITL`, `ESP` and `NLG`), so
  `DEM 1,200,000`, read before, is now named as not read.
- **Still misread:** `12 lak` meant as 12 lakh is read as 12, because LAK is the Lao kip. `850.000` is still read as 850.
- **The downloads:** one row in the CSV, one paragraph on the workbook's Summary, one on page 1 of the PDF summary and one
  line in the ZIP's README. The hazard PDFs say nothing. `/api/export` takes an optional `unread`, which the card now sends.
- **The line** now ends "in full and above zero, like 12000000 or 1,200,000.50, and give revenue for a full year."
- The upload box uses the browser's list and the answer uses the server's, so an old browser can warn about a figure that
  is then read.
- **If you run such a file again,** its money figures (annual loss, present values, 1-in-100 event damage, the portfolio's
  totals and shares of value) will change or go. Where a figure goes, write it in full and above zero.
- Existing tests change: c214's `-5`, `-£5`, `£-5`, -5 as a number, `-1.2e+07` and `−5` now want no figure, and its two
  quoted lines have the new end.

### Added: insurers' Open Exposure Data (OED) files load with names, values and types (c157)

Insurers keep their locations in the Open Exposure Data format (OED 5.0.0, Oasis Loss Modelling Framework, CC0 1.0). The
upload box now reads these column names. No score, curve, constant or tool definition changes, and a file without them loads
as before.

| OED column | Fills | Before |
| --- | --- | --- |
| `LocName` | name | the street address, or "Asset 1", "Asset 2" |
| `LocNumber` | reference | empty |
| `CountryCode` | country | taken from the map |
| `BuildingTIV` | asset value | empty, so no money figures |
| `OccupancyCode` | asset type, in a file with no type column | the assumed office |

- **A new name never replaces another column.** It fills a field only where no other column gave it.
- **The value is the building sum insured.** `OtherTIV`, `ContentsTIV` and `BITIV` are not used, so money figures leave out
  contents and business interruption. `BITIV` is not read as revenue: OED does not say what its yearly amount measures.
  `LocCurrency` is not read, so keep one currency per file.
- **Repeated rows.** A location on more than one row is counted once for each row, so its value is added each time, as any
  repeated row is.
- **Two ways a country code can change a result.** A typed country comes before the map's, so where `CountryCode` disagrees
  with the map at the asset's point, the cyclone region or the flood curve's continent can change. And an address with no
  coordinates is looked up inside that country, so it can be placed somewhere else, or found at all.
- **The type from the code** reads, for example, "Industrial (OED 1154)", and damage, downtime and operations lost follow
  that class, which can differ a lot from the office figures. A code that is not in the table below is screened as the office
  and labelled "type not recognised". For API users, a row without a `type` may carry the code as `oed_occupancy`.

The table is AFC's own reading of OED's names, not Oasis's, and no loss data tests it. It maps 123 of OED's 217 codes:

| Class | OED codes | Count | What OED calls them |
| --- | --- | --- | --- |
| Hotel | 1053, 1115, 1116 | 3 | temporary lodging, hotels |
| Data centre | 2306 | 1 | data center |
| Warehouse and logistics | 1102, 1122 | 2 | wholesale trade, warehouse |
| Care and nursing home | 1107 | 1 | nursing home |
| Residential | 1050-1052, 1054-1058, 1070-1073 | 12 | dwellings, apartments, group housing |
| Industrial | 1150-1159, 1300-1303, 1305, 2000, 2050-2058, 2100-2111, 2150-2154, 2200-2208, 2250-2253, 2300-2305, 2350-2352, 2400-2404, 2450, 2460, 2461, 2500, 2505, 2510, 2515, 2520, 2521, 2530, 2541-2543, 2550, 2560, 2600, 2610-2613, 2760, 2780 | 91 | industry, utilities except telephone, plants, contractors, mines, refineries, wells, power, water, gas, port and airport systems |
| Agricultural | 1351, 1352, 1360, 1370, 2155, 2700 | 6 | agriculture, greenhouse, crops, livestock, wineries |
| Retail | 1101 | 1 | retail trade |
| Hospital | 1106 | 1 | hospital |
| Clinic and medical office | 1105 | 1 | health care services, not hospitals |
| Office | 1100, 1104, 1125, 1210 | 4 | general commercial, professional, banks, general government offices |

- **The weakest matches.** 1057 (Renter) stays residential, as the building is a dwelling whoever insures it, although OED
  says a renter's cover leaves out the structure. 1102 (wholesale trade) is read as a warehouse, 1100 (general commercial)
  as an office and 1157 (construction) as industrial.
- **The other 94 codes** include unknown, services, leisure, schools, religion, transport, marine cargo, pipelines and
  offshore.
- Tests: `test/unit/c157-oed-headers.test.mjs`. No existing test and no pinned value changes.

### Documented: the Foster et al. (2021) reference, and how hot days become working days lost (c141)

Documents only: no score, impact, value at risk or text that the tool returns changes.

- **Reference.** `docs/METHODOLOGY.md` gave doi:10.1007/s00484-021-02105-0 a title that is not the paper's. It now gives
  the paper's title, authors, volume 65 and pages 1215-1229.
- **Heat impact (section 5).** A new item sets out the chain as the code runs it, from hot days to a wet bulb globe
  temperature, to work lost, to money. It says that Foster et al. publish one curve, for one work rate, and that the light
  (35.6 C) and heavy (30.6 C) curves are AFC's shifts of it, and compares both shifts with published curves.
- **Section 2.** The sentence on figures that are put back on their grid now says which three of them set a score.
- **References.** Six are added: Brimicombe et al. (2023), Kong and Huber (2024), Lancet Countdown (2026), K. Parsons
  (2013), L. A. Parsons et al. (2021) and Vanos et al. (2020).
- **c132's entry** now names the phrase it meant: the one about c004's `notes` in c005's entry.

### Changed: the river flood squares follow the map the river score reads, at 90 m where it does (c053)

No score, depth, damage or downtime changes. Without the `FLOOD_JRC` binding, which is the state of the live server, the
card, its replies and every download read as before; the card's file differs, because it carries the new code.

- **With the binding**, where an asset's river flood score reads the 90 m JRC map, the river squares are now drawn from
  that map: 41 x 41 squares of about 90 m (about 3.8 km north to south) in the card, the hazard PDFs and the ZIP. Before,
  they stayed on the 1 km map, so a square could contradict the score above it. The asset's square and the dashed outline
  now give the scored band. Squares JRC marks as possibly spurious are grey; permanent water is not coloured in the card
  and grey-blue on the still maps.
- **Where the asset keeps the 1 km map**, the squares stay 1 km and the card and the map say why. If the score and the
  squares come from different maps (a read that failed, or a result screened before the switch), they say that too.
- **Future views** apply the change at the asset's own 1 km square to every square, as the score does, so a square away
  from the asset is not the score of an asset standing there. The caption says so.
- `POST /api/flood-window` gains `river_map`, and `river_map_reason` with `river_note`, or `river90` (see README). Its
  earlier fields are unchanged.
- The scale bar of a still map can now read 0.5 km. Coastal flooding and sea level stay at 1 km.
- The rules that choose the map moved to `src/river.js`, unchanged, so the score and the squares cannot choose apart.
- The 90 m looks have been tested on made-up tiles only; nobody has yet seen them on the real ones or in a browser.
- Tests: `test/unit/c053-river-window.test.mjs`.

### Fixed: an asset that was not scored shows the point that was read, and a download from the card no longer scores it (c175)

No asset that the card scores changes by any figure. A file downloaded from the card can change for an asset that the card
showed as "Not located".

- **The fault in downloads.** A CSV, Excel, PDF or ZIP downloaded from the card could give a full set of scores, and add
  the asset's value to the totals, for an asset the card showed as "Not located". The server looked the asset up again by its
  city (or a country the search takes as a place) and scored it there. It affected a not located asset with a city: a point
  refused as at sea, an address that was not found, or one that was not looked up. The files made for clients with no card
  were not affected. A download now makes no address search, so such an asset keeps its reason and the file's totals match
  the card's.
- **The point is shown.** An asset that is not scored has a new field, `refused_point` (`latitude`, `longitude`,
  `precision`), where the point is known. Both text summaries and the card print it beside the reason.
- **New reason for coordinates that cannot be used** (out of range, or 0, 0): "Check the coordinates (swapped, or in
  metres?): latitude runs from -90 to 90 and longitude from -180 to 360, and 0, 0 is taken as blank." Before, a row with no
  address said "No address or coordinates" though both numbers were given. The numbers are printed as the engine reads
  them (a comma is read as a decimal point).
- **CSV.** "Latitude" and "Longitude" can now be filled for a row that was not scored: do not take a filled latitude to
  mean a scored asset. "Located from" then ends "(refused)" or reads "coordinates (not usable)", and "Overall" stays blank.
- **Excel.** The "Not located" sheet has three new columns after "Problem": "Latitude read", "Longitude read" and "Read
  from".
- **What stays the same.** The portfolio PDF does not print the point. The tool definitions are unchanged. A host that
  passes the card only the short result still screens the located assets again and leaves out the others, with their
  reasons.
- The card's changed rows have been tested by running its own code. Nobody has yet seen one in a browser.
- Tests: `test/unit/c175-refused-point.test.mjs`; one expected sentence in `test/unit/c168-points-at-sea.test.mjs` now ends
  with the coordinates.

### Fixed: more solar and power network texts are no longer warehouses, and a battery joined by "and" keeps the class of the named building (c205)

c167 stopped "storage" and "distribution" reading as warehouse words for battery, solar, wind and power sites, but missed
some plain spellings ("Solar panels with storage", "Power transmission and distribution"), and it made "Office and BESS"
and "Hospital and BESS" industrial. Both patterns now reach those spellings, and a battery joined by "and" to a named
farm, shop, hospital, clinic or office no longer sets the class. No class, class order or constant changes.

- Warehouse, old: `/(?<!retail )warehouse|logistic|(?<!\b(?:electricity|power)[- ])distribution(?! substation)|depot|wholesale|(?<!\b(?:battery|batteries|energy|electricity|power|pumped|hydro)[- ]|\b(?:solar|wind|pv|photovoltaic)(?:[- ]?(?:farm|park)s?)?[- ]?(?:and|with|plus|&|\+)[- ]?)storage|fulfil|cold store/i`.
- Warehouse, new: `/(?<!retail )warehouse|logistic|(?<!\b(?:electricity|electrical|power|energy)[- ]|\b(?:electricity|electrical|power|energy)[- ](?:(?:generation|transmission)(?:,? ?(?:and|&|\+|plus) ?|, ?))+)distribution(?! substation)|\b(?:electrical|energy)[- ]distribution(?![- ](?:substation|site|network|system))|depot|wholesale|(?<!\b(?:battery|batteries|energy|electricity|power|pumped|hydro|solar|wind|pv|photovoltaics?|agripv|agrivoltaics?|renewables?)[- ]|\b(?:solar|wind|pv|photovoltaics?|agripv|agrivoltaics?|renewables?)\)?(?:[- ](?:power|energy))?(?:[- ](?:panel|turbine|array|site|project|plant|station|system|facilit(?:y|ies)|installation|generation)s?){0,2}\)?(?:[- ]?(?:farm|park)s?)?[- ]?(?:and|with|plus|&|\+)[- ]?(?:an? )?(?:(?:on[- ]?site|co[- ]?located) )?)storage|fulfil|cold store/i`.
- Industrial, the rest of the pattern unchanged:
  - `energy(?![- ]storage)|(?<!\bwith\b.*)energy` becomes `energy(?![- ]storage)`;
  - the last part, old:
    `(?<!\b(?:with|agri(?:pv|voltaics?)?)\b.*)\b(?:(?:battery|batteries|electricity|pumped|hydro)[- ]storage|electricity[- ]distribution|bess|(?:solar|wind|pv|photovoltaic)(?:[- ](?:panel|turbine|array|site|project)s?)?\)?[- ]?(?:and|with|plus|&|\+).*\b(?:storage|bess))\b`;
  - the last part, new:
    `(?<!\b(?:with|agri(?:pv|voltaics?)?)\b.*|\b(?:agri|farm|winery|vineyard|crop|orchard|plantation|greenhouse|smallholding|retail|shop|store(?!y)|mall|supermarket|outlet|hospital|clinic|health|medical|office|headquarter|hq|commercial|campus|superstore|bookshop|megamall|polyclinic)[a-z]*(?:[- ](?:building|block|park|centre|center|site|unit|complex)s?)?(?:[- ](?:and|plus)\b|[- ]?[&+]).*)\b(?:(?:battery|batteries|energy|electricity|pumped|hydro|solar|wind|pv|photovoltaics?|renewables?)[- ]storage|(?:electricity|electrical)[- ](?:(?:generation|transmission)(?:,? ?(?:and|&|\+|plus) ?|, ?))*distribution|bess|(?:solar|wind|pv|photovoltaics?|renewables?)\)?(?:[- ](?:power|energy))?(?:[- ](?:panel|turbine|array|site|project|plant|station|system|facilit(?:y|ies)|installation|generation)s?){0,2}\)?(?:[- ]?(?:farm|park)s?)?[- ]?(?:and|with|plus|&|\+).*\b(?:storage|bess))\b`.
- **Type texts that change class** (the class `key`; "assumed_office" is shown as "Office (assumed: type not
  recognised)"). 84 texts, each pinned by the unit test against all eleven patterns in order. "Before" is main with c167.

  | Type text | Before | After | Pair |
  |---|---|---|---|
  | Solar panels with storage, Solar array with storage, Solar site with storage, Solar project with storage, Wind turbines with storage, Solar (PV) with storage, Solar PV array and storage, Solar sites and storage, Solar plant with storage, Solar power plant with storage, Solar energy and storage, Renewable energy and storage, Renewables and storage | `warehouse` | `industrial` | P |
  | Solar farm with on-site storage, Solar farm with co-located storage, Solar farm with a storage system, Solar panel farm with storage, Solar storage, Solar PV storage, Solar and wind storage, Wind and solar storage | `warehouse` | `industrial` | P |
  | Solar power station with storage, Wind power station and storage, Solar station with storage, Solar facility with storage, Solar system with storage, Solar installation with storage, Solar generation and storage, Renewable generation and storage, Solar panel array with storage, Solar panel site and storage | `warehouse` | `industrial` | P |
  | Solar (PV) array with storage, Solar (PV) system with storage, Photovoltaics with storage, AgriPV plant with storage | `warehouse` | `industrial` | P |
  | Electricity transmission and distribution; Power transmission and distribution; Power generation and distribution; Power generation, transmission and distribution; Electrical distribution site; Electrical distribution network; Energy distribution network | `warehouse` | `industrial` | P |
  | Office with solar power and storage, Office with solar energy and storage | `warehouse` | `industrial` | P |
  | Office with solar panels and storage, Office with solar array and storage, Office with solar and on-site storage, Office with solar storage | `warehouse` | `office` | Q |
  | Site with solar panels and storage | `warehouse` | `assumed_office` | Q |
  | Supermarket with solar panels and storage | `warehouse` | `retail` | I |
  | Farm with solar panels and storage, Agri-PV storage, AgriPV storage, AgriPV with storage, Agrivoltaic storage | `warehouse` | `agricultural` | S |
  | Home with solar panels and storage | `warehouse` | `residential` | T |
  | Hospital with solar panels and storage | `warehouse` | `hospital` | U |
  | Care home with solar panels and storage | `warehouse` | `care_home` | V |
  | Clinic with solar panels and storage | `warehouse` | `healthcare` | W |
  | Renewables with BESS, Solar (PV) array with battery storage | `assumed_office` | `industrial` | C |
  | Solar array farm with BESS | `agricultural` | `industrial` | B |
  | Office and BESS, Office & BESS, Office plus BESS, Office + BESS, Office building and BESS, Office and battery storage, Office and energy storage, Office and battery energy storage, Commercial and community solar with storage | `industrial` | `office` | D |
  | Hospital and BESS, Hospital and battery storage | `industrial` | `hospital` | E |
  | Clinic and BESS, Polyclinic and BESS | `industrial` | `healthcare` | E2 |
  | Supermarket and BESS, Retail park and BESS, Shopping centre and battery storage, Superstore and BESS, Bookshop and BESS, Megamall and BESS, Retail and commercial solar with storage | `industrial` | `retail` | F |
  | Farm and BESS, Farm and battery storage | `industrial` | `agricultural` | A |

  A, D, E, E2 and F are as in c075's entry below; B, C and I too. P, Q, S, T, U, V and W are as in c167's.
- **For API users.** For an asset whose type text is in the table above, or any other text that the changed patterns read
  differently, `class.key`, `class.label`, `class.hazus` and `class.recapture` change to those of the new class, and so do
  the figures that class sets. No benchmark case, sample asset or demo asset changes class.
- **Effect at Phoenix** (sample asset P05's site today, river flood on the 1 km Aqueduct map; on the 90 m map the site is
  dry and every flood figure is 0):

  | Phoenix, river flood today | Before | After | Change |
  |---|---|---|---|
  | "Solar panels with storage", warehouse to industrial: expected annual damage | 0.070685% | 0.070685% | 0% |
  | the same: downtime, days a year | 1.2464 | 0.3648 | -70.7% |
  | the same: flood part of operations lost | 0.04439% | 0.00200% | -95.5% |
  | "Hospital and BESS", industrial to hospital: expected annual damage | 0.070685% | 0.051718% | -26.8% |
  | the same: downtime, days a year | 0.3648 | 1.4592 | x 4 |
  | the same: flood part of operations lost | 0.00200% | 0.15991% | x 80 |

- **Flood damage by region**, for texts that leave or join the industrial curve (`src/impacts.js:82-107`). The -26.8%
  above is not the general direction. At 0.5 m the commercial curve (office, hospital, clinic, retail) is 1.00 times the
  industrial one in Europe, 0.74 in North America, 0.92 in Central and South America, 1.33 in Asia, 5.1 in Africa and 0.80
  in Oceania; the residential curve (home, care home) is 1.67, 1.37, 0.74, 1.16, 3.5 and 1.60 times. A text that joins the
  industrial curve from the commercial one (C) goes by the inverse.
- **Largest moves**, for a text this change catches. Flood part of operations lost, where damage is under 50%:
  - E x 80 (the largest); E2 x 46.7 under 1.2 m, up to x 80; F x 17.3, up to x 26; D x 11.7, up to x 20; A x 13.5.
  - E, the cyclone part of operations lost: x 4 at a 2% loss and x 10 from 10% up.
  - T: the cyclone part of operations lost is x 25.6 at a 50% loss.
  - P, Q, I, S, U, V, W, B and C: as in c167's entry.
- **Trade-offs.** Nobody knows how often these texts are typed.
  - The label becomes right before the figures do: operations lost falls for each text that becomes industrial, through a
    98% output recapture that nobody has sourced for a battery or a power network.
  - The word list of farms, shops, hospitals, clinics and offices sits inside the industrial pattern. A word added to one
    of those classes later must be added there too.
  - Two solar sites are now read as buildings: "Commercial and community solar with storage" becomes an office and "Retail
    and commercial solar with storage" retail. Both were warehouses before c167.
  - "Solar storage" could be a store of solar goods, and "Solar panel installation and storage" an installer's store; both
    become industrial, as do "Office solar storage" and "Hospital solar storage", which have no joining word. "Office with
    solar power and storage" goes from one wrong class to another (industrial, through `power`).
  - "Site with solar panels and storage" becomes the assumed office, labelled as not recognised.
  - "AgriPV plant with storage" is industrial, through `plant`. "Agri-PV energy storage" moves from industrial to
    agricultural, and "Office and electricity distribution site" from industrial to office.
  - "Energy storages" moves from industrial to the assumed office: "energy" before "storage" is now read only where the
    two words end as written, as "battery" and "electricity" already were.
  - "Battery farm and BESS" and "Turbine farm and BESS" move from industrial to agricultural, through `farm`. "Power
    transmission and distribution equipment", which can be a supplier's store, becomes industrial.
- **Left alone.**
  - Still warehouses: "Power supply and distribution" (a power supply is also a product), "Transmission and distribution",
    "Electrical distribution", "Electrical distribution company", "Electrical distribution centre", "Energy distribution",
    "Energy distribution company" and "Energy distribution centre" (each can be a wholesaler or a store of goods), "Solar
    farm with large-scale storage" and "Solar thermal plant with storage" (any other word before "storage"), "Solar power
    generation plant site with storage" (more than two of the listed words), "Power plant with storage" (a plant can store
    goods) and the texts c167 lists under "Left alone". So are "Solar farm storage", "Wind farm storage", "Solar park
    storage" and "Solar (PV) storage".
  - "Electricity transmission" on its own matches nothing and stays the assumed office.
  - Still industrial, where the battery rule does not reach: "Office tower and BESS", "Retail warehouse and BESS",
    "Hospital wing and BESS",
    "Office/BESS", "Office, BESS", "Bank and BESS", "Drugstore and battery storage", "Supermall and BESS" and "Minimall and
    BESS". The list is matched from the start of a word, as matching inside words would also move "Small site and BESS"
    and "Small unit and BESS" from industrial to the assumed office ("small" ends in "mall").
- Tests: `test/unit/c205-type-patterns.test.mjs` pins the 84 texts that change class and 47 that keep theirs, checks that
  each word of the list still reads as a class after industrial, and pins the classes of the 12 demo and 12 sample assets,
  the two Phoenix examples and the curve ratios. Two kept rows and two change rows leave c167's test, as this change moves
  them.

### Fixed: sums in scientific notation were misread as small numbers (c214)

A value or revenue given as text was read by deleting every character except digits, points and minus signs. So "1.2e+07"
was read as 1.207, "1.2m" as 1.2 and "1200000,00" as 120,000,000, with no warning. A text is now read only when the whole
of it is one sum (`src/sums.js`). Any other text gives no figure, and the text answers and the card's upload box say how
many figures were not read and quote the first. A result has a new key, `unread` (`{ count, first }`), only when there is
such a figure. A number given as a number is read as before, unless it is negative (c216). No score, curve, constant or
tool definition changes.

- **Now read right:** scientific notation (`1.2e+07`, `1.2E7`, `1.2e-07`, `1e+05`, `£1.2e+07`), `Rs. 1,200,000`,
  `c. 1200000` and `£85,000 p.a.`.
- **Read as before:** digits with or without commas, spaces, apostrophes or underscores between thousands, Indian grouping,
  a currency symbol, a currency code, or a word or mark on the reader's list (such as `US$`, `FCFA`, `euros`, `Rp`, `TL`),
  "about" and "approx", and "a year" in its usual forms.
- **Give no figure:** points between thousands (`1.200.000`); a decimal comma (`1200000,00`, `12,5`, `1,2E+07`);
  `1200,000` and `1, 200, 000`; multiples (`1.2m`, `$2.5m`, `12 million`, `1.2bn`, `1.2 MIO`, `TEUR 1200`, `10 Tkr`,
  `12 mkr`, `5 CRS`); a rent by the day or month (`£1,200 pcm`, `£1,200 per month`, `£1,200 per mth`, `£1,200 per day`);
  brackets (`(1,200)`); a footnote mark (`£1,200,000*`); units and shares (`1200000 m2`, `1200 SQM`, `20%`, `$250 psf`);
  two numbers (`1,200,000 (2023)`); a text that is not a number or is too large (`1e`, `e7`, `1e400`); a word the reader
  does not know; and a text over 60 characters.
- **If you run such a file again,** its money figures (annual loss, present values, 1-in-100 event damage, the portfolio's
  totals and shares of value) will change or go. Where a figure goes, write it in full, like 12000000 or 1,200,000.50.
- **Still misread:** a point is always the decimal point, so in a file with points between thousands a sum under a million
  (`850.000`) is read 1,000 times too small and is not counted.
- One existing test changes: it pinned revenue "$2.5m" as 2.5, and now wants no figure.

### Fixed: open sea with no flood tile is no longer drawn as dry on the still maps (c182)

A flood tile is shipped for a 2 degree square only where a cell in it holds a depth, so a square with no tile can be open
sea, dry land or both. The still maps of river flooding, coastal flooding and sea level rise (in the hazard PDFs and the
ZIP) drew all of them white, which the legend calls "dry in this map". No score, band, depth, damage, route reply, card
or tool definition changes: `/api/flood-window` replies as before, and only the drawing differs.

- A square with neither a river nor a coastal tile is now grey-blue ("sea, or no flood data") where the whole of it is
  open sea: no Natural Earth coast in it, a climate tile that gives no country at its middle, and no population figure in
  the 49 climate cells wholly inside it.
- On the river map, where a coast crosses a square that has a coastal tile and no river tile, the squares of about 1 km
  that the coastal map marks as sea are grey-blue.
- The asset's own square is drawn as before, as the score reads it. At the Rotterdam sample asset, 225 squares of each of
  its three flood maps go from white to grey-blue. The flood maps of the other 11 sample assets do not change.
- Counted on the shipped tiles before the change, of 16,200 squares of 2 degrees: the river map has no tile in 11,485 and
  the coastal map in 13,931, and 11,057 have neither. Of those, 4,169 are open sea by this rule. Of the 5,143 squares that
  have a tile, and so hold land, its signs would call 37 (0.72%) open sea. Where a coast crosses a square that has both
  tiles, the river map marks as sea 99.6% of the cells that the coastal map marks as sea, and 87.8% of those beside a cell
  that is not sea.
- What can still show white over sea: a square with neither tile that a coast crosses (561) or that has no climate tile
  (6,184: open ocean away from land, and inland Antarctica) or that has a population figure but no coast (13); on the
  coastal and sea level maps, a square with a river tile
  and no coastal tile (a coast crosses 144 of them); on the river map, a square with a coastal tile and no river tile that
  no coast crosses.
- What can wrongly show grey-blue: an island that is not in Natural Earth's 1:10m coast and has no population figure and
  no country near, in a square with neither tile; a 2 degree square wholly inside the Caspian; on the river map, a shore
  square on land where the coastal map has no value. The 2 degree squares centred at 13 N, 71 E and 13 N, 73 E (Arabian
  Sea) are drawn as sea although a cell on their edge has a population figure and no coast line is in any square touching
  that cell. The first holds Cherbaniani Reef (12.30 N, 71.88 E, by Wikipedia's coordinates), three small uninhabited
  islands.
- Tests: `test/unit/c182-missing-flood-tiles.test.mjs`. No other test or expected value changes.

### Changed: the heat text and limits say that today's hot day count can read low (wording only, c209)

No score, band, count, damage or money figure changes, and no field is added.

- Where today's count of days above 35 C is under 2, the square has at least 1 day a year above 30 C, and the heat score is Very low
  or Low, the score's text says that the count is for a 25 km square and can be lower than at a weather station there, and to check
  the national weather service's record.
- A new limit, printed in the extreme heat PDF, says the same with its evidence. METHODOLOGY section 7 has the ten United States
  stations AFC has compared. The text report and the README say it in a sentence.
- Tests: `test/unit/c209-heat-station-words.test.mjs`.

### Fixed: battery, energy storage and power distribution sites are no longer screened as warehouses (c167)

"Storage" and "distribution" are warehouse words, and warehouse comes before industrial in the class order, so "Battery
storage", "Energy storage", "Solar farm with battery storage" and "Power distribution substation" were screened as
warehouses. The two words are narrowed, a few industrial words are added, and the solar, wind and agri-PV texts that c143
left are settled. No class, class order or constant changes.

- Warehouse, old: `/(?<!retail )warehouse|logistic|distribution|depot|wholesale|storage|fulfil|cold store/i`.
- Warehouse, new: `/(?<!retail )warehouse|logistic|(?<!\b(?:electricity|power)[- ])distribution(?! substation)|depot|wholesale|(?<!\b(?:battery|batteries|energy|electricity|power|pumped|hydro)[- ]|\b(?:solar|wind|pv|photovoltaic)(?:[- ]?(?:farm|park)s?)?[- ]?(?:and|with|plus|&|\+)[- ]?)storage|fulfil|cold store/i`.
- Industrial, three edits, the rest of the pattern unchanged:
  - `energy` becomes `energy(?![- ]storage)|(?<!\bwith\b.*)energy`;
  - `\b(?:solar|wind|pv|photovoltaic)[- ]?(?:farm|park)s?\b` becomes
    `(?<!\bagri(?:pv|voltaics?)?\b.*)\b(?:solar|wind|pv|photovoltaic)(?:[- ](?:panel|turbine)s?)?\)?[- ]?(?:farm|park)s?\b`;
  - added at the end:
    `(?<!\b(?:with|agri(?:pv|voltaics?)?)\b.*)\b(?:(?:battery|batteries|electricity|pumped|hydro)[- ]storage|electricity[- ]distribution|bess|(?:solar|wind|pv|photovoltaic)(?:[- ](?:panel|turbine|array|site|project)s?)?\)?[- ]?(?:and|with|plus|&|\+).*\b(?:storage|bess))\b`.
- **Type texts that change class** (the class `key`; "assumed_office" is shown as "Office (assumed: type not
  recognised)"). 86 texts, each pinned by a unit test against all eleven patterns in order (two have since been changed
  again by c205, and are marked):

  | Type text | Before | After | Pair |
  |---|---|---|---|
  | Battery storage, Battery-storage site, Battery storage facility, Grid-scale battery storage, Battery energy storage system, Energy storage, Energy storage facility, Thermal energy storage, Electricity storage, Power storage, Pumped storage, Pumped hydro storage, Pumped storage power station | `warehouse` | `industrial` | P |
  | Solar farm with battery storage, Solar farm and battery storage, Solar farm with storage, Solar PV farm and storage, Wind farm and storage, Solar and storage, Solar plus storage, Solar + storage, Solar with storage, Solar and battery storage, Solar with battery storage, Solar PV with battery storage, Wind with battery storage, Solar with a battery storage system, Solar with battery energy storage | `warehouse` | `industrial` | P |
  | Solar array with battery storage, Solar site with battery storage, Solar project with battery storage, Solar panels with battery storage, Solar PV site with battery storage, Solar (PV) with battery storage, Wind turbine with battery storage, Wind turbines with battery storage | `warehouse` | `industrial` | P |
  | Factory with battery storage, Energy storage company office, Office and battery storage (changed by c205) | `warehouse` | `industrial` | P |
  | Power distribution substation, Electricity distribution substation, Distribution substation, Electricity distribution site, Power distribution centre, Electricity distribution centre | `warehouse` | `industrial` | P |
  | Office with battery storage, Office with solar and battery storage, Office with solar and storage, Office with solar panels and battery storage, Office with a battery storage system, Office with on-site battery storage, Office with battery energy storage, Office with energy storage | `warehouse` | `office` | Q |
  | Site with battery storage | `warehouse` | `assumed_office` | Q |
  | Supermarket with battery storage, Supermarket with battery energy storage system, Shopping centre with solar and battery storage | `warehouse` | `retail` | I |
  | Farm with battery storage, Farm with solar and battery storage, Farm with battery energy storage, Agri-PV farm with battery storage, Agri-PV with storage | `warehouse` | `agricultural` | S |
  | Home battery storage | `warehouse` | `residential` | T |
  | Hospital with battery storage | `warehouse` | `hospital` | U |
  | Care home with battery storage | `warehouse` | `care_home` | V |
  | Clinic with battery storage | `warehouse` | `healthcare` | W |
  | BESS, BESS site, Solar with BESS, Solar and BESS, Solar panel park, Wind turbine park, Solar (PV) park | `assumed_office` | `industrial` | C |
  | Solar (PV) farm, Solar photovoltaic (PV) farm, Solar panel farm, Wind turbine farm, Farm and BESS (changed by c205) | `agricultural` | `industrial` | B |
  | Agri-PV farm, Agri-PV park, Agri-solar farm, Agri solar park, Agri-photovoltaic farm, Agri-PV solar farm, Agrivoltaic solar farm, Agrivoltaic PV farm | `industrial` | `agricultural` | A |

  A (industrial to agricultural), B (agricultural to industrial), C (assumed office to industrial) and I (warehouse to
  retail) are as in c075's entry below. New: P warehouse to industrial, Q warehouse to office or assumed office, S to
  agricultural, T to residential, U to hospital, V to care and nursing home and W to clinic, all from warehouse.
- **For API users.** For an asset whose type text is in the table above, or any other text that the changed patterns read
  differently, `class.key`, `class.label`, `class.hazus` and `class.recapture` change to those of the new class, and so do
  the figures that class sets. No benchmark case, sample asset or demo asset changes class.
- **Effect at Phoenix** (sample asset P05's site today, value 18,000,000, revenue 1,100,000, as if typed "Battery
  storage"; flood on the 1 km Aqueduct map; on the 90 m map the site is dry and every flood figure is 0):

  | Phoenix, today | Warehouse (before) | Industrial (after) | Change |
  |---|---|---|---|
  | Expected annual damage (flood and wildfire) | 0.0720% | 0.0720% | 0% |
  | Flood downtime, days a year | 1.2464 | 0.3648 | -70.7% |
  | Flood part of operations lost | 0.04439% | 0.00200% | -95.5% |
  | Wildfire downtime, days a year | 0.002995 | 0.014792 | +394% |
  | Heat days lost | 35.13 | 23.42 | -33.3% |
  | Operations lost | 5.665% | 3.749% | -33.8% |
  | Operations lost, money a year | 62,318 | 41,242 | -33.8% |

  Typed "Site with battery storage" (assumed office), the same site takes the commercial curve: flood damage is 0.051718%
  instead of 0.070685%, -26.8%.
- **Effect in a cyclone** (a fixed 10-minute wind of 40 m/s at every return period, v_half 70.8 m/s), warehouse to
  industrial: expected annual damage is 2.326% for both; downtime goes from 4.522 to 22.611 days a year (x 5); operations
  lost from 0.1611% to 0.1239% (-23.1%).
- **Largest moves.**
  - P, flood, where damage is under 50%: downtime -62.5%, -72.7% and -75% in the three depth bands, and -25% at 3.7 m or
    deeper; its operations part -94.2% to -96.2% in the bands.
  - P, flood, where damage is 50% or more: downtime 0%, -18.2% and -25% in the three bands (18 months against 18, 22 and
    24), and its operations part -84.6%, -87.4% and -88.5%.
  - P, other hazards: cyclone downtime x 5 from a 2% to a 10% loss, x 3.33 at 50%, x 2.5 at 100%; its operations part
    x 0.77, x 0.51 and x 0.38. Wildfire downtime x 4.94. Heat days lost -33.3%.
  - T, the largest finite move: the cyclone part of operations lost is x 19.2 at a 10% loss, x 25.6 at 50% and x 19.2 at
    100%, as residential takes no recapture. Heat days fall to none.
  - U: the cyclone part of operations lost is x 7.69 at a 10% loss, x 5.13 at 50% and x 3.85 at 100%; the flood part is
    x 4.62 under 1.2 m where damage is under 50%. Heat days as I.
  - V: the cyclone part of operations lost is x 10.26 at a 50% loss. Heat days fall to none.
  - W: the cyclone part of operations lost is x 7.69 at a 10% loss, x 5.13 at 50% and x 3.85 at 100%. Heat days as I.
  - A, B, C and I: as in c075's entry. B's cyclone downtime is x 20 at a 10% loss, more below that, with no upper limit
    near 2%. Q is close to I. S: heat days lost x 1.55 to x 2.01.
  - Flood damage changes for the pairs that change curve (Q, I, T, U, V, W), up or down by region. At 0.5 m the
    commercial curve is 0.74 times the industrial one in North America, 1.33 times in Asia and 5.1 times in Africa, and
    the residential one 1.37, 1.16 and 3.5 times (`src/impacts.js:82-107`). C (assumed office to industrial) goes the
    other way, by the inverse: x 1.35, x 0.75 and x 0.20.
- **Trade-offs.** Nobody knows how often these texts are typed. Industrial does not describe a battery site either: at
  Phoenix operations lost falls by a third, and industrial's 98% output recapture may make it too low, as a battery earns
  by the hour. The label becomes right before the figures do. Hazus's building occupancy classes have none for generation
  or storage; its utility inventory lists power plants by capacity and substations by voltage, which the engine does not
  use. No battery class was seen in the 6.0 and 4.2.3 inventory manuals (read as search extracts); the 6.1 and 7.0
  manuals were not read. "Car battery storage" (goods in store) becomes industrial, and so does a place name that holds
  "Bess" as a word. "Site with battery storage" and "Site with solar and battery storage" become the assumed office,
  labelled as not recognised; "Battery storage site" is industrial. A battery joined by "and" to an office, hospital,
  shop or farm is settled by c205.
- **Left alone.**
  - Still warehouses: "Solar farm / storage", "Solar farm, storage" and "Solar/storage" (a comma or slash is not a joining
    word), "Gas storage", "Thermal storage", "Grid storage", "Hydroelectric storage", "Oil storage terminal" and
    "Distribution sub-station".
  - Eleven texts once listed here are changed by c205 (its entry above).
  - "Office with power storage", "Office with solar power and battery storage" and "Office with solar energy and battery
    storage" are industrial, through `power` and `energy`.
  - "Agro-PV farm" stays industrial.
- Tests: `test/unit/c167-type-patterns.test.mjs` pins 84 of the texts that change class and 47 that keep theirs (c205's
  test holds the four rows it moved), the classes of the 12 demo and 12 sample assets, and the Phoenix flood figures. Four
  storage rows leave c143's test, as they pinned the fault this mends.

### Changed: each hazard PDF prints only its own hazard's scenario text and data credits (c166)

The method pages of the PDF for one asset and one hazard now print the sentences of the scenario text, and the data
credits, that bear on that hazard. Before, every one of them ended with both texts in full: a heat PDF credited cyclone
winds and explained flood maps. No sentence is reworded, and no score, figure or flag changes.

- The portfolio PDF, the Excel workbook, the card and the public pages keep both texts in full. The CSV and the ZIP's
  README keep the credits in full.
- A temperature rise or rainfall PDF no longer says that borrowed data is starred, as those hazards borrow none. Only
  the temperature rise PDF prints the two sentences about how that figure is measured.
- The "Data and licences" block of a hazard PDF is no longer split between two pages.
- For the 12 sample assets, the hazard PDFs with five pages fall from 72 to 24 of 108 (river and coastal flooding).
  The tightest can take 31 more lines of limits before a sixth page, against 20 before.

### Documented: where a still map and the table agree (c183)

Documents only. Corrected, for sea level rise, which bands a still map and the table share, in the methodology and in
the entries of c099 and c003.

### Fixed: the text report says what the damage figures are and marks borrowed data (c162)

Clients with no result card read the screening as a Markdown report. It did not say that damage is before insurance and
any measures at the site, and it marked no view that uses data borrowed from another scenario or year.

- The opening now gives the basis of the figures, in the same words as the exports. It replaces "Damage and disruption
  come from published curves for the asset type. Money is in the currency of the values given."
- Above the assets table: why a High score can sit beside a small damage figure, in the same words as the exports.
- In the portfolio table, a view that uses borrowed data now has " *" after its label in the "View" column. A script
  that matches a view's label to the end of its cell must allow for it. A line above the table explains the star.
- A new "Flags" section, after the files, lists each borrowed value once, with the number of assets and the views.
- Where only some located assets have a value, a line above the table says how many, and that the money figures leave
  out damage to the rest. Where none has a value but some have a revenue, it says the money figures are disruption only.
- The short summary that ChatGPT's model reads, also returned as `text` by `POST /api/screen`, now gives the same basis
  sentence. It replaces the words "using generic damage curves, not a site-specific assessment or loss estimate".
- No score, band, damage or money figure changes. The JSON results, the card and the downloads are unchanged.

### Changed: a Very low coastal flood score says what it means (wording only, c149)

No score, band, depth, damage or money figure changes, and no field is added.

- The text of a Very low coastal score, and the label of coastal band 1, say that the 1 km map can miss low built-up coasts. The
  text also says to check the national or local flood map.
- The coastal limit says that a Very low score means no 1-in-100-year flood on the 1 km map, that the map is dry at all ten United
  States points listed in METHODOLOGY section 7, and that FEMA's flood map puts four of them, in Miami, Galveston, Annapolis and
  Norfolk, in its 1% a year flood area. Why the map misses them is not known.
- The text report, the README and METHODOLOGY section 7 say the same. The Deltares maps, a Low Elevation Coastal Zone and the AR6
  sea level medians are no longer named as candidate fixes; METHODOLOGY says why.
- Tests: `test/unit/c149-coastal-very-low.test.mjs`.

### Fixed: the cyclone note says higher or lower only when the stored winds can tell (c121)

Houston's note said "lower cyclone damage here than today" for a fall of 0.7%, which is less than the 0.1 m/s step of the
stored winds can show. A direction is now given only if it also holds with STORM's change one step smaller; otherwise the
note says "about the same". No score, band, damage, downtime or money figure changes.

- **For API users.** `scores.tropical_cyclone[view].note` can change from "higher" or "lower" to "about the same", and
  `trend: "up"` is then absent. Neither changes the other way. In the 12 sample assets: Houston's 18 future views change
  from "lower" to "about the same"; the other 72 views with a note (Miami, Mumbai, Dhaka and Manila) keep their word, and
  no arrow changes.
- Tests: `test/unit/c121-cyclone-note.test.mjs`. No existing test and no pinned value changes.

### Added: a note where a hazard scores lower under a higher scenario (c041)

Scores follow the climate data for each scenario, and the data are not always in order. In Mumbai in 2050 rainfall rises
by 26% under SSP2-4.5 but by 19% under SSP5-8.5, so the site is High overall under the first and Medium under the second.
That is what the data give, not a calculation error. A view like this now carries a line that says so and names the band
under the lower scenario. The hazard PDF's star footnote is reworded to cover every kind of flag. No score, figure or
order has changed.

- Tests: `test/unit/c041-scenario-order.test.mjs`. The filter in `test/unit/c018-scenario-flags.test.mjs` that leaves out
  the river map's note now leaves out this note too, as neither is borrowed data.

### Added: coast and borders on the static maps (c099)

No score, impact, value at risk, route, card or tool definition changes, and no library, origin or Content Security Policy entry is
added. Two downloads look different: the maps in the per-hazard PDFs (`POST /api/export` with `"format": "hazard-pdf"`) and in the
ZIP (`"format": "zip"`) now draw the coast and the land borders, where c003's maps said "Coast and borders not drawn". The note under
each map names Natural Earth and is longer. No figure, score or table changes.

- The map pages' right column in the per-hazard PDFs is set a point closer at each of its four gaps so that the coast note
  fits; no wording changes.
- On 23 December 2026 the ZIP of the 12 sample assets was about 8.3 MB with the coast and borders drawn, and about 6.3 MB
  without them on another branch (c133), so they add about 2.0 MB (32%). It stays well under its 24 MiB limit, so nothing
  is left out.
- `scripts/grids/build_basemap.py` (new, Python standard library only) cuts Natural Earth 1:10m coastline and admin 0 boundary lines
  (land), version 5.1.2 (public domain), into the ten-degree tiles of c003's format. A segment longer than 1 degree is split into
  parts of at most 1 degree, each part goes into every tile its two ends span, and every vertex is rounded to 1/2000 degree (about
  56 m). It stops with exit code 2 and writes nothing when a file is missing, a geometry is not a line, a segment spans more than
  180 degrees of longitude, a stored coordinate leaves its range, the tiles pass 8,300,000 decoded bytes, or a gzip file passes
  5 MiB. `--self-test` runs the worked example and the clamps with no data.
- `public/basemap/ne10m/<row>-<column>.bin` (new, in git: 417 files, 2,018,944 bytes decoded and 1,846,773 gzipped, the largest
  29,673) and `src/basemap.generated.js`, which now lists the
  tiles with the SHA-256 of the two source files, the decoded `bytes` and `content_sha256` (the SHA-256 of every tile's decoded
  bytes, in order). A map whose tile cannot be read still draws neither coast nor borders and says so. The Worker does not hash
  tiles as it reads them; the tests do, so a damaged or edited tile fails `npm test`.
- `robots.txt` gains `Disallow: /basemap/`. `DATA-LICENCES.md` has a row for the two Natural Earth files (public domain, as the
  1:50m row). `docs/METHODOLOGY.md` section 2 says what is drawn, and where a map and the table agree: for river and coastal
  flooding in bands 3 to 5, for sea level rise in bands 4 and 5, for the six climate hazards in every band (corrected by c183).
- c003's entry below is corrected: its two window replies "reply as before, to 12 significant figures", and a stray line break is
  closed.
- Tests: `test/unit/c099-basemap-tiles.test.mjs` (the tile set against the manifest, every tile parsed and hashed, real tiles read for
  Rotterdam, Miami and Fiji, a coast pixel read back from a PNG, `robots.txt`). Pinned values that change, on purpose: four checks in
  c003's block of `test/unit.mjs` that assumed an empty manifest (open sea, the two empty-manifest reads, and the pixel check of
  test 5, which now also keeps clear of coast and border lines), and one in c005's test (P02's `basemap` column in `maps/index.csv`
  is "ne10m", where it was blank). No other test or expected value changes.

### Changed: the flood limits give published sizes for small rivers and European protection, and say what is counted beyond the standard (wording only, c103, carrying c116)

No score, band, damage, downtime, value at risk or present value changes. No limits item is added.

- The protection limit says damage counts nothing up to the FLOPROS standard and the full mapped depth beyond it, so an
  overtopped defence that still holds back water is counted as absent, which overstates flooding against a hydraulic
  model (Lasch et al. 2026, a preprint). It also says FLOPROS can be optimistic for rivers in Europe: 100 years for
  England outside London, while the Environment Agency's own standards for England average 30 (Paprotny et al. 2025).
  Neither effect has been sized for the engine.
- The small-rivers limit gives a finer global model's published hit rate, on average 42% in basins under 50 km2 against
  62% at 1,000 km2 or more (Sadana et al. 2026), and says the engine's maps are likely to find less.
- `docs/METHODOLOGY.md` section 7 and the generated section 8 follow, with five references.
- Tests: `test/unit/c103-flood-limits-numbers.test.mjs`.

### Documented: what the damage figures assume about the building (c095)

No number changes. METHODOLOGY section 5 lists the assumptions, with a table of what the main ones do to flood damage at
the sample assets, and the limit on generic curves names three of them.

### Documented: North America flood damage at 0 m is 0 by choice (c093)

No number changes. `docs/METHODOLOGY.md` section 5 now gives the reasons and the size, and says that for a North
American home in shallow water the engine's damage is at the low end of what JRC's database allows.

### Fixed: points in the open sea are refused, as the documents say (c168)

The documents said that a point at sea is reported, not scored, but the engine refused one only where there is no climate
tile. Half the cells inside the tiles have no country, and a point there was scored with no warning: London with its
latitude and longitude swapped falls in the Indian Ocean and got a score.

- A point now counts as at sea where there is no climate tile, or where its 0.25 degree cell holds none of three signs of
  land: a country, a population figure or a drought index (SPEI-12) value. All three layers are already in the tiles, so no
  data changes. Of the 612,800 cells in the tiles, 264,884 are now refused (before: none). Of the 304,462 with no country,
  39,578 are still scored.
- Checked by name: 29 small islands (Hanga Roa on Easter Island among them), harbours, estuaries, reclaimed land, the 12
  sample assets and 9 test points are scored; seven points in the open sea are refused. No inhabited island that was
  checked and has a climate tile is refused. A few small islands have no tile and are refused, as before.
- A point that is still scored gets exactly the figures it had before.
- The reason now reads: "Check the coordinates (swapped, or a minus sign missing?): this point is at sea, or on an island
  too small for the climate data, so it couldn't be scored."
- For API users: such an asset now has `problem` set and `location`, `overall`, `scores` and `risk` null, and is left out of
  the portfolio totals.
- Still scored, with no warning: a point in the sea within three cells of land as the country or drought layer sees it
  (0.75 degree, up to about 80 km north to south, and further on the diagonal). The drought layer's own land reaches
  past the real coast in places, so some points more than 100 km offshore are still scored. Of six sample assets moved
  into the sea by flipping the sign of the latitude, five are refused and one (in the South Pacific) is still scored,
  because the drought layer has a value there. The map still colours squares in the open sea, though an asset there is
  not scored.
- The c133 entry below calls the scoring of 28.75 N, 154.75 W "a known fault, to be fixed separately". That point is no
  longer scored.

### Fixed: the exports say what the figures are, carry the flags and label units right (c036)

The CSV, the Excel workbook and the portfolio PDF (and so the ZIP) now share one sentence on what the damage and
disruption figures are: expected annual figures, before insurance and any measures at the site, after the regional flood
protection standard where there is one, in the currency of the values given. A second text says why a hazard score and a
damage figure can disagree. No score, band, damage or money figure has changed, and the JSON result is as before.

- **Portfolio PDF.** On page 1, a view that uses data borrowed from another scenario or year now has a star, and the
  method pages list the flags of those seven views, with the number of assets each applies to. The downtime header says
  it is a sum. The longer method pages take the PDF for the 12-asset sample portfolio from 7 pages to 8. No text is cut.
- **Excel, a new figure.** The Summary sheet gives the value of the assets rated High or above, beside the share. It is
  the full value of those assets, not a loss. Where only some assets have a value, the second line of the sheet says
  how many.
- **Excel, what moves for a reader that finds cells by position:**
  - Summary: the new column is I, so the five columns from "Expected annual damage (value)" to "Annual loss incl.
    disruption" move from I to M to J to N.
  - Summary: a new paragraph in row 3 moves every row below it down by one ("Portfolio by view" from row 4 to 5, its
    header from 5 to 6), and a second new paragraph under "How to read this" moves the rows after it down by two.
  - Impacts: "Notes" moves from column N to P. Columns A to M keep their places.
  - Method: two new paragraphs, under "Scale" and under "Impacts", move the rows below them down.
- **Excel, two values that change:**
  - The 1-in-100 cyclone wind is now the 1-minute wind the card shows, in a new column N, "1-in-100 wind, 1-minute
    (m/s)". It is the 10-minute wind divided by 0.88 (Bloemendaal et al. 2020b) and rounded to a whole number, so it
    reads about 13.6% higher than before. It is a change of averaging time, not a new estimate. Column K is now
    "1-in-100 flood depth (m)" and holds flood depths only.
  - The longest dry spell has left "Days affected a year" for a new column O, "Longest dry spell (days)". The number is
    the same.
- **Excel, layout.** The long paragraphs on Summary and Method are merged across several columns, with the row height
  set, so that they can be read. In them, the scenario text now says that the Notes columns flag the stand-ins, not the
  card.
- Tests: `test/unit/c036-exports-wording.test.mjs`. Existing checks that changed: the Method sheet's data centre
  sentence is now in one merged range (`test/unit.mjs`), and the portfolio PDF's page count may be 7 or 8
  (`test/unit.mjs`, `test/unit/c005-zip-export.test.mjs`).

### Changed: the cyclone score's four IBTrACS layers are rebuilt from one pinned file (c133)

The tropical cyclone score's layers (`tc34`, `tc64`, `tc96`, `tcmax` of the climate tiles) are rebuilt with
`scripts/grids/build_clim.py`, unchanged, from NCEI's IBTrACS v04r01 since-1980 file of 13 December 2026 (10,936,948
bytes, SHA-256 `5ac8e5fe...168e`, accessed 18 December 2026). The file of about 3 December that the tiles of 2.0.0 came
from has been replaced by NCEI, and its hash was not recorded.

- 142 values at 112 cells change, all between 12.0 and 29.75 N and 96.0 and 155.25 W: the Mexican Pacific coast, round
  Baja California, and north and south of Hawaii. Each storm rate moves by one storm in 45 years (0.022 a year). The
  highest wind recorded within 100 km is lower at 40 cells and higher at 1, by 1 or 2 kt at 32 of them.
- Expected damage, downtime and value at risk do not change anywhere: they come from STORM winds. The cyclone text
  changes at all 112 cells. The cyclone `value` (hurricane-force passes a year) changes at 14 cells, none with a
  population figure. Days affected (twice the tropical storm rate) moves with the rate.
- One cell changes score, at open sea: 28.75 N, 154.75 W, north of Hawaii. The newer file has no tropical storm within
  100 km of it (before: 0.02 a year, strongest 35 kt), so its cyclone score goes from 2 to 1, and so does its overall
  score today. The engine scores this point although it is at sea: a known fault, to be fixed separately.
- 13 of the cells are on land or coast (those with a population figure), all in north-west Mexico. None changes score.
  Place names are read from the map. Storm rates in the table are as the text prints them, cut to two decimals.

| Cell (N, W) | Place | Before and after | Cyclone score |
| --- | --- | --- | --- |
| 24.5, 105.25 | Durango | tropical storms 0.06 to 0.04 a year; days affected 0.134 to 0.088 | 2 |
| 24.25, 106.75 | inland Sinaloa | tropical storms 0.17 to 0.20 a year; days affected 0.356 to 0.400 | 4 |
| 24.25, 105.0 | Durango | tropical storms 0.08 to 0.06 a year; days affected 0.178 to 0.134 | 2 |
| 23.25, 105.0 | Durango and Sinaloa border | tropical storms 0.11 to 0.08 a year; days affected 0.222 to 0.178 | 3 |
| 23.25, 109.5 | east cape, Baja California Sur | tropical storms 0.71 to 0.73 a year; days affected 1.422 to 1.466 | 5 |
| 22.75, 110.0 | off Cabo San Lucas | tropical storms 0.71 to 0.73 a year; days affected 1.422 to 1.466 | 5 |
| 26.25, 112.75 | coast, Baja California Sur | strongest recorded 84 to 83 kt | 4 |
| 26.25, 112.5 | San Juanico | strongest recorded 85 to 84 kt | 3 |
| 26.25, 112.25 | towards La Purisima | strongest recorded 85 to 84 kt | 3 |
| 26.25, 112.0 | La Purisima | strongest recorded 85 to 83 kt | 3 |
| 26.0, 112.25 | inland of Las Barrancas | strongest recorded 87 to 86 kt | 3 |
| 26.0, 112.0 | inland of Las Barrancas | strongest recorded 87 to 86 kt | 3 |
| 26.0, 111.75 | towards Loreto | strongest recorded 86 to 85 kt | 3 |

- No sample asset, test point or benchmark case moves. The other 202 layers and 376 of the 383 tile files are unchanged;
  the manifest is unchanged at 206 layers.
- New: `scripts/grids/rebuild_clim_tc.py`, which rewrites the four layers of a tile folder from one named file.
- Self-hosted copies keep the old layers until they take the next release or clear their tile cache.
- **Tests.** `test/unit/c133-clim-tc-layers.test.mjs`: the manifest has 206 layers and 383 tiles, `tas_hist` is layer 0
  (scale 100), `popd` has scale 1, and the four cyclone layers are 164 to 167 with scales 1,000, 1,000, 1,000 and 1.
  No existing test changes.

### Changed: the sea level data's three required citations, and a limit on land motion (c033)

No score, band, depth, damage or money figure changes. The credit for the sea level data now names Fox-Kemper et al.
(2021), Garner et al. (2021) and Kopp et al. (2023), as its authors require, in every output that carries the sources, and
the text report names the dataset for the first time. The authors' thanks are on the method page and in DATA-LICENCES. A
tenth limit says that the local sea level figure holds long-term land motion at a constant rate, so fast local sinking can
be missing, and that the figure does not set the score. The layers' area mean was checked against AR6's global mean
(METHODOLOGY section 6).

- Tests: `test/unit/c033-sea-level-credit.test.mjs`.
- Pinned values that changed, because the list of limits grew from nine to ten: the counts and the lists of which limits
  apply to each hazard, in `test/unit.mjs` and `test/unit/c064-river-limits.test.mjs`.

### Fixed: PV farms, hyphenated solar and wind farms, and "Hyperscaler" reach the class they name (c143)

"Solar farm" was industrial and "Solar PV farm" agricultural; "Hyperscale" was a data centre and "Hyperscaler" the assumed
office. Two parts of two patterns are widened so that these spellings read alike. No class, class order or constant changes.

- Industrial: `\b(?:solar|wind) ?(?:farm|park)s?\b` becomes `\b(?:solar|wind|pv|photovoltaic)[- ]?(?:farm|park)s?\b`.
  "PV" counts only as a whole word directly before "farm" or "park", so "Farm with PV panels" stays agricultural.
- Data centre: `\bhyperscale\b` becomes `\bhyperscale(?:rs?)?\b`.
- **Type texts that change class** (the class `key`; "assumed_office" is shown as "Office (assumed: type not recognised)").
  33 texts, each pinned by the unit test against all eleven patterns in order:

  | Type text | Before | After | Matches after | Pair |
  |---|---|---|---|---|
  | Solar PV farm, Solar PV farms, PV farm, PV farms, Photovoltaic farm, Photovoltaic farms, Solar photovoltaic farm, PV-farm, PVfarm, Photovoltaic-farm, Solar PV-farm | `agricultural` | `industrial` | `pv` or `photovoltaic`, then "farm" | B |
  | Solar-farm, Solar-farms, Wind-farm, Wind-farms, Wind-farm office | `agricultural` | `industrial` | "solar" or "wind", a hyphen, "farm" | B |
  | Solar PV park, Solar PV parks, PV park, PV parks, Photovoltaic park, Photovoltaic parks, PV-park, PVpark | `assumed_office` | `industrial` | `pv` or `photovoltaic`, then "park" | C |
  | Solar-park, Solar-parks, Wind-park, Wind-parks | `assumed_office` | `industrial` | "solar" or "wind", a hyphen, "park" | C |
  | Hyperscaler, Hyperscalers, Hyperscaler DC | `assumed_office` | `data_centre` | `\bhyperscale(?:rs?)?\b` | K |
  | Hyperscaler campus, Hyperscaler office | `office` | `data_centre` | `\bhyperscale(?:rs?)?\b` | K |

  B is agricultural to industrial, C (assumed) office to industrial and K (assumed) office to data centre, as in c075's
  entry below.
- **For API users.** For an asset whose type text is in the table above, or holds "PV" or "photovoltaic" directly before
  "farm" or "park", "solar" or "wind" joined to "farm" or "park" by a hyphen, or "hyperscaler", and matches no earlier
  class, `class.key`, `class.label`, `class.hazus` and `class.recapture` change to those of the new class, and so do the
  figures that class sets. No benchmark case, sample asset or demo asset changes class: their types are "Data centre",
  "Industrial", "Warehouse", "Agricultural" and "Office".
- **Effect at Houston** (sample asset P04's site, river flood today, on the 1 km Aqueduct map; on the 90 m map the site is
  dry and every flood figure is 0). Expected annual damage is 0.046765% on the industrial curve (industrial, agricultural,
  data centre) and 0.034428% on the commercial curve (office). Flood downtime is 0.3952 days a year as agricultural,
  0.3648 as industrial, 0.8512 as office and 1.0944 as data centre; the flood part of operations lost is 0.0270685%,
  0.0019989%, 0.0233205% and 0.2998356%. By pair:

  | Pair | Expected annual damage | Flood downtime | Flood part of operations lost |
  |---|---|---|---|
  | B agricultural to industrial | 0% | -7.69% | -92.62% |
  | C (assumed) office to industrial | +35.83% | -57.14% | -91.43% |
  | K (assumed) office to data centre | +35.83% | +28.57% | +1185.71% |

- **The other hazards** (the same pairs and constants as c075's entry). Heat days lost: B -57% to -67%; C x 5.70 to x 6.67;
  K does not move. Cyclone downtime at loss ratios of 2%, 10%, 50% and 100%: B from zero at 2%, then x 20, x 10 and x 5
  (times 20 at a 10% loss, more below that, with no upper limit near 2%); C x 5, x 10, x 5 and x 3.33; K x 2, x 2, x 1.5
  and x 1.33, and the cyclone part of operations lost in K x 20, x 20, x 15 and x 13.3. Wildfire downtime in B is x 19.5.
- **Trade-offs.** Nobody knows how often these texts are typed. The new class is arguable for two of them: "Hyperscaler
  office" becomes a data centre, as "Hyperscale office" is, though the word can mean the company; "Wind-farm office"
  becomes industrial, as "Wind farm office" is. A farm whose name is "PV Farm" reads as industrial, so check the class
  label in the result. Solar and wind farms are industrial by AFC's own word list: the industrial figures were not
  calibrated for them, and this change makes the spellings agree, not the class right.
- Tests: `test/unit/c143-type-patterns.test.mjs` pins the 33 texts that change class and 25 that keep theirs (four storage
  texts moved to c167's test), and the classes of the 12 demo and 12 sample assets. No existing check and no pinned value
  changed.

### Changed: the wildfire text says the burning is for the land within about 25 km, and dense squares say the score is not lowered for density (c040)

No score, damage or money figure moves. The words of the wildfire result change, and the map's popup gains one figure.

- **What the share is of.** "The surrounding land" was wrong: the burned share is the mean of the four GFED5 0.25 degree
  cells round the square, a box about 55 km across. The asset's text, the hazard's measure and the popup now say "the land
  within about 25 km".
- **People per km2.** The popup gives the square's mean population density, for example "2859 people per km2 on average in
  the square". It sets no band. It is left out where there is no population figure.
- **A new sentence** where the square averages 1,500 people per km2 or more and the view is High or Very high: "The square
  averages 2859 people per km2, so much of this burning may be outside the built-up area: the damage is lowered for this,
  the score is not; a site at the edge of the built-up area can face more". It follows the fire weather note where there is
  one. It prints in the asset's wildfire note (card, Excel and PDF) and, for the asset's own square, under the card's map
  and the still maps. At the sample assets, Lagos carries it in all 19 views and Miami at 2100 under SSP5-8.5 and RCP8.5.
- **Why the score is not lowered.** 86 dense squares read High or Very high today, and the engine cannot tell a city core
  from a built-up edge among them. A hold of the band at Medium in dense squares was tested over the whole grid and not
  used, because homes burnt in two of the squares it would have lowered (Sylmar, Los Angeles, 2008; Tierrasanta, San
  Diego, 2003). A score from the land near the site is planned.
- **What was checked.** With the new words and the new sentence taken out, every wildfire band, trend, value, note and
  raised mark of all 612,800 squares with climate data in 19 views is as before, and so are the full results for the 12
  sample assets and for the public benchmark case points.
- **Tests.** A new file, `test/unit/c040-dense-wildfire.test.mjs`. The text pattern of c046's wildfire guard and the two
  popup strings in `test/unit.mjs` take the new words. The three wildfire hashes in `BASE_SHA` (P02, P03, P11) are recorded
  again for the new words, the `people` figure and Miami's sentence; with those undone each hashes to its old value.
- **Removed.** `test/unit/zz-c120-step0.test.mjs`, a temporary script left behind by c120.

### Fixed: missing flags on values borrowed from another scenario or year (c018)

Some views use data from another scenario or year because their own does not exist. Most said so; some did not. Now sea
level rise carries the flood-map flags, SSP2-4.5 and SSP5-8.5 flood views say their maps come from the matching RCP, future
cyclone damage says it scales STORM's one future run (SSP5-8.5, 2015-2050), up to that run's own change, and wildfire says
when it has no fire weather data (in RCP views, also when its SPEI-12 is then the matching SSP's). The scenario text says the
same. It adds that temperature rise is a model median at the asset's location, not the IPCC's assessed global warming, and
that the newest scenario set is expected to top out below SSP5-8.5. One figure still has no flag: 2030 local sea level, which
is interpolated within its own scenario. No score, damage or money figure has changed.

- Tests: `test/unit/c018-scenario-flags.test.mjs`.
- Pinned values that changed, because flags were added: the star and flag-line counts of P02's coastal flood and sea level
  rise PDFs (`test/unit.mjs`), the flag lists of `test/unit/c005-zip-export.test.mjs`, the `/api/flood-window` hashes of
  P02, P03 and P11 (their replies differ only in the notes of the six SSP2-4.5 and SSP5-8.5 views), and the key list of a
  future cyclone score in `test/unit/c038-cyclone-cap.test.mjs`, which now ends in `notes`.

### Removed: two dead test files (c098)

Tests only. No file in `src/`, `public/` or `scripts/` changes, so no score, impact, card, route or tool definition moves,
and the count of checks does not change.

- `test/fixtures/scores-main.json` is deleted. It held the SHA-256 hashes of c002's snapshot test, which c072 retired, and
  nothing has read it since.
- `test/unit/zz-scratch.test.mjs` is deleted. It was empty (one comment line, no checks), a leftover of c096's build.
- `test/fixtures/nominatim.json` stays: the tests use it.

### Documented: where the JRC flood curve points come from (c092)

No number changes. The flood damage curves are the JRC database's (spreadsheet of 30 October 2017), read by AFC in
December 2026 and checked against the CLIMADA and physrisk copies. They match the report's printed tables to
rounding except at 0 m and for North America industry, where the report's Table 3-12 is up to 0.031 lower and the
engine follows the database. The engine sets every curve to 0 at 0 m, leaving out the damage JRC gives North America
at 0 m for basements. The code comments, METHODOLOGY section 5 and its references, and DATA-LICENCES now say so.

### Fixed: page 1 of the PDF says when its Most exposed assets list is cut (c127)

The "Most exposed assets" list on page 1 of the portfolio PDF stops when the page runs out, and nothing said so: with a map
image the 12 sample assets give 6 of the 8 rows. A grey line under the list now gives the rows shown and says that every
asset is in the table, for example "6 of the 8 most exposed shown; every asset is in the Assets and scores table". Nothing is
printed when every row fits, as all 8 do for the sample assets without a map image. The summary PDF in the ZIP download is
made by the same code, so it carries the line too when its list is cut. No row, number or other page changes.

- Tests: `test/unit/c127-pdf-page1-cut-line.test.mjs`.
- Not in this change: the hazard PDF's map pages, which already mark a cut with "...".

### Changed: heat and cyclone table text print the figures that set the band, and heat's value is the band figure (c120)

Extreme heat's text prints the two counts that set its band, days above 35 C and days with a heat index of 39 C or more, and
the cyclone text prints the three storm rates a year. All are cut toward zero as the map's popups print them, so a printed
figure always agrees with its band. No score, band, damage, downtime or value at risk changes, and no benchmark case moves.

- **Heat's `value` changes meaning.** It was days above 35 C, rounded to the nearest day. It is now the higher of days above
  35 C and days with a heat index of 39 C or more, cut toward zero to whole days: the figure the band is set by, and the one
  the map's popup prints. Days above 35 C stay in `impact.hd35` (unrounded, and left out when it is zero) and first in the
  text, and the heat index counts stay in `impact.hi35` and `impact.hi39`. Anything that kept heat's `value` as days above
  35 C will see it rise wherever humid heat sets the band.
- **Heat's text.** Dhaka at 2050 under SSP5-8.5 reads "40 days a year above 35 C; 88 with a heat index of 39 C or more (15
  above 35 C in 1995-2014)", where it read "41 ...; 173 with a heat index of 35 C or more (16 ...)" beside the band "60 days
  or more". "1 days" is now "1 day". The whole-day heat counts in the hazard PDF's Figures and in the card's detail line (days
  above 30, 35 and 40 C, and tropical nights) are cut toward zero too, so one panel does not print 40 beside 41.
- **Cyclone text.** "Hurricane or typhoon-force winds (64 kt+) passed within 100 km 0.11 times a year in 1980 to 2024;
  tropical storms 0.33 a year; major storms (96 kt+) 0.04 a year" for Miami, in place of "about 1 in 9 years; tropical
  storms about 1 in 3 years". 11 hurricane passes in 45 seasons (0.244 a year, band 4) printed "about 1 in 4 years", which is
  band 5's words, and the major storm rate, which can set band 4 or 5, was never printed. The cyclone `value` (hurricane-force
  passes a year) is cut toward zero to two decimals, as the popup prints it. "under 0.01" is printed for a rate above zero but
  below it.
- **What moves, measured on the 12 sample sites in 19 views.** Heat's `value` changes in 118 of 228 asset-views and its text
  in all 228. At 2050 under SSP5-8.5: Miami 0 to 4, Mumbai 0 to 20, Dhaka 41 to 88, Manila 35 to 42, Lagos 0 to 22, Jakarta
  0 to 1. Today: Phoenix 142 to 141, Dhaka 16 to 15, Manila 1 to 0. At 2100 under SSP5-8.5: Miami 5 to 114, Lagos 5 to 229,
  Jakarta 2 to 253, the largest percentage rises from a figure above zero (humid heat sets those bands, with days above
  35 C at about 5, 5 and 2). The cyclone `value` falls by 0.01 at Houston (0.16 to 0.15) and Manila
  (0.36 to 0.35) in every view, and the cyclone text changes at the five sites with storms (Miami, Houston, Mumbai, Dhaka and
  Manila). Every score, impact, overall and risk figure is the same before and after (a hash of all of them, with heat's and
  cyclone's `value` and `text` left out, is equal).
- **Documents.** METHODOLOGY sections 2 and 4 say the print rule now covers heat's day counts and the cyclone rates, and
  section 6's Houston, Manila and Phoenix figures read 0.15, 0.35 and 141, as the engine prints them. The README's Phoenix
  excerpt is taken from a run.
- **Tests.** A new file, `test/unit/c120-heat-cyclone-text.test.mjs`: sweeps of the heat counts at every cut, for an SSP view,
  Today and RCP sums; every stored cyclone rate from 0 to 60 storms in 45 seasons; the 12 sample sites in all 19 views; and
  the Miami, Dhaka and 11-storm worked examples. One existing assertion changes, c004's figures test for Phoenix heat in
  `test/unit.mjs`, which now expects the hazard PDF's heat figures cut toward zero. `BASE_SHA` and `BASE_SWAP` pass unchanged.

### Fixed: type patterns no longer match short words inside longer ones, and some texts reach the class they name (c075)

The asset class is the first class, in a fixed order, whose pattern matches the free-text `type`. After the data centre pattern
(c068), five other patterns had the same two faults. A short word matched inside a longer one: "port" in "Sports centre" and
"Support office", "mall" in "Small office", "plant" in "Plantation", "mine" in "Minehead", "storey" read as a store. And a class
earlier in the order took a text meant for a later one: "Solar farm" read as agricultural, "Factory outlet" as industrial,
"Retail warehouse" as a warehouse. Only patterns change. The class order, the lookup, the default class, the unrecognised class
and every constant of every class are as before.

- Industrial, old: `/industr|factory|manufactur|plant|chemical|refiner|mill|works|foundry|mine|port|terminal|power|utility|substation|energy/i`.
- Industrial, new: `/industr|factory(?! outlet)|manufactur|\bplants?\b|chemical|refiner|mill(?:s|ing)?\b|works|foundry|\bmines?\b|\bmining\b|\bminerals?\b|\bports?\b|seaport|airport|heliport|freeport|\bexport processing\b|terminal|power|utility|substation|energy|\b(?:solar|wind) ?(?:farm|park)s?\b|\btank ?farms?\b/i`.
- Agricultural: `|smallholding` is added at the end (a smallholding is a small farm).
- Retail, old: `/retail|shop|store|mall|supermarket|outlet/i`. New: `/retail|shop|store(?!y)|\b(?:mega|super|mini)?malls?\b|supermarket|outlet/i`.
- Warehouse: `warehouse` becomes `(?<!retail )warehouse`. The lookbehind runs only in the Worker and in Node (the card does not
  import `src/impacts.js`), and both support it.
- Residential: `resid` becomes `\bresid`.
- Data centre: `|\bhyperscale\b` is added at the end, so "hyperscale" on its own is a data centre. The rest of the c068 pattern
  is as it was.
- Whole words: "port", "ports", "plant", "plants", "mine", "mines", "mining", "mineral", "minerals", "mall" and "malls" match
  as whole words. "mill", "mills" and "milling" match at the end of a word ("Sawmill", "Flour milling"). "resid" matches at
  the start of a word ("Residential", "Residence"). The meant compounds are kept: "seaport", "airport", "heliport",
  "freeport", "megamall", "supermall" and "minimall" ("Mini-mall" matches after its hyphen). "Mining", "minerals" and
  "export processing" are new industrial words, and so are solar and wind farms and parks and tank farms, as "power",
  "energy", "utility" and "terminal" already were. "Solar" on its own is not added, so "Solar panel shop" stays retail.
- **Type texts that change class** (the class `key`; "assumed_office" is shown as "Office (assumed: type not recognised)"). 31
  texts, each pinned by the unit test against all eleven patterns in order (the care and nursing home class of c034 moves
  none of them):

  | Type text | Before | After | Matches after |
  |---|---|---|---|
  | Plantation, Tea plantation | `industrial` | `agricultural` | `plantation` |
  | Solar farm, Wind farm, Windfarm | `agricultural` | `industrial` | the solar or wind farm word |
  | Tank farm | `agricultural` | `industrial` | `\btank ?farms?\b` |
  | Mining site, Bitcoin mining | `assumed_office` | `industrial` | `\bmining\b` |
  | Mining company office | `office` | `industrial` | `\bmining\b` |
  | Solar park, Wind park | `assumed_office` | `industrial` | the solar or wind park word |
  | Sports centre, Transport hub | `industrial` | `assumed_office` | none |
  | Coalmine, Goldmine | `industrial` | `assumed_office` | none |
  | Support office, Portsmouth office, Millennium office, Minehead office, Jasmine Court office | `industrial` | `office` | `office` |
  | Southport hospital | `industrial` | `hospital` | `hospital(?!ity)` |
  | Dental implant clinic | `industrial` | `healthcare` | `clinic` |
  | Factory outlet | `industrial` | `retail` | `outlet` |
  | Small office, Three-storey office | `retail` | `office` | `office` |
  | Multi-storey car park | `retail` | `assumed_office` | none |
  | Smallholding | `retail` | `agricultural` | `smallholding` |
  | Retail warehouse | `warehouse` | `retail` | `retail` |
  | Presidential office | `residential` | `office` | `office` |
  | Hyperscale campus | `office` | `data_centre` | `\bhyperscale\b` |
  | Hyperscale facility | `assumed_office` | `data_centre` | `\bhyperscale\b` |

  These stay as they were (84 texts, every plain word of every changed pattern): Hotel, Lodge, Resort, Hospitality suite
  (`hotel`); Warehouse, Data warehouse, Logistics hub, Distribution centre, Depot, Wholesale, Storage, Fulfilment centre,
  Cold store (`warehouse`); Residential, Residence, Home, Houses, Housing, Flat, Apartment, Dwelling, Condo, Millennium
  House office (`residential`); Industrial, Factory, Manufacturing, Plant, Power plant, Refinery, Mill, Sawmill, Flour
  milling, Steelworks, Chemical works, Foundry, Mine, Coal mines, Mineral processing, Port, Free port, Seaport, Airport,
  Heliport, Freeport, Export processing zone, Container terminal, Power station, Utility, Substation, Energy (`industrial`);
  Agricultural, Farm, Dairy farm, Winery, Vineyard, Cropland, Orchard, Greenhouse (`agricultural`); Retail, Shop, Bookshop,
  Shopping centre, Store, Department store, Superstore, Mall, Shopping mall, Megamall, Supermall, Mini-mall, Supermarket,
  Outlet, Solar panel shop (`retail`); Hospital (`hospital`); Clinic, Health centre, Medical centre (`healthcare`); Office,
  Bank, Headquarters, HQ, Professional services, Commercial, Campus (`office`). c068's 33 data centre rows are unchanged too,
  and so are c034's care and nursing home texts (`care_home`), which this change does not touch.
- **For API users.** For an asset whose type text is in the table above, or any other text that matched only through an
  in-word "port", "plant", "mall", "mine", "mill", "resid" or "storey", through the order faults fixed here, or through one
  of the new words, the result's `class` (`key`, `label`, `hazus` and `recapture`) changes to that of its new class, and so
  do the figures that class sets (below). The `classes` list is unchanged (eleven entries). No benchmark case, sample asset or
  demo asset changes class: their types are "Data centre", "Industrial", "Warehouse", "Agricultural" and "Office", each of
  which takes the same class as before.
- Effect, in the c068 worked example: an asset with value 18,000,000 and revenue 1,100,000 in North America, no flood
  protection, river flood depths of 0.3, 0.6, 0.9, 1.2, 1.8 and 2.6 m at the 2, 5, 10, 25, 100 and 1000-year return periods
  (the set the unit tests use), flood only for the money figures. Expected annual damage is 0.10945056 on the industrial
  curve (industrial, agricultural, warehouse, data centre), 0.08071842 on the commercial curve (office, assumed office,
  hospital, healthcare, retail) and 0.13532892 for residential. The flood part of operations lost is 0.424767% for
  industrial, 5.752055% agricultural, 5.243167% office, 20.972668% healthcare, 33.98137% hospital, 7.829291% retail and
  warehouse, 46.37874% residential and 67.213151% data centre. Annual loss is 1,974,782.52 industrial, 2,033,382.68
  agricultural, 1,510,606.40 office, 1,683,630.91 healthcare, 1,826,726.63 hospital, 1,539,053.76 retail, 2,056,232.28
  warehouse, 2,946,086.70 residential and 2,709,454.74 data centre. So, by pair of classes (an assumed office has the
  office constants):

  | Pair | Texts | Expected annual damage | Flood part of operations lost | Annual loss |
  |---|---|---|---|---|
  | A industrial to agricultural | Plantation, Tea plantation | 0% | 0.424767% to 5.752055%, +1254.2% | +2.97% |
  | B agricultural to industrial | Solar farm, Wind farm, Windfarm, Tank farm | 0% | -92.6% | -2.88% |
  | C (assumed) office to industrial | Mining site, Mining company office, Bitcoin mining, Solar park, Wind park | +35.6% | -91.9% | +30.73% |
  | D industrial to (assumed) office | Sports centre, Transport hub, Coalmine, Goldmine, Support office, Portsmouth office, Millennium office, Minehead office, Jasmine Court office | -26.25% | +1134.4% | -23.51% |
  | E industrial to hospital | Southport hospital | -26.25% | 0.424767% to 33.98137%, x 80, +7900% | -7.50% |
  | E2 industrial to healthcare | Dental implant clinic | -26.25% | +4837.5% | -14.74% |
  | F industrial to retail | Factory outlet | -26.25% | +1743.2% | -22.06% |
  | G retail to (assumed) office | Small office, Three-storey office, Multi-storey car park | 0% | -33.0% | -1.85% |
  | H retail to agricultural | Smallholding | +35.6% | -26.5% | +32.12% |
  | I warehouse to retail | Retail warehouse | -26.25% | 0% | -25.15% |
  | J residential to office | Presidential office | -40.35% | -88.7% | -48.72% |
  | K (assumed) office to data centre | Hyperscale campus, Hyperscale facility | +35.6% | 5.243167% to 67.213151%, +1181.9% | +79.36% |

  Heat days lost (by the 32.5, 37.5 and 42.5 C bins; each class sets a work intensity and a share of time in conditioned
  space): A industrial (moderate, 50%) to agricultural (heavy, 0%) x 2.33 to x 3.02 (+133% to +202%), B the inverse (-57% to
  -67%); C office (light, 90%) to industrial x 5.70 to x 6.67 (+470% to +567%), and D, E, E2 and F the inverse (-82.5% to
  -85.0%); H retail (light, 90%) to agricultural x 13.29 to x 20.14 (+1229% to +1914%); I warehouse (moderate, 25%) to retail
  x 0.100 to x 0.117 (-88% to -90%); J residential has no heat setting, so an office starts losing heat days from zero; G
  and K have the same heat setting and do not move. Cyclone downtime (the class multiplier at loss ratios of 2%, 10%, 50%
  and 100%): B agricultural to industrial from zero at 2%, then x 20, x 10 and x 5 (the operations part is x 1.6 at 10%
  after recapture), and A the inverse; C x 5, x 10, x 5 and x 3.33, and D the inverse; E and E2 x 0.2, x 0.5, x 0.5 and
  x 0.5; F x 0.2, x 0.1, x 0.3 and x 0.4; H to zero at 2%, then x 0.5, x 0.33 and x 0.5; I x 0.5 at 10%, otherwise equal; J
  from zero at 2%, then x 0.2, x 0.2 and x 0.3; K x 2, x 2, x 1.5 and x 1.33 (the operations part x 20, x 20, x 15 and
  x 13.3, as recapture falls from 0.9 to 0). Wildfire downtime uses the same multipliers at an 11% loss, so B is x 19.5 there.
- Trade-off. Three texts fall to the assumed office for want of a class: "Sports centre" and "Transport hub" (industrial
  before) and "Multi-storey car park" (retail before). One-word "Coalmine" and "Goldmine" also leave industrial for the
  assumed office, the price of matching "mine" only as a whole word, which frees "Jasmine Court office" and "Minehead
  office". Industrial comes before agricultural, retail, hospital, healthcare and office, so a text with one of its new
  words ("mining", "minerals", "freeport", "export processing", a solar or wind farm or park, a tank farm) is industrial
  even when it also names one of those classes ("Mining company office", as "Energy company office" already is; "Wind farm
  office"). "Bitcoin mining" becomes industrial though it is closer to a data centre. A solar farm is placed in industrial by
  the engine's own word list, not because IND1 constants were calibrated for it: Hazus's building occupancy classes have
  none for generation sites; its utility inventory lists power plants by capacity and substations by voltage, which the
  engine does not use.
- Found and not changed (for the orchestrator): names, not kinds ("Port Louis office", "Freeport office", "Orchard Road
  office", "Bishopsgate office", "Millennium House office" and "Networks office" still match an earlier class by a word of
  their name); order ("Energy company office" is industrial, "Power distribution substation" (changed by c167) and "Data
  storage" are warehouses); "Solar" on its own and "Solar array" stay the assumed office; the solar and wind word needs
  "solar" or "wind" followed by "farm" or "park", with a space or nothing between, so "Solar PV farm", "PV farm", "Photovoltaic farm",
  "Solar-farm" and "Wind-farm" still read as agricultural through `farm` (changed by c143); `bank` is unchanged (an
  in-word match changes the label, never a number). Missing classes, not added: energy, education, leisure, transport
  and quarry. Care and nursing homes have their own class since c034.
- Tests: `test/unit/c075-type-patterns.test.mjs` maps the 31 texts that change class and the 84 that keep theirs to their
  class key (the table above, in both directions), and checks that "  Warehouse  " still finds the warehouse class (carried
  from c074). No existing check and no pinned value changed. The README `type` row's example of a name that matches an
  earlier class is now "Millennium House office" (residential, from "house"), as "Southport hospital" is a hospital.

### Changed: the river flood limits say small rivers are not modelled (wording only, c064)

No score, band, damage, downtime, value at risk or present value changes.

- A new Limits item: small rivers and streams are in neither river map (the 90 m JRC map models rivers that drain more than
  500 km2; the 1 km Aqueduct map only rivers above a size threshold), so a Very low river score can mean the river is not
  modelled. It also gives the Earth Engine data catalogue's advice on what the 1 km maps are not suitable for. `METHOD.limits`
  now has nine items, and `LIMIT_HAZARDS` (c004's tags for the per-hazard PDFs) gains `["river_flood"]` at the same place, so
  the river flood PDF prints the new item and the coastal, sea level and temperature PDFs' lists move to the new positions.
  No other hazard's PDF prints it.
- River band 1 and its score text say smaller rivers and streams are not mapped. Where the 1 km river map has no value at the
  asset and no flood is mapped within about 1 km, the river score text says there is no river flood data (it is still scored
  Very low).
- The protection Limits item says the standard is held at today's return period in every future view, which assumes defences
  are raised (c062).
- The text client, `README.md` and `docs/METHODOLOGY.md` sections 4, 7 and 8 follow. Section 7's two small-river points are
  one. METHODOLOGY cites Winsemius et al. (2013), Tiggeloven et al. (2020) and the Earth Engine entry.
- Tests: `test/unit/c064-river-limits.test.mjs` checks the wording, the band 1 texts on both river maps and the hazard PDFs'
  limits. In `test/unit.mjs` the existing limits checks follow the new item (count 9, the coast and wind items one place on,
  and c004's tag positions).

### Changed: temperature rise no longer counts towards the overall score (c042)

Temperature rise is now an indicator (AFC's choice, decided on 8 December 2026). It keeps its score, value and text in every
view and stays a row in the card, the table, the charts, the PDF, the text report and the exports, but the overall score is
the highest score of the other eight hazards. It also leaves `overall.chronic`, `overall.drivers` and `overall.high_count`, so the overall is
still the higher of the acute and chronic maxima. The hazard list in the full result and in the card carries
`indicator: true` on temperature rise only. Today does not change, because temperature rise has no Today score. No hazard
score, damage, downtime or value at risk changes, and no benchmark case moves.

- **What moves, measured on the 12 sample sites in 19 views** (the sample portfolio read on the maps that ship with the
  server, without the 90 m river maps; a site's river flood score can differ with them). 7 of 228 overall scores fall, all
  in 2100 and all where temperature rise was the only top score: Rotterdam and Sydney from 5 to 4, and Santa Rosa from 5 to
  3, at 2100 under SSP5-8.5 and under RCP8.5; Santa Rosa from 4 to 3 at 2100 under SSP2-4.5. The largest move is 5 to 3
  (40%). At 2100 under SSP5-8.5 the sample goes from 12 Very high to 9 Very high, 2 High and 1 Medium, and the share of
  value at High or above from 100% to 98%. London stays Very high there, because drought is also 5. Temperature rise at 2100
  under SSP5-8.5 is 3.1 to 5.1 C at the 12 sites, so all 12 score 5 for it.
- **Where it shows.** The overall score and its drivers in every output; the portfolio counts by band and the share of
  value at High or above; "Main hazards" in the card's summary line; the "Why the High and Very high scores" list in the
  text report; `high_hazards_2050_ssp585` in the compact result, which no longer lists Temperature rise (the compact result's
  note says so); the card's map colours, sort and chart bubbles, which follow the overall score.
- **Wording.** `METHOD.scale` (so METHODOLOGY section 8, the methodology page, the PDF, the Excel file and the card's "About
  these scores" panel), the text report's opening, the PDF's opening paragraph and the CSV footer (`csvClosing`, which the
  ZIP's README prints too) say temperature rise is left out. The methodology page adds that this is AFC's choice and not taken from a published method; the sentence about the
  highest hazard is as before. METHODOLOGY sections 2 and 5 say the same, with the measured figures, and the README excerpt is
  regenerated from a run (Rotterdam's 2100 SSP5-8.5 column and Phoenix's "Why" line change).
- **The card.** The Warming cell tooltip and the detail panel add "(not counted in the overall score)", and a line under
  the table in a future view says what the overall score leaves out.
- **Tests.** The overall check over the sample now counts every hazard except the indicator. New checks: `overall()` on
  hand-built scores, exactly one indicator, the old `overall()` as a reference (the acute maximum, "worse than today" and
  Today are as before, and the score moves only where temperature rise is the only top score), the texts above, that
  temperature rise scores 5 at all 12 sample sites at 2100 under SSP5-8.5 and runs from +3.1 C to +5.1 C there
  (METHODOLOGY section 5 gives the range; the methodology page says the top band), and a printed table of every overall
  score before and after.

### Fixed: the ZIP's README says what the status column of maps/index.csv means (c132)

The README line for `maps/index.csv` now names the column `status` and explains its three words: `drawn` (the picture is in
`maps/`), `not drawn` (no picture of this map in this ZIP) and `left out` (to keep the ZIP under 24 MiB). It said only
"whether it was drawn", which hid that `not drawn` can mean a map that was drawn but whose picture could not be made. Text
only: no score, impact, value at risk, card control or route changes.

- **Change.** One line of `readme()` in `src/zipexport.js`. The 24 is `ZIP_BUDGET / 1048576`, as in the README's "Left out"
  heading. For a `not drawn` map whose picture failed, the line says the asset's hazard PDF still shows the map, if that PDF is
  in this ZIP (the PDF is made from the same draws, `buildHazardPdf` in `src/report.js`).
- **Size.** The line is about 240 bytes longer. Measured on 19 December 2026 at the 12 sample assets, the README is 3,408 bytes
  and `maps/index.csv` 34,719 bytes before deflate, 38,127 together, well inside the 65,536 bytes kept for them.
- **Tests.** `test/unit/c132-zip-readme-status.test.mjs`: the line as written, one ZIP of sample asset P02 for each status
  (all tiles read, no tile read, a budget the report files already use up), and that the statuses in the index are exactly the
  three the line names. No existing test changes: none names the old wording.
- **Not in this change.** The Today stop label in the card works for a person. The control the card check cannot click is the
  hidden "Today" of the Compare "Right side" row, so that fix belongs to the check, not the card (spec c132). The other points
  of the idea (a map picture that fails to encode, test 9's date, the phrase about c004's `notes` in c005's entry) were done
  in c005's round 1.

### Fixed: a score at an exact band cut no longer comes out one band low (c137)

Drought, extreme heat (RCP views), changing rainfall (SSP views) and, through the warmer-and-drier rule, wildfire scores rise
by one band at a cell where the stored data put a figure exactly on a band cut, and the overall score with them where one of
these is the worst hazard. Every move is up, by one band, to the band the band words give for the stored figure. Nothing else
moves: not temperature rise, annual rainfall, the flood, cyclone and sea level scores, any damage, downtime or loss, or the
benchmark. A report made before this change can show one band lower at such a cell than one made after it.

- **The fault.** `climateOf` (`src/hazards.js`) makes four kinds of figure from two stored values: the SPEI-12 change (a
  difference), the RCP days above 35 C and 40 C and the RCP longest dry spell (a baseline plus a stored change), the SSP dry
  spell change (a difference) and the SSP Rx5day change (a ratio). Each stored value is a whole number over the layer's scale,
  but the difference, sum or ratio was taken in floating point and banded as it came. Where the stored values put it exactly
  on a cut it could land a hair under: SPEI 0.40 less 0.70 is a fall of exactly 0.30 (band 3, "0.3 to 0.49"), but
  0.4 - 0.7 is -0.29999999999999993 and scored band 2. The same fall at another baseline could land on the cut, so one stored
  change got two bands, always erring low. An exact fall of 0.10 read "Little change" while an exact rise of 0.10 read
  "Wetter". Over every possible pair of stored values, an exact change lands under its cut in 367 of 1,204 SPEI cases (every
  baseline from -1.50 to +1.50, the four cuts), 732 of 14,644 RCP heat sums and 1,195 of 14,743 Rx5day ratios (spec review of
  c137, 19 December 2026).
- **The change.** Four lines of `climateOf`. The SPEI change is rounded to 0.01 (`r2`); the RCP day counts, in `add`, and the SSP
  dry spell change to 0.1 day (`r1`); the Rx5day ratio to a millionth of a point. The first three are the grids the layers are
  stored on. The millionth is AFC's choice: an exact ratio of two int16 values is either a whole cut or at least 1/32,767 =
  0.0000305 from it, so rounding to a millionth cannot cross a cut. A figure that is one stored value (temperature rise,
  annual rainfall, heat index, fire weather) is not touched. `band`, the cuts, the band words, `printed` and `toward0` are not
  changed. With the figure snapped, c046's `printed` never has to step for these figures. A test now fails if a layer the snap
  reads is rebuilt at another scale.
- **The count** (first, before any test was edited). At the 12 sample assets, 19 views and 9 hazards (2,052 scores): 0 scores
  move, and no other field of the full result changes. In the 12 hazard windows of the unit test (384,948 square-views,
  17 x 17 squares): drought 288 band digits up one (of 62,424), changing rainfall 9 (of 62,424), and none for extreme heat,
  wildfire, cyclone or temperature rise. None goes down or by two bands, and each is at a square whose snapped figure is
  exactly a cut. How many squares of the whole map sit exactly on a cut is not known: it is a property of the data.
- **Floats that move.** The unrounded figures move by float noise only: the RCP day counts and the SSP dry spell change by at
  most 3e-14 days, SPEI by 4e-16, and the heat impact's `lost_days` and `hours_lost_pct` by under 1e-15 relative. The Rx5day
  ratio moves by at most 5e-7 of a point, which is the step. Where a stored dry spell change is exactly a half day and the float
  had put it under, the text's change moves by one day (11.499999999999996 printed "+11", now 11.5 prints "+12"). The same holds
  for the days in extreme heat's `value` and text and for the RCP dry spell days in the drought text, where a stored sum is
  exactly a half day. None of these figures moved at the 12 sample assets, and no score reads them.
- **What users see.** Drought `value` at a cut moves from -0.29 to -0.30 (3%) and its word with it; the heat popup from 1 to 2
  days; the Rx5day figure in the rainfall text from "+9%" to "+10%"; and a wildfire score is raised where there is no fire
  weather layer, today's band is 2 to 4, the warming is 1.0 C or more and the stored SPEI fall is exactly 0.30. The c046 entry
  below was written before this change: it says the table prints -0.29 at an exact fall of 0.30, and it now prints -0.30.
- **A consistency fix, not an accuracy fix.** The tiles round each value to its step when they are built
  (`scripts/grids/build_clim.py`), so the change behind a stored difference lies within about one step either side of it.
  The score now follows the stored figure, its printed value and the band words, and the two sides of a cut agree. It does not
  bring any score closer to the source data.
- **Stored hashes.** `BASE_SHA`: 16 of the 21 hashes hold as they were, including all of flood, cyclone and temperature rise
  (the three cyclone hashes are c038's). Five are recorded again: drought and changing rainfall of P02 and P03, and drought of
  P11. Each differs from the base commit's reply only at 83 square-views (28, 6, 24, 1 and 24), where the band digit is one
  higher and the popup figure that follows moves, at a figure that is exactly a cut. `BASE_SWAP` is unchanged.
- **Tests.** `test/unit/c137-snap-to-grid.test.mjs` (35 checks): the six worked examples; the SPEI difference of 180,901 stored
  pairs (baselines -1.50 to +1.50, futures -3.00 to +3.00), the SPEI fall of exactly each cut at 301 baselines, the RCP heat sum at each cut for every baseline from 0 to 366.0 days, every exact
  Rx5day pair over the int16 range (14,743) and the 262,136 changes either side of a cut; the day sums and differences
  away from a cut; one stored value passing through unchanged; the guards of the RCP sum; and the layer scales. In
  `test/unit.mjs`, the two assertions that held the fault as expected behaviour are changed in place (SPEI 0.40 less 0.70 is
  band 3 and prints -0.30; RCP heat 2.3 less 0.3 is band 2 and prints 2). In `test/unit/c046-band-edges.test.mjs`, the SPEI
  and Rx5day binary cases are changed the same way, and the Rx5day text check now compares with the figure worked out in the
  test. Its sweep follows the snapped figure and passes unchanged.

### Fixed: cyclone damage stops at STORM's own change, and the cyclone note follows the damage (c038)

2100 cyclone damage, downtime and value at risk change at every site with cyclone damage: down where STORM's winds rise and up
where they fall (Dhaka's damage at 2100 under SSP5-8.5 rises from 0.00085% to 0.046% of value a year). Where STORM's change differs
in sign between return periods, as at Houston, damage can move either way, by little (-0.3% at 2100 under SSP5-8.5, +0.04% under
SSP2-4.5). SSP2-4.5 and SSP5-8.5 (and RCP4.5 and RCP8.5) now give the same cyclone figures at 2100, those of SSP5-8.5 at 2050.
Scores, bands, the overall score, every other hazard and the benchmark do not move.

- **Cause.** STORM's one future run (SSP5-8.5, 2015-2050) was scaled by k = global warming / 1.5 C with no upper limit, so 2100
  winds were 2.33 times (SSP5-8.5) or 1.2 times (SSP2-4.5) STORM's own change from today's, in whichever direction a site moves.
  Where STORM's winds fall, as in the Bay of Bengal (Bloemendaal et al. 2022), the stretched fall took them under the damage
  curve's threshold, and the note still said "stronger storms projected".
- **Change.** `windsOf()` in `src/hazards.js`: k = min(1, max(0, warming / 1.5)). Only four views change: ssp245_2100,
  ssp585_2100, rcp45_2100 and rcp85_2100. Their cyclone damage, downtime, 1-in-100 wind and damage ratio equal SSP5-8.5 2050's
  exactly. Every view with k at or below 1 (all 2030 and 2050 views, SSP1-2.6 and RCP2.6) is unchanged. The cap is the number 1,
  "STORM's own change"; no new data and no new constant.
- **Note and arrow.** The cyclone note of a future view with an IBTrACS score of 2 or more is now set in `scoreLocation()` from
  the damage, compared at 3 decimals of the percentage a year: STORM's winds give higher, lower or about the same cyclone damage
  here than today. The up arrow shows only where damage is higher. Where STORM gives no winds at the site, or present winds and no
  future winds, the note says so. The note reaches the reply, the card's detail, the Excel export and the per-hazard PDF. The card,
  its map squares and the tool definitions are unchanged. The HAZARDS `source` text of the cyclone hazard (every reply, the card's
  map caption, the public methods page, the screening PDF's method page and the per-hazard PDF) now says the change is held at
  STORM's own.
- **Size on the 12 sample assets** (cyclone damage a year at 2100 under SSP5-8.5, 17 December 2026): Dhaka 0.00085% to 0.046%
  (about 54 times); Miami 0.251% to 0.194% (-23%); Mumbai -14%; Manila -33%; Houston -0.3%; Phoenix, Sydney and Santa Rosa, where
  STORM gives almost no damage (under 0.006% of value a year at 2050), -77%, -80% and -99.99%; Jakarta, none at 2050, 0.040% to 0.
  Value at risk to 2100 under SSP5-8.5 moves with it. Measured on 19 December 2026, on the Green Book discount schedule (c015),
  as `pv.ssp585` to 2100 as a percentage of value, all hazards together, before (the same code with the cap taken out) and after:
  Dhaka's `damage_pct_2100` 1.792% to 2.096% (+0.304 points) and its climate change part, `climate_pct_2100`, -2.940% to -2.637%;
  Miami's `damage_pct_2100` 6.709% to 6.327% (-0.382 points) and `climate_pct_2100` 1.339% to 0.957%. The climate change part
  moves by the same points as the total, because today's loss held flat, which it is measured against, does not change. In money
  (`climate_value_2100`, damage and disruption together): Dhaka 3,412,143 to 3,441,380; Miami 1,444,329 to 1,183,544.
- **Other outputs that move at the same four views.** The 1-in-100 event damage reads each view's cyclone damage ratio. So
  `by.tropical_cyclone.dr100_pct` changes wherever an asset has cyclone damage; `risk.per[view].tail_100_pct`, `tail_100_loss`
  and `tail_100_hazard` change wherever cyclone is the worst of the asset's three hazards with a 1-in-100 damage ratio (and the
  hazard named can change); `summary.by_horizon[view].tail_largest` changes wherever such an asset has, or takes, the largest
  1-in-100 loss; and `climate_pct_2100` and `climate_value_2100` (above) change wherever cyclone damage does. At 2100 under
  SSP5-8.5, Dhaka's `tail_100_pct` goes from 0.047% to 0.666% of value, and Miami's from 7.384% to 5.593% (cyclone is the worst
  hazard in both).
- **The held value is an assumption, not a projection.** No open dataset gives local cyclone winds for 2100. Where STORM's winds
  rise, 2100 cyclone damage is now probably an underestimate, not a forecast: all four STORM models agree that mean maximum winds
  rise by 2050.
  `docs/METHODOLOGY.md` (data table, "Cyclone winds", the limits and the references) says so.
- **Tests.** New `test/unit/c038-cyclone-cap.test.mjs` (248 checks: a falling and a rising synthetic site, no STORM winds, no
  STORM future winds, no change, score 1, the sample portfolio's identity and Dhaka, `climateScores` and the map notes). Pinned
  values: the three `tropical_cyclone` entries of `BASE_SHA` (P02, P03, P11) are recorded again, because the `source` text of the
  reply is the only thing that differs (the other 18 hashes pass, and main's text put back returns the old hashes). The branch
  retires no test and adds 248 checks; the unit total on this head is 1,618.

### Fixed: care and nursing homes take the Hazus nursing home class (RES6), not the residential one (c034)

The asset class is the first class, in a fixed order, whose pattern matches the free-text `type`. "Care home", "Nursing home"
and "Residential care" matched the residential class through `\bhomes?\b` or `resid`, which come before the healthcare class,
so these assets took a block of flats' flood restoration months (Hazus RES3) and no output recapture. Hazus classes a nursing
home as RES6 (Flood Technical Manual 2.1, Table 14.11), with its own restoration row (Table 14.12) and a recapture of 0.60
(Table 14.16). One class is added, `care_home`, between warehouse and residential. Every other pattern, the rest of the
class order, the default class and every other constant are as before. Flood damage, heat, and wind and wildfire downtime
days do not change.

- New pattern: `/\b(?:care|nursing)[- ]homes?\b|\bresidential care\b/i`. Every text it matches is also matched by the
  residential pattern, and the new class comes after hotel, data centre and warehouse, so the only move is from residential
  to care home. No industrial, hospital, healthcare, office or assumed office text moves.
- Constants: label "Care and nursing home", Hazus class RES6 (Table 14.11, manual page 14-24). Flood restoration months
  [14, 18.5, 25, 18] (Table 14.12, page 14-29: physical mid-points of 8, 12.5 and 19 months plus 1 for dry-out, 2 for
  inspections and permits and 3 for contractor availability; total loss 12 + 6 months, as for every banded class). The third
  band's 25 months is above the 24-month cap, so it counts as 24. Recapture 0.6 (Table 14.16, page 14-36). Damage curve
  (JRC residential), wind multipliers `[0, 0, 0.5, 1, 1]` and no heat setting are residential's, AFC's judgement: JRC has no
  curve for care buildings, the RES6 row of Hazus Hurricane Table 8-15 has not been read, and no source gives a care home's
  work intensity. The orchestrator chose recapture 0.6, the printed Hazus figure, over 0 (decision of 18 December 2026).
- **Type texts that change class** (`residential` before, `care_home` after): Care home, Care homes, CARE HOME, Nursing home,
  Nursing homes, Nursing-home, Hospital care home, Residential care home, Residential care, Residential care facility,
  Child care home and Foster care home. Any other residential text with "care home" or "nursing home" as separate words,
  or "residential care", moves too, unless it holds a hotel, data centre or warehouse word, which takes it first.
- **Type texts that keep their class:** Home, Homes, Retirement home, Old people's home, Senior housing, Sheltered housing,
  Childcare home (one word) and Home care office stay `residential`. Care homeless shelter stays `healthcare`. Carehome and
  Nursinghome (one word), Assisted living, Assisted living facility, Skilled nursing facility, Nursing facility, Aged care
  facility, Hospice, Memory care, Elderly care and Aged care stay the assumed office, shown as "Office (assumed: type not
  recognised)": type "care home" for a care home. "Hospital nursing facility" stays `hospital`, "Port Talbot nursing
  facility" `industrial`, "Medical centre and nursing facility" `healthcare` and "Assisted living office" `office`.
- **For API users.** For an asset whose type moves, `class.key`, `class.label`, `class.hazus` and `class.recapture` in the
  result change (`care_home`, "Care and nursing home", "RES6", 0.6). The `classes` list has eleven entries, not ten, and the
  exports' methods table gains one row: "Care and nursing home, RES6, Residential, 60%". No benchmark case or sample asset
  is a care home, so none changes.
- Effect, per event, for an asset that moves: flood downtime +12.0% (0 to 1.2 m), +15.6% (1.2 to 2.4 m), +2.8% (1.2 to
  2.4 m at 50% damage or more, a total loss) and +33.3% (2.4 m and deeper); flood operations lost -55.2%, -53.75%, -58.9% and
  -46.7% in the same four cases. Wind and wildfire downtime days are unchanged, and the operations part of each falls by 60%
  (recapture from 0 to 0.6). Worked example, an asset with value 18,000,000 and revenue 1,100,000 in North America, no flood
  protection, river flood depths of 0.3, 0.6, 0.9, 1.2, 1.8 and 2.6 m at the 2, 5, 10, 25, 100 and 1000-year return periods
  (the set the unit tests use), flood only, typed "Block of flats" before and "Care home" after: expected annual damage
  0.13532892 both times; flood downtime 169.2824 days a year before and 191.3756 after (+13.05%); the flood part of operations
  lost 46.37874% before and 20.97267% after (-54.78%); annual loss 2,946,086.70 before and 2,666,619.91 after (-9.49%).
- Trade-off: Hazus calls its restoration times draft estimates, and its recapture factors come from an earthquake table;
  no calibration of the RES6 row against observed care home closures was found. A care home whose residents must move out
  may not make up lost resident-days later, in which case operations lost are understated. The recapture of every class,
  this one included, is a question for a later study. "Retirement home" stays residential, as it can mean independent
  housing.
- Tests: `test/unit/c034-care-homes.test.mjs` pins the 10 changing texts, the two more above and every kept text to their
  class key, the class's fields, residential's damage curve, wind multipliers and heat, six flood downtime values, the
  worked example, and the class list. Five existing checks in `test/unit.mjs` change because the class now exists:
  "Care home" maps to `care_home` (it was pinned as `residential`), the class count is 11 (was 10), the downtime sweep names
  a type for the new class, the recapture list gains `["care_home", 0.6]`, and the Excel Method sheet check also lists
  "Care and nursing home" and "RES6". No pinned value of any other class changes.
- Not in this change, left for later items: the RES6 row of Hazus Hurricane Table 8-15, the words "assisted living",
  "nursing facility" and "aged care facility" and the one-word "carehome" and "nursinghome", and a heat setting for care homes.

### Fixed: the figures that set a climate band are printed toward zero, so a printed figure agrees with its band (c046)

The printed figures of temperature rise, changing rainfall and drought, in the table, the downloads and the map, are
rounded toward zero to the precision shown, so a figure always agrees with its band. Every score, band, cut, damage,
downtime and value at risk is unchanged.

- **The fault.** A climate score bands the unrounded figure, but the table's `value` and `text` rounded to the nearest.
  A warming of 1.46 C is band 2 ("1.0 to 1.4 C") and printed "+1.5 C". Since c002 the map's popups print these figures
  toward zero, so one card could show two figures for one quantity.
- **The change.** `climateScores` (`src/hazards.js`) prints `value` and the figure in `text` of `temperature_rise` (0.1 C),
  `precipitation_change` (1%: the annual figure and the wettest 5 days) and `drought` (0.01) through `printed` and
  `toward0`, the helpers the popups use. Where cutting would land a figure just under a band edge on the edge (a
  difference or ratio of stored values, such as SPEI 0.4 less 0.7), it is one step nearer zero. Drought's word
  ("Drier", "Wetter", "Little change") reads the printed figure. Wildfire's warmer-and-drier note prints the same two
  figures as the temperature and drought rows; its rule still reads the unrounded figures. The table, the Excel
  download, the hazard PDF, the text report, the full result and the popups now print one figure for each.
- **What users see.** `value` and the figures in `text` move by one print step at most, toward zero: 0.1 C, one
  point of rainfall, 0.01 of SPEI-12. A figure under one print step prints zero ("+0.0 C", "+0%"). Temperature and
  rainfall carry a small bias toward the smaller change: on the stored grids it averages 0.045 C (temperature, 0.01 C
  grid) and 0.45 points (annual rainfall, 0.1% grid). At the 12 sample assets in the 18 future views, 93 of 216
  temperature figures and 188 of 432 rainfall figures print one step lower, no drought figure moves, and no score,
  impact, asset risk or overall figure changes.
- **Drought moves only at exact cuts.** SPEI-12 is stored to 0.01, the step drought prints at, so for drought cutting
  toward zero equals rounding to the nearest, except where the score bands a float error. SPEI 0.70 and 0.40 are a
  stored fall of exactly 0.30, which the band words put in band 3, but 0.4 less 0.7 is -0.29999999999999993 and scores
  band 2. The table used to print the stored -0.30 under band 2's words. It now prints -0.29, one step from the stored
  difference and the figure the popup has printed since c002. For each of 301 baseline values from -1.50 to +1.50, an
  exact fall of 0.10 lands under its cut at 160 of them, 0.30 at 67, 0.50 at 44 and 0.80 at 96; for Rx5day, an exact
  10% rise in 17 of 181 (measured in the spec review of c046, 18 December 2026). The word now reads the printed figure,
  so SPEI 0.30 less 0.20 (0.09999999999999998, which an exact rise of 0.10 gives at 160 of the 301 baselines) prints
  "Wetter: SPEI-12 drought index +0.10", as the value and the popup already did. A stored fall of exactly 0.10 (0.2 less 0.3) prints "Little change" and -0.09. The
  cause is banding a difference of stored values without snapping it to its grid. It is on main already, in the score and
  the map, and this change neither causes nor cures it: a cure would move those scores up one band, to what the band
  words say.
- **Left as they were.** Extreme heat's text and `value`, the fire weather ratio note and the cyclone wording ("about 1
  in N years") keep their rounding. Wildfire's burnt share already falls inside its band's words.
- **Tests.** `test/unit/c046-band-edges.test.mjs`: every band cut of the four figures, both signs, with the figure a
  hair under, on and over the cut and half a print step either side; the binary cases above; printed zeros; the
  warmer-and-drier note; the burnt share; and, at the 12 sample assets, that the table's `value` is the popup's figure.
  No existing test, `BASE_SHA` or `BASE_SWAP` hash changes.

### Added: a ZIP of the downloads, with the charts, the maps and the per-hazard PDFs (v3 maps 5, c005)

No score, impact, value at risk, existing download (Excel, CSV, PDF summary, the PDF for one asset and hazard), text or tool
definition changes, and no library, origin or Content Security Policy entry is added. The card gains one button, "Download ZIP
(reports, charts, maps)". The ZIP is not made by the MCP tool.

- `POST /api/export` with `"format": "zip"` re-scores the located assets as the other formats do and answers a private link, kept
  for 24 hours, to one ZIP. It holds the PDF summary (with the card's map picture when the card sent one), the Excel workbook and
  the CSV; the seven charts of the PDF summary as PNGs (Today and 2050 under SSP5-8.5); for each of the 12 most exposed located
  assets (the PDF's "most exposed" order, 2050 under SSP5-8.5), its 18 hazard maps as PNGs and its nine per-hazard PDFs; a
  `maps/index.csv` with one row for each map; and a `README.txt`. Assets without maps are named in the README.
- A part that cannot be made is left out and named in the README ("Not included"). The whole ZIP is kept under 24 MiB, under the
  25 MiB a KV value may hold: a map or PDF that would take it over, and every one after it, is left out and listed ("Left out to
  keep the ZIP under 24 MiB"). If nothing could be made, or the file cannot be stored, the answer is 500 with "The ZIP couldn't be
  made. Please try again." and no stack. An unknown format answers 400 with "Format must be csv, xlsx, pdf or zip." (it said "csv,
  xlsx or pdf.").
- No library: the ZIP is written by the engine's own writer (the one that makes the .xlsx) and the chart PNGs by the PNG encoder
  and rasteriser that draw the maps. `src/exports.js`: `zip(files, { date })` takes a date (`YYYY-MM-DD`) for every entry, and a
  file may carry `store: true` to be written without deflate (PNG, PDF and .xlsx are already compressed); with neither, `zip`
  writes the bytes it wrote before, and the .xlsx is unchanged (the SHA-256 of each inflated entry, for the 12 sample assets, is
  the same before and after). `csvClosing` is exported (the CSV's closing sentence), and `toCsv` writes the same bytes.
- `src/chartpng.js` (new): `chartPng(chart)` draws one chart of `src/charts.js` as a paletted PNG, laid out as the PDF draws it.
  `src/report.js`: the seven chart calls of the PDF summary are one exported list, `PDF_CHARTS`, which the PDF and the ZIP both
  draw from, so the ZIP's charts cannot drift from the PDF's. The PDF summary is unchanged (the SHA-256 of each page's inflated
  content stream, for the 12 sample assets, is the same before and after). `hazardViewNotes(asset, hazard, view)` is c004's
  private `notes` moved out with the same logic, and `ukDate` is exported.
- `src/maprender.js`: the rasteriser can draw a text with a dot sized to the chart's own text widths (`sized`, off for maps, so the
  maps are unchanged) and a circle with an `op` below 1 as its colour blended on white. The shared text step now keeps "…" and
  draws it with a glyph of its own (`ELLIPSIS`, outside `FONT_5X7`, which still has 95 glyphs).
- **One pinned value changed:** in `test/unit.mjs`, c003's check that `printable("£5 …")` was "?5 ?" is now "?5 …", because the
  text step keeps "…". Nothing else pinned changed.
- `src/zipexport.js` (new): `zipPlan(result)`, `buildZip(...)` and `ZIP_BUDGET`; `src/config.js`: `LIMITS.zipMapAssets` is 12.
- The card: a fourth download button, "Making ZIP…" while it is made with the line "Making the maps and PDFs can take up to a
  minute.", the map picture sent for the ZIP as for the PDF, and a plain sentence ("The server didn't answer properly (HTTP 502).
  Please try again.") when a reply is not JSON, such as a platform error page after a time limit, instead of a parse error.
- Two fixes to c004's hazard PDF link, from its code review: a status that belongs to another asset no longer hides this asset's
  "Ready" link, and the card's first `S.hp` has `key: null`.
- Tests: `test/unit/c005-zip-export.test.mjs`: the `zip` options, the chart PNGs, the 336 entries of the 12-asset ZIP and their
  names, the index against the table, a part that fails and the ZIP that still comes, the budget, more than 12 assets and equal names, the
  route and its two 500 cases, and the card's button, busy line, MIME type, plain sentence and the two fixes.

### Changed: value at risk uses the Green Book discount rate, and shows the climate change part, the undiscounted sum and a 1-in-100 event damage (c015)

Every expected annual damage, downtime, operations lost, score and band is unchanged. Present values change, because the
discount rate changes, and new figures sit beside them.

- **The discount rate.** Present values were discounted at a flat 3.5% a year. They now use the HM Treasury Green Book
  declining schedule, as forward rates: 3.00% for years 1 to 30, 2.50% for years 31 to 75, 2.25% for years 76 to 125
  (Green Book Discount Rate Review: HM Treasury response, Box 1.A, updated 28 October 2026; Crown copyright, Open
  Government Licence v3.0). The factor for year t is the factor for year t - 1 divided by 1 plus the rate for year t.
  The engine's factors for every year from 0 to 125 equal the printed ones in Annex A (Discount factors) of HM Treasury
  (2026), Green Book supplementary guidance: discounting (ISBN 978-1-918417-98-2), to the four decimal places the table gives.
  The 2100 horizon is year 74, so the 2.25% band is not reached. Every present value to 2050 and 2100 rises: by about
  5% to 2050 and 15% to 2100 for a loss that is the same every year, and by up to about 9% to 2050 and 44% to 2100 for a
  loss that starts late. Damage over a horizon is still capped at 100% of value. The present values are in today's money
  (real terms): value and revenue are held at the figures given and no inflation is added, and the guidance's rate is a
  real rate (paragraph 3.12).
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
  `climate_change_to_2100` for each scenario. The model's text and the text client's report name the discount and give
  "(of which climate change ...)" for each scenario; the text report also names the largest 1-in-100 event damage today and
  gains a "1-in-100 event damage today (after flood protection)" column in its asset table. Page 1 of the PDF has the same
  two things in a short line, "Present value of losses 2026 to 2050, Green Book declining discount; total (of which climate
  change): SSP1-2.6 X (Y) ...", with the climate change part in brackets after each total. It is short on purpose: the
  "Most exposed assets" list under it stops when it runs out of page, and a longer line cost it rows (7 of 8 without a map
  image, 4 of 8 with one). Without a map the line takes the page's width, as the opening paragraph does. The method page
  of the PDF has the full discount wording.
- **Files.** CSV: five new columns. "Damage % in a 1-in-100 event after flood protection (worst of flood and cyclone)"
  comes after the four hazard damage columns, so every column from "Downtime days a year" on moves one place right; "Of
  which climate change, PV to 2050", "... to 2100", "Undiscounted losses to 2050" and "... to 2100" come after "PV of
  losses to 2100", before "Notes". Excel Summary: the present value table has four more columns on the right, and a line
  names the largest 1-in-100 event damage today. Excel Impacts: a "Damage % in a 1-in-100 event after flood protection"
  column after "1-in-100 depth (m) or wind (m/s)", so "Protection" and "Notes" move one place right. Excel Value at risk:
  two columns after "Annual loss today" and three more for each scenario, so every scenario's columns move. Every
  1-in-100 column header says "after flood protection", because a 0 there can mean a protection standard of 1 in 100
  years or more, not that there is no flood.
- **`METHOD.var`** (and so the method sheet, the text and `docs/METHODOLOGY.md` section 8) names the discount and says what
  the three new figures mean. `docs/METHODOLOGY.md` sections 2, 5, 7 and the references, the README (feature list and "Value
  at risk") and `DATA-LICENCES.md` ("Methods and curves in the code") follow.
- Tests: `presentValue` on the schedule, a flat rate and rate 0 (the factors for years 30, 31 and 75 included, the first
  and last against Annex A to 5e-5), the worked examples, the
  1-in-100 event damage (flood, flood with protection, cyclone, and the sample portfolio), the climate change part and
  undiscounted identities on the sample portfolio, the new columns and lines in the files and text, and a rule for page 1 of
  the PDF (the eight most exposed assets are listed, six when a map image is drawn, as on main; each scenario's total and
  climate change part are in the PDF; no stored hash). The existing
  `presentValue` check (17.06 at 3.5%) now passes `rate: 0.035`, because the default is no longer 3.5%; its value and
  tolerance are unchanged. The stored hashes of the card's HTML and of the v2 PDF's text, c003's test 9, are retired: c115.
  No other existing check changed.

### Added: one PDF for each asset and hazard (v3 maps 4, c004)

No score, impact, value at risk, export of the portfolio (Excel, CSV, PDF summary), text or tool definition changes, and no
library, origin or Content Security Policy entry is added. The card gains one control: a "PDF" link on each hazard row of an
asset's detail.

- `POST /api/export` with `"format": "hazard-pdf"`, a hazard id and one located asset makes a PDF of that asset and hazard,
  stored and served like the other downloads (private link, 24 hours). The asset is re-scored on the server from its
  coordinates; an asset at sea answers 422 with the reason, and a failed store write or a failure while the asset is screened
  or the PDF drawn answers a plain sentence (with the CORS header, no stack), as the portfolio downloads do.
- The card shows the "Making..." line and an error of a hazard PDF only under the asset it was for.
- The PDF has four or five A4 landscape pages: the band of all 19 views with a star on each view that uses data borrowed from
  another scenario or year, the reasons, the figures (impact columns for the money hazards, heat, and the chronic indicators),
  the flags; two of c003's maps drawn as vectors, with their legend and notes (today and 2050 under SSP5-8.5 for the five acute
  hazards, 2050 and 2100 under SSP5-8.5 for the four chronic ones); and the method, sources and the limits that apply to that
  hazard. If a map cannot be drawn the page says so and the scores and figures are unaffected.
- Sea level rise is scored from the coastal flood map, so its PDF also prints that map's flags (no low-emissions run, 2080 shown
  for 2100). The table does not show them for that hazard yet; the engine-wide fix is c018.
- `src/report.js`: the document helpers of the PDF summary moved into `makeDoc`, `finish` and `drawItems` (a rect or poly with a
  `dash` is now dashed), so that both PDFs share them. The PDF summary is unchanged: the SHA-256 of each of its seven inflated
  page content streams, for the 12 sample assets, is the same before and after. New exports for c005's ZIP to call:
  `hazardPdfViews`, `hazardPdfModel`, `hazardPdfMaps`, `buildHazardPdf`, `hazardPdfName`, `assetSlug`, `FIGURES` and
  `HAZARD_PDF_SUBJECT`.
- `src/screen.js`: `LIMIT_HAZARDS` says which hazards each of `METHOD.limits` applies to. `METHOD.limits` is unchanged, so the
  card, the PDF summary, the Excel and METHODOLOGY section 8 are as they were. A test fails if an item adds a limit and does not
  tag it.
- Tests: the page count and titles of the PDF summary, the views and limits, the model against the table for the 12 sample assets
  and 9 hazards, the 108 PDFs (pages, titles, nothing cut off, size and time), no map, the file name, the route, the card's
  link, and that the tool and the CSP lists are unchanged.
- The stored hashes of the card's HTML and of the v2 PDF's text, c003's test 9, are retired: c115.

### Changed: new unit tests go in files of their own (c096)

Testing layout only. No file in `src/`, `public/` or the card changes, so no score, impact, route or tool definition moves,
and no check is added or removed.

- New tests go in a file of their own under `test/unit/` (`<item-id>-<short-name>.test.mjs`). `test/unit.mjs` stays the
  entry: one block in it runs each of those files and adds their checks to its total, so `npm run test:unit` and GitHub's
  `test` check are unchanged. `test/unit/check.mjs` gives them `ok`, `eq` and the screened sample portfolio. Branches that
  add tests no longer edit the same lines of `test/unit.mjs`.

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
  after the change, and Dhaka (P07) and Santa Rosa (P11) have no flood downtime at the sample's depths (the sample runs
  without the 90 m river tiles). The live Worker reads river depths at 90 m where it has the tiles, and a depth there can
  be deeper or shallower than the 1 km cell, so a live industrial or agricultural asset can reach total loss where the
  sample does not. Read "no asset moves" as a fact about the sample, not the size of the change.
- Tests (`test/unit.mjs`): the pinned "Industrial total loss: 6 months" (182.4 days) is now 547.2, as 18 months. New checks
  pin both `months` arrays; `floodDowntimeDays` for industrial and agricultural in each repair band, at 3.7 m and at 50%
  damage (the exact triggers) and at total loss; and the two worked examples above. The sweep of every class and JRC
  region (downtime never falls as depth rises) passes unchanged. The benchmark has no downtime metric and all its public
  cases score expected damage, so its unchanged scorecard says nothing for or against this change.

### Added: the compare swipe on the card's hazard squares (v3 maps 2c, c045)

The card only. No score, impact, value at risk, export, text, route or tool definition changes, no library is added and the
card loads from no new domain. The CSP lists are unchanged.

- A Compare button in the map bar puts a vertical divider over the map. Squares left of it keep the card's view (the year and
  scenario the table shows); squares right of it show a second view, picked in a new "Right side" row (Today, 2030, 2050 or
  2100, and the three scenarios of the family on show). Drag the handle or use the arrow keys, Home, End, Page Up and Page
  Down to sweep across the window. It works for every hazard layer except Cyclone, whose score is held at today's, so both
  sides would always match; Overall and Cyclone switch it off, and the reason is printed beside the disabled button. The
  table, the detail panel, the asset circles and the PDF's map image follow the left side.
- It is one map, one source and one paint expression: a `case` on each square's column `j` picks the left or the right
  view's existing colour, so nothing is loaded when the divider or the right side moves. The cut is a whole column: a
  square is on the left when its centre is left of the divider, and the line is drawn on the edge where the colours change.
  Chronic hazards and sea level have no Today view, so the right side cannot be Today for them; the left side is clear there
  at Today, as before. When Compare is switched on the right side starts at 2100 under the family's highest scenario (Today,
  or 2050, if the left side already is that).
- A popup names the side it reads, and the asset's own square gets a second line for the right side. The legend says which
  view is on which side. The status line says when both sides use the same flood or sea level map (naming it), or, for a
  climate layer, the same view; when they do, a note or empty-window line that the left side already gives is not given again.
- On a phone (under 480 px wide) the inline map keeps its gesture guard, so the button reads "Compare in full screen";
  "Back to the card" switches Compare off. The handle is 44 x 44 px with `touch-action: none`, `role="slider"` and a
  spoken value that names both views.
- The `cells` layer's `fill-color` now changes at once (`fill-color-transition` of 0 ms), so a column crossing does not
  fade. Year and scenario changes on the squares are instant too.
- `src/charts.js` gains `swipeColumn`, `swipeEdge`, `swipeFill` and `compareDefault` (inlined into the card). The card's
  `squareTip`, `ownLine`, `emptyLine`, `floodDry`, `floodSquareTip`, `floodMapLabel` and `viewLayer` take the view id
  instead of reading the card's own.
- Tests: the cut for Miami, across the antimeridian and for the Houston flood window (including any world copy of the
  divider), the edge, the fill replayed on the Miami heat squares (Today against 2100 SSP5-8.5, so a swapped side fails), the
  default right side, and the card's new ids. The card's own functions are run on a stand-in map (the cut, the keys, the
  popup's side, the family switch, the status line and the notes).
- One pinned value changes, on purpose: the card's HTML hash in `test/unit.mjs` (`BASE_CARD_SHA`, recorded by c003 to show it
  left the card alone) is now this card's, as this item changes the card. No other test or expected value changes.

### Added: static hazard maps for the PDF and ZIP (v3 maps 3, c003)

No score, impact, value at risk, export, text, route or tool definition changes. The card is byte for byte the same (the tests
hash its HTML), no library is added and nothing is fetched from another host. These are functions for the PDF (c004) and the
ZIP (c005) to call: no route draws a map, and no download uses one yet.

- `src/maprender.js` draws one hazard in one view round one asset from the squares the card draws: the 41 x 41 flood squares
  of about 1 km (river flood, coastal flood, sea level) and the 17 x 17 climate squares of 0.25 degree (the other six hazards),
  each in the band colour the card gives it, so the map and the table agree for river and coastal flooding in bands 3 to 5,
  except for river flood where an asset's score reads the 90 m map (third bullet), for sea level rise in bands 4 and 5, and for
  the six climate hazards in every band (corrected by c183). The frame is equirectangular and true at the window's middle latitude. The asset's square, the dashed and dotted rings, a scale bar, a legend and the card's caption
  are drawn with it. One draw list (`hazardMap`, or `mapWindow`, `basemapFor` and `hazardMapDraw` apart) comes out as
  `charts.js` primitives for the PDF to draw as vectors, and as a paletted PNG from the module's own encoder (`mapPng`):
  a 5 x 7 pixel font, no anti-aliasing, `CompressionStream` for the zlib stream. A chronic hazard or sea level at Today has
  no map and throws `NoView`.
- Coast and borders will come from Natural Earth 1:10m (public domain), cut into ten-degree tiles under `public/basemap/ne10m/`.
  This change ships the reader (`Reader.basemapTile`, `basemapFor`), the tile format and a manifest, `src/basemap.generated.js`,
  that lists no tile, so every map says "Coast and borders not drawn" until the data item that builds the tiles lands.
- River flood: where an asset's score reads the 90 m JRC map (c011) the squares stay Aqueduct's 1 km map. `riverMap` ("JRC 90 m")
  makes the map's note say so, and `meta.river_map` carries it.
- Moved, not rewritten: the two window replies and their constants are now in `src/window.js` (`floodWindowReply`, and
  `hazardWindow`, which takes a `Reader` and an optional list of views, so one map scores 289 squares once, not 19 times), and
  `SWAP` is in `src/ascii.js`. `/api/flood-window` and `/api/hazard-window` reply as before, to 12 significant figures: 21 SHA-256 hashes from main at
  1e8e5f5 are checked.
- `/basemap/*` joins the static assets; the stdio build reads a basemap tile from its own `public/` folder or answers 404, and
  never fetches one from the hosted copy; `npm run dev:slim` copies `public/basemap/ne10m/` when it exists.
- Tests: the 21 replies and the card's HTML hash unchanged; the v2 PDF of the 12 sample assets has the same 7 pages and text;
  the PNG bytes against the test's own CRC-32 and zlib; the geometry of three worked examples; the colour under the asset
  point equals the table for 12 assets in every view (1,332 climate, 456 flood and 216 sea level checks); a pixel of each
  asset's square read back from the PNG; the basemap reader on a tile written to a temporary folder (across 180 degrees too);
  dashes, outlines, the font and the words.

### Changed: tests after v3 maps 2 (c072)

Tests and documents only. No file in `src/`, `public/` or `scripts/` changes, so no score, impact, card, route or tool
definition moves.

- The snapshot test of the v3 maps 2 refactor is retired. Its fixture file of hashes, `test/fixtures/scores-main.json`,
  is deleted too (c098). The test had done its job:
  the hashes of the branch and of main matched when `climateScores` was split out of `scoreLocation`. Kept, it would
  send every later change that moves a sample output back for a new pin of a one-line fixture that a reviewer cannot
  read. The suite still pins four sample scores exactly (Phoenix and London heat today, Manila and London cyclone
  today), holds six more to bounds, and checks rules every asset must meet; the benchmark scorecard compares every
  change with main. Thirteen checks go: one for each of the 12 located assets and one for all 12 together.
- The wildfire helper in the test that rebuilds each square's band from its printed figures now adds one band for any
  raised square, not the digit of `raised` (1 for fire weather, 2 for warmer and drier), because both rules raise by
  one band. The 384,948 checks on the squares of the 12 windows give the same result as before, since none of them is
  raised by the second rule.
- New checks for the warmer-and-drier raise, on one synthetic cell, because no square of the 12 windows takes that path:
  burnt share 0.6% (band 3), 1.2 C warmer, SPEI-12 down 0.40 and no fire weather data give band 4, `raised` 2, the printed
  figures give band 4, and the popup sentence reads in full as expected. The same cell with fire weather days x1.2 stays at
  band 3, `raised` 0, because where there is fire weather data it decides. The checks repeat `hazardWindow`'s steps; they do
  not call the route.
- Reply size: README and this file said the reply of `POST /api/hazard-window` was under 40 kB and 11 to 37 kB, measured at
  two assets. The figure to rely on is under 64 kB, the bound the tests check. The widest reply, rainfall, can reach
  about 60 kB at most. That is c002's upper bound, not a measurement: `18 x 289 x (1 + 5 + 5)` = 57,222 characters of
  figures at their widest, plus about 3 kB of keys, legend and notes. The measured rainfall replies are 28,873 characters
  (P03) and 29,237 (P11).
- README and METHODOLOGY section 6 no longer give a count of checks, which goes stale with every change, and no longer say
  the suite pins every sample score.

### Changed: data centres take no output recapture (science, c049)

For a data centre, the downtime part of operations lost rises by up to 50 times, capped at 100% of a year's revenue. Disruption,
annual loss and value at risk rise with it. Expected annual damage, downtime days, days affected, heat days lost, every score
and band, and every other asset class are unchanged.

- Hazus nets lost income and output by a recapture factor, the share of the loss it assumes is made up later (Flood Technical
  Manual 2.1, equation 14-7 and Table 14.16, an earthquake table the flood manual reuses). Version 2.0 gave data centres the
  IND5 figure of 98%, so only 2% of each downtime day counted. The engine applies the class recapture to flood, cyclone wind
  and wildfire downtime alike, so all three change. A data centre's lost hours of service are not made up later, so
  `recapture` for the `data_centre` class in `src/impacts.js` goes from 0.98 to 0.
- **The source is AFC's judgement**, decided on 5 December 2026. It is not a published figure: no published recapture figure
  for data centres was found. The impacts method text, the Excel Method sheet, the public method page, the README and
  `docs/METHODOLOGY.md` (section 5, and section 8 regenerated from the code) say so.
- **What it assumes.** None of the lost hours are made up later, and none are served from another site. An operator that fails
  over to another site keeps some revenue through an outage, so for such a portfolio the new figure is an upper bound.
- **Size.** The downtime part of operations lost is multiplied by (1 - 0) / (1 - 0.98) = 50, except where the cap of 100%
  binds (where downtime days / 365 plus the heat part pass 100%). Heat days lost add a part that does not change, so the
  whole figure rises by less than 50 times where heat counts. Worked example, a data centre in North America with no flood
  protection and river flood depths of 0.3, 0.6, 0.9, 1.2, 1.8 and 2.6 m at the 2, 5, 10, 25, 100 and 1000-year return
  periods, flood only, annual revenue 12,000,000: expected annual downtime is 245.328 days either way; operations lost
  goes from 1.3443% to 67.2132% of a year's revenue, and disruption from 161,311.56 to 8,065,578.08. One cyclone event at
  a wind loss ratio of 0.1 has 24 downtime days for a data centre: 0.48 of them counted before, all 24 now.
- **The sample portfolio.** Only P03 (Miami data centre) is in the class. Its operations lost today goes from 0.0709541% to
  0.150173% of a year's revenue (x 2.12) and its disruption from 8,514 to 18,021, because its heat days lost are a large
  part of the figure. Under SSP5-8.5 in 2050 operations lost goes from 0.203061% to 0.305238% (x 1.50). Its value at risk to
  2050 under SSP5-8.5 goes from 2,287,197 to 2,476,358 (x 1.08). Its downtime part rises by exactly 50 times in both views.
- **Which type texts count as a data centre** (after c068, below): "data centre", "data center", "datacenter" and the
  hyphenated "data-centre" and "data-center"; "colo", "colos", "co-lo", "colocation" and "co-location" and "server" and
  "servers", each as a whole word; and "DC" only together with "data", "hosting" or "hyperscale" in the same text ("Hosting
  DC", "DC hosting", "Data DC", "Hyperscale DC"). A bare "DC", "Edge DC" or "Tier III DC" is the assumed office, with its
  recapture of 90%, until the type is written as "data centre". The figures in the c068 entry below compare with the 98%
  recapture as it stood before this change.
- Outputs that move, for every asset in the data centre class: `ops_loss_pct`, `disruption`, `annual_loss` (where revenue is
  given), `pv.*.ops_years_2050`, `pv.*.ops_years_2100`, `pv.*.value_2050`, `pv.*.value_2100`, and the portfolio sums of
  these. An asset with no flood, wind or wildfire downtime does not move. The treemap reads `class.recapture` from the result
  (`src/charts.js`), so a data centre tile's main-hazard colour can change, as its disruption now outweighs damage more often.
- **For API users.** Each data centre's `class.recapture` in the result JSON and its entry in `classes` are now 0 (they were
  0.98). Every other class keeps its figure.
- Text: the impacts method text (`src/screen.js`), the class comment and sources header in `src/impacts.js`, the Excel Method
  sheet (one new row under the asset type rows), the sources list on the public method page, the README and
  `docs/METHODOLOGY.md` (a "Data centre recapture" paragraph in section 5) say that data centres take no recapture and that
  this is AFC's judgement.
- Two wording and test points left over from c006's code review ride with this change. The total-loss sentence in
  `docs/METHODOLOGY.md` section 5 and in the c006 entry below now says that the rebuild figure is as before and that a total
  loss takes the longer of that and the repair at the same depth. A check in `test/unit.mjs` pins the retail repair at 2.4 to
  3.7 m (31 months, capped at 24, so 729.6 days). The c068 entry below is fuller: its heat sentence now says that heat days
  lost are unchanged for a text that moves to office or assumed office, and its cyclone sentence sizes the move (up to 5 times
  for a text that moves to industrial; lower or the same for office and warehouse).
- Tests: checks added in `test/unit.mjs` for the recapture of every class, the worked example through `riskOf` (data centre
  67.2131506849315% and office 6.72131506849315% for the same downtime, with the same damage), the cap, P03 on the engine
  objects (no recapture in every view, and exactly 50 times the 98% figure for the downtime part today and in 2050 under
  SSP5-8.5), the method text, the Excel Method sheet row and the public method page. No existing check and no pinned value
  changed. The benchmark scores expected annual damage only, so its scorecard says nothing for or against this change.

### Changed: river flooding reads the JRC/CEMS 90 m maps where the Worker has them (c011)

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
- **The river flood source line is true with or without the tiles.** The card, the PDF and the Excel method sheet print it,
  and none of them shows `region.river_map`, so it now reads "JRC/CEMS global river flood hazard maps v2.1.2 (90 m,
  present climate) where the 90 m map is used, else WRI Aqueduct Floods v2 (1980 baseline); change to 2030, 2050 and 2080
  ...". A server without the tiles no longer names the 90 m maps as the source of Aqueduct's numbers.
- **`not_mapped` tests every return period.** A cell with no flag counts as dry for rule 4's `not_mapped` test only if its
  seven depth bytes are all 0, as the running maximum of rule 1 gives (a cell wet at 100 years but no data at 500 is
  wet). The session's check of 13 December found no such cell in the 16 sample tiles, so its results do not change.
- New builder `scripts/grids/build_flood_jrc.py`, which reads the grid from the GeoTIFF tags. A session runs it: the
  committed `src/grids-flood-jrc.generated.js` is the manifest from the session's read of all 271 RP100 tags.
- `src/grids.js`: `Reader.jrcTile`, `Reader.jrcCell`, `Reader.jrcCells` and `Reader.jrcAvailable`; tiles are classed by
  the text before the first "/" and at most 24 `flood-jrc` tiles are kept a request. `src/impacts.js`: `jrcDepthAt`,
  `shiftedRp` and `jrcRiverDepths`. `src/screen.js`: `jrcPick` (the asset's cell, rule 4).
- Tests: the unit suite now runs 914 checks, with main's. New here: the depth curve, the return-period shift (the worked
  example, a drier and a wetter view, crossing, flat and dipping curves, 1,000 random curves), the expected annual damage
  of the worked example, the reader on an in-memory binding (Dhaka's cell, no wrap east of the mosaic, a missing tile reads
  dry, a window across two tiles, the tile cache), rule 4 for each reason (including a cell wet at 100 years but 0 at 500),
  a window whose masks hold 1 (set) and 255 (not set), and screening with and without the binding (Rotterdam and Dhaka).
  No existing check or pinned value changed.

### Added: every hazard on the card's map (v3 maps 2, c002)

No score, impact, value at risk, export, text or tool definition changes, no library is added and the card loads from no
new domain. Cyclone tracks (c037) and the compare swipe (c045) are separate items.

- The map bar under the map now has a row of layer chips: Overall, River flood, Coastal flood, Cyclone, Wildfire, Heat,
  Warming, Rainfall, Drought and Sea level. A hazard colours the asset circles by its score for the view, and draws squares
  round the selected asset. River flood, coastal flood and sea level use the 1 km flood squares of the flood layer (sea
  level: bands 4 and 5 as squares, bands 3 and 2 as the dashed and dotted rings). The six climate hazards use 17 x 17
  squares of the 0.25 degree grid (about 470 km north to south), each coloured by AFC's own band for that square.
  Previous and Next step through the located assets in the table's order. The year and scenario controls moved from the
  top of the card into the bar, so they appear once. The stop labels under the slider are buttons.
- A square's popup, and a new line in the bar for the asset's own square, print the figures that set the band: for heat the
  higher of days above 35 C and heat index days of 39 C or more, for rainfall both the annual and the wettest-5-days change,
  for cyclones all three storm rates, for wildfire the burnt share, the fire years and how a raised band was reached. They
  are rounded toward zero, so a figure never reads into the band above. A grey frame marks where the squares stop.
  Under 480 px of width both popups are smaller. With a layer on, the PDF's map image still shows the portfolio coloured by
  overall score.
- New route `POST /api/hazard-window` with `{ lat, lon, hazard }`: AFC's band, and the figures behind it, for the 289 squares
  in every view the hazard has (under 64 kB of JSON). It reads the tiles scoring reads, is public with CORS `*`, and stores
  and logs nothing. `/api/flood-window` gains `slr_bands_dm` and `rings`; its other fields are unchanged.
- `climateScores` (`src/hazards.js`) holds the six climate scores, moved out of `scoreLocation` unchanged, and the score and
  the route both call it. `scoreLocation`'s output is identical to main's (SHA-256 checked against main's output at
  `ff5aaf1`, before c002 was merged; every number is rounded to 12 significant figures first, because `**` ends in a
  different binary digit on Node 22 and 26).
  `BAND_CUTS`, `SEA_LEVEL_DEPTH_BAND_M` and `FLOOD_RINGS` hold the cut-offs and rings that were literals; the values did not
  change. `bandMeasures`, `climWindowGeometry`, `Reader.climWindow`, and `climSquares`, `bandFill`, `seaLevelFill`, `figureText`
  and `cellTip` (`src/charts.js`, inlined into the card) place, colour and word the squares.
- `scripts/tile-set.mjs` fetches the climate tiles within 8 cells of each test point, so `tiles:test` and `dev:slim` hold every
  tile a 17 x 17 window touches. `test/points.json` gains a point at 89.9 N, which the pole test reads, and a window past a
  pole no longer names a flood tile that cannot exist.
- Tests: `scoreLocation` unchanged for the 12 sample assets; the map's centre digit equals the table for 12 assets x 19 views
  x 6 hazards; the band follows from the printed figures in every square and view (384,948 checks); an asset standing on a
  corner or edge square scores that square's digit (10,944); sea level bands and rings (228); geometry, the poles, the
  antimeridian, no tile, and the route (405, 400, size, headers, no writes); the fill expressions and popup text. Two card
  tests that named the flood bar's ids now name the map bar's.

### Fixed: the class label no longer says "no type given" when a type was given and not recognised (c074)

An asset with no type is still shown as "Office (assumed: no type given)". An asset whose type is a text that matches none of
the ten class patterns ("School", "Laboratory", "Car park", "Edge DC") is now shown as "Office (assumed: type not
recognised)", so the user can see that they should write a type the engine knows. Both are the same assumed office: the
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
  industrial (work intensity light to moderate, and the share of time in conditioned space 90% to 25% or 50%), and are
  unchanged as an office or assumed office (the same light work and 90% conditioned share as a data centre). As an
  office or assumed office, or as a warehouse, the flood part of `ops_loss_pct` and the disruption figure rise as
  recapture falls from 98% to 90% or to 87%: x 3.90 and x 5.82 (+482%) in the worked example below. Expected annual flood
  damage falls by about a quarter where the JRC curve moves from industrial to commercial (-26.3% in that example).
  "Colombo port" and "Colour works" take
  industrial's flat 6 months of flood downtime, 182.4 days an event from 0.6 m against 547.2 to 729.6 for a data centre.
  Cyclone downtime multipliers change with the class too: at a 10% loss ratio the multiplier goes from 0.2 (data centre) to
  1 (industrial), so cyclone downtime rises by up to 5 times for a text that moves to industrial, and falls (office, 0.1) or
  stays (warehouse, 0.2) for a text that moves to office or warehouse. Annual loss moves little in the worked example: -23.9% for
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

### Changed: hospitals use the Hazus hospital flood restoration times (COM6, c007)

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

### Added: a flood layer in the result card (v3 maps 1, c001)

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

### Changed: what the limits say about floods and wind (wording only, c012)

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
  every slot (3); agricultural 6.5 for every slot (2.5). The assumed-office default follows the office row. For the
  classes with depth bands the rebuild figure is as before (12 months plus 6, so 18, and 20 for data centres); with the rule
  below, a total loss takes the longer of that and the repair at the same depth. Industrial and agricultural assets have one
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
