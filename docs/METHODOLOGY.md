# Methodology: physical climate risk screening of asset portfolios

How the Climate Risk Screener scores physical climate risk and estimates damage, disruption and value at risk for a
list of assets anywhere in the world, which open datasets it uses, the choices behind the bands and how the results
were checked. Written by [Air & Flood Consultants](https://www.airandfloodconsultants.co.uk/?utm_source=github&utm_medium=docs&utm_campaign=climate-risk-mcp)
(AFC). Questions and corrections are welcome as [issues](https://github.com/air-and-flood-consultants/climate-risk-mcp/issues).

## 1. Purpose and scope

The screener answers a portfolio question: which of these buildings, sites or facilities are most exposed to physical
climate hazards today and under future climate scenarios, and roughly what that exposure could cost. It is the
screening step behind physical risk disclosures under the TCFD recommendations, ISSB IFRS S2, CSRD and ESRS E1, UK
climate-related financial disclosures and EU Taxonomy climate risk and vulnerability assessments.

It is a desk-based screening at single points. It does not replace a site-specific flood risk assessment, a climate
risk and vulnerability assessment of a particular asset, a valuation or an insurance loss model.

### How to cite a result

Give the release, the build, the data code and the date, as the result prints them. For example: Air & Flood
Consultants, Climate Risk MCP Server, version 2.0.0, build 150, data 1a2b3c4d, screened 1 June 2027.

The build is the number of changes listed in `src/changes.js` since that release, so it names the state of the method
and the code. To see which changes it includes, open the history of `src/changes.js` in the repository. The version of
the file that lists that many ids is the one your result was made with, and each id is in the heading of its changelog
entry. A higher build does not by itself mean other figures: many changes are to words only, and the entry of each says
what it changes.

The build names the code and the method, not the data tiles. Where a changelog entry says that tiles were built or
rebuilt, the hosted service uses them from the day they are put in place, which can be later than the build that lists
the entry. Nor does the build show edits made to a copy you run yourself. A download from the card or the interactive
report is screened again when it is made, so cite the build and the data code printed on the file. If the service is put
back to an earlier build, new results carry that earlier number.

The data code stands for the data tiles. It is a fingerprint of the tile files that the server read for your list of
places, worked out as it read them. Two results with the same code read the same files. The code is the first eight
characters of a longer fingerprint, so two different lists could share one by chance (1 in 4,294,967,296); the list in
the API reply is exact. If two results for the same coordinates have different codes, they did not read the same set of
files. A file may have been changed, added or removed, a later build may read other files, a copy you run yourself may
hold older files or have no 90 m river maps, or a 90 m file could not be read that time. A row given as an address can
also be placed at another point on another day, or not be found, and other files may then be read. A different code does
not by itself mean other figures, and the code does not say which edition of the data was read.

Compare codes only for the same coordinates, because another list usually reads other files. A hazard PDF made on its own
from the card screens one asset, so its code can differ from the portfolio's. The hazard PDFs inside a ZIP carry the
portfolio's code.

The reply of `POST /api/screen` lists each file with its SHA-256 (`structured.data.files`), so two replies can be
compared file by file. Downloads print the code only. Anyone who has the same files can work out the same hashes. The
list covers the files read for the scores and figures, not those read to draw maps. It includes a 90 m file that was read
even where the score then used the 1 km map. A place where no flooding is mapped may have no flood file, and then none is
listed. A result has no data code if it was made before codes began, if no file was read, or if the code could not be
worked out.

## 2. How a screening runs

1. **Locate.** Coordinates win. Otherwise the address is looked up on OpenStreetMap Nominatim (at most 25 addresses a
   screening, up to three searches each, or four where a state is given, one search at a time in each running copy of
   the engine, at least 1.1 seconds after the last answer, cached 24 hours). The search is limited to the country
   given where the service files places under that country's code. It files Hong Kong's under China and Puerto Rico's
   under the United States, so there the country is searched as a word. The country given is read from its two-letter
   code or its English name: the names of the engine's own country table, 60 more spellings (Czech Republic, Ivory
   Coast, Russian Federation) and the few it already knew, such as England and UAE. `Congo` alone fits two countries
   and is searched as a word. Results coarser than a town are refused. The rules are AFC's own (code from December
   2026).
   - **Used.** A town or city name is placed at its centre and the report says so. Where the row names a town, a street,
     house or postal code match is used only if its own address names that town, in full or in a longer form (Kingston
     upon Thames for Kingston), or it lies inside the town's box on OpenStreetMap or within 30 km of the box. If the
     town is known only as a region, as Tokyo is, the match must be in that region or within 30 km of its point. A
     postal code column is used only where no address column was read, and only through a match that the service itself
     calls a postal code. In nine countries the service writes the country's two letters in front of the code (`LV-1010`
     in Latvia); a code written without them is matched where the row gives that country, as its two-letter code or by
     the English name the service uses. In these nine countries, a code written in full in a postal code column, with a
     hyphen or a space (`LV-1010`), is searched with its letters joined on (`LV1010`) where the row gives that country,
     because the service does not always find the other forms. A shorter code that stands in the cell is used too
     (02108 for 02108-1234), and the place found then names the shorter code.
   - **A street, not a building** (from January 2027). Where the address service finds only the street, the result says
     "street", or "square" for a town square, and the point is one point on it, which can be some way from the
     building: for Cowley Road in Oxford, 0.7 km from number 10. The service holds a street as many pieces of equal
     weight, and the engine uses the first it gives, which is normally the piece with the largest box. Each search asks
     for up to 40 matches, the most the service's manual allows. Until January 2027 it asked for ten, and two searches
     for Cowley Road on 1 January 2027 gave points 1.2 km apart. With 40, repeated searches for it on 1 and 2 January
     2027 gave the same point each time. The point can still change from one search to the next for a street that the
     map holds as more than about 50 pieces, which need not be a long one: searches for Kantstraße in Berlin on the
     evening of 1 January 2027 gave three points, up to 0.7 km apart. It can also change when the map is edited.
     A street is a match to which the service gives rank 26 or 27. One of rank 28 to 30 is a
     house number, a building or another mapped point, such as a museum or a station, and is called "address". An
     industrial, commercial or retail estate has a lower rank and keeps "street or district". A town square has rank 26
     in the service's settings, though the table in its manual puts squares at 25. Where the address begins with a house
     number and the match is a street or a square, the result adds "house number not found", and the summary names the
     asset and asks for coordinates. The words are not used where the answer holds that house number on a road or a
     square of the same name within 30 km. A road given with no number is a right match and gets no such words. A number
     written after the street, as in Germany or Spain, or after a unit's name, is not read, so there the result says
     only "street". A number that is part of the road's name (`8 Mile Road`) is not taken for a house number where the
     service writes it the same way. Nor is one that is, or begins, the postal code of the match (`1010 Wien`), or is
     that code written without its space (`11122` for `111 22`). A postal code typed first, where the service gives the
     street another one, is taken for a house number, and so is the number that a business's name begins with
     (`7 Eleven, Cowley Road`), so in both the words can be untrue. A building found on the road under another number
     is still called "address", and the street found can be another one than was typed: read the place found.
   - **Placed at the centre of the town or district.** Otherwise the town alone is looked up, in the country the row
     gives. Where it is a city, town or village, or a district that the service calls a suburb, neighbourhood, quarter,
     subdivision or city district (Buckhead in Atlanta), its centre is used and the result says "address not found": the
     search gave nothing, or no one best match in or near that town and no other match that both names the town and is
     near it.
   - **Not located.** The user is asked for more where a name fits two places about equally well (Cambridge: England or
     Massachusetts); where the town's name fits two places, as Portland does, and the match does not name it, even if the
     address is complete (give the suburb or town it is really in, the state or region, or coordinates); where several
     places fit about equally well, all with the town's name or a longer form of it and none in or near the town
     (Jefferson Avenue in Newport); and, for an address or postal code that is not found, where the town alone is
     anything else: a county (Kent), a road, an airport (Heathrow), a station or a building, or is not in the country
     given (Belfast, given as Ireland). A postal code with no town and no country is located only if it has a letter and
     a digit and the service finds that code in one country only (SW1A 1AA is; 75008, a code in France and Estonia, is
     not).
   - **State or region** (from 29 December 2026). A state, province or region column is a check on the place found. A cell
     that only stands for "nothing" is read as empty: punctuation alone, `N/A`, `NA`, `n.a.`, `None`, `Unknown`, `TBC`,
     `TBD`, "not applicable" and "not available". `NA` is also a real code (ISO 3166-2) in Azerbaijan, Iraq, Italy,
     Lebanon, Nigeria and Spain. So in a State or Province column `NA` or `n.a.` is kept for those countries, where the
     country is missing or not known, and where it is one the search is not limited to (Hong Kong, Puerto Rico). Only the
     State, Province or Region cell is read this way: the same words in a town, country or postal code cell are still read
     as they stand, and can give a wrong place (`None` is a village near Turin, and `NA` under Country is Namibia). What is
     compared with the state given is what the address service says of that place itself (its address, its full name and
     its ISO 3166-2 codes), which for a street can differ from what it says of the town. A place in the state given is
     kept. Where the place is in another state, or none was found, the town is looked up with its state. A city, town,
     village or district of exactly that name in the state is used or, if there is none, a city or town with a longer name
     (Newcastle-under-Lyme for Newcastle in Staffordshire). "St.", "Ft." and "Mt." are read as Saint, Fort and Mount. An
     address over the state border is kept if it is within 30 km of the box of the town in the state and does not itself
     name the town (Dulles Airport, in Virginia, for Washington, DC). Otherwise the address is looked for in and near that
     town, in the state: first among the matches already found, then by a search with the state. The service can give a
     county for a town and not for its streets (High Street in Nottingham, with "Nottinghamshire"). So before that search,
     where no match already found is both in the state and names the town, the place first found is kept, with no mark, if
     it names the town, is within 30 km of the box of the town in the state, the town's name alone gives that same town,
     and the service does not file the two in different first-level areas (its ISO 3166-2 level 4 codes, such as US-KS
     and US-MO). Where the address is not found, the town's centre is used and the result says "address not found". Where
     two places of the name in the state fit about equally well, the asset is not located. Where the state can't be
     matched, the place is the one that would be used without it, and the result says "state or region not matched": check
     it. A state that only repeats the town's name is not used. Where there is no town column, the town is read from the
     last part of the address ("100 Main Street, Portland"). A place found in another state is then replaced only by one
     that is in that town, in the state given and 30 km or more away. Where an address of one part, such as a street or a
     postal code alone, gives no one place, only the state is checked, not the town.
   - **Found only in another country** (from 29 December 2026). Where the search is limited to a country and finds
     nothing there, the text is searched again with no limit. A match in the country given is then taken first. A match
     elsewhere is used, and the result says "another country", only where something else in the row speaks for it: it
     lies in or near the row's town; its own address names the town, or a part of the row's address between commas; it
     is in the state or region given; or the country column holds a name or letters that are also those of a part of
     another country. Those read so are `Georgia` (the American state), `Ireland` (Northern Ireland, which the service
     files under the United Kingdom) and the two letters of an American state. So a street that is not found in Ireland
     and is found in Northern Ireland is used, marked, and so is one given as `DE` that is found only in Delaware. A part
     of the address that names the country given, or has fewer than three letters, does not count. Nor does a state that
     only repeats the country, or one given by two letters alone.
     Otherwise a row with a town is treated as one whose address is not found: it goes to the town's centre in the
     country given, or is not located where the town is not there. A row with no town, or whose match is itself a city,
     town or village, is not located, and the message names the place that was found. The country of a match is the one
     the address service files it under; the mark says only that this is not the country given, and nothing about the
     status of any territory.
   - **A name given alone** (from 30 December 2026). This is for the country names that the search was not limited to
     before 29 December 2026, such as `Georgia` or `Luxembourg` (not `France` or `Ireland`, and not two letters). There
     the text can be a town alone (the town column, or an address of one part with no digit), and the country given can
     hold only a building, a street or another place smaller than a region that is not a town or district of that name.
     The text is then also searched with no limit. This is not done where the name typed is that of the country given
     (`Jersey` with `Jersey`, from 1 January 2027): the row is then read as it is with the country's two-letter code.
     (Of a town cell with a comma, the part before the first comma is compared with the country's name too.) Nor
     is it done where the search in the country given finds a city, town or village, under a longer name or another
     spelling too (Esch-sur-Alzette for `Esch`), or a district of exactly that name (the word "District" at the end of the
     service's name does not count). The name compared is the one the service gives in English, so a district typed by
     its local name can fail the test (`Vecrīga` is Old Riga there). A district whose name only contains the word is not
     enough (a second change of 30 December 2026). Nor is a region found beside a building or a street, unless it has the
     name typed, or a longer form of it, and the building or street lies outside it (the row is then not located, see
     below); where only a region is found, the row is not located. Nor is the second search made where an area found in
     the country given is refused, as below: a region, a county, an island, or a large lake, river or mountain range
     (`Moravia` with `Czechia`). In the second answer a city, town or village is used, or a district of exactly that
     name, one in the country given first, and it is checked as above; a road or a building in the country given does
     not come before it.
     Where there is none, the first match stays. So `Savannah` with `Georgia` is the American city, marked, and not a
     guest house in the country Georgia. `Riverside` with `Georgia` is not put in the neighbourhood Riverside Saguramo
     there: it is not located, because two American places of that name fit about equally well. The message then says
     that no town or district of that name is in the country given.
   - **A region's name given alone.** Results coarser than a town are refused. A place name alone can also find something
     else of that name: a river, a mountain range, a road or a building. Where that thing lies outside the box of every
     region found with that name, or a longer form of it, the row is not located and is told that only a region was found.
     So `Mississippi` with `US` is not put at a point on the river outside the state, nor `Mount Lebanon` with `Lebanon`
     in the mountain range. A town of the region's name is still used (Salzburg, Quebec), and an area that the service
     calls a suburb, neighbourhood, quarter, subdivision or city district does not count as a region here (Boon Lay in
     Singapore). The service can also hold a region as an island or as another kind of boundary. Such a match is not used
     either where its box reaches more than 15 km from its point, to the farthest corner, and one of two things is true.
     First, the point lies in the box of a region with the name typed, or a longer form of it (`Isle of Wight`, `Orkney`,
     `Sicily`, `Hawaii`). Second, the service itself calls the match a ceremonial or traditional area or a region
     (`Kent`, `Cheshire`, `Yorkshire`, and `Moravia` in Czechia). From January 2027 no other area that large is used
     either: an island, a park, a lake, a river, a mountain range or a territory whose box reaches more than 15 km from
     its point (`Isle of Skye`, `Long Island`, `Crete`, `Lake District`, `Lake Tahoe`, `River Thames`). Where the
     service shows a city, town, village or district of exactly the name typed inside the area, or inside a region of
     that name round it, that place is used, however small (`Ibiza`, `Nantucket`). A municipality whose own box reaches
     more than 15 km from its point does not count as such a town, as it can take in a whole island (`Senja` with
     `Norway`, `Goeree-Overflakkee` with `Netherlands`). Otherwise the row is not located, and the message names what
     was found. A smaller island is placed at its point, like a town, and the result says "island centre" (`Jersey`,
     `Alderney`). Where no region of the name lies round them, some things are not refused for their size: a postal
     code; a census outline or what the service calls a locality, as either can be a settlement (`Susitna North` and
     `Sutton-Alpine` with `US`); a farm or a single dwelling; and an island that the service holds only as a point. The
     size of such an island is not known, and the result says "island centre (size not known)". 15 km is the reach the
     service's manual gives for its ranks 13 to 16 (cities, municipalities, islands) where a thing is mapped only as a
     point. The islands in the recorded answers have rank 17, and Orkney, held as a group of islands, rank 22, so the
     figure is borrowed, and using it as the limit is AFC's own choice. Not caught, and placed with no mark: a thing
     other than an island that the service holds only as a point (`Denali`, the mountain, not the borough); a smaller
     thing of the name, such as a building, a road or a station, inside the box of the region of that name; a large
     municipality that is itself the match used, ahead of any island or other area of its name, and is called a town
     (`Muskoka` with `Canada`); a large area that the service files as land in use, because that can be one site
     (`Edwards Air Force Base`); a large postal code area (`0872` with `Australia`), and likewise a large census
     outline, locality or farm; a park for which a village with a longer name is used (`Yosemite`, placed at Yosemite
     West); a former county that the service does not give at all, where something else of that name is used (`Dyfed`);
     and a large park, lake or river in an address with more than its name, or chosen from several of its name by the
     state given. A large island is placed in those last two cases too (`Isle of Skye, Scotland`), and the result says
     "island centre".
     With a state column, the rule above for the town in the state still applies, with three exceptions.
     Where the state given is the code of the region itself (`Colorado` with `CO`), a town with a longer name, such as
     Colorado Springs, is not used. Where the name is typed in the address and no town of exactly that name is found, the
     row stays refused. The message names the first region of that name, or a longer form of it, that is in the state
     given. Third, where the name typed alone was refused, a municipality that reaches more than 15 km from its point is
     not used as the town in the state.
   - **Not caught.** The check is for a match in another part of the country. It does not catch one in a neighbouring
     town, or in another place with the same name or a longer form of it (in another country, marked "another country",
     where the address is not found in the one given), and a match that is itself a city, town or village is not checked
     unless it is in another country. The centre used is that of the place the town's name alone gives, which can be
     another place of that name. Where the town is not in the country given, a row whose address is not found, or whose
     match does not name the town, is not located or, where that country has another place of the town's name, is put
     there, marked "address not found": `Walgrove Avenue` in Venice, given as `CA`, goes to a hamlet in Alberta. The
     country column is read as a country. Two letters that are a country's code are searched in that country, even where
     they are also a state's (`CA` is Canada, `IN` is India). A state's letters that are also a country's code do the
     same where the address is not found: Atlanta, given as `GA` (Gabon), is then not located. The town is read from its
     own column or field only, not from the address text, except to check a state or a match in another country (above).
     Nor does it catch something in the country given that fits by chance. An American street address with no town,
     given as `Georgia`, that also fits a place in the country Georgia goes there, with no mark; so does a town given
     alone for which the search finds a city, town or village there, under a longer name too, or a district of exactly
     that name. A town there counts under any name the service holds for it, in any language: `Viru` with `Estonia` goes
     to the town Võru, not to the village of that name. A name alone that is only a building, a street, a natural
     feature or a district with another name there, and for which no town is found or looked for abroad, stays at that
     first match, with no mark, unless it is refused under the rule for a region's name. The same can happen with any
     country name the search now reads. The other way round, a building or a street typed alone in the address goes to a
     town of that name in another country, marked: `East Point` with `Georgia`, a shopping mall in Tbilisi, goes to the
     American city. So read the place found.

     A wrong state is followed if the town's name exists there. A county counts as wrong for a town if the address service
     does not give it for the town. That is so for an old county (Bolton with the state "Lancashire"), and for a county
     that is right today where the town has its own council (York with "North Yorkshire"). Such a row stays where it is,
     marked, but where the county has another place of exactly the town's name, however small, that place is used with no mark
     about the state. `Long Street`, Middleton, with "Lancashire" is found without the state in the town in Greater
     Manchester, and with it goes 68.7 km to a village of that name near Lancaster. Where the row has a street, as there,
     the result can say "address not found" although the street was found in the other place. Middleton alone, which was
     not located, goes to that village. And a city or district with the state's name counts as the state (Georgetown with
     the state "Washington" can be the one in Washington, D.C.).

     Three limits are left where a street's labels differ from its town's. A street that was found rightly can still be
     replaced, with no mark, by another one found with the state, or the row refused, where the town's name alone means a
     town in another state or no one place, or where two places of the name in the state fit about equally well. A place
     found can be replaced, with no mark, by another match of the same first answer that is in the state and names the
     town, even where the town's name alone means that town. And a street that the service files in another state is
     kept, with no mark, where it names the town, is within 30 km of the town in the state, the town's name alone means
     that town, and the first search gave no match in the state that names the town. This is left only where the service
     gives no first-level code for the street or for the town, or where the state given is a smaller area, such as a
     county, and the two are in one first-level area.

     With no town column a wrong place also stays, marked, where the address has no comma before its town, where the right
     place is less than 30 km from it, or where the town's name is not in the town labels of the match in the state
     (`31st Street, Astoria` with `NY` stays in Astoria, Oregon). With no country column, a short code can be another
     country's province: `Milan` with `MI` stays in Italy, where MI is the code of its province, with no mark.

   Points at sea are reported, not scored. A point
   counts as at sea where there is no climate tile, or where its 0.25 degree cell holds none of three signs of land:
   a country, a population figure or a drought index (SPEI-12) value (AFC's rule, code from 23 December 2026). The
   drought index is the grid's own mark of land: a climate tile is made only where it has a value. The country and
   drought layers each reach three cells out from the land they see (0.75 degree: up to about 80 km north to south,
   less east to west away from the equator, and further on the diagonal), so a point in the sea within three cells of
   land as either layer sees it is still scored, from the climate figures of its own cell. The drought layer's own land
   reaches past the real coast in places, so some points more than 100 km offshore are still scored. Offshore sites
   such as wind farms and platforms are not covered: some are refused and some still get a score, which should not be
   used. A few small islands are refused too, because they have no climate tile or none of the three signs. South
   Tarawa and Majuro are among them. The point that was refused, or coordinates that could not be used (as the engine
   reads them: a comma is read as a decimal point), is given beside the reason in the summaries, the card, the CSV and
   the Excel file (from 24 December 2026).
2. **Read the hazard tiles.** All hazard data were processed once into compact tiles that ship with the server, so a
   screening calls no outside data service. Climate tiles are on a 0.25 degree grid (about 25 km; 721 x 1,440 cells,
   206 layers, tiles of 40 x 40 cells); flood tiles are on a 30 arc-second grid (about 1 km; 21,600 x 43,200 cells,
   river and coastal, 7 layers x 6 return periods, tiles of 240 x 240 cells, depths in decimetres). The result card can
   also show the flood squares around a selected asset (a 41 x 41 window of 1 km cells, from 7 December 2026), read from
   the same tiles and coloured with the depth bands the flood score uses; it changes no score. For the six climate
   hazards it shows a 17 x 17 window of 0.25 degree squares (from 9 December 2026), each square scored by the same code
   that scores an asset standing at its centre (squares in the open sea are coloured too, though an asset there is not
   scored), with the figures that set the band; this changes no score either.
   The printed figures of temperature rise, changing rainfall and drought, in the table, the downloads and the map, are
   cut toward zero to the precision shown, not rounded to the nearest (AFC's own print rule, code from 18 December 2026),
   so a figure always agrees with its band and a printed change is never larger than the stored one. From 20 December 2026
   the same rule prints extreme heat's whole-day counts (in the table, the downloads, the hazard PDF and the card) and the
   cyclone storm rates a year (to two decimals). The fire weather ratio prints as stored, to two decimals (from
   28 December 2026, c144); before, it was rounded to one, so 1.46 read as the 1.5 that raises a score.
   Where a figure is a change, a sum or a ratio of two stored figures (SPEI-12 under SSPs and RCPs; the days above 35 C
   and 40 C and the longest dry spell under RCPs; the dry spell change and the wettest 5 days under SSPs), it is first
   put back on its grid (0.01 for SPEI-12, 0.1 day for the day counts, a millionth of a point for the wettest 5 days
   ratio), so a change that is exactly a band edge reads as that band (AFC's rule, code from 19 December 2026). Three of
   them set a score: SPEI-12, the days above 35 C under RCPs and the wettest 5 days under SSPs. The days above 40 C are
   read only by the heat impact, and the longest dry spell and its change only by the drought text and days affected. The
   rule makes a score follow the stored figure, its printed value and the band words. It does not bring a score closer to
   the source data: the tiles round each value to its step, so the change behind a stored difference lies within about one
   step either side of it.
   A Compare divider shows two views side by side (code from 16 December 2026); it changes no score.
   The server can also draw the same squares as still maps, for the PDF and ZIP downloads to use (code from 15 December
   2026): one hazard in one view round one asset, in the card's band colours, on an equirectangular frame
   that is true at the window's middle latitude, with the asset's square, a scale bar, a legend and the layer's caption.
   Coast and borders (code from 23 December 2026) are Natural Earth 1:10m (public domain, version 5.1.2), cut into
   ten-degree tiles with coordinates rounded to 1/2000 degree (about 56 m). If a tile the map needs cannot be read, the
   map draws neither and says "Coast and borders not drawn". For river and coastal flooding, a map and the table agree
   for bands 3 to 5: for rivers because both read the same square and bands, and for coasts because the asset's own
   square is drawn at the depth the score read (code from 29 December 2026), which can differ from that square's own
   value (section 4, "Flood depth near the asset"). Bands 1 and 2 come from the squares round the
   asset's, which the dashed outline marks. For sea level rise
   they agree for bands 4 and 5; band 3 comes from the squares within about 1 km (dashed) and bands 1 and 2 from those
   within about 10 km (dotted). For the six climate hazards they agree in every band. On the 1 km river, coastal and sea
   level maps, white means dry in the map and grey-blue means sea or no flood data (AFC's drawing rule, code from 24
   December 2026). A 2 degree square with no flood tile is read as dry for the score. A square with neither a river nor a coastal
   tile is drawn grey-blue where the whole of it is open sea (a climate tile covers it, no Natural Earth coast is in it,
   no country is near its middle and no population figure is inside it). Where a coast crosses a square that has a coastal
   tile and no river tile, the river map is grey-blue where the coastal map marks sea. Otherwise a square with no
   tile for the map is white, so the sea off some islands and steep coasts and open ocean with no climate tile can
   still show white. The asset's own square is always drawn as the score reads it.
   Drawing a map changes no score.
   Where the river flood score reads the 90 m map (below), the river squares are read from that map too (code from 24
   December 2026; before it they stayed on the 1 km map): 41 x 41 squares of about 90 m, about 3.8 km north to south, in
   the card, the hazard PDFs and the ZIP. The asset's square holds the depth the score read, so it agrees with the table
   for bands 3 to 5, and the dashed outline is the score's own 23 x 23 cells, which hold a coloured square, or a grey one
   with a line through it, exactly when the score is band 2 or more. A square's byte is the depth in tenths of a metre, held on the score's side of 0.5 and
   1.5 m (0.47 m is drawn as 0.4 m, in band 3). Every square carries the change at the asset's own 1 km square (section
   4, rule 3), so in a future view a square away from the asset is not the score of an asset standing there. A square
   JRC marks as a spurious-depth area is grey, because its depths are not used; one that is also permanent water counts
   as water, and the asset's own square is never grey. A square whose depth AFC does not rely on (section 4, rule 4) is
   grey with a line through it. No depth is printed for it, and inside the dashed outline it still counts as flooding
   (c220). On the 90 m maps white means dry or open sea, which the JRC files
   do not tell apart, and grey-blue means permanent water or outside the 90 m map; the card leaves both uncoloured. The
   top colour has no upper end: it means 1.5 m or deeper, and JRC itself warns that very high depths can come from the
   flood model (section 7). Where an asset keeps the 1 km map, so do its squares, and the card and the map say why.
   A PDF for one asset and one hazard (code from 17 December 2026, made when a user asks for it) holds the same scores,
   figures and flags as the table, two of these maps and the limits that apply to that hazard; it changes no score.
   From 24 December 2026, its method pages print the scenario text and the data credits that bear on that hazard; the
   portfolio PDF, the Excel workbook and the CSV print the credits in full.
   A ZIP of the downloads (code from 18 December 2026, made when a user asks for it) holds the PDF summary, the Excel
   workbook and the CSV, the seven charts of the PDF summary as pictures, and, for up to 12 assets (the most exposed in 2050
   under SSP5-8.5, when there are more), the 18 hazard maps and the nine PDFs described above. Every file is made by the
   same code as the download it repeats, so the ZIP holds the same figures; it changes no score.
   River flood depths today are read at 90 m (from the release that binds the tiles to the Worker) where the Worker has
   the JRC/CEMS tiles: 240 x 240 cells on the grid the source GeoTIFFs' own tags
   give (3 arc seconds; 179,985 x 431,964 cells), 8 layers (the depth at the seven JRC return periods in decimetres, and a
   flag byte), kept in a private Cloudflare R2 bucket and read through the optional Worker binding `FLOOD_JRC`, not
   shipped as static assets. To use them yourself, build them with `scripts/grids/build_flood_jrc.py`, upload them under
   `flood-jrc/v2.1.2/` and add `"r2_buckets": [{ "binding": "FLOOD_JRC", "bucket_name": "<your bucket>" }]` to
   `wrangler.jsonc`. Without the binding (the stdio server too, unless `CLIMATE_RISK_JRC_DIR` names a folder of tiles), and
   wherever an asset falls back (section 4), the river maps are Aqueduct's 1 km maps. The JSON result says which map each
   asset used (`region.river_map`, and `region.river_map_reason` for Aqueduct). The card's river layer and the river maps
   of the hazard PDFs and the ZIP say which map they draw and, where the server has the tiles and the asset kept the 1 km
   map, why. Otherwise the card, the PDF and the Excel method sheet print the hazard's source line, which names the 90 m map
   "where the 90 m map is used, else WRI Aqueduct Floods v2"; with no tiles at all they print that line and nothing more per
   asset.
3. **Score.** Each of nine hazards gets a band from 1 (Very low) to 5 (Very high) for each of 19 views: today, and
   2030, 2050 and 2100 under three SSP and three RCP scenarios. The overall score is the worst hazard, leaving out
   temperature rise and sea level rise.
4. **Impacts.** Flood, cyclone wind and wildfire are turned into expected annual damage (share of value) and downtime;
   heat into working days lost.
5. **Value at risk.** Where values (and optionally revenue) are given: expected annual losses and their present value
   to 2050 and 2100, with the climate change part of each present value, the undiscounted sums and a 1-in-100 and a
   1-in-200 event damage for each asset and view.
6. **Portfolio.** Counts by band, share of value at High or above (the IFRS S2 paragraph 29(c) style metric; the Excel
   Summary gives the amount too), expected annual damage and present values, summed across assets. The expected annual
   damage, and the damage part of the present values, are also given as a percentage of the total value of the located
   assets. That is a value-weighted mean of the assets' own percentages, not a forecast; an asset with no value is in
   neither the sum nor the total.

A screening of 250 assets takes well under a second once the tiles are read.

## 3. Data

| Hazard or input | Dataset | Resolution | Periods and scenarios | Licence |
| --- | --- | --- | --- | --- |
| River flooding, today | JRC/CEMS global river flood hazard maps v2.1.2 (Baugh et al. 2024): water depth, return periods 10, 20, 50, 75, 100, 200, 500 years, with permanent water and spurious-depth masks | 3 arc-sec (about 90 m) | present climate (GloFAS v4 reanalysis; the years are not stated) | CC BY 4.0 (`copyright.txt`; the README still says ODbL v1.0) |
| River flooding, change and fallback | WRI Aqueduct Floods Hazard Maps v2 (Ward et al. 2020): inundation depth, return periods 2, 5, 10, 25, 100, 1000 years, 1980 from one run, the futures the median of 5 GCMs. It gives the change to each future view and the river depths where the 90 m map is not used | 30 arc-sec (about 1 km) | 1980 baseline; 2030, 2050, 2080 under RCP4.5 and RCP8.5 | CC BY 4.0 |
| Coastal flooding | WRI Aqueduct Floods v2 coastal maps, with subsidence in the 2030, 2050 and 2080 maps, 50th percentile sea level rise (from a projection earlier than AR6: Tiggeloven et al. 2020, p. 1028) | about 1 km | present sea level; 2030, 2050, 2080 under RCP4.5 and RCP8.5 | CC BY 4.0 |
| Flood protection | FLOPROS (Scussolini et al. 2016): river from the merged layer; coastal from the design and policy layers, taking the top of each layer's published range and then the larger of the two (FLOPROS itself puts design before policy, p. 1051, and gives both ends of the range, p. 1057); for both, empty cells take the highest value among the nearest recorded cells up to 3 cells (0.75 degree) away. On coasts, taking the top of the range, the larger layer and the highest neighbour each lean towards lower damage. Van Maanen et al. (2025, p. 2076) count 54 coastal data points from 14 countries in FLOPROS and advise caution in using it on coasts | sub-national units, gridded to 0.25 degree | present | CC BY 3.0 |
| Tropical cyclones (score) | NOAA NCEI IBTrACS v04r01 best tracks (Knapp et al. 2010), passages within 100 km; the since-1980 file of 13 December 2026, SHA-256 `5ac8e5fe...168e` (`DATA-LICENCES.md` gives it in full) | 0.25 degree | 1980-2024 | Public domain (NOAA) |
| Tropical cyclones (damage) | STORM 10-minute wind speed return periods (Bloemendaal et al. 2020a, 2020b, 2022), present and the median of four future HighResMIP models | 0.1 degree (about 10 km), one pixel kept at each 0.25 degree grid point | present; future scaled by global warming (IPCC AR6 WG1 Table 4.5) up to STORM's own change (SSP5-8.5, 2015-2050) and held there | CC0 |
| Wildfire | GFED5 burned area (Chen et al. 2023), non-crop fires | 0.25 degree cells, averaged 2 x 2 round each square (about 0.5 degree) | 2001-2020 | CC BY 4.0 |
| Fire weather | Canadian Fire Weather Index extremes in 14 to 16 CMIP6 models (Quilcaille et al. 2023), as a ratio to 1995-2014, capped at 3 in the damage | 2.5 degree, interpolated | SSP1-2.6, SSP2-4.5, SSP5-8.5 | CC BY 4.0 |
| Population density | GPW v4 rev 11 (CIESIN) via the World Bank CCKP, to damp the burnt share in dense urban areas and to say in the wildfire note where a square is dense | 0.25 degree | 1995-2014 | CC BY 4.0 |
| Heat, temperature, rainfall, drought (SSP) | World Bank Climate Change Knowledge Portal, CMIP6 downscaled ensemble medians: tas, hd30, hd35, hd40, heat index days, tropical nights, pr, Rx5day, SPEI-12, longest dry spell | 0.25 degree | 1995-2014; SSP1-2.6, SSP2-4.5, SSP5-8.5 for 2020-2039, 2040-2059, 2080-2099 | CC BY 4.0 |
| Same indicators (RCP) | IPCC AR6 Interactive Atlas CMIP5 dataset (Iturbide et al. 2022): median of 21 to 29 models' change on 1995-2014, added to the CCKP baseline | 2 degree, interpolated | RCP2.6, RCP4.5, RCP8.5, same windows | CC BY 4.0 |
| Sea level rise | NASA Sea Level Projection Tool / IPCC AR6 WG1 regional projections (Fox-Kemper et al. 2021; Garner et al. 2021; Kopp et al. 2023) via the World Bank CCKP, with the Aqueduct coastal maps | source grid 1 degree, interpolated to 0.25 degree, with empty cells filled from their neighbours up to 8 cells (2 degrees) away; the Aqueduct maps about 1 km | SSP scenarios to 2100 | CC BY 4.0 |
| Countries | Natural Earth 1:50m admin 0 | 0.25 degree | n/a | Public domain |
| Damage and disruption | JRC global depth-damage functions (Huizinga et al. 2017); FEMA Hazus flood and hurricane technical manuals; Emanuel (2011) wind curve with Eberenz et al. (2021) regional calibration; Foster et al. (2021) work capacity | curves | n/a | CC BY 4.0 / US public domain |
| Address search | OpenStreetMap Nominatim | address | n/a | ODbL 1.0 |

Full attributions, the changes AFC made and the terms each source sets are in [DATA-LICENCES.md](../DATA-LICENCES.md).

### Considered and not used

| Source | Why not |
| --- | --- |
| Open-Meteo Climate, Flood and Elevation APIs | The free tier is non-commercial and counts promotional use as commercial; a paid key would be needed. |
| Copernicus Climate Data Store | Needs an account and key, and requests queue: offline use only. |
| NASA FIRMS active fires | Needs a key, and active fires are the wrong measure for a long-run hazard. |
| NASA NEX-GDDP-CMIP6 | CC0, but daily model output in terabytes; CCKP already gives CMIP6 ensemble medians. |
| CCKP WBGT and wet-bulb layers | Values off by a unit error in the source, so heat index days are used instead. |
| CHAZ synthetic cyclones | Records storm passage, not local wind. |

Contributions that replace a dataset with a better open one are welcome: see [CONTRIBUTING.md](../CONTRIBUTING.md).

## 4. Processing

- **Ensemble statistics.** Future climate indicators are ensemble medians for 20-year windows. RCP views add the median
  of each CMIP5 model's change (2020-2039, 2040-2059, 2080-2099 against 1995-2014) to the same CCKP 1995-2014 baseline
  as the SSP views, so the two families line up.
- **Stand-ins, flagged on the score (changed 23 December 2026, c018).** The CMIP5 dataset used here has no SPEI, days
  above 30 C, heat index days, tropical nights, sea level or fire weather, so RCP views use the matching SSP for those.
  The match is by nominal forcing in 2100; IPCC AR6 finds the forcing in the SSPs somewhat higher (medium confidence; Lee
  et al. 2021, page 555). Aqueduct's future flood maps exist only for RCP4.5 and RCP8.5, to 2080. So SSP2-4.5 and
  SSP5-8.5 use the matching RCP, SSP1-2.6 and RCP2.6 use RCP4.5, and 2100 uses 2080; sea level rise is scored from the
  same coastal maps. Future cyclone damage scales STORM's one future run (SSP5-8.5, 2015-2050) by global warming, up to
  that run's own change and no further; RCP views use the matching SSP's warming ("Cyclone winds", below). Each such
  view carries a flag in the card, the CSV, the Excel workbook, the hazard PDFs, the ZIP index and the JSON. Page 1 of
  the portfolio PDF stars the views that use borrowed data, and its method pages list the flags of those seven views
  (changed 23 December 2026, c036). The text report stars the views in its portfolio table and lists the flags of all 19
  views (added 24 December 2026, c162). The short summary for ChatGPT's model does not print flags; the card, or the
  full result that `POST /api/screen` returns with it, carries them. It does print one line on 90 m depths AFC does not
  rely on (section 7, c220), and one on hazards that score lower under a higher scenario (section 5, c178). One figure
  is filled in without a flag: local sea level in 2030 is interpolated between 2020 and 2050 of the same scenario. The
  cyclone score is the 1980 to 2024 storm count in every view, as its text says.
- **Which way the stand-ins err (c018).** The flags give no direction. For coasts one can be argued. AR5's likely range
  for global sea level rise in 2081-2100 is 0.26 to 0.55 m under RCP2.6 and 0.32 to 0.63 m under RCP4.5, on 1986-2005
  (Lee et al. 2021, pages 575 and 576), so RCP4.5 maps lean high for a low-emissions view, though the ranges overlap.
  Global sea level keeps rising through the century in every scenario (page 557), so a 2080 map leans low for 2100
  wherever the local sea level rises too; it can fall where the land is rising. In a low-emissions view of 2100 the two
  pull opposite ways, and we do not know which is larger. For rivers there is no direction: in the engine's own maps the
  higher scenario is shallower at some sites, and 2080 can be shallower than 2050. Many places are also shallower in 2030
  than Today, where the maps pass from one model run to others (next item).
- **River flood: Today and the futures are different model runs (c039).** Aqueduct's 1980 river map is one run, named
  WATCH in WRI's file names. The 2030, 2050 and 2080 maps are AFC's median, cell by cell, of five runs, one for each
  climate model in the file names: NorESM1-M, GFDL-ESM2M, HadGEM2-ES, IPSL-CM5A-LR and MIROC-ESM-CHEM
  (`build_flood_rp.py`; aqueduct.wridata.org/AqueductFloods20). WRI's download page lists no 1980 river map for the
  climate models. So a change from Today to a future view, up or down, mixes the change of run with the change in climate,
  and the engine cannot separate them. A future view that reads lower than Today carries a note (added 28 December 2026).
  "Lower" means the 1-in-100-year depth as printed (0.1 m), the score, or the expected damage to 3 decimals of the
  percentage a year, as the card and the hazard PDFs print it (the CSV and Excel files hold 4). Downtime, days affected
  and damage without defences are not compared, and the short summary carries neither the note nor the limits. No figure
  is changed. Where the 90 m map is used, the future views take Aqueduct's change at the asset's own 1 km square ("River
  flood at 90 m", rule 3), so they inherit any such step; AFC has not measured how much. Section 7 gives the size of the
  step.
- **Wildfire without fire weather data (c144).** Every square of the shipped climate tiles has fire weather data: all
  612,800 squares of the 383 tiles, in all nine layers (counted on 28 December 2026 at commit 2fa47e84b0). A unit test
  repeats the check on the tiles it is given. A grid built without `--fwi` (`scripts/grids/build_clim.py`) has none.
  There, a wildfire band of 2 to 4 goes up one step where the site gets at least 1.0 C warmer and its SPEI-12 falls by
  0.3 or more, and the damage keeps today's burn chance. The view carries a flag that says so. Where that rule is read
  in an RCP view (a band of 2 to 4, at least 1.0 C warmer and an SPEI-12 figure), a second flag says that the SPEI-12 is
  the matching SSP's.
- **Printed heat and cyclone figures (changed 20 December 2026).** Extreme heat's text prints the two counts that set its
  band, days above 35 C and days with a heat index of 39 C or more, and its value is the higher of the two, which is the
  figure the map's popup prints (it was days above 35 C alone, and the text gave days with a heat index of 35 C or more).
  The cyclone text prints the three storm rates a year within 100 km (tropical storms, hurricane-force and major) in
  place of "about 1 in N years", and its value is the hurricane-force rate. The print rule is the one in section 2.
  No score, band, damage or downtime changes. From December 2026 (c209) the heat text also says that today's count above
  35 C can be lower than at a weather station, where that count is under 2 days, the square has at least 1 day a year above
  30 C today, and the heat score of the view is Very low or Low. The 1 day is AFC's choice: it leaves out cool places,
  where the words would be true and no use. The days above 30 C come from the same layer, so where that count reads too low
  as well the words do not appear.
- **Flood depth near the asset.** River and coastal scores look at the 1-in-100-year depth at the asset and within
  about 1 km; damage integrates the depth at the asset over return periods of 2 to 1000 years (trapezoid rule) above
  the FLOPROS protection standard. The figure without protection is kept alongside. Rivers use the 90 m map where the
  next item allows it; coasts use Aqueduct's 1 km maps. The protection standard is held at the same return period in
  every future view, which assumes defences are raised as the hazard grows; with defences kept at today's height
  (Tiggeloven et al. 2020's no-adaptation case) future damage would be higher where floods grow (c062).
- **The coastal depth at the asset** (code from 29 December 2026) is read from nine squares of the 1 km map: the
  asset's own and the eight touching it. Where the own square is wet in the 1-in-100-year map, the depth at each return
  period is the mean of the squares of the nine that are wet in that map, rounded to 0.1 m. The squares are chosen once
  for a pathway (today, then 2030, 2050 and 2080 under one RCP), on the first of those maps where the own square is wet,
  and kept for the later ones, so that after that first map the depth does not change only because the squares changed. A
  map before that one reads the own square, so where the own square first turns wet in a later year the depth can jump,
  as the neighbours join the mean that year (section 7). Where the own square is never wet, the depth is its own: water next to a dry
  asset is not moved onto it. A square with no value at a return period counts as 0 there, and where the own square has
  no value, a mean of 0 stays no value. The reason: next-door squares differ little in sea level, so part of a large
  step between them is likely to be terrain error, and averaging can reduce that part. It is AFC's own rule, no
  published study that AFC has read tests it at single sites, and section 7 gives the case against. Coastal flooding's
  score, damage and downtime and the sea level rise score read this depth. The river depth, the protection standard and
  the squares within 1 and 10 km are unchanged.
- **River flood at 90 m** (JRC/CEMS v2.1.2 today, Aqueduct for the change; applies from the release that binds the tiles
  to the Worker). The rules, in order:
  0. *Reading the source.* The builder writes a depth that is missing or not a number as 0. In v2.1.2 dry land and the sea
     are both stored as no data, so no data means dry, and a dry cell cannot be told from the sea. Each cell also carries
     two flags from JRC's masks (set where a mask holds 1): permanent water (flag 2) and a spurious-depth area (flag 1,
     depths over 10 m in channels under 3,000 km2 at the 10-year return period, and 2 km round them).
  1. *The 90 m curve.* The seven depths of a cell are made non-decreasing (runs for different return periods can cross).
     There is no depth at a return period of 1.5 years or less, because the CEMS maps subtract the 1.5-year flow as
     bankfull. Between 1.5 and 10 years the depth rises with the logarithm of the return period to the 10-year depth;
     between the mapped return periods it is interpolated in the logarithm; beyond 500 years it stays at the 500-year depth.
  2. *Today.* The depths at 2, 5, 10, 25, 100 and 1000 years are read off that curve, so the 1000-year depth is the
     500-year one, today and in every future.
  3. *A future view.* The 90 m maps have no future, so each future view keeps Aqueduct's own change. For each return
     period r, take Aqueduct's depth for the view at r. Find the return period at which Aqueduct's 1980 curve reaches that
     depth (the nearest one to r where the curve is flat there, and 1000 years at most), and read today's 90 m curve at that
     return period. Both Aqueduct curves are first made non-decreasing. Where Aqueduct maps no river flood at its 1 km cell
     today, there is no change to carry: the future equals today and the result says so. The rule gives today's depths when
     Aqueduct shows no change, never lets the depth fall as the return period rises, keeps a dry 90 m cell dry unless the
     future flood is as big as a 90 m flood that wets it, and uses only Aqueduct's relative change. It is AFC's own rule:
     no published method validates it. Kimura et al. (2023, p. 1631) publish a method of the same kind: they keep the
     depths of a present-day map and take only the change in return period from climate models. There, each of nine CMIP6
     models (p. 1629) gives the change from its own past to its own future, so a model's own bias matters less (p. 1635).
     Here the change comes from Aqueduct's two sets of depth curves, the 1980 one and the view's, which are different
     model runs, so a difference between the runs stays in it. The paper judges its method by whether the maps follow the
     models' own change (pp. 1635 to 1638), not against observed floods, so it does not validate the engine's rule.
  4. *The asset's cell.* A cell flagged as permanent water, or (in a build that marks them) not modelled, takes the deepest
     of its eight unflagged neighbours at each return period, or Aqueduct's map if there is none. A cell in a spurious-depth
     area keeps Aqueduct's map. So does an asset whose cell has no flag but whose depth rises 6.0 m or more from the
     10-year to the 100-year flood, after rule 1 (60 or more in the tile's decimetres; `depth_jump`). For an asset on
     water, such neighbours are left out; if any was left out and none of the others is wet, the asset keeps Aqueduct's map
     too. If another one is wet, the asset reads the others on the 90 m map. Where that lowers a depth at any of the seven
     return periods (after rule 1), a note on its river flood score says so (c220). A cell of this kind near the asset
     still counts as flooding within about 1 km (rule 5), because that test uses no depth. This limit is AFC's own
     (section 7; added 24 December 2026, c219).
     An asset also keeps Aqueduct's map where Aqueduct is wet at 100 years but the 23 x 23 window below holds no
     cell flagged as permanent water or a spurious-depth area, and no cell wet at any return period: the two maps then
     disagree about whether there is a river at all.
     JRC maps rivers over 500 km2 only. A window with any flagged cell counts as mapped, so a dry window reads dry.
  5. *Within about 1 km.* Band 2 of the score uses the 23 x 23 cells round the asset's cell (11 cells is 1.019 km), taking the
     deepest 100-year depth of the view among the cells with no flag. Permanent water is the river or lake itself, not its
     flood, and is not counted.

  Where the 90 m map is not used (no binding, no source tile at the point, or one of the cases in rule 4, or a tile that
  could not be read) the asset gets Aqueduct's river depths exactly as before, with the reason in `region.river_map_reason`
  and a note on its river flood score.
- **Cyclone winds.** An asset takes its STORM winds from one STORM pixel; nothing is interpolated or averaged
  (corrected in December 2026, c189: this text said interpolated). At each point of the 0.25 degree grid the tiles keep
  the 0.1 degree pixel that the point falls in (on an edge, the one to the south or east), for the present winds and for
  the median of the four future models, which is taken first, pixel by pixel. An asset reads the grid point nearest to
  it. That point can be up to 0.125 degree away in latitude and in longitude (0.125 degree of latitude is about 14 km),
  so the pixel is usually not the one the asset stands in (the pixels kept cover about a sixth of the area). Futures are
  scaled by the global warming of each scenario and horizon, up to STORM's own change and no further
  (changed 17 December 2026, c038). STORM's one future run is SSP5-8.5 for 2015-2050, which the engine takes as 1.5 C of
  warming, the SSP5-8.5 central estimate for 2041-2060 in IPCC AR6 WG1 Table 4.5 (the paper states no warming level; c080
  holds that question), so the wind at each return period is the present wind plus STORM's change times
  k = the view's warming / 1.5 C, with k kept between 0 and 1. The 2030 and 2050 views are unchanged; 2100 under SSP2-4.5
  and SSP5-8.5 (and RCP4.5 and RCP8.5, which take the paired SSP's warming) now use STORM's 2015-2050 change unscaled, so
  those four views give the same cyclone damage as 2050 under SSP5-8.5. Before this change k had no upper limit (2.33
  at 2100 under SSP5-8.5, 1.2 under SSP2-4.5), so STORM's change was stretched past the warming it simulates, and where
  STORM's winds fall, as in the Bay of Bengal (Bloemendaal et al. 2022), the stretched fall took the winds under the
  damage curve's threshold. The score stays IBTrACS, held at today's. The note on a future view with a score of 2 or more
  says whether STORM's winds give higher, lower or about the same cyclone damage as today at the site (the rule is
  below); where STORM gives no winds at the site, or no future winds, it says that instead. The note says higher or
  lower only if two things hold (from 23 December 2026, c121). The two figures differ at 3 decimals of the percentage a
  year, as printed. And the direction stays when STORM's change at every return period is moved 0.1 m/s (10-minute wind)
  against it. The tiles store each wind to 0.1 m/s, so a stored change can be up to 0.1 m/s from the source's. Otherwise
  the note says "about the same". This is a test of the stored data only. It is not a confidence test: the spread between
  STORM's four climate models is wider, and the tiles hold only their median. For the highest wind within 100 km of a
  city, the four give 53.0 to 59.0 m/s at Noumea at the 100-year return period, and 42.9 to 48.2 m/s at San Diego at the
  1000-year one (Bloemendaal et al. 2022). STORM's winds are 10-minute averages at 10 m, and the JSON's `impact.w100` is
  one of them. The damage curve, the card, the hazard PDFs and the Excel workbook use the 1-minute wind, which is the
  10-minute wind divided by 0.88, the factor STORM's authors used to go the other way (Bloemendaal et al. 2020b).
  Section 5 says how the damages at the return periods are summed to a yearly figure ("Cyclone damage: storms more
  frequent than 1 in 10 years"). The Excel workbook has shown the 1-minute wind since 23 December 2026 (c036); before, it
  showed the 10-minute wind with no averaging time. The wind takes no account of the shape or roughness of the ground, on
  the coast or inland. After landfall the storms weaken, by a rule drawn from storms in the United States, but the wind
  model behind STORM's return periods does not include the influence of land (Bloemendaal et al. 2020b, pp. 6 and 7). So
  the wind can read higher than a building code's wind, or a study's, for open land at the same place, return period,
  height and averaging time. AFC has not measured how much of any such difference comes from the ground. The damage
  curves were fitted on winds that also leave out variations in topography and surface roughness (Eberenz et al. 2021,
  p. 405), so AFC does not lower the wind before using them (added 29 December 2026).
- **Wildfire.** The burnt share of the land within about 25 km is damped where people live densely
  (x 1 / (1 + people per km2 / 300)) and scaled in future by the change in fire weather days (capped at 3 times).
  That damping is for the damage only: the score bands the burnt share as it is. The two figures are at two scales. The
  burnt share is the mean of the four GFED5 0.25 degree cells round the square, a box about 55 km across (so "the land
  within about 25 km"); the population density is the 0.25 degree square's own mean. From 23 December 2026 (c040) the
  map's popup gives the square's people per km2, and where the square averages 1,500 people per km2 or more and the
  view's band is High or Very high, the asset's note says that much of the burning may be outside the built-up area,
  that the damage is lowered for this and the score is not, and that a site at the edge of the built-up area can face
  more. 1,500 per km2 is the urban centre density that the Degree of Urbanisation sets for 1 km2 cells (Dijkstra et al.
  2021); applying it to a 0.25 degree square mean is stricter than the definition, and is AFC's own choice. No band,
  damage or downtime figure changes with this.
- **Rebuilding the tiles.** `scripts/grids/` has a builder per dataset with download and usage notes in each file:
  `build_flood_rp.py` (Aqueduct return periods), `build_flood_jrc.py` (the JRC/CEMS 90 m river tiles, with the
  JRC folder to download in its docstring), `build_clim.py` (the 0.25 degree grid), `build_cmip5.py` (AR6 Atlas
  CMIP5 deltas), `build_flopros.py`, `build_storm.py` and `build_fwi.py`. `rebuild_clim_tc.py` rewrites only the four
  cyclone score layers of an existing tile folder from one named IBTrACS file (section 6). `build_flood.py` and
  `build_clim_v1.py` are the version 1 builders, kept for reference.

## 5. Choices, and how they compare with published practice

The disclosures and methodologies read before the bands were set include: the TCFD 2017 report and 2021 guidance,
IFRS S2, British Land and Landsec (2026), NatWest (2025), the ECB's climate indicators technical annex, NGFS (2025),
S&P Sustainable1, Moody's (Four Twenty Seven), Munich Re Location Risk Intelligence, Jupiter ClimateScore and the GFDRR
ThinkHazard! classification.

- **Five bands, Very low to Very high**, set from physical thresholds wherever a recognised one exists. Most providers
  publish three or four classes; five keep a class at each end.
- **Overall = the worst hazard**, never an average, so one severe hazard is not averaged away (as the ECB keeps hazards
  separate and S&P rescales). Acute and chronic maxima and the driving hazards are kept too. Temperature rise is scored
  and shown but not counted (AFC's choice, decided on 8 December 2026). Mean warming is a regional signal on a 25 km
  grid (the RCP change on a 2 degree grid). At 2100 under SSP5-8.5 it was 3.1 to 5.1 C at the 12 sample sites, so every
  sample site scored Very high for warming, and three (Rotterdam, Sydney and Santa Rosa) were Very high only because of
  it. That count is the sample portfolio read on the maps that ship with the server, without the 90 m river maps, whose
  river flood scores can differ at a site. The acute and chronic maxima leave it out too. Warming still acts on the
  overall through the heat, wildfire and drought scores. No published method was found either for or against counting
  mean warming in a composite score. Sea level rise is scored and shown but not counted either (AFC's choice, decided on
  26 December 2026). Its score is where the site stands in the 1-in-100-year coastal flood map of the view, which coastal
  flooding already scores, and it is one band higher where the water is under 0.5 m deep, from 1.0 to under 1.5 m deep,
  or near the site but not on it. Counted, it could raise a site's overall score by one band between today and a future
  year although the map had not changed. At the 12 sample sites it alone set the overall score in 10 of 216 future views,
  all at Rotterdam (3 Medium, now 2 Low), and in all 10 the same rule on today's map would have given the same 3. That
  count is the sample portfolio read on the maps that ship with the server, without the 90 m river maps, whose river
  flood scores can differ at a site. At a site with mapped water under 0.5 m deep the change can turn 4 High into 3
  Medium. This happens at 3 of the 47 public coastal benchmark sites, and at all three the map reads shallower than AFC's
  checks give (section 7). The counts in this paragraph were made on 26 December 2026. With the coastal depth rule of 29
  December 2026 (section 4) the indicator also sets the score alone in six 2030 views at Jakarta, a sample site (5 Very
  high if counted, 4 High as scored). The rise itself is still counted: the future coastal flood maps include it, and coastal
  flooding is scored on them. What leaves the overall score is the sign that the mapped flood area is within about 10 km,
  which coastal flooding does not use. A lower overall score is not a finding that the site is safer from the sea: the
  coastal flood map can miss low built-up coasts, a wet square can be too shallow, and a coastal city sinking faster than
  modelled can flood sooner and deeper than shown. Check the national or local flood map. No published method was found
  for this choice.
- **Scenarios and horizons.** A low, a middle and a high pathway (SSP1-2.6, SSP2-4.5, SSP5-8.5, or the RCP
  equivalents) at 2030, 2050 and 2100. Scenarios barely separate by 2030, as Moody's notes; all are shown anyway.
  The SSP temperature is the CMIP6 model median at the asset's location, not the IPCC's assessed global warming. For the
  world as a whole the CMIP6 average for 2081-2100 under SSP5-8.5 is 4.0 C above 1995-2014, against an assessed 3.5 C
  (Lee et al. 2021, Tables 4.2 and 4.5). The same average over land is 5.3 C (Table 4.2), so an asset's figure should not
  be read as a global one. The CMIP7 scenario set has a High scenario that is expected to give less forcing than SSP5-8.5
  (van Vuuren et al. 2026, page 2633). No CMIP7 output is used here.
- **A higher scenario can score lower (c041).** Each view is scored from the figures it reads (some are borrowed: see
  section 4), and scenarios are not put in order. At Mumbai in 2050 annual rainfall changes by +26% under SSP2-4.5 and
  +19% under SSP5-8.5, so changing rainfall and the overall score are High under the first and Medium under the second.
  Where a hazard scores lower than under the next lower scenario of the same family for the same year, the view carries a
  note; no score changes. If a hazard has no score in one of the two views, there is no note. The text report, the short
  summary and the portfolio PDF (on its Assets and scores page) do not print the notes; they carry one line for the
  whole list: how many located assets have such a note, up to five of them by name, and up to five of those whose overall
  score is lower too (added December 2026, c178). IPCC AR6 projects no discernible differences in precipitation changes
  between SSPs in the near term, 2021-2040 (high confidence; Lee et al. 2021, page 556). It also says that the response
  of many other climate quantities to strong mitigation, as in SSP1-1.9 (a scenario not used here), would be largely
  masked by internal variability in that period, especially regionally, with the benefits emerging only later in the
  century (high confidence; page 557). That period is close to the 2030 views, not the 2050 ones. The engine holds only the median of
  the models, so it cannot say why the order is reversed at a site. It can happen at 2100 too.
- **Portfolio metric.** Count and share of value at High or above, the IFRS S2 paragraph 29(c) style metric ("the
  amount and percentage of assets or business activities vulnerable to climate-related physical risks"). The Excel
  Summary gives the amount beside the share (added 23 December 2026, c036). It is the full value of the assets with an
  overall score of High or above, so it is value exposed, not an expected loss. Assets with no value given are left out
  of both the amount and the share, so for a part-filled list the amount is low; the Summary then says how many located
  assets have a value. The standard does not define "vulnerable"; High or above is AFC's threshold.
- **A score and a damage figure can disagree (23 December 2026, c036).** A score rates the hazard at the point. Damage
  is worked out separately: for floods, from curves for the asset's type and continent, after the protection standard;
  for cyclones, from modelled winds and a regional curve, where the score counts past storms. Only flooding, cyclones
  and wildfire have a damage figure, so a High score for heat or drought adds no damage. A High score can therefore sit
  beside a small damage figure, and the reverse. The CSV, the Excel workbook, the portfolio PDF and the text report say
  so.
- **Thresholds.** Flooding uses the 1% annual chance (1-in-100-year) map, the line used by British Land, Moody's and
  SASB; cyclones use Saffir-Simpson hurricane force (64 kt) and major hurricane (96 kt) one-minute winds; heat uses days
  above 35 C (as Jupiter does) or a heat index of 39 C; drought uses SPEI-12 (as the ECB and S&P do).
- **Discount rate for present values (11 December 2026).** Present values use the HM Treasury Green Book declining
  schedule, written as forward rates: 3.00% a year for years 1 to 30, 2.50% for years 31 to 75 and 2.25% for years 76
  to 125 (HM Treasury 2026, Box 1.A, updated 28 October 2026; the same rates are in paragraph 3.8 of the Green Book
  supplementary guidance on discounting, HM Treasury 2026, ISBN 978-1-918417-98-2). The discount factor for year t is
  the factor for year t - 1 divided by 1 plus the rate for year t, so year 31's factor is 1.03^-30 x 1.025^-1
  (0.401938). That guidance prints the factors in its Annex A (Discount factors), and the engine's factors for every
  year from 0 to 125 equal the printed ones to the four decimal places the table gives. The schedule replaces the flat 3.5% a year
  of version 2.0.0. The Green Book rate is a social rate for UK public appraisal, not a standard for private
  screening: the method names it as the source of the rate and does not offer it as an endorsement, and the
  undiscounted sums let a user apply their own rate. The 2100 horizon is year 74, so the 2.25% band is never reached.
  For a loss that is the same every year the present value rises by about 5% to 2050 and 15% to 2100; for a loss that
  starts late it rises by up to about 9% to 2050 and 44% to 2100. The present values are in today's money (real
  terms): the engine holds each asset's value and annual revenue at the figures given, for every year, and adds no
  inflation. This matches the guidance, which says the rate is a real rate and must be applied only to values
  expressed in real terms (paragraph 3.12).
- **The climate change part (11 December 2026).** The present value includes the loss an asset already faces at
  today's climate. The climate change part is the total minus what today's annual loss would add up to over the same
  years (damage capped at 100% of value in both, before subtracting). It can be negative, where a scenario lowers a
  hazard, and is shown signed. It is measured from each dataset's baseline: 1980 for the flood maps, so it includes
  change that has already happened, 1995-2014 for the climate indicators, and for coastal flooding it also includes the
  modelled land subsidence that the 2030, 2050 and 2080 maps add and today's map leaves out. No claim is made that it
  equals the figure of any other provider.
- **Undiscounted sums (11 December 2026).** The files also give each present value with no discounting (the same
  interpolation and the same 100% cap on damage), for users who apply their own rate. IFRS S2 paragraphs 15 to 21
  prescribe no discount rate.
- **1-in-100 event damage (11 December 2026).** For each asset and view: the damage at the 1-in-100-year river flood
  depth, coastal flood depth or cyclone wind (after flood protection, so zero for a flood where the protection standard
  is 1 in 100 years or more), taken for the worst of the three, never their sum. Losses are not negative, so an asset's
  1-in-100 loss from all hazards together is at least each hazard's own, and the worst of them is a floor; a sum would
  assume the three 1-in-100 events happen in the same year, which nothing supports. Wildfire and heat have no such
  return-period damage in the engine and are left out. The portfolio figure names the one asset with the largest event
  damage today and is never summed across assets. The files and text report carry it; the card does not. Why it is not
  summed: adding the figures assumes that every asset has its 1-in-100 year together, which nothing here supports. In a
  test with independent assets, the sum came out below the whole list's damage at one chance and above it at another.
  The test took the 12 sample assets today, on the maps that ship with the server, without the 90 m river maps (30
  December 2026; money in millions, as the sample file names no currency). The assets' own 1-in-100 figures add up to
  4.58; the list's yearly flood and cyclone damage reached once in 100 years, with each asset's years drawn
  independently and the worst of river, coast and cyclone counted for each asset, is about 6.0. At 1 in 200 the order
  turns: 13.2 before rounding, against about 7.3. Independence is a test case, and a few assets decide the result. The
  test does not show the list's real 1-in-100 loss, how these assets' bad years go together, or how a sum would read on
  another list.
- **1-in-200 event damage (24 December 2026, c085).** The same figure at 1 in 200 years, for each asset and view, beside
  the 1-in-100. It is indicative. No other figure changes: 200 years is not added to the return periods of the expected
  annual damage.
  - *1 km maps, river and coast.* They have no 200-year map, so the depth D(200) is read between the 100 and 1000-year
    depths in the logarithm of the return period, as a protection standard is: D(200) = D(100) + w x (D(1000) - D(100)),
    with w = ln 2 / ln 10 = 0.30103. Where the map is shallower at 1000 years than at 100, D(200) is D(100): a rarer flood
    can't be the shallower one, so a fall is a fault of the maps. The expected annual damage reads the maps as they are.
  - *90 m river map.* Today, and where there is no 1 km change to carry, D(200) is the mapped 200-year depth. In a future
    view it is read at the return period that 200 years shifts to, by the rule every other return period takes (section
    4).
  - *After protection.* The flood figure is 0 where the standard is 200 years or more, else the damage ratio at the
    greater of D(100) and D(200). So a standard under 100 years, or none, gives both figures; one from 100 to under 200
    years gives only the 1-in-200; one of 200 years or more gives neither. An event rarer than the standard is counted as
    if the defences were not there, and the standard is one figure for a region.
  - *Cyclone.* STORM has a 200-year wind. The figure is the greater of the damage ratios at the 100 and 200-year winds.
  - *Worst of three,* never their sum, as at 1 in 100. There is no money figure, no total and no "largest" line.
  - *How it is printed.* Two significant figures, at most 3 decimals of a percentage. Where that rounding would take it
    below the 1-in-100 printed in the same row, the 1-in-100's printed value is shown, so some cells have more than two
    figures. The CSV, the Excel workbook and the text report carry it (`dr200_pct` and `tail_200_pct` in the full
    result); the card and the PDFs do not.
  - *Why 200 years.* The CFRF benchmark of 13 vendors compares damage ratios property by property, after defences, at
    1 in 200 years (GARP Risk Institute 2025); the article gives no reason for the choice and does not define its ratio.
    The Federal Reserve's pilot exercise used 200 years for a region's loss from one event (Board of Governors 2024),
    which is not this figure. One asset's damage at its own 1-in-200 depth is not a bank's or a portfolio's 1-in-200
    loss.
  - *How far the reading can be out.* Where depths do not fall as floods get rarer, the true depth lies between the 100
    and 1000-year maps, and the reading sits 30.1% of the way up. The only mapped 200-year depths the engine has are in
    the 90 m river maps. Read the 1 km way, between the 100-year depth and the 500-year map (which the engine puts at 1000
    years), two sample cells were low: by 0.23 m at Mumbai (1.8 m mapped, 1.57 m read) and by 0.11 m at Jakarta (2.3 m
    mapped, 2.19 m read), or 2.9 and 0.9 points of value. Two river cells are all the check there is, and the coast is
    untested. Where a 1 km map is dry at 100 years and wet at 1000, and the standard is under 200 years, the figure is
    above 0 although no map shows a flood at 200 years.
- **Flood downtime** (changed 9 and 14 December 2026) uses Hazus's full restoration time (Flood Technical Manual 2.1, Table 14.12:
  the middle of the physical restoration range plus every add-on the table prints for the class), the time Hazus uses
  for loss of income: equation 14-7 asks for the time of lost function and takes its values from the restoration table
  (section 14.2.9). It is not the time to a first partial reopening. The add-ons are
  1 month to dry out and clean up, 2 for inspections, permits and approvals and 3 for contractor availability, plus the
  hazardous materials delay where the table prints one (data centres 2, industrial 1, agricultural 2). Version 2.0
  counted only the middle of the range plus 1 month for the three partial-damage depth bands, so flood downtime for
  those bands is now longer: by 45% to 67% for homes, hotels, offices, shops, warehouses and data centres in shallow
  floods, 100% for industrial and 160% for agricultural assets. For the classes with depth bands (homes, hotels, offices,
  shops, warehouses and data centres) the rebuild figure is as before (12 months plus 6, so 18, and 20 for data centres);
  with the rule below, a total loss takes the longer of that and the repair at the same depth.
  Industrial and agricultural assets have one Hazus row for any depth (for industrial assets, that of heavy industry,
  class IND1) and no total-loss line, so they take that row (6 and 6.5 months) at every depth short of a total loss.
  At a total loss they take 18 months (changed 14 December 2026,
  from 6 and 6.5), the same as homes, hotels, offices, shops and warehouses. That is AFC's reading of Hazus section
  14.2.9 (once a building reaches 50% damage it is demolished and rebuilt, 12 months plus 6), not a value Hazus prints
  for these classes. A total loss never takes less time than a repair at the same depth. That last rule is an AFC
  assumption, not Hazus's: Hazus prints an 18-month rebuild where some deep repairs take longer (offices 25 months,
  shops and warehouses 31), and the engine follows the longer repair, up to the existing 24-month cap.
  If a food, drink, chemical, pharmaceutical or refining site is labelled "Industrial", read its downtime days as heavy
  industry's: among its other industrial classes, Hazus has one for food, drugs and chemicals (IND3), whose industry
  codes (SIC 20, 21, 28 and 29) take in drinks and petroleum refining (Flood Technical Manual 2.1, Table 3.1). Counted
  the same way (the middle of the range plus every add-on), and short of a total loss, its row in Table 14.12 gives 15
  months for floods under 1.2 m and 19.5 from 1.2 to 2.4 m, against the 6 used here; its recovery times after wind are
  shorter than heavy industry's, which the engine uses after wind and fire alike (Hurricane Technical Manual 4.2.3,
  Table 8-15). Recorded times back to operation after a flood vary widely: about two weeks for a fertiliser plant and
  seven for the refinery beside it (Kansas, 2007; CVR Energy 2013), under five months for a drug plant largely flooded
  to 0.9 to 1.2 m (North Carolina, 2024; Baxter 2025, ISPE 2026), about nine months for a refinery that also had wind
  damage (Louisiana, 2005; Murphy Oil 2007) and some 20 months for an ice cream factory rebuilt to withstand a higher
  flood (Australia, 2022; New South Wales Government 2023). These are examples and not a survey, AFC found no flood depth
  in the sources for the other four plants, and a return to operation, which the sources count in different ways, is not
  full restoration, so which row is nearer the truth is not known.
  Hazus calls its restoration times draft estimates, and AFC has found no calibration of them against observed business
  interruption. **They are not days closed.** A building may be used, or trade, before it is fully restored. Operations
  lost counts every one of these days, less the recapture factor, and makes no other allowance for reopening early.
  Whether that is too high for any class is not known. On reopening early, Hazus says that a flood-damaged business is
  less likely than an earthquake-damaged one to reopen during clean-up (p. 14-25), and leaves to later development
  whether the earthquake model's shorter interruption times apply to floods (p. 14-26). The full time also applies to
  frequent shallow floods, scaled down only for depths under 0.6 m: an office flooded to 0.3 m every 2 years is given 7
  months of restoration each time. That is where a sceptical reader should look first.
- **Flood downtime beside two surveys of the July 2021 floods (December 2026).** These are comparisons, not calibration:
  no figure in the engine comes from them. In Germany, the median time a company's business was interrupted was about 40
  days for companies of 1 to 9 people and 10 to 30 days for larger ones (Guntu et al. 2026, p. 171). The study reports
  business restrictions apart from that total interruption. It calls them restrictions "due to regulatory or
  environmental constraints" (p. 169), and its survey asked how long it was until operations resumed without any (Table
  A1, p. 182), so a company can be open and still restricted. The median reported was over 100 days for companies of up
  to 49 people (p. 171). The study's model puts the median at about 210 days where the water was over 2 m deep and the
  company had taken no precautions (p. 176). By the survey's question the restriction time seems to be counted from the
  flood, so the restriction and the interruption should not be added (Table A1, p. 182). Medium-sized companies (50 to
  249 people) reported much shorter restrictions: their median was well below that of the smaller companies, and most
  answers were under 100 days (p. 171). At 2 m the engine gives an office 562 days and a shop or warehouse 669,
  short of a total loss; after recapture, 56 and 87 of those days count as lost. From 2.4 m it gives all three its
  24-month cap, 730 days. In the Netherlands, households with flood damage put the repair of their home at a median of
  nine months, some of it still a forecast (Endendijk et al. 2023, section 3.4, p. 14). The engine gives a home 380 days
  from 0.6 m to just under 1.2 m of water, and 190 at 0.3 m. The Dutch figure and the German interruption medians are not
  split by depth. Neither survey, in the parts AFC read, says what share of trade or rent is lost before full
  restoration, so neither tests operations lost.
- **Flood damage curves** (documented December 2026; no number changed). The points are the JRC global flood
  depth-damage database, the spreadsheet `copy_of_global_flood_depth-damage_functions__30102017.xlsx` in the JRC
  repository (record JRC105688), which goes with the report by Huizinga et al. (2017). The record page does not list the
  file; it is reached by its direct link in the References. AFC read the points from the spreadsheet's "Damage
  functions" tab when building version 2 in December 2026; no copy of the file was kept. On 15 December 2026 they were
  checked again against the copies in CLIMADA Petals (`river_flood.py`: all 16 continental curves equal, apart from
  where North America's first point sits) and OS-Climate physrisk (North America, to 0.001). The report's printed
  tables (3-1 to 3-13) agree with the engine to rounding, apart from the 0 m points given below and North America
  industry: there Table 3-12 is lower than the database by 0.007 to 0.031 between 0.5 and 4 m (0.31, 0.48, 0.61, 0.71,
  0.84, 0.93 against 0.323, 0.511, 0.637, 0.74, 0.86, 0.937). The engine follows the database. Europe has no printed
  table: its curves are the database's October 2017 update, and they match the report's Figures F-3, F-5 and F-7 by
  eye. The global commerce and industry curves (used for commerce in Africa, industry in Oceania and any continent the
  lookup does not match) are the database's own; the report does not print them, and they equal the mean of the five
  continental curves to 3 decimals. The database has no global residential curve, so the code takes the mean of the
  six continents.
  Apart from the x 0.6, which follows the report's advice (p. 62; section 8), the engine differs from JRC's curves in
  one way: every curve is 0 at 0 m and rises in a straight line to its 0.5 m point. The database gives North America
  some damage in its first row, labelled 0 m: 0.202 for homes, 0.018 for commerce and 0.026 for industry (to 3
  decimals). The commerce and industry values come from Hazus functions (report, pp. 22 and 28); the homes value
  averages Hazus functions with two Canadian ones (p. 16, Figure 3-8; the text on that page calls all the data Hazus,
  but Table 3-4 fits only an average that includes the Canadian ones). The report puts the damage at 0 m down to houses
  built with basements (footnote 5, p. 9; p. 16). CLIMADA places these values at 0.05 m and physrisk at 0.01 m. AFC
  left these values out when building version 2 and did not say so until now. In shallow water the engine therefore
  counts less damage for North American assets than JRC would. At 0.1 m, after the x 0.6, it gives 5.3% of value for
  homes, 2.9% for commerce and 3.9% for industry, against 15.0%, 3.7% and 5.1% with JRC's first values at 0 m and a
  straight line to 0.5 m. AFC keeps 0 at 0 m for North America too, by choice (c093, December 2026). JRC's report
  gives the first value as the exception for the USA, where houses are often built with basements (footnote 5, p. 9;
  p. 16), though even JRC's Canadian house without a basement starts above 0 (report Figure 3-8). A screen of one
  point cannot know whether a building has a basement or how high its floor sits. Where the 90 m river map is used,
  depths between the mapped return periods are interpolated and can be a few centimetres, and JRC does not say how far
  above 0 m its first value applies, so that choice alone would set much of a shallow-flood result. No observation can
  yet tell whether 0 at 0 m or JRC's first value is closer to real losses. US insurance claims for one-storey homes
  without basements give mean structural damage
  of 16% to 24% of building value at 1 ft above the first floor, in the four Corps districts the paper reports; the
  national median is 11% (Wing et al. 2020). At 0.3 m above the ground the engine gives 15.9% for structure and
  contents of a North American home with 0 at 0 m, and 20.7% with JRC's value kept from 0.01 m. The two depths are not
  the same: where the floor is raised, 0.3 m above the ground is less than 0.3 m above the floor. For a North American
  home in shallow water the engine's damage is at the low end of what JRC's database allows (the 0.1 m figures above).
  The report's Table 3-3 also prints 0.04 at 0 m for Oceania homes; the database has 0 there, and the engine follows
  it. Damage and downtime count any depth above 0, but days affected count only depths above 0.1 m, so a stored depth
  of 0.1 m adds damage and downtime and no day affected.
- **Data centre recapture** (changed 14 December 2026). Hazus nets lost income and output by a recapture factor, the share
  of the loss it assumes is made up later (Flood Technical Manual 2.1, equation 14-7 and Table 14.16, an earthquake table
  the flood manual reuses). The engine applies it to flood, cyclone wind and wildfire downtime. Version 2.0 gave data
  centres the IND5 figure of 98%, so only 2% of a downtime day counted. A data centre's lost hours of service are not made
  up later, so data centres now take none. This is AFC's judgement, decided on 5 December 2026: no published recapture
  figure for data centres was found. An operator that fails over to another site keeps some revenue through an outage, so
  for such a portfolio the figure is an upper bound. The days are restoration days here too, so it is also an upper bound
  for a data centre that runs in part before full restoration. Every other class keeps its Hazus figure.
- **Heat: from hot days to working days lost** (code as in version 2.0; written down 23 December 2026). The engine
  reads no daily weather. It turns counts of hot days into working days lost in four steps.
  1. *Hot days to a WBGT.* There are two chains. Dry heat: the days above 30, 35 and 40 C are split into three
     groups (30 to 35 C, 35 to 40 C, above 40 C), and each day is taken at 32.5, 37.5 or 42.5 C and an afternoon
     relative humidity of 30%. Its wet bulb globe temperature (WBGT) comes from a simplified linear formula, WBGT =
     0.567 T + 0.393 e + 3.94 (L. A. Parsons et al. 2021, equation 3), with T in C and e the actual vapour pressure
     in hPa, e = RH / 100 x 6.105 x exp(17.27 T / (237.7 + T)). That gives 28.1, 32.8 and 37.9 C for the three
     groups. The formula takes only temperature and humidity, and papers disagree on what it stands for. Vanos et al.
     (2020) and Kong and Huber (2024) say it assumes moderately strong sun and light wind; L. A. Parsons et al. treat
     it as a value for shade. Papers also disagree on its error against a fuller outdoor model. Brimicombe et al.
     (2023) find it too low in three heatwaves, with a mean absolute error of 2.9 to 3.1 C where WBGT is above 23 C.
     Kong and Huber find it mostly too high, and less so at the high end of WBGT. Vanos et al. say it may read too low
     in dry, sunny, hot conditions when work is hard, and too high in windy, cloudy ones. These are findings about the
     formula, not about the engine's result, which also depends on the fixed 30% humidity. Humid heat: days with a
     heat index of 35 to 39 C are taken at WBGT 29.5 C, and days with a heat index of 39 C or more at 31.5 C. The
     three temperatures, the 30% humidity and the two humid-heat WBGT values are AFC's assumptions.
  2. *WBGT to work lost.* Foster et al. (2021, Table 3) fit one curve of physical work capacity (PWC, % of the
     output in a cool 15 C reference) against WBGT: PWC = 100 / (1 + (33.63 / WBGT)^-6.33). It comes from
     climatic chamber trials with low air movement and no sun, in which young men walked at a fixed heart rate of 130
     beats a minute, a load the authors call moderate to heavy work. The curve pools trials in light and in full
     clothing. The paper has no curve for light or heavy work. The engine's share of work lost is
     1 - 1 / (1 + (WBGT / P50)^6.33), where P50 is the WBGT at which half the work is lost; it equals 1 - PWC / 100
     when P50 is 33.63 C. For moderate work the engine uses P50 = 33.6 C, the paper's value to one decimal. For light
     work it uses 35.6 C (2.0 C higher, so less loss) and for heavy outdoor work 30.6 C (3.0 C lower, so more loss).

     These two shifts are AFC's assumption, not Foster et al.'s. AFC took their size from the spacing of the ISO 7243
     reference limits for three of its five classes of work rate (30, 28 and 25 C for acclimatised workers without
     noticeable air movement, 1989 edition, since replaced by the 2017 edition; as printed by K. Parsons 2013,
     Table 1). Those are safety limits, not measurements of output, and AFC has not read either edition of the
     standard. Published curves of another shape (cumulative normal, used by the Lancet Countdown 2026) put the 50%
     point at 35.5 C for light, 33.5 C for moderate and 32.5 C for heavy work (standard deviation 4.2 C): 2.0 C above
     and 1.0 C below moderate. So the light shift agrees with them, and the heavy shift is 2.0 C larger than theirs.
     On the engine's curve, that gives more loss for heavy work than a 1.0 C shift would. This compares the shifts, not
     the whole curves, which differ in shape: against the published heavy curve the engine's loses more at WBGT 32.8 C
     (61% against 53%) and less at 37.9 C (80% against 90%). At WBGT 32.8 C the engine's share lost is 37% for light
     work, 46% for moderate and 61% for heavy.

     The choice of curve matters. With the HOTHAPS curves, another published family (as printed in Romanovska et al.
     2026, p. 13, a preprint), in place of the engine's at AFC's 12 sample assets, at least half of the heat loss figures
     in the result (working days and share of hours, today and in every future view) were about 75% lower or more
     (December 2026). In dry heat, where most hot days are above 40 C, or above 35 C for heavy work, the HOTHAPS loss can
     be the higher. This compares two sets of curves with each other, not with measured output. No benchmark case scores
     lost work, so AFC does not know which is nearer the truth.

     The share lost is capped at 90%, a limit AFC took from earlier studies (L. A. Parsons et al. 2021 describe it);
     no WBGT the two chains produce reaches it.
  3. *Hours and air conditioning.* Each hot day loses that share for half its working hours (the hours near the
     afternoon peak, AFC's assumption), times the share of working time outside air-conditioned space. The dry and
     humid totals describe the same hot days, so the larger is used, not their sum. These are hours that people lose.
     Equipment that stops or runs below its rating in heat, and power output lost to warm cooling water or low water,
     are not counted (section 7).
  4. *Days to money.* As in section 8: days lost / 250 working days x 40% (a typical labour share of revenue).

  Section 8 says this in short: AFC uses Foster et al.'s curve for moderate work and shifts it for light and heavy
  work.
- **Wildfire loss given fire** (credit corrected in December 2026; the figure is unchanged since version 2.0).
  Expected damage is the chance of burning a year x 11% of the asset's value. The 11% is AFC's screening assumption,
  one figure for every building type and country. Up to this correction the method credited it to the response
  function of the USDA Forest Service's Wildfire Risk to Communities. None of the function's values is 11%. It
  rates the relative loss to a house, if one stood at a point and a fire burnt there, in six flame-length classes:
  25, 40, 55, 70, 85 and 100 (complete loss) in tree cover, 20 to 95 in shrub and 10 to 85 in grass (Scott et al.
  2024, metadata, process step 5). AFC's notes for version 2.0 reach 11% in two ways, and do not settle which one the
  code took. One is the function's 55 times 0.2 for built-up land, where the 0.2 is AFC's own and has no source. The
  other is a US count: of the buildings inside the perimeters of larger fires in 2000 to 2013, 11% were destroyed
  (Kramer et al. 2018). That count is of buildings destroyed, not of value lost, and says nothing about other
  countries or later years, so it is given here as history and for comparison, not as proof. The engine has no flame
  lengths and uses no Forest Service data. A building that flames reach can lose far more than 11%.
- **Cyclone damage: storms more frequent than 1 in 10 years** (added December 2026; no figure changed). STORM's maps of
  the wind at a fixed return period start at 10 years (Bloemendaal et al. 2020b, Table 4, p. 9). The engine reads seven
  of them, at 10, 20, 50, 100, 200, 500 and 1000 years, and turns each wind into damage. The yearly figure is the area
  under the damage against its yearly chance, with straight lines between the points (the trapezoid rule). Everything
  rarer than 1 in 1000 years counts with the 1000-year damage. At the frequent end the engine adds a point of its own:
  no damage at a 1-in-2-year chance. So storms between 2 and 10 years count for a fifth of the 10-year damage
  ((1/2 - 1/10) / 2 = 0.2), and more frequent ones for nothing. Where the 10-year wind is at or below the damage
  threshold (22.6 m/s as a 10-minute wind), this stretch adds nothing. The downtime days are summed in the same way.
  - *Where the 2 years comes from.* It is AFC's assumption. AFC looked for a published source for cyclone wind and found
    none.
  - *Published practice, as far as AFC has read it, is different.* The study behind the damage curve works from storms,
    not from return periods. It simulates the damage of every storm track in its record of 1980 to 2017 and gives the
    yearly average (Eberenz et al. 2021, pp. 395 and 400), so it needs no such point. The study closest to the engine
    takes STORM's maps and Eberenz et al.'s curves for 48 small island states and territories. It sums by the trapezoid
    rule from 10 to 1000 years only, so it counts nothing more frequent than 10 years (Bloemendaal and Koks 2022, pp. 128
    and 129, equation 6.1). A study of power grids in Southeast and East Asia goes the other way: it extends STORM's
    winds to 1, 2 and 5 years, partly because winds below the 10-year level can also do substantial damage to the grid
    (Ye et al. 2024, p. 496). Neither describes a point of no damage at 2 years. For river floods, Ward et al. (2013,
    pp. 3 and 4) do set the impact to zero at 2 years, on the assumption that such a flood stays in the channel. That
    reason does not carry over to wind.
  - *How much rests on it.* In AFC's own check in December 2026, the yearly cyclone damage of an office in today's
    climate was 1% of its value or more at 17 of 43 island towns, each given with its own country code. At those 17 this
    stretch was between 12% (Port-au-Prince) and 49% (Saipan) of the figure. The 17 are San Juan, Port-au-Prince, Santo
    Domingo, Hagatna, Saipan, Charlotte Amalie, Road Town, The Valley, Philipsburg, Marigot, Gustavia, Basseterre, St
    John's, Brades, Roseau, Castries and Kingstown. They are not 17 separate tests: the last twelve lie close together in
    the Virgin Islands and the Lesser Antilles. The count is a close one: Kingstown reads 1.011%, and Cockburn Town
    (0.9996%) and Bridgetown (0.989%) fall just short.
  - *What is not known.* Whether the assumption makes the figure too high or too low.

### What the damage figures assume about the building

The engine is told at most four things about a building: where it is, its type, its value and its revenue. The rest is
assumed, for every asset alike or by type. AFC has not tested any of these assumptions against observed losses. The
comparison with US insurance claims above settles none of them. Every curve and constant used for damage, downtime and
working days lost, with its source, licence and AFC's changes, is in [damage-curves.json](damage-curves.json); a test
keeps its values equal to the code.

- **Depth is measured from the ground, with no floor height.** The flood curve is read at the mapped depth, as if the floor
  were level with the ground. The curves were probably meant for depth inside the building. The JRC report's glossary says
  that depth-damage curves for housing and other structures typically take the depth of the water inside (p. 97). That is a
  general definition: the report does not say how depth was measured for each national curve it averages. The Hazus damage
  curves, on which JRC's North America curves mostly rest, measure from the top of the first finished floor (Flood Technical
  Manual 2.1, p. 5-2). If depth inside is right, the engine's damage is too high where the floor is raised. The engine is
  not told the floor height, so it makes no correction.
- **Flood downtime has the same gap.** (1) Hazus Table 14.12 does not print what its depths are measured from, but the manual
  points to the first finished floor (pp. 5-2 and 14-25). (2) The engine reads the table at depth above the ground. (3) Below
  0.6 m the engine scales the time down, an AFC assumption. Averaged over depths of 0 to 0.9 m, each depth counted equally,
  that gives 67% of the first band's time, and a floor 1 ft (0.3 m) up with no scaling gives 66%. So on average the scaling
  already allows for a floor of about 1 ft. It does not move the steps at 1.2, 2.4 and 3.7 m. This does not hold for
  hospitals: Hazus assumes that they have a basement, and gives months of repair for water below the floor (p. 14-30).
- **40% of the value is never damaged by a flood.** JRC's curves run from 0 to 1 and the engine multiplies them by 0.6. This
  is an assumption taken from the report's advice, not a measured share. The report says that there seems to be a
  substantial part of the cost of buildings of water-resistant material, such as concrete and brick, that is never damaged
  (p. 55), and advises "a non-damageable portion of around 40% as a basis for urban settings around the globe" (p. 62). It
  also says that there may be no such part where buildings are of less resistant material (p. 62), and that there is none in
  informal areas (p. 71). It says that wooden-frame houses need their walls stripped after a flood (p. 61) but gives no share
  for them. The engine uses 0.6 for every asset, on the whole value the user gives, so stock or machinery in that value is
  reduced as well. The report derives the 40% from construction costs (p. 55), but its own check for New York takes it off
  contents too. For homes, 921 euros per m2 for the building (p. 60), plus half as much for contents, times 0.6 is the 829 it
  uses (p. 65); its commerce and industry values fit the same reading to within 1%, by AFC's arithmetic. With the 40% taken
  out, the report still finds that the curves overestimate damage in New York (p. 66): 99.2 million euros a year (range 69.8
  to 142.7) against 44.4 million from a detailed model built on Hazus, and 12.5 billion for Hurricane Sandy (range 8.8 to
  18.1) against 9.3 billion recorded. Its other check, the 2007 flood in Jakarta, came closer (415 million euros against 433
  million, p. 67), but it does not say whether the 40% was taken out there, and two thirds of the 415 million is on land of
  unknown use, which the report says makes a direct comparison by type of use difficult (pp. 67 and 68). Neither check tests
  the 40% by itself, and both also rest on JRC's own building values, which the engine does not use (the report says its
  construction costs for US homes are about 30% too high, p. 66). OS-Climate physrisk's copies of the curves also level off
  at 0.6; CLIMADA Petals uses them unscaled.
- **The value is used whole, as given.** Damage in money is one share for each hazard, times the value the user gives. The
  engine does not know what the value holds, so it cannot split it. If it holds land, damage is counted on the land. If it
  leaves out equipment, stock or contents, their damage is left out. The percentages for a single asset do not depend on it.
  - *What the flood curves were made for.* The JRC report defines its residential, commerce and industry classes as buildings
    and their contents, and leaves out public areas, gardens (homes) and vehicles (commerce and industry) (p. 96), so
    land is not among the things they count. It says that the damage values behind the curves of these classes all
    include inventory (pp. 11, 18 and 24, and pp. 100 to 102 for Europe). Its industry values are for an industrial area
    as a whole, not for one plant (p. 24), so for a single plant the curve is a looser match. Where the report builds
    values of its own from construction costs, it adds contents at 50%, 100% and 150% of the damage to the building for
    homes, commerce and industry (p. 54). Crops are a class of their own there (p. 56), which the engine does not use: it
    reads farms on the industry curve.
  - *What the wind curves were made for.* They were fitted on national totals of asset value. The paper lists 62 countries
    for the fit (53 are left in the final one). For 32 of the 62 the total is produced capital, which counts machinery,
    equipment and physical structures; the dataset takes out the part added for built-up land by default. For the other 30
    it is an estimate of non-financial wealth: GDP times a ratio from Credit Suisse's Global Wealth Report. The papers do not
    say what that estimate holds, and it may count land. Neither paper mentions goods held as stock (Eberenz et al. 2020,
    section 2.4.1; Eberenz et al. 2021, sections 2.2.2 and 2.3.1).
  - *Wildfire.* The 11% is applied to the whole value given; nothing AFC has read says what kind of value it fits.
  - *So the closest match,* on what to include for flood and wind, is the buildings with their equipment and contents,
    without land. This is AFC's reading of the sources, not a tested result. No observed loss shows how much better it does
    than another kind of value.
  - *New or depreciated value.* For flood, the JRC report says, of the values it builds from construction costs, that most
    analyses need depreciated values, and that full reconstruction cost is better when a single company is studied, or for
    insurers whose policies pay replacement cost (p. 54). For wind, the two papers do not say which their totals are. The
    engine makes no adjustment for either.
  - *Other kinds of value.* This point is general guidance, not taken from the curves' sources. A market value usually
    includes the land. A book value is usually after depreciation under accounting rules, and may or may not include land. An
    insured sum normally leaves out land, but may cover the building alone, or contents and lost income too; the damage
    share is not meant for lost income. Any of them can be used. The damage in money then carries the difference in full: a
    value one third too high gives damage in money one third too high.
  - *Across a portfolio,* use one kind of value. The share of value at High or above, the portfolio's damage as a share of
    value and its present values as a share of value are all weighted by the values given. A mixture gives more weight to
    the assets whose values are measured more generously.
- **One curve for each use and continent.** Homes, commerce or industry, by continent. Storeys, age, material and basements
  are not read. JRC gives North America some damage at 0 m, which its report puts down to basements; the engine leaves it
  out (see "Flood damage curves", above).
  - *One building can be far from the figure.* The JRC report describes each continental curve as an average of the
    published damage curves it found for that use on that continent (pp. 9 and 57). It is an average of curves, not of
    recorded losses. At the same depth, one building can lose far more or far less than its curve gives. A study of
    United States flood insurance claims from 1972 to 2014 shows how far, for one kind of building. For one-storey homes
    with no basement, with water 1 ft (0.3 m) above the first occupied floor, the median claim was 11% of the building's
    value, and the middle half of the claims ran from 4% to 30% (Wing et al. 2020, p. 3 and Figure 1). That is one
    country, insured homes and structural damage only, and the depth is above the floor, not above the ground. It is not
    a range to put round the engine's figure. Businesses differ too. In a postal survey after the July 2018 floods in
    western Japan, the damage cost that businesses reported, as a share of their assets other than land, varied widely at
    a similar depth (Kuroda et al. 2022, p. 497).
  - *Adding up sites does not remove an error they share.* If a curve is too high at some depth, it is too high there
    for every site that uses it. A flood map that reads too deep across an area does the same to every site in that
    area. This is AFC's reasoning, not a tested result.
  - *The choice of curve is a large source of uncertainty in a flood damage figure.* A comparison of seven flood damage
    models on two past floods, one in Germany and one in England, found the results very sensitive to the curve and to
    the asset values (Jongman et al. 2012, p. 3733). One of the seven was JRC's earlier European model, of 2007, with
    curves chosen for Germany and for the United Kingdom (p. 3742); the engine uses one average for Europe. A
    sensitivity analysis of one commercial model, for the Rhine basin and for Queensland, also found the damage curve a
    leading source of uncertainty in the yearly loss (Pianosi et al. 2026, pp. 1735, 1736, 1737 and 1739). It varied the
    damage values of a chosen curve, and did not test other shapes of curve. Its authors include staff of the model's
    developer. For the Rhine it gave the curve a wide range, which the authors say may be too wide, and it leaves the list
    of studies behind the range to a thesis. It shifted one set of flood maps rather than trying another, and it left out
    the uncertainty in flood protection. So AFC does not read either study as showing whether the curve or the flood map
    matters more.
- **Defences hold up to their standard and do nothing beyond it.** The standard is FLOPROS's for the area, not a survey of
  the site. The card's asset detail, the Excel Impacts sheet and the two flood PDFs also show the figure without
  defences. The text report, the short summary, the CSV and the portfolio PDF do not.
- **Wind: one curve for each region, for every type of building.** The curves were fitted to damage reported by country, on
  a 10 km grid of asset value that does not resolve single buildings (Eberenz et al. 2021, sections 2.2.2 to 2.2.4). Roof,
  height and construction are not read. Only the downtime differs by type.
- **Which region a site is in (changed 26 December 2026, c250, and 29 December 2026, c292).** Eberenz et al. (2021) fit
  nine regions and list the countries of each (Table A1, p. 409). The half-damage speeds are Table A2's, column (c), for
  1-minute wind; column (b) is the paper's other fit ("The paper's two fits", below). The engine follows the list in
  eight of the nine. The full result gives each asset's `wind_region` and `v_half`.
  - *As the paper lists them:* NA2 (United States and Canada, 89.2 m/s); NI (North Indian Ocean, with the Middle East,
    Central Asia and the Horn of Africa, Somalia and Djibouti among them, 70.8); SI (South Indian Ocean, 52.4:
    Madagascar, Mozambique, Mauritius, Comoros, South Africa, Tanzania, Malawi, Zimbabwe, Eswatini, DR Congo and Mali);
    WP2 (Philippines, 188.4); WP3 (mainland China, 112.8); WP4 (Hong Kong, Japan, South Korea, Macao and Taiwan, 190.5).
    Somaliland, which the map draws without a country code, counts as Somalia. WP1 holds the paper's six countries
    (Cambodia, Indonesia, Laos, Malaysia, Thailand and Vietnam, 66.4). OC holds the paper's 26 places of Oceania (64.1),
    Australia, New Zealand, Papua New Guinea and Timor-Leste among them. One exception is AFC's choice: Mayotte, which the
    table does not list, takes SI (next point), also where the country given or found is France, by a latitude and
    longitude box. A place the table does not list, such as Brazil, Kenya, North Korea, Singapore, Brunei, Reunion or
    Seychelles, takes the paper's global fit, 110.1 (`ROW`).
  - *Not yet as the paper lists them.* (1) Seventeen places of NA1 (66.3) take the global fit: Argentina, Bolivia, Cabo
    Verde, Chile, Colombia, Ecuador, the Falkland Islands, French Guiana, Guadeloupe, Guyana, Martinique, Paraguay, Peru,
    Saint Helena, Suriname, Uruguay and Venezuela. Where the wind is above the damage threshold, damage there is lower
    than the paper's region would give, by up to 9.0 times. (2) A site in a listed United States territory, wherever it
    is, or in a listed French or Dutch territory outside the Oceania boxes below, takes the parent's curve or the global
    fit where the country given or found is the parent. Damage is then lower by up to 3.9 times in Puerto Rico and the US
    Virgin Islands, 4.6 in Guam, the Northern Marianas and American Samoa, and 9.0 in Guadeloupe, Martinique, French
    Guiana, Aruba and Sint Maarten. (3) A British territory given as United Kingdom takes the global fit, except
    Pitcairn. A Hong Kong or Macao site given or found as China takes mainland China's curve, which can make damage up to
    6.8 times higher. (4) Curacao, Saint-Martin and Saint-Barthelemy are not in the table and take NA1 when given or found
    as themselves.
  - *Sites given by coordinates only* take the country of their 0.25 degree map square. On a small island that can be a
    neighbour's, or none. **In the Pacific** a site with no country, or given or found as France or the United Kingdom,
    takes OC inside four latitude and longitude boxes that are AFC's: 2 to 12 north, 130 to 180 east; 56 south to 12
    north, 141 to 180 east; 56 south to 15 north, 150 to 180 east; and 56 south to 5 north, 180 to 124 west. So a site in
    Tonga, say, has one figure whether its country is given or not. The boxes leave out Guam and the Northern Marianas.
    **Elsewhere** a site with no country takes the global fit, except in Somaliland and in Mayotte's box. AFC found this
    at Hagatna, Saipan, Bridgetown, St George's, Basseterre, George Town, Cockburn Town and Hamilton. At Roseau, Brades
    and Willemstad the square holds a neighbour's country, with the same result. Give the country's two-letter code for
    sites on small islands: a name written in full is not always recognised.
  - *Guam, the Northern Marianas and American Samoa* still have more than one figure, by how the country is given. An
    office at Hagatna reads 0.33% of value a year by coordinates, 0.76% as United States and 3.0% with its own country
    code. At Saipan it reads 0.42%, 0.96% and 3.8%. Most of the higher figure comes from winds expected every 10 to 50
    years. For Guam and the Northern Marianas the one published loss estimate AFC has found is for Guam, and it is too
    weak to judge the figures by, so AFC has left them as they are. At Pago Pago in American Samoa an office reads 0.18%
    given or found as United States and 0.68% by coordinates or with its own country code. AFC set those two figures
    beside the only published estimates it has near the town, one for its district and one for neighbouring Samoa.
    Neither is a firm level for the town, and both are nearer the lower figure, so the figure for a site given as United
    States is left as it is.
  - *Why NA1 waits, and what was compared for OC.* Until this change this section said that these figures were above
    limits AFC had set itself, 1% of value a year in NA1 and 0.2% in OC. AFC has withdrawn those limits. They were round
    numbers set before the comparison below was made. In their place AFC applied two tests to this change: every listed
    place that moves goes to the curve the paper lists for it, and no figure moves away from a published estimate where
    AFC has one for the place, except in the parts of American Samoa whose map square has no country (eastern Tutuila and
    the Manu'a Islands among them), where a site given by coordinates now takes the paper's curve, as one given by its own
    code already did. The estimate AFC has there is for the district of eastern Tutuila; it has none for the Manu'a
    Islands. On 29 December 2026 AFC set its figures at island towns beside published loss estimates. These are
    model results for whole countries or, at two towns, for a county, not recorded losses, and those for the Pacific also
    count storm surge, rain, infrastructure and crops, so the comparison is loose. On NA1's curve the engine read above
    the estimate at all eight towns compared. On OC's curve it read above at three and below at two, and at the two of
    them where a site given by coordinates took the global fit, that figure was far below the estimate. So OC now follows
    the paper and NA1 waits. AFC has not compared either curve with a recorded loss on these islands.
- **Why Mayotte and Reunion differ (AFC's check, one event for each island).** Cyclones Chido (Mayotte, 14 December 2024)
  and Garance (Reunion, 28 February 2025) brought gusts of 226 and 213 km/h to the two airports (Meteo Paris;
  Meteo-France). At a 10-minute wind of 43 m/s the SI curve gives a loss of about 40% of value and the global fit about 2%.
  The reported cost was about 90% of a year's GDP on Mayotte (about EUR 3.5 billion, the overseas minister, as reported
  by RCI, 3 February 2025) and about 4% on Reunion (EUR 905 million for every place the storm hit, Aon as cited by
  Wikipedia), against Insee's provisional GDP for 2024. If buildings and equipment are worth one to four times GDP,
  which is AFC's assumption, the loss was about 20 to 90% of value on Mayotte, where the SI curve is the closer, and 1 to
  4% on Reunion, where the global fit is. The winds are not measured alike: Reunion's is an estimate for the storm,
  Mayotte's a station reading, and estimates for the storm at Mayotte are higher.
- **How firm the regional fits are.** Some rest on few events: SI on 2 countries and 19 events, NI on 6 countries and 31
  (Table A2). The paper assigns the other countries by ocean basin. None of the 33 countries added to NI and SI on 26
  December 2026 gave an event to the fit. Inland, STORM's winds may be too high, as its authors say (Bloemendaal et al.
  2020b, p. 6). That matters in Malawi, Zimbabwe and Eswatini, where some map squares pass the damage threshold in the
  1-in-1000-year wind. Single events are poorly reproduced, so read the damage as an order of magnitude.
- **The paper's two fits, and the one the engine uses** (added December 2026; no figure changed). Eberenz et al. (2021)
  fit the half-damage speed in two ways, for each region and for the global fit, to the reported damage of 473 events of
  1980 to 2017, counted by storm and country (section 2.3, pp. 397 and 398; Table A2, p. 410). Column (c) makes the
  total simulated damage equal the total reported. Column (b) makes the spread between single events as small as it can
  be, with every event counted alike. The engine uses column (c).
  - *Why column (c).* The paper calls it the most appropriate for risk at an aggregated level (section 5.1, p. 405), and
    names the yearly average damage as such a figure (section 5.2, p. 406). It speaks of whole regions, not of one asset.
  - *How far apart they are.* Column (b) is lower in every region, so it gives more damage at every wind above 25.7 m/s.
    At 1-minute winds of 35 and 50 m/s the gap is smallest in the United States and Canada (1.2 times at both) and
    largest in the Philippines (21 and 20 times).
  - *Beside reported damage.* With column (b) the total simulated damage of those events is above the total reported in
    every region, by 1.16 to 16.44 times (last column below). For that reason AFC does not read the pair as a low and a
    high estimate for a site. The paper itself prints its yearly damage under both fits (Table 1, p. 401), and in three
    of the nine regions the reported yearly figure lies between the two: the United States and Canada, the Philippines
    and mainland China (the South Indian Ocean's figures are printed too coarsely to tell).
  - *What the gap says.* The paper compares the half-damage speeds of the two fits, which are 3 to 104 m/s apart
    (p. 400), and not the damage. It takes a wide gap as a sign that a region's fit is less firm, and finds the fits
    least firm in the Philippines, mainland China and the WP4 group (pp. 400 and 405). Oceania's speeds are 14 m/s apart
    and WP4's 55, though the damage at 35 m/s differs more in Oceania.
  - *Single storms.* Column (c)'s curves are the flatter ones. The paper warns that with them the damage of single events
    can be far underestimated (section 5.1, p. 405).

  | Region | Half-damage speed, m/s: (c), used | (b) | Damage at a 1-minute wind of 35 m/s, % of value: (c) | (b) | (b) over (c) | Damage at a 1-minute wind of 50 m/s, % of value: (c) | (b) | (b) over (c) | Simulated over reported total with (b) |
  | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
  | NA1, Caribbean, Central America and Mexico | 66.3 | 59.6 | 1.19 | 2.02 | 1.7 | 17.7 | 26.9 | 1.5 | 1.44 |
  | NA2, United States and Canada | 89.2 | 86.0 | 0.31 | 0.37 | 1.2 | 5.3 | 6.1 | 1.2 | 1.16 |
  | NI, North Indian Ocean | 70.8 | 58.7 | 0.87 | 2.19 | 2.5 | 13.5 | 28.5 | 2.1 | 2.03 |
  | OC, Oceania | 64.1 | 49.7 | 1.40 | 5.50 | 3.9 | 20.2 | 50.9 | 2.5 | 2.31 |
  | SI, South Indian Ocean | 52.4 | 46.8 | 4.05 | 7.89 | 1.9 | 43.0 | 60.4 | 1.4 | 1.80 |
  | WP1, South East Asia | 66.4 | 56.7 | 1.18 | 2.63 | 2.2 | 17.5 | 32.5 | 1.9 | 2.05 |
  | WP2, Philippines | 188.4 | 84.7 | 0.019 | 0.39 | 21 | 0.33 | 6.5 | 20 | 16.44 |
  | WP3, mainland China | 112.8 | 80.2 | 0.12 | 0.49 | 4.1 | 2.1 | 8.1 | 3.8 | 3.83 |
  | WP4, Japan, South Korea, Taiwan, Hong Kong and Macao | 190.5 | 135.6 | 0.018 | 0.061 | 3.4 | 0.32 | 1.07 | 3.3 | 3.35 |
  | Global fit | 110.1 | 73.4 | 0.13 | 0.74 | 5.5 | 2.3 | 11.7 | 5.0 | 4.84 |
- **Wildfire and heat.** A fire at the asset costs 11% of value whatever the building (see "Wildfire loss given fire",
  above). Heat uses a work intensity and a share of air-conditioned space set by type (section 8).
- **The type comes from the text the user gives, or from an OED occupancy code** (section 7). An empty or unrecognised type
  is treated as an office.

How much the flood assumptions matter, at the sample assets with flooding in the flood maps the engine uses. Each column
changes one thing and gives the new figure as a multiple of the engine's own. Futures are 2050 under SSP5-8.5. The
Houston and Phoenix rows are on the 1 km river map; both sites are dry on the 90 m map.

| Asset, flood and map | Defences hold to | View | Damage, % of value a year | Floor 0.3 m up | Floor 0.6 m up | Nothing undamageable | No defences |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Houston plant, river, 1 km | 1 in 500 | today | 0.047 | 0.63 | 0.13 | 1.67 | 50 |
| | | 2050 | 0.030 | 0.24 | 0 | 1.67 | 57 |
| Phoenix warehouse, river, 1 km | 1 in 500 | today | 0.071 | 0.86 | 0.68 | 1.67 | 4.99 |
| | | 2050 | 0.100 | 0.96 | 0.91 | 1.67 | 13 |
| Jakarta warehouse, coast, 1 km | 1 in 100 | today | 0.278 | 0.74 | 0.43 | 1.67 | 44 |
| | | 2050 | 0.394 | 0.89 | 0.76 | 1.67 | 47 |
| Mumbai office, river, 90 m | 1 in 100 | today and 2050 | 0.425 | 0.92 | 0.81 | 1.67 | 3.11 |
| Jakarta warehouse, river, 90 m | 1 in 100 | today and 2050 | 0.452 | 0.94 | 0.87 | 1.67 | 24 |

- **What it shows.** Whether defences are there matters most. A raised floor matters most where the water is shallow. The
  largest effects of both are Houston's, where the 1 km map's water is shallowest. At Jakarta and Mumbai a floor 0.3 m up
  takes off 6% to 26%. The two floor heights are Hazus's defaults for a slab (1 ft) and for fill (2 ft), which it credits to
  expert opinion (Table 3.11, p. 3-20), rounded.
- **What it does not show.** It is not an error range: it says what the figure does when one assumption changes, not how
  likely the change is. No observed loss at these sites says which column is nearer the truth. The floor columns are not a
  correction, because the engine does not know these buildings' floor heights and the report does not say how depth was
  measured curve by curve. The five floods are at four sites AFC chose; none is a home, a shop or a hospital. The other eight
  sample assets have no flood damage in these views, so there is nothing to compare. Houston and Phoenix are dry on the 90 m
  river map, so where that map is used their river damage is 0.
- **Measured once,** in December 2026, in the build of this text; the tests do not repeat it. The two Jakarta coast rows,
  and the figures in this list that rest on them, were measured again on 30 December 2026, after the change to how a
  coastal depth is read (section 4). Two effects were sized
  elsewhere, with no observed loss to judge them either. (1) In a study of flood insurance claims for Florida homes, each
  extra storey goes with about 9 to 10 points of the building's value less damage, with depth measured from the building's
  floor (Avanzi et al. 2026, Table C.1; a preprint, not peer reviewed, which calls these coefficients illustrative). If the
  buildings at the Houston and Phoenix rivers and the Jakarta coast were homes, and the engine's curve stood for one
  storey, taking 9 points off would cut the figures they would then have today, with defences, by 23% to 31%. It is not a
  cut to the figures in the table, which are not for homes. (2) Keeping JRC's North America damage at 0 m
  would not change Houston's or Phoenix's figure today, with defences.

## 6. Checks

Pipeline check, tile value against the source file at the same cell (3 December 2026):

| Point | Source value | Tile value |
| --- | --- | --- |
| Phoenix, days above 35 C, 1995-2014 (CCKP NetCDF) | 141.55 | 141.5 |
| London Canary Wharf, mean temperature (CCKP) | 10.57 C | 10.6 C |
| Jakarta Tanjung Priok, coastal 1-in-100 depth (Aqueduct GeoTIFF) | 1.29 m | 1.3 m |
| Houston Ship Channel, river 1-in-100 depth (Aqueduct GeoTIFF) | 0.42 m | 0.4 m |

Sea level layers against the IPCC's global mean (December 2026): the area-weighted mean over the sea squares in the
shipped tiles more than three squares (0.75 degree) from land is 0.47, 0.59 and 0.80 m in 2100 under SSP1-2.6, SSP2-4.5
and SSP5-8.5. AR6 gives a global mean of 0.44 (likely range 0.32 to 0.62), 0.56 (0.44 to 0.76) and 0.77 (0.63 to 1.01) m
(Fox-Kemper et al. 2021, Table 9.9, as printed in Kopp et al. 2023, Table A2). The tiles leave out much of the open
ocean, so the two are not the same quantity, and a global mean says nothing about one coast. This was measured once, in
the build of this change; the tests do not repeat it.

Drought index against the IPCC's drying regions (25 December 2026): averaged over the IPCC's reference regions, the
SPEI-12 index falls by 0.1 or more, the first cut of the drought score, from 1995-2014 to 2040-2059 under SSP2-4.5 in all
16 regions that AR6 pools as drying at 2 C of warming (Seneviratne et al. 2021, Figure 11.18), but it also does so in 14
of the other 28 land regions (the Caribbean, which AR6 puts in the same class but leaves out of the figure, and 13 where
AR6 gives no increase at medium confidence or higher, which does not mean it expects none), and in 34 of all 44 by
2080-2099 under SSP5-8.5, so an index that dries widely would pass much of this check. It checks the direction by
region, not the size, not any one site, and it does not validate the drought score; nor are the two sides alike, because
AR6 rests mainly on soil moisture against 1850-1900 and the engine on SPEI over 12 months against 1995-2014, and AFC has
not confirmed how the engine's source works out evaporation. This was counted once, on main `4d1a066` (AFC's lab L036;
the tests do not repeat it), from the shipped climate tiles: `spei_245_2050` or `spei_585_2100` less `spei_hist` in each
0.25 degree square that has a country, weighted by the cosine of latitude, in the 44 land regions outside Antarctica
(less the Russian Arctic's small piece east of 180 degrees), whose published corners (Iturbide et al. 2020, version 4)
were joined by straight lines; a few regions lie close to the cut, so another outline could change the counts of 14 and
34 slightly.

Against known history:

| Asset | Screener | Check | Verdict |
| --- | --- | --- | --- |
| Miami (Brickell) | Hurricane-force winds within 100 km 0.11 a year (5 storms 1980-2024): High | IBTrACS: Floyd 1987, Andrew 1992, Irene 1999, Katrina 2005, Wilma 2005 | Consistent |
| Houston (Ship Channel) | 0.15 a year (7 storms): High | Alicia 1983 to Beryl 2024; Harvey 2017 correctly out (its hurricane-force winds stayed near Rockport) | Consistent |
| Manila (Makati) | Hurricane-force 0.35 a year, major 0.11: Very high | 15 typhoons at 64 kt or more within 100 km 1980-2024, including Xangsane 2006, Rammasun 2014 and Goni 2020 | Consistent |
| Phoenix | 141 days above 35 C today, 169 by 2050 (SSP5-8.5): Very high heat | Phoenix averages over 100 days a year at 100 F (37.8 C) or more | Consistent |
| Jakarta (Tanjung Priok) | Coastal 0.9 m today, 1.6 m by 2050 (SSP5-8.5), each a mean of the wet squares round the site (section 4); damage 0.278% a year today and 0.394% in 2050 once protection applies (12% and 19% without) | Tidal flooding and subsidence of several cm a year are well documented. The damage rests on one 100-year standard in FLOPROS | Depth: wet, which fits the record of tidal flooding; this check holds no observed depth, so 0.9 m is not tested. Damage: not checked |
| Santa Rosa (Fountaingrove) | 1% of the land burns a year: Medium | Tubbs fire 2017 and Glass fire 2020 burnt Fountaingrove | Consistent, arguably low |

The test suite (`test/unit.mjs`) pins a few scores of the 12-asset sample portfolio on five continents (Europe, North
America, Asia, Africa and Oceania) exactly, holds a few more to lower bounds, and checks rules that every asset must meet (for example, the overall score is the highest score of
the hazards that count). It does not pin every score. The benchmark scorecard compares every change with main, so a change
that moves a benchmark result shows up in review.

The 90 m river tiles are checked before they are used, by running the builder on the source files of the 12 sample
assets and comparing, at each asset, what the Worker reads from the built tiles with what the source GeoTIFFs' own tags
give: the seven depths and both mask values at the asset's cell, the largest 100-year depth in its 23 x 23 window and the
number of flagged and wet cells in it, including a window that crosses two source tiles. The check fails unless the 12
windows together hold a wet cell and a flag-2 cell, and the regenerated manifest must equal the committed one byte for
byte. It was run on 13 December 2026, on the complete source folder (2,443 files), with the builder's `--sample` at the 12
assets. The builder made 16 tiles (992,333 bytes) and its manifest equalled the committed one byte for byte. At the five
points (Houston, Rotterdam, Dhaka, Jakarta, Phoenix), found from each GeoTIFF's own tags by code apart from the builder, the
seven depths and both masks matched what the Worker reads. So did all 12 windows (529 cells each, London's across two source
tiles) and every flag byte of the 16 tiles (921,600 cells), flags being set only where a mask holds 1. Of 6,451,200 depth
bytes, 4,295 (0.07%) differ by one decimetre from an encoding made in double precision. Each lies exactly halfway between
two decimetres (a source depth of 0.35 m, for example), and the source stores depths in single precision. The builder
rounds in single precision, half to even, as `build_flood_rp.py` does, and in that encoding no byte differs. The unit
tests do not read the real tiles: they use synthetic tiles in an in-memory stand-in for the binding.

The four layers of the tropical cyclone score (`tc34`, `tc64`, `tc96` and `tcmax` of the climate tiles) were rebuilt on
23 December 2026 from one named file, the NCEI IBTrACS v04r01 since-1980 file of 13 December 2026 (SHA-256
`5ac8e5fe...168e`), by `scripts/grids/rebuild_clim_tc.py`. The script runs `build_clim.ibtracs()`
unchanged and rewrites only those four layers. The earlier tiles came from a file of about 3 December 2026 that NCEI has
since replaced, and whose hash was not recorded. The rebuild reproduced, value for value, the 142 differences (73, 14, 14
and 41 values at 112 cells) that a check on 18 December 2026 had found between the earlier tiles and the 13 December file,
and left the other 202 layers equal. Expected damage, downtime and value at risk are unchanged, because they come from
STORM winds, not from these layers.

## 7. Known weak spots

- **Built-up coastal cities can be under-rated.** The 1 km coastal maps can read dry on low built-up coasts, so a Very low
  coastal score means only that the map shows no 1-in-100-year flood at the point or within about 1 km. In December 2026 AFC read
  the map at ten United States points: Annapolis, Charleston, Fort Myers, Galveston, Houston, Miami, New Orleans, Norfolk, Santa
  Rosa and Wilmington. It is dry at all ten, at every return period from 2 to 1,000 years. FEMA's flood map puts four of them in
  Zone AE (FEMA 2022), an area with at least a 1% chance of flooding a year: the Miami point (25.7617, -80.1918), Galveston City
  Hall, City Dock in Annapolis and the Chrysler Museum in Norfolk. The zeros there disagree with it. New Orleans is very probably
  too low as well: its ground is about 1 m above datum, and FEMA's lower risk zone there credits the levees, which this map
  leaves out. Charleston and Fort Myers agree with FEMA at 1 in 100 years only. Houston is open. The zero looks right at Santa
  Rosa, which is inland, and at Wilmington City Hall, whose ground is about 3.4 m above the 1% flood level nearby. The points were
  chosen as test sites and are not a sample, so four in ten is not an error rate. FEMA's zones were read between 18 and 23 December
  2026 from a copy of its map dated October 2022, not from FEMA's own server.
  The cause is the depth map, not the protection standard: a wet 1-in-1,000-year depth would give some damage whatever the
  standard. The nearest square that is wet at 1 in 100 years is 5.6 km from the Miami point, 5.0 km from Galveston City Hall,
  13.0 km from City Dock and 11.0 km from the Chrysler Museum. What keeps the map dry is not known. Three things could: terrain that
  reads too high on built-up land (MERIT, the terrain in the published method, reads 2.56 m too high there on average; Pronk et al.
  2024, Table 6), modelled sea levels that hold too few tropical cyclones (Dullaart et al. 2021), or the 1 km square with the 0.5 m
  of level taken off per km inland (Tiggeloven et al. 2020). The same pattern is seen elsewhere: of the eight sample assets outside
  the United States only Jakarta is wet at its own square, and Exchange Square in Hong Kong and Marina Bay in Singapore are on dry
  squares. Two reviewed checks outside the United States, in Norway and Italy, show no flood where official levels put water
  (24 December 2026). A wet square can also be too shallow, as at several of the eight English sites in "Coastal checks", at the
  end of this section. That section also lists 25 United States points from AFC's coastal flood benchmark (26 December 2026). The map can err
  the other way too: at one reviewed check in Norway it reads wet where the official level is below the ground (25 December 2026).
  The sea level rise score reads the same map, so it can be Very low for the same reason.
  A finer grid alone is not the cure. The Deltares Global Flood Maps, named here before as a candidate fix, were read on 23
  December 2026 at 1 km and 90 m, each on two terrain models. At 1 in 100 years all four versions are dry at Miami, Galveston
  City Hall, Annapolis and Norfolk. At 1 in 250 years both 1 km versions are wet at Galveston (0.75 m and 2.08 m), and squares next
  to it are wet at 1 in 100. One candidate is still to be tested: corrected coastal terrain (DeltaDTM, Pronk et al. 2024) with new
  storm tide levels (COAST-RP, Dullaart et al. 2021). Two others named here before are out. A Low Elevation Coastal Zone, land under
  10 m, would flag Wilmington City Hall, which stands at 6.1 m. The AR6 sea level medians are already in the engine, and they hold
  no storm level and no terrain.
- **The coastal depth at a wet square is a mean of its neighbourhood, and it can be wrong either way** (code from 29
  December 2026; section 4). Averaging can reduce the part of a terrain error that differs from square to square, not the
  part that neighbours share (MERIT reads 2.56 m too high on built-up land on average; Pronk et al. 2024, Table 6). It also
  averages away real differences in the ground: on a real bank, bluff or raised quay the mean is wrong. Only wet squares
  are averaged, so next to low ground it leans deep. The depth can also jump where the rule first acts. A site whose own
  square is dry reads 0, and once that square is wet, even by 0.1 m, the site reads the mean of it and the wet squares
  round it. So a small change in one square, between two years or between two sites next to each other, can bring a large
  step in depth. AFC chose the rule from six fixed rules on the public coastal cases of its benchmark, the same cases that
  score it, which flatters it. Two more of 54 cases pass (29 against 27): three newly
  pass, and one, in England, newly fails at 0.5 m against at least 0.6 m. At the Norway check where the map reads wet
  against the official level, it now reads deeper (0.7 m against 0.5 m). Every "expect no water" check that passes is on
  a dry square, which the rule does not touch, so those checks cannot show that it reads too deep. A check on a lower
  bound passes at any depth above it, so a gain shows that a site is no longer too dry, not that the depth is right. At
  the sample sites only Jakarta changes: today's 1-in-100-year depth goes from 1.3 to 0.9 m. The tables in "Coastal
  checks", at the end of this section, were read before this change.
- **Today's hot days can read low.** The count of days above 35 C is the median of CMIP6 models for 1995-2014 on 0.25 degree
  squares (World Bank CCKP). It is not a station record, and it can be lower than a station in the square. A square of
  that size cannot show how much warmer a built-up centre is than the rest of it, so at a dense city site the count can be
  lower than the site's own; AFC has not measured by how much. Urbanisation affects the annual mean minimum temperature
  more than the maximum, and this count rests on the daily maximum (Doblas-Reyes et al. 2021, Box 10.3, p. 1455).
  Rasmussen (2026,
  Table 4) compares ERA5, a reanalysis of similar resolution, with the station at Mumbai airport: ERA5 gives no days above
  35 C, and the station does record them. The engine's square there is the one the Mumbai sample asset reads, and it also
  holds 0. That square is mostly sea: it runs from 72.625 to 72.875 E, and the city's west shore is near 72.82 E. So Mumbai
  shows that a grid count can miss days that a station records, not that the same happens on a square of land. The paper
  does not give the years beside the table; it computes its indicators over a 20-year training period, 2005-2024 at 90% of its
  stations, and the engine's count is for 1995-2014. The paper finds ERA5's largest errors on coasts and in the tropics for
  several heat indicators, among them days above 90 F (32.2 C) (Section 4.5). This count is not read from ERA5. The World Bank
  says that the engine's layer is bias-corrected. Search extracts of its metadata page, which AFC could not open, name ERA5
  as the reference; AFC has not confirmed this. ERA5 is also reported to read daily maxima too low overall against stations,
  though too high in parts of the United States (Lopes et al. 2024, which leaves coasts out). A small cool error takes many
  days off a count above a fixed line; that last step is AFC's reasoning.
  AFC has compared the count with NOAA's 1991-2020 normals at ten United States stations. NOAA does not publish days above
  35 C (95 F) there, but gives the days at or above 100 F and 90 F, which must lie either side:

  | Station | Engine, days above 35 C, 1995-2014 | Station, days at or above 100 F (37.8 C) | Station, days at or above 90 F (32.2 C) |
  | --- | --- | --- | --- |
  | Austin Camp Mabry | 45.7 | 28.7 | 122.8 |
  | Dallas Fort Worth | 41.7 | 20.3 | 106.2 |
  | Fresno | 57.8 | 38.4 | 113.3 |
  | Houston Hobby | 10.2 | 2.9 | 100.5 |
  | Houston Intercontinental | 15.9 | 7.0 | 111.3 |
  | Las Vegas | 83.6 | 78.2 | 137.1 |
  | Phoenix Sky Harbor | 141.5 | 111.3 | 173.4 |
  | Sacramento Executive | 30.4 | 14.0 | 75.6 |
  | Shreveport | 28.6 | 10.7 | 98.5 |
  | Tucson | 85.1 | 67.9 | 157.8 |

  All ten lie inside, but the allowance is wide and these are hot places chosen as test sites, so this does not show that the
  count is right elsewhere. AFC's checks at other stations are not published yet. Why the count reads low where it does is
  not known. The heat score can still be right, because it also counts days with a heat index of 39 C or more. Counts for
  later years can read low too: SSP views read the same layer, and RCP views add a change to today's count. That is AFC's
  reasoning, not a measurement. In western Europe there is a second, separate reason, and it concerns the trend: from 1950 to
  2022 the hottest day of summer, averaged over land from 45 to 55 N and 5 W to 15 E, warmed faster for each degree of global
  warming than in all but 4 of 273 CMIP6 model runs (Vautard et al. 2023, pp. 1, 2 and 4), so the rise from today's count to
  later years in SSP views, which rest on CMIP6 models, may read low there as well. The paper measures temperatures, not days
  above 35 C, finds no significant gap for the summer's average daily maximum (p. 4), and leaves open whether the gap for the
  hottest day will last (p. 6); the step to the count is AFC's reasoning, and AFC has not tested its own heat layer against
  this.
- **Landscape fire near cities (23 December 2026).** The wildfire score is not lowered for population density; only the
  damage is. Lagos scores High from burning in a box about 55 km across, and the engine cannot say where in it the burning
  was. A hold of the band at Medium in squares of 1,500 people per km2 or more was tested over the whole grid and not
  used, because homes and other buildings burnt in two of the dense squares it would have lowered, Sylmar in 2008 and
  Tierrasanta in 2003 (LAist, 17 November 2008; City of San Diego Fire-Rescue). At such an edge the damage may also be
  too low, because the density damping cannot tell an edge from a core. Land cover near the site is needed (for example
  GHSL or ESA WorldCover). GFED5's small-fire estimates also count some farmland burning (Zurich).
- **Wildfire damage summed over the United States (December 2026).** AFC compared its wildfire formula, summed over
  regions, with the structures recorded as destroyed in incident reports from 1999 to 2020 (McConnell et al. 2026,
  Fig. 3). The recorded totals are AFC's sums of the paper's counts by region, divided by 22 years. The formula was
  the burnt share round each 0.25 degree square (GFED5, 2001 to 2020, the mean of four cells) x 11% x the homes in
  the square, damped for population density as in section 4. Homes are people divided by 2.5, AFC's assumption. In
  the Midwest, Northeast and Southeast together the formula gives about 31 times the record
  (the value of 12,876 homes a year against 417 structures destroyed a year). In the Southwest and Northwest it gives about
  1.6 times (6,058 against 3,795). In the Southern Great Plains (Kansas, Oklahoma and Texas) it gives about 13 times
  (6,307 against 493), and in the Northern Great Plains about 1.6 times (200 against 126). With 2 or 3 people a home
  the east is 39 or 26 times, the Southern Great Plains 16 or 11, and the west 2.0 or 1.3. The reports miss some small
  fires, leave out structures that were damaged but not destroyed, and count structures of every kind, not only homes.
  Planned burning, which the satellite record counts and the incident reports leave out unless it escapes, is a likely
  reason for the eastern figure; AFC has not shown that it is the reason, and has not looked for the reason in the
  Great Plains. Planned fires can be left out by using the United States record of unplanned fires alone (FPA FOD, third
  edition, fires of 2001 to 2013; Short 2015). By AFC's count, the formula then gives about 7.6 times the recorded losses
  in the Midwest, Northeast and Southeast (3,177 homes a year against 417; 9.5 or 6.4 times with 2 or 3 people a home),
  so about three quarters of the excess there goes. The burnt area that drops out also holds farm-edge fires, unplanned
  fires missing from that record, and errors in the satellite layer. The years differ too (the recorded losses are of
  1999 to 2020), so this is a rough figure. These are sums over regions. They say nothing about the figure at any one
  site, and they are not a factor to divide by.

  The score has a related limit. It rests on how much of the land round the site burns in a year, not on how often
  buildings burn. Fire round a site is still a hazard to a building there, but the engine does not know how often it
  reaches one. Major wildfire disasters are concentrated where intense fire meets people, not where most land burns
  (Cunningham et al. 2025; AFC has read the preprint only).
- **River flood at 90 m: what the maps are** (from the release that binds the tiles). The JRC/CEMS maps are a model on a 90 m elevation model, not a survey, and
  JRC itself warns that very high depths can come from the hydraulic model at this resolution, from sinks in the elevation
  model or from the edges between tiles. At 90 m a geocoding error of 100 m matters where at 1 km it did not. The maps leave
  out defences (FLOPROS still applies), surface water and groundwater.
- **River flood at 90 m: steep rises AFC does not rely on** (from the release that binds the tiles; added 24 December
  2026, c219). Where the 90 m depth rises 6.0 m or more from the 10-year to the 100-year flood, the engine keeps the 1 km
  map (section 4, rule 4). The rule and the 6.0 m are AFC's own choice; neither is published anywhere. They rest on three
  things. One cell in Kinshasa (-4.32, 15.31) reads 0.7 m at 10 years and 8.8 m at 100, with neither of JRC's flags. JRC
  warns: "Very high water depths may result from limitations in the hydraulic modelling approach ..." (README v2.1.2,
  Note). And JRC's spurious-depth mask covers only channels under 3,000 km2, so great rivers are not screened. The rule
  does not show that a depth is wrong. A rise that large may be real in some valleys, and there the 1 km map may read too
  low, or dry. At eleven river gauges on rivers over 500 km2 the level rises 0.43 to 2.59 m between the two floods (Flynn
  2008, Tables 1 and 5), but all are in New Hampshire and none is described as a confined reach. Those levels come from
  FEMA's modelled flood profiles, and at least one of the gauges is below a flood-control dam, which narrows the rise.
  AFC has not tested the rule against gauges in confined reaches. In a sample, taking one cell in 36 from each of 72 of
  JRC's 271 source files, 48,748 of 9,091,147 flooded land cells with no flag (0.54%) rise 6 m or more. That was counted
  on unrounded source depths before rule 1, so the share the engine catches can differ slightly. The rule looks at the
  10-year and 100-year depths only: a cell that is very deep at both, or that jumps only at 200 or 500 years, is not
  caught. A depth above the 100-year flood in such a cell still reaches the results: it enters the damage (rule 2), and it
  can set a future view's score, which may be read at a rarer return period (rule 3). A note reports a caught depth in the
  card's detail, the CSV and Excel files, the hazard PDF and the ZIP's map index; where the asset keeps the 1 km map, its
  reason also shows on the card's river layer and with the river maps of the hazard PDF and the ZIP. The text report, the
  short summary and the portfolio PDF carry one line for the whole list, which names up to five assets of each kind (c220).
  For an asset on water the note also appears where a caught neighbour is left out and the asset's own depths are lower
  for it.
- **Global river flood maps differ widely from one another (24 December 2026).** For today's depth AFC reads one river map at
  an asset: JRC's 90 m map (from the release that binds the tiles), or Aqueduct's 1 km map where that one is not used. Another
  global map may give a different answer at the same place. Three peer-reviewed studies measure how far such maps agree on
  where floods reach. They compare maps with each other, not with observed floods, and none compares depth. All three use one
  index: the share of the maps that flood a place, averaged over all land that any map floods, with land that only one map
  floods counted as zero. 0 is no agreement and 1 is full agreement.

  For six maps of Africa the index is 0.29 over all return periods (Trigg et al. 2016, p. 5). For seven river maps of China,
  obtained between November 2017 and May 2018, it is 0.29 at 1 in 100 years (Aerts et al. 2020, Table 5). Worldwide, between
  two flood hazard maps at 1 in 500 years, the median over 2,776 river basins is 0.20 (Lindersson et al. 2021, Sect. 4.1.1);
  those two maps differ in the smallest rivers they model (1,000 and 5,000 km2) and in whether they allow for flood defences,
  and the authors say the reasons for the low figure are not evident. The three values rest on different numbers of maps, so
  they should not be ranked against each other. Depending on the map, the share of land flooded runs from 3% to 8.3% of Africa
  at 1 in 25 years (Trigg et al., p. 6) and from 4.3% to 9.8% of China at 1 in 20 years (Aerts et al., p. 3252).

  Where the maps agree depends on the region. In Africa and in China they agree best beside large rivers (Trigg et al., p. 5;
  Aerts et al., p. 3255). In Africa they disagree most clearly in deltas, dry regions and large wetlands (Trigg et al., p. 6).
  In China they agree well beside some deltas, and disagree mainly at the edges of floodplains and on smaller rivers (Aerts et
  al., p. 3255). Worldwide, with a floodplain map as a third map, agreement ranks highest in basins of large river deltas,
  though the authors warn that the groups differ in size, and is poor in dry and very flat ones and lower near the coast
  (Lindersson et al., Sect. 4.1.2). So a delta is not by itself a sign that the maps agree or disagree.

  JRC's map in all three studies is an earlier one than the 90 m map AFC reads from the release that binds the tiles. It had a
  grid of about 1 km, and in the last two studies it covered only rivers draining more than 5,000 km2 (Trigg et al., p. 3;
  Aerts et al., Tables 1 and 2; Lindersson et al., Sect. 2.1); the newer one has a 90 m grid and starts at 500 km2. The first
  two studies also include a map from GLOFRIS, the framework behind Aqueduct's river maps. They do not say how it relates to
  the Aqueduct map, which AFC reads until that release and wherever the 90 m map is not used, and it may be the same map or
  close to it.

  These figures say how far maps differ from each other. They do not say which map is right, that AFC's is wrong, or how
  large its error is. AFC has not measured how far today's maps differ at the sites it screens, and knows of no peer-reviewed
  study that does. AFC's own two maps can differ: at its sample assets in Houston and Phoenix the 1 km map gives river damage
  and the 90 m map gives none ("Beyond the protection standard", below). Where a decision rests on the river flood result,
  check the national or local flood map.
- **River flood: small rivers are in neither map.** The 90 m map (from the release that binds the tiles) models only
  rivers with an upstream area over 500 km2 (CEMS wiki, "Flood Inundation Simulation"). It also leaves out small islands.
  Aqueduct's 1 km river maps come from the GLOFRIS framework (a conference abstract, EGU 2017 EGU2017-9669, seen as a
  search result only; WRI's technical note not read), which floods land only from river cells above a stream order or catchment threshold: Winsemius et al. (2013,
  p. 1877) define the threshold, and Scussolini et al. (2016, p. 1052) state that GLOFRIS simulates floods only on rivers
  of Strahler order 6 and higher. WRI's technical note for v2 has not been read to confirm the v2 threshold. A stream or
  modest river through a town is therefore in neither map, and a Very low river score can mean "not modelled". AFC has
  not measured how much the engine's river maps miss on small rivers, and has found no published figure for these maps.
  Two studies give a sense of scale. Sadana et al. (2026) ran a finer open model, SFINCS on 30 m terrain (FABDEM) with
  GloFAS discharge, no defences and no calibration, for 499 floods of 2000 to 2018, and compared it with satellite flood
  extents. It found 58% of the observed flooded pixels overall (their Table 2). By basin, the average was 62% where the
  upstream area is 1,000 km2 or more and 42% where it is under 50 km2, where the model under-predicts more than it
  over-predicts (error bias 0.61; Table 3, p. 5501). The authors tie the small-basin loss to river networks that leave
  out small channels, to the lack of averaging over a larger area, and to global discharge that is less reliable in small
  basins (Sect. 3.2, p. 5500). That model includes rivers down to about 25 km2; the engine's 90 m map models none under
  500 km2 and its 1 km map is coarser, so on small rivers they are likely to find less. This is a reason, not a
  measurement. Bernhofen et al. (2021) measure what a river size cut-off can leave out: on a flood susceptibility map,
  streams (10 to 100 km2 upstream) hold 18.2% and small rivers (100 to 1,000 km2) 26.4% of the people exposed to river
  flooding worldwide (Sect. 3.1), about 45% together. That map has no return periods and no defences, it counts people
  and not buildings or damage, and its text and tables give no global share at a 500 km2 cut-off (on that map it lies
  between 18%, streams alone, and 45%, streams and all small rivers), so 45% is not the share the engine misses. Where JRC
  shows no water of any kind and no flood within about 1 km of an asset in a wet Aqueduct cell, the screener keeps
  Aqueduct. This guard is AFC's own. JRC's permanent water mask holds rivers, lakes and some coastal and harbour water
  (the open sea is no data), so near a lake or the coast a small river JRC did not model reads dry at 90 m. The mask does
  not separate channels from other water.
- **River flood at 1 km: advised unsuitable uses, and cells with no data.** The Earth Engine data catalogue entry for
  Aqueduct Floods v2 (Google Earth Engine Data Catalog 2026; WRI is named as the producer) advises, under "Google Earth
  Engine team recommendation", that the maps should not be used for detailed, property-specific inundation mapping, for
  flat lowland rivers (the simplified equations leave out backwater effects) or for assessing the impact of structures
  such as bridges, levees or weirs. This is the catalogue team's advice; WRI's technical note has not been read for its
  own statement. It applies wherever the 1 km river map is used. The CEMS wiki gives no such list for the 90 m map, and
  says its simulation domains were enlarged to account for backwater. Where Aqueduct's river tile holds no value at the
  asset's cell at 100 years (255, "sea / no data" in `build_flood_rp.py`) and no flood is mapped within about 1 km, the
  river score is Very low by default and its text says there is no river flood data; with flood within about 1 km the
  score is Low, as for a dry cell. Damage counts each return period with no value as 0, so it is 0 only where all six
  have none. JRC's no data is written as 0 (section 4, rule 0), so the 90 m map never gives this text.
- **River flood at 90 m: the future** (from the release that binds the tiles). The return-period shift is AFC's own rule;
  section 4 (rule 3) names a published method of the same kind. JRC does not state the years behind its
  maps (the GloFAS reanalysis starts in 1979) while Aqueduct's change runs from 1980, so part of the change to 2030 may be
  counted twice. That change also passes from one model run to others (next item). The 1000-year depth is the 500-year one, so the rarest tail is understated where it still grows. The
  90 m squares of the card and the maps carry the asset's own 1 km change to every square (section 2), which makes
  them no better founded than the rule itself. The squares and a score can come from different maps if a read of the
  tiles fails, or for a result screened before the server had the tiles; the card and the map say so. Servers without the
  tiles use Aqueduct's 1 km river maps.
- **River flood: a step between Today's map and the future maps (c039).** On the 1 km maps, the average 1-in-100-year depth
  is lower in 2030 than in 1980 in 25 of the 37 IPCC land regions AFC counted under RCP8.5, and in 28 under RCP4.5. Under
  RCP8.5 it falls by 58% in Northern Europe and 50% in the Mediterranean, and in 18 of the 25 regions it then rises to 2080
  (in Northern Europe by 8%). Not every fall is firm. When each region's 2 degree squares are redrawn at random 1,000
  times, 21 of the 25 stay falls in more than 95% of draws; those in the Caribbean, South East Asia, eastern Australia and
  Tibet do not (5% to 10% of draws rise). Under RCP4.5, 23 of the 28 are firm by the same test. At a single site the step
  can also go up: at the Phoenix sample asset the depth goes from 0.2 m Today to 1.3 m in 2030 under RCP8.5. AFC counted
  this once, in December 2026, on the engine's own tiles. Each region's figure is a mean weighted by the cosine of latitude
  over the cells wet in either map, with a dry cell as 0 and no flood protection. The regions are 37 of the IPCC's 46 land
  reference regions (Iturbide et al. 2020); Eastern Europe, Russia's Arctic, Siberian and Far Eastern regions, West Central
  Asia, Greenland and Iceland, and Antarctica were not counted. The tests do not repeat the count. The cause is not known.
  Part of the fall may be a real change in climate, and AFC cannot say how much. The step also enters the damage and the
  climate change part of the present value. A fall in river flooding from Today to a future view is therefore not to be
  read as less risk from the climate.
- **Shallow flooding.** Any depth scores Medium and 0.5 m High; Moody's and ThinkHazard! draw a line at 0.2 m, so
  shallow flooding may be under-rated.
- **No surface water, groundwater or local defences** beyond the FLOPROS protection standards, and those lower only damage, downtime and days affected: the flood scores use the mapped depths without defences. Where a unit has no FLOPROS value, the grid takes one from the nearest recorded cells up to 0.75 degree away, on land as well as at sea (`build_flopros.py`), else none.
- **Beyond the protection standard: all or nothing.** `floodImpact` counts no damage at return periods up to the FLOPROS
  standard and the full mapped depth at every return period beyond it, with the depth at the standard as the point where
  defences are overtopped. A defence that is overtopped but still holds back some water is therefore counted as absent.
  Defences are taken to hold in every flood up to their standard. A breach or failure in a smaller flood is not counted,
  so a defended site can flood more often than the damage figure allows for.
  CLIMADA Petals' GloFAS river flood module applies the same rule (`apply_flopros` sets every return period at or below
  the FLOPROS value to no data and keeps the rest unchanged). Lasch et al. (2026, a preprint, under review in December
  2026) compare this kind of rule with a hydraulic model (SFINCS) for six adaptation strategies in the Ebro delta, with a
  transfer test in the Chao Phraya delta. The rule "underestimates effectiveness of structural defences, such as levees,
  because it doesn't capture the partial effectiveness of overtopped defences" (abstract). The two methods disagree most
  when the flood is just above the design level: median agreement over all six strategies is 0.53 where the design is 90%
  of the scale needed and 0.98 where it is 40% (Sect. 3.1.1, p. 15). They measure mainly flooded urban area, not damage,
  and compare two methods with each other, not with an observed flood. So the protected figure leans high just beyond the
  standard; by how much is not known. AFC's lab (L007) tried a lower bound: counting only the depth above the depth at
  the standard, river damage on the 1 km map at Houston P04 and Phoenix P05 (FLOPROS 500 years, North America industrial
  curve) falls from 0.0468% to 0.0053% a year (-89%) and from 0.0707% to 0.0210% (-70%). Both sites are dry on the 90 m
  map, so where that map is used they have no river damage to compare. The bound is AFC's own construct, not a published
  method, and it can understate as much as the present figure overstates: water that overtops for long, or a breach, can
  fill the land behind a defence to the outside level. The engine keeps the present rule.
- **River protection standards in Europe may be optimistic.** This would make the protected damage too low, the opposite
  of the point above, and it has not been sized for the engine either. The closest to like for like is England: the
  Environment Agency's own river standards average 30 years by dike length, where FLOPROS and the other pan-European
  dataset give 100 years for all of England except London (1,000) (Paprotny et al. 2025, Sect. 3.2.2, p. 6169). An
  average by dike length counts a bank beside farmland the same as one beside a town, so it is not the standard at a
  typical built-up site. The same study models protection in 42 European countries as the return period above which a
  flood with significant impacts occurs "anywhere within the region", from floods of 1950 to 2020. Weighted by flood
  hazard, rivers come out at 22 years for 2020, against 186 in FLOPROS and 209 in PESETA IV (p. 6169), and England at 26.
  FLOPROS is not that high everywhere: the same page says that where it fills gaps by a regression on GDP per capita, it
  mostly shows under 30 years in eastern and southern Europe and 40 to 60 years in the west and north. Part of the gap
  between 22 and 186 years is the definition. A region floods somewhere more often than any one site in it does, and the
  authors call their measure "very different" from the chance of overtopping a dike at one place: it depends on the
  weakest link, and on the actual reliability of defences, not their nominal level (Sect. 2.1.1, p. 6158). Elsewhere the
  paper gives 18 years for 2020, and an observed 17.5 years between river floods in an average region (Sect. 3.3.1,
  p. 6173); it does not explain the difference from 22. Out of sample, the model classes 63% of damaging and 86% of
  non-damaging events correctly, but at the level of the region, which the 22 years also rests on, only 31% of impacts and
  91% of non-impacts (12% and 88% by chance; Table 4, p. 6168), and it covers Europe only. A second study, which sets
  simulated river floods in Europe against floods seen by satellite, names the Marne, Charente and Saône in France, the
  Shannon and Suck in Ireland and the Severn in England as examples of protection set too high in both of the datasets it
  tests, FLOPROS and Paprotny et al.'s (Scarpellini et al. 2026, Appendix B3.1). At one town on each river, chosen by AFC
  and not by the paper, the engine's standard was 100 years at Worcester (Severn), 200 at Athlone (Shannon) and
  Ballinasloe (Suck), 53 at Châlons-en-Champagne (Marne), 50 at Saintes (Charente) and 58 at Mâcon (Saône) when read on
  31 December 2026. This does not show what the true standard is at any of them. The engine keeps FLOPROS; the
  figure without defences, shown beside the protected one, is the guard.
- **No waves, and no subsidence today, on the coast.** The coastal maps leave out waves; today's map has no land subsidence and the future maps add modelled, not measured, subsidence.
- **No extratropical windstorms.** Wind is tropical cyclones only (STORM and IBTrACS), so European winter storms are not covered.
- **Other hazards not screened.** Hail, extreme cold, landslides and ground movement under the building (shrink-swell clay, mining, sinkholes) have no layer in the engine. They are not assessed, which is not the same as low. Ground movement here is not the land subsidence in the future coastal maps, which lowers wide areas of coast and changes the flood depth.
- **Rainfall: no short downpours, and the change may read low (added 26 December 2026).** The rainfall score uses annual rainfall and the wettest 5 days, both from global climate models. Neither measures a downpour of a few hours. IPCC AR6 finds that the evidence on such rain is limited but points to an increase (Seneviratne et al. 2021, p. 1565), and the change differs between regions. The engine does not estimate it and gives no rate for a site.

  For size only: two studies, each with one fine-scale model (4.5 km) run once under RCP8.5, have heavy 3-hourly rain (the 99th percentile of wet periods) rising near 2100 by about 24% to 45% in three regions of South America (Kahana et al. 2024, p. 10) and, in the wettest three months, by about 52% across Africa (the median; Kendon et al. 2019, Fig. 5). In the same areas the wettest 5 days here rise by about 6% to 16% and by about 18% under SSP5-8.5 in 2100, and by about 10% to 17% and about 12% under RCP8.5. These are different measures, so they show direction and rough size and are not a factor to apply. The measure is not the only possible reason for the gap: the 5-day figure may itself be low.

  AFC compared the change in the wettest 5 days under SSP5-8.5 in 2100 (2080-2099 against 1995-2014), averaged over 13 IPCC regions, with the lower bounds AR6 gives for 4 C of warming above pre-industrial (Seneviratne et al. 2021, regional tables, pp. 1621, 1643, 1644, 1660, 1673, 1674, 1685, 1698 and 1699). Nine regions are below: Western and Central Europe (7.2% against 15%), Northern, North-Eastern and South-Eastern South America (5.6% against 10%, 12.4% and 13.2% against 20%), Western Africa (21.2% against 30%), Eastern Australia (7.9% against 10%), Northern Central America (8.1% against 10%), South East Asia (16.2% against 20%) and South Asia (29.2% against 30%; for 4 C of warming above 1995-2014 in place of pre-industrial, the bound would be 28.2% if the change keeps step with warming, and its mean is above that). Four are not: Central, Eastern and Western North America and the South American Monsoon. The RCP8.5 view, a separate dataset, falls short in the same nine. Under SSP2-4.5 in 2100, a rougher comparison with the bounds for 2 C, four of the 12 regions that have one are below: Western Africa, North-Eastern and South-Eastern South America, and Western and Central Europe. Northern Europe, where London and Rotterdam are, is not among the 13: its 15.4% under SSP5-8.5 in 2100 is just above its bound of more than 15% (p. 1686), a comparison made after the others, and passing a lower bound says little. The reason for the shortfall is not known. It may be the order of averaging (the engine takes the median of the models in each cell, and AR6 may average each model over the region first), the data, or the bounds, which are given jointly for the wettest day and the wettest 5 days. Read the figure as possibly low.
- **Sea level rise** is judged from the coastal maps, not a fine-scale elevation model. The local rise printed beside
  the band is the AR6 median and does not set the band. The band is not counted in the overall score (section 5). The
  rise's long-term land motion is one constant rate at each place: a
  model of the land's slow adjustment since the last ice age, corrected by a statistical analysis of tide gauges, so that
  far from a gauge the rate is mostly the model's (Kopp et al. 2023, pp. 7468, 7469 and 7478). The land's response to
  future ice loss and to changes in the water stored on land is counted separately, with those parts of the projection
  (p. 7469). The authors say a constant rate may not suit places where pumping of fluids or loading makes the ground sink
  (p. 7478). The stored figures show both sides of this: Houston's rise is 0.21 to 0.22 m above Miami's in 2100 in all
  three SSPs, while Jakarta's is 0.80 m under SSP5-8.5, 0.03 m above the global mean of 0.77 m, although it is well
  documented to be sinking by several cm a year (section 6). AFC infers from these figures that the layers include land
  motion; the files' own attributes have not been read. The rise is read from a 1 degree grid, interpolated to 0.25 degree, so it
  is a smoothed value and need not equal the IPCC's value at the nearest tide gauge. The mapped depth does not follow from it: the
  coastal maps were made with an earlier projection (Tiggeloven et al. 2020, p. 1028).

  **The metres do not show how much more often an extreme sea level will be reached (added December 2026).** For tide gauges, the IPCC
  publishes a factor that does: how many times more often the 1-in-100-year still water level of 1995-2014 is reached. The data of AR6 Figure
  9.32 (Hermans et al. 2023) give these medians for 2100 under SSP2-4.5, rounded by AFC. At Galveston Pier 21, Texas, the rise is 1.07 m and the
  factor is about 5, or about 7 in the file's second record of that gauge. At Cape Town the rise is 0.55 m and the factor is about 3,400. The
  ranges are wide: the 95th percentile of Galveston's second record (about 1,400) is above Cape Town's 5th (about 340). One reason for such
  differences is how much high waters at a place vary. Where storms make rare levels much higher than common ones, the same rise gives a smaller
  factor (Frederikse et al. 2020, "The impact of mean sea-level changes on extreme sea-level events").

  **A low factor is not a low risk.** Galveston's rise is the larger of the two, and a higher sea makes any coastal flood there deeper. The factor
  is for still water, so it leaves out waves. It also takes no account of sea defences. Nor does it say who or what is exposed (Rasmussen et al. 2022, Introduction).
  Galveston is on a tropical cyclone coast, where rare sea levels can follow a heavy-tailed distribution. For such a distribution Hall (2024,
  section 5) finds a height of rise above which the factor cannot be defined: about 0.5 to 0.8 m from typical values for the US Gulf and southeast
  coasts, but 1.18 m at one gauge, Charleston. Galveston's rise is above the typical range, and AFC has not worked out the height for its own
  gauge, so read its factor with care. The factor is not a risk rating. AFC does not score it, and the engine does not print it.

  AFC tested its own rise at 18 of these gauges (2100, SSP2-4.5): calling a gauge yearly (the 1-in-100-year level of 1995-2014 reached at least
  once a year) where the rise is at least some height did no better, at any height, than calling every gauge yearly, which is wrong at 7 of the
  18. The gauges were picked by hand, not drawn at random, and the test could show little.

  AFC also read from the coastal maps how often today's 1-in-100-year flood depth returns by 2050 (SSP2-4.5), at 59 other
  gauges of the same IPCC data, the first in the file by name (text table `facts_esl_af_allow_ssp245_2050.txt` of the
  IPCC-WG1 `Chapter-9` repository on GitHub); at 37 of them the maps show no such flood today in the gauge's 1 km square
  or the eight round it (some of those squares are sea). At the other 22, the return period from the maps fell in the same
  class as the IPCC's (100 years divided by its factor; the classes are 2 years or less, over 2 to 10, over 10 to 50, and
  over 50) at 7 (any one record, where a gauge has several), and classes dealt out at random would match at 6.6 on
  average. So a return period of this kind should not be read from the maps; the test does not show which of the two is
  wrong, and it says nothing of the depths or the damage (added 29 December 2026).
- **Drying and drought: a high score in dry land does not mean less rain (25 December 2026).** By AFC's count on the
  engine's own layers (main `4d1a066`, the land and weights of the drought check in section 6), 14.4% of land is in the
  top drought band in 2050 (2040-2059) under SSP2-4.5; 79% of that land gets under 250 mm of rain a year in 1995-2014
  (AFC's line for dry land here), and the engine's annual rainfall rises, by any amount, on about three quarters of the
  top band's land, dry or not, which means on at least two thirds of its dry part. The score rates the fall in SPEI-12,
  an index driven by rainfall and by the evaporative demand of the air, so a high score there does not mean less rain,
  and it may reflect warming in a place that is already dry. This does not show that such a score is right or wrong:
  read it beside the rainfall row (in RCP views the two rows come from different sets of models).
- **Cyclone futures** in the score are held at today's frequency; only the damage uses future winds. Beyond STORM's
  mid-century run the wind change is held, not projected: no open dataset gives local cyclone winds for 2100, so 2100
  cyclone damage under SSP2-4.5 and SSP5-8.5 is STORM's 2015-2050 result. Where STORM's winds rise, that makes 2100
  damage probably an underestimate, not a forecast: all four STORM models agree that mean maximum winds rise by 2050
  (Bloemendaal et al. 2022), and holding the change there does not carry the rise further. The paper gives no basis for
  scaling either its rises or its falls past its own run.
- **Generic curves.** Damage and disruption use published curves for the asset type, not the building itself. Wildfire
  damage has no curve: it is one loss rate, AFC's assumption (section 5, "Wildfire loss given fire"). Section 5 ("What
  the damage figures assume about the building") lists the assumptions and what the main ones do to flood damage.
- **The asset's own losses only.** Damage, downtime, operations lost and value at risk stop at the asset. Losses at suppliers, customers, utilities or other sites are left out, and so are days closed because an access road is cut or power or water fails. A road, substation or water works can be screened as a row of its own, but the engine does not link rows: a result for one does not change the other.
- **An office address does not stand for a company (added December 2026, c315).** Each row is screened as the one place given, at the point found for it. To screen a company, list the places where it operates: a registered or head office address screens that building only, and its result can be higher or lower than the results at the company's other sites. The engine does not look up where a company operates, and it does not say when an address is a registered office. In a study of listed firms that own assets in Mexico (177 in its sample, with mostly energy-related assets), covering tropical cyclones and using an equity valuation model, investors' modelled losses came out smaller when one location for each firm, such as its headquarters, stood in for its assets (Bressan et al. 2024, p. 4, p. 10, p. 11 and Table 2). That is one country and one acute hazard, so it gives no factor to apply to a result here.
- **Heat counts people's lost time, not equipment (added December 2026, c253).** The working days lost to heat are people's lost working time, from a curve of physical work capacity (section 5). Equipment that stops or runs below its rating in heat, and power output lost to warm cooling water or low water, are not counted, so operations lost and value at risk leave them out too. For power stations, data centres, substations and process plant, the heat figure is therefore not a measure of the heat risk to the equipment. The engine takes a data centre as light work with 90% of the time in air-conditioned space, and a power station or substation as industrial, moderate work with 50%, so the figure, for a data centre above all, can be small whatever the heat does to the plant.

  The effect on power stations is on record. In daily outage records from 61 nuclear stations in the United States and 52 thermal power plants in the European Union, plant capacity in July and August falls on days when the air is hotter than average, and when river runoff is below or above average (Coffel and Mankin 2021, pp. 3 and 6). The paper has no water temperatures. For those, a review of reports, newspaper articles and press releases in the United States records 43 incidents at coal and nuclear stations from 2000 to 2015. Of the 43, 35 were put down to intake or discharge water that was too warm and seven to too little intake water; the page does not put the remaining one in a group. It also says that in five cases the sources named a plant at risk where no incident had happened yet (McCall et al. 2016, p. 8). AFC takes no loss rate from either. In Coffel and Mankin, temperature and runoff explain about 8% of the daily variation in capacity (p. 4), the records are mostly from nuclear stations in the United States, none are from developing countries (p. 9), and the engine does not know a plant's cooling system. In a limited search, AFC found no open, published heat threshold for data centre or electrical equipment that was checked against recorded outages. That is why the engine says what is left out and gives no figure.
- **How a value or revenue is read (changed 24 December 2026, and again on 24 and 25 December 2026).** A sum given as
  text is read only
  when the whole text is one number above zero: digits, with commas, spaces, apostrophes or underscores between thousands
  if wanted, a point for decimals, a currency mark, "about" or "approx", "a year", or scientific notation (1.2e+07). Three
  letters are taken as a currency code only if they are on the list of ISO 4217 codes that the JavaScript runtime holds
  (`Intl.supportedValuesOf`) or on a short list of AFC's own in `src/sums.js`, which also holds other currency names and
  marks. The runtime's list holds only some withdrawn codes (on Node 26, HRK and BGN but not DEM or FRF). It also lacks
  some codes in use: on Node 22 and 26 it lacks CLF, COU, MXV, UYI, UYW, VED, BOV, CHE, CHW and USN, which AFC's list
  adds, and codes for metals and funds such as XAU, which it does not. From 26 December 2026 AFC's list also adds CNH,
  a code used for the renminbi traded offshore that is not an ISO 4217 code
  ([Federal Reserve, FR Y-14Q answers, 17 April 2025](https://www.federalreserve.gov/publications/fr-y-14-qas/fr-y-14-qas-fr-y-14q.htm))
  (c196). A sum in a currency on neither list is not read.
  Anything else, such as "1.2m", "12 mdr kr", a decimal comma, brackets or a negative sum, is not read, and the answer and
  the portfolio downloads (CSV, Excel, PDF and ZIP) say how many figures were not. A negative number given as a number is
  not read either. An asset with no value read has no damage in money, and one with no revenue read has no disruption in
  money. A point is always read as the decimal point, so "850.000" is 850. The first change was on 24 December 2026 (c214).
  Until then the other characters were dropped, so 1.2e+07 was read as 1.207. The second, on 24 and 25 December 2026 (c216),
  limited the codes to these two lists and stopped reading negative sums: before it "12 mdr kr" was read as 12.
- **More than one currency (from 27 December 2026).** Nothing is converted. The currency mark beside a figure, or a
  `Currency`, `Currency code` or `LocCurrency` (OED) column, is kept with the figure. The column is used for a figure with
  no mark, or with a mark that several currencies share; otherwise the mark beside the figure counts. Write a code or a
  sign in the column, such as GBP or £: a name such as "British pounds" is not read. In an Excel file, the upload box
  also reads the currency sign or code that a cell's number format names, for a value or revenue held as a number (from
  28 December 2026, c267; Excel's built-in formats from 28 December 2026, c279). It reads the format's text as the file
  carries it. For a built-in format the sign is therefore the one written when the file was saved, and another computer
  may show another sign. Where the format and the currency column share a currency, the one that could mean fewer
  currencies counts; where they share none, the column does. Four things are not read, so such a file needs a `Currency`
  column: a built-in format (a number below 164, such as the accounting format 44) whose text the file does not carry; a
  format with a condition in it; a sign or code written in one piece with other words, such as `0.0,," £m"`; and a sign
  that AFC's table does not hold. The language tag in a format is not used, so `[$$-409]` is $, not US dollars.
  Where no single currency fits all the values and revenues of the located assets, no annual loss, present value in money
  or total revenue is given across the assets, and the answer and the downloads say so. In such a file, the figures that
  rest on the values alone (total value, share of value at High or above, damage a year and as a share of value, largest
  event loss, present value of damage as a share of value) are given only where every value has a currency mark, beside it
  or in a column, and one currency fits them all (from 30 December 2026, c265; before, they were withheld in every such
  file). A value with a shared mark such as $ is taken in its own asset's revenue currency where the two can be the same,
  so $ values beside rents in CAD and USD are not added. The line that says so names the currency of those totals where
  the values' own marks leave only one, such as GBP; where they leave several, as £ alone does, it says "the currency of
  the values". Each asset keeps its own figures, except that
  one with a value and a revenue that no single currency fits has no annual loss or present value in money. A mark that
  several currencies share, such as $ or kr, conflicts only with a currency that does not use it: $ beside USD, or beside
  CAD, is not a conflict, and $ beside £ is. A bare number, or a mark AFC cannot place, never makes a conflict, so a mixed
  file without marks is still added up. Give every figure in one currency (c257). If only the revenues differ, mark every
  value. Which currencies share a mark is AFC's
  table in `src/sums.js`, from ISO 4217, Unicode CLDR and Wikipedia's list of currency symbols. `SR$`, with or without a
  space, is read as the Surinamese dollar; `SR` without the `$` is the Saudi riyal or the Seychelles rupee, so $ beside it
  is a conflict.
- **The climate change part and the 1-in-100 and 1-in-200 event damages are not validated.** No source checks the size of
  the climate change part: it inherits every assumption of the expected annual damage, and its baseline is not the same
  period for every hazard (see section 5). The event damages are per asset and per view, at two return periods, from
  generic curves. Neither is a probable maximum loss, and the portfolio figure names one asset rather than modelling one
  event across many.
- **Hospital restoration times (changed 8 December 2026; rebuilt on the full restoration times, 11 December).**
  Hospitals (Hazus COM6) have their own flood restoration months: 24 for 0 to 1.2 m and 30 for 1.2 to 3.7 m, and 24
  for total loss, all under the 24-month cap, so a hospital reaches the cap from 0.6 m. They are Hazus Table 14.12's
  physical restoration of 18 months (0 to 4 ft) and 24 months (4 to 8 ft) plus the add-ons used for every class (dry-out
  1 month, inspections and permits 2, contractor availability 3; see "Flood downtime" in section 5). Hazus prints no
  COM6 row above 8 ft, so the 4 to 8 ft figure is repeated. The total-loss time is 24 months, the Hazus section 14.2.9
  rebuild time inside the 100-year floodplain. Before this change hospitals took the office months (14, 18.5, 25, 18),
  which Hazus gives to clinics and medical offices (COM7); those keep them and are now labelled "Clinic and medical
  office". Damage does not change. Hazus calls its restoration times draft estimates, and the COM6 figures are full
  restoration: section 5, "Flood downtime", says what that means for operations lost. Reading Table 14.12 another way (18
  and 24 months as all-in times) would give about 1.3 times the office figure at shallow depth (18 months against 14)
  instead of 1.7 times.
- **Care and nursing homes (changed 19 December 2026).** Care and nursing homes have their own class, Hazus RES6 (nursing
  home), labelled "Care and nursing home". A type holding "care home", "nursing home" or "residential care" takes it.
  Until 19 December 2026 these types matched the residential class through "home" or "residential", and so took the
  restoration months of a block of flats (Hazus RES3) and no output recapture. Hazus Table 14.12 gives RES5 and RES6 the
  same flood restoration time as offices and clinics (14 and 18.5 months for the first two depth bands, 25 for the third,
  capped at 24, and 18 at total loss), and Table 14.16 a recapture of 60%. So a care home's flood downtime is 3% to 33%
  longer an event than before, and its operations lost about half as large after a flood, and 40% of before after wind or
  fire; damage does not change. The damage curve (JRC residential), the wind multipliers (the RES6 row of Hazus
  Hurricane Table 8-15 prints the same as residential's) and the absence of a heat setting are the residential class's;
  for the damage curve and heat that is AFC's judgement: JRC has no curve for care buildings, and no source gives a care
  home's work intensity. "Retirement home" stays residential, as it can mean independent housing, and "assisted living" and
  "nursing facility" stay as they were; type "care home" for a care home (c034).
- **The asset class is read from the free-text type (data centre rule changed 13 December 2026; labels for an empty and
  an unrecognised type separated 14 December 2026; short words and the order of some texts changed 19 December 2026;
  more solar, wind and hyperscale texts read 23 December 2026; storage and power texts changed 24 December 2026; plurals
  and production names read 30 December 2026; more plurals and "utility room" read 31 December 2026).**
  The class is the first one, in a fixed order, whose pattern matches the type text. An empty type is screened as an
  office and labelled "Office (assumed: no type given)". A text that matches none, in the patterns or in the second list
  below, is screened as the same office, with the same figures, and labelled "Office (assumed: type not recognised)".
  Both have the class key `assumed_office`; only the label differs (c074). This is AFC's own rule, not a published one. Until 13 December 2026 the data centre pattern, which
  comes before warehouse, industrial and office, also matched "DC" on its own (the usual short form of
  distribution centre) and "colo" or "server" inside longer words, so assets typed "Grocery DC", "Washington DC office",
  "Colorado office", "Cologne office", "Colombo port", "Colour works", "Ecology centre" or "Observer station" were screened
  as data centres, with the data centre damage curve, flood restoration months, wind multipliers, heat setting and output
  recapture. A data centre now needs "data centre" (also "data-centre"), "colo" or "co-location", "server" or "servers" as
  whole words, or "DC" together with "data", "hosting" or "hyperscale" in the same text. A bare "DC" is screened as the
  assumed office. A real data centre typed only "DC" therefore gets the office figures until its type is written as "data
  centre", so check the class label in the result. The changelog lists the type texts that changed class (c068). Since
  19 December 2026, short words that matched inside longer words by accident match only as whole words ("port", "plant",
  "mall", "mine"), at the end of a word ("mill", "mills", "milling") or at the start of a word ("resid"). The meant
  compounds are kept: "seaport", "airport", "heliport" and "freeport"; "megamall", "supermall" and "minimall". "Mining",
  "minerals" and "export processing" are new industrial words. "Storey" is no longer read as a store. "Factory outlet"
  and "Retail warehouse" are retail; solar farms and parks, wind farms and parks, and tank farms are industrial;
  plantations and smallholdings are agricultural; and "hyperscale" on its own is a data centre (c075). Since
  23 December 2026, "PV" and "photovoltaic" before "farm" or "park" read as "solar" does, a hyphen may stand between the
  two words ("Solar-farm", "Wind-farm"), and "hyperscaler" reads as "hyperscale" does (c143). Solar and wind farms are
  industrial by AFC's own word list; the industrial figures were not calibrated for them. An office named with one of
  these words takes the same class ("Hyperscaler office" is a data centre, "Wind-farm office" industrial), so check the
  class label in the result. Since 24 December 2026, "storage" no longer reads as a warehouse directly after "battery",
  "energy", "electricity", "power", "pumped" or "hydro", or directly after a solar word ("solar", "wind", "PV",
  "photovoltaic", "agriPV", "agrivoltaic" or "renewable"), or joined to a solar word by "and", "with" or "plus". Before
  the joining word the solar word may carry "power" or "energy", up to two of "panel", "turbine", "array", "site",
  "project", "plant", "station", "system", "facility", "installation" and "generation", and "farm" or "park"; after it,
  "a" or "an", and then "on-site" or "co-located", may stand before "storage". With any other word between them the text
  stays a warehouse ("Solar farm with large-scale storage"). Nor does "distribution" read as a warehouse directly after
  "electricity" or "power"; after "generation and" or "transmission and" that follow "electricity", "electrical",
  "power" or "energy"; in "electrical distribution" or "energy distribution" followed by "site", "network" or "system";
  or before "substation".
  A site named by these words, or by "BESS", is industrial, except that storage or "BESS" named with "agriPV",
  "agrivoltaic" or "agri-PV" is agricultural unless the text also holds an industrial word ("AgriPV plant with storage"
  is industrial). Battery, energy, electricity, pumped, hydro, solar, wind, PV or renewable storage, electricity
  distribution, electrical distribution followed by "site", "network" or "system", or "BESS", named after "with" does not
  set the class, nor does it when "and" or "plus" joins it to a farm, shop, hospital, clinic or office word that stands
  directly before the joining word (or with "building", "block", "park", "centre", "site", "unit" or "complex"
  between): "Office with battery storage" and "Office and BESS" are offices, "Office tower and BESS" and "Bank and BESS"
  are industrial, and "Site with battery storage" matches nothing and is screened as the assumed office. "Solar with
  battery storage" is industrial, as the text starts with the solar site. A solar or wind farm or park named after
  "agri", "agriPV" or "agrivoltaic" is agricultural. This is AFC's own placement: no constant was calibrated for storage
  sites, and the 98% output recapture may understate their lost income. Any other text that names two classes takes
  the first match in the order ("Farm shop" is agricultural, "Energy company office" industrial), so give the main use
  and check the class label (c167, c205). Since 30 December 2026, a type such as "Agriculture (plant production)" is
  agricultural: "plant" is not an industrial word where it stands directly after "agriculture", with only spaces or marks
  between, and is followed by "product", "products" or "production". In the storage, distribution and battery rules
  above, "energies", "wineries" and "complexes" now read as "energy", "winery" and "complex" do. A second, short list of
  words is tried only when no pattern matches. Industrial: "factories", "foundries", "energies" and
  "minings"; "utilities" as the first word, or straight after "water", "electric", "electricity", "gas" or "public" as
  the first word; "production" directly after food, beverage, drink, paper, forest product, textile, apparel, luxury
  good, automotive, electrical equipment, machinery, construction materials, oil or gas; and, as the whole text,
  "construction material" or its plural, or "oil and gas", alone or with "consumable fuels" after it. Agricultural:
  "wineries", "aquaculture" and, since 31 December 2026, "livestock production". Data centre: "DCs" with "data" or
  "hosting", and "hyperscales". Office: "HQs". The placing is AFC's judgement, and no constant was calibrated for these
  sites (for food, drink, chemical and refining sites, see "Flood downtime" in section 5). A type that says only "oil and
  gas", or the production of paper and forest products, covers sites of several kinds. Industrial is only the nearest
  class for most of them, so give the kind of site if you know it. A plural beside a word of another class can differ
  from its singular: "Utility office" is industrial and "Utilities office" is an office. A name that says a sector and
  not a kind of building, such as "Transport services" or "Construction", is still screened as an office and labelled
  "type not recognised" (c306). Since 31 December 2026, "storages" reads as "storage", and "BESSs" or "BESSes" as "BESS",
  in every rule above, so the plural gets the class its singular gets. "Hospitalities" and "residential cares" read as
  "hospitality" and "residential care" do. "Utility" straight before "room" is not an industrial word, so "Office with
  utility room" is an office. "Livestock production" is agricultural, by the second list. Where two words of the second
  list stand in one text, the classes are tried in the same order as the patterns: "Wineries and factories" is
  industrial, as "Winery and factory" is. "Winery and factories" is agricultural, because only "winery" is in a pattern
  (c310).
- **Insurers' files (OED), from 24 December 2026.** The upload box reads the Open Exposure Data names `LocName`,
  `LocNumber`, `CountryCode` and `BuildingTIV`, where no other column gives that field. The asset value is the building sum
  insured. A location on more than one row is counted once for each row, so its value is added each time. Other
  structures (`OtherTIV`), contents
  (`ContentsTIV`) and business interruption (`BITIV`) are not used: the damage share is applied to the building, and OED
  does not say what `BITIV`'s yearly amount measures, so it is not read as revenue (c157). In a file with no type column,
  `OccupancyCode` gives the asset class through a table of 123 of OED's 217 codes, AFC's own reading of OED's names; any
  other code is screened as the assumed office. From 27 December 2026 the upload box also reads OED's `LocCurrency` as the
  currency column, where no `Currency` or `Currency code` column gives it (c257, "More than one currency" above).
- **Other names for the type, from 26 December 2026.** Where no other column and no `OccupancyCode` gives the type, the
  upload box reads `Activity`, `Site activity`, `Occupancy type`, `Building type`, `Line of business`, `Occupancy` or
  `Industry`, in that order, if more than half of the column's filled cells are words. Numbers and percentages are not,
  since occupancy can mean the share let: a cell holding a percentage is not counted as words. The rule and the order are
  AFC's own. A column of words that are not the building's use can give a wrong class; the upload box shows which column
  gave the type; rename the header or add a `Type` column. The upload box and the result name the columns that were not
  read, such as `Street 2`; the downloads do not (c196). `Site activity` and `Industry` are read from 30 December 2026.
  An `Industry` column can name the owner's business and not the site's use, so check the class label (c306).
- **Address and postal code columns, from 28 December 2026.** Where no other column gives the address, the upload box
  reads `Street 1`, `Street1`, `Postal code`, `Post code`, `Zip code`, `Zipcode` or `PostalCode` (OED), in that order.
  A column with no filled cell is not taken, but one filled cell is enough, so a `Street 1` column that is nearly empty
  is read before a full `Postal code` column, and its empty rows go to the town's centre. An address column is read
  before any of these seven names; between `Address` and `Postcode` or `Zip`, the one that stands first is read. The
  other is named as not read. Before this change a file whose address was only in one of these seven columns was placed
  at the centre of its towns. Some of its rows are now not located: those whose address or code is not found and whose
  town is a county, a road, an airport, a station or a building, or is found only outside the country given; and those
  whose street fits several places of the town's name. A street found only in another place of the town's name moves the
  row there, even to another country (c231), where it is now marked "another country" (c287).
  In any file, with these columns or not: where the town is not in the country given and that country has another place
  of the town's name, a row whose address is not found, or whose match does not name the town, is put there, marked
  "address not found" (`Walgrove Avenue`, Venice, `CA` was placed in Los Angeles and now goes to a hamlet in Alberta).
  A state's letters that are also a country's code count as the country: Atlanta, given as `GA` (Gabon), with an
  address that is not found, was at the city's centre and is now not located.
- **State or region columns, from 29 December 2026.** The upload box reads `State`, `Province` or `Region`, the first of
  these that has a filled cell. A short code such as `KY` is matched only from `State` or `Province`, because `NE` or
  `SE` in a `Region` column is often a compass point. Before this change the column was named as not read, and a town of
  a shared name was placed at the best known one or refused. Some rows now move to another state, and some are refused
  because two places in the state share the name (c272).

### Coastal checks (26 December 2026)

The engine's depths in these two tables are the values of the site's own square, read on 26 December 2026. Since 29 December 2026 a site on a wet square reads the mean of the wet squares round it (section 4), so some of them differ.

**Eight sites in England.** The Environment Agency's 1-in-100-year extreme sea level at a point on or near the coast (Environment Agency 2019), less the ground height from its 1 m lidar (Environment Agency 2022), beside the engine's 1-in-100-year depth today. "Level point" is the Agency's own number for the point, which lies 2 to 5 km from the site. Levels and ground were read on 24 December 2026, the engine on 26 December 2026.

| Site | Lat, lon | Level point | Level, 1 in 100 (m above Ordnance Datum) | Ground (m above Ordnance Datum) | Depth from the Agency's level (m) | Engine, today (m) | Difference (m) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Dymchurch | 51.0242, 0.9955 | 4436 | 4.74 | 2.40 | 2.34 | 2.0 | -0.34 |
| Heacham | 52.9035, 0.4699 | 4028 | 5.38 | 3.60 | 1.78 | 1.8 | +0.02 |
| Highbridge | 51.2281, -2.9822 | 334 | 7.79 | 5.18 | 2.61 | 0.6 | -2.01 |
| Jaywick | 51.7727, 1.0949 | 4266 | 4.00 | 1.42 | 2.58 | 1.8 | -0.78 |
| Kingston Seymour | 51.3975, -2.8627 | 362 | 8.36 | 6.01 | 2.35 | 0.1 | -2.25 |
| Mablethorpe | 53.3369, 0.2674 | 3938 | 4.57 | 1.91 | 2.66 | 0.1 | -2.56 |
| Skegness | 53.1509, 0.3307 | 3960 | 4.79 | 2.11 | 2.68 | 0.1 | -2.58 |
| Sutton-on-Sea | 53.3141, 0.2830 | 3940 | 4.57 | 2.62 | 1.95 | 1.9 | -0.05 |

The depth from the Agency's level leans high: it carries the level inland with no loss, where the Aqueduct maps take off 0.5 m for each km from the coast (Tiggeloven et al. 2020, p. 1028). At Highbridge a nearer Agency point, in the estuary, gives a level 0.07 m higher than the one used. Neither column counts defences. The lidar's stated vertical accuracy is +/-15 cm (RMSE), and a second reading of the ground differed by up to 5 cm. The Agency's own lower confidence level is 0.10 to 0.29 m below the level used. The dataset's page gives the levels as for 2018; all eight records give 2017 as the base year. The eight were chosen as test sites, so four in eight at 2 m or more is not an error rate.

Sea levels: © Environment Agency copyright and/or database right 2019. All rights reserved. Copyright Associated British Ports 2010-2014. Ground: © Environment Agency copyright and/or database right 2022. All rights reserved. Both under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).

**25 United States points from AFC's coastal flood benchmark, 26 December 2026.** The engine today, beside FEMA's flood zone at the point (FEMA 2022).

| Point | Lat, lon | Depth at 2, 5, 10, 25, 100 and 1,000 years (m) | Score | Nearest square wet at 1 in 100 (from the point to the square's centre) | FEMA zone |
| --- | --- | --- | --- | --- | --- |
| Annapolis, City Dock | 38.9779, -76.4872 | 0 at all six | 1 | 12.95 km | AE |
| Charleston | 32.7767, -79.9308 | 0 at all six | 1 | 4.75 km | X, 0.2% a year |
| Fort Myers | 26.6419, -81.8689 | 0 at all six | 1 | 16.87 km | none returned |
| Galveston, City Hall | 29.3008, -94.7951 | 0 at all six | 1 | 5.01 km | AE |
| Houston, Ship Channel | 29.7355, -95.2700 | 0 at all six | 1 | 29.26 km | none returned |
| Miami, Brickell | 25.7617, -80.1918 | 0 at all six | 1 | 5.62 km | AE |
| New Orleans, City Hall | 29.9521, -90.0773 | 0 at all six | 1 | 2.24 km | X, reduced risk due to levee |
| Norfolk, Chrysler Museum | 36.8564, -76.2930 | 0 at all six | 1 | 11.03 km | AE |
| Santa Rosa | 38.4740, -122.7300 | 0 at all six | 1 | 30.52 km | none returned |
| Wilmington, City Hall | 34.2463, -77.9496 | 0 at all six | 1 | 12.74 km | none returned |
| Alviso, Mayne School | 37.4245, -121.9670 | 0 at all six | 2 | 0.62 km | AE |
| Cedar Key, City Hall | 29.1364, -83.0320 | 0 at all six | 2 | 0.85 km | AE |
| Crisfield, library | 37.9852, -75.8544 | 0.1, 0.1, 0.2, 0.2, 0.3, 0.4 | 3 | its own square | AE |
| Gulfport, Casino | 27.7375, -82.7079 | 0 at all six | 1 | 4.66 km | VE |
| Longport, Borough Hall | 39.3120, -74.5273 | 0 at all six | 1 | 8.73 km | AE |
| Mystic Seaport | 41.3618, -71.9644 | 0 at all six | 1 | 6.78 km | AE |
| Naples, Tin City | 26.1413, -81.7905 | 0 at all six | 1 | 19.50 km | AE |
| New York, South Street Seaport | 40.7066, -74.0037 | 0 at all six | 1 | 3.03 km | AE |
| Boston, Old North Church | 42.3663, -71.0544 | 0 at all six | 1 | 5.39 km | none returned |
| New York, Chelsea Market | 40.7421, -74.0049 | 0 at all six | 1 | 6.41 km | none returned |
| Portland, Observatory | 43.6654, -70.2483 | 0 at all six | 1 | 5.79 km | none returned |
| San Diego, Santa Fe Depot | 32.7169, -117.1696 | 0 at all six | 1 | 4.52 km | none returned |
| San Francisco, Coit Tower | 37.8024, -122.4058 | 0 at all six | 2 | 1.14 km | none returned |
| San Francisco, Transamerica Pyramid | 37.7952, -122.4028 | 0 at all six | 1 | 1.93 km | none returned |
| Seattle, King Street Station | 47.5984, -122.3299 | 0 at all six | 1 | 1.71 km | none returned |

The points were chosen as test sites, so the table gives no rate. The benchmark also has cases held back for testing, which are not listed here. The table does not say why the two maps differ, or that a site floods. FEMA's zones were read between 18 and 26 December 2026 from a copy of its map dated October 2022, not from FEMA's own server. "None returned" means that this copy holds no zone at the point. The copy leaves out FEMA's areas of minimal flood hazard, open water and areas with no determination, so it can mean minimal hazard or not mapped. It does not mean that the point is safe.

Most site points in both tables are from OpenStreetMap, © OpenStreetMap contributors (ODbL), rounded to four decimals.

## 8. Reference: bands, impacts and limits, from the code

<!-- generated:start (npm run docs) -->

_Generated from the code of version 2.0.0. Edit src/hazards.js, src/screen.js or src/config.js, then run `npm run docs`._

### Scoring

Every hazard is scored on five bands: 1 Very low, 2 Low, 3 Medium, 4 High, 5 Very high. The overall score for an asset is its highest hazard score for that time horizon, leaving out two indicators, which are scored and shown but not counted: temperature rise (background warming) and sea level rise (where the site stands in the coastal flood map of that view, which coastal flooding already scores).

### Scenarios and horizons

Today uses each dataset's baseline (flood maps: JRC 90 m river maps (GloFAS v4 reanalysis; JRC does not state the years, and the reanalysis starts in 1979) with Aqueduct's change from its 1980 baseline for future views, so part of the change to 2030 may be counted twice, Aqueduct's 1980 climate where the 90 m maps are not used, and present-day sea level for coasts; climate indicators 1995-2014; cyclones 1980-2024; wildfire 2001-2020). Futures are 2030 (2020-2039), 2050 (2040-2059) and 2100 (2080-2099). SSP views use CMIP6 (SSP1-2.6, SSP2-4.5, SSP5-8.5, World Bank CCKP); RCP views use CMIP5 (RCP2.6, RCP4.5, RCP8.5, IPCC AR6 Atlas, median of 21 to 29 models, on a 2 degree grid) added to the same 1995-2014 baseline. Future flood maps exist only for RCP4.5 and RCP8.5, to 2080: SSP2-4.5 and SSP5-8.5 views use the matching RCP, SSP1-2.6 and RCP2.6 use RCP4.5, and 2100 uses 2080, for flooding and sea level rise alike. Where the CMIP5 dataset used here has no data (days above 30 C, heat index days, tropical nights, SPEI-12, sea level, fire weather), RCP views use the matching SSP (the same nominal forcing in 2100). Future cyclone damage scales STORM's one future run (SSP5-8.5, 2015-2050) by global warming, up to that run's own change and no further; RCP views use the matching SSP's warming. All of these are stand-ins: the card flags these. Temperature rise is the median of the climate models at the asset's location, measured from 1995-2014. It is not the IPCC's assessed global warming (AR6 Working Group I, Table 4.5), which puts 1995-2014 about 0.85 C above 1850-1900 for the world as a whole. The wettest 5 days are a multi-day total from global climate models, not a measure of short downpours. Research points to those increasing; this tool does not estimate that. The change in the wettest 5 days may read low: averaged over IPCC regions, the high scenario's change by 2100 is below the IPCC's lower bound for 4 C of warming in most of the 13 regions AFC tested, and the reason is not known. The highest scenario of the newest set (CMIP7) is expected to give less forcing than SSP5-8.5 (van Vuuren et al. 2026). A hazard can score lower under a higher scenario than under the next lower one for the same year: scores follow the data and are not put in order. Where that happens, a note says so in the asset's detail in the card, the Notes columns of the CSV and Excel files, and the hazard PDFs. IPCC AR6 projects "no discernible differences" in precipitation changes between SSPs in 2021-2040 (Working Group I, Chapter 4, page 556).

| Family | Scenarios | Horizons |
| --- | --- | --- |
| SSP (CMIP6) | SSP1-2.6 (low emissions), SSP2-4.5 (intermediate emissions), SSP5-8.5 (very high emissions) | 2030 (2020-2039), 2050 (2040-2059), 2100 (2080-2099) |
| RCP (CMIP5) | RCP2.6 (low emissions), RCP4.5 (intermediate emissions), RCP8.5 (very high emissions) | 2030 (2020-2039), 2050 (2040-2059), 2100 (2080-2099) |

### Hazards, bands and sources

| Hazard | Type | What is measured | 1 Very low | 2 Low | 3 Medium | 4 High | 5 Very high | Impact | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **River flooding** | acute | Depth of a 1-in-100-year (1% a year) river flood at the asset, 90 m grid (1 km where the 90 m map is not used) | Not in the mapped flood area and none within about 1 km (smaller rivers and streams are not mapped) | Flood area within about 1 km | Up to 0.5 m deep | 0.5 to 1.5 m deep | 1.5 m or deeper | Expected annual damage from depths at return periods of 2 to 1000 years (JRC depth-damage curves), after the local flood protection standard (FLOPROS); downtime from FEMA Hazus restoration times | JRC/CEMS global river flood hazard maps v2.1.2 (90 m, present climate) where the 90 m map is used, else WRI Aqueduct Floods v2 (1980 baseline); change to 2030, 2050 and 2080 under RCP4.5 and RCP8.5 from WRI Aqueduct Floods v2, median of five climate models |
| **Coastal flooding** | acute | Depth of a 1-in-100-year (1% a year) coastal flood at the asset, 1 km grid, read from the asset's square and those touching it | Not in the mapped flood area and none within about 1 km (the 1 km map can miss low built-up coasts) | Flood area within about 1 km | Up to 0.5 m deep | 0.5 to 1.5 m deep | 1.5 m or deeper | Expected annual damage from depths at return periods of 2 to 1000 years (JRC depth-damage curves), after the coastal protection standard where FLOPROS gives one (design or policy layers, for the area or within 0.75 degree; otherwise none); the figure without defences is in the card's asset detail, the Excel Impacts sheet and the coastal flood PDF; downtime from FEMA Hazus restoration times | WRI Aqueduct Floods v2: present-day sea level; 2030, 2050 and 2080 under RCP4.5 and RCP8.5 with median sea level rise and land subsidence |
| **Tropical cyclones** | acute | How often tropical cyclones passed within 100 km, 1980 to 2024 | Less than 1 tropical storm in 50 years | Tropical storms (34 kt+) at least once in 50 years | Hurricane-force (64 kt+) once in 33 years or more, or tropical storms every 5 years | Hurricane-force once in 10 years or more, or a major storm (96 kt+) once in 50 | Hurricane-force once in 4 years or more, or a major storm once in 20 | Expected annual damage from STORM wind speeds at return periods of 10 to 1000 years and the Emanuel wind damage curve with Eberenz et al. regional calibration; downtime from FEMA Hazus hurricane recovery times | NOAA IBTrACS v04r01 best tracks, 1980 to 2024 (score); STORM synthetic cyclone winds (damage), future winds scaled from STORM's high-emissions 2015-2050 run by global warming, up to STORM's own change and held there |
| **Wildfire** | acute | Average share of the land within about 25 km (the 2 x 2 GFED5 0.25 degree cells round the square, about 0.5 degree) burnt each year by non-agricultural fires, 2001 to 2020 | Almost no fire recorded | 0.05% to 0.5% a year, or fires in 8 of 20 years | 0.5% to 1.5% a year | 1.5% to 5% a year | 5% a year or more | Expected annual damage = chance of burning a year x 11% loss given fire (an AFC screening assumption). The chance is the burnt share of the land within about 25 km, damped where people live densely (x 1 / (1 + people per km2 / 300)), and scaled in future by the change in fire weather days (capped at 3 times); downtime from the Hazus recovery curve | GFED5 burned area (Chen et al. 2023); fire weather days from the Canadian Fire Weather Index in 14-16 CMIP6 models (Quilcaille et al. 2023). Future scores go up one band where fire weather days rise by half or more |
| **Extreme heat** | acute | Days a year above 35 C, or with a heat index of 39 C or more (humid heat), whichever is higher | Fewer than 2 days | 2 to 9 days | 10 to 29 days | 30 to 59 days | 60 days or more | Working days lost a year from the Foster et al. (2021) work capacity curve, which AFC uses for moderate work and shifts for light and heavy work, leaving out work in air-conditioned space | World Bank Climate Change Knowledge Portal, CMIP6 ensemble median (0.25 degree); CMIP5 days above 35 and 40 C from the IPCC AR6 Atlas for RCPs |
| **Temperature rise** | chronic | Rise in mean annual temperature from 1995-2014 | Under 1.0 C | 1.0 to 1.4 C | 1.5 to 1.9 C | 2.0 to 2.4 C | 2.5 C or more | Shown as a change; not counted in the overall score and not converted to money | World Bank CCKP CMIP6 ensemble median (SSP); IPCC AR6 Atlas CMIP5 median of 21 to 29 models (RCP) |
| **Changing rainfall** | chronic | Change in annual rainfall (wetter or drier) or in the wettest 5 days of the year, from 1995-2014; the larger counts | Under 5% | 5% to 9% | 10% to 19% | 20% to 29% | 30% or more | Shown as a change; not converted to money | World Bank CCKP CMIP6 ensemble median (SSP); IPCC AR6 Atlas CMIP5 (RCP): annual precipitation and Rx5day |
| **Drying and drought** | chronic | Fall in the SPEI-12 drought index from 1995-2014 (negative means drier), with the longest dry spell | No drying (less than 0.1) | 0.1 to 0.29 | 0.3 to 0.49 | 0.5 to 0.79 | 0.8 or more | Shown as a change; not converted to money | World Bank CCKP CMIP6 SPEI-12 and longest dry spell; CMIP5 has no open SPEI, so RCP views use the matching SSP's SPEI with CMIP5 dry spells |
| **Sea level rise** | chronic | Whether the asset, or land near it, is in the 1-in-100-year coastal flood area once sea level rise is added, with local sea level rise | No coastal flooding mapped within about 10 km | Coastal flood area within about 10 km | Coastal flood area within about 1 km | Asset in the coastal flood area | Asset 1 m or deeper in the coastal flood area | Shown for information; not counted in the overall score and not converted to money | WRI Aqueduct Floods v2 coastal maps; local sea level change from the NASA / IPCC AR6 regional projections (World Bank CCKP) |

### Impacts

Impacts are expected annual figures. Damage: flood depths at return periods of 2 to 1000 years through the JRC depth-damage curves for the asset's occupancy and continent (40% of a building treated as undamageable), after the local flood protection standards (FLOPROS river layer; coastal where its design or policy layers give one for the area or within 0.75 degree), with the figure without defences in the card, Excel and the flood PDFs; cyclone winds at return periods of 10 to 1000 years (STORM) through the Emanuel wind curve with Eberenz et al. regional calibration; wildfire as the chance of burning a year (damped in densely populated places) times an assumed 11% loss given fire. Disruption: downtime days from FEMA Hazus full restoration times for floods (repair, drying out, inspections and permits, waiting for a contractor, and hazardous materials where Hazus counts them) and recovery times for wind and fire, and working days lost to heat from the Foster et al. work capacity curve, which AFC uses for moderate work (warehouses, assumed 25% air-conditioned, and industry, 50%) and shifts for light work (offices, retail, hotels, hospitals, clinics and data centres, 90%) and heavy outdoor work (agriculture). Operations lost = downtime days net of Hazus output recapture (none for data centres: AFC's judgement, as a data centre's lost hours of service are not made up later) / 365 + heat days lost / 250 x 40% (a typical labour share of revenue). Flood downtime is the time to full restoration, not days closed: a building may be used, or trade, before then, and operations lost still counts every one of those days, net of recapture. Days affected by a flood count only the days the water is assumed to stay (3 for rivers, 1 for coasts), times the yearly chance of a flood.

### Value at risk

Value at risk: expected annual damage x asset value, plus operations lost x annual revenue where a revenue column is given. It covers the asset's own damage and lost operations only: losses at suppliers, customers, utilities or other sites are left out. Present value to 2050 and to 2100 sums the expected annual losses from 2026, interpolated between today, 2030, 2050 and 2100 (2090 mid-point) and discounted at the HM Treasury Green Book declining rate (3% a year for years 1 to 30, 2.5% for years 31 to 75); damage over a horizon is capped at the asset's value. That total includes the loss the asset already faces at today's climate. The climate change part is the total minus what today's annual loss would add up to over the same years; the files also give the sums undiscounted. The climate change part is measured from each dataset's baseline (1980 for the flood maps), so it includes change that has already happened, and for coastal flooding it also includes the land subsidence in the future maps. The 1-in-100 event damage is the damage at the 1-in-100-year river or coastal flood depth, or cyclone wind, at the asset (after flood protection), for the worst of those hazards: a single severe event, not an annual average; it leaves out wildfire and heat, and it is not added across hazards or assets. The 1-in-200 event damage is the same figure at 1 in 200 years, given in the files to two significant figures and never below the 1-in-100 figure beside it. The 1 km flood maps have no 200-year map, so there the depth is read between the 100 and 1000-year maps and is less certain. A flood damage of 0 in either figure can mean that the map is dry at the asset, or that the protection standard is that return period or higher; it does not mean the asset cannot flood. A flood event rarer than the protection standard is counted as if the defences were not there, and the standard is one figure for a region. Each is one event at one asset, not a forecast, and not a portfolio's 1-in-100 or 1-in-200 loss. Portfolio figures are simple sums; they do not allow for one event hitting several assets.

### Limits

- Indicative screening for portfolio prioritisation, of the kind used in TCFD and ISSB (IFRS S2) disclosures. It is not a site-specific risk assessment, a flood risk assessment or a valuation.
- Each asset is a single point. Flood maps are on a 90 m grid for rivers (1 km where it is not used) and a 1 km grid for coasts, and climate indicators on a 25 km grid, so local features (defences, drainage, ground levels, building design) are not represented.
- River and coastal flood maps show depths without local defences, and the flood scores use those depths. FLOPROS protection standards lower only the flood damage, downtime, days affected and value at risk: for rivers, the recorded design or policy standard, else in most places one modelled from national income and flood risk; for coasts, the higher of the recorded design and policy standards, each at the top of its published range, else the highest among the nearest recorded areas within 0.75 degree (about 80 km), else none (which can mean no record rather than no defences). On coasts, taking the top of the range, the higher standard and the highest neighbour each lean towards lower damage. Surface water (pluvial) flooding and groundwater are not included, so an asset outside the mapped flood areas can still flood. In every future view the protection standard stays at today's return period, which assumes defences are raised as floods grow; where floods grow, defences kept at today's height would give higher future damage than shown. Damage counts nothing up to the protection standard and the full mapped depth beyond it, so an overtopped defence that still holds back water is counted as absent. A preprint finds that, against a hydraulic model, this overstates flooding, most just above the design level (Lasch et al. 2026: mainly flooded urban area, not damage). For rivers in Europe FLOPROS can be optimistic, which would make damage too low: it gives 100 years for England outside London, while the Environment Agency's own standards for England average 30 by dike length (Paprotny et al. 2025). That study's model gives damaging flooding somewhere in a region about once every 22 years on average, against 186 in FLOPROS; this is not a design standard or the chance at one site, its skill is moderate and it covers Europe only. Neither effect has been sized.
- Small rivers and streams are not in the river flood maps. The 90 m map (JRC) models only rivers that drain more than 500 km2, and the 1 km map (WRI Aqueduct), used where the 90 m map is not, floods land only from rivers above a size threshold, so a Very low river flood score can mean the nearby river is not modelled, not that it cannot flood. For scale, a finer global model (SFINCS, 30 m terrain) found on average 42% of the observed flooded pixels in basins with an upstream area under 50 km2, against 62% at 1,000 km2 or more (Sadana et al. 2026). It includes many of these rivers and the engine's maps do not, so they are likely to find less; their own figure has not been measured. Google's Earth Engine data catalogue advises that the 1 km maps are not suitable for property-level flood mapping, for flat lowland rivers (the simplified method leaves out backwater) or for assessing the effect of bridges, levees and weirs. Where the 1 km river map has no value at a point (on water or at the shore) and no flood is mapped within about 1 km, the river score is Very low by default and its text says there is no river flood data. Today's river map and the future river maps come from different model runs, so a change from Today to a future view mixes the change of run with the change in climate, and a fall is not to be read as less risk from the climate. Where a future view reads lower in depth, score or damage (to 3 decimals of a percent), the asset's detail in the card, the CSV and Excel files and the hazard PDFs say so. Global river flood maps often disagree on where floods reach, so another map may differ here: check the national or local flood map.
- Coastal flood maps use modelled extreme sea levels on a global 1 km terrain model and leave out waves. Today's coastal map includes no land subsidence; the 2030, 2050 and 2080 maps add subsidence modelled from groundwater extraction, not measured, so a coastal city sinking faster than modelled can flood sooner and deeper than shown. A Very low coastal flood score means only that the 1 km map shows no 1-in-100-year flood at the point or within about 1 km, or has no value there, as over water. It does not mean that the site cannot flood. The map is dry at points in Miami, Galveston, Annapolis and Norfolk that FEMA's flood map puts in the 1% a year flood area (Zone AE). A wet square can also be too shallow: at some places on the English coast it reads about 2 m or more below the depth that the Environment Agency's 1-in-100-year sea level gives at the same ground height. A mapped depth of more than 1 cm and under 15 cm is stored as 0.1 m. A depth read as 0.1 m scores Medium, but deeper water in the squares touching the asset's can make the score higher. Section 7 of AFC's methodology lists the points checked. The cause is not known. The sea level rise score reads the same map. Where the asset's square is wet in the 1-in-100-year map, the depth read at the asset is the mean of the wet squares among it and the eight touching it. Check the national or local flood map.
- The local sea level rise figure is the median of the IPCC AR6 projections. It includes long-term land motion as one constant rate at each place, estimated from tide gauges, so fast local sinking, for example where groundwater is pumped, can be missing and the rise there can be greater than shown. The sea level rise score does not use this figure: it comes from the coastal flood maps, whose subsidence is modelled separately. The figure is a smoothed value from a 1 degree grid, so it need not equal the IPCC's value at the nearest tide gauge. The coastal flood maps were made with an earlier sea level projection, as their method paper describes, so the mapped depth does not follow from this figure. The metres do not show how much more often an extreme sea level will be reached; how much high waters vary there matters too.
- Wind covers tropical cyclones only. Extratropical windstorms, such as the European winter storms that are a major cause of insurance losses, are not modelled, so a Very low tropical cyclone score says nothing about wind risk in Europe or at other high latitudes.
- Climate projections are the median of the model ensemble; individual models and years vary widely around it.
- Damage and disruption use generic published curves by asset type (wildfire: an assumed loss rate), not the building's design, contents or insurance. Flood damage assumes no raised floor, 40% of the value never damaged, and defences that hold to their standard (methodology, section 5); a breach or failure in a smaller flood is not counted. Results are orders of magnitude for comparing assets, not loss estimates.
- Temperature rise, rainfall change and drought are scored as changes from 1995-2014. Sea level rise is scored by where the site stands in the coastal flood map of that view, with the local rise beside it for information; it is not a score of the change, and it is not counted in the overall score, because coastal flooding already scores the same map. None of the four is converted into money, apart from their effect on flooding and heat.
- The wildfire score rests on how much of the land round the site burns in a year, not on how often buildings burn. Summed over the eastern United States (the Midwest, Northeast and Southeast) and the Southern Great Plains (Kansas, Oklahoma and Texas), the wildfire damage figure is far above recorded building losses. Planned burning, which the figure counts, is a likely reason in the east (methodology, section 7).
- Today's count of days above 35 C is the median of climate models on squares of about 25 km, not a weather station's record, and it can be lower than a station in the square records. ERA5, a global weather reanalysis on squares of similar size, counts no days above 35 C at Mumbai airport, where the weather station does record them (Rasmussen 2026); the engine's square there, which is mostly sea, also reads 0. At ten hot United States stations chosen as test sites, the engine's count lies between the station's days at or above 37.8 C and its days at or above 32.2 C, which is a wide allowance. AFC's checks at other stations are not published yet. Why a count reads low is not known, and not every count does. So a Very low or Low heat score does not show that days above 35 C are rare at the site: check the national weather service's station record.
- Damage, downtime and value at risk are the asset's own: losses at suppliers, customers, utilities or other sites, or from a cut access road, power or water supply, are left out.
- Hazards not screened include hail, extreme cold, landslides, ground movement under the building (shrink-swell clay, mining, sinkholes), surface water and groundwater flooding, and extratropical windstorms: the scores say nothing about them.
- Working days lost to heat count people's lost working time only: equipment that stops or runs below its rating in heat, and power output lost to warm cooling water or low water, are not counted. For power stations, data centres, substations and process plant, the figure is not a measure of the heat risk to the equipment.

### Attribution

Flood depths: WRI Aqueduct Floods Hazard Maps v2 (Ward et al. 2020), CC BY 4.0. River flood depths today, where the 90 m map is used: Baugh et al. (2024), JRC, Copernicus Emergency Management Service, CC BY 4.0, modified. Flood protection: FLOPROS (Scussolini et al. 2016), CC BY 3.0. Climate indicators: World Bank Climate Change Knowledge Portal, CMIP6 0.25 degree ensemble (CC BY 4.0), and the IPCC AR6 Interactive Atlas CMIP5 dataset (Iturbide et al. 2022), CC BY 4.0. Tropical cyclones: NOAA NCEI IBTrACS v04r01 (Knapp et al. 2010), public domain; STORM wind speed return periods (Bloemendaal et al. 2020, 2022), CC0. Wildfire: GFED5 burned area (Chen et al. 2023), CC BY 4.0; fire weather days from Quilcaille et al. (2023), CC BY 4.0; population density from GPW v4 rev 11 (CIESIN) via World Bank CCKP, CC BY 4.0. Sea level: IPCC AR6 sea level projections (Fox-Kemper et al. 2021, doi:10.1017/9781009157896.011; Garner et al. 2021, doi:10.5281/zenodo.5914709; Kopp et al. 2023, doi:10.5194/gmd-16-7461-2023), via the NASA Sea Level Projection Tool and World Bank CCKP, CC BY 4.0. Damage and disruption: JRC global flood depth-damage functions (Huizinga et al. 2017, European Commission, CC BY 4.0, rescaled by AFC); FEMA Hazus flood and hurricane technical manuals; Emanuel (2011) and Eberenz et al. (2021) wind impact functions (CC BY 4.0); Foster et al. (2021) work capacity function (CC BY 4.0). Address search © OpenStreetMap contributors (ODbL), via Nominatim. Country boundaries: Natural Earth (public domain).

<!-- generated:end -->

## References

- Aerts, J. P. M., Uhlemann-Elmer, S., Eilander, D. and Ward, P. J. (2020) Comparison of estimates of global flood models for flood hazard and exposed gross domestic product: a China case study. *Natural Hazards and Earth System Sciences* 20, 3245-3260. doi:10.5194/nhess-20-3245-2020.
- Avanzi, B., Li, Z., Taylor, G. and Wong, B. (2026) Refining vulnerability assessment in flood catastrophe models with deep distributional regression. Preprint, not peer reviewed. arXiv:2612.36566.
- Baugh, C., Colonese, J., D'Angelo, C., Dottori, F., Neal, J., Prudhomme, C. and Salamon, P. (2024) Global river flood hazard maps, version 2.1.2. European Commission, Joint Research Centre. http://data.europa.eu/89h/jrc-floods-floodmapgl_rp50y-tif (CC BY 4.0). The v2 method is described in the dataset's README, CHANGELOG and the CEMS wiki (https://confluence.ecmwf.int/display/CEMS/CEMS-Flood+flood+inundation+maps).
- Baxter International (2025) Baxter Reports Fourth-Quarter and Full-Year 2024 Results, 20 February 2025, North Cove plant (read 31 December 2026). Cited for comparison in section 5; not used by the engine. https://www.baxter.com/news-insights/baxter-reports-fourth-quarter-full-year-2024-results.
- Bernhofen, M. V. et al. (2021) Global flood exposure from different sized rivers. *Natural Hazards and Earth System Sciences* 21, 2829-2847. doi:10.5194/nhess-21-2829-2021.
- Bloemendaal, N. et al. (2020a) Generation of a global synthetic tropical cyclone hazard dataset using STORM. *Scientific Data* 7, 40. doi:10.1038/s41597-020-0381-2. Data: doi:10.4121/12705164 and doi:10.4121/14510817.v3 (CC0).
- Bloemendaal, N., de Moel, H., Muis, S., Haigh, I. D. and Aerts, J. C. J. H. (2020b) Estimation of global tropical cyclone wind speed probabilities using the STORM dataset. *Scientific Data* 7, 377. doi:10.1038/s41597-020-00720-x (CC BY 4.0).
- Bloemendaal, N. et al. (2022) A globally consistent local-scale assessment of future tropical cyclone risk. *Science Advances* 8, eabm8438. doi:10.1126/sciadv.abm8438.
- Bloemendaal, N. and Koks, E. E. (2022) Current and Future Tropical Cyclone Wind Risk in the Small Island Developing States. In: Collins, J. M. and Done, J. M. (eds) *Hurricane Risk in a Changing Climate*, Hurricane Risk 2, 121-142. Springer. doi:10.1007/978-3-031-08568-0_6.
- Board of Governors of the Federal Reserve System (2024) Pilot Climate Scenario Analysis Exercise, physical risk module. https://www.federalreserve.gov/publications/2024-may-pilot-climate-scenario-analysis-physical-risk-module.htm.
- Bressan, G., Đuranović, A., Monasterolo, I. and Battiston, S. (2024) Asset-level assessment of climate physical risk matters for adaptation finance. *Nature Communications* 15, 5371. doi:10.1038/s41467-024-48820-1.
- Brimicombe, C. et al. (2023) Wet Bulb Globe Temperature: indicating extreme heat risk on a global grid. *GeoHealth* 7(2), e2022GH000701. doi:10.1029/2022GH000701.
- Chen, Y. et al. (2023) Multi-decadal trends and variability in burned area from the fifth version of the Global Fire Emissions Database (GFED5). *Earth System Science Data* 15, 5227-5259. doi:10.5194/essd-15-5227-2023. Data: doi:10.5281/zenodo.7668424 (CC BY 4.0).
- CIESIN (2018) Gridded Population of the World, Version 4 (GPW v4), Population Density, Revision 11. NASA SEDAC. doi:10.7927/H49C6VHW.
- CLIMADA Petals, `climada_petals/hazard/rf_glofas/transform_ops.py`, function `apply_flopros` (main branch, read 20 December 2026). https://github.com/CLIMADA-project/climada_petals/blob/main/climada_petals/hazard/rf_glofas/transform_ops.py.
- Coffel, E. D. and Mankin, J. S. (2021) Thermal power generation is disadvantaged in a warming world. *Environmental Research Letters* 16, 024043. doi:10.1088/1748-9326/abd4a8.
- Cunningham, C. X. et al. (2025) Climate-linked escalation of societally disastrous wildfires. *Science*. doi:10.1126/science.adr5127.
- CVR Energy (2013) Annual report on Form 10-K for the year ended 31 December 2012, Item 1A, Coffeyville refinery and nitrogen fertiliser plant (read 31 December 2026). Cited for comparison in section 5; not used by the engine. https://www.sec.gov/Archives/edgar/data/1376139/000104746913002747/a2213643z10-k.htm.
- Dijkstra, L. et al. (2021) Applying the Degree of Urbanisation to the globe: A new harmonised definition reveals a different picture of global urbanisation. *Journal of Urban Economics* 125, 103312. doi:10.1016/j.jue.2020.103312.
- Doblas-Reyes, F. J. et al. (2021) Linking Global to Regional Climate Change. In: *Climate Change 2021: The Physical Science Basis* (IPCC AR6 WG1), Chapter 10, 1363-1512. Cambridge University Press. doi:10.1017/9781009157896.012.
- Dottori, F., Salamon, P., Bianchi, A., Alfieri, L., Hirpa, F. A. and Feyen, L. (2016) Development and evaluation of a framework for global flood hazard mapping. *Advances in Water Resources* 94, 87-102. doi:10.1016/j.advwatres.2016.05.002. The method paper of version 1 of the JRC maps; version 2 is not yet published (its paper is "under preparation", README R01).
- Dullaart, J. C. M. et al. (2021) Accounting for tropical cyclones more than doubles the global population exposed to low-probability coastal flooding. *Communications Earth & Environment* 2, 135. doi:10.1038/s43247-021-00204-9.
- Eberenz, S., Stocker, D., Röösli, T. and Bresch, D. N. (2020) Asset exposure data for global physical risk assessment. *Earth System Science Data* 12, 817-833. doi:10.5194/essd-12-817-2020.
- Eberenz, S., Lüthi, S. and Bresch, D. N. (2021) Regional tropical cyclone impact functions for globally consistent risk assessments. *Natural Hazards and Earth System Sciences* 21, 393-415. doi:10.5194/nhess-21-393-2021.
- Emanuel, K. (2011) Global warming effects on U.S. hurricane damage. *Weather, Climate, and Society* 3, 261-268. doi:10.1175/WCAS-D-11-00007.1.
- Endendijk, T., Botzen, W. J. W., de Moel, H., Aerts, J. C. J. H., Duijndam, S. J., Slager, K., Kolen, B. and Kok, M. (2023) Experience From the 2021 Floods in the Netherlands: Household Survey Results on Impacts and Responses. *Journal of Coastal and Riverine Flood Risk* 2, paper 9. doi:10.59490/jcrfr.2023.0009.
- Environment Agency (2019) Coastal Design Sea Levels: Coastal Flood Boundary Extreme Sea Levels (2018). Open Government Licence v3.0. https://www.data.gov.uk/dataset/coastal-design-sea-levels-coastal-flood-boundary-extreme-sea-levels-2018 (page opened 26 December 2026).
- Environment Agency (2022) LIDAR Composite Digital Terrain Model (DTM), 1 m. Open Government Licence v3.0. https://environment.data.gov.uk/dataset/13787b9a-26a4-4775-8523-806d13af58fc (page opened 26 December 2026).
- FEMA (2022) National Flood Hazard Layer, data of October 2022 (zones read between 18 and 26 December 2026). https://www.fema.gov/flood-maps/national-flood-hazard-layer.
- FEMA, Hazus Flood Model Technical Manual 2.1. https://www.fema.gov/sites/default/files/2020-09/fema_hazus_flood-model_technical-manual_2.1.pdf.
- FEMA, Hazus Hurricane Model Technical Manual 4.2.3 (Hazus 4.2 Service Pack 3, March 2021). https://www.fema.gov/sites/default/files/documents/fema_hazus-hurricane-technical-manual-4.2.3_0.pdf (opened 11 December 2026; on 27 December 2026 FEMA's documentation pages listed other editions only).
- Flynn, R. H. (2008) Flood of April 2007 in New Hampshire. U.S. Geological Survey Scientific Investigations Report 2008-5120. doi:10.3133/sir20085120.
- Foster, J., Smallcombe, J. W., Hodder, S., Jay, O., Flouris, A. D., Nybo, L. and Havenith, G. (2021) An advanced empirical model for quantifying the impact of heat and climate change on human physical work capacity. *International Journal of Biometeorology* 65, 1215-1229. doi:10.1007/s00484-021-02105-0.
- Fox-Kemper, B. et al. (2021) Ocean, Cryosphere and Sea Level Change. In: *Climate Change 2021: The Physical Science Basis* (IPCC AR6 WG1), Chapter 9, 1211-1362. Cambridge University Press. doi:10.1017/9781009157896.011.
- Frederikse, T. et al. (2020) Antarctic Ice Sheet and emission scenario controls on 21st-century extreme sea-level changes. *Nature Communications* 11, 390. doi:10.1038/s41467-019-14049-6.
- Garner, G. G. et al. (2021) IPCC AR6 Sea Level Projections, version 20210809. Zenodo. doi:10.5281/zenodo.5914709.
- GARP Risk Institute (2025) Comparing climate risk, on the CFRF benchmark of 13 vendors. https://www.garp.org/risk-intelligence/sustainability-climate/comparing-climate-risk-251023.
- Google Earth Engine Data Catalog (2026) WRI Aqueduct Floods Hazard Maps Version 2, "Google Earth Engine team recommendation" (accessed 17 December 2026). https://developers.google.com/earth-engine/datasets/catalog/WRI_Aqueduct_Flood_Hazard_Maps_V2.
- Guntu, R., Samprogna Mohor, G., Thieken, A. H., Müller, M. and Kreibich, H. (2026) Deciphering the drivers of direct and indirect damages to companies from an unprecedented flood event: A data-driven, multivariate probabilistic approach. *Natural Hazards and Earth System Sciences* 26, 163-186. doi:10.5194/nhess-26-163-2026.
- Hall, T. M. (2024) Amplification factors for extreme sea level frequency have problematic features as a metric of coastal hazard. *Environmental Research Communications* 6, 051002. doi:10.1088/2515-7620/ad431e.
- Hermans, T., Garner, G., Kopp, R. and Slangen, A. (2023) Chapter 9 of the Working Group I Contribution to the IPCC Sixth Assessment Report - data for Figure 9.32 (v20220721). NERC EDS Centre for Environmental Data Analysis. doi:10.5285/6b33327d0d0d4bcca872b431279086db. CC BY 4.0. https://catalogue.ceda.ac.uk/uuid/6b33327d0d0d4bcca872b431279086db/. To be cited with Fox-Kemper et al. (2021). AFC read the values on 27 December 2026 in the text table `facts_esl_af_allow_ssp245_2100.txt` of https://github.com/IPCC-WG1/Chapter-9, not in the archive's own files.
- HM Treasury (2026) Green Book Discount Rate Review: HM Treasury response, Box 1.A (updated 28 October 2026). https://www.gov.uk/government/publications/green-book-discount-rate-review-2026/green-book-discount-rate-review-hm-treasury-response. Crown copyright, Open Government Licence v3.0.
- HM Treasury (2026) Green Book supplementary guidance: discounting. HM Treasury, October 2026, ISBN 978-1-918417-98-2. https://www.gov.uk/government/publications/green-book-supplementary-guidance-discounting. Chapter 3 (paragraphs 3.8, 3.9 and 3.12) and Annex A (Discount factors), the factors for years 0 to 125. Crown copyright, Open Government Licence v3.0.
- Huizinga, J., de Moel, H. and Szewczyk, W. (2017) Global flood depth-damage functions. JRC Technical Report, European Commission. doi:10.2760/16510.
- Insee (2026) Coup de frein en 2024 pour l'économie de Mayotte, avec une croissance du PIB de 5,8 %. *Insee Flash Mayotte* 218, November 2026 (GDP of 2024, provisional; read 28 December 2026). https://www.insee.fr/fr/statistiques/9125264.
- Insee (2026) L'essentiel sur… La Réunion, 20 October 2026 (GDP of 2024, provisional; read 28 December 2026). https://www.insee.fr/fr/statistiques/4482473.
- JRC (2017) Global flood depth-damage functions: database, `copy_of_global_flood_depth-damage_functions__30102017.xlsx`. JRC Publications Repository, record JRC105688. https://publications.jrc.ec.europa.eu/repository/bitstream/JRC105688/copy_of_global_flood_depth-damage_functions__30102017.xlsx. The source of the flood curve points; read by AFC in December 2026 and checked against the CLIMADA Petals and OS-Climate physrisk copies (section 5).
- Instituto de Física de Cantabria (2022) IPCC-WGI AR6 Interactive Atlas Dataset, version 2 final. DIGITAL.CSIC. doi:10.20350/digitalCSIC/15490. Iturbide, M. et al. (2022) *Scientific Data* 9, 629. doi:10.1038/s41597-022-01739-y.
- ISO/IEC 29500-1, sections 18.8.30 and 18.8.31, on the text of a spreadsheet's number formats, as printed in Microsoft's Open XML SDK pages (first edition, 2008; read 27 December 2026). https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.spreadsheet.numberingformat and https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.spreadsheet.numberingformats?view=openxml-3.0.1.
- ISPE (2026) Crisis Management and Partnership with US Food and Drug Administration (US FDA): North Cove's Recovery After Hurricane Helene. iSpeak blog, 11 March 2026 (read 31 December 2026). Cited for a flood depth in section 5; not used by the engine. https://ispe.org/pharmaceutical-engineering/ispeak/crisis-management-and-partnership-us-food-and-drug-administration.
- Iturbide, M. et al. (2020) An update of IPCC climate reference regions for subcontinental analysis of climate model data: definition and aggregated datasets. *Earth System Science Data* 12, 2959-2970. doi:10.5194/essd-12-2959-2020.
- Jongman, B. et al. (2012) Comparative flood damage model assessment: towards a European approach. *Natural Hazards and Earth System Sciences* 12, 3733-3752. doi:10.5194/nhess-12-3733-2012. Cited in section 5; not used by the engine.
- Kahana, R. et al. (2024) Future precipitation projections for Brazil and tropical South America from a convection-permitting climate simulation. *Frontiers in Climate* 6, 1419704. doi:10.3389/fclim.2024.1419704.
- Kendon, E. J. et al. (2019) Enhanced future changes in wet and dry extremes over Africa at convection-permitting scale. *Nature Communications* 10, 1794. doi:10.1038/s41467-019-09776-9.
- Kimura, Y., Hirabayashi, Y., Kita, Y., Zhou, X. and Yamazaki, D. (2023) Methodology for constructing a flood-hazard map for a future climate. *Hydrology and Earth System Sciences* 27, 1627-1644. doi:10.5194/hess-27-1627-2023.
- Knapp, K. R. et al. (2010) The International Best Track Archive for Climate Stewardship (IBTrACS). *Bulletin of the American Meteorological Society* 91, 363-376. doi:10.1175/2009BAMS2755.1. Data: doi:10.25921/82ty-9e16.
- Kong, Q. and Huber, M. (2024) A new, zero-iteration analytic implementation of wet-bulb globe temperature: development, validation, and comparison with other methods. *GeoHealth* 8(10), e2024GH001068. doi:10.1029/2024GH001068.
- Kopp, R. E. et al. (2023) The Framework for Assessing Changes To Sea-level (FACTS) v1.0. *Geoscientific Model Development* 16, 7461-7489. doi:10.5194/gmd-16-7461-2023.
- Kramer, H. A., Mockrin, M. H., Alexandre, P. M., Stewart, S. I. and Radeloff, V. C. (2018) Where wildfires destroy buildings in the US relative to the wildland-urban interface and national fire outreach programs. *International Journal of Wildland Fire* 27, 329-341. doi:10.1071/WF17135. Cited for comparison in section 5; not used by the engine.
- Kuroda, N., Kajitani, Y. and Tatano, H. (2022) Estimating fragility curves for asset damage in business sector caused by a flood disaster: a case of the heavy rain event of July 2018 in Japan. *Journal of JSCE* 10, 494-505. doi:10.2208/journalofjsce.10.1_494. Cited in section 5; not used by the engine.
- Lancet Countdown (2026) Indicator 1.1.3.2, change in labour capacity (work hours lost): methods (read 22 December 2026). https://github.com/Lancet-Countdown/Lancet-Countdown-2026, folder WG1.
- Lasch, K. G. et al. (2026) Evaluating model-based approaches for assessing the effectiveness of adaptation to compound flooding in river deltas. *EGUsphere* preprint. doi:10.5194/egusphere-2026-7758.
- Lee, J.-Y. et al. (2021) Future Global Climate: Scenario-Based Projections and Near-Term Information. IPCC AR6 Working Group I, Chapter 4. doi:10.1017/9781009157896.006.
- Lindersson, S., Brandimarte, L., Mård, J. and Di Baldassarre, G. (2021) Global riverine flood risk - how do hydrogeomorphic floodplain maps compare to flood hazard maps? *Natural Hazards and Earth System Sciences* 21, 2921-2948. doi:10.5194/nhess-21-2921-2021.
- Lopes, F. M., Dutra, E. and Boussetta, S. (2024) Evaluation of Daily Temperature Extremes in the ECMWF Operational Weather Forecasts and ERA5 Reanalysis. *Atmosphere* 15, 93. doi:10.3390/atmos15010093.
- McCall, J., Macknick, J. and Hillman, D. (2016) Water-Related Power Plant Curtailments: An Overview of Incidents and Contributing Factors. National Renewable Energy Laboratory, NREL/TP-6A20-67084. doi:10.2172/1338176.
- McConnell, K. et al. (2026) Urban areas in the United States experience substantial wildfire impacts. *Communications Earth & Environment* 7, 352. doi:10.1038/s43247-026-03336-y.
- Meteo-France (2025) Le cyclone Garance a frappé La Réunion, 7 March 2025, updated 29 July 2026 (read 28 December 2026). https://meteofrance.com/actualites/le-cyclone-garance-a-frappe-la-reunion.
- Meteo Paris (2024) Chido : le pire cyclone connu à Mayotte depuis un siècle, updated 14 December 2024 (read 28 December 2026). https://www.meteo-paris.com/actualites/chido-le-pire-cyclone-connu-a-mayotte-depuis-un-siecle.
- Murphy Oil Corporation (2007) Annual report on Form 10-K for the year ended 31 December 2006, Items 1, 1A and 7, Meraux refinery (read 31 December 2026). Cited for comparison in section 5; not used by the engine. https://www.sec.gov/Archives/edgar/data/0000717423/000119312507044355/d10k.htm.
- New South Wales Government (2023) Iconic Lismore ice cream factory reopens, media release, 29 November 2023 (read 31 December 2026). Cited for comparison in section 5; not used by the engine. https://www.nsw.gov.au/media-releases/iconic-lismore-ice-cream-factory-reopens.
- NOAA National Centers for Environmental Information (2021) U.S. Annual/Seasonal Climate Normals (1991-2020). doi:10.25921/4ek7-fk11.
- Nominatim manual, "Search queries" (read 1 January 2027). https://nominatim.org/release-docs/latest/api/Search/. The 40 matches in section 2.
- Nominatim, `src/nominatim_api/v1/server_glue.py` and `src/nominatim_api/search/db_searches/address_search.py` (master branch, read 1 January 2027). https://github.com/osm-search/Nominatim. The 50 pieces in section 2.
- Nominatim manual, "Place Ranking" (read 31 December 2026 and 1 January 2027). https://nominatim.org/release-docs/latest/customize/Ranking/. The 15 km and the ranks of streets and house numbers in section 2.
- Nominatim, `settings/address-levels.json` (master branch, read 1 January 2027). https://github.com/osm-search/Nominatim/blob/master/settings/address-levels.json. The ranks of a town square and of an estate in section 2.
- Paprotny, D., 't Hart, C. M. P. and Morales-Nápoles, O. (2025) Evolution of flood protection levels and flood vulnerability in Europe since 1950 estimated with vine-copula models. *Natural Hazards* 121, 6155-6184. doi:10.1007/s11069-024-07039-5.
- Parsons, K. (2013) Occupational health impacts of climate change: current and future ISO standards for the assessment of heat stress. *Industrial Health* 51, 86-100. doi:10.2486/indhealth.2012-0165.
- Parsons, L. A. et al. (2021) Increased labor losses and decreased adaptation potential in a warmer world. *Nature Communications* 12, 7286. doi:10.1038/s41467-021-27328-y.
- Pianosi, F. et al. (2026) Towards global sensitivity analysis of large-scale flood loss models. *Natural Hazards and Earth System Sciences* 26, 1727-1743. doi:10.5194/nhess-26-1727-2026. Cited in section 5; not used by the engine.
- Pronk, M. et al. (2024) DeltaDTM: A global coastal digital terrain model. *Scientific Data* 11, 273. doi:10.1038/s41597-024-03091-9.
- Quilcaille, Y. et al. (2023) Fire weather index data under historical and shared socioeconomic pathway projections in CMIP6 from 1850 to 2100. *Earth System Science Data* 15, 2153-2177. doi:10.5194/essd-15-2153-2023. Data: doi:10.3929/ethz-b-000583391.
- Rasmussen, D. J. (2026) Multivariate bias correction of ERA5 using in-situ observations for planning and engineering. *Environmental Research: Climate* 5, 025026. doi:10.1088/2752-5295/ae63ee.
- Rasmussen, D. J. et al. (2022) Popular extreme sea level metrics can better communicate impacts. *Climatic Change* 170, 30. doi:10.1007/s10584-021-03288-6.
- RCI (2025) Mayotte : le Sénat se saisit du projet de loi d'urgence pour la reconstruction, 3 February 2025 (read 28 December 2026). https://rci.fm/deuxiles/infos/Politique/Mayotte-le-Senat-se-saisit-du-projet-de-loi-durgence-pour-la-reconstruction.
- Romanovska, P. et al. (2026) End-to-end attribution: From national emissions to heat-related work hours lost. *Research Square* preprint, not peer reviewed. doi:10.21203/rs.3.rs-12046368/v1. Cited for comparison in section 5; not used by the engine.
- Sadana, T. et al. (2026) Validation of the open-source hydrodynamic model SFINCS on historical river floods at the global scale. *Hydrology and Earth System Sciences* 30, 5491-5519. doi:10.5194/hess-30-5491-2026.
- Scarpellini, L. et al. (2026) Mapping uncertainty in flood impacts: a multi-source assessment and catalogue of simulated, remotely sensed and reported floods in Europe. *Natural Hazards and Earth System Sciences* 26, 6257-6298. doi:10.5194/nhess-26-6257-2026. Cited in section 7; not used by the engine.
- Scott, J. H. et al. (2024) Wildfire Risk to Communities: Spatial datasets of landscape-wide wildfire risk components for the United States, 2nd edition. Forest Service Research Data Archive. doi:10.2737/RDS-2020-0016-2. Cited for comparison in section 5; not used by the engine.
- Scussolini, P. et al. (2016) FLOPROS: an evolving global database of flood protection standards. *Natural Hazards and Earth System Sciences* 16, 1049-1061. doi:10.5194/nhess-16-1049-2016.
- Seneviratne, S. I. et al. (2021) Weather and Climate Extreme Events in a Changing Climate. In: *Climate Change 2021: The Physical Science Basis* (IPCC AR6 WG1), Chapter 11, 1513-1766. Cambridge University Press. doi:10.1017/9781009157896.013.
- Short, K. C. (2015) Spatial wildfire occurrence data for the United States, 1992-2013 (FPA_FOD_20150523), 3rd edition. Forest Service Research Data Archive. doi:10.2737/RDS-2013-0009.3. Used for one comparison in section 7; not used by the engine.
- SIX Group (2026) ISO 4217 list one, published 17 September 2026 (read 26 December 2026). https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml.
- Tiggeloven, T. et al. (2020) Global-scale benefit-cost analysis of coastal flood adaptation to different flood risk drivers using structural measures. *Natural Hazards and Earth System Sciences* 20, 1025-1044. doi:10.5194/nhess-20-1025-2020.
- Trigg, M. A. et al. (2016) The credibility challenge for global fluvial flood risk analysis. *Environmental Research Letters* 11, 094014. doi:10.1088/1748-9326/11/9/094014.
- Unicode CLDR, English currency symbols: repository unicode-org/cldr-json, file `cldr-json/cldr-numbers-full/main/en/currencies.json` (read 26 December 2026). https://github.com/unicode-org/cldr-json/blob/main/cldr-json/cldr-numbers-full/main/en/currencies.json.
- United Nations Statistics Division, Standard country or area codes for statistical use (M49) (read 28 December 2026). https://unstats.un.org/unsd/methodology/m49/. Names of countries that the address search reads (section 2).
- van Maanen, N. et al. (2025) Brief communication: Bridging the data gap: a call to enhance the representation of global coastal flood protection. *Natural Hazards and Earth System Sciences* 25, 2075-2080. doi:10.5194/nhess-25-2075-2025.
- Vanos, J. K. et al. (2020) Simplicity lacks robustness when projecting heat-health outcomes in a changing climate. *Nature Communications* 11, 6079. doi:10.1038/s41467-020-19994-1.
- van Vuuren, D. P. et al. (2026) The Scenario Model Intercomparison Project for CMIP7 (ScenarioMIP-CMIP7). *Geoscientific Model Development* 19, 2627-2656. doi:10.5194/gmd-19-2627-2026.
- Vautard, R. et al. (2023) Heat extremes in Western Europe increasing faster than simulated due to atmospheric circulation trends. *Nature Communications* 14, 6803. doi:10.1038/s41467-023-42143-3. Cited in section 7; not used by the engine.
- Ward, P. J. et al. (2013) Assessing flood risk at the global scale: model setup, results, and sensitivity. *Environmental Research Letters* 8, 044019. doi:10.1088/1748-9326/8/4/044019.
- Ward, P. J. et al. (2020) Aqueduct Floods Methodology. World Resources Institute technical note. https://www.wri.org/research/aqueduct-floods-methodology.
- Wikipedia, "Currency symbol" (read 26 and 27 December 2026). https://en.wikipedia.org/wiki/Currency_symbol. "Dollar sign" (read 27 December 2026). https://en.wikipedia.org/wiki/Dollar_sign. "Surinamese dollar" (read 27 December 2026). https://en.wikipedia.org/wiki/Surinamese_dollar.
- Wikipedia, "Cyclone Garance" (read 28 December 2026). https://en.wikipedia.org/wiki/Cyclone_Garance.
- Wikipedia, "List of alternative country names" (read 28 December 2026). https://en.wikipedia.org/wiki/List_of_alternative_country_names. Names of countries that the address search reads (section 2).
- Wing, O. E. J., Pinter, N., Bates, P. D. and Kousky, C. (2020) New insights into US flood vulnerability revealed from flood insurance big data. Nature Communications 11, 1444. doi:10.1038/s41467-020-15264-2.
- Winsemius, H. C. et al. (2013) A framework for global river flood risk assessments. *Hydrology and Earth System Sciences* 17, 1871-1892. doi:10.5194/hess-17-1871-2013.
- World Bank Group, Climate Change Knowledge Portal: CMIP6 0.25 degree downscaled data, https://climateknowledgeportal.worldbank.org.
- XlsxWriter, "The Format Class", on number format strings and built-in format numbers (read 27 December 2026). https://xlsxwriter.readthedocs.io/format.html.
- Ye, M. et al. (2024) Risk of Tropical Cyclones and Floods to Power Grids in Southeast and East Asia. *International Journal of Disaster Risk Science* 15, 494-507. doi:10.1007/s13753-024-00573-7.
- IFRS Foundation (2023) IFRS S2 Climate-related Disclosures. https://www.ifrs.org/content/dam/ifrs/publications/html-standards-issb/english/2023/issued/issbs2.html (the text as issued in June 2023; amended in December 2025 on greenhouse gas disclosures).
- TCFD (2017) Recommendations of the Task Force on Climate-related Financial Disclosures. https://www.fsb.org/2017/06/recommendations-of-the-task-force-on-climate-related-financial-disclosures-2/.
- TCFD (2021) Implementing the Recommendations of the Task Force on Climate-related Financial Disclosures. https://www.fsb.org/uploads/P141021-4.pdf.
