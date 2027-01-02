# Climate Risk MCP Server: open-source physical climate risk screening for TCFD, ISSB and CSRD

[![Licence: Apache 2.0](https://img.shields.io/badge/licence-Apache%202.0-blue.svg)](LICENSE)
[![MCP](https://img.shields.io/badge/MCP-Streamable%20HTTP%20%7C%20stdio-5b5bd6.svg)](https://modelcontextprotocol.io)
[![Tests](https://github.com/air-and-flood-consultants/climate-risk-mcp/actions/workflows/test.yml/badge.svg)](https://github.com/air-and-flood-consultants/climate-risk-mcp/actions/workflows/test.yml)

An open-source [Model Context Protocol](https://modelcontextprotocol.io) (MCP) server that screens buildings, sites and
whole asset portfolios anywhere in the world for **physical climate risk**: flooding, tropical cyclones, wildfire,
extreme heat, drought, rainfall change, warming and sea level rise, today and in 2030, 2050 and 2100 under SSP and RCP
climate scenarios, with expected damage, downtime and **climate value at risk**. Connect it to Claude, ChatGPT, OpenAI
Codex, Cursor, VS Code or any MCP client and ask for a climate risk assessment in plain English.

It is the engine behind the Climate Risk Screener by [Air & Flood Consultants](https://www.airandfloodconsultants.co.uk/?utm_source=github&utm_medium=readme&utm_campaign=climate-risk-mcp&utm_content=intro)
(AFC), a UK flood risk and environmental consultancy, published openly so that anyone can check the method, reuse it
and propose improvements.

```text
Hosted endpoint (Streamable HTTP, free, no sign-up, no key):
https://afc-climate-risk.airandfloodconsultants.workers.dev/mcp
```

**Try it first:** the [live demo](https://afc-climate-risk.airandfloodconsultants.workers.dev/demo) shows a sample
portfolio of 12 assets in the interactive result card (switch the year, SSP or RCP scenario and view, open the charts).
More on the [Climate Risk MCP page](https://www.airandfloodconsultants.co.uk/services/climate-risk-mcp?utm_source=github&utm_medium=readme&utm_campaign=climate-risk-mcp&utm_content=landing-page)
on the Air & Flood Consultants website.

**Contents:** [What it does](#what-it-does) · [Connect it](#connect-it-to-claude-chatgpt-codex-cursor-and-vs-code) ·
[Example](#what-comes-back) · [Hazards and data](#hazards-scenarios-and-data) ·
[TCFD, ISSB and CSRD](#using-it-for-tcfd-issb-ifrs-s2-csrd-esrs-e1-and-esg-reporting) · [Limits](#limits) ·
[Run your own copy](#run-your-own-copy) · [Contributing](#contributing) · [Roadmap](#roadmap)

## What it does

- **Nine hazards.** Acute: river flooding, coastal flooding, tropical cyclones, wildfire, extreme heat. Chronic:
  temperature rise, changing rainfall, drying and drought, sea level rise.
- **19 climate views.** Today, plus 2030, 2050 and 2100 under SSP1-2.6, SSP2-4.5 and SSP5-8.5 (CMIP6) or RCP2.6,
  RCP4.5 and RCP8.5 (CMIP5).
- **Scores you can explain.** Every hazard is banded 1 (Very low) to 5 (Very high) from a named physical measure,
  such as the depth of a 1-in-100-year flood or days a year above 35 C, with the value and data source behind it.
- **Impacts.** Expected annual damage as a share of value (flood, cyclone wind, wildfire), downtime days (for floods,
  to full restoration), days affected and working days lost to heat, from published damage and disruption curves for
  the asset type (wildfire damage is one loss rate that AFC assumes).
- **Value at risk.** With asset values (and optionally revenue): annual losses and the present value of losses to
  2050 and 2100 for each scenario, discounted at the HM Treasury Green Book declining rate. The card shows the
  climate change part beside each total; the files and text report also give the sums undiscounted and a 1-in-100 and a
  1-in-200 event damage for each asset.
- **Portfolio summary.** Assets and share of value at High or above for every view, the physical risk metric asked
  for by IFRS S2 paragraph 29(c).
- **Interactive report and files.** The result card as a web page you can open from Claude Code, Codex or any client:
  a world map, a sortable table and charts, switching between every scenario and year. Plus an Excel workbook (every
  asset, hazard and view, with the method), a PDF report with charts, and a CSV.
- **Open data only.** WRI Aqueduct Floods, the JRC/CEMS global river flood hazard maps, World Bank CCKP CMIP6, the
  IPCC AR6 Atlas, NOAA IBTrACS, STORM, GFED5, FLOPROS and others, all with open licences. Screening calls no paid API
  and needs no key.
- **Fast.** All hazard data ship as pre-processed tiles, so 60 assets screen in under a second.

**Who it is for:** sustainability and ESG reporting teams, asset and fund managers, real estate owners, lenders,
insurers, auditors, consultants and developers who need a first, transparent view of physical climate risk across
many locations before deciding where to look closer.

## Connect it to Claude, ChatGPT, Codex, Cursor and VS Code

The hosted endpoint speaks MCP over Streamable HTTP and needs no authentication. The local build runs the same engine
over stdio on your own machine (Node.js 20 or later).

### Claude (claude.ai and Claude Desktop)

Open **Settings**, then **Connectors**, choose **Add custom connector**, name it *Climate Risk Screener* and paste:

```text
https://afc-climate-risk.airandfloodconsultants.workers.dev/mcp
```

No authentication is needed. In Claude Desktop you can also run the local build: add this to
`claude_desktop_config.json` (on a Mac, `~/Library/Application Support/Claude/`) and restart Claude.

```json
{
  "mcpServers": {
    "climate-risk": { "command": "npx", "args": ["-y", "github:air-and-flood-consultants/climate-risk-mcp"] }
  }
}
```

### Claude Code

```bash
claude mcp add --transport http climate-risk https://afc-climate-risk.airandfloodconsultants.workers.dev/mcp
```

Or the local build, which saves the interactive report, Excel, PDF and CSV files to `~/climate-risk-reports`:

```bash
claude mcp add climate-risk -- npx -y github:air-and-flood-consultants/climate-risk-mcp
```

### ChatGPT

Air & Flood Consultants publishes this engine as the **Climate Risk Screener** app for ChatGPT, with an interactive
result card: a world map coloured by risk, a sortable table, charts, CSV or Excel upload of up to 250 assets, and
downloads. It is in the ChatGPT plugin directory:
[Climate Risk Screener](https://chatgpt.com/plugins/plugin_asdk_app_6b12da079ec08191b78168de14289c40). ChatGPT users with
developer mode turned on can also add the hosted endpoint as a custom connector.

### OpenAI Codex

```bash
codex mcp add climate-risk --url https://afc-climate-risk.airandfloodconsultants.workers.dev/mcp
```

or in `~/.codex/config.toml`:

```toml
[mcp_servers.climate-risk]
url = "https://afc-climate-risk.airandfloodconsultants.workers.dev/mcp"
```

### Cursor

In `~/.cursor/mcp.json` (all projects) or `.cursor/mcp.json` (one project):

```json
{
  "mcpServers": {
    "climate-risk": { "url": "https://afc-climate-risk.airandfloodconsultants.workers.dev/mcp" }
  }
}
```

### VS Code (GitHub Copilot agent mode)

In `.vscode/mcp.json`:

```json
{
  "servers": {
    "climate-risk": { "type": "http", "url": "https://afc-climate-risk.airandfloodconsultants.workers.dev/mcp" }
  }
}
```

### Gemini CLI, Windsurf, Zed, Goose, Cline and other MCP clients

Add the URL above as a Streamable HTTP server (in Gemini CLI, `"httpUrl"` under `mcpServers` in
`~/.gemini/settings.json`), or add `npx -y github:air-and-flood-consultants/climate-risk-mcp` as a stdio server.
To try it without a chat client, run `npx @modelcontextprotocol/inspector` and connect to the URL.

## Example prompts

- *Screen these five warehouses for physical climate risk for our TCFD report, and tell me which are High under
  SSP5-8.5 in 2050.* (then paste names with addresses or coordinates)
- *Here is our property list (CSV). What share of portfolio value is at High or Very high physical risk today and in
  2050, and what is the present value of expected losses to 2050 under SSP2-4.5 and SSP5-8.5?*
- *Is our data centre at 25.7617, -80.1918 exposed to hurricanes and coastal flooding, and how does that change by 2100
  under RCP8.5?*
- *Draft the physical risk paragraph of our IFRS S2 disclosure from this screening, with the limits stated.*

## What comes back

Clients without the ChatGPT card (Claude Code, Codex, Cursor, VS Code, the local build) get a Markdown report plus
links to, or saved copies of, an **interactive HTML report** (the same result card as in ChatGPT: map, table, Charts
view, every scenario and year; see the [demo](https://afc-climate-risk.airandfloodconsultants.workers.dev/demo)) and the
Excel, PDF and CSV files. An excerpt of the Markdown, for three assets (real output, some columns left out):

> Screened 3 assets for physical climate risk (3 located). Checked 2026-12-16.

| # | Asset | Country | Overall Today | Overall 2050 SSP5-8.5 | Overall 2100 SSP5-8.5 | Main hazards 2050 SSP5-8.5 | Expected damage % of value | Working days lost to heat |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Canary Wharf office | United Kingdom | 2 Low | 3 Medium | 5 Very high | Wildfire, Drought | 0.000% → 0.000% | 0.0 → 0.0 |
| 2 | Phoenix logistics hub | United States | 5 Very high | 5 Very high | 5 Very high | Heat | 0.072% → 0.102% | 35.1 → 42.9 |
| 3 | Rotterdam port warehouse | Netherlands | 2 Low | 3 Medium | 4 High | Wildfire, Drought | 0.006% → 0.010% | 0.0 → 0.0 |

> **Why the High and Very high scores (2050, SSP5-8.5)**
> - **Phoenix logistics hub**: River flood 4 High (1.4 m deep in a 1-in-100-year river flood); Heat 5 Very high
>   (169 days a year above 35 C; 23 with a heat index of 39 C or more (141 above 35 C in 1995-2014)); Drought 4 High
>   (Drier: SPEI-12 drought index -0.64; longest dry spell 83 days (+4))

The full report also has the portfolio table for all 19 views, a hazard-by-hazard score table, present values of
losses by scenario, assets that could not be located, and the method and limits. In ChatGPT the result card shows
the same results on a map.

## The tool

One read-only tool, `screen_climate_risk`. Pass up to 60 assets a call (the ChatGPT card takes files of up to 250).

| Field | Required | Meaning |
| --- | --- | --- |
| `name` | yes | Asset or site name |
| `latitude`, `longitude` | one of these or `address` | Decimal degrees |
| `address`, `city`, `country` | one of these or coordinates | Looked up on OpenStreetMap Nominatim (25 a screening at most). To screen a company, list the places where it operates: a registered or head office address screens that building only |
| `type` | no | Office, retail, hotel, hospital, clinic, care or nursing home, residential, data centre, warehouse and logistics, industrial or agricultural (free text is matched to these); sets the damage curves and heat work intensity. Give the kind of asset, not its name: free text is matched in a fixed order, so a name such as "Millennium House office" can match an earlier class (here residential, from "house"). A bare "DC" is not read as a data centre, as it often means distribution centre: write "data centre" or "distribution centre". A type the engine does not recognise is screened as an office and shown as "Office (assumed: type not recognised)"; with no type it shows "Office (assumed: no type given)". |
| `value` | no | Asset value in any currency, for damage in money and the share of value at risk. The damage share is applied to the whole figure: a building-only value leaves out equipment and contents, and a value that includes land counts damage to the land too. The closest match to the flood and wind curves is buildings with their equipment and contents, without land. Use the same kind of value for every asset (METHODOLOGY section 5) |
| `revenue` | no | Annual revenue, rent or net operating income (same currency, above zero), to value disruption |
| `ref` | no | Your own asset ID |

## Hazards, scenarios and data

| Hazard | What is measured | Main dataset |
| --- | --- | --- |
| River flooding | Depth of a 1-in-100-year flood at the asset (90 m grid, 1 km where the 90 m map is not used); damage over return periods 2 to 1000 years above local protection | JRC/CEMS river flood maps v2.1.2, WRI Aqueduct Floods v2, FLOPROS |
| Coastal flooding | Depth of a 1-in-100-year coastal flood at the asset (about 1 km grid), read from the asset's square and those touching it, with sea level rise and subsidence; damage over return periods 2 to 1000 years above local protection | WRI Aqueduct Floods v2, FLOPROS |
| Tropical cyclones | Hurricane and typhoon-force passages within 100 km, 1980-2024; damage from wind return periods | NOAA IBTrACS, STORM |
| Wildfire | Share of the land within about 25 km burnt each year; damage damped where people live densely and scaled by fire weather | GFED5, Quilcaille et al. 2023, GPW v4 |
| Extreme heat | Days above 35 C or with a heat index of 39 C or more; working days lost | World Bank CCKP CMIP6, IPCC AR6 Atlas CMIP5 |
| Temperature rise | Change in mean annual temperature from 1995-2014; shown, not counted in the overall score | CCKP CMIP6, AR6 Atlas CMIP5 |
| Changing rainfall | Change in annual rainfall or in the wettest 5 days | CCKP CMIP6, AR6 Atlas CMIP5 |
| Drying and drought | Change in SPEI-12 and the longest dry spell | CCKP CMIP6 |
| Sea level rise | Coastal 1-in-100-year flood area with sea level rise, local projected rise; shown, not counted in the overall score | Aqueduct coastal maps, NASA / IPCC AR6 via CCKP |

Every band, threshold, curve and source, with the checks made against historical events, is in
[docs/METHODOLOGY.md](docs/METHODOLOGY.md). Licences and attributions are in [DATA-LICENCES.md](DATA-LICENCES.md).

## Value at risk

Expected annual loss = expected annual damage x asset value + operations lost x annual revenue, where operations lost
combines downtime (net of FEMA Hazus recapture, none for data centres: an AFC judgement) and heat working days lost
(at a 40% labour share). The present value sums expected annual losses from 2026 to 2050 and to 2100, interpolated
between the horizons and discounted at the HM Treasury Green Book declining rate (3% a year for years 1 to 30, 2.5% for
years 31 to 75); damage is capped at the asset's value. That total includes the loss an asset already faces at today's
climate, so three more figures sit beside it. The climate change part is the total minus today's annual loss held flat
over the same years. It is measured from each dataset's baseline (1980 for the flood maps), so it includes change that
has already happened, and for coastal flooding the land subsidence in the future maps. The undiscounted sum has no
discount rate. The 1-in-100 event damage is the damage from the worst of the 1-in-100-year river flood, coastal flood and
cyclone wind at the asset (after flood protection), a single severe event rather than an annual average, and is not
added across hazards or assets; the files give the same figure at 1 in 200 years beside it. Portfolio figures are simple
sums and do not model one event hitting several assets.

## Using it for TCFD, ISSB IFRS S2, CSRD ESRS E1 and ESG reporting

The screener produces the evidence most physical risk disclosures start from:

| Framework | Where the screening helps |
| --- | --- |
| **TCFD** | Strategy (b) and (c): physical risks and resilience under different scenarios; Risk Management (a): how physical risks are identified; Metrics and Targets: assets exposed |
| **ISSB IFRS S2** (and UK SRS based on it) | Climate-related physical risks and their time horizons; climate resilience and scenario analysis (paragraph 22); the cross-industry metric for physical risks, amount and percentage of assets vulnerable (paragraph 29(c)) |
| **CSRD / ESRS E1** | Identifying physical climate hazards and screening assets against them, including a high emissions scenario such as SSP5-8.5; anticipated financial effects of physical risk |
| **EU Taxonomy** | A first screen of the physical climate risks in the climate risk and vulnerability assessment (do no significant harm to adaptation) |
| **UK climate-related financial disclosures, GRESB, CDP** | Scenario-based exposure of assets to acute and chronic physical hazards |

It is a screening, not a disclosure: you still decide materiality, add your own adaptation measures, insurance and
local knowledge, and commission site assessments where the screening points to high risk.

## Limits

- Indicative screening at single points, for portfolio prioritisation. Not a site-specific risk assessment, flood risk
  assessment, valuation, insurance loss estimate or investment advice.
- Flood maps are on a 90 m grid for rivers (1 km where it is not used) and a 1 km grid for coasts, and climate
  indicators on a 25 km grid, so local features (defences, drainage, ground levels, building design) are not represented.
- River and coastal flood maps exclude surface water (pluvial) flooding, groundwater and waves, and today's coastal map
  has no land subsidence. The flood scores use the mapped depths. FLOPROS protection standards, not the defences at a
  site, lower only the damage, downtime and days affected; on the coast they apply only where FLOPROS records a standard
  within 0.75 degree. A Very low coastal score means only that the 1 km map shows no 1-in-100-year flood at the point or
  within about 1 km. It can miss low built-up coasts, and a wet square can be too shallow, so check the national or
  local flood map.
- Small rivers and streams are not in the river flood maps: the 90 m map (JRC) models rivers that drain more than
  500 km2, and the 1 km map (WRI Aqueduct) only rivers above a size threshold. A Very low river score can mean the river
  is not modelled. Google's Earth Engine data catalogue advises that the 1 km maps are not suitable for property-level
  mapping, flat lowland rivers (no backwater) or the effect of bridges, levees and weirs. Future flood damage assumes
  defences are raised to keep today's standard.
- Wind covers tropical cyclones only; extratropical windstorms such as the European winter storms are not modelled.
- Hail, extreme cold, landslides and ground movement under the building (shrink-swell clay, mining, sinkholes) are not
  screened either. The scores say nothing about them.
- Today's count of days above 35 C is for a square of about 25 km and can be lower than a weather station in it records. A
  Very low or Low heat score does not show that such days are rare at the site: check the national weather service's record.
- Projections are ensemble medians; individual models and years vary widely around them.
- The rainfall score uses annual rainfall and the wettest 5 days, a multi-day total and not a measure of short downpours.
  Published research points to short heavy rain increasing; the tool does not estimate that change. The change in the
  wettest 5 days may read low; METHODOLOGY section 7 gives the check.
- Damage and disruption use generic curves for the asset type (wildfire damage is one loss rate that AFC assumes). Flood
  damage assumes no raised floor, 40% of the value never damaged, and defences that hold to their standard; METHODOLOGY
  section 5 shows how much each matters. Treat results as orders of magnitude for comparing assets.
- Damage, downtime and value at risk are the asset's own. Losses at suppliers, customers, utilities or other sites, or
  from a cut access road, power or water supply, are left out.
- Known weak spots, such as built-up coastal cities on the 1 km coastal maps and landscape fire near cities, are listed
  in [the methodology](docs/METHODOLOGY.md#7-known-weak-spots). Help fixing them is very welcome.

## Run your own copy

```bash
git clone https://github.com/air-and-flood-consultants/climate-risk-mcp.git
cd climate-risk-mcp
npm install
```

### Local stdio build

```bash
node bin/climate-risk-mcp.mjs
```

| Variable | Default | Meaning |
| --- | --- | --- |
| `CLIMATE_RISK_TILES_DIR` | `./public` if it holds `grids/` | Folder with `grids/clim` and `grids/flood` |
| `CLIMATE_RISK_TILES_URL` | the hosted endpoint | Where tiles are fetched from when there is no local folder (each tile once) |
| `CLIMATE_RISK_CACHE_DIR` | `~/.cache/climate-risk-mcp/v2` | Cache for fetched tiles |
| `CLIMATE_RISK_OUTPUT_DIR` | `~/climate-risk-reports` | Where the interactive report, Excel, PDF and CSV files are saved |
| `CLIMATE_RISK_REPORT_ORIGIN` | the hosted endpoint | The Worker the interactive report loads its map library and download buttons from |
| `NOMINATIM_USER_AGENT` | names this repository | Your app name and contact for OpenStreetMap address searches |
| `NOMINATIM_URL` | OpenStreetMap's public service | The full search address of another Nominatim server: an `https:` address ending in `/search` (`http:` only on the same machine), with nothing after it. Any other value, such as `off`, switches the address search off |

### Hazard data (tiles)

The hazard tiles (about 7,400 files, 520 MB) are not in git; the coast and border tiles for the static maps (`public/basemap/ne10m/`, 417 files, about 1.8 MB) are. Three ways to get the hazard tiles:

1. **Do nothing**: the stdio build fetches the tiles it needs from the hosted endpoint and caches them.
2. **Download the release**: `grids-clim.tar` and `grids-flood.tar` from the
   [latest release](https://github.com/air-and-flood-consultants/climate-risk-mcp/releases/latest), unpacked into `public/`:
   ```bash
   gh release download --repo air-and-flood-consultants/climate-risk-mcp --pattern 'grids-*.tar'
   ```
   ```bash
   for f in grids-*.tar; do tar -xf "$f" -C public; done
   ```
3. **Rebuild from the source datasets** with the Python builders in `scripts/grids/` (instructions at the top of each).

For the tests only, `npm run tiles:test` downloads the 25 MB the tests need.

### Deploy to Cloudflare Workers

```bash
npm run deploy
```

On a fresh clone this first copies `wrangler.example.jsonc` to `wrangler.jsonc`; edit the Worker name, set
`NOMINATIM_USER_AGENT`, and add a KV namespace if you want download links (see the comments in the file). The full
tile set must be in `public/grids` before you deploy. `npm run dev:slim` runs a local Worker with only the tiles the
tests need.

**Using another address service.** Set `NOMINATIM_URL`, as a Worker variable or an environment variable, to the search
address of a server that runs the same software, Nominatim. Its own terms then apply, and you need the right to use it.
Each running copy still makes one search at a time, waits 1.1 seconds after an answer before the next, and sends your
`NOMINATIM_USER_AGENT`. The credit lines, the privacy page and `DATA-LICENCES.md` describe the default service only, so
change them in your copy if yours differs.

### HTTP API

The Worker also answers plain JSON, for scripts and spreadsheets:

```bash
curl -s https://afc-climate-risk.airandfloodconsultants.workers.dev/api/screen \
  -H 'Content-Type: application/json' \
  -d '{"assets":[{"name":"Rotterdam DC","latitude":51.952,"longitude":4.045,"type":"warehouse","value":22000000}]}'
```

The reply has `structured` (every asset, hazard and view as JSON) and `text` (a short summary). Up to 250 assets a call.
An asset that was not scored has a `problem`, and a `refused_point` where the point is known; its `precision` is null when
the numbers cannot be a point.

`structured.data` names the tile files read for the answer: `files` has a line for each, its SHA-256 and its name, and
`code` is the short data code printed on the downloads. It is absent where no file was read or the code could not be
worked out.

A `value` or `revenue` sent as text can carry a currency mark (`"GBP 1,000,000"`), and an asset can carry a `currency`,
or a `value_currency` and a `revenue_currency`, which come first.
The reply then has `value_currency` and `revenue_currency` on the asset. Where no single currency fits all the figures,
`summary.mixed` is present, and `total_revenue`, every `annual_loss` and every present value in money in `summary` are null.
The figures that rest on the values alone are null too, unless every value has a mark and one currency fits them all:
`total_value` is then a number. `summary.mixed` gives the `currencies` found and the number of `assets` with a value
and a revenue that no single currency fits. `currencies` names at most six; where there are more, the word `"others"`
follows them and is not a currency. Nothing is converted.

`POST /api/flood-window` with `{"lat": 51.952, "lon": 4.045}` returns the 1-in-100-year flood depths round one point,
which the result card draws as its flood layer: a 41 x 41 window of the 1 km flood cells (about 38 km north to south),
river and coastal, for all 7 flood layers, as base64 bytes in tenths of a metre (0 dry, or no tile for that 2 degree
square, which can be open sea; 255 sea or no data), with the window's position, the depth bands of the flood score and
the flood layer each of the 19 views reads. It is read-only: nothing is stored or logged, and the reply is about 33 kB.
It also gives the sea level band in decimetres (`slr_bands_dm`) and the two rings the flood scores look through
(`rings`, in 1 km cells).

Where the server has the 90 m river tiles (the optional `FLOOD_JRC` binding), the reply also says which map the point's
river score reads (`river_map`: "JRC 90 m" or "Aqueduct 1 km"). For the 1 km map it says why (`river_map_reason`, and
`river_note` in words). For the 90 m map it adds `river90`: a 41 x 41 window of the 90 m cells (about 3.8 km north to
south) with the same kind of fields, `river` as base64 bytes (255 also for a cell whose depths are not used) and `mask`,
one flag byte a cell (1 spurious depths, 2 permanent water, 4 not modelled or outside the map, 8 a cell whose depth AFC
does not rely on, though its byte in `river` is still the depth). `river` and `coastal` above stay the 1 km windows. That
reply is about 55 kB.

`POST /api/hazard-window` with `{"lat": 25.7617, "lon": -80.1918, "hazard": "extreme_heat"}` returns AFC's band for each
square of the 17 x 17 window of 0.25 degree climate cells round that point (about 470 km north to south), which the
result card draws as its layer for the six climate hazards (`tropical_cyclone`, `wildfire`, `extreme_heat`,
`temperature_rise`, `precipitation_change`, `drought`). Each square is scored by the same code that scores an asset at its
centre. Squares in the open sea are coloured too, though an asset there is not scored. For each view (19, or the 18 future ones for the three chronic hazards) `views` holds a string of 289 digits
(0 none, 1 to 5), laid out row by row, and the figures that set the band, rounded toward zero so that they never read
into the band above (`measures` names them; the ones that do not change with the view are in `fixed`). The reply also
has the window's position (`r0`, `c0`, `north`, `west`, `res`), the legend, the data source and licences and what AFC
changed. Only a hazard from the list above is accepted, and a body over 1 kB is refused. It is read-only: nothing is
stored or logged, and the reply is under 64 kB.

`POST /api/export` makes the card's downloads: `{"format": "csv" | "xlsx" | "pdf" | "zip", "assets": [...]}` re-scores the located
assets on the server (the browser never supplies a score) and answers `{ url, filename, expires_in_hours }`, a private link
kept for 24 hours. An asset with no usable point is not looked up here: it keeps the `problem` sent with it, or "Not located"
if none was sent. The engine's own reason is given instead where a `refused_point` came with no `problem`, or where the
asset's own `latitude` and `longitude` are out of range. An optional `"unread"` (`{"count": 1, "first": "12 mdr kr"}`, as
`/api/screen` answers it when a value or revenue was not read) makes the CSV, workbook, PDF and ZIP say so; a count that is
not a whole number from 1 to 500, or a `first` with no text, is ignored. An asset's optional `value_currency` and
`revenue_currency` (as `/api/screen` answers them) say which currency each figure is in.
With `"format": "hazard-pdf"` it makes the PDF of one asset and one hazard:
`{"format": "hazard-pdf", "hazard": "coastal_flood", "assets": [{"name": "Rotterdam DC", "latitude": 51.952, "longitude": 4.045, "type": "warehouse", "value": 22000000}]}`.
Send exactly one located asset and one of the nine hazard ids (`river_flood`, `coastal_flood`, `tropical_cyclone`, `wildfire`,
`extreme_heat`, `temperature_rise`, `precipitation_change`, `drought`, `sea_level_rise`), or the answer is 400. An asset at sea
(see METHODOLOGY, section 2) answers 422 with the reason. The reply has the same three fields, and the file is named
`AFC-climate-risk-screening-<date>-<asset name>-<hazard>.pdf`, where `<asset name>` is the name in lower case, in plain letters
and digits with "-" between words, cut to 40 characters (`rotterdam-port-warehouse`). The PDF has four or five A4 landscape pages: the band for all 19
views with the reasons, figures and flags for data borrowed from another scenario or year or for a score lower than under a
lower scenario, or for river flooding that reads lower than Today, two maps (today and 2050 under SSP5-8.5 for the five acute hazards; 2050 and 2100 under SSP5-8.5 for the
four chronic ones), and the method, sources and limits that apply to that hazard. The server draws it when asked and keeps
it for 24 hours.

With `"format": "zip"` the reply is the same three fields and the file is `AFC-climate-risk-screening-<date>.zip`, kept for 24
hours. It holds the PDF summary, the Excel workbook and the CSV; the seven charts of the PDF summary as PNGs; for each of the 12
most exposed located assets (by overall score in 2050 under SSP5-8.5, then by damage) its 18 hazard maps as PNGs and its nine
hazard PDFs; `maps/index.csv`, one row for each map; and a `README.txt` that lists any asset without maps and any part that
could not be made. An optional `"image"` (a base64 JPEG of the card's map) goes into the PDF summary, as for `"format": "pdf"`.
The ZIP is kept under 24 MiB, below the 25 MiB a Workers KV value may hold; a part that would not fit is left out and listed. It
makes the maps and PDFs when asked, which takes several seconds of the Worker's CPU time, more than the Workers Free plan
allows. If it cannot be made the answer is 500 with a plain sentence.

## Tests

```bash
npm run tiles:test
```
```bash
npm run test:unit
```
```bash
npm run test:stdio
```

The unit suite (no network once the tiles are there) pins a few of the scores of a 12-asset sample portfolio on five
continents exactly, holds a few more to lower bounds and checks rules that every asset must meet; it also checks the
impact curves against published reference values, and covers the exports, the HTTP API and MCP for both card and text
clients. `npm run test:e2e` runs the official MCP client against a running Worker.

## Contributing

Corrections, better open datasets, validation against real losses and new hazards are all welcome. Read
[CONTRIBUTING.md](CONTRIBUTING.md), then open an [issue](https://github.com/air-and-flood-consultants/climate-risk-mcp/issues/new/choose)
or a pull request. Method and data changes need a source, a licence that allows reuse, and before-and-after results for
the sample portfolio.

This repository is the source of the hosted endpoint and the ChatGPT app, so an accepted change reaches all of them.

## Roadmap

- Zoomed hazard maps for each asset, with toggles for asset, hazard, year and scenario.
- Maps in the PDF reports, giving a report per asset and hazard.
- A ZIP export with every chart and map as PNG, the PDF reports and the Excel workbook.
- Better coastal flooding for built-up low ground (corrected terrain with new storm tide levels).
- Water stress (WRI Aqueduct 4.0) as a tenth hazard.

## About Air & Flood Consultants

[Air & Flood Consultants](https://www.airandfloodconsultants.co.uk/?utm_source=github&utm_medium=readme&utm_campaign=climate-risk-mcp&utm_content=about)
is a UK consultancy for flood risk assessments, drainage and SuDS strategies, air quality and climate risk. For a
site-specific flood or climate risk assessment,
[ask for a quote](https://www.airandfloodconsultants.co.uk/get-a-quote?utm_source=github&utm_medium=readme&utm_campaign=climate-risk-mcp&utm_content=get-a-quote).

## Citation

If you use the screener in research or a report, please cite it (see [CITATION.cff](CITATION.cff)) and the datasets in
[DATA-LICENCES.md](DATA-LICENCES.md):

> Air & Flood Consultants (2026). Climate Risk MCP Server: open-source physical climate risk screening, version 2.0.0.
> https://github.com/air-and-flood-consultants/climate-risk-mcp

Add the build number, the data code and the date printed on your result.

## Licence

Code: [Apache License 2.0](LICENSE), © 2026 Air & Flood Consultants; keep the [NOTICE](NOTICE) file when you
redistribute. Data: each source's own licence, mostly CC BY 4.0; see [DATA-LICENCES.md](DATA-LICENCES.md).
