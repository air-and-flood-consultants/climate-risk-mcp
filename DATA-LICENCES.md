# Data licences and attribution

The code in this repository is licensed under the Apache License 2.0 (see [LICENSE](LICENSE) and [NOTICE](NOTICE)).
The hazard data and the published methods it uses belong to their authors and carry their own terms, set out below.
They apply to the hazard tiles (`public/grids/`, the release download and the hosted copy) and to every screening,
export and report the software produces. If you redistribute the tiles or publish results, keep these attributions.
A PDF for one hazard carries the attributions of the data behind that hazard.

**Changes made by Air & Flood Consultants (AFC):** every dataset below was resampled or summarised onto the
screener's 0.25 degree or 30 arc-second grid, converted to scaled integers, cut into tiles and, for model output,
reduced to ensemble medians of 20-year window means. Damage curves were transcribed and, for the JRC flood curves,
rescaled (x 0.6, treating 40% of a building as undamageable) and set to 0 at zero depth for every continent (JRC gives North America some damage at 0 m, for basements; see docs/METHODOLOGY.md section 5). The scores, bands, impacts and value at risk are AFC's
own derived results, not products of the data providers, who do not endorse them.

## Hazard data in the tiles

| Dataset | Used for | Licence | Attribution and source |
| --- | --- | --- | --- |
| WRI Aqueduct Floods Hazard Maps v2 | River and coastal flood depths, return periods 2 to 1000 years, baseline and RCP4.5 / RCP8.5 to 2080 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Ward, P. J. et al. (2020) Aqueduct Floods Methodology, World Resources Institute, https://www.wri.org/research/aqueduct-floods-methodology. Data: aqueduct.wridata.org/AqueductFloods20 |
| JRC/CEMS global river flood hazard maps v2.1.2 (3 arc seconds, about 90 m) | River flood depths today at 90 m, return periods 10 to 500 years (read from a private bucket where the Worker has one; Aqueduct elsewhere) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) per the dataset's `copyright.txt` (last modified 5 March 2026). The dataset's README, re-uploaded on 21 October 2026, still says ODbL v1.0; AFC chose CC BY 4.0 on 5 December 2026 | Baugh, C., Colonese, J., D'Angelo, C., Dottori, F., Neal, J., Prudhomme, C. and Salamon, P. (2024) Global river flood hazard maps, European Commission, Joint Research Centre, http://data.europa.eu/89h/jrc-floods-floodmapgl_rp50y-tif. Data: jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/CEMS-GLOFAS/flood_hazard/. Method notes: confluence.ecmwf.int/display/CEMS/CEMS-Flood+flood+inundation+maps. Credit: "Baugh et al. (2024), JRC, Copernicus Emergency Management Service, CC BY 4.0, modified". Changes by AFC: re-encoded to decimetres, permanent water, no-data and spurious-depth flags carried, tiled; futures by a return-period shift from Aqueduct |
| FLOPROS | River and coastal flood protection standards | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | Scussolini, P. et al. (2016) *NHESS* 16, 1049-1061, doi:10.5194/nhess-16-1049-2016 |
| World Bank Climate Change Knowledge Portal (CCKP), CMIP6 0.25 degree | Temperature, heat days, heat index days, tropical nights, rainfall, Rx5day, SPEI-12, dry spells, sea level (NASA / IPCC AR6, 1 degree), population density (GPW v4) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (World Bank dataset terms) | World Bank Group, Climate Change Knowledge Portal, climateknowledgeportal.worldbank.org |
| IPCC AR6 Interactive Atlas dataset, CMIP5 | RCP2.6, RCP4.5 and RCP8.5 change signals | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); CMIP5 unrestricted terms of use | Instituto de Física de Cantabria (2022) IPCC-WGI AR6 Interactive Atlas Dataset v2, doi:10.20350/digitalCSIC/15490; Iturbide, M. et al. (2022) *Scientific Data* 9, 629, doi:10.1038/s41597-022-01739-y. CMIP acknowledgement below |
| NOAA NCEI IBTrACS v04r01 | Tropical cyclone passages within 100 km, 1980-2024 (derived counts only) | Public domain (NOAA); WMO Resolution 40 for commercial use of agency data | Knapp, K. R. et al. (2010) *BAMS* 91, 363-376, doi:10.1175/2009BAMS2755.1; data doi:10.25921/82ty-9e16. File `IBTrACS.since1980.v04r01.nc` of 13 December 2026 (10,936,948 bytes, SHA-256 `5ac8e5fe90a84396e0cee89745ae7c5dda2e51bded49c3ab7862609d27de168e`), www.ncei.noaa.gov, accessed 18 December 2026; NCEI replaces the file in place, so the hash identifies the copy AFC keeps. Dataset Gahtan, J. et al. (2024) IBTrACS Project, Version 4r01 |
| STORM tropical cyclone wind speed return periods (present and climate change) | Cyclone damage | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Bloemendaal, N. et al. (2020) *Scientific Data* 7, 40; data doi:10.4121/12705164 and doi:10.4121/14510817.v3 |
| GFED5 burned area | Wildfire, 2001-2020 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Chen, Y. et al. (2023) *Earth System Science Data* 15, 5227-5259, doi:10.5194/essd-15-5227-2023; data doi:10.5281/zenodo.7668424 |
| CMIP6 fire weather index (Quilcaille et al.) | Change in fire weather days | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Quilcaille, Y. et al. (2023) *ESSD* 15, 2153-2177, doi:10.5194/essd-15-2153-2023; data doi:10.3929/ethz-b-000583391 |
| GPW v4 rev 11 (CIESIN), via CCKP | Population density, to damp wildfire in dense urban areas | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Center for International Earth Science Information Network (CIESIN), Columbia University (2018), NASA SEDAC, doi:10.7927/H49C6VHW |
| NASA Sea Level Projection Tool / IPCC AR6 WG1, via CCKP | Local sea level rise | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Fox-Kemper, B. et al. (2021) Ocean, Cryosphere and Sea Level Change, IPCC AR6 WG1 Chapter 9, doi:10.1017/9781009157896.011; Garner, G. G. et al. (2021) IPCC AR6 Sea Level Projections, version 20210809, doi:10.5281/zenodo.5914709; Kopp, R. E. et al. (2023) *Geoscientific Model Development* 16, 7461-7489, doi:10.5194/gmd-16-7461-2023. The authors require all three to be cited. Zenodo holds two deposits under this DOI (January and March 2022), both labelled version 20210809 (checked 23 December 2026); AFC took the layers from CCKP and has not confirmed which one CCKP used |
| Natural Earth 1:50m admin 0 | Country of each asset | Public domain | naturalearthdata.com |
| Natural Earth 1:10m coastline and admin 0 boundary lines (land), v5.1.2 | Coast and borders on the static maps | Public domain | www.naturalearthdata.com; cut into ten-degree tiles under public/basemap/ne10m/, coordinates rounded to 1/2000 degree (about 56 m) |

**CMIP acknowledgement.** We acknowledge the World Climate Research Programme, which, through its Working Group on
Coupled Modelling, coordinated and promoted CMIP5 and CMIP6. We thank the climate modelling groups for producing and
making available their model output, the Earth System Grid Federation (ESGF) for archiving the data and providing
access, and the multiple funding agencies who support CMIP and ESGF.

**Sea level acknowledgement.** We thank the projection authors for developing and making the sea-level rise projections
available, multiple funding agencies for supporting the development of the projections, and the NASA Sea Level Change
Team for developing and hosting the IPCC AR6 Sea Level Projection Tool.

## Methods and curves in the code

The values used for damage, downtime and working days lost are also published in
[docs/damage-curves.json](docs/damage-curves.json), each with its source and terms. The IPCC, OED and HM Treasury entries
below are not in that file.

| Source | Used for | Terms |
| --- | --- | --- |
| JRC global flood depth-damage functions: the database (spreadsheet of 30 October 2017, JRC Publications Repository record JRC105688), the source of the curve points; method and tables in Huizinga, J., de Moel, H. and Szewczyk, W. (2017), doi:10.2760/16510 | Flood damage by occupancy and continent | © European Union. Report: reuse authorised under the European Commission's reuse policy (CC BY 4.0). Database: the spreadsheet and its record page state no licence, so AFC applies the same policy (CC BY 4.0; AFC chose this on 21 December 2026). On 20 December 2026 the record page also carried two notices that contradict each other: one bars distribution outside the European Commission, the other calls it a public document that may be shared. Rescaled by AFC |
| FEMA Hazus Flood Model Technical Manual 2.1 (https://www.fema.gov/sites/default/files/2020-09/fema_hazus_flood-model_technical-manual_2.1.pdf) and Hurricane Model Technical Manual 4.2.3 (https://www.fema.gov/sites/default/files/documents/fema_hazus-hurricane-technical-manual-4.2.3_0.pdf) | Downtime, restoration times, recapture factors | US Government work, public domain |
| Emanuel, K. (2011) *Weather, Climate, and Society* 3, 261-268, doi:10.1175/WCAS-D-11-00007.1; Eberenz, S. et al. (2021) *NHESS* 21, 393-415, doi:10.5194/nhess-21-393-2021 | Cyclone wind damage curve and regional calibration | Published method; Eberenz et al. CC BY 4.0 |
| Foster, J. et al. (2021) *International Journal of Biometeorology*, doi:10.1007/s00484-021-02105-0 | Work capacity lost to heat | CC BY 4.0 |
| Bloemendaal, N. et al. (2020) *Scientific Data* 7, 377, doi:10.1038/s41597-020-00720-x | Factor between 10-minute and 1-minute winds (0.88) | CC BY 4.0 |
| Parsons, L. A. et al. (2021) *Nature Communications* 12, 7286, doi:10.1038/s41467-021-27328-y | Simplified WBGT formula | CC BY 4.0 |
| IPCC AR6 WG1 Table 4.5 | Global warming by scenario, used to scale STORM future winds | Cited figures |
| Open Exposure Data (OED) 5.0.0, Oasis Loss Modelling Framework, github.com/OasisLMF/ODS_OpenExposureData | Occupancy codes in uploaded files, matched to asset classes by AFC | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| HM Treasury (2026) Green Book Discount Rate Review: HM Treasury response, Box 1.A (updated 28 October 2026), www.gov.uk/government/publications/green-book-discount-rate-review-2026 | Discount rate: the Green Book declining schedule (3.00% for years 1 to 30, 2.50% for years 31 to 75, 2.25% for years 76 to 125) | Crown copyright, Open Government Licence v3.0, attribution (a documentation link, not a service the software calls) |

## Benchmark reference sources

AFC checks the engine against outside sources. The software does not contain or call the ones below.

A source is listed once AFC has read its terms and cleared it, which can be before any check uses it. The providers do not endorse AFC's
checks or the engine's figures. The notes at the top of this page on tiles, results and changes are not about these sources.

| Source | Used for | Terms |
| --- | --- | --- |
| Environment and Climate Change Canada, [Climate Normals 1981-2010](https://open.canada.ca/data/en/dataset/746f9469-ab78-5dcc-b165-4b51e8ab8652), read through its GeoMet service | Hot days at stations in Canada | Two licences are named, and AFC keeps to both. The dataset's record names the [Open Government Licence - Canada](https://open.canada.ca/en/open-government-licence-canada), version 2.0. The service names the [Environment and Climate Change Canada Data Services End-use Licence](https://github.com/ECCC-MSC/open-data/blob/master/docs/licence/readme_en.md), version 2.1.1, August 2026. Both: commercial use allowed; credit the source and link to the licence where possible; the rights end if the terms are broken; law of Ontario and Canada. Data Source: Environment and Climate Change Canada. Contains information licensed under the Open Government Licence – Canada. Contains information licenced under the Data Server End-use Licence of Environment and Climate Change Canada. |
| BC Wildfire Service, Government of British Columbia, [BC Wildfire Fire Perimeters - Historical](https://catalogue.data.gov.bc.ca/dataset/bc-wildfire-fire-perimeters-historical) | Whether places in British Columbia lie inside a mapped fire | [Open Government Licence - British Columbia](https://www2.gov.bc.ca/gov/content/data/policy-standards/open-data/open-government-licence-bc), version 2.0: commercial use allowed; credit the source and link to the licence where possible; the rights end if the terms are broken; law of British Columbia and Canada. The record adds "Not to be used for legal purposes." Contains information licensed under the Open Government Licence – British Columbia. |
| Central Weather Administration, Taiwan (交通部中央氣象署), station normals 1991-2020, www.cwa.gov.tw | Hot days at stations in Taiwan | The Administration's [open information declaration](https://www.cwa.gov.tw/V8/C/information.html) for its website: free, non-exclusive, may be sub-licensed, not withdrawn later; the source must be credited, and the information must not be maliciously altered, and the user answers in law for figures shown that do not match the original; logos, and works marked as needing consent, are left out. Source: Central Weather Administration, Taiwan. |
| Architecture and Building Research Institute, Ministry of the Interior, Taiwan (內政部建築研究所), [basic design wind speeds by county and city](https://data.gov.tw/dataset/155772) and [typhoon occurrence rates and design wind speeds at weather stations](https://data.gov.tw/dataset/163154) | Design wind speeds in Taiwan | [Open Government Data License, version 1.0](https://data.gov.tw/license): any purpose, irrevocable; compatible with CC BY 4.0 by its own text; law of the Republic of China (Taiwan). The user answers for damage to the provider, and for claims others make on it, caused by the user's own intentional or negligent misuse, and has no claim if the data are withdrawn. Without the credit the rights count as never given, so the credit goes wherever the data are used or shown. Credit: 內政部建築研究所 [2022] [內政部建築研究所建築物耐風設計規範之各直轄市、縣市基本設計風速建議值一覽表]. The Open Data is made available to the public under the Open Government Data License, User can make use of it when complying to the condition and obligation of its terms. Open Government Data License: https://data.gov.tw/license Credit for the station table: 內政部建築研究所 [2023] [臺灣地區氣象測站之颱風發生率與設計風速表]. The Open Data is made available to the public under the Open Government Data License, User can make use of it when complying to the condition and obligation of its terms. Open Government Data License: https://data.gov.tw/license |
| Environment Agency, [Coastal Design Sea Levels: Coastal Flood Boundary Extreme Sea Levels (2018)](https://www.data.gov.uk/dataset/coastal-design-sea-levels-coastal-flood-boundary-extreme-sea-levels-2018) and [LIDAR Composite Digital Terrain Model (DTM), 1 m](https://environment.data.gov.uk/dataset/13787b9a-26a4-4775-8523-806d13af58fc) | Read for the coastal checks in METHODOLOGY section 7; not used by the engine | Both under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Sea levels: © Environment Agency copyright and/or database right 2019. All rights reserved. Copyright Associated British Ports 2010-2014. Ground: © Environment Agency copyright and/or database right 2022. All rights reserved. |

## Services the software calls

| Service | When | Terms |
| --- | --- | --- |
| OpenStreetMap Nominatim (OpenStreetMap Foundation) | Only for assets given as addresses: at most 25 addresses a screening, up to three searches each, or four where a state is given, one a second, cached 24 hours | Data © OpenStreetMap contributors, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/). Follow the [usage policy](https://operations.osmfoundation.org/policies/nominatim/): set `NOMINATIM_USER_AGENT` to your own app and contact when you run your own copy |
| OpenFreeMap base map (result card only) | Background map in the ChatGPT or MCP Apps card | © OpenMapTiles © OpenStreetMap contributors |
| Hosted tiles (stdio build) | When no local tiles are configured, tiles are fetched once from the Air & Flood Consultants endpoint and cached | Same data terms as above |

## Software

| Package | Licence |
| --- | --- |
| [pdf-lib](https://github.com/Hopding/pdf-lib) (runtime) | MIT |
| [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) (served to the result card) | BSD-3-Clause |
| [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) (tests) | MIT |
| [Wrangler](https://github.com/cloudflare/workers-sdk) (build and deploy) | MIT or Apache-2.0 |

Corrections to anything on this page are welcome as an [issue](https://github.com/air-and-flood-consultants/climate-risk-mcp/issues/new?template=data-or-method.yml).
