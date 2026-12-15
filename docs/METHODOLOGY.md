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

## 2. How a screening runs

1. **Locate.** Coordinates win. Otherwise the address is looked up on OpenStreetMap Nominatim (at most 25 a screening,
   one a second, cached 24 hours). A town or city name is placed at its centre and the report says so; a name that
   fits two places about equally well (Cambridge: England or Massachusetts) is not guessed, and the user is asked for
   the country or state. Results coarser than a town are refused, and points at sea are reported, not scored.
2. **Read the hazard tiles.** All hazard data were processed once into compact tiles that ship with the server, so a
   screening calls no outside data service. Climate tiles are on a 0.25 degree grid (about 25 km; 721 x 1,440 cells,
   206 layers, tiles of 40 x 40 cells); flood tiles are on a 30 arc-second grid (about 1 km; 21,600 x 43,200 cells,
   river and coastal, 7 layers x 6 return periods, tiles of 240 x 240 cells, depths in decimetres). The result card can
   also show the flood squares around a selected asset (a 41 x 41 window of 1 km cells, from 7 December 2026), read from
   the same tiles and coloured with the depth bands the flood score uses; it changes no score. For the six climate
   hazards it shows a 17 x 17 window of 0.25 degree squares (from 9 December 2026), each square scored by the same code
   that scores an asset standing at its centre, with the figures that set the band; this changes no score either.
3. **Score.** Each of nine hazards gets a band from 1 (Very low) to 5 (Very high) for each of 19 views: today, and
   2030, 2050 and 2100 under three SSP and three RCP scenarios. The overall score is the worst hazard.
4. **Impacts.** Flood, cyclone wind and wildfire are turned into expected annual damage (share of value) and downtime;
   heat into working days lost.
5. **Value at risk.** Where values (and optionally revenue) are given: expected annual losses and their present value
   to 2050 and 2100, with the climate change part of each present value, the undiscounted sums and a 1-in-100 event
   damage for each asset and view.
6. **Portfolio.** Counts by band, share of value at High or above (the IFRS S2 paragraph 29(c) style metric), expected
   annual damage and present values, summed across assets.

A screening of 250 assets takes well under a second once the tiles are read.

## 3. Data

| Hazard or input | Dataset | Resolution | Periods and scenarios | Licence |
| --- | --- | --- | --- | --- |
| River flooding | WRI Aqueduct Floods Hazard Maps v2 (Ward et al. 2020): inundation depth, return periods 2, 5, 10, 25, 100, 1000 years, median of 5 GCMs | 30 arc-sec (about 1 km) | 1980 baseline; 2030, 2050, 2080 under RCP4.5 and RCP8.5 | CC BY 4.0 |
| Coastal flooding | WRI Aqueduct Floods v2 coastal maps, with subsidence in the 2030, 2050 and 2080 maps, 50th percentile sea level rise | about 1 km | present sea level; 2030, 2050, 2080 under RCP4.5 and RCP8.5 | CC BY 4.0 |
| Flood protection | FLOPROS (Scussolini et al. 2016): river from the merged layer, coastal from the larger of the design and policy layers; for both layers, empty cells take the highest value among the nearest recorded cells up to 3 cells (0.75 degree) away | sub-national units, gridded to 0.25 degree | present | CC BY 3.0 |
| Tropical cyclones (score) | NOAA NCEI IBTrACS v04r01 best tracks (Knapp et al. 2010), passages within 100 km | 0.25 degree | 1980-2024 | Public domain (NOAA) |
| Tropical cyclones (damage) | STORM 10-minute wind speed return periods (Bloemendaal et al. 2020, 2022), present and the median of four future HighResMIP models | 10 km, regridded | present; future scaled by global warming (IPCC AR6 WG1 Table 4.5) | CC0 |
| Wildfire | GFED5 burned area (Chen et al. 2023), non-crop fires | 0.25 degree | 2001-2020 | CC BY 4.0 |
| Fire weather | Canadian Fire Weather Index extremes in 14 to 16 CMIP6 models (Quilcaille et al. 2023), as a ratio to 1995-2014, capped at 3 | 0.25 degree | SSP1-2.6, SSP2-4.5, SSP5-8.5 | CC BY 4.0 |
| Population density | GPW v4 rev 11 (CIESIN) via the World Bank CCKP, to damp the 25 km burned fraction in dense urban areas | 0.25 degree | 2020 | CC BY 4.0 |
| Heat, temperature, rainfall, drought (SSP) | World Bank Climate Change Knowledge Portal, CMIP6 downscaled ensemble medians: tas, hd30, hd35, hd40, heat index days, tropical nights, pr, Rx5day, SPEI-12, longest dry spell | 0.25 degree | 1995-2014; SSP1-2.6, SSP2-4.5, SSP5-8.5 for 2020-2039, 2040-2059, 2080-2099 | CC BY 4.0 |
| Same indicators (RCP) | IPCC AR6 Interactive Atlas CMIP5 dataset (Iturbide et al. 2022): median of 21 to 29 models' change on 1995-2014, added to the CCKP baseline | 2 degree, interpolated | RCP2.6, RCP4.5, RCP8.5, same windows | CC BY 4.0 |
| Sea level rise | NASA Sea Level Projection Tool / IPCC AR6 WG1 regional projections (Garner et al. 2021) via the World Bank CCKP, with the Aqueduct coastal maps | 0.25 degree | SSP scenarios to 2100 | CC BY 4.0 |
| Countries | Natural Earth 1:50m admin 0 | 0.25 degree | n/a | Public domain |
| Damage and disruption | JRC global depth-damage functions (Huizinga et al. 2017); FEMA Hazus flood and hurricane technical manuals; Emanuel (2011) wind curve with Eberenz et al. (2021) regional calibration; Foster et al. (2021) work capacity; USDA Forest Service Wildfire Risk to Communities | curves | n/a | CC BY 4.0 / US public domain |
| Address search | OpenStreetMap Nominatim | address | n/a | ODbL 1.0 |

Full attributions, the changes AFC made and the terms each source sets are in [DATA-LICENCES.md](../DATA-LICENCES.md).

### Considered and not used

| Source | Why not |
| --- | --- |
| Open-Meteo Climate, Flood and Elevation APIs | The free tier is non-commercial and counts promotional use as commercial; a paid key would be needed. |
| JRC global river flood hazard maps (90 m) | Finer than Aqueduct, but licensed ODbL, so a derived grid would have to be published under ODbL too. |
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
- **Stand-ins, flagged in every output.** CMIP5 has no open SPEI, days above 30 C, heat index days, tropical nights,
  sea level or fire weather, so RCP views use the SSP with the same end-of-century forcing for those. Aqueduct flood
  maps exist only for RCP4.5 and RCP8.5 to 2080, so SSP1-2.6 and RCP2.6 use RCP4.5 and 2100 uses 2080.
- **Flood depth near the asset.** River and coastal scores look at the 1-in-100-year depth at the asset and within
  about 1 km; damage integrates the depth at the asset over return periods of 2 to 1000 years (trapezoid rule) above
  the FLOPROS protection standard. The figure without protection is kept alongside.
- **Cyclone winds.** STORM's present winds and the median of its four future models are interpolated to the asset;
  futures are scaled by the global warming of each scenario and horizon.
- **Wildfire.** The 25 km burned fraction is damped where people live densely (x 1 / (1 + people per km2 / 300)) and
  scaled in future by the change in fire weather days (capped at 3 times).
- **Rebuilding the tiles.** `scripts/grids/` has a builder per dataset with download and usage notes in each file:
  `build_flood_rp.py` (Aqueduct return periods), `build_clim.py` (the 0.25 degree grid), `build_cmip5.py` (AR6 Atlas
  CMIP5 deltas), `build_flopros.py`, `build_storm.py` and `build_fwi.py`. `build_flood.py` and `build_clim_v1.py` are
  the version 1 builders, kept for reference.

## 5. Choices, and how they compare with published practice

Twelve disclosures and methodologies were read before the bands were set: the TCFD 2017 report and 2021 guidance,
IFRS S2, British Land and Landsec (2026), NatWest (2025), the ECB's climate indicators technical annex, NGFS (2025),
S&P Sustainable1, Moody's (Four Twenty Seven), MSCI Climate VaR for real estate, Munich Re Location Risk Intelligence,
Jupiter ClimateScore and the GFDRR ThinkHazard! classification.

- **Five bands, Very low to Very high**, set from physical thresholds wherever a recognised one exists. Most providers
  publish three or four classes; five keep a class at each end.
- **Overall = the worst hazard**, never an average, so one severe hazard is not averaged away (as the ECB keeps hazards
  separate and S&P rescales). Acute and chronic maxima and the driving hazards are kept too.
- **Scenarios and horizons.** A low, a middle and a high pathway (SSP1-2.6, SSP2-4.5, SSP5-8.5, or the RCP
  equivalents) at 2030, 2050 and 2100. Scenarios barely separate by 2030, as Moody's notes; all are shown anyway.
- **Portfolio metric.** Count and share of value at High or above, the IFRS S2 paragraph 29(c) style metric ("the
  amount and percentage of assets or business activities vulnerable to climate-related physical risks").
- **Thresholds.** Flooding uses the 1% annual chance (1-in-100-year) map, the line used by British Land, Moody's and
  SASB; cyclones use Saffir-Simpson hurricane force (64 kt) and major hurricane (96 kt) one-minute winds; heat uses days
  above 35 C (as MSCI and Jupiter do) or a heat index of 39 C; drought uses SPEI-12 (as the ECB and S&P do).
- **Discount rate for present values (11 December 2026).** Present values use the HM Treasury Green Book declining
  schedule, written as forward rates: 3.00% a year for years 1 to 30, 2.50% for years 31 to 75 and 2.25% for years 76
  to 125 (HM Treasury 2026, Box 1.A, updated 28 October 2026; the same rates are in paragraph 3.8 of the Green Book
  supplementary guidance on discounting, HM Treasury 2026, ISBN 978-1-918417-98-2). The discount factor for year t is
  the factor for year t - 1 divided by 1 plus the rate for year t, so year 31's factor is 1.03^-30 x 1.025^-1
  (0.401938). That guidance prints the factors in its Annex A, Table A.1, and the engine's factors for every year from 0
  to 125 equal the printed ones to the four decimal places the table gives. The schedule replaces the flat 3.5% a year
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
  damage today and is never summed across assets. The files and text report carry it; the card does not.
- **Flood downtime** (changed 9 December 2026) uses Hazus's full restoration time (Flood Technical Manual 2.1, Table 14.12:
  the middle of the physical restoration range plus every add-on the table prints for the class), the definition Hazus
  uses for loss of income (section 14.2.9 and equation 14-7), not the time to a first partial reopening. The add-ons are
  1 month to dry out and clean up, 2 for inspections, permits and approvals and 3 for contractor availability, plus the
  hazardous materials delay where the table prints one (data centres 2, industrial 1, agricultural 2). Version 2.0
  counted only the middle of the range plus 1 month for the three partial-damage depth bands, so flood downtime for
  those bands is now longer: by 45% to 67% for homes, hotels, offices, shops, warehouses and data centres in shallow
  floods, 100% for industrial and 160% for agricultural assets. For the classes with depth bands (homes, hotels, offices,
  shops, warehouses and data centres) a total loss is as before: 12 months to rebuild plus 6, so 18, and 20 for data
  centres. Industrial and agricultural assets have one Hazus row for any depth, so they take it (6 and 6.5 months) at every
  depth, total loss included. Their total loss therefore rises from 3 to 6 months and from 2.5 to 6.5, the same x 2 and
  x 2.6 as their partial damage. Hazus also gives a general 18-month rebuild for a total loss, and whether these two
  classes should take it instead is not decided. A total loss never takes less time than a repair at the same depth. That
  last rule is an AFC assumption, not Hazus's: Hazus prints an 18-month rebuild where some deep repairs take longer
  (offices 25 months, shops and warehouses 31), and the engine follows the longer repair, up to the existing 24-month cap.
  Hazus calls its restoration times draft estimates, and AFC has found no calibration of them against observed business
  interruption. Some occupancies also reopen in part sooner, so the full time is an upper central estimate of operations
  lost. It also applies to frequent shallow floods, scaled down only for depths under 0.6 m: an office flooded to 0.3 m
  every 2 years loses 7 months each time. That is where a sceptical reader should look first.

## 6. Checks

Pipeline check, tile value against the source file at the same cell (3 December 2026):

| Point | Source value | Tile value |
| --- | --- | --- |
| Phoenix, days above 35 C, 1995-2014 (CCKP NetCDF) | 141.55 | 141.5 |
| London Canary Wharf, mean temperature (CCKP) | 10.57 C | 10.6 C |
| Jakarta Tanjung Priok, coastal 1-in-100 depth (Aqueduct GeoTIFF) | 1.29 m | 1.3 m |
| Houston Ship Channel, river 1-in-100 depth (Aqueduct GeoTIFF) | 0.42 m | 0.4 m |

Against known history:

| Asset | Screener | Check | Verdict |
| --- | --- | --- | --- |
| Miami (Brickell) | Hurricane-force winds within 100 km 0.11 a year (5 storms 1980-2024): High | IBTrACS: Floyd 1987, Andrew 1992, Irene 1999, Katrina 2005, Wilma 2005 | Consistent |
| Houston (Ship Channel) | 0.16 a year (7 storms): High | Alicia 1983 to Beryl 2024; Harvey 2017 correctly out (its hurricane-force winds stayed near Rockport) | Consistent |
| Manila (Makati) | Hurricane-force 0.36 a year, major 0.11: Very high | 15 typhoons at 64 kt or more within 100 km 1980-2024, including Xangsane 2006, Rammasun 2014 and Goni 2020 | Consistent |
| Phoenix | 142 days above 35 C today, 169 by 2050 (SSP5-8.5): Very high heat | Phoenix averages over 100 days a year at 100 F (37.8 C) or more | Consistent |
| Jakarta (Tanjung Priok) | Coastal 1.3 m today, 2.0 m by 2050 (SSP5-8.5); damage 0.44% a year once protection applies (16-21% without) | Tidal flooding and subsidence of several cm a year are well documented | Consistent |
| Santa Rosa (Fountaingrove) | 1% of the land burns a year: Medium | Tubbs fire 2017 and Glass fire 2020 burnt Fountaingrove | Consistent, arguably low |

The test suite pins the scores of a 12-asset sample portfolio on six continents (`test/unit.mjs`, 902 checks), so any
change to data or method that moves a result shows up in review.

## 7. Known weak spots

- **Built-up coastal cities can be under-rated.** The 1 km SRTM-based coastal maps miss built-up low ground (Miami
  scores Very low for coastal flooding). Candidate fixes: Deltares Global Flood Maps (90 m), a Low Elevation Coastal
  Zone from Copernicus GLO-90, AR6 regional sea level medians.
- **Landscape fire near cities.** Wildfire measures fire over about 25 km, so an office near savanna can score High
  (Lagos, Victoria Island) even after density damping; GFED5's small-fire estimates also count some farmland burning
  (Zurich). A built-up mask (GHSL or ESA WorldCover) would help.
- **Shallow flooding.** Any depth scores Medium and 0.5 m High; Moody's and ThinkHazard! draw a line at 0.2 m, so
  shallow flooding may be under-rated.
- **No surface water, groundwater or local defences** beyond the FLOPROS protection standards, and those lower only damage, downtime and days affected: the flood scores use the mapped depths without defences. Where a unit has no FLOPROS value, the grid takes one from the nearest recorded cells up to 0.75 degree away, on land as well as at sea (`build_flopros.py`, whose docstring says sea cells only), else none.
- **No waves, and no subsidence today, on the coast.** The coastal maps leave out waves; today's map has no land subsidence and the future maps add modelled, not measured, subsidence.
- **No extratropical windstorms.** Wind is tropical cyclones only (STORM and IBTrACS), so European winter storms are not covered.
- **Sea level rise** is judged from the coastal maps plus local projected rise, not a fine-scale elevation model.
- **Cyclone futures** in the score are held at today's frequency; only the damage uses future winds.
- **Generic curves.** Damage and disruption use published curves for the asset type, not the building itself.
- **The climate change part and the 1-in-100 event damage are not validated.** No source checks the size of the climate
  change part: it inherits every assumption of the expected annual damage, and its baseline is not the same period for
  every hazard (see section 5). The 1-in-100 event damage is per asset and per view, at one return period, from generic
  curves. It is not a probable maximum loss, and the portfolio figure names one asset rather than modelling one event
  across many.
- **Hospital restoration times (changed 8 December 2026; rebuilt on the full restoration times, 11 December).**
  Hospitals (Hazus COM6) have their own flood restoration months: 24 for 0 to 1.2 m and 30 for 1.2 to 3.7 m, and 24
  for total loss, all under the 24-month cap, so a hospital reaches the cap from 0.6 m. They are Hazus Table 14.12's
  physical restoration of 18 months (0 to 4 ft) and 24 months (4 to 8 ft) plus the add-ons used for every class (dry-out
  1 month, inspections and permits 2, contractor availability 3; see "Flood downtime" in section 5). Hazus prints no
  COM6 row above 8 ft, so the 4 to 8 ft figure is repeated. The total-loss time is 24 months, the Hazus section 14.2.9
  rebuild time inside the 100-year floodplain. Before this change hospitals took the office months (14, 18.5, 25, 18),
  which Hazus gives to clinics and medical offices (COM7); those keep them and are now labelled "Clinic and medical
  office". Damage does not change. Hazus calls its restoration times draft estimates, and the COM6 figures are full
  restoration, so a hospital's operations loss is an upper-side figure. Reading Table 14.12 another way (18 and 24
  months as all-in times) would give about 1.3 times the office figure at shallow depth (18 months against 14)
  instead of 1.7 times.
- **The asset class is read from the free-text type (data centre rule changed 13 December 2026; labels for an empty and
  an unrecognised type separated 14 December 2026).** The class is the first one, in a fixed order, whose pattern matches
  the type text. An empty type is screened as an office and labelled "Office (assumed: no type given)". A text that
  matches none is screened as the same office, with the same figures, and labelled "Office (assumed: type not
  recognised)". Both have the class key `assumed_office`; only the label differs (c074). This is AFC's own rule, not a
  published one. Until 13 December 2026 the data
  centre pattern, which comes before warehouse, industrial and office, also matched "DC" on its own (the usual short form of
  distribution centre) and "colo" or "server" inside longer words, so assets typed "Grocery DC", "Washington DC office",
  "Colorado office", "Cologne office", "Colombo port", "Colour works", "Ecology centre" or "Observer station" were screened
  as data centres, with the data centre damage curve, flood restoration months, wind multipliers, heat setting and output
  recapture. A data centre now needs "data centre" (also "data-centre"), "colo" or "co-location", "server" or "servers" as
  whole words, or "DC" together with "data", "hosting" or "hyperscale" in the same text. A bare "DC" is screened as the
  assumed office. A real data centre typed only "DC" therefore gets the office figures until its type is written as "data
  centre", so check the class label in the result. The changelog lists the type texts that changed class (c068).

## 8. Reference: bands, impacts and limits, from the code

<!-- generated:start (npm run docs) -->

_Generated from the code of version 2.0.0. Edit src/hazards.js, src/screen.js or src/config.js, then run `npm run docs`._

### Scoring

Every hazard is scored on five bands: 1 Very low, 2 Low, 3 Medium, 4 High, 5 Very high. The overall score for an asset is its highest hazard score for that time horizon.

### Scenarios and horizons

Today uses each dataset's baseline (flood maps 1980 climate and present-day sea level; climate indicators 1995-2014; cyclones 1980-2024; wildfire 2001-2020). Futures are 2030 (2020-2039), 2050 (2040-2059) and 2100 (2080-2099). SSP views use CMIP6 (SSP1-2.6, SSP2-4.5, SSP5-8.5, World Bank CCKP); RCP views use CMIP5 (RCP2.6, RCP4.5, RCP8.5, IPCC AR6 Atlas, median of 21 to 29 models) added to the same 1995-2014 baseline. Flood maps exist for RCP4.5 and RCP8.5 to 2080, so SSP1-2.6 and RCP2.6 use RCP4.5 and 2100 uses 2080; the card flags these. Where CMIP5 has no open data (days above 30 C, heat index days, tropical nights, SPEI-12, sea level), RCP views use the SSP with the same forcing and say so.

| Family | Scenarios | Horizons |
| --- | --- | --- |
| SSP (CMIP6) | SSP1-2.6 (low emissions), SSP2-4.5 (intermediate emissions), SSP5-8.5 (very high emissions) | 2030 (2020-2039), 2050 (2040-2059), 2100 (2080-2099) |
| RCP (CMIP5) | RCP2.6 (low emissions), RCP4.5 (intermediate emissions), RCP8.5 (very high emissions) | 2030 (2020-2039), 2050 (2040-2059), 2100 (2080-2099) |

### Hazards, bands and sources

| Hazard | Type | What is measured | 1 Very low | 2 Low | 3 Medium | 4 High | 5 Very high | Impact | Source |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **River flooding** | acute | Depth of a 1-in-100-year (1% a year) river flood at the asset, 1 km grid | Not in the mapped flood area and none within about 1 km | Flood area within about 1 km | Up to 0.5 m deep | 0.5 to 1.5 m deep | 1.5 m or deeper | Expected annual damage from depths at return periods of 2 to 1000 years (JRC depth-damage curves), after the local flood protection standard (FLOPROS); downtime from FEMA Hazus restoration times | WRI Aqueduct Floods v2: 1980 baseline; 2030, 2050 and 2080 under RCP4.5 and RCP8.5, median of five climate models |
| **Coastal flooding** | acute | Depth of a 1-in-100-year (1% a year) coastal flood at the asset, 1 km grid | Not in the mapped flood area and none within about 1 km | Flood area within about 1 km | Up to 0.5 m deep | 0.5 to 1.5 m deep | 1.5 m or deeper | Expected annual damage from depths at return periods of 2 to 1000 years (JRC depth-damage curves), after the coastal protection standard where FLOPROS gives one (design or policy layers, for the area or within 0.75 degree; otherwise none); the figure without defences is in the detail and the downloads; downtime from FEMA Hazus restoration times | WRI Aqueduct Floods v2: present-day sea level; 2030, 2050 and 2080 under RCP4.5 and RCP8.5 with median sea level rise and land subsidence |
| **Tropical cyclones** | acute | How often tropical cyclones passed within 100 km, 1980 to 2024 | Less than 1 tropical storm in 50 years | Tropical storms (34 kt+) at least once in 50 years | Hurricane-force (64 kt+) once in 33 years or more, or tropical storms every 5 years | Hurricane-force once in 10 years or more, or a major storm (96 kt+) once in 50 | Hurricane-force once in 4 years or more, or a major storm once in 20 | Expected annual damage from STORM wind speeds at return periods of 10 to 1000 years and the Emanuel wind damage curve with Eberenz et al. regional calibration; downtime from FEMA Hazus hurricane recovery times | NOAA IBTrACS v04r01 best tracks, 1980 to 2024 (score); STORM synthetic cyclone winds (damage), future winds scaled from STORM's high-emissions mid-century run by global warming |
| **Wildfire** | acute | Average share of the surrounding land (about 25 km grid) burnt each year by non-agricultural fires, 2001 to 2020 | Almost no fire recorded | 0.05% to 0.5% a year, or fires in 8 of 20 years | 0.5% to 1.5% a year | 1.5% to 5% a year | 5% a year or more | Expected annual damage = chance of burning a year x 11% loss given fire (USDA Forest Service response function, built-up share). The chance is the 25 km burned fraction, damped where people live densely (x 1 / (1 + people per km2 / 300)), and scaled in future by the change in fire weather days (capped at 3 times); downtime from the Hazus recovery curve | GFED5 burned area (Chen et al. 2023); fire weather days from the Canadian Fire Weather Index in 14-16 CMIP6 models (Quilcaille et al. 2023). Future scores go up one band where fire weather days rise by half or more |
| **Extreme heat** | acute | Days a year above 35 C, or with a heat index of 39 C or more (humid heat), whichever is higher | Fewer than 2 days | 2 to 9 days | 10 to 29 days | 30 to 59 days | 60 days or more | Working days lost a year from the Foster et al. (2021) work capacity curve, by work intensity and air conditioning | World Bank Climate Change Knowledge Portal, CMIP6 ensemble median (0.25 degree); CMIP5 days above 35 and 40 C from the IPCC AR6 Atlas for RCPs |
| **Temperature rise** | chronic | Rise in mean annual temperature from 1995-2014 | Under 1.0 C | 1.0 to 1.4 C | 1.5 to 1.9 C | 2.0 to 2.4 C | 2.5 C or more | Shown as a change; not converted to money | World Bank CCKP CMIP6 ensemble median (SSP); IPCC AR6 Atlas CMIP5 median of 21 to 29 models (RCP) |
| **Changing rainfall** | chronic | Change in annual rainfall (wetter or drier) or in the wettest 5 days of the year, from 1995-2014; the larger counts | Under 5% | 5% to 9% | 10% to 19% | 20% to 29% | 30% or more | Shown as a change; not converted to money | World Bank CCKP CMIP6 ensemble median (SSP); IPCC AR6 Atlas CMIP5 (RCP): annual precipitation and Rx5day |
| **Drying and drought** | chronic | Fall in the SPEI-12 drought index from 1995-2014 (negative means drier), with the longest dry spell | No drying (less than 0.1) | 0.1 to 0.29 | 0.3 to 0.49 | 0.5 to 0.79 | 0.8 or more | Shown as a change; not converted to money | World Bank CCKP CMIP6 SPEI-12 and longest dry spell; CMIP5 has no open SPEI, so RCP views use the matching SSP's SPEI with CMIP5 dry spells |
| **Sea level rise** | chronic | Whether the asset, or land near it, is in the 1-in-100-year coastal flood area once sea level rise is added, with local sea level rise | No coastal flooding mapped within about 10 km | Coastal flood area within about 10 km | Coastal flood area within about 1 km | Asset in the coastal flood area | Asset 1 m or deeper in the coastal flood area | Shown as a change; not converted to money | WRI Aqueduct Floods v2 coastal maps; local sea level change from the NASA / IPCC AR6 regional projections (World Bank CCKP) |

### Impacts

Impacts are expected annual figures. Damage: flood depths at return periods of 2 to 1000 years through the JRC depth-damage curves for the asset's occupancy and continent (40% of a building treated as undamageable), after the local flood protection standards (FLOPROS river layer; coastal where its design or policy layers give one for the area or within 0.75 degree), with the figure without defences shown alongside; cyclone winds at return periods of 10 to 1000 years (STORM) through the Emanuel wind curve with Eberenz et al. regional calibration; wildfire as the chance of burning a year (damped in densely populated places) times an 11% loss given fire. Disruption: downtime days from FEMA Hazus full restoration times for floods (repair, drying out, inspections and permits, waiting for a contractor, and hazardous materials where Hazus counts them) and recovery times for wind and fire, and working days lost to heat from the Foster et al. work capacity curve by work intensity (light for offices, retail, hotels, hospitals, clinics and data centres, assumed 90% air-conditioned; moderate for warehouses, 25% conditioned, and industry, 50%; heavy outdoor work for agriculture). Operations lost = downtime days net of Hazus output recapture / 365 + heat days lost / 250 x 40% (a typical labour share of revenue).

### Value at risk

Value at risk: expected annual damage x asset value, plus operations lost x annual revenue where a revenue column is given. Present value to 2050 and to 2100 sums the expected annual losses from 2026, interpolated between today, 2030, 2050 and 2100 (2090 mid-point) and discounted at the HM Treasury Green Book declining rate (3% a year for years 1 to 30, 2.5% for years 31 to 75); damage over a horizon is capped at the asset's value. That total includes the loss the asset already faces at today's climate. The climate change part is the total minus what today's annual loss would add up to over the same years; the files also give the sums undiscounted. The climate change part is measured from each dataset's baseline (1980 for the flood maps), so it includes change that has already happened, and for coastal flooding it also includes the land subsidence in the future maps. The 1-in-100 event damage is the damage at the 1-in-100-year river or coastal flood depth, or cyclone wind, at the asset (after flood protection), for the worst of those hazards: a single severe event, not an annual average; it leaves out wildfire and heat, and it is not added across hazards or assets. Portfolio figures are simple sums; they do not allow for one event hitting several assets.

### Limits

- Indicative screening for portfolio prioritisation, of the kind used in TCFD and ISSB (IFRS S2) disclosures. It is not a site-specific risk assessment, a flood risk assessment or a valuation.
- Each asset is a single point. Flood maps are on a 1 km grid and climate indicators on a 25 km grid, so local features (defences, drainage, ground levels, building design) are not represented.
- River and coastal flood maps show depths without local defences, and the flood scores use those depths. FLOPROS protection standards lower only the flood damage, downtime, days affected and value at risk: for rivers, the recorded design or policy standard, else in most places one modelled from national income and flood risk; for coasts, a recorded design or policy standard, else one taken from a recorded area within 0.75 degree (about 80 km), else none (which can mean no record rather than no defences). Surface water (pluvial) flooding and groundwater are not included, so an asset outside the mapped flood areas can still flood.
- Coastal flood maps use modelled extreme sea levels on a global 1 km terrain model and leave out waves. Today's coastal map includes no land subsidence; the 2030, 2050 and 2080 maps add subsidence modelled from groundwater extraction, not measured, so a coastal city sinking faster than modelled can flood sooner and deeper than shown.
- Wind covers tropical cyclones only. Extratropical windstorms, such as the European winter storms that are a major cause of insurance losses, are not modelled, so a Very low tropical cyclone score says nothing about wind risk in Europe or at other high latitudes.
- Climate projections are the median of the model ensemble; individual models and years vary widely around it.
- Damage and disruption use generic published curves for the asset type, not the building's own design, contents, defences or insurance. Treat them as indicative orders of magnitude for comparing assets, not loss estimates.
- Chronic hazards (temperature rise, rainfall change, drought, sea level rise) are shown as changes and scores and are not converted into money, apart from their effect on flooding and heat.

### Attribution

Flood depths: WRI Aqueduct Floods Hazard Maps v2 (Ward et al. 2020), CC BY 4.0. Flood protection: FLOPROS (Scussolini et al. 2016), CC BY 3.0. Climate indicators: World Bank Climate Change Knowledge Portal, CMIP6 0.25 degree ensemble (CC BY 4.0), and the IPCC AR6 Interactive Atlas CMIP5 dataset (Iturbide et al. 2022), CC BY 4.0. Tropical cyclones: NOAA NCEI IBTrACS v04r01 (Knapp et al. 2010), public domain; STORM wind speed return periods (Bloemendaal et al. 2020, 2022), CC0. Wildfire: GFED5 burned area (Chen et al. 2023), CC BY 4.0; fire weather days from Quilcaille et al. (2023), CC BY 4.0; population density from GPW v4 rev 11 (CIESIN) via World Bank CCKP, CC BY 4.0. Sea level: NASA Sea Level Projection Tool / IPCC AR6 WG1 regional projections via World Bank CCKP, CC BY 4.0. Damage and disruption: JRC global flood depth-damage functions (Huizinga et al. 2017, European Commission, CC BY 4.0, rescaled by AFC); FEMA Hazus flood and hurricane technical manuals; Emanuel (2011) and Eberenz et al. (2021) wind impact functions (CC BY 4.0); Foster et al. (2021) work capacity function (CC BY 4.0); USDA Forest Service Wildfire Risk to Communities. Address search © OpenStreetMap contributors (ODbL), via Nominatim. Country boundaries: Natural Earth (public domain).

<!-- generated:end -->

## References

- Bloemendaal, N. et al. (2020) Generation of a global synthetic tropical cyclone hazard dataset using STORM. *Scientific Data* 7, 40. doi:10.1038/s41597-020-0381-2. Data: doi:10.4121/12705164 and doi:10.4121/14510817.v3 (CC0).
- Chen, Y. et al. (2023) Multi-decadal trends and variability in burned area from the fifth version of the Global Fire Emissions Database (GFED5). *Earth System Science Data* 15. Data: Zenodo record 7668424 (CC BY 4.0).
- CIESIN (2018) Gridded Population of the World, Version 4 (GPW v4), Population Density, Revision 11. NASA SEDAC.
- Eberenz, S., Lüthi, S. and Bresch, D. N. (2021) Regional tropical cyclone impact functions for globally consistent risk assessments. *Natural Hazards and Earth System Sciences* 21, 393-415. doi:10.5194/nhess-21-393-2021.
- Emanuel, K. (2011) Global warming effects on U.S. hurricane damage. *Weather, Climate, and Society* 3, 261-268.
- FEMA, Hazus Flood Model Technical Manual 2.1 and Hazus Hurricane Model Technical Manual 4.2.3.
- Foster, J. et al. (2021) Advances and gaps in the science and practice of work capacity loss due to heat. *International Journal of Biometeorology*. doi:10.1007/s00484-021-02105-0.
- Garner, G. G. et al. (2021) IPCC AR6 Sea Level Projections. Zenodo. doi:10.5281/zenodo.5914709.
- HM Treasury (2026) Green Book Discount Rate Review: HM Treasury response, Box 1.A (updated 28 October 2026). https://www.gov.uk/government/publications/green-book-discount-rate-review-2026/green-book-discount-rate-review-hm-treasury-response. Crown copyright, Open Government Licence v3.0.
- HM Treasury (2026) Green Book supplementary guidance: discounting. HM Treasury, October 2026, ISBN 978-1-918417-98-2. https://www.gov.uk/government/publications/green-book-supplementary-guidance-discounting. Chapter 3 (paragraphs 3.8, 3.9 and 3.12) and Annex A, Table A.1, discount factors for years 0 to 125. Crown copyright, Open Government Licence v3.0.
- Huizinga, J., de Moel, H. and Szewczyk, W. (2017) Global flood depth-damage functions. JRC Technical Report, European Commission. doi:10.2760/16510.
- Instituto de Física de Cantabria (2022) IPCC-WGI AR6 Interactive Atlas Dataset, version 2 final. DIGITAL.CSIC. doi:10.20350/digitalCSIC/15490. Iturbide, M. et al. (2022) *Scientific Data* 9, 629.
- Knapp, K. R. et al. (2010) The International Best Track Archive for Climate Stewardship (IBTrACS). *Bulletin of the American Meteorological Society* 91, 363-376. Data: doi:10.25921/82ty-9e16.
- Quilcaille, Y. et al. (2023) Fire weather index data under historical and shared socioeconomic pathway projections in CMIP6 from 1850 to 2100. *Earth System Science Data* 15, 2153-2177. doi:10.5194/essd-15-2153-2023. Data: doi:10.3929/ethz-b-000583391.
- Scott, J. H. et al. (2020) Wildfire Risk to Communities. USDA Forest Service Research Data Archive. doi:10.2737/RDS-2020-0016-2.
- Scussolini, P. et al. (2016) FLOPROS: an evolving global database of flood protection standards. *Natural Hazards and Earth System Sciences* 16, 1049-1061. doi:10.5194/nhess-16-1049-2016.
- Ward, P. J. et al. (2020) Aqueduct Floods Methodology. World Resources Institute technical note.
- World Bank Group, Climate Change Knowledge Portal: CMIP6 0.25 degree downscaled data, https://climateknowledgeportal.worldbank.org.
- IFRS Foundation (2023) IFRS S2 Climate-related Disclosures. TCFD (2017, 2021) Recommendations and Implementing Guidance.
